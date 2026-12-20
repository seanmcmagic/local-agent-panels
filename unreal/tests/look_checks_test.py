"""In-editor check of the look framing fix, headless with -NullRHI (no rendering, no model, no GPU):
rebuild the saved lighthouse run's final meshes (tests/results/lighthouse_2026-12-19.json), then ask the panel's own
_camera_pose where the framing camera goes. Before the fix it framed the scale-500 sky sphere and stood far outside it."""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

RUN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "lighthouse_2026-12-19.json"), encoding="utf-8"))
stage("lookcheck")
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
made = 0
for line in RUN["final_actors"].splitlines():
    m = re.match(r"- (\S+) \[StaticMeshActor\] loc=\(([^)]*)\).*scale=\(([^)]*)\) mesh=(\S+)", line)
    if not m:
        continue
    loc = unreal.Vector(*[float(v) for v in m.group(2).split(",")])
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, loc)
    a.set_actor_label(m.group(1))
    a.static_mesh_component.set_static_mesh(unreal.load_asset(m.group(4)))
    a.set_actor_scale3d(unreal.Vector(*[float(v) for v in m.group(3).split(",")]))
    made += 1

arr = unreal.Array(unreal.Color)
for i in range(1940):
    arr.append(unreal.Color(r=3, g=1, b=0, a=255))
try:
    sampled = lap._sample_colors(arr)
except Exception as e:
    sampled = repr(e)
loc, rot, src = lap._camera_pose()
dist = math.sqrt(loc.x ** 2 + loc.y ** 2 + loc.z ** 2)
walls = lap.lap_checks.inside((loc.x, loc.y, loc.z), lap._mesh_boxes())
checks = {
    "rebuilt the run's meshes": made >= 20,
    "framing camera used": src == "framed",
    "sky sphere left out as a backdrop (and the water as ground)": "SunsetSkySphere" in (lap.STATE.get("look_backdrops") or []),
    "camera within 5,000 cm of the island": dist < 5000,
    "frame sampling works on an unreal.Array (live run 12-19 lost every frame warning)": isinstance(sampled, list) and len(sampled) == 20,
    "a black unreal.Array frame is flagged": isinstance(sampled, list) and "almost black" in (lap.lap_checks.frame_warning(sampled) or ""),
    "camera inside only the backdrop (not a wall)": [w for w in walls if w not in lap.STATE["look_backdrops"]] == [],
}
dump("look_checks_test.json", {"pass": all(checks.values()), "checks": checks, "camera": [loc.x, loc.y, loc.z], "dist": dist,
                               "backdrops": lap.STATE.get("look_backdrops"), "sampled": str(sampled)[:200], "inside": walls, "made": made})
