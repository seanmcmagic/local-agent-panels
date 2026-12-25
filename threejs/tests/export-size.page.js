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

/** Big pictures leave the panel as WebP and look the same; see-through parts stay see-through, small pictures stay exact (four people made a 323 MB game). */
export async function testExportPictures() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp } = window.panel, { buildStandaloneHTML } = await import( '/js/export.js' );
	const N = 512, paint = ( n, f ) => { const c = document.createElement( 'canvas' ); c.width = c.height = n; const x = c.getContext( '2d' ), d = x.createImageData( n, n ); for ( let i = 0; i < n * n; i ++ ) d.data.set( f( i % n / n, ( i / n | 0 ) / n ), i * 4 ); x.putImageData( d, 0, 0 ); return c; };
	const grain = ( u, v ) => 14 * Math.sin( u * 900 + v * 1300 ) + 10 * Math.sin( u * 2100 - v * 700 ) + 8 * Math.random();
	const pics = { skin: paint( N, ( u, v ) => [ 170 + 40 * u + grain( u, v ), 120 + 30 * v + grain( u, v ), 95 + grain( u, v ), 255 ] ), hair: paint( N, ( u, v ) => [ 80 + grain( u, v ), 55 + grain( u, v ), 35 + grain( u, v ), Math.sin( u * 160 ) > 0 ? 255 : 0 ] ), bumps: paint( N, ( u, v ) => [ 128 + 50 * Math.sin( u * 800 ) + 8 * Math.random(), 128 + 50 * Math.sin( v * 800 + u * 40 ) + 8 * Math.random(), 240, 255 ] ), tiny: paint( 32, ( u, v ) => [ 255 * u, 255 * v, 90, 255 ] ) };
	const made = Object.entries( pics ).map( ( [ name, c ], i ) => { const t = new THREE.CanvasTexture( c ), m = new THREE.Mesh( new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial( name === 'bumps' ? { normalMap: t } : { map: t, transparent: name === 'hair' } ) ); m.name = 'pic_' + name; m.position.x = i; vp.scene.add( m ); return m; } );
	const f = document.createElement( 'iframe' ), out = {};
	try {

		const html = await buildStandaloneHTML( vp, { title: 'Pictures' } ), urls = JSON.parse( html.match( /id="scene">([\s\S]*?)<\/script>/ )[ 1 ] ).images.map( ( i ) => i.url ).filter( ( u ) => typeof u === 'string' );
		out.webp = urls.filter( ( u ) => u.startsWith( 'data:image/webp' ) ).length; out.mb = + ( urls.join( '' ).length / 1e6 ).toFixed( 2 ); out.before = + ( Object.values( pics ).reduce( ( a, c ) => a + c.toDataURL().length, 0 ) / 1e6 ).toFixed( 2 );
		need( out.webp >= 2, `${ out.webp } big pictures became WebP, 2 colour pictures should` ); // the normal map only when its exact WebP is smaller need( out.mb < out.before * 0.6, `pictures ${ out.before } MB, exported ${ out.mb } MB` );
		f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:200px;height:150px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
		for ( let i = 0; i < 200 && ! f.contentWindow?.__game?.scene?.getObjectByName( 'pic_tiny' ); i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) );
		for ( const [ name, c ] of Object.entries( pics ) ) {

			const m = f.contentWindow.__game?.scene.getObjectByName( 'pic_' + name )?.material, img = ( m?.map || m?.normalMap )?.image; if ( ! img ) { need( false, name + ' has no picture in the game' ); continue; }
			for ( let i = 0; i < 50 && ! ( img.complete ?? true ); i ++ ) await new Promise( ( r ) => setTimeout( r, 50 ) );
			const k = document.createElement( 'canvas' ); k.width = k.height = c.width; const x = k.getContext( '2d' ); x.drawImage( img, 0, 0 );
			const a = c.getContext( '2d' ).getImageData( 0, 0, c.width, c.width ).data, b = x.getImageData( 0, 0, c.width, c.width ).data; let sum = 0, n = 0, clear = 0;
			for ( let i = 0; i < a.length; i += 4 ) { if ( a[ i + 3 ] !== b[ i + 3 ] ) clear ++; if ( a[ i + 3 ] ) { sum += Math.abs( a[ i ] - b[ i ] ) + Math.abs( a[ i + 1 ] - b[ i + 1 ] ) + Math.abs( a[ i + 2 ] - b[ i + 2 ] ); n += 3; } }
			out[ name ] = + ( sum / n ).toFixed( 2 ); need( sum / n < ( /tiny|bumps/.test( name ) ? 0.01 : 6 ), `${ name } differs by ${ out[ name ] } of 255` ); need( clear === 0, `${ name }: ${ clear } points changed how see-through they are` );

		}

	} finally { f.remove(); for ( const m of made ) m.removeFromParent(); }
	return { ok: ! bad.length, problems: bad, ...out };

}
