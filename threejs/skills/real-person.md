---
name: real-person
description: Realistic people in one call: game.realPerson (sex, age, build, ancestry, hair, clothes, mood). They breathe, blink, walk, run, carry things. For cooks, guards, crowds, the player.
---
# game.realPerson: realistic people

One call makes a whole dressed grown person with a face, real hair, hands and a walk. Never build a person from capsules or boxes, and never
look for a downloaded one first. Give only what matters; everything left out is chosen from the name, always the same for the same name.

```js
const cook = game.realPerson( {
  name: 'Cook', sex: 'male', age: 54, build: 'heavy', clothes: 'cook', hair: 'receding grey', moustache: true, mood: 'tired',
  at: [ 0, 0 ], rotY: 0,          // [ x, z ] or [ x, y, z ]; faces +z, rotY in radians
} );
```
They stand, breathe, blink and look about **by themselves**: no onFrame, no lamp, no material needed. Use it at once, `await` is not necessary.

| setting | values |
|---|---|
| sex | male, female |
| age | 18 to 95 (grown people only) |
| build | slim, average, athletic, stocky, heavy |
| ancestry | white, black, asian, middle eastern, or a mix `{ white: 1, asian: 1 }` |
| clothes | casual, t-shirt, sweater, shirt, striped shirt, jacket, shorts, suit, skirt, sport, overalls, office, cook, waiter, nurse, mechanic, farmer, guard, swimsuit, bikini (both barefoot; a man gets trunks). With mature mode on also: underwear, lingerie (dark, with trim; a woman also gets thigh-high stockings), nude. Colours: `top`, `bottom`, `stockings` |
| top, bottom, shirt | a colour for that part: `top: '#7d2f2b'` |
| apron | true, a colour, or `{ color, length }` (y of the hem). cook and waiter have one |
| shoes | brown, black, trainers, boots, or a colour |
| hair | words: `'short grey'`, `'blonde bob'`, `'curly'`, `'bald'`; styles: crop, buzz, receding, bald, none, swept back, side part, pixie, bob, shoulder, long, curly; or `{ style, color, length, grey }` |
| beard, moustache, stubble | true, or 0 to 1 |
| mood | calm, happy, smile, sad, angry, surprised, tired, worried, gasp, strain; with mature mode on also sultry, bliss (on realistic faces and on drawn anime faces alike) |
| arms | down, hold, upright, carry, point, raise, wave, talk, hips, reach, embrace, or `{ right: 'hold', left: 'down' }` |
| skin, eyes | a word (pale, light, olive, tan, brown, dark; brown, blue, green, hazel, grey) or a colour. Only when asked for |
| height | 1.4 to 2.1 m |
| face | any number: another number is another face |
| style | `'anime'`: the same body, clothes and poses with a drawn anime head and hair. Hair colours may be bright: pink, blue, purple, lavender, green, teal, mint, orange, or `{ style: 'long', color: '#ff66aa' }`. Use this for anime people, not game.sculpt.person, when they must sit, lie, touch or be undressed |

A wrong value gives an error that says what it must be; a setting that does not exist comes back in `settings_ignored`.
There is no hat, dress, armour, robe, shoulder straps, lace pattern, heels or jewellery. Make a hat yourself and attach it.

**Say only what is there.** Underwear and swimwear are plain and strapless: briefs, and for a woman a top over the chest. A recoloured outfit is still that outfit: black `casual` is a black T-shirt and trousers, not lingerie. If the user asks for clothes that are not in the list, use the nearest and tell them in one sentence which one you used and what is missing. Do not build hair or clothes from boxes and capsules on a realistic person.

**Walking**
```js
cook.walk( [ [ 0, 3 ], [ 0, -3 ] ], { speed: 1.35 } );   // from place [ x, z ] to place, round and round; loop: false stops at the last; cook.walking is true while they go
cook.stop();
```
**The player, or anyone your own code moves:** set the speed you move them at, and the legs follow. The feet do not slide.
```js
const p = game.realPerson( { name: 'player', clothes: 'jacket' } );
onFrame( ( t, dt ) => { const m = game.moveVector(), v = m.length() * 1.6; p.speed = v;         // 1.4 walks, 3.8 runs
  if ( v > 0.05 ) { p.object.rotation.y = Math.atan2( m.x, m.z ); p.object.position.addScaledVector( m, 1.6 * dt ); } } );
```
**Carrying:** `cook.attach( 'HandR', pan, [ 0, 0, 0 ] )`. Bones: Head (on top of it), HandR, HandL (in the palm), Chest, Back, Hips, FootL, FootR.
The three numbers are metres from there: x to their left, y up, z ahead. A thing longer than the hand: put its handle at the origin of its Group.
To move it afterwards set `pan.position` to three new numbers of the same kind.
**A hat or cap:** build it with its lower rim at y = 0 and a radius of 0.105, then `cook.attach( 'Head', hat, [ 0, -0.07, 0 ] )` (0 is the top of the head).
**Arms:** `cook.arms( 'hold' )` lifts the right hand: a torch or tool in HandR then points ahead (build it along +z, the grip at 0, 0, 0). `'upright'` is for what stands
in the hand: a mug, umbrella, flag, sword (build it along +y). `'carry'` both forearms with the palms up (a tray, a box: attach its underside to HandR with x = 0.2), `'point'`, `'raise'`, `'wave'`, `'talk'` (moving hands, for
people in conversation), `'hips'`, `'down'`. Never turn bones yourself; the person moves them every frame.

**With mature mode (18+) off** these work: pair `'embrace'`, `'kiss'`, `'side'`, `'beside'`; every circle; motion `'bounce'`, `'rock'`, `'sway'`, `'breathe'`. The other ways of pair, `trio`, the motions `'grind'`, `'thrust'`, `'ride'`, the moods `'sultry'`, `'bliss'` and a hand on `'bottom'` give an error that says so: use one of those that work, and tell the user in one sentence that the switch is in Settings.

**Two people together, in one call (use this first):** `game.realPerson.pair( a, b, how, { at: [ x, z ], rotY: 0, up: 0, seat: 0.45, motion: 'bounce' } )` places both, poses them and puts their hands on each other. how: `'embrace'` (standing), `'kiss'` (standing close, heads tilted to each other), `'lap'` (a sits, b on a's lap face to face), `'recline'` (a sits, b on a's lap with the back against a), `'side'` (sitting side by side), `'astride'` (b lies on the back, a sits astride b's hips), `'beside'` (lying side by side), `'kneel'` (a sits, b kneels in front of a), `'standkneel'` (a stands, b kneels in front of a), `'behind'` (both stand, b behind a), `'bentover'` (a bends forward with the hands on a table or counter just ahead, b stands behind; it moves by itself), `'edge'` (a stands on the floor facing a bed, table or counter just ahead; b lies back on its edge with the legs up; it moves by itself), `'allfours'` (a on hands and knees, b kneels behind a; it moves by itself), `'over'` (b lies on the back with the knees up, a over b on straight arms; it moves by itself). In every way they turn their heads to each other. `at` is the middle of the pair, `rotY` the way a faces. **Leave `up` out**: pair finds what is under `at` (the top of a bed, the floor, the bottom of a pool) and puts them on it. In a pool they stand on its floor and sit on its bench; the lying ways (`astride`, `over`, `beside`) are refused there, because they would be under water: lying goes on a bed or the floor. On a bed or daybed every way works: the sitting ways sit on the bed itself. Calling it again with another `how` moves them there, so an animation is a list of pair calls: `[ 0, () => P( a, b, 'embrace' ) ], [ 8, () => P( a, b, 'lap', { motion: 'grind' } ) ]`. To swap who is on top, swap a and b. Do the placing yourself, as below, only for what pair does not have.

**Partners may change and anyone may be with anyone:** call pair with a new partner and the old one lets go by itself. For a round where everybody changes partner, pair them all again in the same step so nobody is left alone.
**Three together:** `game.realPerson.trio( a, b, c, { at: [ x, z ], motion: 'rock' } )`: a sits, b lies back on a's lap, c kneels in front of b.
**Three or more together:** `game.realPerson.circle( [ a, b, c, d ], 'stand', { at: [ x, z ], motion: 'sway', mood: 'happy' } )`: a ring facing inwards, each with an arm round the next. how: `'stand'`, `'sit'`, `'kneel'`. It finds the surface as pair does, so it works in a pool and on a bed.

**Two people together, by hand:** stand them face to face: A at `[ x, z ]` with `rotY: 0`, B at `[ x, z + d ]` with `rotY: Math.PI`. `arms: 'embrace'` (arms round the other, d = 0.3) or `arms: 'reach'` (hands on the other's shoulders, d = 0.45), on one of them or both. `a.look( 0, 0 )` and a mood make them look at each other. 
**Sitting:** `p.sit( 0.45 )` sits them on a seat that high above their feet (a chair 0.45, a low bench in a tub 0.25); `p.stand()` gets up. Settings: `p.sit( 0.3, { spread: 30, lean: 10, out: 0.6 } )`: `spread` degrees each knee turns outwards, `lean` degrees the back leans forward, `out` how far ahead the feet are (1 is a thigh's length). Put `p.object.position` where their feet's ground is: the bottom of a tub, the floor in front of a chair, with the seat behind their hips. `p.lean( 12 )` leans a standing person forward.
**On someone's lap, face to face:** A sits: `a.sit( 0.4 )` at `[ x, z ]`, `rotY: 0`. B at `[ x, z + 0.36 ]`, `rotY: Math.PI`: `b.sit( 0.3, { spread: 55, lean: 8, out: 0.6 } ); b.object.position.y = a.object.position.y + 0.28;`. With `arms: 'embrace'` on A and `'reach'` on B their faces are a hand apart: that is as close as a kiss gets. Side by side on a bench: 0.5 m apart, both `sit` the same height.
**Kneeling:** `p.kneel()` or `p.kneel( { spread: 20, lean: 25 } )`. **On hands and knees:** `p.allFours()`. **Lying:** `p.lie( 'back', 0.5 )` (face up), `'front'` or `'side'`; the number is the height of what they lie on (a bed's top; 0 the floor). The feet stay at `at`. On the back or the side the head ends 1.7 m **behind** where they faced: put `at` at the foot of the bed, facing away from the pillow. Face down (`'front'`) the head ends 1.7 m **ahead**: put `at` at the foot of the bed, facing the pillow. For two people lying together use pair (`'beside'`, `'over'`, `'astride'`), which gets this right. `p.stand()` ends sitting, kneeling and lying.
**Lying with the knees up, or anything but a plank:** lie first, then use the same calls as upright: `p.lie( 'back', 0.5 ); p.sit( 0.45, { spread: 25 } );` bends the knees up (the body slides a little towards the feet), `p.arms( 'raise' )` puts the arms over the head, `p.touch( 'both', other, 'hip' )` reaches for someone above. Someone over a person who lies: stand them at the lying person's hips, facing their head, and `kneel( { spread: 35 } )`; their hands go to `'chest'` or `'shoulder'`.
**A tub or pool with people in it:** `game.kit.pool( { at: [ 0, 0 ], w: 4, d: 3, floor: [ 9, 8 ] } )` (a hot tub: `w: 2.4, d: 2.4`). It is sunk into the floor and **brings the floor round it** (`floor`: the size of the room's floor): do not make another floor, which would cover the pool and hide everyone in it. Build the walls of the room round that floor. Its bottom is at y = -0.9, the bench all round inside at y = -0.45, the clear water at y = -0.12. People in it: `pair( a, b, how, { at: [ x, z ] } )` with `at` inside the pool (the bench is all round, 0.45 m wide: sit within 0.5 m of a wall; in the middle they stand or kneel), or by hand `p.object.position.y = -0.9`.
**Moving them (animation).** Everything below changes smoothly by itself (0.5 to 0.7 s), so an animation is only calling these at the right moments:
- `p.sit( h, {...} )`, `p.kneel( {...} )`, `p.lie( way, h )`, `p.stand()`, `p.lean( deg )`, `p.arms( name )`, `p.mood( name )`, `p.look( yaw, pitch )`, `p.walk( [ [ x, z ] ], { loop: false } )`.
- **A hand on someone:** `a.touch( 'right', b, 'shoulder' )`: hand `'left'`, `'right'` or `'both'`; where: head, face, neck, shoulder, chest, back, waist, hip, bottom, thigh, knee, hand. The hand finds the place and follows it while either of them moves. `a.touch( 'both', null )` lets go; `a.touch( 'left', [ x, y, z ] )` is a place in the world (a rail, a glass). An arm reaches 0.6 m: stand or sit them near enough.
- **The head:** `a.face( b )` turns a's head to b and keeps it there (pair does this already); `a.face( null )` looks ahead again. `a.head( { turn: 30, nod: -20, tilt: 10 } )` in degrees adds to it: nod -20 throws the head back, tilt leans it to a shoulder.
- **A movement that repeats:** `p.motion( 'bounce' )`, `'rock'`, `'sway'`, `'grind'`, `'thrust'` (hips forward and back), `'ride'` (up and down with a little forward), `'breathe'`, or your own `p.motion( { bob: 0.05, push: 0.05, rock: 6, sway: 0.02, period: 0.9, phase: 0.5 } )` (bob: metres the hips go up and down, push: metres forward and back, rock: degrees the back rocks, sway: metres side to side, period: seconds, phase 0 to 1 so two people move together or opposite). `p.motion( 'bounce', { period: 0.6 } )` changes one number; `p.motion( null )` stops. It works standing, sitting and kneeling; the feet stay where they are.
- **A scene that plays:** a list of moments, run from one clock. It runs in play mode and in the editor:
```js
const a = game.realPerson( { name: 'Ann', at: [ 0, 0 ] } ), b = game.realPerson( { name: 'Ben', sex: 'male', at: [ 0, 0.5 ], rotY: Math.PI } );
const steps = [ [ 0, () => { a.arms( 'wave' ); b.mood( 'smile' ); } ], [ 2, () => { a.touch( 'both', b, 'shoulder' ); b.touch( 'both', a, 'waist' ); } ],
                [ 4, () => { b.sit( 0.45 ); } ], [ 6, () => { a.motion( 'sway' ); } ], [ 10, () => { a.motion( null ); a.touch( 'both', null ); } ] ];
let t = 0, i = 0; onFrame( ( time, dt ) => { t += dt; while ( i < steps.length && t >= steps[ i ][ 0 ] ) steps[ i ++ ][ 1 ](); if ( i === steps.length && t > 12 ) { t = 0; i = 0; } } );   // and round again
```
Move a whole person with `p.object.position` and `p.object.rotation.y` (in onFrame, a little each frame, for a slide or a turn). Never turn bones yourself: the person sets them every frame. Several couples move at the same time: give every couple its own steps starting at 0 and put them all in the one list (sorted by time), not one couple after the other. Do not stop the animation outside play mode. Check an animation by looking at two or three moments of it, not only the first.
**The camera, for one couple or many people:** after everyone is placed, `const v = game.realPerson.view(); camera.position.set( ...v.position ); controls.target.set( ...v.target ); controls.update();` shows everybody as large as fits. `game.realPerson.view( [ a, b ], { from: 90 } )` is one couple from their side (from: degrees round them; far: 2 is twice as far). Use it instead of choosing camera numbers: a camera chosen by hand has been too far away every time. Walls, tub rims and furniture between the camera and the people hide them: keep rims low (0.15 m) and sink tubs into the floor.
**Many people:** give everyone a partner and one pair call. Keep it small or nobody can be seen: couples 1.2 to 1.5 m apart, a pool for three couples about 4 by 3 m, a daybed 2 by 2 m right beside the pool, a room for ten people about 8 by 7 m with the camera inside it. Three or four lamps are enough; many lamps add up and wash the picture out.
Hands do not hold things on the other person, and bodies can pass through each other: keep the distances above, look at the result, and say what is missing if more was asked for.

**Others:** `cook.mood( 'happy' )`, `cook.look( 0.4, 0 )` (eyes, radians), `cook.height`, `cook.object` (the Group: position, rotation),
`game.realPerson.get( 'Cook' )` in another script. **To change someone, call game.realPerson again with the same name.** Clips from the library do not fit them.

**A crowd:** a loop with different names; leave out sex, age and clothes and everybody differs. Up to about 10; each takes a second or two to appear.
Stand people beside things, not inside them: leave 0.4 m on each side of their place.
