---
name: metahumans
description: Realistic people (the user's own MetaHumans) - add one, dress them, make them walk, smile and look at things
---

# MetaHumans

Realistic adults the user exported from their own Unreal project. Best for the main characters and close-ups.

1. `search_assets({ kind: "model", query: "metahuman" })` lists them, with `sex`. Add `woman` or `man` to narrow it.
   A name in the request ("add Celeste") may be one of them: search for that name first.
2. `add_asset({ id: "metahuman:<name>", name: "Cook", position: [0, 0] })`. They arrive dressed, standing relaxed and
   blinking, so they need no idle clip (recorded idles often crouch or look about). The answer lists what they `can_wear`.
   Turn them with `metahuman({ character: "Cook", face: "Guest" })`; for two people talking, once for each.
3. `metahuman({ character: "Cook", wear: ["sweater", "cargo pants"], expression: "smile", look_at: "camera" })`.
   Pass only what should change.
4. `metahuman({ character: "Cook", say: "<line>" })` speaks one of the user's recorded lines, lips and brows moving with it.
   Only lines the user has made; a wrong name lists them. You cannot make new ones.
   "A says this, then B waves or answers": give B's call (`play_animation`, or `metahuman` with `say`) `after: "A"`.
   Do not wait with code.
5. Move them like any character: `search_assets({ kind: "motion", query: "walk", for: "Cook" })`, then `play_animation`
   with `steps` and `move_to`. Clips from the motion-capture sets are fitted to them by the panel.
   "Walks there, then waves": both as `steps` with `loop: false`; without it the routine starts over.
   A wave or other gesture: `play_animation` with `loop: false`. Only the upper body moves, then they stand again.

## In a game: react to the player

In a saved script (`run_js` with `script`), in play mode and in the exported game:

```js
const guard = byName( 'Omari' ), hero = byName( 'Player' );
onFrame( () => {
  if ( ! game.running ) return;
  if ( hero.position.distanceTo( guard.position ) > 2.5 ) return;
  guard.lookAt( hero.position.x, guard.position.y, hero.position.z );
  game.say( 'Omari', 'innkeeper', { once: true } ).then( ( done ) => { if ( done ) game.animate( 'Omari', '<wave id>' ); } );
} );
```

- `game.say( who, line, { once } )`, `game.speaking( who )`, `game.animate( who, clip, { loop, to: [x, z], once, hold } )`.
  `clip` is an id from `search_assets` or a clip they have; `null` makes them stand. `to` walks there and turns them.
- Safe to call every frame: nothing restarts while it is going on. `once` means once per run of the game.
- Both give a promise: `true` when it is over, only for the call that started it (as in the example). Waves and other gestures play once, other clips loop.
- Write the line and the clip as text in the script, not glued together: the exported game packs the ones it finds.
- `check_characters` in the answer names clips, lines or people that do not exist. Fix those first.
- `game.animate` works for every character with a skeleton; `game.say` only for MetaHumans.

## Rules

- **Three or four in a scene at most.** Each is about 150,000 triangles. For a crowd use lighter characters.
- **Light the face.** Skin looks flat in dim or single-colour light: one soft main light from the front side, one light
  behind for the edge of the hair.
- Their height is real (about 1.6 to 1.9 m). Do not pass `height`.
- For a close-up put the camera 0.6 to 1 m from the face at eye level (about 1.6 m) with a narrow lens (fov 30).
- Fingers stay relaxed: they do not grip. Clips with props (guitar, broom) will show empty hands.
- An exported game keeps the person (about 40 MB each), their clips, blinking, eyes and spoken lines. They do it all from
  the start of the game, in the order you gave it here; the export's answer lists it (`characters_do`). Something in that
  list the user does not want: `play_animation` with `stop: true`, or `metahuman` with `say: "none"`. After undo, give the
  clips and lines again. Speech starts at the player's first click or key press (a browser rule).
- Clothes come only from `can_wear`. Do not build clothes on them with `run_js`.
- These are the user's private files under Epic's licence: fine inside their own game, not for training or testing AI.
