---
name: vfx-bursts
description: Particle bursts and trails with game.burst and game.trail: sparks, smoke, dust, pickup, explosion, confetti, splash, magic
---

# Bursts and trails

One line makes a puff of particles that fades by itself. No cleanup, no particle code.

```
game.burst("sparks", [x, y, z]);                 // at a point
game.burst("pickup", coin);                      // at an object
game.burst("explosion", crate, { scale: 2 });    // bigger
game.burst("smoke", [0, 1, 0], { color: "#333333", count: 30 });
```

Kinds: `sparks` (hits, metal), `smoke` (rises, grows), `dust` (landing, skidding, low and flat),
`pickup` (reward, rises and glows), `explosion` (big, bright), `confetti` (many colours, for a win),
`splash` (water, falls back), `magic` (slow, floaty). `game.burst.list()` gives the names.

Options: `color`, `count` (up to 400), `size` (metres), `scale` (everything bigger or smaller), `life` (seconds).

**Trail** behind something that moves:

```
const trail = game.trail(byName("Ball"), { color: "#ffcc44", life: 0.5, size: 0.15 });
// later: trail.stop();
```

## Where to use them

- Call a burst where something happens, in the same place as the sound:
  `game.sfx.play("coin"); game.burst("pickup", coin);`
- Once per event, never every frame. A burst in `onFrame` without a condition makes thousands of particles.
- Landing: `dust` at the feet. Hit: `sparks` at the contact point. Destroyed: `explosion`, then hide the object.
  Win: `confetti` above the player, scale 2.
- Bursts are not part of the build: `get_scene`, the checks and `scene_diff` ignore them, and a `look` may or
  may not catch one. To see a burst in a picture, call it in the same `run_js` and `look` straight after.

Do not write your own `Points`, `BufferGeometry` particle loops or sprite pools for these effects.
