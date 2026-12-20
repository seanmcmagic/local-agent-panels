# Cozy Attic Bedroom

**Tier:** beginner · **Kind:** scene  
**Inspired by** @itsfazley on X, via madewiththreejs.com (https://x.com/itsfazley/status/2113488084109263170). Only the idea is used; the wording below is new.  
**Exercises:** interior lighting (point, spot, rect area), soft shadows, emissive fairy lights, warm tone mapping.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Cozy Attic Bedroom**, a small, cozy attic bedroom on a rainy evening, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-lighting`, `/threejs-materials`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Room shell.** A wooden floor, two sloped ceiling walls, a gable wall, and a round window with blue evening light.
2. **Bed.** A low bed with a thick duvet, two pillows and a knitted throw.
3. **Furniture.** A desk and chair, a bookshelf with coloured book spines, a rug and a floor plant.
4. **Warm lights.** A desk lamp and a string of small fairy lights along a beam, each casting warm light.
5. **Small life.** Rain streaks on the window, a mug with a wisp of steam, and a slowly swinging hanging plant.
6. **Mood.** Balance the warm lamps against the cool window so the room feels inviting, then frame a slow camera drift.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Cozy Attic Bedroom" })` so the scene runs on its own.

Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
