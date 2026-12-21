import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"


class ArounusInterfaceTests(unittest.TestCase):
    def test_secondary_pages_load_shared_presentation(self):
        for page in STATIC.glob("*.html"):
            if page.name in {"site-footer.html", "student.html", "lecturer.html"}:
                continue
            with self.subTest(page=page.name):
                html = page.read_text(encoding="utf-8")
                head = html.split("</head>", 1)[0]
                self.assertEqual(head.count("/static/arounus-interface.css?v=1"), 1)
                self.assertEqual(head.count("/static/arounus-interface.js?v=1"), 1)
                self.assertRegex(html, r'<body\b[^>]*class="[^"]*\barounus-interface\b')

    def test_primary_workspaces_keep_their_own_presentation(self):
        for name in ("student.html", "lecturer.html"):
            with self.subTest(page=name):
                html = (STATIC / name).read_text(encoding="utf-8")
                self.assertNotIn("arounus-interface.css", html)

    def test_listing_and_offline_assets_are_integrated(self):
        main = (ROOT / "main.py").read_text(encoding="utf-8")
        worker = (STATIC / "service-worker.js").read_text(encoding="utf-8")
        self.assertIn('/static/arounus-interface.css?v=1', main)
        self.assertIn('<body class="arounus-interface">', main)
        for asset in ("arounus-interface.css?v=1", "arounus-interface.js?v=1"):
            self.assertIn('/static/' + asset, worker)
            self.assertTrue((STATIC / asset.split("?")[0]).is_file())

    def test_market_heading_remains_available_to_filters(self):
        html = (STATIC / "index.html").read_text(encoding="utf-8")
        script = (STATIC / "campus-home.js").read_text(encoding="utf-8")
        self.assertRegex(html, r'<h1\s+id="resultsTitle">')
        self.assertRegex(script, r"\$\('resultsTitle'\)\.textContent\s*=")


if __name__ == "__main__":
    unittest.main()
