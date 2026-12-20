# Blender Local MCP Panel (Blender 5.3.x, tested on 5.3.1)

A ComfyUI-MCP-panel-style chat inside Blender, driven by a local model (Strata / llama.cpp on
`http://127.0.0.1:8080/v1`, OpenAI-compatible tool calls). Nothing leaves the PC.

**First run:** with no model answering, the panel looks for LM Studio (port 1234), Ollama (11434) and llama.cpp
(8080) and switches to the first that lists a model. If none does, the chat column shows **Connect a model** (what
to install, a model for your graphics card, **Check again**) and **Try it without a model**, a scripted demo that
runs the real loop and tools with no AI behind it. Same flow and words as the three.js panel
(`shared/agent-core/first_run.py`, `providers.json`, `demo-scripts.json`). Beginner walkthrough with a video:
[docs/FIRST_RUN.md](../../docs/FIRST_RUN.md). Tests: `tools/firstrun_test.py` (offline, 24 checks) and
`tools/firstrun_record.py` (records the walkthrough with no window). `MCP_DETECT` (comma-separated `/v1` URLs)
replaces the search list, for tests.

**Install:** double-click `install_to_blender53.cmd`, which copies `mcp_panel_local/` into Blender 5.3's add-ons
folder and removes the old single-file version. Then restart Blender.

**Where it is:** a full-height chat column on the left of the window, from under the top bar to the status bar, like
the ComfyUI MCP panel. It opens by itself once per workspace and file. If you close it, use View > MCP Chat (or
Window > MCP Chat) to bring it back. Drag its edge to resize it.

**How it works:** Blender won't let an add-on make its own editor type, and its widgets can't take custom colours. So
the column is a Text Editor area with its header hidden, and the add-on draws everything in it with `gpu` + `blf`, in
the shared look (`panel-look-spec_2026-12-18.md`):
- a blue-tinted bubble for your message, tool steps as cards, and the reply as plain text;
- a scrolling message list (mouse wheel), with the composer pinned to the bottom;
- in the composer: the context ring, the model chip (opens settings), Scene / Look / Log, and Send, which becomes a red Stop.

The message box is that editor's text, so typing, paste, undo and arrow keys are Blender's own. **Enter** sends and
**Shift+Enter** adds a line. As everywhere in Blender, keys go to the area under the mouse. Clicking a reply copies it.

Icons are PrimeIcons (MIT, the same font as the ComfyUI panel), rendered to PNGs by `tools/render_icons.py`.
Blender's UI can't take custom colours, so everything except the icons uses the user's theme.

**Test:** `tools/shot_test.py` runs Blender windowed with factory settings, sends one prompt to the local model, and
saves screenshots plus `report.json`. The usage line is in the file's docstring.

## Environment mode (whole places, real assets)

Ask for a place ("a forest clearing with a campfire at dusk", "a forest level for my game") and the chat picks
**Environment** mode. The model works in stages: ground and terrain, sky (an HDRI) and a Sun, a ground texture, the
hero props, then scatter. The viewport follows the build (it frames the whole scene after each step and shows image
textures in Solid shading), and each scatter fills in over about a second and a half (a quarter, half, three
quarters, all), so you can watch the place grow. When the
model says it is done, the panel does the rest itself:
- it **frames the scene camera** (inside a clearing looking across it, otherwise a three-quarter view of the main
  objects), because models skip camera work;
- it checks the triangle budget (300k, scattered copies counted one by one), the ground, the sky and light, and props
  floating above or buried in the ground;
- it exports a GLB of what is visible (scatter included) and imports it back to compare.
Problems go back to the model up to twice.

Three tools make this work for a local model:
- **assets**: search and bring in [Poly Haven](https://polyhaven.com) assets (CC0): HDRI skies, ground textures
  tiled at their real size, and scanned models at real size, standing on the ground. It also finds your own GLBs in
  the game asset folder. Downloads are cached in `Documents/Blender Assets/Poly Haven` (setting: Downloaded
  assets). The chat card names Poly Haven for every asset it brings in, and each one adds a credit line to the
  "Asset credits" text in the .blend. Requests carry the panel's own User-Agent, as Poly Haven's API terms ask.
  Offline, the tool says so in one sentence and the model builds from primitives.
- **scatter**: Geometry Nodes scattering built by the panel. Poisson-disk spacing (no overlaps), random turn and
  size, flat ground only, a clear circle (a clearing) and clearance around named objects, and the count cut until it
  fits a triangle budget. Copies stay instances.
- **frame_camera**: the same camera framing, on request.

Guides: `build-an-environment`, `scatter-with-geometry-nodes`, `terrain`.
Scanned Poly Haven trees are 1-17 million polygons, far too heavy for a game, so the guides build low-poly trees
for scatter; scanned rocks are decimated to 2,000 triangles a piece when loaded as scatter sources.

Not yet covered: the Claude backend gets the three tools, but the end check and camera framing run only in the
local-model loop. Each scattered copy exports as its own GLB node (140 for the first live run), so a big grass
scatter means many draw calls in three.js; `export_gpu_instances` was not tried. While building, the viewport frames
the whole ground (it switches to the props only above 300 m), so small props look tiny there.
The second live run (2026-12-20) showed three more gaps for v0.2.1: the end check does not notice the startup
cube left in the scene, nor a scatter source left visible (one tree stood in the middle of the clearing, on the
campfire), and the camera framing counts both as main objects.

**Test:** `tools/env_test.py` (headless, no GPU; needs internet the first time for about 7 MB of Poly Haven files)
builds a small clearing with the tools, then runs the end check and renders the panel's camera.
