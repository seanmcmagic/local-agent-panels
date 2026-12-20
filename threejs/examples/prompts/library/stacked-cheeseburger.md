# Stacked Cheeseburger

**Tier:** beginner · **Kind:** scene  
**Inspired by** @ivanainai on X, via madewiththreejs.com (https://x.com/ivanainai/status/2108250620872560831). Only the idea is used; the wording below is new.  
**Exercises:** lathe and deformed geometry, physical materials (sheen, clearcoat), soft shadows, orbit camera.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Stacked Cheeseburger**, a tall, glossy cheeseburger on a wooden board, shot like a food advert, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-materials`, `/threejs-lighting`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Set.** A dark wooden board on a table, a soft key light, a rim light from behind, and a close three-quarter camera.
2. **Bun.** A domed top bun with a slight sheen and sesame seeds, and a flatter bottom bun.
3. **Patty.** A thick, uneven beef patty with a darker seared top and bumpy edges.
4. **Cheese.** A square slice of cheese that droops over the patty edges at the corners.
5. **Fresh layers.** Wavy lettuce, two tomato slices and a few onion rings, each with its own material.
6. **Finishing touches.** A sauce drip, a wooden skewer through the top, and a slow turntable spin.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Stacked Cheeseburger" })` so the scene runs on its own.

Make every layer sit on the one below it; nothing floats. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
