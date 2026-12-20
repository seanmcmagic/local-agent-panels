"""Other agents for the chat column, so cloud models can drive Blender without using the GPU.

Pattern (panel-look-spec_2026-12-18.md > Providers, shared with the Unity panel):
- Blender serves the panel's own four tools (run_python, get_scene, look, read_log) as an MCP endpoint:
  POST http://127.0.0.1:<port>/mcp, MCP streamable HTTP with plain JSON replies, a new bearer token per Blender
  session, bound to 127.0.0.1 only. Tool calls still run on Blender's main thread through agent.call_tool,
  which also draws the activity cards, so every backend looks the same in the chat.
- The Claude backend runs Claude Code (`claude -p`, the user's own subscription) with --mcp-config pointing at that
  endpoint, --strict-mcp-config so none of his global MCP servers come along, and only mcp__blender allowed.
  The prompt goes over stdin; follow-ups use --resume <session_id>.
"""

import json
import os
import secrets
import shutil
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import agent
from .agent import STATE, log

SERVER_NAME = "blender"
PORTS = range(8813, 8833)        # Unity's endpoint uses 8793-8812
SRV = {"httpd": None, "port": 0, "token": secrets.token_urlsafe(24)}
CLAUDE = {"proc": None, "session": None, "model": ""}

INSTRUCTIONS = (
    "These tools drive the user's live Blender. Batch a whole step into ONE run_python call (bpy, many objects "
    "per call) and print() what you made; call look to check the viewport before saying you are done. Use bpy "
    "only: no network, and no files outside Blender's temp folder unless the user asks. Keep replies short."
)

TOOL_LIST = [
    {"name": "run_python", "description": "Run Python (bpy) in the user's live Blender. Returns what it printed, "
     "or the traceback. Batch a whole step into one call.",
     "inputSchema": {"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]}},
    {"name": "get_scene", "description": "List the scene's objects, their types and positions, and the camera.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "look", "description": "See the current 3D viewport as an image. Use it to check your work.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "read_log", "description": "Read Blender's report log and this chat's recent Python errors.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "skill", "description": agent.SKILL_DESC,
     "inputSchema": {"type": "object", "properties": {"name": {"type": "string"}}}},
] + [{"name": t["function"]["name"], "description": t["function"]["description"],
      "inputSchema": t["function"]["parameters"]}
     for t in agent.TOOLS if t["function"]["name"] in ("assets", "scatter", "frame_camera")]


# --------------------------------------------------------------- MCP endpoint ----

def dispatch(m):
    """One JSON-RPC message in, its response out (None for notifications)."""
    if not isinstance(m, dict) or m.get("id") is None:
        return None
    mid, method, p = m["id"], m.get("method", ""), m.get("params") or {}
    try:
        if method == "initialize":
            result = {"protocolVersion": p.get("protocolVersion", "2025-06-18"),
                      "capabilities": {"tools": {}},
                      "serverInfo": {"name": SERVER_NAME, "version": "1.0.0"},
                      "instructions": INSTRUCTIONS}
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": TOOL_LIST}
        elif method == "tools/call":
            name = p.get("name", "")
            text, img = agent.call_tool(name, p.get("arguments") or {})
            content = [{"type": "text", "text": text or ""}]
            if img:
                head, data = img.split(",", 1)
                content.append({"type": "image", "data": data, "mimeType": head[5:head.index(";")]})
            bad = text.startswith(("Tool failed", "Unknown tool", "Refused")) or "\nERROR:\n" in text
            result = {"content": content, "isError": bad}
        else:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "method not found: " + method}}
        return {"jsonrpc": "2.0", "id": mid, "result": result}
    except Exception as e:
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": str(e)}}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _reply(self, code, obj=None):
        body = b"" if obj is None else json.dumps(obj).encode("utf-8")
        self.send_response(code)
        if obj is not None:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _authed(self):
        return self.headers.get("Authorization") == "Bearer " + SRV["token"]

    def do_POST(self):
        if not self._authed():
            return self._reply(401)
        try:
            n = int(self.headers.get("Content-Length") or 0)
            msg = json.loads(self.rfile.read(n).decode("utf-8") or "null")
        except Exception:
            return self._reply(400)
        if isinstance(msg, list):
            outs = [o for o in (dispatch(x) for x in msg) if o is not None]
            return self._reply(200, outs) if outs else self._reply(202)
        out = dispatch(msg)
        return self._reply(200, out) if out is not None else self._reply(202)

    def do_GET(self):          # no server-to-client stream
        return self._reply(405 if self._authed() else 401)

    def do_DELETE(self):
        return self._reply(200 if self._authed() else 401)


def ensure_server():
    if SRV["httpd"]:
        return True
    for port in PORTS:
        try:
            httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        except OSError:
            continue
        httpd.daemon_threads = True
        SRV.update(httpd=httpd, port=port)
        threading.Thread(target=httpd.serve_forever, daemon=True, name="blender-mcp").start()
        return True
    return False


def stop_server():
    httpd = SRV["httpd"]
    SRV["httpd"] = None
    if httpd:
        threading.Thread(target=httpd.shutdown, daemon=True).start()


def client_config():
    """An --mcp-config file (the mcpServers shape most MCP clients read). It holds this session's token, so it
    lives in the user's temp folder and is rewritten each start."""
    path = os.path.join(tempfile.gettempdir(), "blender-mcp-panel.json")
    cfg = {"mcpServers": {SERVER_NAME: {"type": "http", "url": f"http://127.0.0.1:{SRV['port']}/mcp",
                                        "headers": {"Authorization": "Bearer " + SRV["token"]}}}}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cfg, f)
    return path


# ------------------------------------------------------------ Claude Code ----

def claude_exe():
    """The native claude.exe behind npm's .cmd shim (no cmd.exe quoting), else whatever is on PATH."""
    w = shutil.which("claude")
    if not w:
        return None
    if w.lower().endswith((".cmd", ".ps1", ".bat")) or not os.path.splitext(w)[1]:
        exe = os.path.join(os.path.dirname(w), "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")
        if os.path.exists(exe):
            return exe
    return w


def claude_available():
    return claude_exe() is not None


def claude_run(text):
    exe = claude_exe()
    try:
        if not exe:
            raise RuntimeError("Claude Code isn't installed (no 'claude' on PATH)")
        if not ensure_server():
            raise RuntimeError("no free port for Blender's MCP endpoint (8813-8832)")
        args = [exe, "-p", "--output-format", "stream-json", "--verbose",
                "--mcp-config", client_config(), "--strict-mcp-config",
                "--allowedTools", "mcp__" + SERVER_NAME,
                "--disallowedTools", "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task"]
        model = agent.prefs().claude_model.strip()
        if model:
            args += ["--model", model]
        if CLAUDE["session"]:
            args += ["--resume", CLAUDE["session"]]
        proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                cwd=tempfile.gettempdir(), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        CLAUDE["proc"] = proc
        proc.stdin.write(text.encode("utf-8"))
        proc.stdin.close()
        threading.Thread(target=_watch_stop, args=(proc,), daemon=True).start()
        got_result = False
        for raw in proc.stdout:
            try:
                ev = json.loads(raw.decode("utf-8", "replace"))
            except Exception:
                continue
            t = ev.get("type")
            if t == "system" and ev.get("subtype") == "init":
                CLAUDE["session"] = ev.get("session_id") or CLAUDE["session"]
                CLAUDE["model"] = ev.get("model") or CLAUDE["model"]
                STATE["online"] = True
            elif t == "assistant":
                for part in (ev.get("message") or {}).get("content") or []:
                    if part.get("type") == "text" and part.get("text", "").strip():
                        log("agent", part["text"].strip())
                u = (ev.get("message") or {}).get("usage") or {}
                if u:
                    STATE["ctx_used"] = sum(int(u.get(k) or 0) for k in (
                        "input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens"))
            elif t == "result":
                got_result = True
                CLAUDE["session"] = ev.get("session_id") or CLAUDE["session"]
                if ev.get("is_error"):
                    log("error", str(ev.get("result") or ev.get("subtype") or "Claude Code reported an error")[:200])
        proc.wait()
        if STATE["stop"]:
            log("info", "Stopped")
        elif not got_result:
            err = proc.stderr.read().decode("utf-8", "replace").strip().splitlines()
            log("error", ("Claude Code: " + (err[-1] if err else f"exited with code {proc.returncode}"))[:200])
    except Exception as e:
        log("error", f"{type(e).__name__}: {e}"[:200])
    finally:
        CLAUDE["proc"] = None
        STATE["busy"] = False


def _watch_stop(proc):
    import time
    while proc.poll() is None:
        if STATE["stop"]:
            try:
                proc.terminate()
            except Exception:
                pass
            return
        time.sleep(0.2)


def new_chat():
    CLAUDE["session"] = None
