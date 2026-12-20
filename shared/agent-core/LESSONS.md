# Lessons from long local-model builds (for every panel)

Found while a local model built a game from one long prompt in the three.js panel (2026-12-19, 3 runs of the same
large staged game brief). None of these are three.js-specific: Blender, Unity and Unreal panels running a local model
through tools will hit the same ones. Each is written as a full record so nobody retries a fix that failed.

Model for all: Qwen3.8-27B-Uncensored (OrcaRouter), IQ3_XXS GGUF, llama.cpp b12847, RTX 5080 16 GB, driven by the
three.js panel's own agent loop (OpenAI chat/completions with tools). n = 1 run each; the machine was not idle
(downloads running), so the timings are not baselines.

---

### 1. A reply cut off at the output limit ended the whole run
- **Root cause:** the panel sent `max_tokens: 4096`. The model wrote one 11,600-character script in a single tool call,
  the reply was cut mid-string, llama.cpp returned HTTP 500 "Failed to parse tool call arguments as JSON", and the
  loop treated every API error as fatal.
- **Tried:** raise the limit to 12,288, but never above the room left in the context budget (`budget - used - 1024`,
  floor 2,048); and treat that 500 as recoverable: tell the model "your reply was cut off, split the code into
  smaller named scripts under ~150 lines" and continue (at most 3 times). The tool description also asks for
  pieces under ~150 lines (smaller steps are also nicer to watch).
- **Predicted:** no more dead runs from long scripts.
- **Observed (MEASURED):** scripted test model with a forced cut-off at step 5: the run finished (21 calls, 1 cut-off).
  Real model, run 3: no cut-offs in 204 tool calls.
- **Domain:** agent loop, any tool that takes code.

### 2. The same failing call 24 times in a row
- **Root cause:** after reading its saved script back, the model called a function that did not exist
  (`game.saveScript`) and kept resending the identical code; the error text alone did not change its mind, and the
  loop had no stop.
- **Tried:** (a) add the function it reached for, since it is the obvious name; (b) errors name the failing line
  (`(line 4: game.saveScript("player", fixed);)`); (c) a repeat-error guard: from the 2nd identical error the result
  says "same error N times in a row, do not resend the same code, check what you call exists, try another way";
  at 6 the panel ends the turn and says why.
- **Predicted:** loops broken within a few calls.
- **Observed (MEASURED):** scripted stuck model: stopped at 6. Real model, run 2: 25 of 36 code calls failed (24 the
  same); run 3, with the fixes: 3 of 204 failed, no loop.
- **Domain:** agent loop.

### 3. The progress note was never ticked, so every compaction said "stage 1 of 9"
- **Root cause:** a rule in the system prompt ("tick stages as you finish") was not enough; the model wrote the note
  once at the start and never updated it. After auto-compaction the note is all it keeps.
- **Tried:** every 6 rounds without a progress update, a one-line reminder is appended to the latest tool result;
  and right before compacting, a side request (same messages, so the prompt cache is reused) asks the model to
  rewrite the note with every finished stage ticked.
- **Predicted:** correct stage after each compaction.
- **Observed (MEASURED):** run 3: 4 compactions, 4 refreshes, stages 1 to 8 ticked in order; the build continued from
  the right stage each time.
- **Domain:** context management (`shared/agent-core`).

### 4. The game's own full-screen menu covered the chat
- **Root cause:** game scripts add HUD and menus to `document.body` with `position: fixed; inset: 0`, so a title or
  game-over screen hid the whole panel; the run looked finished while it was still working.
- **Tried:** give scripts a `game.ui` box inside the viewport, move anything they add to `<body>` into it, and give the
  viewport `transform: translateZ(0); overflow: hidden` so fixed positions count from the viewport.
- **Observed (MEASURED):** a fixed, inset-0 overlay added to `<body>` now spans exactly the viewport; the chat stays
  clickable; the playtest still reads the HUD text.
- **Domain:** panel UI. For engine panels: anything the agent's game draws must never cover the agent's own UI.

### 5. The camera ended up inside a wall and half the clip was grey
- **Root cause:** the model's chase camera had no collision, and the player started touching a building.
- **Tried:** the game guide's camera recipe raycasts from the player to the camera and stops in front of walls; start
  the player in the open; a `look` that shows one flat colour means the camera is inside something.
- **Observed:** run 3 built a chase camera with building collision and the clip stayed watchable. n = 1.
- **Domain:** guide content.

### 6. The harness kept running after the run, holding the GPU lock
- **Root cause:** it set `process.exitCode` but open sockets (page server, DevTools) kept Node alive.
- **Tried:** `process.exit()` after the results are written.
- **Observed:** the lock is released at the end of the run.
- **Domain:** test harness.

### 7. Rendering the viewport on the GPU slowed the model down
- **Root cause (INFERRED, not proven):** the 27B at a 112K context already used about 15.2 of 16.3 GB of VRAM;
  hardware WebGL next to it seems to push the model into shared-memory spill.
- **Observed (MEASURED, n = 1, machine not idle):** decode 3 to 25 tok/s with `--gpu` against 80 to 108 with software GL.
- **Tried / to apply:** keep software rendering while a local model shares the card; reserve VRAM for the viewport in
  any context auto-fit; render on change rather than continuously.
- **Domain:** GPU budget, every panel with a live viewport.

### 8. A script switching the backend ran into the consent card (Unreal)
- **Root cause:** in Unreal, Python's `set_editor_property` fires `PostEditChangeProperty`, so a test script that set
  the backend to Claude went through the consent hook; with no answer it silently stayed local, and a fallback could
  have reached the real local server.
- **Tried:** tests point the local server at a dead port, so a silent fallback fails loudly instead of using a model.
- **Observed (MEASURED, Unreal panel):** headless consent test 11 of 11 with `claude.exe` stubbed (nothing sent).
- **Domain:** consent card, any panel whose settings can be changed from scripts. Model: none (UI path).

### 9. Things that helped the model the most
- Plain-language step cards and one sentence before each batch (watchable, and keeps the model on task).
- Guides loaded on demand, with only a short index in the prompt (330 tokens for 34 guides).
- The official API docs behind a search tool that returns one trimmed page, not the whole reference.
- Letting it play its own game, with game time frozen while it thinks (`game live` / `act`).

### 10. Stuck on one stage for 150 rounds, and nothing noticed (Unreal)
- **Root cause:** the repeat-error guard (#2) only fires on the *same* error 6 times. On the sunset stage the model hit
  42 *different* errors and kept rewriting its progress note ("stage 4, next step: ..."), so it looked like progress.
  It used all 200 rounds without ticking the stage.
- **Tried:** `compact.py stage_stall()` / `compact.mjs stageStall()`, called once per tool round with the progress note.
  Only a newly ticked `[x]` resets it; rewording the note doesn't. After 25 rounds on one stage the model gets `stage_stall`
  (change approach, or tick it if it is good enough); after 50 the panel stops the turn and shows `stage_stall_notice` to the user.
  A note with no stages leaves it out (the round cap and #2 still apply). Keep the guard state per request, so a follow-up starts fresh.
- **Predicted:** on the saved run it warns once and stops well before the cap, and it stays quiet in a healthy build.
- **Observed (MEASURED, replay of the saved run `unreal/tests/results/lighthouse_2026-12-19.json`):** warn at round 37, stop at
  round 62, so 138 rounds saved. A synthetic 100-round build with a tick every 10 rounds was never stopped. The replay's checks failed
  with the old compact.py (no guard) and pass with the new one (`unreal/tests/replay_lighthouse_test.py`).
- **Model:** Qwen 4 35B-A3B SC117 abliterated (Strata 0.1.85), Unreal panel loop. **Domain:** every panel's agent loop.

### 11. Black, then flat-colour frames, and the model never knew where the camera was (Unreal)
- **Root cause:** (1) the model set SkyAtmosphere rayleigh and mie scattering to full-strength colours, about 30x the defaults,
  and every frame after that was black. INFERRED from the tool log; the sun's pitch of -8 was a normal sunset angle.
  (2) It then wrapped the scene in a sky sphere at scale 500. The look tool's framing camera framed *every* mesh, so it stood
  far outside the sphere, and each frame was one flat blue. (3) The look result said only "camera: framed", so the model
  guessed the camera's position wrongly and spent ~120 rounds "fixing" the sphere's material.
- **Tried:** look now (a) says where its camera is; (b) samples the frame and warns "almost black" (average brightness < 6)
  or "one flat colour" (brightness spread < 9); (c) leaves a mesh that is 8x bigger than everything else and wraps around it out of
  the framing, as a backdrop; (d) warns when the camera is inside a mesh. The prompt also says: change the sun, leave SkyAtmosphere's
  scattering at its defaults, and never build a sky out of a sphere around the scene.
- **Observed (MEASURED):** on the saved frames, flat blue (brightness spread 6.7-7.3) and black (average 1.4-3.0) are flagged,
  and the good island frame (spread 20.3, average 9.9) isn't. With the run's final meshes rebuilt in a headless editor, the framing
  camera now stands 2,814 cm from the island with the sphere marked as a backdrop; the old code has no such check (test fails).
  **Not yet observed:** a live model run with these warnings.
- **Model:** Qwen 4 35B-A3B SC117 abliterated. **Domain:** any panel whose look tool frames the scene automatically (#5 is the same family).


### 12. A game's camera was never checked, so a hero behind the camera passed as "done" (three.js)
- **Root cause:** (1) The model wrote its own follow camera from a world offset with mixed signs, so the camera ended behind
  or inside the hero. (2) In play mode the panel still called OrbitControls `update()` every frame, and a framing tween from
  the last added object kept running. Both re-aimed the camera and undid the game's camera script. (3) No check said the
  hero was badly framed, and the prompt never said which camera the game should have.
- **Tried:** (a) a camera check per game mode (`threejs/js/framing-check.js`): it projects the hero's box and fails when the
  hero is too small, too big, off-centre, behind the camera or hidden behind scenery, with mode rules on top (first person:
  camera at the eyes, no body in view, centred crosshair; top-down and isometric: pitch ranges; side-scroller: locked side
  view; racing: camera behind the vehicle). `game` press / playtest / act return it as `camera_check`.
  (b) Six tested rigs (`threejs/skills/rigs/*.js`) pasted into the mode guides. (c) A **mode card**: a game prompt that names no
  camera gets a card in the chat before any model call, and the pick goes into the system prompt and the progress note's stages;
  a prompt that names one gets a chip instead. Headless runs default to "let the model choose", so they never wait on a card.
  (d) Orbit `update()` and framing tweens only run outside play mode.
- **Predicted:** the check fails on the original swinging-hero city build and passes with a rig; each mode's check fails when
  another mode's rig drives the camera.
- **Observed (MEASURED, headless, software WebGL):** the original build failed 10 of 11 samples and the fixed one 0 of 11, in 7
  runs. All six rigs passed their own mode's check with keys and with a fake gamepad, and six wrong-rig pairs all failed.
  Mode detection: 12 of 12 sample prompts. **Not yet observed:** a live model run that reads a mode guide.
- **Model:** Qwen 4 35B-A3B SC117 (the build); Opus 5.5 in Claude Code (the fix). **Domain:** any panel that builds games.
- **Later, not built:** Blender, Unity and Unreal could show the same mode card and load the same mode list
  (`threejs/js/modes.js` has no imports, so its words and lines can be copied). Their checks would need each engine's camera API.


### 13. Controls were backwards in a model-made game, and nothing pressed the keys to find out (three.js)
- **Root cause:** the model wrote its own camera-relative movement: `right = crossVectors( UP, cameraForward )`. That is the
  camera's **left**, so A and D were swapped. A gamepad layer added later mapped the left stick onto those same keys, so
  the stick was backwards too. The original build also had no mouse look and no gamepad at all. The playtest pressed keys and
  showed pictures, but nothing compared what happened on screen with what the key should do.
- **Tried:** (a) one action map in the runtime, `game.actions()` (`threejs/js/gamepad.js`, embedded in exports too): keyboard,
  mouse and gamepad land in `move`, `look`, `jump`, `attack` ... with the signs fixed once (stick up is -1 on the gamepad;
  mouse right turns right; look.y > 0 looks up). `game.moveVector( camera )` gives camera-relative movement from the camera's
  own axes (right = the camera's X axis flattened, forward = up x right). (b) All six mode rigs read only these. (c) A
  `controls` guide with the sign rules and "never write axis math". (d) A **controls check** (`threejs/js/controls-check.js`,
  `game {action:"controls"}`, `run.mjs --page <game> --controls`): it presses W, S, A, D, moves the mouse, pushes both sticks
  of a fake standard-mapping gamepad and jumps, and checks the result in screen space. Movement is judged on the first 0.35 s
  after the hero and the camera have settled (follow cameras swing; games have momentum); look is judged by a pair of
  opposite inputs, so camera drift cancels out.
- **Predicted:** the check fails on the original build (A/D, no look, no pad) and on the camera-fixed build (A/D and stick
  right), passes once the build uses the action map, passes on all six rigs, and fails when the rigs are sabotaged.
- **Observed (MEASURED, headless, software WebGL):** original build 3/11 in 3 of 3 runs (A and D swapped, no look, no pad);
  camera-fixed build 6/11 in 3 of 3 runs (A and D swapped, left stick right moved the hero left, look results varied between
  runs); fixed build 11/11 in 4 of 4 runs. Rigs: 11/11, 11/11, 6/6, 5/5, 6/6, 4/4. Sabotage: invert Y -> "looked DOWN" in first
  and third person; negative mouse speed -> "turned LEFT"; swapped cross product -> A, D and stick right fail in every rig that
  moves through moveVector; stick Y not negated -> stick forward fails in four rigs. Two false alarms in the check were found
  and fixed on the way (camera drift read as turning; a curving follow camera and leftover momentum read as wrong direction).
  The check also needs the game to stay alive while it runs: in the test build the enemies ended the game mid-check and froze
  the camera. **Not yet observed:** a live model run that reads the controls guide and runs the check.
- **Model:** Qwen 4 35B-A3B SC117 (the build); Opus 5.5 in Claude Code (the fix). **Domain:** any panel that builds games
  with keyboard, mouse or gamepad input. Unity, Unreal and Blender games would need the same check with their input APIs.


### 14. Every warning is a task to a local model (Unreal, rule for all panels)
- **Root cause:**
  - A local model reads each look or check warning as an instruction and works on it before anything else. It does
    this even when the warning is wrong, or matters less than finishing.
  - So every new warning changes what the model does. A false or noisy one derails the run.
- **Evidence (MEASURED, Unreal lighthouse runs 3-5, Qwen 4 SC117, same brief and budget).** Warning noise =
  `lap_checks.warning_noise`: looks with a warning, and rounds spent after a warning.
  - **Run 3:** no new warnings live; 0 of 13 looks warned. Finished every stage in 85 rounds, but washed out.
  - **Run 4:** a new "black strip under the horizon" check fired on dark water under a low sun. It was wrong, because pixels
    cannot tell dark water from empty space. 14 of 24 looks warned, and 40 rounds were spent after a warning: the model
    rescaled a 5 km sea and moved the camera until the stall guard stopped the run at round 80.
  - **Run 5:** a new "props not in view" note counted stacked lighthouse parts as "behind" each other. 22 of 22 looks
    warned, 90 rounds were spent after a warning, and the model fought the camera until the stall guard stopped it at 100.
  - Each of those checks fixed a real problem the run before. Each still cost a run.
- **Tried (Unreal, `lap_checks.compose_warnings`, `pixel_findings`, `tests/replay_lighthouse_test.py`):**
  - (a) **One warning per look**, by a fixed priority: a broken frame (black, flat, washed out, camera inside a mesh, no
    lights), then composition (empty space, ground edge), then props and hints. The rest go on one line: "minor, fix only
    after the warning (you may ignore these)".
  - (b) **A regression gate.** Every pixel check sits in one registry, and the replay test runs it on saved *lit, finished*
    looks from runs 3-5 every time. A new check reaches the model only if it stays quiet there. The gate also checks that
    a known bad frame (run 3's washed-out final) still warns.
  - (c) **Warning noise is recorded** in every live run (`warning_noise` in the run JSON).
- **Predicted:** run 6 shows at most one WARNING per look, fewer rounds after a warning than runs 4 and 5, and the
  stall guard does not stop it.
- **Observed:** replay 62/62, against 42/62 on the code before these changes. Live run 6: see the Unreal README.
- **Rule for every panel (three.js, Blender, Unity, Unreal):**
  - Before a new warning or check text reaches the model, replay it on saved good frames or states from your own runs, and
    ship it only if it stays quiet there.
  - Show one warning at a time; put the rest on a line the model is told it may ignore.
  - Count looks with a warning and rounds after a warning in your run metrics.
  - When the model loops, check whether a warning is driving it before you blame the model.
- **Model:** Qwen 4 35B-A3B SC117 abliterated, IQ3_XXS, on Strata (the runs); Opus 5.5 in Claude Code (the checks and fixes).
  **Domain:** any agent loop that feeds automatic checks back to a local model.
