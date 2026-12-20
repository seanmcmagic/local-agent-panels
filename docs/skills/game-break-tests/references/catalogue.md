# Break-test catalogue

Each test: **Do** (what the test drives), **Measure**, **Pass**. "Source" is the public talk or video the bug class comes from.
Applications to your game are INFERRED until the test has run.

## B1 Blocked movement banks no speed
- Source: pannenkoek, SM64 "Watch for Rolling Rocks" (Mario's speed grows while a ceiling or out-of-bounds refuses the move).
- Do: hold forward for 600 steps into (a) a wall, (b) a low ceiling, (c) the world boundary.
- Measure: `|velocity|` every step; displacement in the 30 steps after release.
- Pass: speed ≤ max run speed throughout; no launch on release.

## B2 Seams and the static triangle audit
- Source: SM64 (floor and wall checks disagree; a 1×1-unit spot sits under a floor with no wall pushing out; snap-up within 79 units below a floor).
- Do (dynamic): along every wall-floor and wall-ceiling edge, place the player capsule on a 0.05 m grid just inside or below the edge and step once.
- Do (static, no play): for every collision triangle compute its normal `ny`. Flag (a) floor-class triangles steeper than
  the walk limit with no slide handling, (b) near-vertical faces that count as floor (a standable sliver on a wall),
  (c) downward faces the ceiling logic ignores. In three.js, walk the BVH geometry's index buffer.
- Pass: zero embeds, zero snaps onto surfaces the nav graph marks unreachable, zero flagged triangles in the reachable volume.
- Note: switching to BVH capsules (as one earlier playtest suggested) does not remove the need: Mario 64 has real triangle collision and still has seams.

## B3 Coordinate overflow and NaN
- Source: SM64 (a float position cast to a 16-bit int wraps, so the map repeats as invisible copies).
- JS forms: `x|0` (wraps at 2^31), `Int16Array`/`Uint16Array` grid indices, chunk-key hashes, Float32 precision far from origin.
- Do: teleport the player to x = 3.3e4, 6.6e4, 1e6, 1e8 and NaN.
- Measure: ground/collision queries, NaN in camera, renderer or physics, thrown exceptions.
- Pass: no ground outside world bounds, no NaN, no crash, and a respawn. Most relevant: big open worlds with chunk keys.

## B4 Tunnelling through thin walls
- Source: SM64 (4 quarter-steps per frame, so speed sets how far one step jumps).
- Do: fire the player, a thrown prop and a projectile at 5, 20, 50, 200, 1000 m/s into a 0.1 m wall.
- Pass: none pass through. Log the first speed that does: that is the real cap to design under (projectiles, dodge rolls).

## B5 Slopes and moving platforms
- Source: SM64 (distance = speed × a slope factor; an elevator ignored Mario until he kicked).
- Do: the same input on 0°, 20°, 40° ground; board each moving platform in every action state (idle, walk, jump, roll, attack).
- Pass: distance matches the design table; the platform carries the player in every state.

## B6 Frame-rate independence
- Source: Devs Play Psychonauts (flight needs about 40 fps+), Summoning Salt Choco Mountain (PAL 25 vs NTSC 30 fps gave different runs).
- Do: run the same 20 s input script with dt = 1/30, 1/60, 1/144, and with a variable dt alternating 1/30 and 1/144.
- Measure: final position, jump apex, distance travelled, projectile range.
- Pass: all within 1% (or the game's stated tolerance). A fixed-step sim with an accumulator should pass exactly.

## B7 Pools at 10×
- Source: Guitar Hero 3 (375 pooled text objects, no fallback; the crash limit shrank as saves grew; raising it moved the crash to about 260 songs).
- Do: drive each pool's load to 1×, 2×, 5× and 10× its designed maximum, then open every UI screen.
- Measure: each pool's high-water mark, null/undefined returns, console errors.
- Pass: no exception; the pool grows or degrades visibly (oldest recycled, "+N more").
- Put every pool size in one config JSON and expose `pool.highWater` on the test handle, so a bot can flag a pool above 80%.

## B8 Synthetic old saves
- Source: Guitar Hero 3 (saved progress ate the budget).
- Do: generate saves at day 1, 30, 365 and 3,650 (inventory, relationships, chat history, stream VODs, scores); load each and run the main loop for 5 minutes.
- Measure: load time, heap, ms per frame, save size, pool use. Browser games: years of stats in localStorage (about 5 MB quota).
- Pass: everything inside its stated budget per collection.

## B9 Input held through a load
- Source: SM64 (a button held from before the level starts still counts as held).
- Do: hold jump, fire or interact through a scene load, a respawn and a menu close.
- Pass: nothing fires on the first frame unless designed; edge detection needs a fresh press.

## B10 Cull and LOD toggling
- Source: SM64 (objects outside the active room freeze but can still start a lunge; toggling at jump apex lifts them without limit).
- Do: flip an NPC's or enemy's sim-LOD/culling state every N steps (N = 1…30) while it is airborne or mid-attack.
- Measure: its Y and its displacement after 60 s. Pass: within normal jump height and patrol area.

## B11 Leash and home-point drift
- Source: SM64 (a bump resets the Scuttlebug's home, so it can be dragged); an earlier agent-built game (knockback past the leash reset the boss to full HP).
- Do: a bot kites an enemy to its leash edge, bumps or knocks it back, 50 times.
- Measure: home-point drift and HP regained. Pass: drift ≤ design value, no free full heal.

## B12 Progress that can be skipped
- Source: Summoning Salt Choco Mountain (lap progress and respawn chosen by nearest point let a shortcut skip most of a lap).
- Do: for every checkpoint/lap/quest-step system, teleport the player to each point in turn and in reverse order.
- Pass: progress only advances in the designed order; a respawn never moves progress forward.

## B14 Upgrades stacked past the design
- Source: a 2026-12-19 test of this skill on a small agent-built browser game (no talk). A baseline run without this skill found that taking the same
  upgrade 5× stopped the glow from fading at all; the skill run missed it because no test covered stacking.
- Do: for every upgrade/perk/card, take it 1×, the max allowed, and max+1 (if the UI allows); also take every pair together.
- Measure: the stat it changes and anything derived from it (decay rates, cooldowns, radii, damage). Look for a value that
  reaches 0, goes negative, or crosses a cap.
- Pass: every derived value stays inside the range the design table gives; no resource stops draining or becomes free.

## B15 Debug and dev flags that ship
- Source: same test (a debug overlay was on by default).
- Do: load the shipped build with no URL parameters and no localStorage; read every flag named debug/dev/test/cheat/godmode.
- Pass: all off; no debug text drawn; no console spam above a stated budget.

## B16 Audio that only unlocks on mouse or keyboard
- Source: same test (a pad-only player got no sound). Browsers unlock audio on a user gesture; gamepad input isn't one.
- Do: start the game and play the first minute with only a gamepad (no click, no key).
- Pass: audio plays, or the first screen asks for one press that counts as a gesture (and says so with the pad's glyph).

## B13 Same-frame inputs
- Source: Choco Mountain (a jump pressed on the same frame as a wall contact; a boost fired while pressed into a wall).
- Do: for each pair of actions, press both on the same step, and press each on the exact step of a contact event.
- Pass: no velocity spike above the design max; no state the move table doesn't list.
