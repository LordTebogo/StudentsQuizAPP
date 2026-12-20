"""Availability changes preserve submissions and restrict student access."""
import os
import unittest

os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
from models import Base, Lecturer, Student, StudentModule, Quiz, Question, Submission


class QuizAvailabilityTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine)
        with self.sessions() as db:
            owner = Lecturer(full_name="Owner", email="owner@example.test", password_hash="x", approved=True, active=True, created_at="2026-01-01")
            other = Lecturer(full_name="Other", email="other@example.test", password_hash="x", approved=True, active=True, created_at="2026-01-01")
            student = Student(student_number="L1", full_name="Learner", email="learner@example.test", password_hash="x", approved=True, active=True, created_at="2026-01-01")
            db.add_all([owner, other, student]); db.flush()
            self.owner, self.other, self.student = owner.id, other.id, student.id
            db.add(StudentModule(student_id=student.id, module_code="BIO101"))
            quiz = Quiz(title="Practice", module_code="BIO101", lecturer_id=owner.id, created_at="2026-01-01")
            db.add(quiz); db.flush(); self.quiz = quiz.id
            db.add(Question(quiz_id=quiz.id, q_order=0, type="short", question="What?", correct_answer="A", marks=1))
            db.add(Submission(quiz_id=quiz.id, student_id="L1", student_name="Learner", submitted_at="2026-01-01", fully_marked=False))
            db.commit()
        def override_db():
            with self.sessions() as db:
                yield db
        main.app.dependency_overrides[main.get_db] = override_db
        self.client = TestClient(main.app)
        self.owner_headers = {"X-Lecturer-Token": main._issue_lecturer_token(self.owner)}
        self.other_headers = {"X-Lecturer-Token": main._issue_lecturer_token(self.other)}
        self.student_headers = {"X-Student-Token": main._issue_student_token(self.student)}

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.pop(main.get_db, None)
        self.engine.dispose()

    def test_owner_can_toggle_without_losing_work(self):
        path = f"/lecturer/quizzes/{self.quiz}/availability"
        self.assertEqual(self.client.patch(path, headers=self.other_headers, json={"is_active": False}).status_code, 404)
        self.assertEqual(self.client.patch(path, headers=self.owner_headers, json={"is_active": False}).status_code, 200)
        self.assertEqual(self.client.get("/student/quizzes/by-module/BIO101", headers=self.student_headers).json(), [])
        self.assertEqual(self.client.get(f"/student/quiz/{self.quiz}", headers=self.student_headers).status_code, 404)
        self.assertEqual(self.client.get(f"/student/quiz/{self.quiz}/draft", headers=self.student_headers).status_code, 404)
        self.assertEqual(self.client.get("/student/quiz-modules", headers=self.student_headers).json()[0]["quiz_count"], 0)
        row = self.client.get("/quizzes", headers=self.owner_headers).json()[0]
        self.assertFalse(row["is_active"])
        self.assertEqual(row["pending_count"], 1)
        self.assertEqual(len(self.client.get(f"/lecturer/quiz/{self.quiz}/submissions", headers=self.owner_headers).json()), 1)
        self.assertEqual(self.client.patch(path, headers=self.owner_headers, json={"is_active": True}).status_code, 200)
        self.assertEqual(self.client.get(f"/student/quiz/{self.quiz}", headers=self.student_headers).status_code, 200)


if __name__ == "__main__":
    unittest.main()
