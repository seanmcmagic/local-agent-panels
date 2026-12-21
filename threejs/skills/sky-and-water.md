---
name: sky-and-water
description: Sunset sky (warm gradient dome), reflective Water sea, sun disc and streak, lighthouse beam, hero shot; the physical Sky add-on for daytime. As saved scripts.
---
# Sky and water

`Water` is a reflective, moving sea; `Sky` is a physically based sky. Both are add-ons and must live in a **saved
script** (`run_js({ script: "sky", code })`): they hold render targets that do not save, so the script builds them again
after undo, in play mode and in the export. Use `game.waterNormals()` for Water's normal map (no image file).

**Sunset (warm pink and orange): use this one for any sunset or sunrise prompt.** A gradient sky dome over the
reflective Water, a sun disc on the horizon with its streak on the sea, and lights that keep the subject bright:

```js
// tested: sunset
import { Water } from 'three/addons/objects/Water.js';
renderer.toneMapping = THREE.NoToneMapping; renderer.toneMappingExposure = 1;
// the sun: just above the horizon (2 degrees), azimuth 180 = towards -z
const sun = new THREE.Vector3().setFromSphericalCoords( 1, THREE.MathUtils.degToRad( 90 - 2 ), THREE.MathUtils.degToRad( 180 ) );
let dome = byName( 'sky_dome' );
if ( ! dome ) {
  dome = new THREE.Mesh( new THREE.SphereGeometry( 900, 32, 16 ), new THREE.ShaderMaterial( { side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color( '#2a1f4f' ) }, mid: { value: new THREE.Color( '#c8506e' ) }, low: { value: new THREE.Color( '#ff9a4a' ) } },
    vertexShader: 'varying vec3 p; void main() { p = normalize( position ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: 'uniform vec3 top, mid, low; varying vec3 p;\nvoid main() { float h = clamp( p.y, 0., 1. ); vec3 c = mix( low, mid, smoothstep( 0., .15, h ) ); c = mix( c, top, smoothstep( .15, .6, h ) ); gl_FragColor = vec4( c, 1. );\n#include <colorspace_fragment>\n}' } ) );
  dome.name = 'sky_dome'; dome.renderOrder = - 1; scene.add( dome );
}
let sea = byName( 'sea' );
if ( ! sea ) {
  sea = new Water( new THREE.PlaneGeometry( 10000, 10000 ), { textureWidth: 512, textureHeight: 512,
    waterNormals: game.waterNormals(), sunDirection: sun.clone(), sunColor: 0xffe0b0, waterColor: 0x1a2a48, distortionScale: 3.7 } );
  sea.name = 'sea'; sea.rotation.x = - Math.PI / 2; scene.add( sea );
}
let disc = byName( 'sun_disc' );
if ( ! disc ) { disc = new THREE.Mesh( new THREE.SphereGeometry( 12, 32, 16 ), new THREE.MeshBasicMaterial( { color: '#ffe2b0', fog: false } ) ); disc.name = 'sun_disc'; scene.add( disc ); }
disc.position.copy( sun ).multiplyScalar( 450 ); disc.position.y = Math.max( disc.position.y, 14 );
// light: sky glow from the dome, the low sun (shadows), a warm hemisphere fill and a soft front fill from the camera side
const pm = new THREE.PMREMGenerator( renderer ); const env = new THREE.Scene(); env.add( dome.clone() );
scene.environment = pm.fromScene( env ).texture;
let sunLight = byName( 'sun_light' );
if ( ! sunLight ) { sunLight = new THREE.DirectionalLight( '#ff9050', 3 ); sunLight.name = 'sun_light'; sunLight.castShadow = true; scene.add( sunLight ); }
sunLight.position.copy( sun ).multiplyScalar( 100 );
let fill = byName( 'sunset_fill' );
if ( ! fill ) { fill = new THREE.HemisphereLight( '#ffc89a', '#2b3a55', 2 ); fill.name = 'sunset_fill'; scene.add( fill ); }
let front = byName( 'front_fill' );
if ( ! front ) { front = new THREE.DirectionalLight( '#ffd0a0', 1 ); front.name = 'front_fill'; front.position.set( 20, 15, 40 ); scene.add( front ); }
onFrame( ( t ) => { sea.material.uniforms.time.value = t; } ); // waves move
```

Colours: `dome.material.uniforms.top / mid / low` (night: '#0b1026', '#1d2350', '#3a3f7a'; dawn: '#4a6aa8', '#f0a0a0',
'#ffd08a'). Keep `renderer.toneMapping = THREE.NoToneMapping` with this dome: tone mapping greys the colours out.

**Hero shot for the sunset.** The sun and its streak show only when the camera LOOKS AT THE SUN (towards -z here). Put the
subject a little to one side of it, the camera low (2-4 m above the sea) and back by about 1.5x the subject's width:
for a 25 m island with a lighthouse at the origin, `look({ camera_position: [14, 3, 38], camera_target: [0, 5, 0] })`.
Then read `subject_share` in look's answer and aim for **0.4 to 0.6**: above 0.6 move the camera back, below 0.4 move
it in (new distance = old distance x the square root of share / 0.5). Leave `scene.fog` off with the dome and Water.

**Real sky (daytime, realistic).** The physical `Sky` add-on is right for day scenes; at sunset it turns the upper sky
dark teal and the warmth stays in a thin band on the horizon, so do not use it for "sunset" prompts.

```js
// tested: real-sky
import { Sky } from 'three/addons/objects/Sky.js';
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8; // Sky is very bright: it needs tone mapping
const sun = new THREE.Vector3().setFromSphericalCoords( 1, THREE.MathUtils.degToRad( 90 - 40 ), THREE.MathUtils.degToRad( 180 ) ); // 40 degrees up
let sky = byName( 'sky' );
if ( ! sky ) { sky = new Sky(); sky.name = 'sky'; sky.scale.setScalar( 10000 ); scene.add( sky ); }
const u = sky.material.uniforms;
u.turbidity.value = 4; u.rayleigh.value = 1; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.8;
u.sunPosition.value.copy( sun );
const pm = new THREE.PMREMGenerator( renderer ); const env = new THREE.Scene(); env.add( sky.clone() );
scene.environment = pm.fromScene( env ).texture; // light the scene from the sky itself
let sunLight = byName( 'sun_light' );
if ( ! sunLight ) { sunLight = new THREE.DirectionalLight( '#ffffff', 2.5 ); sunLight.name = 'sun_light'; sunLight.castShadow = true; scene.add( sunLight ); }
sunLight.position.copy( sun ).multiplyScalar( 100 );
```
Elevation 10-30 = morning, 60+ = noon. `turbidity` 2 (clear) to 20 (hazy); `rayleigh` 1-4. Clouds:
`u.cloudCoverage.value` 0 (clear), 0.3 (scattered), 0.6 (mostly cloud; heavier than before r188), `u.cloudDensity.value` 0-1; a bigger sun: `u.sunSize.value = 2`. Add the Water from the
sunset block for a sea (`sunDirection: sun`, `waterColor: 0x001e0f`).

Water: `waterColor` (deep colour), `distortionScale` (wave strength, 1-8), `size` uniform (`sea.material.uniforms.size.value`,
smaller = bigger waves). Put islands and boats ON it (y = 0 is the water line). The sea is 10 km wide and `look` leaves
the sky, the sea and the sun disc out of its framing on its own.

A rotating lighthouse beam (any subject: set the pivot at the lamp):

```js
// tested: beam
let pivot = byName( 'beam_pivot' );
if ( ! pivot ) {
  pivot = new THREE.Group(); pivot.name = 'beam_pivot'; pivot.position.set( 0, 12, 0 ); scene.add( pivot ); // lamp height
  const cone = new THREE.Mesh( new THREE.ConeGeometry( 1.5, 30, 24, 1, true ),
    new THREE.MeshBasicMaterial( { color: '#fff2c0', transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide, fog: false } ) );
  cone.name = 'beam'; cone.rotation.z = Math.PI / 2; cone.position.x = 15; // tip at the lamp, opening outwards
  pivot.add( cone );
}
onFrame( ( t ) => { pivot.rotation.y = t * 0.8; } ); // sweeps round
```
Save it as a script too (`run_js({ script: "beam", code })`) so it turns in play mode and in the export.

With bloom on top (guide `post-effects`): threshold 1.2-2.5, strength 0.3-0.4, or the sky washes out.
Official examples: `webgl_shaders_ocean`, `webgl_shaders_sky` (`docs({ name: "webgl_shaders_ocean" })`).
Without the add-ons, a cheap sky is `scene.background = new THREE.Color(...)` plus `scene.fog`.
