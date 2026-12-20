"""Live GPU build: the shared lighthouse brief, staged, with a squeezed context budget so compaction and the progress
note get exercised (as in Unity's run). Headless route with real rendering:
  UnrealEditor-Cmd.exe <proj> -run=pythonscript -script=lighthouse_test.py -unattended -nopause -nosplash -RenderOffscreen -AllowCommandletRendering
Env: LAP_BUDGET (tokens, default 9000), LAP_PAUSE (1/0, viewport pause), LAP_TAG (file suffix).
Writes lighthouse_<tag>.json (every tool call with args and results, per-round usage/timings) and the model's own look images.
"""
import os, sys, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump, OUT
import local_agent_panel as lap

TAG = os.environ.get("LAP_TAG", "run1")
BUDGET = os.environ.get("LAP_BUDGET", "9000")
BRIEF = ("Make a small island with a lighthouse at sunset. Work in stages and keep your progress note current: "
         "1) the island (sand base, a grassy top, a few rocks at the shore) and water around it; "
         "2) the lighthouse: a tall striped tower, a gallery ring, a lamp room with a glowing light; "
         "3) a small wooden dock with a boat; "
         "4) sunset lighting: a low warm sun, a matching sky, light fog. "
         "Look at the scene after each stage and fix what looks wrong.")

lap.STATE["sync"] = True
if os.environ.get("LAP_STEP_FRAMES"):   # one small frame per level-changing step, for a build video (12-20)
    lap.STATE["step_frames"] = os.environ["LAP_STEP_FRAMES"]
lap.STATE["budget_override"] = BUDGET
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("pause_viewport_while_local_model_works", os.environ.get("LAP_PAUSE", "1") == "1")
R = {"brief": BRIEF, "budget_override": BUDGET, "tag": TAG, "settings": lap.settings()}
try:
    stage("lighthouse")
    t = time.time()
    lap.check_online()
    R["model"], R["online"], R["server_ctx"] = lap.STATE["model"], lap.STATE["online"], lap.STATE.get("ctx_size")
    lap.send(BRIEF)
    R["wall_s"] = round(time.time() - t, 2)
    run = lap.STATE["timings"][-1]
    R["run"] = run
    rs = []
    for r in run.get("rounds", []):
        u, tm = r.get("usage") or {}, r.get("timings") or {}
        rs.append({"s": r.get("model_s"), "prompt": u.get("prompt_tokens"), "completion": u.get("completion_tokens"),
                   "decode_tok_s": tm.get("predicted_per_second"), "prompt_tok_s": tm.get("prompt_per_second"),
                   "end_to_end_tok_s": round(u["completion_tokens"] / r["model_s"], 1) if u.get("completion_tokens") and r.get("model_s") else None,
                   "tools": [x.get("name") for x in r.get("tools", [])]})
    R["round_stats"] = rs
    dec = [x["decode_tok_s"] for x in rs if x["decode_tok_s"] and (x["completion"] or 0) >= 50]
    R["decode_tok_s_median"] = sorted(dec)[len(dec) // 2] if dec else None
    R["final_actors"] = lap.t_list_actors()
    R["final_look"] = list(lap.t_look(960)[1:])   # path + note, not the base64
except Exception:
    R["err"] = traceback.format_exc()
R["progress"] = lap.STATE.get("progress")
R["transcript"] = lap.STATE["transcript"]
R["panel_messages"] = unreal.LocalAgentPanelLibrary.get_messages_json()
try:   # warning noise: every look warning is a task to a local model (shared LESSONS.md)
    R["warning_noise"] = lap.lap_checks.warning_noise(R["run"]["rounds"])
except Exception as e:
    R["warning_noise"] = repr(e)
dump("lighthouse_%s.json" % TAG, R)
