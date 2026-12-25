---
name: post-effects
description: Bloom, glow, outlines and anti-aliasing with EffectComposer and game.composer, as a saved script.
---
# Post effects (bloom, outline, AA)

Contact shade (ambient occlusion), bounced light, haze and wet reflections come with `game.look( 'real' )`, guide `day-night-weather`.
Do not build a second composer beside a `game.look`.

Build an `EffectComposer`, then set **`game.composer = composer`**: the panel draws through it every frame, in `look`
pictures, in play mode and in the exported game. `game.composer = null` turns it off. Order: `RenderPass` first, then
the effects, then **`OutputPass` last** (it applies tone mapping and colour space once; without it colours look wrong).
Save it as a script (`script: "effects"`), so it comes back after undo and in the export.

```js
// tested: bloom
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
renderer.toneMapping = THREE.ACESFilmicToneMapping;
if ( ! byName( 'lamp' ) ) {
  const lamp = new THREE.Mesh( new THREE.SphereGeometry( 0.3 ), new THREE.MeshStandardMaterial( { color: '#222', emissive: '#ffbb55', emissiveIntensity: 3 } ) );
  lamp.name = 'lamp'; lamp.position.set( 0, 2, 0 ); scene.add( lamp );
}
const composer = new EffectComposer( renderer );
composer.addPass( new RenderPass( scene, camera ) );
const bloom = new UnrealBloomPass( new THREE.Vector2( 512, 512 ), 0.5, 0.3, 1.0 ); // strength, radius, threshold
composer.addPass( bloom );
composer.addPass( new OutputPass() );
game.composer = composer;
```

Bloom numbers: what glows is anything brighter than `threshold` before tone mapping. Make glowing parts emissive
(`emissiveIntensity` 2-4) and keep `threshold` near 1 so normal surfaces do not glow. `strength` 0.3-0.8 looks good;
above 1 washes the picture out. With a `Sky` (very bright), raise `threshold` to 1.2-2.5 and lower `strength` to 0.3-0.4.
Check with `look`: if everything is hazy white, halve `strength` or raise `threshold`.

Outline the selected or hovered object:
```js
// tested: outline
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
if ( ! byName( 'gem' ) ) { const g = new THREE.Mesh( new THREE.OctahedronGeometry( 0.6 ), new THREE.MeshStandardMaterial( { color: '#33ccff' } ) ); g.name = 'gem'; g.position.y = 1; scene.add( g ); }
const composer = new EffectComposer( renderer );
composer.addPass( new RenderPass( scene, camera ) );
const outline = new OutlinePass( new THREE.Vector2( 512, 512 ), scene, camera );
outline.visibleEdgeColor.set( '#ffee55' ); outline.edgeStrength = 4;
outline.selectedObjects = [ byName( 'gem' ) ]; // change this list to move the outline
composer.addPass( outline );
composer.addPass( new OutputPass() );
game.composer = composer;
```

Other passes (`three/addons/postprocessing/...`): `SMAAPass` (anti-aliasing; add after the effects, before OutputPass),
`FXAAPass` (after OutputPass), `SSAARenderPass` (best anti-aliasing, slow; replaces RenderPass), `BokehPass` (depth of
field), `FilmPass`, `GlitchPass`, `AfterimagePass`, `RenderPixelatedPass` (replaces RenderPass for a pixel-art look),
`HalftonePass`, `ShaderPass` with shaders from `three/addons/shaders/` (`VignetteShader`, `ColorCorrectionShader`).
Removed in three.js r188, do not import: `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass`, `TAARenderPass`, `SavePass`,
`GammaCorrectionShader` (use `OutputPass`). For soft contact shadows use real shadows (`castShadow`) or a dark
radial-gradient plane under the object. One composer at a time: put every pass in it. Official examples: `docs({ query: "postprocessing", kind: "example" })`.

Not here: `renderer.setEffects()` (newer examples use it; it needs a half-float renderer, so use EffectComposer) and
the node/TSL post effects (`BloomNode` and friends need WebGPU).
