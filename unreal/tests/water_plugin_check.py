"""GPU (take the lock): Unreal's Water plugin ocean vs the guide's M_AgentWater plane, same island and sunset.
The ocean's spline is its coastline (water fills outward from it, to ocean_extents), so it is redrawn as a ring just
inside the island's sand edge. Needs the Water plugin enabled in the project. -RenderOffscreen -AllowCommandletRendering.
Writes $LAP_OUT/water_plugin/*.png + water_plugin.json (timings and notes); measure with system Python afterwards."""
import json, math, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, OUT
import local_agent_panel as lap

D = os.path.join(OUT, "water_plugin"); os.makedirs(D, exist_ok=True)
stage("waterplugin")
lap.STATE["sync"] = True
lap.STATE["water_ocean"] = True   # the plugin ocean is opt-in (run 10)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
S = lap.t_spawn_actor
S("cylinder", "Sand", [0, 0, 40], None, [12, 12, 0.8], [0.76, 0.66, 0.45])
S("cylinder", "Grass", [0, 0, 95], None, [9, 9, 0.3], [0.25, 0.45, 0.15])
S("cylinder", "Tower", [0, 0, 800], None, [2.2, 2.2, 14], [0.9, 0.9, 0.9])
sun = lap._find("Sun"); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-8, yaw=200), False)
lc = sun.get_component_by_class(unreal.DirectionalLightComponent); lc.set_intensity(12.0); lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))
res = {"shots": []}


def shot(tag):
    t = time.time()
    uri, path, note = lap.t_look()
    dst = os.path.join(D, tag + ".png"); open(dst, "wb").write(open(path, "rb").read())
    res["shots"].append({"tag": tag, "png": dst, "s": round(time.time() - t, 1), "note": note[:240]})


# (a) the guide's water plane
guide = open(os.path.join(lap.SKILLS_DIR, "materials", "SKILL.md"), encoding="utf-8").read()
ns = {"unreal": unreal}
for code in re.findall(r"```python\n(.*?)```", guide, re.S):
    if "M_AgentWater" in code or "MI_Sea" in code:
        exec(code, ns)
shot("plane_agentwater")
eas.destroy_actor(lap._find("Sea"))
# (b) the Water plugin ocean, coastline ring inside the sand edge (sand radius 600 cm)
t = time.time()
ocean = eas.spawn_actor_from_class(unreal.WaterBodyOcean, unreal.Vector(0, 0, 0))
ocean.set_actor_label("Ocean")
sp = ocean.get_water_spline()
sp.clear_spline_points(False)
for i in range(8):
    a = i * math.pi / 4
    sp.add_spline_point(unreal.Vector(550 * math.cos(a), 550 * math.sin(a), 0), unreal.SplineCoordinateSpace.WORLD, False)
sp.set_closed_loop(True, True)
comp = ocean.get_water_body_component()
comp.set_editor_property("ocean_extents", unreal.Vector2D(200000, 200000))   # 2 km
try:
    ocean.on_water_body_changed(True, True)
except Exception as e:
    res["changed_err"] = repr(e)[:160]
zone = next(a for a in eas.get_all_level_actors() if a.get_class().get_name() == "WaterZone")
zone.set_editor_property("zone_extent", unreal.Vector2D(200000, 200000))
lap.L.finish_compilation()
res["ocean_setup_s"] = round(time.time() - t, 1)
res["ocean_material"] = comp.get_water_material().get_path_name()
shot("ocean_first")      # includes first-use shader compiles
shot("ocean_second")     # warm
json.dump(res, open(os.path.join(D, "water_plugin.json"), "w"), indent=1)
