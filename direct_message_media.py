"""Private chat attachments and their opened and unopened retention limits."""

import asyncio
from datetime import datetime, timedelta, timezone
from io import BytesIO
import logging
import time

from fastapi import HTTPException, Request
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.orm import undefer

from models import DirectMessage, DirectMessageMedia


MEDIA_LIFETIME_MS = 3 * 60 * 60 * 1000
UNOPENED_MEDIA_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
MEDIA_LIMITS = {"voice": 4 * 1024 * 1024, "video": 16 * 1024 * 1024, "image": 8 * 1024 * 1024}
MEDIA_LABELS = {"voice": "Voice note", "video": "Video", "image": "Photo"}
MAX_PHOTO_DIMENSION = 2048
PRIVATE_HEADERS = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
MP4 = (4, b"ftyp")
WEBM = (0, b"\x1a\x45\xdf\xa3")
FORMATS = {
    "voice": {"audio/mp4": MP4, "audio/webm": WEBM, "audio/ogg": (0, b"OggS")},
    "video": {"video/mp4": MP4, "video/quicktime": MP4, "video/webm": WEBM},
    "image": {"image/jpeg": (0, b"\xff\xd8\xff")},
}


def now_ms():
    return time.time_ns() // 1_000_000


def validate_photo(data):
    try:
        with Image.open(BytesIO(data), formats=["JPEG"]) as photo:
            if max(photo.size) > MAX_PHOTO_DIMENSION:
                raise HTTPException(413, "Resize the photo to at most 2048 pixels per side.")
            photo.load()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise HTTPException(415, "This photo is not a readable JPEG image.") from error


async def read_upload(request: Request, kind: str):
    mime = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    signature = FORMATS.get(kind, {}).get(mime)
    if signature is None:
        raise HTTPException(415, "Choose a supported photo, video or voice note.")
    limit = MEDIA_LIMITS[kind]
    too_large = f"{MEDIA_LABELS[kind]} files can be up to {limit // (1024 * 1024)} MB."
    size = request.headers.get("content-length", "")
    if size.isascii() and size.isdecimal() and (len(size) > 12 or int(size) > limit):
        raise HTTPException(413, too_large)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > limit:
            raise HTTPException(413, too_large)
        data.extend(chunk)
    offset, magic = signature
    if len(data) < 12 or data[offset:offset + len(magic)] != magic:
        raise HTTPException(415, "This file does not match the selected media format.")
    payload = bytes(data)
    if kind == "image":
        await asyncio.to_thread(validate_photo, payload)
    return DirectMessageMedia(kind=kind, mime_type=mime, data=payload)


def _expired_media(now):
    # Media messages are created with a UTC ISO timestamp on the parent message.
    # Normalise the legacy UTC Z suffix and compare at microsecond precision.
    cutoff = (datetime(1970, 1, 1, tzinfo=timezone.utc) +
              timedelta(milliseconds=now - UNOPENED_MEDIA_LIFETIME_MS)).isoformat(timespec="microseconds")
    old_messages = select(DirectMessage.id).where(
        func.replace(DirectMessage.created_at, "Z", "+00:00") <= cutoff
    ).correlate(None)
    return or_(
        and_(DirectMessageMedia.expires_at.is_not(None), DirectMessageMedia.expires_at <= now),
        and_(DirectMessageMedia.expires_at.is_(None), DirectMessageMedia.message_id.in_(old_messages)),
    )


def visible_messages(db):
    return db.query(DirectMessage).filter(
        ~DirectMessage.media.has(_expired_media(now_ms()))
    )


def open_attachment(db, media_id, aliases, market_only=False):
    row = (
        db.query(DirectMessage)
        .filter(DirectMessage.media.has(DirectMessageMedia.id == media_id))
        .first()
    )
    if row is None or (market_only and "landlord" not in (row.sender_type, row.recipient_type)):
        raise HTTPException(404, "This media message is unavailable.")
    outgoing = (row.sender_type, row.sender_id) in aliases
    incoming = (row.recipient_type, row.recipient_id) in aliases
    if not (outgoing or incoming):
        raise HTTPException(404, "This media message is unavailable.")

    if incoming and not outgoing and row.media.expires_at is None:
        # Only an open before the unopened deadline can start the three-hour timer.
        # The first recipient open wins, including concurrent opens from two devices.
        opened_at = now_ms()
        db.query(DirectMessageMedia).filter(
            DirectMessageMedia.id == media_id, DirectMessageMedia.expires_at.is_(None),
            ~_expired_media(opened_at),
        ).update({DirectMessageMedia.expires_at: opened_at + MEDIA_LIFETIME_MS}, synchronize_session=False)
        db.commit()
    attachment = (
        db.query(DirectMessageMedia)
        .filter(
            DirectMessageMedia.id == media_id,
            ~_expired_media(now_ms()),
        )
        .options(undefer(DirectMessageMedia.data))
        .populate_existing()
        .first()
    )
    if attachment is None:
        raise HTTPException(404, "This media message has expired.")
    data = attachment.data
    headers = {**PRIVATE_HEADERS}
    if attachment.expires_at is not None:
        remaining = attachment.expires_at - now_ms()
        if remaining <= 0:
            raise HTTPException(404, "This media message has expired.")
        headers["X-Message-Media-Ttl-Ms"] = str(remaining)
    return Response(data, media_type=attachment.mime_type, headers=headers)


def purge_expired_media(session_factory):
    """Delete expired media bytes and their parent messages in one transaction."""
    now = now_ms()
    with session_factory.begin() as db:
        # Delete only rows still expired when the delete acquires the row lock.
        # If a valid recipient open wins the race, its new deadline protects it.
        # Both PostgreSQL and the supported SQLite version support RETURNING.
        message_ids = db.execute(
            delete(DirectMessageMedia).where(_expired_media(now))
            .returning(DirectMessageMedia.message_id)
            .execution_options(synchronize_session=False)
        ).scalars().all()
        deleted = 0
        for offset in range(0, len(message_ids), 500):
            deleted += db.query(DirectMessage).filter(
                DirectMessage.id.in_(message_ids[offset:offset + 500])
            ).delete(synchronize_session=False)
        return deleted


async def expire_media_periodically(session_factory):
    def sweep():
        purge_expired_media(session_factory)
        with session_factory() as db:
            return db.scalar(select(func.min(DirectMessageMedia.expires_at)))

    while True:
        delay = 30
        try:
            deadline = await asyncio.to_thread(sweep)
            if deadline is not None:
                delay = min(delay, max(0, (deadline - now_ms()) / 1000))
        except Exception:
            logging.getLogger(__name__).exception("Could not remove expired message media")
        await asyncio.sleep(delay)
