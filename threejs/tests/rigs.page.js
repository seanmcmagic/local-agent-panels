// Rig test, run inside the panel page (browser or headless): for each game mode, build a small test level, save
// that mode's rig as the camera script, play, drive it with keys and with a fake gamepad, and read the camera check.
//   const { testRigs } = await import( '/tests/rigs.page.js' ); await testRigs();
import { buildTools } from '/js/tools.js';
import { modeFraming, findHero } from '/js/framing-check.js';

const LEVEL = `
const mat = ( c ) => new THREE.MeshStandardMaterial( { color: c } );
const add = ( name, geo, c, x, y, z ) => { const m = new THREE.Mesh( geo, mat( c ) ); m.name = name; m.position.set( x, y, z ); scene.add( m ); return m; };
add( 'ground', new THREE.BoxGeometry( 120, 0.2, 120 ), '#556b4f', 0, - 0.1, 0 );
for ( let i = 0; i < 8; i ++ ) add( 'crate_' + i, new THREE.BoxGeometry( 1, 1, 1 ), '#a0703a', Math.cos( i ) * 9, 0.5, Math.sin( i * 1.7 ) * 9 - 6 );
add( 'wall', new THREE.BoxGeometry( 16, 4, 0.5 ), '#888', 0, 2, - 14 );
for ( let i = 0; i < 6; i ++ ) add( 'platform_' + i, new THREE.BoxGeometry( 3, 0.4, 2 ), '#7a7f9a', 6 + i * 4.5, 1 + ( i % 3 ) * 0.8, 0 );
const p = new THREE.Group(); p.name = 'player'; scene.add( p );
const VEHICLE = %VEHICLE%;
if ( VEHICLE ) { const b = add( 'car_body', new THREE.BoxGeometry( 1.8, 0.8, 4 ), '#d33', 0, 0.6, 0 ); p.add( b ); b.position.set( 0, 0.6, 0 ); }
else { const b = add( 'body', new THREE.BoxGeometry( 0.6, 1.4, 0.4 ), '#3a6ad3', 0, 0.7, 0 ); p.add( b ); b.position.set( 0, 0.7, 0 );
	const h = add( 'head', new THREE.SphereGeometry( 0.22 ), '#e8c39e', 0, 1.62, 0 ); p.add( h ); h.position.set( 0, 1.62, 0 ); }
`;

const MOVES = {
	'first-person': { key: 'w', pad: { ly: - 1 } },
	'third-person': { key: 'w', pad: { ly: - 1 } },
	'top-down': { key: 'd', pad: { lx: 1 } },
	'side-scroller': { key: 'd', pad: { lx: 1 } },
	'isometric': { key: 'w', pad: { ly: - 1 } },
	'racing': { key: 'w', pad: { rt: 1 } },
};
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

function fakePad( state ) {

	const buttons = Array.from( { length: 17 }, () => ( { pressed: false, value: 0 } ) );
	if ( state.rt ) buttons[ 7 ] = { pressed: true, value: 1 };
	if ( state.a ) buttons[ 0 ] = { pressed: true, value: 1 };
	const pad = { id: 'fake gamepad', connected: true, mapping: 'standard', axes: [ state.lx || 0, state.ly || 0, state.rx || 0, state.ry || 0 ], buttons };
	navigator.getGamepads = () => [ pad ];

}

export async function testRigs( modes = Object.keys( MOVES ) ) {

	const vp = window.__vp, tools = buildTools( vp, {} );
	const t = Object.fromEntries( tools.map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; try { return JSON.parse( s ); } catch { return s; } };
	const realPads = navigator.getGamepads?.bind( navigator );
	const out = {};
	for ( const mode of modes ) {

		const errors = [];
		const onErr = ( e ) => errors.push( e.message );
		window.addEventListener( 'error', onErr );
		if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
		vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks();
		vp.game.mode = mode;
		await call( 'run_js', { code: LEVEL.replace( '%VEHICLE%', mode === 'racing' ) } );
		const rig = await ( await fetch( `/skills/rigs/${ mode }.js` ) ).text();
		const saved = await call( 'run_js', { code: rig, script: 'camera' } );
		await call( 'game', { action: 'play' } );
		const hero = vp.scene.getObjectByName( 'player' );
		const p0 = hero.position.clone();
		const pressed = await call( 'game', { action: 'press', keys: [ MOVES[ mode ].key ], seconds: 1.2 } );
		const p1 = hero.position.clone();
		const raw = modeFraming( vp.THREE, vp.scene, vp.camera, findHero( vp.scene ), mode, document );
		fakePad( MOVES[ mode ].pad ); await sleep( 1000 );
		const p2 = hero.position.clone();
		fakePad( {} ); await sleep( 300 );
		const after = await call( 'game', { action: 'press', keys: [], seconds: 0.3 } );
		if ( realPads ) navigator.getGamepads = realPads;
		await call( 'game', { action: 'stop' } );
		window.removeEventListener( 'error', onErr );
		const r2 = ( v ) => + v.toFixed( 2 );
		out[ mode ] = {
			saved: typeof saved === 'string' ? saved.slice( 0, 120 ) : saved.ok,
			keys_moved_m: r2( p1.distanceTo( p0 ) ), pad_moved_m: r2( p2.distanceTo( p1 ) ),
			camera_check_after_keys: pressed.camera_check, camera_check_after_pad: after.camera_check,
			errors,
			...( pressed.camera_check?.ok === false ? { detail: { cam: raw.camera_at, hero: raw.hero_at, looking: raw.looking, dot: raw.behind_dot, rot: + hero.rotation.y.toFixed( 2 ) } } : {} ),
		};

	}
	return out;

}

/** The check must fail when a game runs another mode's rig (mode, rig used). */
export async function testWrongRigs( pairs = [ [ 'first-person', 'third-person' ], [ 'third-person', 'first-person' ], [ 'top-down', 'third-person' ], [ 'side-scroller', 'top-down' ], [ 'isometric', 'first-person' ], [ 'racing', 'side-scroller' ] ] ) {

	const vp = window.__vp, t = Object.fromEntries( buildTools( vp, {} ).map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; try { return JSON.parse( s ); } catch { return s; } };
	const out = {};
	for ( const [ mode, rigMode ] of pairs ) {

		if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
		vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks(); vp.game.mode = mode;
		await call( 'run_js', { code: LEVEL.replace( '%VEHICLE%', mode === 'racing' ) } );
		await call( 'run_js', { code: await ( await fetch( `/skills/rigs/${ rigMode }.js` ) ).text(), script: 'camera' } );
		await call( 'game', { action: 'play' } );
		const r = await call( 'game', { action: 'press', keys: [ MOVES[ rigMode ].key ], seconds: 1 } );
		await call( 'game', { action: 'stop' } );
		out[ `${ mode } check, ${ rigMode } rig` ] = r.camera_check;

	}
	return out;

}

// Controls check per rig: every action (keys, mouse, gamepad) must do the right thing on screen.
//   variant: null, or a sabotage to prove the check catches it: 'invertY', 'mouseSens', 'swapCross', 'stickY'.
export async function testControls( modes = Object.keys( MOVES ), variant = null ) {

	const { controlsCheck } = await import( '/js/controls-check.js' );
	const vp = window.__vp, tools = buildTools( vp, {} );
	const t = Object.fromEntries( tools.map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; try { return JSON.parse( s ); } catch { return s; } };
	const out = {};
	for ( const mode of modes ) {

		if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
		vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks();
		vp.game.mode = mode;
		await call( 'run_js', { code: LEVEL.replace( '%VEHICLE%', mode === 'racing' ) } );
		let rig = await ( await fetch( `/skills/rigs/${ mode }.js` ) ).text();
		// Sabotage the shared helpers the way a hand-rolled script gets them wrong.
		// (Text swaps inside this rig only, so the shared game object stays clean.)
		if ( variant === 'swapCross' ) rig = 'const __mv = ( c, a ) => { const b = game.cameraBasis( c ); return b.forward.multiplyScalar( a.move.y ).addScaledVector( b.right, - a.move.x ); };\n' + rig.replaceAll( 'game.moveVector(', '__mv(' );
		if ( variant === 'stickY' ) rig = 'const __ac = () => { const a = game.actions(); return a.pad?.ly ? { ...a, move: { x: a.pad.lx, y: a.pad.ly } } : a; };\n' + rig.replaceAll( 'game.actions()', '__ac()' );
		await call( 'run_js', { code: rig, script: 'camera' } );
		const inp = vp.gameApi.input, cam0 = { ...inp };
		if ( variant === 'invertY' ) inp.invertY = true;
		if ( variant === 'mouseSens' ) inp.mouseSens = - Math.abs( inp.mouseSens );
		await call( 'game', { action: 'play' } );
		await sleep( 400 );
		const hero = vp.scene.getObjectByName( 'player' );
		const r = await controlsCheck( { THREE: vp.THREE, scene: vp.scene, camera: vp.camera, hero, mode } );
		await call( 'game', { action: 'stop' } );
		Object.assign( inp, cam0 );
		out[ mode ] = { ok: r.ok, passed: r.passed + '/' + r.of, failed: r.actions.filter( ( a ) => ! a.ok ).map( ( a ) => a.action + ': ' + a.observed ), problems: r.problems };

	}
	return out;

}

// The same check through the model's tool: game {action: "controls"}. Also checks the hero is put back afterwards.
export async function testControlsTool( mode = 'third-person' ) {

	const vp = window.__vp, tools = buildTools( vp, {} );
	const t = Object.fromEntries( tools.map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; try { return JSON.parse( s ); } catch { return s; } };
	if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
	vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks(); vp.game.mode = mode;
	await call( 'run_js', { code: LEVEL.replace( '%VEHICLE%', mode === 'racing' ) } );
	await call( 'run_js', { code: await ( await fetch( `/skills/rigs/${ mode }.js` ) ).text(), script: 'camera' } );
	await call( 'game', { action: 'play' } ); await sleep( 500 );
	const hero = vp.scene.getObjectByName( 'player' ), p0 = hero.position.clone();
	document.querySelector( 'textarea' )?.focus(); // the chat box has focus, as it would after the model's turn
	const r = await call( 'game', { action: 'controls' } );
	const back = hero.position.distanceTo( p0 );
	await call( 'game', { action: 'stop' } );
	return { ok: r.ok, passed: r.passed, problems: r.problems || [], hero_put_back_m: + back.toFixed( 3 ), errors: r.new_errors };

}

// Export a rig's test level as a standalone game, so the harness can run the controls check on the exported file.
export async function exportRig( mode = 'third-person' ) {

	const vp = window.__vp, tools = buildTools( vp, {} );
	const t = Object.fromEntries( tools.map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; try { return JSON.parse( s ); } catch { return s; } };
	vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks(); vp.game.mode = mode;
	await call( 'run_js', { code: LEVEL.replace( '%VEHICLE%', mode === 'racing' ), script: 'level' } );
	await call( 'run_js', { code: await ( await fetch( `/skills/rigs/${ mode }.js` ) ).text(), script: 'camera' } );
	return await call( 'game', { action: 'export', title: 'rig-test-' + mode } );

}
