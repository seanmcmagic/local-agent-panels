# Credits for the Unity panel's guides and checks

No text or code was copied from these projects. Ideas were rewritten in our own words, and the code
examples in `Assets/ClaudePanel/Guides/` were written for this panel and tested by `GuideChecks` on Unity 6000.7.1f1.

| Idea | Used in | Source | Licence |
|---|---|---|---|
| Detect the render pipeline before naming a shader; URP colour is `_BaseColor`, not `_Color` | `materials.md` | [CoplayDev/unity-mcp](https://github.com/CoplayDev/unity-mcp), `unity-mcp-skill/references/tools-reference.md` | MIT |
| Ship how-to guides the model reads before acting | the `guide` tool | CoplayDev/unity-mcp SKILL.md and references; the Blender panel's `skills/` in this repo | MIT |
| `activeInputHandler` 0/1/2 and checking which input backend is on before writing input code | `player-controls.md` | [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills), `skills/unity/unity-input-system` | Apache-2.0 |
| A magenta surface is a missing shader, not a lighting fault; set the sky in one place; fix a dark scene with the key light, not ambient | `materials.md`, `lighting-and-sky.md` | [Unity-Technologies/skills](https://github.com/Unity-Technologies/skills), `light-scene` | Unity Companion License (ideas only; no text reused) |
| Hold off domain reloads while the agent works; wait for compiles instead of failing | `PendingAttach.cs`, `LocalAgent.cs` | CoplayDev/unity-mcp (wait for `is_compiling`), Unity CLI (`--wait` across reloads) | MIT / Unity docs |
| Keep an unfocused editor ticking while an agent works | `LocalAgent.cs` (keep-ticking) | Unity CLI `editor set_auto_tick` and its `unity-pipeline` skill | Unity docs (idea only) |
| URP post-processing needs a Volume, `.Override()` and camera post on; bloom only shows above the threshold | `post-processing.md` | Unity-Technologies/skills (`urp` post-processing notes), CoplayDev/unity-mcp | Unity Companion License (ideas only) / MIT |
| Controls check: press each action like a player, judge direction on screen, look both ways so drift cancels | `LocalAgent.Play.cs` | this repo's three.js panel (`threejs/js/controls-check.js`) | MIT (same repo) |
| Look check with a two-look rule; GPU lock note | `LocalAgent.Checks.cs` | this repo's Blender panel (`agent.py look_check`) and `shared/agent-core/first-run.mjs` | MIT (same repo) |
| Poly Haven assets through the public API, own User-Agent, 12 h cache, credit lines | `PolyHaven.cs` | the Blender panel's `assets.py` (branch blender-environments); Poly Haven API terms | MIT (same repo); assets CC0 |
| Cinemachine 3 component names (OrbitalFollow, RotationComposer, Follow) | `Rigs~/RigCamera.cs` | Unity Cinemachine 6.7.0 package source (read, not copied) | Unity Companion License (API use only) |
