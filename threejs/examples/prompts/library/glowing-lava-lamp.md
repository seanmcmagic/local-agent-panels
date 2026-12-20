# Glowing Lava Lamp

**Tier:** beginner · **Kind:** shader/WebGPU piece  
**Inspired by** @SimonasLTU1 on X, via madewiththreejs.com (https://x.com/SimonasLTU1/status/2108159697782239511). Only the idea is used; the wording below is new.  
**Exercises:** lathe geometry, transmission glass, emissive TSL noise material, point light, bloom.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Glowing Lava Lamp**, a retro lava lamp with slow orange wax blobs rising and sinking inside it, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-materials`, `/threejs-shaders`, `/threejs-postprocessing`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Room.** A dark side table against a dim wall, one warm low key light, and a camera framed on the table top.
2. **Lamp body.** A metal base and cap shaped with lathe geometry, and a tapered glass bottle between them.
3. **The liquid.** Tinted liquid inside the glass, slightly transmissive so the wax reads through it.
4. **Wax blobs.** Five to eight soft orange blobs that drift up, stretch, and sink back on their own slow cycles. Give them a warm emissive material driven by noise so they never look like plain spheres.
5. **Lamp light.** An orange point light inside the lamp that flickers slightly with the wax and tints the wall and table.
6. **Glow.** Gentle bloom on the wax and the glass highlights only, so the table stays crisp.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Glowing Lava Lamp" })` so the scene runs on its own.

Make the loop calm enough to leave running on a second screen. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
