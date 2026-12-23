---
name: vfx-effects
description: Big ready-made 3D effects with game.vfx: tornado, lightning strike, fire and frost circles, beams, magic shots, portal, shield, danger marker
---

# Ready-made 3D effects: game.vfx

One line starts a finished effect. It animates and removes itself. Never write your own shaders for these.
For small puffs (sparks, dust, coins, confetti) use `game.burst` instead (guide vfx-bursts).

```
game.vfx("thunder-strike", enemy);                              // at an object
game.vfx("frost-field", [2, 0, -3], { life: 4, size: 1.5 });    // on the ground at a point, for 4 seconds
game.vfx("arc-ray", player, { to: enemy, life: 0.6 });          // a beam: from, to
game.vfx("plasma-bolt", player, { to: enemy, speed: 16, onHit: () => { hurt(enemy); game.vfx("energy-burst", enemy); } });
const aura = game.vfx("healing-field", player, { follow: player, life: 6 });   // aura.stop() ends it early
```

**On one spot** (put `y` at the ground)
- fire: `fire-vortex` `burning-ground` `flame-surge` `fire-explosion` `magma-fissure`
- ice: `frost-field` `ice-shatter` `frost-lance-rain`
- lightning: `thunder-strike` `energy-burst`; wind: `wind-vortex` `dust-devil`; smoke: `smoke-column` `steam-jet` `smoke-puff`
- magic: `healing-field` `magic-barrier` `energy-vortex` `revival-bloom` `astral-gate` (portal) `prism-guard` (shield)
- nature and poison: `thorn-crown` `venom-pool`
- `spell-indicator-circle`: a red circle that fills in 2 seconds, then ends. Show it where an attack will land. `size` is its radius in metres.

**From one place to another** (these need `to`)
- shots that fly: `plasma-bolt` `arcane-missile` `frost-wheel` `shadow-glaive`. `speed` is metres per second; `onHit` runs on arrival.
- beams: `charged-beam` `continuous-beam` `arc-ray` `venom-stream`

Options: `size` (1 is normal, about 2 to 5 metres across), `color`, `life` (seconds, for the ones that loop),
`follow` (an object to stay with), `turn` (radians about y).

## Rules

1. Start an effect when something happens, once. Never every frame.
2. A shot from `player` starts at its origin, often its feet: raise it, `const p = player.position.clone(); p.y += 1.2;`
3. The effect is only a picture. Damage, score, sound and camera shake are your code, in the same place.
4. Write the name as text in the script (`"fire-vortex"`), not glued together from pieces: the exported game packs only the names it finds.
5. Load what the game uses before it starts, so the first one is on time: `await game.vfx.ready("thunder-strike", "frost-field");`
6. On phones keep three or four alive at once. At most 16 live; the oldest is removed.
7. Effects are not part of the build. To see one, start it and `look` about half a second later.
