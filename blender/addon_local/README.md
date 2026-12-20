# Blender Local MCP Panel (Blender 5.3.x, tested on 5.3.1)

A ComfyUI-MCP-panel-style chat inside Blender, driven by a local model (Strata / llama.cpp on
`http://127.0.0.1:8080/v1`, OpenAI-compatible tool calls). Nothing leaves the PC.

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
