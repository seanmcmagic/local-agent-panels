"""Headless test: when the model ends its turn with stages unticked, the panel answers once
("Stage N (name) isn't done: finish it or say why you can't."), and a second end is final.
Run 6 (12-19) ended at round 99 with stage 4 unticked. Fake model, no GPU.
Writes $LAP_OUT/end_nudge_test.json."""
import tempfile, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

OUT = os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out")
os.makedirs(OUT, exist_ok=True)
SEEN, STEP = [], {"n": 0}
MODE = {"note": ""}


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
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        self._send({"data": [{"id": "fake-qwen", "meta": {"n_ctx": 65536}}]})

    def do_POST(self):
        SEEN.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        STEP["n"] += 1
        if STEP["n"] == 1:
            return self._send(reply([call("progress", {"text": MODE["note"]}, "c1")]))
        return self._send(reply(content="I'm done."))   # ends every time after the note


srv = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
s.set_editor_property("server_url", f"http://127.0.0.1:{srv.server_address[1]}/v1")
lap.STATE["sync"] = True
unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level("/Game/LAPTest/Nudge")
lap.check_online()


def turn(note):
    SEEN.clear(); STEP["n"] = 0; MODE["note"] = note
    lap.STATE["msgs"].clear()   # each case is its own conversation
    lap.send("Build a test level in stages: floor, walls, sunset lighting, camera.")
    run = lap.STATE["timings"][-1]
    users = [m.get("content") for m in SEEN[-1]["messages"] if m.get("role") == "user" and isinstance(m.get("content"), str)]
    return run, users


run_a, users_a = turn("Goal: test\n- [x] 1) floor\n- [x] 2) walls\n- [ ] 3) Sunset lighting: low warm sun\n- [ ] 4) camera")
nudges_a = [u for u in users_a if "isn't done" in u]
run_b, users_b = turn("Goal: test\n- [x] 1) floor\n- [x] 2) walls")
checks = {
    "unticked stages: the panel answered the first end": nudges_a == ["Stage 3 (Sunset lighting) isn't done: finish it or say why you can't."],
    "unticked stages: it answered only once; the second end was final": len(nudges_a) == 1 and run_a.get("ok") is True,
    "end_nudge recorded in the run": (run_a.get("end_nudge") or {}).get("text", "").startswith("Stage 3"),
    "all stages ticked: no nudge, one end is final": not any("isn't done" in u for u in users_b) and run_b.get("ok") is True and not run_b.get("end_nudge"),
}
checks["unticked stages: 3 model rounds (note, end, end)"] = len(run_a.get("rounds", [])) == 3
json.dump({"pass": all(checks.values()), "checks": checks, "rounds_a": len(run_a.get("rounds", [])),
           "rounds_b": len(run_b.get("rounds", [])), "nudge": run_a.get("end_nudge"), "b": {k: run_b.get(k) for k in ("ok", "end_nudge", "progress")}, "users_b": users_b},
          open(f"{OUT}/end_nudge_test.json", "w"), indent=1, default=str)
srv.shutdown()
