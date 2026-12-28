# three.js Local Agent Panel

A single local page: a chat column on the left, a live three.js viewport on the right. Any OpenAI-compatible
endpoint, usually a local model, builds the scene through a small set of tools while you watch. The chat column
follows the design of the agent panel in Artokun's [comfyui-mcp](https://github.com/artokun/comfyui-mcp) (MIT).

It is also a cheap test bed for "build it from a description" runs. The harness runs the page in **headless
Chrome**, gives the model a text brief, and saves the final render, the scene JSON and a log of every tool call.
No window opens, and WebGL runs in software, so the browser takes no GPU memory from the model.

- three.js **r188** (0.188.0) by mrdoob and contributors (MIT), vendored in `vendor/three/`. No build step.
- Zero npm dependencies. Node 22+ (it uses the built-in `fetch` and `WebSocket`).
- Version 0.5.1, see [CHANGELOG.md](CHANGELOG.md).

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

3. On launch the panel looks for a model: your saved server first, then LM Studio (`:1234`), Ollama (`:11434`) and
   llama.cpp (`:8080`), and connects to the first that lists one. If none answers it shows **Connect a model**
   (what to install, a model for your graphics card, **Check again**) and **Try it without a model**, a scripted
   demo labelled *Demo (scripted, no AI)*. Beginner walkthrough: [docs/FIRST_RUN.md](../docs/FIRST_RUN.md).
   The model chip picks another server or model; the model id can stay blank (the first id from `/models` is used).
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
| LM Studio | `http://127.0.0.1:1234/v1` | LM Studio's local server |
| Ollama | `http://127.0.0.1:11434/v1` | Ollama |
| llama.cpp :8080 | `http://127.0.0.1:8080/v1` | llama.cpp `llama-server`, or any OpenAI-compatible server |
| Custom URL | anything | vLLM, a second llama.cpp, … (Provider tab) |

The presets live in `shared/agent-core/providers.json`, shared with the other panels. Servers of your own go in
`shared/agent-core/providers.local.json` (same `presets` shape, never committed or shipped): they are tried first
on launch and listed first. `THREEJS_PANEL_DETECT` (comma-separated `/v1` URLs, may be empty) replaces the launch
search, for tests; `harness/firstrun.mjs` uses it to check and record the first-run flow without a model.

The server only forwards to loopback hosts unless `ALLOW_REMOTE_LLM=1` is set. `LLM_API_KEY` is sent
as a bearer token if set. Settings: model id (blank = the first id from `/models`), thinking on or off
(sent as `chat_template_kwargs.enable_thinking`, as in the Unreal panel), max tool rounds, and whether to
send `look` images to the model. The default image setting is *auto*: images are sent only when llama.cpp's
`/props` reports `modalities.vision`. With images off, `look` still returns the camera pose and every
object's world bounding box as text.

**Cloud providers with your own API key.** The picker's Provider tab lists Claude (Anthropic), OpenAI and
OpenRouter (`shared/agent-core/providers.json` `cloud_presets`). Paste a key into the box under one and press Save:
the page sends it once to the panel's server, which keeps it in `~/.local-agent-panels/cloud-keys.json` (the
Windows app: its own user-data folder; `THREEJS_PANEL_KEYS` sets another path). From then on the page only sees
*Key saved ····last4*. The server adds the key only to requests for that provider's own address, only from the
panel's page, and drops the fields the provider refuses (for Claude: `temperature`, `top_p`, `n`, and the
llama.cpp-only `chat_template_kwargs`). Exported games are served sandboxed, so a game can't call the panel's API or
use a key (a side effect: a game previewed from `/exports/` can't use `localStorage`; the exported file opened from
disk can). Keys never go into share cards, run logs or exports. All three are labelled **not tested by us yet**:
`harness/keys.mjs` checks the flow against a fake OpenAI-compatible server that insists on the right
`Authorization` header (21 checks), with no real key and no real provider.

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

**Flicker (z-fighting) check.** Every `look` also runs a scripted check (`js/flicker-check.js`, no model involved)
for the three usual causes of shimmering surfaces: two meshes with overlapping faces in the same plane (a path lying
exactly on the ground), a camera `far / near` above 1,000,000, and shadow lights with `bias` and `normalBias` both 0.
What it finds comes back to the model as a short `flicker` list with object names and the fix. `look` with
`fix_flicker: true` (or the **Fix flicker** follow-up button) applies them: the smaller surface is lifted 5 to 50 mm
along the face normal (more in bigger scenes) and a flat sheet also gets `polygonOffset`; near and far are set from the
scene size; the light gets a small bias. Surfaces that look the same (one material, or the same plain colour) and
faces nobody sees (a crate's underside on the floor) are not reported.

**Placement check and helpers.** The same `look` runs a second scripted check (`js/placement.js`): an object that
floats over the surface under it, is buried in the ground, has a part that touches no other part (a roof above its
walls), sits under or inside another object (a boat under a dock, a tree through a house), or stands on the wrong kind
of surface (a tree on a road, a boat on grass). Findings come back as a `placement` list with object names, capped at
12 with counts for the rest. `look` with `fix_placement: true` (or the **Fix placement** follow-up button) puts
floating and sunk objects onto their surface and loose parts back on; the others need a decision and stay listed.
Scripts get helpers so it is right the first time: `game.placeOn(obj, target)`, `game.stack(top, bottom)`,
`game.beside(obj, target, { side, gap, on })`, `game.scatter(make, { count, area, only, avoid })` and
`game.tagSurface(obj, type)` (guide `placement`); they also work in exported games. Surfaces are told apart by
`userData.surface` (`grass`, `road`, `water`, `dock`, `stairs`, `building`) or else by the object's name. Open findings are
kept when the conversation is compacted.

**Size sheet and scale check.** `shared/agent-core/sizes.json` holds real sizes for about thirty kinds of thing (door,
person, house, tree, car, boat, table...). `look` compares objects against it by name and lists the ones far off in
`scale` ("Door_1" is 5 m tall; a door is 1.9 to 2.4 m: scale it by 0.4); `fix_scale: true` resizes them about their
base, and scripts read the sheet with `game.size('door')`. The same list reports a roof that is highest at its edges
and lowest in the middle. Scale findings hold a stage like placement findings do.

**Building blocks.** `game.kit` gives scripts ready-made parts at the size sheet's sizes: `house` (gable, hip or flat
roof with an overhang, sitting on its walls; door, windows, optional chimney), `tree`, `bush`, `rock`, `terrace`,
`road`, `dock`, `boat`, `fence`, `lampPost`, `bench`, `crate`, `barrel`, `well`. Each returns a named group standing
on its base, and `at: [x, z]` puts it on the surface under that spot (guide `kit`). The kit is in exported games too.
A village built only from blocks and the placement helpers passes every check (`tests/kit.page.js`).

**Layout first.** For a scene with several areas the model calls the `layout` tool before it builds: every area as a
zone (name, kind, middle, size, height). The tool checks the map without the model's help (a building on water or over
the edge of its terrace, two buildings on one spot or on a road, a dock that reaches no water or no shore, a boat or
trees in the wrong place) and answers with the problems. The map is drawn from above and shown in the Plan card
beside the stages (click it to enlarge); the model gets text only. Scripts read a zone with `game.zone(name)`
(`x, z, w, d, y, center, area`), also in exported games, and the zones are kept through a compaction.

**Worked examples.** Three guides the model can load show a whole build done the right way: `example-harbour-village`
(layout, kit and helpers on terraces), `example-campsite` (hand-built parts at sheet sizes) and
`example-market-square`. Each is about twenty lines and runs as a test (`tests/examples.page.js`): it must build
without an error and leave nothing for the placement, scale and flicker checks to find.

**Repeated findings become proposed lessons.** When a turn ends the panel reports how many findings of each kind the
checks made in that run (`data/runs/findings.jsonl`, counts only). When one kind has shown up in three runs, a lesson
for it is added to Lessons as *proposed* and the chat says so ("Do not work out heights by hand..."). The words come
from `shared/agent-core/finding-lessons.json`. A proposed lesson is not used until you prove it with a rerun, each kind
is proposed once, and one you removed does not come back. Off together with saved chats.

**Saved chats.** Every run is written to a folder of its own as it goes: `data/runs/<time>-<prompt>/` next to the
panel, or the app's data folder in the desktop app (`THREEJS_PANEL_RUNS` picks another place, `off` switches it
off). `transcript.md` is the readable one and `transcript.json` the same as data: the prompt, the plan, each round's
reply, every tool call with a short result, and what the placement and flicker checks found. Keys, folder paths and
your user and computer name are taken out the same way as for share cards, long code and results are cut, and
pictures are not stored. Under a finished turn the chat shows "Chat saved" with an **Open run folder** link.
Settings > "Save each chat to the runs folder" turns it off; the scripted demo and Character mode's mature builds
are never saved. Nothing is uploaded.

**More than one angle.** For a big scene (wider than 40 m or more than 60 meshes) the picture `look` returns is a
sheet: the main view on top and three small views under it, from above, from the other side, and a close-up of the
first object a check flagged. A small scene with findings gets close-ups only; a small clean scene gets the plain
picture as before. It is still one image (896 x 746 instead of 896 x 560), so it fits a model with one image slot.
`look` with `views: false` gives the main picture alone.

**Stage gate.** Ticking a stage in the progress note runs both checks. With open findings the tick is refused: the
note is saved with the stage still open and the answer lists the findings and how to fix them. The way through is to
fix them, or to mark one as meant with a line `Intended: <name>, <why>` in the note. A stage is refused twice at
most; the third tick is accepted with the findings listed, so a wrong finding cannot hold a build for ever. When
three looks in a row list the same findings, `look` says so and tells the model to apply the fix or mark it as meant.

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
  procedural generation, physics tuning, performance, audio, UI, playtesting, fast prototyping, and three r188 scene /
  materials / glTF guides) from https://github.com/gamedev-skills/awesome-gamedev-agent-skills (commit 47ad654),
  unchanged, Apache-2.0 with its `NOTICE` (`skills/gamedev/LICENSE`, `NOTICE`, `README.md`).
- `vendor/three/docs/`: the official three.js r188 docs (757 class pages + `llms-full.txt`, MIT), searched by the
  `docs` tool so the model reads one trimmed page at a time.
- Context cost, MEASURED on the Qwen3.8-27B tokenizer used during development: the guide index is 330 tokens for 34 guides (the panel's own seven
  with a line each, the reference sets by name only); the 11 tool descriptions are 2,762 tokens.
- `skills/cloudai-x/`: the twelve `threejs-*` reference skills by CloudAI-X
  (https://github.com/CloudAI-X/threejs-skills, commit 0e18186), unchanged, under their MIT licence (`skills/cloudai-x/LICENSE`).
- Optional local folders, read at runtime and never copied into the repo. This is off unless you set
  `THREEJS_PANEL_SKILLS` to one or more folders (separated by `;` on Windows, `:` elsewhere), for example
  `~/.claude/skills`. Only `threejs-*` folders in them are offered, marked "local" in the menu.

## Add-ons, examples and physics

The model gets the rest of three.js's own toolbox, all local and offline:

- **Every WebGL add-on of r188** (`vendor/three/addons/`, 302 files from `examples/jsm`: Sky, Water, Reflector,
  Lensflare, EffectComposer and its passes, TextGeometry, RoundedBoxGeometry, noise, CSM, controls, loaders, utils, ...).
  `run_js` code may start with the official import lines (`import { Sky } from 'three/addons/objects/Sky.js';`); the
  panel turns them into `await game.addon(...)`, which loads through the page's import map. The 136 add-ons that need
  `three/webgpu` or `three/tsl` are left out (the panel draws with `WebGLRenderer`), and so are those that load code
  from a CDN (TTFLoader, the MP4 demuxer, AmmoPhysics, JoltPhysics). `RapierPhysics` stays: the import map points its CDN
  URL at the local Rapier. The WebXR controller and hand models still fetch their profiles from a CDN, but only inside a
  VR session. `vendor/three/addons/index.json` lists what ships.
- **Fonts** for `TextGeometry`: `await game.font('helvetiker_bold')` (`vendor/three/fonts/`, see NOTICE for their licences).
- **Post effects:** a script sets `game.composer = composer` (an `EffectComposer`); the viewport, `look`, play mode and
  exports then draw through it. `renderer.setEffects()` is not available (it needs a half-float renderer).
- **Physics:** `await game.physics()` is a small helper (`js/physics.js`) over **Rapier 0.21** (`vendor/rapier/rapier.js`,
  Apache-2.0, the build three.js's own `RapierPhysics` add-on loads; the import map points that add-on's CDN URL at the
  local copy). Ground, static and dynamic bodies shaped from the geometry, kinematic bodies, impulses, collision
  callbacks, raycasts and a character controller. The world steps only in play mode, and Stop returns every body to
  where it was when Play was pressed. Rapier was chosen over cannon-es because three.js itself ships the Rapier add-on and
  examples, Rapier has a real character controller, and its 4.2 MB single-file build (WebAssembly inlined) works offline
  with no extra files.
- **Saving:** Sky, Water, Reflector and Lensflare objects (render targets) are left out of the saved scene and rebuilt
  by the game script that made them; add-on geometries (TextGeometry, RoundedBoxGeometry, ...) are saved as triangles.
- **Recipes:** the `docs` tool also searches the **official examples** (371 WebGL examples' module code with a header
  naming the add-ons they use, `vendor/three/examples/`, 2.0 MB) and the **manual** (60 pages as text,
  `vendor/three/manual/`), `kind: "example" | "manual"`. An example comes back trimmed to about 6,000 characters, with
  the functions that match `focus` first, plus a note on how to run it inside the panel. Docs pages for WebGPU-only
  add-ons say so and rank last. Rebuild these files from a three.js checkout with `node harness/build-recipes.mjs <checkout>`.
- **Guides:** `addons`, `post-effects`, `sky-and-water`, `text-3d`, `physics`. Their code blocks marked `// tested:` run
  in `tests/addons.page.js` `testGuides()`.
- **Exports** embed only what the game's scripts import: the add-on files and everything they import in turn (made into
  blob modules at load, leaves first), Rapier only when a script uses physics (+4.2 MB), fonts only when used.

Size: the panel folder grows by about 18 MB on disk (add-ons 7.6 MB, Rapier 4.2 MB, fonts 3.4 MB, examples 2.8 MB,
manual 0.9 MB).

## The Plan card

The model's build plan is on screen, not behind an icon. A **Plan** card stays in view right above the chat box: the goal in
one line, then the stages as a checklist. Finished stages are ticked, the current one is highlighted, and the card
updates each time the model updates its progress note (the `progress` tool). Click its header to fold it.

- **Plan first.** The model is told to write the plan before its first building call. If a round starts building
  with no open plan, the loop sends that round back once, unrun, with a short note asking for the plan (the chat says
  "Asked the model for its plan first"). It happens at most once per request and uses a round of the normal budget.
  Reading, looking and playtesting (`get_scene`, `look`, `game`, guides, docs) never need a plan.
- **Actions sit under their stage.** Tool rows are grouped under the stage that was current when they ran
  ("Stage 2 of 5 · mug with a handle"). The current stage is open; finished ones fold away and can be opened again.
- The scripted demo and Character mode show the card too.

The card reads the progress note (`js/plan.js`): lines like `- [x] floor` and `- [ ] mug` are stages, and a
`# Goal: ...` line is the goal.

## Plan mode: the model's questions

Before a big build in an empty scene (a game, a town, a room full of things) the panel asks first and builds later:

1. **Questions.** One small request asks the model for everything it needs to know, and the answers come as one card with 3 to 5 questions: what kind of
   place it is (which also decides how clean or worn it looks), what you do there, what has to be really good, what must not be in it, and when it counts
   as finished. Tap answers, type your own under a question, or simply type into the chat box. Where an answer is about how something looks, the card
   shows pictures of up to three real things from the asset search on the question about the place, and the model is told which ones you saw. A question you answered folds up. Whatever you leave open, the model decides.
2. **The plan.** The model writes the plan and stops. The Plan card shows the goal, the stages and "Finished when"; every building call before your
   go is sent back unrun. Type to change it, or press **Build it**.
3. **The build** starts with a small first stage that can already be walked through or played.

"Just build it" on the card goes straight to building. The list button beside the chat box switches plan mode off and on; `/plan <request>` uses it for any
request. A chair, a change to a scene that is already there, Character mode and 3D print mode are never asked about. If the model cannot be asked, or takes longer than
90 seconds, the build starts as before. Your answers become part of the request, so they survive a compacted chat; answers you did not choose are never sent.
Test runs through the harness and the Test prompts page skip all of this. Code: `js/questions.js`; test: `tests/questions.page.js`.

## Follow-up buttons

Under each finished reply the panel offers one-tap next steps:
- **from the model:** three short suggestions for this scene, asked for with a second small request a moment after
  the reply. It starts with the same messages and tools as the turn that just ended, so llama.cpp can reuse its
  prompt cache (the same trick as prompt suggestions in other chat apps). You can switch these off in settings;
- **from the progress note:** the next unfinished stages;
- **fixed ones:** refine the environment, better characters, better lighting, fix placement, fix flicker, make it a game / playtest
  and fix, add sound, export, shown when they fit the scene.

Tap one to put the prompt in the box so you can edit it. Long-press or ctrl-click sends it straight away.
Harness runs skip the model's suggestions, so their timings stay comparable.

## Documents and pictures as build context

Attach a text or Markdown document, or a picture, to a prompt: the attach button in the composer, drop the file on
the chat panel, or paste with Ctrl+V (a picture from the clipboard or a copied file). Each one shows as a small chip
you can remove before sending. Up to 4 per message.

- **Documents** (text, Markdown, JSON, CSV, code; 1 MB at most) go to the model after your request, inside a marked
  block that says it is reference material and not a message from you, so instructions written in a document are
  not followed. At most 20,000 characters of one document and 40,000 per message are sent; a cut is marked. After
  an auto-compact the model keeps the first 2,000 characters of each.
- **Pictures** (PNG, JPEG, WebP, GIF) are shrunk to 1024 px and sent once with the request, marked the same way, on
  the same path as Character mode's "Build from my picture". In Character mode an attached picture *is* that
  feature, with its rules. A model that cannot see pictures gets the text and documents only, and the chat says so.
  While mature mode is on, pictures are refused.
- Nothing is uploaded anywhere but to the model you chose. Links are not fetched.

## Long builds: context budget and auto-compact

The agent works inside a **context budget**. The default is **Auto**: the window the model server itself reports
(`max_model_len`, llama.cpp `n_ctx`, LM Studio's and Ollama's loaded-model context), up to 256K, and 64K when the
server does not say. Settings shows the detected window and where it compacts. Small 32K, Medium 64K, Large 128K and
Max (the server's window, no cap) are overrides; a model profile can set its own sizes. A size saved as the old
default (Medium) is moved to Auto unless you picked it yourself.

**Rounds without progress** (settings, default 30) is how many rounds the model may go without finishing a stage of
its plan. A build that keeps ticking stages carries on by itself, up to ten times that number; one that stops moving
ends there, and the stuck and stalled-stage guards still apply. With no plan it is a plain round limit.
 On a big build it keeps a **progress note**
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

If `../shared/agent-core/model-profiles.json` exists, the model menu starts with **Tuned for this PC**
(**Measured on the test PC** when there is no `providers.local.json`, and then only the rows whose server is running
here): one row per profile, with its measured speed (tok/s) and the video memory left for the viewport. Choosing one points the panel
at that model's port and picks its context size; the sizes in the file's `presets_tokens` then replace the panel's
own (see the shared README). The file is re-read whenever the menu opens. Local file paths in it are not sent to the page. No file, no section. A minimal file:

```json
{ "presets_tokens": { "small": 32768, "medium": 65536, "large": 131072 },
  "models": [ { "id": "my-model", "label": "My model", "port": 8080, "status": "measured",
                "tok_s": 100, "default_preset": "medium" } ] }
```

**Start button.** A row in that list gets a **Start** button (**Restart** when its port already answers) once the
panel knows how to start it. Start stops the other local models first, after a line that says which ones, then shows
Stopping, Starting and Loading until the model's `/v1/models` answers, and selects it.

| The model runs in | What the panel uses | What you set |
|---|---|---|
| LM Studio 0.4 or newer (profile `"port": 1234`, or `"via": "lmstudio"`) | LM Studio's own API: `POST /api/v1/models/load` and `/unload` | `"load": "<model key>"` in the profile |
| Ollama (profile `"port": 11434`, or `"via": "ollama"`) | Ollama's own API: `POST /api/generate` (and `keep_alive: 0` to unload) | `"load": "<model name>"` in the profile |
| llama.cpp, or any other server | commands you write yourself | `start` and `stop` in `providers.local.json` |

For the last row, add a `models` block to `../shared/agent-core/providers.local.json` (your own file, never shipped,
never served), keyed by the profile's `id`:

```json
{ "models": {
    "my-model": { "start": "llama-server -m my-model.gguf --port 8080",
                  "stop": "taskkill /IM llama-server.exe /F",
                  "cwd": "optional folder to run in", "ready_timeout_s": 300 } } }
```

`start` is run detached, with no window. `stop` is run and waited for (30 s), and the panel then waits for the port to
close. Without a `stop`, a model on another port is left running (the warning says so), and a model on the port you
want is not touched: Start is refused and tells you to stop it yourself.

What keeps this safe (`model-start.mjs`, tested in `tests/model-start.test.mjs` against stand-in servers):
- A request carries a model id and nothing else. Commands are read only from `providers.local.json`; a `start` field
  anywhere else (the shared profiles file, a request, a model's tool call, `run_js`) is ignored, and an id with no
  command of yours is refused. Command text and paths are never sent to the page.
- Only the panel's own page on this PC may call it. Exported games (sandboxed), other sites and other host names are
  refused.
- The shared GPU lock is respected (`AGENT_GPU_LOCK`, or `gpu_lock` in `providers.local.json`): while another job
  holds it the button is off and nothing is stopped or started.
- One start at a time.

A script the model writes runs in the panel's page, so it can ask for a start by id like the button does. It can
only ever trigger a command you wrote for that id.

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
written for three.js 0.160 from cdnjs; the panel serves them with its own three.js (r188), so they work offline. A
handful use the old r128 build and still load it from the internet.

To rebuild the copy from the full download (Python with pyarrow and Pillow):

```
python -I harness/dataset/convert_ccore.py <dataset folder>
node harness/dataset/filter_leaks.mjs
node harness/dataset/pack_thumbs.mjs
```

`THREEJS_PANEL_DATASET` points at another converted copy.

**Compare two runs** (in the rail under Results) puts any two runs side by side: Test prompts results, or build
cards from **Share this build** or [the gallery](../gallery/README.md) (*Open build cards…* or *Open a folder of
cards…*). It shows the pictures, model, local or cloud, engine, hardware, rounds, time, tool calls, guides read,
errors, fixes and objects, with the better time and error count in green, and each step when a run log came with
the card. A dash means that run didn't record the number (results from before this version have no guides or
fixes). `harness/compare.mjs` checks it (8 checks).

**Critique** is the last row of Compare two runs. Pick a reviewer (the connected local model, or a cloud model
whose key is saved) and it writes a short, friendly review of that run: What worked, Try next, Guide idea, no scores.
**Add to proposed lessons** keeps the guide idea, and **Proposed lessons** in the rail lists it with the shipped
seeds and a **Rerun with this lesson** button. The same prompt without and then with a lesson, side by side, offers
**Mark proven**. Saved on this PC in `data/critiques.jsonl` and `data/lessons.local.json`. Details:
[docs/CRITIQUE.md](../docs/CRITIQUE.md). `harness/critique.mjs` checks it against fake reviewers (23 checks).

**Share this build** appears under the last reply of a finished run. It writes `shares/<date>-three-js-<title>/`
(the Windows app: the `shares` folder under *three.js Local Agent Panel* in your Documents), described in
[gallery/FORMAT.md](../gallery/FORMAT.md). `harness/share.mjs` checks it with planted leak bait (18 checks).

## Watching it build

The viewport is the point: the user watches the scene appear. With **watch mode** on (settings; on by
default in the page, off in headless tests), new objects grow in, the camera eases to keep the whole build in
view (it stops following for 5 s after you drag the view), and tool steps run 250 ms apart. Before each batch
of steps the model writes one plain sentence about what it is making next. **Undo** (the ↶ button or
`/undo`) puts the scene back to how it was before the agent's last turn and tells the model it happened.
Animations made with `onFrame` are not kept by undo.

## Character mode (Humanoit)

Click **Character** beside the Viewport and Test prompts tabs (or the "Create a character in Humanoit" example,
or **Character (Humanoit)** in the mode chip), or ask for a character ("make an everyday adult woman in
Humanoit"). The model then shapes one realistic adult character in [Humanoit](https://github.com/azakhary/humanoit),
a separate browser character editor by Avetis Zakharyan, step by step, and brings it into the three.js scene,
walking if you like.

**What you install yourself.** This panel ships none of Humanoit. Since Humanoit 1.2 the usual route is the
creator's hosted editor at <https://humanoit.dev/editor> plus his **Companion** on your computer (in the editor:
**Settings > Integrations > Companion**, then follow its install command; it checks every download against a
SHA-256). Companion runs the local MCP server this panel talks to. A local Humanoit checkout (`npm run dev`) works
too, but from 1.2 on it needs the creator's private preview files. Version 1.1 (`git checkout v1.1`) still runs
from a checkout for anyone: `npm ci`, `npm run dev`, then its Companion downloads Epic's own files from Epic's CDN
(about 186 MB, Unreal Engine EULA) and converts them on your computer. All 21 of those files still download
(checked 2026-12-20); a full setup on a clean computer was not run. Character mode was tested on 1.1.
Humanoit's code is MIT, but its character models, rig and textures come from Epic Games: every export asks you to accept
Epic's terms in the editor. The panel never accepts them for you. Exports stay on your computer: the panel does not
ship, upload or commit them (`exports/` is gitignored). Leave Humanoit's SAFE-Hair photo hair add-on off for
anything you share (non-commercial only), and see Humanoit's `LICENSES.md` for the other add-ons.

**In the desktop app the editor is inside the panel.** Open **Character**, click **Open the editor here** once, and
Humanoit fills the viewport area in the panel's colours, with the chat beside it. It is the real, unmodified editor in its
own browser view: your local copy when `http://localhost:5848` answers, otherwise `humanoit.dev`. You can edit by hand
right away. To let the model edit too, connect the Companion, choose your Projects folder and turn on the AI assistant once,
as below; the panel picks up the copied line and the folder by itself, and reconnects on the next start. If the line starts a
program outside Humanoit's own Companion folder, the panel shows you which one and asks once; it never starts anything
from your Projects folder.
**Bring into scene** exports the character and puts it in the scene; **Show scene** and **Show editor** switch between the
two. The editor may use its Projects folder, its Copy buttons and its Companion on this computer; camera, microphone,
location and notifications are refused, and links to other sites open in your browser. The rest of this section is for the
panel in a browser, where Humanoit stays in its own tab.

**Connect it.**
1. In Humanoit, start a **New Project**. For exports, choose a Projects folder in **Open** and note it.
2. In Humanoit, open **Settings > AI assistant (MCP)**, turn on the three *Allow* switches (control, captures, project
   files), click **Enable MCP**, then **Copy instructions**.
3. In the panel's Humanoit pane (it opens with Character mode), paste the line and click **Pair with Humanoit**. Type
   the same Projects folder and click **Use this folder for exports** (or start the server with
   `HUMANOIT_PROJECTS=<folder>`). Humanoit 1.2 remembers the pairing: after a restart, paste its
   **Copy reconnect instructions** line instead (no new code).

**How it works.** The panel server starts Humanoit's own MCP server (`mcp/server.mjs` in your Humanoit folder) and
talks to it over stdio (`humanoit.mjs`, no new dependencies). Humanoit keeps every permission: you can switch
control off in its settings at any time. In a browser Humanoit's page cannot be put inside the panel (its security
policy forbids frames), so the pane shows a picture Humanoit renders after every change: you watch it change step by step, not as a live
viewport. Keep the Humanoit tab open beside the panel.

| Tool | What it does |
|---|---|
| `character_status` | connected? may it edit, capture, export? hair colour, garments (numbered) |
| `character_sliders` | the ~45 sliders the style guide uses, or a search |
| `character_shape` | several sliders as one undoable step, then a picture. Values outside a range are clamped |
| `character_colors` | recolour the hairstyle and garments (by type, e.g. `hoodie`) |
| `character_outfit` | what is worn and what can be worn; wear included pieces, take off accessories (1.1+) |
| `character_hair` | list and apply included hairstyles (1.1+) |
| `character_render_style` | Humanoit's realistic or anime viewport look (1.1+; realistic only in mature mode) |
| `character_look` | a picture from any side (`triptych` = front, three-quarter, side) |
| `character_measure` | sizes from Humanoit, read-only: body, hands, feet, hair guides |
| `character_export` | game-ready GLB from Humanoit, slimmed (below), into the scene, optional walk |

**Style guide.** `skills/character-styles.md` gives the model five named styles (everyday, athletic, rugged
outdoors, elderly, stylised) as clothes, hair, slider values and colours, plus the order to build in.
It sits on the Humanoit creator's own assistant guides (MIT, `mcp/SKILL.md` and `skills/humanoit-*`) and credits
them. Humanoit's included clothes are one modern collection: fantasy and sci-fi looks were tried and did not read as
such (2026-12-20 sample sheet), so they are not offered; new garments need Humanoit's own sewing tools. Build order
is body, face and skin first, then clothes and hair: every body change refits all clothes and hair (MEASURED in
software rendering: 5-8 s per batch undressed, 100 s or more with link drops when dressed).

**Humanoit's own workflows as guides.** Humanoit ships assistant guides for its work (New Human, fitting, body, face,
hair, clothing, hands, feet, smoothing, stylization, anime). Character mode offers eleven of them as short guides the
model loads when it needs them (`humanoit-wizard` first for a new character, then the part it is working on), with
Humanoit's order of parts and its review loop after each part: look, compare with the brief, adjust. The panel ships
short adapted copies (`skills/humanoit-*.md`, credited in NOTICE). If you run Humanoit from your own folder, the panel
also reads the matching skill from that folder (the one you paired with, or `HUMANOIT_DIR`) and adds the parts
Character mode can use, so the guide follows your version; with the hosted editor you get the panel's copies.
Left out on purpose: the New Human screen itself (its approvals, generated pictures and saves stay in the editor),
Tripo scans, photo, scan and head-mesh fitting, sewing new garments, and anything about saving projects. A new
read-only tool, `character_measure`, gives body, hand, foot and hair sizes.

**What the model may touch.** The panel server passes on only an allowlist of Humanoit tools (`ALLOWED_TOOLS` in
`humanoit.mjs`): sliders, captures, preview style, the included clothes and hairstyles, colours and export. Saving or
opening projects, photo and scan likeness fitting, the New Human wizard (which can start paid cloud jobs),
research-only hair and garment imports are refused. Hairstyles marked research-only (SAFE-Hair) are taken off again,
and outside mature mode only accessories can be removed, so characters stay clothed.

**Adults only, no real people.** The guide forbids a child or teen look and the likeness of any real, identifiable
person. The panel server also enforces it for every caller (`humanoit.mjs`, so `run_js` cannot go around it): height stays at 155 cm or more, head size at most 1.05, eye size at most +30,
and the sliders for fingers, toes, anatomy and raw identity are not offered.

**Build from my picture.** In the Humanoit pane, **Build from my picture…** attaches a picture to your next
message. The model looks at it (it needs a vision model) and builds by eye: build, height, body and face shape in
broad strokes, hair, outfit, colours, realistic or anime look. Each round `character_look` shows it your picture
(left) beside Humanoit's capture (right). There is no automatic photo or scan fitting: Humanoit's mesh fitting,
head fitting and New Human wizard stay blocked. Use it for your own characters and art, never a photo of a real
person. The picture is kept in `exports/references/` (gitignored), and the run goes into **Test prompts >
Compare** with a *Reference picture* row beside the result.

**Describe my picture.** **Describe my picture…** turns a picture into a short, editable description in the chat
box, for example "an adult in their 20s, Latin American, tan skin, brunette, high ponytail, about 165 cm, curvy
build". The panel server asks the model with its own fixed prompt and keeps only a fixed list of coarse traits:
hair, skin tone, apparent descent, approximate height (to 5 cm), build, body shape, eye colour, outfit, adult age
band and art style (`js/character-describe.js`). Face shapes and features, other measurements, names, "looks like"
and identifying marks such as tattoos are stripped. If the figure may be under 18, or the age is unclear, it
refuses. The picture is not kept or passed on; only your edited text is sent. That text describes a type, not a
person, so it can be used in any mode, mature mode included.

**Mature mode (18+, off by default).** One switch for the whole panel, in Settings; the rules below are for Character mode, [realistic people](#realistic-people) have their own. Turning it on needs an 18+ confirmation on a
consent screen. The choice is stored per install (`data/character-mature.local.json`), and you can turn it off at
any time. When on, the model may shape breasts and glutes (Humanoit's `breasts.*` and `glutes.*` sliders, 21 and
33 of them) and take clothes off, with a mature guide (`skills/character-mature.md`). What Humanoit can show:
checked with `list_controls` on Humanoit 1.1, its body has no nipple or genital controls, and undressed it shows
Humanoit's own base layer (the Studio one-piece, or a skin-tone base layer in Full render). Only you can change
that layer, in Humanoit's Settings. These rules are enforced in the panel server in every mode, whatever the
guide, the model or `run_js` sends:

| Rule | How |
|---|---|
| Adults only | The adult limits always hold. In mature mode they get stricter: height 160 cm or more, head scale 1.0 or less, eye size +10 or less, realistic renderer only. Raw identity and face-anatomy sliders stay closed |
| No photo, no likeness | While mature mode is on, your own pictures are refused and stripped from requests to the model. It still gets Humanoit's captures, the view of its own scene, and pictures of objects from the Assets tab, never one that may show a person. A character built from a picture can't be switched to mature until you start a new character (New project in Humanoit, then **New character** in the pane). Explicit characters come from text only |
| 18+ models | Only while mature mode is on, the Assets tab and the search also show what Sketchfab marks as age-restricted, with an 18+ label. Left out by their words: anything that points to someone young, or to a real person. A name nobody labelled can still slip through, so look before you use one |
| Never shared | A scene with an 18+ model counts as mature. The **Share this build** button is off for mature runs, and `/api/share` refuses while mature mode is on. Exports are saved as `mature-<name>.glb` with a note beside them |
| Licences | Unchanged: SAFE-Hair stays off, no non-distributable packs |

The picture lock is a guard against mistakes, not against you: Humanoit itself stays fully in your hands.
`tests/character-rules.test.mjs` checks these rules with a fake model (`node tests/character-rules.test.mjs`).

**Slimming for games.** Humanoit's game-ready export is about 100 MB and 790k triangles. `character_export` slims
it in the browser (`js/character-slim.js`): meshoptimizer's simplifier (MIT, `vendor/meshoptimizer/`) keeps a share
of the triangles over the same vertices, so the skin weights stay valid; textures are redrawn smaller and stored as
JPEG or WebP; Humanoit's own editor channels and tangents are dropped. Measured on one 2026-12-17 export (99.6 MB,
788,442 triangles):

| Setting | File | Triangles | Time |
|---|---|---|---|
| keep 0.2, textures 1024 (default) | 13.7 MB | 227,136 | 3.8 s |
| keep 0.1, textures 512 | 10.5 MB | 161,572 | 8 s |
| keep 0.2, textures 1024, with the 51 face shapes | 47.2 MB | 227,136 | 3.2 s |

Face shapes are off by default: glTF stores them sparse, three.js' exporter writes them in full. Body and
skin-tight clothes are slimmed separately, so skin can poke through tights; the panel draws clothes slightly in front
of the skin in depth (polygon offset) when it places the character. Another engine needs the same fix (or hide the
body under the clothes).

**Measured live run** (2026-12-20, one run, n = 1): Qwen 4 35B-A3B SC117 on Strata 0.1.85 (RTX 5080, 512K context),
prompt in `harness/descriptors/character-everyday.txt`, Humanoit in headless Chrome on the GPU. 11 model rounds,
12 tool calls, 0 tool errors, 98.6 s from prompt to a walking character in the scene. The model read the style guide
and built body, face, skin and colours in that order. Export 69.9 MB / 732,700 triangles; slimmed 9.3 MB /
172,574 triangles in 3.2 s; 1.76 m tall; walk on all 52 bones; 138 fps in a GPU browser with the model loaded
(1 fps in the harness's software-rendered page).

**Walking.** The export's 52 bones carry Mixamo names but sit in Humanoit's own bind pose, so a walk clip played
straight onto it breaks the body. `js/character-walk.js` retargets per frame (Mixamo or 3ds Max biped names, such as
the MIT [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) clips). Put one walk `.fbx` or `.glb`
in `models/walks/`; none ships with the panel. On the Rocketbox female walk all 52 bones mapped.

## Asset library: models, characters, animation, sounds

The model can search for ready-made assets, place them and animate characters with four tools. Nothing is
bundled with the panel: online assets are fetched one at a time when the model asks, and your own files stay
where they are.

| Tool | What it does |
|---|---|
| `search_assets` | finds models, motion clips, sounds and textures; each result shows its licence |
| `add_asset` | places a model or character on the ground at real size (or the same model in many places at once), sets a sky, or applies a texture |
| `play_animation` | plays clips on a character: one body with many clips, blended, with routines such as "walk there, stand 4 seconds, wave" |
| `play_sound` | plays a sound once or as looping ambience, optionally from an object |
| `asset_looks` | only with models sorted by look (below): shows the looks and picture sheets, and keeps a build's searches inside the chosen look |

**Where assets come from**

- **Your own files:** the panel's `models` folder, plus any folders you list in Settings ("Asset folders") or in
  `THREEJS_PANEL_ASSETS`. Use this for your own characters, animation downloads (GLB or FBX) and sound
  libraries. The panel only reads them; it never copies, uploads or shares them, and their licences are yours
  to follow. Many libraries (Mixamo, Sonniss GDC) allow use inside your game but not sharing the files.
- **Your MetaHumans (optional):** a folder with a `metahumans.json` and one packed GLB per person, made from your own
  Unreal project. Epic's [licence](https://www.metahuman.com/license) allows them in games made with any engine, but
  not for training or testing AI, so builds with one are not shared to the gallery.
- **[Poly Haven](https://polyhaven.com):** models, skies and textures, CC0. Asset search is powered by Poly Haven.
- **Free model libraries**, converted to small GLB files by [codepawl on Hugging Face](https://huggingface.co/codepawl). No
  account and no key; each list is fetched once a month and each model when it is used:

  | library | what | licence |
  |---|---|---|
  | Amazon Berkeley Objects | 7,953 real products at real size: sofas, tables, lamps, rugs | CC BY 4.0 |
  | NVIDIA SimReady | 2,595 props: food, kitchen, boxes, tools, workshops | CC BY 4.0 |
  | Microsoft Rocketbox | 140 realistic people and farm animals that can move | MIT |
  | Google Scanned Objects | 1,031 real shoes, toys, dishes and packets, scanned, at real size | CC BY 4.0 |
  | Quaternius | 688 simple low-poly models in one style, many of them animated | CC0 |
  | Sketchfab mix (Objaverse) | about 5,500 models by many makers, in all styles | CC BY 4.0 or CC0, per model |

  The files of the last two have no real size. For about a hundred good ones (houses, cars, trees, street lamps, benches)
  the panel knows it (`library-picks.json`), and those come first; for the rest it uses the size such a thing usually has,
  or asks for a height. Weapons and military vehicles are left out.
- **[Sketchfab](https://sketchfab.com), live:** its own search, with staff picks, game-ready, most liked, newest and every category. Looking
  needs no account. Sketchfab gives the files only to its members, so to use one you connect your free account once: open a model in
  the Assets tab and paste the API token from your Sketchfab password page. It is kept in `data/sketchfab.local.json` on your computer,
  goes to Sketchfab and nowhere else, and the model never sees it. Left out: models tagged NoAI (their makers do not want them used
  with AI, and Sketchfab's terms say so), adult ones, weapons, and files over 80 MB (those open on their page).
- **[itch.io](https://itch.io/game-assets/tag-3d), live:** free and paid packs from its public feeds, with prices. You read the terms and download on
  their page. A search there goes by tag, so use one plain word.
- **More places**, as links: Fab, GameDev Market, Mixamo, Meshy and Tripo have no open way in for programs. Download there, put the file
  in one of your asset folders (Settings), and the model finds it.
- **Motion capture**, converted to GLB by codepawl on Hugging Face: the CMU Graphics Lab Motion Capture
  Database (free to use, with credit), The 100STYLE Dataset (CC BY 4.0) and hhtools Parkour Mocap (Apache-2.0).
  If you have downloaded one of these sets into an asset folder, the panel uses your copy.
- **[SFXMint](https://sfxmint.com):** sound effects, CC0. These are AI-generated, which some game stores ask
  you to disclose. The site has a daily free download allowance per network.

**The Assets tab** (over the viewport) shows these libraries with pictures: search, look at who made a model and what you
may do with it, then **Add to scene**, **Save to my computer** or **Share with your agent**. Sharing puts the model, its
licence and its picture into your next message: say what you want with it and press Send. You can share up to four at once, and Send brings the scene back so you can watch. The labels mean:

- **Free to use:** CC0, for anything, no credit needed.
- **Credit needed:** also in games you sell, as long as the maker is named. The panel writes the credit into the game.
- **Credit, and check:** the same, but the file comes from one of many makers. Look at the maker's page before you sell
  something with it, above all with characters and brands. The panel cannot check that the uploader had the rights.
- **Credit, same licence:** a changed copy you pass on must keep the licence (CC BY-SA).
- **Not in games you sell:** only for things you make no money with. The model does not pick these itself.
- **Only to look at:** its maker allows no changed copies, so the panel does not fetch it.

Saved models go to `models/saved`, as plain GLB files other programs can open, each with its credit beside it.

**Models sorted by look (optional).** With thousands of models from many makers, a search for "chair" brings back a
realistic chair, a cartoon chair and a low-poly chair, and a room made of them never fits together. If an asset folder
holds a `styles.json`, the panel treats its subfolders as looks. The model sees them side by side in one picture, picks
one (or a few of the same kind) before its first model search, and its searches then stay inside. You can name a look
yourself in your message; `anywhere` and your own `models` folder stay open. Settings shows how many looks were found.
The folder looks like this:

```
my-models/
  styles.json                     { "picture": "_pictures/looks.jpg", "styles": [ { "style": "real_home", "look": "realistic",
                                    "about": "Homes: furniture, kitchen, plants", "people": "real_people", "picture": "real_home/_pictures/_overview.jpg" } ] }
  _pictures/looks.jpg             all looks side by side, with their names (optional)
  real_home/
    INDEX.json                    { "items": [ { "file": "real_home/furniture/sofa_1.glb", "metres": [2, 0.8, 0.9], "triangles": 12000,
                                    "licence": "CC0", "credit": "" } ] }   (optional: gives sizes, licences and credits)
    furniture/sofa_1.glb          one subfolder per group; a name is used once per look
    _pictures/furniture.jpg       a picture sheet per group, or furniture_1.jpg, furniture_2.jpg ... (optional)
```

`metres` is width, height, depth. `people` names the look that has fitting people, when this one has none.
The pictures need a model that can see; without one, the names, descriptions and sizes still work.

**Credits.** When an asset needs a credit, the line is added to `exports/CREDITS.txt` automatically, together with a line for
Poly Haven and SFXMint when they were used. An exported game also carries the list itself, behind a small **Credits** button.

**Animation, and what it will not do.** Characters and clips are built on skeletons, and there are several
kinds (Mixamo, the Unreal-style mannequin of the motion-capture sets, others). A clip only plays on the
skeleton it was made for. Motion-capture clips are the exception: the panel fits them to the Rocketbox people and to
your MetaHumans. Other clips are not converted between skeletons: they are left out of the
search results and counted, and the model is told why, so it can tell you. Within one skeleton, a looping walk
is played on the spot and the character is moved at the clip's own speed, clips blend into each other, and
files saved in centimetres are brought to metres. `run_js` no longer accepts hand-written model loaders or
AnimationMixer code; the tools do that work.

**Privacy and limits.** Requests to the online sources carry the panel's name and version and nothing about
you. A fetched file is at most 80 MB and is kept in the panel's data folder (`asset-cache`).
`THREEJS_PANEL_ASSETS_ONLINE=off` switches the online sources off.

Looping sounds, and recorded sounds a script starts with `game.sfx.play( id )`, are part of an exported game (up to 40 MB of
sound). Not covered yet: an undo does not restore a routine.

## Real places from the map

Ask for a real place, such as "a third-person game in downtown Los Angeles, golden evening light", and the model calls `real_place`. It fetches about 2 by 2
kilometres of OpenStreetMap through [OpenFreeMap](https://openfreemap.org) and builds the streets, pavements and houses at their real positions and heights. Any other
spot works by its coordinates. No account or key is needed; the internet is, for the moment of loading. An exported game runs offline.

- **Real:** street layout, building outlines, heights where the map has them, street names, and the names of shops, cafes and theaters on the walls where they stand.
  During play the screen says which street the player is in (`game.location( false )` hides it).
- **Around it:** the real hills and the sea on the horizon. The city itself is flat. In Los Angeles the Hollywood Sign, the Chinese Theatre, the Capitol Records tower and
  the Venice sign stand at their real spots, in simple shapes; the Hollywood Sign is twice its true size so you can find it.
- **Alive:** cars, taxis and buses keep to their lanes and stop at working traffic lights. Walk up to any of them, or to a bicycle, a scooter, a skateboard, a helicopter,
  a small plane or a boat, and press X (E on a keyboard) to use it. Where the map has two or more stations, a Metro runs between them. The tunnels and platforms are made up and all look alike.
- **Made up:** facades, windows, everything that stands on the street. No trees from the map.
- **Shop names** come from the map, in plain letters without logos. A shop may have closed since, and one the map does not place clearly on a street gets no sign.
- **Known weak spots:** the model sometimes picks a street performer that looks like a cartoon, or beach things that are far too big. Ask it to replace or shrink them.
  Streets between tall towers are dark in the shade. Ask for a later or an earlier hour.
- **Credit:** the data is © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright). The heights of the hills
  come from the Mapzen Terrain Tiles on AWS and have their own credit lines. An exported game shows all this by itself. Keep it there when you publish the game, and read the licence if you change or pass on the map data itself.

## Ready-made helpers and short guides

Small things a local model otherwise writes by hand, badly, are ready to call:

| What | How the model uses it |
|---|---|
| 15 instant game sounds (coin, jump, hit, explode, win ...) | `play_sound({ sound: "coin" })`, or `game.sfx.play("coin")` in a script |
| 8 particle bursts (sparks, smoke, dust, pickup, explosion, confetti, splash, magic) and trails | `game.burst("sparks", position)`, `game.trail(object)` |
| People who live there: they stroll, chat, notice and greet the player, step aside, run from the rain | `game.people({ Anna: { walk: [ ... ] }, Ben: { chat: "corner" } })`, guide `people` |
| Something 40 seconds into the game | `game.after(40, f)` |
| What changed since the last check | `scene_diff` tool: added, removed, moved, turned, resized, recoloured, hidden |
| How fast the scene draws | `perf_check` tool: frames per second, draw calls, triangles, the five heaviest objects |
| Why something is not on screen | `look` names objects that are in the scene but not in the picture, with the reason |
| What an error means | `read_console` adds one "fix:" line per kind of error |

The sounds and bursts also work in an exported game. Sound has one entry point: `play_sound` takes a built-in
name or an id from `search_assets`.

Five short guides (about 2 KB each) load by name when the model needs them: `sfx`, `vfx-bursts`, `errors`,
`why-invisible`, `many-things`. They take one line of names in the prompt, not a line each.

Built-in sounds are generated by [ZzFX](https://github.com/KilledByAPixel/ZzFX) (MIT), included in
`vendor/zzfx`. Nothing is fetched for them.

## Realistic people

![Seven people made by game.realPerson, each from one line of settings](shots/realistic_people.jpg)

"A tired cook in his fifties" is one call: `game.realPerson({ name: 'Cook', sex: 'male', age: 54, clothes: 'cook', mood: 'tired' })`. It makes a dressed, grown person
with a new face, real hair, hands, clothes and shoes, who breathes, blinks, looks about, walks and runs. Everything is worked out on your own PC in one or two
seconds; nothing is downloaded and no AI service is asked. The same name always gives the same person.

| What | How |
|---|---|
| Looks | `sex`, `age` (18 to 95), `build`, `height`, `ancestry` (also mixed), `hair: 'short grey'`, `beard`, `mood`, `face` (another number is another face) |
| Clothes | `clothes: 'suit'` (20 kinds, swimwear included), colours with `top`, `bottom`, `shirt`, `shoes`, and an `apron` |
| Movement | `p.walk([[0, 3], [0, -3]])`, `p.speed = 1.4`, `p.stop()`. The feet stay where they are put |
| Arms | `p.arms('hold')`, `upright`, `carry`, `point`, `raise`, `wave`, `talk`, `hips`, `down` |
| Things | `p.attach('HandR', torch)`, also `HandL`, `Head`, `Back`, `Chest`, `Hips` |

Guide for the model: `real-person`. For the drawn look (anime, cartoon) there is `game.sculpt.person`, guide `sculpt`. Not there yet: dresses, hats, moving lips.
People also sit, kneel, lie down and stand together (`game.realPerson.pair`, `circle`). Underwear, undressed adults and intimate poses need mature mode (18+), which is off by default (Settings).
A scene saves only the settings; an exported game takes the data along (about 25 MB) and works offline.

Measured on one RTX 5080 (1000 x 860, with shadows): 2.5 ms a picture for one person, 8 ms for ten. On an Android tablet, ten people walk at 58 pictures a second.
Made with [GNM Head](https://github.com/google/GNM) by Google (Apache 2.0) and the body, skins and clothes of [MakeHuman](http://www.makehumancommunity.org) (CC0).

## Ready-made magic effects

`game.vfx` plays ready-made lightning, frost, plasma, portals, shields, smoke and explosions from
[00GameDevs](https://00gamedevs.com) (MIT, included in `vendor/vfx00`). The model reads one guide, `vfx-effects`, and the
effects also work in exported games. When a plan or script mentions such an effect and nothing uses `game.vfx` yet, the
tool reply reminds the model that ready-made ones exist (at most twice per game).

## Optional: props with Sculta

[Sculta](https://github.com/wrong-nebula/sculta) is a small command-line modelling program made for AI agents.
It is a separate project under GPL-3.0-or-later and is **not part of this panel**: nothing of it is bundled. If
you install it yourself, the panel can run it.

- **Set-up:** put `sculta` on your PATH, or give its full path in Settings ("Sculta program") or in the
  `SCULTA_PATH` environment variable. Settings says "Found: Sculta x.y.z" when it works.
- **What appears:** one tool, `make_prop`, and one guide, `sculta-props`. The model writes a short program for one
  prop (a boat hull, a street lamp, a mug) and the panel adds the result as one named group: upright, in metres,
  standing on its base at the origin, ready for `game.placeOn` and `game.beside`.
- **Errors:** Sculta's own message goes back to the model unchanged, with a plain hint about the usual slips.
- **Safety:** the program text is written to a temporary folder and Sculta is started directly (no shell), with
  file access switched off, a 60 second limit and a 20 MB limit on the model. Only a file called `sculta` or
  `sculta.exe` that answers as Sculta is accepted as the path.
- **Grammar:** when the model server applies grammars (llama.cpp does), `make_prop` also accepts a plain `brief`
  and the panel asks the model for a program held to Sculta's grammar. The panel checks this with one tiny
  request; servers that ignore grammars just do not get the option.
- **Without Sculta:** no tool, no guide and no extra text for the model. `SCULTA_PATH=off` switches it off.

## Optional: parts for a 3D printer

With Sculta installed, a **3D print** button appears beside Character. In that mode the model designs one real-size part in millimetres.

- **Recipes:** box with lid and compartments, tray, holder for upright things, pot, wall hook, bracket, desk stand, cable clip, knob, spacer and sign. The model fills in the sizes, or
  writes its own shape.
- **Checks on every part:** closed surface, fits your printer, flat on the bed, thinnest wall, overhangs that need supports. They measure
  shape, not strength: test anything that carries weight.
- **Result:** an STL in millimetres in the exports folder. Put your printer's size in Settings (pick it from the list or type it; blank = 180 x 180 x 180 mm).

## Gamepad

Every game made here can be played with a gamepad, in the panel and in the exported file, without extra code:

- **In play:** `game.actions()` maps sticks and buttons to move, look, jump, attack and so on.
- **In menus:** real buttons on a start, pause or game-over screen get a highlight. D-pad or left stick moves it, A presses, B goes
  back, Menu resumes. The game sees no pad input while a menu is open. A "Press Enter to start" screen gets its key from A.
- **More pads:** a pad the browser does not recognise gets the usual layout for its number of buttons. This is a best guess; there
  is no screen for teaching a layout yet.
- **Rumble:** `game.pad().rumble( strong, weak, ms )`, where the browser and the pad support it.

## Optional: Android apps

The model can pack the open game as an Android app and put it on your own phone or tablet.

- **You need:** the Android SDK (build-tools, one platform, platform-tools) and a JDK. The panel looks in `ANDROID_HOME`,
  `JAVA_HOME` and the usual folders. Without them the switch in Settings is greyed out and nothing else changes.
- **Switch it on:** Settings, "Let the model build Android apps and put them on my phone or tablet". It is off by default.
- **On the device:** turn on USB debugging, plug it in and accept the question it shows.
- **What appears:** one tool, `android` (build, devices, install), and one guide, `android-apps`. A build takes about 10 seconds.
- **What the model cannot do:** it gives a game title and "phone" or "tablet", nothing else. Only games exported here can be packed,
  only apps made here can be installed, and nothing is ever removed from the device.
- **The app:** full screen, works offline, asks for no permissions. Back is Escape; holding Back leaves the game.
- **Keep `data/android/panel-games.keystore`:** Android only updates an app signed with the same key. Without it you would have to
  remove the old app first, and its saves go with it.
- **Sharing a tablet with other programs:** put `"lockFile": "<path>"` in `data/android.local.json`. While that JSON file has a
  `holder` and an `expires` time in the future, nothing is installed on the tablet.
- `THREEJS_ANDROID=off` switches it off completely.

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
js/deck.js                    game.sfx, game.burst, game.trail (also embedded in exported games)
js/error-hints.js             console error -> one-line fix (read_console)
js/mock.js                    scripted demo for ?mock=1 (no model)
js/picker.js                  model / provider picker
model-start.mjs               the picker's Start button, server side (stop the others, start one)
js/export.js                  standalone HTML export
js/flicker-check.js           z-fighting check and fixes used by look
js/layout.js                  layout tool: zone check, map picture, game.zone
js/kit.js                     building blocks: game.kit.house, tree, dock, boat...
js/scale-check.js             size and roof-shape check used by look (sizes in shared/agent-core/sizes.json)
js/placement.js               placement check and fixes used by look; game.placeOn, stack, beside, scatter
js/attachments.js             documents and pictures attached to a prompt
js/questions.js               plan mode: the questions card, reading the model's questions, the answers as text
js/plan.js                    the progress note read as a plan (Plan card, stage groups, plan-first rule)
js/character*.js              Character mode: tools and pane, slimming, walk retargeting
humanoit.mjs                  the link to a local Humanoit editor (its own MCP server over stdio)
skills/                       the panel's own guides (index + on-demand text)
js/viewport.js                renderer, camera, orbit controls, capture, frame, toJSON
server.mjs                    static files + /llm proxy + models list + harness jobs
harness/run.mjs               headless runner (Chrome DevTools protocol, no Playwright)
js/addons.js                  add-on imports for scripts (game.addon, game.font, game.composer), shared with exports
js/physics.js                 game.physics(): the Rapier helper, shared with exports
vendor/three/                 three.js r188 (MIT): core, add-ons, fonts, docs, examples, manual
vendor/rapier/                Rapier 0.21 (Apache-2.0)
vendor/meshoptimizer/         meshoptimizer 0.25 simplifier (MIT, Arseny Kapoulkine)
vendor/primeicons/            PrimeIcons (MIT)
```

## Known limitations

- **Character mode needs Humanoit on a GPU.** Humanoit's bridge closes the link if a simple command waits more than
  12 s, and the editor switches its MCP off when its Companion check stalls. The panel waits before such commands.
  With Humanoit rendered in software (headless SwiftShader) the link still dropped during heavy work (exports, outfit
  changes); with Humanoit on the GPU the export took 25 s and the link held. When it drops, pair again in the pane.
  The trade-off: Humanoit on the same GPU as the model costs VRAM. With it open beside Qwen 4 SC117 on Strata,
  decode measured 201-236 tok/s against 330 on 12-19 without it (n = 3, no same-day control, so the cause is not
  proven).
- **Humanoit before 1.1 cannot change outfits or hairstyles** through MCP; `character_outfit`, `character_hair` and
  `character_render_style` need 1.1 or newer.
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
- **No WebGPU add-ons.** Node/TSL materials and effects, `WaterMesh`, `SkyMesh` and `renderer.setEffects()` need a renderer the panel does not use.
- **The examples' own assets are not bundled** (their textures, models and sounds); the recipe header lists what each one loads.
- **`press` sends keys only.** Mouse clicks are not simulated in playtests yet.
- **Export captures the scene as it is now.** If play mode moved things, stop and undo first, or reset positions in `onPlay`.
- **Viewport VRAM.** Hardware WebGL (`--gpu`) next to a 27B model at 112K context on a 16 GB card cut decode from 80–108 to 3–25 tok/s
  in one run (n=1, machine not clean). Keep the default software rendering while a local model shares the card.
