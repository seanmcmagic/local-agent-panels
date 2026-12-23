---
name: make-a-game
description: Turn a scene into a playable game: game scripts, keyboard input, play mode, playtesting, export.
---
# Make a game

> Controls: take every input from `game.actions()` and move with `game.moveVector( camera )`, never hand-written axis or sign math. Check with `game {action: "controls"}`. Details in the controls guide (skill "controls").

**Game code goes in saved scripts.** `run_js({ script: "player", code })` runs the code AND keeps it. Saved scripts are
re-run after undo and inside the exported game, on a scene that already holds the objects. So a script must:
- find objects with `byName(...)`, and create one only `if (!byName('x'))`;
- put per-frame logic in `onFrame((t, dt) => { if (!game.playing) return; ... })`;
- use `dt` (seconds) for all movement, so speed does not depend on frame rate.
Same script name again = replace it. Split big games into a few scripts: `player`, `camera`, `enemies`, `hud`.

**Input:** `game.key('w')`, `game.key(' ')` (space), `game.key('arrowleft')`, `game.key('shift')`. Lower-case key names.
For one-shot actions (jump, shoot), remember the previous state: `const down = game.key(' '); if (down && !wasDown) jump(); wasDown = down;`.

**Play mode:** `game({ action: "play" })` sets `game.playing = true`, runs `game.onPlay(fn)` callbacks and turns the orbit
camera off, so your camera script owns `camera`. `game.onStop(fn)` runs on stop. Reset positions in onPlay, so every play starts fresh.

**Camera and controls: use the game's mode.** Every game has a mode (the system prompt says which, or asks you to pick):
first person `mode-first-person`, third person `third-person-camera`, top-down `mode-top-down`, side-scroller
`mode-side-scroller`, isometric `mode-isometric`, racing `mode-racing`. Read that guide first and save its tested rig as
your `camera` script (it also does movement and the gamepad through `game.pad()`); change only the numbers. Name the hero `player`: then `game` `press`, `playtest` and `act` check that the hero is well framed
(`camera_check`), and you fix the camera first whenever that check fails. Do not aim the camera at the player's
position (that is the feet), and do not use a fixed world offset such as `position + (0, 4, 8)`.

Start the player somewhere open (a street or a rooftop centre), not touching a wall. If a `look` shows one flat colour
filling the view, the camera is inside something: move the player or the camera before going on.

**Title, difficulty, pause, HUD, win and lose, and the finished look: two calls, guide `finished-game`.** Use them for every
game with a start, an end or a score, instead of your own HTML.

**Other HUD parts:** plain HTML over the viewport. Add it to `game.ui` (the box over the game view; in the exported game it is the page), in one element with a fixed id,
create it only if missing, and hide it when `!game.playing`.
```js
let hud = document.getElementById('hud-score'); if (!hud) { hud = document.createElement('div'); hud.id = 'hud-score';
hud.style.cssText = 'position:fixed;top:12px;right:16px;color:#fff;font:600 20px system-ui;z-index:10;pointer-events:none'; game.ui.append(hud); }
```

**Physics:** for things that fall, stack, bounce, get knocked over or pushed, use real physics: `const physics = await game.physics()`
in a saved script (guide `physics`). It runs only in play mode and Stop resets every body.

**Sound:** Web Audio, made in code: `const ac = new AudioContext(); const o = ac.createOscillator(); ...`. Create it on the first key press.

**Play your own game after every gameplay stage.** This is how you find out what the game really feels like:
```js
game({ action: "playtest",
  watch: ["byName('player').position", "game.score", "game.health"],
  steps: [ { keys: ["w"], seconds: 2, note: "run to the first building" },
           { keys: ["space"], seconds: 0.3, note: "jump" },
           { look: [200, 0], note: "turn right with the mouse" },
           { click: [0.5, 0.5], note: "shoot / web / attack" },
           { wait: 1, note: "enemy should come closer" } ] })
```
You get one numbered picture per move (one strip), your `watch` values after each move, the HUD text, errors and FPS.
Store game state on `game` (`game.score`, `game.health`, `game.state = 'menu'`) so you can watch it. Then ask: did
the player move the way a player expects? Did the goal, score and losing really happen? Is it fun to do twice? Fix
the worst problem, then play again. Say in one sentence what you played and what you saw.

**Really play it, one move at a time** (any genre: platformer, shooter, puzzle, menus): `game({ action: "live",
watch: ["game.score"] })` shows the frame and freezes game time; then `game({ action: "act", move: { keys: ["w"],
seconds: 0.5 } })`, look at the new frame, decide the next move, and so on. Game time only runs during your moves, so
thinking is free. Play until you win, lose or find a bug. `game({ action: "stop" })` ends it.

**Sound and particles:** `game.sfx.play("jump")` and `game.burst("dust", player)` where the thing happens, once
per event. Never write AudioContext or particle code. Guides: `sfx`, `vfx-bursts`.

**Export:** `game({ action: "export", title: "My Game" })` writes ONE HTML file with the scene, the scripts and three.js inside.
It runs offline with a double-click. One-off `run_js` code that was not saved as a script is not exported.
