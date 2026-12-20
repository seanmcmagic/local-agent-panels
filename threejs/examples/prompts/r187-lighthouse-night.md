# Example prompt: Lighthouse Cove at Night (three.js r187 showcase)

**Tier:** medium. Built to show off features that are new in three.js r187 (2026-10-30, see the
[release notes](https://github.com/mrdoob/three.js/releases/tag/r187)). Paste the text below into the
panel's composer. Change any part of it, or press **Remix** to have the model rework it for a
different place, mood or era.

---

Use this editor to build **Lighthouse Cove**, a small night-time coastal scene, step by step in the
viewport so I can watch it come together. Use three.js **r187** and its newest features.

**How to work:**
- Use the panel's tools. `look` at the viewport after each stage.
- Load `/threejs-lighting`, `/threejs-materials`, `/threejs-shaders` and `/threejs-postprocessing`
  before using an API you are unsure of.
- After each stage, tell me in one plain sentence what you added.

**Stages:**
1. **Renderer.** Use `WebGPURenderer`, falling back to WebGL2 where WebGPU isn't available. Add a
   deep-blue night sky with a moon and stars generated in code.
2. **Cliffs and beach.** Build a rocky headland and a sand cove. Give the rock and sand a matte look
   with r187's **EON rough diffuse** shading, and shape the rock surface with **displacement nodes**.
3. **The lighthouse.** A white-and-red tower with a glass lamp room. Make the lamp a glowing
   emissive material, and sweep a slowly rotating beam across the water.
4. **Lights.** A stone path down to the beach, lined with lamp posts. Light them with **IES
   spotlight profiles** so each lamp throws a realistic light pattern on the ground.
5. **Water.** Animated sea with gentle waves and moonlight glinting on it.
6. **Details.** Soap-like sea-foam bubbles near the rocks that use **iridescence thickness**, a
   small rowing boat, and a cottage whose windows glow through a toon-shaded cosy interior
   (r187 adds `emissiveNode` to toon materials).
7. **Camera and finish.** Bloom on the beam and lamps. A slow orbit camera that I can also drag to
   look around. Target 60 FPS.

Keep everything procedural: no downloaded models, textures or internet access. When it's done,
`look` once more, fix anything that looks wrong, then export the scene so it runs on its own.
Don't claim to have checked anything you haven't actually checked.
