import os
import unittest
from unittest.mock import patch

os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
from models import Base, Lecturer, LecturerModule, Student, StudentModule


class ModuleLiveClassroomTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine)
        with self.sessions() as db:
            tutors = [Lecturer(full_name=name, email=name + "@example.test", password_hash="x",
                               approved=True, active=True, created_at="2026-01-01")
                      for name in ("Alice", "Bob", "Carol")]
            learner = Student(student_number="L1", full_name="Learner", email="learner@example.test",
                              password_hash="x", approved=True, active=True, created_at="2026-01-01")
            db.add_all(tutors + [learner]); db.flush()
            self.tutors = [t.id for t in tutors]
            self.student = learner.id
            for tutor, code in zip(tutors, ("BIO101", "BIO101", "CHE101")):
                db.add(LecturerModule(lecturer_id=tutor.id, module_code=code))
            for code in ("BIO101", "CHE101"):
                db.add(StudentModule(student_id=learner.id, module_code=code))
            db.commit()
        def override_db():
            with self.sessions() as db:
                yield db
        main.app.dependency_overrides[main.get_db] = override_db
        self.session_patch = patch.object(main, "SessionLocal", self.sessions)
        self.session_patch.start()
        self.client = TestClient(main.app)
        self.headers = [{"X-Lecturer-Token": main._issue_lecturer_token(t)} for t in self.tutors]
        self.student_headers = {"X-Student-Token": main._issue_student_token(self.student)}

    def tearDown(self):
        self.client.close()
        self.session_patch.stop()
        main.app.dependency_overrides.pop(main.get_db, None)
        main._live_rooms.clear()
        self.engine.dispose()

    def create(self, tutor, module, guests=False):
        response = self.client.post("/lecturer/live-classrooms", headers=self.headers[tutor],
                                    json={"module_code": module, "allow_guests": guests})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["room"]

    def test_module_permissions_and_discovery(self):
        denied = self.client.post("/lecturer/live-classrooms", headers=self.headers[0],
                                  json={"module_code": "CHE101"})
        self.assertEqual(denied.status_code, 403)
        alice = self.create(0, "BIO101")
        bob = self.create(1, "BIO101")
        carol = self.create(2, "CHE101")
        path = f"/student/live-classrooms/BIO101/{self.tutors[0]}"
        self.assertIsNone(self.client.get(path, headers=self.student_headers).json()["selected"])
        for room, tutor in zip((bob, carol), self.tutors[1:]):
            main._live_rooms[room] = {"host": {"role": "lecturer", "account_id": tutor}}
        result = self.client.get(path, headers=self.student_headers).json()
        self.assertIsNone(result["selected"])
        self.assertEqual([r["room"] for r in result["alternatives"]], [bob, carol])
        main._live_rooms[alice] = {"host": {"role": "lecturer", "account_id": self.tutors[0]}}
        self.assertEqual(self.client.get(path, headers=self.student_headers).json()["selected"]["room"], alice)

    def test_module_code_is_stable_and_discovery_is_scoped(self):
        first = self.create(0, "BIO101")
        self.assertEqual(first, self.create(0, "BIO101", True))
        other_tutor = self.create(1, "BIO101")
        other_module = self.create(2, "CHE101")
        for room, tutor in zip((first, other_tutor, other_module), self.tutors):
            main._live_rooms[room] = {"host": {"role": "lecturer", "account_id": tutor}}
        result = self.client.get("/student/live-classrooms/BIO101", headers=self.student_headers).json()
        self.assertIsNone(result["selected"])
        self.assertEqual({s["room"] for s in result["alternatives"]}, {first, other_tutor, other_module})
        self.assertEqual(self.client.get("/student/live-classrooms/PHY101", headers=self.student_headers).status_code, 403)
        invite = self.client.get(f"/live/classrooms/by-module/BIO101/{self.tutors[0]}")
        self.assertEqual(invite.json()["room"], first)
        self.assertTrue(invite.json()["allow_guests"])
        with self.sessions() as db:
            db.query(StudentModule).filter(StudentModule.student_id == self.student,
                                           StudentModule.module_code == "CHE101").delete()
            db.commit()
        sessions = self.client.get("/student/live-classrooms", headers=self.student_headers).json()["sessions"]
        self.assertNotIn(other_module, {item["room"] for item in sessions})

    def test_guest_invitation_and_socket_access(self):
        closed = self.create(0, "BIO101")
        opened = self.create(1, "BIO101", True)
        self.assertEqual(self.client.post(f"/live/classrooms/{opened}/guest").status_code, 403)
        with self.client.websocket_connect(f"/ws/live/{closed}") as host:
            host.send_json({"role": "lecturer", "token": self.headers[0]["X-Lecturer-Token"]})
            self.assertEqual(host.receive_json()["type"], "welcome")
            self.assertEqual(self.client.post(f"/live/classrooms/{closed}/guest").status_code, 403)
            with self.client.websocket_connect(f"/ws/live/{opened}") as host2:
                host2.send_json({"role": "lecturer", "token": self.headers[1]["X-Lecturer-Token"]})
                self.assertEqual(host2.receive_json()["type"], "welcome")
                token = self.client.post(f"/live/classrooms/{opened}/guest").json()["token"]
                with self.client.websocket_connect(f"/ws/live/{opened}") as guest:
                    guest.send_json({"role": "guest", "token": token})
                    self.assertEqual(guest.receive_json()["type"], "welcome")
                with self.client.websocket_connect(f"/ws/live/{closed}") as wrong:
                    wrong.send_json({"role": "guest", "token": token})
                    self.assertEqual(wrong.receive_json()["type"], "error")

    def test_student_cannot_join_inactive_or_unenrolled_room(self):
        room = self.create(0, "BIO101")
        with self.client.websocket_connect(f"/ws/live/{room}") as student:
            student.send_json({"role": "student", "token": self.student_headers["X-Student-Token"]})
            self.assertEqual(student.receive_json()["type"], "error")
        with self.sessions() as db:
            db.query(StudentModule).filter(StudentModule.student_id == self.student,
                                           StudentModule.module_code == "BIO101").delete()
            db.commit()
        main._live_rooms[room] = {"host": {"role": "lecturer", "account_id": self.tutors[0]}}
        with self.client.websocket_connect(f"/ws/live/{room}") as student:
            student.send_json({"role": "student", "token": self.student_headers["X-Student-Token"]})
            self.assertEqual(student.receive_json()["type"], "error")

    def test_livekit_token_uses_module_and_enforces_access(self):
        room = self.create(0, "BIO101", True)
        config = {"LIVEKIT_URL": "wss://example.test", "LIVEKIT_API_KEY": "test-key",
                  "LIVEKIT_API_SECRET": "test-secret-with-at-least-32-characters"}
        with patch.dict(os.environ, config):
            denied = self.client.post("/live/token", headers=self.student_headers, data={"room_code": room})
            self.assertEqual(denied.status_code, 409)
            host = self.client.post("/live/token", headers=self.headers[0], data={"room_code": room})
            self.assertEqual(host.status_code, 200, host.text)
            self.assertEqual(host.json()["module_code"], "BIO101")
            main._live_rooms[room] = {"host": {"role": "lecturer", "account_id": self.tutors[0]}}
            student = self.client.post("/live/token", headers=self.student_headers, data={"room_code": room})
            self.assertEqual(student.status_code, 200, student.text)
            guest_token = self.client.post(f"/live/classrooms/{room}/guest").json()["token"]
            guest = self.client.post("/live/token", headers={"X-Live-Guest-Token": guest_token},
                                     data={"room_code": room})
            self.assertEqual(guest.status_code, 200, guest.text)
            other = self.client.post("/live/token", headers=self.headers[1], data={"room_code": room})
            self.assertEqual(other.status_code, 403)


if __name__ == "__main__":
    unittest.main()
