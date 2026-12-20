"""look names the props it misses (run 4: dock and boat built but never in view). Headless -NullRHI, no GPU:
an island, a boat hidden behind it, a dock outside the frame, a sea as ground; calls the panel's _props_in_view.
Results: $LAP_OUT/props_view_test.json"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

stage("propsview")
S = lap.t_spawn_actor
S("plane", "Sea", [0, 0, 0], None, [2000, 2000, 1])
S("cube", "Island", [0, 0, 300], None, [10, 10, 6])            # 10 m block, 6 m tall
S("cube", "Boat", [1200, 0, 50], None, [3, 1.5, 1])            # behind the island, seen from -X
S("cube", "Dock", [0, 4000, 50], None, [4, 1, 0.3])           # far to the side: outside the frame
S("cylinder", "Buoy", [-1500, 0, 50], None, [0.5, 0.5, 1])     # in front of the island: visible
S("sphere", "Pebble", [700, 0, 20], None, [0.4, 0.4, 0.3])      # 40 cm, behind the island: scatter, not listed (run 8)
S("cylinder", "TowerBase", [-600, 0, 700], None, [1, 1, 2])     # run 5: stacked parts were reported 'behind' each other
S("cylinder", "TowerMid", [-600, 0, 900], None, [0.9, 0.9, 2])
cam = lap.t_spawn_actor("camera", "ShotCamera", [-3000, 0, 300])
loc = unreal.Vector(-3000, 0, 300)
rot = unreal.MathLibrary.find_look_at_rotation(loc, unreal.Vector(0, 0, 300))
try:
    note = lap._props_in_view(loc, rot, lap._mesh_boxes())
    err = ""
except Exception as e:
    note, err = "", repr(e)
checks = {
    "no error": not err,
    "the dock is listed as outside the frame": "Dock" in note and "outside the frame" in note,
    "the boat is listed as behind the island": "Boat (behind Island)" in note,
    "the buoy in plain view is not listed": "Buoy" not in note,
    "a small pebble behind the island is not listed": "Pebble" not in note,
    "the sea (ground) and the island in view are not listed": "Sea" not in note and "Island (" not in note,
    "stacked parts that touch are not listed behind each other": "TowerMid (behind" not in note and "TowerBase (behind" not in note,
    "look tells the model to use its placed camera": "camera=ShotCamera" in open(lap.__file__, encoding="utf-8").read() or
        "to see through it call look with camera=" in open(lap.__file__, encoding="utf-8").read(),
    "look calls it": "_props_in_view(loc, rot, boxes)" in open(lap.__file__, encoding="utf-8").read(),
}
dump("props_view_test.json", {"pass": all(checks.values()), "checks": checks, "note": note, "err": err})
