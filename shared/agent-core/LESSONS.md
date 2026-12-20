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

