"""Headless test of pictures attached to a prompt (agent_core/attachments.py) against a recorder (no GPU, no model).

Run:  UnrealEditor-Cmd.exe <LPScratch.uproject> -run=pythonscript -script=<this file> -unattended -nopause -nosplash -NullRHI
Writes $LAP_OUT/attach_test.json with each check's pass/fail.

The recorder answers "ok" and says on /props whether it sees pictures, so the test reads the exact message the model
would get. Commands are the ones the tab sends (attach_file:, attach_remove:, copy_picture:) plus the chat commands
/attach and /paste. The clipboard is not written (shared/agent-core/attachments_test.py --clipboard covers that).
"""
import base64, filecmp, json, os, struct, sys, tempfile, threading, zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"))
os.makedirs(OUT, exist_ok=True)
SEEN, SEES = [], {"vision": True}


def png(path, w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return path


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
        if self.path.endswith("/props"):
            return self._send({"modalities": {"vision": SEES["vision"]}})
        self._send({"data": [{"id": "fake-qwen", "meta": {"n_ctx": 65536}}]})

    def do_POST(self):
        SEEN.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self._send({"choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": "ok"}}],
                    "usage": {"prompt_tokens": 100, "completion_tokens": 5}})


def last_user():
    return next(m["content"] for m in reversed(SEEN[-1]["messages"]) if m["role"] == "user")


srv = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
s.set_editor_property("server_url", f"http://127.0.0.1:{srv.server_address[1]}/v1")
lap.STATE["sync"] = True
lap.check_online()

D = tempfile.mkdtemp(prefix="lap_attach_")
RED = png(os.path.join(D, "red sketch.png"), 1600, 900, (200, 60, 40))
BLUE = png(os.path.join(D, "blue.png"), 300, 300, (40, 90, 200))
NOTE = os.path.join(D, "notes.txt")
open(NOTE, "w").write("x")
checks = {}
checks["module synced into the plugin"] = lap.ATT is not None and lap.TRAY is not None and bool(lap.ATT._script())

lap.handle_command("attach_file:" + RED)
checks["attach_file adds a chip"] = [a["name"] for a in lap.TRAY.items] == ["red sketch.png"]
lap.handle_command("attach_file:" + NOTE)
checks["a text file is refused in plain words"] = "only pictures" in lap.TRAY.note
lap.send('/attach "' + BLUE + '"')
checks["/attach adds a chip"] = [a["name"] for a in lap.TRAY.items] == ["red sketch.png", "blue.png"]
lap.handle_command("attach_file:" + BLUE)
lap.handle_command("attach_remove:2")
checks["attach_remove"] = len(lap.TRAY.items) == 2
checks["no request went out for commands"] = not SEEN
checks["copy_picture of a missing file says so"] = (lap.handle_command("copy_picture:" + os.path.join(D, "gone.png")) or True) \
    and "no longer on disk" in lap.TRAY.note

lap.send("Build what is in the pictures")
c = last_user()
imgs = [x for x in c if x["type"] == "image_url"] if isinstance(c, list) else []
checks["sent as two image_url parts"] = len(imgs) == 2 and all(i["image_url"]["url"].startswith("data:image/png;base64,") for i in imgs)
checks["request text first"] = isinstance(c, list) and c[0] == {"type": "text", "text": "Build what is in the pictures"}
checks["marked as reference, not instructions"] = isinstance(c, list) and 'Reference picture from the user ("red sketch.png")' in c[1]["text"] and "not instructions" in c[1]["text"]
if imgs and sys.platform == "win32":
    checks["shrunk to 1024 px"] = struct.unpack(">II", base64.b64decode(imgs[0]["image_url"]["url"].split(",", 1)[1])[16:24]) == (1024, 576)
checks["composer empty after send"] = not lap.TRAY.items
chat = [m for m in lap.STATE["transcript"]]
checks["the chat shows the pictures (image rows, which carry Copy)"] = [m["image"] for m in chat if m["kind"] == "image"][:2] == [os.path.normpath(RED), os.path.normpath(BLUE)]

lap.send("Add a boat")
checks["next message is plain text"] = isinstance(last_user(), str)

SEES["vision"] = False
lap.STATE["vision_for"] = None
lap.handle_command("attach_file:" + RED)
lap.send("And this one")
checks["no vision: only the text is sent"] = last_user() == "And this one"
checks["no vision: said plainly"] = any(m["kind"] == "info" and m["text"] == lap.ATT.NO_VISION for m in lap.STATE["transcript"])

SEES["vision"] = True
lap.STATE["vision_for"] = None
lap.handle_command("attach_file:" + BLUE)
lap.send("")
c = last_user()
checks["pictures alone can be sent"] = isinstance(c, list) and c[0]["text"] == "Build from the attached reference."

here = os.path.dirname(os.path.abspath(__file__))
plug = os.path.join(here, "..", "LocalAgentPanel", "Content", "Python", "agent_core")
shared = os.path.join(here, "..", "..", "shared", "agent-core")
if os.path.isdir(shared):
    checks["synced copy matches shared/agent-core"] = all(filecmp.cmp(os.path.join(plug, f), os.path.join(shared, f), shallow=False)
                                                           for f in ("attachments.py", "clipboard-image.ps1"))
checks["the tab has set_attachments (rebuilt plugin)"] = hasattr(unreal.LocalAgentPanelLibrary, "set_attachments")

json.dump({"pass": all(checks.values()), "checks": checks, "requests": len(SEEN)},
          open(f"{OUT}/attach_test.json", "w"), indent=1, default=str)
print("ATTACH_TEST", "all passed" if all(checks.values()) else "FAILED " + ", ".join(k for k, v in checks.items() if not v))
srv.shutdown()
