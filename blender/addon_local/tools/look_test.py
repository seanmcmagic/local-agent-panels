"""Ask the local model the Game-asset look question about a saved scene (needs a vision model and a window).
  blender --factory-startup --window-geometry 0 0 2400 1350 --no-window-focus scene.blend --python look_test.py -- OUT.json PORT "request"
Writes the verdict to OUT.json; each look (image + reply) is saved as look_<n>.jpg/.json beside it."""
import json
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, PORT, REQ = argv[0], int(argv[1]), argv[2]
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

A.prefs().server = f"http://127.0.0.1:{PORT}/v1"
A.prefs().backend = "LOCAL"


def go():
    res = {}
    try:
        A.STATE["model"] = (A.api("/models", timeout=10).get("data") or [{}])[0].get("id", "local")
        # look_check marshals viewport work through on_main; here we already are on the main thread
        A.on_main = lambda fn, *a, timeout=None, **k: fn(*a, **k)
        A.STATE["look_dir"] = os.path.dirname(os.path.abspath(OUT))
        res = A.look_verdict(REQ, {})
    except Exception as e:
        res = {"error": f"{type(e).__name__}: {e}"}
    json.dump(res, open(OUT, "w", encoding="utf-8"), indent=1)
    bpy.ops.wm.quit_blender()


bpy.app.timers.register(go, first_interval=3.0)
