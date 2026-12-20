# A playtest that never forgets

Three pieces turn a one-off playtest into one that keeps working after the level changes. Sources: Croteam (Talos
Principle bot), Tomorrow Corporation (replayable session files), Overwatch (per-tick mismatch debugger, GDC netcode talk).

## 1. Intent walkthroughs (survive level edits)
Croteam's bot records *what the player did* (took this piece, opened that door), not keypresses, and finds its own path
on replay. Moving a wall doesn't break it. In three.js:

```js
// walkthrough.json: data an agent can edit
[{ "do": "goto", "target": "site_A" }, { "do": "plant" }, { "do": "goto", "target": "exit" }, { "expect": "state", "is": "won" }]
```
The test runner resolves `target` names to world positions at run time (named markers in the level data) and uses the
game's own pathfinder or a straight-line steer. The level can move; the names stay.

**First gate for any agent build: can it be finished?** The bot does not prove there are no bugs. It proves nobody
removed the key or broke the door. Run it before any critic scores fun. A round-based shooter: buy, plant, win a round. A card
game: a seeded deal that is known to be winnable gets finished. An RPG: the main quest chain.

## 2. Sped-up replay (verdict within minutes)
Croteam: 4 hours of game time took 20 minutes in fast-forward, so every change got a verdict in under an hour.
In JS this only works with a fixed-step sim:
- loop `update(FIXED_DT)` without `requestAnimationFrame` (or lift the steps-per-frame cap under `?test`);
- seed every random source; no `Date.now()` or `performance.now()` inside the sim; no async results feeding the sim;
- a session file = `{ seed, buildHash, inputs: [[tick, input], ...] }`. The same file must give the same end state twice.
  If it doesn't, that is the first bug to fix.

## 3. Bug pins (a player's report becomes an agent task)
One key drops a pin: `{ pos, yaw, pitch, note, build, tick, state }` appended to `pins.json`. Croteam's testers file a
bug in under a second and see each other's pins, so duplicates drop.
For agent work: each open pin is a task. The agent teleports to `pos`/`yaw`/`pitch`, takes a screenshot, reproduces the
problem, fixes it, and closes the pin with the commit hash. On a live stream, the player or chat drops pins while playing and the agent
clears them, which makes a ready-made segment.

## 4. Mismatch log (for anything networked or replayed)
Overwatch's debugger is a timeline of the frames where client and server disagreed; nearly every one traced to one ray.
Log `{ tick, clientState, hostState }` whenever they differ by more than a threshold (for example 0.1 mm). A local model
can fix an exact failing tick; it can't fix "it rubber-bands".
