# Agent panels for local models

A chat panel inside **three.js, Blender, Unity and Unreal** that lets a model on your own machine build scenes and
small games while you watch: it reads the scene, writes code, looks at the result and fixes what it sees.
Any model that does tool calling behind an OpenAI-compatible endpoint works (llama.cpp, Strata, LM Studio, vLLM,
Ollama). Nothing leaves your PC unless you switch a panel to a cloud backend, and then it asks first.

The panels follow the design of the agent panel in Artokun's
[comfyui-mcp](https://github.com/artokun/comfyui-mcp) (MIT): a chat column on the left, each tool call a small card,
the app's own viewport on the right.

**v0.1.0, first public release.** Young software, tested on one Windows 11 machine. Read
[docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) before you rely on it.

| Panel | Folder | App | Status |
|---|---|---|---|
| three.js Local Agent Panel | [`threejs/`](threejs) | a local web page, three.js r187 | Works; easiest to try (Node 22+, no build step) |
| Blender Local MCP Panel | [`blender/addon_local/`](blender/addon_local) | Blender 5.3 | Works; 9 tested guides |
| Unity Local MCP Panel | [`unity/`](unity) | Unity 6000.7.1f1 LTS (also 6000.6.8f1) | Works |
| Unreal Local MCP Panel | [`unreal/`](unreal) | Unreal 5.9 (C++ plugin + Python agent) | Works; build the plugin from a short path |
| Shared core | [`shared/agent-core/`](shared/agent-core) | used by all four | context budget, compaction, guards, prompts, lessons |
| Bridge + Chrome | [`bridge/`](bridge), [`browser/`](browser) | Chrome, older Blender/Unity panels | Older (July 2026), runs on Claude Code rather than a local model |

## Why local

A 35B mixture-of-experts model on one 16 GB card built a recognisable "lighthouse island at sunset" in three.js,
Blender and Unity in 30 seconds to 3 minutes (67 s in three.js), and had Unreal's island, lighthouse and dock right in about 2 minutes before it got
stuck on the sunset (MEASURED, see [docs/LOCAL_AGENTS.md](docs/LOCAL_AGENTS.md)). It is not a frontier model:
its scenes are blockier and it makes the same few mistakes (axes, skies, cameras, getting stuck on one stage). The
panels now catch those. What you get is an agent that costs nothing per run, works offline, and can be watched
step by step, which also makes it a good test bed for agent loops.

## Quick start (three.js, about 5 minutes)

1. Start a model server with tool calling. With [llama.cpp](https://github.com/ggml-org/llama.cpp):

   ```sh
   llama-server -m your-model.gguf --port 8080 --jinja -c 65536
   ```

   No GPU free? The repo has a scripted fake model that exercises the whole loop:
   `node threejs/harness/fake-llm.mjs --port 8080`.
2. Start the panel:

   ```sh
   git clone https://github.com/seanmcmagic/local-agent-panels.git
   cd local-agent-panels/threejs
   node server.mjs          # then open http://127.0.0.1:8870/
   ```

3. Type *"Make a small island with a lighthouse at sunset."*

Blender, Unity and Unreal each have an install section in their README. They all default to
`http://127.0.0.1:8080/v1`.

## What's in the box for local agents

- [docs/LOCAL_AGENTS.md](docs/LOCAL_AGENTS.md): which models and settings worked, the lighthouse test across all
  four panels with measured numbers, and what made the model finish.
- [shared/agent-core/LESSONS.md](shared/agent-core/LESSONS.md): ten full fix records (root cause, what was tried,
  predicted, observed) from long local builds, and what helped the model most.
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md): what breaks in each panel, the workaround, the status.
- [docs/PROMPTS.md](docs/PROMPTS.md): prompts for scenes, lighting moods and game blockouts, each marked tested or not.
- Guides (skills) an agent can load on demand:
  - [docs/skills/game-break-tests](docs/skills/game-break-tests/SKILL.md): the bugs that ship in browser games, as tests;
  - [docs/skills/first-minute-onboarding](docs/skills/first-minute-onboarding/SKILL.md): a game that teaches itself;
  - 9 Blender guides in `blender/addon_local/mcp_panel_local/skills/`;
  - three.js guides, CloudAI-X three.js skills (MIT) and 15 game-dev guides (Apache-2.0) in `threejs/skills/`.
- [BENCHMARKS.md](BENCHMARKS.md): local model speeds on a 16 GB card + 64 GB RAM, and what silently cuts them.

## How it works

Each panel runs the agent loop itself against `/v1/chat/completions` with tools, and the tools run inside the app
(three.js in the page, `bpy` in Blender, C# in the Unity Editor, Python in Unreal). Every panel shares
`shared/agent-core/`: a context budget with compaction at 75%, a progress note with stages, recovery from a reply cut
off at the output limit, a stop after repeated identical errors, and a stop when one stage stalls. The panels don't
talk to each other.

Blender, Unity and Unreal can also use **Claude** through your own Claude Code login (no API key). That sends your
scene to Anthropic, so the panels show a consent card first.

## Credits

- [Artokun](https://github.com/artokun) for [comfyui-mcp](https://github.com/artokun/comfyui-mcp), whose agent panel
  these follow, and with whom the ComfyUI panel is co-built.
- [three.js](https://threejs.org) r187 by mrdoob and contributors (MIT), vendored with its docs.
- [PrimeIcons](https://github.com/primefaces/primeicons) (MIT), the icon font shared with the ComfyUI panel.
- [CloudAI-X three.js skills](threejs/skills/cloudai-x/README.md) (MIT) and
  [awesome-gamedev-agent-skills](threejs/skills/gamedev/README.md) (Apache-2.0, see its NOTICE).
- Qwen, ISTA-DASLab and SC117 for the models and quants in the demos (links in docs/LOCAL_AGENTS.md).
- Built by Sean McMagic with Claude (Anthropic) in Claude Code.

## Contributing

Issues and PRs welcome, especially runs on other cards and models. Two conventions:

- **If a tool can return an empty result, it must say why.** An empty list that looks like a real one gets believed.
- **Write down what broke, not what you hope works.** Known issues and fix records are the point of this repo.
  Mark numbers MEASURED or INFERRED, and say which machine.

MIT, see [LICENSE](LICENSE). Bundled third-party files keep their own licences.
