"""Tutor-owned lesson management and unique video viewer checks."""
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

_database_file = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_database_file.close()
os.environ["DATABASE_URL"] = "sqlite:///" + _database_file.name.replace("\\", "/")
os.environ["CLOUDINARY_CLOUD_NAME"] = "test-cloud"
os.environ["CLOUDINARY_API_KEY"] = "test-key"
os.environ["CLOUDINARY_API_SECRET"] = "test-secret"

import main  # noqa: E402
import cloudinary_utils  # noqa: E402
from models import Lecturer, LecturerModule, Lesson, LessonAnswer, LessonComment, LessonQuestion, LessonSubmission, LessonView, Quiz, Submission, Student, StudentModule  # noqa: E402


class LessonManagementTest(unittest.TestCase):
    def test_student_session_can_refresh(self):
        response = self.client.post("/students/session/refresh", headers=self.student_headers)
        self.assertEqual(response.status_code, 200)
        renewed = response.json()["token"]
        self.assertEqual(main._student_id_from_token(renewed), self.student_id)
        self.assertEqual(self.client.post("/students/session/refresh", headers={"X-Student-Token": "invalid"}).status_code, 401)

    @classmethod
    def setUpClass(cls):
        with main.SessionLocal() as db:
            owner = Lecturer(full_name="Owner", email="owner@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            other = Lecturer(full_name="Other", email="other@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            student = Student(student_number="LEARN001", full_name="Learner", email="learner@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            second_student = Student(student_number="LEARN002", full_name="Second learner", email="second@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            db.add_all([owner, other, student, second_student]); db.flush()
            db.add_all([StudentModule(student_id=student.id, module_code="BIO101"), StudentModule(student_id=second_student.id, module_code="BIO101")])
            db.add_all([LecturerModule(lecturer_id=owner.id, module_code="BIO101"), LecturerModule(lecturer_id=owner.id, module_code="CHEMISTRY"), LecturerModule(lecturer_id=other.id, module_code="BIO101")])
            db.commit()
            cls.owner_id, cls.other_id, cls.student_id, cls.second_student_id = owner.id, other.id, student.id, second_student.id
        cls.client = TestClient(main.app)
        cls.owner_headers = {"X-Lecturer-Token": main._issue_lecturer_token(cls.owner_id)}
        cls.other_headers = {"X-Lecturer-Token": main._issue_lecturer_token(cls.other_id)}
        cls.student_headers = {"X-Student-Token": main._issue_student_token(cls.student_id)}

    def setUp(self):
        with main.SessionLocal() as db:
            lesson = Lesson(title="Original", description="Description", module_code="BIO101", lecturer_id=self.owner_id, video_url="https://example.test/video.mp4", created_at="2026-10-01T00:00:00Z")
            db.add(lesson); db.flush()
            db.add(LessonQuestion(lesson_id=lesson.id, q_order=0, type="mcq", question="Old question?", options_json='["A", "B"]', correct_answer="A", marks=1))
            db.commit()
            self.lesson_id = lesson.id

    def test_module_index_counts_and_search_are_limited_to_enrolled_modules(self):
        with main.SessionLocal() as db:
            for code in ("BIO101", "CHEMISTRY"):
                db.add(Quiz(title=f"Practice {code}", topic="Enzymes", module_code=code,
                            lecturer_id=self.owner_id, created_at="2026-10-01T00:00:00Z"))
            db.commit()
            quiz_count = db.query(Quiz).filter_by(module_code="BIO101").count()
            lesson_count = db.query(Lesson).filter_by(module_code="BIO101").count()
        response = self.client.get("/student/quiz-modules", headers=self.student_headers)
        self.assertEqual(response.status_code, 200)
        modules = {row["module_code"]: row for row in response.json()}
        self.assertNotIn("CHEMISTRY", modules)
        module = modules["BIO101"]
        self.assertEqual(module["quiz_count"], quiz_count)
        self.assertEqual(module["lesson_count"], lesson_count)
        self.assertIn("Practice BIO101", module["search_terms"])
        self.assertIn("Enzymes", module["search_terms"])
        self.assertIn("Original", module["search_terms"])
        self.assertNotIn("Practice CHEMISTRY", module["search_terms"])
        self.assertNotIn("Description", module["search_terms"])
        self.assertTrue(any(item["title"] == "Practice BIO101" and item["type"] == "quiz"
                            for item in module["search_items"]))
        self.assertTrue(any(item["title"] == "Original" and item["type"] == "lesson"
                            for item in module["search_items"]))
        self.assertFalse(any(item["title"] == "Practice CHEMISTRY"
                             for item in module["search_items"]))

    def test_quiz_subject_correction_requires_owner_and_no_submissions(self):
        with main.SessionLocal() as db:
            quiz = Quiz(title="Chemistry review", module_code="BIO101", lecturer_id=self.owner_id, created_at="2026-10-01T00:00:00Z")
            db.add(quiz); db.commit(); quiz_id = quiz.id
        path = f"/lecturer/quizzes/{quiz_id}/module"
        self.assertEqual(self.client.patch(path, headers=self.other_headers, json={"module_code":"BIO101"}).status_code, 404)
        self.assertEqual(self.client.patch(path, headers=self.owner_headers, json={"module_code":"PHYSICS"}).status_code, 403)
        corrected = self.client.patch(path, headers=self.owner_headers, json={"module_code":"CHEMISTRY"})
        self.assertEqual((corrected.status_code, corrected.json().get("module_code")), (200, "CHEMISTRY"))
        with main.SessionLocal() as db:
            db.add(Submission(quiz_id=quiz_id, student_id="LEARN001", student_name="Learner", submitted_at="2026-10-01T00:00:00Z"))
            db.commit()
        self.assertEqual(self.client.patch(path, headers=self.owner_headers, json={"module_code":"BIO101"}).status_code, 409)

    def test_clean_page_urls_and_legacy_redirects(self):
        for clean in ("/learning", "/learning/guide", "/students", "/lecturers/lessons", "/tools/media", "/trust"):
            self.assertEqual(self.client.get(clean).status_code, 200, clean)
        for old, clean in (("/static/academics.html", "/learning"), ("/static/media_compressor.html", "/tools/media")):
            response = self.client.get(old + "?source=bookmark", follow_redirects=False)
            self.assertEqual(response.status_code, 308)
            self.assertEqual(response.headers["location"], clean + "?source=bookmark")

    def test_unique_views_and_owner_only_management(self):
        view_path = f"/student/lessons/{self.lesson_id}/view"
        self.assertEqual(self.client.post(view_path, headers=self.student_headers).status_code, 200)
        self.assertEqual(self.client.post(view_path, headers=self.student_headers).status_code, 200)
        lessons = self.client.get("/lecturer/lessons", headers=self.owner_headers).json()
        self.assertEqual((lessons[0]["unique_viewers"], lessons[0]["video_starts"]), (1, 2))
        self.assertEqual(self.client.post(view_path, headers={"X-Student-Token": main._issue_student_token(self.second_student_id)}).status_code, 200)
        lessons = self.client.get("/lecturer/lessons", headers=self.owner_headers).json()
        self.assertEqual((lessons[0]["unique_viewers"], lessons[0]["video_starts"]), (2, 3))
        self.assertEqual(lessons[0]["question_count"], 1)
        self.assertEqual(self.client.get("/lecturer/lessons", headers=self.other_headers).json(), [])
        edit_path = f"/lecturer/lesson/{self.lesson_id}/edit"
        self.assertEqual(self.client.get(edit_path, headers=self.other_headers).status_code, 404)
        self.assertEqual(self.client.put(edit_path, headers=self.other_headers, json={"title":"Taken", "questions":[]}).status_code, 404)
        self.assertEqual(self.client.delete(f"/lecturer/lesson/{self.lesson_id}", headers=self.other_headers).status_code, 404)

    def test_shared_subject_lists_tutors_and_counts_only_own_lesson_activity(self):
        response = self.client.get('/student/module-tutors/BIO101', headers=self.student_headers)
        self.assertEqual(response.status_code, 200)
        tutors = {item['id']: item for item in response.json()}
        self.assertIn(self.owner_id, tutors)
        self.assertIn(self.other_id, tutors)
        self.assertGreaterEqual(tutors[self.owner_id]['lesson_count'], 1)
        self.assertEqual(self.client.post(f'/student/lessons/{self.lesson_id}/view', headers=self.student_headers).status_code, 200)
        owner = self.client.get('/lecturer/learning-activity', headers=self.owner_headers).json()
        other = self.client.get('/lecturer/learning-activity', headers=self.other_headers).json()
        self.assertGreaterEqual(owner['enrolled_students'], 2)
        self.assertGreaterEqual(owner['viewing_my_lessons'], 1)
        self.assertEqual(other['viewing_my_lessons'], 0)

    def test_learner_adds_a_new_level_without_losing_enrolled_modules(self):
        response = self.client.post('/student/modules/add', headers=self.student_headers,
                                    json={'module_codes': ['ARU-ML-BCH-Y1']})
        self.assertEqual(response.status_code, 200)
        self.assertIn('BIO101', response.json()['module_codes'])
        self.assertIn('ARU-ML-BCH-Y1', response.json()['module_codes'])
        next_level = self.client.post('/student/modules/add', headers=self.student_headers,
                                      json={'module_codes': ['ARU-ML-BCH-Y2']})
        self.assertEqual(next_level.status_code, 200)
        self.assertIn('ARU-ML-BCH-Y1', next_level.json()['module_codes'])
        self.assertIn('ARU-ML-BCH-Y2', next_level.json()['module_codes'])

    def test_edit_questions_then_protect_submitted_answers(self):
        path = f"/lecturer/lesson/{self.lesson_id}/edit"
        current = self.client.get(path, headers=self.owner_headers)
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["questions"][0]["correct_answer"], "A")
        payload = {"title":"Updated", "description":"New notes", "questions":[{"type":"short", "question":"New question?", "correct_answer":"yes", "marks":2}]}
        self.assertEqual(self.client.put(path, headers=self.owner_headers, json=payload).status_code, 200)
        updated = self.client.get(path, headers=self.owner_headers).json()
        self.assertEqual((updated["title"], updated["questions"][0]["question"]), ("Updated", "New question?"))
        with main.SessionLocal() as db:
            submission = LessonSubmission(lesson_id=self.lesson_id, student_id="LEARN001", student_name="Learner", submitted_at="2026-10-01T00:00:00Z", total_score=0, max_score=2, fully_marked=False)
            db.add(submission); db.flush()
            question = db.query(LessonQuestion).filter_by(lesson_id=self.lesson_id).one()
            db.add_all([
                LessonAnswer(submission_id=submission.id, question_id=question.id, answer_text="yes", awarded_marks=2, marked=True),
                LessonComment(lesson_id=self.lesson_id, author_name="Learner", comment_text="Thanks", created_at="2026-10-01T00:00:00Z"),
                LessonView(lesson_id=self.lesson_id, student_account_id=self.student_id, first_viewed_at="2026-10-01T00:00:00Z", last_viewed_at="2026-10-01T00:00:00Z", view_count=1),
            ])
            db.commit()
        self.assertEqual(self.client.put(path, headers=self.owner_headers, json=payload).status_code, 409)
        with patch.object(main, "delete_lesson_video_variants", return_value=True) as delete_media:
            deleted = self.client.delete(f"/lecturer/lesson/{self.lesson_id}", headers=self.owner_headers)
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.json()["media_deleted"])
        delete_media.assert_called_once()
        self.assertEqual(self.client.get(path, headers=self.owner_headers).status_code, 404)
        with main.SessionLocal() as db:
            self.assertEqual(db.query(LessonAnswer).count(), 0)
            self.assertEqual(db.query(LessonComment).count(), 0)
            self.assertEqual(db.query(LessonView).count(), 0)

    def test_cloudinary_cleanup_only_targets_managed_lesson_uploads(self):
        premium = '{"public_id":"lesson_videos/BIO101/premium/secret","format":"mp4"}'
        free = "https://res.cloudinary.com/test-cloud/video/upload/v123/lesson_videos/BIO101/free/public.mp4"
        with patch.object(cloudinary_utils.cloudinary.uploader, "destroy", return_value={"result":"ok"}) as destroy:
            self.assertTrue(cloudinary_utils.delete_lesson_video_variants(free, premium))
        self.assertEqual(destroy.call_count, 2)
        with patch.object(cloudinary_utils.cloudinary.uploader, "destroy") as destroy:
            self.assertFalse(cloudinary_utils.delete_lesson_video_variants("https://other.test/video.mp4", None))
            destroy.assert_not_called()

    def test_app_guide_is_available_to_every_learner(self):
        with main.SessionLocal() as db:
            learner = Student(student_number="GUIDE001", full_name="New learner", email="guide@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            tutorial = Lesson(title="Getting started", description="Arounus walkthrough", module_code="AROUNUS", video_url="https://example.test/tutorial.mp4", created_at="2026-10-01T00:00:00Z")
            db.add_all([learner, tutorial]); db.commit()
            learner_id, tutorial_id = learner.id, tutorial.id
        headers = {"X-Student-Token": main._issue_student_token(learner_id)}
        try:
            modules = self.client.get("/student/modules", headers=headers).json()
            self.assertIn("AROUNUS", modules["module_codes"])
            self.assertFalse(modules["completed"])
            enrollment = self.client.get("/student/module-enrollment", headers=headers).json()
            self.assertNotIn("AROUNUS", [item["module_code"] for item in enrollment["available_modules"]])
            video_modules = self.client.get("/student/lesson-modules", headers=headers).json()
            self.assertEqual(video_modules[0], {"module_code": "AROUNUS", "lesson_count": 1, "is_app_guide": True})
            lessons = self.client.get("/student/lessons?module_code=AROUNUS", headers=headers).json()
            self.assertEqual([item["id"] for item in lessons], [tutorial_id])
            self.assertEqual(self.client.get(f"/student/lesson/{tutorial_id}", headers=headers).status_code, 200)
        finally:
            with main.SessionLocal() as db:
                db.query(Lesson).filter(Lesson.id == tutorial_id).delete()
                db.query(Student).filter(Student.id == learner_id).delete()
                db.commit()

    def test_username_suggestion_skips_an_existing_learner(self):
        with main.SessionLocal() as db:
            taken = Student(student_number="ALICE-100000", full_name="Taken", email="taken-name@example.test", password_hash="unused", approved=True, active=True, created_at="2026-10-01T00:00:00Z")
            db.add(taken); db.commit()
        try:
            with patch.object(main.secrets, "randbelow", side_effect=[0, 1]):
                response = self.client.post("/students/username-suggestion", json={"full_name": "Alice"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["username"], "ALICE-100001")
            self.assertEqual(response.headers["cache-control"], "no-store")
        finally:
            with main.SessionLocal() as db:
                db.query(Student).filter(Student.student_number == "ALICE-100000").delete()
                db.commit()


if __name__ == "__main__":
    unittest.main()
