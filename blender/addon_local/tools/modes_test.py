"""Headless test of build modes (modes.py) and the game-asset checks, with a scripted fake model. No GPU.
blender.exe -b --factory-startup --python modes_test.py -- <out.json> [addon_parent_dir]
Exit code 1 when any check fails.
"""
import json
import os
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import glob
import bpy

# keep test exports out of the real Documents folder: "~" points at a scratch folder for this process
FAKE_HOME = os.path.join(tempfile.gettempdir(), "mcp_modes_test_home")
os.environ["USERPROFILE"] = os.environ["HOME"] = FAKE_HOME

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "modes_test.json"
sys.path.insert(0, argv[1] if len(argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

R, FAIL = {}, []


def check(name, ok, detail=""):
    R[name] = {"ok": bool(ok), "detail": detail}
    if not ok:
        FAIL.append(f"{name}: {detail}")


try:
    from mcp_panel_local import modes as M
except Exception as e:
    M = None
    check("modes_module", False, repr(e))

GOOD = """import bpy
bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.4, depth=1.0, location=(0, 0, 0.5))
body = bpy.context.active_object; body.name = "Barrel"
bpy.ops.mesh.primitive_torus_add(major_radius=0.42, minor_radius=0.03, location=(0, 0, 0.8))
ring = bpy.context.active_object; ring.name = "Hoop"
mat = bpy.data.materials.new("Wood"); mat.use_nodes = True
b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Base Color"].default_value = (0.4, 0.25, 0.1, 1)
body.data.materials.append(mat); ring.data.materials.append(mat)
root = bpy.data.objects.new("BarrelRoot", None); bpy.context.collection.objects.link(root)
for o in (body, ring):
    o.parent = root
print("built")
"""
BAD = """import bpy
bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=1, location=(3, 0, 2))
s = bpy.context.active_object; s.name = "Blob"; s.scale = (1, 1, 1.5)
bpy.ops.mesh.primitive_cube_add(location=(-3, 0, 0)); c = bpy.context.active_object; c.name = "Crate"
mat = bpy.data.materials.new("Noisy"); mat.use_nodes = True
nt = mat.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
nz = nt.nodes.new("ShaderNodeTexNoise"); nt.links.new(nz.outputs["Color"], b.inputs["Base Color"])
s.data.materials.append(mat)
em = bpy.data.materials.new("Glow"); em.use_nodes = True
out = next(n for n in em.node_tree.nodes if n.type == "OUTPUT_MATERIAL")
e = em.node_tree.nodes.new("ShaderNodeEmission"); em.node_tree.links.new(e.outputs[0], out.inputs["Surface"])
c.data.materials.append(em)
print("built bad")
"""

if M:
    # 1. the guess
    for text, want in (("Make a low-poly barrel for my three.js game", ("game_asset", True)),
                       ("export a glb of a sword", ("game_asset", True)),
                       ("make a wooden crate", ("game_asset", False)),
                       ("make an island with a lighthouse at sunset", ("environment", False))):
        got = M.guess(text)
        check(f"guess: {text}", got == want, f"got {got}, want {want}")

    # 2. a clean asset passes the finish check, export + re-import leave no trace
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    for old in glob.glob(os.path.join(tempfile.gettempdir(), "BarrelRoot*.glb")):  # earlier runs' exports
        os.remove(old)
    A.t_run_python(GOOD)
    scenes, objs = len(bpy.data.scenes), len(bpy.data.objects)
    probs, rep = M.finish_check(tempfile.gettempdir())
    check("good asset: no problems", probs == [], probs)
    check("good asset: GLB written", os.path.exists(rep.get("glb", "")) and rep.get("glb_bytes", 0) > 1000, rep)
    ri = rep.get("reimport", {})
    check("good asset: re-import matches", ri.get("meshes") == 2 and ri.get("triangles") == rep.get("triangles")
          and ri.get("materials") == 1, ri)
    check("good asset: no leftovers", (len(bpy.data.scenes), len(bpy.data.objects)) == (scenes, objs),
          f"scenes {len(bpy.data.scenes)} vs {scenes}, objects {len(bpy.data.objects)} vs {objs}")
    R["good_report"] = rep
    first = rep.get("glb", "")
    own = {first}
    _, rep_own = M.finish_check(tempfile.gettempdir(), own)
    _, rep_new = M.finish_check(tempfile.gettempdir(), set())
    check("export: replaces its own file, never another chat's", rep_own.get("glb") == first
          and rep_new.get("glb", "").endswith("_2.glb") and os.path.exists(first), (rep_own.get("glb"), rep_new.get("glb")))
    for p in (rep_new.get("glb"),):
        if p and os.path.exists(p):
            os.remove(p)

    # 3. a bad asset: every problem named
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    A.t_run_python(BAD)
    probs, rep = M.finish_check(tempfile.gettempdir())
    text = " | ".join(probs)
    for key, word in (("budget", "budget"), ("procedural", "procedural"), ("non-principled", "not a Principled"),
                      ("unapplied", "not applied"), ("roots", "separate root"), ("origin", "origin")):
        check(f"bad asset: {key}", word in text, text[:400])
    R["bad_problems"] = probs
    A.STATE.pop("ga_seen", None)
    n1 = M.running_notes(A.STATE)
    n2 = M.running_notes(A.STATE)
    check("running notes: reported once", len(n1) >= 3 and n2 == [], f"{len(n1)} then {len(n2)}")

    # 3b. a polished asset (bevel + weighted normals + wired vertex colours) passes, and both export as they look
    POLISHED = GOOD.replace('print("built")', """
bev = body.modifiers.new("Bevel", "BEVEL"); bev.limit_method = "ANGLE"; bev.width = 0.01; bev.segments = 2
body.modifiers.new("WN", "WEIGHTED_NORMAL"); body.data.shade_smooth()
nt = mat.node_tree
attr = nt.nodes.new("ShaderNodeVertexColor"); attr.layer_name = "Col"
mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
mix.inputs["Factor"].default_value = 1.0; mix.inputs["A"].default_value = (0.4, 0.25, 0.1, 1)
nt.links.new(attr.outputs["Color"], mix.inputs["B"]); nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])
for o in (body, ring):
    col = o.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for c in col.data:
        c.color = (0.9, 0.85, 0.8, 1)
print("built polished")
""")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    A.t_run_python(POLISHED)
    probs, rep = M.finish_check(tempfile.gettempdir())
    ri = rep.get("reimport", {})
    check("polished asset: no problems (bevel, Mix and Color Attribute nodes allowed)", probs == [], probs)
    check("polished asset: bevel exported (triangles match, more than plain)",
          ri.get("triangles") == rep.get("triangles") > R["good_report"]["triangles"], (ri, rep.get("triangles")))
    check("polished asset: vertex colours survive the GLB", rep.get("colour_meshes") == 2 and ri.get("colour_meshes") == 2,
          (rep.get("colour_meshes"), ri.get("colour_meshes")))

    # 3c. look tips: three plain parts with one flat material get the bevel and colour tips, once
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    A.t_run_python("""import bpy
m = bpy.data.materials.new("Flat"); m.use_nodes = True
for i in range(3):
    bpy.ops.mesh.primitive_cube_add(size=0.5, location=(i, 0, 0.25)); bpy.context.active_object.data.materials.append(m)
print("three plain parts")""")
    A.STATE.pop("ga_seen", None)
    t1 = " ".join(M.running_notes(A.STATE))
    t2 = M.running_notes(A.STATE)
    check("look tips: bevel and colour, once", "Bevel" in t1 and "colour attribute" in t1 and t2 == [], (t1[:200], t2))

    # 3d. colour spread and gap tips: flat-tinted planks get the spread tip; a short lid plank gets the gap tip,
    # evenly spaced planks of the same size do not
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    A.t_run_python("""import bpy
m = bpy.data.materials.new("Wood")
for i in range(4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, i * 0.22, 0.05)); p = bpy.context.active_object
    p.scale = (1, 0.2, 0.1); bpy.ops.object.transform_apply(scale=True); p.data.materials.append(m)
    c = p.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for d in c.data: d.color = (0.9 + 0.01 * i, 0.9, 0.9, 1)
print("planks")""")
    A.STATE.pop("ga_seen", None)
    t = " ".join(M.running_notes(A.STATE))
    check("look tips: flat tint spread named, spaced planks not called gaps", "differ by only" in t and "gaps" not in t, t[:300])
    A.t_run_python("""import bpy
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.5 + 0.05 + 0.015, 0.33, 0.05)); r = bpy.context.active_object
r.name = "Rail"; r.scale = (0.1, 1, 0.1); bpy.ops.object.transform_apply(scale=True)
print("rail")""")
    t = " ".join(M.running_notes(A.STATE))
    check("look tips: a part short of its rail is named as a gap", "gaps" in t and "Rail" in t, t[:300])

    # 3e. shape check: an upside-down lid, a part below the feet and fins are named; a plain chest passes
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mcp_panel_local", default_set=True)
    A.t_run_python("""import bpy
def box(name, loc, size):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.active_object
    o.name = name; o.scale = size; bpy.ops.object.transform_apply(scale=True)
box("Chest_Body", (0, 0, 0.35), (0.6, 0.4, 0.3))
box("Chest_Lid", (0, 0, 0.55), (0.6, 0.4, 0.1))
for i, x in enumerate((-0.25, 0.25)):
    box(f"Foot_{i}", (x, 0, 0.1), (0.05, 0.05, 0.2))
print("chest")""")
    ms = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    check("shape check: a sound chest passes", M.shape_problems(ms) == [], M.shape_problems(ms))
    R["broken_out"] = A.t_run_python("""import bpy
lid = bpy.data.objects["Chest_Lid"]; lid.location.z = -0.62      # under the box, below the feet (transform_apply moved its origin to 0)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.75)); f = bpy.context.active_object
f.name = "Band_Top"; f.scale = (0.02, 0.4, 0.2); bpy.ops.object.transform_apply(scale=True)
print("broken")""")
    t = " ".join(M.shape_problems([o for o in bpy.context.scene.objects if o.type == "MESH"]))
    check("shape check: upside-down lid, below the feet, fins", "lower half" in t and "below the feet" in t
          and "fins" in t, t[:400])
    ok, wrong = M.parse_look('<think>hm</think>Sure: {"looks_like": false, "wrong": ["the lid is under the box"]}')
    ok2, _ = M.parse_look('```json\n{"looks_like": true, "wrong": []}\n```')
    check("look check: replies parsed", ok is False and wrong == ["the lid is under the box"] and ok2 is True
          and M.parse_look("no idea")[0] is None, (ok, wrong, ok2))

# 4. the card and the whole loop with a scripted model
SC = {"n": 0, "bodies": []}


def call(name, args, cid):
    return {"role": "assistant", "content": "", "tool_calls": [
        {"id": cid, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def reply(body):
    SC["n"] += 1
    n = SC["n"]
    SC["bodies"].append({"n": n, "system": body["messages"][0]["content"][-2000:],
                         "last": str(body["messages"][-1].get("content"))[:400]})
    small = {"prompt_tokens": 200, "completion_tokens": 20}
    if n == 1:   # builds the barrel but leaves the root's scale unapplied
        return {"choices": [{"message": call("run_python", {"code": GOOD + "root.scale = (1.0, 1.0, 1.2)\n"}, "c1")}],
                "usage": small}
    if n == 2:
        return {"choices": [{"message": {"role": "assistant", "content": "Done."}}], "usage": small}
    if n == 3:   # fixes it after the panel's check
        fix = ("import bpy\nr = bpy.data.objects['BarrelRoot']\nr.scale = (1, 1, 1)\n"
               "for o in r.children:\n    o.scale = (1, 1, 1)\nprint('fixed')")
        return {"choices": [{"message": call("run_python", {"code": fix}, "c3")}], "usage": small}
    return {"choices": [{"message": {"role": "assistant", "content": "Fixed and finished."}}], "usage": small}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        b = json.dumps({"data": [{"id": "fake-model", "context_length": 32000}]}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_POST(self):
        b = json.dumps(reply(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


if M:
    srv = ThreadingHTTPServer(("127.0.0.1", 18078), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    p = A.prefs()
    p.server, p.backend, p.default_mode = "http://127.0.0.1:18078/v1", "LOCAL", "ask"
    A.STATE.update(model="fake-model", n_ctx=32000)
    bpy.ops.wm.read_factory_settings(use_empty=False)     # the startup cube, light and camera
    addon_utils.enable("mcp_panel_local", default_set=True)
    p = A.prefs()
    p.server, p.backend, p.default_mode = "http://127.0.0.1:18078/v1", "LOCAL", "ask"
    A.new_chat()
    M.CARD_WAIT = 1.0
    check("scene kind: default", M.scene_kind() == "default", M.scene_kind())
    started = A.send("Make a wooden crate")
    check("card: shown, no run yet", started and A.STATE["mode_card"] and not A.STATE["busy"]
          and any(k == "modecard" for k, _, _ in A.LOG), A.STATE["mode_card"])
    A.STATE["mode_card"]["scene"] = "empty"   # as if the user ticked "Start from an empty scene"
    A.STATE["mode_card"]["deadline"] = time.time() + 1.0
    t0 = time.time()
    while (A.STATE["mode_card"] or A.STATE["busy"]) and time.time() - t0 < 60:
        A.pump()
        time.sleep(0.01)
    run = A.STATE["runs"][-1] if A.STATE["runs"] else {}
    check("card: timer started the pick", A.STATE["mode"] == "game_asset" and run, A.STATE["mode"])
    check("card: empty scene used", "Cube" not in bpy.data.objects, [o.name for o in bpy.context.scene.objects])
    check("mode rules in the system prompt", SC["bodies"] and "MODE: game asset" in SC["bodies"][0]["system"])
    gac = run.get("ga_checks", [])
    check("finish check: caught the unapplied scale, then passed",
          len(gac) == 2 and any("not applied" in x for x in gac[0]["problems"]) and gac[1]["problems"] == [],
          [g["problems"] for g in gac])
    check("look check: no viewport (background run) never blocks the finish",
          bool(gac) and "error" in gac[-1]["report"].get("look", {}) and gac[-1]["problems"] == [],
          gac[-1]["report"].get("look") if gac else None)
    check("finish check: model got the problems", any("Game-asset check" in b["last"] for b in SC["bodies"]))
    check("run finished ok", run.get("ok") is True, run.get("ok"))
    want = os.path.join(FAKE_HOME, "Documents", "Blender Game Assets")
    glb = gac[-1]["report"].get("glb", "") if gac else ""
    check("export: Documents/Blender Game Assets, not temp", os.path.dirname(glb) == want and os.path.exists(glb), glb)
    check("export: file card with Open folder", any(k == "file" and b == glb for k, b, _ in A.LOG), glb)
    R["log"] = [list(x) for x in A.LOG]

    # 5. named outright: no card; "Always use" sets the default
    A.new_chat()
    A.send("Make a barrel GLB for three.js")
    check("named: no card", A.STATE["mode_card"] is None and A.STATE["mode"] == "game_asset")
    t0 = time.time()
    while A.STATE["busy"] and time.time() - t0 < 60:
        A.pump()
        time.sleep(0.01)
    A.new_chat()
    A.send("make a small tree")
    A.confirm_mode(always=True)
    check("always use: saved as default", A.prefs().default_mode == "game_asset", A.prefs().default_mode)
    t0 = time.time()
    while A.STATE["busy"] and time.time() - t0 < 60:
        A.pump()
        time.sleep(0.01)
    A.prefs().default_mode = "ask"
    srv.shutdown()

R["failures"] = FAIL
R["passed"] = sum(1 for v in R.values() if isinstance(v, dict) and v.get("ok") is True)
R["total"] = sum(1 for v in R.values() if isinstance(v, dict) and "ok" in v)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1, default=str)
print("MODES_TEST", "PASS" if not FAIL else "FAIL", f"{R['passed']}/{R['total']}")
for x in FAIL:
    print("  FAIL", x[:300])
sys.exit(1 if FAIL else 0)
