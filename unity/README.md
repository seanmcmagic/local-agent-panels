# Unity Local MCP Panel

An autonomous Claude agent that lives **inside the Unity editor** — reads your scene, imports
assets, recompiles your scripts and reports the console back. It runs on **your own Claude
subscription** via the Claude Code CLI on your machine. No API keys, nothing leaves localhost.

Sibling of [Claude Browser Agent](../claude-web-rig-standalone) and
[Claude Blender Agent](../claude-blender-agent); they share one bridge. Panels are deliberately
**independent** — this one needs no other panel running.

## What it can do

| Tool | Does |
|---|---|
| `unity_scene_info` | Active scene, dirty flag, hierarchy with components, selection, play mode, render pipeline, console counts |
| `unity_console` | Errors / warnings / logs — **survives domain reload** |
| `unity_refresh` | AssetDatabase refresh + recompile |
| `unity_import_asset` | Copy any file into `Assets/` and import it; optionally instantiate |
| `unity_screenshot` | Scene or Game view → PNG the agent can actually read |
| `unity_menu` | Execute any menu item by path, including your own tools |
| `unity_play` | Enter / exit / pause play mode |

Together, `unity_refresh` + `unity_console` are the **write-code loop**: the agent writes a
`.cs` file, recompiles, and reads its own compile errors.

## Install

**1. Start the bridge** (shared — if it's already running for another panel, skip):

```sh
node bridge/server.mjs
```

**2. Copy `Assets/ClaudePanel/` into your Unity project.** That's it — no package manager,
no dependencies.

**3. Open it** — **Window → Claude Panel.**

> Requires the [Claude Code CLI](https://claude.com/code) on your PATH, signed in once.
> Tested on **Unity 6000.7.1f1** LTS (headless live build, 2026-12-19); also passes on 6000.6.8f1; built on 6000.5.1f1.

## Local-model mode (Window → Unity Local MCP Panel)

A second window that needs no Claude CLI and no bridge: it talks straight to a local
OpenAI-compatible server with tool calls, like `blender/addon_local`.

**First run.** If the saved server doesn't answer, the panel tries LM Studio (1234), Ollama (11434) and
llama.cpp (8080) and switches to the first that lists a model. If none does, it shows **Connect a model**: how to
get LM Studio or Ollama, a model for your graphics card's memory, **Check again**, and **Try it without a model**
(a scripted demo, labelled as one, that builds a table and mug with the panel's real tools). The lists come from
`shared/agent-core/providers.json` (bundled in `Editor/AgentCore/`); your own servers go in a
`providers.local.json` beside it. Beginner guide and video: [docs/FIRST_RUN.md](../docs/FIRST_RUN.md). Tests:
`-executeMethod ClaudePanel.FirstRunSmoke.Run` (no model, 15 checks; set `MCP_DETECT=http://127.0.0.1:9/v1` so
no real server is found) and `ClaudePanel.FirstRunRecord.Run` (records the walkthrough). Layout follows the ComfyUI MCP panel: title + status pill,
quick-action chips, chat with tool ticks, composer with the model name. The **local** button in
the Claude window opens it too.

| Tool | Does |
|---|---|
| `get_scene` | Hierarchy with components, selection, console counts |
| `create_object` | cube / sphere / plane / cylinder / capsule / quad / empty / lights / camera, with transform, colour and glow (`emission`); warns when the parent is stretched and when a quad is used (one-sided) |
| `modify_object` | transform, rename, parent, show/hide, colour, glow, add component (a script the agent just wrote is queued, see below), set `Component.member` values, delete (all undoable) |
| `run_csharp` | A C# snippet compiled **out of process** by Unity's own bundled compiler, loaded from bytes: no domain reload, nothing written to Assets |
| `menu_item` | Any editor menu item |
| `look` | Scene view (or Game view) as a JPEG sent back to the model; with no Scene view open (batch mode) an overview camera frames the scene (a huge flat sea or ground is left out of the framing) |
| `guide` | Reads a how-to page from `Assets/ClaudePanel/Guides/` (see below) |
| `read_console` | Errors / warnings / logs |

Settings (⚙ in the panel, stored in `EditorPrefs`): server URL, **let the model think** (off by
default: `chat_template_kwargs.enable_thinking=false`), **allow system access** (off: `run_csharp`
refuses process, network and file-deletion code).

Headless end-to-end test (no window opens; needs a GPU, so not `-nographics`):

```sh
Unity.exe -batchmode -projectPath <project> -executeMethod ClaudePanel.LocalAgentSmoke.Run \
  -mcpPrompt "add a lit cube on a plane and look" -logFile smoke.log
```

It writes `<project>/SmokeOut/report.json` (per-round tokens and timings, every tool call, the
scene afterwards) and the `look` images.

### Guides (`guide` tool)

Short pages with tested values and code, read on demand so they cost context only when used. The `guide`
tool's description lists them, and the system prompt asks the model to read the matching one before that
kind of work:

| Guide | Covers |
|---|---|
| `lighting-and-sky` | sun angle by time of day, procedural sky, ambient light, fog |
| `materials` | Built-in vs URP shader and property names, shared material assets, real-world values, glass, glow |
| `many-copies` | grouping parts under an empty, prefabs and instances, instancing and static batching |
| `camera-framing` | fitting a camera to the subject (not the sea), angles, Game view check |
| `player-controls` | input backend check, camera-relative movement, orbit-follow camera scripts |
| `post-processing` | URP only: one global Volume with bloom, Neutral tonemapping, grading and vignette; repairs a renderer with no post-processing resources |
| `level-blockout` | Terrain hills painted by slope; ProBuilder stairs, ramp, arch and doorway with colliders (```` ```csharp-probuilder ```` blocks run only where ProBuilder is installed) |

`GuideChecks` runs every example headlessly: each ```` ```csharp ```` block runs in a fresh scene through
`run_csharp`'s own runner, each ```` ```csharp-script ```` block (a whole MonoBehaviour) is compiled, and a
deprecated API (CS0618) counts as a failure. A ```` ```csharp-urp ```` or ```` ```csharp-builtin ```` block
runs only in that render pipeline and is skipped in the other. With a GPU, each block's result is saved to
`SmokeOut/guides/`, and a render that is more than 1% magenta (a shader the pipeline lacks) fails.
Credits for the ideas: `CREDITS.md`.

```sh
Unity.exe -batchmode -nographics -projectPath <project> -executeMethod ClaudePanel.GuideChecks.Run -logFile guides.log
```

### Scripts the agent writes

A new `.cs` only becomes a type after Unity compiles it and reloads the domain, and a reload in the middle
of a run used to kill the agent ("interrupted: scripts recompiled"). Now the panel holds reloads
(`EditorApplication.LockReloadAssemblies`) while a run is busy, so your own script edits also wait until
the run ends. `add_component` for a script that exists but is not compiled yet is queued
(`PendingAttach.cs`); after the run, Unity compiles and the panel adds it, with a chat note. If the script
fails to compile, the note says so and the queue is dropped. `menu_item "Edit/Play"` is refused during a
run; the `play` tool below plays the game instead.

### Playing its own game (`play`, `game_mode`)

- **`play` action `controls`** enters play mode (no domain reload; Enter Play Mode Options and the frame rate
  are put back afterwards) with a fake keyboard, mouse and gamepad, and presses every control like a player:
  W/S/A/D, mouse look, both sticks, Space and gamepad A. It judges each one on screen (W moves the object
  named `player` up the screen, D right, mouse right turns the view right, look inputs run both ways so camera
  drift cancels out). The same check as the three.js panel's, which found A/D swapped from
  `cross(UP, forward)`; in Unity `Vector3.Cross(Vector3.up, forward)` is right, and the hint says so.
- **`play` action `playtest`** plays up to 8 moves and returns one picture strip plus the player's position after each.
- **Scripts written in the same run**: when `play` finds new or changed scripts, the panel saves the call,
  ends the run, lets Unity compile and reload, adds the queued components and carries on with the play test.
  The chat, trace and round stats survive the reload. A compile error goes back to the model as the result.
- **`game_mode`** writes tested rig scripts into `Assets/Scripts/Rig` for first-person, third-person, top-down
  or side-scroller: `RigInput` (every control, one place for the signs), `RigPlayer` on Unity's
  `CharacterController`, `RigCamera` (Cinemachine 3 follow cameras when that package is installed). The model
  builds the level around the player and tunes numbers instead of writing its own movement math.
  Not `com.unity.charactercontroller`: in Unity 6.7 that package is the Entities (ECS) controller.
- Needs the **Input System** package (built into 6.7) with Active Input Handling set to Both or Input System;
  scripts that read the old `Input.GetAxis` cannot be driven by fake input, and the tool says so. The fake
  input is in `Editor/PlayInput/` (its own asmdef, compiled only when the package is present).

### Real assets (`assets`: Poly Haven, CC0)

Search and bring in Poly Haven HDRI skies (they become the skybox and the ambient light) and ground/wall
textures (colour + normal map, tiled about once per 2 m). Same approach as the Blender panel: our own code
against api.polyhaven.com with the panel's own User-Agent, the asset list cached 12 h, 1k files saved under
`Assets/PolyHaven`, and a credit line per asset in `Assets/PolyHaven/CREDITS.txt`. Needs internet; offline,
the tool says so and the build goes on with the procedural sky.

### When the model says it is done

1. **Camera**: if the build fills under 55% of the Game view, is cut off, off-centre or has no camera, the
   panel moves the camera (keeping the model's angle) until it fills about 85%. Rigs, Cinemachine cameras,
   follow scripts and scripted players are left alone.
2. **Look check** (same idea as the Blender panel): a separate request shows the model the Game view and
   asks, as JSON, whether it looks like what was asked. A "no" counts only if a second look from the
   overview agrees; then the problems go back to the model, at most twice. Setting
   `ClaudePanel.Local.LookCheck` (EditorPrefs, default on); off for the Claude backend.

**Waiting for the GPU**: when this PC's shared GPU lock file (`AGENT_GPU_LOCK`, or `gpu_lock` in
`shared/agent-core/providers.local.json`) names another job, the chat says who has it and since when.

### Watching it build

While a run is busy the panel keeps Unity ticking at about 60 Hz even when Unity is not the focused
window (an unfocused editor otherwise slows its updates), and repaints the Scene and Game views after each
step, meant to let you see each object appear as the model makes it (the timer is measured in headless
runs; the on-screen effect in an unfocused editor is not checked yet). `look` also warns the model when over 1% of an
image is magenta, so it fixes the material instead of the lights. On URP, cameras the panel makes have
post-processing on.

### Unity CLI (optional, separate tool)

Unity's free `unity` command (`winget install Unity.CLI`, proprietary licence, not bundled here) can drive
the same editor from outside once its `com.unity.pipeline` package is in the project: `unity wait ready`,
`unity command script recompile --wait` (exit 6 with the compiler error), `script attach`,
`capture game_view`. The panel does not need it: it has its own tools and runs inside the editor. Tested
on 6000.7.1f1 without signing in to a Unity account.

### Long builds (shared agent-core)

The local-model loop follows `shared/agent-core` and the fixes in its `LESSONS.md`, so it behaves like the three.js
panel's:

- **Context presets:** Small 16K, **Medium 64K (the default)**, Large 112K, or Max (the server's whole window),
  chosen in settings and never more than the server's own window. The ring shows the share of the chosen budget.
- **Auto-compaction at 75% of the budget.** First a side request asks the model to rewrite its progress note with
  every finished stage ticked. Then the history is replaced by the system prompt plus one message with the
  original request, the note, the scene hierarchy (depth 2) and the last 3 tool results, and the run carries on.
  The chat shows "Compacted the conversation, continuing from stage N of M."
- **Progress note:** a `progress` tool, the shared `progress_rule` in the system prompt, and a reminder every
  6 rounds without an update. The note survives domain reloads and is saved to `Temp/ClaudePanel/progress.md`.
- **Replies cut off at the output limit:** the limit is up to 12,288 tokens, never more than the room left in the
  budget. A llama.cpp 500 "Failed to parse tool call" is recovered up to 3 times: the model is told to split its
  work.
- **Repeat-error guard:** from the 2nd identical failure the result tells the model to try another way; at 6 the
  panel stops the turn and says why. C# compile errors quote the failing line, e.g.
  `(line 2: island.transform.Rotatee(0, 5, 0);)`.
- **Stage-stall guard** (shared LESSONS 10): this counts the rounds since the progress note last gained a new `[x]`.
  At 25 rounds the model is told to try a simpler way or accept the stage. At 50 the panel stops the turn and asks
  you how to go on. Rewording the note doesn't reset the count, and a note with no stages is ignored. This catches
  a model that hits many *different* errors on one stage, which the repeat-error guard never sees.
- **Brief additions:** the shared `split_rule` (code calls under ~150 lines); game UI stays in the Game view; cameras in the open
  (a one-colour look means the camera is inside something).

All wording, including the cut-off, same-error, reminder, refresh and stop messages, comes from `prompts.json`, with `{name}` placeholders filled as `fillText()` in `compact.mjs` does. It is read from `shared/agent-core/` when the repo sits next to the package, else the copy
in `Editor/AgentCore/prompts.json` (keep the two the same). The round cap is 150, as a backstop.

### Profiles measured on this PC

If `shared/agent-core/model-profiles.json` exists, the settings (gear) list each model under **Tuned for this
PC**. Each row shows the model's measured speed and the video memory left for the viewport. Where the speed was
measured with long prompts, the row shows the 16K figure, because agent prompts run 8-15K tokens. A model that
is still being tuned says so, and the port shows a green dot when a model answers there. Picking a row points
the panel at that model's port and its context size, as in the three.js panel. With a profile picked, the
Context chips show the measured speed for each size.

The panel reads the shared preset sizes from the file, and Max still means the server's whole window. The file
is re-read whenever the settings open. The panel looks for it in these places, in order:

- the folder in `CMCP_AGENT_CORE`;
- the repo's `shared/agent-core`;
- `Documents\local-agent-panels\shared\agent-core`, then `Documents\claude-agent-panels\shared\agent-core`.

The panel never reads the machine paths in `model-profiles.local.json`, and it does not start a model: use the
start scripts. For tests, `-mcpProfile <id>` on `LocalAgentSmoke.Run` picks a profile, and the old settings are
put back on exit.

### Cloud backend: Claude (no GPU use)

In the panel's settings (click the status pill), **Agent backend** switches between the **Local model** and
**Claude**. With Claude, the panel starts Claude Code (`claude -p`, your own subscription, found on PATH) and
points it at this editor's tools through a local MCP endpoint (`UnityMcpServer`, `http://127.0.0.1:8793+/mcp`,
a bearer token per editor session, bound to 127.0.0.1 only). Claude gets exactly the 8 tools above and nothing
else: no shell, no file edits, no web (`--strict-mcp-config`, `--disallowedTools`). Steps show as the same cards,
follow-ups resume the same Claude session, and `look` images reach Claude as MCP image content.

Why: a visible editor and a local model compete for one GPU (MEASURED here: 11–18 tok/s with windowed Unity up,
against 111–166 headless). A cloud agent leaves the GPU to Unity.

Any MCP client can use the same endpoint; Qwen Code, Codex or Gemini CLI could be added as further backends.

**Consent card.** The first time you pick Claude, the panel asks first and doesn't switch until you answer. The card
follows the shared spec in `shared/agent-core/README.md`, with the shared wording from `prompts.json`. It says that
your prompts, scene data and screenshots leave this computer, and that Claude uses your plan's usage limits, with no
charge per build. It also sets out what to expect from a cloud model compared with a local one.

The buttons are **Use Claude** and **Stay local**. Your answer is stored in this user's EditorPrefs, never in the
project, as `{ provider, choice, at }`. **Cloud consent…** in settings shows the card again so you can change it.

A Claude run with no "use" record never starts, even if a script switched the backend. Every Claude run writes the
record as `consent` in its results. When Claude declines something, the panel records that plainly as `refused`,
in Claude's own words, and never works around it.

Headless test: add `-mcpBackend claude` to the test command above. The previous backend is restored on exit. Add
`-mcpConsent use|stay|none` to set a test consent record, which is also put back on exit.

### Viewport + build server (for the ComfyUI agent panel)

`UnityFrameServer` starts with the package on **`127.0.0.1:9886`**. It lets the ComfyUI agent panel watch the
Unity viewport and lets its agent build in the scene. (Blender uses 9876/9877 and Unreal 9887.)

| Route | Returns |
|---|---|
| `GET /status` | `{"online":true,"app":"unity","version":"6000.7.1f1","view":"scene","throttled":false,"graphics":true,"port":9886}` |
| `GET /frame.jpg?w=960&view=scene\|game` | A JPEG of the Scene view camera (the default) or the Game camera. Width defaults to 960 (160–1920); height follows the camera. `X-View` says which camera was used (`game` when no Scene view is open). Frames are cached 150 ms. |
| `GET /ops` | The build operations with their JSON argument schemas: `get_scene`, `create_object`, `modify_object` (move, rotate, scale, colour, rename, parent, add component, set properties, delete), `read_console` |
| `POST /op` `{"op":"create_object","args":{...}}` | `{ok, result, summary, error?}`. An unknown op gets 400. |
| `POST /look` `{"view":"scene"}` | `{ok, image: base64 JPEG 768x432, scene: one-line summary}` |
| `POST /select` `{"names":["Roof","Door"]}` | Selects the objects and frames them in the Scene view, then returns `{ok, image, missing:[...]}` |

The ops are the panel's own build tools, minus `run_csharp` and `menu_item`: there is no code evaluation. Scene
changes go through Unity's Undo, so Ctrl+Z reverts them. Work runs on the main thread.

Safety:
- The server listens on 127.0.0.1 only, and the `Host` header must be `127.0.0.1:<port>` or `localhost:<port>`.
- Any `Origin` other than `http://127.0.0.1:8188` or `http://localhost:8188` gets 403. CORS preflight is answered
  for those two.
- A POST with no `Origin` (curl, scripts) must send `X-CMCP-Token: <token>`. The token is random, made at each
  start and written to `%LOCALAPPDATA%\cmcp\unity-frame-token.txt`.
- `Cache-Control: no-store` on every reply.

Notes:
- **Port:** set the env var `CMCP_UNITY_FRAME_PORT`, or the EditorPrefs int `ClaudePanel.FramePort`, before the
  editor starts. If the port is taken, the server logs one line and stays off.
- **Unfocused editor:** Unity slows its update loop in the background, and frames and ops slow with it. Set
  *Preferences → General → Interaction Mode* to **No Throttling**. `/status` shows `"throttled":true` while
  updates are slow. A frame that takes more than 3 s returns the last cached frame, with the header `X-Stale: 1`.
- **`-nographics` editors:** `/status` shows `"graphics":false`, and frames and looks fail cleanly (503).

## Configuration

| Setting | Default | Where |
|---|---|---|
| Bridge URL | `http://127.0.0.1:8791` | `EditorPrefs` → `ClaudePanel.Url` |
| Listen on/off | on | the panel's **listen** toggle |
| Exchange folder | `~/ClaudeExchange` | `$CLAUDE_EXCHANGE` |

## Three deliberate design decisions

**1. There is no C# eval, on purpose.** Unity has no scripting eval, and the workarounds (emit
a script → force a domain reload → invoke by reflection) cost a 3–5 s stall and risk wedging
the project. Instead the agent **writes real `.cs` files** with its own file tools and calls
`unity_refresh`. Every change is a reviewable file on disk, not an invisible mutation.
(The local-model mode is the exception: a small local model is far better at a short snippet than
at a write-file / recompile / read-console loop, so its `run_csharp` compiles out of process,
which avoids the reload stall described above.)

**2. It is an isolated assembly.** `ClaudePanel.Editor.asmdef` is Editor-only,
`autoReferenced: false`, with **zero references**. It cannot participate in — or violate — your
project's assembly graph, and it deletes cleanly in one folder.

**3. The console is mirrored to a ring buffer + `SessionState`.** Unity's console is not
readable from script, and a recompile reloads the app domain and wipes all static state — so
without persistence the compile errors you most need are the one thing that never survives.

## Things worth knowing

Found by running it.

- **Unity throttles `EditorApplication.update` in the background.** A poll started just before
  the editor loses focus can never complete, which used to leave the poller permanently wedged.
  There is now a 45-second watchdog that aborts the stalled request and recovers — but if the
  editor is unfocused for a long time, expect latency, not instant replies.
- **The panel does not need to be open** to serve tool calls; `ClaudeBridge` is
  `[InitializeOnLoad]`. The window is just the chat surface.
- **Safe Mode blocks everything.** If the project has any compile error, Unity loads a subset
  of assemblies and this panel will not run. Fix the error first.
- **A bad package can put you there** — glTFast 6.19.0 references `LitMaterialExport` under
  `#if UNITY_SHADER_GRAPH` while the class itself is gated `#if USING_URP || USING_HDRP`. With
  Shader Graph present but URP absent, that is an instant Safe Mode.

## Limitations

- No conversation continuity — each message is a fresh agent session.
- No interrupt that reaches the agent; stopping halts the stream, not the CLI process.
- Young software, exercised on one project.

MIT.
