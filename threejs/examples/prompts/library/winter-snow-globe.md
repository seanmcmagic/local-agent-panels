# Winter Village Snow Globe

**Tier:** beginner · **Kind:** scene  
**Inspired by** @MrTacticalX on X, via madewiththreejs.com (https://x.com/MrTacticalX/status/2114814418521346273). Only the idea is used; the wording below is new.  
**Exercises:** physical glass (transmission, IOR), instanced snow particles, small shadows, click interaction.  
**WebGPU:** not required. TSL parts need `WebGPURenderer` (its WebGL2 backend is fine); the panel currently runs `WebGLRenderer`, so there they become standard materials or `ShaderMaterial`.  

Paste the text below into the panel's composer.

---

Use this editor to build **Winter Village Snow Globe**, a snow globe on a wooden base with a tiny winter village inside, which I can shake, step by step in the viewport so I can watch it come together.

**How to work:**
- Use the panel's tools: `get_scene`, `add_object`, `modify_object` and `inspect_object` for objects, and `run_js` for
  anything they can't do. Save code that must keep running as a named script (`run_js({ script: "name", code })`).
- `look` at the viewport after each stage, and check `read_console` when something doesn't appear.
- Load the skills you need before using an unfamiliar API: `/threejs-materials`, `/threejs-geometry`, `/threejs-interaction`.
- Keep each script under about 150 lines. Split bigger jobs into several named scripts.
- After each stage, tell me in one plain sentence what you added.
- Use three.js r187-era APIs. Prefer `WebGPURenderer` (from `three/webgpu`) with its automatic WebGL2 fallback, and TSL node materials. If this editor only gives you its own `WebGLRenderer`, get the same look with standard materials or a small `ShaderMaterial`, and tell me which path you took.

**Stages:**
1. **Desk and base.** A wooden desk top and a round wooden base with a thin brass ring, softly lit from one window side.
2. **Village.** Four or five tiny houses with pitched roofs, a little church spire, and a few cone pine trees on a snowy disc.
3. **Warm windows.** Glowing yellow windows in the houses and one small lamp post.
4. **The glass.** A clear glass dome with real-looking refraction and a soft rim highlight.
5. **Snow.** A few hundred instanced snowflakes that drift slowly down inside the dome and settle.
6. **Shake.** Clicking or dragging the globe tips it and swirls the snow up again, then lets it fall.

**Finish:**
1. `look` from two or three angles and check `read_console`.
2. Fix anything that looks wrong or throws an error.
3. Export with `game({ action: "export", title: "Winter Village Snow Globe" })` so the scene runs on its own.

Keep the snow inside the glass at all times. Keep everything procedural: no downloaded models, textures or internet access. No real brands, logos or famous characters.
Don't claim to have checked anything you haven't actually checked.
