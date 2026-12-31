import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import app as portfolio_app


class PortfolioAppTests(unittest.TestCase):
    def setUp(self):
        self.client = portfolio_app.app.test_client()
        with portfolio_app._cache_lock:
            portfolio_app.cache["github"] = {"data": None, "timestamp": None}
            portfolio_app.cache["leetcode"] = {"data": None, "timestamp": None}
        with portfolio_app._rate_lock:
            portfolio_app._chat_hits.clear()

    def test_all_pages_return_200_and_security_headers(self):
        routes = ["/", "/projects", "/skills", "/activity", "/dashboard", "/journey", "/contact", "/resume", "/cv_raw"]
        for route in routes:
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, f"Route {route} failed")
            self.assertIn("Content-Security-Policy", res.headers)
            self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
            self.assertEqual(res.headers.get("X-Frame-Options"), "SAMEORIGIN")
            self.assertEqual(res.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin")

    def test_404_handler(self):
        res = self.client.get("/does-not-exist")
        self.assertEqual(res.status_code, 404)

    def test_status_endpoint(self):
        res = self.client.get("/api/status")
        self.assertEqual(res.status_code, 200)
        body = res.get_json()
        self.assertEqual(body["status"], "success")
        self.assertEqual(body["data"]["copilot"], "online")

    def test_github_partial_failure_is_reported_honestly(self):
        fake_bundle = (
            {"ok": True, "data": {"login": "rajmaheshwari3001-dev", "public_repos": 10}, "error_code": None},
            {"ok": False, "data": [], "error_code": "GITHUB_RATE_LIMITED"},
            {"ok": False, "data": {"repos": [], "languages": {}}, "error_code": "GITHUB_RATE_LIMITED"},
        )
        with patch.object(portfolio_app, "get_github_bundle", return_value=fake_bundle):
            res = self.client.get("/api/activity/github")
        self.assertEqual(res.status_code, 200)
        body = res.get_json()
        self.assertTrue(body["success"])
        self.assertEqual(body["data"]["status"], "partial")
        self.assertEqual(set(body["data"]["partial_errors"]), {"activity", "repos"})
        # Partial outages must not be pinned in cache.
        self.assertFalse(portfolio_app.is_cache_valid("github"))

    def test_github_error_falls_back_to_stale_cache(self):
        import datetime

        with portfolio_app._cache_lock:
            portfolio_app.cache["github"] = {
                "data": {"profile": {"login": "raj"}, "repos": [], "languages": {}, "activity": [], "status": "connected"},
                "timestamp": datetime.datetime.now() - datetime.timedelta(seconds=portfolio_app.CACHE_TTL + 60),
            }
        fail_bundle = (
            {"ok": False, "data": None, "error_code": "GITHUB_UNREACHABLE"},
            {"ok": False, "data": [], "error_code": "GITHUB_UNREACHABLE"},
            {"ok": False, "data": {"repos": [], "languages": {}}, "error_code": "GITHUB_UNREACHABLE"},
        )
        with patch.object(portfolio_app, "get_github_bundle", return_value=fail_bundle):
            res = self.client.get("/api/activity/github")
        body = res.get_json()
        self.assertEqual(body["status"], "stale")
        self.assertTrue(body["cached"])

    def test_chat_validation_rate_limit_and_action_whitelist(self):
        self.assertEqual(self.client.post("/api/chat", json={"messages": []}).status_code, 400)
        self.assertEqual(self.client.post("/api/chat", data="x" * 70000, content_type="application/json").status_code, 413)

        clean, actions = portfolio_app.extract_actions(
            'Hi <button class="copilot-action" data-action="navigate" data-target="#evil">Evil</button>'
            '<button class="copilot-action" data-action="navigate" data-target="#projects">Projects</button>'
        )
        self.assertEqual(len(actions), 1)
        self.assertEqual(actions[0]["target"], "#projects")

        codes = [
            self.client.post("/api/chat", json={"messages": [{"role": "user", "content": "hi"}]}).status_code
            for _ in range(portfolio_app.CHAT_RATE_LIMIT_REQUESTS + 1)
        ]
        self.assertEqual(codes[-1], 429)

    def test_contact_validation_honeypot_and_success(self):
        bad = self.client.post("/api/contact", json={"name": "A", "email": "bad", "message": "short"})
        self.assertEqual(bad.status_code, 400)
        self.assertIn("fields", bad.get_json())

        hp = self.client.post("/api/contact", json={"name": "Bot", "email": "b@b.com", "message": "hello world!", "website": "http://spam"})
        self.assertEqual(hp.status_code, 200)
        self.assertNotIn("mailto", hp.get_json())

        ok = self.client.post("/api/contact", json={
            "name": "Alice",
            "email": "alice@example.com",
            "subject": "ML Role",
            "message": "Interested in discussing an AI engineering internship.",
        })
        self.assertEqual(ok.status_code, 200)
        body = ok.get_json()
        self.assertIn("mailto", body)
        self.assertFalse(body["delivered"])
        self.assertEqual(body["status"], "prepared")
        self.assertNotIn("ready to send", body["message"].lower())

    def test_seo_robots_sitemap_and_single_h1(self):
        robots = self.client.get("/robots.txt")
        self.assertEqual(robots.status_code, 200)
        self.assertIn(b"Sitemap:", robots.data)
        self.assertIn(b"Disallow: /api/", robots.data)

        sitemap = self.client.get("/sitemap.xml")
        self.assertEqual(sitemap.status_code, 200)
        self.assertIn("application/xml", sitemap.content_type)
        for path in ("/projects", "/skills", "/activity", "/dashboard", "/journey", "/contact", "/resume"):
            self.assertIn(path.encode("utf-8"), sitemap.data)
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200)
            html = res.get_data(as_text=True)
            self.assertEqual(html.count("<h1"), 1, f"Expected single <h1> on {path}")
            self.assertIn('rel="canonical"', html)

        home = self.client.get("/")
        self.assertEqual(home.status_code, 200)
        self.assertEqual(home.get_data(as_text=True).count("<h1"), 1)


if __name__ == "__main__":
    unittest.main()
