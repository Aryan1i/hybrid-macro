"""Unit tests for the TapForge local SQLite auth server."""

from __future__ import annotations

import http.cookiejar
import importlib.util
import json
import sqlite3
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

SERVER_PATH = Path(__file__).resolve().parent.parent / "website" / "server.py"
_SPEC = importlib.util.spec_from_file_location("tapforge_server", SERVER_PATH)
assert _SPEC and _SPEC.loader
tapforge_server = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(tapforge_server)


class WebsiteServerTests(unittest.TestCase):
    def test_hash_password_is_salted_and_deterministic(self) -> None:
        h1 = tapforge_server._hash_password("secret123", "salt_a")
        h2 = tapforge_server._hash_password("secret123", "salt_a")
        h3 = tapforge_server._hash_password("secret123", "salt_b")
        self.assertEqual(h1, h2)
        self.assertNotEqual(h1, h3)
        self.assertEqual(len(h1), 64)

    def test_init_db_creates_expected_tables(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_file = Path(tmp) / "test_users.db"
            with patch.object(tapforge_server, "DB_PATH", db_file):
                tapforge_server.init_db()
                with sqlite3.connect(db_file) as conn:
                    tables = {
                        row[0]
                        for row in conn.execute(
                            "SELECT name FROM sqlite_master WHERE type='table'"
                        ).fetchall()
                    }
            self.assertTrue({"users", "sessions", "bookmarks"}.issubset(tables))

    def test_http_signup_login_and_bookmark_flow(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_file = Path(tmp) / "http_users.db"
            with patch.object(tapforge_server, "DB_PATH", db_file):
                tapforge_server.init_db()
                server = ThreadingHTTPServer(("127.0.0.1", 0), tapforge_server.AppHandler)
                port = server.server_address[1]
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                try:
                    jar = http.cookiejar.CookieJar()
                    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

                    def post_json(path: str, payload: dict) -> dict:
                        req = urllib.request.Request(
                            f"http://127.0.0.1:{port}{path}",
                            data=json.dumps(payload).encode("utf-8"),
                            headers={"Content-Type": "application/json"},
                            method="POST",
                        )
                        with opener.open(req, timeout=5) as resp:
                            return json.loads(resp.read().decode("utf-8"))

                    signup_res = post_json(
                        "/api/signup",
                        {"name": "Test User", "email": "qa@example.com", "password": "password123"},
                    )
                    self.assertEqual(signup_res["user"]["email"], "qa@example.com")

                    bm_res = post_json("/api/bookmarks", {"tool_id": "hybrid-macro"})
                    self.assertEqual(bm_res["user"]["bookmarks"], ["hybrid-macro"])

                    # Toggling same bookmark again removes it
                    bm_off_res = post_json("/api/bookmarks", {"tool_id": "hybrid-macro"})
                    self.assertEqual(bm_off_res["user"]["bookmarks"], [])

                    # Re-add for login persistence assertion
                    bm_on_res = post_json("/api/bookmarks", {"tool_id": "hybrid-macro"})
                    self.assertEqual(bm_on_res["user"]["bookmarks"], ["hybrid-macro"])

                    post_json("/api/logout", {})
                    with opener.open(f"http://127.0.0.1:{port}/api/me", timeout=5) as me_resp:
                        me_data = json.loads(me_resp.read().decode("utf-8"))
                    self.assertIsNone(me_data["user"])

                    login_res = post_json(
                        "/api/login",
                        {"email": "qa@example.com", "password": "password123"},
                    )
                    self.assertEqual(login_res["user"]["bookmarks"], ["hybrid-macro"])

                    # Duplicate signup returns HTTP 409
                    with self.assertRaises(urllib.error.HTTPError) as dup_ctx:
                        post_json(
                            "/api/signup",
                            {"name": "Dup", "email": "qa@example.com", "password": "password123"},
                        )
                    self.assertEqual(dup_ctx.exception.code, 409)
                    dup_ctx.exception.close()

                    # Wrong password returns HTTP 401
                    with self.assertRaises(urllib.error.HTTPError) as bad_pw_ctx:
                        post_json(
                            "/api/login",
                            {"email": "qa@example.com", "password": "wrongpassword"},
                        )
                    self.assertEqual(bad_pw_ctx.exception.code, 401)
                    bad_pw_ctx.exception.close()

                    # Unauthenticated bookmark returns HTTP 401
                    post_json("/api/logout", {})
                    with self.assertRaises(urllib.error.HTTPError) as unauth_bm_ctx:
                        post_json("/api/bookmarks", {"tool_id": "hybrid-macro"})
                    self.assertEqual(unauth_bm_ctx.exception.code, 401)
                    unauth_bm_ctx.exception.close()

                    # Invalid email & short password return HTTP 400
                    with self.assertRaises(urllib.error.HTTPError) as bad_email_ctx:
                        post_json(
                            "/api/signup",
                            {"name": "Valid Name", "email": "not-an-email", "password": "password123"},
                        )
                    self.assertEqual(bad_email_ctx.exception.code, 400)
                    bad_email_ctx.exception.close()

                    with self.assertRaises(urllib.error.HTTPError) as short_pw_ctx:
                        post_json(
                            "/api/signup",
                            {"name": "Valid Name", "email": "new@example.com", "password": "123"},
                        )
                    self.assertEqual(short_pw_ctx.exception.code, 400)
                    short_pw_ctx.exception.close()

                    # Static server blocks .db files and path traversal
                    for blocked in ("/users.db", "/../pyproject.toml"):
                        with self.assertRaises(urllib.error.HTTPError) as blocked_ctx:
                            opener.open(f"http://127.0.0.1:{port}{blocked}", timeout=5)
                        self.assertEqual(blocked_ctx.exception.code, 404)
                        blocked_ctx.exception.close()

                    # Short name returns HTTP 400 and unknown POST route returns HTTP 404
                    with self.assertRaises(urllib.error.HTTPError) as short_name_ctx:
                        post_json(
                            "/api/signup",
                            {"name": "A", "email": "short@example.com", "password": "password123"},
                        )
                    self.assertEqual(short_name_ctx.exception.code, 400)
                    short_name_ctx.exception.close()

                    with self.assertRaises(urllib.error.HTTPError) as unknown_api_ctx:
                        post_json("/api/unknown", {})
                    self.assertEqual(unknown_api_ctx.exception.code, 404)
                    unknown_api_ctx.exception.close()
                finally:
                    server.shutdown()
                    server.server_close()


if __name__ == "__main__":
    unittest.main()
