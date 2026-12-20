# From Seed to Festive Tree

**Tier:** beginner · **Kind:** scene  
**Inspired by** @athensxbt on X, via madewiththreejs.com (https://x.com/athensxbt/status/2132913247372091699). Only the idea is used; the wording below is new.  
**Exercises:** procedural growth animation, recursive branching, instancing, day-to-night lighting change.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **From Seed to Festive Tree**, a short scene where a seed in the snow grows into a tree, gets decorated, and lights up at night, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-animation`, `/threejs-lighting`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Snowfield.** A gentle snowy hill under a pale winter afternoon sky, with a single seed in the middle.
2. **Sprout.** A sprout that pushes up out of the snow over a few seconds.
3. **Growth.** A trunk and layered branches that grow outward to a full conifer, driven by one growth value from 0 to 1.
4. **Decorations.** Baubles and a ribbon that pop onto the branches one after another.
5. **Nightfall.** The sky and light fade to night over a few seconds.
6. **Lights on.** Small coloured lights switch on along the ribbon and a star glows at the top.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "From Seed to Festive Tree" })` so the scene runs on its own.

The whole sequence should play in about 16 seconds and then loop. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
