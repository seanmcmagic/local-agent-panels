"""Headless: the scatter tool (one tested PCG graph). Rocks scattered on an island over a sea land on the island, not in
the sea (min_z), stay within the budget, and two kinds of mesh are both used. A commandlet never ticks, so the test
pumps the editor (LocalAgentPanelLibrary.pump_engine) as PCG's own builder does. Writes $LAP_OUT/scatter_test.json."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

lap.STATE["sync"] = True
stage("scatter")   # a fresh level: the default untitled world has no collision (MEASURED 12-20)
S = lap.t_spawn_actor
S("plane", "Sea", [0, 0, 0], None, [200, 200, 1])
S("cylinder", "IslandSand", [0, 0, 40], None, [12, 12, 0.8])
t0 = time.time()
msg = lap.run_tool("scatter", {"label": "ShoreRocks", "meshes": ["sphere", "cube"], "center": [0, 0, 0], "radius_m": 10,
                               "count": 40, "min_z": 30})[0]
call_s = round(time.time() - t0, 2)
comp = lap._find("ShoreRocks").get_component_by_class(unreal.PCGComponent)
ticks, t1 = 0, time.time()
for i in range(80):
    ticks += unreal.LocalAgentPanelLibrary.pump_engine(0.25)
    if comp.get_editor_property("generated"):
        break
gen_s = round(time.time() - t1, 2)
vol = lap._find("ShoreRocks")
zs, meshes = [], set()
for c in vol.get_components_by_class(unreal.InstancedStaticMeshComponent):
    meshes.add(c.static_mesh.get_name() if c.static_mesh else "")
    zs += [c.get_instance_transform(i, True).translation.z for i in range(c.get_instance_count())]
xy_ok = True
for c in vol.get_components_by_class(unreal.InstancedStaticMeshComponent):
    for i in range(c.get_instance_count()):
        t = c.get_instance_transform(i, True).translation
        xy_ok &= (t.x * t.x + t.y * t.y) ** 0.5 <= 620 + 1
n = len(zs)
checks = {
    "the tool returned at once": call_s < 5 and "generating" in msg,
    "PCG finished generating": bool(comp.get_editor_property("generated")),
    "some rocks were placed": n > 0,
    "within the budget (count 40)": n <= 40,
    "all on the island top (z about 80), none in the sea": n > 0 and min(zs) > 30 and max(zs) < 120,
    "all over the island (within its 6 m radius)": n > 0 and xy_ok,
    "both meshes used": meshes >= {"Sphere", "Cube"},
    "the step is shown (selected) like other changes": lap.STATE.get("steps", [{}])[-1].get("tool") == "scatter",
}
dump("scatter_test.json", {"pass": all(checks.values()), "checks": checks, "instances": n, "z_range": [min(zs), max(zs)] if zs else None,
                           "meshes": sorted(meshes), "call_s": call_s, "gen_s": gen_s, "ticks": ticks, "msg": msg})
