"""Optional LLM fallback when deterministic UI matching fails."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any


def _compact_nodes(nodes: list[dict[str, Any]], limit: int = 80) -> list[dict[str, Any]]:
    """Summarize UI nodes to keep prompts small and fast."""
    compact: list[dict[str, Any]] = []
    for idx, n in enumerate(nodes):
        if not (n["text"] or n["content_desc"] or n["resource_id"] or n["clickable"]):
            continue
        compact.append(
            {
                "index": idx,
                "text": n["text"],
                "content_desc": n["content_desc"],
                "resource_id": n["resource_id"],
                "clickable": n["clickable"],
                "center": n["center"],
            }
        )
        if len(compact) >= limit:
            break
    return compact


def _build_prompt(step: dict[str, Any], nodes: list[dict[str, Any]]) -> str:
    selector = step.get("selector", {})
    compact = _compact_nodes(nodes)
    return (
        "You are assisting a mobile macro replayer. The deterministic selector could not "
        "find the target element on the current Android screen.\n\n"
        f"Intended target selector:\n{json.dumps(selector, indent=2)}\n\n"
        f"Current screen UI nodes:\n{json.dumps(compact, indent=2)}\n\n"
        "Pick the single best node index to tap (either the equivalent element whose label/id "
        "changed slightly, or a blocking popup button like 'Dismiss'/'Not now'/'Allow' if one "
        "is blocking the screen). Respond ONLY with valid JSON:\n"
        '{"node_index": <int or null>, "is_popup_dismiss": <bool>, "reason": "<short reason>"}'
    )


def _call_openai(prompt: str, api_key: str) -> dict[str, Any] | None:
    payload = {
        "model": os.environ.get("HYBRID_MACRO_OPENAI_MODEL", "gpt-4o-mini"),
        "response_format": {"type": "json_object"},
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0,
    }
    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    content = data["choices"][0]["message"]["content"]
    return json.loads(content)


def _call_gemini(prompt: str, api_key: str) -> dict[str, Any] | None:
    model = os.environ.get("HYBRID_MACRO_GEMINI_MODEL", "gemini-2.0-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0,
            "responseMimeType": "application/json",
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text)


def resolve_with_llm(
    step: dict[str, Any], nodes: list[dict[str, Any]]
) -> dict[str, Any] | None:
    """Ask Gemini or OpenAI (if configured) to pick a fallback UI node."""
    gemini_key = os.environ.get("GEMINI_API_KEY")
    openai_key = os.environ.get("OPENAI_API_KEY")
    if not gemini_key and not openai_key:
        return None

    prompt = _build_prompt(step, nodes)
    try:
        if gemini_key:
            result = _call_gemini(prompt, gemini_key)
        else:
            result = _call_openai(prompt, openai_key or "")
    except (urllib.error.URLError, KeyError, IndexError, json.JSONDecodeError, TimeoutError):
        return None

    if not isinstance(result, dict):
        return None
    idx = result.get("node_index")
    if isinstance(idx, int) and 0 <= idx < len(nodes):
        return {
            "node": nodes[idx],
            "is_popup_dismiss": bool(result.get("is_popup_dismiss", False)),
            "reason": str(result.get("reason", "")),
        }
    return None
