---
name: controls
description: Game controls that are never backwards - one action map for keyboard, mouse and gamepad (game.actions), camera-relative movement (game.moveVector), the sign rules, and the controls check.
---
# Controls

Backwards controls are the most common bug in made-by-a-model games: W walks toward the camera, A and D are swapped,
the mouse turns the wrong way, or the stick looks down when pushed up. They all come from writing axis math by hand.
**Do not write it.** The panel gives you the inputs with the signs already right.

## The action map: `game.actions()`

Call it once per frame inside `onFrame`. Keyboard, mouse and gamepad (standard mapping) all land in the same fields:

| Field | Meaning | Keyboard / mouse | Gamepad |
|---|---|---|---|
| `move.x` | +1 = right on screen | D / right arrow, A = -1 | left stick right, d-pad |
| `move.y` | +1 = forward, away from the camera, up the screen | W / up arrow, S = -1 | left stick **up** |
| `look.x` | > 0 = turn the view right (radians this frame) | mouse right (pointer lock or right-drag) | right stick right |
| `look.y` | > 0 = look up (radians this frame) | mouse up | right stick **up** |
| `jump` | held | Space | A |
| `attack` | held | F or left click | RT |
| `interact` | held | E | X |
| `sprint` | held | Shift | LB or L3 |
| `aim` | held | | LT |
| `pause` | held | Esc | Menu |
| `throttle`, `brake` | 0 to 1 | W, S | RT, LT |
| `hit( name )` | true on the frame it was pressed | | |
| `pad` | the raw gamepad (`lx ly rx ry`, buttons `a b x y lb rb lt rt`, `pad.hit('a')`) | | |

`game.input.invertY = true` flips look.y for players who want inverted look; `game.input.mouseSens` and
`game.input.lookRate` set the speeds. Never flip a sign in your own code instead.

## Moving: `game.moveVector( camera )`

Returns the world-space direction for `move` (length 0 to 1), relative to what the camera sees:

```js
onFrame( ( t, dt ) => {
	if ( ! game.playing ) return;
	const a = game.actions();
	const step = game.moveVector( camera, a );          // W = away from the camera, D = right on screen
	hero.position.addScaledVector( step, 6 * ( a.sprint ? 1.6 : 1 ) * dt );
	if ( step.lengthSq() > 0.01 ) hero.rotation.y = Math.atan2( step.x, step.z ); // face the way it walks (model faces +z)
	if ( a.hit( 'jump' ) && onGround ) vy = 7;
} );
```

It works for every camera: behind the hero, at the eyes, above it, at an angle. `game.cameraBasis( camera )` gives
`{ forward, right }` on the ground if you need them.

## Turning the camera

Add `look` to your yaw and pitch. With `camera.rotation.set( pitch, yaw, 0, 'YXZ' )` (first person):
`yaw -= a.look.x; pitch += a.look.y;`. With an orbit camera whose pitch means "looking down": `yaw -= a.look.x;
pitch -= a.look.y;`. Mode rigs already do this: use the rig for your mode and change only its numbers.

## The sign rules (if you must read raw input)

- three.js cameras look down **-Z**: a camera's forward is `-Z` of its matrix, flattened onto the ground.
- right = forward x up (`new Vector3().crossVectors( forward, UP )`). `UP x forward` is **left**.
- Gamepad stick **up is -1** on axis 1 (left) and axis 3 (right): negate it for forward and for look-up.
- Mouse `movementX > 0` is right: turning right **decreases** yaw (rotation about +Y is to the left).
- Mouse `movementY > 0` is down: looking up needs `-movementY`.

## Gamepad: menus, rumble, prompts

Every game must be playable with only a gamepad. The panel does most of it:
- **Menus work by themselves** when start, pause, win and lose screens are real `<button>` elements in `game.ui`, near
  the middle of the view: the d-pad or left stick moves a highlight, A presses, B goes back, Menu resumes. Give the
  button that should be picked first `data-first`, and a back button `data-back`. While a menu is open the game gets no
  pad input, and the A that pressed "Start" does not also jump. Remove or hide the menu (`display: none`) to close it.
- Pause: `if ( a.hit( 'pause' ) ) openPause();` (Menu on the pad, Esc on the keyboard).
- Prompts: `const go = game.pad().active ? 'A' : 'Enter';` then "Press A to start" for a pad, "Press Enter to start" for keys.
- Rumble on a hit, a crash or a landing, short and rare: `game.pad().rumble( 0.6, 0.3, 120 )` (strong 0-1, weak 0-1, ms).
- `game.pad().lost` is true for one frame when the pad disconnects: open the pause screen.
- No on-screen sticks or buttons for touch unless the user asks.

## Check it: `game {action: "controls"}`

Run it after the camera and controls stage and after every change to movement. It presses W, A, S, D, moves the mouse,
pushes both sticks and jumps, and says what happened on screen, for example
`A: expected the hero to move left on screen, but it moved 7.9 m right`. Fix until it passes; it puts the hero back
where it was afterwards. If a start or "Try again" menu is open it presses A first, like a player; never fake a gamepad yourself. In a side-scroller it checks left, right and jump; in racing, throttle and steering.
