---
name: assets-characters
description: Characters and animation with add_asset and play_animation: one body, many clips, walking without sliding, clips that do not fit
---

# Characters and animation

Four calls make a person who walks, stands and waves:

1. `search_assets({ kind: "model", query: "" })` lists the user's own files. A character shows `skeleton`.
   No character of their own? `search_assets({ kind: "motion", query: "walk" })`: every motion-capture clip
   comes with its own plain body (`has_own_body`), so adding one clip gives you a character.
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
- **Never write loader or AnimationMixer code in `run_js`.** The tools already blend clips, loop them and
  keep the feet on the ground.
- **Check movement with two looks** a second or two apart: one picture shows one moment.
- Short clips (2 to 6 seconds) loop best. Pick `walk`, `idle`, `standing still`, `wave`, `sit` by name.

Say in your final message what you could not check (for example, a wave you only saw in one picture).
