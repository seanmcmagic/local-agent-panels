"""Windowed screenshot of the 'Which kind of build?' card. No model is needed: the card shows before any run.
blender.exe --factory-startup --window-geometry 0 0 2400 1350 --no-window-focus --python card_shot.py -- <out_dir>
"""
import os
import sys

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else HERE
os.makedirs(OUT, exist_ok=True)
bpy.context.preferences.view.show_splash = False
bpy.context.preferences.view.ui_scale = 1.0
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

A.prefs().server = "http://127.0.0.1:9/v1"   # nothing listens there: the card needs no model
STEP = {"n": 0}


def tick():
    STEP["n"] += 1
    if STEP["n"] == 2:
        A.STATE.update(online=True, model="Qwen4-35B-A3B", n_ctx=65536, checked=1e12)  # label only, no requests
        A.send("Make a wooden crate")
        A.STATE["mode_card"]["deadline"] = float("inf")
        return 2.0
    if STEP["n"] == 3:
        win = bpy.context.window_manager.windows[0]
        for a in win.screen.areas:
            a.tag_redraw()
        return 1.0
    if STEP["n"] == 4:
        win = bpy.context.window_manager.windows[0]
        with bpy.context.temp_override(window=win, screen=win.screen, area=win.screen.areas[0]):
            bpy.ops.screen.screenshot(filepath=os.path.join(OUT, "mode_card.png"))
        import json
        import mcp_panel_local as P
        res = {}
        hits = {(h[4], str(h[5])): h for h in P.UI["hits"]}
        res["actions"] = sorted({k[0] for k in hits if k[0].startswith("mode_")})
        h = hits.get(("mode_pick", "scene"))
        if h:
            P.click((h[0] + h[2]) / 2, (h[1] + h[3]) / 2)
        res["after_tile_click"] = A.STATE["mode_card"]["pick"]
        h = hits.get(("mode_scene", "empty"))
        if h:
            P.click((h[0] + h[2]) / 2, (h[1] + h[3]) / 2)
        res["after_radio_click"] = A.STATE["mode_card"]["scene"]
        A.STATE["mode_card"]["scene"] = "keep"
        h = hits.get(("mode_go", "None"))
        if h:
            P.click((h[0] + h[2]) / 2, (h[1] + h[3]) / 2)
        res["after_start_click"] = {"mode": A.STATE["mode"], "card": A.STATE["mode_card"]}
        A.STATE["stop"] = True
        with open(os.path.join(OUT, "card_clicks.json"), "w") as f:
            json.dump(res, f)
        bpy.app.timers.register(lambda: (bpy.ops.wm.quit_blender(), None)[-1], first_interval=2.0)
        return None
    return 2.5


bpy.app.timers.register(tick, first_interval=3.0)
