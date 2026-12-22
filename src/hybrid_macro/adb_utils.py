"""ADB helpers for device inspection, UI tree dumping, and input injection."""

from __future__ import annotations

import re
import subprocess
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Any


class AdbError(RuntimeError):
    """Raised when an ADB command fails or no device is available."""


@dataclass(frozen=True)
class TouchDeviceInfo:
    device_path: str
    min_x: int
    max_x: int
    min_y: int
    max_y: int


def run_adb(*args: str, device: str | None = None, timeout: float = 15.0) -> str:
    """Run an adb command and return stdout."""
    cmd = ["adb"]
    if device:
        cmd.extend(["-s", device])
    cmd.extend(args)

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.returncode != 0:
        err = proc.stderr.strip() or proc.stdout.strip() or f"exit code {proc.returncode}"
        raise AdbError(f"adb {' '.join(args)} failed: {err}")
    return proc.stdout


def list_devices() -> list[str]:
    """Return attached ADB device serials in 'device' state."""
    out = run_adb("devices")
    serials: list[str] = []
    for line in out.splitlines()[1:]:
        parts = line.split()
        if len(parts) >= 2 and parts[1] == "device":
            serials.append(parts[0])
    return serials


def get_screen_size(device: str | None = None) -> tuple[int, int]:
    """Return (width, height) in pixels via `wm size`."""
    out = run_adb("shell", "wm", "size", device=device)
    # Prefer Override size if present, else Physical size
    matches = re.findall(r"(\d+)x(\d+)", out)
    if not matches:
        raise AdbError(f"Could not parse screen size from: {out!r}")
    w, h = matches[-1]
    return int(w), int(h)


def get_touch_device_info(device: str | None = None) -> TouchDeviceInfo:
    """Discover the touchscreen input device and its raw X/Y axis bounds."""
    out = run_adb("shell", "getevent", "-lp", device=device)
    current_dev: str | None = None
    axes: dict[str, tuple[int, int]] = {}

    def _try_build() -> TouchDeviceInfo | None:
        if current_dev and "ABS_MT_POSITION_X" in axes and "ABS_MT_POSITION_Y" in axes:
            min_x, max_x = axes["ABS_MT_POSITION_X"]
            min_y, max_y = axes["ABS_MT_POSITION_Y"]
            return TouchDeviceInfo(current_dev, min_x, max_x, min_y, max_y)
        return None

    for line in out.splitlines():
        dev_match = re.match(r"add device \d+:\s+(\S+)", line)
        if dev_match:
            found = _try_build()
            if found:
                return found
            current_dev = dev_match.group(1)
            axes = {}
            continue

        axis_match = re.search(
            r"(ABS_MT_POSITION_[XY])\s*:.*?min\s+(-?\d+),\s*max\s+(-?\d+)", line
        )
        if axis_match:
            axes[axis_match.group(1)] = (int(axis_match.group(2)), int(axis_match.group(3)))

    found = _try_build()
    if found:
        return found
    raise AdbError("No touchscreen input device with ABS_MT_POSITION_X/Y found.")


def _parse_bounds(bounds_str: str) -> list[int] | None:
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds_str)
    if not m:
        return None
    return [int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4))]


def dump_ui_nodes(device: str | None = None) -> list[dict[str, Any]]:
    """Dump and parse the current Android accessibility tree via uiautomator."""
    remote_path = "/sdcard/_hybrid_macro_ui.xml"
    run_adb("shell", "uiautomator", "dump", remote_path, device=device, timeout=15.0)
    xml_text = run_adb("shell", "cat", remote_path, device=device, timeout=10.0)

    xml_start = xml_text.find("<?xml")
    if xml_start != -1:
        xml_text = xml_text[xml_start:]

    root = ET.fromstring(xml_text)
    nodes: list[dict[str, Any]] = []
    for elem in root.iter("node"):
        bounds = _parse_bounds(elem.attrib.get("bounds", ""))
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        if x2 <= x1 or y2 <= y1:
            continue
        nodes.append(
            {
                "text": elem.attrib.get("text", ""),
                "content_desc": elem.attrib.get("content-desc", ""),
                "resource_id": elem.attrib.get("resource-id", ""),
                "class_name": elem.attrib.get("class", ""),
                "package": elem.attrib.get("package", ""),
                "clickable": elem.attrib.get("clickable", "false") == "true",
                "enabled": elem.attrib.get("enabled", "true") == "true",
                "bounds": bounds,
                "center": [(x1 + x2) // 2, (y1 + y2) // 2],
                "area": (x2 - x1) * (y2 - y1),
            }
        )
    return nodes


def find_node_at(nodes: list[dict[str, Any]], x: int, y: int) -> dict[str, Any] | None:
    """Return the most specific UI node containing (x, y)."""
    candidates = [
        n
        for n in nodes
        if n["bounds"][0] <= x <= n["bounds"][2] and n["bounds"][1] <= y <= n["bounds"][3]
    ]
    if not candidates:
        return None

    def _score(n: dict[str, Any]) -> tuple[int, int, int]:
        has_label = bool(n["text"] or n["content_desc"] or n["resource_id"])
        # Smaller area first; prefer labeled & clickable nodes when area is similar
        return (n["area"], 0 if has_label else 1, 0 if n["clickable"] else 1)

    return min(candidates, key=_score)


def tap(x: int, y: int, device: str | None = None) -> None:
    run_adb("shell", "input", "tap", str(x), str(y), device=device)


def swipe(
    x1: int, y1: int, x2: int, y2: int, duration_ms: int = 300, device: str | None = None
) -> None:
    run_adb(
        "shell",
        "input",
        "swipe",
        str(x1),
        str(y1),
        str(x2),
        str(y2),
        str(max(50, duration_ms)),
        device=device,
    )


def input_text(text: str, device: str | None = None) -> None:
    # Escape spaces for `adb shell input text`
    escaped = text.replace(" ", "%s")
    run_adb("shell", "input", "text", escaped, device=device)


def get_foreground_package(device: str | None = None) -> str | None:
    """Return the current foreground app package name, if detectable."""
    out = run_adb("shell", "dumpsys", "activity", "activities", device=device)
    m = re.search(r"mResumedActivity:.*? ([a-zA-Z0-9_.]+)/", out)
    if m:
        return m.group(1)
    m = re.search(r"topResumedActivity=.*? ([a-zA-Z0-9_.]+)/", out)
    return m.group(1) if m else None


def launch_package(package: str, device: str | None = None) -> None:
    run_adb(
        "shell",
        "monkey",
        "-p",
        package,
        "-c",
        "android.intent.category.LAUNCHER",
        "1",
        device=device,
    )
