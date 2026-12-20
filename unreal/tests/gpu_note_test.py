"""Headless: the 'waiting for the GPU' note. A lock file held by another job puts prompts.json gpu_wait in the chat
once and in the run record; our own harness's holder (AGENT_GPU_LOCK_SELF), an empty lock and no lock say nothing.
Writes $LAP_OUT/gpu_note_test.json."""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _stage import dump
import local_agent_panel as lap

lap._ui = lambda *a, **k: None
lock = os.path.join(tempfile.gettempdir(), "lap_gpu_note_test.lock")
os.environ["AGENT_GPU_LOCK"] = lock
os.environ.pop("AGENT_GPU_LOCK_SELF", None)
open(lock, "w").write("comfyui-render 2026-12-20 11:20:00\n")
r1 = {}; t1 = lap.gpu_note(r1)
os.environ["AGENT_GPU_LOCK_SELF"] = "comfyui-render"
r2 = {}; t2 = lap.gpu_note(r2)
os.environ.pop("AGENT_GPU_LOCK_SELF")
open(lock, "w").write("")
r3 = {}; t3 = lap.gpu_note(r3)
os.remove(lock)
r4 = {}; t4 = lap.gpu_note(r4)
os.environ.pop("AGENT_GPU_LOCK")
rows = [m for m in lap.STATE["transcript"] if m["kind"] == "info" and "GPU" in m["text"]]
checks = {"another job's lock shows the note": bool(t1) and "comfyui-render" in t1 and "11:20" in t1,
          "the note is in the run record": r1.get("gpu_wait", "").startswith("comfyui-render"),
          "it reaches the chat once": len(rows) == 1,
          "our own harness's holder says nothing": t2 is None,
          "an empty lock says nothing": t3 is None and lap.gpu_lock()["held"] is False or t3 is None,
          "no lock file says nothing": t4 is None}
dump("gpu_note_test.json", {"pass": all(checks.values()), "checks": checks, "text": t1})
