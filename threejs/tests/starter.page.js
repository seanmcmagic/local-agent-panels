// Page test for game.look and game.shell (js/starter.js), in the panel and in an exported game, with a fake gamepad.
//   node harness/run.mjs --eval "(await import('/tests/starter.page.js')).testStarter()"

const LOOK = "await game.look( 'snow' );";
export const RULES = `
let hero = byName( 'player' ); if ( ! hero ) { hero = new THREE.Mesh( new THREE.BoxGeometry( 0.6, 1.7, 0.6 ), new THREE.MeshStandardMaterial( { color: '#c63' } ) ); hero.name = 'player'; hero.castShadow = true; scene.add( hero ); }
if ( ! byName( 'ground' ) ) { const g = new THREE.Mesh( new THREE.PlaneGeometry( 80, 80 ).rotateX( - Math.PI / 2 ), new THREE.MeshStandardMaterial( { color: '#e8eef5' } ) ); g.name = 'ground'; g.receiveShadow = true; scene.add( g );
	const lamp = new THREE.Mesh( new THREE.SphereGeometry( 0.5 ), new THREE.MeshStandardMaterial( { emissive: '#ff5a3a', emissiveIntensity: 3 } ) ); lamp.name = 'lamp'; lamp.position.set( 2, 1, 0 ); scene.add( lamp );
	const own = new THREE.DirectionalLight( '#fff', 2 ); own.name = 'my_sun'; scene.add( own ); }
game.starts = 0; let left = 0;
game.shell( { title: 'Test Run', tagline: 'A line.', how: 'Move with the stick.', levels: [ 'Easy', 'Hard' ], first: 1, start( level ) { game.starts ++; game.got = level; left = 60; hero.position.set( 0, 0.85, 0 ); } } );
onFrame( ( t, dt ) => { camera.position.set( hero.position.x + 1, 3, hero.position.z + 7 ); camera.lookAt( hero.position );
	const a = game.actions(); hero.position.addScaledVector( game.moveVector( camera, a ), 4 * dt );
	if ( ! game.running ) return; left -= dt; game.left = left; game.hud( { Coins: '1 / 5', Time: Math.ceil( left ) } );
	if ( game.end ) { game[ game.end ]( 'text' ); game.end = null; } } );`;

/** Play every screen with a pad: title, difficulty, play, pause, resume, win, again, lose. */
async function drive( win, game, need, where ) {

	const doc = win.document, real = win.navigator.getGamepads, state = { axes: [ 0, 0, 0, 0 ], b: [] };
	win.navigator.getGamepads = () => [ { id: 'test pad (standard)', index: 0, connected: true, mapping: 'standard', timestamp: win.performance.now(), axes: state.axes, buttons: Array.from( { length: 17 }, ( _, i ) => ( { pressed: state.b.includes( i ), touched: false, value: state.b.includes( i ) ? 1 : 0 } ) ) } ];
	const frames = ( n ) => new Promise( ( r ) => { const f = () => n -- > 0 ? win.requestAnimationFrame( f ) : r(); f(); } );
	const press = async ( i ) => { state.b = [ i ]; await frames( 5 ); state.b = []; await frames( 8 ); };
	const h1 = () => doc.querySelector( '#gshell h1' )?.textContent ?? null, hero = () => win === window ? window.panel.vp.scene.getObjectByName( 'player' ) : win.__game.scene.getObjectByName( 'player' );
	try {

		await frames( 6 );
		need( h1() === 'Test Run' && game.running === false && game.starts === 0, `${ where }: no title screen first (${ h1() })` );
		const x0 = hero().position.x; state.axes = [ 1, 0, 0, 0 ]; await frames( 15 ); state.axes = [ 0, 0, 0, 0 ]; await frames( 4 );
		need( Math.abs( hero().position.x - x0 ) < 0.01, `${ where }: the hero walks behind the title screen` );
		await press( 0 ); // (the stick went right: that is "How to play")
		if ( h1() === 'How to play' ) await press( 1 );
		if ( h1() === 'Test Run' ) await press( 0 );
		need( h1() === ( where === 'export' ? 'Where to?' : 'How hard?' ), `${ where }: Play does not lead to the difficulty (${ h1() })` );
		await press( 0 );
		need( h1() === null && game.running && game.starts === 1 && game.got === 'Hard', `${ where }: A does not start the first choice (${ h1() }, ${ game.got })` );
		need( /Coins\s*1 \/ 5/.test( doc.getElementById( 'ghud' ).textContent ) && getComputedStyle( doc.getElementById( 'ghud' ) ).display !== 'none', `${ where }: no HUD while playing` );
		game.running = false; need( game.running === true, `${ where }: writing game.running switches the game off for good` ); // measured: a model did this and its game never started again
		await press( 9 ); need( h1() === 'Paused' && ! game.running, `${ where }: Menu does not pause (${ h1() })` );
		const l0 = game.left; await frames( 12 ); need( game.left === l0, `${ where }: the time runs while paused` );
		await press( 9 ); await frames( 6 ); need( h1() === null && game.running, `${ where }: Menu does not resume (${ h1() })` );
		const key = ( type ) => win.dispatchEvent( new win.KeyboardEvent( type, { key: 'Escape', bubbles: true } ) );
		key( 'keydown' ); await frames( 5 ); key( 'keyup' ); await frames( 3 ); need( h1() === 'Paused', `${ where }: Esc does not pause` );
		key( 'keydown' ); await frames( 5 ); need( h1() === null, `${ where }: Esc resumes and pauses again at once` ); key( 'keyup' ); await frames( 3 );
		game.end = 'win'; await frames( 5 ); need( h1() === 'You did it!' && ! game.running, `${ where }: no win screen (${ h1() })` );
		await press( 0 ); need( game.running && game.starts === 2, `${ where }: Play again does not call start` );
		game.end = 'lose'; await frames( 5 ); need( h1() === 'Try again?', `${ where }: no lose screen (${ h1() })` );
		await press( 0 ); need( game.running && game.starts === 3, `${ where }: Try again does not call start` );

	} finally { win.navigator.getGamepads = real; }

}

export async function testStarter() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	const { buildStandaloneHTML } = await import( '/js/export.js' );
	await run( 'run_js', { script: 'rules', code: RULES } ); await run( 'run_js', { script: 'look', code: LOOK } );
	const g = vp.gameApi, light = ( n ) => vp.scene.getObjectByName( n );
	need( g.composer && light( 'look_sun' ) && light( 'look_sky' ), 'game.look does not set up the picture' );
	need( light( 'my_sun' ).visible === false, 'the scene is lit by two suns' );
	need( ! vp.contentRoots().some( ( o ) => /^look_/.test( o.name ) ) && ! JSON.stringify( vp.toJSON() ).includes( 'look_sky' ), 'the look counts as part of the build' );
	let e = ''; try { await g.look( 'sunny' ); } catch ( x ) { e = x.message; } need( /golden/.test( e ), 'a wrong look name does not list the looks' );
	e = ''; try { g.shell( { title: 'x' } ); } catch ( x ) { e = x.message; } need( /start/.test( e ), 'shell without start does not say what is missing' );
	vp.play( true ); await drive( window, g, need, 'panel' );
	vp.play( false ); need( ! document.getElementById( 'gshell' ), 'a screen stays open after Stop' );
	const html = ( await buildStandaloneHTML( vp, { title: 'Test Run' } ) ).replace( "tagline: 'A line.',", "tagline: 'A line.', ask: 'Where to?'," ); // the export with its own heading, the panel with the usual one

	// a game without them is a plain game again
	await run( 'run_js', { script: 'look', code: '1;' } ); await run( 'run_js', { script: 'rules', code: 'onFrame( () => {} );' } );
	need( ! light( 'look_sun' ) && light( 'my_sun' ).visible && ! g.composer && ! document.getElementById( 'ghud' ), 'the look or the HUD stays after its script is gone' );
	vp.play( true ); need( g.running === true, 'running is false in a game without a shell' ); vp.play( false );
	g.running = 7; need( g.running === 7, 'a game cannot keep its own value called running' ); g.running = undefined;

	const f = document.createElement( 'iframe' ); f.style.cssText = 'position:fixed;inset:0;width:900px;height:600px;z-index:9999'; f.dataset.panel = '1';
	f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	try {

		for ( let i = 0; i < 100 && ! f.contentDocument?.querySelector( '#gshell' ); i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) );
		const w = f.contentWindow; need( w.__game?.api, 'no window.__game.api in the export' );
		if ( w.__game?.api ) { for ( let i = 0; i < 100 && ! w.__game.state.composer; i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) ); need( w.__game.state.composer && w.__game.scene.getObjectByName( 'look_sky' ), 'the look is not in the export' ); await drive( w, w.__game.api, need, 'export' ); }

	} finally { f.remove(); }
	return { ok: ! bad.length, problems: bad };

}
