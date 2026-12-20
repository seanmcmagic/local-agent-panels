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
