# Brass Orrery in a Storm

**Tier:** medium · **Kind:** shader/WebGPU piece  
**Inspired by** @teddyaisi on X, via madewiththreejs.com (https://x.com/teddyaisi/status/2129068450081292694). Only the idea is used; the wording below is new.  
**Exercises:** WebGPURenderer, TSL metal and glass materials, nested animated pivots, lightning flashes, rain on glass.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Brass Orrery in a Storm**, a brass clockwork orrery turning inside an old observatory during a midnight thunderstorm, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-materials`, `/threejs-shaders`, `/threejs-lighting`, `/threejs-animation`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Observatory.** A round stone room with a domed roof, a tall arched window, and a wooden floor.
2. **Orrery frame.** A brass stand with gear wheels and engraved rings.
3. **Planets.** A glowing sun and six planets on arms, each turning around the sun at its own speed, a few with moons.
4. **Materials.** Polished and worn brass, glass planets with coloured cores, and a dusty wooden desk beside it.
5. **Storm outside.** Rain running down the window, dark clouds, and lightning that flashes the whole room for a moment.
6. **Candlelight.** Two candles that flicker and keep the room warm between flashes.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Brass Orrery in a Storm" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
