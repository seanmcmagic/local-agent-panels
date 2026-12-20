"""Scripted feature demo of the MCP chat column, recorded from inside Blender (no mouse, no screen grab).

blender.exe --factory-startup --window-geometry 0 0 1920 1080 --no-window-focus --python record_demo.py -- <frames_dir>
Blender saves its own window as PNG frames (exact pixels, even if other windows cover it) plus frames.txt for
ffmpeg's concat demuxer with each frame's real duration. A ring marks where the script "clicks".
Steps: the empty column; an example card click; typing; Enter; live tool cards and reply; a long task stopped
with Stop; scrolling back and forth.
"""
import math
import os
import sys
import time

import addon_utils
import bpy
import gpu
from gpu_extras.batch import batch_for_shader

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, "demo_frames")
os.makedirs(OUT, exist_ok=True)

bpy.context.preferences.view.show_splash = False
bpy.context.preferences.view.ui_scale = float(os.environ.get("MCP_SHOT_UI_SCALE", "0.75"))
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A  # noqa: E402

FRAMES = []          # (path, t)
FX = {"click": None}  # (x, y, t) in chat-region coordinates


def fx_draw():
    if not M.is_chat_space(bpy.context.space_data) or not FX["click"]:
        return
    x, y, t0 = FX["click"]
    age = time.time() - t0
    if age > 0.6:
        return
    s = bpy.context.preferences.system.ui_scale
    r = (10 + 30 * age) * s
    pts = []
    for i in range(33):
        a = 2 * math.pi * i / 32
        pts.append((x + r * math.cos(a), y + r * math.sin(a)))
    sh = gpu.shader.from_builtin("POLYLINE_UNIFORM_COLOR")
    b = batch_for_shader(sh, "LINE_STRIP", {"pos": pts})
    gpu.state.blend_set("ALPHA")
    sh.bind()
    sh.uniform_float("viewportSize", gpu.state.viewport_get()[2:])
    sh.uniform_float("lineWidth", 3 * s)
    sh.uniform_float("color", (0.53, 0.71, 0.95, 1.0 - age / 0.6))
    b.draw(sh)


HANDLE = bpy.types.SpaceTextEditor.draw_handler_add(fx_draw, (), "WINDOW", "POST_PIXEL")


def grab():
    win = bpy.context.window_manager.windows[0]
    for a in win.screen.areas:
        a.tag_redraw()
    path = os.path.join(OUT, f"f{len(FRAMES):05d}.png")
    with bpy.context.temp_override(window=win, screen=win.screen, area=win.screen.areas[0]):
        bpy.ops.screen.screenshot(filepath=path)
    FRAMES.append((path, time.time()))


def click_hit(action, which=0):
    hits = [h for h in M.UI["hits"] if h[4] == action]
    if not hits:
        return False
    x0, y0, x1, y1, _, _ = hits[which]
    x, y = (x0 + x1) / 2, (y0 + y1) / 2
    FX["click"] = (x, y, time.time())
    M.click(x, y)
    return True


def finish():
    with open(os.path.join(OUT, "frames.txt"), "w", encoding="utf-8") as f:
        for i, (p, t) in enumerate(FRAMES):
            nxt = FRAMES[i + 1][1] if i + 1 < len(FRAMES) else t + 1.5
            f.write(f"file '{os.path.basename(p)}'\nduration {max(0.04, nxt - t):.3f}\n")
        f.write(f"file '{os.path.basename(FRAMES[-1][0])}'\n")
    bpy.types.SpaceTextEditor.draw_handler_remove(HANDLE, "WINDOW")
    bpy.ops.wm.quit_blender()


PROMPT1 = "Add a red sphere next to the cube, then tell me in one sentence what you did."
PROMPT2 = ("Build a small village: ten simple houses with roofs in a ring around the cube, "
           "a path between them, and some trees. Then look and describe it.")


def script():
    """Generator: each yield is the seconds to wait before the next frame."""
    for _ in range(14):              # 1. the empty, full-height column
        yield 0.12
    click_hit("fill", 0)             # 2. an example card fills the composer
    for _ in range(12):
        yield 0.12
    M.set_draft("")
    for i in range(0, len(PROMPT1) + 1, 3):   # 3. typing
        M.set_draft(PROMPT1[:i])
        yield 0.06
    M.set_draft(PROMPT1)
    for _ in range(5):
        yield 0.12
    M.do_action("send", None)        # 4. Enter
    t0 = time.time()
    while A.STATE["busy"] and time.time() - t0 < 90:
        yield 0.15
    for _ in range(16):
        yield 0.12
    for i in range(0, len(PROMPT2) + 1, 4):   # 5. a long task, then Stop
        M.set_draft(PROMPT2[:i])
        yield 0.05
    M.set_draft(PROMPT2)
    yield 0.12
    M.do_action("send", None)
    for _ in range(14):
        yield 0.15
    click_hit("stop")
    t0 = time.time()
    while A.STATE["busy"] and time.time() - t0 < 120:
        yield 0.15
    for _ in range(10):
        yield 0.12
    for p in ("Read Blender's log and tell me about any errors or warnings.",   # 6. enough chat to scroll
              "Without using tools, list ten short ideas to improve this scene, one per line."):
        if M.UI["max_scroll"] > 0:
            break
        A.send(p)
        t0 = time.time()
        while A.STATE["busy"] and time.time() - t0 < 60:
            yield 0.15
        for _ in range(8):
            yield 0.12
    steps = 14
    top = M.UI["max_scroll"]
    for i in range(steps + 1):
        M.UI["scroll"] = top * i / steps
        yield 0.08
    for _ in range(8):
        yield 0.12
    for i in range(steps, -1, -1):
        M.UI["scroll"] = top * i / steps
        yield 0.08
    for _ in range(14):
        yield 0.12


GEN = script()


def tick():
    try:
        grab()
        return next(GEN)
    except StopIteration:
        finish()
        return None
    except Exception:
        import traceback
        with open(os.path.join(OUT, "error.txt"), "w") as f:
            f.write(traceback.format_exc())
        finish()
        return None


bpy.app.timers.register(tick, first_interval=2.5)
