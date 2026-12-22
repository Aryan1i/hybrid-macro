"""Deterministic workflow replayer with optional hybrid LLM fallback."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from .adb_utils import (
    dump_ui_nodes,
    input_text,
    launch_package,
    swipe,
    tap,
)
from .llm_fallback import resolve_with_llm


class ReplayError(RuntimeError):
    """Raised when a workflow step cannot be matched or executed."""


def match_node(
    nodes: list[dict[str, Any]], selector: dict[str, Any]
) -> tuple[dict[str, Any] | None, str]:
    """Deterministically match a UI node by selector priority."""
    rid = selector.get("resource_id") or ""
    text = selector.get("text") or ""
    desc = selector.get("content_desc") or ""

    # 1. resource_id + text
    if rid and text:
        for n in nodes:
            if n["resource_id"] == rid and n["text"] == text:
                return n, "resource_id+text"

    # 2. resource_id + content_desc
    if rid and desc:
        for n in nodes:
            if n["resource_id"] == rid and n["content_desc"] == desc:
                return n, "resource_id+content_desc"

    # 3. exact text
    if text:
        for n in nodes:
            if n["text"] == text:
                return n, "text"

    # 4. exact content_desc
    if desc:
        for n in nodes:
            if n["content_desc"] == desc:
                return n, "content_desc"

    # 5. resource_id alone (only if unique or first match)
    if rid:
        for n in nodes:
            if n["resource_id"] == rid:
                return n, "resource_id"

    return None, ""


def replay_macro(
    workflow_path: Path,
    device: str | None = None,
    use_llm_fallback: bool = True,
    allow_coord_fallback: bool = False,
    launch_start_app: bool = False,
    step_timeout_s: float = 5.0,
) -> dict[str, int]:
    """Replay a recorded macro workflow."""
    workflow = json.loads(workflow_path.read_text(encoding="utf-8"))
    steps: list[dict[str, Any]] = workflow.get("steps", [])
    start_pkg = workflow.get("start_package")

    if launch_start_app and start_pkg:
        print(f"Launching {start_pkg}...")
        launch_package(start_pkg, device=device)
        time.sleep(1.5)

    stats = {"total": len(steps), "deterministic": 0, "llm_fallback": 0, "coord_fallback": 0}
    print(f"Replaying '{workflow.get('name', workflow_path.stem)}' ({len(steps)} steps)...\n")

    for i, step in enumerate(steps, start=1):
        wait_s = float(step.get("wait_before_s", 0.5))
        if wait_s > 0:
            time.sleep(wait_s)

        action = step.get("action")
        if action == "swipe":
            x1, y1 = step["start_xy"]
            x2, y2 = step["end_xy"]
            dur = int(step.get("duration_ms", 300))
            swipe(x1, y1, x2, y2, duration_ms=dur, device=device)
            stats["deterministic"] += 1
            print(f"  [{i}/{len(steps)}] SWIPE ({x1},{y1}) -> ({x2},{y2})")
            continue

        if action == "text":
            txt = step["text"]
            input_text(txt, device=device)
            stats["deterministic"] += 1
            print(f"  [{i}/{len(steps)}] TEXT  {txt!r}")
            continue

        if action != "tap":
            raise ReplayError(f"Unsupported action at step {i}: {action!r}")

        selector = step.get("selector", {})
        deadline = time.monotonic() + step_timeout_s
        matched: dict[str, Any] | None = None
        strategy = ""
        last_nodes: list[dict[str, Any]] = []

        while time.monotonic() <= deadline:
            last_nodes = dump_ui_nodes(device=device)
            matched, strategy = match_node(last_nodes, selector)
            if matched:
                break
            time.sleep(0.5)

        if matched:
            cx, cy = matched["center"]
            tap(cx, cy, device=device)
            stats["deterministic"] += 1
            print(f"  [{i}/{len(steps)}] TAP   ({cx},{cy}) [deterministic: {strategy}]")
            continue

        # Hybrid LLM fallback (only when deterministic match failed)
        if use_llm_fallback and last_nodes:
            llm_pick = resolve_with_llm(step, last_nodes)
            if llm_pick:
                node = llm_pick["node"]
                cx, cy = node["center"]
                tap(cx, cy, device=device)
                stats["llm_fallback"] += 1
                print(
                    f"  [{i}/{len(steps)}] TAP   ({cx},{cy}) [LLM fallback: {llm_pick['reason']}]"
                )
                # If LLM dismissed a popup, retry matching the original target once
                if llm_pick.get("is_popup_dismiss"):
                    time.sleep(0.8)
                    retry_nodes = dump_ui_nodes(device=device)
                    retry_match, retry_strat = match_node(retry_nodes, selector)
                    if retry_match:
                        rcx, rcy = retry_match["center"]
                        tap(rcx, rcy, device=device)
                        print(
                            f"           -> resumed target ({rcx},{rcy}) [{retry_strat}]"
                        )
                continue

        # Last-resort coordinate fallback
        if allow_coord_fallback and selector.get("fallback_xy"):
            fx, fy = selector["fallback_xy"]
            tap(fx, fy, device=device)
            stats["coord_fallback"] += 1
            print(f"  [{i}/{len(steps)}] TAP   ({fx},{fy}) [coord fallback]")
            continue

        raise ReplayError(
            f"Step {i} failed: could not find element {selector}. "
            "Set GEMINI_API_KEY or OPENAI_API_KEY for LLM fallback, or pass --coord-fallback."
        )

    print(
        f"\nDone! {stats['deterministic']} deterministic, "
        f"{stats['llm_fallback']} LLM fallback, {stats['coord_fallback']} coord fallback."
    )
    return stats
