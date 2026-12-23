// Gamepad beyond the sticks (js/gamepad.js): menus driven by the pad, pads the browser has no layout for, rumble,
// prompts, in the panel and in an exported game. The pad is a stand-in with the shape a real one reports.
//   node harness/run.mjs --eval "(await import('/tests/gamepad.page.js')).testGamepad()"

let pageWin = window; // the page under test: the panel, later the exported game's frame
// The time AND three drawn frames: the pad is read once per frame, so on a busy PC the time alone can pass without one.
const wait = async ( ms ) => { const t = new Promise( ( r ) => setTimeout( r, ms ) ); for ( let i = 0; i < 3; i ++ ) await new Promise( ( r ) => pageWin.requestAnimationFrame( r ) ); await t; };
function standIn( win, { mapping = 'standard', buttons = 17, axes = 4, id = 'Test pad (stand-in)' } = {} ) {

	const g = { id, index: 0, connected: true, mapping, timestamp: 0, axes: Array( axes ).fill( 0 ), buttons: Array.from( { length: buttons }, () => ( { pressed: false, value: 0 } ) ), buzz: [], vibrationActuator: { playEffect: async ( t, o ) => { g.buzz.push( o ); } } };
	const list = { pads: [ g ] };
	win.navigator.getGamepads = () => list.pads;
	g.press = async ( i, ms = 90 ) => { g.buttons[ i ] = { pressed: true, value: 1 }; await wait( ms ); g.buttons[ i ] = { pressed: false, value: 0 }; await wait( 90 ); };
	g.list = list;
	return g;

}

const MENU = `
	if ( ! document.getElementById( 'menu' ) ) {
		const m = document.createElement( 'div' ); m.id = 'menu'; m.style.cssText = 'position:absolute;inset:0;display:grid;place-content:center;gap:12px;background:#0008';
		m.innerHTML = '<button id="opt">Options</button><button id="go">Start</button><input id="vol" type="range" min="0" max="100" value="50"><button id="bk" data-back>Quit</button>';
		game.ui.append( m );
		const h = document.createElement( 'button' ); h.id = 'mute'; h.textContent = 'Mute'; h.style.cssText = 'position:absolute;top:4px;right:4px'; game.ui.append( h );
		game.log = []; for ( const b of m.querySelectorAll( 'button' ) ) b.onclick = () => { game.log.push( b.id ); if ( b.id === 'go' ) m.style.display = 'none'; };
	}
	game.jumps = 0; game.moved = 0;
	onFrame( () => { const a = game.actions(); if ( a.hit( 'jump' ) ) game.jumps ++; if ( a.move.y > 0.5 ) game.moved ++; game.last = game.pad(); } );`;

async function drive( win, game, need, where ) {

	const real = win.navigator.getGamepads, $ = ( id ) => win.document.getElementById( id ), sel = () => win.document.querySelector( '.pad-sel' )?.id;
	let g = standIn( win );
	try {

		await wait( 150 );
		need( ! sel(), `${ where }: a highlight shows before the pad was touched` );
		g.axes[ 1 ] = 1; await wait( 120 ); g.axes[ 1 ] = 0; await wait( 90 );
		need( sel() === 'vol', `${ where }: the stick should go from Start to the slider below, it is on ${ sel() }` );
		await g.press( 15 );
		need( + $( 'vol' ).value === 55, `${ where }: d-pad right on a slider gave ${ $( 'vol' ).value }` );
		await g.press( 12 ); await g.press( 12 );
		need( sel() === 'opt', `${ where }: d-pad up twice should reach Options, it is on ${ sel() }` );
		await g.press( 1 );
		need( game.log.join() === 'bk', `${ where }: B did not press the back button (${ game.log })` );
		need( game.jumps === 0 && game.moved === 0, `${ where }: the game got pad input while its menu was open` );
		await g.press( 13 );
		g.buttons[ 0 ] = { pressed: true, value: 1 }; await wait( 300 );
		need( game.log.join() === 'bk,go' && $( 'menu' ).style.display === 'none', `${ where }: A did not press Start (${ game.log })` );
		need( game.jumps === 0, `${ where }: the A that pressed Start also jumped` );
		g.buttons[ 0 ] = { pressed: false, value: 0 }; await wait( 120 );
		need( ! sel(), `${ where }: the highlight stays after the menu closed` );
		await g.press( 0 );
		need( game.jumps === 1, `${ where }: A in play should jump once, got ${ game.jumps } (a HUD button must not count as a menu)` );
		g.axes[ 1 ] = - 1; await wait( 150 ); g.axes[ 1 ] = 0; await wait( 60 );
		need( game.moved > 0, `${ where }: stick up does not move forward in play` );
		game.last.rumble( 2, 0.3, 90 );
		need( g.buzz[ 0 ]?.strongMagnitude === 1 && g.buzz[ 0 ]?.duration === 90, `${ where }: rumble ${ JSON.stringify( g.buzz ) }` );
		need( game.last.active === true, `${ where }: pad.active is not set after using the pad` );

		// "Press Enter to start" with no button at all
		const t = win.document.createElement( 'div' ); t.id = 'title'; t.textContent = 'Press Enter to start'; t.style.cssText = 'position:absolute;top:40%;left:40%'; $( 'menu' ).after( t );
		const got = []; const on = ( e ) => got.push( e.type + ' ' + e.key ); win.addEventListener( 'keydown', on ); win.addEventListener( 'keyup', on );
		await g.press( 0 ); await wait( 80 );
		win.removeEventListener( 'keydown', on ); win.removeEventListener( 'keyup', on ); t.remove();
		need( got.join() === 'keydown Enter,keyup Enter', `${ where }: A on a "Press Enter to start" screen sent ${ got }` );

		g.list.pads = []; let lost = 0; for ( let i = 0; i < 20; i ++ ) { await new Promise( ( r ) => win.requestAnimationFrame( r ) ); if ( game.last.lost ) lost ++; } // true for one frame only
		need( lost > 0 && game.last.lost === false && game.last.connected === false, `${ where }: a pad that drops out is not reported once` );

		// a pad with no known layout: 15 buttons in Android order, right stick on axes 2 and 5, d-pad on axis 9
		g = standIn( win, { mapping: '', buttons: 15, axes: 10, id: 'Unknown pad' } ); g.axes[ 9 ] = 3.29; await wait( 80 );
		g.axes[ 5 ] = 1; g.buttons[ 3 ] = { pressed: true, value: 1 }; await wait( 80 );
		need( game.last.x && ! game.last.y && game.last.ry > 0.9 && ! game.last.up, `${ where }: unknown pad read wrong: ${ JSON.stringify( game.last ) }` );
		g.axes[ 9 ] = 1 / 7 * 2 - 1 + 2 / 7; await wait( 80 );
		need( game.last.right && ! game.last.left, `${ where }: d-pad on one axis read wrong: ${ JSON.stringify( game.last ) }` );

		// a gadget that reports as a pad but has almost no inputs
		g = standIn( win, { mapping: '', buttons: 1, axes: 0, id: 'Headset' } ); await wait( 80 );
		need( game.last.connected === false, `${ where }: a one-button gadget counts as a gamepad` );

	} finally { win.navigator.getGamepads = real; }

}

export async function testGamepad() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	await run( 'run_js', { script: 'menu', code: MENU } );
	vp.play( true );
	await drive( window, vp.gameApi, need, 'panel' );
	vp.play( false );
	need( ! document.querySelector( '.pad-sel' ), 'the highlight stays after Stop' );

	// the same source inside an exported game
	const { buildStandaloneHTML } = await import( '/js/export.js' );
	document.getElementById( 'gameUI' ).innerHTML = '';
	const html = ( await buildStandaloneHTML( vp, { title: 'Pad test' } ) ).replace( 'const hooks = new Set()', 'window.__g = () => game; const hooks = new Set()' );
	const f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:500px;z-index:99999';
	f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) );
	document.body.append( f );
	for ( let i = 0; i < 200 && ! f.contentWindow?.document?.getElementById( 'menu' ); i ++ ) await wait( 100 );
	await wait( 500 );
	if ( ! f.contentWindow.document.getElementById( 'menu' ) ) bad.push( 'export: the game never showed its menu' );
	else { pageWin = f.contentWindow; await drive( f.contentWindow, f.contentWindow.__g(), need, 'export' ); }
	f.remove();
	return { ok: ! bad.length, problems: bad };

}

// A game that opens on a title screen, asks for a difficulty, and shows "Try again" when its timer runs out (2026-12-22:
// the check ran with the title still open, so the stick drove the menu and Qwen spent 50 rounds on a fault that was not its own).
const TITLED = ( how ) => `
let hero = byName( 'player' ); if ( ! hero ) { hero = new THREE.Mesh( new THREE.BoxGeometry( 0.6, 1.7, 0.6 ), new THREE.MeshStandardMaterial( { color: '#c63' } ) ); hero.name = 'player'; hero.position.y = 0.85; scene.add( hero ); }
let m = document.getElementById( 'm' ); if ( ! m ) { m = document.createElement( 'div' ); m.id = 'm'; m.style.cssText = 'position:absolute;top:40%;left:40%'; game.ui.append( m ); }
let on = false, left = 0, vy = 0, yaw = 0, pitch = 0.3; game.starts = 0;
const show = ( list ) => { on = false; m.style.display = ''; m.replaceChildren( ...list.map( ( [ t, f ] ) => { const b = document.createElement( 'button' ); b.textContent = t; b.style.cssText = 'display:block;width:160px;height:40px'; b.onclick = f; return b; } ) ); };
const go = () => { game.starts ++; left = 12; on = true; m.style.display = 'none'; };
show( [ [ 'Start', ${ how === 'stuck' ? '() => {}' : "() => show( [ [ 'Easy', go ], [ 'Hard', go ] ] )" } ] ] );
onFrame( ( t, dt ) => {
	const a = game.actions();
	if ( on ) { left -= dt; if ( left < 0 ) return show( [ [ 'Try again', go ] ] );
		hero.position.addScaledVector( game.moveVector( camera, a ), 4 * dt ); if ( a.hit( 'jump' ) && hero.position.y < 0.9 ) vy = 5; vy -= 14 * dt; hero.position.y = Math.max( 0.85, hero.position.y + vy * dt ); if ( hero.position.y <= 0.85 ) vy = 0;
		yaw -= a.look.x; pitch = Math.max( - 0.2, Math.min( 1, pitch - a.look.y ) ); }
	camera.position.set( hero.position.x + Math.sin( yaw ) * Math.cos( pitch ) * 5, hero.position.y + 0.6 + Math.sin( pitch ) * 5, hero.position.z + Math.cos( yaw ) * Math.cos( pitch ) * 5 ); camera.lookAt( hero.position.x, hero.position.y + 0.6, hero.position.z );
} );`;

/** The controls check starts the game through its own menus with A, restarts it when it is lost, and names a menu it cannot leave. */
export async function testControlsThroughMenus() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	const { cameraVerdict: cv } = await import( '/js/tools.js' );
	need( cv( [ 1, 1, 1, 1, 0, 1 ] ).ok && ! cv( [ 1, 1, 1, 1, 0, 1 ] ).fix && cv( [ 1, 0, 0, 1 ] ).fix && ! cv( null ), 'a passed camera check still asks for a fix' );
	vp.game.mode = 'third-person';
	await run( 'run_js', { script: 'g', code: TITLED( 'ok' ) } );
	let r = JSON.parse( await run( 'game', { action: 'controls' } ) );
	need( r.ok && r.passed === '11/11', 'with a title screen: ' + JSON.stringify( r.problems || r.passed ) );
	need( vp.gameApi.starts > 1, `the game was not started again after its timer ran out (${ vp.gameApi.starts } starts)` );
	need( /menu/i.test( r.menus || '' ), 'the answer does not say that menus were clicked through' );
	vp.play( false );
	await run( 'run_js', { script: 'g', code: TITLED( 'stuck' ) } );
	const t0 = performance.now(); r = JSON.parse( await run( 'game', { action: 'controls' } ) );
	need( ! r.ok && r.problems.length === 1 && /menu/i.test( r.problems[ 0 ] ) && /Start/.test( r.problems[ 0 ] ), 'a menu that does not close: ' + JSON.stringify( r.problems ) );
	need( performance.now() - t0 < 15000, 'a menu that does not close took too long to report' );
	return { ok: ! bad.length, problems: bad };

}
