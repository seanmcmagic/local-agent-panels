// game.pad(): the first connected gamepad in the standard mapping, read once per frame.
// The same source runs in the panel and inside exported games (PAD_SRC is embedded as text).
// Sticks have a radial deadzone (0.18), rescaled so they start at 0. Buttons: held (pad.a) and pressed this frame (pad.hit('a')).
// Standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12-15 d-pad up/down/left/right.
export const PAD_SRC = `( () => {
	const NAMES = [ 'a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'l3', 'r3', 'up', 'down', 'left', 'right' ];
	const DEAD = 0.18;
	let frame = -1, cached = null, prev = {};
	const stick = ( x, y ) => { const m = Math.hypot( x, y ); if ( m < DEAD ) return [ 0, 0 ]; const k = Math.min( 1, ( m - DEAD ) / ( 1 - DEAD ) ) / m; return [ x * k, y * k ]; };
	return function pad( frameNo ) {
		if ( frameNo === frame && cached ) return cached;
		frame = frameNo;
		const p = [ ...( navigator.getGamepads ? navigator.getGamepads() : [] ) ].find( ( g ) => g && g.connected );
		const s = { connected: !! p, id: p ? p.id : '', lx: 0, ly: 0, rx: 0, ry: 0 };
		const now = {};
		if ( p ) {
			[ s.lx, s.ly ] = stick( p.axes[ 0 ] || 0, p.axes[ 1 ] || 0 );
			[ s.rx, s.ry ] = stick( p.axes[ 2 ] || 0, p.axes[ 3 ] || 0 );
			NAMES.forEach( ( n, i ) => { const b = p.buttons[ i ]; now[ n ] = !! b && ( b.pressed || b.value > 0.5 ); } );
		}
		for ( const n of NAMES ) s[ n ] = !! now[ n ];
		const hits = new Set( NAMES.filter( ( n ) => now[ n ] && ! prev[ n ] ) );
		prev = now;
		s.hit = ( n ) => hits.has( n );
		cached = s;
		return s;
	};
} )()`;

export const makePad = () => ( 0, eval )( PAD_SRC ); // eslint-disable-line no-eval

// game.actions(): ONE action map for keyboard, mouse and gamepad, so no game script does its own axis math.
//   move.x  +1 = right (D, right arrow, left stick right)      move.y  +1 = forward / up the screen (W, up arrow, stick UP)
//   look.x  > 0 = turn right (mouse right, right stick right)   look.y  > 0 = look up (mouse up, right stick up; invertY flips)
//   look is in radians for this frame (mouse: px * mouseSens; stick: rate * dt), so a rig just adds it.
//   jump attack interact sprint aim pause: held; hit( name ) = pressed this frame.  throttle / brake: 0..1 (W / S, RT / LT).
// game.cameraBasis( camera ) -> { forward, right } on the ground: right = the camera's X axis, forward = up x right
//   (= the camera's flattened -Z for a level camera, and still right for a camera looking straight down).
// game.moveVector( camera ) -> world-space Vector3 for move (length <= 1): forward * move.y + right * move.x.
export const INPUT_SRC = `( ( THREE, keys, pad ) => {
	const settings = { invertY: false, mouseSens: 0.0025, lookRate: 2.4 };
	const mouse = { dx: 0, dy: 0, left: false };
	addEventListener( 'mousemove', ( e ) => { if ( document.pointerLockElement || ( e.buttons & 2 ) ) { mouse.dx = Math.max( -400, Math.min( 400, mouse.dx + ( e.movementX || 0 ) ) ); mouse.dy = Math.max( -400, Math.min( 400, mouse.dy + ( e.movementY || 0 ) ) ); } } );
	addEventListener( 'mousedown', ( e ) => { if ( e.button === 0 ) mouse.left = true; } );
	addEventListener( 'mouseup', ( e ) => { if ( e.button === 0 ) mouse.left = false; } );
	const k = ( ...n ) => n.some( ( x ) => keys.has( x ) );
	let frame = -1, cached = null, prev = {};
	function actions( frameNo, dt ) {
		if ( frameNo === frame && cached ) return cached;
		frame = frameNo;
		const p = pad( frameNo );
		let mx = ( k( 'd', 'arrowright' ) ? 1 : 0 ) - ( k( 'a', 'arrowleft' ) ? 1 : 0 );
		let my = ( k( 'w', 'arrowup' ) ? 1 : 0 ) - ( k( 's', 'arrowdown' ) ? 1 : 0 );
		if ( p.connected && ( p.lx || p.ly ) ) { mx = p.lx; my = - p.ly; } // stick up is -1 on the gamepad: flip it once, here
		if ( p.connected && ( p.right || p.left ) ) mx = ( p.right ? 1 : 0 ) - ( p.left ? 1 : 0 );
		const m = Math.hypot( mx, my ); if ( m > 1 ) { mx /= m; my /= m; }
		const inv = settings.invertY ? - 1 : 1;
		const look = { x: mouse.dx * settings.mouseSens + ( p.rx || 0 ) * settings.lookRate * dt, y: inv * ( - mouse.dy * settings.mouseSens - ( p.ry || 0 ) * settings.lookRate * dt ) };
		mouse.dx = mouse.dy = 0; // (deltas are clamped as they arrive, so a stale drag never spins the view)
		const held = {
			jump: k( ' ' ) || p.a, attack: k( 'f' ) || mouse.left || p.rt, interact: k( 'e' ) || p.x, sprint: k( 'shift' ) || p.l3 || p.lb,
			aim: p.lt, pause: k( 'escape' ) || p.menu, back: p.b,
		};
		const hits = new Set( Object.keys( held ).filter( ( n ) => held[ n ] && ! prev[ n ] ) );
		prev = held;
		cached = { move: { x: mx, y: my }, look, ...held, throttle: Math.max( my, p.rt ? 1 : 0, 0 ), brake: Math.max( - my, p.lt ? 1 : 0, 0 ), hit: ( n ) => hits.has( n ), pad: p };
		return cached;
	}
	const Y = new THREE.Vector3( 0, 1, 0 );
	function cameraBasis( camera ) {
		camera.updateMatrixWorld();
		const right = new THREE.Vector3().setFromMatrixColumn( camera.matrixWorld, 0 ).setY( 0 ).normalize();
		const forward = new THREE.Vector3().crossVectors( Y, right ).normalize();
		return { forward, right };
	}
	function moveVector( camera, a ) {
		const { forward, right } = cameraBasis( camera );
		return forward.multiplyScalar( a.move.y ).addScaledVector( right, a.move.x );
	}
	return { settings, actions, cameraBasis, moveVector };
} )`;

export const makeInput = ( THREE, keys, pad ) => ( 0, eval )( INPUT_SRC )( THREE, keys, pad ); // eslint-disable-line no-eval
