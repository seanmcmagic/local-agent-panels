# Carousel at Dusk

**Tier:** beginner · **Kind:** scene  
**Inspired by** @HavisT83099 on X, via madewiththreejs.com (https://x.com/HavisT83099/status/2114491459206262930). Only the idea is used; the wording below is new.  
**Exercises:** groups and hierarchy, eased spin-up and spin-down, per-rider bobbing, emissive bulbs, Web Audio organ tune, bloom.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Carousel at Dusk**, an old fairground carousel that I can start and stop, as evening falls, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-animation`, `/threejs-postprocessing`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Fairground.** A grassy fairground with a gravel path, a ticket booth and strings of unlit lights between poles.
2. **The ride.** A round wooden platform, a painted centre drum, and a domed roof with a little flag on top.
3. **Riders.** A mix of seats built once and reused: swans, rocking horses and a two-seat carriage, each on a twisted pole.
4. **Start and stop.** Clicking the ticket booth starts the ride; it spins up slowly, the riders bob as it turns, and a second click lets it coast to a stop.
5. **Dusk.** The sky fades from late afternoon to blue evening, and the fairground lights come on as it gets dark.
6. **Music and glow.** A simple organ tune made with Web Audio that speeds up and slows down with the ride, and bloom on the lights.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Carousel at Dusk" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
