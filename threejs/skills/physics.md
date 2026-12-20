---
name: physics
description: Real physics with Rapier through game.physics(): falling, stacking, knocking over, bouncing, a walking character with collisions.
---
# Physics (Rapier)

`const physics = await game.physics()` gives the scene one physics world (Rapier, bundled, works offline and in
exports). It **only runs in play mode**: in edit mode things stay where you put them, and Stop puts every body back
where it was when Play was pressed. Put physics in a **saved script** (`script: "physics"`): bodies are rebuilt when
scripts run again. Units: metres, kilograms, seconds; gravity is -9.81.

| Call | What |
|---|---|
| `physics.ground()` | an endless flat floor at y = 0 (`{ y: 2 }` for another height) |
| `physics.fixed( obj )` | static collider shaped like the object (walls, ramps, platforms, level meshes) |
| `physics.dynamic( obj, { mass: 1 } )` | falls, tumbles, gets pushed; the mesh follows the body. Options: `bounce` 0-1, `friction` 0-1, `damping`, `ccd: true` for fast balls, `lockRotation: true`, `shape: "box"/"ball"/"capsule"` |
| `physics.kinematic( obj )` | moved by your code (moving platforms, doors); pushes dynamic bodies |
| `physics.impulse( obj, [x, y, z] )` | a kick (mass x speed); `physics.velocity( obj )` reads it, `physics.velocity( obj, [x,y,z] )` sets it |
| `physics.teleport( obj, [x, y, z] )` | move a body and stop it (respawn) |
| `physics.onHit( obj, ( other ) => ... )` | called when it starts touching something (`other` is the object or null for the ground) |
| `physics.raycast( from, dir, max )` | first thing hit: `{ object, point, distance }` or null |
| `physics.character( player )` | a walking character: `ctl.move( dx, dz )` each frame, `ctl.jump( 6 )`, `ctl.grounded` |
| `physics.remove( obj )` | take a body out (an object that was destroyed or collected) |
| `physics.has( obj )` | true once the object has a body (do not test `obj.userData.physics`) |

Shapes come from the geometry: box, sphere, cylinder, cone and capsule meshes get exact shapes; groups get one shape per
part; other meshes a convex hull (moving) or their exact triangles (fixed). Make the mesh first, at its start position,
then add its body.

```js
// tested: crates
const physics = await game.physics();
physics.ground();
const wood = new THREE.MeshStandardMaterial( { color: '#b07a3c' } );
for ( let row = 0; row < 4; row ++ ) for ( let i = 0; i < 4 - row; i ++ ) {
  const n = 'crate_' + row + '_' + i;
  let c = byName( n );
  if ( ! c ) { c = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), wood ); c.name = n; c.castShadow = true; c.position.set( i - ( 3 - row ) / 2, 0.5 + row, 0 ); scene.add( c ); }
  physics.dynamic( c, { mass: 1 } );
}
let ball = byName( 'ball' );
if ( ! ball ) { ball = new THREE.Mesh( new THREE.SphereGeometry( 0.4 ), new THREE.MeshStandardMaterial( { color: '#dd3333' } ) ); ball.name = 'ball'; ball.position.set( 0, 2.5, 6 ); scene.add( ball ); }
physics.dynamic( ball, { mass: 8, ccd: true } );
game.hits = 0;
physics.onHit( ball, ( other ) => { if ( other && other.name.startsWith( 'crate' ) ) game.hits ++; } );
game.onPlay( () => physics.impulse( ball, [ 0, 0, -150 ] ) ); // throw it at mid-stack when play starts (8 kg x 19 m/s)
```

A walking character (walls block it, it climbs small steps and slopes, falls and jumps):
```js
// tested: character
const physics = await game.physics();
physics.ground();
let wall = byName( 'wall' );
if ( ! wall ) { wall = new THREE.Mesh( new THREE.BoxGeometry( 6, 3, 0.5 ), new THREE.MeshStandardMaterial( { color: '#888' } ) ); wall.name = 'wall'; wall.position.set( 0, 1.5, -6 ); scene.add( wall ); }
physics.fixed( wall );
let p = byName( 'player' );
if ( ! p ) { p = new THREE.Group(); p.name = 'player'; const body = new THREE.Mesh( new THREE.CapsuleGeometry( 0.3, 1.2 ), new THREE.MeshStandardMaterial( { color: '#3a6ad3' } ) ); body.position.y = 0.9; p.add( body ); scene.add( p ); }
const ctl = physics.character( p ); // capsule sized to the object; its origin stays at the feet
onFrame( ( t, dt ) => {
  if ( ! game.playing ) return;
  const v = game.moveVector( camera ); // world-space direction from keys or gamepad
  ctl.move( v.x * 5 * dt, v.z * 5 * dt );
  if ( game.key( ' ' ) ) ctl.jump( 6 );
} );
```
With a game-mode rig (`third-person-camera`, `mode-first-person` etc.) let the rig keep the camera, and replace the rig's own position update with
`ctl.move(...)`. Moving the object yourself does not move its collider: always move characters through `ctl.move`.

Tips: keep each floor or ground box under about 400 m wide (much wider boxes let a character sink through; `ground()`
is already safe). Very thin or very fast objects: `ccd: true`. A stack that wobbles on its own: raise `friction` to
0.8 and keep sizes near real (0.2-5 m). Count what fell with positions in `game.playtest` watches, e.g.
`"byName('crate_3_0').position.y"`. Score on `game.hits`. Official examples: `docs({ query: "rapier", kind: "example" })`
(they use three's `RapierPhysics` helper; here use `game.physics()`, which steps with play mode and resets on Stop).
