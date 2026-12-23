# Changelog

## 0.3.0 (2026-12-23)

- **3D print mode (needs Sculta):** a "3D print" button beside Character. The model designs one real-size part in millimetres (eleven recipes such as box
  with lid, hook, bracket, stand and knob, or its own shape), checks it (closed, fits your printer, flat on the bed, thinnest wall, supports) and
  saves an STL. One tool, `make_part`, only in this mode, and one guide, `print-parts`. Your printer's size goes in Settings.
- **Stop puts everything back:** objects return to where they stood when Play started, and an exported game or app always starts from there, even when
  it is made while the game runs. Before, a hero that a test run had moved stayed there. Changes made with modify_object during play are kept.
- **Finished games in two calls:** `game.look("golden")` (sun, shadows that follow the player, sky, fog, glow and colour; eight looks) and
  `game.shell({ title, start })` (title, difficulty, how to play, pause, HUD, win and lose for mouse, keyboard and gamepad). In the panel and in
  exported games. Guide: `finished-game`.
- Games with heavy models or HDR skies export again: mesh and sky data is stored compactly (about a quarter of the size, same values), up to 280 MB, and a
  scene that is too big says so. Before, anything over 50 MB failed with only "Failed to fetch".
- The controls check presses A to get through a game's start, difficulty and "Try again" menus before it tests the controls, and says so when a menu does not close. Before, it tested the stick behind an open menu and blamed the game.
- **Gamepad in menus:** start, pause and game-over screens made of real buttons can be used with the pad (d-pad or stick, A, B,
  Menu), in the panel and in exported games. The press that starts the game no longer also jumps.
- **Gamepad, more:** pads without a known layout, rumble, `pad.active` for "A to start" prompts, `pad.lost` for pausing.
- **Optional Android apps:** with the Android SDK and a JDK installed and the switch in Settings on, the model can pack the open game
  as an Android app and install it on a connected phone or tablet (one tool, `android`, and one guide, `android-apps`).

## 0.2.2 (2026-12-21)

- **WebGPU renderer, experimental and off by default:** open the panel with `?renderer=webgpu` to draw with
  three.js's WebGPU renderer from the same r188 (its build files and 145 WebGPU add-ons are now shipped). Standard
  materials, the kit, `look`, placement, `add_asset` and `play_animation` work. Not working there: EffectComposer
  post effects, `Sky`, `Water` and anything else built on ShaderMaterial; exported games stay WebGL; guides and
  tools do not know about it yet.
- **Showcase:** `showcase/neon-club.html` is one hand-built scene that runs on both renderers
  (`?renderer=webgl` or `webgpu`) to compare them: reflections on a wet floor, light shafts, bloom, lens colour
  fringing and grain, and a crowd of 60 dancers drawn from three skeletons. It needs dance clips in the models
  folder (named at the top of the file).
- **three.js r188** (0.188.0) replaces r187: core, 302 WebGL add-ons, 357 official examples, the manual and 757
  docs pages. No panel code needed changing to run on it.
- **Metals are no longer black without an environment map.** In r188 a `HemisphereLight` or `AmbientLight` also
  reflects on standard and physical materials, so a gold or steel object lit by plain lights now looks like metal.
  Scenes that use an environment map together with a hemisphere or ambient fill get slightly brighter.
- **Removed by three.js in r188:** `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass`, `TAARenderPass`, `SavePass`,
  `Water2`, `Refractor`, `ProgressiveLightMap`, `GammaCorrectionShader` and 13 other shader files. Screen-space
  ambient occlusion now exists only for the WebGPU renderer, which this panel does not use. A script that asks
  for one of them gets a message naming the replacement. `LightProbe` is deprecated and lights nothing.
- **Guides corrected for r188:** `post-effects`, `addons`, `why-invisible`, and the lighting and post-processing
  guides of the three.js reference pack.
- **Sky:** the `sky-and-water` guide names the cloud and sun-size settings of the r188 `Sky`.
- **New add-ons from r188:** `misc/LoadingScreen.js`, `math/Halton.js`.
- **Instant sounds and particles:** `play_sound` now also takes 15 built-in sounds by name (coin, jump, hit,
  explode, win ...), made on the spot by ZzFX (MIT, in `vendor/zzfx`); scripts call `game.sfx.play("coin")`.
  `game.burst("sparks", position)` and `game.trail(object)` make particles that clean themselves up. All three
  also work in an exported game.
- **Two new tools:** `scene_diff` (what changed since the last check, much shorter than the full scene list) and
  `perf_check` (frames per second, draw calls, triangles, heaviest objects).
- **Clearer feedback:** `look` names objects that are in the scene but not in the picture and says why (hidden,
  zero size, see-through, too small). `read_console` adds one "fix:" line per kind of error.
- **Five short guides** loaded by name: `sfx`, `vfx-bursts`, `errors`, `why-invisible`, `many-things`. They
  share one names-only line in the prompt.
- **Asset library:** four new tools. `search_assets` finds models, characters, motion clips, sounds, skies and
  textures in your own folders (Settings: "Asset folders") and in free online libraries: Poly Haven (CC0), the
  CMU, 100STYLE and Parkour motion-capture sets, and SFXMint sounds (CC0, AI-generated). `add_asset` places one,
  `play_animation` plays clips on a character, `play_sound` plays a sound. Nothing is bundled; online assets are
  fetched one at a time; credits that are owed go into `exports/CREDITS.txt` by themselves.
- **Characters that animate properly:** one body with many clips, blending between clips, looping walks played on
  the spot with the character moved at the clip's own speed, files in centimetres brought to metres. Clips made
  for a different skeleton are not offered, and the model is told why instead of twisting the character.
- **Fixed:** models compressed with meshopt (many free model and motion sets) now load. `run_js` no longer takes
  hand-written model loaders or AnimationMixer code and points to the tools instead.
- **Optional Sculta props:** if you have installed Sculta (a separate modelling program, GPL-3.0-or-later, not
  part of this panel: https://github.com/wrong-nebula/sculta), the model gets one more tool, `make_prop`, and one
  guide, `sculta-props`, for curved, hollow and cut shapes (boat hulls, lamps, furniture, mugs). The panel finds
  `sculta` on your PATH, or you give its path in Settings or `SCULTA_PATH`. The prop arrives as one named group,
  upright, in metres, standing on its base, so the placement helpers work on it. Sculta's error messages go back
  to the model unchanged, with a plain hint. Without Sculta nothing changes: no tool, no guide, no extra text.
- **Character mode uses Humanoit's own workflows:** eleven short guides adapted from Humanoit's assistant skills
  (wizard, fitting, body, face, hair, clothing, hands, feet, smoothing, stylization, anime), loaded on demand, with
  Humanoit's order of parts and its look, compare, adjust review after each part. A Humanoit folder on your computer
  adds the matching parts of its installed skills. New read-only `character_measure` tool. The adult-only rules,
  the mature-mode gate and the tool allowlist are otherwise unchanged.

## 0.2.1 (2026-12-20)

- **Character mode is easy to find:** a Character button beside the Viewport and Test prompts tabs, and a
  "Create a character in Humanoit" example on the empty chat. Both open the Humanoit pane. While Humanoit is not
  connected the pane lists what to install and where, in three steps. The pairing box now hides once connected.
- Test prompts: the Dataset count no longer reads "NaN" when the dataset is not set up.
- **Flicker (z-fighting) check:** every `look` now reports overlapping surfaces in the same plane, a camera range that
  is too wide and shadow lights without bias, as a short list the model can act on. `look` with `fix_flicker: true`
  and a new **Fix flicker** follow-up button apply the fixes. Lights added with `add_object` get a shadow bias, the
  viewport grid sits 6 cm under y = 0 so a ground plane covers it, and the build-basics guide tells the model to keep
  overlays 1 cm above the surface under them.
- **Placement check and helpers:** every `look` also lists objects that float, are sunk, have a loose part, sit under
  or inside another object (a boat under a dock) or stand on the wrong surface (a tree on a road). `look` with
  `fix_placement: true` and a **Fix placement** follow-up button fix the simple ones. New script helpers
  `game.placeOn`, `game.stack`, `game.beside`, `game.scatter` (with "only on grass" and footprints to avoid) and
  `game.tagSurface`, also in exported games, and a `placement` guide. Ticking a stage runs the checks and returns only
  new findings; open findings survive a compaction.
- **Stage gate:** a stage cannot be ticked while the placement or flicker check has open findings. The model fixes
  them or marks one as meant (`Intended: <name>, <why>`); after two refusals the tick is accepted with the findings
  listed. `look` points out when it has listed the same findings three times running.
- **`look` shows more than one angle:** big scenes get small views from above and from the other side, and objects
  flagged by the checks get a close-up, all in the one picture the model already receives.
- **Saved chats:** every run is written to `data/runs/` as it goes (`transcript.md` and `transcript.json`: prompt,
  plan, replies, tool calls with short results, check findings), with keys, paths and names taken out, and an
  **Open run folder** link under the turn. Can be switched off in Settings.
- The tuned-model list can be put in your own order and relabelled per computer (`order` and `label` in
  `model-profiles.local.json`); the first one is the daily pick.
- A model that calls `look` three times in a row without changing the scene is told to finish or change something,
  and `look` says when the framing is already fine.
- **Size sheet and scale check:** `look` lists objects far from the real size their name says (a 5 m door) and roofs
  built upside down, `fix_scale: true` resizes them, and `game.size('door')` gives the usual size in scripts.
- **Building blocks:** `game.kit` has a house with a correct roof, trees, terraces, roads, a dock, a boat and more, at
  real sizes and standing on their base; `at: [x, z]` puts one on the surface under that spot (guide `kit`).
- **Layout first:** a `layout` tool checks a map of zones before anything is built and the Plan card shows the map;
  scripts build from it with `game.zone(name)`.
- **Worked examples:** three short example builds as guides (harbour village, campsite, market square), each run as
  a test that must come out with no findings.
- **Repeated findings become proposed lessons:** a kind of finding the checks report in three runs adds a proposed
  lesson to Lessons, once.
- Framing: a sea or ground far wider than the scene on it no longer pushes the camera away.
- `look` costs less to read: its object list is the top-level objects only (40 at most), and a model server that
  reads slowly gets a smaller picture.
- The viewport status line names the panel version ("0 objects · three.js r187 · panel 0.2.1"), read from the
  server, so an old build says so on screen.
- Composer: Send and the other buttons are no longer clipped with a long mode or model name; the two chips shrink
  with an ellipsis instead.
- **Start button per model** in the picker's tuned list: stops the other local models (after a warning) and starts
  the chosen one, with Stopping / Starting / Loading until it answers. LM Studio and Ollama through their own
  load and unload APIs; anything else through `start` / `stop` commands you write in `providers.local.json`. A
  request can only name a model id; the GPU lock is respected (README, Picking the model).
- **Documents and pictures as build context:** attach text, Markdown or a picture with the composer button, by
  dropping it on the chat, or with Ctrl+V. Removable chips before sending; sent to the model as marked reference
  material (not instructions) with a size cap (README, Documents and pictures as build context).
- **Plan card:** the model's plan stays in view right above the chat box (goal, stages as a live checklist), tool rows are
  grouped under their stage, and a run that starts building without a plan is sent back once to write it.
- **Context and rounds:** the context budget now follows the window the model server reports (Auto, up to 256K)
  instead of a fixed 64K, and Settings shows it. Rounds means rounds without a finished stage, so a long plan no
  longer stops every 30 rounds.
- `node tests/run-all.mjs` runs every no-GPU test of the panel.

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
