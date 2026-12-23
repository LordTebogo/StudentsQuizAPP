"""Private chat attachments and their playback-based retention."""

import asyncio
from io import BytesIO
import logging
import time

from fastapi import HTTPException, Request
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import undefer

from models import DirectMessage, DirectMessageMedia


MEDIA_LIFETIME_MS = 3 * 60 * 60 * 1000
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


def visible_messages(db):
    return db.query(DirectMessage).filter(
        ~DirectMessage.media.has(DirectMessageMedia.expires_at <= now_ms())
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
        # The first recipient open wins, including concurrent opens from two devices.
        db.query(DirectMessageMedia).filter(
            DirectMessageMedia.id == media_id, DirectMessageMedia.expires_at.is_(None)
        ).update({DirectMessageMedia.expires_at: now_ms() + MEDIA_LIFETIME_MS}, synchronize_session=False)
        db.commit()
    attachment = (
        db.query(DirectMessageMedia)
        .filter(
            DirectMessageMedia.id == media_id,
            or_(DirectMessageMedia.expires_at.is_(None), DirectMessageMedia.expires_at > now_ms()),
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
    """Remove messages and payloads in the same transaction."""
    now = now_ms()
    with session_factory.begin() as db:
        expired = select(DirectMessageMedia.message_id).where(DirectMessageMedia.expires_at <= now)
        deleted = db.query(DirectMessage).filter(DirectMessage.id.in_(expired)).delete(synchronize_session=False)
        # PostgreSQL cascades. This also clears payloads on SQLite with foreign keys off.
        db.query(DirectMessageMedia).filter(DirectMessageMedia.expires_at <= now).delete(synchronize_session=False)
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
