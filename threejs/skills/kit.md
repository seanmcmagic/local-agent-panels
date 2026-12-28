---
name: kit
description: Ready-made blocks at real sizes: game.kit.house (correct roof), tree, terrace, road, dock, boat, fence, lampPost, bench, crate, barrel, well, rock, bush.
---
# Building blocks: game.kit

Start from blocks instead of loose boxes. Each call returns a named group that is already in the scene, at a real
size, standing on its base. `at: [x, z]` puts it on whatever surface is under that spot. `print(JSON.stringify(game.kit.list()))` shows every block and its options.

```js
const k = game.kit;
k.terrace({ name: 'Terrace_1', w: 44, d: 14, h: 1.5, z: -12 });      // a grass block, top at y + h
k.road({ from: [-20, -8], to: [20, -8], width: 4 });                 // lies on the surface under it
k.house({ at: [-14, -14], roof: 'gable', chimney: true, rotY: 90 }); // door on +z before rotY; roof: gable | hip | flat
k.dock({ name: 'Dock_1', at: [0, -5], length: 12 });                 // runs along +z from `at`, deck 0.8 m over water at y = 0
const boat = k.boat();  game.beside(boat, 'Dock_1', { side: 'x+', gap: 0.4, on: 'water' });
game.scatter(i => k.tree({ kind: i % 2 ? 'pine' : 'round', h: 5 + i % 3 }),
  { count: 20, area: [-21, -46, 21, -6], only: 'grass', avoid: ['House_*', 'Road_1'], spacing: 3 });
k.pool({ at: [0, 0], w: 4, d: 3, floor: [9, 8] });                    // sunk into the floor and brings that floor: add no other floor over it
k.lampPost({ at: [-6, -10] });  k.bench({ at: [6, -10] });  k.well({ at: [-3, -30] });  k.fence({ from: [12, -20], to: [20, -20] });
```
Change a block after making it: recolour (`byName('House_1_roof').material.color.set('#345')`), scale the group, add
parts to it. Build your own shape only when no block fits, and then use `game.size('door')` for its size.
A roof has its ridge over the middle of the house: never tilt two slabs so they are highest at the eaves.
