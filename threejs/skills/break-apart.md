---
name: break-apart
description: Break any object into pieces with game.breakApart - crates, barrels, walls, windows, vases, ships. Real cuts through the model (Voronoi fracture); pieces fly, fall, float on the sea, and everything is whole again at the next run.
---
# Break things apart

Words for this: Voronoi fracture, destruction, debris. One call at the moment it should break:

```js
// tested: break
const crate = byName( 'crate' );
let broken = false;
onFrame( async () => {
  if ( ! game.playing || broken || ! crate || ! game.key( 'e' ) ) return;
  broken = true;
  await game.breakApart( crate, { at: [ crate.position.x, 0.5, crate.position.z ], force: 4 } );
} );
```

- `game.breakApart( object, { pieces: 18, at, force: 4, velocity, style, seconds: 12 } )`. `at` is where it was hit: small pieces there, bigger ones further away. `velocity` `[ x, y, z ]` throws all pieces along, for something that was moving.
- `style`: `wood` gives long splinters, `stone` gives lumps, `glass` gives flat shards. Left out, it is chosen from the object's name, so give names like "wine barrel" or "glass window".
- `seconds: 0` leaves the pieces lying there. Otherwise they shrink away, which keeps the game fast.
- It answers `{ pieces, restore() }`. Stop and a new run make everything whole again by themselves: do not delete the object.
- One object, not a whole scene: 10 to 30 pieces is right. The first break of a heavy model takes a moment (0.1 s for 10,000 triangles).
- Pieces do not push the player or each other. For a tower of blocks that has to tumble, use guide `physics`.
- On a sea from `game.ocean`, wood floats and stone sinks.
