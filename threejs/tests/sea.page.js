// The sea, things that float on it, and things that break (js/sea.js, js/breaking.js), in the panel and in an exported game.
const frames = ( n = 2, w = window ) => new Promise( ( r ) => { const f = () => n -- > 0 ? w.requestAnimationFrame( f ) : r(); f(); } );
const until = async ( f, ms = 25000 ) => { const t = performance.now(); while ( performance.now() - t < ms ) { let v; try { v = f(); } catch { v = false; } if ( v ) return v; await new Promise( ( r ) => setTimeout( r, 100 ) ); } return false; };
const BUILD = `
const box = ( name, w, h, d, x, y, z, color ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), new THREE.MeshStandardMaterial( { color } ) ); m.name = name; m.position.set( x, y, z ); scene.add( m ); return m; };
box( 'boat', 2, 1, 6, 0, 0, 0, '#7a5230' ); box( 'crate', 1, 1, 1, 0, 6.5, -30, '#b98d5a' ); box( 'island', 24, 12, 24, 0, 0, -30, '#cbb487' ); camera.position.set( 12, 8, 14 );`;
const SEA = `await game.ocean( { waves: 'rough' } ); await game.float( byName( 'boat' ) );`;

async function check( steps ) {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a ), at = ( n ) => vp.scene.getObjectByName( n ), errors = [], ce = console.error; let more = {};
	console.error = ( ...a ) => { errors.push( a.join( ' ' ).slice( 0, 300 ) ); ce( ...a ); };
	try { await run( 'run_js', { script: 'build', code: BUILD } ); more = await steps( { need, vp, run, at, g: vp.gameApi } ) || {}; need( vp.renderer.getContext().getError() === 0, 'a graphics error' ); need( ! errors.length, 'console errors: ' + errors.slice( 0, 2 ).join( ' | ' ) ); }
	catch ( e ) { bad.push( String( e.stack || e ).slice( 0, 500 ) ); } finally { console.error = ce; if ( vp.game.playing ) vp.play( false ); }
	return { ok: ! bad.length, problems: bad, ...more };

}

export const testSea = () => check( async ( { need, vp, run, at, g } ) => {

	await run( 'run_js', { script: 'sea', code: SEA } ); const boat = at( 'boat' ), sea = g.sea, seen = []; need( sea && at( 'sea' ), 'no sea' );
	for ( let i = 0; i < 14; i ++ ) { await frames( 4 ); seen.push( [ boat.position.y, boat.rotation.x, boat.rotation.z ] ); } const span = ( k ) => Math.max( ...seen.map( ( q ) => q[ k ] ) ) - Math.min( ...seen.map( ( q ) => q[ k ] ) );
	need( span( 0 ) > 0.02 && span( 1 ) + span( 2 ) > 0.01, 'the boat does not move with the waves: ' + [ span( 0 ), span( 1 ), span( 2 ) ].map( ( v ) => v.toFixed( 3 ) ) );
	need( Math.abs( boat.position.x ) < 1e-6 && Math.abs( boat.position.z ) < 1e-6 && Math.abs( boat.rotation.y ) < 1e-6, 'the boat drifted away' );
	let lo = 9, hi = - 9; for ( let x = - 200; x < 200; x += 7 ) { const h = sea.height( x, 90 ); lo = Math.min( lo, h ); hi = Math.max( hi, h ); } need( hi - lo > 1 && hi - lo < 6, 'rough waves are ' + ( hi - lo ).toFixed( 2 ) + ' m high' );
	need( sea.depth( 0, 200 ) > 40 && sea.depth( 0, - 30 ) < 0, 'the sea does not know the island: ' + sea.depth( 0, - 30 ) );
	await run( 'run_js', { script: 'sea', code: SEA.replace( 'rough', 'calm' ) } ); need( vp.scene.children.filter( ( o ) => o.name === 'sea' ).length === 1, 'a second sea' ); need( g.sea.waves < 0.3, 'the waves did not change' );
	boat.visible = false; await run( 'run_js', { script: 'sea', code: SEA } ); need( ! boat.visible && boat.userData.float, 'a hidden boat stops the sea' ); boat.visible = true;
	let said = ''; try { await g.ocean( { waves: 'huge' } ); } catch ( e ) { said = e.message; } need( /calm, breezy, rough, storm/.test( said ), 'a wrong word is not explained: ' + said ); need( at( 'sea' ), 'a wrong word took the sea away' );
	need( ! JSON.stringify( vp.toJSON() ).includes( '"sea"' ), 'the sea is saved with the scene' );
	const f = await g.float( boat ); f.sail( 2 ); need( f.along === 'z' && Math.abs( boat.position.z - 2 ) < 1e-6 && Math.abs( boat.position.x ) < 1e-6, 'sail does not go lengthwise' );
	vp.play( true ); await frames( 10 ); vp.play( false ); await frames( 3 ); need( at( 'sea' ) && Math.abs( boat.position.y ) < 2, 'the boat is lost after Stop' );
	return { boat: seen.at( - 1 ), waves: hi - lo };

} );

export const testBreakApart = () => check( async ( { need, vp, at, g } ) => {

	const crate = at( 'crate' ), pieces = () => vp.scene.children.filter( ( o ) => o.name === 'broken_piece' ), T = vp.THREE;
	vp.play( true ); await frames( 3 ); const r = await g.breakApart( crate, { seconds: 0, pieces: 12, sound: false } ); need( r.pieces.length >= 8 && ! crate.visible, 'it did not break: ' + r.pieces.length );
	// the pieces together are as big as the crate: nothing is missing and every cut is closed
	const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); let v = 0; for ( const m of r.pieces ) { const p = m.geometry.attributes.position; for ( let i = 0; i < p.count; i += 3 ) v += a.fromBufferAttribute( p, i ).dot( b.fromBufferAttribute( p, i + 1 ).cross( c.fromBufferAttribute( p, i + 2 ) ) ) / 6; } need( Math.abs( v - 1 ) < 0.02, 'the pieces hold ' + v.toFixed( 3 ) + ' m3 instead of 1' );
	await until( () => r.pieces.every( ( m ) => m.position.y < 6.7 ), 20000 ); need( r.pieces.every( ( m ) => m.position.y > 5.9 ), 'pieces fell through the ground' );
	need( ( await g.breakApart( crate ) ) === r, 'broken twice' ); vp.play( false ); await frames( 3 ); need( crate.visible && ! pieces().length, 'not whole again after Stop: ' + pieces().length + ' pieces, crate ' + crate.visible );
	vp.play( true ); await frames( 3 ); await g.breakApart( crate, { seconds: 0.2, sound: false } ); need( pieces().length > 0, 'it breaks only once' ); await until( () => ! pieces().length, 20000 ); need( ! pieces().length, 'the pieces stay' ); vp.play( false ); await frames( 2 ); need( crate.visible, 'gone after the second time' );
	return { volume: v };

} );

export const testSeaExport = () => check( async ( { need, vp, run } ) => {

	const { buildStandaloneHTML } = await import( '/js/export.js' ), plain = await buildStandaloneHTML( vp, { title: 'Dry' } ); need( ! plain.includes( 'function makeSea' ) && ! plain.includes( 'function makeBreaking' ), 'a game without them carries the files' );
	await run( 'run_js', { script: 'sea', code: SEA } ); await run( 'run_js', { script: 'break', code: "if ( game.never ) await game.breakApart( byName( 'crate' ) );" } ); const html = await buildStandaloneHTML( vp, { title: 'Sea' } );
	const f = document.createElement( 'iframe' ); f.style.cssText = 'position:fixed;inset:0;width:320px;height:200px;z-index:9999'; f.dataset.panel = '1'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	try {

		const w = f.contentWindow, G = await until( () => w.__game?.api?.sea && w.__game.scene.getObjectByName( 'boat' )?.userData.float && w.__game ); need( G, 'no sea in the export' ); if ( ! G ) return;
		const boat = G.scene.getObjectByName( 'boat' ), y = []; for ( let i = 0; i < 10; i ++ ) { await frames( 4, w ); y.push( boat.position.y ); } need( Math.max( ...y ) - Math.min( ...y ) > 0.01, 'the boat stands still in the export' );
		const crate = G.scene.getObjectByName( 'crate' ), r = await G.api.breakApart( crate, { sound: false } ); need( r.pieces.length > 5 && ! crate.visible, 'nothing breaks in the export' ); r.restore(); need( crate.visible, 'not whole again in the export' ); need( w.document.querySelectorAll( 'canvas' ).length && G.scene.getObjectByName( 'sea' ), 'no picture' );

	} finally { f.remove(); }

} );
