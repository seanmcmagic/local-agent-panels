---
name: modeling
description: Building clean, good-looking models from shapes: silhouette, the right geometry, bevels, joints, checks.
---
# Clean models

A model reads well when its **outline** is right, its **sizes are real** and its parts **meet cleanly**. Detail comes last.

**1. Plan in real metres first.** Write the main sizes before any code: a person is 1.75 m, a door 2.0 x 0.9 m, a mug
0.1 m, a car 4.5 x 1.8 x 1.4 m. List the 3 to 6 big parts and how they connect. Build big parts first; check with `look`.

**2. Pick the shape that matches the part.** Boxes everywhere look like toys.
| Part | Use |
|---|---|
| anything round in profile: bottle, glass, vase, tower, lamp, pawn, wheel hub | `LatheGeometry(points, 48)`: spin a 2D profile |
| flat outline with thickness: sign, gear, logo, leaf, door panel | `ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize, bevelThickness, bevelSegments: 2 })` |
| boxes that should look made, not blocky: crate, phone, furniture | the rounded box below (bevel 2 to 5 % of the size) |
| cables, webs, pipes, handles, rails | `TubeGeometry(new THREE.CatmullRomCurve3(points), 64, radius, 8)` |
| limbs, fingers, bottles' necks | `CapsuleGeometry(r, length, 4, 12)` |
| rocks, blobs | `IcosahedronGeometry(r, 1)` with `flatShading: true`, scaled unevenly |

```js
// rounded box (core three.js only, so it also works in the exported game)
function roundedBox(w, h, d, r = Math.min(w, h, d) * 0.08) {
  const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 6 });
  g.center(); return g;
}
```

```js
// lathe: list (radius, height) points from the bottom up, outside then back down the inside for hollow things
const glass = new THREE.LatheGeometry([[0,0],[0.035,0],[0.036,0.004],[0.005,0.012],[0.004,0.09],[0.012,0.1],
  [0.04,0.13],[0.045,0.2],[0.042,0.2],[0.037,0.135],[0.0,0.115]].map(([r, y]) => new THREE.Vector2(r, y)), 48);
```

**3. Joints and pivots.** Anything that moves must turn around its joint, not its middle. three.js r188 has
`object.pivot`: the point (in the object's own coordinates) that rotation and scale turn around. It is saved with the
scene, so undo and the exported game keep it:
```js
const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.5, 4, 12), suit);  // 0.6 long, centred
arm.name = 'armL'; arm.position.set(-0.23, 1.12, 0);   // centre of the arm: its top sits at the shoulder (y 1.42)
arm.pivot = new THREE.Vector3(0, 0.3, 0);              // turn around the top end = the shoulder
body.add(arm);
// later: byName('armL').rotation.x = Math.sin(t * 6) * 0.8;   // swings from the shoulder
```
For a limb with several parts (upper arm + forearm + hand), use a `THREE.Group` per joint instead, placed at the
joint, with the parts offset inside it, so the forearm follows the upper arm.
Name the root group after the thing (`spider`, `car`) and the joints after their role (`armL`, `wheelFR`). Put the root's
origin at the feet or the bottom centre, so `position.y = 0` stands it on the ground.

**4. Character proportions** (stylised, about 1.75 m): head 0.25 to 0.3 tall (bigger reads cuter), shoulders 0.45 wide,
torso 0.55, legs 0.85 (hip at y 0.9), arms reach mid-thigh. Hands and feet slightly large. Eyes on the front of the head,
just proud of the surface (+0.005 m), never inside it.

**5. Parts must meet, not float or fight.** Sink joined parts into each other by 1 to 2 cm, so there are no gaps. Never
put two surfaces in the same place (they flicker): offset decals, stripes and windows by 0.005 m off the face.

**6. Materials.** 3 to 5 colours per model, from one palette. `MeshStandardMaterial`: `roughness` 0.3 to 0.9 (nothing is
perfectly 0 or 1), `metalness` 1 only for bare metal. Glass: `MeshPhysicalMaterial({ transmission: 1, roughness: 0.05,
thickness: 0.01 })`. Glow (windows, eyes, lamps): `emissive` + `emissiveIntensity` 1 to 3. Use `flatShading: true` for a
faceted low-poly look, smooth for everything made or organic. Do not mix the two on one model.

**7. Detail where the eye goes.** A few small parts beat many: a trim line, a bevelled edge, a handle, a seam, bolts on
a corner. Give the face, the front of a vehicle and the top of a building the detail; keep the back simple.

**8. Keep the mesh count low.** Repeat identical things with one `THREE.InstancedMesh` (windows, trees, bolts,
lamp posts) instead of hundreds of meshes, and share one material between parts of the same colour. Aim for under
~300 meshes in a whole scene.

**9. Check from three sides before moving on.** `look` from the front, from the side and from above at 45°
(`camera_position` + `target`). Look for: gaps, parts poking through, wrong proportions, flicker, one flat colour.
Fix, then look again. Say in one plain sentence what you checked.

**Common mistakes:** everything a box; real-world scale ignored (a 5 m mug); parts floating 1 cm apart; pivots at the
part's centre so limbs spin in place; eyes inside the head; 20 colours; detail spread evenly so nothing stands out.
