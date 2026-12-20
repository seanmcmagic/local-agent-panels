# Jet Ski Race

**Tier:** medium · **Kind:** game  
**Inspired by** @atulkumarzz on X, via madewiththreejs.com (https://x.com/atulkumarzz/status/2103359469317185956). Only the idea is used; the wording below is new.  
**Exercises:** wave-displaced water, buoyancy-style bobbing, checkpoints, AI racers, chase camera, HUD, Web Audio.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Jet Ski Race**, a three-lap jet ski race around buoys in a sunny bay, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-shaders`, `/threejs-animation`, `/threejs-performance`, `/make-a-game`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Bay.** A sunny bay with rolling water, a sandy shore, cliffs and a lighthouse on one side.
2. **Jet ski.** A jet ski with a rider, built from shapes, that bobs on the waves and leaves a white wake.
3. **Handling.** W/S to throttle and brake, A/D to steer, with drift on turns and a small jump off big waves.
4. **Course.** A loop of buoy gates with checkpoints, so skipping a gate does not count.
5. **Rivals.** Three computer racers that follow the course at slightly different speeds.
6. **Camera and HUD.** A chase camera, and a HUD with lap, position, speed and a countdown start.
7. **Sound.** An engine hum that follows the throttle, and splashes on landings.

**Finish:**
1. Press play with `game({ action: "play" })`, play a full round, `look` mid-game and check `read_console`.
2. Fix what you found, then play again to confirm the fix.
3. Export with `game({ action: "export", title: "Jet Ski Race" })` so it runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
