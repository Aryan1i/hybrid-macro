# hybrid-macro

**"Watch Me Once" Hybrid Mobile Macros for Android.**

Pure AI phone agents are slow and burn LLM tokens on every tap, while traditional coordinate-based macro recorders break as soon as a button shifts. `hybrid-macro` combines the best of both:

1. **Record once:** Perform a task on your real Android phone. `hybrid-macro` captures your live touch events (`adb shell getevent`) and pairs each tap with its exact Android accessibility node (`uiautomator dump`).
2. **Replay deterministically (zero LLM cost):** Replays your workflow by matching UI selectors (`resource_id`, `text`, `content_desc`) against the live screen—so it still works even if elements move.
3. **Hybrid LLM fallback (only when needed):** If a screen changes or an unexpected popup blocks the target, an optional LLM (`GEMINI_API_KEY` or `OPENAI_API_KEY`) resolves just that step and resumes deterministic replay.

---

## How It Works

```text
  [Record Mode]
    Phone Touch (getevent -lt) ──▶ Scale raw coords to screen pixels
                                          │
    UI Tree (uiautomator dump) ───────────┴──▶ Match smallest UI node ──▶ workflows/<name>.json

  [Replay Mode]
    For each step:
      1. Match live UI node (resource_id+text → resource_id+content_desc → text → content_desc → resource_id)
      2. Found? ──▶ Tap center (0 LLM calls)
      3. Missing? ──▶ Optional LLM fallback (Gemini / OpenAI) ──▶ Dismiss popup or pick new node
                  └──▶ Optional --coord-fallback (last resort)
```

---

## Requirements

- **Python 3.10+**
- **ADB** (`android-platform-tools`) available on your `PATH`
  - macOS: `brew install --cask android-platform-tools`
  - Debian/Ubuntu: `sudo apt install adb`
  - Windows: `winget install Google.PlatformTools`
- **Android phone** with **Developer options** enabled:
  - **USB:** Enable **USB debugging**, plug in via USB, and tap **Allow**.
  - **Wi-Fi (Android 11+):** Enable **Wireless debugging**.

---

## Installation

Clone the repository and install the CLI:

```bash
git clone https://github.com/Aryan1i/hybrid-macro.git
cd hybrid-macro

# With uv (recommended)
uv tool install --python 3.12 -e .

# Or with pip
pip install -e .
```

Verify the installation:

```bash
hybrid-macro --help
```

---

## Connecting Your Android Phone

### Option A: USB
Plug your phone into your computer with **USB debugging** enabled, then verify:

```bash
hybrid-macro devices
```

### Option B: Wi-Fi (Wireless Debugging)
1. On your phone, go to **Settings > Developer options > Wireless debugging**.
2. Tap **Pair device with pairing code** and run:
   ```bash
   adb pair <IP:PAIR_PORT> <6-DIGIT-CODE>
   ```
3. Close the pairing popup, read the **IP address & Port** on the main Wireless debugging screen, and connect:
   ```bash
   adb connect <IP:CONNECT_PORT>
   hybrid-macro devices
   ```

---

## Usage

### Record a Macro
Start recording, perform the actions on your phone (pausing ~1 second between taps so screens settle), and press `Ctrl+C` to save:

```bash
hybrid-macro record my_workflow
```

This saves the recorded steps to `workflows/my_workflow.json`.

### Replay a Macro
```bash
# Replay on the current screen
hybrid-macro replay my_workflow

# Launch the recorded starting app first
hybrid-macro replay my_workflow --launch

# Disable LLM fallback (strictly deterministic)
hybrid-macro replay my_workflow --no-fallback

# Allow falling back to recorded coordinates if a UI selector is missing
hybrid-macro replay my_workflow --coord-fallback

# Wait up to 8 seconds per step for elements to appear
hybrid-macro replay my_workflow --timeout 8.0
```

### Manage Saved Workflows
```bash
hybrid-macro list
hybrid-macro show my_workflow
hybrid-macro devices
```

Global options:
- `--workflows-dir <PATH>` — Use a custom directory instead of `./workflows`.
- `--device <SERIAL>` / `-s <SERIAL>` — Target a specific ADB device when multiple devices are attached.

---

## Optional Hybrid LLM Fallback

If a UI element cannot be matched deterministically during `replay`, `hybrid-macro` can ask an LLM to pick the updated node or dismiss a blocking popup (such as a permission prompt or promotional dialog).

Set **either** API key in your environment before running `replay`:

```bash
# Google Gemini (default model: gemini-2.0-flash)
export GEMINI_API_KEY="your-gemini-api-key"

# Or OpenAI (default model: gpt-4o-mini)
export OPENAI_API_KEY="your-openai-api-key"
```

Optional model overrides:
- `HYBRID_MACRO_GEMINI_MODEL` (default: `gemini-2.0-flash`)
- `HYBRID_MACRO_OPENAI_MODEL` (default: `gpt-4o-mini`)

No third-party SDKs are required—LLM requests use Python's standard library `urllib.request`.

---

## Workflow JSON Format

Recorded workflows are stored as human-readable JSON:

```json
{
  "name": "my_workflow",
  "recorded_at": "2026-12-22T12:48:00",
  "screen": [720, 1600],
  "start_package": "com.android.settings",
  "steps": [
    {
      "action": "tap",
      "selector": {
        "resource_id": "com.android.settings:id/search_action_bar",
        "text": "Search settings",
        "content_desc": "",
        "class_name": "android.widget.TextView",
        "package": "com.android.settings",
        "fallback_xy": [360, 180]
      },
      "wait_before_s": 0.5
    },
    {
      "action": "swipe",
      "start_xy": [360, 1200],
      "end_xy": [360, 400],
      "duration_ms": 320,
      "wait_before_s": 0.6
    }
  ]
}
```

---

## Project Structure

```text
hybrid-macro/
├── LICENSE
├── pyproject.toml
├── README.md
├── src/hybrid_macro/
│   ├── __init__.py
│   ├── adb_utils.py      # ADB wrapper, touch axis discovery, UI XML parser
│   ├── cli.py            # CLI commands (record, replay, list, show, devices)
│   ├── llm_fallback.py   # Zero-dependency Gemini / OpenAI fallback client
│   ├── recorder.py       # Live getevent stream + uiautomator snapshot recorder
│   └── replayer.py       # Deterministic selector matcher + replay engine
├── tests/
│   ├── test_hybrid_macro.py
│   └── test_website_server.py
└── website/              # TapForge developer catalog, docs, and local auth server
```

---

## Running Tests

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

---

## TapForge Website

The `website/` folder hosts the **TapForge** developer catalog, installation guides, and documentation site:

- **Live site:** [https://aryan1i.github.io/hybrid-macro/](https://aryan1i.github.io/hybrid-macro/)
- **Run locally (with SQLite auth & bookmarks):**
  ```bash
  python3 website/server.py
  ```
  Then open `http://localhost:8765`.

---

## Community & Policies

- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)
- [MIT License](LICENSE)
