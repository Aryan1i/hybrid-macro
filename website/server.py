"""Lightweight static + SQLite auth server for the Aryan1i Tools website."""

from __future__ import annotations

import hashlib
import hmac
import json
import mimetypes
import re
import secrets
import sqlite3
import time
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

WEBSITE_DIR = Path(__file__).resolve().parent
DB_PATH = WEBSITE_DIR / "users.db"
SESSION_TTL_SECONDS = 7 * 24 * 3600
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS bookmarks (
                user_id INTEGER NOT NULL,
                tool_id TEXT NOT NULL,
                PRIMARY KEY(user_id, tool_id),
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )


def _hash_password(password: str, salt: str) -> str:
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return digest.hex()


class AppHandler(BaseHTTPRequestHandler):
    server_version = "Aryan1iTools/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _send_json(
        self, status: int, payload: dict[str, Any], extra_headers: list[tuple[str, str]] | None = None
    ) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any] | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 65536:
            return None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def _current_user(self) -> sqlite3.Row | None:
        raw_cookie = self.headers.get("Cookie", "")
        jar = cookies.SimpleCookie()
        jar.load(raw_cookie)
        morsel = jar.get("session_token")
        if not morsel:
            return None
        token = morsel.value
        now = int(time.time())
        with _get_db() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.name, u.email, u.created_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ? AND s.expires_at > ?
                """,
                (token, now),
            ).fetchone()
            return row

    def _user_payload(self, user: sqlite3.Row) -> dict[str, Any]:
        with _get_db() as conn:
            rows = conn.execute(
                "SELECT tool_id FROM bookmarks WHERE user_id = ? ORDER BY tool_id",
                (user["id"],),
            ).fetchall()
        return {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "bookmarks": [r["tool_id"] for r in rows],
        }

    def _session_cookie_header(self, token: str, max_age: int) -> tuple[str, str]:
        return (
            "Set-Cookie",
            f"session_token={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}",
        )

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/me":
            user = self._current_user()
            if not user:
                self._send_json(200, {"user": None})
            else:
                self._send_json(200, {"user": self._user_payload(user)})
            return

        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (WEBSITE_DIR / rel).resolve()
        if not target.is_relative_to(WEBSITE_DIR) or not target.is_file() or target.suffix == ".db":
            self.send_error(404, "Not found")
            return

        ctype, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        data = self._read_json()

        if path == "/api/signup":
            if not data:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            name = str(data.get("name", "")).strip()
            email = str(data.get("email", "")).strip().lower()
            password = str(data.get("password", ""))

            if len(name) < 2:
                self._send_json(400, {"error": "Name must be at least 2 characters."})
                return
            if not EMAIL_RE.match(email):
                self._send_json(400, {"error": "Please enter a valid email address."})
                return
            if len(password) < 6:
                self._send_json(400, {"error": "Password must be at least 6 characters."})
                return

            salt = secrets.token_hex(16)
            pw_hash = _hash_password(password, salt)
            now = int(time.time())
            try:
                with _get_db() as conn:
                    cur = conn.execute(
                        "INSERT INTO users (name, email, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)",
                        (name, email, pw_hash, salt, now),
                    )
                    user_id = cur.lastrowid
                    token = secrets.token_urlsafe(32)
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                        (token, user_id, now + SESSION_TTL_SECONDS),
                    )
                    user = conn.execute(
                        "SELECT id, name, email, created_at FROM users WHERE id = ?", (user_id,)
                    ).fetchone()
            except sqlite3.IntegrityError:
                self._send_json(409, {"error": "An account with this email already exists."})
                return

            self._send_json(
                201,
                {"user": self._user_payload(user)},
                [self._session_cookie_header(token, SESSION_TTL_SECONDS)],
            )
            return

        if path == "/api/login":
            if not data:
                self._send_json(400, {"error": "Invalid JSON body"})
                return
            email = str(data.get("email", "")).strip().lower()
            password = str(data.get("password", ""))
            with _get_db() as conn:
                row = conn.execute(
                    "SELECT id, name, email, password_hash, salt, created_at FROM users WHERE email = ?",
                    (email,),
                ).fetchone()
                if not row or not hmac.compare_digest(
                    _hash_password(password, row["salt"]), row["password_hash"]
                ):
                    self._send_json(401, {"error": "Invalid email or password."})
                    return

                token = secrets.token_urlsafe(32)
                now = int(time.time())
                conn.execute(
                    "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
                    (token, row["id"], now + SESSION_TTL_SECONDS),
                )
            self._send_json(
                200,
                {"user": self._user_payload(row)},
                [self._session_cookie_header(token, SESSION_TTL_SECONDS)],
            )
            return

        if path == "/api/logout":
            raw_cookie = self.headers.get("Cookie", "")
            jar = cookies.SimpleCookie()
            jar.load(raw_cookie)
            morsel = jar.get("session_token")
            if morsel:
                with _get_db() as conn:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (morsel.value,))
            self._send_json(200, {"ok": True}, [self._session_cookie_header("", 0)])
            return

        if path == "/api/bookmarks":
            user = self._current_user()
            if not user:
                self._send_json(401, {"error": "Please log in to save tools."})
                return
            if not data or not data.get("tool_id"):
                self._send_json(400, {"error": "Missing tool_id."})
                return
            tool_id = str(data["tool_id"]).strip()
            with _get_db() as conn:
                exists = conn.execute(
                    "SELECT 1 FROM bookmarks WHERE user_id = ? AND tool_id = ?",
                    (user["id"], tool_id),
                ).fetchone()
                if exists:
                    conn.execute(
                        "DELETE FROM bookmarks WHERE user_id = ? AND tool_id = ?",
                        (user["id"], tool_id),
                    )
                else:
                    conn.execute(
                        "INSERT INTO bookmarks (user_id, tool_id) VALUES (?, ?)",
                        (user["id"], tool_id),
                    )
            self._send_json(200, {"user": self._user_payload(user)})
            return

        self._send_json(404, {"error": "Not found"})


def main() -> None:
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", 8765), AppHandler)
    print("Serving Aryan1i Tools at http://localhost:8765", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
