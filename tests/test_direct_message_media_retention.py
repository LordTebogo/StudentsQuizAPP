"""Regression checks for actual database retention, without the web application."""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine, delete
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import sessionmaker

import direct_message_media as media_store
from models import DirectMessage, DirectMessageMedia


EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
NOW = 1_798_113_600_000
WEEK = 7 * 24 * 60 * 60 * 1000
THREE_HOURS = 3 * 60 * 60 * 1000
SENDER = {("student", 1)}
RECIPIENT = {("lecturer", 2)}


def utc_timestamp(milliseconds):
    return (EPOCH + timedelta(milliseconds=milliseconds)).isoformat()


class MediaRetentionTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        with self.engine.begin() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys=ON")
            DirectMessage.__table__.create(conn)
            DirectMessageMedia.__table__.create(conn)
        self.sessions = sessionmaker(bind=self.engine)
        self.addCleanup(self.engine.dispose)
        clock = patch.object(media_store, "now_ms", return_value=NOW)
        self.clock = clock.start()
        self.addCleanup(clock.stop)
        self.counter = 0

    def message(self, age, *, media=True, expires_at=None, timestamp=None, read=False):
        self.counter += 1
        media_id = "test-media-" + str(self.counter)
        with self.sessions.begin() as db:
            row = DirectMessage(
                sender_type="student", sender_id=1, recipient_type="lecturer",
                recipient_id=2, content="Photo" if media else "Text message",
                created_at=timestamp or utc_timestamp(NOW - age),
                read_at=utc_timestamp(NOW) if read else None,
            )
            if media:
                row.media = DirectMessageMedia(
                    id=media_id, kind="image", mime_type="image/jpeg",
                    expires_at=expires_at, data=b"private-photo-bytes",
                )
            db.add(row)
            db.flush()
            return row.id, media_id

    def visibility(self):
        with self.sessions() as db:
            return {row.id for row in media_store.visible_messages(db).all()}

    def open(self, media_id, aliases):
        with self.sessions() as db:
            return media_store.open_attachment(db, media_id, aliases)

    def assert_gone(self, message_id, media_id):
        with self.sessions() as db:
            self.assertIsNone(db.get(DirectMessage, message_id))
            self.assertIsNone(db.get(DirectMessageMedia, media_id))

    def test_unopened_media_is_hidden_and_deleted_at_seven_days(self):
        due, due_media = self.message(WEEK, read=True)
        old, old_media = self.message(WEEK + 1000)
        fresh, fresh_media = self.message(WEEK - 1)
        text, _ = self.message(WEEK + 1000, media=False)
        self.assertEqual(self.visibility(), {fresh, text})
        # Neither sender preview nor the recipient can recover an expired upload.
        for aliases in (SENDER, RECIPIENT):
            with self.assertRaises(HTTPException) as error:
                self.open(due_media, aliases)
            self.assertEqual(error.exception.status_code, 404)
        with self.sessions() as db:
            self.assertIsNone(db.get(DirectMessageMedia, due_media).expires_at)
        self.assertEqual(media_store.purge_expired_media(self.sessions), 2)
        self.assert_gone(due, due_media)
        self.assert_gone(old, old_media)
        with self.sessions() as db:
            self.assertIsNotNone(db.get(DirectMessage, text))
            self.assertEqual(db.get(DirectMessageMedia, fresh_media).data, b"private-photo-bytes")

    def test_open_before_seven_days_receives_full_three_hours(self):
        row, media_id = self.message(WEEK - 1)
        preview = self.open(media_id, SENDER)
        self.assertNotIn("X-Message-Media-Ttl-Ms", preview.headers)
        with self.sessions() as db:
            self.assertIsNone(db.get(DirectMessageMedia, media_id).expires_at)
        opened = self.open(media_id, RECIPIENT)
        self.assertEqual(int(opened.headers["X-Message-Media-Ttl-Ms"]), THREE_HOURS)
        # Once opened, the seven-day cutoff no longer applies.
        self.clock.return_value = NOW + 1
        self.assertIn(row, self.visibility())
        self.assertEqual(media_store.purge_expired_media(self.sessions), 0)
        reopened = self.open(media_id, RECIPIENT)
        self.assertEqual(int(reopened.headers["X-Message-Media-Ttl-Ms"]), THREE_HOURS - 1)
        self.clock.return_value = NOW + THREE_HOURS
        self.assertNotIn(row, self.visibility())
        with self.assertRaises(HTTPException) as error:
            self.open(media_id, SENDER)
        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(media_store.purge_expired_media(self.sessions), 1)
        self.assert_gone(row, media_id)

    def test_legacy_utc_timestamp_and_existing_opened_expiry(self):
        legacy_timestamp = utc_timestamp(NOW - WEEK).replace("+00:00", "Z")
        due, due_media = self.message(WEEK, timestamp=legacy_timestamp)
        opened, opened_media = self.message(THREE_HOURS + 1, expires_at=NOW)
        still_open, still_open_media = self.message(WEEK + 100, expires_at=NOW + 1000)
        self.assertEqual(self.visibility(), {still_open})
        self.assertEqual(media_store.purge_expired_media(self.sessions), 2)
        self.assert_gone(due, due_media)
        self.assert_gone(opened, opened_media)
        self.assertEqual(self.open(still_open_media, SENDER).body, b"private-photo-bytes")

    def test_purge_also_removes_payload_when_foreign_keys_are_disabled(self):
        with self.engine.connect() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
        row, media_id = self.message(WEEK)
        self.assertEqual(media_store.purge_expired_media(self.sessions), 1)
        self.assert_gone(row, media_id)

    def test_postgresql_delete_compiles_with_returning_and_expiry_condition(self):
        statement = delete(DirectMessageMedia).where(media_store._expired_media(NOW)).returning(
            DirectMessageMedia.message_id
        )
        sql = str(statement.compile(dialect=postgresql.dialect()))
        self.assertIn("DELETE FROM direct_message_media", sql)
        self.assertIn("direct_message_media.expires_at IS NULL", sql)
        self.assertIn("RETURNING direct_message_media.message_id", sql)


if __name__ == "__main__":
    unittest.main()
