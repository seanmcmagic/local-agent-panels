// Side-scroller rig (three.js r187, 2.5D): the hero runs along x and jumps; the camera looks along -z from the
// side, follows x with a look-ahead and y gently, and never turns. A / D or the left stick run; Space / A jumps
// (hold for higher, release early for a short hop). Save as a game script: run_js with script: "camera".
const CAM = {
	frameFrac: 0.2,      // hero height / frame height (0.15-0.25 shows enough level)
	fov: 45,             // a narrower field of view keeps the side view flat
	lookAhead: 2.5,      // metres of extra view in the running direction
	followX: 5, followY: 3, // smoothing rates (1/s); y follows more slowly so jumps don't shake the view
	lift: 1.2,           // camera looks this far above the hero's middle
	laneZ: 0,            // the hero stays on this z
	speed: 7, accel: 40, jump: 9, gravity: 26, lowJump: 2.2, // run m/s, m/s^2, jump m/s, gravity, early-release cut
	coyote: 0.1, buffer: 0.12, // seconds: jump just after leaving a ledge / just before landing still counts
};
const hero = byName( 'player' );
const box = new THREE.Box3().setFromObject( hero ), H = Math.max( 0.3, box.max.y - box.min.y ), W = Math.max( 0.2, ( box.max.x - box.min.x ) / 2 );
const foot = box.min.y - hero.position.y;
const heroParts = new Set(); hero.traverse( ( o ) => heroParts.add( o ) );
const floor = []; scene.traverse( ( o ) => { if ( o.isMesh && ! heroParts.has( o ) && ! /sky|dome|backdrop|water|cloud/i.test( o.name ) && o.material?.side !== THREE.BackSide ) floor.push( o ); } );
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3( 0, - 1, 0 );
const SIDE = [ new THREE.Vector3( 1, 0, 0 ), new THREE.Vector3( - 1, 0, 0 ) ];
// Is there a wall within `reach` metres ahead, at knee, waist or head height?
const wallAhead = ( p, dir, reach ) => [ 0.3, 0.55, 0.9 ].some( ( f ) => { ray.set( new THREE.Vector3( p.x, p.y + foot + H * f, CAM.laneZ ), SIDE[ dir > 0 ? 0 : 1 ] ); ray.far = reach; return ray.intersectObjects( floor, false ).length > 0; } );
const groundAt = ( p ) => { ray.set( new THREE.Vector3( p.x, p.y + foot + 0.3, CAM.laneZ ), DOWN ); ray.far = 80; const h = ray.intersectObjects( floor, false )[ 0 ]; return h ? h.point.y - foot : - Infinity; };
const st = { vx: 0, vy: 0, onGround: false, sinceGround: 9, sinceJump: 9, facing: 1, cam: new THREE.Vector3(), ready: false, start: hero.position.clone() };
const rad = ( d ) => d * Math.PI / 180;
const dist = H / ( 2 * CAM.frameFrac * Math.tan( rad( CAM.fov ) / 2 ) );
game.onPlay( () => { hero.position.copy( st.start ); st.vx = st.vy = 0; st.ready = false; } );

onFrame( ( t, dt ) => {

	if ( ! game.playing || ! hero ) return;
	dt = Math.min( dt, 0.05 );
	const a = game.actions(); // keyboard, d-pad and left stick, signs already right: move.x > 0 runs right on screen
	const ix = a.move.x;
	st.vx += Math.max( - CAM.accel * dt, Math.min( CAM.accel * dt, ix * CAM.speed - st.vx ) );
	if ( Math.abs( ix ) > 0.1 ) st.facing = Math.sign( ix );

	const jumpHeld = a.jump || game.key( 'w' ) || game.key( 'arrowup' );
	if ( jumpHeld && ! st.held ) st.sinceJump = 0; st.held = jumpHeld;
	st.sinceJump += dt; st.sinceGround = st.onGround ? 0 : st.sinceGround + dt;
	if ( st.sinceJump < CAM.buffer && st.sinceGround < CAM.coyote ) { st.vy = CAM.jump; st.onGround = false; st.sinceJump = st.sinceGround = 9; }
	st.vy -= CAM.gravity * ( st.vy > 0 && ! jumpHeld ? CAM.lowJump : 1 ) * dt;

	if ( st.vx && wallAhead( hero.position, st.vx, W + Math.abs( st.vx * dt ) ) ) st.vx = 0; // walls and platform sides stop the run
	hero.position.x += st.vx * dt;
	hero.position.y += st.vy * dt;
	hero.position.z = CAM.laneZ;
	const g = groundAt( hero.position );
	if ( st.vy <= 0 && hero.position.y <= g ) { hero.position.y = g; st.vy = 0; st.onGround = true; } else if ( hero.position.y > g + 0.05 ) st.onGround = false;
	if ( hero.position.y < - 30 ) { hero.position.copy( st.start ); st.vx = st.vy = 0; } // fell off: back to the start
	hero.rotation.y = st.facing > 0 ? Math.PI / 2 : - Math.PI / 2;

	// Camera: same z distance always; x leads the run, y lags a little.
	const want = new THREE.Vector3( hero.position.x + st.facing * CAM.lookAhead, hero.position.y + foot + H / 2 + CAM.lift, CAM.laneZ + dist );
	if ( ! st.ready ) st.cam.copy( want );
	st.cam.x += ( want.x - st.cam.x ) * ( 1 - Math.exp( - CAM.followX * dt ) );
	st.cam.y += ( want.y - st.cam.y ) * ( 1 - Math.exp( - CAM.followY * dt ) );
	st.cam.z = want.z;
	camera.position.copy( st.cam );
	camera.lookAt( st.cam.x, st.cam.y - CAM.lift * 0.6, CAM.laneZ );
	if ( camera.fov !== CAM.fov ) { camera.fov = CAM.fov; camera.updateProjectionMatrix(); }
	st.ready = true;

} );
print( `Side-scroller rig: hero ${ H.toFixed( 2 ) } m, camera ${ dist.toFixed( 1 ) } m to the side, ${ floor.length } floor meshes.` );
