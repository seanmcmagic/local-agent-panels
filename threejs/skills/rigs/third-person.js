// Third-person camera rig (three.js r187). Save as a game script: run_js with script: "camera".
// Pick how big the hero is on screen; the rig works out the distance. Recentres behind the hero when the player
// stops steering the camera, pulls back and widens the view with speed, and slides in front of walls.
// With MOVE.on it also walks the hero (WASD / left stick, relative to the camera; Space / A jumps). Turn it off
// when the game moves the hero itself. Walls, furniture and people stop the hero; `mesh.userData.solid = false` lets it walk through. Right stick or mouse (pointer lock, or right-drag) turns the camera.
const hero = byName( 'player' );
const CAM = {
	frameFrac: 0.3,      // hero height / frame height when standing (0.25-0.4 reads well for a character game)
	frameFracFast: 0.14, // ...at full speed: smaller hero, more city in view
	fov: 62, fovFast: 74, // vertical degrees; widen slowly (fast FOV changes cause motion sickness)
	speedFull: 22,       // m/s that counts as "full speed" (a swing)
	pivot: 0.85,         // pivot at 85% of hero height (chest / head)
	side: 0.35,          // shoulder offset to the right, in metres (0 = centred)
	lookUp: 0.12,        // aim this far above the pivot, as a share of the camera distance: hero sits below centre
	lookAhead: 0.35,     // lead the hero's travel by this many seconds of motion (capped at 6 m)
	pitch: 14, pitchMin: -20, pitchMax: 60, // degrees; positive looks down at the hero
	recenterAfter: 1.0, recenterRate: 2.5, // seconds without camera input, then ease behind the hero
	follow: 9, pullIn: 30, // smoothing rates (1/s): normal follow, and snapping in when a wall is in the way
	minDist: 1.2, probe: 0.35, // closest the camera may get, and the gap kept in front of walls
};
const MOVE = { on: true, speed: 6, sprint: 1.6, jump: 7, gravity: 22, turn: 12, step: 0.5 }; // m/s, Shift / L3, m/s, m/s^2, facing rate, ledge height

const v = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const box = new THREE.Box3().setFromObject( hero );
const H = Math.max( 0.3, box.max.y - box.min.y ), foot = box.min.y - hero.getWorldPosition( v() ).y;
const R = Math.min( 0.45, Math.max( 0.15, Math.min( box.max.x - box.min.x, box.max.z - box.min.z ) / 2 ) ); // how wide the hero is for walls and doorways
const heroParts = new Set(); hero.traverse( ( o ) => heroParts.add( o ) );
const walls = [], floor = [], solid = [], people = new Set(); // filled by survey() when play starts
const ray = new THREE.Raycaster();
const st = { yaw: null, pitch: CAM.pitch * Math.PI / 180, input: - 1e9, pos: v(), look: v(), prev: null, vel: v(), fov: CAM.fov, ready: false };
const clamp01 = ( x ) => Math.max( 0, Math.min( 1, x ) ), wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
const rad = ( d ) => d * Math.PI / 180;

// Input: game.actions() reads keyboard, mouse (pointer lock or right-drag) and gamepad with the signs already right.
const onMenu = ( e ) => { if ( game.playing ) e.preventDefault(); };
// Scripts run again after undo and on save: drop the listeners of the last run first.
window.__rigListeners?.forEach( ( [ el, type, fn ] ) => el.removeEventListener( type, fn ) );
window.__rigListeners = [ [ window, 'contextmenu', onMenu ] ];
for ( const [ el, type, fn ] of window.__rigListeners ) el.addEventListener( type, fn );
const down = new THREE.Raycaster(), DOWN = v( 0, - 1, 0 );
const groundAt = ( p ) => { down.set( v( p.x, p.y + foot + MOVE.step, p.z ), DOWN ); down.far = 60; const h = down.intersectObjects( floor, false )[ 0 ]; return ( h ? h.point.y : 0 ) - foot; }; // where the hero's origin goes when its feet are on the ground
// What stops the hero: anything at least knee-high and not tiny (coins and other pickups do not), and people.
const leafy = ( o ) => { for ( ; o && o !== scene; o = o.parent ) if ( /tree|palm|bush|hedge|leaf|leaves|foliage/i.test( o.name ) ) return true; return false; };
const survey = () => {
	walls.length = floor.length = solid.length = 0; people.clear();
	scene.traverse( ( o ) => {
		if ( ! o.isMesh || heroParts.has( o ) ) return;
		if ( o.isSkinnedMesh ) { let top = o; while ( top.parent && top.parent !== scene ) top = top.parent; if ( top.userData.solid !== false ) people.add( top ); return; }
		if ( o.material?.side === THREE.BackSide || /sky|dome|backdrop/i.test( o.name ) ) return;
		const s = new THREE.Box3().setFromObject( o ).getSize( v() );
		if ( s.length() > 2 * H && ! leafy( o ) ) walls.push( o ); // anything bigger than the hero blocks the camera, except trees
		if ( /water|cloud/i.test( o.name ) ) return;
		floor.push( o );
		if ( o.userData.solid ?? ( s.y > 0.3 * H && Math.max( s.x, s.y, s.z ) > 0.45 * H ) ) solid.push( o );
	} );
};
survey();
const shown = ( o ) => { for ( ; o; o = o.parent ) if ( ! o.visible ) return false; return true; };
const side = new THREE.Raycaster();
const blocked = ( dir, far ) => { // three rays wide, at knee and chest height
	const p = hero.position, across = v( - dir.z, 0, dir.x ); side.far = R + far;
	for ( const h of [ Math.min( MOVE.step + 0.05, 0.4 * H ), 0.65 * H ] ) for ( const w of [ 0, - 0.8 * R, 0.8 * R ] ) {
		side.set( v( p.x, p.y + foot + h, p.z ).addScaledVector( across, w ), dir );
		if ( side.intersectObjects( solid, false ).some( ( hit ) => shown( hit.object ) ) ) return true;
	}
	const now = v(), next = p.clone().addScaledVector( dir, far );
	for ( const o of people ) if ( shown( o ) ) { o.getWorldPosition( now ); if ( Math.abs( now.y - p.y - foot ) > H ) continue; const d = Math.hypot( next.x - now.x, next.z - now.z ); if ( d < R + 0.25 && d < Math.hypot( p.x - now.x, p.z - now.z ) ) return true; }
	return false;
};
const body = { vy: 0, onGround: true, start: hero.position.clone() };
game.onPlay( () => { if ( MOVE.on ) { hero.position.copy( body.start ); body.vy = 0; } } );

game.onPlay( () => { st.ready = false; st.yaw = null; st.pitch = CAM.pitch * Math.PI / 180; survey(); } ); // again: things may have been added since this script was saved

onFrame( ( t, dt ) => {

	if ( ! game.playing || ! hero ) return;
	dt = Math.min( dt, 0.05 );
	if ( game.jumped ) { game.jumped = false; st.ready = false; body.vy = 0; } // carried somewhere else (a lift, the Metro): the camera cuts to behind the hero
	if ( MOVE.on ) walk( dt );
	const pivot = hero.getWorldPosition( v() ).add( v( 0, foot + H * CAM.pivot, 0 ) );
	if ( ! st.ready || ! st.prev ) { st.prev = pivot.clone(); st.vel.set( 0, 0, 0 ); }
	st.vel.lerp( pivot.clone().sub( st.prev ).divideScalar( Math.max( dt, 1e-3 ) ), 1 - Math.exp( - 8 * dt ) );
	st.prev.copy( pivot );
	const flat = v( st.vel.x, 0, st.vel.z ), speed = flat.length(), s = clamp01( speed / CAM.speedFull );

	// Yaw = the direction the camera looks. Start behind the hero, then the player steers, or it recentres.
	if ( st.yaw === null || ! st.ready ) st.yaw = hero.rotation.y || 0;
	const a = game.actions(), now = performance.now() / 1000;
	if ( a.look.x || a.look.y ) { st.yaw -= a.look.x; st.pitch -= a.look.y; st.input = now; } // look.x > 0 turns right, look.y > 0 looks up (pitch is "down")
	if ( now - st.input > CAM.recenterAfter && speed > 1.5 ) {

		const heading = Math.atan2( flat.x, flat.z ), diff = wrap( heading - st.yaw );
		if ( Math.abs( diff ) < rad( 135 ) ) st.yaw += diff * ( 1 - Math.exp( - CAM.recenterRate * dt ) ); // never flip round when running at the camera

	}
	st.pitch = Math.max( rad( CAM.pitchMin ), Math.min( rad( CAM.pitchMax ), st.pitch ) );

	// Distance from the wanted on-screen size: hero height / frame height = H / (2 d tan(fov/2)).
	st.fov += ( CAM.fov + ( CAM.fovFast - CAM.fov ) * s - st.fov ) * ( 1 - Math.exp( - 2 * dt ) );
	const frac = CAM.frameFrac + ( CAM.frameFracFast - CAM.frameFrac ) * s;
	const dist = H / ( 2 * frac * Math.tan( rad( st.fov ) / 2 ) );
	const fwd = v( Math.sin( st.yaw ), 0, Math.cos( st.yaw ) ), right = v( - Math.cos( st.yaw ), 0, Math.sin( st.yaw ) );
	const back = v( - fwd.x * Math.cos( st.pitch ), Math.sin( st.pitch ), - fwd.z * Math.cos( st.pitch ) );
	const want = pivot.clone().addScaledVector( back, dist ).addScaledVector( right, CAM.side );

	// Walls: cast from the pivot to where the camera wants to be; stop in front of the first hit.
	const toWant = want.clone().sub( pivot ), len = toWant.length();
	ray.set( pivot, toWant.normalize() ); ray.far = len;
	const hit = ray.intersectObjects( walls, false ).find( ( h ) => shown( h.object ) ); // hidden things (a Metro hall before the ride) are no wall
	let rate = CAM.follow;
	if ( hit ) { want.copy( pivot ).addScaledVector( toWant, Math.max( CAM.minDist, hit.distance - CAM.probe ) ); rate = CAM.pullIn; }
	if ( ! st.ready ) { st.pos.copy( want ); }
	st.pos.lerp( want, 1 - Math.exp( - rate * dt ) );
	camera.position.copy( st.pos );

	// Aim above the pivot (hero below centre) and ahead of travel; lean toward game.cameraAnchor when the game sets one.
	const aim = pivot.clone().add( v( 0, dist * CAM.lookUp, 0 ) ).addScaledVector( flat.clone().normalize(), Math.min( 6, speed * CAM.lookAhead ) ).addScaledVector( right, CAM.side ); // same shoulder offset as the camera, so W walks straight ahead
	const anchor = game.cameraAnchor; // a Vector3 the game sets while swinging, grappling or locked on; null otherwise
	if ( anchor ) aim.lerp( anchor, 0.2 );
	if ( ! st.ready ) st.look.copy( aim );
	st.look.lerp( aim, 1 - Math.exp( - 12 * dt ) );
	camera.lookAt( st.look );
	if ( Math.abs( camera.fov - st.fov ) > 0.05 ) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
	st.ready = true;

} );

function walk( dt ) {

	// W / stick up moves away from the camera, D / stick right moves right on screen: game.moveVector does the axis math.
	const a = game.actions(), len = Math.hypot( a.move.x, a.move.y );
	const step = game.moveVector( camera, a );
	const sprint = a.sprint ? MOVE.sprint : 1;
	const go = step.clone().multiplyScalar( MOVE.speed * sprint * dt ); // each axis on its own, so the hero slides along a wall
	for ( const k of [ 'x', 'z' ] ) if ( go[ k ] ) { const dir = v(); dir[ k ] = Math.sign( go[ k ] ); if ( ! blocked( dir, Math.abs( go[ k ] ) ) ) hero.position[ k ] += go[ k ]; }
	if ( len > 0.05 ) { const face = Math.atan2( step.x, step.z ); hero.rotation.y += wrap( face - hero.rotation.y ) * ( 1 - Math.exp( - MOVE.turn * dt ) ); }
	const g = groundAt( hero.position );
	if ( body.onGround && a.jump ) { body.vy = MOVE.jump; body.onGround = false; }
	body.vy -= MOVE.gravity * dt; hero.position.y += body.vy * dt;
	if ( hero.position.y <= g ) { hero.position.y = g; body.vy = 0; body.onGround = true; }

}
print( `Camera rig: hero ${ H.toFixed( 2 ) } m tall, ${ walls.length } wall meshes, standing distance ${ ( H / ( 2 * CAM.frameFrac * Math.tan( rad( CAM.fov ) / 2 ) ) ).toFixed( 1 ) } m` );
