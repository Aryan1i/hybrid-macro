# Security Policy

## Reporting a Vulnerability

If you discover a security issue in `hybrid-macro` or the **TapForge** website, please open a private report or issue on [GitHub](https://github.com/Aryan1i/hybrid-macro/issues) without posting sensitive credentials, tokens, or personal data.

## Scope & Privacy Notes

- **Local CLI (`hybrid-macro`):** Recording and deterministic replay run locally over ADB and do not send screen data anywhere unless `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured for optional LLM fallback.
- **TapForge Static Site (GitHub Pages):** Uses browser-local `localStorage` with salted SHA-256 password hashing for demonstration purposes only; do not reuse sensitive passwords.
- **TapForge Local Server (`website/server.py`):** Uses `PBKDF2-HMAC-SHA256` salted password hashes and `HttpOnly` session cookies stored in a local SQLite database (`website/users.db`).
