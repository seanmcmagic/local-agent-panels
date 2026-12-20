# Popular MCP servers per app, and a small tool set for local models (2026-12-19)

Read-only research by a Claude Opus 5.5 subagent. Stars, push dates and licences come from the
GitHub API on 2026-12-19. Each tool count is tagged by source: `[src]` read from the code,
`[live]` from a connected server, `[docs]` or `[README]` from the vendor's text, or `UNVERIFIED`.
None of these servers has been measured with a local model on this machine yet.

## Main findings

1. **Neither the vendor nor the star count decides it.** What decides it is how the tools are
   presented to the model. The best servers hide a large catalogue behind a few meta-tools:
   - Epic's Tool Search: 4 meta-tools.
   - ChiR24/Unreal_mcp: 1 gateway tool, which can also output a GBNF grammar for llama.cpp.
   - artokun/comfyui-mcp: a 3-tool compact mode.
   - IvanMurzak/Unity-MCP: 3 RQL query tools.
2. **Evidence that small models choke on many tools:**
   - IvanMurzak's benchmark (on DeepSeek Flash, not a local model): RQL cut prompt tokens per task
     from 138k to 26k and errors from 0.5 to 0.2 per task, with the same 59/60 tasks solved.
   - An Unreal forum post: local 27B–35B models loop or stall once the catalogue is large.
   - The RAG-MCP paper (arXiv 2510.00229): picking tools by retrieval raised tool-selection
     accuracy from 13.6% to 43.1%.
3. **Where official servers win:**
   - Roblox: Studio's built-in server has 33 tools and a screenshot tool.
   - Blender: Blender Lab's server is local only and has docs search, but it is GPL.
   - Unity's official route is now the free Unity CLI: `unity mcp configure claude`, local only (localhost), Unity 6.0 LTS
     or later to drive a running Editor, and no Unity AI subscription needed. Unity deprecated the MCP server inside
     `com.unity.ai.assistant` ([docs](https://docs.unity.com/en-us/unity-cli/replace-mcp-server-unity-cli), read
     2026-12-19). Not installed or tested here.
   - Comfy-Org's official server is AGPL.
   - Godot has no official server.

## Licences (for copying code into these MIT panels)

| Licence | Repos | What it means |
|---|---|---|
| AGPL | Comfy-Org/comfy-mcp, comfyui_LLM_party | Do not copy |
| GPL-3.0 | ahujasid/mcp-for-blender, Blender Lab MCP | Run them, but don't copy their code here |
| None | chongdashu/unreal-mcp, flopperam/unreal-engine-mcp | All rights reserved |
| MIT or Apache | CoplayDev, IvanMurzak, CoderGamester, ChiR24, artokun, hi-godot, Coding-Solo, boshyxd, the Roblox repos, joenorton, Pixelle | Safe to copy from |

## Top servers per app

| App | Best third-party | Official | Pick for small models |
|---|---|---|---|
| Blender | ahujasid (40k stars, 13 tools; 5 are paid cloud tools) | Blender Lab (about 20 tools, 3 screenshot tools, docs search) | Blender Lab's design, but write our own code (both are GPL) |
| Unity | CoplayDev (16.8k stars, 50 tools, 25 on by default); IvanMurzak (4.9k stars, RQL) | Unity CLI `unity mcp` (free, local; replaces the deprecated AI Assistant server) | IvanMurzak's RQL |
| Unreal | ChiR24 (1 gateway tool, 750+ actions, GBNF, MIT) | Epic plugin, UE 5.8+, Experimental, HTTP or SSE only | ChiR24's gateway |
| ComfyUI | artokun (38 tools plus panel tools, compact mode) | Comfy-Org (44 tools, AGPL) | artokun's compact mode |
| Godot | hi-godot (47 tools, 210 operations, MIT) | none | hi-godot, trimmed |
| Roblox | boshyxd (about 64 tools) | Studio built-in (33 tools) | the official server, trimmed |

## The eight slots every good small-model set fills

1. **State:** scene info or an overview.
2. **Find and inspect:** look up an object or actor.
3. **Mutate:** create or set objects, nodes or properties.
4. **Escape hatch:** run Python, C#, Luau or JS.
5. **Screenshot:** the viewport, or a capture of the game.
6. **Logs:** the console or the error log.
7. **Play or run:** play mode, run the project, render a preview.
8. **Docs search:** small models misremember APIs (`bpy`, Unity, UE Python).

Drop these from local-model sets:
- paid cloud generators;
- UI navigation tools;
- installs and package management;
- training and RunPod tools;
- one-tool-per-action catalogues.

## Recommended sets (6–8 tools each)

- **Blender:** `scene_info`, `inspect_object`, `run_python`, `look`, `search_docs`,
  `assets` (Poly Haven only), `render_preview`.
- **Unity:** `query`, `mutate`, `schema`, `run_csharp`, `screenshot`, `console`, `script`,
  `play`.
- **Unreal:** `find_actors`, `inspect`, `spawn_or_set`, `run_python`, `screenshot`, `logs`,
  `pie`, `save_level`. Or ChiR24's gateway with GBNF as is.
- **ComfyUI:** `generate`, `run_workflow`, `job`, `view_output`, `models`, `upload`, `vram`.
- **Godot:** `editor_state`, `scene_get_hierarchy`, `node_find`, `node_edit`, `script_edit`,
  `editor_screenshot`, `logs_read`, `project_run`.
- **Roblox:** `search_game_tree`, `inspect_instance`, `execute_luau`, `script_read`/`multi_edit`,
  `script_grep`, `screen_capture`, `get_console_output`, `start_stop_play`.

## How our panels compare (2026-12-19)

| Panel | Our tools | What the survey says is missing |
|---|---|---|
| Blender | `get_scene`, `run_python`, `look`, `read_log` (4) | inspect, docs search, assets, render preview |
| Unity | 7 tools | query/schema, scripts, play |
| Unreal | 8 tools | inspect, play-in-editor (PIE), save level |

None of the panels has docs search. That is the biggest gap the survey names for small models.
