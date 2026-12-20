bl_info = {
    "name": "Claude Panel",
    "author": "McMagic",
    "version": (0, 3, 0),
    "blender": (4, 0, 0),
    "location": "View3D > Sidebar (N) > Claude",
    "description": "Claude inside Blender. Own mode spawns a Blender-scoped agent via the "
                   "claude-web-rig bridge; Attached mode mirrors a ComfyUI panel session.",
    "category": "Interface",
}

# ---------------------------------------------------------------------------
# Thin client for comfyui-mcp's ui-bridge (default ws://127.0.0.1:9182).
#
# Protocol (from dist/services/ui-bridge.js):
#   inbound  : hello | list_tabs | attach_tab | detach_tab | user_message
#   outbound : tab_list | tab_attached | mailbox_flush
#
# We connect as a HEADLESS VIEWER and attach to a desktop tab. We never hello
# under someone else's tab_id — the source is explicit that doing so would
# bypass attach_tab's authoritative stamping. Token always travels as ?token=,
# which is what verifyClient checks.
#
# No third-party deps: Blender ships no websocket lib, so RFC-6455 is done by
# hand below. That keeps install to "drop in one file".
# ---------------------------------------------------------------------------

import base64
import json
import os
import queue
import math
import socket
import struct
import tempfile
import time
import urllib.parse
import threading
import urllib.request
import uuid

import bpy
from bpy.props import BoolProperty, EnumProperty, StringProperty
from bpy.types import AddonPreferences, Operator, Panel
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

# --------------------------------------------------------------------- socket


class WS:
    """Minimal RFC-6455 text-frame client. Blocking reads live on a thread."""

    def __init__(self, host, port, token, path="/"):
        self.sock = socket.create_connection((host, port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        target = f"{path}?token={token}" if token else path
        req = (
            f"GET {target} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())

        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("bridge closed during handshake")
            buf += chunk
        head = buf.split(b"\r\n\r\n", 1)[0].decode(errors="replace")
        if "101" not in head.split("\r\n")[0]:
            # 401 here almost always means a stale or wrong pairing token.
            raise ConnectionError(f"handshake rejected: {head.splitlines()[0]}")
        self._rest = buf.split(b"\r\n\r\n", 1)[1]
        self.sock.settimeout(0.25)

    # -- framing ------------------------------------------------------------
    def send(self, obj):
        payload = json.dumps(obj).encode()
        header = bytearray([0x81])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 1 << 16:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        mask = os.urandom(4)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def _read(self, n):
        while len(self._rest) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("closed")
            self._rest += chunk
        out, self._rest = self._rest[:n], self._rest[n:]
        return out

    def recv(self):
        """Return one decoded JSON message, or None on a non-text frame."""
        b0, b1 = self._read(2)
        opcode = b0 & 0x0F
        length = b1 & 0x7F
        if length == 126:
            length = struct.unpack(">H", self._read(2))[0]
        elif length == 127:
            length = struct.unpack(">Q", self._read(8))[0]
        data = self._read(length) if length else b""
        if opcode == 0x8:
            raise ConnectionError("bridge sent close")
        if opcode == 0x9:  # ping -> pong
            self.sock.sendall(b"\x8a\x80" + os.urandom(4))
            return None
        if opcode != 0x1:
            return None
        try:
            return json.loads(data.decode())
        except Exception:
            return None

    def close(self):
        try:
            self.sock.close()
        except Exception:
            pass


# ---------------------------------------------------------------- connection

class Bridge:
    """Owns the socket + reader thread. UI polls `inbox` on a timer."""

    def __init__(self):
        self.ws = None
        self.thread = None
        self.inbox = queue.Queue()
        self.tabs = []
        self.attached = None
        self.status = "disconnected"
        self._stop = threading.Event()
        self.cid = uuid.uuid4().hex[:12]

    @property
    def connected(self):
        return self.ws is not None

    def connect(self, host, port, token):
        self.disconnect()
        self._stop.clear()
        self.ws = WS(host, int(port), token)
        # Announce ourselves as a headless viewer — NOT as a desktop tab.
        self.ws.send({"type": "hello", "headless": True, "cid": self.cid})
        self.ws.send({"type": "list_tabs", "cid": self.cid})
        self.status = "connected — listing tabs"
        self.thread = threading.Thread(target=self._pump, daemon=True)
        self.thread.start()

    def _pump(self):
        while not self._stop.is_set() and self.ws:
            try:
                msg = self.ws.recv()
                if msg:
                    self.inbox.put(msg)
            except socket.timeout:
                continue
            except Exception as e:
                self.inbox.put({"type": "_error", "text": str(e)})
                break

    def attach(self, tab_id):
        # Field is target_tab_id, NOT tab_id. The bridge validates the target is a
        # real, non-headless desktop tab — a viewer cannot mirror another viewer.
        self.ws.send({"type": "attach_tab", "target_tab_id": tab_id, "cid": self.cid})

    def say(self, text):
        self.ws.send({"type": "user_message", "text": text, "cid": self.cid})

    def disconnect(self):
        self._stop.set()
        if self.ws:
            try:
                self.ws.send({"type": "detach_tab", "cid": self.cid})
            except Exception:
                pass
            self.ws.close()
        self.ws = None
        self.attached = None
        self.status = "disconnected"


BRIDGE = Bridge()
LOG = []          # list[(role, text)]
MAXLOG = 40
QUEUE = []        # messages held back, sent one at a time
TASKS = []        # mirror of the web-rig bridge's scheduled tasks
# All endpoints are overridable so this runs on someone else's machine unchanged.
WEBRIG = os.environ.get("CLAUDE_BRIDGE", "http://127.0.0.1:8791")



# ------------------------------------------------------------------ own mode
#
# The websocket client above is a THIN RELAY: it forwards messages to whatever
# Claude session the ComfyUI panel is running. That means Blender chat dies
# whenever ComfyUI is closed, and the agent on the other end is scoped to
# ComfyUI's tools, not Blender's.
#
# Own mode spawns a BLENDER-SCOPED agent instead, through the claude-web-rig
# bridge's /chat with host="blender". That agent gets mcp__blender-mcp__* and
# drives this Blender session directly. No ComfyUI required.

import threading
import urllib.request


class OwnAgent:
    """Spawns and streams a Blender-scoped Claude agent via the web-rig bridge."""

    def __init__(self):
        self.token = None
        self.out = []          # [(role, text)] drained by the modal pump
        self.busy = False
        self.status = "idle"
        self._stop = False

    def _get_token(self):
        if self.token:
            return self.token
        # /handshake is origin-gated to chrome-extension:// callers OR anything
        # sending no Origin at all — which is us. See the bridge's auth notes.
        with urllib.request.urlopen(f"{WEBRIG}/handshake", timeout=5) as r:
            self.token = json.loads(r.read().decode("utf-8"))["token"]
        return self.token

    def health(self):
        try:
            with urllib.request.urlopen(f"{WEBRIG}/health", timeout=3) as r:
                return json.loads(r.read().decode("utf-8")).get("ok") is True
        except Exception:
            return False

    def send(self, text):
        if self.busy:
            raise RuntimeError("already thinking - press Stop first")
        self._stop = False
        self.busy = True
        self.status = "thinking"
        threading.Thread(target=self._run, args=(text,), daemon=True).start()

    def stop(self):
        self._stop = True
        self.status = "stopping"

    def _run(self, text):
        try:
            body = json.dumps({"host": "blender", "message": text}).encode("utf-8")
            req = urllib.request.Request(
                f"{WEBRIG}/chat", data=body, method="POST",
                headers={"content-type": "application/json",
                         "x-webrig-token": self._get_token()},
            )
            # Stream the NDJSON rather than waiting for the whole reply, so the
            # panel shows tool calls as they happen instead of a long silence.
            with urllib.request.urlopen(req, timeout=900) as r:
                buf = b""
                while not self._stop:
                    chunk = r.read(4096)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\n" in buf:
                        line, buf = buf.split(b"\n", 1)
                        self._event(line)
        except Exception as e:
            self.out.append(("error", str(e)))
        finally:
            self.busy = False
            self.status = "idle"

    def _event(self, line):
        line = line.strip()
        if not line:
            return
        try:
            ev = json.loads(line.decode("utf-8"))
        except Exception:
            return
        t = ev.get("type")
        if t == "assistant":
            for c in (ev.get("message") or {}).get("content") or []:
                if c.get("type") == "text" and c.get("text", "").strip():
                    self.out.append(("claude", c["text"].strip()))
                elif c.get("type") == "tool_use":
                    name = str(c.get("name", "")).replace("mcp__blender-mcp__", "")
                    self.out.append(("tool", f"- {name}"))
        elif t == "stderr":
            txt = (ev.get("text") or "").strip()
            if txt:
                self.out.append(("error", txt[:200]))
        elif t == "fatal":
            self.out.append(("error", ev.get("text", "fatal")))


OWN = OwnAgent()

# The modal pump is a singleton; Own mode has to be able to start it on demand
# because there is no websocket connect step to hang it off.
PUMPING = [False]


def mode_of(ctx):
    return getattr(ctx.scene, "claude_mode", "OWN")


def live(ctx):
    """Can the panel send right now? Own mode needs no connect step."""
    return True if mode_of(ctx) == "OWN" else bool(BRIDGE.attached)


def dispatch(ctx, text, label=None):
    """Route one message to whichever backend the panel is set to.

    Every send path (composer, chips, queue) goes through here so the two modes
    can never drift apart — that drift is exactly how the ComfyUI-only coupling
    got baked in last time.
    """
    payload = f"{scene_context()}\n\n{text}" if ctx.scene.claude_send_context else text
    if mode_of(ctx) == "OWN":
        OWN.send(payload)
        if not PUMPING[0]:
            # A modal operator needs a window. If we were driven from a script or
            # a headless context there isn't one — the reply still lands in
            # OWN.out and gets drained by the next pump, so this must not throw.
            try:
                bpy.ops.claude.pump("INVOKE_DEFAULT")
            except Exception as e:
                log("system", f"pump not started ({e}) - open the 3D view to see replies")
    else:
        if not BRIDGE.connected:
            raise RuntimeError("Not connected")
        BRIDGE.say(payload)
    log("you", label or text)


def log(role, text):
    LOG.append((role, text))
    del LOG[:-MAXLOG]
    for area in getattr(bpy.context, "screen", None).areas if getattr(bpy.context, "screen", None) else []:
        if area.type == "VIEW_3D":
            area.tag_redraw()


# ------------------------------------------------------------ scene context

def scene_context():
    """A compact snapshot so the agent doesn't have to ask 'what's selected?'."""
    try:
        sel = [o.name for o in bpy.context.selected_objects][:8]
        act = bpy.context.active_object
        objs = bpy.data.objects
        kinds = {}
        for o in objs:
            kinds[o.type] = kinds.get(o.type, 0) + 1
        parts = [
            f"mode={bpy.context.mode}",
            f"objects={len(objs)} ({', '.join(f'{k}:{v}' for k, v in sorted(kinds.items()))})",
            f"selected={sel or 'none'}",
            f"active={act.name if act else 'none'}",
            f"engine={bpy.context.scene.render.engine}",
            f"frame={bpy.context.scene.frame_current}",
        ]
        if act and act.type == "MESH":
            parts.append(f"active_mesh_verts={len(act.data.vertices)}")
            mods = [m.type for m in act.modifiers]
            if mods:
                parts.append(f"active_modifiers={','.join(mods)}")
        return "[blender] " + " | ".join(parts)
    except Exception as e:
        return f"[blender] context unavailable: {e}"


# -------------------------------------------------------------------- prefs

class ClaudePanelPrefs(AddonPreferences):
    bl_idname = __name__

    host: StringProperty(name="Host", default="127.0.0.1")
    port: StringProperty(name="Port", default="9182")
    token: StringProperty(name="Pairing token", default="", subtype="PASSWORD")

    def draw(self, ctx):
        col = self.layout.column()
        col.prop(self, "host")
        col.prop(self, "port")
        col.prop(self, "token")
        col.label(text="Get the token from the ComfyUI panel: Remote control → pair a phone.", icon="INFO")


def prefs():
    return bpy.context.preferences.addons[__name__].preferences


# ---------------------------------------------------------------- operators

class CLAUDE_OT_connect(Operator):
    bl_idname = "claude.connect"
    bl_label = "Connect"
    bl_description = "Connect to the comfyui-mcp bridge and list desktop tabs"

    def execute(self, ctx):
        p = prefs()
        if not p.token:
            self.report({"ERROR"}, "Set the pairing token in Add-on Preferences first")
            return {"CANCELLED"}
        try:
            BRIDGE.connect(p.host, p.port, p.token)
        except Exception as e:
            BRIDGE.status = f"failed: {e}"
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        bpy.ops.claude.pump("INVOKE_DEFAULT")
        return {"FINISHED"}


class CLAUDE_OT_disconnect(Operator):
    bl_idname = "claude.disconnect"
    bl_label = "Disconnect"

    def execute(self, ctx):
        BRIDGE.disconnect()
        return {"FINISHED"}


class CLAUDE_OT_attach(Operator):
    bl_idname = "claude.attach"
    bl_label = "Attach"
    bl_description = "Attach to the selected desktop tab's session"

    def execute(self, ctx):
        tab = ctx.scene.claude_tab
        if not tab:
            self.report({"ERROR"}, "No tab selected")
            return {"CANCELLED"}
        BRIDGE.attach(tab)
        return {"FINISHED"}


class CLAUDE_OT_send(Operator):
    bl_idname = "claude.send"
    bl_label = "Send"
    bl_description = "Send this message to Claude"

    def execute(self, ctx):
        scn = ctx.scene
        text = scn.claude_message.strip()
        if not text:
            return {"CANCELLED"}
        try:
            dispatch(ctx, text)
        except Exception as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        scn.claude_message = ""
        return {"FINISHED"}


class CLAUDE_OT_pump(Operator):
    """Modal timer that drains the socket queue without blocking Blender's UI."""

    bl_idname = "claude.pump"
    bl_label = "Claude bridge pump"

    _timer = None

    def modal(self, ctx, event):
        if event.type != "TIMER":
            return {"PASS_THROUGH"}
        own_mode = mode_of(ctx) == "OWN"
        # In Own mode there is no socket to watch, so the pump lives as long as
        # the mode does. In Attached mode it dies with the connection, as before.
        if not own_mode and not BRIDGE.connected:
            return self.cancel(ctx)

        drained = False
        while OWN.out:                       # thread-safe: list pop under the GIL
            role, text = OWN.out.pop(0)
            log(role, text)
            drained = True

        while BRIDGE.connected:
            try:
                msg = BRIDGE.inbox.get_nowait()
            except queue.Empty:
                break
            drained = True
            t = msg.get("type")
            if t == "tab_list":
                BRIDGE.tabs = msg.get("tabs") or []
                BRIDGE.status = f"connected — {len(BRIDGE.tabs)} tab(s)"
                # Auto-attach to the first desktop tab, same as the Chrome panel.
                if BRIDGE.tabs and not BRIDGE.attached:
                    first = BRIDGE.tabs[0]
                    tid = first.get("tab_id") or first.get("id")
                    if tid:
                        try:
                            BRIDGE.attach(tid)
                        except Exception as e:
                            log("system", f"auto-attach failed: {e}")
            elif t == "tab_attached":
                if msg.get("ok") is False:
                    BRIDGE.status = f"attach rejected: {msg.get('error', 'unknown')}"
                    log("system", BRIDGE.status)
                else:
                    BRIDGE.attached = msg.get("tab_id")
                    BRIDGE.status = f"attached: {BRIDGE.attached}"
                    log("system", "attached to session")
            elif t == "mailbox_flush":
                pass
            elif t == "_error":
                BRIDGE.status = f"error: {msg.get('text')}"
                log("system", msg.get("text", "error"))
            else:
                # Assistant text arrives under a few shapes depending on stream stage.
                txt = msg.get("text") or msg.get("content") or msg.get("delta")
                if isinstance(txt, str) and txt.strip():
                    log("claude", txt.strip())
        if drained:
            for area in ctx.screen.areas:
                if area.type == "VIEW_3D":
                    area.tag_redraw()
        return {"PASS_THROUGH"}

    def invoke(self, ctx, event):
        self._timer = ctx.window_manager.event_timer_add(0.2, window=ctx.window)
        ctx.window_manager.modal_handler_add(self)
        PUMPING[0] = True
        return {"RUNNING_MODAL"}

    def cancel(self, ctx):
        if self._timer:
            ctx.window_manager.event_timer_remove(self._timer)
            self._timer = None
        PUMPING[0] = False
        return {"CANCELLED"}


# -------------------------------------------------------------------- panel

def tab_items(self, ctx):
    out = []
    for t in BRIDGE.tabs:
        tid = t.get("tab_id") or t.get("id") or ""
        title = t.get("title") or tid
        if tid:
            out.append((tid, title[:48], ""))
    return out or [("", "<no tabs — press Connect>", "")]


class CLAUDE_OT_quick(Operator):
    """One-click prompts for the things people don't know how to ask for."""

    bl_idname = "claude.quick"
    bl_label = "Quick action"

    prompt: StringProperty()
    label: StringProperty()

    def execute(self, ctx):
        try:
            dispatch(ctx, self.prompt, label=self.label or self.prompt[:60])
        except Exception as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        return {"FINISHED"}


# ------------------------------------------------------------- suggestions
#
# Ported from the Chrome panel's page-aware chips, and with the same rule: the
# suggestions come from what's ACTUALLY in front of you, not from asking a model
# what to suggest. There it was the page type; here it's the selection and mode.
# Deterministic, instant, and useful before the bridge is even connected.

CHIP_RULES = [
    ("SCULPT", lambda c: c.mode.startswith("SCULPT"), [
        ("Retopologise this sculpt", "MOD_REMESH",
         "I've sculpted this. Retopologise it to a clean, animation-ready mesh at a sensible poly "
         "budget, keep the silhouette, and tell me the vert counts before and after."),
        ("Bake detail to a normal map", "NODE_TEXTURE",
         "Bake the high-poly sculpt detail down onto a normal map for a low-poly version. Tell me "
         "where the texture lands and how to hook it up."),
    ]),
    ("EDIT", lambda c: c.mode.startswith("EDIT"), [
        ("What's wrong with this topology?", "MESH_DATA",
         "Inspect the selected mesh's topology — ngons, poles, non-manifold edges, flipped normals, "
         "doubles. List what's actually wrong and offer to fix each one."),
        ("Unwrap this properly", "UV",
         "Mark sensible seams and UV-unwrap the selected mesh with minimal stretching. Tell me the "
         "resulting UV coverage percentage."),
    ]),
    ("ARMATURE", lambda c: bool(c.active_object) and c.active_object.type == "ARMATURE", [
        ("Explain this rig", "ARMATURE_DATA",
         "Walk me through this armature: bone count, hierarchy, naming convention, any constraints "
         "or drivers, and whether it's usable for game export."),
        ("Pose it for a keyframe", "POSE_HLT",
         "Pose this rig into a strong, readable stance I could use as a ComfyUI ControlNet pose "
         "reference, then render the viewport so I can see it."),
    ]),
    ("MESH", lambda c: bool(c.active_object) and c.active_object.type == "MESH", [
        ("Make it game-ready", "MESH_MONKEY",
         "Take the selected object and make it game-ready: sensible poly budget, clean topology, UVs "
         "unwrapped, materials baked to textures, and exportable. Explain each step in plain language "
         "as you do it, and tell me the vert counts before and after."),
        ("Studio lighting", "LIGHT_AREA",
         "Set up professional studio lighting for the selected object using a free Poly Haven HDRI "
         "(brown_photostudio_02 is a good default), frame the camera on the subject, and switch the "
         "viewport to rendered so I can see it."),
        ("Depth pass for ComfyUI", "IMAGE_ZDEPTH",
         "Set up and render a depth pass of the current camera view that I can use as a ControlNet "
         "input in ComfyUI. Tell me where the file lands."),
    ]),
    ("EMPTY", lambda c: not c.active_object and not len(bpy.data.objects), [
        ("Build me a greybox set", "MESH_CUBE",
         "The scene is empty. Ask me nothing — greybox a simple interior set (floor, walls, a couple "
         "of props) with sensible scale in metres, and light it so I can immediately render it."),
        ("Grab a free HDRI", "WORLD",
         "Show me what Poly Haven HDRI categories are available, pick a good neutral one, and set it "
         "up as the world environment."),
    ]),
]

# Shown when nothing more specific matches — the Chrome panel's DEFAULT_CHIPS.
DEFAULT_CHIPS = [
    ("Describe this scene", "SCENE_DATA",
     "Look at the scene (get_scene_info, and get_viewport_screenshot if useful) and tell me what's "
     "here, what state it's in, and anything that looks wrong or unfinished."),
    ("Cyberpunk night look", "LIGHT_SUN",
     "Light this scene as a neon night exterior: a night/urban Poly Haven HDRI at low strength, "
     "plus coloured emissive accents. Keep it moody and high-contrast."),
    ("Clean up scene", "BRUSH_DATA",
     "Clean up the scene: remove orphan data, merge duplicate materials, apply stray transforms, "
     "and rename objects meaningfully. Tell me what you changed."),
]


def chips_for(ctx):
    """First matching rule wins, ordered most-specific first."""
    for _name, test, chips in CHIP_RULES:
        try:
            if test(ctx):
                return chips
        except Exception:
            continue
    return DEFAULT_CHIPS


def greeting(ctx):
    """The h1/sub pair from the Chrome panel, phrased for whatever is selected."""
    act = getattr(ctx, "active_object", None)
    n_sel = len(getattr(ctx, "selected_objects", []) or [])
    if ctx.mode.startswith("SCULPT"):
        return "Sculpting", act.name if act else "no object"
    if ctx.mode.startswith("EDIT"):
        return "Editing", act.name if act else "no object"
    if n_sel > 1:
        return "What should we do with these?", f"{n_sel} objects selected"
    if act:
        return "What should we do with this?", act.name
    if not len(bpy.data.objects):
        return "Empty scene", "Ask for a greybox and I'll build one"
    return "What are we building?", "Nothing selected — I still see the whole scene"


class CLAUDE_OT_interrupt(Operator):
    """Claude Code likes to keep going. This is the brake."""

    bl_idname = "claude.interrupt"
    bl_label = "Interrupt"
    bl_description = "Stop the current reply"

    def execute(self, ctx):
        if mode_of(ctx) == "OWN":
            OWN.stop()
            log("system", "stopped")
            return {"FINISHED"}
        if not BRIDGE.connected:
            self.report({"ERROR"}, "Not connected")
            return {"CANCELLED"}
        try:
            BRIDGE.ws.send({"type": "interrupt", "cid": BRIDGE.cid})
        except Exception as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        log("system", "interrupt sent")
        return {"FINISHED"}


class CLAUDE_OT_queue(Operator):
    """Stack up a follow-up instead of losing your train of thought."""

    bl_idname = "claude.queue"
    bl_label = "Queue"
    bl_description = "Hold this message and send it later, without interrupting"

    def execute(self, ctx):
        text = ctx.scene.claude_message.strip()
        if not text:
            return {"CANCELLED"}
        QUEUE.append(text)
        ctx.scene.claude_message = ""
        return {"FINISHED"}


class CLAUDE_OT_queue_pop(Operator):
    bl_idname = "claude.queue_pop"
    bl_label = "Queue item"

    index: bpy.props.IntProperty()
    send: BoolProperty(default=False)

    def execute(self, ctx):
        if not (0 <= self.index < len(QUEUE)):
            return {"CANCELLED"}
        text = QUEUE.pop(self.index)
        if self.send:
            try:
                dispatch(ctx, text)
            except Exception as e:
                QUEUE.insert(self.index, text)   # don't lose it on a failed send
                self.report({"ERROR"}, str(e))
                return {"CANCELLED"}
        return {"FINISHED"}


class CLAUDE_OT_schedule(Operator):
    """Hand this prompt to the web-rig bridge as a recurring background job.

    Same scheduler the Chrome panel uses — it posts against the `blender` host
    profile, so the task runs with Blender's MCP tools and its own session.
    """

    bl_idname = "claude.schedule"
    bl_label = "Schedule"
    bl_description = "Run this prompt on a repeating schedule in the background"

    every_min: bpy.props.IntProperty(
        name="Every (minutes)", default=1440, min=5, soft_max=10080,
        description="60 = hourly, 1440 = daily")

    def invoke(self, ctx, event):
        if not ctx.scene.claude_message.strip():
            self.report({"ERROR"}, "Type the prompt first, then schedule it")
            return {"CANCELLED"}
        return ctx.window_manager.invoke_props_dialog(self)

    def execute(self, ctx):
        prompt = ctx.scene.claude_message.strip()
        body = json.dumps({
            "prompt": prompt, "everyMin": self.every_min,
            "label": prompt[:48], "host": "blender",
        }).encode()
        req = urllib.request.Request(
            f"{WEBRIG}/tasks", data=body, headers={"content-type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                TASKS[:] = json.loads(r.read().decode())
        except Exception as e:
            self.report({"ERROR"}, f"web-rig bridge unreachable: {e}")
            return {"CANCELLED"}
        log("system", f"scheduled every {self.every_min} min — {prompt[:48]}")
        ctx.scene.claude_message = ""
        return {"FINISHED"}


class CLAUDE_OT_tasks_refresh(Operator):
    bl_idname = "claude.tasks_refresh"
    bl_label = "Refresh tasks"

    remove: StringProperty(default="")

    def execute(self, ctx):
        try:
            if self.remove:
                req = urllib.request.Request(
                    f"{WEBRIG}/tasks", data=json.dumps({"remove": self.remove}).encode(),
                    headers={"content-type": "application/json"})
            else:
                req = urllib.request.Request(f"{WEBRIG}/tasks")
            with urllib.request.urlopen(req, timeout=5) as r:
                TASKS[:] = json.loads(r.read().decode())
        except Exception as e:
            self.report({"WARNING"}, f"web-rig bridge unreachable: {e}")
            return {"CANCELLED"}
        return {"FINISHED"}


class CLAUDE_PT_panel(Panel):
    bl_label = "Claude"
    bl_idname = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"

    def draw_header(self, ctx):
        if mode_of(ctx) == "OWN":
            self.layout.label(icon="SEQUENCE_COLOR_04" if OWN.busy else "LIGHT")
        else:
            self.layout.label(
                icon="LINKED" if BRIDGE.attached else ("PLUGIN" if BRIDGE.connected else "UNLINKED"))

    def draw(self, ctx):
        lay = self.layout
        scn = ctx.scene
        own = mode_of(ctx) == "OWN"

        # -- mode ------------------------------------------------------------
        lay.prop(scn, "claude_mode", expand=True)

        # -- status line -----------------------------------------------------
        if own:
            r = lay.row()
            r.label(text=("thinking…" if OWN.busy else "ready — own agent"),
                    icon="SORTTIME" if OWN.busy else "CHECKMARK")
            if OWN.busy:
                r.operator("claude.interrupt", text="", icon="SNAP_FACE")
        else:
            r = lay.row()
            r.label(text=BRIDGE.status,
                    icon="CHECKMARK" if BRIDGE.attached else ("TIME" if BRIDGE.connected else "ERROR"))
            if not BRIDGE.connected:
                lay.operator("claude.connect", icon="PLAY", text="Connect")
            else:
                r = lay.row(align=True)
                r.prop(scn, "claude_tab", text="")
                r.operator("claude.attach", text="", icon="LINKED")
                r.operator("claude.disconnect", text="", icon="X")

        # -- greeting --------------------------------------------------------
        head, sub = greeting(ctx)
        lay.separator()
        col = lay.column(align=True)
        col.scale_y = 1.15
        col.label(text=head)
        col.scale_y = 1.0
        col.label(text=sub, icon="BLANK1")

        # -- context-derived chips -------------------------------------------
        lay.separator()
        col = lay.column(align=True)
        col.enabled = live(ctx)
        for label, icon, prompt in chips_for(ctx):
            op = col.operator("claude.quick", text=label, icon=icon)
            op.prompt = prompt
            op.label = label

        # -- sharing pill ----------------------------------------------------
        lay.separator()
        r = lay.row()
        r.prop(scn, "claude_send_context", text="", icon="CHECKBOX_HLT" if scn.claude_send_context
               else "CHECKBOX_DEHLT", emboss=False)
        act = ctx.active_object
        what = act.name if act else f"{len(bpy.data.objects)} objects"
        r.label(text=("Sharing " if scn.claude_send_context else "Not sharing ") + what)

        # -- queue tray ------------------------------------------------------
        if QUEUE:
            box = lay.box()
            box.label(text=f"{len(QUEUE)} queued", icon="SORTTIME")
            for i, text in enumerate(QUEUE):
                r = box.row(align=True)
                r.label(text=text[:34] + ("…" if len(text) > 34 else ""))
                up = r.operator("claude.queue_pop", text="", icon="PLAY")
                up.index, up.send = i, True
                rm = r.operator("claude.queue_pop", text="", icon="X")
                rm.index, rm.send = i, False

        # -- composer --------------------------------------------------------
        lay.separator()
        col = lay.column(align=True)
        col.enabled = live(ctx) and not (own and OWN.busy)
        col.prop(scn, "claude_message", text="")
        r = col.row(align=True)
        r.operator("claude.send", icon="EXPORT", text="Send")
        r.operator("claude.queue", text="", icon="SORTTIME")
        r.operator("claude.schedule", text="", icon="TIME")
        r.operator("claude.interrupt", text="", icon="SNAP_FACE")


class CLAUDE_PT_convo(Panel):
    bl_label = "Conversation"
    bl_idname = "CLAUDE_PT_convo"
    bl_parent_id = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"

    def draw(self, ctx):
        lay = self.layout
        if not LOG:
            lay.label(text="nothing yet", icon="INFO")
            return
        width = max(28, int(ctx.region.width / 7.5))
        for role, text in LOG[-6:]:
            b = lay.box()
            ic = {"you": "USER", "claude": "LIGHT", "system": "INFO"}.get(role, "DOT")
            col = b.column(align=True)
            chunk = text[:600]
            for i in range(0, len(chunk), width):
                col.label(text=chunk[i:i + width], icon=ic if i == 0 else "BLANK1")
            if len(text) > 600:
                col.label(text="…", icon="BLANK1")


class CLAUDE_PT_scene(Panel):
    bl_label = "Scene context"
    bl_idname = "CLAUDE_PT_scene"
    bl_parent_id = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"
    bl_options = {"DEFAULT_CLOSED"}

    def draw(self, ctx):
        col = self.layout.column(align=True)
        for part in scene_context().replace("[blender] ", "").split(" | "):
            col.label(text=part)


class CLAUDE_PT_tasks(Panel):
    """Scheduled jobs, mirrored from the web-rig bridge. Shared with Chrome."""

    bl_label = "Scheduled"
    bl_idname = "CLAUDE_PT_tasks"
    bl_parent_id = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"
    bl_options = {"DEFAULT_CLOSED"}

    def draw(self, ctx):
        lay = self.layout
        lay.operator("claude.tasks_refresh", text="Refresh", icon="FILE_REFRESH")
        if not TASKS:
            lay.label(text="nothing scheduled", icon="INFO")
            return
        for t in TASKS:
            every = t.get("everyMin", 0)
            unit = (f"{round(every / 1440)}d" if every >= 1440
                    else f"{round(every / 60)}h" if every >= 60 else f"{every}m")
            box = lay.box()
            box.label(text=t.get("label", "?")[:34], icon="TIME")
            r = box.row(align=True)
            r.label(text=f"every {unit} · {t.get('runs', 0)} runs")
            rm = r.operator("claude.tasks_refresh", text="", icon="X")
            rm.remove = t.get("id", "")


# =========================================================== export / import
#
# Blender <-> ComfyUI <-> game engine, in BOTH directions.
#
# The thesis (Stefan 3D AI, "AI is the New Render Engine"): Blender is the
# CONTROL layer, the diffusion model is the RENDERER. Blender contributes what
# diffusion cannot — exact, repeatable body position, camera, contact and
# occlusion across multiple characters. Diffusion contributes what Blender
# cannot cheaply — skin, subsurface, wetness, hair, photoreal light.
#
# Why this matters here specifically: the pipeline's documented ceiling is
# "cross-subject actions: max 2 subjects per pass; 4+ is safe for STATE only,
# never interaction". Blocking the interaction in 3D removes that ceiling,
# because the model is no longer asked to invent who is touching whom — the
# depth + normal + per-character ID masks already say so.
#
# Blender 5.x API notes, all established by probing a live session, not by
# memory — several differ from 4.x and would fail at runtime otherwise:
#   * scene.node_tree is GONE. The compositor lives in
#     scene.compositing_node_group, a CompositorNodeTree in bpy.data.node_groups.
#   * CompositorNodeMapRange / CompositorNodeMath / CompositorNodeMapValue do
#     NOT exist. Math is unified onto the SHADER nodes: ShaderNodeMapRange,
#     ShaderNodeMath, ShaderNodeVectorMath.
#   * CompositorNodeComposite is gone; a group output is used instead.
# ---------------------------------------------------------------------------

COMFY = os.environ.get("COMFYUI_URL", "http://127.0.0.1:8188")  # direct file transfer
STACK_GROUP = "CLAUDE_ControlStack"  # our compositor group; swapped in and out

# LTX wants 8N+1 frames; ~137 frames (5.7s) is the documented 8GB ceiling.
FRAME_CAP = 137


def snap_frames(n, cap=FRAME_CAP):
    """Nearest valid 8N+1 length at or below n, clamped to the VRAM ceiling."""
    n = max(9, min(int(n), cap))
    return ((n - 1) // 8) * 8 + 1


# The shared handoff root every panel agrees on. See the vault:
# Tooling/McMagic_Exchange_Convention.md. Artifacts are organised by KIND, not by
# producer, so a consumer never has to know which tool made something.
EXCHANGE = os.environ.get(
    "CLAUDE_EXCHANGE",
    os.path.join(os.path.expanduser("~"), "ClaudeExchange"))


def export_root(scn):
    """Where this panel writes. Blank export dir = the shared exchange."""
    base = (scn.claude_export_dir or "").strip()
    if not base:
        return EXCHANGE
    return bpy.path.abspath(base)


def exchange_dir(kind):
    d = os.path.join(EXCHANGE, kind)
    os.makedirs(d, exist_ok=True)
    return d


def write_manifest(artifact_id, kind, path, **fields):
    """Drop a self-describing manifest beside every artifact we publish.

    The point is that the NEXT stage should not have to re-measure what we already
    know - depth range, which id is which character, tri counts.
    """
    man = {
        "id": artifact_id,
        "kind": kind,
        "produced_by": "blender-panel " + ".".join(str(v) for v in bl_info["version"]),
        "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "path": os.path.relpath(path, EXCHANGE).replace(chr(92), "/"),
    }
    man.update({k: v for k, v in fields.items() if v is not None})
    try:
        with open(os.path.join(exchange_dir("_manifests"), artifact_id + ".json"),
                  "w", encoding="utf-8") as f:
            json.dump(man, f, indent=2)
    except Exception as e:
        log("system", "manifest not written: " + str(e))
    return man


# ------------------------------------------------------- character id groups
#
# pass_index IS the source of truth. Nothing is inferred at render time, so what
# you assign is exactly what you get a mask for.

def id_groups(scn):
    """{pass_index: [object names]} for every non-zero index in the scene."""
    out = {}
    for o in scn.objects:
        if o.type == "MESH" and o.pass_index:
            out.setdefault(o.pass_index, []).append(o.name)
    return dict(sorted(out.items()))


class CLAUDE_OT_assign_id(Operator):
    """Give the selected objects a character id, so they get their own mask."""

    bl_idname = "claude.assign_id"
    bl_label = "Assign character id"
    bl_options = {"REGISTER", "UNDO"}

    index: bpy.props.IntProperty(default=1, min=0, max=32)

    def execute(self, ctx):
        sel = [o for o in ctx.selected_objects if o.type == "MESH"]
        if not sel:
            self.report({"ERROR"}, "Select the character's mesh objects first")
            return {"CANCELLED"}
        for o in sel:
            o.pass_index = self.index
        self.report({"INFO"}, f"id {self.index} -> {len(sel)} object(s)")
        return {"FINISHED"}


class CLAUDE_OT_autoid(Operator):
    """Best-guess character ids: the N heaviest meshes are almost always the
    bodies, and set dressing is almost always light. Reports what it picked so
    a wrong guess is visible rather than silent."""

    bl_idname = "claude.autoid"
    bl_label = "Auto-detect characters"
    bl_options = {"REGISTER", "UNDO"}

    count: bpy.props.IntProperty(default=3, min=1, max=16)

    def execute(self, ctx):
        meshes = [o for o in ctx.scene.objects if o.type == "MESH" and o.visible_get()]
        if not meshes:
            self.report({"ERROR"}, "No visible meshes")
            return {"CANCELLED"}
        meshes.sort(key=lambda o: len(o.data.vertices), reverse=True)
        for o in meshes:
            o.pass_index = 0
        picked = meshes[:self.count]
        for i, o in enumerate(picked, start=1):
            o.pass_index = i
        names = ", ".join(f"{i}:{o.name}" for i, o in enumerate(picked, start=1))
        log("system", f"character ids -> {names}")
        self.report({"INFO"}, names)
        return {"FINISHED"}


# ------------------------------------------------------------ depth range
#
# A ControlNet depth map MUST be normalised against a FIXED range. Blender's
# Normalize node rescales per frame, so anything that moves makes the whole map
# breathe and the video model reads that as scene motion. We compute one range
# from the actual content and hold it for the entire shot.

def auto_depth_range(scn, samples=3):
    cam = scn.camera
    if not cam:
        return 0.1, 20.0
    frames = [scn.frame_current]
    if scn.frame_end > scn.frame_start:
        step = max(1, (scn.frame_end - scn.frame_start) // max(1, samples - 1))
        frames = list(range(scn.frame_start, scn.frame_end + 1, step))[:samples]
    keep = scn.frame_current
    near, far = 1e9, -1e9
    try:
        for f in frames:
            scn.frame_set(f)
            for o in scn.objects:
                if o.type != "MESH" or not o.visible_get():
                    continue
                for corner in o.bound_box:
                    w = o.matrix_world @ Vector(corner)
                    uv = world_to_camera_view(scn, cam, w)
                    # Only geometry that is actually ON SCREEN may set the range.
                    # A wall corner beside the camera is nearer than anything
                    # visible, and letting it set the near plane wastes a large
                    # slice of the 16-bit depth ramp on empty space.
                    if uv.z <= 0 or not (-0.05 <= uv.x <= 1.05 and -0.05 <= uv.y <= 1.05):
                        continue
                    near = min(near, uv.z)
                    far = max(far, uv.z)
    finally:
        scn.frame_set(keep)
    if near > far:
        return 0.1, 20.0
    pad = max(0.05, (far - near) * 0.02)
    return max(0.001, near - pad), far + pad


def clay_material():
    """Flat neutral grey, no texture, mid roughness.

    Prior research on this rig is explicit: render UNTEXTURED for control passes
    so the diffusion model is not fighting the existing texture for control of
    the surface. A textured beauty pass makes a worse img2img base than clay.
    """
    m = bpy.data.materials.get("CLAUDE_Clay")
    if m:
        return m
    m = bpy.data.materials.new("CLAUDE_Clay")
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (0.55, 0.55, 0.55, 1.0)
        b.inputs["Roughness"].default_value = 0.55
        if "Metallic" in b.inputs:
            b.inputs["Metallic"].default_value = 0.0
    return m


# --------------------------------------------------------- compositor stack

def build_stack_group(scn, outdir, want, near, far, ids, vlayer):
    """Build a throwaway compositor group that writes the control stack.

    Non-destructive: we create our OWN group and point the scene at it, then
    put the original back. The user's compositing setup is never edited.
    """
    old = bpy.data.node_groups.get(STACK_GROUP)
    if old:
        bpy.data.node_groups.remove(old)
    ng = bpy.data.node_groups.new(STACK_GROUP, "CompositorNodeTree")
    n = ng.nodes

    rl = n.new("CompositorNodeRLayers")
    rl.scene = scn
    rl.location = (-600, 0)

    def file_out(name, y, color_depth="8", channels="RGB", socket="RGBA"):
        # 5.1: base_path -> directory, file_slots -> file_output_items, and the
        # format defaults to MULTI_LAYER_IMAGE (a single EXR), which is not what
        # a ControlNet loader wants. Force IMAGE so each pass is its own PNG.
        fo = n.new("CompositorNodeOutputFile")
        fo.location = (300, y)
        fo.format.media_type = "IMAGE"
        fo.format.file_format = "PNG"
        fo.format.color_mode = channels
        fo.format.color_depth = color_depth
        fo.directory = os.path.join(outdir, name)
        fo.file_name = ""
        fo.file_output_items.new(socket, name)
        return fo

    y = 300
    made = []

    if want.get("rgb"):
        fo = file_out("clay" if want.get("clay") else "rgb", y)
        ng.links.new(rl.outputs["Image"], fo.inputs[0])
        made.append("clay" if want.get("clay") else "rgb")
        y -= 220

    if want.get("depth") and "Depth" in rl.outputs:
        # 16-bit so fine geometry survives; near = white, the ControlNet
        # convention, hence to_min 1 / to_max 0.
        mr = n.new("ShaderNodeMapRange")
        mr.location = (-200, y)
        mr.clamp = True
        mr.inputs["From Min"].default_value = near
        mr.inputs["From Max"].default_value = far
        mr.inputs["To Min"].default_value = 1.0
        mr.inputs["To Max"].default_value = 0.0
        ng.links.new(rl.outputs["Depth"], mr.inputs["Value"])
        fo = file_out("depth", y, color_depth="16", channels="BW", socket="FLOAT")
        ng.links.new(mr.outputs["Result"], fo.inputs[0])
        made.append("depth")
        y -= 220

    if want.get("normal") and "Normal" in rl.outputs:
        # Normals arrive in [-1,1]; ControlNet wants [0,1].
        vm = n.new("ShaderNodeVectorMath")
        vm.location = (-200, y)
        vm.operation = "MULTIPLY_ADD"
        vm.inputs[1].default_value = (0.5, 0.5, 0.5)
        vm.inputs[2].default_value = (0.5, 0.5, 0.5)
        ng.links.new(rl.outputs["Normal"], vm.inputs[0])
        fo = file_out("normal", y)
        ng.links.new(vm.outputs["Vector"], fo.inputs[0])
        made.append("normal")
        y -= 220

    # Per-character mattes come from CRYPTOMATTE, not IndexOB. EEVEE does not
    # expose IndexOB at all - it is a Cycles pass - even though the view-layer
    # property is settable, so an ID Mask chain builds fine and then silently
    # writes nothing. Cryptomatte also keys on object NAME and is properly
    # antialiased, which is what regional conditioning actually wants.
    if want.get("ids") and ids:
        for idx, names in ids.items():
            cm = n.new("CompositorNodeCryptomatteV2")
            cm.location = (-200, y)
            cm.source = "RENDER"
            cm.scene = scn
            cm.layer_name = f"{vlayer}.CryptoObject"
            cm.matte_id = ",".join(names)
            ng.links.new(rl.outputs["Image"], cm.inputs["Image"])
            fo = file_out(f"id{idx}", y, channels="BW", socket="FLOAT")
            ng.links.new(cm.outputs["Matte"], fo.inputs[0])
            made.append(f"id{idx}")
            y -= 220

    return ng, made


def clear_stack_group():
    ng = bpy.data.node_groups.get(STACK_GROUP)
    if ng:
        bpy.data.node_groups.remove(ng)


class CLAUDE_OT_export_control_stack(Operator):
    """Render the control stack ComfyUI needs to skin this shot."""

    bl_idname = "claude.export_control_stack"
    bl_label = "Export control stack"
    bl_description = ("Render depth, normal, per-character masks and beauty for the current "
                      "camera and frame range, aligned pixel-for-pixel, ready for ControlNet")

    animation: BoolProperty(default=False)

    def execute(self, ctx):
        scn = ctx.scene
        if not scn.camera:
            self.report({"ERROR"}, "No active camera")
            return {"CANCELLED"}

        want = {"rgb": scn.claude_pass_rgb, "depth": scn.claude_pass_depth,
                "normal": scn.claude_pass_normal, "ids": scn.claude_pass_ids,
                "clay": scn.claude_pass_clay}
        if want["clay"]:
            want["rgb"] = True          # clay IS the beauty pass, overridden
        if not any(want.values()):
            self.report({"ERROR"}, "No passes selected")
            return {"CANCELLED"}

        groups = id_groups(scn)
        if want["ids"] and not groups:
            self.report({"WARNING"}, "No character ids assigned - run Auto-detect first")

        stamp = time.strftime("%Y%m%d-%H%M%S")
        outdir = (os.path.join(exchange_dir("control-stacks"), f"stack_{stamp}")
                  if not (scn.claude_export_dir or "").strip()
                  else os.path.join(export_root(scn), f"stack_{stamp}"))
        os.makedirs(outdir, exist_ok=True)

        vl = ctx.view_layer
        saved = {
            "z": vl.use_pass_z, "n": vl.use_pass_normal, "oi": vl.use_pass_cryptomatte_object,
            "grp": scn.compositing_node_group, "nodes": scn.use_nodes,
            "fp": scn.render.filepath, "fs": scn.frame_start, "fe": scn.frame_end,
            "ff": scn.render.image_settings.file_format,
            "mo": vl.material_override,
        }
        if want["clay"]:
            vl.material_override = clay_material()
        vl.use_pass_z = bool(want["depth"])
        vl.use_pass_normal = bool(want["normal"])
        vl.use_pass_cryptomatte_object = bool(want["ids"])

        near, far = auto_depth_range(scn)

        # Frame budget: 8N+1, capped at the 8GB ceiling. Silently shipping 250
        # frames to a model that tops out at 137 is the expensive kind of wrong.
        n_src = scn.frame_end - scn.frame_start + 1
        n_out = n_src
        if self.animation and scn.claude_frame_budget:
            n_out = snap_frames(n_src)
            scn.frame_end = scn.frame_start + n_out - 1

        ng, made = build_stack_group(scn, outdir, want, near, far, groups, vl.name)
        scn.use_nodes = True
        scn.compositing_node_group = ng
        scn.render.filepath = os.path.join(outdir, "_render", "f_")

        try:
            bpy.ops.render.render(animation=bool(self.animation), write_still=not self.animation)
        except Exception as e:
            self.report({"ERROR"}, f"render failed: {e}")
            return {"CANCELLED"}
        finally:
            scn.compositing_node_group = saved["grp"]
            scn.use_nodes = saved["nodes"]
            scn.render.filepath = saved["fp"]
            scn.frame_start, scn.frame_end = saved["fs"], saved["fe"]
            vl.use_pass_z, vl.use_pass_normal = saved["z"], saved["n"]
            vl.use_pass_cryptomatte_object = saved["oi"]
            vl.material_override = saved["mo"]
            clear_stack_group()

        # Mirror onto the scene so the last stack survives a Blender restart or
        # an addon reload - a module global does not.
        scn["claude_last_stack"] = outdir
        LAST_STACK["dir"] = outdir
        LAST_STACK["passes"] = made
        LAST_STACK["near"], LAST_STACK["far"] = near, far
        LAST_STACK["frames"] = n_out if self.animation else 1

        util = depth_utilisation(outdir)
        write_manifest(
            os.path.basename(outdir), "control-stack", outdir,
            source=(os.path.basename(bpy.data.filepath) or "unsaved") + " :: " + scn.camera.name,
            passes=made,
            resolution=[scn.render.resolution_x, scn.render.resolution_y],
            frames=n_out if self.animation else 1,
            characters={str(k): v for k, v in groups.items()},
            notes=f"depth {near:.2f}-{far:.2f}m" + (f", ramp used {util:.0%}" if util else ""))

        msg = (f"{'-'.join(made)} -> {os.path.basename(outdir)} | "
               f"depth {near:.2f}-{far:.2f}m | "
               f"{n_out if self.animation else 1} frame(s)")
        if util is not None:
            msg += f" | ramp used {util:.0%}"
            if util < 0.75:
                log("system", "depth ramp under-used - tighten the range for more precision")
        if self.animation and n_out != n_src:
            msg += f" (trimmed from {n_src} to fit 8N+1 / {FRAME_CAP})"
        log("system", msg)
        self.report({"INFO"}, msg)
        return {"FINISHED"}


def depth_utilisation(outdir):
    """How much of the 0-1 ramp the depth pass actually spans. Under ~0.75 means
    precision is being spent on empty space, and that is worth saying out loud
    rather than leaving for someone to notice in the render."""
    p = os.path.join(outdir, "depth", "depth.png")
    if not os.path.isfile(p):
        return None
    try:
        import numpy as np
        img = bpy.data.images.load(p, check_existing=False)
        a = np.array(img.pixels[:])[0::4]
        bpy.data.images.remove(img)
        fg = a[a > 0.0]
        return float(fg.max() - fg.min()) if fg.size else None
    except Exception:
        return None


LAST_STACK = {"dir": None, "passes": [], "near": 0.0, "far": 0.0, "frames": 0}


# ------------------------------------------------------------ physics bake
#
# Diffusion cannot invent consistent secondary motion, but it WILL honour it if
# the depth sequence already carries it. So the sim has to be baked before the
# control stack is rendered, not after.

class CLAUDE_OT_bake_physics(Operator):
    bl_idname = "claude.bake_physics"
    bl_label = "Bake physics"
    bl_description = ("Bake cloth / soft body / rigid body over the frame range so the exported "
                      "depth sequence carries the secondary motion")

    def execute(self, ctx):
        scn = ctx.scene
        kinds = {"CLOTH": 0, "SOFT_BODY": 0, "FLUID": 0}
        for o in scn.objects:
            for m in o.modifiers:
                if m.type in kinds:
                    kinds[m.type] += 1
        total = sum(kinds.values())
        if not total:
            self.report({"WARNING"}, "Nothing to bake - no cloth, soft body or fluid modifiers")
            return {"CANCELLED"}
        try:
            bpy.ops.ptcache.free_bake_all()
            bpy.ops.ptcache.bake_all(bake=True)
        except Exception as e:
            self.report({"ERROR"}, f"bake failed: {e}")
            return {"CANCELLED"}
        desc = ", ".join(f"{k.lower()} x{v}" for k, v in kinds.items() if v)
        log("system", f"baked {desc} over {scn.frame_start}-{scn.frame_end}")
        self.report({"INFO"}, f"baked {desc}")
        return {"FINISHED"}


# --------------------------------------------------------- identity sheets

class CLAUDE_OT_turnaround(Operator):
    """Fixed-angle renders of one character: the identity reference set for an
    IPAdapter or a character LoRA. Same lens, same distance, same light — the
    only variable is yaw, which is the whole point."""

    bl_idname = "claude.turnaround"
    bl_label = "Identity sheet"
    bl_description = "Render front / three-quarter / profile / back of the selected character"

    angles = (("front", 0), ("q34", 35), ("profile", 90), ("q34b", 145), ("back", 180))

    def execute(self, ctx):
        scn = ctx.scene
        sel = [o for o in ctx.selected_objects if o.type == "MESH"]
        if not sel:
            self.report({"ERROR"}, "Select the character first")
            return {"CANCELLED"}

        mn = Vector((1e9, 1e9, 1e9))
        mx = Vector((-1e9, -1e9, -1e9))
        for o in sel:
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                mn = Vector((min(mn[i], w[i]) for i in range(3)))
                mx = Vector((max(mx[i], w[i]) for i in range(3)))
        centre = (mn + mx) * 0.5
        height = max(0.1, mx.z - mn.z)
        dist = height * 2.2

        stamp = time.strftime("%Y%m%d-%H%M%S")
        outdir = os.path.join(exchange_dir("identity"), f"identity_{stamp}")
        os.makedirs(outdir, exist_ok=True)

        cam_data = bpy.data.cameras.new("CLAUDE_turn")
        cam_data.lens = 85                      # portrait lens: no face distortion
        cam = bpy.data.objects.new("CLAUDE_turn", cam_data)
        scn.collection.objects.link(cam)
        saved_cam, saved_fp = scn.camera, scn.render.filepath
        scn.camera = cam
        try:
            for name, deg in self.angles:
                a = math.radians(deg)
                cam.location = centre + Vector((math.sin(a) * dist, -math.cos(a) * dist, height * 0.1))
                d = centre - cam.location
                cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
                scn.render.filepath = os.path.join(outdir, f"{name}.png")
                bpy.ops.render.render(write_still=True)
        finally:
            scn.camera, scn.render.filepath = saved_cam, saved_fp
            bpy.data.objects.remove(cam, do_unlink=True)
            bpy.data.cameras.remove(cam_data)

        write_manifest(
            os.path.basename(outdir), "identity", outdir,
            source=", ".join(o.name for o in sel),
            angles=[n for n, _ in self.angles],
            resolution=[scn.render.resolution_x, scn.render.resolution_y],
            notes="85mm portrait lens, fixed distance - LoRA/IPAdapter reference set")
        log("system", f"identity sheet -> {outdir} ({len(self.angles)} angles)")
        self.report({"INFO"}, f"{len(self.angles)} angles -> {os.path.basename(outdir)}")
        return {"FINISHED"}


# ----------------------------------------------------------- comfyui bridge
#
# Straight to ComfyUI's HTTP API, not through the agent: file transfer wants to
# be fast and exact. /upload/image is used deliberately rather than writing into
# a guessed input/ path — ComfyUI can be launched with --input-directory, so a
# guessed path silently produces "Invalid image file" and wastes a render.

def _multipart(fields, files):
    # NB: the boundary is deliberately NOT named `b`. Written as `b""`, the empty
    # accumulator reads as a BYTES LITERAL rather than a concat with the
    # boundary, and the whole function then dies at runtime on the first str +=
    # - which import-time syntax checking cannot see.
    bnd = "----ClaudePanel" + uuid.uuid4().hex
    crlf = chr(13) + chr(10)
    head = ""
    for k, v in fields.items():
        head += "--" + bnd + crlf
        head += 'Content-Disposition: form-data; name="%s"%s%s%s%s' % (k, crlf, crlf, v, crlf)
    body = head.encode("utf-8")
    for k, (fn, data, ctype) in files.items():
        h = "--" + bnd + crlf
        h += 'Content-Disposition: form-data; name="%s"; filename="%s"%s' % (k, fn, crlf)
        h += "Content-Type: %s%s%s" % (ctype, crlf, crlf)
        body += h.encode("utf-8") + data + crlf.encode("utf-8")
    body += ("--" + bnd + "--" + crlf).encode("utf-8")
    return body, "multipart/form-data; boundary=" + bnd


def comfy_upload(path, subfolder="claude"):
    with open(path, "rb") as f:
        data = f.read()
    body, ctype = _multipart(
        {"type": "input", "subfolder": subfolder, "overwrite": "true"},
        {"image": (os.path.basename(path), data, "image/png")})
    req = urllib.request.Request(f"{COMFY}/upload/image", data=body,
                                 headers={"content-type": ctype}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


class CLAUDE_OT_comfy_push(Operator):
    bl_idname = "claude.comfy_push"
    bl_label = "Push to ComfyUI"
    bl_description = "Upload the last exported control stack into ComfyUI's input folder"

    def execute(self, ctx):
        d = LAST_STACK.get("dir") or ctx.scene.get("claude_last_stack")
        if not d or not os.path.isdir(d):
            self.report({"ERROR"}, "Export a control stack first")
            return {"CANCELLED"}
        sent, failed = [], []
        for sub in sorted(os.listdir(d)):
            p = os.path.join(d, sub)
            if not os.path.isdir(p) or sub.startswith("_"):
                continue
            for fn in sorted(os.listdir(p)):
                if not fn.lower().endswith(".png"):
                    continue
                try:
                    r = comfy_upload(os.path.join(p, fn), subfolder=f"claude/{sub}")
                    sent.append(r.get("name", fn))
                except Exception as e:
                    failed.append(f"{sub}/{fn}: {e}")
                    break            # one failure per pass is enough to know
        if not sent:
            self.report({"ERROR"}, failed[0] if failed else "nothing to send")
            return {"CANCELLED"}
        msg = f"pushed {len(sent)} file(s) to ComfyUI input/claude/"
        if failed:
            msg += f" ({len(failed)} failed)"
        log("system", msg)
        self.report({"INFO"}, msg)
        return {"FINISHED"}


class CLAUDE_OT_comfy_pull(Operator):
    """Bring the newest ComfyUI render back and hang it on the camera, so the
    generated frame can be judged against the geometry that produced it."""

    bl_idname = "claude.comfy_pull"
    bl_label = "Pull from ComfyUI"
    bl_description = "Fetch the newest ComfyUI output and load it as the camera background"

    def execute(self, ctx):
        scn = ctx.scene
        try:
            with urllib.request.urlopen(f"{COMFY}/history?max_items=24", timeout=10) as r:
                hist = json.loads(r.read().decode("utf-8"))
        except Exception as e:
            self.report({"ERROR"}, f"ComfyUI unreachable on 8188: {e}")
            return {"CANCELLED"}

        newest = None
        for _pid, entry in hist.items():
            for _nid, out in (entry.get("outputs") or {}).items():
                for im in (out.get("images") or []):
                    if im.get("type") == "output":
                        newest = im
        if not newest:
            self.report({"WARNING"}, "No outputs in ComfyUI history yet")
            return {"CANCELLED"}

        q = urllib.parse.urlencode({"filename": newest["filename"],
                                    "subfolder": newest.get("subfolder", ""),
                                    "type": newest.get("type", "output")})
        outdir = exchange_dir("keyframes")
        os.makedirs(outdir, exist_ok=True)
        dest = os.path.join(outdir, newest["filename"])
        try:
            with urllib.request.urlopen(f"{COMFY}/view?{q}", timeout=60) as r:
                with open(dest, "wb") as f:
                    f.write(r.read())
        except Exception as e:
            self.report({"ERROR"}, f"download failed: {e}")
            return {"CANCELLED"}

        img = bpy.data.images.load(dest, check_existing=True)
        img.reload()
        cam = scn.camera
        if cam:
            cam.data.show_background_images = True
            bg = cam.data.background_images.new() if not cam.data.background_images \
                else cam.data.background_images[0]
            bg.image = img
            bg.alpha = 1.0
            bg.display_depth = "FRONT"
        for area in ctx.screen.areas:
            if area.type == "IMAGE_EDITOR":
                area.spaces.active.image = img

        write_manifest(
            os.path.splitext(newest["filename"])[0], "keyframes", dest,
            source="ComfyUI " + str(newest.get("subfolder") or "output"),
            resolution=list(img.size),
            notes="pulled into Blender as camera background")
        log("system", f"pulled {newest['filename']} -> camera background")
        self.report({"INFO"}, newest["filename"])
        return {"FINISHED"}


# ------------------------------------------------------------ game engines

GAME_PRESETS = {
    # (axis_forward, axis_up, scale, apply_unit, note)
    "UNITY":  ("-Z", "Y", 1.0, False, "FBX, -Z fwd / Y up, transforms baked"),
    "UNREAL": ("X", "Z", 1.0, True, "FBX, X fwd / Z up, unit scale applied"),
    "GODOT":  (None, None, 1.0, False, "glTF 2.0 binary (.glb)"),
    "GLTF":   (None, None, 1.0, False, "glTF 2.0 binary (.glb)"),
}


def preflight(objs):
    """What a game engine will complain about, said before the export, not after."""
    tris = ngons = 0
    no_uv, big_tex, bad_scale = [], [], []
    mats = set()
    for o in objs:
        if o.type != "MESH":
            continue
        me = o.data
        tris += sum(max(0, len(p.vertices) - 2) for p in me.polygons)
        ngons += sum(1 for p in me.polygons if len(p.vertices) > 4)
        if not me.uv_layers:
            no_uv.append(o.name)
        s = o.scale
        if abs(s.x - s.y) > 1e-4 or abs(s.y - s.z) > 1e-4:
            bad_scale.append(o.name)
        for m in me.materials:
            if m:
                mats.add(m.name)
    for im in bpy.data.images:
        if max(im.size or (0, 0)) > 4096:
            big_tex.append(f"{im.name} {im.size[0]}x{im.size[1]}")
    return {"tris": tris, "ngons": ngons, "materials": len(mats),
            "no_uv": no_uv, "non_uniform_scale": bad_scale, "oversized_textures": big_tex}


class CLAUDE_OT_preflight(Operator):
    bl_idname = "claude.preflight"
    bl_label = "Preflight"
    bl_description = "Check the selection for the things a game engine will reject"

    def execute(self, ctx):
        objs = ctx.selected_objects or list(ctx.scene.objects)
        r = preflight(objs)
        lines = [f"{r['tris']:,} tris, {r['materials']} material(s)"]
        if r["ngons"]:
            lines.append(f"{r['ngons']} ngon(s) - triangulate on export")
        if r["no_uv"]:
            lines.append(f"no UVs: {', '.join(r['no_uv'][:4])}")
        if r["non_uniform_scale"]:
            lines.append(f"non-uniform scale: {', '.join(r['non_uniform_scale'][:4])}")
        if r["oversized_textures"]:
            lines.append(f">4K textures: {', '.join(r['oversized_textures'][:3])}")
        if len(lines) == 1:
            lines.append("clean - nothing an engine will object to")
        for ln in lines:
            log("system", ln)
        self.report({"INFO"}, lines[0])
        return {"FINISHED"}


class CLAUDE_OT_game_export(Operator):
    bl_idname = "claude.game_export"
    bl_label = "Export to engine"
    bl_description = "Export the selection game-ready with the right axis convention"

    def execute(self, ctx):
        scn = ctx.scene
        objs = [o for o in ctx.selected_objects] or list(scn.objects)
        if not objs:
            self.report({"ERROR"}, "Nothing to export")
            return {"CANCELLED"}
        preset = scn.claude_game_preset
        fwd, up, _scale, apply_unit, note = GAME_PRESETS[preset]

        outdir = exchange_dir("characters")
        os.makedirs(outdir, exist_ok=True)
        stem = bpy.path.clean_name(objs[0].name if len(objs) == 1 else scn.name)
        r = preflight(objs)

        try:
            if preset in ("GODOT", "GLTF"):
                path = os.path.join(outdir, stem + ".glb")
                bpy.ops.export_scene.gltf(
                    filepath=path, export_format="GLB", use_selection=True,
                    export_apply=True, export_yup=True)
            else:
                path = os.path.join(outdir, stem + ".fbx")
                bpy.ops.export_scene.fbx(
                    filepath=path, use_selection=True, axis_forward=fwd, axis_up=up,
                    apply_unit_scale=apply_unit, bake_space_transform=(preset == "UNITY"),
                    mesh_smooth_type="FACE", use_mesh_modifiers=True,
                    add_leaf_bones=False, path_mode="COPY", embed_textures=True)
        except AttributeError:
            self.report({"ERROR"}, f"{preset} exporter add-on is not enabled")
            return {"CANCELLED"}
        except Exception as e:
            self.report({"ERROR"}, f"export failed: {e}")
            return {"CANCELLED"}

        write_manifest(
            os.path.splitext(os.path.basename(path))[0], "characters", path,
            engine=preset, objects=[o.name for o in objs],
            tris=r["tris"], materials=r["materials"],
            rigged=any(o.type == "ARMATURE" for o in objs),
            notes=note + (f"; {r['ngons']} ngons, {len(r['no_uv'])} without UVs"
                          if (r["ngons"] or r["no_uv"]) else "; clean"))
        msg = f"{preset}: {len(objs)} obj, {r['tris']:,} tris -> {os.path.basename(path)}"
        log("system", msg + f" ({note})")
        if r["ngons"] or r["no_uv"]:
            log("system", f"heads up - {r['ngons']} ngons, {len(r['no_uv'])} without UVs")
        self.report({"INFO"}, msg)
        return {"FINISHED"}


class CLAUDE_OT_game_import(Operator):
    """The return leg: engine asset back into Blender, cleaned up on arrival."""

    bl_idname = "claude.game_import"
    bl_label = "Import from engine"
    bl_description = "Import FBX / glTF and clean up scale and duplicate materials"

    filepath: StringProperty(subtype="FILE_PATH")
    filter_glob: StringProperty(default="*.fbx;*.glb;*.gltf;*.obj", options={"HIDDEN"})

    def invoke(self, ctx, event):
        ctx.window_manager.fileselect_add(self)
        return {"RUNNING_MODAL"}

    def execute(self, ctx):
        p = self.filepath
        if not p or not os.path.isfile(p):
            self.report({"ERROR"}, "Pick a file")
            return {"CANCELLED"}
        before = set(bpy.data.objects)
        ext = os.path.splitext(p)[1].lower()
        try:
            if ext == ".fbx":
                bpy.ops.import_scene.fbx(filepath=p, automatic_bone_orientation=True)
            elif ext in (".glb", ".gltf"):
                bpy.ops.import_scene.gltf(filepath=p)
            elif ext == ".obj":
                bpy.ops.wm.obj_import(filepath=p)
            else:
                self.report({"ERROR"}, f"unsupported: {ext}")
                return {"CANCELLED"}
        except Exception as e:
            self.report({"ERROR"}, f"import failed: {e}")
            return {"CANCELLED"}

        new = [o for o in bpy.data.objects if o not in before]
        fixed = 0
        for o in new:
            # FBX from Unity/Unreal routinely lands at 0.01 or 100x.
            if o.type in ("MESH", "ARMATURE") and abs(o.scale.x - 1.0) > 1e-3:
                o.select_set(True)
                fixed += 1
        if fixed:
            ctx.view_layer.objects.active = new[0]
            try:
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            except Exception:
                pass
        r = preflight(new)
        msg = f"imported {len(new)} object(s), {r['tris']:,} tris, {fixed} rescaled"
        log("system", msg)
        self.report({"INFO"}, msg)
        return {"FINISHED"}


# ------------------------------------------------------------------- panels

class CLAUDE_PT_export(Panel):
    bl_label = "ComfyUI control stack"
    bl_idname = "CLAUDE_PT_export"
    bl_parent_id = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"
    bl_options = {"DEFAULT_CLOSED"}

    def draw(self, ctx):
        lay = self.layout
        scn = ctx.scene

        groups = id_groups(scn)
        box = lay.box()
        box.label(text="Characters", icon="OUTLINER_OB_ARMATURE")
        if groups:
            for idx, names in groups.items():
                row = box.row()
                row.label(text=f"id {idx}", icon="DOT")
                row.label(text=", ".join(names)[:26])
        else:
            box.label(text="none assigned", icon="ERROR")
        r = box.row(align=True)
        r.operator("claude.autoid", text="Auto-detect", icon="ZOOM_SELECTED")
        r.operator("claude.assign_id", text="Assign", icon="ADD")

        col = lay.column(align=True)
        col.label(text="Passes")
        r = col.row(align=True)
        r.prop(scn, "claude_pass_rgb", toggle=True, text="Beauty")
        r.prop(scn, "claude_pass_clay", toggle=True, text="Clay")
        r = col.row(align=True)
        r.prop(scn, "claude_pass_depth", toggle=True, text="Depth")
        r = col.row(align=True)
        r.prop(scn, "claude_pass_normal", toggle=True, text="Normal")
        r.prop(scn, "claude_pass_ids", toggle=True, text="ID masks")

        lay.prop(scn, "claude_frame_budget")
        n = scn.frame_end - scn.frame_start + 1
        if scn.claude_frame_budget:
            lay.label(text=f"{n} frames -> {snap_frames(n)} (8N+1, cap {FRAME_CAP})",
                      icon="SEQUENCE")

        col = lay.column(align=True)
        col.operator("claude.bake_physics", icon="PHYSICS")
        op = col.operator("claude.export_control_stack", text="Export still", icon="RENDER_STILL")
        op.animation = False
        op = col.operator("claude.export_control_stack", text="Export sequence", icon="RENDER_ANIMATION")
        op.animation = True
        col.operator("claude.turnaround", icon="OUTLINER_OB_IMAGE")

        if LAST_STACK.get("dir") or scn.get("claude_last_stack"):
            b = lay.box()
            d = LAST_STACK.get("dir") or scn.get("claude_last_stack")
            b.label(text=os.path.basename(d), icon="CHECKMARK")
            if LAST_STACK.get("passes"):
                b.label(text=f"{'/'.join(LAST_STACK['passes'])} | {LAST_STACK['frames']}f")
                b.label(text=f"depth {LAST_STACK['near']:.2f}-{LAST_STACK['far']:.2f}m")

        r = lay.row(align=True)
        r.operator("claude.comfy_push", icon="EXPORT")
        r.operator("claude.comfy_pull", icon="IMPORT")
        lay.prop(scn, "claude_export_dir", text="")


class CLAUDE_PT_game(Panel):
    bl_label = "Game engine"
    bl_idname = "CLAUDE_PT_game"
    bl_parent_id = "CLAUDE_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Claude"
    bl_options = {"DEFAULT_CLOSED"}

    def draw(self, ctx):
        lay = self.layout
        lay.prop(ctx.scene, "claude_game_preset", text="")
        lay.label(text=GAME_PRESETS[ctx.scene.claude_game_preset][4], icon="INFO")
        lay.operator("claude.preflight", icon="CHECKMARK")
        r = lay.row(align=True)
        r.operator("claude.game_export", icon="EXPORT")
        r.operator("claude.game_import", icon="IMPORT")


CLASSES = (ClaudePanelPrefs, CLAUDE_OT_connect, CLAUDE_OT_disconnect,
           CLAUDE_OT_attach, CLAUDE_OT_send, CLAUDE_OT_pump, CLAUDE_OT_quick,
           CLAUDE_OT_interrupt, CLAUDE_OT_queue, CLAUDE_OT_queue_pop,
           CLAUDE_OT_schedule, CLAUDE_OT_tasks_refresh,
           CLAUDE_OT_assign_id, CLAUDE_OT_autoid, CLAUDE_OT_export_control_stack,
           CLAUDE_OT_bake_physics, CLAUDE_OT_turnaround, CLAUDE_OT_comfy_push,
           CLAUDE_OT_comfy_pull, CLAUDE_OT_preflight, CLAUDE_OT_game_export,
           CLAUDE_OT_game_import,
           CLAUDE_PT_panel, CLAUDE_PT_tasks, CLAUDE_PT_export, CLAUDE_PT_game,
           CLAUDE_PT_convo, CLAUDE_PT_scene)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.claude_message = StringProperty(
        name="Message", description="Ask Claude about this scene")
    bpy.types.Scene.claude_mode = EnumProperty(
        name="Mode", default="OWN",
        description="Own spawns a Blender-scoped Claude agent through the web-rig "
                    "bridge. Attached mirrors an existing ComfyUI panel session",
        items=[("OWN", "Own", "Blender's own Claude agent - no ComfyUI needed"),
               ("ATTACHED", "Attached", "Mirror a running ComfyUI panel session")])
    bpy.types.Scene.claude_tab = EnumProperty(
        name="Tab", items=tab_items, description="Desktop session to attach to")
    bpy.types.Scene.claude_export_dir = StringProperty(
        name="Export folder", subtype="DIR_PATH", default="",
        description="Where control stacks land. Blank = alongside the .blend")
    bpy.types.Scene.claude_pass_rgb = BoolProperty(name="RGB", default=True)
    bpy.types.Scene.claude_pass_depth = BoolProperty(name="Depth", default=True)
    bpy.types.Scene.claude_pass_normal = BoolProperty(name="Normal", default=True)
    bpy.types.Scene.claude_pass_ids = BoolProperty(name="ID masks", default=True)
    bpy.types.Scene.claude_pass_clay = BoolProperty(
        name="Clay", default=True,
        description="Render the beauty pass untextured. Prior research on this rig: a "
                    "textured pass makes the model fight the existing surface for control")
    bpy.types.Scene.claude_frame_budget = BoolProperty(
        name="Fit VRAM budget", default=True,
        description="Trim the range to 8N+1 frames, capped at 137 (the 8GB ceiling)")
    bpy.types.Scene.claude_game_preset = EnumProperty(
        name="Engine", default="UNITY",
        items=[("UNITY", "Unity", "FBX, -Z forward / Y up"),
               ("UNREAL", "Unreal", "FBX, X forward / Z up"),
               ("GODOT", "Godot", "glTF 2.0 binary"),
               ("GLTF", "glTF", "glTF 2.0 binary, generic")])
    bpy.types.Scene.claude_send_context = BoolProperty(
        name="Send scene context", default=True,
        description="Prefix each message with selection, mode, object counts and modifiers")


def unregister():
    BRIDGE.disconnect()
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
    for p in ("claude_message", "claude_tab", "claude_send_context", "claude_mode",
              "claude_export_dir", "claude_pass_rgb", "claude_pass_depth",
              "claude_pass_normal", "claude_pass_ids", "claude_pass_clay",
              "claude_frame_budget",
              "claude_game_preset"):
        if hasattr(bpy.types.Scene, p):
            delattr(bpy.types.Scene, p)


if __name__ == "__main__":
    register()
