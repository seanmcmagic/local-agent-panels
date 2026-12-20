"""Headless: the Critique step (docs/CRITIQUE.md) against a fake reviewer server. No GPU, no model.
Run:  UnrealEditor-Cmd.exe <LPScratch.uproject> -run=pythonscript -script=<this file> -unattended -nopause -nosplash -NullRHI
 1 the scripted demo builds the table through the real tools, then the panel points at a fake reviewer
 2 /critique: the reviewer gets the shared system prompt, the prompt, the numbers, the steps and the picture, with thinking
   off; the three parts are parsed, shown in the chat with the shared headings, and saved with the run and in critiques.jsonl
 3 /lesson: the guide idea becomes a proposed lesson naming its reviewer; Unreal sees the "all" seed lesson, not the
   three.js or Blender ones
 4 /critique with no picture (NullRHI cannot look): the reviewer is told so, and a reply without the headings is kept as it came
Writes $LAP_OUT/critique_test.json."""
import base64, json, os, sys, threading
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
stage("critique")
lap.STATE.update(online=None, setup=False, detected_once=False, gpu=None, tier=None, found="")
lap.check_online(blocking=True)
lap.handle_command("firstrun:demo")          # 1 a real run of the real tools (scripted model)
demo_ok = bool(lap.STATE["timings"]) and any(a.get_actor_label() == "TableTop" for a in lap._actors())

SHAPED = """What worked
- The table stands on four legs with a red mug on top.
- No failed tool calls.

Try next
- Bevel the table top so its edges catch the light.

Guide idea
- After the last change, look again before the final reply."""
SEEN = []


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        self._send({"data": [{"id": "reviewer-unreal-test", "max_model_len": 32768}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        SEEN.append(body)
        parts = body["messages"][1]["content"] if len(body.get("messages", [])) > 1 else []
        text = " ".join(p.get("text", "") for p in parts if p.get("type") == "text")
        pics = [p for p in parts if p.get("type") == "image_url"]
        content = SHAPED if pics and "table" in text.lower() else "I was not sent a picture."
        self._send({"model": "reviewer-unreal-test", "choices": [{"message": {"role": "assistant", "content": content}}]})


srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
lap.STATE["demo"] = None                      # as if a real model had made the run
S.set_editor_property("server_url", "http://127.0.0.1:%d/v1" % srv.server_address[1])
lap.STATE["model"] = "reviewer-unreal-test"
home = lap.panel_home()
jl = os.path.join(home, "critiques.jsonl")
before = os.path.getsize(jl) if os.path.exists(jl) else 0
JPG = "data:image/jpeg;base64," + base64.b64encode(bytes.fromhex("ffd8ffe000104a464946000101ffd9")).decode()

lap.start_critique(picture=JPG)               # 2 the run of /critique with a picture (a test gives it: NullRHI has no look)
req = SEEN[0] if SEEN else {"messages": [{}, {"content": []}]}
txt = " ".join(x.get("text", "") for x in req["messages"][1]["content"] if x.get("type") == "text")
c = lap.STATE["timings"][-1].get("critique") or {}
shown = [m["text"] for m in lap.STATE["transcript"] if m["kind"] == "agent" and "What worked" in m["text"]]
saved = open(jl, encoding="utf-8").read()[before:] if os.path.exists(jl) else ""

lap.send("/lesson")                           # 3
L = lap.lesson_store().list("unreal")
mine = [x for x in L if "look again" in x["text"]]
ids = {x["id"] for x in L}

lap.send("/critique")                         # 4 no picture under NullRHI
req2 = SEEN[1] if len(SEEN) > 1 else {"messages": [{}, {"content": []}]}
txt2 = " ".join(x.get("text", "") for x in req2["messages"][1]["content"] if x.get("type") == "text")
c2 = lap.STATE["timings"][-1].get("critique") or {}
raw_shown = any(lap.T("critique_unshaped") in m["text"] and "not sent a picture" in m["text"] for m in lap.STATE["transcript"])
srv.shutdown()
S.set_editor_property("server_url", old_url)
try:
    S.save_config()
except Exception:
    pass
checks = {
    "1 the demo built the table through the real tools": demo_ok,
    "2 shared system prompt, thinking off": req["messages"][0].get("content") == lap.CORE["critique_system"]
        and req.get("chat_template_kwargs", {}).get("enable_thinking") is False,
    "2 prompt, numbers, steps and picture sent": "table" in txt.lower() and "rounds" in txt and "\n1. " in txt
        and any(x.get("type") == "image_url" for x in req["messages"][1]["content"]),
    "2 three parts parsed, reviewer named": c.get("ok") and len(c.get("worked", [])) == 2 and len(c.get("next", [])) == 1
        and "look again" in c.get("guide", "") and c.get("reviewer", {}).get("model") == "reviewer-unreal-test",
    "2 shown in the chat with the shared headings": bool(shown) and all(lap.T(k) in shown[0] for k in ("critique_worked", "critique_next", "critique_guide")),
    "2 saved with the run and in critiques.jsonl": "four legs" in saved and c.get("sent", {}).get("pictures") == 1,
    "3 /lesson makes a proposed lesson naming its reviewer": bool(mine) and mine[0]["status"] == "proposed"
        and mine[0]["panel"] == "unreal" and "reviewer-unreal-test" in mine[0]["source"],
    "3 the 'all' seed lesson, not three.js or Blender ones": "seed-look-vs-numbers" in ids and not ({"seed-hero-shot", "seed-inner-box"} & ids),
    "4 no picture: the reviewer is told so": "any picture" in txt2 and not any(x.get("type") == "image_url" for x in req2["messages"][1]["content"]),
    "4 a reply without the headings is kept as it came": c2.get("ok") is False and "not sent a picture" in (c2.get("raw") or "") and raw_shown,
}
dump("critique_test.json", {"pass": all(checks.values()), "checks": checks, "critique": c, "second": c2, "lessons": L,
                            "chat": [m for m in lap.STATE["transcript"] if m["kind"] in ("you", "agent", "info", "error")][-8:]})
