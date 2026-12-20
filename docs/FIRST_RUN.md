# Your first run: connect a model

Every panel here needs a **model running on your own PC**. The panel is the chat and the hands; the model is the
brain. This page is what you download, what you will see, and the exact steps, for someone who has never run a
local model before. Plan on about 15 minutes, most of it waiting for a download.

## What happens when you open a panel

All the panels do the same three things, with the same words:

1. **It looks for a model.** It tries **LM Studio** (port 1234), then **Ollama** (port 11434), then a **llama.cpp**
   server (port 8080). If one of them is running with a model loaded, the panel connects to it by itself and says
   *"Connected to LM Studio (your model)"*. You can start typing.
2. **If none answers, you get a "Connect a model" screen.** It says what to install, which model suits your
   graphics card, and how to start it, with a **Check again** button for when you're done.
3. **"Try it without a model"** runs a short scripted demo so you can see what a build looks like before you
   download anything. It is clearly marked *Demo (scripted, no AI)*: the steps are written in advance, not by an AI,
   and it builds the same table and mug whatever you type. Press **New chat** to get back to the setup steps.

| three.js panel | Blender panel | Unity panel |
|---|---|---|
| [![three.js first run](first-run/threejs_setup.jpg)](first-run/threejs_firstrun.mp4) | [![Blender first run](first-run/blender_setup.jpg)](first-run/blender_firstrun.mp4) | [![Unity first run](first-run/unity_setup.jpg)](first-run/unity_firstrun.mp4) |
| [Watch the walkthrough (25 s)](first-run/threejs_firstrun.mp4) | [Watch the walkthrough (36 s)](first-run/blender_firstrun.mp4) | [Watch the walkthrough (28 s)](first-run/unity_firstrun.mp4) |

All three videos are real speed and start from a fresh install with nothing running: the setup screen, the scripted
demo, New chat, then a server starts and **Check again** connects. How they were made is
[at the bottom](#how-the-videos-were-made).

## The three steps

### 1. Install LM Studio (or Ollama)

- **[LM Studio](https://lmstudio.ai/download)** (free) is the easier one: a normal app where you search for a model,
  click download and switch its server on. Recommended if you've never done this.
- **[Ollama](https://ollama.com/download)** (free, open source) works too. It runs quietly in the background and you
  download models with one command.
- Already run **llama.cpp**, vLLM or another OpenAI-compatible server? Put it on port 8080, or add its address in
  the panel's model settings.

### 2. Download a model that can call tools

The panel's model has to use *tools* (add an object, run code, look at the viewport), so pick one marked for tool
use. The setup screen reads your graphics card's memory (NVIDIA cards) and highlights the row for it:

| Graphics card memory | Model | In LM Studio, search | In Ollama, run | Tested here? |
|---|---|---|---|---|
| 6 to 8 GB | Qwen3.5 9B (on 6 GB: Qwen3.5 4B) | `Qwen3.5`, pick 9B | `ollama pull qwen3.5:9b` (6.6 to 7.6 GB) | Not tested yet |
| 10 to 12 GB | Gemma 4 12B | `Gemma 4`, pick 12B | `ollama pull gemma4:12b` (7.7 to 8.0 GB) | Not tested yet |
| 16 GB | Qwen3.8 27B, 3-bit | `Qwen3.8`, pick 27B, then an **IQ3_XXS** file | no download this small: use `gemma4:12b` | This model, as an IQ3_XXS file, measured on our test PC with llama.cpp |
| 24 GB or more | Qwen3.8 27B | `Qwen3.8`, pick 27B | `ollama pull qwen3.8:27b` (18 to 19 GB) | Not measured at this size: a smaller 3-bit file of the same model was measured on our 16 GB test PC |

Download sizes are what Ollama's tag pages listed on 2026-12-20.

**What "tested" means, honestly.** The panels were built and measured on one PC: an RTX 5080 (16 GB), 64 GB of RAM,
Windows 11. On it, a 3-bit (IQ3_XXS) Qwen3.8 27B ran through llama.cpp at about 73 tokens a second with a 64K
context, using 15.2 GB of the card at 96K (numbers in [BENCHMARKS.md](../BENCHMARKS.md)). **Nothing on this page has
been run through LM Studio or Ollama yet**, and the two smaller rows have not been tried at all. They are reasonable picks from each app's tool-use list (checked on
2026-12-20), not promises. Smaller models make more mistakes on long builds.

The demo at the top of the README used a variant of **Qwen 4 35B-A3B** on a llama.cpp-based server (Strata). It is
a mixture-of-experts model, so it can run with part of it in system RAM. Sizes as listed on 2026-12-20: LM Studio's
`qwen/qwen4-35b-a3b` is a 21.5 GB download and its page asks for at least 22 GB of system memory; Ollama's
`qwen4:35b-a3b` is 37 GB; Unsloth's guide suggests its 3-bit `UD-Q3_K_XL` file for 16 GB cards. Qwen itself publishes
no GGUF file. We have not run it through LM Studio or Ollama, so the panel lists it as a note on the 16 GB card, not
as the pick.

### 3. Start the server, with enough context

- **LM Studio:** load the model and raise its context length to **32768 or more** in its load settings. Then open the
  **Developer** tab and switch on **Start server** (it listens on port 1234). From a terminal you can also run
  `lms server start --port 1234`.
- **Ollama:** its server is already running after install (port 11434). **Raise the context**: Ollama starts models
  with only 4K of context on cards under 24 GB, which is far too small, and the panel's instructions get cut off
  without any error. Move **Context length** to 32K or more in Ollama's settings, or start it with
  `OLLAMA_CONTEXT_LENGTH=32768`.
- Then press **Check again** in the panel. The status pill at the top turns green and says *connected*.

## Per panel

| Panel | How to open it | Where the setup screen shows |
|---|---|---|
| **three.js** (browser) | `cd threejs`, `node server.mjs`, open `http://127.0.0.1:8870/` | in the chat column on the left |
| **three.js** (Windows app) | install `threejs-local-agent-panel-*-setup.exe`, open it from the Start menu | the same, in the app's window |
| **Blender 5.3** | double-click `blender/addon_local/install_to_blender53.cmd`, restart Blender | the chat column on the left of Blender's window |
| **Unity** | copy `unity/Assets/ClaudePanel` into your project, then **Window → Unity Local MCP Panel** | inside the panel window |
| **Unreal 5.9** | see [unreal/README.md](../unreal/README.md) | coming next: for now, start LM Studio (port 1234) and type `http://127.0.0.1:1234/v1` as the server in the panel's settings |

In Blender, the links on the setup screen open in your browser. The panel never starts or downloads a model for
you: it only looks for one that is running.

## If it still says offline

- **Is a model loaded?** LM Studio's server can be on with no model loaded; the panel then sees nothing to use.
- **Is it on the usual port?** LM Studio 1234, Ollama 11434, llama.cpp 8080. Another port works if you add its
  address in the model settings (any OpenAI-compatible `/v1` address on this PC).
- **The model answers but builds nothing, or stops mid-way?** Usually the context is too small (see step 3), or the
  model doesn't do tool calls. Try the row's model for your card.
- **Out of memory, or very slow?** Close other programs that use the graphics card (games, video tools, other models).
  One model at a time per card.

## For your own servers

If you run several servers of your own, list them in `shared/agent-core/providers.local.json` (same shape as
`providers.json`'s `presets`). They are tried first and shown first in the model picker. Files ending in
`.local.json` are never committed and never shipped.

## How the videos were made

- **three.js:** `node threejs/harness/firstrun.mjs --record`. Headless Chrome with a fresh profile and the panel's
  server list pointed at port 1234 only, so the page is in a new user's state. It also checks 15 things along the
  way (the setup screen, the demo, the saved settings) and fails if any is wrong.
- **Blender:** `blender -b --factory-startup --python blender/addon_local/tools/firstrun_record.py -- <folder>`.
  Blender runs in the background with no window. The chat column is the panel's own drawing code painting into an
  off-screen image, so those are its real pixels. The right half is **not** Blender's viewport (that needs a
  window): it is Blender's Workbench render of the same scene from a camera, redone after every step, and the
  demo's "look" step uses that render too. `tools/firstrun_test.py` checks the same flow without recording.
- **Unity:** `Unity.exe -batchmode -projectPath <project> -executeMethod ClaudePanel.FirstRunRecord.Run`. No
  window. The chat column is the panel's real UI tree drawn into an off-screen image (a runtime UI panel), with
  two differences from the docked window: the font is Windows' Segoe UI instead of the Editor's, and the scrollbar
  is hidden. The right half is **not** the Scene view (that needs a window): it is the demo camera's render of the
  same scene. `ClaudePanel.FirstRunSmoke.Run` checks the same flow (15 checks) without recording.
- In all three, the server that "starts" near the end is a **stand-in**: the same scripted demo model, answering on
  LM Studio's port under the name `stand-in-model` / `standin`. That's why it says *Connected to LM Studio
  (stand-in-model)*. With the real LM Studio you'll see your model's name.
