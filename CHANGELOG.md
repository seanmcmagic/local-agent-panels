# Changelog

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
