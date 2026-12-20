"""Background (no window, no GPU) check of the Claude backend: Claude Code drives Blender through the panel's MCP endpoint.

blender.exe -b --factory-startup --python cloud_test.py -- <out.json>
"""
import json
import os
import sys
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "cloud_test.json")
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A, backends as B  # noqa: E402

p = A.prefs()
p.backend = "CLAUDE"
R = {"exe": B.claude_exe(), "t0": time.time()}
A.send("Use get_scene, then use run_python to add a cube named CloudCube at x=3. "
       "Reply in one sentence with what the scene now holds.")
while A.STATE["busy"] and time.time() - R["t0"] < 240:
    A.pump()            # run queued tool calls on this (main) thread
    time.sleep(0.05)
R["seconds"] = round(time.time() - R["t0"], 1)
R["log"] = [list(x) for x in A.LOG]
R["cloudcube"] = "CloudCube" in bpy.data.objects
R["model"] = B.CLAUDE["model"]
R["session"] = bool(B.CLAUDE["session"])
R["ctx_used"] = A.STATE["ctx_used"]
R["port"] = B.SRV["port"]
B.stop_server()
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1)
