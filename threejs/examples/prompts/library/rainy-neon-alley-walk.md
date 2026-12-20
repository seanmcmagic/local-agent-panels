# Rainy Neon Alley Walk

**Tier:** medium · **Kind:** scene  
**Inspired by** @HavisT83099 on X, via madewiththreejs.com (https://x.com/HavisT83099/status/2116274774229852538). Only the idea is used; the wording below is new.  
**Exercises:** wet reflective materials, flickering emissive signs, instanced rain, elevated-train animation, camera rail, bloom.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Rainy Neon Alley Walk**, a narrow, rain-soaked city alley at night, seen on a slow walk from one end to the other, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-materials`, `/threejs-lighting`, `/threejs-postprocessing`, `/threejs-performance`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Alley.** A narrow alley with wet paving, a gutter running down the middle, and puddles that mirror the lights above.
2. **Walls.** Shopfronts with roller shutters, pipes, hanging cables and stacked crates, close enough to feel cramped.
3. **Signs.** Vertical signs in a colour palette you choose, with invented shop names; one flickers and buzzes out now and then.
4. **Rain.** Rain falling through the light, drips running off the awnings, and ripples in the puddles.
5. **Overhead train.** An elevated track crossing the far end, with a lit train rumbling past every so often and shaking the light.
6. **People.** A few simple figures with umbrellas walking past at different speeds.
7. **The walk.** A slow walking camera along the alley with a slight head bob, and bloom on the signs.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Rainy Neon Alley Walk" })` so the scene runs on its own.

Every sign uses made-up names; no real brands or logos. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
