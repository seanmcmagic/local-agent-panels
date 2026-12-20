"""Screenshot the Local Agent panel docked in a real (windowed) editor: before, mid-task and after one request.

Run:  UnrealEditor.exe <LPScratch.uproject> -ExecutePythonScript=<this file>
Two kinds of picture, both drawn by Slate itself (no screen grab, no mouse):
  editor_*.png - the whole editor window, panel docked on the left
  panel_*.png  - the panel widget alone, drawn offscreen at 440x760
Then it saves the scratch level and quits the editor.
"""
import tempfile
import os, sys, time, json
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap
from _stage import stage

L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"), "shots")
os.makedirs(OUT, exist_ok=True)
PROMPT = "Spawn a cube on a floor and look."
S = {"t0": time.time(), "phase": "boot", "sent": 0.0, "n": 0, "last": 0.0, "mid": 0, "log": []}


def shot(tag, editor=True):
    S["n"] += 1
    p = f"{OUT}/panel_{S['n']:02d}_{tag}.png"
    ok = L.render_panel_to_png(p, 440, 760)
    rec = {"t": round(time.time() - S["t0"], 2), "tag": tag, "panel": bool(ok)}
    if editor:
        e = f"{OUT}/editor_{S['n']:02d}_{tag}.png"
        rec["editor"] = bool(L.screenshot_editor_to_png(e))
    S["log"].append(rec)


def finish():
    with open(f"{OUT}/panel_shots.json", "w") as f:
        json.dump({"log": S["log"], "timings": lap.STATE.get("timings")}, f, indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    try:
        unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True)
    except Exception as e:
        S["log"].append({"save_error": repr(e)})
    unreal.SystemLibrary.quit_editor()


def tick(dt):
    now = time.time()
    el = now - S["t0"]
    try:
        if S["phase"] == "boot":
            S["log"].append({"open_panel": bool(L.open_panel())})
            S.update(phase="wait_online", last=now)
        elif S["phase"] == "wait_online":
            if (lap.STATE.get("online") and now - S["last"] > 3) or el > 90:
                stage("Shots")
                shot("idle")
                L.push_command("send:" + PROMPT)
                S.update(phase="busy", sent=now, last=now)
        elif S["phase"] == "busy":
            if now - S["last"] > 2.0 and S["mid"] < 6:
                shot("working")
                S["mid"] += 1
                S["last"] = now
            if (now - S["sent"] > 3 and not lap.STATE["busy"]) or now - S["sent"] > 600:
                S.update(phase="settle", last=now)
        elif S["phase"] == "settle" and now - S["last"] > 2.0:
            shot("done")
            S["phase"] = "quit"
            finish()
    except Exception as e:
        S["log"].append({"error": repr(e)})
        S["phase"] = "quit"
        finish()


lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
