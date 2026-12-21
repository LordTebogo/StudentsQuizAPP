import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "static"


class SharedFooterTest(unittest.TestCase):
    def test_pages_use_current_shared_footer(self):
        pages = [p for p in STATIC.glob("*.html") if p.name != "site-footer.html"]
        for page in pages:
            with self.subTest(page=page.name):
                html = page.read_text(encoding="utf-8")
                self.assertIn('class="site-footer arounus-footer"', html)
                self.assertIn("/static/site-footer.css?v=2", html)
                self.assertNotIn("/static/site-footer.css?v=1", html)

    def test_dynamic_listing_and_offline_assets_use_current_styles(self):
        self.assertIn("/static/site-footer.css?v=2", (ROOT / "main.py").read_text(encoding="utf-8"))
        self.assertIn("/static/site-footer.css?v=2", (STATIC / "service-worker.js").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
