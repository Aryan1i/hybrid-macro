# hybrid-macro

**"Watch Me Once" Hybrid Mobile Macros** for Android.

1. **Record** your taps and swipes once on a real Android phone (`adb` + `getevent` + `uiautomator`).
2. **Replay** deterministically by UI selector (`resource-id`, `text`, `content-desc`) with **zero LLM cost**.
3. **Hybrid LLM Fallback** (optional): if a screen changes or an unexpected popup appears, set `GEMINI_API_KEY` or `OPENAI_API_KEY` so only that step uses an LLM to recover.

## Usage

```bash
# Check connected phone
hybrid-macro devices

# Record a macro (press Ctrl+C when done)
hybrid-macro record open_settings

# Replay deterministically
hybrid-macro replay open_settings --launch

# List or inspect saved workflows
hybrid-macro list
hybrid-macro show open_settings
```
