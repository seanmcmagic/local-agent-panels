---
name: example-campsite
description: Worked example, tested: a small campsite with a hand-built tent and fire at real sizes, log seats beside the fire, trees scattered clear of the camp.
---
# Worked example: campsite

A small scene needs no layout. Hand-built parts take their sizes from `game.size`, and everything is put down with a helper.

```js
const k = game.kit, M = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const add = (parent, name, geo, color, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, M(color)); m.name = name; m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
const ground = add(scene, 'Ground', new THREE.BoxGeometry(40, 0.4, 40), '#5d8a3c', 0, -0.2, 0); game.tagSurface(ground, 'grass');
// tent: a prism 1.6 m high (game.size('tent').typical), ridge over the middle
const tent = new THREE.Group(); tent.name = 'Tent'; scene.add(tent);
const th = game.size('tent').typical, tri = new THREE.Shape(); tri.moveTo(-1.3, 0); tri.lineTo(1.3, 0); tri.lineTo(0, th); tri.closePath();
const canvas = add(tent, 'Tent_canvas', new THREE.ExtrudeGeometry(tri, { depth: 3, bevelEnabled: false }), '#e0a84a', 0, 0, -1.5);
tent.rotation.y = 0.6; game.placeOn(tent, [-3, -1.5]);
// fire: stones in a ring, three logs, a flame; built as one group and put down once
const fire = new THREE.Group(); fire.name = 'Campfire'; scene.add(fire);
for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; add(fire, 'Campfire_stone_' + i, new THREE.DodecahedronGeometry(0.14), '#8a8a86', Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55); }
for (let i = 0; i < 3; i++) { const l = add(fire, 'Campfire_log_' + i, new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), '#6b4a2b', 0, 0.12 + i * 0.02, 0); l.rotation.set(Math.PI / 2, 0, i * Math.PI / 3); }
const flame = add(fire, 'Campfire_flame', new THREE.ConeGeometry(0.22, 0.6, 8), '#ff9a2e', 0, 0.5, 0); flame.material.emissive = new THREE.Color('#ff6a00'); flame.castShadow = false;
const glow = new THREE.PointLight('#ff9a4a', 8, 10, 2); glow.name = 'Campfire_glow'; glow.position.y = 0.7; fire.add(glow);
game.placeOn(fire, [0.5, 0.5]);
// two log seats beside the fire, on the ground
for (const [i, side] of ['x+', 'z+'].entries()) { const s = add(scene, 'Log_seat_' + (i + 1), new THREE.CylinderGeometry(0.22, 0.22, 1.4, 10), '#7b5a36'); s.rotation.z = Math.PI / 2; if (side === 'z+') s.rotation.y = Math.PI / 2; game.beside(s, 'Campfire', { side, gap: 0.6 }); }
// trees around, clear of the camp
game.scatter(i => k.tree({ kind: 'pine', h: 5 + i % 4 }), { count: 9, area: [-16, -16, 16, 16], only: 'grass', avoid: ['Tent', 'Campfire', 'Log_seat_*', [-6, -5, 4, 4]], margin: 1, spacing: 4, seed: 3 });
const sun = new THREE.DirectionalLight('#ffe9c4', 2.5); sun.name = 'Sun'; sun.position.set(12, 18, 8); sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun);
```
Hero shot: low and close, about `[7, 2.5, 8]` toward `[-1, 0.8, -0.5]`.
