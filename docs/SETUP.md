# Claude Agent Panels — what this is and how to run it

Four packages. One local bridge, three application panels. Everything runs on **your own
Claude subscription** via the Claude Code CLI — no API keys, no accounts, nothing leaves
localhost.

MIT. Take it, fork it, absorb it into comfyui-mcp, or bin it.

---

## The idea in one paragraph

`comfyui-mcp` proved that an agent living *inside* the application beats an agent looking at
it from outside. This is that idea pointed at three more applications. Each panel spawns its
**own** Claude agent with its own tool allowlist and its own brief, all through one small
bridge. They don't depend on each other — closing ComfyUI doesn't kill the Blender agent,
closing Blender doesn't kill Unity.

```
                      ┌─ Chrome extension   web_*      → your real logged-in browser
agent ── bridge ──────┼─ Blender addon      bpy        → your live scene
                      └─ Unity Editor       unity_*    → your open project
```

---

## What each one actually does

### `claude-agent-bridge` — the hub
One `server.mjs`, **zero dependencies**, Node 18+. Holds the host profiles (`browser`,
`blender`, `unity`), mints an auth token, and spawns a scoped `claude` process per request.
Commands are namespaced by client so two panels long-polling the same endpoint never swallow
each other's traffic.

### `claude-browser-agent` — Chrome
Drives your **real, logged-in Chrome**, so it works where headless dies: Cloudflare, login
walls, paywalls. Reads video (`web_transcript` returns timed captions **and** a storyboard
contact sheet), screenshots full pages by scroll-and-stitch, harvests feeds into structured
records, clicks by visible text, and records/replays real interaction traces.

### `claude-blender-agent` — Blender 5.1
Chats about the **live scene**, and exports the things a diffusion pipeline actually needs:
- **Control stacks** — clay, depth, normal and a **per-character Cryptomatte matte**, pixel-aligned
- **Identity sheets** — front / ¾ / profile / back at fixed 85 mm, the reference set for a character LoRA
- **Push/pull ComfyUI** — uploads via `/upload/image`, pulls the newest render back onto the camera
- **Game export** — Unity / Unreal / Godot presets with a preflight (tris, ngons, missing UVs)

### `claude-unity-agent` — Unity 6000.5.1f1
Reads the scene graph, imports assets, screenshots the editor so the agent can *see*, and —
the useful bit — `unity_refresh` + `unity_console` give it a **write-code loop**: it writes a
`.cs` file, recompiles, and reads its own compile errors. There is deliberately **no C# eval**;
every change is a reviewable file on disk.

---

## Setup

### Prerequisites
- **Node 18+**
- **[Claude Code CLI](https://claude.com/code)** on PATH, signed in once (`claude`)
- Per panel: Chrome · **Blender 5.1** · **Unity 6000.5.1f1**

### 1. Bridge (required — nothing works without it)
```sh
cd claude-agent-bridge
node server.mjs
```
Writes `.token` beside itself on first run. Leave it running.

### 2. Chrome
`chrome://extensions` → **Developer mode** → **Load unpacked** → the `extension/` folder.
Open the side panel.

### 3. Blender
Preferences → Add-ons → **Install from Disk** → `addon/claude_panel.py` → enable.
Then in the 3D viewport: **N → Claude**.

⚠️ **Also needs [`ahujasid/blender-mcp`](https://github.com/ahujasid/blender-mcp) installed and
its server started inside Blender, plus `uvx` on PATH.** That addon is the hands; this one is
the chat surface and the export tooling. You'll hit this in the first five minutes otherwise.

⚠️ **Blender 5.1 specifically.** The exporter uses `scene.compositing_node_group`,
`ShaderNodeMapRange` in a compositor tree, and `OutputFile.directory` / `file_output_items` —
none exist in 4.x. It throws rather than degrading.

### 4. Unity
Copy `Assets/ClaudePanel/` into your project → **Window → Claude Panel**.
Editor-only asmdef, `autoReferenced: false`, zero references — it cannot touch your assembly
graph and deletes cleanly in one folder.

### Optional config
| Env var | Default | |
|---|---|---|
| `WEBRIG_PORT` | `8791` | bridge port |
| `WEBRIG_OPERATOR` | — | one line about who runs this, injected into every brief |
| `WEBRIG_UNITY_PROJECT` | bridge dir | which Unity project the `unity` host works in |
| `CLAUDE_EXCHANGE` | `~/ClaudeExchange` | shared artifact folder |
| `WEBRIG_SITES` | open | domain allowlist for the browser host |

---

## How the panels talk to each other

**They don't.** Worth being precise about, because it's easy to oversell.

They share two things, neither of which is a channel:

1. **The bridge** — shared plumbing, but agents are isolated. Commands are namespaced by
   client (`/poll?client=unity`) *specifically so* they can't see each other's traffic.
2. **An exchange folder** — asynchronous file handoff. Blender writes a control stack plus a
   JSON manifest saying which mask is which character, the depth range, the resolution. Another
   panel reads it later, when asked. No notification, no request, no conversation.

So: *independent agents that collaborate by passing self-describing files through a shared
folder.* Like a shared drive with a filing convention, not a chat room.

`/enqueue` already takes a `client` param, so routing a command from one panel to another is a
small addition. Nothing does it today.

---

## Content limits

The agent's brief always carries absolute limits that no setting changes: nothing
sexual involving minors or anyone depicted as underage, no sexual deepfakes of real
identifiable people, nothing depicting real non-consensual acts.

---

## Honest state

**It all works on one machine. None of it has been installed from these zips onto a clean
box.** Most likely rough edges: the bridge starting with the template `agent-mcp.json` (no
token yet, relative `./server.mjs` path), and the Chrome extension expecting the bridge on
8791.

Each README has a **"Known limitations"** section listing what's actually broken rather than
what's aspirational. Shared ones: no conversation continuity (each message is a fresh agent
session), and no interrupt that reaches the agent (stopping halts the stream, not the CLI).

Some things in there were expensive to learn and might save you time regardless of whether you
use any of this:

- `IndexOB` **does not exist in EEVEE** — the view-layer property sets happily, an ID Mask
  chain builds without error, and the render silently writes nothing. Use Cryptomatte.
- **ComfyUI depth maps must be normalised against a FIXED range.** Blender's Normalize node
  rescales per frame, so anything that moves makes the map breathe and the video model reads
  it as scene motion.
- **Unity throttles `EditorApplication.update` in the background**, so a long-poll started
  before focus loss never completes. Needs a watchdog or it wedges permanently.
- **Windows `shell: true` argv**: Node joins args with spaces and does not quote them, and
  `cmd.exe` acts on `< > | & ^` even inside quotes. A brief containing `retopo -> UV unwrap`
  died with `unknown option '->'`.
