---
name: sculpt
description: Drawn (anime, cartoon) people and organic shapes made of numbers: game.sculpt.person (body, face, hair, clothes, coat, walk), smooth bodies from cross-sections, limbs, cloth, drawn (anime) look.
---
# game.sculpt: models made of numbers

This is the **drawn** look (anime, cartoon). For a realistic person use `game.realPerson`, guide `real-person`.

Never build a person from capsules, spheres and boxes. One call makes a whole grown person with a skeleton, a face, hair, clothes
and a walk whose feet do not slide. Give only what is different from the default.

```js
const p = game.sculpt.person( {
  name: 'Keeper', height: 1.8, at: [ 0, 0 ], rotY: 0, skin: '#e8b795',          // faces +z
  face: { eyes: '#3f7fd0', brow: '#3a2a20', smile: 0.3, tilt: 4, size: 1.1 },   // tilt: eye corners up (minus: down)
  hair: { color: '#3a2a26', tip: '#8a5a3a', length: 1.30, bangs: 1.595 },       // length and bangs: the y where it ends
  wear: [                                                                       // inside first, each a little further out
    { on: 'torso', name: 'shirt', from: 1.02, to: 1.44, out: 0.006, color: '#e9e2d0' },
    { on: 'arms', name: 'shirtSleeve', from: 0, to: 0.92, out: 0.007, color: '#e9e2d0' },
    { on: 'torso', name: 'trousers', from: 0.835, to: 1.035, out: 0.008, color: '#2d3a55' },
    { on: 'legs', name: 'trouserLeg', from: 0, to: 0.96, out: 0.008, color: '#2d3a55' },
    { on: 'torso', name: 'belt', from: 0.985, to: 1.02, out: 0.014, color: '#6b4427' },
  ],
  shoes: { color: '#3b2f33', sole: '#17151b', trim: '#8a6a3a', high: 0.36 },    // high: top of the boot, 0 = low shoe
  gloves: false,                                                                // or a colour
  coat: { color: '#c8553d', trim: '#f0dfb8', length: 0.42 },                    // or leave out. length: y of the hem. closed: true = buttoned up
} );
p.speed = 0;                                     // real m/s at any height: 0 stands and breathes, 1.4 walks, 3.8 runs. Your own code moves p.object at this same speed
onFrame( ( t, dt ) => p.update( dt ) );          // { forward: true } also moves it along its own front
// only when it should walk about: p.walk( [ [ 0, 3 ], [ 0, -3 ] ], { speed: 1.4 } ) goes from place [x, z] to place, turning by itself, round and round. loop: false stops at the last
```
**Heights on the 1.7 m body** (all tables use these; `height` scales afterwards): sole 0, knee 0.50, crotch 0.84, hip 0.92,
waist 1.08, chest 1.27, shoulder 1.37, neck 1.44, chin 1.48, eyes 1.57, top 1.70. Hair length: 1.50 bob, 1.38 shoulder,
1.05 long. Limbs in `wear` go from 0 (shoulder, hip) to 1 (wrist, ankle). Short sleeves: `to: 0.35`. Shorts: `to: 0.3`.
Bare skin shows wherever nothing is worn, also under an open coat: every time give a torso shirt, torso trousers and leg trousers. Shirt `from` lies
below trousers `to`, so no gap opens. A coat, closed or open, is always `coat`: it moves out of the way of the legs. A skirt of your own
hung on the Hips does not, and the thighs come through it. Tall boots: `high: 0.45`; trousers go inside them by themselves.
Leg trousers end at `to: 0.96`; 0.8 leaves bare ankles above low shoes.
**Older people and men:** `face: { age: 55, moustache: '#8a8a88', beard: true, blush: false }`. `age` (18 to 100) draws the lines and smaller eyes; `moustache` and `beard` take a colour or true.
Never put boxes in front of the face. Short hair: `length: 1.56, side: 1.56`. **Apron:** `apron: '#ffffff'` or `{ color, length: 0.58 }` (y of the hem), never a `wear` layer, which would look like a swimsuit.

**Another build:** change a table, do not scale the group. Copy, change, pass it back:
```js
const T = structuredClone( game.sculpt.tables );
for ( const r of T.torso ) if ( r[ 0 ] > 1.05 && r[ 0 ] < 1.40 ) { r[ 1 ] *= 1.16; r[ 2 ] = Math.min( r[ 2 ], 0.095 ); } // broad, flat chest
game.sculpt.person( { tables: T, ... } );
```
A torso, skull or coat row is `[ y, halfWidth, front z, back z, power ]` (power 2 = oval, 4 = nearly a box). An arm or leg
row is `[ x, y, z, radiusAcross, radiusDeep ]` for the left side; the right side is mirrored.

**Add things** with a bone and a place on the standing body; it then moves with the body:
`p.attach( 'Head', hat, [ 0, 1.70, -0.01 ] )`, `'Chest'` badge or backpack, `'Hips'` pouch, `'HandR'` tool at `[ -0.50, 0.87, 0 ]`.
Bones: Hips Spine Chest Neck Head, ArmL ForeL HandL, ThighL ShinL FootL ToeL (and R). The head is drawn 1.12 times larger (`headScale`: 0.8 to 3).
`p.poseAt( 0.2, 1.4 )` holds one moment of the walk. `p.object` is the whole figure (a Group).
In another script: `const p = game.sculpt.get( 'Keeper' )` (byName gives only the Group). `p.stop()` ends a walk. Put person(), walk() and onFrame in one saved script.
**To change something, call person() again with the same `name`:** the new figure takes the old one's place, nothing to remove first.

**Anything else that is smooth** (animal, vase, creature, vehicle body): the same tools without a person.
```js
const S = game.sculpt;
const body = new THREE.Mesh( S.skin( [ [ 0, 0.2, 0.3, -0.3 ], [ 0.4, 0.35, 0.5, -0.5 ], [ 0.7, 0.15, 0.2, -0.2 ] ] ), S.toon( '#8fb7a0' ) ); // rings, bottom to top
const tail = new THREE.Mesh( S.tube( [ [ 0, 0.4, -0.5, 0.08 ], [ 0, 0.6, -0.8, 0.05 ], [ 0, 0.9, -0.9, 0.01 ] ] ), S.toon( '#8fb7a0' ) );   // path + radius
S.ink( body ); S.ink( tail );   // the drawn line around it
```
`S.toon( color )` is the two-tone drawn look, `finish: 'real'` in person() gives normal materials without lines.
Drawn colours need a lamp: person() adds one when the scene has none, and it goes away when you add your own.

**All other settings** (a wrong value gives an error that says what it must be; a name that does not exist comes back in `settings_ignored`):
hair `bangs: false`, `bangCount` 9, `locks` 15 (behind), `volume` 0.013 (to 0.035), `side` 1.44 (y where the side locks end), `part` (-0.06 to 0.06); coat `length` 0.05 (floor) to 1.3,
`open` (half the gap in degrees), `folds` 0.007, `collar: false`, `sleeves: { to, out, cuff }` or false; face `lip`, `blush`, `gap`, `eyeY`, `line`;
wear `side: 'L'`, `tip` (second colour at the end); `line: false` or `{ color, width: 0.0022 }`; `light: false` = no lamp of its own;
`gait: { walk: { cycle, duty, lift, strike, push, lean, swing, bend, twist, bob }, run: { ... } }`: `lift` 0.075 m, `lean` 2, `swing` 24 and `bend` 14 degrees are the useful ones.

**Check:** `look` from the front, the side and the back, once with `p.poseAt( 0.36, 1.4 )`.
