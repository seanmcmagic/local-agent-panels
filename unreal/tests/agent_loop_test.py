"""Headless test of the agent loop's LESSONS.md fixes against a scripted fake model (no GPU, no Strata).

Run:  UnrealEditor-Cmd.exe <LPScratch.uproject> -run=pythonscript -script=<this file> -unattended -nopause -nosplash -NullRHI
Writes $LAP_OUT/agent_loop_test.json with each check's pass/fail.

The fake model (an OpenAI-style server on a free localhost port) plays one long build:
  1 progress note (3 stages)      2 a reply cut off at the output limit (HTTP 500, like llama.cpp)
  3 list_actors                   4 spawn a cube, reporting a context over 75% of a 4000-token budget
     -> the panel asks for a progress refresh (tool_choice none), then compacts
  5 the same failing run_python 6 times in a row -> the panel stops the turn
Also checks the shared agent-core copy matches shared/agent-core.
"""
import tempfile
import json, os, sys, threading, filecmp
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"))
os.makedirs(OUT, exist_ok=True)
SEEN = []          # every request body the fake received
STEP = {"n": 0}
BAD = "import unreal\nunreal.definitely_not_a_function()\n"


def call(name, args, cid):
    return {"id": cid, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}


def reply(calls=None, content="", prompt=500):
    return {"choices": [{"finish_reason": "tool_calls" if calls else "stop",
                         "message": {"role": "assistant", "content": content, "tool_calls": calls or None}}],
            "usage": {"prompt_tokens": prompt, "completion_tokens": 50}}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        self._send(200, {"data": [{"id": "fake-qwen", "meta": {"n_ctx": 65536}}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        SEEN.append(body)
        if body.get("tool_choice") == "none":   # the progress refresh before compaction
            return self._send(200, reply(content="Goal: test level\n- [x] 1. note\n- [x] 2. floor and cube\n- [ ] 3. finish"))
        STEP["n"] += 1
        n = STEP["n"]
        if n == 1:
            return self._send(200, reply([call("progress", {"text": "Goal: test level\n- [ ] 1. note\n- [ ] 2. floor and cube\n- [ ] 3. finish"}, "c1")]))
        if n == 2:
            return self._send(500, {"error": {"code": 500, "message": "Failed to parse tool call arguments as JSON: missing closing quote"}})
        if n == 3:
            return self._send(200, reply([call("list_actors", {}, "c3")]))
        if n == 4:
            return self._send(200, reply([call("spawn_actor", {"kind": "cube", "label": "LoopCube", "location": [0, 0, 50]}, "c4")], prompt=3200))
        if 5 <= n <= 12:
            return self._send(200, reply([call("run_python", {"code": BAD}, f"c{n}")]))
        return self._send(200, reply(content="done"))


srv = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()

s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
s.set_editor_property("server_url", f"http://127.0.0.1:{srv.server_address[1]}/v1")
lap.STATE["sync"] = True
lap.STATE["budget_override"] = "4000"
unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level("/Game/LAPTest/Loop")
lap.check_online()
lap.send("Build a test level with a floor and a cube.")
run = lap.STATE["timings"][-1]

tool_texts = [m.get("content", "") for b in SEEN for m in b.get("messages", []) if m.get("role") == "tool"]
user_texts = [m.get("content", "") for b in SEEN for m in b.get("messages", []) if m.get("role") == "user" and isinstance(m.get("content"), str)]
after = next((b for b in SEEN if b.get("tool_choice") != "none" and len(b["messages"]) >= 2
              and str(b["messages"][1].get("content", "")).startswith(lap.CORE["compacted_header"])), None)
here = os.path.dirname(os.path.abspath(__file__))
plug = os.path.join(here, "..", "LocalAgentPanel", "Content", "Python", "agent_core")
shared = os.path.join(here, "..", "..", "shared", "agent-core")
checks = {
    "1 cut-off recovered (1 cut-off, run went on)": run.get("cutoffs") == 1 and any("was cut off" in t for t in user_texts) and STEP["n"] >= 4,
    "1 reply limit within budget": all(b.get("max_tokens", 0) <= 12288 for b in SEEN),
    "2 failing line named": any("(line 2: unreal.definitely_not_a_function()" in t for t in tool_texts),
    "2 same-error warning from the 2nd": any("same error 2 times in a row" in t for t in tool_texts),
    "2 stopped at 6": "stuck" in run and STEP["n"] == 10,
    "3 progress tool kept the note": "[x] 2. floor and cube" in run.get("progress", ""),
    "3 refresh asked before compacting": any(b.get("tool_choice") == "none" for b in SEEN) and bool(run.get("progress_refreshes")),
    "3 compacted to system + one user message carrying the ticked note": after is not None and "[x] 2. floor and cube" in after["messages"][1]["content"] and "LoopCube" in after["messages"][1]["content"],
    "3 progress rule in the system prompt": "progress tool" in SEEN[0]["messages"][0]["content"],
    "core copy matches shared/agent-core": all(filecmp.cmp(os.path.join(plug, f), os.path.join(shared, f), shallow=False) for f in ("compact.py", "prompts.json", "model-profiles.json", "first_run.py", "providers.json", "demo-scripts.json", "critique.py", "lessons-seed.json")),
}
json.dump({"pass": all(checks.values()), "checks": checks,
           "after_compaction": after["messages"][1]["content"] if after else [len(b["messages"]) for b in SEEN], "fake_calls": STEP["n"], "requests": len(SEEN),
           "run": {k: run.get(k) for k in ("ok", "cutoffs", "stuck", "compactions", "progress_refreshes", "viewport_paused", "total_s")},
           "chat": json.loads(unreal.LocalAgentPanelLibrary.get_messages_json() or "[]")},
          open(f"{OUT}/agent_loop_test.json", "w"), indent=1, default=str)
srv.shutdown()
