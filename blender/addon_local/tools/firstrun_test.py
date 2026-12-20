"""Offline test of the first-run "Connect a model" flow (shared/agent-core/first_run.py). No GPU, no model.
blender.exe -b --factory-startup --python firstrun_test.py -- <out.json>

  1. nothing answers (MCP_DETECT points at a closed port) -> STATE["setup"], and the setup screen lays out
  2. "Try it without a model" runs the scripted demo through the real loop and tools -> demo_* objects, demo label
  3. New chat after the demo -> back to the setup screen, the saved server untouched
  4. a server starts, "Check again" -> the server preference switches to it, with the "Connected to" note
  5. a saved server that is down later is not swapped for another one (detection only runs on first check)
Exit code 0 only when every check passes.
"""
import json
import os
import sys
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "firstrun_test.json")
os.environ["MCP_DETECT"] = "http://127.0.0.1:9/v1"        # a port nothing listens on
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

LATER = []
A.on_main_later = LATER.append     # Blender's timers don't run during a -b script: drain them by hand
CHECKS = []


def check(name, ok, detail=""):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)[:300]})
    print(("PASS " if ok else "FAIL ") + name + (f" - {detail}" if detail else ""))


def settle(cond, secs=20):
    t0 = time.time()
    while time.time() - t0 < secs:
        A.pump()
        while LATER:
            LATER.pop(0)()
        if cond():
            return True
        time.sleep(0.02)
    return False


p = A.prefs()
p.server = "http://127.0.0.1:9/v1"      # before backend: its update callback checks the server at once
p.backend = "LOCAL"
p.default_mode = "scene"
check("first_run.py loaded from shared/agent-core", core.first_run is not None)

# 1. nothing answers
A.STATE.update(model="", n_ctx=0, online=None)
A.check_online()
check("setup screen when no model answers", settle(lambda: A.STATE["setup"] and not A.STATE["detecting"]))
check("status is offline", A.STATE["online"] is False)
items = M.layout_setup(380, 1.0, 14)
check("setup screen lays out", len(items) >= 12, f"{len(items)} items")
prov = core.first_run.providers()
ids = [x["id"] for x in prov["presets"]]
check("server list has LM Studio, Ollama and llama.cpp (a local file's own servers first)",
      {"lmstudio", "ollama", "local8080"} <= set(ids) and ids.index("lmstudio") < ids.index("ollama"), ids)
check("four VRAM rows", len(prov["tiers"]) == 4)
check("GPU read (or honestly unknown)", A.STATE["gpu"] is not None, A.STATE["gpu"])

# 2. the scripted demo
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
check("demo starts", A.start_demo())
check("demo finishes", settle(lambda: not A.STATE["busy"], 60))
names = sorted(o.name for o in bpy.data.objects if o.name.startswith("demo_"))
check("demo built the scene with run_python", len(names) >= 8, names)
check("demo is labelled", M.model_label() == core.t("demo_label"), M.model_label())
check("demo says it was scripted", any(k == "info" and "scripted demo" in b for k, b, _ in A.LOG))
check("demo address never saved", p.server == "http://127.0.0.1:9/v1", p.server)
# look draws the viewport, which needs a window: in -b it fails by design, everything else must not
errors = [b for k, b, _ in A.LOG if k == "error" and "gpu module" not in b]
check("demo ran without errors", not errors, errors)

# 3. New chat -> setup again
A.new_chat()
check("New chat after the demo shows setup again", settle(lambda: A.STATE["setup"] and not A.STATE["demo"] and A.STATE["online"] is False))

# 4. a server starts, Check again
stand = core.first_run.DemoServer("python_bpy")
base = stand.start()
os.environ["MCP_DETECT"] = base
M.do_action("fr_check", None)
check("Check again switches to the server that started", settle(lambda: A.STATE["online"] is True and p.server == base), p.server)
check("says what it connected to", "Connected to" in A.STATE["found"], A.STATE["found"])
check("setup screen gone", not A.STATE["setup"])

# 5. the saved server goes down later: no silent swap
stand.stop()
other = core.first_run.DemoServer("python_bpy")
os.environ["MCP_DETECT"] = other.start()
A.STATE.update(model="", n_ctx=0, online=None)
A.check_online()
settle(lambda: A.STATE["online"] is False)
time.sleep(0.5)
settle(lambda: False, 1)
check("a saved server that is down is not swapped behind the user's back", p.server == base, p.server)
other.stop()

# 5. "Waiting for the GPU": a lock file someone else holds shows a note; giving it back removes it
import tempfile
lock = os.path.join(tempfile.mkdtemp(), "gpu.lock")
os.environ["AGENT_GPU_LOCK"] = lock
check("GPU lock free reads as free", core.first_run.gpu_lock() == {"configured": True, "held": False})
n_free = len(M.layout_transcript(380, 1.0, 14))
with open(lock, "w", encoding="utf-8") as f:
    f.write("render-qwen 2026-12-20 09:15:00\n")
g = core.first_run.gpu_lock()
check("GPU lock holder read", g.get("held") and g.get("holder") == "render-qwen", g)
A.STATE["gpu_lock"] = g
check("GPU note drawn while it is held", len(M.layout_transcript(380, 1.0, 14)) == n_free + 1)
A.STATE["gpu_lock"] = None
M.UI["gpu_checked"] = 0
M.watch()          # the panel's own 0.15 s timer reads the lock
check("the panel's timer reads the lock", (A.STATE.get("gpu_lock") or {}).get("holder") == "render-qwen", A.STATE.get("gpu_lock"))
os.remove(lock)
M.UI["gpu_checked"] = 0
M.watch()
check("GPU note gone when it is given back", len(M.layout_transcript(380, 1.0, 14)) == n_free)

with open(OUT, "w", encoding="utf-8") as f:
    json.dump({"checks": CHECKS, "log": [list(x) for x in A.LOG]}, f, indent=1)
ok = all(c["ok"] for c in CHECKS)
print(json.dumps({"ok": ok, "passed": sum(c["ok"] for c in CHECKS), "failed": [c["name"] for c in CHECKS if not c["ok"]]}))
sys.stdout.flush()
os._exit(0 if ok else 1)
