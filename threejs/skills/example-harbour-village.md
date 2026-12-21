---
name: example-harbour-village
description: Worked example, tested: a terraced harbour village from a layout, game.kit blocks and the placement helpers. Copy its order of work.
---
# Worked example: terraced harbour village

Order: layout tool (zones), then one script per stage. Nothing here works out a height by hand.
Layout zones used: `Sea` water 200 x 200 at y 0; `Terrace_1/2/3` grass 44 x 14 at z -12 / -26 / -40 with y 1.5 / 3.5 / 5.5;
`Road_1` road; six `House_n` buildings 6 x 5; `Dock_1` dock 2.5 x 12 starting at the shore; two boats beside it.

```js
const k = game.kit;
// 1 land and water
const sea = new THREE.Mesh(new THREE.BoxGeometry(200, 1, 200), new THREE.MeshStandardMaterial({ color: '#2a6f97', roughness: 0.3 }));
sea.name = 'Sea'; sea.position.y = -0.5; sea.receiveShadow = true; scene.add(sea); game.tagSurface(sea, 'water');
[[1.5, -12], [3.5, -26], [5.5, -40]].forEach(([h, z], i) => k.terrace({ name: 'Terrace_' + (i + 1), w: 44, d: 14, h, z }));
// 2 road, then houses: `at` lands each one on the terrace under that spot
k.road({ name: 'Road_1', from: [-20, -8], to: [20, -8], width: 4 });
[[-14, -14], [0, -15], [14, -14], [-10, -27], [8, -27], [0, -40]].forEach((at, i) => k.house({ at, roof: i % 3 === 2 ? 'hip' : 'gable', chimney: i % 2 === 0 }));
// 3 dock from the shore out over the water, boats beside it on the water
k.dock({ name: 'Dock_1', at: [0, -5], length: 12 });
game.beside(k.boat({ name: 'Boat_1' }), 'Dock_1', { side: 'x+', gap: 0.4, along: 0.2, on: 'water' });
game.beside(k.boat({ name: 'Boat_2', color: '#3a6ab0' }), 'Dock_1', { side: 'x-', gap: 0.4, along: 0.25, on: 'water' });
// 4 trees: only on grass, clear of houses and the road
game.scatter(i => k.tree({ kind: i % 2 ? 'pine' : 'round', h: 5 + i % 3 }), { count: 20, area: [-21, -46, 21, -6], only: 'grass', avoid: ['House_*', 'Road_1'], margin: 1.5, spacing: 3, seed: 5 });
// 5 small things and light
k.lampPost({ at: [-6, -10.5] }); k.bench({ at: [6, -10.6] }); k.well({ at: [-3, -30] });
const sun = new THREE.DirectionalLight('#fff4e0', 3); sun.name = 'Sun'; sun.position.set(30, 50, 25); sun.castShadow = true;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.camera.left = sun.shadow.camera.bottom = -50; sun.shadow.camera.right = sun.shadow.camera.top = 50; scene.add(sun);
scene.background = new THREE.Color('#a9cbe8');
```
Then `look` (hero shot from about `[34, 14, 24]` toward `[0, 3, -22]`), fix what its lists report, tick the stage.
