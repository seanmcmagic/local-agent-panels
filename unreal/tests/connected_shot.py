"""Stills of the first-run "connected" moment and of a Critique in the chat, from the editor's own render.
No model and no GPU work: a stand-in /v1 server appears after the setup screen (the panel says "Connected to ..."), then
the scripted demo builds the table and /critique asks the stand-in, which answers with a canned review (labelled FAKE).
Run:  UnrealEditor.exe <LPScratch.uproject> -RenderOffscreen -ExecCmds="py <this file>"   (LAP_OUT in the environment)
Writes $LAP_OUT/connected_shot/{unreal_connected,unreal_critique_fake}.bmp and connected_shot.json."""
import json, os, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap
from _stage import stage

os.environ["MCP_DETECT"] = ""
L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or tempfile.gettempdir(), "connected_shot")
os.makedirs(OUT, exist_ok=True)
SET = unreal.get_default_object(unreal.LocalAgentPanelSettings)
OLD_URL = SET.get_editor_property("server_url")
SET.set_editor_property("server_url", "http://127.0.0.1:59997/v1")
SET.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
S = {"phase": "boot", "mark": 0.0, "log": [], "shots": []}
REVIEW = """What worked
- The table reads clearly: four legs, a flat top and a red mug that stands out against the wood.
- Every tool call worked, and the run ended with a look at the result.

Try next
- Bring the camera a little lower and closer, so the table fills more of the frame.

Guide idea
- Before the last look, frame the subject so it fills about a third of the picture."""


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        self._send({"data": [{"id": "standin-reviewer (FAKE)", "max_model_len": 32768}]})

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        self._send({"model": "standin-reviewer (FAKE)", "choices": [{"message": {"role": "assistant", "content": REVIEW}}]})


def shot(name):
    p = os.path.join(OUT, name + ".bmp")
    ok = bool(L.capture_editor_frame(p, 1600))
    S["log"].append({name: ok}); S["shots"].append(p if ok else None)


def finish():
    SET.set_editor_property("server_url", OLD_URL)
    try:
        SET.save_config()
    except Exception:
        pass
    json.dump({"log": S["log"], "shots": S["shots"], "found": lap.STATE.get("found"),
               "transcript": lap.STATE.get("transcript")[-6:]}, open(os.path.join(OUT, "connected_shot.json"), "w"), indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    unreal.SystemLibrary.quit_editor()


def tick(dt):
    now = time.time()
    try:
        ph = S["phase"]
        if ph == "boot":
            S["log"].append({"open_panel": bool(L.open_panel())})
            stage("Connected")
            unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(
                unreal.Vector(-420, -300, 230), unreal.Rotator(roll=0, pitch=-20, yaw=36))
            S.update(phase="wait_setup", mark=now)
        elif ph == "wait_setup" and ('"title"' in (lap.STATE.get("setup_json") or "") or now - S["mark"] > 60) and now - S["mark"] > 3:
            srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
            os.environ["MCP_DETECT"] = "http://127.0.0.1:%d/v1" % srv.server_address[1]
            L.push_command("firstrun:check")
            S.update(phase="wait_found", mark=now)
        elif ph == "wait_found" and ((lap.STATE.get("found") or "").startswith("Connected") or now - S["mark"] > 30) and now - S["mark"] > 3:
            shot("unreal_connected")
            L.push_command("firstrun:demo")
            S.update(phase="demo", mark=now)
        elif ph == "demo" and ((now - S["mark"] > 3 and not lap.STATE["busy"]) or now - S["mark"] > 180):
            lap.STATE.update(demo=None, model="standin-reviewer (FAKE)")   # back on the stand-in, as after New chat
            L.push_command("send:/critique")
            S.update(phase="critique", mark=now)
        elif ph == "critique" and (any("What worked" in m["text"] for m in lap.STATE["transcript"][-2:]) or now - S["mark"] > 120) and now - S["mark"] > 2:
            S.update(phase="hold", mark=now)
        elif ph == "hold" and now - S["mark"] > 2:
            shot("unreal_critique_fake")
            S["phase"] = "quit"
            finish()
    except Exception as e:
        S["log"].append({"error": repr(e)[:300]})
        S["phase"] = "quit"
        finish()


lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
