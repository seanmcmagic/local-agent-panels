# Milk Cap Slam

**Tier:** medium · **Kind:** game  
**Inspired by** Moss AI Studio lab (mossaistudio.com/lab), copy-ready prompt (https://mossaistudio.com/lab/#demos). Only the idea is used; the wording below is new.  
**Exercises:** canvas-drawn textures, simple rigid-body flips, mouse-flick throwing, turn-based state machine, Web Audio.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Milk Cap Slam**, a two-player, same-screen milk-cap flipping game on a school desk, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-textures`, `/threejs-interaction`, `/threejs-animation`, `/make-a-game`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Desk.** A classroom desk top with pencil marks, a ruler, and a chalkboard blurred in the background.
2. **Caps.** A set of thin cardboard caps, each with an original cartoon design drawn in code on the front and a plain back.
3. **The stack.** The caps stacked face down in the middle of the desk.
4. **The throw.** The player flicks the mouse downward over the stack; the flick speed sets the force and the sideways motion sets where the heavy disc hits.
5. **Flips.** The stack bursts and the caps tumble and land; caps that end face up are won by that player and slide to their side.
6. **Turns and score.** Players take turns, the leftover caps restack, and the game ends when none are left, with a winner banner.
7. **Sound.** A thud on impact and light card clicks as caps land.

**Finish:**
1. Press play with `game({ action: "play" })`, play a full round, `look` mid-game and check `read_console`.
2. Fix what you found, then play again to confirm the fix.
3. Export with `game({ action: "export", title: "Milk Cap Slam" })` so it runs on its own.

Every cap design is original; no brand names or known characters. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
