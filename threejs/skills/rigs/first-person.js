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
