"""First-run model setup shared by the Python panels (Blender, Unreal). Standard library only.

- find_server(): try the saved server, then providers.local.json, then LM Studio 1234, Ollama 11434, llama.cpp 8080
  (providers.json detect_order); returns the first that lists a model.
- gpu(): name and VRAM of the first NVIDIA card through nvidia-smi, or None.
- tier(vram_gb): the providers.json row for that much VRAM.
- gpu_lock(): who holds the shared GPU lock file, if this PC has one.
- DemoServer: the 'Try it without a model' scripted model (demo-scripts.json) on 127.0.0.1, OpenAI-compatible.
The JS twin is first-run.mjs (three.js). Keep them in step.
"""
import json
import os
import subprocess
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, default=None):
    try:
        with open(os.path.join(HERE, name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def providers():
    """providers.json with providers.local.json's presets put first (the local file is optional)."""
    d = _load("providers.json", {"presets": [], "detect_order": [], "tiers": [], "apps": []})
    local = _load("providers.local.json", {}) or {}
    lp = local.get("presets") or []
    ids = {p["id"] for p in lp}
    d["presets"] = lp + [p for p in d.get("presets", []) if p["id"] not in ids]
    d["detect_order"] = [p["id"] for p in lp] + [i for i in d.get("detect_order", []) if i not in ids]
    d["has_local"] = bool(lp)
    return d


def list_models(base, timeout=2.5):
    """Model ids the server lists, or None when it does not answer."""
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/models", timeout=timeout) as r:
            d = json.loads(r.read().decode("utf-8"))
        return [m.get("id") for m in (d.get("data") or []) if m.get("id")]
    except Exception:
        return None


def find_server(saved=None, only=None):
    """(preset, models) for the first server that lists at least one model, or (None, []).
    `only` (list of bases) replaces the candidate list, for tests and recordings (env MCP_DETECT, comma-separated)."""
    d = providers()
    by_id = {p["id"]: p for p in d["presets"]}
    env = os.environ.get("MCP_DETECT")
    if only is None and env is not None:
        only = [b for b in env.split(",") if b.strip()]
    if only is not None:
        known = {p["base"].rstrip("/"): p for p in d["presets"]}
        cands = [known.get(b.rstrip("/"), {"id": "custom", "name": b, "base": b}) for b in only]
    else:
        cands = ([{"id": "saved", "name": "your saved server", "base": saved}] if saved else [])
        cands += [by_id[i] for i in d["detect_order"] if i in by_id]
    seen = set()
    for p in cands:
        b = p["base"].rstrip("/")
        if b in seen:
            continue
        seen.add(b)
        models = list_models(b)
        if models:
            return p, models
    return None, []


def gpu():
    """{'name', 'vram_gb'} for the first NVIDIA card, or None (no NVIDIA driver, or another vendor)."""
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=5,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
        name, mib = [x.strip() for x in out.strip().splitlines()[0].split(",")[:2]]
        return {"name": name, "vram_gb": round(int(mib) / 1024)}
    except Exception:
        return None


def tier(vram_gb):
    for t in providers().get("tiers", []):
        if vram_gb is not None and t["min_gb"] <= vram_gb <= t["max_gb"]:
            return t
    return None


# ------------------------------------------------------------------ demo model ----

def gpu_lock():
    """'Waiting for the GPU': some PCs share one GPU between jobs through a lock file holding one line,
    '<holder> <since>' (absent = free). Its path comes from AGENT_GPU_LOCK or providers.local.json's 'gpu_lock';
    without either the panels never show the note. Returns {configured, held, holder, since}."""
    path = os.environ.get("AGENT_GPU_LOCK") or (_load("providers.local.json", {}) or {}).get("gpu_lock")
    if not path:
        return {"configured": False, "held": False}
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            line = (f.read().strip().splitlines() or [""])[0]
    except OSError:
        return {"configured": True, "held": False}
    if not line:
        return {"configured": True, "held": False}
    holder, _, since = line.partition(" ")
    return {"configured": True, "held": True, "holder": holder, "since": since.strip()}


class DemoServer:
    """The scripted demo model. start() returns its /v1 base. Each new user message restarts the script."""

    def __init__(self, app="python_bpy", port=0):
        self.port = port
        scripts = _load("demo-scripts.json", {})
        self.script = scripts.get(app) or {"steps": [], "reply": ""}
        self.model_id = scripts.get("model_id", "demo-scripted")
        self.httpd = None

    def reply(self, body):
        msgs = body.get("messages") or []
        last = msgs[-1].get("content") if msgs else ""
        if isinstance(last, str) and last.startswith("Do not use tools. Suggest"):
            return {"role": "assistant", "content": json.dumps(self.script.get("followups") or [])}
        if body.get("tool_choice") == "none" or not body.get("tools"):
            return {"role": "assistant", "content": "# Goal: scripted demo\n- [x] demo"}
        # Steps taken since the previous run's final reply (an assistant message without tool calls). Panels add
        # their own user messages mid-run (viewport images, reminders), so those must not restart the script.
        last_final = max((i for i, m in enumerate(msgs) if m.get("role") == "assistant" and not m.get("tool_calls")),
                         default=-1)
        n = sum(1 for m in msgs[last_final + 1:] if m.get("role") == "assistant" and m.get("tool_calls"))
        steps = self.script["steps"]
        if n < len(steps):
            name, args = steps[n]
            return {"role": "assistant", "content": "", "tool_calls": [{
                "id": f"demo{n}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
        return {"role": "assistant", "content": self.script.get("reply", "")}

    def start(self):
        if self.httpd:
            return self.base
        demo = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, obj):
                b = json.dumps(obj).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def do_GET(self):
                if self.path.startswith("/v1/models"):
                    return self._send({"data": [{"id": demo.model_id, "context_length": 32768}]})
                return self._send({"n_ctx": 32768})

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
                msg = demo.reply(body)
                self._send({"model": demo.model_id, "choices": [{"index": 0, "message": msg,
                            "finish_reason": "tool_calls" if msg.get("tool_calls") else "stop"}],
                            "usage": {"prompt_tokens": 1800, "completion_tokens": 60}})

        self.httpd = ThreadingHTTPServer(("127.0.0.1", self.port), H)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}/v1"
        return self.base

    def stop(self):
        if self.httpd:
            self.httpd.shutdown()
            self.httpd = None
