---
name: mode-isometric
description: Isometric / strategy camera and controls: the classic angles, narrow field of view, 90-degree turns, zoom, gamepad, and a tested rig.
---
# Isometric mode

> Controls: take every input from `game.actions()` and move with `game.moveVector( camera )`, never hand-written axis or sign math. Check with `game {action: "controls"}`. Details in the controls guide (skill "controls").

A fixed angled view for strategy, builders, tactics, puzzles and dioramas.

## Rules
1. **The angle**: true isometric looks down 35.26° (atan(1/√2)) and 45° round; the 2:1 pixel-art look is 26.57°
   down. 30-40° down reads as isometric.
2. **A narrow field of view (15-30°) from further away** makes it look nearly flat, like an isometric drawing, while
   keeping three.js's normal perspective camera.
3. **Turn in 90° steps** (Q / E, or LB / RB) and ease into each turn, so the player keeps their bearings.
4. **Zoom** with the mouse wheel or the d-pad, within limits.
5. **Move in screen directions**: W goes up the screen whatever the view angle. If units move by clicking instead,
   set the rig's `speed` to 0 and raycast from the camera through the click to the ground.
6. **Gamepad**: left stick moves the cursor or hero, LB / RB turn the view, d-pad up / down zooms, A selects, B cancels.

## Camera check
Fails when the camera looks less than 25° or more than 70° down, or when the hero (or the focus object named `player`)
is outside the middle 60% of the frame or smaller than 3% / larger than 35% of it.

## The rig (tested, r188)
Save it as the `camera` script. The hero, cursor or focus object is the object named `player`.
<!-- rig: isometric.js -->
```js
// Isometric rig (three.js r188): a fixed angled view (35 degrees down, 45 degrees round) with a narrow field of
// view, so it looks close to a flat isometric drawing. WASD / left stick moves the hero in screen directions;
// Q / E or LB / RB turn the view in 90-degree steps; the mouse wheel or d-pad up/down zooms.
// Save as a game script: run_js with script: "camera".
const CAM = {
	pitch: 35,           // degrees down (30-40 reads as isometric)
	yaw: 45,             // degrees round; Q / E add or remove 90
	fov: 22,             // narrow = flatter; 15-30
	frameFrac: 0.12,     // hero size / frame height; the distance follows from it
	zoomMin: 0.5, zoomMax: 2.5, // multipliers on that distance
	follow: 5, turnRate: 8, // smoothing (1/s)
	speed: 6,            // hero m/s (set 0 if the game moves units itself, e.g. by clicking)
};
const hero = byName( 'player' );
const box = new THREE.Box3().setFromObject( hero ), size = box.getSize( new THREE.Vector3() ), H = Math.max( 0.3, size.y, size.x, size.z );
const rad = ( d ) => d * Math.PI / 180;
const st = { yaw: rad( CAM.yaw ), wantYaw: rad( CAM.yaw ), zoom: 1, focus: hero.position.clone(), ready: false };
const onWheel = ( e ) => { if ( ! game.playing ) return; st.zoom = Math.max( CAM.zoomMin, Math.min( CAM.zoomMax, st.zoom * Math.exp( e.deltaY * 0.001 ) ) ); e.preventDefault(); };
const onKey = ( e ) => { if ( ! game.playing || e.repeat ) return; const k = e.key.toLowerCase(); if ( k === 'q' ) st.wantYaw -= Math.PI / 2; if ( k === 'e' ) st.wantYaw += Math.PI / 2; };
window.__rigListeners?.forEach( ( [ el, type, fn, o ] ) => el.removeEventListener( type, fn, o ) );
window.__rigListeners = [ [ renderer.domElement, 'wheel', onWheel, { passive: false } ], [ window, 'keydown', onKey ] ];
for ( const [ el, type, fn, o ] of window.__rigListeners ) el.addEventListener( type, fn, o );
game.onPlay( () => { st.ready = false; } );

onFrame( ( t, dt ) => {

	if ( ! game.playing || ! hero ) return;
	dt = Math.min( dt, 0.05 );
	const a = game.actions(), pad = a.pad;
	if ( pad?.hit( 'lb' ) ) st.wantYaw -= Math.PI / 2;
	if ( pad?.hit( 'rb' ) ) st.wantYaw += Math.PI / 2;
	if ( pad?.up ) st.zoom = Math.max( CAM.zoomMin, st.zoom * ( 1 - dt ) );
	if ( pad?.down ) st.zoom = Math.min( CAM.zoomMax, st.zoom * ( 1 + dt ) );
	st.yaw += ( st.wantYaw - st.yaw ) * ( 1 - Math.exp( - CAM.turnRate * dt ) );

	// Screen-relative movement: W goes up the screen whatever the view angle.
	const len = Math.hypot( a.move.x, a.move.y );
	if ( CAM.speed && len > 0.05 ) {

		const step = game.moveVector( camera, a ); // game.actions() + the camera's own axes: no hand-made yaw math
		hero.position.addScaledVector( step, CAM.speed * dt );
		hero.rotation.y = Math.atan2( step.x, step.z );

	}

	if ( ! st.ready ) st.focus.copy( hero.position );
	st.focus.lerp( hero.position, 1 - Math.exp( - CAM.follow * dt ) );
	const dist = st.zoom * H / ( 2 * CAM.frameFrac * Math.tan( rad( CAM.fov ) / 2 ) );
	const back = new THREE.Vector3( Math.sin( st.yaw ) * Math.cos( rad( CAM.pitch ) ), Math.sin( rad( CAM.pitch ) ), Math.cos( st.yaw ) * Math.cos( rad( CAM.pitch ) ) );
	camera.position.copy( st.focus ).addScaledVector( back, dist );
	camera.lookAt( st.focus );
	if ( camera.fov !== CAM.fov || camera.far < dist * 3 ) { camera.fov = CAM.fov; camera.far = Math.max( camera.far, dist * 3 ); camera.updateProjectionMatrix(); }
	st.ready = true;

} );
print( `Isometric rig: ${ CAM.pitch } degrees down, field of view ${ CAM.fov }.` );
```
