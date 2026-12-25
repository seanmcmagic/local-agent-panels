---
name: finished-game
description: Title, difficulty, pause, HUD, win and lose screens plus a finished look (sun, sky, fog, glow, colour) in two calls. Use for every game with a start, an end or a score.
---
# A finished game: look and screens

Two calls do what most made-by-a-model games miss. Do not write your own title, pause, win or lose HTML, and do not
write your own sun, sky, fog or post-processing for a game.

## 1. The look: `await game.look( name )`

Save it as the script `look`:
```js
await game.look( 'golden' );
```
**Realistic models or a realistic game?** `await game.look( 'real', { hour: 17, genre: 'adventure', lamps: 'streetlight' } )`: a computed sky, day and night,
and weather that changes by itself. Read guide `day-night-weather`. The looks below are for stylised games.

Looks: `noon`, `golden` (low warm sun), `dusk`, `night` (stars), `snow`, `storm`, `forest`, `neon`. Each sets sun, shadows that
follow the player, sky, fog, exposure, glow and colour together, and turns your own sun and ambient lights off.
Change a number only after a `look`: `game.look( 'snow', { exposure: 0.8, bloom: 0.4, fog: [ 30, 150 ], sun_height: 12 } )`.

**What glows:** only things brighter than white. Give pickups, lamps and signs `emissive` with `emissiveIntensity` 2 to 4.
Everything else stays without emissive, so the eye goes to what matters.

## 2. The screens: `game.shell( { ... } )`

Save it as the script `rules`. It holds the whole game: start, score, time, win and lose.
```js
const coins = [ 1, 2, 3, 4, 5 ].map( ( n ) => byName( 'coin_' + n ) ), hero = byName( 'player' );
const home = hero.userData.home ??= hero.position.toArray();   // where every new game begins
let got = 0, left = 60;

game.shell( {
	title: 'Coin Rush', tagline: 'Five coins. One minute.', color: '#ffd23f', font: 'rounded',   // rounded, serif, clean, bold, pacifico (handwriting)
	how: [ 'Move: left stick or WASD. Look: right stick or mouse.', 'Jump: A or Space. Pause: Menu or Esc.' ],
	levels: [ 'Easy', 'Normal', 'Hard' ], first: 1,   // other choices: levels: [ 'Continue', 'New game' ], ask: 'Where to?' (heading, else 'How hard?')
	start( level ) {              // Play, Restart and Try again all call this: put EVERYTHING back
		got = 0; left = { Easy: 90, Normal: 60, Hard: 40 }[ level ];
		hero.position.fromArray( home ); for ( const c of coins ) c.visible = true;
	},
} );

onFrame( ( t, dt ) => {
	if ( ! game.running ) return;           // false on the title, paused, won and lost
	left -= dt;
	for ( const c of coins ) if ( c.visible && c.position.distanceTo( hero.position ) < 1.2 ) {
		c.visible = false; got ++; game.sfx.play( 'coin' ); game.burst( 'pickup', c.position );
	}
	game.hud( { Coins: `${ got } / ${ coins.length }`, Time: Math.ceil( left ) } );
	if ( got === coins.length ) game.win( `${ Math.ceil( left ) } seconds left` );
	else if ( left <= 0 ) game.lose( `You found ${ got } of ${ coins.length }` );
} );
```
- Mouse, keyboard and gamepad work on every screen (A picks, B goes back, Menu and Esc pause). Write no menu input code.
- In every other script use `if ( ! game.running ) return;` for enemies, timers and physics-like motion. The camera script may
  keep `game.playing`: while a screen is open `game.actions()` is empty, so the hero stands still behind the title.
- Leave `levels` out for a game without difficulty. The last choice is `game.shell.level`.
- The title sits on the left with the game visible behind it: start the camera on the hero with something good behind.

## 3. Check
`game {action: "controls"}` presses A through your screens by itself. In a `playtest` the first step is
`{ keys: [ 'enter' ], note: 'Play' }` (once more when there are levels). Then play: collect one thing for real (one is enough), and see both
end screens with `run_js` while playing: `game.win( 'test' )`, look, press A, then `game.lose( 'test' )`. Do not poke at timers or
scores from outside to force an ending.
When a check says `ok: true`, stop tuning it and go on.
