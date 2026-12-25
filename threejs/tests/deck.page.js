// Page test for the "on deck" helpers and tools: game.sfx, game.burst, game.trail (js/deck.js), console hints
// (js/error-hints.js), the not-in-picture line in look, scene_diff and perf_check.
//   node harness/run.mjs --eval "(await import('/tests/deck.page.js')).testDeck()"
import * as THREE from 'three';

export async function testDeck() {

	const { notInPicture, toolSchemas } = await import( '/js/tools.js' );
	const { buildSystem } = await import( '/js/agent.js' );
	const { hintFor } = await import( '/js/error-hints.js' );
	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel;
	const by = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	const run = async ( n, a = {} ) => { const r = await by[ n ].run( a ); try { return JSON.parse( r.text ); } catch { return r.text; } };
	const fails = async ( n, a ) => { try { await by[ n ].run( a ); return ''; } catch ( e ) { return e.message; } };
	const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
	const until = async ( f, ms = 8000 ) => { const t = performance.now(); while ( ! f() ) { if ( performance.now() - t > ms ) return false; await wait( 20 ); } return true; }; // a busy graphics card may draw nothing for a second
	const sysNow = window.panel.agent.system(); // the prompt the model gets, with the always-on rules
	const popIn = vp.effects.popIn; vp.effects.popIn = false;
	try {

		// 1. Sounds: one entry point. Built-in names need no search; scripts use game.sfx.
		await run( 'run_js', { code: 'print( game.sfx.list().length ); game.sfx.play( "jump" );' } );
		const game = vp.game;
		need( game.sfx.list().length === 15 && game.sfx.last === 'jump', 'game.sfx is not there for scripts' );
		const s = await run( 'play_sound', { sound: 'coin', pitch: 1.2 } );
		need( s.built_in === true && game.sfx.last === 'coin' && /game\.sfx\.play\("coin"\)/.test( s.in_scripts ), 'play_sound does not play a built-in sound: ' + JSON.stringify( s ) );
		need( /No built-in sound called "kaboom"/.test( await fails( 'play_sound', { sound: 'kaboom' } ) ) && /coin, pickup, jump/.test( await fails( 'play_sound', { sound: 'kaboom' } ) ), 'an unknown sound name gets no list' );
		let threw = ''; try { game.sfx.play( 'nope' ); } catch ( e ) { threw = e.message; }
		need( /Sounds: coin/.test( threw ), 'game.sfx.play with a wrong name does not list the sounds' );
		need( /AudioContext|oscillator/i.test( by.play_sound.description ) && /coin/.test( by.play_sound.description ), 'play_sound does not name the built-in sounds' );

		need( /game\.sfx\.play\("coin"\)/.test( await fails( 'run_js', { code: 'const ac = new AudioContext(); const o = ac.createOscillator();' } ) ), 'run_js takes hand-written sound code' );
		need( /game\.sfx\.play/.test( sysNow ) && /game\.burst/.test( sysNow ), 'the prompt does not name the sound and particle helpers' );

		// 2. Bursts and trails: appear, are not part of the build, clean themselves up.
		const before = vp.contentRoots().length;
		const b = game.burst( 'sparks', [ 1, 1, 1 ] );
		need( b.isPoints && b.parent === vp.scene && b.position.x === 1 && b.userData.helper === true, 'a burst is not a helper Points object at the asked place' );
		need( vp.contentRoots().length === before, 'a burst counts as part of the build' );
		const p0 = b.geometry.attributes.position.array.slice( 0, 3 ).join();
		need( await until( () => b.geometry.attributes.position.array.slice( 0, 3 ).join() !== p0 && b.material.opacity < 1 ), 'burst particles do not move or fade' );
		need( await until( () => ! b.parent ), 'a burst is still in the scene after its life' );
		threw = ''; try { game.burst( 'glitter' ); } catch ( e ) { threw = e.message; }
		need( /Bursts: sparks, smoke/.test( threw ) && game.burst.list().length === 8, 'a wrong burst name does not list the kinds' );
		const ball = new THREE.Mesh( new THREE.SphereGeometry( 0.3 ), new THREE.MeshStandardMaterial() ); ball.name = 'Ball'; vp.scene.add( ball );
		const tr = game.trail( ball, { life: 0.3 } );
		const points = () => Array.from( { length: tr.object.geometry.attributes.position.count }, ( _, i ) => tr.object.geometry.attributes.position.getY( i ) ).filter( ( y ) => y > - 1000 ).length;
		let live = 0; await until( () => { ball.position.x += 0.2; return ( live = points() ) >= 3; } );
		need( live >= 3, 'the trail leaves no points behind a moving object: ' + live );
		tr.stop();
		need( await until( () => ! tr.object.parent ), 'a stopped trail stays in the scene' );

		// 3. Errors: each kind gets one plain fix line in read_console.
		console.error( 'ReferenceError: tree is not defined' ); console.error( 'ReferenceError: rock is not defined' ); console.error( "TypeError: Cannot read properties of undefined (reading 'position')" );
		const con = await run( 'read_console' );
		need( ( con.match( /fix: Each run_js call starts fresh/g ) || [] ).length === 1 && /fix: An object was not found/.test( con ), 'read_console does not add one fix line per kind of error: ' + con.slice( 0, 300 ) );
		need( /game\.addon/.test( hintFor( 'THREE.OrbitControls is not a constructor' ) ) && hintFor( 'all good' ) === '', 'hints are wrong' );
		await run( 'read_console', { clear: true } );

		// 4. In the scene but not in the picture: look says which and why.
		const mk = ( name, f ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial() ); m.name = name; f( m ); vp.scene.add( m ); return m; };
		mk( 'Seen', ( m ) => m.position.set( 0, 0.5, 0 ) ); mk( 'Ghost', ( m ) => { m.visible = false; } ); mk( 'Dot', ( m ) => m.scale.setScalar( 0 ) );
		mk( 'Glass', ( m ) => { m.material.transparent = true; m.material.opacity = 0; } ); const emptyG = new THREE.Group(); emptyG.name = 'Empty'; vp.scene.add( emptyG );
		const lookWarn = ( ( await run( 'look', { views: false } ) ).warnings || [] ).join( ' ' );
		need( /Ghost \(visible is false/.test( lookWarn ) && /Dot \(its scale is zero|Dot \(its shape has no size/.test( lookWarn ) && /Glass \(its material is fully see-through/.test( lookWarn ) && /Empty \(an empty group/.test( lookWarn ) && ! /Seen \(/.test( lookWarn ) && /why-invisible/.test( lookWarn ), 'look does not name the objects that cannot be seen: ' + lookWarn );
		vp.camera.position.set( 0, 2, 8 ); vp.camera.lookAt( 0, 0, 0 ); vp.camera.updateMatrixWorld( true );
		mk( 'Behind', ( m ) => m.position.set( 0, 0, 60 ) ); mk( 'Speck', ( m ) => { m.scale.setScalar( 0.0005 ); m.position.set( 0, 0, - 40 ); } );
		const np = Object.fromEntries( notInPicture( vp, 20 ).map( ( u ) => [ u.name, u.why ] ) );
		need( /outside the camera view/.test( np.Behind || '' ) && /too small to see/.test( np.Speck || '' ) && ! np.Seen, 'outside-the-view and too-small objects are not found: ' + JSON.stringify( np ) );
		for ( const n of [ 'Ghost', 'Dot', 'Glass', 'Empty', 'Behind', 'Speck' ] ) vp.scene.getObjectByName( n ).removeFromParent();

		// 5. scene_diff: short, and only what changed. perf_check: numbers and the heaviest objects.
		need( ( await run( 'scene_diff' ) ).remembered >= 2, 'the first scene_diff does not remember the scene' );
		need( ( await run( 'scene_diff' ) ).nothing_changed === true, 'scene_diff reports changes when nothing changed' );
		mk( 'Crate', ( m ) => m.position.set( 3, 0.5, 0 ) ); vp.scene.getObjectByName( 'Seen' ).position.x = 2; vp.scene.getObjectByName( 'Seen' ).material.color.set( '#ff0000' ); ball.removeFromParent();
		const d = await run( 'scene_diff' );
		const seen = ( d.changed || [] ).find( ( c ) => c.name === 'Seen' );
		need( d.added?.includes( 'Crate' ) && d.removed?.includes( 'Ball' ) && seen?.moved?.to[ 0 ] === 2 && seen?.colour?.to === '#ff0000' && ! seen.turned, 'scene_diff misses or invents changes: ' + JSON.stringify( d ) );
		need( JSON.stringify( d ).length < JSON.stringify( await run( 'get_scene' ) ).length, 'scene_diff is not shorter than get_scene' );
		const heavy = new THREE.Mesh( new THREE.SphereGeometry( 1, 64, 64 ), new THREE.MeshStandardMaterial() ); heavy.name = 'Heavy'; vp.scene.add( heavy );
		const pf = await run( 'perf_check', { seconds: 0.4 } );
		need( pf.fps > 0 && pf.fps_slowest_5_percent > 0 && pf.draw_calls >= 1 && pf.triangles > 0 && pf.heaviest[ 0 ].name === 'Heavy' && pf.heaviest.length <= 5, 'perf_check numbers are wrong: ' + JSON.stringify( pf ) );

		// 6. The guides are one names-only line in the prompt, and load by name.
		const skills = ( await ( await fetch( '/api/skills' ) ).json() ).skills, sys = buildSystem( skills );
		const line = sys.split( '\n' ).find( ( l ) => /short how-to guides/.test( l ) ) || '';
		for ( const g of [ 'sfx', 'vfx-bursts', 'errors', 'why-invisible', 'many-things' ] ) {

			need( line.includes( g ) && ! sys.includes( `- ${ g }: ` ), g + ' is not in the names-only line (or has its own line)' );
			const t = ( await ( await fetch( '/api/skills/' + g ) ).json() ).text || '';
			need( t.length > 900 && t.length < 3000, g + ': ' + t.length + ' characters' );

		}
		need( line.length < 160, 'the names-only line is long: ' + line.length );
		for ( const n of [ 'scene_diff', 'perf_check' ] ) need( toolSchemas( tools ).some( ( t ) => ( t.function?.name || t.name ) === n ), 'no tool ' + n );

	} finally { vp.effects.popIn = popIn; }

	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true };

}
