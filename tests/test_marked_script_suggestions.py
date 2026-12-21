import io
import os
import tempfile
import unittest
from unittest.mock import patch

_database = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_database.close()
os.environ["DATABASE_URL"] = "sqlite:///" + _database.name.replace("\\", "/")
os.environ["SMTP_HOST"] = ""

import main
from pypdf import PdfReader
from sqlalchemy import create_engine, inspect, text


class MarkedScriptSuggestionsTest(unittest.TestCase):
    def test_save_and_print_suggestion(self):
        with main.SessionLocal() as db:
            tutor = main.Lecturer(full_name="Tutor", email="suggestion-test@example.test",
                                  password_hash="unused", created_at="2026-12-21")
            db.add(tutor); db.flush()
            quiz = main.Quiz(title="Enzymes", lecturer_id=tutor.id, created_at="2026-12-21")
            db.add(quiz); db.flush()
            question = main.Question(quiz_id=quiz.id, q_order=1, type="long", question="Explain lactase", marks=9)
            submission = main.Submission(quiz_id=quiz.id, student_id="123", student_name="Student",
                                         submitted_at="2026-12-21", max_score=9)
            db.add_all([question, submission]); db.flush()
            answer = main.Answer(submission_id=submission.id, question_id=question.id, answer_text="A response")
            db.add(answer); db.commit()
            payload = main.MarkSubmissionRequest(marks=[main.LongAnswerMark(
                question_id=question.id, awarded_marks=6, suggestion="Part (b) needs clarification & detail.")])
            result = main.mark_answers(submission.id, payload, tutor, db)
            self.assertTrue(result["fully_marked"])
            db.refresh(answer)
            self.assertEqual(answer.suggestion, "Part (b) needs clarification & detail.")
            self.assertEqual(main.get_submission_detail(submission.id, tutor, db)["answers"][0]["suggestion"], answer.suggestion)
            output = io.BytesIO()
            doc = main.SimpleDocTemplate(output)
            doc.build(main.build_submission_pdf(db, submission.id, main.build_pdf_stylesheet()))
            text_content = "\n".join(page.extract_text() for page in PdfReader(output).pages)
            self.assertIn("Suggestion:", text_content)
            self.assertIn("Part (b) needs clarification & detail.", text_content)
            self.assertNotIn("AI suggestion", text_content)
            submission.fully_marked = False
            db.commit()
            flow = main.build_submission_pdf(db, submission.id, main.build_pdf_stylesheet())
            self.assertFalse(any("Part (b)" in getattr(item, "text", "") for item in flow))
            main.mark_answers(submission.id, main.MarkSubmissionRequest(marks=[main.LongAnswerMark(
                question_id=question.id, awarded_marks=7, suggestion="")]), tutor, db)
            db.refresh(answer)
            self.assertIsNone(answer.suggestion)

    def test_existing_answers_table_is_upgraded(self):
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE answers (id INTEGER PRIMARY KEY, answer_text TEXT)"))
            conn.execute(text("INSERT INTO answers VALUES (1, 'existing')"))
        with patch.object(main, "engine", engine):
            main.ensure_answer_suggestion_schema()
            main.ensure_answer_suggestion_schema()
        self.assertIn("suggestion", {column["name"] for column in inspect(engine).get_columns("answers")})
        with engine.connect() as conn:
            self.assertEqual(conn.execute(text("SELECT answer_text, suggestion FROM answers")).one(), ("existing", None))
        engine.dispose()
