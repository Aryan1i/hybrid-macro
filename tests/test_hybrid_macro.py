"""Unit tests for hybrid-macro core matching and coordinate logic."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from hybrid_macro.adb_utils import (
    _parse_bounds,
    dump_ui_nodes,
    find_node_at,
    get_foreground_package,
    get_screen_size,
    get_touch_device_info,
    input_text,
    list_devices,
)
from hybrid_macro.cli import main as cli_main
from hybrid_macro.llm_fallback import _compact_nodes
from hybrid_macro.recorder import _build_selector, _describe_selector, _scale_coord
from hybrid_macro.replayer import ReplayError, match_node, replay_macro


SAMPLE_NODES = [
    {
        "text": "",
        "content_desc": "",
        "resource_id": "com.app:id/container",
        "class_name": "android.widget.FrameLayout",
        "package": "com.app",
        "clickable": False,
        "enabled": True,
        "bounds": [0, 0, 720, 1600],
        "center": [360, 800],
        "area": 720 * 1600,
    },
    {
        "text": "Search",
        "content_desc": "Search button",
        "resource_id": "com.app:id/search_btn",
        "class_name": "android.widget.Button",
        "package": "com.app",
        "clickable": True,
        "enabled": True,
        "bounds": [40, 100, 680, 180],
        "center": [360, 140],
        "area": 640 * 80,
    },
    {
        "text": "Settings",
        "content_desc": "",
        "resource_id": "",
        "class_name": "android.widget.TextView",
        "package": "com.app",
        "clickable": True,
        "enabled": True,
        "bounds": [40, 220, 300, 280],
        "center": [170, 250],
        "area": 260 * 60,
    },
]


class HybridMacroTests(unittest.TestCase):
    def test_scale_coord(self) -> None:
        self.assertEqual(_scale_coord(0, 0, 719, 720), 0)
        self.assertEqual(_scale_coord(719, 0, 719, 720), 720)
        self.assertEqual(_scale_coord(360, 0, 720, 720), 360)

    def test_find_node_at_prefers_specific_child(self) -> None:
        node = find_node_at(SAMPLE_NODES, 100, 140)
        self.assertIsNotNone(node)
        assert node is not None
        self.assertEqual(node["resource_id"], "com.app:id/search_btn")

    def test_match_node_priority(self) -> None:
        n1, s1 = match_node(
            SAMPLE_NODES,
            {"resource_id": "com.app:id/search_btn", "text": "Search", "content_desc": ""},
        )
        self.assertEqual(s1, "resource_id+text")
        self.assertEqual(n1["center"], [360, 140])

        n2, s2 = match_node(
            SAMPLE_NODES,
            {"resource_id": "", "text": "Settings", "content_desc": ""},
        )
        self.assertEqual(s2, "text")
        self.assertEqual(n2["center"], [170, 250])

        n3, s3 = match_node(
            SAMPLE_NODES,
            {"resource_id": "", "text": "NonExistent", "content_desc": ""},
        )
        self.assertIsNone(n3)
        self.assertEqual(s3, "")

        n4, s4 = match_node(
            SAMPLE_NODES,
            {"resource_id": "com.app:id/search_btn", "text": "", "content_desc": "Search button"},
        )
        self.assertEqual(s4, "resource_id+content_desc")
        self.assertEqual(n4["center"], [360, 140])

        n5, s5 = match_node(
            SAMPLE_NODES,
            {"resource_id": "", "text": "", "content_desc": "Search button"},
        )
        self.assertEqual(s5, "content_desc")
        self.assertEqual(n5["center"], [360, 140])

        n6, s6 = match_node(
            SAMPLE_NODES,
            {"resource_id": "com.app:id/search_btn", "text": "", "content_desc": ""},
        )
        self.assertEqual(s6, "resource_id")
        self.assertEqual(n6["center"], [360, 140])

    def test_cli_list_and_show_with_temp_dir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wf_dir = Path(tmp)
            (wf_dir / "sample.json").write_text(
                json.dumps({"name": "sample", "steps": [{"action": "tap"}]}),
                encoding="utf-8",
            )
            self.assertEqual(cli_main(["--workflows-dir", str(wf_dir), "list"]), 0)
            self.assertEqual(cli_main(["--workflows-dir", str(wf_dir), "show", "sample"]), 0)

    def test_parse_bounds_and_dump_ui_nodes(self) -> None:
        self.assertEqual(_parse_bounds("[10,20][110,220]"), [10, 20, 110, 220])
        self.assertIsNone(_parse_bounds("invalid"))

        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<hierarchy rotation="0">'
            '<node text="OK" content-desc="Confirm" resource-id="com.app:id/ok" '
            'class="android.widget.Button" package="com.app" clickable="true" '
            'enabled="true" bounds="[0,0][100,50]" />'
            "</hierarchy>"
        )
        with patch("hybrid_macro.adb_utils.run_adb", side_effect=["", xml]):
            nodes = dump_ui_nodes()
        self.assertEqual(len(nodes), 1)
        self.assertEqual(nodes[0]["text"], "OK")
        self.assertEqual(nodes[0]["center"], [50, 25])

    def test_replay_rejects_unsupported_action(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wf = Path(tmp) / "bad.json"
            wf.write_text(
                json.dumps({"name": "bad", "steps": [{"action": "unknown_op", "wait_before_s": 0}]}),
                encoding="utf-8",
            )
            with self.assertRaises(ReplayError):
                replay_macro(wf)

    def test_compact_nodes_filters_and_limits(self) -> None:
        empty_node = {
            "text": "",
            "content_desc": "",
            "resource_id": "",
            "clickable": False,
            "center": [0, 0],
        }
        compact = _compact_nodes([empty_node, *SAMPLE_NODES], limit=2)
        self.assertEqual(len(compact), 2)
        self.assertEqual(compact[1]["text"], "Search")

    def test_build_and_describe_selector(self) -> None:
        sel = _build_selector(SAMPLE_NODES[1], 100, 140)
        self.assertEqual(sel["resource_id"], "com.app:id/search_btn")
        self.assertEqual(sel["fallback_xy"], [360, 140])
        self.assertEqual(_describe_selector(sel), "Search | Search button")

        empty_sel = _build_selector(None, 50, 75)
        self.assertEqual(empty_sel["fallback_xy"], [50, 75])
        self.assertEqual(_describe_selector(empty_sel), "coords [50, 75]")

    def test_list_devices_filters_ready_devices(self) -> None:
        adb_out = (
            "List of devices attached\n"
            "10.7.9.157:45467\tdevice\n"
            "emulator-5554\toffline\n"
            "ABC123\tunauthorized\n"
        )
        with patch("hybrid_macro.adb_utils.run_adb", return_value=adb_out):
            self.assertEqual(list_devices(), ["10.7.9.157:45467"])

    def test_get_screen_size_and_touch_device_info(self) -> None:
        wm_out = "Physical size: 720x1600\nOverride size: 1080x2400\n"
        with patch("hybrid_macro.adb_utils.run_adb", return_value=wm_out):
            self.assertEqual(get_screen_size(), (1080, 2400))

        getevent_out = (
            "add device 1: /dev/input/event4\n"
            "  ABS_MT_POSITION_X : value 0, min 0, max 7199, fuzz 0, flat 0\n"
            "  ABS_MT_POSITION_Y : value 0, min 0, max 15999, fuzz 0, flat 0\n"
        )
        with patch("hybrid_macro.adb_utils.run_adb", return_value=getevent_out):
            info = get_touch_device_info()
        self.assertEqual(info.device_path, "/dev/input/event4")
        self.assertEqual((info.max_x, info.max_y), (7199, 15999))

    def test_cli_replay_missing_workflow_returns_nonzero(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc = cli_main(["--workflows-dir", tmp, "replay", "does_not_exist"])
            self.assertEqual(rc, 1)

    def test_replay_macro_deterministic_tap_swipe_and_text(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wf = Path(tmp) / "flow.json"
            wf.write_text(
                json.dumps(
                    {
                        "name": "flow",
                        "steps": [
                            {
                                "action": "tap",
                                "selector": {"resource_id": "com.app:id/search_btn", "text": "Search"},
                                "wait_before_s": 0,
                            },
                            {
                                "action": "swipe",
                                "start_xy": [100, 800],
                                "end_xy": [100, 200],
                                "duration_ms": 250,
                                "wait_before_s": 0,
                            },
                            {"action": "text", "text": "hello", "wait_before_s": 0},
                        ],
                    }
                ),
                encoding="utf-8",
            )
            with (
                patch("hybrid_macro.replayer.dump_ui_nodes", return_value=SAMPLE_NODES),
                patch("hybrid_macro.replayer.tap") as mock_tap,
                patch("hybrid_macro.replayer.swipe") as mock_swipe,
                patch("hybrid_macro.replayer.input_text") as mock_text,
            ):
                stats = replay_macro(wf, use_llm_fallback=False)
            self.assertEqual(stats["deterministic"], 3)
            mock_tap.assert_called_once_with(360, 140, device=None)
            mock_swipe.assert_called_once_with(100, 800, 100, 200, duration_ms=250, device=None)
            mock_text.assert_called_once_with("hello", device=None)

    def test_replay_macro_coord_fallback(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wf = Path(tmp) / "coord.json"
            wf.write_text(
                json.dumps(
                    {
                        "name": "coord",
                        "steps": [
                            {
                                "action": "tap",
                                "selector": {"text": "MissingButton", "fallback_xy": [123, 456]},
                                "wait_before_s": 0,
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            with (
                patch("hybrid_macro.replayer.dump_ui_nodes", return_value=SAMPLE_NODES),
                patch("hybrid_macro.replayer.tap") as mock_tap,
            ):
                stats = replay_macro(
                    wf,
                    use_llm_fallback=False,
                    allow_coord_fallback=True,
                    step_timeout_s=0.0,
                )
            self.assertEqual(stats["coord_fallback"], 1)
            mock_tap.assert_called_once_with(123, 456, device=None)

    def test_get_foreground_package_parses_both_formats(self) -> None:
        out1 = "  mResumedActivity: ActivityRecord{abc u0 com.android.settings/.Settings t12}"
        with patch("hybrid_macro.adb_utils.run_adb", return_value=out1):
            self.assertEqual(get_foreground_package(), "com.android.settings")

        out2 = "  topResumedActivity=ActivityRecord{def u0 com.whatsapp/.HomeActivity t99}"
        with patch("hybrid_macro.adb_utils.run_adb", return_value=out2):
            self.assertEqual(get_foreground_package(), "com.whatsapp")

    def test_replay_macro_raises_when_element_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            wf = Path(tmp) / "missing.json"
            wf.write_text(
                json.dumps(
                    {
                        "name": "missing",
                        "steps": [
                            {
                                "action": "tap",
                                "selector": {"text": "DoesNotExist"},
                                "wait_before_s": 0,
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            with patch("hybrid_macro.replayer.dump_ui_nodes", return_value=SAMPLE_NODES):
                with self.assertRaises(ReplayError):
                    replay_macro(
                        wf,
                        use_llm_fallback=False,
                        allow_coord_fallback=False,
                        step_timeout_s=0.0,
                    )

    def test_input_text_escapes_spaces(self) -> None:
        with patch("hybrid_macro.adb_utils.run_adb") as mock_run:
            input_text("hello world", device="DEV1")
        mock_run.assert_called_once_with("shell", "input", "text", "hello%sworld", device="DEV1")


if __name__ == "__main__":
    unittest.main()
