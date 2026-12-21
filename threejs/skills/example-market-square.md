---
name: example-market-square
description: Worked example, tested: a paved square with a well, market stalls built at real sizes, benches, lamp posts and houses around it.
---
# Worked example: market square

Paving lies on the grass as its own surface (the road block is 6 cm thick, so nothing flickers). Stalls are hand-built
at table height and stood on the paving with `game.placeOn`.

```js
const k = game.kit, M = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
const add = (parent, name, geo, color, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, M(color)); m.name = name; m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
k.terrace({ name: 'Ground', w: 60, d: 60, h: 0.4, y: -0.4 });
const plaza = k.road({ name: 'Plaza', from: [0, -9], to: [0, 9], width: 18, color: '#b9b3a6' }); game.tagSurface(plaza, 'plaza');
k.well({ name: 'Well', at: [0, 0] });
// stalls: a table 0.75 m high (game.size('table')), four posts, an awning with its ridge in the middle
const stall = (name, at, rotY, color) => { const g = new THREE.Group(); g.name = name; scene.add(g); const t = game.size('table').typical;
  add(g, name + '_table', new THREE.BoxGeometry(2.2, 0.08, 1), '#a9814f', 0, t, 0);
  for (const [i, [x, z]] of [[-1, -0.45], [1, -0.45], [-1, 0.45], [1, 0.45]].entries()) add(g, name + '_post_' + i, new THREE.BoxGeometry(0.07, 2.1, 0.07), '#6b4a2b', x, 1.05, z);
  for (const s of [-1, 1]) { const a = add(g, name + '_awning_' + (s < 0 ? 'a' : 'b'), new THREE.BoxGeometry(2.4, 0.04, 0.75), color, 0, 2.28, s * 0.33); a.rotation.x = s * 0.35; }
  g.rotation.y = THREE.MathUtils.degToRad(rotY); game.placeOn(g, at); return g; };
stall('Stall_1', [-5, -4], 30, '#c0392b'); stall('Stall_2', [5, -4], -30, '#2e86c1'); stall('Stall_3', [-5, 5], 150, '#d4ac0d'); stall('Stall_4', [5, 5], -150, '#27ae60');
k.crate({ at: [-3.4, -3.2] }); k.barrel({ at: [3.4, -3.3] }); k.barrel({ at: [6.6, 4.2] });
k.bench({ at: [0, -7], rotY: 0 }); k.bench({ at: [0, 7], rotY: 180 });
for (const at of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) k.lampPost({ at, light: false });
// houses around the square, doors facing it
k.house({ at: [-16, -4], rotY: 90 }); k.house({ at: [-16, 6], rotY: 90, roof: 'hip' }); k.house({ at: [16, -4], rotY: -90, chimney: true }); k.house({ at: [16, 6], rotY: -90 }); k.house({ at: [0, -17], w: 9, rotY: 0, chimney: true });
game.scatter(i => k.tree({ kind: 'round', h: 6 + i % 2 }), { count: 8, area: [-28, -28, 28, 28], only: 'grass', avoid: ['House_*', 'Plaza'], margin: 2, spacing: 5, seed: 8 });
const sun = new THREE.DirectionalLight('#fff4e0', 3); sun.name = 'Sun'; sun.position.set(20, 40, 25); sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
sun.shadow.camera.left = sun.shadow.camera.bottom = -35; sun.shadow.camera.right = sun.shadow.camera.top = 35; scene.add(sun);
```
Hero shot: about `[16, 9, 22]` toward `[0, 1, 0]`.
