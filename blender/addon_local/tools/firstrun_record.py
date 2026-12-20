"""Record the first-run "Connect a model" walkthrough of the Blender panel with no window and no model.

blender.exe -b --factory-startup --python firstrun_record.py -- <out_dir>

Blender runs in background mode (nothing opens on screen). gpu.init() gives it a GPU context, and the panel's own
draw code (_draw, the same function that paints the chat column inside Blender) draws into an off-screen buffer
each frame, so the chat column in the video is the panel's real pixels. The right half is Blender's Workbench
render of the scene from a camera, re-rendered after every tool step: a stand-in for the 3D viewport, which needs a
window. The demo's look tool uses that render too, for the same reason.

Timeline: the setup screen (nothing answers) -> scrolls through it -> "Try it without a model" runs the scripted
demo -> New chat brings the setup back -> a stand-in server starts (it answers like LM Studio, with the scripted
model under another name) -> "Check again" connects. Writes firstrun_blender.mp4 (ffmpeg), setup.png, demo.png,
connected.png, and checks.json.
"""
import base64
import json
import os
import shutil
import subprocess
import sys
import time

import addon_utils
import bpy
import gpu
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "firstrun_rec")
FR = os.path.join(OUT, "frames")
shutil.rmtree(FR, ignore_errors=True)
os.makedirs(FR, exist_ok=True)
os.environ["MCP_DETECT"] = "http://127.0.0.1:9/v1"
CW, CH, RW = 400, 900, 900          # chat column, frame height, render width
gpu.init()
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

LATER = []
A.on_main_later = LATER.append
M.load_textures()
p = A.prefs()
p.server = "http://127.0.0.1:9/v1"      # before backend: its update callback checks the server at once
p.backend, p.default_mode = "LOCAL", "scene"
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

# ------------------------------------------------------------------ render side ----
sc = bpy.context.scene
cam = bpy.data.objects.new("rec_cam", bpy.data.cameras.new("rec_cam"))
sc.collection.objects.link(cam)
cam.location = (3.4, -3.6, 2.3)
cam.rotation_euler = (Vector((0, 0, 0.6)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = cam
try:
    sc.render.engine = "BLENDER_WORKBENCH"
except TypeError:
    pass
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "MATERIAL"
sc.display.shading.show_shadows = True
world = bpy.data.worlds.new("rec_world")
world.color = (0.035, 0.035, 0.04)
sc.world = world
sc.display.shading.background_type = "WORLD"
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RW, CH, 100
sc.render.image_settings.file_format = "PNG"
RENDER = {"n": 0, "sig": None, "path": None}


def scene_sig():
    return tuple(sorted(o.name for o in bpy.data.objects if o.name.startswith("demo_")))


def render_now(force=False):
    sig = scene_sig()
    if sig == RENDER["sig"] and not force and RENDER["path"]:
        return RENDER["path"]
    for m in bpy.data.materials:          # Workbench shows the viewport colour: copy it from the node colour
        bsdf = m.use_nodes and next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            m.diffuse_color = bsdf.inputs["Base Color"].default_value[:]
    RENDER["n"] += 1
    path = os.path.join(FR, f"render_{RENDER['n']:03d}.png")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    RENDER.update(sig=sig, path=path)
    return path


def look_stand_in(max_size=768):
    """The look tool's stand-in in background mode: the camera's Workbench render, as the model would get it."""
    with open(render_now(force=True), "rb") as f:
        return "data:image/png;base64," + base64.b64encode(f.read()).decode()


A.t_look = look_stand_in


# -------------------------------------------------------------------- chat side ----
class Region:
    width, height = CW, CH


class Prefs:
    class system:          # the column is drawn at 1.0 scale whatever this PC's Blender uses
        ui_scale = 1.0


class Ctx:
    region = Region()
    preferences = Prefs


OFF = gpu.types.GPUOffScreen(CW, CH)
PROJ = Matrix(((2 / CW, 0, 0, -1), (0, 2 / CH, 0, -1), (0, 0, 1, 0), (0, 0, 0, 1)))
FRAMES = []           # (chat_png, render_png, t)
CURSOR = {"at": None}


def chat_frame():
    with OFF.bind():
        fb = gpu.state.active_framebuffer_get()
        fb.clear(color=(0, 0, 0, 1))
        with gpu.matrix.push_pop(), gpu.matrix.push_pop_projection():
            gpu.matrix.load_identity()
            gpu.matrix.load_projection_matrix(PROJ)
            M._draw(Ctx())
            if CURSOR["at"] and time.time() - CURSOR["at"][2] < 1.4:
                x, y, t0 = CURSOR["at"]
                k = max(0.0, 1 - (time.time() - t0) / 0.8)
                gpu.state.blend_set("ALPHA")
                M.card(x - 11, y - 11, x + 11, y + 11, 11, (0.22, 0.52, 0.93, 0.55 * k + 0.25), (1, 1, 1, 0.9), 2)
                gpu.state.blend_set("NONE")
        buf = fb.read_color(0, 0, CW, CH, 4, 0, "UBYTE")
    buf.dimensions = CW * CH * 4
    px = np.asarray(buf, dtype=np.float32) / 255.0
    img = bpy.data.images.new("rec_chat", CW, CH, alpha=False)
    path = os.path.join(FR, f"chat_{len(FRAMES):05d}.png")
    try:
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
    finally:
        bpy.data.images.remove(img)
    return path


def tick(secs, every=0.12):
    """Run the panel for `secs` of real time, keeping a frame about every `every` seconds."""
    t_end = time.time() + secs
    while True:
        A.pump()
        while LATER:
            LATER.pop(0)()
        FRAMES.append((chat_frame(), render_now(), time.time()))
        if time.time() >= t_end:
            break
        time.sleep(every)


def until(cond, limit=60):
    t0 = time.time()
    while not cond() and time.time() - t0 < limit:
        tick(0)
    return cond()


def click(action):
    tick(0)
    hit = next((h for h in M.UI["hits"] if h[4] == action), None)
    while not hit and M.UI["scroll"] > 0:       # scroll the button into view, like a user would
        M.UI["scroll"] = max(0.0, M.UI["scroll"] - 50)
        tick(0.1)
        hit = next((h for h in M.UI["hits"] if h[4] == action), None)
    if not hit:
        raise RuntimeError("no button for " + action)
    x0, y0, x1, y1 = hit[:4]
    CURSOR["at"] = ((x0 + x1) / 2, (y0 + y1) / 2, time.time())
    tick(0.7)
    M.do_action(action, hit[5])
    tick(0.4)


def still(name):
    """The current frame, chat column and render side by side, as a PNG for the docs."""
    c, r, _t = FRAMES[-1]
    subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-y", "-loglevel", "error", "-i", c, "-i", r,
                    "-filter_complex", "hstack=inputs=2", os.path.join(OUT, name)])


CHECKS = []


def check(name, ok, detail=""):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)[:200]})
    print(("PASS " if ok else "FAIL ") + name, detail)


# ---------------------------------------------------------------- the take ----
A.STATE.update(model="", n_ctx=0, online=None)
A.check_online()
check("setup screen", until(lambda: A.STATE["setup"] and not A.STATE["detecting"], 20))
tick(3.5)
still("setup.png")
for _ in range(14):                    # scroll down through the model rows, then back up
    M.UI["scroll"] = max(0.0, M.UI["scroll"] - 45)
    tick(0.12)
tick(2.0)
M.UI["scroll"] = M.UI["max_scroll"]
tick(1.0)
click("fr_demo")
check("demo finished", until(lambda: not A.STATE["busy"], 90))
tick(3.5)
still("demo.png")
check("demo objects", len(scene_sig()) >= 8, scene_sig())
click("new")
check("setup again", until(lambda: A.STATE["setup"] and A.STATE["online"] is False, 20))
for o in [o for o in bpy.data.objects if o.name.startswith("demo_")]:
    bpy.data.objects.remove(o)
tick(2.0)
stand = core.first_run.DemoServer("python_bpy", port=1234)     # LM Studio's port, with the scripted model
stand.model_id = "standin"
os.environ["MCP_DETECT"] = stand.start()
click("fr_check")
check("connected", until(lambda: A.STATE["online"] is True and not A.STATE["setup"], 20), A.STATE["found"])
tick(3.5)
still("connected.png")
stand.stop()

# ------------------------------------------------------------- assemble ----
renders = sorted({f[1] for f in FRAMES})
lines_c, lines_r = [], []
for i, (c, r, t) in enumerate(FRAMES):
    d = max(0.02, (FRAMES[i + 1][2] - t) if i + 1 < len(FRAMES) else 1.0)
    lines_c += [f"file '{c.replace(os.sep, '/')}'", f"duration {d:.3f}"]
    lines_r += [f"file '{r.replace(os.sep, '/')}'", f"duration {d:.3f}"]
lines_c.append(lines_c[-2])
lines_r.append(lines_r[-2])
for name, lines in (("chat.txt", lines_c), ("render.txt", lines_r)):
    with open(os.path.join(FR, name), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
ff = os.environ.get("FFMPEG", "ffmpeg")
mp4 = os.path.join(OUT, "firstrun_blender.mp4")
r = subprocess.run([ff, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", os.path.join(FR, "chat.txt"),
                    "-f", "concat", "-safe", "0", "-i", os.path.join(FR, "render.txt"),
                    "-filter_complex", "[0:v][1:v]hstack=inputs=2,fps=24,scale=1040:-2:flags=lanczos,format=yuv420p",
                    "-c:v", "libx264", "-crf", "28", "-preset", "slow", "-movflags", "+faststart", mp4],
                   capture_output=True, text=True)
check("video written", r.returncode == 0 and os.path.exists(mp4), r.stderr[-300:])
with open(os.path.join(OUT, "checks.json"), "w", encoding="utf-8") as f:
    json.dump({"checks": CHECKS, "frames": len(FRAMES), "renders": len(renders),
               "seconds": round(FRAMES[-1][2] - FRAMES[0][2], 1)}, f, indent=1)
if all(c["ok"] for c in CHECKS):
    shutil.rmtree(FR, ignore_errors=True)
print(json.dumps({"ok": all(c["ok"] for c in CHECKS), "out": OUT, "frames": len(FRAMES)}))
sys.stdout.flush()
os._exit(0 if all(c["ok"] for c in CHECKS) else 1)
