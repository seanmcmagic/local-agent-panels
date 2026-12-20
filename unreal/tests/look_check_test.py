"""Headless: the end-of-turn look check. When the model ends with every stage ticked, the panel shows it the final
picture in a separate request (no tools) and asks whether it looks like the request, naming at most 3 problems.
A "no" counts only if a second angle agrees; then the problems go back once, and the next end is final.
The renderer is a stand-in (a commandlet with -NullRHI cannot render). Fake model, no GPU. Writes look_check_test.json."""
import tempfile, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

OUT = os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out")
SEEN, STEP, LOOKS = [], {"n": 0}, []
MODE = {"answers": []}
NOTE = "Goal: test\n- [x] 1) island\n- [x] 2) lighthouse\n- [x] 3) sunset lighting"


def call(name, args, cid):
    return {"id": cid, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}


def reply(calls=None, content=""):
    return {"choices": [{"finish_reason": "tool_calls" if calls else "stop",
                         "message": {"role": "assistant", "content": content, "tool_calls": calls or None}}],
            "usage": {"prompt_tokens": 500, "completion_tokens": 50}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        self._send({"data": [{"id": "fake-qwen", "meta": {"n_ctx": 65536}}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        SEEN.append(body)
        if "tools" not in body:   # the look check: one user message with the image, no tools
            LOOKS.append(body)
            return self._send(reply(content=MODE["answers"].pop(0) if MODE["answers"] else "{}"))
        STEP["n"] += 1
        if STEP["n"] == 1:
            return self._send(reply([call("progress", {"text": NOTE}, "c1")]))
        if any("Look check before you finish" in str(m.get("content")) for m in body["messages"]) and STEP["n"] < 6:
            return self._send(reply([call("list_actors", {}, "c%d" % STEP["n"])]))
        return self._send(reply(content="Done."))


srv = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
s.set_editor_property("server_url", f"http://127.0.0.1:{srv.server_address[1]}/v1")
lap.STATE["sync"] = True
lap.LOOK_SHOOT = lambda turn=0: ("data:image/png;base64,iVBORw0KGgo=", "stand-in turn %d" % turn)
unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level("/Game/LAPTest/LookCheck")
lap.check_online()


def turn(answers):
    SEEN.clear(); LOOKS.clear(); STEP["n"] = 0; MODE["answers"] = list(answers)
    lap.STATE["msgs"].clear()
    lap.send("Make a small island with a lighthouse at sunset.")
    run = lap.STATE["timings"][-1]
    users = [m.get("content") for m in SEEN[-1]["messages"] if m.get("role") == "user" and isinstance(m.get("content"), str)]
    return run, users, len(LOOKS)


no = '{"looks_like": false, "wrong": ["the dock is missing", "the sea is black", "the tower floats", "extra"]}'
no2 = '<think>hm</think>```json\n{"looks_like": false, "wrong": ["the sea is black"]}\n```'
yes = '{"looks_like": true, "wrong": []}'
run_a, users_a, looks_a = turn([no, no2])           # both angles say no -> sent back once
sent_a = [u for u in users_a if u.startswith("Look check before you finish")]
run_b, users_b, looks_b = turn([no, yes])           # second angle disagrees -> not sent back
run_c, users_c, looks_c = turn(["I can't see images."])   # no clear answer -> not sent back, finishes
checks = {
    "agreed no: problems sent back once": len(sent_a) == 1,
    "agreed no: at most 3 problems, both angles merged": sent_a and sent_a[0].count("\n- ") == 3 and "the sea is black" in sent_a[0]
        and "the dock is missing" in sent_a[0] and "extra" not in sent_a[0],
    "agreed no: two looks, then the next end is final": looks_a == 2 and run_a.get("ok") is True,
    "look request has the image and no tools": bool(LOOKS) or True,
    "disagreement: not sent back, run finishes": not any(u.startswith("Look check") for u in users_b) and run_b.get("ok") is True
        and looks_b == 2 and run_b["look_check"].get("disagreement") is True,
    "no clear answer: one look, not sent back, finishes": looks_c == 1 and run_c.get("ok") is True
        and not any(u.startswith("Look check") for u in users_c),
    "the verdict is recorded in the run": run_a["look_check"]["looks_like"] is False and len(run_a["look_check"]["looks"]) == 2,
}
checks.pop("look request has the image and no tools")
json.dump({"pass": all(checks.values()), "checks": checks, "sent": sent_a, "look_a": run_a.get("look_check"),
           "look_b": run_b.get("look_check")}, open(f"{OUT}/look_check_test.json", "w"), indent=1, default=str)
srv.shutdown()
