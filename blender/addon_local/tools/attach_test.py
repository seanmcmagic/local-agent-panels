"""Pictures attached to a prompt (shared/agent-core/attachments.py) in the Blender panel, against a scripted model.
No GPU, no real model:
  blender.exe -b --factory-startup --python attach_test.py -- <out.json>
With a window it also saves two screenshots of the column (chips in the composer, the sent pictures in the chat):
  blender.exe --factory-startup --window-geometry 0 0 1600 1000 --no-window-focus --python attach_test.py -- <out.json> <shots_dir>
The clipboard is only read here (a path as text is put on Blender's own clipboard property and put back).
"""
import json
import os
import struct
import sys
import tempfile
import threading
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, "attach_test.json")
SHOTS = argv[1] if len(argv) > 1 else ""
bpy.context.preferences.view.show_splash = False
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

R = {"checks": {}, "fails": []}
SRV = {"bodies": [], "vision": True}


def check(name, ok, got=None):
    R["checks"][name] = bool(ok)
    if not ok:
        R["fails"].append(f"{name}: {got!r}"[:400])


def png(path, w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return path


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, obj):
        data = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.endswith("/props"):
            return self._send({"modalities": {"vision": SRV["vision"]}, "default_generation_settings": {"n_ctx": 8000}})
        self._send({"data": [{"id": "fake-model", "context_length": 8000}]})

    def do_POST(self):
        SRV["bodies"].append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self._send({"choices": [{"message": {"role": "assistant", "content": "ok"}}],
                    "usage": {"prompt_tokens": 100, "completion_tokens": 5}})


srv = ThreadingHTTPServer(("127.0.0.1", 18078), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
p = A.prefs()
p.server = "http://127.0.0.1:18078/v1"
p.backend = "LOCAL"

D = tempfile.mkdtemp(prefix="mcp_attach_")
RED = png(os.path.join(D, "red sketch.png"), 1600, 900, (200, 60, 40))
BLUE = png(os.path.join(D, "blue.png"), 300, 300, (40, 90, 200))
NOTE = os.path.join(D, "notes.txt")
open(NOTE, "w").write("x")


def send_and_wait(text):
    n = len(SRV["bodies"])
    ok = A.send(text)
    t0 = time.time()
    while (A.STATE["busy"] or len(SRV["bodies"]) == n) and time.time() - t0 < 30:
        A.pump()
        time.sleep(0.02)
    return ok, (SRV["bodies"][-1] if len(SRV["bodies"]) > n else None)


def last_user(body):
    return next(m["content"] for m in reversed(body["messages"]) if m["role"] == "user")


def logic():
    check("shared module found", core.attachments is not None and A.TRAY is not None)
    # the attach operator (also what a dropped file runs)
    r = bpy.ops.mcp_local.attach_file(filepath=RED)
    check("attach operator adds a chip", r == {"FINISHED"} and [a["name"] for a in A.TRAY.items] == ["red sketch.png"],
          A.TRAY.items)
    A.TRAY.add([NOTE])
    check("a text file is refused in plain words", "only pictures" in A.TRAY.note, A.TRAY.note)
    # Ctrl+V with a path on the clipboard (the picture branch needs the Windows clipboard; shared test covers it)
    wm = bpy.context.window_manager
    old = wm.clipboard
    try:
        wm.clipboard = "just words"
        kind = core.attachments.clipboard_kind()
        if not kind and wm.clipboard == "just words":
            check("Ctrl+V on text falls through", M.paste_pictures(bpy.context) is False)
        wm.clipboard = BLUE
        if wm.clipboard == BLUE and not core.attachments.clipboard_kind():   # (no clipboard in -b: skipped there)
            check("Ctrl+V on a picture path attaches it", M.paste_pictures(bpy.context) is True
                  and [a["name"] for a in A.TRAY.items] == ["red sketch.png", "blue.png"], A.TRAY.items)
        else:
            A.TRAY.add([BLUE])
    finally:
        wm.clipboard = old
    A.TRAY.remove(1)
    check("remove", [a["name"] for a in A.TRAY.items] == ["red sketch.png"])
    # a path left in the message box (a dropped file lands there as text)
    txt = bpy.data.texts.get(M.TEXT_NAME) or bpy.data.texts.new(M.TEXT_NAME)
    txt.from_string("look at this\n" + BLUE)
    M.UI.pop("draft_seen", None)
    M.paths_from_draft()
    check("a path in the box becomes a chip", [a["name"] for a in A.TRAY.items] == ["red sketch.png", "blue.png"]
          and txt.as_string() == "look at this", (A.TRAY.items, txt.as_string()))

    # send to a model that sees
    A.new_chat()
    A.STATE["mode"] = "scene"
    A.STATE.update(model="fake-model", n_ctx=8000)
    ok, body = send_and_wait("Build what is in the pictures")
    c = last_user(body) if body else None
    imgs = [x for x in c if x["type"] == "image_url"] if isinstance(c, list) else []
    check("sent as image_url parts", ok and len(imgs) == 2 and all(i["image_url"]["url"].startswith("data:image/png;base64,")
                                                                 for i in imgs), str(c)[:300])
    check("request text first", isinstance(c, list) and c[0]["type"] == "text" and c[0]["text"].endswith("Build what is in the pictures"))
    check("marked as reference", isinstance(c, list) and 'Reference picture from the user ("red sketch.png")' in c[1]["text"]
          and "not instructions" in c[1]["text"])
    if sys.platform == "win32" and imgs:
        import base64
        head = base64.b64decode(imgs[0]["image_url"]["url"].split(",", 1)[1])[:24]
        check("shrunk to 1024 px", struct.unpack(">II", head[16:24]) == (1024, 576), struct.unpack(">II", head[16:24]))
    check("composer is empty after send", not A.TRAY.items)
    check("the chat shows the pictures", any(k == "pics" and b.split("\n") == [RED, BLUE] for k, b, _ in A.LOG),
          [x[0] for x in A.LOG])
    ok, body = send_and_wait("Add a boat")
    check("next message is plain text", isinstance(last_user(body), str))

    # send to a model that does not see
    SRV["vision"] = False
    A.STATE["vision_for"] = None
    A.TRAY.add([RED])
    ok, body = send_and_wait("And this one")
    check("no vision: text only", isinstance(last_user(body), str), str(last_user(body))[:200])
    check("no vision: said plainly", any(k == "info" and b == core.attachments.NO_VISION for k, b, _ in A.LOG),
          [x[:2] for x in A.LOG][-4:])
    SRV["vision"] = True
    A.STATE["vision_for"] = None
    # only pictures: the request gets a default sentence
    A.TRAY.add([BLUE])
    ok, body = send_and_wait("")
    c = last_user(body) if body else None
    check("pictures alone can be sent", ok and isinstance(c, list) and c[0]["text"].endswith("Build from the attached reference."),
          str(c)[:200])
    check("keymap has Ctrl+V", any(k.type == "V" and k.ctrl and k.properties.kind == "PASTE" for _km, k in M.KEYMAPS))
    check("drop handler registered", not hasattr(bpy.types, "FileHandler") or hasattr(bpy.types, "MCP_FH_pictures"))


def finish():
    R["ok"] = not R["fails"]
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(R, f, indent=1)
    print("ATTACH_TEST", "all passed" if R["ok"] else "FAILED", len(R["checks"]), "checks", R["fails"])
    if not bpy.app.background:
        bpy.ops.wm.quit_blender()


STEP = {"n": 0}


def shot(name):
    win = bpy.context.window_manager.windows[0]
    with bpy.context.temp_override(window=win, screen=win.screen, area=win.screen.areas[0]):
        bpy.ops.screen.screenshot(filepath=os.path.join(SHOTS, name))
    R.setdefault("shots", []).append(os.path.join(SHOTS, name))


def tick():
    try:
        STEP["n"] += 1
        win = bpy.context.window_manager.windows[0]
        if STEP["n"] == 1:
            if not M.chat_area(win.screen):
                M.open_chat(win)
            return 2.0
        if STEP["n"] == 2:
            logic()
            # the state for the pictures: a sent message with two pictures, a look row, two chips and a note
            A.log("tool", "look: viewport", "look")
            A.TRAY.add([RED, BLUE, NOTE])
            M.set_draft("Make the roof match this")
            return 2.0
        if STEP["n"] == 3:
            R["thumbnails_loaded"] = sorted(os.path.basename(k) for k, v in M.PIC.items() if v)
            check("thumbnails are GPU textures", len(R["thumbnails_loaded"]) == 2, R["thumbnails_loaded"])
            hits = [h[4] for h in M.UI["hits"]]
            R["hits"] = {k: hits.count(k) for k in ("attach", "rm_pic", "copy_pic")}
            check("attach, remove and copy are clickable", R["hits"]["attach"] == 1 and R["hits"]["rm_pic"] == 2
                  and R["hits"]["copy_pic"] >= 2, R["hits"])   # the sent picture and the look row
            if SHOTS:
                os.makedirs(SHOTS, exist_ok=True)
                shot("blender_attach.png")
            finish()
            return None
        return None
    except Exception:
        import traceback
        R["fails"].append(traceback.format_exc())
        finish()
        return None


if bpy.app.background:
    try:
        logic()
    except Exception:
        import traceback
        R["fails"].append(traceback.format_exc())
    finish()
else:
    bpy.app.timers.register(tick, first_interval=1.5)
