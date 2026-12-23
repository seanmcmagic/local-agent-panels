// Controls check: press each action like a player would and check what happens on screen.
// Self-contained (no imports) so the harness can inject it into an exported game page too.
//
//   await controlsCheck( { THREE, scene, camera, hero, mode, invertY } ) -> { ok, problems: [...], actions: [...] }
//
// It drives the game through the same events a player makes: keydown/keyup on window, mousemove with the right
// button held (or pointer lock), and a fake gamepad in the standard mapping (navigator.getGamepads).
// While a menu is open the pad works the menu, not the hero (js/gamepad.js). So with inMenu() given, the check first gets
// through the menus the way a player does (A on the highlighted button), again when the game ends in the middle of it.
// "Up the screen" is the ground direction that points up in the camera's view; "right" is the camera's right.

export const CONTROLS_ACTIONS = {
	'third-person': [ 'forward', 'back', 'left', 'right', 'look_right', 'look_up', 'jump', 'stick_forward', 'stick_right', 'stick_look_right', 'stick_look_up' ],
	'first-person': [ 'forward', 'back', 'left', 'right', 'look_right', 'look_up', 'jump', 'stick_forward', 'stick_right', 'stick_look_right', 'stick_look_up' ],
	'top-down': [ 'forward', 'back', 'left', 'right', 'stick_forward', 'stick_right' ],
	'isometric': [ 'forward', 'back', 'left', 'right', 'stick_forward', 'stick_right' ],
	'side-scroller': [ 'left', 'right', 'jump', 'stick_right', 'pad_jump' ],
	'racing': [ 'forward', 'steer_right', 'steer_left', 'trigger_forward' ],
};

const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

function fakePad() {

	const real = navigator.getGamepads ? navigator.getGamepads.bind( navigator ) : () => [];
	const state = { axes: [ 0, 0, 0, 0 ], buttons: Array.from( { length: 17 }, () => ( { pressed: false, touched: false, value: 0 } ) ) };
	const pad = { id: 'controls-check pad (standard)', index: 0, connected: true, mapping: 'standard', timestamp: 0, get axes() { return state.axes; }, get buttons() { return state.buttons; } };
	navigator.getGamepads = () => [ pad ];
	return {
		set( { lx = 0, ly = 0, rx = 0, ry = 0, buttons = [] } = {} ) {

			state.axes = [ lx, ly, rx, ry ];
			state.buttons = Array.from( { length: 17 }, ( _, i ) => buttons.includes( i ) ? { pressed: true, touched: true, value: 1 } : { pressed: false, touched: false, value: 0 } );
			pad.timestamp = performance.now();

		},
		restore() { navigator.getGamepads = real; },
	};

}

/** The buttons a player sees right now, for the message about a menu that stays open. */
function menuWords() {

	const seen = [ ...( document.getElementById( 'gameUI' ) || document.body ).querySelectorAll( 'button, [role="button"], a[href]' ) ].filter( ( e ) => e.offsetParent !== null );
	return seen.slice( 0, 5 ).map( ( e ) => `"${ e.textContent.trim().slice( 0, 30 ) }"` ).join( ', ' ) || 'no button found';

}

const KEY = { w: [ 'w', 'KeyW' ], s: [ 's', 'KeyS' ], a: [ 'a', 'KeyA' ], d: [ 'd', 'KeyD' ], ' ': [ ' ', 'Space' ] };
function key( k, down ) {

	const [ key, code ] = KEY[ k ] || [ k, 'Key' + k.toUpperCase() ];
	const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : window;
	for ( const t of new Set( [ target, window ] ) ) t.dispatchEvent( new KeyboardEvent( down ? 'keydown' : 'keyup', { key, code, bubbles: true } ) );

}

async function mouseMove( dx, dy, steps = 12 ) {

	const canvas = document.querySelector( 'canvas' );
	for ( let i = 0; i < steps; i ++ ) {

		const e = { movementX: dx / steps, movementY: dy / steps, buttons: 2, button: 2, bubbles: true, clientX: innerWidth / 2, clientY: innerHeight / 2 };
		canvas?.dispatchEvent( new MouseEvent( 'mousemove', e ) );
		window.dispatchEvent( new MouseEvent( 'mousemove', e ) );
		await sleep( 30 );

	}

}

/** Run the actions for a mode; each returns plain sentences when the result is wrong. */
export async function controlsCheck( { THREE, scene, camera, hero, mode = 'third-person', invertY = false, hold = 900, actions = null, inMenu = null } ) {

	const list = actions || CONTROLS_ACTIONS[ mode ] || CONTROLS_ACTIONS[ 'third-person' ];
	const v = () => new THREE.Vector3();
	const heroPos = () => hero.getWorldPosition( v() );
	const basis = () => {

		camera.updateMatrixWorld( true );
		const right = v().setFromMatrixColumn( camera.matrixWorld, 0 ).setY( 0 ).normalize();
		const up = v().crossVectors( new THREE.Vector3( 0, 1, 0 ), right ).normalize(); // ground direction that points up the screen
		const fwd = camera.getWorldDirection( v() );
		return { right, up, fwd };

	};
	const pad = fakePad();
	const report = [], problems = [];
	const r2 = ( x ) => + x.toFixed( 2 );

	async function move( name, start, stop, expect ) {

		await sleep( 250 );
		// Wait until the hero has stopped (games with momentum keep sliding after the last move), up to 3 s,
		// ...and until a follow camera has stopped swinging, so "up the screen" means the same at the start and the end.
		for ( let i = 0, last = heroPos(), lf = basis().fwd; i < 30; i ++ ) { await sleep( 100 ); const now = heroPos(), nf = basis().fwd; if ( now.distanceTo( last ) < 0.02 && nf.distanceTo( lf ) < 0.003 ) break; last = now; lf = nf; }
		// Direction from the first 0.35 s (before a follow camera swings round or a car finishes its turn);
		// the whole hold only has to move the hero at all.
		const b = basis(), p0 = heroPos();
		await start(); await sleep( 350 ); const early = heroPos().sub( p0 ).setY( 0 ); await sleep( hold - 350 ); await stop();
		const all = heroPos().sub( p0 ).setY( 0 );
		const d = early.length() > 0.1 ? early : all, len = all.length();
		const ok = expect.side ? len > 0.25 && Math.sign( all.dot( b.right ) ) === expect.side && Math.abs( all.dot( b.right ) ) > 0.3
			: len > 0.25 && d.dot( expect.dir( b ) ) > 0.6 * d.length();
		const what = len <= 0.25 ? 'did not move' : `moved ${ r2( d.dot( b.up ) ) } m up the screen and ${ r2( d.dot( b.right ) ) } m right`;
		report.push( { action: name, expect: expect.text, observed: what, ok } );
		if ( ! ok ) problems.push( `${ expect.label }: expected the hero to move ${ expect.text }, but it ${ what }.${ expect.hint ? ' ' + expect.hint : '' }` );

	}

	// One look input and its opposite: half the difference is the input's effect, and any camera drift cancels out.
	async function lookOnce( start, stop, kind ) {

		for ( let i = 0, last = basis().fwd; i < 30; i ++ ) { await sleep( 100 ); const now = basis().fwd; if ( now.distanceTo( last ) < 0.002 ) break; last = now; }
		const b0 = basis();
		await start(); await sleep( kind === 'mouse' ? 50 : hold ); await stop();
		await sleep( 150 );
		const f1 = basis().fwd;
		return { right: f1.clone().setY( 0 ).normalize().dot( b0.right ), up: f1.y - b0.fwd.y };

	}
	async function look( name, start, stop, kind, label, startBack, stopBack ) {

		await sleep( 250 );
		const a = await lookOnce( start, stop, kind ), b = await lookOnce( startBack, stopBack, kind );
		// Real input turns the two passes opposite ways; drift turns both the same way, which counts as no effect.
		const opposite = ( p, q, min ) => Math.sign( p ) !== Math.sign( q ) && Math.abs( p ) > min && Math.abs( q ) > min ? ( p - q ) / 2 : 0;
		const turnRight = opposite( a.right, b.right, 0.015 ), up = opposite( a.up, b.up, 0.01 );
		const res = name.endsWith( 'right' ) ? { want: 'turn the view right', ok: turnRight > 0.03, got: Math.abs( turnRight ) < 0.03 ? 'did not turn' : turnRight > 0 ? 'turned right' : 'turned LEFT' }
			: { want: invertY ? 'look down (invert Y is on)' : 'look up', ok: invertY ? up < - 0.02 : up > 0.02, got: Math.abs( up ) < 0.02 ? 'did not tilt' : up > 0 ? 'looked up' : 'looked DOWN' };
		report.push( { action: name, expect: res.want, observed: res.got, ok: res.ok, raw: { plus: [ r2( a.right ), r2( a.up ) ], minus: [ r2( b.right ), r2( b.up ) ] } } );
		if ( ! res.ok ) problems.push( `${ label }: expected the camera to ${ res.want }, but it ${ res.got }. ${ res.got === 'did not turn' || res.got === 'did not tilt' ? 'Read the look input from game.actions().look (mouse and right stick).' : 'The sign is flipped: use game.actions().look, where look.x > 0 means turn right and look.y > 0 means look up.' }` );

	}

	const fwdDir = ( b ) => b.up, backDir = ( b ) => b.up.clone().negate(), rightDir = ( b ) => b.right, leftDir = ( b ) => b.right.clone().negate();
	const HINT_SIGN = 'Use game.actions().move and the rig\'s cameraBasis(): forward is the camera\'s flattened -Z, right = forward x up.';
	const HINT_PAD = 'Map the left stick through game.actions().move (stick up is -1 on axis 1; actions() already flips it).';
	const steps = {
		forward: () => move( 'forward', () => key( 'w', true ), () => key( 'w', false ), { dir: fwdDir, text: 'up the screen (away from the camera)', label: 'W', hint: HINT_SIGN } ),
		back: () => move( 'back', () => key( 's', true ), () => key( 's', false ), { dir: backDir, text: 'down the screen (toward the camera)', label: 'S', hint: HINT_SIGN } ),
		left: () => move( 'left', () => key( 'a', true ), () => key( 'a', false ), { dir: leftDir, text: 'left on screen', label: 'A', hint: HINT_SIGN } ),
		right: () => move( 'right', () => key( 'd', true ), () => key( 'd', false ), { dir: rightDir, text: 'right on screen', label: 'D', hint: HINT_SIGN } ),
		stick_forward: () => move( 'stick_forward', () => pad.set( { ly: - 1 } ), () => pad.set(), { dir: fwdDir, text: 'up the screen', label: 'Left stick up', hint: HINT_PAD } ),
		stick_right: () => move( 'stick_right', () => pad.set( { lx: 1 } ), () => pad.set(), { dir: rightDir, text: 'right on screen', label: 'Left stick right', hint: HINT_PAD } ),
		look_right: () => look( 'look_right', () => mouseMove( 160, 0 ), async () => {}, 'mouse', 'Mouse right', () => mouseMove( - 160, 0 ), async () => {} ),
		look_up: () => look( 'look_up', () => mouseMove( 0, - 120 ), async () => {}, 'mouse', 'Mouse up', () => mouseMove( 0, 120 ), async () => {} ),
		stick_look_right: () => look( 'stick_look_right', () => pad.set( { rx: 1 } ), () => pad.set(), 'stick', 'Right stick right', () => pad.set( { rx: - 1 } ), () => pad.set() ),
		stick_look_up: () => look( 'stick_look_up', () => pad.set( { ry: - 1 } ), () => pad.set(), 'stick', 'Right stick up', () => pad.set( { ry: 1 } ), () => pad.set() ),
		jump: async () => jumpCheck( 'jump', () => key( ' ', true ), () => key( ' ', false ), 'Space' ),
		pad_jump: async () => jumpCheck( 'pad_jump', () => pad.set( { buttons: [ 0 ] } ), () => pad.set(), 'Gamepad A' ),
		steer_right: () => move( 'steer_right', () => { key( 'w', true ); key( 'd', true ); }, () => { key( 'w', false ); key( 'd', false ); }, { side: 1, dir: ( b ) => b.right, text: 'toward the right of the screen', label: 'W + D', hint: 'Steering right must turn the vehicle right as seen from the chase camera.' } ),
		steer_left: () => move( 'steer_left', () => { key( 'w', true ); key( 'a', true ); }, () => { key( 'w', false ); key( 'a', false ); }, { side: - 1, dir: ( b ) => b.right.clone().negate(), text: 'toward the left of the screen', label: 'W + A', hint: 'Steering left must turn the vehicle left as seen from the chase camera.' } ),
		trigger_forward: () => move( 'trigger_forward', () => pad.set( { buttons: [ 7 ] } ), () => pad.set(), { dir: fwdDir, text: 'up the screen', label: 'Gamepad RT', hint: 'RT is the throttle (button 7, value > 0.5).' } ),
	};
	async function jumpCheck( name, start, stop, label ) {

		await sleep( 300 );
		const y0 = heroPos().y;
		let top = y0;
		await start();
		for ( let i = 0; i < 10; i ++ ) { await sleep( 40 ); top = Math.max( top, heroPos().y ); }
		await stop();
		await sleep( 600 );
		const ok = top - y0 > 0.2;
		report.push( { action: name, expect: 'the hero goes up', observed: ok ? `rose ${ r2( top - y0 ) } m` : 'did not leave the ground', ok } );
		if ( ! ok ) problems.push( `${ label }: expected a jump, but the hero ${ top - y0 > 0.02 ? 'only rose ' + r2( top - y0 ) + ' m' : 'did not leave the ground' }. Jump on game.actions().hit('jump') (Space or gamepad A).` );

	}

	let clicked = 0;
	/** Press A until no menu is open. false = a menu stays open. */
	async function leaveMenus() {

		if ( ! inMenu ) return true;
		await sleep( 120 ); // a menu that has just opened is seen one frame later
		for ( let i = 0; i < 6 && inMenu(); i ++ ) { pad.set( { buttons: [ 0 ] } ); await sleep( 150 ); pad.set(); await sleep( 350 ); if ( ! inMenu() ) clicked ++; }
		return ! inMenu();

	}

	try {

		if ( ! hero ) return { ok: false, mode, problems: [ 'No hero found: name the player object "player" so the controls check can find it.' ], actions: [] };
		for ( const a of list ) if ( steps[ a ] ) {

			let n = report.length, open = ! await leaveMenus();
			if ( ! open ) {

				await steps[ a ]();
				// the game ended or paused during this action: start it again and judge the action once more
				if ( report.length > n && ! report[ n ].ok && inMenu?.() ) { report.length = n; problems.pop(); open = ! await leaveMenus(); if ( ! open ) await steps[ a ](); }

			}
			if ( open ) { problems.length = 0; problems.push( `A menu is open and pressing A does not close it: ${ menuWords() }. The controls cannot be checked behind a menu. Its button must start the game and hide the menu (display: none, or remove it). The pad itself is fine.` ); break; }

		}

	} finally { pad.restore(); for ( const k of [ 'w', 'a', 's', 'd', ' ' ] ) key( k, false ); }
	return { ok: ! problems.length, mode, menus: clicked, passed: report.filter( ( x ) => x.ok ).length, of: report.length, problems, actions: report };

}
