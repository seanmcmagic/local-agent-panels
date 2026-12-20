import { decideMode } from '../../js/modes.js';
const cases = [
 ['Make a game where you collect glowing coins in a haunted mansion before the ghosts catch you', 'card'],
 ['Build a third-person platformer: a fox jumping across floating islands to reach a lighthouse', 'third-person'],
 ['Make an FPS in a neon warehouse with three enemy drones and a health bar', 'first-person'],
 ['A top-down twin-stick arena shooter with waves of slimes', 'top-down'],
 ['Make a side-scrolling runner where a cat jumps over boxes', 'side-scroller'],
 ['Build a tower defense game on a small island', 'isometric'],
 ['Make a kart racing game on a beach track with three laps', 'racing'],
 ['Make a small island with a lighthouse at sunset', 'none'],
 ['Build a game where you play as a knight and fight a dragon', 'card'],
 ['Create a puzzle game where you push crates onto targets to win', 'card'],
 ['Make a cozy cabin interior with a fireplace and a cat on the rug', 'none'],
 ['Build a game: dodge falling rocks and collect gems for score', 'card'],
];
let pass = 0;
for (const [p, want] of cases) { const d = decideMode(p); const got = d.action === 'detected' ? d.mode : d.action; const ok = got === want; pass += ok; console.log(ok ? 'PASS' : 'FAIL', want.padEnd(13), got.padEnd(13), d.matched ? `"${d.matched}"` : '', '|', p.slice(0, 70)); }
console.log(pass + '/' + cases.length); process.exit(pass === cases.length ? 0 : 1);
