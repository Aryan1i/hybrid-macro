# Changelog

## [0.1.0] - 2026-12-22

### Added
- `hybrid-macro` CLI (`devices`, `record`, `replay`, `list`, `show`).
- Live touch recording via `adb shell getevent -lt` with raw-to-pixel coordinate scaling.
- Deterministic 5-tier UI selector matching via `uiautomator dump`.
- Optional Gemini / OpenAI fallback client (`GEMINI_API_KEY` / `OPENAI_API_KEY`).
- **TapForge** website (`website/`) with tool catalog, 16-section docs, and local SQLite / browser-demo auth.
