"""Headless: the first-run "Connect a model" flow, same rules as the other panels.
 1 no server answers (MCP_DETECT empty, Server URL pointing at a closed port) -> setup screen content: the shared
   prompts.json firstrun_* sentences, three steps, Get LM Studio / Get Ollama, one card per providers.json tier
   (measured/family green, same_model and untested in the warning colour), folded Settings tips
 2 Check again with still nothing -> "Still no model answering"
 3 a server appears (MCP_DETECT = a fake /v1) -> Server URL switches to it and "Connected to ..." shows
 4 Try it without a model -> the scripted demo model ("unreal" in demo-scripts.json) runs the real tools: table, mug, look
 5 the plugin's Slate library has set_setup (the screen's C++ side is built)
Writes $LAP_OUT/firstrun_test.json."""
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

lap.STATE["sync"] = True
SENT = []
lap._ui = lambda fn, *a: SENT.append((getattr(fn, "__name__", str(fn)), a))
S = unreal.get_default_object(unreal.LocalAgentPanelSettings)
old_url = S.get_editor_property("server_url")
S.set_editor_property("server_url", "http://127.0.0.1:59999/v1")
os.environ["MCP_DETECT"] = ""
stage("firstrun")
lap.STATE.update(online=None, setup=False, detected_once=False, gpu=None, tier=None, found="")
lap.check_online(blocking=True)
m1 = json.loads(lap.STATE["setup_json"])
P = json.load(open(os.path.join(os.path.dirname(lap.core.__file__), "providers.json"), encoding="utf-8"))
T = lap.CORE
colours_ok = all(c["good"] == (t.get("tested") in ("measured", "family")) for c, t in zip(m1.get("tiers", []), P["tiers"]))
same = [c for c, t in zip(m1.get("tiers", []), P["tiers"]) if t.get("tested") == "same_model"]
# 2 Check again, still nothing
lap.handle_command("firstrun:check")
m2 = json.loads(lap.STATE["setup_json"])


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        b = json.dumps({"data": [{"id": "fake-model", "max_model_len": 32768}]}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
fake = "http://127.0.0.1:%d/v1" % srv.server_address[1]
os.environ["MCP_DETECT"] = fake
lap.handle_command("firstrun:check")
switched = S.get_editor_property("server_url") == fake
m3 = json.loads(lap.STATE["setup_json"])
srv.shutdown()
# 4 the demo
os.environ["MCP_DETECT"] = ""
lap.handle_command("firstrun:demo")
names = [a.get_actor_label() for a in lap._actors()]
demo_tools = [(t if isinstance(t, str) else t.get("name")) for r in (lap.STATE["timings"][-1]["rounds"] if lap.STATE["timings"] else []) for t in r.get("tools", [])]
reply = [m for m in lap.STATE["transcript"] if m["kind"] == "agent"]
lap.handle_command("new")
S.set_editor_property("server_url", old_url)
try:
    S.save_config()
except Exception:
    pass
checks = {
    "1 setup screen when nothing answers": m1.get("title") == T["firstrun_title"] and m1.get("intro") == T["firstrun_intro"],
    "1 three steps from prompts.json": len(m1.get("steps", [])) == 3 and m1["steps"][0] == T["firstrun_step1"] and m1["steps"][2] == T["firstrun_step3"],
    "1 Get LM Studio and Get Ollama": [a["label"] for a in m1.get("apps", [])][:2] == ["Get LM Studio", "Get Ollama"] and all(a["url"].startswith("http") for a in m1["apps"]),
    "1 one card per providers.json tier": len(m1.get("tiers", [])) == len(P["tiers"]) and len(P["tiers"]) > 0,
    "1 measured green, others warning colour": colours_ok,
    "1 same_model cards say so": all(c["tested"] == T["firstrun_tested_same_model"] for c in same),
    "1 Settings tips folded under their title": m1.get("tips_title") == T["firstrun_tips"] and len(m1.get("tips", [])) >= 1,
    "1 status says offline and the chip has no model": lap.STATE["online"] is False and lap.STATE["model"] == "",
    "2 Check again with nothing: still none": m2.get("still_none") == T["firstrun_still_none"],
    "3 a server appears: Server URL switches to it": switched,
    "3 'Connected to ...' shows": m3.get("found", "").startswith("Connected to") and "fake-model" in m3.get("found", ""),
    "4 demo ran the real tools": "TableTop" in names and "Mug" in names and "look" in demo_tools,
    "4 demo reply shown": any("scripted demo" in m["text"] for m in reply),
    "5 Slate side built (set_setup)": hasattr(unreal.LocalAgentPanelLibrary, "set_setup"),
}
dump("firstrun_test.json", {"pass": all(checks.values()), "checks": checks, "setup": m1, "still": m2.get("still_none"),
                            "found": m3, "demo_tools": demo_tools, "actors": names})
