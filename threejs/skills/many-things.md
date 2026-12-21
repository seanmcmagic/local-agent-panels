---
name: many-things
description: Hundreds of the same object without slowing down: one InstancedMesh instead of many meshes, the 500-object rule, perf_check
---

# Many of the same thing

Every separate mesh costs a draw call. Around 500 separate meshes a scene starts to feel slow, whatever they
are. A forest, a crowd of crates, a field of grass or a wall of bricks should be **one** object drawn many times.

**Rule:** more than about 50 copies of the same shape, use `InstancedMesh`. Under that, plain meshes or
`game.kit` are fine.

```
const geo = new THREE.ConeGeometry(0.8, 2.4, 6);
const mat = new THREE.MeshStandardMaterial({ color: "#2f6b3a" });
const trees = new THREE.InstancedMesh(geo, mat, 300);
trees.name = "Pines"; trees.castShadow = true;
const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
for (let i = 0; i < 300; i++) {
  p.set((Math.random() - 0.5) * 80, 1.2, (Math.random() - 0.5) * 80);
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28);
  const k = 0.7 + Math.random() * 0.6; s.set(k, k, k); p.y = 1.2 * k;
  trees.setMatrixAt(i, m.compose(p, q, s));
}
trees.instanceMatrix.needsUpdate = true;
scene.add(trees);
```

- Different colours per copy: `trees.setColorAt(i, new THREE.Color(...))`, then
  `trees.instanceColor.needsUpdate = true`.
- A thing made of two shapes (trunk and crown) is two `InstancedMesh` objects using the same positions.
- To move one copy later: `getMatrixAt(i, m)`, change it, `setMatrixAt(i, m)`, `needsUpdate = true`.
- The copies share one name and one bounding box: placement checks treat the whole set as one object.

Other easy wins, in order of effect:

1. Fewer segments on round shapes: a far-away cylinder needs 8 to 12, not 64.
2. Only one or two lights cast shadows; small things do not need `castShadow`.
3. Reuse one geometry and one material for look-alike objects instead of making new ones in a loop.

Measure, do not guess: `perf_check` gives frames per second, draw calls, triangles and the five heaviest objects.
