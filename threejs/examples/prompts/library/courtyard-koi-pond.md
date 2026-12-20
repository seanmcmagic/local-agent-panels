# Courtyard Koi Pond

**Tier:** medium · **Kind:** scene  
**Inspired by** @HavisT83099 on X, via madewiththreejs.com (https://x.com/HavisT83099/status/2115191469623374102). Only the idea is used; the wording below is new.  
**Exercises:** TSL water material (ripple rings, fresnel), steering behaviours for fish, click-to-feed raycasting, rain toggle.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Courtyard Koi Pond**, a small walled courtyard pond full of koi that come to eat when I feed them, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-shaders`, `/threejs-interaction`, `/threejs-animation`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Courtyard.** A square courtyard with plastered walls, a tiled roof edge, gravel, and stepping stones crossing a pond.
2. **Water.** A clear pond surface with soft reflections that get stronger at low angles, and a pebbled bottom you can see through.
3. **Fish.** A small school of koi in mixed colours, each built from a few shapes, swimming in lazy paths and turning their tails as they steer.
4. **Feeding.** Clicking the water drops food pellets with a ripple ring; nearby koi turn and race for them, and the pellets disappear when eaten.
5. **Bamboo spout.** A bamboo water spout that fills, tips with a knock, and sends a ripple across the pond.
6. **Rain.** A key that starts a light shower: rain rings all over the water, darker light, and the fish sink a little deeper.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Courtyard Koi Pond" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
