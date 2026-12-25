---
name: assets-sounds
description: Sound effects and ambience with search_assets and play_sound (the user's folders and SFXMint, CC0, AI-generated)
---

# Sounds

- `search_assets({ kind: "sound", query: "footsteps grass" })`, then `play_sound({ sound: id })`.
- `loop: true` for ambience (birds, wind, water); a short effect plays once.
- `at: "Fountain_1"` makes the sound come from that object and fade with distance.
- In a script: `game.sfx.play( id, { loop: true, volume: 0.3 } )`, for a sound that starts with something that happens.
  One of the two for each sound, not both. Loops and the sounds scripts name are part of an exported game.
- `volume` is 0 to 1. Ambience around 0.3, effects around 0.6.
- Sound starts at the user's first click or key press in the page: say so, do not call it broken.
- You cannot hear. Choose by name, length and `loopable`, and tell the user which sounds you picked so they
  can listen and swap one.
- Online sounds are from SFXMint: CC0 and AI-generated. Say "AI-generated" when you list them, because some
  game stores ask for that to be disclosed. Sounds from the user's own folders follow that library's licence:
  fine inside their game, not for sharing as files.
