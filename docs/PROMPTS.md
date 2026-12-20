# Prompts that make nice things

Prompts for any panel, grouped by what they make. Every prompt here was **written for this repo** (MIT), unless a
line says it was inspired by someone else's idea, in which case only the idea is used, the wording is new, and the
credit is in [Credits](#credits). We did not copy prompt text from any site.

**Tested** means a local model (Qwen4-35B-A3B, IQ3_XXS, on one RTX 5080 16 GB) ran it in that panel and the result
looked like the prompt. **Untested** means nobody has run it yet: try it and tell us.

Tips that held in every panel:
- **Stage big briefs.** Number the stages and ask for a `look` after each. The progress note and the stage guards
  work per stage, and our long builds were all staged (INFERRED that this helps; we did not A/B it).
- **Say the conventions the model gets wrong**: "Unity's Plane is 10 x 10 m in XZ", "use the sun and sky, not a sphere
  around the scene", "keep the camera framing the whole lighthouse".
- **Ask it to describe only what it checked.** Its summaries overstate.

---

## Scenes

### Lighthouse island at sunset (all panels) · tested
The shared benchmark. Ran in Blender, Unity, Unreal and three.js on 2026-12-19 ([results](LOCAL_AGENTS.md#3-the-lighthouse-test-2026-12-19)).

> Make a small island with a lighthouse at sunset.

Staged version, as Unreal's live test ran it (stages 1-3 right in about 2 minutes; stuck on stage 4 before the
fixes in this release). Unity and Blender ran their own staged wordings of the same scene.

> Make a small island with a lighthouse at sunset. Work in stages and keep your progress note current:
> 1) the island (sand base, a grassy top, a few rocks at the shore) and water around it;
> 2) the lighthouse: a tall striped tower, a gallery ring, a lamp room with a glowing light;
> 3) a small wooden dock with a boat;
> 4) sunset lighting: a low warm sun, a matching sky, light fog.
> Look at the scene after each stage and fix what looks wrong.

Untested tweak for stage 4, from what went wrong: add *"use the engine's own sky and the sun's angle, not a sphere
around the scene, and keep the whole lighthouse in frame"*.

### Table and mug (three.js) · tested
> Build a wooden table with four legs and a red mug on top, lit like late afternoon.

### A village in a ring (Blender) · tested
> Build a small village: ten simple houses with roofs in a ring around the cube, a path between them, and some trees.
> Then look and describe it.

### Cube on a floor (Unreal, Unity) · tested
The smallest end-to-end check: tools, look, reply. Passed 4/4 in Unreal (12-16 s).
> Spawn a cube on a floor and look.

### Village on a hill (three.js, Blender) · untested
> Build a tiny village on a grassy hill: five little houses with red roofs facing a stone well in the middle, a dirt
> path between them, a few trees around the edge, and warm evening light with glowing windows.

### Desk by a window (any) · untested
> Build a small study corner: a desk against a wall with a window above it, a lamp, a stack of three books and a mug.
> Late-afternoon sun comes through the window and lays a bright rectangle across the desk. Keep everything at real
> sizes (a desk is about 75 cm tall). Look from where a person would sit.

### Harbour at blue hour (Unreal, Blender) · untested
> Build a small stone harbour wall curving out into still water, with three moored fishing boats and a row of lamp
> posts along the wall. Blue hour: the sun just below the horizon, a deep blue sky, and the lamps lit warm. Use the
> engine's sky and fog, not a backdrop mesh. One look from the end of the wall back toward the boats.

### Forest clearing with fireflies (three.js) · untested
> Build a forest clearing at dusk: a ring of tall pine trees, a fallen log in the middle, soft grass, and about fifty
> small glowing fireflies drifting slowly. Light it with a dim blue sky and the fireflies' glow. Keep the camera low,
> as if sitting by the log.

---

## Lighting moods

Add one of these to a scene you already have. All untested as standalone prompts.

> **Golden hour:** move the sun low (about 10 degrees above the horizon) and warm, lengthen the shadows, add a faint
> warm fog, and give the shadow side a cool blue fill.

> **Overcast:** soft, even light from a grey sky, no hard shadows, slightly desaturated colours, a little more fog in the distance.

> **Night with practicals:** turn the sun off and the sky to deep blue, and light the scene only with the lamps,
> windows and screens already in it. Make each light source visibly glow.

> **Neon rain:** night, wet reflective ground, two or three coloured neon signs (pink, cyan, amber) that light the
> walls around them, and light rain falling. Keep the rest dark.

> **Studio product shot:** a seamless light-grey backdrop, a large soft key light from the front left, a dimmer fill
> from the right, a rim light from behind, and the object centred on a turntable.

---

## Game blockouts

Grey-box first: get the verb working with primitive shapes, then make it pretty. All untested unless marked.

### One-lane bowling (three.js) · untested
> Build a one-lane bowling alley I can play.
> 1. A shiny wooden lane with gutters, ten white pins in a triangle at the far end, a dark blue ball at the near end.
>    Light it like a bowling alley at night.
> 2. A and D move the ball before the throw, Space rolls it. Hit pins fall and slide. Show "Pins down: N" at the top,
>    R resets. Play it yourself once and tell me how many pins went down.

### Coin run (any engine with play mode) · untested
> Grey-box a small platform level: a start pad, eight floating platforms in a rising path, twelve spinning coins along
> the way, and a goal flag on the last one. The player is a capsule: WASD to move, Space to jump. Show "Coins: N / 12"
> and a "You made it" message at the flag. Make the first jump easy and the last one hard. Then play it once and tell
> me where you fell.

### Top-down arena (three.js, Unity) · untested
> Grey-box a top-down arena: a square floor with low walls, four pillars for cover, the player as a blue cylinder
> (WASD to move, mouse to aim, click to shoot), and red cubes that spawn at the edges every 3 seconds and walk toward
> the player. Show score and health. A hit costs 10 health; at 0 show "Game over, R to restart". Keep the camera above
> and slightly behind the player.

### Marble roll (three.js, Unity) · untested
> Build a marble-roll course: a sphere that rolls on a winding track with raised edges, two ramps and a jump over a
> gap, and a goal cup at the end. Arrow keys tilt the whole course a little. Show a timer that stops at the cup.
> Respawn the marble at the last checkpoint if it falls off.

### Racing loop (any) · untested
> Grey-box an oval racing track with a start line, three checkpoints that must be passed in order, and a lap counter
> (3 laps). The car is a box with four cylinder wheels: W/S throttle and brake, A/D steer. Show lap time and best lap.
> Make sure skipping a checkpoint does not count the lap.

Before you call a blockout done, run the relevant tests from
[`docs/skills/game-break-tests`](skills/game-break-tests/SKILL.md) (for the racing loop: B12, progress that can be
skipped) and the first-minute checks from [`docs/skills/first-minute-onboarding`](skills/first-minute-onboarding/SKILL.md).

---

## More prompts in the panels

- **three.js:** [`threejs/examples/prompts/`](../threejs/examples/prompts/) has the beginner prompts above plus a
  [library of 20 staged prompts](../threejs/examples/prompts/library/INDEX.md) (snow globe, koi pond, neon alley,
  orrery, carousel and more). Untested. Each keeps only the idea of a creator's post; the wording is new and each file
  credits the creator.
- **Blender:** the `build-a-scene` guide in `blender/addon_local/mcp_panel_local/skills/` walks a full staged scene.

## Credits

- The three.js prompt library is inspired by scenes that creators posted on X and that
  [madewiththreejs.com](https://madewiththreejs.com) collected, and by Moss AI Studio lab prompts. Each prompt file
  names and links its creator. Only the ideas are used.
- Everything else on this page was written for this repo.
- Got a prompt that made something good on a local model? Open a PR with the prompt, the model, the panel and a
  screenshot. Only send prompts you wrote, or ones whose licence allows sharing (CC0, CC-BY, MIT, Apache-2.0), with
  the credit.
