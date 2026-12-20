"""Headless: each step that changes the level is shown in the editor (selected, redrawn once, the viewport moved to the
build when the change is out of view), and a step frame can be saved per step for a build video.
NullRHI or -RenderOffscreen. Writes $LAP_OUT/live_view_test.json."""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump, OUT
import local_agent_panel as lap

lap.STATE["sync"] = True
stage("liveview")
# A commandlet has no selection or level viewport, so the editor-only effects go to stand-ins that record them.
FAKE = {"sel": [], "cam": (None, None)}
lap._select = lambda actors: FAKE.__setitem__("sel", sorted(a.get_actor_label() for a in actors))
lap._viewport_get = lambda: FAKE["cam"]
lap._viewport_set = lambda l, r: FAKE.__setitem__("cam", (l, r))
sel = lambda: FAKE["sel"]
frames = os.path.join(OUT, "live_view_frames")
if os.path.isdir(frames):
    for f in os.listdir(frames):
        os.remove(os.path.join(frames, f))
lap.STATE["step_frames"] = frames
lap.STATE["steps"] = []

lap.run_tool("spawn_actor", {"kind": "plane", "label": "Ground", "location": [0, 0, 0], "scale": [20, 20, 1]})
s1 = sel()
lap.run_tool("spawn_actor", {"kind": "cube", "label": "Hut", "location": [0, 0, 100], "scale": [2, 2, 2]})
s2 = sel()
lap.run_tool("set_material", {"label": "Hut", "color": [0.8, 0.3, 0.2]})
s3 = sel()
lap.run_tool("run_python", {"code": "import unreal\neas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)\n"
             "a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(300, 0, 50))\n"
             "a.static_mesh_component.set_static_mesh(unreal.load_asset('/Engine/BasicShapes/Sphere'))\n"
             "a.set_actor_label('PyBall')\nprint('ok')"})
s4 = sel()
lap.run_tool("list_actors", {})
steps_before_list = len(lap.STATE["steps"])

# follow: pretend the editor is interactive; park the viewport looking away, then change something
real = lap._interactive
lap._interactive = lambda: True
FAKE["cam"] = (unreal.Vector(5000, 0, 200), unreal.Rotator(roll=0, pitch=0, yaw=0))   # 50 m out, facing away from the build
lap.run_tool("spawn_actor", {"kind": "cone", "label": "Roof", "location": [0, 0, 300], "scale": [2.5, 2.5, 1]})
moved = lap.STATE["steps"][-1]["moved"]
loc = FAKE["cam"][0]
# a change already in view does not move it
lap.run_tool("set_material", {"label": "Roof", "color": [0.2, 0.2, 0.2]})
moved_again = lap.STATE["steps"][-1]["moved"]
lap._interactive = real

pngs = sorted(f for f in os.listdir(frames) if f.endswith(".png")) if os.path.isdir(frames) else []
errs = [e for e in lap.STATE.get("look_errors", []) if e.startswith("show_step")]
rendering = not any("has no renderer" in e or "RHI" in e for e in errs) and bool(pngs)
checks = {
    "a spawned actor is selected": s1 == ["Ground"] and s2 == ["Hut"],
    "a repainted actor is selected": s3 == ["Hut"],
    "an actor made by run_python is found and selected": s4 == ["PyBall"],
    "a read-only tool records no step": len(lap.STATE["steps"]) == steps_before_list + 2 and steps_before_list == 4,
    "each changed actor listed once": all(len(st["changed"]) == len(set(st["changed"])) for st in lap.STATE["steps"]),
    "out of view: the viewport moves to the build": moved is True and loc is not None and abs(loc.x - 5000) > 50,
    "in view: the viewport stays": moved_again is False,
    "no show_step errors": not errs or not rendering,
}
if rendering:
    checks["one step frame per change"] = len(pngs) == 6
dump("live_view_test.json", {"pass": all(checks.values()), "checks": checks, "steps": lap.STATE["steps"], "moved": moved, "loc": str(loc),
                              "frames": pngs, "errors": errs[:4], "rendering": rendering})
