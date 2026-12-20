# Unreal Local MCP Panel for Unreal Engine 5.9

(Plugin folder, module and classes keep the name `LocalAgentPanel`.)

An **Unreal Local MCP Panel** tab inside the Unreal Editor that looks like the ComfyUI MCP panel and is driven by
your **local** model (here Qwen 4 35B-A3B on Strata, `http://127.0.0.1:8080/v1`), through its
OpenAI-compatible tool calls. Nothing leaves the PC. This is the Unreal sibling of
`blender/addon_local/mcp_panel_local.py`, and it follows the same design.

```
Slate tab (C++, draws only)  <-- LocalAgentPanelLibrary -->  local_agent_panel.py (agent loop + tools)  --HTTP-->  Strata :8080
   title + status pill            append_message / take_command        runs unreal.* on the game thread
   chips, chat with ticks         set_busy / set_status                via a Slate post-tick pump
   composer + model name
```

## v0.2.0: live in a visible editor, scatter, MetaHumans, your own meshes, look check, first-run screen (2026-12-20, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)

Pictures: `shots/water_plane_vs_plugin_ocean.png`, `shots/unreal_firstrun_setup.jpg`. Video:
`docs/first-run/unreal_firstrun.mp4`. Run 11's pictures and its real-time video are not included, because they show
a MetaHuman from Epic's library.

| | Run 9 (headless) | Run 10 (headless, ocean offered) | Run 11 (windowed, recorded live) |
|---|---|---|---|
| Rounds / time | 67 / 309 s | 141 / 622 s, cut off | 96 / 281 s |
| Stages | 4/4 | unfinished | 5/5, including a MetaHuman keeper on the dock |
| Tool errors | 20 | 35 run_python errors | 0 |

All MEASURED. Run 11 had a fifth stage (the keeper) and ran in a visible editor, so it is not a like-for-like
comparison with run 9.

- **Live view, now seen on screen:** in run 11 the viewport updated as each step landed, beside the panel.
- **scatter tool:** Unreal's PCG behind one call, with a budget of at most 2000 instances (`scatter_test` 8/8). Pitfalls
  found on the way (MEASURED): the commandlet's untitled world has no collision; the sampler grid is world-aligned in
  z; a commandlet never ticks, so tests pump it (`LocalAgentPanelLibrary.PumpEngine`).
- **MetaHumans:** `spawn_actor` takes a Blueprint path. The `characters` guide finds the project's MetaHumans and
  forbids real people's likeness and minors (`blueprint_spawn_test` 2/2).
- **Your own Fab / Megascans meshes:** the `project-assets` guide. The panel ships none and downloads none. A mesh's
  bottom goes at the given z (`project_assets_test` 5/5).
- **End-of-run look check** (two looks, up to 3 problems, then the model fixes them). It ran in run 11: the lamp did not
  glow, the grass was missing and the boat was missing. The model then worked on all three: it raised and greened the grass, made the lamp glow and moved the boat to the dock. The final frame shows the lamp glowing; the grass and boat are too small at that distance to judge.
- **"Waiting for the GPU" note** in the chat and on the setup screen (`gpu_note_test` 6/6).
- **Critique** ([docs/CRITIQUE.md](../docs/CRITIQUE.md)): after a run, type `/critique`.
  - The local model writes a friendly review: What worked, Try next, Guide idea, no scores.
  - It reviews a fresh look at the level, the prompt, the numbers, the steps and the final reply.
  - `/lesson` keeps the guide idea as a proposed lesson.
  - Saved in `Saved/LocalAgentPanel/` (`critiques.jsonl`, `lessons.local.json`).
  - Chat commands, so the C++ tab needed no rebuild (`critique_test` 10/10 with a fake reviewer).
- **First-run "Connect a model" screen:** the same flow and words as the other three panels (`firstrun_test` 14/14).
  The header now reads "Unreal Local MCP Panel".
- **Water plugin ocean: off for the model.** Run 10 offered it, and the model fought a near-black sea for 83 calls.
  In the visible editor it draws waves (far sea 53 against a sky of 80), but the sea near the island is still black
  (0.1). Opt in with `STATE["water_ocean"]` (`ocean_gate_test` 3/3).

## Watching it build, water that reads as water, guides from the model's own traps (2026-12-20, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Learned first from three Stefan (3D AI) Unreal videos, watched with English captions. His live feel comes from the editor
changing beside the chat, plus frequent render-and-look checks. His local-model setup is one Python tool plus a guide of
exact API calls and traps, with small, fully specified steps. His tool add-on (VibeUE) needs an API key from a website,
so it was not used. The connection stays the panel's own Python tools and MCP endpoint. Epic's 5.9 MCP toolsets are not
callable from Python and add nothing for a local loop.

- **Each step shows in the editor** (`_show_step`):
  - A tool that changes the level selects what changed, so it gets the editor's outline, and redraws the viewport once.
    The viewport stays paused while the model thinks, as LESSONS #7 says.
  - When the change is out of view, the viewport moves to frame the build.
  - `live_view_test` passes 8/8 with stand-ins (it fails on the code before). A headless commandlet has no selection and
    no level viewport (MEASURED), so **the on-screen effect is not yet checked**.
- **Water sweep** (GPU, `tests/water_sweep.py`, frames in `tests/results/water_sweep/`):
  - The old default made the far sea 116 against a sky of 47, so it read as sand.
  - SkyGlow 0.5 with the new FresnelPower parameter at 8 gives 48 against 47.
- **Guides:**
  - A wrong-call → right-call table built from the model's own "Known bugs" notes in runs 3-7.
  - A round, layered island and a plane sea; run 7's island and sea were both cubes.
  - Four questions to check after every look.
  - A cool fill and rim light (the look is not measured).
  - The subject should fill 70-85% of the frame.
- **Build video:** `tests/results/build_video/run8_build_timelapse.mp4`, 19 s. It is a **time-lapse slideshow** of run 8's
  153 step frames at 8 frames a second, one frame per step, not real time.

| MEASURED | run 7 | run 8 (guides + step view + step frames) | run 9 (+ reminder and props fixes, no step frames) |
|---|---|---|---|
| ended | model, all 4 stages | **200-round cap** | model, all 4 stages |
| rounds / time | 105 / 217 s | 200 / 769 s | 67 / 309 s |
| tool errors | 24 | 76 | 20 |
| looks with a warning | 10 of 10 | 45 of 45 | **2 of 10** |
| decode median | 293 tok/s | 215 | 186 |
| final frame | sea like sand, island a block, dock out of view | orange sea (sun pushed to 150 lux) | blue sea, round island, dock and boat in view |

- **Run 8 went wrong for two reasons:**
  - The new end-of-turn reminder pushed "Final polish", a stage the model made up, and that cost its last 48 rounds.
    The reminder now fires only for stages that share a word with the request.
  - The "washed out" and "ground black" warnings swung the model between too bright and too dark (LESSONS #14).
  - Half-sunk shore rocks were reported as hidden. Props under 1 m are no longer listed as hidden.
- **Decode got slower in both runs.** It was not the step frames: run 9 had none and was slower still. It was not the
  prompt length either: about 5,700 against 6,000 tokens, with the same draft acceptance. INFERRED, about 50%: other
  programs on the GPU (an open Blender 5.3, Chrome, another app).
- **Open:**
  - Run 9 never used the water material; its plain blue sea looks right under a sun at pitch -10.
  - A bright slab at the left edge of runs 8 and 9 is not explained yet.

## Lighthouse run 7: all stages finished (2026-12-19, 11:23 pm, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Same brief, budget and route (LAP_TAG=run7, code at a5afbdd). Log: `tests/results/lighthouse_2026-12-19_run7.json`.
Before/after: `shots/lighthouse_run6_vs_run7.png`.

| MEASURED | run 6 | run 7 |
|---|---|---|
| how it ended | the model stopped at 99 rounds, sunset stage unticked | the model stopped at 105 rounds with **all 4 stages ticked** |
| "stage isn't done" reply | not built yet | not needed (never fired) |
| time / tool errors | 277 s / 30 | 217 s / 24 |
| stall guard | warned at 45 and 89 | warned once, at 50 |
| looks with a warning / rounds after one | 8 of 9 / 78 | 10 of 10 / 39 |
| decode median / VRAM peak | 275 tok/s / 14,186 MiB | 293 tok/s / 14,756 MiB |
| final look: sky / ground | 112 / 33 | 36 / 58 |

- **Better:**
  - This is the first run to finish every stage.
  - The sun is at pitch -6, 12 lux, with fog at 0.008 and dim warm inscattering, as the guide says.
  - The water material is used.
  - The low-sun framing shows the whole lighthouse with its glowing lamp room.
- **Still weak (seen in the frame):**
  - The sea reads as flat orange sand, not water.
  - The sky band above the horizon is dark.
  - The island is a square block.
  - The dock is out of view, and the boat is a small dark block.
  - Every look still carried one warning, the props note. The model moved two rocks for it, then went on.
- **Not tested live:** the reply to an early end, because the model never ended early. Headless end_nudge_test passes 5/5.

## Lighthouse run 6: one warning per look (2026-12-19, 11:09 pm, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Same brief, budget and route (LAP_TAG=run6, code at 205517d). Log: `tests/results/lighthouse_2026-12-19_run6.json`.
Before/after: `tests/results/lighthouse_frames/` (the run 5 vs 6 picture was removed to keep five photos). The shared rule this tests is LESSONS #14, "every warning is a task to a local model".

| MEASURED | run 5 | run 6 |
|---|---|---|
| how it ended | stall stop, 100 rounds | the model stopped by itself after 99 rounds, sunset stage unticked |
| time / tool errors | 225 s / 27 | 277 s / 30 |
| looks with a warning | 22 of 22 | 8 of 9; never more than one WARNING per look |
| rounds after a warning | 90 | 78 |
| decode median / VRAM peak | 292 tok/s / 14,209 MiB | 275 tok/s / 14,186 MiB |
| water material used | no | yes |
| final look: sky / ground | 175 / 85 | 112 / 33; the default camera saw only the tower's middle |

- **Better:**
  - The stall guard never stopped it; it only warned at rounds 45 and 89.
  - The model used the water material.
  - Every look had one warning at most.
- **Still wrong:**
  - The one warning on 8 of 9 looks was "not in view", and this time it was true. The default framing camera
    (`framed_pose`, distance = radius x 1.15 + 150) stood too close for a 28 m tower on a 9 m island, so the whole scene
    was outside the frame. The model kept building and never fixed the camera; its last look used its own camera and
    still missed the top of the tower.
  - It stopped with the sunset lighting stage not done.
- **Fixed after the run (no GPU):**
  - `framed_pose` now fits both width and height, seen from 30 degrees up.
  - The ground or sea is left out of the framing when it is much bigger than the rest.
  - The new replay check, built from run 6's real actors, fails on 205517d and passes now: replay 63/63, against 60/63 before.
  - Headless look 7/7, props 8/8, guides 23/23, agent loop 10/10.
  - Not yet live.

## Lighthouse run 5: water material and props note live (2026-12-19, 10:54 pm, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Same brief, budget and route (LAP_TAG=run5, code at 6daae02). Log: `tests/results/lighthouse_2026-12-19_run5.json`.
Before/after with the water check: `tests/results/lighthouse_frames/` (the run 4 vs 5 picture was removed to keep five photos).

| MEASURED | run 4 | run 5 |
|---|---|---|
| rounds / time | 80 / 178 s, stall stop on stage 4 | 100 / 225 s, stall stop on stage 4 |
| tool errors | 15 | 27 |
| decode median | 304 tok/s | 292 tok/s (n=76) |
| VRAM peak | 15,433 MiB | 14,209 MiB |
| final look: sky / ground | 134 / 36 | 175 / 85 |
| guides read | 9 | 5; the water material was never used |

- **Water check (GPU, before the run)**: brightness of the open sea at sun pitch -6, of 255: plain 0.9, water material with
  SkyGlow 1 15, SkyGlow 2 52 (too bright: it reads as sand). The guide's default is now 1. The rendered skills test passed 23/23,
  including the water material compile.
- **Worse in run 5: the props note.**
  - It fired on all 22 looks, and most of it was noise: stacked lighthouse parts were reported "behind" each other.
  - The model fought the camera. It placed a CameraActor but called look without `camera=`, so it never saw its own shot.
  - It also ignored the guide's lighting (80 lux, sky light 25, fog 0.03, a post process volume) and never used the water material.
  - The low-sun framing cut off the roof of a 17 m tower.
- **Fixed after the run (no GPU):**
  - Parts that touch are no longer reported behind each other.
  - A prop counts as hidden only if both its middle and its top are blocked.
  - look tells the model to use `camera=<its camera>`.
  - The framing distance fits the subject's height.
  - replay_lighthouse_test: 48/48, against 44/48 on the code before these fixes. props_view_test: 8/8.
  - Not yet live.

## Lighthouse run 4: side light, 2 km sea, fog measured (2026-12-19, 10:37 pm, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Same brief, budget and route (LAP_TAG=run4, code at bbb0422). Log: `tests/results/lighthouse_2026-12-19_run4.json`.
Before/after: `tests/results/lighthouse_frames/dark_sea_run4_final.png` (the run 3 vs 4 picture was removed to keep five photos).

| MEASURED | run 3 | run 4 |
|---|---|---|
| rounds / time | 85 / 331 s, finished | 80 / 178 s, stopped by the stall guard on stage 4 |
| tool errors | 29 | 15 |
| decode median | 242 tok/s | 304 tok/s (n=53) |
| VRAM peak | 14,713 MiB | 15,433 MiB |
| final look: sky / ground | 172 / 139, washed out | 134 / 36, not washed out |
| water | 40 m cube | basic plane scale 5000 (5 km) |
| final sun | pitch -10, 25 lux | pitch -6, 50 lux, fog 0.006 |

- **Better:** the colours are back: red and white stripes, a glowing lamp, the sand ring. The tower is lit from the side,
  with a sunset gradient behind it and the sea reaching the horizon. The model read 9 guides.
- **Regression from this session's own check:**
  - The "black strip under the horizon" warning fired 8 times on dark water under a low sun.
  - The model kept rescaling the sea and moving the camera until the stall guard stopped it.
  - Root cause: pixels can't tell dark water from empty space.
  - Fix: look now skips that warning when the geometry shows the camera over ground whose edge is out of view
    (`ground_reaches_horizon`).
  - replay_lighthouse_test: 45/45 after, 37/45 on the commit before the fix.
- **Still open:** the sea renders nearly black at a low sun (dark water colour at a grazing angle). The dock and boat
  were built but not in view of the final camera. The model raised the sun to 50 lux.

**Fog sweep** (`tests/fog_sweep.py`; 2 km sea, coloured island, sun -8):
- Density 0 to 0.03 with a bright or dim inscattering colour never washed the scene out.
- Fog only brightened the sky and horizon: 52 to 117 with bright orange, 56 to 70 with dim.
- Sky light 1 against 5: no difference.
- Run 3's wash is therefore put down to fog filling the space past its 40 m plane (INFERRED).

**Camera sweep:**
- Tower brightness at frame centre was 12 / 19 / 31 / 57 at 45 / 70 / 90 / 120 degrees from looking into the sun.
- So the low-sun framing turns 120 degrees. Sheet: `tests/results/sunset_calibration/side_light_angles.png`.

## Lighthouse run 3: guides and sunset fixes live (2026-12-19, 9:55 pm, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)
Same brief, 9,000-token budget and headless route as run 2 (LAP_TAG=run3, code at c66b3d3). Tool log:
`tests/results/lighthouse_2026-12-19_run3.json`. Before/after: `tests/results/lighthouse_frames/washed_out_run3_final.png`.

| MEASURED | run 2 | run 3 |
|---|---|---|
| rounds / time | 108 / 276 s, stopped by the stage-stall guard | 85 / 331 s, finished by itself, every stage [x] |
| stall-guard warnings | 3 (warn 35, warn 83, stop 108) | 1 (warn at round 63) |
| tool errors | 43 | 29 |
| guides read (`skill`) | - | 11 calls: build-a-scene, sky-and-sunset, unreal-python-basics, materials, scatter-props |
| decode median | 256 tok/s (n=92) | 242 tok/s (n=64) |
| VRAM peak | 15,314 MiB | 14,713 MiB |
| final look: sky / ground brightness | 3 / 74 (black top: empty space past a 60 m plane) | 172 / 139 |
| final sun | pitch -45 (afternoon) | pitch -10, warm, 25 lux, fog 0.015 |

- **Better:** the sunset finished. The sun is low, the sky is orange with the sun in frame, and the look camera went low and faced
  the sun by itself ("framed toward the low sun ... pitch -7").
- **Still wrong:**
  - Every surface is the same orange-brown, so the stripes and material colours are lost. The model saw this and
    noted it but did not fix it.
  - The tower is a silhouette because the camera looks straight into the sun.
  - The water plane is still small (scale 40), and fog hides the edge.
  - None of the look warnings fires on a washed-out frame.
  - The cause of the colour wash is not measured. INFERRED (50%): fog inscattering over the whole short scene, plus backlight.
- Run 3 ran before the empty-space check below existed, so that check was not live in it.

## Empty-space check (no GPU)
`look` warns when a black strip lies under a lit sky or the top of a daytime frame is black: that is empty world past the
edge of the ground or water. It counts the share of black pixels in 24 horizontal strips. MEASURED: just under the sky, a 60 m
plane gave 0.45-0.54 black, a 2 km plane 0.00-0.05. `replay_lighthouse_test.py`: 30/30, against 16/30 on the code before
these changes. It flags run 2's final frame and the 60 m calibration frame. It does not flag the 2 km plane by day or at
sunset, or a dark night sky.

## Guides, sky check and the UE 5.9 agent landscape (2026-12-19 night, Opus 5.5 in Claude Code)
- **Guides with tested code**: `LocalAgentPanel/Skills/<name>/SKILL.md` (build-a-scene, unreal-python-basics, sky-and-sunset,
  materials, camera-and-framing, scatter-props). The model reads them with the new `skill` tool. The folder layout is
  the one UE 5.9's own Unreal MCP serves from `<Plugin>/Skills/` (AgentSkillToolset), so Claude Code on Epic's server sees
  them too. All are written fresh; Epic's PCG skills and toolset headers (EULA) were read for ideas only.
- **Why these guides**: in the two lighthouse runs most failed rounds were API guesses (`actor_label`, `set_actor_rotation`
  without its second argument, LinearColor into `light_color`, `fog_density =`), and the sunset never finished.
- **Check**: `tests/skills_test.py` runs every code block headless and compares its output to the `# expect:` lines.
  It went from 0/5 (no guides) to 23/23. `materials#0` compiles a material, so it needs a rendering run to prove.
- **look**:
  - It takes `camera=<label>` to look through a placed CameraActor.
  - Every note now says the sun's pitch and yaw in words (high, golden hour, low, below the horizon) and where the sun
    is relative to the camera.
  - It warns when the sky is lit but the ground is black: run 2's looks 13-16 had sky brightness 110-139 and ground 0.
  - A lit frame gets its measured brightness, so the model stops calling a dim dusk frame "black".
  - `replay_lighthouse_test.py`: 22/22, against 16/22 on the previous commit.
- **Not adopted** (survey: `docs/MCP_SURVEY_2026-12-19.md`):
  - Epic's Unreal MCP toolsets (~50, on `:8000/mcp`). They are AICallable, not Python-callable, and `describe_toolset`
    can run to six-figure tokens, too big for a local model's context. They are a candidate for later as a small
    curated bridge (TraceWorld, CaptureEditorViewport, PCG).
  - PCG graph authoring from Python. It is slow and fragile for a 27-35B model, so scatter-props covers up to a few
    hundred props.
  - Community servers: chongdashu, flopperam, kvick and UnrealClaude have no LICENSE file. ChiR24, VibeUE, ue-mcp
    and monolith are MIT, but each is a whole server, so we take ideas only.

## Live re-run with the fixes (2026-12-19 night, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)

Same staged lighthouse brief, 9,000-token budget, headless with rendering (`tests/lighthouse_test.py`, LAP_TAG=run2).
Tool log: `tests/results/lighthouse_2026-12-19_run2.json`. Final picture: `tests/results/lighthouse_frames/lit_ground_run2_final.png`.
- **MEASURED, the stage-stall guard worked live:** it warned at rounds 35 and 83 and stopped the turn at round 108 with
  "The model spent 50 rounds on stage 5 of 5 without finishing it...". 276 s, against 200 rounds and 652 s in the first run.
- **MEASURED, the sky hint worked:** the model reused the existing SkyAtmosphere and built no sky sphere. The final frame shows the island,
  the striped lighthouse with its lit lamp, the dock and the boat. The look note gave the camera position each time.
- **Decode:** median 257 tok/s (n=92 rounds of 50+ tokens; p10 211, p90 314). 32,027 tokens generated, largest prompt 7,378, 0 cut-offs,
  20 compactions, 23 tool errors. **VRAM:** peak 15,314 of 16,303 MiB with the editor rendering; no spill.
- **Bug found and fixed:** no frame warning reached the model, although 7 of its 17 looks were black (MEASURED offline with the same rule).
  Root cause: `unreal.Array` refuses a slice step (`Array: Slice step must be 1`, MEASURED), and the look tool swallowed the error.
  Tried: copy to a list first (`_sample_colors`), and record any error in `STATE["look_errors"]` instead of hiding it.
  Observed: `tests/look_checks_test.py` now checks sampling on a real `unreal.Array`: 7/7 after, and fails with the old code. The
  in-editor warning text in a *rendering* editor is still not seen live.
- **Still open:** the sunset stage. The model left the sun at pitch -45 (an afternoon sun) and its note said "all geometry renders as black
  silhouettes" while the final frame was lit. It couldn't judge its own frames, which the fixed frame warning should help with.

## Fixes from the lighthouse run (2026-12-19, no GPU)

- **(a) Stage-stall guard**, in shared agent-core (`stage_stall`, LESSONS.md #10): after 25 rounds with no new `[x]` the model is
  told to change approach; after 50 the panel stops the turn and asks you. Run results record `stage_stall` events.
- **(b) Look warnings** (`Content/Python/lap_checks.py`, LESSONS.md #11): the look result now says where its camera is. It warns when
  the frame is almost black or one flat colour, and when the camera is inside a mesh. A mesh 8x bigger than everything else
  that wraps around the scene (a sky sphere) is left out of the framing.
- **(c) Sky hint** in the system prompt: change the sun's angle and colour, leave SkyAtmosphere's rayleigh/mie scattering at their defaults,
  and never build a sky out of a sphere around the scene. Correction to the run write-up below: the tool log shows the frames went
  black after the scattering change (INFERRED), not because of the sun's pitch, and the final looks came from *outside* the sphere, not inside.
- **MEASURED:** `python tests/replay_lighthouse_test.py` against the saved run gives 17 of 17. With `--before <old files>` it gives
  1 of 17 (the one check that only confirms the saved data). The guard would have warned at round 37 and stopped at 62.
  `tests/look_checks_test.py` (headless editor, run's meshes rebuilt) passes 5 of 5: camera 2,814 cm from the island, sphere marked as a backdrop.
  It fails with the old panel code. `profiles_test` 12/12, `consent_test` 11/11, `agent_loop_test` 10/10.
- **Not yet seen:** a live model run with these fixes (needs a GPU turn), and the frame sampling (`read_render_target`) in a
  rendering editor. The pure check is tested on the saved PNGs; the in-editor readback isn't.

## Live GPU build: staged lighthouse, squeezed budget (2026-12-19, Opus 5.5 in Claude Code driving Qwen 4 SC117 on Strata :8080)

`tests/lighthouse_test.py`: the shared lighthouse brief split into 4 stages, context budget forced to 9,000 tokens, editor on the
headless route with real rendering (`-RenderOffscreen -AllowCommandletRendering`). Every tool call with its arguments and result:
`tests/results/lighthouse_2026-12-19.json`. (Its stage-3 picture was removed to keep five photos.)
- **MEASURED:** it ran 200 rounds (the cap) in 652 s and did not finish. 65,057 tokens were generated. Decode speed per round, counting
  rounds of 50 or more tokens (n=171): median 219 tok/s, p10 184, p90 281. The largest prompt was 7,947 tokens. 0 cut-offs.
  Auto-compaction ran 30+ times, with the progress note kept each time. 42 tool errors.
- **MEASURED, video memory:** 16,303 MiB on the card. Before the model: 2,287. Model loaded: 13,529, settling to 12,316 before the editor
  started. Peak with the editor rendering offscreen: 14,174. No spill. GPU use was 84-89% near the end.
- **What happened (MEASURED from the tool log):** stages 1-3 (island, striped lighthouse with a lit lamp, dock and boat) were done and
  looked right by round 48, about 2 minutes in. Stage 4 (sunset) never finished. The model turned the sun almost flat (pitch -5), then at round 80
  spawned a sky sphere at scale 500 around the camera. Every later look showed only the inside of that sphere, flat blue. It spent
  about 120 rounds rebuilding the sphere's material and never removed the sphere. The final picture is black.
- **Not caught:** the repeat-error guard (#2) needs the same error 6 times, but these errors were all different. The progress note
  kept saying "stage 4, next step: ...", so stuck on one stage looked like progress.
- **Viewport pause:** `viewport_paused` was false. There's no level viewport in a commandlet, so the pause has nothing to act on (INFERRED).
  The with/without comparison (#7) still needs the windowed editor.
- **Decode speed:** 219 tok/s here, against Main's 413 at 16K on a bare server. INFERRED cause: the offscreen editor rendering on the
  same GPU (looks, shader compiles). Not separated yet.
- **Next fixes (not built):** (a) a stage-stall guard: the same open stage for N rounds stops the run or asks the user; (b) `look` warns
  when the camera is inside an actor's bounds; (c) stage 4 briefs say "use SkyAtmosphere and the sun's angle, not a sky sphere".

## Model profiles tuned for this PC (2026-12-19)

**Editor Preferences > Unreal Local MCP Panel > Model profile (tuned for this PC)** lists the models in
`shared/agent-core/model-profiles.json` (measured on the RTX 5080 by Windows Main), plus "custom". The plugin ships a synced copy
(`tools/sync_agent_core.py`, checked by `tests/agent_loop_test.py`). Start the model first (your model's own start script or command).
- Picking one points **Server URL** at its port and sets **Context Size** to its preset (Muse: Large; the rest: Medium). Default: Qwen 4 SC117 on 8080.
- Typing another Server URL switches the profile to "custom" and leaves Context Size alone. An unknown id becomes "custom".
- Preset sizes come from the profile file's `presets_tokens` (Small 32K, Medium 64K, Large 128K; Max = the server's window), as in the three.js panel.
- Every local run records `profile` and `context_preset` in its results.
- The hook saves nothing itself: Editor Preferences saves what a person edits, and a script's change (a test's server) stays in memory (LESSONS.md #8).
- 🪤 Fix record. Root cause: `settings()` read Context Size with `str(enum)`, which gives `"<LocalAgentContext.LARGE: 2>"`, parsed as
  `"large: 2>"`. That isn't a preset id, so every size silently ran as Medium. Tried: read `.name`. Predicted: Large reads as `large`.
  Observed (MEASURED, `tests/profiles_test.py`): before the fix the Muse check failed with `"large: 2>"`; after it, 12 of 12 pass, and all four
  sizes read back by name. Model: Opus 5.5 in Claude Code. Domain: Unreal Python settings.
- **MEASURED** (headless, no model calls): `profiles_test` 12/12, `consent_test` 11/11, `agent_loop_test` 10/10 (its exit code 1 is the
  scratch project's existing "NewLevel: asset already exists" log line, not a failed check). The ini is unchanged afterwards.
- **Not yet seen:** the drop-down in a windowed editor, and each profile's speed inside a real build (that needs a GPU turn).

## Cloud consent card (2026-12-19)

Spec: `shared/agent-core/README.md`, "Cloud consent card". The wording is the `consent_*` keys of the shared `prompts.json`, filled
with `fill_text` rules: `{provider}` = Claude and `{results_link}` = "results page" as plain words until that page exists.
The cost line for Claude is `consent_cost_plan` (Claude Code runs on your subscription: plan limits, no charge per build);
`consent_cost` with `{cost}` is kept for pay-per-use providers.
- **When it shows:** when you set **Editor Preferences > Unreal Local MCP Panel > Backend** to Claude Code and there is no stored
  "use" answer. It's a modal Unreal dialog (`ULocalAgentPanelLibrary::ShowCloudConsent`).
  - "Use Claude" switches and is remembered.
  - "Stay local", or closing the dialog, sets Backend back to Local and is remembered.
  - Switching to Claude again after "stay" shows the card again.
- **Stored:** `CloudConsent = [{Provider, Choice, At}]` in the project's `Saved/Config/.../EditorPerProjectUserSettings.ini`, never in the repo.
  It's shown read-only in the settings.
- **Results:** every Claude run writes the record as `consent`. With no "use" answer, the Claude runner doesn't start and says why.
  A refusal (`stop_reason: refusal`) is recorded as `refused` with the model's own words, never worked around.
- 🪤 Root cause of a config leak found while building this: Python's `set_editor_property` runs `PostEditChangeProperty`, so a
  script that switched Backend went through the consent hook. The hook and the consent store used `SaveConfig()`, which wrote
  every in-memory setting, including a test's dead-port ServerUrl. Tried: save single properties. Observed: `UpdateSinglePropertyInConfigFile`
  silently skips arrays (GUseNewPropertySaving off), so `CloudConsent` is written with `GConfig->SetArray` + `Flush`. Backend
  uses the single-property save. MEASURED after the fix: the ini keeps the real ServerUrl and Backend=Local.
  Also: with no consent, a script setting Backend=Claude silently stays Local, so `tests/claude_test.py` now skips unless the card
  was answered "use", and points ServerUrl at a dead port so a fallback can't reach Strata.
- **MEASURED** (`tests/consent_test.py`, headless; claude.exe swapped for a stand-in, so nothing is sent): 11 of 11 checks pass.
  No answer: the setting stays Local and the runner doesn't start. "stay": doesn't start. "use": starts, and the results carry the
  record. The ini is clean afterwards. **Dialog not yet seen by a person:** it needs a windowed editor.

## Long local-model builds: the shared LESSONS.md fixes (2026-12-19)

From the three.js panel's long Qwen builds (`shared/agent-core/LESSONS.md`). Ported into `agent_run` in `local_agent_panel.py`,
using `shared/agent-core` (the Python port is `shared/agent-core/compact.py`; the plugin ships a synced copy in
`Content/Python/agent_core/`, made by `tools/sync_agent_core.py`, and the loop test fails if the copy drifts).
- **#1 Cut-off replies:** the reply limit is `reply_limit(12288, budget, used)` (it was a fixed 4096). If llama.cpp's HTTP 500
  "failed to parse tool call" comes back, or a reply stops at the limit mid-call, the model is told to split the code into
  smaller calls and the run goes on (at most 3 times).
- **#2 Repeat errors:** run_python errors end with the failing line, e.g. `(line 2: unreal.definitely_not_a_function())`.
  From the 2nd identical error the result says "same error N times in a row…", and at 6 the panel ends the turn and says why.
- **#3 Progress note + auto-compaction:**
  - There is a `progress` tool, and `progress_rule` and `split_rule` are in the system prompt.
  - Every 6 rounds without an update, a reminder is added to the last tool result.
  - At 75% of the budget, a side request first has the model tick its finished stages. Then the history is replaced by the
    shared compacted message: the request, the note, the list_actors state and the last 3 results.
  - Budget: **Editor Preferences > Unreal Local MCP Panel > Model > Context Size**. Small 32K, **Medium 64K (default)**, Large 128K,
    or Max; never more than the server's own window.
- **Round cap:** MaxToolRounds default 30 → **200** (max 1000). Compaction keeps the context inside the budget.
- **#7 GPU viewport:** with **Pause Viewport While Local Model Works** (default on), the level viewports get a realtime-off override
  while a local-model turn runs (`SetAgentRealtimeOverride`; the viewport still redraws when the scene changes), and it's removed
  when the turn ends. The Claude backend doesn't pause anything (it uses no GPU). NOT yet measured: the tok/s with and without it
  needs a windowed run on a GPU turn.
- **#6 GPU lock:** run GPU jobs as `bash tests/gpu_run.sh <lock-name> <command…>`. A trap gives the lock back on exit, error or
  Ctrl+C. For a hard kill (TaskStop / taskkill /F), which skips traps, `tests/gpu_lock_watch.ps1` runs hidden outside the process
  tree: it waits for the run to die, gives the lock back if it's still the run's, and stops any UnrealEditor the run started.
- **MEASURED:**
  - `tests/agent_loop_test.py` (headless, Null RHI, scripted fake model): **10 of 10 checks pass**. That covers the cut-off
    recovered, the failing line named, the warning from the 2nd error, the stop at the 6th identical error, the note refreshed
    to `[x] 2.` before compacting, and the history compacted from 9 messages to 2 with the note and the level state.
  - `gpu_run.sh` on a test copy of the lock: normal exit and a failing job both release it. A hard kill with TaskStop released
    it within 6 s, after the first watcher (inline nested quoting) had left it held.

## Viewport + build server for the ComfyUI panel (2026-12-18)

It uses the same contract as the Unity panel, so the ComfyUI agent panel can watch a live Unreal viewport (like its Blender window), and its Qwen can build in the level.
Code: `Source/LocalAgentPanel/Private/FrameServer.cpp`. It starts with the plugin in the interactive editor (not in commandlets) and stops at shutdown.

| Route | Body | Returns |
|---|---|---|
| `GET /status` | | `{"online":true,"app":"unreal","version":"5.9.0","view":"viewport","throttled":false,"tick_ms":8,"has_viewport":true,"frames_served":..,"execs":..,"scene":"<n> actors in level '<name>'","token_file":"...","routes":[..]}` |
| `GET /frame.jpg?w=960` | | JPEG (quality 80) of the active level viewport. `w` defaults to 960, max 1920, never upscaled. Cached 150 ms. 503 if there's no viewport |
| `POST /exec` | `{"code":"<python>"}` | `{ok, printed, error?}`. Unreal Python on the game thread, in one `FScopedTransaction` (one Ctrl+Z undoes the whole call). Names persist between calls (public scope). Nothing is saved or deleted unless the code does it |
| `POST /look` | `{"w":960}` optional | `{ok, image: base64 jpeg, scene}`, redrawn first so it shows what `/exec` just did |
| `POST /select` | `{"names":["Label",..], "w":960}` | `{ok, image, selected, missing}`. Selects by actor label (or object name) and frames them in the viewport |

**Port:** 127.0.0.1:**9887** (Blender holds 9876-9877). Override with env var `CMCP_UNREAL_FRAME_PORT`. Pinned to loopback with
`FHttpServerModule::SetListenerBindAddress`, whatever `[HTTPServer.Listeners]` says. Unknown routes get 404, all responses `Cache-Control: no-store`.

**Safety:**
- Any request with an `Origin` other than `http://127.0.0.1:8188` / `http://localhost:8188` gets 403.
- Those two origins get CORS headers, and an `OPTIONS` preflight answers 204.
- A POST with **no** Origin (curl, ComfyUI's Python side) needs `X-CMCP-Token`. A new 64-hex token is written each editor run to
  `%LOCALAPPDATA%\cmcp\unreal-frame-token.txt` and deleted at shutdown. `/status` reports the real path in `token_file`, so read it from there.
  🪤 An editor started from a Claude session wrote it to `%USERPROFILE%/AppData/Local/cmcp/` (MEASURED). Claude-session AppData
  writes may be invisible to other programs (sandboxed AppData), so trust `token_file`, not a guess.

**Why Unreal's HTTPServer module and not a Python thread:**
- Its handlers run from the core ticker, which is the game thread. Viewport reads and `IPythonScriptPlugin::ExecPythonCommandEx` run there with no hand-off.
- No Python GIL is held while ComfyUI polls.
- It lives and dies with the C++ module.
- The cost: it answers only as often as the editor ticks.

**Background editor:** switch **Editor Preferences > General > Performance > "Use Less CPU when in Background" off**
(`bThrottleCPUWhenNotForeground=False`; LPScratch has it set). Otherwise `/status` says `"throttled":true` (the core tick slower than 5 fps, smoothed).

🪤 `GEditor->MoveViewportCamerasToActor` didn't move an unfocused or offscreen editor's view (MEASURED). `/select` calls `FocusViewportOnBox`
on the level viewport's own client instead.

**MEASURED 2026-12-18** (`UnrealEditor.exe -RenderOffscreen`, no visible window, default open-world map):
- `/status` and `/frame.jpg` answer 200, with 10 frame polls at 10-20 ms each.
- `/exec` printed `5.9.0-61469031+++UE5+Release-5.9`.
- A cube spawned from origin 8188 was framed and selected by `/select` (`missing: ["NoSuchActor"]`) and was gone after one undo.
- A Python error comes back as a traceback.
- These all got 403: no token, a wrong token, a foreign origin (even with the token), and a foreign GET.

## Demo video (2026-12-18)
`shots/unreal_panel_demo.mp4` (18 s, 1920x1080): live Qwen task in the windowed editor with the panel docked left and the level visible.
Made by `tests/panel_video.py`: frames are Slate's own render of the editor window (`CaptureEditorFrame`, BMP, up to 12 fps),
assembled with ffmpeg's concat demuxer using the real frame times. 🪤 Window-title screen capture records DX12 editors as black
(the Unity session measured this), and desktop capture would record other windows, so neither is used. 🪤 The editor window
maximises itself a moment after start, so frames change size; build with `scale=...:force_original_aspect_ratio=decrease:eval=frame,pad=...`.
`bThrottleCPUWhenNotForeground=False` is set in LPScratch so the editor keeps full speed if another window is in front.

## Update 2026-12-18 (evening): cloud backend through the editor's own MCP endpoint

Cloud models can drive the editor too, so a build need not use the GPU. Same pattern as the Unity panel (shared spec, "Providers"):
- **Editor Preferences > Plugins > Unreal Local MCP Panel > Agent backend**: Local model (Strata), or Claude Code (your
  subscription, runs in the cloud, so no GPU), plus an optional Claude model (blank = Claude Code's default). The model chip
  shows the model and "cloud".
- **MCP endpoint** (`mcp_ensure` in `local_agent_panel.py`): the same 8 tools over MCP streamable HTTP (JSON, no SSE) on
  127.0.0.1, ports 8833-8852 (Unity uses 8793-8812), a random bearer token per editor run. It starts the first time a cloud
  backend runs. Tools still run on the game thread, and the chat shows the same cards whoever calls them.
- **Claude backend** (`agent_run_claude`): runs the real `claude.exe` behind npm's .cmd shim (running the shim through cmd mangles
  arguments) with `-p --output-format stream-json --verbose --mcp-config <Saved/LocalAgentPanel/unreal-mcp.json>
  --strict-mcp-config --allowedTools mcp__unreal --disallowedTools Bash,Edit,Write,Read,WebFetch,...`. The prompt goes on
  stdin and follow-ups use `--resume <session_id>`. Assistant text becomes the reply and the usage feeds the ring; Stop kills
  the process, and New chat drops the session.
- **MEASURED** (`tests/claude_test.py`, headless commandlet with a Null RHI, CPU only): sonnet (reported as claude-sonnet-5-5)
  read the empty level, then spawned Floor, TestCube and a red RedBall where asked, and replied; 22.9 s, 6 turns, 38 stream events.
- Not yet: Qwen Code CLI and OpenRouter / custom endpoints (no keys on this PC); `look` through Claude in a windowed run
  (the image goes back as MCP image content; built, not yet run).

## Update 2026-12-18 (later): ComfyUI iconography

The ComfyUI MCP panel uses **PrimeIcons** (the `pi pi-*` icon font ComfyUI ships). The plugin now bundles the same font
(`Resources/Fonts/primeicons.ttf`, MIT, copied from the local comfyui_frontend_package 1.61.21; licence beside it) and
uses the panel's icons in the panel's places:
- header: status pill = dot + text + `pi-cog` (opens settings, like the ComfyUI connection button); `pi-plus` new chat
- composer: model chip caret `pi-angle-down`; send `pi-send` (blue); stop `pi-stop-circle` (red); action icons `pi-list` (scene), `pi-eye` (look), `pi-info-circle` (log)
- tool rows are now activity cards like `.cmcp-activity`: the tool's icon in accent blue, the text, a green `pi-check` when done; errors get `pi-exclamation-triangle` on a red-tinted card. Icons per tool: list `pi-list`, spawn `pi-plus-circle`, move `pi-arrows-alt`, colour `pi-palette`, delete `pi-minus-circle`, look `pi-eye`, log `pi-info-circle`, Python `pi-bolt` (the panel's generic command icon)
- empty state: `pi-sparkles` above the title; example cards with an icon, the text and `pi-arrow-up-right`; a click fills the composer instead of sending (as in ComfyUI)
- The Python agent now tags tool rows `tool:<name>` so the tab can pick the icon.
- Not changed: the dock tab's own icon stays Unreal's speech bubble (`Icons.Comment`), close to ComfyUI's `pi-comments`; tab icons need an image brush, not a font.
- MEASURED in a windowed run: every icon draws (gear in the pill, per-tool icons and green checks, sparkles, example arrows, pi-send). The first windowed run showed the narrow-dock overlap (the bar icons on the model name, + pushed off), fixed with clipping + min widths.
- Narrow docks follow the shared spec (`side-session-notes/.../panel-look-spec_2026-12-18.md`): below 400 px "fast" hides; below 330 px the pill's word, the ctx % and the model name hide (status in the tooltip). Built, not yet seen at those widths.
- Offline: the agent now says "Can't reach the local model at <url>. Is Strata running?" and flips the pill to offline, instead of the raw URLError.
- 🪤 `PI` is a macro in Unreal (pi the number), so a namespace named `PI` fails to compile; it is `Ico`.

## Update 2026-12-18: left dock, ComfyUI-style composer, first real-editor run

- The tab lives in the level editor's tab manager and a layout extension puts it in the LEFT column (the Place Actors stack), open on first run (chat panels go on the left). The extension only adds the tab when the saved layout lacks it, so later moves and closes are kept.
- The layout now copies the approved Unity panel: no chip row; one rounded composer with the input on top and the buttons in its bar (context ring + %, model chip "Qwen4 35B-A3B fast" opening the settings, Scene/Look/Log icons, blue send that turns into a red stop); empty chat shows "<model> is at your level" with example cards; user messages in blue-tinted bubbles, agent replies as plain text.
- New library calls: `set_context`, `open_panel`, `screenshot_editor_to_png` (Slate's own render of the editor window, no screen grab).
- **MEASURED, real windowed editor** (`tests/panel_shots.py`, started with `-ExecCmds="py <script>"`): the tab opened docked left; "Spawn a cube on a floor and look." ran ok in 58.3 s over 4 rounds (model 9.4 / 6.5 / 20.4 / 21.7 s; slower than the 12-17 headless runs, cause not checked). Shots: `shots/editor_docked_left_done.png`, `panel_working.png`, `panel_done.png`.
- 🪤 `-ExecutePythonScript=` closes the editor right after the script returns, so tick-driven scripts never run; use `-ExecCmds="py <path>"`.
- Known small issues: the "▾" caret on the model chip draws as a box (font lacks the glyph); `render_panel_to_png` (offscreen) comes out washed-out compared with the docked tab, so use `screenshot_editor_to_png` for pictures.

## Layout
| Path | What it is |
|---|---|
| `LocalAgentPanel/LocalAgentPanel.uplugin` | The editor plugin (an Editor module loaded at PostEngineInit; needs PythonScriptPlugin and EditorScriptingUtilities) |
| `LocalAgentPanel/Source/.../SLocalAgentPanel.*` | The tab: title "unreal-mcp · local", status pill (connected / offline / checking), + New chat, 6 chips, scrolling chat (your bubbles on the right, green ticks for tool calls, red crosses for errors, `look` thumbnails inline), "Working…" throbber, composer (Enter sends, Shift+Enter adds a new line) with the model name and a Send/Stop button |
| `LocalAgentPanel/Source/.../LocalAgentPanelLibrary.*` | Bridge between Python and C++, plus `FinishCompilation` (flushes shaders before a capture) and `RenderPanelToPng` |
| `LocalAgentPanel/Source/.../LocalAgentPanelSettings.h` | Editor Preferences > Plugins > Unreal Local MCP Panel: Server URL, Thinking (off by default), Temperature, Max tool rounds, **Allow System Access** (off by default) |
| `LocalAgentPanel/Content/Python/local_agent_panel.py` | Agent loop and tools |
| `LocalAgentPanel/Content/Python/init_unreal.py` | Hooks the agent into the editor tick at start-up |
| `tests/tools_test.py`, `tests/live_test.py` | Headless tests (commandlet with real D3D12 rendering, no window) |

**Tools:** `list_actors`, `spawn_actor` (shapes, lights, sky, fog, camera, or any asset path; optional colour), `set_transform`,
`set_material` (an RGB colour makes a material instance of BasicShapeMaterial under `/Game/LocalAgent/Materials`, or give a
material path), `delete_actors`, `run_python` (refuses process, network and file-deletion code unless Allow System Access is on),
`look` (a SceneCapture2D at the level viewport camera, or a framing 3/4 camera when headless, returned to the model as an image),
and `read_log` (the end of the project's log, with an optional regex filter).

## Install in a project
Build it from a short folder (paths over 260 characters break the build):
```powershell
& "<UE_5.9>\Engine\Build\BatchFiles\RunUAT.bat" BuildPlugin -Plugin="<repo>\unreal\LocalAgentPanel\LocalAgentPanel.uplugin" -Package="C:\ue59build\LAP" -TargetPlatforms=Win64 -Rocket
```
Copy `C:\ue59build\LAP` (without `HostProject`) to `<Project>\Plugins\LocalAgentPanel`, open the project, then use
**Tools > Unreal Local MCP Panel**. Strata must be running.

## Test report, 2026-12-17 (Opus 5.5 in Claude Code; RTX 5080; Strata running Qwen 4 35B-A3B at the 512K profile)

### MEASURED
- **Build:** `BuildPlugin` took 63 s with **BUILD SUCCESSFUL**. (The first attempt failed to link because the Json module was missing; it was added.)
- **Loads in UE 5.9.0:** the module loads, and `init_unreal.py` ran in 129 ms in a commandlet of the scratch project `C:\ue59build\LPScratch`.
- **Headless route:** `UnrealEditor-Cmd.exe <proj> -run=pythonscript -script=<py> -unattended -nopause -nosplash -RenderOffscreen -AllowCommandletRendering`.
  - Without `-AllowCommandletRendering`, the commandlet uses the Null RHI and cannot capture anything.
  - With it, the commandlet uses D3D12 and opens no window.
  - It ran with about 2 GB of VRAM free beside Strata.
- **All 8 tools pass** headless (`tests/tools_test.py`). `run_python` refused `subprocess`, as it should.
- **Live request, end to end:** "Spawn a cube on a floor and look." Four runs, every one finished (`ok: true`):

  | Run | Total | Rounds | Model time per round (s) | Tools |
  |---|---|---|---|---|
  | 1 | 16.2 s | 5 | 4.05 / 3.07 / 1.97 / 1.18 / 5.75 | list → plane → cube → look |
  | 2 | 13.1 s | 6 | 1.8 / 2.27 / 1.69 / 1.28 / 0.79 / 4.85 | plane → cube → sun → sky → look (a second sun; the prompt was fixed afterwards) |
  | 3 | 12.9 s | 4 | 3.96 / 3.74 / 2.03 / 2.89 | list → plane + cube in one round → look |
  | final | **11.75 s** | 4 | 0.45 / 4.14 / 2.10 / 4.93 | list → plane + cube → look |

  - Prompts ran from 1.2k to 2.1k tokens, and the prefix cache hit on every round after the first.
  - Each tool took 0.00–0.02 s, and `look` took 0.11–0.38 s.
  - The model's last round, the one that reads the image, takes 3–6 s.
  - The model described the image correctly, including "too dark" when it was dark.
- **First `look` in a new project takes about 5 minutes (309 s),** because Unreal compiles the shaders once. After that it takes under 0.4 s.
- **Exposure:** the capture's exposure-bias overrides changed nothing. Six biases gave byte-identical images.
  - The dark images came from the engine's default grid material.
  - Fix: basic shapes now spawn with a light-grey material when no colour is given.
  - Mean brightness went from 19 to 118 (out of 255) on the same scene.

### UNVERIFIED (needs the real editor, which can't be opened without a visible window)
- That the tab registers and draws, and that the chips, Enter-to-send and Stop work. `StartupModule` returns early in a
  commandlet, so the Slate code compiled but has never run. `RenderPanelToPng` returns False headless, because Slate isn't up.
- The threaded path used in the real editor: HTTP runs on a Python thread, and tools run through the `MAIN_Q` pumped by `register_slate_post_tick_callback`.
  The headless tests ran the same loop and tool functions inline (`STATE["sync"] = True`).
- That `look` matches the level viewport camera in the editor. Headless runs used the framing camera.

### INFERRED / known limits
- In the editor, the captured image does not use the viewport's eye adaptation, so a dim scene may look darker than it does on screen.
  A v2 could take a high-res screenshot of the real viewport instead.
- UE 5.9 ships its own `ModelContextProtocol` server (off by default) with many Toolsets, and an "Unreal Assistant" that uses
  Epic's cloud. A v2 could route this panel's tools through that server's toolsets, so the same local model gets Epic's tools.
