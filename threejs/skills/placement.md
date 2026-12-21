---
name: placement
description: Put things in the right place first time: game.placeOn, game.stack, game.beside, game.scatter, surface tags, and the placement list of look.
---
# Placement: on the ground, on top, beside, never inside

Never work out `y` by hand on terraces, slopes or stacked parts. Build the object anywhere, then put it down with a
helper. Every helper takes an object or its name and moves the whole object, wherever its origin is.

```js
game.placeOn(tree);                       // down (or up) onto whatever is under it, at its own x, z
game.placeOn(tree, [12, -30]);            // go to x 12, z -30 first, then onto the surface there
game.placeOn(lamp, 'Dock_1');             // onto that object (its top, at the lamp's x, z)
game.stack(roof, walls);                  // roof's bottom on walls' top, 2 mm apart so the faces do not flicker
game.stack(chimney, 'House_1', 0.002, { center: true });
game.beside(boat, 'Dock_1', { side: 'x+', gap: 0.4, on: 'water' });  // next to the dock, on the water (a surface kind or an object name)
game.beside(bench, 'House_1', { side: 'z-', gap: 0.5, along: 0.25 }); // along: -0.5 .. 0.5 slides it along that side
game.surfaceAt(x, z);                     // { y, object, surface } under a point, or null
```
Sides: `'x+'`, `'x-'`, `'z+'`, `'z-'`. Each helper returns `{ y, on, surface }` so a script can print where the thing landed.

**Say what each surface is.** `game.tagSurface(mesh, 'grass')` (or `mesh.userData.surface = 'grass'`): `grass`, `road`,
`water`, `dock`, `stairs`, `building`. Names help too (`Road_1`, `Water`, `Terrace_2`, `Dock_1`), but a tag is certain.

**Many things at once: scatter.** It only uses free spots: on the surface kinds you allow, outside the footprints you
list, and apart from each other.
```js
const made = game.scatter((i) => makeTree('Tree_' + i), {
  count: 40, area: [-40, -60, 40, -20],          // minX, minZ, maxX, maxZ
  only: 'grass',                                  // never on roads, water, docks, stairs or roofs
  avoid: ['House_1', 'House_2', 'Road_1', [0, -16, 6, -8]],  // objects, names or [minX, minZ, maxX, maxZ]
  margin: 1, spacing: 2.5, seed: 3 });
print(made.placed.length, 'placed,', made.skipped, 'had no free spot');
```

**Plan the map first.** For a scene with several areas call the `layout` tool with the zones (land and water first,
then roads, buildings, docks, tree areas). It answers with what cannot work. Then build from it:
`const z = game.zone('Terrace_2')` gives `{ x, z, w, d, y, center, area }`; `area` fits `game.scatter`.

**Order that works.** Ground and terraces first (tag them), then roads, water and docks (tag them), then buildings with
`placeOn`, roofs and chimneys with `stack`, boats and carts with `beside`, trees and rocks last with `scatter`.

**The picture.** In a big scene `look` shows the main view with small views from above and the other side under it,
and a close-up of what a check flagged. Read the labels on the picture.

**The check.** Every `look` returns a `placement` list: floating, sunk, a loose part, under or inside another object,
on the wrong kind of surface, each with the object's name and the fix. `look` with `fix_placement: true` puts floating
and sunk things onto their surface and loose parts back on; move the rest with `game.beside` or `game.placeOn`.
Ticking a stage in the progress note runs the same check: with open findings the stage stays open and the answer
lists them, so fix them and tick again. A finding that is
meant (a ship that is sinking) gets a line in the note: `Intended: Ship_1, it is sinking`.
