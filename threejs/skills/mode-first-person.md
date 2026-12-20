---
name: mode-first-person
description: First-person game camera and controls: eye height, mouse look with pointer lock, WASD, crosshair, gamepad, and a tested rig.
---
# First-person mode

> Controls: take every input from `game.actions()` and move with `game.moveVector( camera )`, never hand-written axis or sign math. Check with `game {action: "controls"}`. Details in the controls guide (skill "controls").

The player sees through the hero's eyes. Everything else follows from that: the camera is the player's head.

## Rules
1. **Camera at the eyes**: copy the player's position plus the eye height (about 1.6 m for a person 1.75 m tall) to the camera every
   frame. Never parent the camera to a body that bobs or rotates on its own.
2. **Don't draw the body.** The player's own body fills the view in first person. Hide its meshes (`visible = false`) and
   keep only hands or a held weapon, named `hands` / `weapon`, placed in front of the camera.
3. **Look with the mouse**: pointer lock on click (`renderer.domElement.requestPointerLock()`), yaw and pitch from
   `movementX/Y`, pitch clamped to about ±85°, rotation order `YXZ` so the view never rolls.
4. **Field of view 70-80°** vertical. Narrower makes turning feel jumpy; wider bends the edges.
5. **Move relative to where you look**, on the ground plane (ignore pitch), with W forward and S back.
6. **A crosshair**: a small dot exactly in the centre of the view (`id="crosshair"`), so the player knows where they aim.
7. **Gamepad**: left stick moves, right stick looks (about 2.6 rad/s at full tilt), A jumps, RT fires, LT aims,
   L3 sprints, Menu pauses. `game.pad()` gives the sticks with the deadzone already applied.

## Camera check
`game` `press`, `playtest` and `act` fail when the camera is more than 0.4 m from the player's box, below 60% of
their height, when the player's own body covers more than 12% of the view, or when there is no centred crosshair.

## The rig (tested, r187)
Save it as the `camera` script (`run_js` with `script: "camera"`). It uses the object named `player` (or makes one).
<!-- rig: first-person.js -->
```js
// First-person rig (three.js r187): camera at the player's eyes, mouse look (pointer lock), WASD / left stick,
// jump, a centred crosshair, gamepad. Save as a game script: run_js with script: "camera".
const CAM = {
	eye: 1.6,            // eye height above the player's feet (m)
	fov: 75,             // vertical degrees; 70-80 suits first person
	speed: 5, sprint: 1.6, jump: 6, gravity: 20, // m/s, sprint multiplier (Shift / L3), jump speed, gravity
	sens: 0.0022, padSens: 2.6, // mouse rad/px, right stick rad/s
	pitchMax: 85,        // degrees up and down
	step: 0.5,           // how high a ledge the player steps up onto (m)
};
let hero = byName( 'player' );
if ( ! hero ) { hero = new THREE.Group(); hero.name = 'player'; scene.add( hero ); }
// In first person the player's own body is not drawn; meshes named hands / weapon / gun stay (the view model).
hero.traverse( ( o ) => { if ( o.isMesh && ! /hand|arm|gun|weapon|viewmodel|sword|tool|torch|flashlight/i.test( o.name ) && ! o.userData.viewmodel ) o.visible = false; } );
const heroParts = new Set(); hero.traverse( ( o ) => heroParts.add( o ) );
const floor = []; scene.traverse( ( o ) => { if ( o.isMesh && ! heroParts.has( o ) && ! /sky|dome|backdrop|water|cloud/i.test( o.name ) && o.material?.side !== THREE.BackSide ) floor.push( o ); } );
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3( 0, - 1, 0 );
const groundAt = ( p ) => { ray.set( new THREE.Vector3( p.x, p.y + CAM.step, p.z ), DOWN ); ray.far = 60; const h = ray.intersectObjects( floor, false )[ 0 ]; return h ? h.point.y : 0; };
const st = { yaw: hero.rotation.y + Math.PI, pitch: 0, vy: 0, onGround: true };
const rad = ( d ) => d * Math.PI / 180;

// Crosshair: a small dot in the middle of the view.
let dot = game.ui.querySelector( '#crosshair' );
if ( ! dot ) { dot = document.createElement( 'div' ); dot.id = 'crosshair'; game.ui.append( dot ); }
dot.style.cssText = 'position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#fff;box-shadow:0 0 0 1.5px rgba(0,0,0,.55);pointer-events:none;display:none';

// Mouse look: click the view to lock the pointer (Esc frees it). Without a lock, drag with the right button.
const canvas = renderer.domElement;
const onClick = () => { if ( game.playing && document.pointerLockElement !== canvas ) canvas.requestPointerLock?.()?.catch?.( () => {} ); };
// Scripts run again after undo and on save: drop the listeners of the last run first.
window.__rigListeners?.forEach( ( [ el, type, fn ] ) => el.removeEventListener( type, fn ) );
window.__rigListeners = [ [ canvas, 'click', onClick ] ];
for ( const [ el, type, fn ] of window.__rigListeners ) el.addEventListener( type, fn );
addEventListener( 'contextmenu', ( e ) => { if ( game.playing ) e.preventDefault(); } );

game.onPlay( () => { st.yaw = hero.rotation.y + Math.PI; st.pitch = 0; st.vy = 0; dot.style.display = 'block'; } );
game.onStop( () => { dot.style.display = 'none'; if ( document.pointerLockElement === canvas ) document.exitPointerLock(); } );

onFrame( ( t, dt ) => {

	if ( ! game.playing ) return;
	dt = Math.min( dt, 0.05 );
	// All input comes from game.actions() (keyboard, mouse and gamepad, signs already right): see the controls guide.
	const a = game.actions();
	st.yaw -= a.look.x; st.pitch += a.look.y; // look.x > 0 turns right (yaw goes down), look.y > 0 looks up
	st.pitch = Math.max( - rad( CAM.pitchMax ), Math.min( rad( CAM.pitchMax ), st.pitch ) );

	// Move on the ground plane, relative to where the player looks.
	camera.rotation.set( st.pitch, st.yaw, 0, 'YXZ' );
	const sprint = a.sprint ? CAM.sprint : 1;
	hero.position.addScaledVector( game.moveVector( camera, a ), CAM.speed * sprint * dt );

	// Jump and gravity; stand on whatever is below.
	const g = groundAt( hero.position );
	if ( st.onGround && a.jump ) { st.vy = CAM.jump; st.onGround = false; }
	st.vy -= CAM.gravity * dt; hero.position.y += st.vy * dt;
	if ( hero.position.y <= g ) { hero.position.y = g; st.vy = 0; st.onGround = true; }
	hero.rotation.y = st.yaw + Math.PI; // the player faces where the camera looks

	camera.position.set( hero.position.x, hero.position.y + CAM.eye, hero.position.z );
	camera.rotation.set( st.pitch, st.yaw, 0, 'YXZ' );
	if ( camera.fov !== CAM.fov ) { camera.fov = CAM.fov; camera.updateProjectionMatrix(); }

} );
print( `First-person rig: eye ${ CAM.eye } m, ${ floor.length } floor meshes. Click the view to look with the mouse.` );
```
