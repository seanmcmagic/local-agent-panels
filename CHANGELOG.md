# Changelog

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
