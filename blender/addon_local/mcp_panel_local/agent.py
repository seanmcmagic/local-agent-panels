"""Agent side of the local MCP panel: the OpenAI-compatible loop against the local model, and the Blender tools.
UI-free; the chat column in __init__.py draws LOG and STATE."""

import base64
import io
import json
import os
import queue
import re
import tempfile
import threading
import time
import traceback
import urllib.request
from contextlib import redirect_stdout

import bpy

from . import agent_core as core

LOG = []                 # [(kind, text, tool)] kind: you | agent | tool | error | info
STATE = {"busy": False, "stop": False, "model": "", "online": None, "checked": 0.0, "msgs": [],
         "ctx_used": 0, "n_ctx": 0, "progress": "", "requests": [], "recent": [], "notes": [], "runs": [],
         "calls": [],
         "mode": None,        # build mode for this chat (modes.py); None until the first request picks one
         "mode_card": None}   # {"text", "pick", "deadline", "scene"} while the "Which kind of build?" card waits  # every tool call this chat (name, args, first 2,000 chars of the result) for replays and checks
MAIN_Q = queue.Queue()   # (fn, args, result_box) executed on Blender's main thread
MAX_ROUNDS = 150        # long builds compact as they go (agent_core), so this is a safety net, not the plan
AGENT_ERRORS = []        # tracebacks from run_python, for read_log

SYSTEM = (
    "You are the agent inside the user's live Blender (MCP panel). You build and edit the scene "
    "with tools, the same way the ComfyUI MCP panel's agent edits a ComfyUI graph. "
    "Batch a whole step into ONE run_python call (many objects per call), print() what you made, "
    "then call look to check the viewport before saying you are done. Use bpy only; no network, "
    "no files outside Blender's temp folder unless the user asks. Keep replies short. "
    "Never change Blender's window layout (areas, screens, workspaces, full-screen): the chat column must stay "
    "visible. The viewport stays in Solid shading while you work (the panel resets it); materials still apply. "
    "Sky: use the World's Sky Texture node, or a gradient driven by Texture Coordinate Generated or a view "
    "vector; never Window or Camera coordinates, which only paint the screen and break when the camera moves. "
    "Camera: after placing it, check that the main subject is fully in frame with some margin (the panel tells "
    "you which objects poke out of the camera frame). The skill tool has tested guides; read the matching one "
    "before a big step."
)


def system_prompt():
    from . import modes
    rules = modes.MODES.get(STATE.get("mode") or "scene", {}).get("rules", "")
    return SYSTEM + " " + core.t("split_rule") + " " + core.t("progress_rule") + (" " + rules if rules else "")

BLOCKED = re.compile(r"\b(subprocess|socket|urllib|requests|http\.client|shutil\.rmtree|os\.remove|"
                     r"os\.unlink|os\.system|ctypes|winreg)\b")


def prefs():
    return bpy.context.preferences.addons[__package__].preferences


def log(kind, text, tool=""):
    LOG.append((kind, str(text), tool))
    del LOG[:-80]


def short_model(mid):
    """'Qwen4-35B-A3B-UD-Q4_K_XL.gguf' -> 'Qwen4 35B-A3B'."""
    base = os.path.basename(mid or "").replace(".gguf", "")
    keep = []
    for part in re.split(r"[-_ ]", base):
        if not part or re.match(r"(?i)^(ud|i?q\d.*|f16|bf16|fp\d+|gguf|k|xl|m|s|l|instruct|it)$", part):
            if keep:
                break
            continue
        keep.append(part)
    if not keep:
        return "local model"
    name = keep[0][:1].upper() + keep[0][1:] + (" " + "-".join(keep[1:3]).upper() if len(keep) > 1 else "")
    return name[:22]


# ------------------------------------------------------ main-thread calls ----

def on_main(fn, *args, timeout=120):
    """Run fn on Blender's main thread (bpy is not thread-safe) and wait for it."""
    box = {}
    ev = threading.Event()
    MAIN_Q.put((fn, args, box, ev))
    if not ev.wait(timeout):
        raise TimeoutError("Blender did not answer in time")
    if "err" in box:
        raise RuntimeError(box["err"])
    return box.get("val")


def pump():
    card = STATE.get("mode_card")
    if card and time.time() >= card["deadline"]:
        confirm_mode()
    while True:
        try:
            fn, args, box, ev = MAIN_Q.get_nowait()
        except queue.Empty:
            break
        try:
            box["val"] = fn(*args)
        except Exception as e:
            box["err"] = f"{type(e).__name__}: {e}"
        ev.set()
    return 0.15


# ----------------------------------------------------------------- tools ----

def t_run_python(code):
    if BLOCKED.search(code) and not prefs().allow_system:
        return ("Refused: this code reaches outside Blender (process, network or file deletion). "
                "Ask the user to enable 'Allow system access' in the panel settings.")
    buf = io.StringIO()
    ns = {"bpy": bpy, "__name__": "__mcp__"}
    try:
        with redirect_stdout(buf):
            exec(compile(code, "<mcp>", "exec"), ns)
        out = buf.getvalue()
        return (out[-4000:] or "(ran, printed nothing)")
    except Exception as e:
        err = traceback.format_exc()[-2500:]
        line = failing_line(e, code)
        if line:
            err += "\n" + line
        AGENT_ERRORS.append(err[-800:])
        del AGENT_ERRORS[:-10]
        return (buf.getvalue()[-2000:] + "\nERROR:\n" + err)


SKILLS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "skills")


def skills():
    """{name: (summary, path)} for skills/*.md; the first line reads '# name: summary'."""
    found = {}
    for fn in sorted(os.listdir(SKILLS_DIR)) if os.path.isdir(SKILLS_DIR) else []:
        if fn.endswith(".md"):
            path = os.path.join(SKILLS_DIR, fn)
            with open(path, encoding="utf-8") as f:
                head = f.readline().lstrip("# ").strip()
            found[fn[:-3]] = (head.split(":", 1)[-1].strip(), path)
    return found


def t_skill(name):
    have = skills()
    if not name:
        return "Guides (read one with skill name=...):\n" + "\n".join(f"- {k}: {v[0]}" for k, v in have.items())
    key = name.strip().lower().removesuffix(".md")
    if key not in have:
        return f"No guide called '{name}'. Guides: " + ", ".join(have)
    with open(have[key][1], encoding="utf-8") as f:
        return f.read()


def failing_line(exc, code):
    """'(line 4: bpy.ops.mesh.foo())' for the deepest frame inside the model's own code."""
    lines = code.splitlines()
    n = None
    tb = exc.__traceback__
    while tb is not None:
        if tb.tb_frame.f_code.co_filename == "<mcp>":
            n = tb.tb_lineno
        tb = tb.tb_next
    if n is None and isinstance(exc, SyntaxError) and exc.filename == "<mcp>":
        n = exc.lineno
    if n and 1 <= n <= len(lines):
        return f"(line {n}: {lines[n - 1].strip()[:160]})"
    return ""


def t_scene():
    objs = bpy.context.scene.objects
    lines = [f"{len(objs)} objects in scene '{bpy.context.scene.name}':"]
    for o in list(objs)[:80]:
        loc = ", ".join(f"{v:.2f}" for v in o.location)
        lines.append(f"- {o.name} ({o.type}) at ({loc})")
    cam = bpy.context.scene.camera
    lines.append(f"scene camera: {cam.name if cam else 'none'}; frames {bpy.context.scene.frame_start}-"
                 f"{bpy.context.scene.frame_end}")
    return "\n".join(lines)


def t_log(n=40):
    """Blender's report log (wm.reports: what the Info editor and status bar show, from UI actions) plus the
    errors this agent's own run_python calls hit. Operators called from Python don't add to wm.reports."""
    lines = []
    for r in list(bpy.context.window_manager.reports)[-n:]:
        kind = getattr(r, "type", "") or ""
        msg = getattr(r, "message", "") or str(r)
        lines.append(f"{kind}: {msg}" if kind else msg)
    out = "Blender reports:\n" + ("\n".join(lines) if lines else "(none)")
    if AGENT_ERRORS:
        out += "\n\nErrors from run_python in this chat (newest last):\n" + "\n---\n".join(AGENT_ERRORS[-3:])
    return out


def t_look(max_size=768):
    """Offscreen-draw the first 3D viewport (works with Blender minimised). Returns a JPEG data URI."""
    import gpu
    import numpy as np
    # Timers run without a window in context, so find the viewport through the window manager.
    space = region = None
    for win in bpy.context.window_manager.windows:
        for a in win.screen.areas:
            if a.type == "VIEW_3D":
                space = a.spaces.active
                region = next(r for r in a.regions if r.type == "WINDOW")
                break
        if space:
            break
    if not space:
        raise RuntimeError("no 3D viewport")
    w, h = region.width, region.height
    s = min(1.0, max_size / max(w, h))
    w, h = max(1, int(w * s)), max(1, int(h * s))
    off = gpu.types.GPUOffScreen(w, h)
    try:
        r3d = space.region_3d
        off.draw_view3d(bpy.context.scene, bpy.context.view_layer, space, region,
                        r3d.view_matrix, r3d.window_matrix, do_color_management=True)
        buf = off.texture_color.read()
    finally:
        off.free()
    buf.dimensions = w * h * 4
    px = np.asarray(buf, dtype=np.float32) / 255.0
    rgb = px.reshape(-1, 4)[:, :3]
    STATE["look_flat"] = bool(rgb.std(axis=0).max() < 0.01)
    img = bpy.data.images.new("mcp_look", w, h, alpha=True)
    path = os.path.join(tempfile.gettempdir(), "mcp_panel_look.jpg")
    try:
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = path
        img.file_format = "JPEG"
        img.save()
    finally:
        bpy.data.images.remove(img)
    with open(path, "rb") as f:
        return "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()


SKILL_DESC = ("The panel's Blender guides with tested code: call with no name to list them, or with a name to "
              "read one. Read build-a-scene before a whole scene, and the matching guide before sky, camera, "
              "materials, modeling, lighting/render, imported assets or GLB export work.")

TOOLS = [
    {"type": "function", "function": {
        "name": "skill", "description": SKILL_DESC,
        "parameters": {"type": "object", "properties": {"name": {"type": "string",
                       "description": "A guide name from the list, e.g. camera-framing. Leave out to list."}}}}},
    {"type": "function", "function": {
        "name": "run_python", "description": "Run Python (bpy) in the user's live Blender. Returns what it printed, "
        "or the traceback. Batch a whole step into one call.",
        "parameters": {"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]}}},
    {"type": "function", "function": {
        "name": "get_scene", "description": "List the scene's objects, their types and positions, and the camera.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "look", "description": "See the current 3D viewport as an image. Use it to check your work.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "read_log", "description": "Read Blender's report log (errors, warnings, operator messages).",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "progress", "description": "Replace your progress note (markdown): the goal, stages with [x] done / "
        "[ ] not done, the current stage, known bugs, key object names. Keep it short. It is what you continue "
        "from if the conversation is compacted.",
        "parameters": {"type": "object", "properties": {"text": {"type": "string", "description": "The whole note."}},
                       "required": ["text"]}}},
]


def call_tool(name, args):
    """Run one panel tool for any backend (the local loop or the MCP endpoint) and add its activity card.
    Returns (text for the model, image data URI or None)."""
    img = None
    STATE["calls"].append({"name": name, "args": args, "t": round(time.time(), 2)})
    try:
        if name == "run_python":
            out = on_main(t_run_python, args.get("code", ""))
            ok = "ERROR:" not in out and not out.startswith("Refused")
            last = out.strip().splitlines()[-1][:70] if out.strip() else ""
            log("tool" if ok else "error", f"Ran Python: {last}", name)
            notes = on_main(after_python)
            if STATE.get("mode") == "game_asset":
                from . import modes
                notes += on_main(modes.running_notes, STATE)
            if notes:
                out += "\n\nPanel checks:\n- " + "\n- ".join(notes)
        elif name == "skill":
            out = t_skill(str(args.get("name") or ""))
            log("tool", f"Read the guide: {args.get('name')}" if args.get("name") else "Listed the guides", name)
        elif name == "get_scene":
            out = on_main(t_scene)
            log("tool", "Read the scene", name)
        elif name == "look":
            img = on_main(t_look)
            out = "Viewport image attached."
            if STATE.get("look_flat"):
                out += (" The image is one flat colour: the view is probably inside an object or looking at "
                        "nothing. Move the view or the objects before judging the result.")
            log("tool", "Looked at the viewport", name)
        elif name == "read_log":
            out = on_main(t_log)
            log("tool", "Read Blender's log", name)
        elif name == "progress":
            STATE["progress"] = str(args.get("text") or "")[:8000]
            out = json.dumps({"ok": True, "saved_chars": len(STATE["progress"])})
            done, total = core.stage_count(STATE["progress"])
            log("tool", f"Updated the build plan ({done} of {total} stages done)" if total else
                "Updated the build plan", name)
        else:
            out = f"Unknown tool {name}"
            log("error", out, name)
    except Exception as e:
        out = f"Tool failed: {e}"
        log("error", out[:120], name)
    return out, img


# ---------------------------------------------------------------- agent ----

def api(path, body=None, timeout=900, root=False):
    base = prefs().server.rstrip("/")
    if root:  # llama.cpp's /props lives beside /v1, not under it
        base = re.sub(r"/v1$", "", base)
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data, method="GET" if body is None else "POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def check_online():
    if prefs().backend == "CLAUDE":
        from . import backends
        STATE["online"] = backends.claude_available()
        STATE["n_ctx"] = 200000
        STATE["checked"] = time.time()
        return

    def go():
        try:
            d = api("/models", timeout=4)
            m0 = (d.get("data") or [{}])[0]
            STATE["model"] = m0.get("id", "local model")
            STATE["n_ctx"] = STATE["n_ctx"] or int(m0.get("context_length") or m0.get("max_model_len") or 0)
            STATE["online"] = True
            if not STATE["n_ctx"]:
                try:
                    p = api("/props", timeout=4, root=True)
                    STATE["n_ctx"] = int((p.get("default_generation_settings") or {}).get("n_ctx")
                                         or p.get("n_ctx") or 0)
                except Exception:
                    pass
        except Exception:
            STATE["online"] = False
        STATE["checked"] = time.time()
    threading.Thread(target=go, daemon=True).start()


CUT_OFF = core.CUTOFF_RX


def is_error(out):
    return out.startswith(("Tool failed", "Unknown tool", "Refused")) or "\nERROR:\n" in out


def http_detail(e):
    try:
        return e.read().decode("utf-8", "replace")[:800]
    except Exception:
        return ""


def solid_shading(on):
    """Lesson 7: a GPU-heavy viewport next to the local model pushes it into VRAM spill. Material / Rendered
    previews go to Solid while the local model works and come back after."""
    if on:
        saved = []
        for win in bpy.context.window_manager.windows:
            for a in win.screen.areas:
                if a.type == "VIEW_3D":
                    sh = a.spaces.active.shading
                    if sh.type in ("MATERIAL", "RENDERED"):
                        saved.append((a.spaces.active, sh.type))
                        sh.type = "SOLID"
        STATE["shading"] = saved
        STATE["solid_lock"] = True
    else:
        STATE.pop("solid_lock", None)
        for space, kind in STATE.pop("shading", []):
            try:
                space.shading.type = kind
            except Exception:
                pass


def _view3d_spaces():
    screens = [w.screen for w in bpy.context.window_manager.windows] or list(bpy.data.screens)
    return [a.spaces.active for sc in screens for a in sc.areas if a.type == "VIEW_3D"]


def after_python():
    """Checks after every run_python (main thread). Returns notes for the model; empty when all is well.
    1. While the local model works, any viewport it switched to Material / Rendered goes back to Solid.
    2. A world gradient driven by Window/Camera coordinates paints the screen, not the sky.
    3. When the camera moved, name the objects whose top pokes out of its frame."""
    notes = []
    if STATE.get("solid_lock"):
        changed = 0
        for sp in _view3d_spaces():
            if sp.shading.type in ("MATERIAL", "RENDERED"):
                sp.shading.type = "SOLID"
                changed += 1
        if changed:
            notes.append("The panel set the viewport back to Solid shading: it stays Solid while you work, to keep "
                         "GPU memory for the model. Materials still apply; don't switch it again.")
    sc = bpy.context.scene
    w = sc.world
    if w and w.use_nodes and w.node_tree:
        if any(l.from_node.type == "TEX_COORD" and l.from_socket.name in ("Window", "Camera") for l in w.node_tree.links):
            notes.append("The World uses Window/Camera texture coordinates, so the 'sky' is painted on the screen and "
                         "changes with the framing. Use a Sky Texture node or Generated coordinates instead.")
    cam = sc.camera
    if cam:
        key = tuple(round(v, 3) for row in cam.matrix_world for v in row) + (round(cam.data.lens, 2),)
        if key != STATE.get("cam_key"):
            STATE["cam_key"] = key
            out = frame_misses(sc, cam)
            if out:
                notes.append("Not fully in the camera frame: " + ", ".join(out[:6]) +
                             ". Move or aim the camera (or widen the lens) so the main subject fits with margin.")
    return notes


def frame_misses(sc, cam, margin=0.03):
    """Main objects (not flat ground or water planes, not numbered sets of props) whose top-centre falls outside the camera
    frame or behind it."""
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    miss = []
    solid = [o for o in sc.objects if o.type == "MESH" and not o.hide_render
             and o.dimensions.z >= 0.05 * max(o.dimensions.x, o.dimensions.y, 1e-6)]
    # Scattered props come as numbered sets (Rock_0..Rock_7, Grass.001..): three or more of one base name.
    base = lambda n: re.sub(r"([._]\d+)+$", "", n)  # noqa: E731
    counts = {}
    for o in solid:
        counts[base(o.name)] = counts.get(base(o.name), 0) + 1
    for o in solid:
        if counts[base(o.name)] >= 3:
            continue
        lo = o.matrix_world @ Vector(o.bound_box[0])
        hi = o.matrix_world @ Vector(o.bound_box[6])
        if all(min(lo[i], hi[i]) <= cam.location[i] <= max(lo[i], hi[i]) for i in range(3)):
            continue  # an enclosing backdrop (sky sphere, room) around the camera is never "in frame"
        corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
        top = max(c.z for c in corners)
        mid = sum(corners, Vector()) / 8
        p = world_to_camera_view(sc, cam, Vector((mid.x, mid.y, top)))
        if p.z <= 0 or not (margin <= p.x <= 1 - margin and margin <= p.y <= 1 - margin):
            miss.append(o.name)
    return miss


def scene_state():
    try:
        return on_main(t_scene)[:6000]
    except Exception:
        return ""


def refresh_progress(msgs, run):
    """Before compacting, have the model rewrite its note with finished stages ticked (same messages, so the
    server reuses its prompt cache)."""
    if not STATE["progress"]:
        return
    try:
        r = api("/chat/completions", {"model": STATE["model"] or "local",
                                      "messages": msgs + [{"role": "user", "content": core.t("progress_refresh")}],
                                      "tools": TOOLS, "tool_choice": "none", "temperature": 0.2, "max_tokens": 1500,
                                      "chat_template_kwargs": {"enable_thinking": False}})
        note = re.sub(r"<think>.*?</think>", "", r["choices"][0]["message"].get("content") or "", flags=re.S).strip()
        if re.search(r"\[[ xX]\]", note):
            STATE["progress"] = note[:8000]
            run["progress_refreshes"] = run.get("progress_refreshes", 0) + 1
    except Exception:
        pass


def agent_run(text):
    msgs = STATE["msgs"]
    if not msgs:
        msgs.append({"role": "system", "content": system_prompt()})
    STATE["requests"].append(text)
    notes = STATE["notes"][:]
    STATE["notes"].clear()
    msgs.append({"role": "user", "content": (f"({' '.join(notes)})\n\n" if notes else "") + text})
    run = {"request": text, "started": time.time(), "rounds": 0, "cutoffs": 0, "compactions": [], "ok": False}
    STATE["runs"].append(run)
    last_err, same = None, 0
    since_progress = 0
    stall_guard = {}  # lesson 10: rounds on one stage without a newly ticked [x]
    try:
        on_main(solid_shading, True)
    except Exception:
        pass
    try:
        for _ in range(MAX_ROUNDS):
            if STATE["stop"]:
                log("info", "Stopped")
                break
            core.profiles()  # tuned profiles set the preset sizes (shared/agent-core README, Budget)
            budget = core.context_budget(prefs().context_preset, STATE["n_ctx"])
            body = {"model": STATE["model"] or "local", "messages": msgs, "tools": TOOLS, "temperature": 0.6,
                    "max_tokens": core.reply_limit(12288, budget, STATE["ctx_used"])}
            if not prefs().thinking:
                body["chat_template_kwargs"] = {"enable_thinking": False}
            t_round = time.time()
            try:
                resp = api("/chat/completions", body)
            except Exception as e:  # lesson 1: a reply cut off mid tool call is recoverable
                detail = f"{e} {http_detail(e) if hasattr(e, 'read') else ''}"
                if not CUT_OFF.search(detail) or run["cutoffs"] >= 3:
                    raise
                run["cutoffs"] += 1
                msgs.append({"role": "user", "content": core.t("cutoff", max_tokens=body["max_tokens"])})
                log("info", core.t("cutoff_notice"))
                continue
            run["rounds"] += 1
            u = resp.get("usage") or {}
            tm = resp.get("timings") or {}
            run.setdefault("round_stats", []).append({
                "s": round(time.time() - t_round, 2), "prompt": u.get("prompt_tokens"), "completion": u.get("completion_tokens"),
                "decode_tok_s": tm.get("predicted_per_second"), "prompt_tok_s": tm.get("prompt_per_second")})
            STATE["ctx_used"] = int(u.get("prompt_tokens", 0)) + int(u.get("completion_tokens", 0))
            m = resp["choices"][0]["message"]
            calls = m.get("tool_calls") or []
            msgs.append({k: v for k, v in m.items() if k in ("role", "content", "tool_calls")})
            reply = re.sub(r"<think>.*?</think>", "", m.get("content") or "", flags=re.S).strip()
            if reply:
                log("agent", reply)
            if not calls:
                if STATE.get("mode") == "game_asset" and game_asset_finish(msgs, run):
                    continue  # the model was asked to fix what the end-of-build check found
                run["ok"] = True
                break
            images, stuck = [], False
            for c in calls:
                name = c["function"]["name"]
                try:
                    args = json.loads(c["function"].get("arguments") or "{}")
                except Exception:
                    args = {}
                out, img = call_tool(name, args)
                if img:
                    images.append(img)
                if name == "progress":
                    since_progress = -1
                if is_error(out):  # lesson 2: the same failing call again and again
                    key = out[-600:]
                    same = same + 1 if key == last_err else 1
                    last_err = key
                    if same >= 2:
                        out += "\n" + core.t("same_error", n=same)
                    if same >= 6:
                        stuck = True
                else:
                    last_err, same = None, 0
                STATE["recent"] = (STATE["recent"] + [f"{name}: {out[:600]}"])[-6:]
                if STATE["notes"]:  # e.g. the chat column was closed by the model's code
                    out += "\n(" + " ".join(STATE["notes"]) + ")"
                    STATE["notes"].clear()
                msgs.append({"role": "tool", "tool_call_id": c.get("id", name), "content": out})
            for uri in images:
                msgs.append({"role": "user", "content": [
                    {"type": "text", "text": "Current viewport:"},
                    {"type": "image_url", "image_url": {"url": uri}}]})
            if stuck:
                run["stuck"] = last_err[:300]
                log("error", core.t("stuck_notice"))
                break
            stall = core.stage_stall(STATE["progress"], stall_guard, run["rounds"])
            if stall != "ok":
                kw = core.stall_vars(STATE["progress"], stall_guard)
                if stall == "warn":
                    run.setdefault("stall_warns", []).append(run["rounds"])
                    last = next((mm for mm in reversed(msgs) if mm.get("role") == "tool"), None)
                    if last is not None:
                        last["content"] += "\n" + core.t("stage_stall", **kw)
                else:
                    run["stalled"] = run["rounds"]
                    log("error", core.t("stage_stall_notice", **kw))
                    break
            # lesson 3: remind the model to tick its stages every 6 rounds without a progress update
            since_progress += 1
            if STATE["progress"] and since_progress >= 6 and since_progress % 6 == 0:
                last = next((mm for mm in reversed(msgs) if mm.get("role") == "tool"), None)
                if last is not None:
                    last["content"] += "\n" + core.t("progress_reminder")
            # auto-compact at 75% of the budget, then carry on in the same run
            if core.should_compact(STATE["ctx_used"], budget):
                refresh_progress(msgs, run)
                before = len(msgs)
                new = core.compact_messages(system_prompt(), "\n\nThen: ".join(STATE["requests"]),
                                            STATE["progress"], scene_state(), STATE["recent"])
                msgs[:] = new
                run["compactions"].append({"round": run["rounds"], "tokens_before": STATE["ctx_used"],
                                           "budget": budget, "messages_before": before,
                                           "messages_after": len(msgs)})
                STATE["ctx_used"] = 0
                since_progress = 0
                log("info", core.compact_notice(STATE["progress"]))
        else:
            log("info", f"Stopped after {MAX_ROUNDS} tool rounds")
    except Exception as e:
        run["error"] = f"{type(e).__name__}: {e}"
        log("error", run["error"][:200])
    finally:
        run["seconds"] = round(time.time() - run["started"], 1)
        # keep the context small: only the newest picture stays in the history
        for mm in msgs[:-2]:
            if isinstance(mm.get("content"), list):
                mm["content"] = "(earlier viewport image)"
        try:
            on_main(solid_shading, False, timeout=10)
        except Exception:
            pass
        STATE["busy"] = False


def shoot_look(turn=0):
    """Frame the asset (three-quarter view, turned `turn` degrees), draw the viewport, put the user's view back.
    Returns (data URI, JPEG bytes). Runs on the main thread."""
    from . import modes
    saved = modes.frame_for_review(turn)
    try:
        uri = t_look(768)
    finally:
        modes.restore_view(saved)
    return uri, base64.b64decode(uri.split(",", 1)[1])


LOOK_SHOOT = shoot_look   # tests swap in saved images


def look_check(request, turn=0):
    """Show the model the finished asset once and ask whether it looks like the request. Local backend only.
    Returns {"looks_like": bool|None, "wrong": [...], "raw": text, "seconds": s, "turn": deg, "jpeg": bytes}."""
    from . import modes
    if bpy.app.background and LOOK_SHOOT is shoot_look:
        raise RuntimeError("no window to look through (background run)")
    t0 = time.time()
    uri, jpeg = on_main(LOOK_SHOOT, turn)
    body = {"model": STATE["model"] or "local", "temperature": 0.1, "max_tokens": 600,
            "chat_template_kwargs": {"enable_thinking": False},
            "messages": [{"role": "user", "content": [
                {"type": "text", "text": modes.LOOK_PROMPT.format(req=request[:300])},
                {"type": "image_url", "image_url": {"url": uri}}]}]}
    r = api("/chat/completions", body, timeout=180)
    raw = r["choices"][0]["message"].get("content") or ""
    ok, wrong = modes.parse_look(raw)
    return {"looks_like": ok, "wrong": wrong, "raw": raw[-800:], "seconds": round(time.time() - t0, 1),
            "turn": turn, "jpeg": jpeg}


def look_dir():
    """Where look images and replies are kept: the test harness's run folder, else _looks beside the GLBs."""
    from . import modes
    d = STATE.get("look_dir") or os.path.join(on_main(modes.export_folder, getattr(prefs(), "asset_folder", "")),
                                              "_looks")
    os.makedirs(d, exist_ok=True)
    return d


def save_look(look, run, request):
    """Write look_<n>.jpg (the exact image the model saw) and look_<n>.json (its reply) and drop the bytes."""
    n = run["look_n"] = run.get("look_n", 0) + 1
    d = look_dir()
    stem = os.path.join(d, f"look_{n}")
    with open(stem + ".jpg", "wb") as f:
        f.write(look.pop("jpeg", b""))
    rec = {"n": n, "request": request, **look}
    with open(stem + ".json", "w", encoding="utf-8") as f:
        json.dump(rec, f, indent=1)
    look["image"], look["reply"] = stem + ".jpg", stem + ".json"
    return look


def look_verdict(request, run):
    """One look; on "doesn't look like it", a second look from another angle. Only two fails count.
    Returns {"looks_like", "wrong", "looks": [...], "disagreement": bool}."""
    first = save_look(look_check(request, 0), run, request)
    looks = [first]
    if first["looks_like"] is not False:
        return {"looks_like": first["looks_like"], "wrong": [], "looks": looks, "disagreement": False}
    second = save_look(look_check(request, 120), run, request)
    looks.append(second)
    if second["looks_like"] is False:
        wrong = second["wrong"] + [w for w in first["wrong"] if w not in second["wrong"]]
        return {"looks_like": False, "wrong": wrong[:5], "looks": looks, "disagreement": False}
    run.setdefault("look_disagreements", []).append({"first": first["wrong"], "second": second["looks_like"],
                                                     "images": [first["image"], second["image"]]})
    log("info", "Look check: the first look found a problem, a second look from another angle did not; "
        "not counted (" + "; ".join(first["wrong"])[:160] + ")")
    return {"looks_like": second["looks_like"], "wrong": [], "looks": looks, "disagreement": True}


def game_asset_finish(msgs, run):
    """End-of-build check in game-asset mode. Returns True when the model should go on fixing (at most twice)."""
    from . import modes
    try:
        folder = on_main(modes.export_folder, getattr(prefs(), "asset_folder", ""))
        problems, rep = on_main(modes.finish_check, folder, STATE.setdefault("ga_exports", set()), timeout=180)
    except Exception as e:
        problems, rep = [f"Export check failed: {e}"], {}
    if not problems and prefs().backend != "CLAUDE" and getattr(prefs(), "look_check", True):
        try:
            rep["look"] = look = look_verdict(STATE["requests"][0] if STATE["requests"] else "", run)
            log("tool", f"Looked at the asset: {'looks right' if look['looks_like'] else 'something looks wrong'}"
                + ("" if look["looks_like"] is not None else " (no clear answer)")
                + (f" ({len(look['looks'])} looks)" if len(look["looks"]) > 1 else ""), "look")
            if look["looks_like"] is False:
                problems = [f"Look check: it does not look like what was asked. {w}" for w in look["wrong"]] or \
                           ["Look check: it does not look like what was asked. Look at it and fix what is wrong."]
        except Exception as e:  # a model without vision, a busy server: never block the finish on this
            rep["look"] = {"error": f"{type(e).__name__}: {e}"[:200]}
    run.setdefault("ga_checks", []).append({"problems": problems, "report": rep})
    tries = len(run["ga_checks"])
    if problems and tries <= 2:
        log("error", f"Game asset check: {len(problems)} to fix, sent back to the model", "check")
        msgs.append({"role": "user", "content": "Game-asset check before you finish:\n- " + "\n- ".join(problems) +
                     "\nFix these, then finish."})
        return True
    if problems:
        log("error", f"Game asset check: {len(problems)} still open: " + " ".join(problems)[:300], "check")
    else:
        r = rep.get("reimport", {})
        log("tool", f"Game asset OK: {rep.get('triangles', 0):,} triangles, {r.get('materials', 0)} material{'' if r.get('materials') == 1 else 's'}, "
            f"re-imported {r.get('meshes', 0)} meshes", "check")
    if rep.get("glb"):
        log("file", rep["glb"])  # drawn with an "Open folder" button
    return False


def send(text):
    """Start a turn. Returns False if the agent is busy or the mode card is waiting.
    The first request of a chat picks a build mode: named in the request (or the default in settings) starts at
    once; otherwise the "Which kind of build?" card shows and starts with its pick after modes.CARD_WAIT s."""
    from . import modes
    text = (text or "").strip()
    if not text or STATE["busy"] or STATE["mode_card"]:
        return False
    if STATE["mode"] is None:
        mode, named = modes.guess(text)
        default = getattr(prefs(), "default_mode", "ask")
        if not named and default != "ask":
            mode, named, why = default, True, "your default"
        else:
            why = "from your request"
        log("you", text)
        if named:
            STATE["mode"] = mode
            log("info", f"Mode: {modes.MODES[mode]['label']} ({why})")
        else:
            STATE["mode_card"] = {"text": text, "pick": mode, "deadline": time.time() + modes.CARD_WAIT,
                                  "scene": "keep"}
            log("modecard", "")
            return True
    else:
        log("you", text)
    _start(text)
    return True


def confirm_mode(always=False):
    """Main thread: start the waiting request in the card's mode (the card's own button, or its timer)."""
    from . import modes
    card = STATE["mode_card"]
    if not card:
        return False
    mode = card["pick"]
    note = ""
    if card["scene"] == "empty" and modes.scene_kind() in ("default", "empty"):
        modes.clear_scene()
        note = ", started from an empty scene"
    if always:
        try:
            prefs().default_mode = mode
        except Exception:
            pass
    STATE.update(mode=mode, mode_card=None)
    for i, (kind, _b, _t) in enumerate(LOG):
        if kind == "modecard":
            LOG[i] = ("info", f"Mode: {modes.MODES[mode]['label']}{note}", "")
    _start(card["text"])
    return True


def _start(text):
    STATE.update(busy=True, stop=False)
    if prefs().backend == "CLAUDE":
        from . import backends, modes
        rules = modes.MODES.get(STATE["mode"] or "scene", {}).get("rules", "")
        first = not backends.CLAUDE.get("session")
        threading.Thread(target=backends.claude_run, args=((rules + "\n\n" + text) if rules and first else text,),
                         daemon=True).start()
    else:
        threading.Thread(target=agent_run, args=(text,), daemon=True).start()


def new_chat():
    if STATE["busy"]:
        return False
    STATE["msgs"].clear()
    STATE["ctx_used"] = 0
    STATE.update(progress="", requests=[], recent=[], notes=[], calls=[], mode=None, mode_card=None, ga_exports=set())
    LOG.clear()
    from . import backends
    backends.new_chat()
    return True
