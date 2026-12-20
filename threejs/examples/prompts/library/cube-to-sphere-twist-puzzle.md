# Cube-to-Sphere Twist Puzzle

**Tier:** hard · **Kind:** game  
**Inspired by** @Inmerson on X, via madewiththreejs.com (https://x.com/Inmerson/status/2118971636636405889). Only the idea is used; the wording below is new.  
**Exercises:** vertex morphing (cube to sphere), layer rotation with a pivot object, raycast drag input, move history, hint display.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Cube-to-Sphere Twist Puzzle**, a colour twisting puzzle that can be smoothed from a cube into a ball and still be played, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-interaction`, `/threejs-animation`, `/make-a-game`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Studio.** A calm studio backdrop, a soft key light and an orbit camera.
2. **The puzzle.** A 3x3x3 block of small pieces with a colour on every outward face, built only from the pieces you can see.
3. **Turning layers.** Drag across a face to turn that layer a quarter turn, animated smoothly, then snap every piece to the grid.
4. **Shuffle and history.** A shuffle button, a history of every move, and an undo key.
5. **Rounding.** A slider that rounds the pieces from a sharp cube into a smooth ball, with turning still working at any setting.
6. **Hints.** A hint key that highlights the next move to undo the shuffle with a glowing arrow on the right layer.
7. **Win.** A check for a solved puzzle, a short spin and sparkle when it is solved, and a time and move count.

**Finish:**
1. Press play with `game({ action: "play" })`, play a full round, `look` mid-game and check `read_console`.
2. Fix what you found, then play again to confirm the fix.
3. Export with `game({ action: "export", title: "Cube-to-Sphere Twist Puzzle" })` so it runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
