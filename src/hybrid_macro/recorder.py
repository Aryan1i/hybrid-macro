"""Interactive macro recorder using ADB getevent + uiautomator snapshots."""

from __future__ import annotations

import json
import math
import re
import signal
import subprocess
import time
from pathlib import Path
from typing import Any

from .adb_utils import (
    TouchDeviceInfo,
    dump_ui_nodes,
    find_node_at,
    get_foreground_package,
    get_screen_size,
    get_touch_device_info,
)

_EVENT_RE = re.compile(
    r"^\[\s*(\d+\.\d+)\]\s+(\S+)\s+(\S+)\s+([0-9a-fA-F]+|DOWN|UP)$"
)


def _scale_coord(raw: int, raw_min: int, raw_max: int, screen_size: int) -> int:
    if raw_max <= raw_min:
        return 0
    clamped = max(raw_min, min(raw, raw_max))
    return round((clamped - raw_min) * screen_size / (raw_max - raw_min))


def _build_selector(node: dict[str, Any] | None, x: int, y: int) -> dict[str, Any]:
    if not node:
        return {
            "resource_id": "",
            "text": "",
            "content_desc": "",
            "class_name": "",
            "package": "",
            "fallback_xy": [x, y],
        }
    return {
        "resource_id": node.get("resource_id", ""),
        "text": node.get("text", ""),
        "content_desc": node.get("content_desc", ""),
        "class_name": node.get("class_name", ""),
        "package": node.get("package", ""),
        "fallback_xy": node.get("center", [x, y]),
    }


def _describe_selector(sel: dict[str, Any]) -> str:
    parts = [p for p in (sel.get("text"), sel.get("content_desc"), sel.get("resource_id")) if p]
    if parts:
        return " | ".join(parts[:2])
    return f"coords {sel.get('fallback_xy')}"


def record_macro(
    name: str,
    workflows_dir: Path,
    device: str | None = None,
    tap_threshold_px: int = 28,
) -> Path:
    """Record touch interactions on the connected Android phone until Ctrl+C."""
    screen_w, screen_h = get_screen_size(device=device)
    touch: TouchDeviceInfo = get_touch_device_info(device=device)
    start_package = get_foreground_package(device=device)

    print(f"Connected screen: {screen_w}x{screen_h} | touch: {touch.device_path}")
    if start_package:
        print(f"Starting app: {start_package}")
    print("Capturing initial UI tree...")
    ui_nodes = dump_ui_nodes(device=device)
    print(f"Ready ({len(ui_nodes)} UI nodes). Perform actions on your phone. Press Ctrl+C to save.\n")

    cmd = ["adb"]
    if device:
        cmd.extend(["-s", device])
    cmd.extend(["shell", "getevent", "-lt", touch.device_path])

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    steps: list[dict[str, Any]] = []
    stop_requested = False

    def _handle_sigint(signum: int, frame: Any) -> None:
        nonlocal stop_requested
        stop_requested = True
        proc.terminate()

    prev_handler = signal.signal(signal.SIGINT, _handle_sigint)

    in_touch = False
    cur_raw_x: int | None = None
    cur_raw_y: int | None = None
    start_raw_x: int | None = None
    start_raw_y: int | None = None
    start_ts: float | None = None
    last_step_ts: float | None = None

    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            if stop_requested:
                break
            m = _EVENT_RE.match(line.strip())
            if not m:
                continue

            ts = float(m.group(1))
            code = m.group(3)
            val_str = m.group(4)

            if code == "ABS_MT_POSITION_X":
                cur_raw_x = int(val_str, 16)
                if in_touch and start_raw_x is None:
                    start_raw_x = cur_raw_x
            elif code == "ABS_MT_POSITION_Y":
                cur_raw_y = int(val_str, 16)
                if in_touch and start_raw_y is None:
                    start_raw_y = cur_raw_y
            elif code == "ABS_MT_TRACKING_ID":
                is_up = val_str.lower() == "ffffffff"
                if not is_up and not in_touch:
                    in_touch = True
                    start_ts = ts
                    # Wait for the first ABS_MT_POSITION_X/Y of this touch instead of
                    # reusing coordinates from the previous touch.
                    start_raw_x = None
                    start_raw_y = None
                    cur_raw_x = None
                    cur_raw_y = None
                elif is_up and in_touch:
                    in_touch = False
                    end_raw_x = cur_raw_x if cur_raw_x is not None else start_raw_x
                    end_raw_y = cur_raw_y if cur_raw_y is not None else start_raw_y
                    if (
                        start_raw_x is not None
                        and start_raw_y is not None
                        and end_raw_x is not None
                        and end_raw_y is not None
                        and start_ts is not None
                    ):
                        sx1 = _scale_coord(start_raw_x, touch.min_x, touch.max_x, screen_w)
                        sy1 = _scale_coord(start_raw_y, touch.min_y, touch.max_y, screen_h)
                        sx2 = _scale_coord(end_raw_x, touch.min_x, touch.max_x, screen_w)
                        sy2 = _scale_coord(end_raw_y, touch.min_y, touch.max_y, screen_h)

                        dist = math.hypot(sx2 - sx1, sy2 - sy1)
                        wait_s = round(max(0.4, min(ts - last_step_ts, 5.0)), 2) if last_step_ts else 0.5
                        last_step_ts = ts

                        if dist <= tap_threshold_px:
                            node = find_node_at(ui_nodes, sx1, sy1)
                            selector = _build_selector(node, sx1, sy1)
                            step = {
                                "action": "tap",
                                "selector": selector,
                                "wait_before_s": wait_s,
                            }
                            steps.append(step)
                            print(f"  [{len(steps)}] TAP   {_describe_selector(selector)}")
                        else:
                            duration_ms = max(150, min(int((ts - start_ts) * 1000), 2000))
                            step = {
                                "action": "swipe",
                                "start_xy": [sx1, sy1],
                                "end_xy": [sx2, sy2],
                                "duration_ms": duration_ms,
                                "wait_before_s": wait_s,
                            }
                            steps.append(step)
                            print(f"  [{len(steps)}] SWIPE ({sx1},{sy1}) -> ({sx2},{sy2}) {duration_ms}ms")

                        # Wait briefly for screen transition, then refresh UI tree
                        time.sleep(0.55)
                        try:
                            ui_nodes = dump_ui_nodes(device=device)
                        except Exception:
                            pass

                    start_raw_x = None
                    start_raw_y = None
                    start_ts = None
            elif code == "BTN_TOUCH" and val_str == "DOWN" and not in_touch:
                in_touch = True
                start_ts = ts
                start_raw_x = None
                start_raw_y = None
                cur_raw_x = None
                cur_raw_y = None
            elif code == "BTN_TOUCH" and val_str == "UP" and in_touch:
                # Handled primarily by ABS_MT_TRACKING_ID ffffffff; fallback if device lacks it
                pass
    finally:
        signal.signal(signal.SIGINT, prev_handler)
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=3)

    workflows_dir.mkdir(parents=True, exist_ok=True)
    out_path = workflows_dir / f"{name}.json"
    workflow = {
        "name": name,
        "recorded_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "screen": [screen_w, screen_h],
        "start_package": start_package,
        "steps": steps,
    }
    out_path.write_text(json.dumps(workflow, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved {len(steps)} step(s) to {out_path}")
    return out_path
