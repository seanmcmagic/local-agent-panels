"""Offline test of the two-look rule, with saved viewport images and a scripted vision model on :18079.
  blender -b --factory-startup --python tools/look_offline_test.py -- OUT_DIR CHEST.jpg LANTERN.jpg
Scenarios: a chest that fails both looks (counted, reasons sent back), a lantern that passes at once (one look),
and a disagreement (first look fails, second passes: not counted, logged). Every look's image and reply must be
saved as look_<n>.jpg/.json."""
import base64
import hashlib
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, CHEST, LANTERN = argv[0], argv[1], argv[2]
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

R = {"checks": []}
def check(name, ok, detail=""):
    R["checks"].append({"name": name, "ok": bool(ok), "detail": str(detail)[:300]})

img = {k: open(v, "rb").read() for k, v in (("chest", CHEST), ("lantern", LANTERN))}
digest = {hashlib.sha1(b).hexdigest(): k for k, b in img.items()}
SEEN = []

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        url = body["messages"][-1]["content"][1]["image_url"]["url"]
        which = digest.get(hashlib.sha1(base64.b64decode(url.split(",", 1)[1])).hexdigest(), "?")
        SEEN.append(which)
        reply = ('{"looks_like": false, "wrong": ["the lid hangs under the box"]}' if which == "chest"
                 else '{"looks_like": true, "wrong": []}')
        b = json.dumps({"choices": [{"message": {"role": "assistant", "content": reply}}]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

srv = ThreadingHTTPServer(("127.0.0.1", 18079), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
A.prefs().server, A.prefs().backend = "http://127.0.0.1:18079/v1", "LOCAL"
A.STATE["model"] = "fake-vision"
A.on_main = lambda fn, *a, timeout=None, **k: fn(*a, **k)

def shooter(seq):
    def shoot(turn=0):
        b = img[seq[0] if turn == 0 else seq[1]]
        return "data:image/jpeg;base64," + base64.b64encode(b).decode(), b
    return shoot

for name, seq in (("chest", ("chest", "chest")), ("lantern", ("lantern", "lantern")), ("disagree", ("chest", "lantern"))):
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    A.STATE["look_dir"] = d
    A.LOOK_SHOOT = shooter(seq)
    A.LOG.clear()
    run = {}
    SEEN.clear()
    v = A.look_verdict(f"Make a {name} for my three.js game", run)
    files = sorted(os.listdir(d))
    R[name] = {"verdict": {k: v[k] for k in ("looks_like", "wrong", "disagreement")}, "seen": SEEN[:], "files": files,
               "disagreements": run.get("look_disagreements")}
    saved_ok = all(open(os.path.join(d, f"look_{i}.jpg"), "rb").read() == img[seq[0] if i == 1 else seq[1]]
                   and json.load(open(os.path.join(d, f"look_{i}.json")))["looks_like"] == (seq[0 if i == 1 else 1] == "lantern")
                   for i in range(1, len(SEEN) + 1))
    if name == "chest":
        check("chest: two looks, both fail, counted with reasons", v["looks_like"] is False and len(SEEN) == 2
              and v["wrong"] == ["the lid hangs under the box"] and not v["disagreement"], R[name])
    if name == "lantern":
        check("lantern: one look, passes", v["looks_like"] is True and len(SEEN) == 1, R[name])
    if name == "disagree":
        check("disagreement: first fails, second passes, not counted and logged",
              v["looks_like"] is True and v["disagreement"] and len(SEEN) == 2 and run.get("look_disagreements")
              and any("not counted" in t for k, t, _ in A.LOG), (R[name], A.LOG[-1:]))
    check(f"{name}: each look saved as look_<n>.jpg + .json (exact image, its reply)",
          files == sorted(f"look_{i}.{e}" for i in range(1, len(SEEN) + 1) for e in ("jpg", "json")) and saved_ok, files)

# the finish check sends the second look's reasons back to the model only when both looks fail
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A2  # same module object
A2.t_run_python("""import bpy
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))
c = bpy.context.active_object; c.name = "Box"; bpy.ops.object.transform_apply(location=True)
r = bpy.data.objects.new("BoxRoot", None); bpy.context.collection.objects.link(r); c.parent = r
m = bpy.data.materials.new("Wood"); c.data.materials.append(m)
print("box")""")
A.prefs().server, A.prefs().backend = "http://127.0.0.1:18079/v1", "LOCAL"
A.prefs().asset_folder = os.path.join(OUT, "glb")
for name, seq, want in (("finish_chest", ("chest", "chest"), True), ("finish_disagree", ("chest", "lantern"), False)):
    A.STATE["look_dir"] = os.path.join(OUT, name); os.makedirs(A.STATE["look_dir"], exist_ok=True)
    A.STATE["requests"] = ["Make a box for my three.js game"]
    A.LOOK_SHOOT = shooter(seq)
    msgs, run = [], {}
    again = A.game_asset_finish(msgs, run)
    sent = msgs[-1]["content"] if msgs else ""
    check(f"{name}: {'reasons go back to the model' if want else 'nothing sent back'}",
          again is want and (("the lid hangs under the box" in sent) if want else not msgs), (again, sent[:200]))

ok = sum(c["ok"] for c in R["checks"])
R["summary"] = f"LOOK_OFFLINE {'PASS' if ok == len(R['checks']) else 'FAIL'} {ok}/{len(R['checks'])}"
json.dump(R, open(os.path.join(OUT, "look_offline.json"), "w"), indent=1)
print(R["summary"])
for c in R["checks"]:
    if not c["ok"]:
        print("  FAIL", c["name"], c["detail"])
srv.shutdown()
