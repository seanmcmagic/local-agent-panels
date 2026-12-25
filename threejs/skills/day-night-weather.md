---
name: day-night-weather
description: Realistic sky, day and night, moving sun, street lamps, rain, snow, fog, storms, sandstorms and wet streets in one call. Use for every realistic scene or game, indoors too.
---
# Day, night and weather: `game.look( 'real' )`

One call lights a realistic scene. Save it as the script `look`:
```js
await game.look( 'real', { hour: 17, lamps: 'streetlight', climate: 'city' } );
```
It computes the sky (sun, clouds, moon, stars), sun and shadows, soft light, contact shade, haze, and the light inside rooms. It turns
your own sun and ambient lights off. Do not add a sun, a sky, fog, a sky photo or a composer yourself.

| Option | What it does |
|---|---|
| `hour` | 0 to 24. Good ones: 8 morning, 12 noon, 17.3 low warm sun, 18.1 red sky, 22 night |
| `weather` | leave out: it changes by itself. Or one of `clear`, `cloudy`, `overcast`, `rain`, `storm`, `fog`, `snow`, `sandstorm` |
| `climate` | what may come by itself: `temperate`, `city` (now and then a sandstorm), `cold` (snow), `desert`, `tropical` |
| `lamps` | the lamp models by the start of their name or their id, or a list: `[ 'streetlight', 'table_lamp' ]`. They get a real light that switches on at dusk |
| `genre` | the kind of game: `shooter`, `open_city`, `adventure`, `horror`, `racing`, `cozy`. Sets haze, glow, grain, shade and colours that suit it; never the hour or the weather |
| `day_minutes` | real minutes for one day, 48 if left out. 0 stops the clock |
| `lamp_color`, `lamp_power`, `exposure`, `haze`, `shade`, `bloom`, `seed` | change one only after a `look` |

**Always choose a `genre` when the request is a game**, for example `{ hour: 22, genre: 'horror', lamps: 'streetlight' }`. The nearest one is good
enough: life sim, farm, shop = `cozy`; role-playing, island, fantasy = `adventure`; city, crime, cyberpunk = `open_city`. Your own numbers win over it.
**Leave `quality` out.** It is `high` on a computer and `low` on a phone. With `game.shell` the player finds a Graphics button (Low, Medium, High,
Ultra) in the pause menu; a script can call `await game.quality( 'medium' )`. If the user has an old or slow graphics card, set `quality: 'low'`.

**While the game runs** (in your `rules` script):
```js
onFrame( () => {
  const h = game.hour();                       // 21.5 = half past nine in the evening
  const open = h > 8 && h < 18, wet = game.weather() === 'rain';
} );
game.hour( 6 );                                // jump, for example after sleeping
game.weather( 'sandstorm', 20 );               // turn to it within 20 seconds and stay
game.weather( 'auto' );                        // let it change by itself again
```
The clock and the weather run only while the player plays. People made with `game.people` (guide people) run for shelter by themselves; close shops at night.

**What you get without doing anything:** wet ground with puddles that mirror lamps, snow that settles on roofs and cars, dry places under
a roof, thunder, rain and wind sounds. Rooms need a real ceiling and walls: then rain and fog stay out and the room gets its own light.

**Check it** with `look` at two hours: `game.hour( 12 )`, then `game.hour( 22 )`. Too dark at night: add lamp models and name them in
`lamps`. Do not raise the exposure first.
