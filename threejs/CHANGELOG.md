# Changelog

## 0.1.1 (2026-12-19)

- Display name is now **three.js Local Agent Panel** (page title, header, README). Folder and file names are unchanged.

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
