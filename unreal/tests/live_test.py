"""One live request against the local model, end to end, headless. Writes live_test.json + the transcript."""
import os, sys, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump, OUT
import local_agent_panel as lap

REQUEST = os.environ.get("LAP_REQUEST", "Spawn a cube on a floor and look.")
lap.STATE["sync"] = True
R = {"request": REQUEST}
try:
    stage("live")
    t = time.time()
    lap.check_online()
    R["model"], R["online"] = lap.STATE["model"], lap.STATE["online"]
    lap.send(REQUEST)
    R["wall_s"] = round(time.time() - t, 2)
    R["run"] = lap.STATE["timings"][-1]
    R["final_actors"] = lap.t_list_actors()
except Exception:
    R["err"] = traceback.format_exc()
R["transcript"] = lap.STATE["transcript"]
R["panel_messages"] = unreal.LocalAgentPanelLibrary.get_messages_json()
R["render_panel"] = unreal.LocalAgentPanelLibrary.render_panel_to_png(os.path.join(OUT, "panel_live.png"), 460, 760)
dump("live_test.json", R)
