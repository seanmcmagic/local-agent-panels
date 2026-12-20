"""Shared cross-panel benchmark brief, live: "Make a small island with a lighthouse at sunset."

blender.exe --factory-startup --window-geometry 0 0 2400 1350 --no-window-focus --python lighthouse_test.py -- <out_dir> [port] [minutes]
Windowed factory-startup Blender with the chat column, the local model on 127.0.0.1:<port> (default 8080).
Saves a frame every ~1.5 s (for a video: frames.txt for ffmpeg concat), final.png, the last look image and
report.json (rounds, tool calls, errors, cut-offs, compactions, per-round tokens and tok/s, scene objects).
"""
import json
import os
import shutil
import sys
import tempfile
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, "lighthouse")
PORT = int(argv[1]) if len(argv) > 1 else 8080
MINUTES = float(argv[2]) if len(argv) > 2 else 20
BRIEF = os.environ.get("MCP_BRIEF") or "Make a small island with a lighthouse at sunset."
os.makedirs(OUT, exist_ok=True)

bpy.context.preferences.view.show_splash = False
bpy.context.preferences.view.ui_scale = 0.75
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A  # noqa: E402

p = A.prefs()
p.server = f"http://127.0.0.1:{PORT}/v1"
p.backend = "LOCAL"
p.context_preset = "medium"
A.STATE["look_dir"] = OUT        # look_<n>.jpg / .json beside report.json
if os.environ.get("MCP_ASSET_FOLDER"):          # prop_batch.py: GLBs go to its own folder
    p.asset_folder = os.environ["MCP_ASSET_FOLDER"]
FRAMES = []
FRAME_S = float(os.environ.get("MCP_FRAME_S") or 1.5)   # seconds between saved frames (0.5 for a smoother video)
R = {"brief": BRIEF, "port": PORT, "t0": time.time(), "addon_file": M.__file__, "frame_s": FRAME_S}
if os.environ.get("MCP_MODE"):                  # e.g. environment: skip the "Which kind of build?" card
    p.default_mode = os.environ["MCP_MODE"]


def grab(name=None):
    win = bpy.context.window_manager.windows[0]
    for a in win.screen.areas:
        a.tag_redraw()
    path = os.path.join(OUT, name or f"f{len(FRAMES):05d}.png")
    with bpy.context.temp_override(window=win, screen=win.screen, area=win.screen.areas[0]):
        bpy.ops.screen.screenshot(filepath=path)
    if not name:
        FRAMES.append((path, time.time()))


def finish():
    grab("final.png")
    look = os.path.join(tempfile.gettempdir(), "mcp_panel_look.jpg")
    if os.path.exists(look):
        shutil.copy(look, os.path.join(OUT, "last_look.jpg"))
    run = A.STATE["runs"][-1] if A.STATE["runs"] else {}
    # Keep the scene and every tool call, so the result can be rendered or replayed without asking the model again.
    with open(os.path.join(OUT, "calls.json"), "w", encoding="utf-8") as f:
        json.dump(A.STATE["calls"], f, indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "scene.blend"), copy=True)
    R.update(seconds=round(time.time() - R["t0"], 1), model=A.STATE["model"], n_ctx=A.STATE["n_ctx"],
             run={k: v for k, v in run.items() if k != "started"}, progress=A.STATE["progress"],
             log=[list(x) for x in A.LOG],
             tool_cards=sum(1 for k, _, _ in A.LOG if k in ("tool", "error")),
             error_cards=sum(1 for k, _, _ in A.LOG if k == "error"),
             objects=[(o.name, o.type) for o in bpy.context.scene.objects][:200])
    with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
        json.dump(R, f, indent=1)
    with open(os.path.join(OUT, "frames.txt"), "w", encoding="utf-8") as f:
        for i, (pth, t) in enumerate(FRAMES):
            nxt = FRAMES[i + 1][1] if i + 1 < len(FRAMES) else t + 2
            f.write(f"file '{os.path.basename(pth)}'\nduration {max(0.04, nxt - t):.3f}\n")
        if FRAMES:
            f.write(f"file '{os.path.basename(FRAMES[-1][0])}'\n")
    bpy.ops.wm.quit_blender()


STEP = {"n": 0, "sent": 0.0}


def tick():
    try:
        STEP["n"] += 1
        if STEP["n"] == 1:
            A.check_online()
            return 2.0
        if STEP["n"] == 2:
            R["online"] = A.STATE["online"]
            if not A.STATE["online"]:
                R["error"] = f"no model on :{PORT}"
                finish()
                return None
            grab()
            M.set_draft(BRIEF)
            grab()
            M.do_action("send", None)
            STEP["sent"] = time.time()
            return FRAME_S
        grab()
        if (A.STATE["busy"] or A.STATE.get("mode_card")) and time.time() - STEP["sent"] < MINUTES * 60:
            return FRAME_S
        if A.STATE["busy"]:
            A.STATE["stop"] = True
            R["timed_out"] = True
            if time.time() - STEP["sent"] < MINUTES * 60 + 120:
                return 1.5
        R["build_seconds"] = round(time.time() - STEP["sent"], 1)
        R["mode"] = A.STATE.get("mode")
        bpy.app.timers.register(lambda: (finish(), None)[-1], first_interval=1.0)
        return None
    except Exception:
        import traceback
        R["exception"] = traceback.format_exc()
        finish()
        return None


bpy.app.timers.register(tick, first_interval=2.0)
