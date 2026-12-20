# Known issues (v0.1.0)

What breaks in each panel, the workaround, and where it stands. Written from real runs, not from reading the code.
Every number here was measured on one machine: **RTX 5080 16 GB, 64 GB RAM, Windows 11**, with the model on the
same card as the app. Your numbers will differ.

Status words: **fixed** (with the commit), **fixed, offline only** (a headless or replay test passes, but no live model
run has used the fix yet), **open**, **by design**.

The shared lessons behind most of these fixes, as full records (root cause, what was tried, predicted, observed), are
in [`shared/agent-core/LESSONS.md`](../shared/agent-core/LESSONS.md).

---

## Every panel

| What breaks | Workaround | Status |
|---|---|---|
| A local model gets stuck on one stage of a long build: it keeps making *different* mistakes, rewrites its progress note, and uses every round without finishing (Unreal: 150 rounds on a sunset sky) | Watch the progress note; stop and re-prompt that stage | **Fixed, offline only** (stage-stall guard: warn after 25 rounds on one stage, stop after 50 and ask you; LESSONS #10). Wired into all four panels |
| The model says it checked things it didn't ("verified", "dark blue ocean" that renders purple, "rocks and grass" the camera can't see) | Use `look` or a render yourself before trusting a summary | **Open**, a limit of today's local models. Prompts and guides ask it to describe only what it checked |
| Results from a 35B-class local model are blocky and primitive next to a frontier model on the same prompt | Stage the brief (one stage at a time, a look after each); see [docs/PROMPTS.md](PROMPTS.md) | By design: this is what local models do today |
| Rendering the app's viewport on the GPU that also runs the model can slow decoding a lot (three.js: 3-25 tok/s with hardware WebGL against 80-108 with software GL, a 27B at 112K context, n = 1) | Software rendering, headless or batch mode while the model works; render on change | **Open**, a setup limit. Measured per panel below |
| No grammar-constrained tool calls: a malformed call goes back to the model as an error to retry | none | **Open** |
| Context preset defaults differed between `compact.py`/`compact.mjs` (16K / 112K) and `model-profiles.json` (32K / 128K) | none needed | **Fixed** (5b8993c, 09e0884: Small 32K, Medium 64K, Large 128K everywhere) |
| Tested on one Windows 11 machine. Not installed from a clean clone on macOS or Linux | | **Open** |

## three.js panel (`threejs/`)

| What breaks | Workaround | Status |
|---|---|---|
| A reply cut off at the output limit ended the whole run (HTTP 500 from llama.cpp on half a tool call) | none needed | **Fixed** (output limit follows the budget, cut-off is recoverable, LESSONS #1) |
| The same failing call 24 times in a row | none needed | **Fixed** (repeat-error guard, stops at 6, LESSONS #2) |
| Progress note never ticked, so every compaction restarted at stage 1 | none needed | **Fixed** (reminders and a refresh before compacting, LESSONS #3) |
| The game's own full-screen menu covered the chat column | none needed | **Fixed** (`game.ui` box inside the viewport, LESSONS #4) |
| Chase camera inside a wall, half the clip grey | none needed | **Fixed in the guide** (camera raycast recipe, LESSONS #5) |
| A model wrapped the scene in a 1,386 m sky sphere, so `look` and the final render showed one coloured disc (Muse Glimmer 1.5 30B) | Ask it to delete the sphere | **Fixed, offline only** (6987353: framing leaves out a mesh that wraps the scene and a flat mesh 2x wider than the rest; `look` says what it left out. Checked on the three saved scenes) |
| A distant sun or halo keeps the frame wide, so the island looks small | The model can pass `camera_position` / `camera_target` to `look` | **Open**, minor |
| The 30-round cap is tight for slow models (a 95B-A7B with experts in RAM needed all 30) | Raise "max tool rounds" in settings, or `--rounds` | **Open** |
| Not tested on WebGPU; the viewport uses `WebGLRenderer` | | **Open** |
| `run_js` runs with the page's full rights; a synchronous infinite loop hangs the page (the harness timeout ends the run) | Use it with a local model on your own machine only | By design |
| SwiftShader (software GL) is slow for heavy scenes | `--gpu`, but not while a model shares the card | By design |
| One scene per page; "New chat" clears the scene too | Export first | **Open** |
| The panel can't resize the model server's context; the budget only decides when to compact | Start the server at the right size for your card | **Open** |

## Blender panel (`blender/addon_local/`, Blender 5.3)

| What breaks | Workaround | Status |
|---|---|---|
| The model drew its sunset sky with Window/Camera texture coordinates, so it showed only from one framing | none needed | **Fixed** (1eae591: a check after each script flags it; sky-and-world guide). MEASURED live 12-19: the model used a Sky Texture |
| The model's camera cut off the top of the lighthouse | none needed | **Fixed** (1eae591: names the objects outside the frame; camera-framing guide). MEASURED live 12-19: the whole lighthouse in the camera frame |
| The model switched the viewport to Material Preview / Rendered 5 times despite the Solid rule, costing VRAM next to the model | none needed | **Fixed** (1eae591: set back to Solid after every tool call while the local model works). MEASURED live 12-19: shading never changed |
| The sea plane's edge showed in the render | Make the plane reach the horizon | **Fixed in the guide** (42ecac6, build-a-scene) |
| Typing and the mouse wheel in the chat column were only driven by scripts, never by a person | Report what you see | **Open** |
| The full-height chat column is made by splitting areas; unusual layouts (no 3D view, many stacked areas) may give a narrow column or none | View > MCP Chat reopens it | Works on the default Layout workspace; others untried |
| `guard_layout` (reopen the column, leave full screen) never triggered live | View > MCP Chat | **Open**, has a fallback |
| `install_to_blender53.cmd` is Windows-only; it also copies `shared/agent-core/{compact.py,prompts.json,model-profiles.json}` into the add-on | On macOS/Linux copy `mcp_panel_local/` and those three files into Blender's add-ons folder by hand | **Open** |
| The 9 guides were checked only on Blender 5.3.0 (`tools/skill_check.py`: 24/24 code blocks pass) | | Not tried on 4.x or 5.1 |
| The Claude backend needs the Claude Code CLI on PATH and your own login | | By design; tested headless once (49 s, a cube added) |

## Unity panel (`unity/`, Unity 6000.7.1f1 LTS; also passes on 6000.6.8f1; the two earliest 12-19 runs used 6000.5.1f1)

| What breaks | Workaround | Status |
|---|---|---|
| The model scaled the sea plane to (12, 12, 1); Unity's Plane is 10 x 10 m in XZ, so the sea became a 120 x 10 m strip | Tell the model "scale planes in x and z" | **Fixed** (cf9feb6: hint in create/modify_object). MEASURED live 12-19: the sea came out [12, 1, 12], square |
| `renderer.material` in edit mode leaks a material copy and logs a console error | Harmless | **Fixed** (cf9feb6: run_csharp says use `sharedMaterial`). MEASURED live 12-19: the model used `new Material(sharedMaterial)`, 0 console errors |
| The Claude (cloud) backend ran with no consent card, so its runs carried no consent record | none needed | **Fixed, headless only** (862fb84: card, stored answer per provider, consent in results). Not yet seen by a person in a window |
| The bundled `Editor/AgentCore/prompts.json` copy was behind the shared one (missing the consent keys) | none needed | **Fixed** (keys match the shared file) |
| The overview look includes the huge sea and sky dome, so the island is small in the frame | Ask for a closer look | **Open** (the same family as LESSONS #11) |
| On 6000.7, `run_csharp` couldn't find the compiler (Unity moved `dotnet.exe` to `Data/DotNetSdk`) | none needed | **Fixed** (60ab757, both versions; self-test 615 ms on 6000.7.1f1) |
| The model ticked a stage it hadn't finished (palms built as bare trunks after "trunk segments and leaves"), and looked only 4 times in 19 rounds | Ask it to look at each stage | **Open**, a model limit |
| A visible Unity window slowed the model a lot (11-18 tok/s windowed against 111-166 in batch mode, Qwen 4 35B-A3B) | Batch mode, or the Claude backend (no GPU) | Setup limit |
| In a short dock (~760 px) the settings card pushes the header and composer out of view; it doesn't scroll | Make the dock taller, or close settings | **Open** |
| The viewport server on :9886 (framing for /look and /select, Ctrl+Z after a POST /op) was checked only in batch mode | | **Open** |
| Unity throttles `EditorApplication.update` in the background; a poll started just before the editor loses focus used to wedge | none (45 s watchdog recovers) | Fixed; expect latency while unfocused |
| Any compile error puts the project in Safe Mode, and the panel won't load (glTFast 6.19.0 with Shader Graph but no URP does this) | Fix the error first | By design (Unity) |
| No `.meta` files are tracked, so Unity makes new GUIDs on import | Harmless for Editor scripts | By design |
| Unity exits with code 198 | Sign in to Unity Hub again | Unity licensing |

## Unreal panel (`unreal/LocalAgentPanel/`, Unreal 5.9)

| What breaks | Workaround | Status |
|---|---|---|
| Stuck on the sunset stage for 150 rounds behind a sky sphere, ended at the 200-round cap (Qwen 4 35B-A3B, 9K budget, 652 s) | Re-prompt the stage when the panel stops | **Fixed, live** (fc1da59 + sky hint). Re-run: no sky sphere; the guard warned at rounds 35 and 83 and stopped the turn at round 108 with a notice (276 s). A local model may still not finish a sunset stage, but the panel now stops and asks instead of looping |
| Black, then flat-colour final frames: SkyAtmosphere scattering turned up ~30x went black (INFERRED from the log), then a scale-500 sky sphere filled every look | Reset SkyAtmosphere, delete the sphere | **Fixed, offline only** (fc1da59: look says where its camera is, warns on black/flat frames and on a camera inside a mesh, treats enclosing meshes as a backdrop; sky hint in the prompt). The live re-run found the black-frame warning never reached the model (`unreal.Array` refuses a slice step and the error was swallowed; 7 of 17 looks were black): fixed in dcc2b6e, tested headless on a real `unreal.Array` (7/7). The warning text is not yet seen in a live rendering run |
| The cloud consent card has only been tested headless (11/11), never seen by a person in a window | Stay on the local backend | **Open** |
| Model profile drop-down and its Editor Preferences save untested in a window | | **Open** |
| Viewport pause does nothing in a commandlet (no level viewport); unmeasured in the windowed editor | | **Open** |
| Decode speed in a build: 219 tok/s median against 413 on the bare server (same model and card). INFERRED cause: offscreen editor rendering on the same GPU. VRAM peaked at 14.2 of 16 GB, no spill | | **Open**, not separated |
| The first `look` in a new project costs about 5 minutes of shader compiling | Wait once | By design (Unreal) |
| Exposure overrides on SceneCapture2D did nothing; the dark frames came from the default grid material | none needed (shapes default to light grey) | Fixed |
| Long folder paths break the plugin build (Unreal path-length limit) | Build from a short path such as `C:\ue59build\LAP` | Documented |
| `agent_loop_test` exits 1 although all 10 checks pass (a scratch-project log line) | | Cosmetic |
| The ▾ caret on the model chip draws as a box | | Cosmetic |

## Bridge + Chrome extension (`bridge/`, `browser/`)

Older (July 2026) and run on Claude Code, not a local model. See their READMEs' "Known limitations". Shared with them:

- No conversation continuity: each message spawns a fresh agent session.
- Stopping halts the stream, not the CLI process.

## Not in this release

- **Roblox Studio panel:** written, but the Luau has never been compiled or run in Studio. Only the model half was tested
  (a headless round trip with a fake Studio). Left out until it runs.
- **Mixar panel** (a port of the Blender panel to Mixar 4.3, a GPLv3 Blender fork): left out of v0.1.0. It ran one
  real headless agent turn, but it is a port of an older Blender panel and has not been opened in Mixar's UI.

---

## Must-fix before v0.1.0 goes public

Tracked in [`RELEASE_DRAFT.md`](../RELEASE_DRAFT.md) (not shipped). Owners are the sessions working on each panel.

| # | Item | Owner | Needs |
|---|---|---|---|
| 1 | Publish from a clean one-commit tree, not the existing private history (old commits hold machine paths) | release | Sean's OK on the repo plan |
| 2 | Strip PNG text metadata from the two Blender CPU renders (they embed a local file path) | Blender + release | **done** (58ddc81, and the public build strips all PNG text chunks) |
| 3 | Scrub `model-profiles.json` (local path, owner's name, test notes) in `shared/` and Unreal's synced copy | release | **done in the public build** |
| 4 | Unity: cloud consent card + resync the bundled `prompts.json` | Unity | **done** (862fb84) |
| 5 | One short live run per panel with tonight's fixes | each panel | **done** in all four (three.js, Unreal dcc2b6e, Unity, Blender 42ecac6) |
| 6 | Three 2-minute hands-on checks: type in the Blender chat column; switch Unreal's and Unity's backend to Claude and see the consent card | Sean | a person at the screen |
