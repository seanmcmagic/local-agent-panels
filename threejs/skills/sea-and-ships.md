---
name: sea-and-ships
description: A real sea in one call, game.ocean - waves you can set from calm to storm, foam, shallow water round islands, ships and boats that ride the waves (game.float) and leave a wake. For any harbour, island, pirate, fishing or boat game.
---
# Sea and ships

Words for this: Gerstner waves, foam (Jacobian), depth absorption, buoyancy, wake. All of it is two calls, in a saved script:

```js
// tested: sea
await game.look( 'real', { hour: 16, weather: 'clear', genre: 'adventure' } );
await game.ocean( { waves: 'breezy' } ); // calm, breezy, rough, storm, or the height in metres
const boat = byName( 'boat' );
if ( boat ) await game.float( boat );
```

- **Order:** models first, then `game.ocean`, then `game.float` for everything that swims. Run it again after adding a boat.
- The sea is endless and lies at height 0 (`level` changes it). Do not make a water plane, `Water` or waves of your own as well.
- **Islands and beaches:** ground that goes from above the water to below it, at least 5 m deep at its edge. Water is clear and turquoise where it is shallow, and foam runs along the shore by itself. A flat ground plane at height 0 hides the sea: leave it out.
- `game.ocean( { waves, wind: 30, level: 0, color: '#0a3d52', shallow: '#2fa79a', foam: 1 } )`. `wind` is where the waves run to in degrees: 0 is +z, 90 is +x.
- `game.float( boat, { depth: 0.5, steady: 0.3 } )`: `depth` is how many metres are under water, `steady` 0 to 1 makes it lean less.
- **Steering:** change `boat.position.x`, `boat.position.z` and `boat.rotation.y` as always. Height, pitch and roll belong to the water. The wake comes by itself when it moves.
- **Forward:** models lie along x or z, and the bow can be at either end. `const f = await game.float( boat )` knows the hull: `f.sail( speed * dt )` in `onFrame` moves it lengthwise, `f.sail( - speed * dt )` the other way. Look once which end is the bow, then keep that sign.
- **How high is the water here?** `game.sea.height( x, z )`; how deep: `game.sea.depth( x, z )`. For swimming, a fishing float, or a splash.
- Somebody on deck: `boat.add( person )`, so that they move with the boat.
- A dock or pier stands still: do not float it.
- Ponds, rivers and puddles: not this. Puddles come with rain in the real look; for a pond see guide `sky-and-water`.
