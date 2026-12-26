"""Unit tests for the TapForge local SQLite auth server."""

from __future__ import annotations

import importlib.util
import sqlite3
import tempfile
import unittest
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


if __name__ == "__main__":
    unittest.main()
