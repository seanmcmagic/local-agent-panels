"""Headless: the Water plugin ocean is off for the model by default (run 10: it rendered near-black and the model spent
83 run_python calls fighting it). spawn_actor kind=ocean is refused with a pointer to the water material, and the
spawn_actor description no longer offers it. Writes $LAP_OUT/ocean_gate_test.json."""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _stage import stage, dump
import local_agent_panel as lap

lap.STATE["sync"] = True
stage("oceangate")
lap.STATE.pop("water_ocean", None)
try:
    lap.t_spawn_actor("ocean", "Sea", [0, 0, 0], None, [8, 8, 1]); refused = ""
except Exception as e:
    refused = str(e)
spec = json.dumps([t for t in lap.TOOLS if "spawn_actor" in json.dumps(t)])
checks = {"refused by default": "not available" in refused, "points to the water material": "materials" in refused,
          "not offered in spawn_actor's description": "ocean" not in spec}
dump("ocean_gate_test.json", {"pass": all(checks.values()), "checks": checks, "refused": refused})
