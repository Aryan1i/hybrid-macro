"""CLI entrypoint for hybrid-macro."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .adb_utils import AdbError, list_devices
from .recorder import record_macro
from .replayer import ReplayError, replay_macro

DEFAULT_WORKFLOWS_DIR = Path.cwd() / "workflows"


def _resolve_workflow(name_or_path: str, workflows_dir: Path) -> Path:
    p = Path(name_or_path)
    if p.exists():
        return p
    candidate = workflows_dir / f"{name_or_path}.json"
    if candidate.exists():
        return candidate
    raise FileNotFoundError(f"Workflow not found: {name_or_path} (checked {candidate})")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="hybrid-macro",
        description="Watch-me-once hybrid mobile macro recorder and deterministic replayer.",
    )
    parser.add_argument(
        "--workflows-dir",
        type=Path,
        default=DEFAULT_WORKFLOWS_DIR,
        help="Directory for workflow JSON files (default: ./workflows)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_rec = sub.add_parser("record", help="Record a new macro from live phone touches")
    p_rec.add_argument("name", help="Workflow name (saved as workflows/<name>.json)")
    p_rec.add_argument("--device", "-s", help="ADB device serial")

    p_rep = sub.add_parser("replay", help="Replay a recorded macro")
    p_rep.add_argument("name", help="Workflow name or path to JSON file")
    p_rep.add_argument("--device", "-s", help="ADB device serial")
    p_rep.add_argument("--launch", action="store_true", help="Launch recorded start app first")
    p_rep.add_argument("--no-fallback", action="store_true", help="Disable LLM fallback")
    p_rep.add_argument(
        "--coord-fallback",
        action="store_true",
        help="Allow tapping recorded coordinates if UI selector is missing",
    )
    p_rep.add_argument(
        "--timeout", type=float, default=5.0, help="Seconds to wait per step (default: 5.0)"
    )

    sub.add_parser("list", help="List saved workflows")

    p_show = sub.add_parser("show", help="Print a saved workflow JSON")
    p_show.add_argument("name", help="Workflow name or path")

    p_dev = sub.add_parser("devices", help="List connected ADB devices")

    args = parser.parse_args(argv)

    try:
        if args.command == "devices":
            devs = list_devices()
            if not devs:
                print("No ADB devices connected.")
            else:
                for d in devs:
                    print(d)
            return 0

        if args.command == "record":
            record_macro(args.name, args.workflows_dir, device=args.device)
            return 0

        if args.command == "replay":
            wf_path = _resolve_workflow(args.name, args.workflows_dir)
            replay_macro(
                wf_path,
                device=args.device,
                use_llm_fallback=not args.no_fallback,
                allow_coord_fallback=args.coord_fallback,
                launch_start_app=args.launch,
                step_timeout_s=args.timeout,
            )
            return 0

        if args.command == "list":
            if not args.workflows_dir.exists():
                print("No workflows directory yet.")
                return 0
            files = sorted(args.workflows_dir.glob("*.json"))
            if not files:
                print("No saved workflows.")
                return 0
            for f in files:
                data = json.loads(f.read_text(encoding="utf-8"))
                print(f"- {f.stem} ({len(data.get('steps', []))} steps)")
            return 0

        if args.command == "show":
            wf_path = _resolve_workflow(args.name, args.workflows_dir)
            print(wf_path.read_text(encoding="utf-8"))
            return 0

    except (AdbError, ReplayError, FileNotFoundError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
