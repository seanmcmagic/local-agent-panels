"""Headless: a mesh found in the project (a Fab traffic cone copied into the scratch project, not the repo) is found by
name, spawned through spawn_actor at real size, and scattered with the scatter tool. Skips without the cone.
Writes $LAP_OUT/project_assets_test.json."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

lap.STATE["sync"] = True
stage("projassets")
ar = unreal.AssetRegistryHelpers.get_asset_registry(); ar.search_all_assets(True)
cones = [str(a.package_name) for a in ar.get_assets_by_path("/Game/NeonBlock", True)
         if str(a.asset_class_path.asset_name) == "StaticMesh" and "cone" in str(a.asset_name).lower()]
if not cones:
    dump("project_assets_test.json", {"pass": None, "skipped": True}); raise SystemExit
path = cones[0]
lap.t_spawn_actor("plane", "Ground", [0, 0, 0], None, [40, 40, 1])
out = lap.t_spawn_actor(path, "Cone", [0, 0, 0])
a = lap._find("Cone"); o, e = a.get_actor_bounds(False)
msg = lap.run_tool("scatter", {"label": "Cones", "meshes": [path], "center": [0, 0, 0], "radius_m": 10, "count": 25})[0]
comp = lap._find("Cones").get_component_by_class(unreal.PCGComponent)
for i in range(80):
    unreal.LocalAgentPanelLibrary.pump_engine(0.25)
    if comp.get_editor_property("generated"):
        break
n = lap.scatter_count("Cones")
checks = {"found by name": bool(cones), "spawned with its own mesh": "spawned" in out and a.static_mesh_component.static_mesh.get_path_name().startswith(path),
          "real size (a cone 20-120 cm tall)": 20 <= 2 * e.z <= 120, "resting on the ground (bottom within 5 cm of 0)": abs(o.z - e.z) <= 5,
          "scattered within the budget": 0 < n <= 25}
dump("project_assets_test.json", {"pass": all(checks.values()), "checks": checks, "path": path, "height": round(2 * e.z),
                                  "bottom": round(o.z - e.z), "scattered": n})
