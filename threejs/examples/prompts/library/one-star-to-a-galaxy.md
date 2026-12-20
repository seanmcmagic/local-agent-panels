# From One Star to a Galaxy

**Tier:** hard · **Kind:** shader/WebGPU piece  
**Inspired by** @WescheNex1q on X, via madewiththreejs.com (https://x.com/WescheNex1q/status/2109470698141880383). Only the idea is used; the wording below is new.  
**Exercises:** TSL compute particles (storage buffers), star colour by age, additive sprites, zoom across scales, free-fly controls.  
**WebGPU:** the compute stage needs WebGPU; on WebGL2 it falls back to a smaller CPU-driven version.  

Paste the text below into the panel's composer.

---

Use this editor to build **From One Star to a Galaxy**, a zoom that starts at one small star and pulls back until a whole barred spiral galaxy fills the screen, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-shaders`, `/threejs-performance`, `/threejs-interaction`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs: `WebGPURenderer` (from `three/webgpu`) and TSL. The compute part needs real WebGPU; if the editor falls back to WebGL2 or only offers its own `WebGLRenderer`, switch to a smaller CPU-updated version, say so, and keep going.

**Stages:**
1. **One star.** A single yellow star with a tiny orbiting planet, close up.
2. **Neighbours.** Pull back to show nearby stars, then fade them into a dense field as the scale grows.
3. **The galaxy.** A bright central bulge, a bar through the middle and spiral arms, with stars placed by a formula. Aim for a few hundred thousand stars on WebGPU.
4. **Motion.** The stars orbit the centre in a GPU compute pass, faster near the middle.
5. **Colour.** Young blue-white stars along the arms, older yellow-orange stars in the bulge, and dark dust between the arms.
6. **The zoom.** A smooth scripted pull-back from the first star to the whole galaxy, with a scale label that counts up in light years.
7. **Free flight.** After the zoom, WASD and the mouse let me fly around, and a key replays the zoom.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "From One Star to a Galaxy" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
