# Watch Exploded Teardown

**Tier:** medium · **Kind:** scene  
**Inspired by** @itsfazley on X, via madewiththreejs.com (https://x.com/itsfazley/status/2110641836100374543). Only the idea is used; the wording below is new.  
**Exercises:** many-part groups, gear geometry, exploded-view animation, physical metal materials, labels, environment lighting.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Watch Exploded Teardown**, a mechanical wristwatch that takes itself apart into an exploded view and goes back together, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-materials`, `/threejs-animation`, `/threejs-interaction`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Studio.** A dark studio floor, soft overhead light and a reflective environment.
2. **Case and dial.** A steel case, a sunburst dial with hour markers, and three hands that keep real time.
3. **Movement.** A mainplate, a balance wheel that swings back and forth, and at least six gears that mesh and turn at matching speeds.
4. **Strap and crown.** A leather strap and a knurled crown.
5. **Exploded view.** One slider or key that spreads every part out along the watch axis, each part on its own path, and brings them back.
6. **Labels.** Short floating labels that follow the main parts while they are spread out.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Watch Exploded Teardown" })` so the scene runs on its own.

Use an invented watch name on the dial; no real brands. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
