// Page test: a scene with a heavy model and an HDR sky exports, small enough to send, and comes back exactly
// (2026-12-22: one downloaded pine made an 87 MB game and the export said only "Failed to fetch").
import * as THREE from 'three';

export async function testBigExport() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel, { buildStandaloneHTML } = await import( '/js/export.js' );
	const g = new THREE.SphereGeometry( 1, 350, 350 ).toNonIndexed(); // over 100 MB when its numbers are written as text
	const heavy = new THREE.Mesh( new THREE.BufferGeometry().copy( g ), new THREE.MeshStandardMaterial() ); heavy.name = 'heavy';
	const small = new THREE.Mesh( new THREE.BufferGeometry().copy( new THREE.TorusGeometry( 1, 0.3 ) ), heavy.material ); small.name = 'small'; small.position.x = 3; vp.scene.add( heavy, small );
	const half = new Uint16Array( 64 * 32 * 4 ).map( ( _, i ) => i * 7 % 15000 ), sky = new THREE.DataTexture( half, 64, 32, THREE.RGBAFormat, THREE.HalfFloatType ); sky.mapping = THREE.EquirectangularReflectionMapping; sky.needsUpdate = true; vp.scene.background = sky;
	const html = await buildStandaloneHTML( vp, { title: 'Big' } );
	need( html.length < 50e6, `the game file is ${ ( html.length / 1e6 ).toFixed( 0 ) } MB` );
	let e = ''; try { let r = await tools.find( ( t ) => t.name === 'game' ).run( { action: 'export', title: 'Big export test' } ); r = JSON.parse( r.text ?? r ); need( r.ok !== false, JSON.stringify( r ).slice( 0, 200 ) ); } catch ( x ) { e = x.message; } need( ! e, 'export failed: ' + e );
	const f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:200px;height:150px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	try {

		for ( let i = 0; i < 200 && ! f.contentWindow?.__game; i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) );
		const s = f.contentWindow.__game?.scene; need( s, 'the exported game does not start' );
		if ( s ) for ( const o of [ heavy, small ] ) { const b = s.getObjectByName( o.name ).geometry; for ( const k of [ 'position', 'normal', 'uv' ] ) need( b.attributes[ k ].array.length === o.geometry.attributes[ k ].array.length && b.attributes[ k ].array.every( ( v, i ) => v === o.geometry.attributes[ k ].array[ i ] ), `${ o.name }.${ k } changed` ); need( ! o.geometry.index || b.index.array.every( ( v, i ) => v === o.geometry.index.array[ i ] ), 'the index changed' ); }
		if ( s ) need( s.background?.image?.data?.length === half.length && s.background.image.data.every( ( v, i ) => v === half[ i ] ), 'the HDR sky changed' );

	} finally { f.remove(); vp.scene.remove( heavy, small ); }
	return { ok: ! bad.length, problems: bad, mb: + ( html.length / 1e6 ).toFixed( 1 ) };

}
