"""Offline test of the local-model loop fixes (shared/agent-core/LESSONS.md 1-4) against a scripted fake model.
No GPU, no Strata: blender.exe -b --factory-startup --python loop_test.py -- <out.json>

Scenarios:
  cutoff   - the server answers round 2 with llama.cpp's "Failed to parse tool call arguments" 500
  stuck    - the model sends the same failing code 7 times
  compact  - usage climbs past 75% of a 4000-token budget; the note must be refreshed and the history compacted
  line     - a failing run_python names the failing line
  stall    - stage 1 ticked, then ever-different errors and a reworded note: warn at 25 rounds, stop at 50
"""
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "loop_test.json")
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

SCEN = {"name": "", "n": 0, "bodies": []}


def call(name, args, cid):
    return {"role": "assistant", "content": "", "tool_calls": [
        {"id": cid, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def reply(body):
    """The scripted model: returns (status, json)."""
    s = SCEN["name"]
    SCEN["n"] += 1
    n = SCEN["n"]
    SCEN["bodies"].append({"n": n, "max_tokens": body.get("max_tokens"), "messages": len(body["messages"]),
                           "tool_choice": body.get("tool_choice"),
                           "last_user": next((m["content"] for m in reversed(body["messages"])
                                              if m["role"] == "user" and isinstance(m["content"], str)), "")[:300]})
    usage = {"prompt_tokens": 500 * n, "completion_tokens": 50}
    if body.get("tool_choice") == "none":  # the progress refresh before a compaction
        return 200, {"choices": [{"message": {"role": "assistant", "content": "Goal: test\n- [x] stage 1\n- [x] stage 2\n- [ ] stage 3"}}],
                     "usage": usage}
    if s == "cutoff":
        if n == 2:
            return 500, {"error": {"code": 500, "message": "Failed to parse tool call arguments as JSON: [json.exception.parse_error.101] syntax error while parsing value - invalid string: missing closing quote"}}
        if n <= 4:
            return 200, {"choices": [{"message": call("run_python", {"code": f"print('step {n}')"}, f"c{n}")}], "usage": usage}
        return 200, {"choices": [{"message": {"role": "assistant", "content": "Done."}}], "usage": usage}
    if s == "stuck":
        return 200, {"choices": [{"message": call("run_python", {"code": "import bpy\nbpy.ops.mesh.no_such_op()"}, f"c{n}")}],
                     "usage": {"prompt_tokens": 100, "completion_tokens": 10}}
    if s == "compact":
        if n == 1:
            return 200, {"choices": [{"message": call("progress", {"text": "Goal: test\n- [ ] stage 1\n- [ ] stage 2\n- [ ] stage 3"}, "p1")}], "usage": usage}
        if n <= 9:
            return 200, {"choices": [{"message": call("get_scene", {}, f"g{n}")}], "usage": usage}
        return 200, {"choices": [{"message": {"role": "assistant", "content": "Finished."}}], "usage": usage}
    if s == "stall":  # ticks stage 1, then keeps failing in a new way every round (the repeat guard can't see it)
        small = {"prompt_tokens": 100, "completion_tokens": 10}
        if n == 1:
            return 200, {"choices": [{"message": call("progress", {"text": "Goal: test\n- [ ] sky\n- [ ] sea\n- [ ] camera"}, "p1")}], "usage": small}
        if n == 2:
            return 200, {"choices": [{"message": call("progress", {"text": "Goal: test\n- [x] sky\n- [ ] sea\n- [ ] camera"}, "p2")}], "usage": small}
        if n % 10 == 0:  # rewording the note without ticking a stage must not reset the guard
            return 200, {"choices": [{"message": call("progress", {"text": f"Goal: test (try {n})\n- [x] sky\n- [ ] sea\n- [ ] camera"}, f"p{n}")}], "usage": small}
        return 200, {"choices": [{"message": call("run_python", {"code": f"raise ValueError('sea try {n}')"}, f"c{n}")}], "usage": small}
    return 200, {"choices": [{"message": {"role": "assistant", "content": "ok"}}], "usage": usage}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        body = json.dumps({"data": [{"id": "fake-model", "context_length": 4000}]}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        code, obj = reply(body)
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


srv = ThreadingHTTPServer(("127.0.0.1", 18077), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
p = A.prefs()
p.server = "http://127.0.0.1:18077/v1"
p.backend = "LOCAL"
A.STATE.update(model="fake-model", n_ctx=4000)


def run(name, prompt, budget=None):
    A.new_chat()
    SCEN.update(name=name, n=0, bodies=[])
    real = core.context_budget
    if budget:
        core.context_budget = lambda preset, ctx: budget
    try:
        A.STATE.update(busy=True, stop=False)
        th = threading.Thread(target=A.agent_run, args=(prompt,), daemon=True)
        th.start()
        t0 = time.time()
        while A.STATE["busy"] and time.time() - t0 < 60:
            A.pump()
            time.sleep(0.01)
    finally:
        core.context_budget = real
    r = A.STATE["runs"][-1]
    return {"run": {k: v for k, v in r.items() if k != "started"}, "log": [list(x) for x in A.LOG],
            "requests": SCEN["bodies"], "progress": A.STATE["progress"], "msgs_now": len(A.STATE["msgs"])}


R = {}
R["cutoff"] = run("cutoff", "do four steps")
R["stuck"] = run("stuck", "make it")
R["compact"] = run("compact", "build in stages", budget=4000)
R["stall"] = run("stall", "build it")
st = R["stall"]
st["warned_in_tool_result"] = any("rounds on stage" in str(m.get("content")) for m in A.STATE["msgs"] if m.get("role") == "tool")
R["line"] = A.t_run_python("a = 1\nb = 2\nbpy.data.objects['nope'].location.x = 1\n")[-200:]
R["prompts_loaded"] = sorted(core.text().keys())
srv.shutdown()
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1)
