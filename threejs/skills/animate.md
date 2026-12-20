---
name: animate
description: Make things move with onFrame in run_js: spinning, bobbing, flickering, orbiting.
---
# Animate

`run_js` has `onFrame(fn)`: `fn(t, dt)` runs every frame (t = seconds since start, dt = seconds since the last frame).
It returns a function that stops it. Find objects with `byName`.

```js
// Spin a lighthouse beam (a long thin transparent cone pointing sideways)
const beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 30, 24, 1, true),
  new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.25, depthWrite: false }));
beam.geometry.translate(0, -15, 0); beam.geometry.rotateZ(Math.PI / 2);   // tip at the lamp, pointing +X
beam.name = 'lighthouse_beam'; beam.position.set(0, 14.2, 0); scene.add(beam);
onFrame((t) => { beam.rotation.y = t * 0.8; });
```
```js
// Bob a boat on the water
const boat = byName('boat'); const y0 = boat.position.y;
onFrame((t) => { boat.position.y = y0 + Math.sin(t * 1.5) * 0.08; boat.rotation.z = Math.sin(t * 1.1) * 0.05; });
```
```js
// Flicker a fire light
const fire = byName('fire_light');
onFrame((t) => { fire.intensity = 12 + Math.sin(t * 17) * 2 + Math.sin(t * 7.3) * 2; });
```
```js
// Orbit a moon around a point
const moon = byName('moon');
onFrame((t) => { moon.position.set(Math.cos(t * 0.3) * 20, 15, Math.sin(t * 0.3) * 20); });
```
Keep onFrame work small (no new objects per frame). Animations are not saved in the scene JSON.
