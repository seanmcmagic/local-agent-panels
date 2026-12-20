# Jelly Squish Lab

**Tier:** medium · **Kind:** game  
**Inspired by** @AiHubMix on X, via madewiththreejs.com (https://x.com/AiHubMix/status/2108096737537929361). Only the idea is used; the wording below is new.  
**Exercises:** vertex deformation, spring physics, raycast drag, squash and stretch, sound.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Jelly Squish Lab**, a playful lab bench of wobbly jelly blobs I can poke, drag and squish, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-interaction`, `/threejs-geometry`, `/threejs-materials`, `/make-a-game`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Lab bench.** A clean white bench, soft lighting, and a few glass beakers as props.
2. **Jellies.** Three jelly shapes (a dome, a cube and a star) with glossy, slightly translucent coloured materials.
3. **Wobble.** Each jelly wobbles on its own when nudged, using springs on its vertices so it settles back to its shape.
4. **Poke.** Clicking a jelly dents it where I clicked, and the dent ripples outward and recovers.
5. **Drag and drop.** Dragging pulls a jelly and stretches it; letting go drops it and it squashes when it lands.
6. **Sound and counter.** A soft synthesized squelch on each poke, and an on-screen count of squishes.

**Finish:**
1. Press play with `game({ action: "play" })`, play a full round, `look` mid-game and check `read_console`.
2. Fix what you found, then play again to confirm the fix.
3. Export with `game({ action: "export", title: "Jelly Squish Lab" })` so it runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
