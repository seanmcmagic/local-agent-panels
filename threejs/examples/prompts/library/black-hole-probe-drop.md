# Black Hole Probe Drop

**Tier:** hard · **Kind:** shader/WebGPU piece  
**Inspired by** @GeekCatX on X, via madewiththreejs.com (https://x.com/GeekCatX/status/2128891769538695247). Only the idea is used; the wording below is new.  
**Exercises:** full-screen raymarching in TSL, bent-ray lensing, temperature-coloured noise disc, raycast probe launch, quality setting.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Black Hole Probe Drop**, a black hole whose gravity bends the light around it, and a probe I can drop into it, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-shaders`, `/threejs-interaction`, `/threejs-performance`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Raymarch setup.** A full-screen quad driven by the camera, with a procedural starfield and a faint nebula behind.
2. **Bending light.** A dark sphere at the centre, and rays that curve as they pass it so the background warps into rings.
3. **The disc.** A thin glowing disc of gas, hottest and whitest at the inner edge and cooling to deep orange outside, swirling as it turns.
4. **The far side.** Light from the back of the disc bent over and under the hole so it shows above and below it.
5. **Probe.** A click launches a small probe that spirals inward, stretching, slowing and dimming as it nears the edge, then vanishing.
6. **Camera.** Drag to orbit and scroll to zoom, plus three saved viewpoints on number keys.
7. **Quality.** A quality setting that lowers raymarch steps to keep the frame rate up.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Black Hole Probe Drop" })` so the scene runs on its own.

All noise and stars come from code; no image files. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
