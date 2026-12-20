# Claude Blender Agent

An autonomous Claude agent that lives **inside Blender** — reads your scene, edits it, renders
it, and exports control maps for ComfyUI. It runs on **your own Claude subscription** via the
Claude Code CLI on your machine. No API keys, nothing leaves localhost.

It is a sibling of [Claude Browser Agent](../claude-web-rig-standalone) and shares its bridge.
Panels are deliberately **independent** — this one does not need ComfyUI running, or any other
panel, to work.

## What it can do

| | |
|---|---|
| **Talk to your scene** | Ask about what's selected, what's wrong with the topology, how to make something game-ready. It reads the actual scene, not a description of it |
| **See** | It calls `get_viewport_screenshot` before and after visual changes rather than assuming |
| **Export ControlNet stacks** | One button: **clay, depth, normal and a per-character mask**, pixel-aligned, ready for ComfyUI |
| **Identity sheets** | Front / ¾ / profile / back at a fixed 85 mm — the reference set for a character LoRA or IPAdapter |
| **Push & pull ComfyUI** | Uploads the stack via `/upload/image`; pulls the newest render back onto the camera as a background |
| **Export to engines** | Unity / Unreal / Godot presets with a preflight (tri count, ngons, missing UVs, non-uniform scale) |
| **Bake physics** | Cloth / soft body baked *before* export, so the depth sequence carries the secondary motion |

## Install

**1. Start the bridge** (shared with the browser agent — if it's already running, skip):

```sh
node bridge/server.mjs
```

**2. Install the addon** — Blender → Edit → Preferences → Add-ons → *Install from Disk* →
pick `addon/claude_panel.py` → enable it.

**3. Open the panel** — in the 3D viewport press **N** → **Claude** tab.

Mode is **Own** by default: it spawns its own Blender-scoped agent through the bridge. Set it
to **Attached** only if you want to mirror an existing ComfyUI panel session instead.

> Requires the [Claude Code CLI](https://claude.com/code) on your PATH, signed in once.
> The bridge shells out to it; your subscription does the thinking.

## Configuration

All optional — the defaults work on a normal local setup.

| Env var | Default | Effect |
|---|---|---|
| `CLAUDE_BRIDGE` | `http://127.0.0.1:8791` | Where the bridge is listening |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | Your ComfyUI, for push/pull |
| `CLAUDE_EXCHANGE` | `~/ClaudeExchange` | Shared handoff folder (see below) |

## The exchange

Artifacts are written to a shared folder organised **by kind, not by producer**, so another
tool never needs to know what made something:

```
ClaudeExchange/
  control-stacks/   keyframes/   clips/
  characters/       animations/  identity/
  _manifests/
```

Every artifact gets a JSON manifest carrying what the next stage would otherwise have to
re-measure — which mask is which character, the depth range, tri counts, resolution.

## Things worth knowing

Found by running it, not by reading the code.

- **Depth is normalised against a FIXED range**, computed once for the whole shot. Blender's
  Normalize node rescales *per frame*, which makes anything that moves breathe — a video model
  reads that as scene motion. Only on-screen geometry sets the range; letting an off-screen
  wall corner set the near plane wasted a third of the depth ramp in testing (66% → 95%).
- **Per-character masks use Cryptomatte, not IndexOB.** `IndexOB` does not exist in EEVEE — the
  view-layer property sets happily, an ID Mask chain builds without error, and the render then
  writes nothing.
- **Frame budget is enforced at 8N+1, capped at 137** (~5.7 s), which is the ceiling on an
  8 GB card. A 250-frame range silently becomes 137 and says so.
- **Blender 5.1 moved the compositor** to `scene.compositing_node_group`, dropped
  `CompositorNodeMapRange`/`Math`, and renamed `OutputFile.base_path`/`file_slots` to
  `directory`/`file_output_items`. This addon targets 5.1; on 4.x those calls will fail.
- **Blender 5.1's FBX importer crashes on any FBX containing a light**
  (`CyclesLightSettings` lost `cast_shadow`, but the guard still checks `hasattr(lamp, "cycles")`).
  Not this addon's bug, but you will hit it — patch the guard in
  `scripts/addons_core/io_scene_fbx/import_fbx.py`.

## Limitations

- **Own mode has no true interrupt.** Stop halts *reading* the stream; the spawned CLI runs on.
- **No conversation continuity** — each message is a fresh session. Attached mode keeps one.
- **The modal pump needs a window.** Driven from a script with no UI, replies queue until the
  3D view is open.
- Young software, exercised on one machine.

MIT.
