# Changelog

## 0.5.1 (2026-12-28)

A small three.js panel fix. If you turned on mature mode (18+) when it was for Character mode only, it is now off until you agree to it for the whole panel. A card asks once.

## 0.5.0 (2026-12-27)

A three.js panel release. The other panels are unchanged. Details: [threejs/CHANGELOG.md](threejs/CHANGELOG.md).

- **Realistic people from a few words:** "a tired cook in his fifties" gives a whole dressed person with a new face, real hair and hands, who breathes, blinks,
  walks, runs, waves and carries things. Made on your own PC in a second or two, also in exported games. With GNM Head by Google and MakeHuman.
- **They sit, kneel, lie down, hug and stand together,** with twelve moods, long and bright-coloured hair, swimwear, and an anime style on the same body. A camera helper finds a view that shows everybody.
- **Pools and hot tubs** that people can stand and sit in.
- **Mature mode (18+), off by default, is now one switch for the whole panel** instead of Character mode only.
- **Drawn people and creatures from numbers** (0.4.1): anime and cartoon characters without any download.

## 0.4.0 (2026-12-25)

A three.js panel release. The other panels are unchanged. Details: [threejs/CHANGELOG.md](threejs/CHANGELOG.md).

- **Real places:** name a city, a street or a neighborhood and the panel builds it from OpenStreetMap: true streets, buildings with their heights,
  shop names and the name of the street you are on.
- **A city that moves:** traffic with working lights, buses and taxis; cars, bikes, skateboards, a helicopter, a plane and a boat to ride; the Metro.
- **A main menu and controller support** in every walkable real place.
- **Real sky and weather:** a computed sky with day and night, rain, snow and now and then a sandstorm.
- **Assets tab:** about 18,500 free models with pictures, and Sketchfab and itch.io live. **Share with your agent** puts a model into your message.
- **Questions first:** before a big build the model asks what it needs to know in one card, then waits for **Build it**.
- **People who live in the scene:** they walk, chat, greet you, step aside and run from the rain, also in exported games.

## 0.3.0 (2026-12-23)

- **Ready-made magic effects:** `game.vfx` plays lightning, frost, plasma, portals, shields, smoke and explosions from 00GameDevs (MIT, bundled), in the
  panel and in exported games. Guide: `vfx-effects`. The model is reminded of them when its plan or script mentions such an effect.
- **More for the three.js panel:** finished-game helpers (`game.look`, `game.shell`), gamepad menus and rumble, a 3D print mode (needs Sculta),
  optional Android apps, Stop that puts everything back, and exports that handle heavy scenes. Details: [threejs/CHANGELOG.md](threejs/CHANGELOG.md).

### Added (all four panels)

- **Pictures in the composer, as in the ComfyUI panel.** Paste a picture with Ctrl+V, drop a picture file on the
  panel, or pick one with the attach button. Each waits as a chip with a thumbnail and a remove button (4 per
  message, 20 MB each). It is sent once with the request, shrunk to 1024 px, as an image part marked as reference
  material. A model that cannot see pictures gets the text only and the chat says so. With Claude as the backend
  the picture's path is handed over instead, since Claude Code opens files itself.
- **Copy a picture out of the chat.** Sent pictures and viewport looks have a Copy button.
- three.js: text that arrives with a pasted picture is kept, and a long paste (over 800 characters or 12 lines)
  becomes a document chip instead of filling the box.
- Blender, Unity and Unreal read clipboard pictures through `shared/agent-core/clipboard-image.ps1` (Windows
  PowerShell), because their UI toolkits read only text from the clipboard. On macOS and Linux the attach button,
  drop and a pasted file path work; clipboard pictures and Copy do not yet.

## 0.2.2 (2026-12-21)

A three.js panel release. The other panels are unchanged. Details: [threejs/CHANGELOG.md](threejs/CHANGELOG.md).

### Added (three.js panel)
- **three.js r188** replaces r187: core, 302 WebGL add-ons, 357 official examples, the manual and 757 docs pages.
- **Asset library:** `search_assets`, `add_asset`, `play_animation` and `play_sound`. Search covers your own folders
  and free online libraries (Poly Haven, CC0; the CMU, 100STYLE and Parkour motion-capture sets; SFXMint sounds, CC0
  and AI-generated). Nothing is bundled; assets are fetched one at a time and credits that are owed are written to
  `exports/CREDITS.txt`.
- **Characters that animate:** one body with many clips, blending, walks moved at the clip's own speed, routines.
  Clips made for a different skeleton are not offered, and the model is told why.
- **Ready-made sounds and particles:** 15 built-in game sounds (ZzFX, MIT) through `play_sound` and `game.sfx`,
  particle bursts and trails through `game.burst` and `game.trail`. They also work in an exported game.
- **Two new tools:** `scene_diff` (what changed since the last check) and `perf_check` (frames per second, draw
  calls, triangles, heaviest objects).
- **Clearer feedback:** `look` names objects that are hidden, have no size, are see-through or are too small to see.
  `read_console` adds one "fix:" line per kind of error.
- **Optional props with Sculta:** when you have installed Sculta yourself, a `make_prop` tool models curved and
  hollow shapes. Sculta is GPL software and is not included.
- **Character mode guides:** Humanoit's own workflows load as guides in Character mode.
- **WebGPU renderer, experimental and off by default:** a Settings switch draws with three.js's WebGPU renderer.
  Materials, building blocks, pictures, placement, assets and animation work; post effects, Sky and Water do not
  draw there and exported games stay WebGL. An example scene (`threejs/showcase/neon-club.html`) runs on both.

### Changed (three.js panel)
- With r188, a hemisphere or ambient light also reflects on metals, so they are no longer black without an
  environment map. Scenes with an environment map and such a fill light get slightly brighter.
- three.js removed `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass`, `TAARenderPass`, `Water2`, `Refractor` and other
  files in r188. A script that asks for one gets a message naming the replacement. Screen-space ambient occlusion
  and reflections now exist only for the WebGPU renderer.
- Models compressed with meshopt now load. `run_js` sends hand-written model loaders, animation mixers and sound
  code to the tools made for them.

## 0.2.1 (2026-12-20)

A three.js panel release. The other panels change only where they share files (the prompt sentences and the first-run
helpers); their tools are the same as in 0.2.0. Details: [threejs/CHANGELOG.md](threejs/CHANGELOG.md).

### Added (three.js panel)
- **Plan card:** the model writes its plan first and it stays in view above the chat box as a live checklist, with
  the tool rows grouped under their stage.
- **Checks in every `look`**, each a short list the model can act on, each with a one-call fix and a follow-up button:
  flicker (surfaces in the same plane, shadow lights without bias), placement (floating, sunk, a loose part, one thing
  inside another, a tree on a road) and scale (a 5 m door, a roof built upside down).
- **Stage gate:** a stage cannot be ticked while a check has open findings, unless the model marks one as intended.
- **Placement helpers** for scripts and exported games: put an object on the surface under it, stack, set beside,
  scatter on one kind of surface while avoiding footprints.
- **Size sheet:** about thirty everyday things with their real sizes (`shared/agent-core/sizes.json`).
- **Building blocks (`game.kit`):** a house with a correct roof, trees, terraces, roads, a dock, a boat, fences, lamp
  posts and more, at real sizes.
- **Layout first:** a `layout` tool checks a map of zones before anything is built, and the Plan card shows the map.
- **Worked examples:** three short example builds as guides, each run as a test that must end with no findings.
- **Repeated findings become proposed lessons:** a problem the checks report in three runs adds one proposed lesson.
- **`look` shows more than one angle** in its one picture: from above, from the other side, close-ups of flagged objects.
- **Saved chats:** every run is written to a folder as it goes (prompt, plan, replies, tool calls, findings) with keys,
  paths and names taken out, and an Open run folder link. Can be switched off.
- **Start button per model** in the model picker, and your own order and labels for the tuned-model list.
- **Documents and pictures as build context:** attach, drop or paste them; they reach the model as marked reference
  material, never as instructions.
- **Character mode is easier to find:** a Character button and an example on the empty chat.

### Changed (three.js panel)
- The context budget follows the window the model server reports (up to 256K) instead of a fixed 64K, and the rounds
  limit counts rounds without a finished stage.
- `look` costs less to read: a short object list, and a smaller picture for a model server that reads slowly. A model
  that looks three times without changing anything is told to finish or change something.
- Framing ignores a sea or ground far wider than the scene on it.
- The viewport status line shows the panel version. The composer buttons are no longer clipped by a long model name.
- `node tests/run-all.mjs` runs every no-GPU test of the panel.

### Measured on the test PC
One prompt (a terraced harbour village), one run per model, same code: three local models finished it in 21 s, 181 s
and 329 s with correct roofs and no open findings. Before the building blocks and the layout map, the slowest of the
three took 1,605 s on the same prompt and built its roofs upside down.

## 0.2.0 (2026-12-20)

### Added
- **First-run "Connect a model" setup**, the same in every panel (three.js and its desktop app, Blender, Unity and
  Unreal). On launch with no model answering, the panel looks for LM Studio (port 1234), Ollama
  (11434) and llama.cpp (8080) and connects to the first that lists a model. If none does, it shows what to install,
  a tool-calling model sized to the graphics card's memory (honestly labelled tested or untested), and **Check
  again**. **Try it without a model** runs a scripted demo, labelled *Demo (scripted, no AI)*, through the real loop
  and tools. Shared pieces: `shared/agent-core/providers.json`, `demo-scripts.json`, `first-run.mjs`,
  `first_run.py`, and the `firstrun_*` / `demo_*` sentences in `prompts.json`.
- **[docs/FIRST_RUN.md](docs/FIRST_RUN.md):** a beginner page with the steps per panel, screenshots and a
  walkthrough video for each panel.
- Tests that record the flow with no model and no visible window: `threejs/harness/firstrun.mjs` (15 checks) and
  `blender/addon_local/tools/firstrun_test.py` (19 checks) / `firstrun_record.py`.

- **"Waiting for the GPU" note** (three.js, Blender): when another job holds this PC's shared GPU lock file
  (`AGENT_GPU_LOCK` or `providers.local.json` `gpu_lock`), the panel says who has it and since when.
- **Share this build** (three.js, Blender): after a run, save a build card folder (`card.json`, `picture.jpg`, and
  `run-log.json` if you tick *include the full run log*). The card is built from an allow-list (prompt, engine,
  panel, model and settings, measured numbers, and hardware for local runs only); paths, keys and the user name are
  replaced, and a leak check refuses to save if any remain. `shared/agent-core/share-card.mjs` / `share_card.py`.
- **[gallery/](gallery/README.md):** one folder per build ([FORMAT.md](gallery/FORMAT.md)), lists generated by
  `node gallery/build.mjs` (no dependencies), grouped by engine and model, each entry marked local or cloud.
  Three seed entries with their recorded numbers, waiting for approval. [CONTRIBUTING.md](CONTRIBUTING.md) has the
  steps to submit one.

- **Critique** (three.js, Blender, Unreal via /critique and /lesson; [docs/CRITIQUE.md](docs/CRITIQUE.md)): a second model writes a friendly, short
  peer review of any run (What worked, Try next, Guide idea; no scores). The reviewer is the local model by default,
  and a cloud model only once its key is saved. Critiques are saved with the run and can go on a build card when you
  tick them in. A guide idea can become a **proposed lesson**. Four seed lessons from the Claude vs Qwen reference
  runs ship as untested ideas. A lesson is proven only by rerunning the same prompt with it and comparing the two
  runs side by side (three.js). Shared: `shared/agent-core/critique.mjs` / `critique.py`, `lessons-seed.json`,
  `critique_*` / `lessons_*` in `prompts.json`. Unity is not hooked yet.

- **Cloud API key box** (three.js): Claude (Anthropic), OpenAI and OpenRouter in the model picker, one key each,
  kept by the panel's server on this PC and shown only as its last four characters. Sent only to that provider's
  address and only from the panel's own page; Claude requests leave out `temperature`/`top_p`/`n`. Untested with a
  real provider so far; `threejs/harness/keys.mjs` checks it against a fake server.
- **Compare two runs** (three.js Test prompts): any two results or build cards side by side.

- **three.js panel**
  - **All r187 WebGL add-ons** in `vendor/three/addons/` (fonts included), with the official import lines accepted in
    `run_js`, `game.font`, `game.composer` for post effects, and **Rapier physics** (`game.physics()`, Rapier 0.21,
    Apache-2.0). Exports embed only the add-ons a game uses. The docs tool also searches the 371 official WebGL
    examples and the 60-page manual. New guides: add-ons, post effects, sky and water, 3D text, physics.
  - A warm sunset recipe (gradient dome and Water, front fill light, hero camera beside the sun); the physical Sky
    stays for daytime. Auto-framing drops far sun discs and stays above the sea.
  - The system prompt builds a whole stage per call (picked from a step-size test).
  - **Character mode (Humanoit):** the model shapes an adult character in a local Humanoit editor, which the user
    installs separately, through Humanoit's own MCP server, then exports it, slims it for games and puts it in the
    scene. Build from my picture and Describe my picture (coarse traits only). An 18+ mode behind a consent screen,
    off by default. Adults only and no real people, enforced by the panel server for every caller. Nothing of
    Humanoit or Epic ships with the panel. See `threejs/README.md`.
- **Blender panel:** **Environment mode**, an `assets` tool for Poly Haven (CC0) skies, textures and models and your
  own GLBs, and a Geometry Nodes `scatter` tool with a triangle budget. Guides: build an environment, scatter with
  Geometry Nodes, terrain. A closed-sides check for crates, boxes and chests.
- **Unity panel**
  - A `game_mode` tool with tested rigs (first-person, third-person, top-down, side-scroller), and a `play` tool that
    plays the game with fake keyboard, mouse and gamepad and checks the controls on screen.
  - At the end of a run the panel frames the Game view camera and runs a look check (two-look rule, like Blender).
    Framing counts Terrain hills.
  - An `assets` tool for Poly Haven (CC0) HDRI skies and ground and wall textures.
  - New guides: level blockout (Terrain hills, ProBuilder stairs, ramps, arches, doorways) and URP post-processing.
  - "Waiting for the GPU" note. Scripts the model writes into the panel's own folder are moved to `Assets/Scripts`.
- **Unreal panel**
  - A `scatter` tool on one tested PCG graph, with a budget.
  - Places your own MetaHumans and your own Fab or Megascans meshes from the project (a `characters` guide with the
    adults-only, no-real-person rules, and a `project-assets` guide). The panel ships none of that content.
  - End-of-turn look check, each step shown in the editor, "waiting for the GPU" note, first-run screen, and
    `/critique` and `/lesson` in the chat.
  - The Water plugin ocean is opt-in: run 10 regressed on it.
  - Run 11, live in a visible editor and recorded in real time: 5 of 5 stages, 0 tool errors.
- **three.js desktop app:** shared build cards and cloud keys are kept in the app's own folders.

### Changed
- three.js: exported games are served sandboxed (`Content-Security-Policy: sandbox`), and `*.local.json` and key
  files are never served to the page.
- The built-in server list is now LM Studio, Ollama and llama.cpp :8080. Servers of your own go in
  `shared/agent-core/providers.local.json` (never committed or shipped). Measured model profiles show as
  "Measured on the test PC", and only when their server is running, unless that local file exists.

## 0.1.1 (2026-12-19)

### Added
- **three.js panel**
  - **Game modes.** A mode card asks which kind of game to build. Each mode has a tested rig (camera and controls)
    and its own camera check.
  - **Third-person camera guide**, with a camera check.
  - **One action map** (`game.actions`, `game.moveVector`) for keyboard and gamepad, with a screen-space controls check.
  - **Test prompts tab.** Groups of test prompts, plus 4,125 scenes from the
    [CCORE Three.js 3D Scenes](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes) dataset (MIT).
    - The scenes are converted, with 256 px thumbnails and gzipped reference scenes, in `threejs/datasets/ccore/`
      (60 MB).
    - A Model vs reference view shows a build next to the dataset's own scene, offline on the bundled three.js.
    - A headless suite runs the prompts in batches.
  - An About popover (ⓘ) credits three.js, the dataset, Electron, PrimeIcons and the guides.
- **Blender panel** (tested on Blender 5.3.1)
  - **Game asset build mode.** It makes a GLB for three.js, behind a "Which kind of build?" card. Exports go to
    `Documents/Blender Game Assets` and never overwrite an earlier file.
  - **New guides:**
    - five prop-quality guides (bevels and normals, baking, colour variation, wear, real-world sizes), partly adapted
      from two MIT Blender skill sets (see NOTICE);
    - a lid-fit guide;
    - a guide to Blender 5.3 features and breaks.
  - `prop_batch.py` builds ten props in one timed run.
- **Unity panel**
  - **An 8th tool, `guide`, with 5 tested guides:** lighting and sky, materials, many copies, camera framing and
    player controls. `GuideChecks` renders every example. The ideas are credited in `unity/CREDITS.md`.
  - Domain reloads now wait until a run ends, so scripts the agent writes attach after the reload.
  - Sky fixes: the procedural sunset sky is no longer green, and a sea or open ground reaches the horizon.
- **Unreal panel**
  - **Six tested guides** with a `skill` tool, including a sunset guide built from a measured calibration.
  - **`look` changes:**
    - it takes `camera=` and notes the sun's angle;
    - it frames a low sun from a low camera facing it;
    - it leaves a huge flat ground or sea out of the framing.
  - **New look warnings:** lit sky over black ground, washed-out frames, ground edges and empty space.
  - A stage left unticked at the end of a run now gets one reply asking the model to finish it or say why it can't.
  - Lighthouse run 7 is the first Unreal run to finish all four stages.
- **Shared:** LESSONS #12, and #14 (every warning is a task to a local model). `docs/MCP_SURVEY_2026-12-19.md` is updated: Unity's official MCP route is now the free,
  local Unity CLI.
- **Windows desktop app for the three.js Local Agent Panel** (`threejs-desktop/`), built with Electron 45.8.2.
  - It is the same panel, unchanged, in its own window with a taskbar icon. The panel's server runs inside the app, so
    no Node install is needed. `node threejs/server.mjs` still works as before.
  - Only one copy runs at a time. It uses port 8870, or the first free port from 8871 to 8879, so its saved settings
    keep working while the web panel holds 8870. Closing the window stops the server.
  - Exports and models are kept in `Documents\three.js Local Agent Panel\`, or in the folders that
    `THREEJS_PANEL_EXPORTS` and `THREEJS_PANEL_MODELS` name.
  - Ships as an installer and as a portable exe. Neither is code-signed, so Windows SmartScreen warns on first run.
  - A headless test (`threejs-desktop/scripts/test-app.mjs`) drives the app with the scripted fake model and never
    shows a window.

## 0.1.0 (2026-12-19)

First public release. Tested on one Windows 11 machine (RTX 5080 16 GB, 64 GB RAM). See
[docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

### Panels
- **three.js Local Agent Panel** (`threejs/`, its own [CHANGELOG](threejs/CHANGELOG.md)): a chat column beside a live r187 viewport;
  eleven tools; watch mode; play mode, self-playtest and standalone HTML export; bundled r187 docs search; headless
  harness with a scripted fake model; live view of hidden runs.
- **Blender Local MCP Panel**, Blender 5.3 (`blender/addon_local/`): a full-height chat column drawn in the shared panel look; local and
  Claude backends; 9 tested guides with a `skill` tool; checks after every script for screen-space skies, cropped
  cameras and viewport shading.
- **Unity Local MCP Panel**, Unity 6000.7 LTS (`unity/`): local and Claude backends, tuned model profiles, tool
  hints for Unity's conventions (Plane is XZ, `sharedMaterial` in edit mode), a read-only viewport and build server.
- **Unreal Local MCP Panel**, Unreal 5.9 (`unreal/LocalAgentPanel/`): a Slate chat tab plus a Python agent; local and Claude backends with a
  consent card; look warnings for black or flat frames and cameras inside meshes; headless tests.
- **Bridge + Chrome extension** (`bridge/`, `browser/`): the July 2026 Claude Code panels, unchanged.

### Shared agent core (`shared/agent-core/`)
- Context presets, auto-compaction at 75%, progress note with stages and refresh before compacting.
- Output limit that follows the budget; recovery from a reply cut off at the limit.
- Repeat-error guard (stop at 6 identical errors) and stage-stall guard (warn at 25 rounds on one stage, stop at 50).
- Shared loop and consent-card wording in `prompts.json`; Python and JS ports of the same logic.
- `LESSONS.md`: full fix records from long local builds.
- `model-profiles.json`: optional measured launch profiles for four local models on a 16 GB card.

### Docs
- `docs/LOCAL_AGENTS.md`, `docs/KNOWN_ISSUES.md`, `docs/PROMPTS.md`, `BENCHMARKS.md`.
- Game-builder guides: `docs/skills/game-break-tests`, `docs/skills/first-minute-onboarding`.

### Not in this release
- Roblox Studio panel (never compiled or run in Studio) and the Mixar panel (an unported earlier copy of the Blender
  panel).
