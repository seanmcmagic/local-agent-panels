# Abyss Jellyfish Lantern

**Tier:** hard · **Kind:** shader/WebGPU piece  
**Inspired by** @superalesha on X, via madewiththreejs.com (https://x.com/superalesha/status/2120718224031715706). Only the idea is used; the wording below is new.  
**Exercises:** TSL vertex-animated bells, spring-chain tentacles, instancing, attraction steering, colour-change contacts, bloom.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Abyss Jellyfish Lantern**, a deep-sea descent where glowing jellyfish gather around a diver's lantern, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-shaders`, `/threejs-performance`, `/threejs-postprocessing`, `/threejs-interaction`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **The abyss.** Near-total darkness, a faint depth meter on screen, and tiny particles that drift upward as the camera sinks slowly.
2. **A jellyfish.** A soft, see-through bell that swells and contracts in a vertex-shader animation, with a glow that brightens on each beat.
3. **Tentacles.** Trailing tentacles as chains of linked points that lag behind the bell and swing when it turns.
4. **A crowd.** A few dozen jellyfish of varied size and colour, drawn with instancing where possible.
5. **The lantern.** A lantern that follows the pointer; jellyfish slowly drift toward its light and gather around it.
6. **Contact.** When two jellyfish touch, both shift to a new colour for a few seconds.
7. **Glow.** Bloom tuned so only the jellyfish and lantern glow and the water stays black.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Abyss Jellyfish Lantern" })` so the scene runs on its own.

Hold 60 FPS: reuse geometry and keep the tentacle update cheap. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
