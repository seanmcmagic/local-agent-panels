// game.pad(): the first connected gamepad in the standard mapping, read once per frame.
// The same source runs in the panel and inside exported games (PAD_SRC is embedded as text).
// Sticks have a radial deadzone (0.18), rescaled so they start at 0. Buttons: held (pad.a) and pressed this frame (pad.hit('a')).
// Standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12-15 d-pad up/down/left/right.
//
// Beyond a plain pad:
// - the pad in use is the one last touched, and gadgets that report as pads but have almost no inputs are ignored
// - a pad the browser does not recognise (mapping "") gets the usual layout for its number of buttons
// - pad.active: the last thing the player used was the pad (show "A to start" instead of "Enter to start")
// - pad.lost: true for one frame when the pad drops out (pause then);  pad.rumble( strong, weak, ms )
// - menus: pad.tick( frame, ui ) runs once per frame before the game's own code. While buttons of a menu are on screen
//   in `ui`, the d-pad or left stick moves a highlight, A presses, B goes back, Menu resumes, and the game itself sees
//   no pad input; a button that worked the menu does nothing in play until it is let go. A "Press Enter to start"
//   screen with no button gets its key from A.
export const PAD_SRC = `( () => {
	const NAMES = [ 'a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'l3', 'r3', 'up', 'down', 'left', 'right' ];
	const DEAD = 0.18;
	let frame = -1, cached = null, prev = {}, cur = null, active = false, was = false, menuOpen = false, menuPrev = {}, sel = null, repeatAt = 0, release = null;
	const masked = new Set(); // held since a menu was open
	const stick = ( x, y ) => { const m = Math.hypot( x, y ); if ( m < DEAD ) return [ 0, 0 ]; const k = Math.min( 1, ( m - DEAD ) / ( 1 - DEAD ) ) / m; return [ x * k, y * k ]; };
	for ( const t of [ 'keydown', 'mousedown', 'touchstart' ] ) addEventListener( t, ( e ) => { if ( e.isTrusted ) active = false; }, { capture: true, passive: true } );
	const down = ( b ) => !! b && ( b.pressed || b.value > 0.5 );
	const busy = ( g ) => g.buttons.some( down ) || g.axes.slice( 0, 4 ).some( ( v ) => Math.abs( v ) > 0.5 && Math.abs( v ) < 0.999 );
	// where each named button sits on a pad the browser has no layout for, by how many buttons it has
	const guess = ( n ) => n >= 16 ? null : n >= 13 ? [ 0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14 ] : [ 1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11 ];
	function choose() {
		const all = [ ...( navigator.getGamepads ? navigator.getGamepads() : [] ) ].filter( ( g ) => g && g.connected !== false && g.buttons.length + g.axes.length > 3 );
		let g = all.find( ( q ) => q.index === cur );
		if ( ! g || ! busy( g ) ) g = all.find( ( q ) => q !== g && busy( q ) ) || g || all.find( ( q ) => q.mapping === 'standard' ) || all[ 0 ];
		cur = g ? g.index : null;
		return g || null;
	}
	function read() {
		const p = choose(), s = { connected: !! p, id: p ? p.id : '', lx: 0, ly: 0, rx: 0, ry: 0 }, now = {};
		if ( p ) {
			const std = p.mapping === 'standard', map = std ? null : guess( p.buttons.length ), r = std || p.axes.length < 6 ? [ 2, 3 ] : [ 2, 5 ];
			[ s.lx, s.ly ] = stick( p.axes[ 0 ] || 0, p.axes[ 1 ] || 0 );
			[ s.rx, s.ry ] = stick( p.axes[ r[ 0 ] ] || 0, p.axes[ r[ 1 ] ] || 0 );
			NAMES.forEach( ( n, i ) => { now[ n ] = down( p.buttons[ map ? map[ i ] : i ] ); } );
			const h = std || p.axes.length < 10 ? 9 : p.axes[ 9 ]; // d-pad as one axis: -1 is up, then clockwise; outside -1..1 is nothing
			if ( h >= -1.01 && h <= 1.01 ) { const k = Math.round( ( h + 1 ) * 3.5 ) % 8; now.up ||= k === 7 || k <= 1; now.right ||= k >= 1 && k <= 3; now.down ||= k >= 3 && k <= 5; now.left ||= k >= 5; }
			if ( NAMES.some( ( n ) => now[ n ] ) || s.lx || s.ly || s.rx || s.ry ) active = true;
		} else active = false;
		s.now = now;
		s.rumble = ( strong = 0.5, weak = 0.5, ms = 120 ) => { try { p?.vibrationActuator?.playEffect?.( 'dual-rumble', { duration: Math.min( 1000, ms ), strongMagnitude: Math.min( 1, Math.max( 0, strong ) ), weakMagnitude: Math.min( 1, Math.max( 0, weak ) ) } )?.catch?.( () => {} ); } catch { /* no rumble here */ } };
		return s;
	}
	function pad( frameNo ) {
		if ( frameNo === frame && cached ) return cached;
		frame = frameNo;
		const s = read(), now = s.now;
		s.lost = was && ! s.connected; was = s.connected;
		s.raw = { ...now }; s.stick = [ s.lx, s.ly ];
		for ( const n of NAMES ) { if ( menuOpen && now[ n ] ) masked.add( n ); if ( ! now[ n ] ) masked.delete( n ); if ( masked.has( n ) || menuOpen ) now[ n ] = false; s[ n ] = !! now[ n ]; }
		if ( menuOpen ) s.lx = s.ly = s.rx = s.ry = 0;
		const hits = new Set( NAMES.filter( ( n ) => now[ n ] && ! prev[ n ] ) );
		prev = now;
		s.hit = ( n ) => hits.has( n );
		s.active = active; s.inMenu = menuOpen;
		cached = s;
		return s;
	}
	const ITEMS = 'button, a[href], input:not([type=hidden]), select, [role=button], [onclick], [data-focus]';
	/* a menu's buttons: visible, and in the middle of the view or inside a panel that covers much of it (a HUD's sit at the edges) */
	function items( ui ) {
		const W = innerWidth, H = innerHeight, v = ui === document.body ? { left: 0, top: 0, width: W, height: H } : ui.getBoundingClientRect();
		const big = ( e ) => { for ( let q = e.parentElement; q && q !== ui && q !== document.body; q = q.parentElement ) { if ( q.matches( '[data-menu], dialog, [role=dialog]' ) ) return true; const r = q.getBoundingClientRect(); if ( r.width * r.height > v.width * v.height * 0.35 && getComputedStyle( q ).pointerEvents !== 'none' ) return true; } return false; };
		return [ ...ui.querySelectorAll( ITEMS ) ].filter( ( e ) => {
			if ( e.disabled || e.closest( '[data-no-pad], [inert]' ) || ! ( e.checkVisibility ? e.checkVisibility( { opacityProperty: true, visibilityProperty: true } ) : e.offsetParent ) ) return false;
			const r = e.getBoundingClientRect(), x = ( r.left + r.width / 2 - v.left ) / v.width, y = ( r.top + r.height / 2 - v.top ) / v.height;
			return r.width > 0 && r.height > 0 && ( x > 0.25 && x < 0.75 && y > 0.2 && y < 0.8 || big( e ) );
		} );
	}
	const words = ( e ) => ( e.textContent || e.value || '' ).trim();
	function select( e ) {
		if ( sel === e ) return;
		sel?.classList.remove( 'pad-sel' ); sel = e;
		if ( ! e ) return;
		if ( ! document.getElementById( 'pad-sel-style' ) ) { const st = document.createElement( 'style' ); st.id = 'pad-sel-style'; st.textContent = '.pad-sel{outline:3px solid #ffd166!important;outline-offset:3px!important}'; document.head.append( st ); }
		e.classList.add( 'pad-sel' ); try { e.focus( { preventScroll: true } ); } catch { /* not focusable */ } e.scrollIntoView?.( { block: 'nearest' } );
	}
	function move( list, x, y ) {
		if ( x && sel.matches( 'input[type=range]' ) ) { sel.value = + sel.value + x * ( ( + sel.max || 100 ) - ( + sel.min || 0 ) ) / 20; sel.dispatchEvent( new Event( 'input', { bubbles: true } ) ); sel.dispatchEvent( new Event( 'change', { bubbles: true } ) ); return; }
		if ( x && sel.matches( 'select' ) ) { sel.selectedIndex = Math.max( 0, Math.min( sel.options.length - 1, sel.selectedIndex + x ) ); sel.dispatchEvent( new Event( 'change', { bubbles: true } ) ); return; }
		const c = sel.getBoundingClientRect(), mid = ( r ) => [ r.left + r.width / 2, r.top + r.height / 2 ], [ cx, cy ] = mid( c );
		let best = null, score = Infinity;
		for ( const e of list ) { if ( e === sel ) continue; const [ ex, ey ] = mid( e.getBoundingClientRect() ), along = ( ex - cx ) * x + ( ey - cy ) * y, off = Math.abs( ( ex - cx ) * y ) + Math.abs( ( ey - cy ) * x ); if ( along > 3 && along + off * 2 < score ) { score = along + off * 2; best = e; } }
		if ( best ) select( best );
	}
	const send = ( type, key ) => ( document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body ).dispatchEvent( new KeyboardEvent( type, { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true } ) );
	const tap = ( key ) => { send( 'keydown', key ); release = { key, at: frame + 2 }; };
	pad.tick = function tick( frameNo, ui ) {
		if ( release && frameNo >= release.at ) { send( 'keyup', release.key ); release = null; }
		const list = ui && choose() ? items( ui ) : [];
		menuOpen = list.length > 0;
		const s = pad( frameNo ), hit = ( n ) => s.raw[ n ] && ! menuPrev[ n ];
		if ( menuOpen ) {
			if ( ! list.includes( sel ) ) { sel?.classList.remove( 'pad-sel' ); sel = null; if ( active ) select( list.find( ( e ) => e.matches( '[data-first], [autofocus]' ) ) || list.find( ( e ) => /^(resume|continue|play|start|new game|again|retry|try again|restart)/i.test( words( e ) ) ) || list[ 0 ] ); }
			if ( active && sel ) {
				const [ lx, ly ] = s.stick, x = ( s.raw.right || lx > 0.5 ? 1 : 0 ) - ( s.raw.left || lx < -0.5 ? 1 : 0 ), y = ( s.raw.down || ly > 0.5 ? 1 : 0 ) - ( s.raw.up || ly < -0.5 ? 1 : 0 ), t = performance.now();
				if ( ! x && ! y ) repeatAt = 0; else if ( t > repeatAt ) { repeatAt = t + ( repeatAt ? 150 : 320 ); move( list, y ? 0 : x, y ); }
				if ( hit( 'a' ) ) sel.click();
				else if ( hit( 'menu' ) ) ( list.find( ( e ) => /^(resume|continue|play|start)/i.test( words( e ) ) ) || sel ).click();
				else if ( hit( 'b' ) ) { const back = list.find( ( e ) => e.matches( '[data-back]' ) ) || list.find( ( e ) => /^(back|close|cancel|resume|x|\\u00d7|\\u2715)$/i.test( words( e ) ) ); if ( back ) back.click(); else tap( 'Escape' ); }
			}
		} else {
			if ( sel ) select( null );
			if ( ui && ( hit( 'a' ) || hit( 'menu' ) ) ) { // "Press Enter to start" with nothing to click
				const m = ( ui.innerText || '' ).slice( 0, 2000 ).match( /\\b(?:press|hit|tap|click|push)\\b([^.!\\n]{0,40}?)\\bto (?:start|play|begin|continue|restart|retry|try again)/i );
				if ( m && ! /\\ba\\b/i.test( m[ 1 ].replace( /\\ba (?=key|button)/i, '' ) ) ) tap( /space/i.test( m[ 1 ] ) ? ' ' : 'Enter' );
			}
		}
		menuPrev = s.raw;
		return s;
	};
	return pad;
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
	const none = { x: 0, y: 0 };
	// settings.held: somebody drives (js/rides.js). It reads settings.now; every other script gets no input but Pause, so nobody walks meanwhile.
	function actions( frameNo, dt ) {
		const a = settings.now = read( frameNo, dt ); return settings.held ? { ...a, move: none, look: none, jump: false, attack: false, interact: false, sprint: false, aim: false, back: false, throttle: 0, brake: 0, hit: ( n ) => n === 'pause' && a.hit( n ) } : a;
	}
	function read( frameNo, dt ) {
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
