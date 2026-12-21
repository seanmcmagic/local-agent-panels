---
name: mode-top-down
description: Top-down game camera and controls: height, tilt, dead-zone follow, twin-stick aim, gamepad, and a tested rig.
---
# Top-down mode

> Controls: take every input from `game.actions()` and move with `game.moveVector( camera )`, never hand-written axis or sign math. Check with `game {action: "controls"}`. Details in the controls guide (skill "controls").

The camera hangs above the arena and looks down. The player moves in screen directions: W is always up the screen.

## Rules
1. **Look down 55-90°.** Straight down (90°) reads like a map; 75-80° shows a little of each wall's side and reads
   better for 3D shapes. The rig's `tilt` is the angle off vertical (12° = 78° down).
2. **Height sets how much arena shows.** At height h and vertical fov f, the view covers about `2 · h · tan(f/2)`
   metres top to bottom (18 m up at 50° shows about 17 m). The hero should take 3-25% of the frame.
3. **Dead zone**: let the hero move a metre or two before the camera follows, so small moves don't shake the view;
   then follow smoothly (`1 - exp(-rate · dt)`). This is the "camera window" from Itay Keren's GDC 2015 talk
   "Scroll Back: The Theory and Practice of Cameras in Side-Scrollers".
4. **Move in screen directions, aim separately (twin-stick)**: left stick or WASD moves, right stick or the mouse aims.
   With the mouse, aim at the point under the cursor on the ground plane.
5. **Gamepad**: left stick moves, right stick aims, RT fires, RB dashes, A interacts, Menu pauses.

## Camera check
Fails when the camera looks less than 55° down, the hero is outside the middle 60% of the frame, or smaller than 3% /
larger than 30% of the frame.

## The rig (tested, r188)
Save it as the `camera` script. The hero is the object named `player`.
<!-- rig: top-down.js -->
```js
// Top-down rig (three.js r188): camera high above, looking almost straight down, following the hero with a dead
// zone. WASD / left stick moves in screen directions (W = up the screen); the mouse or the right stick aims
// (twin-stick). Save as a game script: run_js with script: "camera".
const CAM = {
	height: 18,          // camera height above the hero (m); higher = more arena in view
	tilt: 12,            // degrees off vertical, so walls show a little side (0 = straight down; keep under 35)
	fov: 50,
	deadZone: 1.5,       // the hero can move this far (m) before the camera follows
	follow: 6,           // follow smoothing rate (1/s)
	speed: 7, dash: 2.2, // m/s, dash multiplier (Shift / RB)
};
const hero = byName( 'player' );
const rad = ( d ) => d * Math.PI / 180;
const st = { focus: hero.position.clone(), aim: 0, ready: false };
const mouse = new THREE.Vector2(), ray = new THREE.Raycaster(), groundPlane = new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), 0 );
const canvas = renderer.domElement;
const onMove = ( e ) => { const r = canvas.getBoundingClientRect(); mouse.set( ( e.clientX - r.left ) / r.width * 2 - 1, - ( ( e.clientY - r.top ) / r.height * 2 - 1 ) ); st.mouseAt = performance.now(); };
window.__rigListeners?.forEach( ( [ el, type, fn ] ) => el.removeEventListener( type, fn ) );
window.__rigListeners = [ [ canvas, 'mousemove', onMove ] ];
for ( const [ el, type, fn ] of window.__rigListeners ) el.addEventListener( type, fn );
game.onPlay( () => { st.ready = false; } );

onFrame( ( t, dt ) => {

	if ( ! game.playing || ! hero ) return;
	dt = Math.min( dt, 0.05 );
	// game.actions() + game.moveVector(): W / stick up goes up the screen, D / stick right goes right.
	const a = game.actions(), pad = a.pad, len = Math.hypot( a.move.x, a.move.y );
	const step = game.moveVector( camera, a );
	const fast = a.sprint || pad?.rb ? CAM.dash : 1;
	hero.position.addScaledVector( step, CAM.speed * fast * dt );

	// Aim: right stick if pushed, else the mouse point on the ground, else the way the hero walks.
	if ( pad?.connected && Math.hypot( pad.rx, pad.ry ) > 0.3 ) st.aim = Math.atan2( pad.rx, pad.ry );
	else if ( st.mouseAt && performance.now() - st.mouseAt < 3000 ) {

		ray.setFromCamera( mouse, camera ); groundPlane.constant = - hero.position.y;
		const p = ray.ray.intersectPlane( groundPlane, new THREE.Vector3() );
		if ( p ) st.aim = Math.atan2( p.x - hero.position.x, p.z - hero.position.z );

	} else if ( len > 0.1 ) st.aim = Math.atan2( step.x, step.z );
	hero.rotation.y = st.aim;

	// Dead zone: the camera's focus only moves when the hero leaves a small circle around it.
	if ( ! st.ready ) st.focus.copy( hero.position );
	const off = new THREE.Vector3().subVectors( hero.position, st.focus ).setY( 0 ), d = off.length();
	if ( d > CAM.deadZone ) st.focus.addScaledVector( off, ( d - CAM.deadZone ) / d );
	st.focus.y = hero.position.y;
	const want = new THREE.Vector3( st.focus.x, st.focus.y + CAM.height * Math.cos( rad( CAM.tilt ) ), st.focus.z + CAM.height * Math.sin( rad( CAM.tilt ) ) );
	if ( ! st.ready ) camera.position.copy( want ); else camera.position.lerp( want, 1 - Math.exp( - CAM.follow * 2 * dt ) );
	camera.lookAt( camera.position.x, st.focus.y, camera.position.z - ( camera.position.y - st.focus.y ) * Math.tan( rad( CAM.tilt ) ) );
	if ( camera.fov !== CAM.fov ) { camera.fov = CAM.fov; camera.updateProjectionMatrix(); }
	st.ready = true;

} );
print( `Top-down rig: camera ${ CAM.height } m up, ${ CAM.tilt } degrees tilt.` );
```
