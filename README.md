# Agent panels for local models

A chat panel inside **three.js, Blender, Unity and Unreal** that lets a model on your own machine build scenes and
small games while you watch: it reads the scene, writes code, looks at the result and fixes what it sees.
Any model that does tool calling behind an OpenAI-compatible endpoint works (llama.cpp, Strata, LM Studio, vLLM,
Ollama). Your chats and scenes stay on your PC unless you switch a panel to a cloud backend, and then it asks first. When you or
the model look for free models or sounds in the three.js panel, the search words go to those sites
(`THREEJS_PANEL_ASSETS_ONLINE=off` turns that off).

The panels follow the design of the agent panel in Artokun's
[comfyui-mcp](https://github.com/artokun/comfyui-mcp) (MIT): a chat column on the left, each tool call a small card,
the app's own viewport on the right.

**v0.5.1.** v0.1.0 was the first public release and v0.1.1 added a [Windows desktop app](#desktop-app-windows) for
the three.js panel. v0.2.0 adds a first-run setup in every panel, Critique, Share this build and new tools in all four
panels. v0.2.1 is a three.js panel release: a Plan card, checks that catch floating, sunk, wrong-sized and flickering
objects, ready-made building blocks, a layout map and saved chats. v0.2.2 moves the three.js panel to three.js r188
and adds an asset library (models, characters, animation, sounds), ready-made sounds and particles, optional props
with Sculta and an experimental WebGPU renderer.
v0.3.0 adds ready-made magic effects, finished-game helpers, better gamepad support, a 3D print mode, optional Android
apps, and pictures in the message box of all four panels.
v0.4.0 is a three.js panel release: a real sky with day, night and weather, an Assets tab with about 18,500 free models plus Sketchfab and
itch.io live, a button that shares a model with your agent, questions before a big build, and people who live in the scene.
v0.5.0 is a three.js panel release: realistic people from a few words, made on your own PC. v0.5.1 asks once more before mature mode covers the whole panel
([CHANGELOG.md](CHANGELOG.md)). Young software, tested on one Windows 11 machine. Read
[docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) before you rely on it.

| Panel | Folder | App | Status |
|---|---|---|---|
| three.js Local Agent Panel | [`threejs/`](threejs) | a local web page, three.js r188 | Works; easiest to try (Node 22+, no build step) |
| three.js desktop app | [`threejs-desktop/`](threejs-desktop) | Windows app (Electron), same panel | New in 0.1.1; installer or portable exe, unsigned |
| Blender Local MCP Panel | [`blender/addon_local/`](blender/addon_local) | Blender 5.3 | Works; 9 tested guides |
| Unity Local MCP Panel | [`unity/`](unity) | Unity 6000.7.1f1 LTS (also 6000.6.8f1) | Works |
| Unreal Local MCP Panel | [`unreal/`](unreal) | Unreal 5.9 (C++ plugin + Python agent) | Works; build the plugin from a short path |
| Shared core | [`shared/agent-core/`](shared/agent-core) | used by all four | context budget, compaction, guards, prompts, lessons |
| Bridge + Chrome | [`bridge/`](bridge), [`browser/`](browser) | Chrome, older Blender/Unity panels | Older (July 2026), runs on Claude Code rather than a local model |

## Demo

[![A local model builds a lighthouse island at sunset in the three.js panel](threejs/shots/release-demos/lighthouse_qwen4_realtime.gif)](threejs/shots/release-demos/lighthouse_qwen4_realtime.mp4)

*Real time, not sped up. One sentence, "Make a small island with a lighthouse at sunset.", built live in the
three.js panel by Qwen4-35B-A3B on one RTX 5080 (16 GB): 12 tool rounds, 22 tool calls, no errors, 27 s from
pressing send to done. The clip adds a few seconds of typing at the start and a slow orbit at the end. Click it for
the mp4.*

![A small wizard calls down lightning in a dark arena, played inside the three.js panel](threejs/shots/release-demos/wizard_lightning.jpg)

*A wizard arena written by the same kind of local model (Qwen4-35B-A3B) in the three.js panel. The game, the wizard and
the arena are the model's own code; the lightning is one of the ready-made effects from
[00GameDevs](threejs/vendor/vfx00/NOTICE.md) (MIT) that v0.3.0 includes.*

## Why local

A 35B mixture-of-experts model on one 16 GB card built a recognisable "lighthouse island at sunset" in three.js,
Blender and Unity in 27 seconds to 3 minutes (27 s in three.js, the clip above), and had Unreal's island, lighthouse and dock right in about 2 minutes before it got
stuck on the sunset (MEASURED, see [docs/LOCAL_AGENTS.md](docs/LOCAL_AGENTS.md)). It is not a frontier model:
its scenes are blockier and it makes the same few mistakes (axes, skies, cameras, getting stuck on one stage). The
panels now catch those. What you get is an agent that costs nothing per run, works offline, and can be watched
step by step, which also makes it a good test bed for agent loops.

## Never run a local model before?

Start with **[docs/FIRST_RUN.md](docs/FIRST_RUN.md)**: what to download (LM Studio or Ollama, and a model sized to
your graphics card), what you will see, and a short video of each panel's first run. Every panel looks for
LM Studio, Ollama and llama.cpp by itself when it opens, shows a "Connect a model" screen when none answers, and has
a **Try it without a model** demo so the first minute always works.

Models can also review each other's builds: see **[docs/CRITIQUE.md](docs/CRITIQUE.md)** (a friendly critique, and lessons
that count as proven only after a rerun).

[![The three.js panel's first run: no model, the Connect a model screen, the scripted demo, then Check again connects](docs/first-run/threejs_setup.jpg)](docs/first-run/threejs_firstrun.mp4)

## Quick start (three.js, about 5 minutes)

1. Start a model server with tool calling: LM Studio or Ollama ([docs/FIRST_RUN.md](docs/FIRST_RUN.md) has the
   steps), or [llama.cpp](https://github.com/ggml-org/llama.cpp):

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

   No model yet? The panel shows how to get one, and **Try it without a model** runs a scripted demo.

Blender, Unity and Unreal each have an install section in their README. The three.js, Blender and Unity panels
look for LM Studio (port 1234), Ollama (11434) and llama.cpp (8080) on their own; Unreal defaults to
`http://127.0.0.1:8080/v1` and gets the same first-run screen.

## Desktop app (Windows)

Rather have an app than a browser tab? [`threejs-desktop/`](threejs-desktop) is the same three.js panel in its own
window, with its server built in, so you don't need Node installed.

1. From the [Releases page](https://github.com/seanmcmagic/local-agent-panels/releases), download
   `threejs-local-agent-panel-0.5.1-setup.exe` (an installer, recommended) or
   `threejs-local-agent-panel-0.5.1-portable.exe` (a single file you don't install; it unpacks itself on every
   launch, so it takes about 20 seconds to open).
2. **The exes are not code-signed, so Windows SmartScreen will warn you** ("Windows protected your PC"). Click
   **More info**, then **Run anyway**. The release notes list each file's SHA-256 if you want to check your download.
3. Start a model server as in step 1 above. The app finds LM Studio, Ollama or llama.cpp by itself; anything else, pick from the panel's model chip.

The app keeps exports and models in `Documents\three.js Local Agent Panel\`. It uses port 8870, or the first
free port from 8871 to 8879. Run it once at a time; opening it again brings the open window to the front.

To build it yourself (Node 22.12+): `cd threejs-desktop`, `npm install`, `npm run dist`. See
[threejs-desktop/README.md](threejs-desktop/README.md).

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
- [three.js](https://threejs.org) r188 by mrdoob and contributors (MIT), vendored with its docs.
- [PrimeIcons](https://github.com/primefaces/primeicons) (MIT), the icon font shared with the ComfyUI panel.
- [Electron](https://www.electronjs.org/) (MIT, with Chromium's licences in `LICENSES.chromium.html`) and
  [electron-builder](https://www.electron.build/) (MIT), for the desktop app.
- [CCORE Three.js 3D Scenes](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes) (MIT, Copyright (c) 2026 CCORE):
  the three.js panel's Test prompts, converted with small thumbnails in `threejs/datasets/ccore/`.
- [CloudAI-X three.js skills](threejs/skills/cloudai-x/README.md) (MIT) and
  [awesome-gamedev-agent-skills](threejs/skills/gamedev/README.md) (Apache-2.0, see its NOTICE).
- Qwen, ISTA-DASLab and SC117 for the models and quants in the demos (links in docs/LOCAL_AGENTS.md).
- Built by Sean McMagic with Claude (Anthropic) in Claude Code.
- Full third-party notices: [NOTICE](NOTICE).

## Contributing

Issues and PRs welcome, especially runs on other cards and models. Built something? Press **Share this build**
and send it to the [gallery](gallery/README.md) ([how](CONTRIBUTING.md#submitting-a-build-to-the-gallery)).
Two conventions:

- **If a tool can return an empty result, it must say why.** An empty list that looks like a real one gets believed.
- **Write down what broke, not what you hope works.** Known issues and fix records are the point of this repo.
  Mark numbers MEASURED or INFERRED, and say which machine.

MIT, see [LICENSE](LICENSE). Bundled third-party files keep their own licences.
