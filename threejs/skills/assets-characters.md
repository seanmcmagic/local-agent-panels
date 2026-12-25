---
name: assets-characters
description: Characters and animation with add_asset and play_animation: one body, many clips, walking without sliding, clips that do not fit
---

# Characters and animation

Four calls make a person who walks, stands and waves:

1. `search_assets({ kind: "model", query: "person" })` (or "woman", "man", "doctor", "builder"): realistic people with a
   skeleton, and the user's own. A character shows `skeleton`. The Rocketbox people have movements for standing, talking,
   listening, the phone, sitting, drinking, reading a newspaper. To make them walk, search the motion-capture clips with
   one word, `search_assets({ kind: "motion", query: "walk", for: "Sam" })`: they are fitted to these people. One or two
   walk clips are enough for a whole street; do not search again for each person.
2. `add_asset({ id, name: "Sam", position: [x, z] })`. It stands on the ground at real size.
3. `search_assets({ kind: "motion", query: "idle", for: "Sam" })` for each clip you need. Only clips that fit
   Sam's skeleton are listed.
4. One `play_animation` call with `steps`:

```
play_animation({ character: "Sam", steps: [
  { clip: "<walk id>", move_to: [6, 0] },
  { clip: "<idle id>", seconds: 4 },
  { clip: "<wave id>" },
  { clip: "<walk id>", move_to: [-6, 0] }
] })
```

## Rules

- **One body, many clips.** Never add the character again for another clip: load every clip onto the same one.
- **A walk needs `move_to`.** A looping walk is played on the spot; `move_to` moves the character at the clip's
  own speed and turns it to face the way it goes. Leave `seconds` out on a walking step, or feet slide.
- **A clip must fit the skeleton.** There are different skeletons (Mixamo, the motion-capture sets' mannequin,
  others). The panel does not convert clips between them: a clip from another skeleton twists the character or
  turns it upside down. Search with `for` and such clips are left out and counted in `hidden`.
  If the user asked for exactly that mix, do not try to fix it in `run_js`. Tell them plainly that those clips
  are for a different skeleton, and offer what does work: clips that fit their character, or the clips' own body.
  One exception, done by the panel itself: motion-capture clips are fitted to MetaHumans (guide `metahumans`).
- **Never write loader or AnimationMixer code in `run_js`.** The tools already blend clips, loop them and
  keep the feet on the ground.
- **In a game script:** `game.animate( "Sam", "<clip id>", { loop: true } )`, `null` to stand, `to: [x, z]` to walk there. Safe to
  call every frame, works in the exported game, and it plays only in play mode.
- **Check movement with two looks** a second or two apart: one picture shows one moment.
- Short clips (2 to 6 seconds) loop best. Pick `walk`, `idle`, `standing still`, `wave`, `sit` by name.

Say in your final message what you could not check (for example, a wave you only saw in one picture).
