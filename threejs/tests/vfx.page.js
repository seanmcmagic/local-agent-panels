// Page test for game.vfx (js/vfx.js, vendor/vfx00): every listed effect starts, draws and ends; shots arrive; export carries them.
//   node harness/run.mjs --eval "(await import('/tests/vfx.page.js')).testVfx()"
import * as THREE from 'three';
const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const until = async ( f, ms = 8000 ) => { for ( const t = performance.now(); performance.now() - t < ms; ) { if ( f() ) return true; await wait( 40 ); } return !! f(); };

export async function testVfx() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { VFX, vfxUsed } = await import( '/js/vfx.js' ), { attachDeck } = await import( '/js/tools.js' ), { vp, tools } = window.panel;
	const run = ( code, more = {} ) => tools.find( ( t ) => t.name === 'run_js' ).run( { code, ...more } );
	const errs = [], ce = console.error; console.error = ( ...a ) => { errs.push( a.map( String ).join( ' ' ) ); ce( ...a ); };
	try {

		const game = attachDeck( vp ), roots = vp.contentRoots().length, names = Object.keys( VFX );
		await game.vfx.ready( names );
		for ( const n of names ) {

			const h = game.vfx( n, [ 0, 0, 0 ], VFX[ n ][ 1 ] === 'spot' ? {} : { to: [ 4, 1, 0 ] } );
			await until( () => h.object.children.length, 2000 );
			let meshes = 0; h.object.traverse( ( o ) => { if ( o.isMesh || o.isPoints || o.isLine ) meshes ++; } );
			need( meshes > 0, n + ' puts nothing in the scene' );
			vp.renderer.render( vp.scene, vp.camera );
			need( vp.contentRoots().length === roots, n + ' counts as part of the build' );
			h.object.removeFromParent();

		}
		await wait( 200 ); need( game.vfx.live().length === 0, 'effects taken out of the scene are still stepped: ' + game.vfx.live() );

		let hit = null; const t0 = performance.now(); const shot = game.vfx( 'plasma-bolt', [ 0, 1, 0 ], { to: [ 6, 1, 0 ], speed: 12, onHit: ( p ) => { hit = [ p.x, performance.now() - t0 ]; } } );
		await wait( 250 ); const x = shot.object.children[ 0 ]?.position.x; need( x > 0.5 && x < 6, 'a shot does not fly: x = ' + x );
		need( await until( () => hit, 4000 ) && hit[ 0 ] === 6 && hit[ 1 ] > 350, 'onHit does not run on arrival: ' + hit );
		need( await until( () => ! shot.object.parent, 7000 ), 'a shot stays after it hit' );
		const loop = game.vfx( 'frost-field', [ 0, 0, 0 ], { life: 0.4 } ); need( await until( () => ! loop.object.parent, 7000 ), 'a looping effect does not end after its life' );
		const box = new THREE.Object3D(); vp.scene.add( box ); const f = game.vfx( 'healing-field', box, { follow: box } ); await until( () => f.object.children.length ); box.position.x = 3; await wait( 150 );
		need( Math.abs( f.object.children[ 0 ].position.x - 3 ) < 0.01, 'follow does not follow' ); box.removeFromParent(); f.object.removeFromParent();
		for ( let i = 0; i < 25; i ++ ) game.vfx( 'smoke-puff', [ i, 0, 0 ] ); need( game.vfx.live().length === 16, 'no limit on live effects: ' + game.vfx.live().length );
		for ( const c of [ ...vp.scene.children ] ) if ( /^vfx_/.test( c.name ) ) c.removeFromParent();
		const says = ( g ) => { try { g(); return ''; } catch ( e ) { return e.message; } };
		need( /Effects: plasma-bolt/.test( says( () => game.vfx( 'fireball' ) ) ), 'a wrong name gets no list' );
		need( /give the end too/.test( says( () => game.vfx( 'arc-ray', [ 0, 0, 0 ] ) ) ), 'a beam without an end gets no advice' );
		need( vfxUsed( 'game.vfx("arc-ray", a, {to:b})' ).join() === 'arc-ray' && ! vfxUsed( 'const a = "arc-ray"' ).length, 'vfxUsed is wrong' );
		need( /game\.vfx/.test( window.panel.agent.system() ) && window.panel.skills().some( ( s ) => s.name === 'vfx-effects' ), 'the model is not told about game.vfx' );

		// A plan or a script that is about to build an effect by hand hears about the ready-made one: twice at most.
		const { vfxHint } = await import( '/js/vfx.js' ), plan = ( text ) => tools.find( ( t ) => t.name === 'progress' ).run( { text } );
		need( /thunder-strike.*frost-field/.test( vfxHint( 'Spells: 1 lightning, 2 frost circle' ) ) && ! vfxHint( 'A racing game with a fire engine, smoke and an ice cream van' ) && ! vfxHint( 'game.vfx( "thunder-strike", e ) // lightning' ), 'vfxHint is wrong' );
		for ( const [ re ] of [ ...String( vfxHint( 'lightning frost magic bolt explosion tornado portal healing circle poison laser force field burning ground danger zone' ) ).matchAll( /\b[a-z]+(?:-[a-z]+)+/g ) ] ) need( Object.hasOwn( VFX, re ) || re === 'vfx-effects', 'vfxHint names an effect that is not there: ' + re );
		vp.game.effectNotes = 0; const said = [];
		said.push( ( await plan( 'Goal: wizard game. Next: lightning spell' ) ).text, ( await run( 'const bolt = new THREE.Object3D(); // lightning' ) ).text, ( await run( 'const bolt = new THREE.Object3D(); // lightning' ) ).text );
		need( said.map( ( t ) => /ready_made/.test( t ) ).join() === 'true,true,false', 'the reminder comes at the wrong times: ' + said.map( ( t ) => /ready_made/.test( t ) ) );

		// An exported game has only its own effects and runs them without a server.
		await run( 'onFrame( ( t ) => { if ( ! window.__did ) { window.__did = game.vfx( "thunder-strike", [ 0, 0, 0 ] ); window.__two = game.vfx( "arc-ray", [ 0, 1, 0 ], { to: [ 3, 1, 0 ] } ); } } );', { script: 'fx' } );
		const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( vp, { title: 'fx' } );
		need( html.includes( 'vfx00/effects/explosions/thunder-strike.js' ) && ! html.includes( 'vfx00/effects/vortices/fire-vortex.js' ) && html.includes( '00GameDevs VFX Library (MIT' ), 'the export has the wrong effects or no credit' );
		const fr = document.createElement( 'iframe' ); fr.dataset.panel = '1'; fr.style.cssText = 'position:fixed;width:320px;height:200px'; fr.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( fr );
		const w = fr.contentWindow; const oops = []; const hook = setInterval( () => { if ( fr.contentWindow?.console && ! fr.contentWindow.__h ) { fr.contentWindow.__h = 1; fr.contentWindow.console.error = ( ...a ) => oops.push( a.map( String ).join( ' ' ) ); } }, 10 );
		need( await until( () => fr.contentWindow?.__did?.object.children.length && fr.contentWindow?.__two?.object.children.length, 15000 ), 'the exported game shows no effect' );
		await wait( 400 ); clearInterval( hook ); need( ! oops.length, 'the exported game logs errors: ' + oops[ 0 ] ); fr.remove();
		need( ! errs.length, 'errors: ' + errs[ 0 ] );
		return { ok: ! bad.length, problems: bad, effects: names.length, export_mb: + ( html.length / 1e6 ).toFixed( 2 ) };

	} finally { console.error = ce; }

}
