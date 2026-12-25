"""Private-chat synchronization and actual recipient delivery acknowledgements."""
import os
import tempfile
import unittest
from unittest.mock import Mock, patch
from types import SimpleNamespace

_database = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_database.close()
os.environ["DATABASE_URL"] = "sqlite:///" + _database.name.replace("\\", "/")
os.environ["SMTP_HOST"] = ""
os.environ["FIREBASE_SERVICE_ACCOUNT_JSON"] = ""
os.environ["FIREBASE_SERVICE_ACCOUNT_FILE"] = ""

from fastapi.testclient import TestClient
import main
from models import DirectMessage, Student, Lecturer, LecturerAndroidPushToken


class MessageSyncTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.notification = self.enterContext(patch.object(main, "_notify_saved_direct_message_background"))
        self.enterContext(patch.object(main, "_notify_saved_group_message_background"))
        with main.SessionLocal() as db:
            common = dict(password_hash="unused", approved=True, active=True, created_at="2026-12-25")
            learner = Student(full_name="Learner", student_number=str(id(self)), email=f"{id(self)}-learner@example.test", **common)
            other = Student(full_name="Other", student_number=f"other-{id(self)}", email=f"{id(self)}-other@example.test", **common)
            tutor = Lecturer(full_name="Tutor", email=f"{id(self)}-tutor@example.test", **common)
            db.add_all([learner, other, tutor]); db.commit()
            self.learner, self.other, self.tutor = learner.id, other.id, tutor.id
        self.sender = {"X-Student-Token": main._issue_student_token(self.learner)}
        self.receiver = {"X-Lecturer-Token": main._issue_lecturer_token(self.tutor)}
        self.stranger = {"X-Student-Token": main._issue_student_token(self.other)}

    def send(self, anonymous=False):
        response = self.client.post("/student/messages", headers=self.sender, json={
            "recipient_type": "lecturer", "recipient_id": self.tutor,
            "content": "Hello", "is_anonymous": anonymous,
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def sync(self, role, headers, **params):
        response = self.client.get(f"/{role}/messages/sync", headers=headers, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_delivery_then_seen_and_revision(self):
        message = self.send()
        mid = message["id"]
        self.assertIsNone(message["delivered_at"])
        self.assertIsNone(message["read_at"])
        self.notification.assert_called_once_with(mid)
        before = self.sync("student", self.sender, peer_type="lecturer", peer_id=self.tutor)
        self.assertTrue(before["changed"])
        unchanged = self.sync("student", self.sender, peer_type="lecturer", peer_id=self.tutor, revision=before["revision"])
        self.assertFalse(unchanged["changed"])
        self.assertNotIn("items", unchanged)
        receipt = {"message_ids": [mid]}
        for headers in (self.sender, self.stranger):
            self.assertEqual(self.client.post("/student/messages/delivered", headers=headers, json=receipt).json()["delivered_count"], 0)
            self.assertEqual(self.client.post("/student/messages/read", headers=headers, json=receipt).json()["read_count"], 0)
        received = self.sync("lecturer", self.receiver, summary=True)
        self.assertIn(mid, [item["id"] for item in received["delivery_items"]])
        self.assertEqual(self.client.post("/lecturer/messages/delivered", headers=self.receiver, json=receipt).json()["delivered_count"], 1)
        delivered = self.sync("student", self.sender, peer_type="lecturer", peer_id=self.tutor, revision=before["revision"])
        row = next(item for item in delivered["items"] if item["id"] == mid)
        self.assertIsNotNone(row["delivered_at"])
        self.assertIsNone(row["read_at"])
        self.assertEqual(self.client.get("/lecturer/messages/unread", headers=self.receiver).json()["count"], 1)
        self.assertEqual(self.client.post("/lecturer/messages/delivered", headers=self.receiver, json=receipt).json()["delivered_count"], 0)
        self.assertEqual(self.client.post("/lecturer/messages/read", headers=self.receiver, json=receipt).json()["read_count"], 1)
        seen = self.sync("student", self.sender, peer_type="lecturer", peer_id=self.tutor, revision=delivered["revision"])
        row = next(item for item in seen["items"] if item["id"] == mid)
        self.assertIsNotNone(row["read_at"])
        self.assertIsNotNone(row["delivered_at"])
        self.assertEqual(self.client.get("/lecturer/messages/unread", headers=self.receiver).json()["count"], 0)

    def test_anonymous_thread_and_read_implies_delivery(self):
        mid = self.send(anonymous=True)["id"]
        ordinary = self.sync("lecturer", self.receiver, peer_type="student", peer_id=self.learner)
        self.assertNotIn(mid, [item["id"] for item in ordinary["items"]])
        private = self.sync("lecturer", self.receiver, anonymous_id=mid)
        self.assertEqual([item["id"] for item in private["items"]], [mid])
        self.assertIsNone(private["items"][0]["peer_id"])
        outsider = self.sync("student", self.stranger, anonymous_id=mid)
        self.assertEqual(outsider["items"], [])
        self.assertEqual(self.client.post("/lecturer/messages/read", headers=self.receiver, json={"message_ids": [mid]}).json()["read_count"], 1)
        with main.SessionLocal() as db:
            row = db.get(DirectMessage, mid)
            self.assertIsNotNone(row.read_at)
            self.assertIsNotNone(row.delivered_at)

    def test_notification_preview_and_reply_verify_original_recipient(self):
        original = self.send()
        mid = original["id"]
        target = {"account_id": self.tutor, "message_id": mid}
        preview = self.client.get("/lecturer/notifications/chat-preview", headers=self.receiver, params=target)
        self.assertEqual(preview.status_code, 200, preview.text)
        self.assertEqual(preview.json()["content"], "Hello")
        self.assertIn("no-store", preview.headers["cache-control"])
        self.assertEqual(self.client.get("/student/notifications/chat-preview", headers=self.stranger,
            params={"account_id": self.other, "message_id": mid}).status_code, 404)
        self.assertEqual(self.client.get("/lecturer/notifications/chat-preview", headers=self.receiver,
            params={"account_id": self.tutor + 1, "message_id": mid}).status_code, 403)
        with main.SessionLocal() as db:
            self.assertIsNone(db.get(DirectMessage, mid).read_at)
        self.assertEqual(self.client.post("/student/notifications/reply", headers=self.stranger,
            json={"account_id": self.other, "message_id": mid, "content": "Unauthorized"}).status_code, 404)
        self.assertEqual(self.client.post("/lecturer/notifications/reply", headers=self.receiver,
            json={**target, "account_id": self.tutor + 1, "content": "Wrong account"}).status_code, 403)
        reply = self.client.post("/lecturer/notifications/reply", headers=self.receiver, json={**target, "content": "Reply from notification"})
        self.assertEqual(reply.status_code, 200, reply.text)
        self.assertEqual(reply.json()["recipient_type"], "student")
        self.assertEqual(reply.json()["recipient_id"], self.learner)
        self.assertEqual(reply.json()["content"], "Reply from notification")
        with main.SessionLocal() as db:
            self.assertIsNotNone(db.get(DirectMessage, mid).read_at)
        anonymous = self.send(anonymous=True)["id"]
        self.assertEqual(self.client.post("/lecturer/notifications/reply", headers=self.receiver,
            json={"account_id": self.tutor, "message_id": anonymous, "content": "Do not unmask"}).status_code, 404)

    def test_replyable_android_push_is_data_only_and_private(self):
        mid = self.send()["id"]
        anonymous_mid = self.send(anonymous=True)["id"]
        token = f"fake-firebase-reply-{self.tutor}-device"
        with main.SessionLocal() as db:
            db.add(LecturerAndroidPushToken(lecturer_id=self.tutor, token=token, created_at="2026-12-25"))
            db.commit()
        sender = Mock()
        fake = SimpleNamespace(Message=lambda **values: values, Notification=lambda **values: values,
            AndroidConfig=lambda **values: values, AndroidNotification=lambda **values: values,
            send=sender, UnregisteredError=type("UnregisteredError", (Exception,), {}))
        with patch.object(main, "_firebase_app", return_value=object()), patch.object(main, "firebase_messaging", fake):
            with main.SessionLocal() as db:
                main._deliver_android_push(db, [], "New Arounus message", "You have a new message.",
                    f"/lecturers/messages?message={mid}", f"message-{mid}", lecturer_ids=[self.tutor])
                sent = sender.call_args.args[0]
                self.assertNotIn("notification", sent)
                self.assertEqual(sent["data"]["reply_message_id"], str(mid))
                self.assertEqual(sent["data"]["reply_account_id"], str(self.tutor))
                self.assertEqual(sent["data"]["reply_role"], "lecturer")
                self.assertNotIn("Hello", str(sent["data"]))
                main._deliver_android_push(db, [], "New Arounus message", "You have a new anonymous message.",
                    f"/lecturers/messages?message={anonymous_mid}", f"message-{anonymous_mid}", lecturer_ids=[self.tutor])
                sent = sender.call_args.args[0]
                self.assertIn("notification", sent)
                self.assertNotIn("reply_message_id", sent["data"])

    def test_group_notification_reply_requires_membership(self):
        group = self.client.post("/student/chat-groups", headers=self.sender, json={"name": "Study group", "members": [
            {"member_type": "lecturer", "member_id": self.tutor}]} )
        self.assertEqual(group.status_code, 200, group.text)
        gid = group.json()["id"]
        original = self.client.post(f"/student/chat-groups/{gid}/messages", headers=self.sender, json={"content": "Group question"})
        self.assertEqual(original.status_code, 200, original.text)
        mid = original.json()["id"]
        target = {"account_id": self.tutor, "group_id": gid, "group_message_id": mid}
        preview = self.client.get("/lecturer/notifications/chat-preview", headers=self.receiver, params=target)
        self.assertEqual(preview.status_code, 200, preview.text)
        self.assertEqual(preview.json()["group_name"], "Study group")
        self.assertEqual(preview.json()["content"], "Group question")
        self.assertEqual(self.client.post("/student/notifications/reply", headers=self.stranger,
            json={**target, "account_id": self.other, "content": "Not a group member"}).status_code, 404)
        response = self.client.post("/lecturer/notifications/reply", headers=self.receiver, json={**target, "content": "Group reply"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["content"], "Group reply")
        leave = self.client.post(f"/lecturer/chat-groups/{gid}/leave", headers=self.receiver)
        self.assertEqual(leave.status_code, 200, leave.text)
        self.assertEqual(self.client.post("/lecturer/notifications/reply", headers=self.receiver,
            json={**target, "content": "Former member"}).status_code, 404)
