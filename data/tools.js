// Tool registry for TapForge.
// Each entry renders a catalog card, install tabs, features, and full documentation.
window.TOOLS_CATALOG = [
  {
    id: "hybrid-macro",
    name: "hybrid-macro",
    icon: "terminal",
    tagline: "Watch-me-once hybrid mobile macros for Android.",
    description:
      "Record your taps and swipes once on a real Android device, replay them deterministically by UI selector with zero LLM cost, and optionally fall back to an LLM when deterministic matching fails.",
    version: "0.1.0",
    status: "available",
    hostPlatforms: ["macOS", "Linux", "Windows"],
    targetPlatforms: ["Android"],
    tags: ["android", "adb", "automation", "cli", "python", "llm-fallback"],
    repoUrl: "https://github.com/Aryan1i/hybrid-macro",
    issuesUrl: "https://github.com/Aryan1i/hybrid-macro/issues",
    installMethods: [
      {
        id: "uv",
        label: "uv (Recommended)",
        commands: [
          "git clone https://github.com/Aryan1i/hybrid-macro.git",
          "cd hybrid-macro",
          "uv tool install --python 3.12 -e .",
          "hybrid-macro --help",
        ],
      },
      {
        id: "pip",
        label: "pip",
        commands: [
          "git clone https://github.com/Aryan1i/hybrid-macro.git",
          "cd hybrid-macro",
          "pip install -e .",
          "hybrid-macro --help",
        ],
      },
      {
        id: "adb",
        label: "Install ADB",
        commands: [
          "# macOS (Homebrew)",
          "brew install --cask android-platform-tools",
          "",
          "# Linux (Debian / Ubuntu)",
          "sudo apt update && sudo apt install adb",
          "",
          "# Windows (winget)",
          "winget install Google.PlatformTools",
        ],
      },
    ],
    features: [
      {
        title: "Watch-Me-Once Recording",
        body: "Streams touch events from adb shell getevent -lt, scales raw touchscreen bounds to screen pixels, and matches taps to Android accessibility nodes.",
      },
      {
        title: "Deterministic Replay",
        body: "Matches UI elements in priority order (resource_id+text, resource_id+content_desc, text, content_desc, resource_id) with zero LLM calls.",
      },
      {
        title: "Optional LLM Fallback",
        body: "When an element is missing or a popup blocks the screen, optionally queries Gemini or OpenAI to resolve that step and resume replay.",
      },
      {
        title: "Zero Runtime Dependencies",
        body: "Built on Python 3.10+ standard library and ADB. Nothing needs to be installed on your Android phone, and no root access is required.",
      },
    ],
    docs: [
      {
        id: "overview",
        title: "1. Overview",
        content: [
          {
            type: "p",
            text: "hybrid-macro is an open-source CLI that runs on your computer (macOS, Linux, or Windows) and controls an Android device over ADB (USB or Wi-Fi). You perform a task once on your phone to record a readable JSON workflow, then replay it deterministically without spending LLM tokens on every tap.",
          },
        ],
      },
      {
        id: "features",
        title: "2. Key Features",
        content: [
          {
            type: "list",
            items: [
              "Live touch recording via adb shell getevent -lt with automatic raw-to-pixel coordinate scaling.",
              "Accessibility tree matching via uiautomator dump so replays survive minor layout shifts.",
              "Five-tier deterministic selector priority: resource_id+text, resource_id+content_desc, text, content_desc, resource_id.",
              "Optional hybrid LLM fallback (Gemini or OpenAI) only when deterministic matching fails.",
              "Optional coordinate fallback (--coord-fallback) for custom or unlabeled views.",
            ],
          },
        ],
      },
      {
        id: "requirements",
        title: "3. System Requirements",
        content: [
          {
            type: "list",
            items: [
              "Host computer: macOS, Linux, or Windows with Python 3.10 or newer.",
              "ADB (Android Platform Tools) installed and available on your PATH.",
              "Target device: Android phone with Developer options enabled (USB debugging or Wireless debugging on Android 11+).",
            ],
          },
        ],
      },
      {
        id: "installation",
        title: "4. Installation",
        content: [
          {
            type: "p",
            text: "First install ADB for your host operating system, then clone the repository and install hybrid-macro using uv or pip.",
          },
          {
            type: "code",
            label: "Install ADB (macOS / Linux / Windows)",
            code: `# macOS\nbrew install --cask android-platform-tools\n\n# Debian / Ubuntu\nsudo apt update && sudo apt install adb\n\n# Windows\nwinget install Google.PlatformTools`,
          },
          {
            type: "code",
            label: "Install hybrid-macro",
            code: `git clone https://github.com/Aryan1i/hybrid-macro.git\ncd hybrid-macro\nuv tool install --python 3.12 -e .\n\n# Or with pip\npip install -e .`,
          },
        ],
      },
      {
        id: "quick-start",
        title: "5. Quick Start",
        content: [
          {
            type: "p",
            text: "Follow these steps to record and replay your first workflow:",
          },
          {
            type: "list",
            items: [
              "1. Install ADB and hybrid-macro on your computer.",
              "2. Connect your Android device via USB or Wireless debugging.",
              "3. Verify the connection with: hybrid-macro devices",
              "4. Start recording with: hybrid-macro record demo",
              "5. Tap through your workflow on the phone, pausing ~1 second between taps.",
              "6. Press Ctrl+C in the terminal to save workflows/demo.json.",
              "7. Replay it deterministically with: hybrid-macro replay demo",
            ],
          },
          {
            type: "code",
            label: "Quick Start Commands",
            code: `hybrid-macro devices\nhybrid-macro record demo\n# Tap on your phone, then press Ctrl+C\nhybrid-macro replay demo`,
          },
        ],
      },
      {
        id: "connecting-android",
        title: "6. Connecting an Android Device",
        content: [
          {
            type: "p",
            text: "On your phone, open Settings > About phone and tap Build number 7 times to unlock Developer options.",
          },
          {
            type: "list",
            items: [
              "USB: Enable Developer options > USB debugging, connect the USB cable, and tap Allow on the authorization prompt.",
              "Wi-Fi (Android 11+): Enable Developer options > Wireless debugging, pair once using the 6-digit pairing code, then connect to the IP and port shown on the Wireless debugging screen.",
            ],
          },
          {
            type: "code",
            label: "Wireless Debugging Commands",
            code: `# 1. Pair once (using IP:PORT and 6-digit code from the pairing popup)\nadb pair <IP:PAIR_PORT> <6-DIGIT-CODE>\n\n# 2. Connect (using IP:PORT on the main Wireless debugging screen)\nadb connect <IP:CONNECT_PORT>\n\n# 3. Verify\nhybrid-macro devices`,
          },
        ],
      },
      {
        id: "recording",
        title: "7. Recording Workflows",
        content: [
          {
            type: "p",
            text: "When you run hybrid-macro record <name>, the recorder queries your screen resolution (wm size), finds your touchscreen input device (getevent -lp), records the foreground app package, and captures an initial accessibility tree.",
          },
          {
            type: "p",
            text: "Small touch movements within 28 pixels are saved as tap steps with their matched UI selector; larger movements are saved as swipe steps with start/end coordinates and duration.",
          },
          {
            type: "code",
            label: "Record Command",
            code: `hybrid-macro record open_settings\n# Optional: target a specific device serial\nhybrid-macro record open_settings --device <SERIAL>`,
          },
        ],
      },
      {
        id: "replaying",
        title: "8. Replaying Workflows",
        content: [
          {
            type: "p",
            text: "During replay, each tap step polls the live accessibility tree up to --timeout seconds (default 5.0s) and taps the center of the matched element.",
          },
          {
            type: "code",
            label: "Replay Options",
            code: `hybrid-macro replay open_settings\nhybrid-macro replay open_settings --launch\nhybrid-macro replay open_settings --timeout 8.0\nhybrid-macro replay open_settings --no-fallback\nhybrid-macro replay open_settings --coord-fallback`,
          },
        ],
      },
      {
        id: "cli-reference",
        title: "9. CLI Command Reference",
        content: [
          {
            type: "code",
            label: "All CLI Subcommands",
            code: `hybrid-macro [--workflows-dir PATH] devices\nhybrid-macro [--workflows-dir PATH] record <name> [--device SERIAL]\nhybrid-macro [--workflows-dir PATH] replay <name_or_path> [--device SERIAL] [--launch] [--no-fallback] [--coord-fallback] [--timeout SECONDS]\nhybrid-macro [--workflows-dir PATH] list\nhybrid-macro [--workflows-dir PATH] show <name_or_path>`,
          },
        ],
      },
      {
        id: "llm-fallback",
        title: "10. Hybrid LLM Fallback & Privacy",
        content: [
          {
            type: "p",
            text: "LLM fallback is off unless GEMINI_API_KEY or OPENAI_API_KEY is set in your environment and --no-fallback is not passed. It is only invoked if deterministic UI matching fails.",
          },
          {
            type: "p",
            text: "Privacy notice: When LLM fallback triggers, hybrid-macro sends the step's target selector and up to 80 compact UI node summaries (index, text, content_desc, resource_id, clickable flag, and center coordinates) from the current screen to the configured provider (Google Gemini or OpenAI). Do not enable LLM fallback on screens displaying sensitive personal, financial, or credential data.",
          },
        ],
      },
      {
        id: "env-vars",
        title: "11. Environment Variable Configuration",
        content: [
          {
            type: "p",
            text: "Set your API key (never commit real keys to git) using the command for your shell:",
          },
          {
            type: "code",
            label: "macOS / Linux (zsh or bash)",
            code: `export GEMINI_API_KEY="your-api-key"\n# or\nexport OPENAI_API_KEY="your-api-key"\n\n# Optional model overrides\nexport HYBRID_MACRO_GEMINI_MODEL="gemini-2.0-flash"\nexport HYBRID_MACRO_OPENAI_MODEL="gpt-4o-mini"`,
          },
          {
            type: "code",
            label: "Windows (PowerShell)",
            code: `$env:GEMINI_API_KEY="your-api-key"\n# or\n$env:OPENAI_API_KEY="your-api-key"`,
          },
        ],
      },
      {
        id: "json-format",
        title: "12. Workflow JSON Format",
        content: [
          {
            type: "p",
            text: "Saved workflows live in ./workflows/<name>.json (or the directory passed via --workflows-dir).",
          },
          {
            type: "code",
            label: "workflows/demo.json",
            code: `{\n  "name": "demo",\n  "recorded_at": "2026-12-22T12:48:00",\n  "screen": [720, 1600],\n  "start_package": "com.android.settings",\n  "steps": [\n    {\n      "action": "tap",\n      "selector": {\n        "resource_id": "com.android.settings:id/search_action_bar",\n        "text": "Search settings",\n        "content_desc": "",\n        "class_name": "android.widget.TextView",\n        "package": "com.android.settings",\n        "fallback_xy": [360, 180]\n      },\n      "wait_before_s": 0.5\n    }\n  ]\n}`,
          },
        ],
      },
      {
        id: "troubleshooting",
        title: "13. Troubleshooting",
        content: [
          {
            type: "list",
            items: [
              "No ADB devices connected: Verify USB debugging is enabled and you tapped Allow on the phone, or reconnect Wireless debugging with adb connect <IP:PORT> (Android changes the wireless port whenever Wireless debugging is toggled).",
              "adb pair/connect fails with Connection refused: Confirm both your computer and phone are on the same Wi-Fi network without client isolation, and check the current port on the Wireless debugging screen.",
              "Replay cannot find an element: Ensure you are starting from the expected screen (or pass --launch), increase --timeout, or enable LLM fallback / --coord-fallback.",
              "uiautomator dump fails on secure screens: Android blocks accessibility dumps on protected screens such as password prompts or banking apps.",
            ],
          },
        ],
      },
      {
        id: "faq",
        title: "14. Frequently Asked Questions",
        content: [
          {
            type: "list",
            items: [
              "Does hybrid-macro run on my Android phone? No. The CLI runs on macOS, Linux, or Windows and sends commands to your Android phone over ADB.",
              "Do I need an LLM API key? No. Recording and deterministic replay work completely offline with zero API keys.",
              "Does it require root or an app on the phone? No. It uses standard ADB, getevent, and uiautomator.",
            ],
          },
        ],
      },
      {
        id: "contributing",
        title: "15. Contributing",
        content: [
          {
            type: "p",
            text: "Contributions, bug reports, and pull requests are welcome on GitHub. Run the unit tests before submitting changes:",
          },
          {
            type: "code",
            label: "Run Unit Tests",
            code: `PYTHONPATH=src python3 -m unittest discover -s tests -v`,
          },
        ],
      },
      {
        id: "changelog",
        title: "16. Changelog",
        content: [
          {
            type: "list",
            items: [
              "v0.1.0 — Initial release: live getevent + uiautomator recorder, 5-tier deterministic replayer, optional Gemini/OpenAI fallback, and CLI.",
            ],
          },
        ],
      },
    ],
  },
];
