// Add new software tools to this array — the website renders catalog cards,
// install tabs, features, and documentation automatically from each entry.
window.TOOLS_CATALOG = [
  {
    id: "hybrid-macro",
    name: "hybrid-macro",
    tagline: "Watch-me-once hybrid mobile macros for Android.",
    description:
      "Record your taps and swipes once on a real Android phone, replay deterministically by UI selector with zero LLM cost, and fall back to an LLM only when a screen changes.",
    version: "0.1.0",
    status: "available",
    platforms: ["macOS", "Linux", "Windows", "Android"],
    repoUrl: "https://github.com/Aryan1i/hybrid-macro",
    highlights: [
      "Zero LLM cost on normal runs",
      "Survives button layout shifts",
      "Optional Gemini / OpenAI fallback",
    ],
    installMethods: [
      {
        id: "uv",
        label: "uv (Recommended)",
        commands: [
          "git clone https://github.com/Aryan1i/hybrid-macro.git",
          "cd hybrid-macro",
          "uv tool install --python 3.12 -e .",
        ],
      },
      {
        id: "pip",
        label: "pip",
        commands: [
          "git clone https://github.com/Aryan1i/hybrid-macro.git",
          "cd hybrid-macro",
          "pip install -e .",
        ],
      },
      {
        id: "adb",
        label: "Install ADB",
        commands: [
          "# macOS",
          "brew install --cask android-platform-tools",
          "",
          "# Debian / Ubuntu",
          "sudo apt install adb",
          "",
          "# Windows",
          "winget install Google.PlatformTools",
        ],
      },
    ],
    features: [
      {
        title: "Watch-Me-Once Recording",
        body: "Streams live touch events via adb getevent -lt, scales raw touchscreen coordinates to pixels, and matches each tap to its exact Android accessibility node.",
      },
      {
        title: "Deterministic Replay",
        body: "Matches elements in priority order (resource_id+text, resource_id+content_desc, text, content_desc, resource_id) with zero API calls.",
      },
      {
        title: "Hybrid LLM Fallback",
        body: "If an element is missing or a popup blocks the screen, optionally asks Gemini or OpenAI to resolve just that step and resumes fast replay.",
      },
      {
        title: "Zero Runtime Dependencies",
        body: "Built purely on Python 3.10+ standard library and ADB—no heavy frameworks, no phone app to install, and no root required.",
      },
    ],
    docs: [
      {
        id: "overview",
        title: "Overview & Requirements",
        content: [
          {
            type: "p",
            text: "hybrid-macro runs on your computer (macOS, Linux, or Windows) and controls your Android phone over ADB (USB or Wi-Fi). Nothing needs to be installed on the phone.",
          },
          {
            type: "list",
            items: [
              "Python 3.10 or newer",
              "ADB (Android Platform Tools) available in your PATH",
              "Android phone with Developer options enabled (USB debugging or Wireless debugging)",
            ],
          },
        ],
      },
      {
        id: "connect",
        title: "Connecting Your Phone",
        content: [
          {
            type: "p",
            text: "You can connect over a USB cable or over Wi-Fi (Android 11+):",
          },
          {
            type: "code",
            label: "USB or Wi-Fi Wireless Debugging",
            code: `# Check attached devices\nhybrid-macro devices\n\n# Wi-Fi (first-time pairing)\nadb pair <IP:PAIR_PORT> <6-DIGIT-CODE>\n\n# Wi-Fi (connect using IP:PORT on the main Wireless debugging screen)\nadb connect <IP:CONNECT_PORT>\nhybrid-macro devices`,
          },
        ],
      },
      {
        id: "cli",
        title: "CLI Commands",
        content: [
          {
            type: "p",
            text: "Record a workflow by tapping through it on your phone, then press Ctrl+C to save it to workflows/<name>.json.",
          },
          {
            type: "code",
            label: "Record, Replay & Manage",
            code: `# Record a new macro\nhybrid-macro record my_flow\n\n# Replay deterministically\nhybrid-macro replay my_flow\nhybrid-macro replay my_flow --launch          # launch start app first\nhybrid-macro replay my_flow --coord-fallback  # fallback to coordinates\nhybrid-macro replay my_flow --no-fallback     # disable LLM fallback\n\n# List and inspect saved macros\nhybrid-macro list\nhybrid-macro show my_flow`,
          },
        ],
      },
      {
        id: "llm",
        title: "Hybrid LLM Fallback",
        content: [
          {
            type: "p",
            text: "Set either GEMINI_API_KEY or OPENAI_API_KEY before running replay. The LLM is only called if deterministic UI matching fails.",
          },
          {
            type: "code",
            label: "Enable LLM Fallback",
            code: `export GEMINI_API_KEY="your-gemini-key"\n# or\nexport OPENAI_API_KEY="your-openai-key"\n\nhybrid-macro replay my_flow`,
          },
        ],
      },
      {
        id: "format",
        title: "Workflow JSON Format",
        content: [
          {
            type: "p",
            text: "Workflows are saved as readable JSON files so you can inspect, edit, or version-control them.",
          },
          {
            type: "code",
            label: "workflows/my_flow.json",
            code: `{\n  "name": "my_flow",\n  "screen": [720, 1600],\n  "start_package": "com.android.settings",\n  "steps": [\n    {\n      "action": "tap",\n      "selector": {\n        "resource_id": "com.android.settings:id/search_action_bar",\n        "text": "Search settings",\n        "content_desc": "",\n        "fallback_xy": [360, 180]\n      },\n      "wait_before_s": 0.5\n    }\n  ]\n}`,
          },
        ],
      },
    ],
  },
];
