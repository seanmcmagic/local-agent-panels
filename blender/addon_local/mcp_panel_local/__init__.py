bl_info = {
    "name": "Blender Local MCP Panel",
    "author": "Sean + Claude",
    "version": (0, 3, 0),
    "blender": (5, 0, 0),
    "location": "A full-height chat column on the left of the window (View > MCP Chat to reopen)",
    "description": "A ComfyUI-MCP-panel-style agent inside Blender, driven by a local model "
                   "(Strata / llama.cpp, OpenAI-compatible tool calls). Nothing leaves the PC.",
    "category": "Interface",
}

# Look: panel-look-spec_2026-12-18.md (shared with the Unity and Unreal panels, copied from the ComfyUI MCP panel).
#
# How it is built (Blender has no add-on editor types, and its widgets can't take custom colours):
# - The column is a Text Editor area split off the left of the window and joined top to bottom, so it runs from
#   under the top bar to the status bar, like the ComfyUI panel. Its header, footer and sidebar are hidden.
# - Everything in it is drawn by this add-on with gpu + blf (a POST_PIXEL handler on the Text Editor's main
#   region), in the spec's colours. The handler only draws in the editor that shows the ".mcp_chat" text.
# - The message box IS that text: typing, paste, undo and arrow keys are Blender's own text editing underneath.
#   Enter sends, Shift+Enter adds a line. Clicks and the mouse wheel go to this add-on (a keymap in "Text").
# - Keys go to the area under the mouse in Blender, so the mouse has to be over the column to type.

import os
import time

import blf
import bpy
import gpu
from bpy.app.handlers import persistent
from bpy.props import BoolProperty, CollectionProperty, EnumProperty, StringProperty
from bpy.types import AddonPreferences, Operator, Panel
from gpu_extras.batch import batch_for_shader

from . import agent
from . import agent_core as core
from .agent import LOG, STATE

TEXT_NAME = ".mcp_chat"
ICON_DIR = os.path.join(os.path.dirname(__file__), "icons")
COL_W = 380               # column width in logical px (ComfyUI's panel is about this wide)

# panel-look-spec palette
def _c(h, a=1.0):
    return (int(h[1:3], 16) / 255, int(h[3:5], 16) / 255, int(h[5:7], 16) / 255, a)


BG, SURF, HOVER, LINE = _c("#18181b"), _c("#232326"), _c("#2c2c2f"), _c("#38383a")
BORDER, FOCUS, TEXT, TEXT2 = _c("#52525b"), _c("#3985ee"), _c("#fafafa"), _c("#e4e4e7")
MUTED, ACCENT, SEND, STOP = _c("#b4b4b5"), _c("#86b4f3"), _c("#2563d9"), _c("#dc3c3c")
TINT, OK, ERR, ERRBG = _c("#1c2636"), _c("#65c5a2"), _c("#f58181"), _c("#2c1f21")
WARN = _c("#f7be6c")

QUICK = [
    ("list", "Scene: what's in this scene", "What's in this scene? Keep it short."),
    ("eye", "Look: describe the viewport", "Look at the viewport and describe it in two sentences."),
    ("info-circle", "Log: check for errors", "Read Blender's log and tell me about any errors or warnings."),
]
EXAMPLES = [
    ("sun", "Light it with three-point lighting",
     "Light this scene with a three-point setup: key, fill and rim area lights aimed at the main object."),
    ("palette", "Clay material on every mesh", "Give every mesh one plain light-grey clay material."),
    ("video", "A slow 6 s camera push-in",
     "Animate the scene camera: a slow 6 second push forward at eye height, 24 fps, and make it the scene camera."),
    ("plus-circle", "Add a table with four chairs",
     "Add a simple wooden table with four chairs around it on the floor, then look to check."),
]
TOOL_ICON = {"run_python": "bolt", "get_scene": "list", "look": "eye", "read_log": "info-circle", "progress": "list",
             "skill": "info-circle", "check": "box", "assets": "plus-circle", "scatter": "palette",
             "frame_camera": "video"}

UI = {"live": {}, "scroll": 0.0, "max_scroll": 0.0, "hits": [], "copied": (None, 0.0), "opened": set(), "handler": None}
TEX = {}


def prefs():
    return bpy.context.preferences.addons[__name__].preferences


def model_label():
    if prefs().backend == "CLAUDE":
        from . import backends
        m = backends.CLAUDE["model"] or prefs().claude_model
        m = m.replace("claude-", "").split("[")[0]
        parts = [w for w in m.split("-") if w]
        if not parts:
            return "Claude"
        ver = ".".join(w for w in parts[1:] if w.isdigit())
        return ("Claude " + parts[0].capitalize() + (" " + ver if ver else "")).strip()
    if STATE.get("demo"):
        return core.t("demo_label") or "Demo"
    return agent.short_model(STATE["model"])


# ------------------------------------------------------------ drawing ----

def _shader(name):
    return gpu.shader.from_builtin(name)


def rect(x0, y0, x1, y1, col):
    sh = _shader("UNIFORM_COLOR")
    b = batch_for_shader(sh, "TRIS", {"pos": [(x0, y0), (x1, y0), (x1, y1), (x0, y0), (x1, y1), (x0, y1)]})
    sh.bind()
    sh.uniform_float("color", col)
    b.draw(sh)


def rrect(x0, y0, x1, y1, r, col, seg=6):
    import math
    r = max(0.0, min(r, (x1 - x0) / 2, (y1 - y0) / 2))
    pts = []
    for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    c = ((x0 + x1) / 2, (y0 + y1) / 2)
    tris = []
    for i in range(len(pts)):
        tris += [c, pts[i], pts[(i + 1) % len(pts)]]
    sh = _shader("UNIFORM_COLOR")
    b = batch_for_shader(sh, "TRIS", {"pos": tris})
    sh.bind()
    sh.uniform_float("color", col)
    b.draw(sh)


def card(x0, y0, x1, y1, r, fill, border=None, w=1):
    if border:
        rrect(x0, y0, x1, y1, r, border)
        rrect(x0 + w, y0 + w, x1 - w, y1 - w, max(0, r - w), fill)
    else:
        rrect(x0, y0, x1, y1, r, fill)


def load_textures():
    """PNG -> GPU textures. Must run outside drawing (it adds and removes a temporary image datablock)."""
    for f in sorted(os.listdir(ICON_DIR)):
        if not f.endswith(".png") or f[:-4] in TEX:
            continue
        img = bpy.data.images.load(os.path.join(ICON_DIR, f), check_existing=False)
        try:
            w, h = img.size
            px = list(img.pixels)
            for i in range(0, len(px), 4):   # premultiply, so filtered edges don't darken
                a = px[i + 3]
                px[i] *= a
                px[i + 1] *= a
                px[i + 2] *= a
            buf = gpu.types.Buffer("FLOAT", w * h * 4, px)
            TEX[f[:-4]] = gpu.types.GPUTexture((w, h), format="RGBA16F", data=buf)
        finally:
            bpy.data.images.remove(img)


def texture(name):
    return TEX.get(name)


# ---- pictures attached to a prompt (shared/agent-core/attachments.py): thumbnails in the composer and the chat
PIC = {}    # path -> (GPUTexture, w, h), or None when the file could not be read


def picture_paths():
    out = [a["path"] for a in (agent.TRAY.items if agent.TRAY else [])]
    for entry in LOG[-80:]:
        if entry[0] == "pics":
            out += entry[1].split("\n")
    return out


def load_pictures():
    """Small GPU textures for the attached pictures. Like load_textures, this must run outside drawing."""
    for path in picture_paths():
        if path in PIC:
            continue
        PIC[path] = None
        try:
            img = bpy.data.images.load(path, check_existing=False)
        except Exception:
            continue
        try:
            w, h = img.size
            if not w or not h:
                continue
            k = 128 / max(w, h)
            if k < 1:
                img.scale(max(1, round(w * k)), max(1, round(h * k)))
                w, h = img.size
            px = [0.0] * (w * h * 4)
            img.pixels.foreach_get(px)
            for i in range(0, len(px), 4):
                a = px[i + 3]
                px[i] *= a
                px[i + 1] *= a
                px[i + 2] *= a
            PIC[path] = (gpu.types.GPUTexture((w, h), format="RGBA16F",
                                              data=gpu.types.Buffer("FLOAT", w * h * 4, px)), w, h)
        except Exception as e:
            print("mcp chat: picture:", e)
        finally:
            bpy.data.images.remove(img)
    for path in [p for p in PIC if p not in picture_paths()][:-40]:   # keep the cache small
        del PIC[path]


def picture(path, x, y, size):
    """A square thumbnail, centre-cropped. A grey card stands in while it loads or when it cannot be read."""
    got = PIC.get(path)
    if not got:
        card(x, y, x + size, y + size, 4, HOVER, LINE)
        return
    tex, w, h = got
    u, v = (min(1.0, h / w) / 2, min(1.0, w / h) / 2)
    sh = _shader("IMAGE")
    b = batch_for_shader(sh, "TRIS", {
        "pos": [(x, y), (x + size, y), (x + size, y + size), (x, y), (x + size, y + size), (x, y + size)],
        "texCoord": [(.5 - u, .5 - v), (.5 + u, .5 - v), (.5 + u, .5 + v), (.5 - u, .5 - v), (.5 + u, .5 + v),
                     (.5 - u, .5 + v)]})
    gpu.state.blend_set("ALPHA_PREMULT")
    sh.bind()
    sh.uniform_sampler("image", tex)
    b.draw(sh)
    gpu.state.blend_set("ALPHA")


def paste_pictures(ctx):
    """Ctrl+V: True when the clipboard held a picture, copied picture files or a picture's path (it is attached
    and the key is used up); False lets Blender paste text as usual."""
    att, tray = core.attachments, agent.TRAY
    if not att or tray is None:
        return False
    if att.clipboard_kind():
        tray.paste()
        return True
    paths = att.paths_in_text(ctx.window_manager.clipboard)
    if paths:
        tray.add(paths)
        return True
    return False


def paths_from_draft():
    """A picture's path left in the message box (dropped on the column, or pasted as text) becomes an attachment."""
    att, tray = core.attachments, agent.TRAY
    txt = bpy.data.texts.get(TEXT_NAME)
    if not att or tray is None or txt is None:
        return
    draft = txt.as_string()
    if draft == UI.get("draft_seen"):
        return
    UI["draft_seen"] = draft
    paths = att.paths_in_text(draft)
    if paths:
        tray.add(paths)
        keep = [l for l in draft.split("\n") if not att.paths_in_text(l)]
        set_draft("\n".join(keep))


def icon(name, x, y, size):
    tex = texture(name)
    if tex is None:
        return
    sh = _shader("IMAGE")
    b = batch_for_shader(sh, "TRIS", {
        "pos": [(x, y), (x + size, y), (x + size, y + size), (x, y), (x + size, y + size), (x, y + size)],
        "texCoord": [(0, 0), (1, 0), (1, 1), (0, 0), (1, 1), (0, 1)]})
    gpu.state.blend_set("ALPHA_PREMULT")
    sh.bind()
    sh.uniform_sampler("image", tex)
    b.draw(sh)
    gpu.state.blend_set("ALPHA")


def font_px(pt, s):
    return pt * s


def text(x, y, s, size, col):
    blf.size(0, size)
    blf.color(0, *col)
    blf.position(0, x, y, 0)
    blf.draw(0, s)


def tw(s, size):
    blf.size(0, size)
    return blf.dimensions(0, s)[0]


def ellipsize(s, size, width):
    if tw(s, size) <= width:
        return s
    while s and tw(s + "…", size) > width:
        s = s[:-1]
    return s + "…"


def wrap(s, size, width):
    out = []
    for para in s.split("\n"):
        line = ""
        for word in para.split(" "):
            cand = (line + " " + word) if line else word
            if tw(cand, size) <= width or not line:
                line = cand
            else:
                out.append(line)
                line = word
        out.append(line)
    return out


def is_chat_space(sd):
    return bool(sd and sd.type == "TEXT_EDITOR" and sd.text and sd.text.name == TEXT_NAME)


def hit(x0, y0, x1, y1, action, arg=None):
    UI["hits"].append((min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1), action, arg))


def draw_chat():
    ctx = bpy.context
    if not is_chat_space(ctx.space_data):
        return
    try:
        _draw(ctx)
    except Exception as e:  # never let a draw error spam every frame without a trace
        print("mcp chat draw:", type(e).__name__, e)


def _draw(ctx):
    region = ctx.region
    s = ctx.preferences.system.ui_scale
    W, H = region.width, region.height
    logical = W / s
    small, roomy = logical < 330, logical >= 400
    UI["hits"] = []
    gpu.state.blend_set("ALPHA")
    rect(0, 0, W, H, BG)

    P = 14 * s                       # gutter
    f_base, f_label, f_cap, f_title = 13 * s, 12 * s, 11 * s, 15 * s
    model = model_label()

    # ---- 1. header
    hy = H - 44 * s
    # "Blender Local MCP Panel": "Local" in the accent colour; narrow columns drop "Panel", then "MCP Panel"
    on_ = STATE["online"]
    word_ = "connected" if on_ else "offline" if on_ is False else "connecting…"
    room = W - 2 * P - 26 * s - ((30 if small else 42 + tw(word_, f_label) / s) * s + 18 * s) - 16 * s
    tail = next((t for t in (" MCP Panel", " MCP", "") if tw("Blender Local" + t, f_title) <= room), "")
    text(P, hy + 15 * s, "Blender", f_title, TEXT)
    text(P + tw("Blender ", f_title), hy + 15 * s, "Local", f_title, ACCENT)
    if tail:
        text(P + tw("Blender Local", f_title), hy + 15 * s, tail, f_title, TEXT)
    x = W - P
    x -= 26 * s                                                        # + new chat
    icon("plus", x + 4 * s, hy + 12 * s, 18 * s)
    hit(x, hy + 6 * s, x + 26 * s, hy + 36 * s, "new")
    on = STATE["online"]
    dot, word = (("dot-ok", "connected") if on else ("dot-err", "offline") if on is False
                 else ("dot-wait", "connecting…"))
    pill_w = (30 if small else 42 + tw(word, f_label) / s) * s + 18 * s
    x -= pill_w + 8 * s
    card(x, hy + 8 * s, x + pill_w, hy + 34 * s, 6 * s, SURF)
    icon(dot, x + 8 * s, hy + 15 * s, 12 * s)
    if not small:
        text(x + 25 * s, hy + 16 * s, word, f_label, TEXT2)
    icon("cog", x + pill_w - 22 * s, hy + 13 * s, 16 * s)
    hit(x, hy + 8 * s, x + pill_w, hy + 34 * s, "settings")
    rect(0, hy, W, hy + max(1, s), LINE)

    # ---- 5. composer (pinned to the bottom), sized by the draft
    txt = bpy.data.texts.get(TEXT_NAME)
    draft = txt.as_string() if txt else ""
    inner_w = W - 2 * P - 26 * s
    dlines = wrap(draft, f_base, inner_w) if draft else [""]
    dlines = dlines[-8:]
    lh = 19 * s
    tray = agent.TRAY
    pics = tray.items if tray else []
    if tray and tray.note != UI.get("note_seen"):
        UI["note_seen"], UI["note_t"] = tray.note, time.time()
    note = tray.note if tray and tray.note and time.time() - UI.get("note_t", 0) < 8 else ""
    nlines = wrap(note, f_cap, inner_w)[:2] if note else []
    extra = (34 * s if pics else 0) + len(nlines) * 15 * s + (4 * s if nlines else 0)
    comp_h = 12 * s + len(dlines) * lh + 8 * s + 38 * s + extra
    cx0, cy0, cx1, cy1 = P - 2 * s, 12 * s, W - P + 2 * s, 12 * s + comp_h
    card(cx0, cy0, cx1, cy1, 12 * s, SURF, FOCUS if draft else BORDER)
    ty = cy1 - 12 * s - f_base - extra
    if draft:
        for i, line in enumerate(dlines):
            text(cx0 + 13 * s, ty - i * lh, line, f_base, TEXT)
        # caret at the end of the draft text (blinks)
        if int(time.time() * 2) % 2 == 0:
            last = dlines[-1]
            cx = cx0 + 13 * s + tw(last, f_base) + 1 * s
            cy = ty - (len(dlines) - 1) * lh
            rect(cx, cy - 3 * s, cx + 1.5 * s, cy + f_base + 2 * s, ACCENT)
    else:
        text(cx0 + 13 * s, ty, "Ask the local model…", f_base, MUTED)
    hit(cx0, cy0 + 38 * s, cx1, cy1, "focus")
    # attached pictures: a chip each (thumbnail, name, remove), then the last problem in plain words
    if pics:
        gap = 6 * s
        cw = min(150 * s, (cx1 - cx0 - 22 * s - gap * (len(pics) - 1)) / len(pics))
        px0, py0 = cx0 + 11 * s, cy1 - 8 * s - 28 * s
        for i, a in enumerate(pics):
            card(px0, py0, px0 + cw, py0 + 28 * s, 8 * s, HOVER, LINE)
            picture(a["path"], px0 + 3 * s, py0 + 3 * s, 22 * s)
            room = cw - 29 * s - 20 * s
            if room > 24 * s:
                text(px0 + 29 * s, py0 + 9 * s, ellipsize(a["name"], f_cap, room), f_cap, TEXT2)
            text(px0 + cw - 15 * s, py0 + 8 * s, "\u00d7", 13 * s, MUTED)
            hit(px0 + cw - 20 * s, py0, px0 + cw, py0 + 28 * s, "rm_pic", i)
            px0 += cw + gap
    for i, l in enumerate(nlines):
        text(cx0 + 13 * s, cy1 - 8 * s - (34 * s if pics else 0) - 12 * s - i * 15 * s, l, f_cap, WARN)
    # bottom row inside the composer
    by = cy0 + 9 * s
    x = cx0 + 9 * s
    used, n = STATE["ctx_used"], STATE["n_ctx"]
    pct = min(100, round(100 * used / n)) if n else 0
    icon(f"ring-{min(100, round(pct, -1)):03d}", x, by + 4 * s, 18 * s)
    x += 22 * s
    if not small:
        rtxt = f"{pct}%" if n else (f"{used / 1000:.1f}k" if used else "")
        text(x, by + 9 * s, rtxt, f_cap, MUTED)
        x += tw(rtxt, f_cap) + 10 * s
    chip = model.split(" ")[0] if small else model
    mode = ("cloud" if prefs().backend == "CLAUDE" else "thinking" if prefs().thinking else "fast")
    chip_x0 = x
    text(x, by + 9 * s, chip, f_label, TEXT)
    x += tw(chip, f_label) + 5 * s
    if roomy:
        text(x, by + 9 * s, mode, f_label, MUTED)
        x += tw(mode, f_label) + 4 * s
    icon("angle-down", x, by + 7 * s, 14 * s)
    x += 16 * s
    hit(chip_x0 - 4 * s, by, x, by + 28 * s, "settings")
    # right side: quick actions, send / stop
    sx = cx1 - 9 * s - 30 * s
    if STATE["busy"]:
        card(sx, by, sx + 30 * s, by + 30 * s, 10 * s, STOP)
        icon("stop", sx + 6 * s, by + 6 * s, 18 * s)
        hit(sx, by, sx + 30 * s, by + 30 * s, "stop")
    else:
        card(sx, by, sx + 30 * s, by + 30 * s, 10 * s, SEND)
        icon("send", sx + 6 * s, by + 6 * s, 18 * s)
        hit(sx, by, sx + 30 * s, by + 30 * s, "send")
    qx = sx - 6 * s
    for name, _tip, prompt in reversed(QUICK):
        qx -= 28 * s
        icon("i-" + name, qx + 5 * s, by + 6 * s, 18 * s)
        if not STATE["busy"]:
            hit(qx, by, qx + 28 * s, by + 30 * s, "quick", prompt)
    if tray is not None:    # attach a picture (also: Ctrl+V, a dropped file, a pasted path)
        qx -= 28 * s
        icon("i-plus-circle", qx + 5 * s, by + 6 * s, 18 * s)
        hit(qx, by, qx + 28 * s, by + 30 * s, "attach")

    # ---- 3. transcript between header and composer, scrolls, newest at the bottom
    top, bottom = hy - 10 * s, cy1 + 10 * s
    view_h = top - bottom
    items = layout_transcript(W, s, P)
    content_h = sum(h for h, _ in items)
    UI["max_scroll"] = max(0.0, content_h - view_h)
    # the setup screen opens at its top (a chat opens at its newest message)
    setup_on = not LOG and STATE.get("setup") and not STATE.get("demo")
    if setup_on and not UI.get("setup_top"):
        UI["scroll"] = UI["max_scroll"]
    UI["setup_top"] = bool(setup_on)
    UI["scroll"] = min(UI["scroll"], UI["max_scroll"])
    # short chats hang from the top; long ones keep the newest message just above the composer.
    # UI["scroll"] is how far the wheel has moved back from the newest message.
    y = bottom + content_h - UI["scroll"] if content_h > view_h else top
    gpu.state.scissor_test_set(True)
    gpu.state.scissor_set(0, int(bottom), int(W), int(view_h))  # region coordinates inside a region draw handler
    for h, fn in items:
        y -= h
        if y + h >= bottom and y <= top:
            fn(y, bottom, top)
    gpu.state.scissor_test_set(False)
    if UI["max_scroll"] > 0:  # scroll bar
        frac = view_h / content_h
        bar_h = max(24 * s, view_h * frac)
        pos = (UI["max_scroll"] - UI["scroll"]) / UI["max_scroll"] if UI["max_scroll"] else 1
        by0 = top - bar_h - (view_h - bar_h) * pos
        rrect(W - 6 * s, by0, W - 2 * s, by0 + bar_h, 2 * s, LINE)
    gpu.state.blend_set("NONE")


def layout_setup(W, s, P):
    """The first-run "Connect a model" screen (shared/agent-core/providers.json + prompts.json firstrun_*), drawn
    in the empty chat when no model answers. Same steps and words as the three.js, Unity and Unreal panels."""
    fr = core.first_run
    prov = fr.providers() if fr else {"apps": [], "tiers": []}
    t = core.t
    inner = W - 2 * P
    items = []

    def para(body, size, col, indent=0.0, gap=6.0, prefix=""):
        lines = wrap(body, size * s, inner - indent * s)
        lh = size * 1.5 * s
        h = len(lines) * lh + gap * s

        def fn(y, cb, ct, lines=lines, lh=lh, h=h):
            if prefix:
                text(P, y + h - gap * s - lh + 4 * s, prefix, size * s, ACCENT)
            for i, line in enumerate(lines):
                text(P + indent * s, y + h - gap * s - (i + 1) * lh + 4 * s, line, size * s, col)
        items.append((h, fn))

    def head(y, cb, ct):
        icon("link", P, y + 34 * s, 26 * s)
        text(P, y + 8 * s, t("firstrun_title"), 17.9 * s, TEXT)
    items.append((66 * s, head))
    para(t("firstrun_intro"), 12, MUTED, gap=10)
    tier = STATE.get("tier")
    para(t("firstrun_step1"), 12.5, TEXT2, indent=18, prefix="1.")

    def links(y, cb, ct):
        x = P + 18 * s
        for a in prov.get("apps", []):
            label = t("firstrun_install", app=a["name"])
            w = tw(label, 12 * s) + 40 * s
            card(x, y + 4 * s, x + w, y + 30 * s, 8 * s, SURF, LINE)
            icon("external-link", x + 8 * s, y + 9 * s, 16 * s)
            text(x + 28 * s, y + 13 * s, label, 12 * s, ACCENT)
            if y + 30 * s > cb and y < ct:
                hit(x, y + 4 * s, x + w, y + 30 * s, "url", a["url"])
            x += w + 8 * s
    items.append((36 * s, links))
    para(t("firstrun_step2", model=tier["model"]) if tier else t("firstrun_step2_unknown"), 12.5, TEXT2, indent=18,
         prefix="2.")
    para(t("firstrun_step3"), 12.5, TEXT2, indent=18, prefix="3.", gap=10)
    g = STATE.get("gpu") or {}
    para(t("firstrun_gpu", gpu=g["name"], vram=g["vram_gb"]) if g.get("name") else t("firstrun_gpu_unknown"),
         12, TEXT2, gap=8)
    for row in prov.get("tiers", []):
        mine = bool(tier) and row.get("label") == tier.get("label")
        kind = row.get("tested")
        tested = (t("firstrun_tested_measured", test_pc=prov.get("test_pc", "")) if kind in ("measured", "family")
                  else t("firstrun_tested_same_model") if kind == "same_model" else t("firstrun_untested"))
        w = inner - 24 * s
        # (lines, colour) blocks: the LM Studio pick, the Ollama pick, why, the extra note, then the honesty line
        blocks = [(wrap(t("firstrun_lmstudio", name=row["lmstudio"]), 11 * s, w), TEXT2),
                  (wrap(t("firstrun_ollama", name=row["ollama"]), 11 * s, w), TEXT2)]
        if row.get("why"):
            blocks.append((wrap(row["why"], 11 * s, w), MUTED))
        if row.get("also"):
            blocks.append((wrap(row["also"], 11 * s, w), TEXT2))
        blocks.append((wrap(tested, 11 * s, w), OK if kind in ("measured", "family") else WARN))
        n = sum(len(ls) for ls, _ in blocks)
        h = (22 + 16 * n + 4 * len(blocks) + 12) * s

        def tierc(y, cb, ct, row=row, mine=mine, blocks=blocks, h=h):
            x0, x1, y0, y1 = P, W - P, y + 3 * s, y + h - 3 * s
            card(x0, y0, x1, y1, 10 * s, SURF, ACCENT if mine else LINE)
            top = y1 - 20 * s
            text(x0 + 11 * s, top, row["label"], 12 * s, MUTED)
            text(x0 + 11 * s + max(tw("24 GB or more ", 12 * s), 86 * s), top, row["model"], 12.5 * s, TEXT)
            ly = top - 18 * s
            for lines, col in blocks:
                for line in lines:
                    text(x0 + 11 * s, ly, line, 11 * s, col)
                    ly -= 16 * s
                ly -= 4 * s
        items.append((h, tierc))

    # the context-length notes fold away under "Settings tips"
    def tips(y, cb, ct):
        label = ("▾ " if UI.get("tips_open") else "▸ ") + t("firstrun_tips")
        text(P, y + 8 * s, label, 12 * s, ACCENT)
        if y + 26 * s > cb and y < ct:
            hit(P, y, P + tw(label, 12 * s) + 10 * s, y + 26 * s, "fr_tips")
    items.append((28 * s, tips))
    if UI.get("tips_open"):
        for a in prov.get("apps", []):
            para(f"{a['name']}: {a['context']}", 11, MUTED, indent=12, gap=4)

    def buttons(y, cb, ct):
        x = P
        busy = STATE.get("detecting")
        for kind, label, ic, fill in (("fr_check", t("firstrun_checking") if busy else t("firstrun_check"), "refresh",
                                       SEND), ("fr_demo", t("firstrun_demo"), "play", SURF)):
            w = tw(label, 12.5 * s) + 44 * s
            card(x, y + 6 * s, x + w, y + 38 * s, 10 * s, fill, None if fill is SEND else LINE)
            icon(ic, x + 10 * s, y + 13 * s, 18 * s)
            text(x + 34 * s, y + 17 * s, label, 12.5 * s, TEXT)
            if y + 38 * s > cb and y < ct:
                hit(x, y + 6 * s, x + w, y + 38 * s, kind)
            x += w + 8 * s
    items.append((48 * s, buttons))
    if STATE.get("setup_retry"):
        para(t("firstrun_still_none"), 12, WARN, gap=4)
    para(t("firstrun_demo_note"), 11, MUTED, gap=4)
    para(t("firstrun_other"), 11, MUTED, gap=4)
    return items


def layout_transcript(W, s, P):
    """The transcript items (height, draw), newest last, plus the 'Waiting for the GPU' note under them."""
    items = list(_layout_transcript(W, s, P))
    item = share_item(W, s, P)
    if item:
        items.append(item)
    item = critique_item(W, s, P)
    if item:
        items.append(item)
    g = STATE.get("gpu_lock") or {}
    if g.get("held"):
        glines = wrap(core.t("gpu_wait", holder=g.get("holder") or "?", since=g.get("since") or "?"), 12 * s, W - 2 * P - 20 * s)

        def gpu_wait(y, cb, ct, glines=glines):
            h = 12 * s + len(glines) * 17 * s
            card(P, y, W - P, y + h, 8 * s, (WARN[0] * 0.18, WARN[1] * 0.18, WARN[2] * 0.18, 1.0))
            for i, l in enumerate(glines):
                text(P + 10 * s, y + 10 * s + (len(glines) - 1 - i) * 17 * s, l, 12 * s, WARN)
        items.append((20 * s + len(glines) * 17 * s, gpu_wait))
    return items


def share_item(W, s, P):
    """'Share this build' + 'include the full run log' under the last reply of a finished run (agent.share_build)."""
    runs = STATE.get("runs") or []
    if STATE["busy"] or not LOG or not runs or not runs[-1].get("ok") or STATE.get("demo"):
        return None
    msg = UI.get("share_msg") or ""
    mlines = wrap(msg, 11 * s, W - 2 * P) if msg else []
    h = 34 * s + len(mlines) * 15 * s

    def draw(y, cb, ct):
        top = y + h
        bx0, by1 = P, top - 4 * s
        label = "Share this build"
        bx1 = bx0 + 34 * s + tw(label, 12 * s)
        card(bx0, by1 - 28 * s, bx1, by1, 8 * s, SURF, BORDER)
        icon("share", bx0 + 8 * s, by1 - 23 * s, 18 * s)
        text(bx0 + 30 * s, by1 - 18 * s, label, 12 * s, TEXT)
        hit(bx0, by1 - 28 * s, bx1, by1, "share")
        cx = bx1 + 12 * s
        icon("box-on" if UI.get("share_log") else "box-off", cx, by1 - 22 * s, 16 * s)
        lab = "include the full run log"
        text(cx + 20 * s, by1 - 18 * s, lab, 11 * s, MUTED)
        hit(cx, by1 - 28 * s, cx + 24 * s + tw(lab, 11 * s), by1, "share_log")
        if (STATE.get("runs") or [{}])[-1].get("critique"):
            cx2 = cx + 34 * s + tw(lab, 11 * s)
            icon("box-on" if UI.get("share_crit") else "box-off", cx2, by1 - 22 * s, 16 * s)
            text(cx2 + 20 * s, by1 - 18 * s, "include the critique", 11 * s, MUTED)
            hit(cx2, by1 - 28 * s, cx2 + 24 * s + tw("include the critique", 11 * s), by1, "share_crit")
        col = OK if msg.startswith("Saved") else ERR if msg else MUTED
        for i, l in enumerate(mlines):
            text(P, by1 - 44 * s - i * 15 * s, l, 11 * s, col)
    return (h, draw)


def critique_item(W, s, P):
    """'Critique' under a finished run: a friendly review by the panel's local model (agent.critique_last), its three
    parts, and 'Add to proposed lessons' for the guide idea. Same words as the other panels (prompts.json critique_*)."""
    runs = STATE.get("runs") or []
    if STATE["busy"] or not LOG or not runs or not runs[-1].get("ok") or STATE.get("demo") or core.critique is None:
        return None
    c = runs[-1].get("critique")
    inner = W - 2 * P - 24 * s
    rows = []        # (text, size, colour, indent)
    if UI.get("crit_busy"):
        rows.append((core.t("critique_working", model=agent.short_model(STATE.get("model") or "") or "the local model"), 11, MUTED, 0))
    elif UI.get("crit_err"):
        rows.append(("The critique failed: " + UI["crit_err"], 11, ERR, 0))
    if c:
        rows.append((f"{core.t('critique_reviewer')}: {c['reviewer']['model']} ({c['reviewer']['where']}) · "
                     f"{(c.get('sent') or {}).get('pictures', 0)} picture, {(c.get('sent') or {}).get('steps', 0)} steps sent", 11, MUTED, 0))
        if c.get("ok"):
            for key, items in (("critique_worked", c["worked"]), ("critique_next", c["next"]), ("critique_guide", [c["guide"]])):
                rows.append((core.t(key), 12, TEXT, 0))
                rows += [("• " + t, 11.5, TEXT2, 8) for t in items]
        else:
            rows.append((core.t("critique_unshaped"), 11, MUTED, 0))
            rows += [(l, 11, TEXT2, 0) for l in (c.get("raw") or "").splitlines()[:30] if l.strip()]
        rows.append((core.t("critique_note"), 10.5, MUTED, 0))
    lines = []
    for t_, size, col, ind in rows:
        lines += [(l, size, col, ind) for l in wrap(t_, size * s, inner - ind * s)]
    can_add = bool(c and c.get("ok") and not UI.get("crit_added"))
    h = 40 * s + sum(16 * s for _ in lines) + (34 * s if can_add else 0) + (12 * s if c else 0)

    def draw(y, cb, ct):
        top = y + h
        bx0, by1 = P, top - 4 * s
        label = ("Critique again" if c else core.t("critique_button")) if not UI.get("crit_busy") else core.t("critique_button")
        bx1 = bx0 + 34 * s + tw(label, 12 * s)
        card(bx0, by1 - 28 * s, bx1, by1, 8 * s, SURF, BORDER)
        icon("i-eye", bx0 + 8 * s, by1 - 23 * s, 18 * s)
        text(bx0 + 30 * s, by1 - 18 * s, label, 12 * s, MUTED if UI.get("crit_busy") else TEXT)
        if not UI.get("crit_busy"):
            hit(bx0, by1 - 28 * s, bx1, by1, "critique")
        ly = by1 - 48 * s
        if c:
            card(P, y + (34 * s if can_add else 4 * s), W - P, ly + 14 * s, 10 * s, SURF, LINE)
        for l, size, col, ind in lines:
            text(P + 12 * s + ind * s, ly, l, size * s, col)
            ly -= 16 * s
        if can_add:
            lab = core.t("critique_add_lesson")
            x1 = P + 32 * s + tw(lab, 11.5 * s)
            card(P, y + 4 * s, x1, y + 28 * s, 8 * s, SURF, BORDER)
            icon("plus", P + 7 * s, y + 8 * s, 16 * s)
            text(P + 27 * s, y + 11 * s, lab, 11.5 * s, ACCENT)
            hit(P, y + 4 * s, x1, y + 28 * s, "crit_lesson")
    return (h, draw)


def _layout_transcript(W, s, P):
    """[(height, draw(y_bottom, clip_bottom, clip_top))] top to bottom."""
    items = []
    f, lh = 13 * s, 19 * s
    inner = W - 2 * P

    def visible(y0, y1, cb, ct):
        return y1 > cb and y0 < ct

    if not LOG and STATE.get("setup") and not STATE.get("demo"):
        return layout_setup(W, s, P)
    if (not LOG and not STATE.get("demo") and prefs().backend == "LOCAL" and not STATE.get("setup")
            and (STATE["online"] is None or STATE.get("detecting")) and not STATE.get("setup_retry")):
        look = core.t("firstrun_looking") or "Looking for a model…"

        def looking(y, cb, ct):
            icon("sparkles", W / 2 - 14 * s, y + 60 * s, 28 * s)
            text(W / 2 - tw(look, 12.5 * s) / 2, y + 30 * s, look, 12.5 * s, MUTED)
        return [(110 * s, looking)]
    if not LOG:
        model = model_label()

        def empty(y, cb, ct):
            icon("sparkles", W / 2 - 14 * s, y + 120 * s, 28 * s)
            t = f"{model} is at your scene"
            text(W / 2 - tw(t, 17.9 * s) / 2, y + 88 * s, t, 17.9 * s, TEXT)
            for i, line in enumerate(wrap("Build, edit and check your scene in chat, on your own PC.", 12 * s,
                                          inner - 20 * s)):
                text(W / 2 - tw(line, 12 * s) / 2, y + 62 * s - i * 18 * s, line, 12 * s, MUTED)
        items.append((170 * s, empty))
        if STATE.get("found"):
            found = STATE["found"]

            def fnd(y, cb, ct, found=found):
                text(W / 2 - min(tw(found, 12 * s), inner) / 2, y + 8 * s, ellipsize(found, 12 * s, inner), 12 * s, OK)
            items.append((26 * s, fnd))
        for ic, label, prompt in EXAMPLES:
            def ex(y, cb, ct, ic=ic, label=label, prompt=prompt):
                x0, x1, y0, y1 = P, W - P, y + 4 * s, y + 40 * s
                card(x0, y0, x1, y1, 10 * s, SURF, LINE)
                icon("a-" + ic, x0 + 11 * s, y0 + 9 * s, 18 * s)
                text(x0 + 38 * s, y0 + 13 * s, ellipsize(label, 12.5 * s, x1 - x0 - 72 * s), 12.5 * s, TEXT2)
                icon("arrow", x1 - 26 * s, y0 + 10 * s, 16 * s)
                if visible(y0, y1, cb, ct):
                    hit(x0, max(y0, cb), x1, min(y1, ct), "fill", prompt)
            items.append((44 * s, ex))
        return items

    for idx, (kind, body, tool) in enumerate(LOG):
        if kind == "you":
            lines = wrap(body, f, inner * 0.9 - 28 * s)
            bw = max(tw(l, f) for l in lines) + 28 * s
            h = len(lines) * lh + 18 * s

            def you(y, cb, ct, lines=lines, bw=bw, h=h):
                x1 = W - P
                card(x1 - bw, y + 6 * s, x1, y + h + 6 * s - 6 * s, 10 * s, TINT)
                for i, l in enumerate(lines):
                    text(x1 - bw + 14 * s, y + h - 6 * s - 16 * s - i * lh, l, f, TEXT)
            items.append((h + 6 * s, you))
        elif kind == "agent":
            lines = wrap(body, f, inner)
            h = len(lines) * lh + 10 * s

            def ag(y, cb, ct, lines=lines, h=h, idx=idx, body=body):
                for i, l in enumerate(lines):
                    text(P, y + h - 18 * s - i * lh, l, f, TEXT)
                cid, until = UI["copied"]
                if cid == idx and time.time() < until:
                    text(W - P - tw("Copied", 11 * s), y + h - 12 * s, "Copied", 11 * s, ACCENT)
                if visible(y, y + h, cb, ct):
                    hit(P, max(y, cb), W - P, min(y + h, ct), "copy", (idx, body))
            items.append((h, ag))
        elif kind in ("tool", "error"):
            def tl(y, cb, ct, kind=kind, body=body, tool=tool):
                x0, x1, y0, y1 = P, W - P, y + 2 * s, y + 34 * s
                err = kind == "error"
                card(x0, y0, x1, y1, 10 * s, ERRBG if err else SURF, LINE)
                icon("error" if err else "a-" + TOOL_ICON.get(tool, "bolt"), x0 + 10 * s, y0 + 7 * s, 18 * s)
                text(x0 + 36 * s, y0 + 11 * s, ellipsize(body, 12.5 * s, x1 - x0 - 70 * s), 12.5 * s,
                     ERR if err else TEXT2)
                if not err:
                    icon("check", x1 - 26 * s, y0 + 8 * s, 16 * s)
                if tool == "look" and not err and core.attachments:   # copy the picture the model was shown
                    done = UI["copied"][0] == ("look", idx) and time.time() < UI["copied"][1]
                    lab = "Copied" if done else "Copy picture"
                    lx = x1 - 34 * s - tw(lab, 11 * s)
                    text(lx, y0 + 12 * s, lab, 11 * s, ACCENT)
                    if visible(y0, y1, cb, ct):
                        hit(lx - 6 * s, max(y0, cb), x1 - 30 * s, min(y1, ct), "copy_pic", (("look", idx), agent.look_path()))
            items.append((36 * s, tl))
        elif kind == "pics":
            paths = body.split("\n")

            def pc(y, cb, ct, paths=paths, idx=idx):
                size, x = 64 * s, W - P
                for j, path in reversed(list(enumerate(paths))):
                    x -= size
                    card(x - 1, y + 21 * s, x + size + 1, y + 23 * s + size, 6 * s, LINE)
                    picture(path, x, y + 22 * s, size)
                    done = UI["copied"][0] == ("pic", idx, j) and time.time() < UI["copied"][1]
                    lab = "Copied" if done else "Copy"
                    text(x + (size - tw(lab, 11 * s)) / 2, y + 6 * s, lab, 11 * s, ACCENT if done else MUTED)
                    if visible(y, y + size + 22 * s, cb, ct) and core.attachments:
                        hit(x, max(y, cb), x + size, min(y + size + 22 * s, ct), "copy_pic", (("pic", idx, j), path))
                    x -= 8 * s
            items.append((64 * s + 28 * s, pc))
        elif kind == "file":
            name = os.path.basename(body)
            folder = os.path.dirname(body)

            def fl(y, cb, ct, body=body, name=name, folder=folder):
                x0, x1, y0, y1 = P, W - P, y + 2 * s, y + 52 * s
                card(x0, y0, x1, y1, 10 * s, SURF, LINE)
                icon("a-box", x0 + 10 * s, y0 + 17 * s, 18 * s)
                text(x0 + 36 * s, y1 - 21 * s, ellipsize("Saved " + name, 12.5 * s, x1 - x0 - 150 * s), 12.5 * s, TEXT2)
                text(x0 + 36 * s, y0 + 10 * s, ellipsize(folder, 11 * s, x1 - x0 - 150 * s), 11 * s, MUTED)
                bw = tw("Open folder", 12 * s) + 20 * s
                bx0, by0 = x1 - 10 * s - bw, y0 + 12 * s
                card(bx0, by0, bx0 + bw, by0 + 28 * s, 8 * s, BG, BORDER)
                text(bx0 + 10 * s, by0 + 9 * s, "Open folder", 12 * s, ACCENT)
                if visible(by0, by0 + 28 * s, cb, ct):
                    hit(bx0, by0, bx0 + bw, by0 + 28 * s, "open_folder", folder)
            items.append((54 * s, fl))
        elif kind == "modecard":
            if STATE.get("mode_card"):
                items.append(mode_card_item(W, s, P))
        else:
            ilines = wrap(body, 12 * s, inner)

            def info(y, cb, ct, ilines=ilines):
                for i, l in enumerate(ilines):
                    text(P, y + 8 * s + (len(ilines) - 1 - i) * 17 * s, l, 12 * s, MUTED)
            items.append((26 * s + (len(ilines) - 1) * 17 * s, info))
    if STATE["busy"]:
        def working(y, cb, ct):
            dots = "." * (1 + int(time.time() * 2) % 3)
            text(P, y + 8 * s, "Working" + dots, 12 * s, MUTED)
        items.append((28 * s, working))
    return items


def mode_card_item(W, s, P):
    """The 'Which kind of build?' card (modes.py): (height, draw)."""
    from . import modes
    card_ = STATE["mode_card"]
    x0, x1 = P, W - P
    pad = 14 * s
    iw = x1 - x0 - 2 * pad
    sub = wrap("Your request didn't name a kind of build, so the panel picked the closest. Tap another to change "
               "it.", 12 * s, iw)
    later = wrap(modes.LATER, 11 * s, iw)
    m = modes.MODES[card_["pick"]]
    rows = []
    for k, v in (("Guides", m["guides"]), ("Checks", m["checks"])):
        for i, line in enumerate(wrap(v, 12 * s, iw - 64 * s)):
            rows.append((k if i == 0 else "", line))
    kind = modes.scene_kind()
    n_obj = len(bpy.context.scene.objects)
    tile_h = 52 * s
    dry = {"on": False}
    G = globals()

    def op(name):
        return (lambda *a, **k: None) if dry["on"] else G[name]

    H = {"h": 0.0}

    def lay(top, cb, ct):
        """Lay the card out down from `top`; returns the lowest y used."""
        card, text, icon, hit, rect = (op(n) for n in ("card", "text", "icon", "hit", "rect"))
        y = top - H["h"]
        def vis(a0, a1):
            return a1 > cb and a0 < ct

        card(x0, y + 4 * s, x1, top, 12 * s, SURF, BORDER)
        cy = top - pad - 16 * s
        icon("sparkles", x0 + pad, cy - 2 * s, 18 * s)
        text(x0 + pad + 24 * s, cy, "Which kind of build?", 15 * s, TEXT)
        cy -= 8 * s
        for line in sub:
            cy -= 17 * s
            text(x0 + pad, cy, line, 12 * s, MUTED)
        cy -= 10 * s
        # tiles, two columns
        gap = 8 * s
        tw_ = (iw - gap) / 2
        for i, mid in enumerate(modes.ORDER):
            mm = modes.MODES[mid]
            tx0 = x0 + pad + (i % 2) * (tw_ + gap)
            ty1 = cy - (i // 2) * (tile_h + gap)
            ty0 = ty1 - tile_h
            on = mid == card_["pick"]
            card(tx0, ty0, tx0 + tw_, ty1, 9 * s, TINT if on else BG, ACCENT if on else LINE, 2 if on else 1)
            icon(("a-" if on else "i-") + mm["icon"], tx0 + 10 * s, ty0 + 17 * s, 18 * s)
            text(tx0 + 36 * s, ty1 - 21 * s, mm["label"], 13 * s, TEXT)
            text(tx0 + 36 * s, ty1 - 39 * s, ellipsize(mm["sub"], 11 * s, tw_ - 44 * s), 11 * s, MUTED)
            if on:
                icon("check", tx0 + tw_ - 22 * s, ty1 - 22 * s, 14 * s)
            if vis(ty0, ty1):
                hit(tx0, max(ty0, cb), tx0 + tw_, min(ty1, ct), "mode_pick", mid)
        n_rows = (len(modes.ORDER) + 1) // 2
        cy -= n_rows * tile_h + (n_rows - 1) * gap + 8 * s
        for line in later:
            cy -= 15 * s
            text(x0 + pad, cy, line, 11 * s, MUTED)
        cy -= 12 * s
        rect(x0 + pad, cy, x1 - pad, cy + max(1, s), LINE)
        cy -= 20 * s
        text(x0 + pad, cy, m["label"] + ": what changes", 12 * s, TEXT)
        for k, line in rows:
            cy -= 17 * s
            if k:
                text(x0 + pad, cy, k, 12 * s, MUTED)
            text(x0 + pad + 64 * s, cy, line, 12 * s, TEXT2)
        cy -= 10 * s
        # what happens to the scene
        if kind == "default":
            for val, label in (("keep", "Keep my scene (the startup cube, light, camera)"),
                               ("empty", "Start from an empty scene")):
                cy -= 24 * s
                on = card_["scene"] == val
                icon("radio-on" if on else "radio-off", x0 + pad, cy - 3 * s, 16 * s)
                text(x0 + pad + 22 * s, cy, ellipsize(label, 12 * s, iw - 24 * s), 12 * s, TEXT2 if on else MUTED)
                if vis(cy - 6 * s, cy + 16 * s):
                    hit(x0 + pad, cy - 6 * s, x1 - pad, cy + 16 * s, "mode_scene", val)
        else:
            cy -= 24 * s
            msg = "The scene is empty." if kind == "empty" else f"Your scene ({n_obj} objects) stays as it is."
            text(x0 + pad, cy, msg, 12 * s, TEXT2)
        cy -= 14 * s
        # buttons
        bx0, by1 = x0 + pad, cy
        by0 = by1 - 34 * s
        bw = tw("Start building", 13 * s) + 32 * s
        card(bx0, by0, bx0 + bw, by1, 9 * s, SEND)
        text(bx0 + 16 * s, by0 + 11 * s, "Start building", 13 * s, TEXT)
        if vis(by0, by1):
            hit(bx0, by0, bx0 + bw, by1, "mode_go")
        al = "Always use " + m["label"]
        text(bx0 + bw + 14 * s, by0 + 11 * s, ellipsize(al, 12 * s, iw - bw - 14 * s), 12 * s, ACCENT)
        if vis(by0, by1):
            hit(bx0 + bw + 8 * s, by0, x1 - pad, by1, "mode_always")
        cy = by0 - 8 * s
        left = card_["deadline"] - time.time()
        tip = (f"Starts with {m['label']} in {max(0, int(left + 0.99))} s." if left < 3600
               else "Waiting for you: press Start building.")
        text(x0 + pad, cy - 13 * s, tip, 11 * s, MUTED)
        return cy - 13 * s

    # measure: lay it out once from top = 0 without drawing; the lowest line sets the height
    dry["on"] = True
    try:
        H["h"] = -lay(0.0, -1e9, 1e9) + pad
    finally:
        dry["on"] = False

    def draw(y, cb, ct):
        lay(y + H["h"], cb, ct)

    return H["h"], draw


# --------------------------------------------------------------- input ----

def set_draft(s):
    txt = bpy.data.texts.get(TEXT_NAME)
    if txt is None:
        return
    txt.from_string(s)
    lines = s.split("\n")
    try:
        txt.cursor_set(len(lines) - 1, character=len(lines[-1]))
    except Exception:
        pass


def do_action(action, arg):
    if action == "send":
        txt = bpy.data.texts.get(TEXT_NAME)
        if txt and agent.send(txt.as_string()):
            set_draft("")
    elif action == "stop":
        STATE["stop"] = True
    elif action == "attach":
        bpy.ops.mcp_local.attach_file("INVOKE_DEFAULT")
    elif action == "rm_pic":
        agent.TRAY.remove(arg)
    elif action == "copy_pic":
        key, path = arg
        ok, msg = core.attachments.copy_picture(path)
        if ok:
            UI["copied"] = (key, time.time() + 1.5)
        else:
            agent.log("info", msg)
    elif action == "quick":
        agent.send(arg)
    elif action == "fill":
        set_draft(arg)
    elif action == "new":
        agent.new_chat()
        UI["scroll"] = 0.0
    elif action == "settings":
        agent.check_online()
        bpy.ops.wm.call_panel(name="MCP_PT_settings", keep_open=True)
    elif action in ("mode_pick", "mode_scene") and STATE.get("mode_card"):
        STATE["mode_card"]["pick" if action == "mode_pick" else "scene"] = arg
        STATE["mode_card"]["deadline"] = float("inf")  # the user is choosing: no timer any more
    elif action == "open_folder":
        bpy.ops.wm.path_open(filepath=arg)
    elif action in ("mode_go", "mode_always"):
        agent.confirm_mode(always=action == "mode_always")
    elif action == "url":
        bpy.ops.wm.url_open(url=arg)
    elif action == "share_log":
        UI["share_log"] = not UI.get("share_log")
    elif action == "share_crit":
        UI["share_crit"] = not UI.get("share_crit")
    elif action == "critique":
        start_critique()
    elif action == "crit_lesson":
        c = (STATE.get("runs") or [{}])[-1].get("critique") or {}
        store = agent.lesson_store()
        if store and c.get("guide"):
            store.add(c["guide"], "blender", f"critique by {c['reviewer']['model']}, {c.get('at', '')[:10]}")
            UI["crit_added"] = True
    elif action == "share":
        try:
            r = agent.share_build(include_log=bool(UI.get("share_log")), include_critique=bool(UI.get("share_crit")))
        except Exception as e:
            r = {"ok": False, "leaks": [f"{type(e).__name__}: {e}"]}
        UI["share_msg"] = (f"Saved a build card: {r['dir'].replace(os.path.expanduser('~'), '~')} (card.json and picture.jpg"
                           f"{', run-log.json' if UI.get('share_log') else ''}). "
                           "To add it to the gallery, see gallery/README.md." if r.get("ok") else "Not saved: " + "; ".join(r.get("leaks") or []))
    elif action == "fr_tips":
        UI["tips_open"] = not UI.get("tips_open")
    elif action == "fr_check":
        STATE["setup_retry"] = True
        STATE.update(model="", n_ctx=0, online=None)
        agent.check_online()
    elif action == "fr_demo":
        agent.start_demo()
    elif action == "copy":
        idx, body = arg
        bpy.context.window_manager.clipboard = body
        UI["copied"] = (idx, time.time() + 1.5)


def start_critique(picture=None):
    """Take the viewport picture here (main thread), then ask the reviewer in a thread so Blender stays responsive."""
    import threading
    UI.update(crit_busy=True, crit_err="", crit_added=False)
    try:
        if picture is None and not bpy.app.background:
            picture = agent.t_look(768)
    except Exception:
        picture = None
    objects = len([o for o in bpy.data.objects if o.users_scene])

    def work():
        try:
            r = agent.critique_last(picture, objects)
            if not r.get("ok"):
                UI["crit_err"] = r.get("error") or "no reply"
        except Exception as e:
            UI["crit_err"] = f"{type(e).__name__}: {e}"
        UI["crit_busy"] = False
    threading.Thread(target=work, daemon=True).start()


def click(x, y):
    for x0, y0, x1, y1, action, arg in reversed(UI["hits"]):
        if x0 <= x <= x1 and y0 <= y <= y1:
            if action == "focus":
                return True     # a click in the message box keeps the caret where it is
            do_action(action, arg)
            return True
    return False


class MCP_OT_chat_event(Operator):
    """Mouse and Enter in the chat column (other keys fall through to Blender's text editing)"""
    bl_idname = "mcp_local.chat_event"
    bl_label = "MCP chat input"
    bl_options = {"INTERNAL"}
    kind: EnumProperty(items=[(k, k, "") for k in ("CLICK", "WHEEL_UP", "WHEEL_DOWN", "ENTER", "PASTE")])

    @classmethod
    def poll(cls, ctx):
        return is_chat_space(ctx.space_data)

    def invoke(self, ctx, event):
        s = ctx.preferences.system.ui_scale
        if self.kind == "CLICK":
            click(event.mouse_region_x, event.mouse_region_y)
        elif self.kind == "WHEEL_UP":
            UI["scroll"] = min(UI["max_scroll"], UI["scroll"] + 60 * s)
        elif self.kind == "WHEEL_DOWN":
            UI["scroll"] = max(0.0, UI["scroll"] - 60 * s)
        elif self.kind == "ENTER":
            do_action("send", None)
        elif self.kind == "PASTE" and not paste_pictures(ctx):
            return {"PASS_THROUGH"}     # no picture on the clipboard: Blender pastes the text
        ctx.area.tag_redraw()
        return {"FINISHED"}


class MCP_OT_attach_file(Operator):
    """Attach a picture to the next message (reference for the model)"""
    bl_idname = "mcp_local.attach_file"
    bl_label = "Attach picture"
    bl_options = {"INTERNAL"}
    filepath: StringProperty(subtype="FILE_PATH", options={"SKIP_SAVE"})
    directory: StringProperty(subtype="DIR_PATH", options={"SKIP_SAVE"})
    files: CollectionProperty(type=bpy.types.OperatorFileListElement, options={"SKIP_SAVE"})
    filter_image: BoolProperty(default=True, options={"HIDDEN", "SKIP_SAVE"})
    filter_folder: BoolProperty(default=True, options={"HIDDEN", "SKIP_SAVE"})

    def paths(self):
        names = [f.name for f in self.files if f.name]
        if names and self.directory:
            return [os.path.join(self.directory, n) for n in names]
        return [self.filepath] if self.filepath else []

    def invoke(self, ctx, event):
        if self.paths():                    # a file dropped on the column (MCP_FH_pictures)
            return self.execute(ctx)
        ctx.window_manager.fileselect_add(self)
        return {"RUNNING_MODAL"}

    def execute(self, ctx):
        if agent.TRAY is None:
            return {"CANCELLED"}
        agent.TRAY.add(self.paths())
        for win in ctx.window_manager.windows:
            a = chat_area(win.screen)
            if a:
                a.tag_redraw()
        return {"FINISHED"}


class MCP_FH_pictures(getattr(bpy.types, "FileHandler", object)):
    """Picture files dropped on the chat column are attached to the next message"""
    bl_idname = "MCP_FH_pictures"
    bl_label = "Attach picture to the MCP chat"
    bl_import_operator = "mcp_local.attach_file"
    bl_file_extensions = ".png;.jpg;.jpeg;.webp;.gif;.bmp"

    @classmethod
    def poll_drop(cls, ctx):
        return bool(ctx.area and ctx.area.type == "TEXT_EDITOR" and is_chat_space(ctx.space_data))


class MCP_OT_open_chat(Operator):
    """Open the MCP chat as a full-height column on the left of the window"""
    bl_idname = "mcp_local.open_chat"
    bl_label = "MCP Chat"

    def execute(self, ctx):
        ok = open_chat(ctx.window)
        return {"FINISHED"} if ok else {"CANCELLED"}


def probe_ports(ports, every=10.0):
    """Which profile ports answer /v1/models (background, at most every 10 s)."""
    now = time.time()
    if now - UI.get("probed", 0) < every:
        return
    UI["probed"] = now

    def go():
        import urllib.request
        for port in ports:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/v1/models", timeout=1.5) as r:
                    UI["live"][port] = r.status == 200
            except Exception:
                UI["live"][port] = False
    import threading
    threading.Thread(target=go, daemon=True).start()


class MCP_OT_pick_model(Operator):
    """Point the panel at this measured model profile's port and context preset"""
    bl_idname = "mcp_local.pick_model"
    bl_label = "Use this model"
    bl_options = {"INTERNAL"}
    model_id: StringProperty()

    def execute(self, ctx):
        m = next((x for x in core.profiles().get("models") or [] if x.get("id") == self.model_id), None)
        if not m:
            return {"CANCELLED"}
        p = prefs()
        p.server = f"http://127.0.0.1:{m.get('port')}/v1"
        p.context_preset = core.profile_preset(m)
        STATE.update(model="", n_ctx=0, online=None)
        agent.check_online()
        return {"FINISHED"}


class MCP_PT_settings(Panel):
    bl_idname = "MCP_PT_settings"
    bl_label = "MCP chat settings"
    bl_space_type = "TEXT_EDITOR"
    bl_region_type = "HEADER"
    bl_options = {"INSTANCED"}

    def draw(self, ctx):
        p = prefs()
        col = self.layout.column()
        col.label(text="Agent backend")
        col.row().prop(p, "backend", expand=True)
        col.separator()
        if p.backend == "CLAUDE":
            from . import backends
            col.label(text="Claude Code on your subscription; Blender's tools over a local MCP endpoint")
            col.prop(p, "claude_model", text="Model")
            if not backends.claude_available():
                col.label(text="Claude Code isn't installed", icon="ERROR")
        else:
            models = core.profiles().get("models") or []
            probe_ports([m.get("port") for m in models])
            # Measured on the test PC: elsewhere only the ones running here are worth listing.
            own = bool(core.first_run and core.first_run.providers().get("has_local"))
            models = [m for m in models if own or UI["live"].get(m.get("port"))]
            if models:
                col.label(text="Local model (measured profiles)" if own else "Running here (measured on the test PC)")
                box = col.box().column(align=True)
                for m in models:
                    url = f"http://127.0.0.1:{m.get('port')}/v1"
                    live = UI["live"].get(m.get("port"))
                    row = box.row(align=True)
                    op = row.operator("mcp_local.pick_model", depress=(p.server.rstrip("/") == url),
                                      text=f"{'● ' if live else ''}{m.get('label', m.get('id'))}")
                    op.model_id = m.get("id", "")
                    tok = m.get("tok_s")
                    row.label(text=f":{m.get('port')}" + (f"  {tok} tok/s" if tok else ""))
                col.label(text="● = running. The panel never starts a model.", icon="INFO")
            col.label(text="Model: " + (STATE["model"] or "(not connected)"))
            col.prop(p, "server", text="Server")
            col.prop(p, "thinking")
            col.prop(p, "context_preset", text="Context")
            core.profiles()
            b = core.context_budget(p.context_preset, STATE["n_ctx"])
            col.label(text=f"Working context: {b // 1024}K tokens, compacts at 75%" if b else
                      "Working context: the server's window (unknown yet)")
        col.prop(p, "default_mode")
        col.prop(p, "asset_folder")
        col.prop(p, "asset_cache")
        col.prop(p, "follow_view")
        col.prop(p, "look_check")
        col.prop(p, "allow_system")
        col.prop(p, "auto_open")


class MCP_Prefs(AddonPreferences):
    bl_idname = __name__
    server: StringProperty(name="Server (OpenAI-compatible /v1)", default="http://127.0.0.1:8080/v1")
    thinking: BoolProperty(name="Let the model think (slower, better plans)", default=False)
    allow_system: BoolProperty(name="Allow system access (processes, network, file deletion)", default=False)
    auto_open: BoolProperty(name="Open the chat column in every workspace and file", default=True)
    context_preset: EnumProperty(
        name="Context", default="medium",
        description="Working context for the local model. At 75% the chat is compacted to the progress note",
        items=[("small", "Small", ""), ("medium", "Medium", ""), ("large", "Large", ""),
               ("max", "Max (server window)", "")])
    backend: EnumProperty(name="Agent backend", default="LOCAL", items=[
        ("LOCAL", "Local model", "The local model on Strata / llama.cpp (uses the GPU)"),
        ("CLAUDE", "Claude", "Claude Code on your subscription (runs in the cloud, not on the GPU)")],
        update=lambda self, ctx: (agent.new_chat(), agent.check_online(), None)[-1])
    claude_model: StringProperty(name="Claude model", default="",
                                 description="Empty = Claude Code's default; or e.g. sonnet, opus")
    look_check: BoolProperty(name="Look check", default=True,
                             description="Game asset mode: when the build passes its checks, show the local model "
                                         "the asset and ask whether it looks like the request (needs a vision model)")
    asset_folder: StringProperty(name="Game asset folder", subtype="DIR_PATH", default="",
                                 description="Where Game asset mode saves GLBs when the .blend is not saved. "
                                             "Empty = Documents/Blender Game Assets")
    default_mode: EnumProperty(name="Build mode", default="ask", items=[
        ("ask", "Ask when the request doesn't say", "Show the 'Which kind of build?' card"),
        ("scene", "Scene", "General scenes: build and light"),
        ("game_asset", "Game asset (GLB for three.js)", "One asset under the triangle budget, exported to GLB"),
        ("environment", "Environment", "A whole place: ground, sky, real assets, scatter, camera, GLB")])
    asset_cache: StringProperty(name="Downloaded assets", subtype="DIR_PATH", default="",
                                description="Where Poly Haven downloads are kept. Empty = Documents/Blender Assets/"
                                            "Poly Haven")
    follow_view: BoolProperty(name="Follow the build", default=True,
                              description="Environment mode: after each step the viewport frames the whole scene "
                                          "and shows image textures, so you can watch it grow")

    def draw(self, ctx):
        for p in ("backend", "server", "thinking", "context_preset", "default_mode", "asset_folder", "asset_cache",
                  "follow_view", "claude_model",
                  "allow_system", "auto_open"):
            self.layout.prop(self, p)


# ------------------------------------------------------------ the column ----

def chat_area(screen):
    return next((a for a in screen.areas if a.type == "TEXT_EDITOR" and is_chat_space(a.spaces.active)), None)


def open_chat(win):
    """Split a column off the left of the main 3D View, carry the split down through the editors stacked under it
    (the timeline), join the pieces into one full-height area, and turn it into the chat."""
    scr = win.screen
    if chat_area(scr):
        return True
    views = [a for a in scr.areas if a.type == "VIEW_3D"]
    if not views:
        return False
    v = max(views, key=lambda a: a.width * a.height)
    s = bpy.context.preferences.system.ui_scale
    factor = min(0.4, max(0.12, COL_W * s / max(1, v.width)))
    left_x, width = v.x, v.width
    column = [a for a in scr.areas if a.x == left_x and a.width == width]   # v plus what is stacked with it
    for a in column:
        with bpy.context.temp_override(window=win, screen=scr, area=a):
            bpy.ops.screen.area_split(direction="VERTICAL", factor=factor)
    UI["pending"] = (win, left_x)
    bpy.app.timers.register(_finish_open, first_interval=0.3)
    return True


def _finish_open():
    win, left_x = UI.pop("pending", (None, None))
    if win is None:
        return None
    scr = win.screen
    pieces = sorted((a for a in scr.areas if a.x == left_x), key=lambda a: -a.y)
    if not pieces:
        return None
    for _ in range(len(pieces) - 1):  # join one stacked piece at a time into the tallest (the 3D View's)
        col = [a for a in scr.areas if a.x == left_x]
        if len(col) < 2:
            break
        t = max(col, key=lambda a: a.height)
        p = next(a for a in col if a != t)
        with bpy.context.temp_override(window=win, screen=scr, area=t):
            try:
                bpy.ops.screen.area_join(source_xy=(p.x + p.width // 2, p.y + p.height // 2),
                                         target_xy=(t.x + t.width // 2, t.y + t.height // 2))
            except Exception as e:
                print("mcp chat: join failed:", e)
                break
    left = max((a for a in scr.areas if a.x == left_x), key=lambda a: a.height)
    left.type = "TEXT_EDITOR"
    sp = left.spaces.active
    txt = bpy.data.texts.get(TEXT_NAME) or bpy.data.texts.new(TEXT_NAME)
    sp.text = txt
    for attr in ("show_region_header", "show_region_footer", "show_region_ui", "show_line_numbers",
                 "show_syntax_highlight", "show_line_highlight", "show_margin"):
        try:
            setattr(sp, attr, False)
        except Exception:
            pass
    sp.show_word_wrap = True
    left.tag_redraw()
    return None


def watch():
    """Redraw the column while it changes, and open it once per workspace/file when auto_open is on."""
    agent.pump()
    if not TEX:
        try:
            load_textures()
        except Exception as e:
            print("mcp chat: icons:", e)
    try:
        paths_from_draft()
        load_pictures()
    except Exception as e:
        print("mcp chat: pictures:", e)
    try:
        p = prefs()
    except KeyError:
        return 0.15
    wm = bpy.context.window_manager
    for win in wm.windows:
        a = chat_area(win.screen)
        if a:
            a.tag_redraw()
            UI.setdefault("had_chat", set()).add(win.screen.name)
        elif STATE["busy"] and "pending" not in UI and not bpy.app.background:
            guard_layout(win)
        elif p.auto_open and "pending" not in UI:
            key = (bpy.data.filepath, win.screen.name)
            if key not in UI["opened"]:
                UI["opened"].add(key)
                if not bpy.app.background:
                    open_chat(win)
        if a and time.time() - STATE["checked"] > 15:
            STATE["checked"] = time.time()
            agent.check_online()
    # "Waiting for the GPU" (shared/agent-core first_run.gpu_lock): a small file read every 5 s
    if core.first_run and time.time() - UI.get("gpu_checked", 0) > 5:
        UI["gpu_checked"] = time.time()
        try:
            STATE["gpu_lock"] = core.first_run.gpu_lock()
        except Exception:
            STATE["gpu_lock"] = None
    return 0.15


def guard_layout(win):
    """Lesson 4: the app must never cover the agent's own UI. If the model's code made an editor full screen or
    removed the chat column during a run, put it back and tell the model (in its next tool result)."""
    scr = win.screen
    if scr.show_fullscreen or scr.name.endswith("-nonnormal"):
        area = scr.areas[0] if scr.areas else None
        try:
            with bpy.context.temp_override(window=win, screen=scr, area=area):
                bpy.ops.screen.back_to_previous()
        except Exception as e:
            print("mcp chat: back_to_previous:", e)
            return
        agent.STATE["notes"].append("Your code made an editor full screen; the panel undid it. Do not change "
                                    "the window layout, the chat column must stay visible.")
        agent.log("info", "Put the chat column back (the code went full screen)")
    elif scr.name in UI.get("had_chat", set()):
        UI["opened"].add((bpy.data.filepath, scr.name))
        if open_chat(win):
            agent.STATE["notes"].append("Your code closed the chat column; the panel put it back. Do not change "
                                        "the window layout.")
            agent.log("info", "Put the chat column back (the code closed it)")


@persistent
def on_load(_):
    UI["opened"].clear()
    UI.get("had_chat", set()).clear()


def menu_entry(self, ctx):
    self.layout.operator("mcp_local.open_chat", text="MCP Chat")


KEYMAPS = []
CLASSES = (MCP_Prefs, MCP_OT_chat_event, MCP_OT_attach_file, MCP_OT_open_chat, MCP_OT_pick_model, MCP_PT_settings) \
    + ((MCP_FH_pictures,) if hasattr(bpy.types, "FileHandler") else ())


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    UI["handler"] = bpy.types.SpaceTextEditor.draw_handler_add(draw_chat, (), "WINDOW", "POST_PIXEL")
    kc = bpy.context.window_manager.keyconfigs.addon
    if kc:
        km = kc.keymaps.new(name="Text", space_type="TEXT_EDITOR")
        for ev, kind, kw in (("LEFTMOUSE", "CLICK", {}), ("WHEELUPMOUSE", "WHEEL_UP", {}),
                             ("WHEELDOWNMOUSE", "WHEEL_DOWN", {}), ("RET", "ENTER", {}),
                             ("NUMPAD_ENTER", "ENTER", {}), ("V", "PASTE", {"ctrl": True})):
            kmi = km.keymap_items.new("mcp_local.chat_event", ev, "PRESS", **kw)
            kmi.properties.kind = kind
            KEYMAPS.append((km, kmi))
    bpy.types.VIEW3D_MT_view.append(menu_entry)
    bpy.types.TOPBAR_MT_window.append(menu_entry)
    if not bpy.app.timers.is_registered(watch):
        bpy.app.timers.register(watch, first_interval=0.3, persistent=True)
    if on_load not in bpy.app.handlers.load_post:
        bpy.app.handlers.load_post.append(on_load)


def unregister():
    from . import backends
    backends.stop_server()
    if bpy.app.timers.is_registered(watch):
        bpy.app.timers.unregister(watch)
    if on_load in bpy.app.handlers.load_post:
        bpy.app.handlers.load_post.remove(on_load)
    bpy.types.VIEW3D_MT_view.remove(menu_entry)
    bpy.types.TOPBAR_MT_window.remove(menu_entry)
    for km, kmi in KEYMAPS:
        km.keymap_items.remove(kmi)
    KEYMAPS.clear()
    if UI["handler"] is not None:
        bpy.types.SpaceTextEditor.draw_handler_remove(UI["handler"], "WINDOW")
        UI["handler"] = None
    TEX.clear()
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
