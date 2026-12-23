"""A still of pictures attached to a prompt in the tab, from the editor's own render. No model, no GPU work.
A recorder stands in for the model. One message is sent with a picture (it shows in the chat with "Copy picture"),
then two more wait in the composer as chips, with a refused text file's note under them.
Run:  UnrealEditor.exe <LPScratch.uproject> -RenderOffscreen -ExecCmds="py <this file>"   (LAP_OUT in the environment)
Writes $LAP_OUT/attach_shot/unreal_attach.bmp and attach_shot.json."""
import json, os, struct, sys, tempfile, threading, time, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

os.environ["MCP_DETECT"] = ""
L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or tempfile.gettempdir(), "attach_shot")
os.makedirs(OUT, exist_ok=True)
SET = unreal.get_default_object(unreal.LocalAgentPanelSettings)
OLD_URL = SET.get_editor_property("server_url")
S = {"phase": "boot", "mark": 0.0, "log": [], "shots": [], "bodies": 0}


def png(path, w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return path


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        self._send({"modalities": {"vision": True}} if self.path.endswith("/props") else {"data": [{"id": "standin (FAKE)", "max_model_len": 32768}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        user = next(m["content"] for m in reversed(body["messages"]) if m["role"] == "user")
        S["bodies"] += 1
        S["image_parts"] = sum(1 for p in user if p.get("type") == "image_url") if isinstance(user, list) else 0
        self._send({"model": "standin (FAKE)", "choices": [{"message": {"role": "assistant", "content": "I can see the red reference picture. (FAKE reply from a stand-in.)"}}]})


srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
SET.set_editor_property("server_url", "http://127.0.0.1:%d/v1" % srv.server_address[1])
SET.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
D = tempfile.mkdtemp(prefix="lap_attach_shot_")
RED = png(os.path.join(D, "red sketch.png"), 640, 360, (200, 60, 40))
BLUE = png(os.path.join(D, "blue.png"), 300, 300, (40, 90, 200))
GREEN = png(os.path.join(D, "green roof.png"), 400, 300, (60, 160, 90))
NOTE = os.path.join(D, "notes.txt")
open(NOTE, "w").write("x")


def finish():
    SET.set_editor_property("server_url", OLD_URL)
    json.dump({"log": S["log"], "shots": S["shots"], "requests": S["bodies"], "image_parts": S.get("image_parts"),
               "tray": [a["name"] for a in lap.TRAY.items] if lap.TRAY else None, "note": lap.TRAY.note if lap.TRAY else None,
               "transcript": lap.STATE.get("transcript")[-6:]}, open(os.path.join(OUT, "attach_shot.json"), "w"), indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    unreal.SystemLibrary.quit_editor()


def tick(dt):
    now = time.time()
    try:
        ph = S["phase"]
        if ph == "boot":
            S["log"].append({"open_panel": bool(L.open_panel())})
            S.update(phase="wait_online", mark=now)
        elif ph == "wait_online" and (lap.STATE.get("online") or now - S["mark"] > 30) and now - S["mark"] > 3:
            L.push_command("attach_file:" + RED)          # what the attach button, a drop and Ctrl+V send
            L.push_command("send:Match the roof to this colour")
            S.update(phase="sent", mark=now)
        elif ph == "sent" and ((S["bodies"] and not lap.STATE["busy"]) or now - S["mark"] > 60) and now - S["mark"] > 2:
            for p in (BLUE, GREEN, NOTE):
                L.push_command("attach_file:" + p)
            S.update(phase="hold", mark=now)
        elif ph == "hold" and now - S["mark"] > 3:
            p = os.path.join(OUT, "unreal_attach.bmp")
            ok = bool(L.capture_editor_frame(p, 1600))
            S["log"].append({"capture": ok}); S["shots"].append(p if ok else None)
            S["phase"] = "quit"
            finish()
    except Exception as e:
        S["log"].append({"error": repr(e)[:300]})
        S["phase"] = "quit"
        finish()


lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
