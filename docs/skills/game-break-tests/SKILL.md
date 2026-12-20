---
name: game-break-tests
description: Hunt the bugs that ship in browser games (stuck-speed banking, floor/wall seams, tunnelling through thin walls, coordinate overflow and NaN, frame-rate-dependent physics, exhausted object pools, saves that only grow, inputs held through a load, enemies that drift when culled) and make a playtest that survives level edits (intent-based walkthroughs, sped-up replays, one-key bug pins an agent can pick up as tasks). Use whenever writing or extending a game's ?test suite or a playtest bot, before calling any three.js game done, when a local model has edited a level or a physics/collision/save file, when a player reports "it feels off / I got stuck / it got slower the longer I played", or when planning QA for any agent-built game. Extends a basic playtest (does the game play at all); do not use it instead of one.
---

# Game break tests

A basic playtest proves a game *plays* (W moves you, enemies chase, the run ends). This skill adds the tests that prove it
doesn't *break* under the conditions players and speedrunners always find: pushing into walls for a long time, moving
very fast, playing for a year of saves, playing at 30 fps instead of 144. Shipped games broke in exactly these ways. The
catalogue in `references/catalogue.md` gives each one with its source talk, so the reason for each test is on record.

Why this matters for agent-built games in particular: a local model that edits a wall, raises a constant or adds a pool
will not notice that it moved a cliff somewhere else. These tests are cheap to run after every edit and fail loudly.

## How to use it

1. **Pick the tests that fit the game.** Read `references/catalogue.md` and choose by system:

   | The game has… | Run |
   |---|---|
   | a character controller / collision | B1 blocked speed, B2 seams + static triangle audit, B4 tunnelling, B5 slopes + platforms |
   | a big world, chunk keys, grid indices | B3 coordinate overflow + NaN |
   | a fixed or variable timestep | B6 frame-rate independence |
   | pools (bullets, decals, nameplates, audio voices, UI rows) | B7 pools at 10× |
   | a save that grows (life sim, stats, inventory) | B8 synthetic old saves |
   | gamepad or held inputs, scene loads | B9 input held through a load |
   | enemies/NPCs with LOD, culling, leashes, home points | B10 cull toggling, B11 leash drift |
   | checkpoints, laps, progress by nearest point | B12 progress skips |
   | upgrades, perks, cards that stack | B14 stacking past the design |
   | any shipped web build | B15 debug flags, B16 audio unlock on gamepad-only play |

   A test that can't apply (the game has no walls, so no B1 wall push) goes in the report as "n.a.: <reason>", plus the
   nearest test that does apply (a speed cap at the arena edge).

   **Also read the code.** The catalogue covers bug *classes*; a careful read of the game's own update loop still finds bugs
   no class names (a call left inside a comment, a timer never reset on restart). In the 2026-12-19 test, both the run with
   this skill and the run without it found real bugs, and each found some the other missed. Do both: catalogue tests and
   a line-by-line read of input, restart, pause and pooling code.

2. **Write each as do / measure / pass** inside the game's `?test` mode (a URL flag that exposes a test handle and a fixed-step `update`). Drive `update(1/60)` directly
   with a fixed dt; never use pointer lock or timers in tests. A pass line states a number from the design
   (max run speed, pool size, load-time budget). "Looks fine" is not a pass.

3. **Make the test survive edits.** Read `references/never-forgets.md` for the three pieces that do this:
   - **intent walkthroughs:** `goto('site_A'); plant()`, not recorded keypresses;
   - **sped-up replay:** loop the fixed step without rAF;
   - **bug-pin files:** one key saves `{pos, yaw, pitch, note, build, tick}`, which an agent can turn into a task.

   The first gate for any agent build is "can it be finished, title to win screen?", before anyone scores fun.

4. **Report** in the PLAYTEST line's `checks`, one entry per B-test, with the measured number:
   `{"name":"B7 pools x10","pass":false,"detail":"decals null at 4.2x (cap 256)"}`.

## Rules that come from the talks (why they're here)
- **Blocked movement must not bank velocity.** Mario 64 keeps adding speed while the game refuses the move, so it
  grows without limit. Clamp the speed to what actually moved.
- **Raising a cap moves the cliff, it doesn't remove it.** Guitar Hero 3's text pool fix exposed a new crash at about 260
  songs. After any "raise the constant" fix, re-run B7 at the new 10×.
- **Test the save a player has after a year, not a fresh one.** The limit shrank as saved scores used up the same pool.
- **Physics must not depend on frame rate.** Psychonauts' flying worked only above about 40 fps. Mario Kart 64 ran
  differently on PAL (25 fps) than on NTSC (30 fps). Run B6 at 30, 60 and 144 Hz and compare.
- **Cast interaction checks from the body, not just the head**, or they reach through walls (Psychonauts).
- **Root motion adds up.** Animation root motion that isn't consumed per clip accumulates into free movement (Psychonauts).
- **Functional tests beat mocked unit tests for gameplay** (Croteam: mocks became 90% of the work). Steer a local model
  toward sim-step and bot tests.

## Sources
Bug classes summarised in our own words from public talks and videos (no transcript text copied): pannenkoek2012's
Super Mario 64 collision videos ("Watch for Rolling Rocks"), Croteam's automated-testing talk (The Talos Principle bot),
a Guitar Hero 3 crash-limit analysis video, Summoning Salt's Choco Mountain speedrun history, Double Fine's "Devs Play"
Psychonauts stream, Tomorrow Corporation's replay-debugging demo, and Blizzard's Overwatch netcode GDC talk. The B14 to
B16 tests come from a 2026-12-19 test of this skill on a small agent-built browser game. All talk-derived claims are
from transcripts only; the three.js applications are INFERRED, not measured. Mark a test MEASURED only after it has run.
