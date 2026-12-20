"""Does the closed-sides check tell an open slatted crate from closed ones? Headless, no GPU.
blender.exe -b --factory-startup --python open_sides_test.py -- <out.json> <cases.json>
cases.json: [{"blend": path, "request": "...", "open": true|false}, ...]. Each scene is opened in turn and
modes.open_sides runs on its meshes. Exit code 1 when any case disagrees with "open"."""
import json
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, CASES = argv[0], json.load(open(argv[1], encoding="utf-8"))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
results, fails = [], 0
for case in CASES:
    bpy.ops.wm.open_mainfile(filepath=case["blend"])
    import addon_utils
    addon_utils.enable("mcp_panel_local", default_set=False)
    from mcp_panel_local import modes as M
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.visible_get()]
    probs = M.open_sides(meshes, case["request"])
    got_open = bool(probs)
    ok = got_open == case["open"]
    fails += not ok
    results.append({"blend": case["blend"], "want_open": case["open"], "got_open": got_open, "ok": ok,
                    "problems": probs})
    print(("PASS " if ok else "FAIL ") + os.path.basename(os.path.dirname(case["blend"])), probs[:2])
json.dump(results, open(OUT, "w", encoding="utf-8"), indent=1)
print(f"OPEN_SIDES {'PASS' if not fails else 'FAIL'} {len(CASES) - fails}/{len(CASES)}")
sys.exit(1 if fails else 0)
