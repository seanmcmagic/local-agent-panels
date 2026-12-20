"""Headless checks for the 12-19 lighthouse findings. No GPU, no model.
blender.exe -b --factory-startup <lighthouse scene.blend> --python hint_checks.py -- <out.json> [addon_parent_dir]
Checks: (1) shading reset to Solid after a tool call while the local model works, (2) Window-coordinate sky
flagged, (3) the model's camera that cropped the dome flagged, (4) a wide camera passes, (5) hints in the prompt.
"""
import json
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
sys.path.insert(0, argv[1] if len(argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

R = {}
after = getattr(A, "after_python", lambda: [])
screens = [w.screen for w in bpy.context.window_manager.windows] or list(bpy.data.screens)  # what is on screen
spaces = [a.spaces.active for sc in screens for a in sc.areas if a.type == "VIEW_3D"]
A.STATE["solid_lock"] = True           # as during a local-model run (solid_shading(True) sets it)
for sp in spaces:
    sp.shading.type = "MATERIAL"          # what the model did 5 times in the rerun
notes = after()
R["1_shading_reset"] = bool(spaces) and all(sp.shading.type == "SOLID" for sp in spaces) and any("Solid" in n for n in notes)
R["2_window_sky_flagged"] = any("Window" in n for n in notes)
R["3_cropped_camera_flagged"] = any("LighthouseDome" in n for n in notes if "camera frame" in n)
cam, t = bpy.context.scene.camera, bpy.data.objects["LighthouseTower"]
from mathutils import Vector  # noqa: E402
cam.location = t.location + (cam.location - t.location) * 2.5
cam.rotation_euler = (t.location + Vector((0, 0, t.dimensions.z * 0.6)) - cam.location).to_track_quat("-Z", "Y").to_euler()
bpy.context.view_layer.update()
notes2 = after()
R["4_wide_camera_dome_ok"] = hasattr(A, "after_python") and not any("LighthouseDome" in n for n in notes2)
R["4_still_out"] = [n for n in notes2 if "camera frame" in n]
P = A.system_prompt() if hasattr(A, "system_prompt") else A.SYSTEM
R["5_prompt_hints"] = "Sky Texture" in P and "fully in frame" in P
R["passed"] = sum(1 for k, v in R.items() if k[0].isdigit() and k[1] == "_" and v is True)
R["notes"] = notes
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1)
print("CHECKS", R["passed"], "of 5")
