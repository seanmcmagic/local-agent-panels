# Changelog

## 0.2.0 (2026-12-20)

- **Character mode (Humanoit):** the model shapes a realistic adult character in a local Humanoit editor through
  Humanoit's own MCP server (six `character_*` tools, a pane with a picture after every step), then exports it,
  slims it for games (meshoptimizer + smaller textures, 99.6 MB to 13.7 MB on one export) and puts it in the scene
  with an optional retargeted walk. A `character-styles` guide gives six styles as slider values. Adults only and no
  real people, in the guide and clamped by the panel server for every caller. Nothing of Humanoit or Epic ships with the panel.
- Humanoit 1.1/1.2: outfit, hairstyle and render-style tools; server-side tool allowlist; resume after the editor reopens.
- Build from my picture (reference beside the result each round, kept for Compare) and Describe my picture (coarse traits only).
- Mature mode behind an 18+ consent gate, with the rules enforced in the server (README, Character mode).
- Style guide: five styles built on the creator's own skills (sci-fi dropped, fantasy renamed rugged outdoors).
- Also in 0.2.0: all r187 WebGL add-ons with Rapier physics, a warm sunset recipe, whole stages per call, the first-run
  setup, Critique, Share this build, the cloud API key box and Compare two runs. See the root CHANGELOG.md.

## 0.1.1 (2026-12-19)

- Display name is now **three.js Local Agent Panel** (page title, header, README). Folder and file names are unchanged.

- **Controls that are never backwards:** one action map for keyboard, mouse and gamepad (`game.actions()`), camera-relative
  movement (`game.moveVector( camera )`), in the panel and in exported games. All six mode rigs use it. A `controls` guide
  spells out the sign rules, and `game {action: "controls"}` presses every action and checks the result on screen
  (W up the screen, D right, mouse and stick right turn right, stick up looks up, jump goes up).
- The converted ccore dataset ships in `datasets/ccore/` (index, WebP thumbnails and gzip-packed reference scenes, about
  60 MB); scenes matching the release word filter are dropped. Model vs reference runs offline on the panel's three.js. An About popover (ⓘ) lists the credits.

- **Test prompts** tab: scenes, games by mode, stress tests, private local prompts and the ccore/ThreeJS-3D-Scenes
  dataset (MIT, CCORE; converted locally by `harness/dataset/convert_ccore.py`, not shipped). One-click runs, last result
  per prompt, Compare per model and Model vs reference. `harness/suite.mjs` runs the same list headless into the same results.

- **Game modes:** first person, third person, top-down, side-scroller, isometric and racing. A game prompt that names no
  camera gets a mode card before any model call; a prompt that names one gets a mode chip. Each mode has a guide and a
  tested rig (camera, controls, gamepad) and its own camera check. `harness/run.mjs --mode`, default: the model chooses.
- `game.pad()` in game scripts and exports: the first gamepad, standard mapping, radial deadzone, `hit()` for presses.
- Fix: a framing tween started by adding an object no longer moves the camera in play mode.
- `harness/run.mjs --eval <expr>` runs a page test in the empty panel (`tests/rigs.page.js`, `tests/modes.page.js`).

- **Camera check** (`js/framing-check.js`): `game` `press`, `playtest` and `act` check that the hero (`player`) is well
  framed, and say what to fix. `harness/run.mjs --page` samples it every 0.4 s and reports fps and draw calls.
- New guide **third-person-camera**: framing numbers with sources, and a tested r187 follow-camera rig (size on
  screen sets the distance, recentring, wall pull-in, speed pull-back, gamepad right stick). `make-a-game` points to it.
- Fix: orbit controls no longer re-aim the camera every frame in play mode, in the panel and in exports. Before, a
  game's camera script was undone each frame.
- Exports set `window.__game` for automated playtests.

## 0.1.0 (2026-12-19)

First release.

- **Panel:** a chat column beside a live three.js r187 viewport, drawn after the agent panel in Artokun's
  comfyui-mcp. One local page, no build step, no npm dependencies (Node 22+).
- **Backends:** any OpenAI-compatible `/v1` endpoint (llama.cpp, Strata, LM Studio, vLLM, Ollama). The panel's
  server forwards requests, so the model server needs no CORS headers. Loopback only unless `ALLOW_REMOTE_LLM=1`.
- **Model picker:** search across providers, recently used models, custom endpoints, and optional measured
  profiles (`shared/agent-core/model-profiles.json`) with speed and viewport memory for each context size.
- **Eleven tools:** `get_scene`, `inspect_object`, `add_object`, `modify_object`, `run_js`, `look`, `game`,
  `read_console`, `docs`, `skill`, `progress`.
- **Watch mode:** objects grow in, the camera follows the build, one plain sentence before each batch of steps, undo.
- **Long builds:** a context budget with auto-compaction at 75%, a progress note, recovery when a reply is cut
  off at the output limit, and a stop after repeated identical errors.
- **Games:** named game scripts, play mode, a key-press playtest the model can run on its own game, and export to
  one standalone HTML file.
- **Guides:** the panel's own guides, the CloudAI-X three.js skills (MIT), fifteen game-dev guides from
  awesome-gamedev-agent-skills (Apache-2.0, with NOTICE), and a search over the bundled r187 class docs.
- **Follow-up buttons** under each reply: suggestions from the model, from the progress note, and fixed ones.
- **Headless harness:** runs the page in headless Chrome, saves render, scene JSON and a full log, records demo
  clips (`--demo --record`), and has a scripted fake model for testing the loop without one.
- **Live view:** `harness/live.mjs` shows the newest frame of a headless run on another device.
- **Example prompts:** a one-sentence lighthouse, a village, a bowling game, and a library of 20 staged prompts.
