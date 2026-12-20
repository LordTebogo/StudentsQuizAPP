"""Student quiz recommendations respect enrollment, submissions and private drafts."""
import os
import unittest

os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main
from models import Base, Student, StudentModule, Quiz, Question, Submission, QuizDraft


class StudentQuizOpportunitiesTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine)
        with self.sessions() as db:
            learner = Student(student_number="LEARN001", full_name="Learner", email="learner@example.test",
                              password_hash="unused", approved=True, active=True, created_at="2026-01-01T00:00:00Z")
            other = Student(student_number="LEARN002", full_name="Other", email="other@example.test",
                            password_hash="unused", approved=True, active=True, created_at="2026-01-01T00:00:00Z")
            db.add_all([learner, other]); db.flush()
            self.learner_id, other_id = learner.id, other.id
            db.add(StudentModule(student_id=learner.id, module_code="BIO101"))
            specs = [
                ("Older", "BIO101", "quiz", "2026-01-01T00:00:00Z", True),
                ("Newest", "BIO101", "quiz", "2026-12-20T00:00:00Z", True),
                ("Completed", "BIO101", "quiz", "2026-12-19T00:00:00Z", True),
                ("Resume", "BIO101", "quiz", "2026-01-02T00:00:00Z", True),
                ("Private module", "CHEM101", "quiz", "2026-12-21T00:00:00Z", True),
                ("Test", "BIO101", "test", "2026-12-22T00:00:00Z", True),
                ("Empty", "BIO101", "quiz", "2026-12-23T00:00:00Z", False),
            ]
            ids = []
            for title, code, kind, created, has_question in specs:
                quiz = Quiz(title=title, module_code=code, assessment_type=kind, created_at=created)
                db.add(quiz); db.flush(); ids.append(quiz.id)
                if has_question:
                    db.add(Question(quiz_id=quiz.id, q_order=0, type="mcq", question="Question?",
                                    correct_answer="A", marks=1, options_json='["A","B"]'))
            self.ids = ids
            for quiz_id in (ids[2], ids[3]):
                db.add(Submission(quiz_id=quiz_id, student_id=learner.student_number, student_name=learner.full_name,
                                  submitted_at="2026-12-01T00:00:00Z", total_score=1, max_score=1, fully_marked=True))
            db.add(QuizDraft(quiz_id=ids[3], student_id=learner.id, answers_json="[]",
                             current_question=0, updated_at="2026-12-10T00:00:00+00:00"))
            db.add(QuizDraft(quiz_id=ids[1], student_id=other_id, answers_json="[]",
                             current_question=0, updated_at="2026-12-25T00:00:00+00:00"))
            db.commit()
        def override_db():
            with self.sessions() as db:
                yield db
        main.app.dependency_overrides[main.get_db] = override_db
        self.client = TestClient(main.app)
        self.headers = {"X-Student-Token": main._issue_student_token(self.learner_id)}

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.pop(main.get_db, None)
        self.engine.dispose()

    def test_resume_first_then_newest_unattempted(self):
        response = self.client.get("/student/quiz-opportunities", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        rows = response.json()
        self.assertEqual([row["id"] for row in rows], [self.ids[3], self.ids[1], self.ids[0]])
        self.assertEqual([row["status"] for row in rows], ["resume", "new", "new"])
        self.assertNotIn("answers_json", rows[0])

    def test_all_submitted_hides_opportunities(self):
        with self.sessions() as db:
            db.query(QuizDraft).filter(QuizDraft.student_id == self.learner_id).delete()
            for quiz_id in self.ids[:2]:
                db.add(Submission(quiz_id=quiz_id, student_id="LEARN001", student_name="Learner",
                                  submitted_at="2026-12-20T00:00:00Z", total_score=1, max_score=1, fully_marked=True))
            db.commit()
        self.assertEqual(self.client.get("/student/quiz-opportunities", headers=self.headers).json(), [])

    def test_requires_student_authentication(self):
        self.assertIn(self.client.get("/student/quiz-opportunities").status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
