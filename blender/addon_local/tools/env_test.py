"""Headless test of Environment mode, the assets tool (Poly Haven), the scatter tool and the end-of-build check.
No GPU, no model: the tools are called the way the model would call them.
blender.exe -b --factory-startup --python env_test.py -- <out.json> [addon_parent_dir]
Needs internet for the Poly Haven part (about 7 MB on the first run, cached after). Exit code 1 on any failure.
"""
import json
import os
import sys
import tempfile
import time

import bpy

FAKE_HOME = os.path.join(tempfile.gettempdir(), "mcp_env_test_home")     # exports and the cache stay out of Documents
os.environ["USERPROFILE"] = os.environ["HOME"] = FAKE_HOME
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "env_test.json"
sys.path.insert(0, argv[1] if len(argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local  # noqa: E402
from mcp_panel_local import agent as A, assets as AS, modes as M, scatter as SC  # noqa: E402

R, FAIL = {"addon_file": mcp_panel_local.__file__}, []


def check(name, ok, detail=""):
    R[name] = {"ok": bool(ok), "detail": detail if isinstance(detail, (str, int, float, list, dict)) else str(detail)}
    if not ok:
        FAIL.append(f"{name}: {detail}")


def js(out):
    try:
        return json.JSONDecoder().raw_decode(out.strip())[0]
    except Exception:
        print("NOT JSON:", out[:1500])
        return {"raw": out[:400]}


def tool(tool_name, **args):
    out, _img = A.call_tool(tool_name, args)
    return out


# --- routing
for text, want in [("a forest clearing with a campfire at dusk", ("environment", True)),
                   ("a forest level for my game", ("environment", True)),
                   ("Make a wooden crate for my three.js game", ("game_asset", True)),
                   ("Make a wooden barrel for a fantasy village game", ("game_asset", False)),
                   ("a village with a well", ("environment", False)),
                   ("a red cube", ("scene", False))]:
    check(f"guess: {text}", M.guess(text) == want, M.guess(text))

A.STATE["mode"] = "environment"
p = A.prefs()
p.asset_cache = os.path.join(FAKE_HOME, "phcache")

# --- offline: a plain sentence, not a traceback
real_api = AS.API
AS.API = "https://offline.invalid"
idx = os.path.join(AS.cache_dir(p.asset_cache), "_index.json")
had_index = os.path.exists(idx)
if had_index:
    os.rename(idx, idx + ".hold")
out = tool("assets", action="search", query="rock")
check("offline: plain error", out.startswith("ERROR: Poly Haven can't be reached") and "Traceback" not in out, out[:200])
if had_index:
    os.rename(idx + ".hold", idx)
AS.API = real_api

# --- a small environment, the way the model would build it
for o in list(bpy.data.objects):          # an empty scene (a factory reload would unload the add-on)
    bpy.data.objects.remove(o, do_unlink=True)
terrain = A.t_skill("terrain").split("```python\n")[1].split("```")[0]
out = tool("run_python", code=terrain)
check("terrain block", "ground triangles 12800" in out, out[-200:])

t0 = time.time()
out = tool("assets", action="search", query="dusk", kind="hdri")
check("search hdri", "hdri" in out and "ERROR" not in out, out[:300])
out = tool("assets", action="get", id="kloofendal_48d_partly_cloudy_puresky", strength=0.5)
check("get hdri", '"world"' in out and "Poly Haven (CC0)" in out, out[:300])
out = tool("assets", action="get", id="forest_ground_04", objects=["Ground"])
check("get texture", '"tile_m": 3.15' in out, out[:300])
out = tool("assets", action="get", id="rock_moss_set_01", library=True)
rep = js(out)
check("rock set as library", rep.get("collection") == "Lib_rock_moss_set_01" and len(rep.get("sources", [])) == 6
      and max(rep.get("triangles_each", [99999])) <= 2100, rep)
out = tool("assets", action="get", id="rock_moss_set_01", variant=3, location=[6, 4])
rep = js(out)
check("placed boulder on the ground", rep.get("object") == "rock_moss_set_01" and len(rep["location"]) == 3, rep)
R["poly_haven_seconds"] = round(time.time() - t0, 1)
credits = bpy.data.texts.get("Asset credits")
check("credits text", credits and credits.as_string().count("Poly Haven (CC0)") == 3,
      credits.as_string() if credits else "missing")

camp = A.t_skill("build-an-environment").split("```python\n")[1].split("```")[0]
out = tool("run_python", code=camp)
check("campfire block", "campfire Campfire" in out, out[-200:])
trees = A.t_skill("scatter-with-geometry-nodes").split("```python\n")[1].split("```")[0]
tool("run_python", code=trees)
out = tool("scatter", name="Trees", ground="Ground", sources=["TreeSrc_0", "TreeSrc_1", "TreeSrc_2"], center=[0, 0],
           inner_radius=10, outer_radius=50, count=140, scale_min=0.8, scale_max=1.3)
tr = js(out)
check("tree scatter count", 80 <= tr["instances"] <= 165, tr)
out = tool("scatter", name="Rocks", ground="Ground", sources=["Lib_rock_moss_set_01"], count=15, scale_min=0.2,
           scale_max=0.5, avoid=["Campfire"], clearance=2.0, outer_radius=30)
rk = js(out)
check("rock scatter count", 5 <= rk["instances"] <= 20, rk)

# nothing inside the clearing, nothing on the campfire, no two trees overlapping
deps = bpy.context.evaluated_depsgraph_get()
pos = {"Trees": [], "Rocks": []}
for inst in deps.object_instances:
    if inst.is_instance and inst.parent and inst.parent.original.name.startswith("Scatter_"):
        pos[inst.parent.original.name[8:]].append(inst.matrix_world.translation.copy())
inside = [v for v in pos["Trees"] if v.xy.length < 10 - 0.01]
check("clearing kept empty", not inside, len(inside))
near_fire = [v for v in pos["Rocks"] if v.xy.length < 2.0]
check("rocks keep off the campfire", not near_fire, len(near_fire))
gaps = [min((a.xy - b.xy).length for j, b in enumerate(pos["Trees"]) if j != i) for i, a in enumerate(pos["Trees"])]
check("tree spacing >= one crown width", min(gaps) >= 2 * 1.9 * 1.3 * 0.99, round(min(gaps), 2))

# --- budget: the old per-object count misses scatter copies, the new one does not
old = M.triangles()
new, copies = M.scene_triangles()
R["triangles_old_count"], R["triangles_new_count"], R["copies"] = old, new, copies
holders = [bpy.data.objects["Scatter_Trees"], bpy.data.objects["Scatter_Rocks"]]
old_on_scatter = M.triangles(holders)                      # the game-asset count: each object's own mesh
own = sum(len(p.polygons) and sum(len(q.vertices) - 2 for q in p.polygons) for p in
          [o.data for o in bpy.context.scene.objects if o.type == "MESH" and o.visible_get() and o not in holders])
R["triangles_old_count_on_scatter"] = old_on_scatter
check("old count misses scatter copies", old_on_scatter == 0, old_on_scatter)
check("budget counts scattered copies", new == own + tr["triangles"] + rk["triangles"] and copies ==
      tr["instances"] + rk["instances"], {"new": new, "own": own, "scatter": tr["triangles"] + rk["triangles"]})
A.STATE.setdefault("env_seen", {}).clear()
M.ENV_TRI_BUDGET, keep = 1000, M.ENV_TRI_BUDGET
notes = M.env_running_notes(A.STATE)
M.ENV_TRI_BUDGET = keep
check("over-budget note", notes and "scattered copies counted" in notes[0], notes)

# --- floating check
bpy.ops.mesh.primitive_cube_add(size=1, location=(3, -3, 2.0))
bpy.context.active_object.name = "FloatingCrate"
probs = M.floating_or_sunk(M.hero_objects())
check("floating crate found", any("FloatingCrate" in x for x in probs), probs)
bpy.data.objects.remove(bpy.data.objects["FloatingCrate"])

# --- the end-of-build check: camera framed by the panel, GLB with the scatter in it, re-import equal
msgs, run = [], {}
A.STATE["requests"] = ["a forest clearing with a campfire at dusk"]
again = A.environment_finish(msgs, run)
chk = run["env_checks"][-1]
rep = chk["report"]
R["finish"] = {k: v for k, v in rep.items() if k != "camera"}
R["camera"] = rep.get("camera")
check("finish passes", not chk["problems"] and again is False, chk["problems"])
check("glb carries the scatter", rep.get("reimport", {}).get("triangles", 0) >= 0.98 * rep.get("triangles", 1), rep.get("reimport"))
cam = bpy.context.scene.camera
check("camera made and framed", cam is not None and rep["camera"]["points_out"] == 0 and not rep["camera"]["blocked"],
      rep["camera"])
from mcp_panel_local.agent import frame_misses  # noqa: E402
miss = frame_misses(bpy.context.scene, cam)
check("nothing important cut off", not [m for m in miss if not m.startswith(("Scatter_", "Ground"))], miss)
# render what the camera sees (CPU, tiny) so a person can judge the framing
sc = bpy.context.scene
sc.render.resolution_percentage = 50
try:
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 16
except Exception:
    pass
sc.render.filepath = os.path.join(os.path.dirname(os.path.abspath(OUT)), "env_test_camera.png")
bpy.ops.render.render(write_still=True)
R["render"] = sc.render.filepath

R["fail"] = FAIL
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1, default=str)
print(("ENV_TEST FAIL " + "; ".join(FAIL)) if FAIL else f"ENV_TEST PASS {sum(1 for v in R.values() if isinstance(v, dict) and 'ok' in v)} checks")
sys.exit(1 if FAIL else 0)
