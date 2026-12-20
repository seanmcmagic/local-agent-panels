---
name: addons
description: Every official three.js r187 add-on (sky, water, post effects, text, controls, loaders, physics): how to import and look them up.
---
# three.js add-ons in this panel

The panel ships every WebGL add-on of three.js r187 (`three/addons/...`, 320 files: objects, postprocessing, geometries,
controls, loaders, math, utils, physics, ...). **Write the import lines exactly as the official examples do**, at the top
of a run_js call; the panel turns them into loads of its own local copy, so they work offline and in exported games:

```js
import { Sky } from 'three/addons/objects/Sky.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
```
`await game.addon('three/addons/objects/Sky.js')` does the same and returns the module. Do not write `import * as THREE`
(THREE is already in scope).

**How does three.js do X?** Search the official examples: `docs({ query: "ocean sky", kind: "example" })`, then read one:
`docs({ name: "webgl_shaders_ocean", focus: "water" })`. The manual is there too (`kind: "manual"`). Copy the parts you
need, but use the panel's `scene`, `camera` and `renderer` (no `init()`, no new renderer, no `setAnimationLoop`, no
`document.body.appendChild`): per-frame code goes in `onFrame((t, dt) => ...)`.

**Keep it: save add-on work as a game script** (`run_js({ script: "sky", code })`). Sky, Water, Reflector, Lensflare,
post effects and physics bodies are rebuilt by their script after undo, in play mode and in the exported game. Made
outside a script they vanish on undo and are missing from the export. In the script, find what exists with `byName` and
create only what is missing.

Guides for the common ones: `sky-and-water` (Sky, Water, sunsets), `post-effects` (bloom, outline, anti-aliasing, AO),
`text-3d` (3D letters, fonts, rounded boxes), `physics` (real collisions with Rapier).

Useful add-ons: `objects/Sky.js`, `objects/Water.js` (ocean), `objects/Water2.js` (flowing water: needs normal-map
images, prefer Water.js), `objects/Reflector.js` (mirror), `objects/Lensflare.js`, `geometries/TextGeometry.js`,
`geometries/RoundedBoxGeometry.js`, `geometries/ConvexGeometry.js`, `math/SimplexNoise.js` and `math/ImprovedNoise.js`
(terrain), `utils/BufferGeometryUtils.js` (merge), `misc/Timer.js`, `controls/PointerLockControls.js`, `csm/CSM.js`
(cascaded shadows for big scenes), `lights/RectAreaLightUniformsLib.js`, `environments/RoomEnvironment.js`.

Not available: add-ons that need the WebGPU renderer (`three/webgpu`, `three/tsl`, `*Node`, `WaterMesh`, `SkyMesh`; the
docs mark them "WebGPU only"), `renderer.setEffects()` (use EffectComposer, guide `post-effects`), and loaders for
files you do not have (the examples' textures and models are not shipped).
