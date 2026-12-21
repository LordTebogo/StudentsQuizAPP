import io
import json
import os
import tempfile
import unittest
import urllib.error
from unittest.mock import patch

_database = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_database.close()
os.environ["DATABASE_URL"] = "sqlite:///" + _database.name.replace("\\", "/")
os.environ["SMTP_HOST"] = ""

import main


def items(count):
    return [{"question_id": n, "max_marks": 5, "question": "Question", "student_answer": "Answer"}
            for n in range(count)]


def suggest(prompt, lecturer_id, provider):
    batch = json.loads(prompt.split("\n", 1)[1])
    return json.dumps({"suggestions": [{"question_id": item["question_id"], "awarded_marks": 3,
                                        "reason": "Partial credit"} for item in batch]})


class AIMarkingTest(unittest.TestCase):
    def test_batches_and_validates_all_answers(self):
        with patch.object(main, "_call_ai_marking", side_effect=suggest) as call:
            result = main._suggest_mark_batches(items(19), 1, ["gemini"])
        self.assertEqual(call.call_count, 3)
        self.assertEqual(len(result["suggestions"]), 19)
        self.assertNotIn("warning", result)

    def test_falls_back_and_skips_limited_provider(self):
        def call(prompt, lecturer_id, provider):
            if provider == "gemini":
                raise main.HTTPException(429, "Gemini limited")
            return suggest(prompt, lecturer_id, provider)
        with patch.object(main, "_call_ai_marking", side_effect=call) as mocked:
            result = main._suggest_mark_batches(items(12), 1, ["gemini", "openai"])
        self.assertEqual([c.args[2] for c in mocked.call_args_list], ["gemini", "openai", "openai"])
        self.assertEqual(len(result["suggestions"]), 12)

    def test_partial_and_total_failure(self):
        def call(prompt, lecturer_id, provider):
            if json.loads(prompt.split("\n", 1)[1])[0]["question_id"]:
                raise main.HTTPException(429, "Limited")
            return suggest(prompt, lecturer_id, provider)
        with patch.object(main, "_call_ai_marking", side_effect=call):
            result = main._suggest_mark_batches(items(12), 1, ["gemini"])
        self.assertEqual(len(result["suggestions"]), 8)
        self.assertIn("warning", result)
        with patch.object(main, "_call_ai_marking", side_effect=main.HTTPException(429, "Limited")):
            with self.assertRaises(main.HTTPException) as error:
                main._suggest_mark_batches(items(1), 1, ["gemini"])
        self.assertEqual(error.exception.status_code, 429)

    def test_quota_error_does_not_expose_provider_body(self):
        exc = urllib.error.HTTPError("https://example.test", 429, "limited", {}, io.BytesIO(
            b'{"error":{"code":"insufficient_quota","message":"private data"}}'))
        error = main._marking_http_error("openai", exc)
        self.assertIn("billing quota", error.detail)
        self.assertNotIn("private data", error.detail)


if __name__ == "__main__":
    unittest.main()
