# Sunset Highway Time Run

**Tier:** hard · **Kind:** game  
**Inspired by** Moss AI Studio lab (mossaistudio.com/lab), copy-ready prompt (https://mossaistudio.com/lab/#demos). Only the idea is used; the wording below is new.  
**Exercises:** curved procedural road mesh, InstancedMesh scenery, fixed-timestep handling, checkpoint timer, sky colour change, bloom, Web Audio.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Sunset Highway Time Run**, a retro-styled highway race against the clock, driving from sunset into night, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-performance`, `/threejs-postprocessing`, `/make-a-game`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Sky.** A low, banded retro sun, a warm gradient sky, and a grid of faint lines on the distant ground.
2. **The road.** A road mesh that bends and climbs, built ahead of the car and recycled behind it.
3. **Scenery.** Mesas, roadside posts and a far coastline, made with instancing so they stream past cheaply.
4. **The car.** A low two-seat coupe built from shapes, with glowing tail lights, spinning wheels and a little lean in corners.
5. **Driving.** Arrow keys or WASD to steer, accelerate and brake, with grip that loosens a little at high speed; slow traffic shares the road.
6. **Against the clock.** A countdown timer, and checkpoint gates that add time; the run ends when the clock hits zero.
7. **Night falls.** The sky darkens as the run goes on, headlights come on, and a synthesized engine note and bass line play.

**Finish:**
1. Press play with `game({ action: "play" })`, play a full round, `look` mid-game and check `read_console`.
2. Fix what you found, then play again to confirm the fix.
3. Export with `game({ action: "export", title: "Sunset Highway Time Run" })` so it runs on its own.

Invent the game name and every car design; no real car makers. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
