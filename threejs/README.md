# three.js Local Agent Panel

A single local page: a chat column on the left, a live three.js viewport on the right. Any OpenAI-compatible
endpoint, usually a local model, builds the scene through a small set of tools while you watch. The chat column
follows the design of the agent panel in Artokun's [comfyui-mcp](https://github.com/artokun/comfyui-mcp) (MIT).

It is also a cheap test bed for "build it from a description" runs. The harness runs the page in **headless
Chrome**, gives the model a text brief, and saves the final render, the scene JSON and a log of every tool call.
No window opens, and WebGL runs in software, so the browser takes no GPU memory from the model.

- three.js **r187** (0.187.0) by mrdoob and contributors (MIT), vendored in `vendor/three/`. No build step.
- Zero npm dependencies. Node 22+ (it uses the built-in `fetch` and `WebSocket`).
- Version 0.1.1, see [CHANGELOG.md](CHANGELOG.md).

![The lighthouse demo: a local model built this island from one sentence](shots/release-demos/lighthouse_qwen4.png)

*One sentence, "Make a small island with a lighthouse at sunset.", built live by a local model in 17 tool rounds
(67 s), recorded headless: [demo clip](shots/release-demos/lighthouse_qwen4.mp4). Model and speeds below.*

![panel](shots/panel_build.png)

## Quick start

1. Start any OpenAI-compatible server that supports tool calls. With llama.cpp:

   ```sh
   llama-server -m your-model.gguf --port 8080 --jinja -c 65536
   ```

   (`--jinja` turns on the chat template's tool calling.) LM Studio, vLLM and Ollama's `/v1` work too.
2. Start the panel and open the URL:

   ```sh
   cd threejs
   node server.mjs            # http://127.0.0.1:8870/   (--port N to change)
   ```

3. The status pill (or the model chip) opens the settings. The default endpoint is `http://127.0.0.1:8080/v1`;
   the model id can stay blank (the first id from `/models` is used).
4. Type what to build, for example "Make a small island with a lighthouse at sunset."

Nothing else is needed: no model profiles, no `models/` folder, no API key. The panel needs the
`shared/agent-core/` folder next to `threejs/` (the compaction logic and the loop's wording live there).

## The model in the demo

The demo and the speeds below used **Qwen4-35B-A3B abliterated, GSQ-RCO IQ3_XXS GGUF** by SC117
(https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-GSQ-RCO-GGUF, Apache-2.0). It is an abliterated version of
ISTA-DASLab's GSQ-RCO quant (https://huggingface.co/ISTA-DASLab/Qwen4-35B-A3B-GSQ-RCO-GGUF, Apache-2.0, which also
provides the vision projector) of Qwen's Qwen4-35B-A3B (https://huggingface.co/Qwen/Qwen4-35B-A3B, Apache-2.0).
It ran locally with Strata 0.1.85 on one RTX 5080 16 GB, 512K context. Measured decode speed: 330 tok/s on a short
prompt, 452 at a 4K prompt and 413 at a 16K prompt (2026-12-19, one machine). The panel does not depend on this
model: any tool-calling model on an OpenAI-compatible endpoint works.

## Backends

The page talks to its own server (`/llm/...`), which forwards each request to the chosen
OpenAI-compatible `/v1` endpoint. The browser therefore needs no CORS headers from the model server.

| Preset | URL | Typical use |
|---|---|---|
| Local :8080 | `http://127.0.0.1:8080/v1` | llama.cpp `llama-server` or Strata |
| Local :8081 | `http://127.0.0.1:8081/v1` | a second llama.cpp |
| Custom URL | anything | vLLM, LM Studio, Ollama's `/v1`, … |

The server only forwards to loopback hosts unless `ALLOW_REMOTE_LLM=1` is set. `LLM_API_KEY` is sent
as a bearer token if set. Settings: model id (blank = the first id from `/models`), thinking on or off
(sent as `chat_template_kwargs.enable_thinking`, as in the Unreal panel), max tool rounds, and whether to
send `look` images to the model. The default image setting is *auto*: images are sent only when llama.cpp's
`/props` reports `modalities.vision`. With images off, `look` still returns the camera pose and every
object's world bounding box as text.

A Claude backend (through an MCP endpoint, as in the other panels) is not built yet.

## Tools

Eleven short tools covering the eight slots a good small-model tool set fills (see
[`docs/MCP_SURVEY_2026-12-19.md`](../docs/MCP_SURVEY_2026-12-19.md)): state, inspect, mutate, escape hatch,
screenshot, logs, preview and docs. The design follows the three.js tools in comfyui-mcp
(`panel_three_exec` / `panel_three_look`): the same scene-summary shape, `print()` in code, and a picture back
from `look`. They live in one registry table in `js/tools.js` (`name, icon, label, description, parameters, run`).

| Slot | Tool | What it does |
|---|---|---|
| state | `get_scene` | every object: name, type, position, rotation (degrees), scale, colour, world bounding box, lights |
| inspect | `inspect_object` | one object in full (material, geometry parameters, light settings, children), or search names with `find` |
| mutate | `add_object` | box, sphere, cylinder, cone, plane, torus, capsule, group, a light, or `type: "model"` (a GLB from `models/`, scaled to metres and put on the ground; no file lists them); `on_ground` rests it on y = 0 |
| mutate | `modify_object` | move, rotate, scale, resize, recolour, material, light intensity, visibility, rename, re-parent, `remove` |
| escape hatch | `run_js` | JavaScript with `scene`, `THREE`, `camera`, `renderer`, `controls`, `byName()`, `print()`, `onFrame((t, dt) => …)` and `game` in scope; `script: "name"` saves it as a game script |
| screenshot | `look` | frames everything (or uses a given camera) and returns an image plus the camera pose and object boxes as text |
| play / run | `game` | `play`, `stop`, `press` (hold keys for N seconds while playing, get a picture and new console errors back: the model playtests its own game), `export` (one standalone HTML file) |
| logs | `read_console` | the page's errors and warnings, including errors thrown inside `onFrame` animations |
| docs | `skill` | loads one guide from the skills index (below) |
| memory | `progress` | the agent's progress note, kept for compaction and new sessions |

Units are metres, Y is up, the ground is y = 0, rotations are degrees. Errors explain themselves: a
wrong name lists the names that exist. The chat shows each step in plain words ("Adding the lighthouse
tower", "Checking how it looks"). The arguments, code and results sit behind each step's disclosure.

## Skills (slash commands)

The system prompt carries only an index of guides: one line each, about 15 words. A guide's full text loads
only when the model calls `skill(name)`, or when you type `/name` in the composer. `/name` alone
attaches the guide to your next message; `/name do this` sends both at once. Typing `/` opens an
autocomplete menu (arrow keys, Tab or Enter to pick). The menu also has commands: `/undo`, `/new`, `/look`, `/save`.

Where guides come from:
- `skills/*.md`: short guides written for this panel's tools (`build-basics`, `look-and-light`,
  `recipes`, `animate`, `run-js-cheatsheet`, `make-a-game`, the game-mode guides `mode-first-person`, `third-person-camera`, `mode-top-down`, `mode-side-scroller`,
  `mode-isometric` and `mode-racing` (each with a tested rig in `skills/rigs/`), `modeling` for clean characters and props), MIT like the rest of the repo.
- `skills/gamedev/`: fifteen game-design and web-game guides (game feel, cameras, enemy AI, input, level design,
  procedural generation, physics tuning, performance, audio, UI, playtesting, fast prototyping, and three r187 scene /
  materials / glTF guides) from https://github.com/gamedev-skills/awesome-gamedev-agent-skills (commit 47ad654),
  unchanged, Apache-2.0 with its `NOTICE` (`skills/gamedev/LICENSE`, `NOTICE`, `README.md`).
- `vendor/three/docs/`: the official three.js r187 docs (760 class pages + `llms-full.txt`, MIT), searched by the
  `docs` tool so the model reads one trimmed page at a time.
- Context cost, MEASURED on the Qwen3.8-27B tokenizer used during development: the guide index is 330 tokens for 34 guides (the panel's own seven
  with a line each, the reference sets by name only); the 11 tool descriptions are 2,762 tokens.
- `skills/cloudai-x/`: the twelve `threejs-*` reference skills by CloudAI-X
  (https://github.com/CloudAI-X/threejs-skills, commit 0e18186), unchanged, under their MIT licence (`skills/cloudai-x/LICENSE`).
- Optional local folders, read at runtime and never copied into the repo. This is off unless you set
  `THREEJS_PANEL_SKILLS` to one or more folders (separated by `;` on Windows, `:` elsewhere), for example
  `~/.claude/skills`. Only `threejs-*` folders in them are offered, marked "local" in the menu.

## Follow-up buttons

Under each finished reply the panel offers one-tap next steps:
- **from the model:** three short suggestions for this scene, asked for with a second small request a moment after
  the reply. It starts with the same messages and tools as the turn that just ended, so llama.cpp can reuse its
  prompt cache (the same trick as prompt suggestions in other chat apps). You can switch these off in settings;
- **from the progress note:** the next unfinished stages;
- **fixed ones:** refine the environment, better characters, better lighting, make it a game / playtest and fix,
  add sound, export, shown when they fit the scene.

Tap one to put the prompt in the box so you can edit it. Long-press or ctrl-click sends it straight away.
Harness runs skip the model's suggestions, so their timings stay comparable.

## Long builds: context budget and auto-compact

The agent works inside a **context budget** (settings: Small 32K, **Medium 64K default**, Large 128K, Max = the
server's own window, never more than the server was started with; a model profile can set its own sizes). On a big build it keeps a **progress note**
with the `progress` tool: the goal, stages marked [x] or [ ], the current stage, known bugs and key names.
When a reply pushes the conversation past **75% of the budget**, the panel compacts it. It keeps the system prompt
and one message holding the original request, the progress note, a short scene summary and the last three tool
results, then carries on in the same run. The chat says "Compacted the conversation, continuing from stage N of M."
`/continue` starts a fresh session from the progress note with the scene kept. Each compaction is logged in
`log.json` (`compactions`: round, tokens before, budget, messages before and after), and the harness saves
`progress.md`. `--context <preset or tokens>` sets the budget for a run. The logic lives in
[`../shared/agent-core/`](../shared/agent-core) so the other panels can reuse it.
Tested with the scripted fake model and a 6,000-token budget: two compactions, the run finished. A long real-model
build that forces a compaction is still to do.

## Games: play mode and export

Gameplay code is saved as named **game scripts** (`run_js` with `script: "player"`). They are kept with the
scene, re-run after undo, and included in the export. In scope they get `game.playing`, `game.key("w")`,
`game.onPlay(fn)` and `game.onStop(fn)`. The **Play** button over the viewport (or `game` `play`) starts play
mode: orbit controls off, `onPlay` callbacks run, and the keyboard goes to the game. **Export** (or `game`
`export`) writes `exports/<title>.html`: one file with the scene, the scripts and three.js embedded. It
runs offline with a double-click. The `make-a-game` guide teaches the model these rules.
`node harness/run.mjs --page exports/<file>.html --keys w,space` smoke-tests an export headless.

**Game modes.** A game prompt that doesn't say where the camera goes gets a card in the chat before anything is sent:
first person, third person, top-down, side-scroller, isometric, racing, "Let the model choose" or "Scene only". A prompt
that names one ("FPS", "top-down", "kart racing") gets a mode chip in the composer instead, which you can change. The
mode goes into the system prompt with its guide and rig. Scripts can read the gamepad with `game.pad()` (sticks with a
deadzone, `pad.a`, `pad.hit('a')`). Headless runs take `--mode <id>`, and without it the model chooses.

**Camera check.** When the scene has an object named `player`, `game` `press`, `playtest` and `act` also check the
camera: the hero must fill 8-60% of the frame height, sit in the middle of the frame, and not be hidden behind scenery
or behind the camera. A failing check says what is wrong (`camera_check`) and points the model to the
`third-person-camera` guide, which has a tested follow-camera rig. `--page` runs the same check on an export, sampled
every 0.4 s, and also reports frames per second and draw calls.

## Picking the model

The model chip in the composer opens a picker drawn like the ComfyUI MCP panel's. The **Model** tab has a
search over every connected provider's models and "Recently used" (a check marks the active model,
× forgets one), then each provider's live `/models` list. The **Provider** tab shows each endpoint with a
status dot, and lets you add a custom OpenAI-compatible endpoint (LM Studio, vLLM, Ollama's `/v1`, …).

### Measured model profiles (optional)

If `../shared/agent-core/model-profiles.json` exists, the model menu starts with **Tuned for this PC**: one row per
profile, with its measured speed (tok/s) and the video memory left for the viewport. Choosing one points the panel
at that model's port and picks its context size; the sizes in the file's `presets_tokens` then replace the panel's
own (see the shared README). The file is re-read whenever the menu opens. The panel only reads it and never starts or
stops a model; local file paths in it are not sent to the page. No file, no section. A minimal file:

```json
{ "presets_tokens": { "small": 32768, "medium": 65536, "large": 131072 },
  "models": [ { "id": "my-model", "label": "My model", "port": 8080, "status": "measured",
                "tok_s": 100, "default_preset": "medium" } ] }
```

## Example prompts

In [`examples/prompts/`](examples/prompts):

| Prompt | What it shows |
|---|---|
| [lighthouse-island](examples/prompts/lighthouse-island.md) | one sentence, the demo clip |
| [small-village](examples/prompts/small-village.md) | repeated groups (houses), lighting mood |
| [bowling-alley](examples/prompts/bowling-alley.md) | a small playable game: scripts, play mode, self-playtest, export |
| [r187-lighthouse-night](examples/prompts/r187-lighthouse-night.md) | a longer lighthouse brief |
| [library/](examples/prompts/library/INDEX.md) | 20 staged prompts, beginner to hard (scenes, shader pieces, small games) |

## Test prompts

The **Test prompts** tab over the viewport lists ready-made prompts: **Scenes**, **Games by mode** (one or more per
game mode), **Stress tests** and, when it is set up, the **Dataset**. **Run** builds one with the current model, mode and
budget; each row then shows the last result (model, rounds, time, tok/s, stages, tool errors, finished or not) and a
thumbnail. **Compare** shows the latest run of a prompt per model; click a card for the run and its clip.

- The list is `examples/test-prompts.json`. Private prompts go in `test-prompts.local.json` next to it (same shape,
  gitignored, never in a release).
- Results go to `data/test-results.jsonl` with thumbnails in `data/results/` (gitignored).
- Headless batches fill the same results: `node harness/suite.mjs --suite games` (a group), `--suite lighthouse,fp-maze`
  (ids), `--suite dataset:random:10`, `--suite dataset:domain:41` (one per domain), or
  `--suite dataset:domain=aircraft,level=1-3:5`. Add `--base`, `--model`, `--context` or `--mode` as for run.mjs; `--list` shows the prompts
  without running them.

**Dataset.** The Dataset group uses [ccore/ThreeJS-3D-Scenes](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes)
(Copyright (c) 2026 CCORE, MIT licence). A converted copy ships in `datasets/ccore/` (about 60 MB): 4,125 scenes in 41
domains, levels 1-10, with prompts reworded for the panel's tools ("Build this scene: ..."), 256 px WebP thumbnails packed per domain, and
the dataset's own answers packed per domain (`ref/<domain>.json.gz`). Scenes that matched the release's word filter
were dropped. Filter by domain, level and voxel, search, or take **Random 10** or **One per domain**.

**Model vs reference** puts the model's result beside the dataset's answer, run in a sandboxed frame. The answers were
written for three.js 0.160 from cdnjs; the panel serves them with its own three.js (r187), so they work offline. A
handful use the old r128 build and still load it from the internet.

To rebuild the copy from the full download (Python with pyarrow and Pillow):

```
python -I harness/dataset/convert_ccore.py <dataset folder>
node harness/dataset/filter_leaks.mjs
node harness/dataset/pack_thumbs.mjs
```

`THREEJS_PANEL_DATASET` points at another converted copy.

## Watching it build

The viewport is the point: the user watches the scene appear. With **watch mode** on (settings; on by
default in the page, off in headless tests), new objects grow in, the camera eases to keep the whole build in
view (it stops following for 5 s after you drag the view), and tool steps run 250 ms apart. Before each batch
of steps the model writes one plain sentence about what it is making next. **Undo** (the ↶ button or
`/undo`) puts the scene back to how it was before the agent's last turn and tells the model it happened.
Animations made with `onFrame` are not kept by undo.

## Headless runs (the test harness)

```sh
node harness/run.mjs --descriptor harness/descriptors/table-and-mug.txt
node harness/run.mjs --descriptor "Build a snowman with a carrot nose" --base http://127.0.0.1:8080/v1
node harness/run.mjs --mock          # scripted demo, no model (UI screenshots)
```

Each run writes `out/<time>-<name>/`:

| File | What |
|---|---|
| `render.png` | the final scene, framed, 1280×800 |
| `panel.png` | the whole page, chat included |
| `scene.json` | `scene.toJSON()` (helpers left out); load it with `THREE.ObjectLoader` |
| `summary.json` | the object list with world boxes, as `get_scene` sees it |
| `log.json` | descriptor, ok, wall time, rounds, tool calls and errors, every round's timings and token use, every tool call with its args and result, the full message list |
| `console.txt` | the page's console |

Recording a demo clip (whole page, headless, no window):

```sh
node harness/run.mjs --descriptor "Make a small island with a lighthouse at sunset." \
  --size 1920x1080 --demo --record --label "Qwen4-35B-A3B" --credit "…model credit line…"
```

`--demo` shows the empty panel, types the prompt, runs in watch mode and orbits slowly at the end. `--record`
captures the page with the DevTools screencast and writes `demo.mp4` (H.264, 30 fps) with ffmpeg
(`ffmpeg` on PATH or `FFMPEG=<path>`).

Options: `--model`, `--thinking`, `--rounds N`, `--vision auto|on|off`, `--timeout <min>` (default 20),
`--size 1920x1080` (viewport), `--chrome <path>` (or `CHROME_PATH`), and `--gpu` (hardware WebGL
instead of SwiftShader). The harness starts its own server on a free port, kills the Chrome process
tree when it finishes, and exits non-zero when the run failed.

`harness/fake-llm.mjs` is a scripted OpenAI-compatible server for testing the loop with no model:
`node harness/fake-llm.mjs --port 8899`, then `--base http://127.0.0.1:8899/v1`.

## Watch a hidden run from another device

`node harness/live.mjs` (port 8872) serves a small page that shows the newest frame of the run being recorded,
about once a second, and plays finished clips. It only reads `out/`. It listens on 127.0.0.1; to watch from a
phone or tablet, share the port with your own tunnel (for example `tailscale serve --https=8872 http://127.0.0.1:8872`).

## Files

```
index.html  panel.css         page and look (PrimeIcons font, the ComfyUI panel's palette)
js/app.js                     chat UI, settings, harness/mock modes, window.panel API
js/agent.js                   the tool-calling loop
js/tools.js                   tool registry
js/mock.js                    scripted demo for ?mock=1 (no model)
js/picker.js                  model / provider picker
js/export.js                  standalone HTML export
skills/                       the panel's own guides (index + on-demand text)
js/viewport.js                renderer, camera, orbit controls, capture, frame, toJSON
server.mjs                    static files + /llm proxy + models list + harness jobs
harness/run.mjs               headless runner (Chrome DevTools protocol, no Playwright)
vendor/three/                 three.js r187 (MIT) and the addons used
vendor/primeicons/            PrimeIcons (MIT)
```

## Known limitations

- **Not tested on WebGPU.** The viewport uses `WebGLRenderer`.
- **`run_js` runs with the page's full rights.** It is meant for a local model on your own machine.
  A synchronous infinite loop in it hangs the page; the harness timeout then ends the run.
- **SwiftShader is slow for heavy scenes.** That is fine for block-outs. Use `--gpu` for big scenes,
  but not while a model shares the same card.
- **One scene per page.** "New chat" (+) clears the scene too.
- **The panel cannot resize the model server's context.** The budget only decides when to compact. Starting
  the server at the right size for your GPU is the planned auto-fit picker.
- **No grammar-constrained tool calls yet.** On llama.cpp a GBNF grammar (as ChiR24/Unreal_mcp does)
  would stop malformed calls; today a malformed call comes back to the model as an error to retry.
- **The three.js manual pages are not bundled.** The r187 class reference (`vendor/three/docs/`), the panel's guides and the CloudAI-X skills are.
- **`press` sends keys only.** Mouse clicks are not simulated in playtests yet.
- **Export captures the scene as it is now.** If play mode moved things, stop and undo first, or reset positions in `onPlay`.
- **Viewport VRAM.** Hardware WebGL (`--gpu`) next to a 27B model at 112K context on a 16 GB card cut decode from 80–108 to 3–25 tok/s
  in one run (n=1, machine not clean). Keep the default software rendering while a local model shares the card.
