"""Windowed smoke test + screenshots for the local MCP chat column (no mouse, no user prefs).

blender.exe --factory-startup --window-geometry 0 0 2400 1350 --no-window-focus --python shot_test.py -- <out_dir> [prompt]
Set MCP_SHOT_UI_SCALE (e.g. 0.75) to pick the UI scale. Writes <out_dir>/report.json, 1_empty.png, 2_busy.png and
3_reply.png (when a prompt is given) and quits.
"""
import json
import os
import sys
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, "shots")
PROMPT = argv[1] if len(argv) > 1 else ""
os.makedirs(OUT, exist_ok=True)
REPORT = {"t0": time.time()}

bpy.context.preferences.view.show_splash = False  # read before the splash opens
bpy.context.preferences.view.ui_scale = float(os.environ.get("MCP_SHOT_UI_SCALE", "1.0"))
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A  # noqa: E402


def shot(name):
    win = bpy.context.window_manager.windows[0]
    with bpy.context.temp_override(window=win, screen=win.screen, area=win.screen.areas[0]):
        bpy.ops.screen.screenshot(filepath=os.path.join(OUT, name))
    REPORT.setdefault("shots", []).append(name)


def finish():
    REPORT["log"] = [list(x) for x in A.LOG]
    REPORT["state"] = {k: v for k, v in A.STATE.items() if k != "msgs"}
    REPORT["seconds"] = round(time.time() - REPORT["t0"], 1)
    with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
        json.dump(REPORT, f, indent=1)
    bpy.ops.wm.quit_blender()


STEP = {"n": 0, "sent": 0.0}


def draft():
    t = bpy.data.texts.get(M.TEXT_NAME)
    return t.as_string() if t else None


def tick():
    try:
        return _tick()
    except Exception:
        import traceback
        REPORT["error"] = traceback.format_exc()
        finish()
        return None


def _tick():
    STEP["n"] += 1
    win = bpy.context.window_manager.windows[0]
    if STEP["n"] == 1:
        a = M.chat_area(win.screen)
        REPORT["areas"] = [(x.type, x.x, x.y, x.width, x.height) for x in win.screen.areas]
        REPORT["window_h"] = win.height
        REPORT["chat_area"] = (a.x, a.y, a.width, a.height) if a else None
        REPORT["icons_loaded"] = len(M.TEX)
        REPORT["keymap_items"] = len(M.KEYMAPS)
        try:
            REPORT["read_log"] = A.t_log()[:200]
        except Exception as e:
            REPORT["read_log"] = f"FAILED {type(e).__name__}: {e}"
        A.check_online()
        return 1.5
    if STEP["n"] == 2:
        REPORT["online"] = A.STATE["online"]
        REPORT["model"] = A.STATE["model"]
        shot("1_empty.png")
        fills = [h for h in M.UI["hits"] if h[4] == "fill"]
        REPORT["fill_cards"] = len(fills)
        if fills:  # click the first example card through the same hit-test the mouse uses
            x0, y0, x1, y1, _, _ = fills[0]
            M.click((x0 + x1) / 2, (y0 + y1) / 2)
            REPORT["fill_result"] = draft()
        if not PROMPT or not A.STATE["online"]:
            finish()
            return None
        M.set_draft(PROMPT)
        M.do_action("send", None)            # what Enter and the send button do
        REPORT["draft_after_send"] = draft()
        STEP["sent"] = time.time()
        return 0.6
    if STEP["n"] == 3:
        shot("2_busy.png")
        return 0.5
    if A.STATE["busy"] and time.time() - STEP["sent"] < 90:
        return 0.5
    REPORT["reply_seconds"] = round(time.time() - STEP["sent"], 1)
    M.set_draft("Now make it blue")              # show a draft in the composer for the last shot
    STEP["n"] = 100
    bpy.app.timers.register(lambda: (shot("3_reply.png"), finish(), None)[-1], first_interval=0.8)
    return None


bpy.app.timers.register(tick, first_interval=1.5)
