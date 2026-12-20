# Voxel Fishing Village

**Tier:** medium · **Kind:** scene  
**Inspired by** @superalesha on X, via madewiththreejs.com (https://x.com/superalesha/status/2120758490465780068). Only the idea is used; the wording below is new.  
**Exercises:** InstancedMesh voxels, baked per-voxel ambient occlusion, time-of-day slider, voxel fog, moving boats and birds.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Voxel Fishing Village**, a small voxel fishing village on a rocky island, with a time-of-day slider, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-performance`, `/threejs-geometry`, `/threejs-lighting`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Island.** A voxel island with grassy terraces, rocky shores and a sandy cove, shaped by hand-chosen rules rather than pure noise.
2. **Village.** A handful of voxel cottages with different roof colours, a well, fences and a winding path.
3. **Harbour wall.** A stone breakwater with a small wooden pier and stacked crates and nets.
4. **Boats and birds.** Three fishing boats that sail out of the cove and come back, and a few gulls circling.
5. **Time of day.** A slider from dawn to night that moves the sun, changes the sky colour, and lights the cottage windows after dark.
6. **Fog and shading.** Morning fog that rolls in over the water, and soft darkening where voxels meet so the shapes read clearly.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Voxel Fishing Village" })` so the scene runs on its own.

Use instancing or merged geometry so tens of thousands of voxels stay smooth. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
