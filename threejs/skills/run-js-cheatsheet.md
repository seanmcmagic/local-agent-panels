---
name: run-js-cheatsheet
description: The three.js r188 calls run_js needs most: meshes, groups, loops, instancing, textures, fog.
---
# run_js cheat sheet (three.js r188)

In scope: `scene`, `THREE`, `camera`, `renderer`, `byName(name)`, `print(...)`, `onFrame(fn)`. Top-level await works; a returned value is printed.

```js
const mat = new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.7, metalness: 0 });
const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
m.name = 'crate_1'; m.position.set(x, y, z); m.rotation.y = THREE.MathUtils.degToRad(30);
m.castShadow = true; m.receiveShadow = true; scene.add(m);
```
Geometries: `BoxGeometry(w,h,d)`, `SphereGeometry(r, 32, 16)`, `CylinderGeometry(rTop, rBottom, h, 32)`,
`ConeGeometry(r, h, sides)` (sides 4 = pyramid), `PlaneGeometry(w, h)` (stands up: `rotation.x = -Math.PI/2` to lay flat),
`TorusGeometry(r, tube)`, `CapsuleGeometry(r, len)`, `DodecahedronGeometry(r)` (rocks), `TorusKnotGeometry`.

Groups: `const g = new THREE.Group(); g.name = 'house_2'; g.add(part); g.position.set(...); scene.add(g);`
Copy: `const c = byName('house_1').clone(); c.name = 'house_2'; c.position.x += 10; scene.add(c);`
(clones share materials: give a clone its own with `c.traverse(o => { if (o.isMesh) o.material = o.material.clone(); })`).

Many copies, one draw call:
```js
const inst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 3, 8), new THREE.MeshStandardMaterial({ color: '#3f7a35' }), 50);
inst.name = 'forest'; const d = new THREE.Object3D();
for (let i = 0; i < 50; i++) { d.position.set(Math.random()*40-20, 1.5, Math.random()*40-20); d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
scene.add(inst);
```
Random but repeatable: `let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;`

Text or a pattern as a texture: `const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); ...;
const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; mat.map = tex;`

Add-ons (Sky, Water, post effects, TextGeometry, RoundedBoxGeometry, noise, ...): write the official import lines at the top,
e.g. `import { Sky } from 'three/addons/objects/Sky.js';` (guide `addons`). Real collisions: `await game.physics()` (guide `physics`).
Sky / fog / ambient: `scene.background = new THREE.Color('#87b5e0'); scene.fog = new THREE.Fog('#87b5e0', 30, 120); scene.environmentIntensity = 0.6;`
Put things down (guide `placement`): `game.placeOn(obj)` onto what is under it, `game.placeOn(obj, [x, z])`,
`game.stack(roof, walls)`, `game.beside(boat, 'Dock_1', { side: 'x+', gap: 0.4, on: 'Water' })`,
`game.scatter(i => makeTree(i), { count: 30, area: [minX, minZ, maxX, maxZ], only: 'grass', avoid: ['House_1'] })`,
`game.tagSurface(mesh, 'grass' | 'road' | 'water' | 'dock' | 'building')`. Never compute y by hand on terraces.
Remove: `byName('x').removeFromParent();`
Read sizes: `new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())`.
Colours are sRGB hex strings; lights use physical-ish intensities (directional 1-4, point 5-50).
