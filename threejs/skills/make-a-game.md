---
name: make-a-game
description: Turn a scene into a playable game: game scripts, keyboard input, play mode, playtesting, export.
---
# Make a game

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

**Camera that follows the player:**
```js
const p = byName('player'), off = new THREE.Vector3(0, 4, 8), want = new THREE.Vector3();
const ray = new THREE.Raycaster(), dir = new THREE.Vector3(), solid = [];   // fill solid with walls/buildings once
scene.traverse((o) => { if (o.isMesh && o.name.startsWith('building')) solid.push(o); });
onFrame((t, dt) => {
  if (!game.playing) return;
  want.copy(p.position).add(off);
  // never let the camera go inside a wall: if something is between player and camera, stop just in front of it
  dir.subVectors(want, p.position); const len = dir.length(); ray.set(p.position, dir.normalize()); ray.far = len;
  const hit = ray.intersectObjects(solid, false)[0];
  if (hit) want.copy(p.position).addScaledVector(dir, Math.max(0.5, hit.distance - 0.4));
  camera.position.lerp(want, 1 - Math.exp(-6 * dt)); camera.lookAt(p.position);
});
```
Start the player somewhere open (a street or a rooftop centre), not touching a wall. If a `look` shows one flat colour
filling the view, the camera is inside something: move the player or the camera before going on.

**HUD:** plain HTML over the viewport. Add it to `game.ui` (the box over the game view; in the exported game it is the page), in one element with a fixed id,
create it only if missing, and hide it when `!game.playing`.
```js
let hud = document.getElementById('hud-score'); if (!hud) { hud = document.createElement('div'); hud.id = 'hud-score';
hud.style.cssText = 'position:fixed;top:12px;right:16px;color:#fff;font:600 20px system-ui;z-index:10;pointer-events:none'; game.ui.append(hud); }
```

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

**Export:** `game({ action: "export", title: "My Game" })` writes ONE HTML file with the scene, the scripts and three.js inside.
It runs offline with a double-click. One-off `run_js` code that was not saved as a script is not exported.
