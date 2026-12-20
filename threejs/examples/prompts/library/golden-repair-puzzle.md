# Golden Repair Puzzle

**Tier:** hard · **Kind:** shader/WebGPU piece  
**Inspired by** Moss AI Studio lab (mossaistudio.com/lab), copy-ready prompt (https://mossaistudio.com/lab/#demos). Only the idea is used; the wording below is new.  
**Exercises:** lathe geometry split into shard meshes, simple drop physics, drag-and-snap assembly, TSL emissive seam fill, bloom.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Golden Repair Puzzle**, a broken ceramic vase that I put back together piece by piece, then repair with gold, in the spirit of Japanese gold repair, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-geometry`, `/threejs-shaders`, `/threejs-interaction`, `/threejs-postprocessing`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Workbench.** A craftsman's wooden workbench, a cloth, a small brush and a warm work lamp.
2. **The vase.** A glazed vase shaped with lathe geometry, shown whole for a moment.
3. **Breaking.** The vase is pre-split into irregular shards that fit together exactly; a key drops it, and the shards scatter across the cloth.
4. **Reassembly.** I drag shards back toward the vase; a shard snaps into place when it is close to its spot and turned roughly right.
5. **Gold seams.** Once every shard is back, gold fills the cracks from the bottom up and settles into a shiny metal finish.
6. **Show piece.** The repaired vase rises onto a turntable and spins slowly under the lamp, the gold catching the light.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Golden Repair Puzzle" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
