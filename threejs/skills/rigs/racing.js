// Racing / vehicle rig (three.js r187): arcade driving plus a chase camera that sits behind and above, pulls back
// and widens the view with speed, and leans into turns. W / RT throttle, S / LT brake and reverse, A / D or the
// left stick steer, Space / A handbrake. The vehicle object is "player" and faces +z (or set userData.forward).
// Save as a game script: run_js with script: "camera".
const CAR = {
	maxSpeed: 32, accel: 14, brake: 26, reverse: 8, drag: 0.35, // m/s, m/s^2
	steer: 2.2,          // turn rate at low speed (rad/s); it eases off at top speed
	grip: 6,             // how fast sideways sliding dies away (lower = more drift)
	handbrakeGrip: 1.2,
};
const CAM = {
	frameFrac: 0.2, frameFracFast: 0.12, // vehicle height / frame height, slow and at top speed
	fov: 60, fovFast: 74, // widen slowly with speed
	height: 0.35,        // camera height as a share of its distance behind
	lookAhead: 0.4,      // aim this many seconds ahead of the vehicle
	follow: 7, turnLag: 4, // smoothing (1/s): position, and how fast the camera swings round behind
};
const hero = byName( 'player' );
const box = new THREE.Box3().setFromObject( hero ), size = box.getSize( new THREE.Vector3() );
const H = Math.max( 0.4, size.y ), L = Math.max( size.x, size.z );
const fwdLocal = new THREE.Vector3( ...( hero.userData.forward || [ 0, 0, 1 ] ) ).normalize();
const baseYaw = Math.atan2( fwdLocal.x, fwdLocal.z );
const rad = ( d ) => d * Math.PI / 180;
const st = { vel: new THREE.Vector3(), heading: hero.rotation.y + baseYaw, camYaw: 0, fov: CAM.fov, ready: false, start: hero.position.clone(), startRot: hero.rotation.y };
game.onPlay( () => { hero.position.copy( st.start ); hero.rotation.y = st.startRot; st.heading = st.startRot + baseYaw; st.vel.set( 0, 0, 0 ); st.ready = false; } );

onFrame( ( t, dt ) => {

	if ( ! game.playing || ! hero ) return;
	dt = Math.min( dt, 0.05 );
	// game.actions(): throttle W / RT, brake S / LT, move.x > 0 = steer right (D / stick right), jump = Space / A.
	const a = game.actions();
	const throttle = a.throttle > 0.5 ? 1 : 0, brake = a.brake > 0.5 ? 1 : 0;
	const steer = - a.move.x; // this rig's steer is positive to the left (heading grows to the left)
	const handbrake = a.jump;

	const fwd = new THREE.Vector3( Math.sin( st.heading ), 0, Math.cos( st.heading ) );
	let speed = st.vel.dot( fwd );
	if ( throttle ) speed += CAR.accel * dt;
	if ( brake ) speed -= ( speed > 0.5 ? CAR.brake : CAR.accel * 0.6 ) * dt;
	speed -= speed * CAR.drag * dt;
	speed = Math.max( - CAR.reverse, Math.min( CAR.maxSpeed, speed ) );
	// Steering: strongest at moderate speed, none when stopped, reversed when backing up.
	const s = Math.abs( speed ) / CAR.maxSpeed;
	st.heading += steer * CAR.steer * Math.min( 1, Math.abs( speed ) / 4 ) * ( 1 - 0.5 * s ) * Math.sign( speed || 1 ) * dt;
	// Grip: the sideways part of the velocity fades, faster with more grip.
	const side = st.vel.clone().sub( fwd.clone().multiplyScalar( st.vel.dot( fwd ) ) );
	side.multiplyScalar( Math.exp( - ( handbrake ? CAR.handbrakeGrip : CAR.grip ) * dt ) );
	const nf = new THREE.Vector3( Math.sin( st.heading ), 0, Math.cos( st.heading ) );
	st.vel.copy( nf.multiplyScalar( speed ) ).add( side );
	hero.position.addScaledVector( st.vel, dt );
	hero.rotation.y = st.heading - baseYaw;

	// Chase camera: behind the heading, further back and wider with speed.
	if ( ! st.ready ) st.camYaw = st.heading;
	st.camYaw += Math.atan2( Math.sin( st.heading - st.camYaw ), Math.cos( st.heading - st.camYaw ) ) * ( 1 - Math.exp( - CAM.turnLag * dt ) );
	st.fov += ( CAM.fov + ( CAM.fovFast - CAM.fov ) * s - st.fov ) * ( 1 - Math.exp( - 1.5 * dt ) );
	const frac = CAM.frameFrac + ( CAM.frameFracFast - CAM.frameFrac ) * s;
	const dist = Math.max( L * 1.2, H / ( 2 * frac * Math.tan( rad( st.fov ) / 2 ) ) );
	const want = hero.position.clone().add( new THREE.Vector3( - Math.sin( st.camYaw ) * dist, dist * CAM.height + H * 0.5, - Math.cos( st.camYaw ) * dist ) );
	if ( ! st.ready ) camera.position.copy( want ); else camera.position.lerp( want, 1 - Math.exp( - CAM.follow * dt ) );
	const aim = hero.position.clone().addScaledVector( st.vel, CAM.lookAhead ).add( new THREE.Vector3( 0, H * 0.8, 0 ) );
	camera.lookAt( aim );
	if ( Math.abs( camera.fov - st.fov ) > 0.05 ) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
	game.speed = Math.abs( speed ); // for the HUD: km/h = game.speed * 3.6
	st.ready = true;

} );
print( `Racing rig: vehicle ${ L.toFixed( 1 ) } m long, top speed ${ CAR.maxSpeed } m/s.` );
