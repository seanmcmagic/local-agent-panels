// What makes a street of js/place.js look used and built: frames and sills around windows, pillars and awnings on shop fronts, balconies, planters,
// posters, patches and covers in the road, litter. Built in squares of 48 m around the camera while it moves, and taken away behind it,
// so a city of any size costs the same. Nothing here is saved: it comes back from the map by itself, always the same.
//   makeDetail( THREE, { walls, roads, windows, shopTop } ) -> { group, update( x, z, level ), remove }
// walls: [ { p, q, n, y0, y1, h, kind, bays, cols, rows, tint, shop, named: Set, street } ]

const CELL = 48, REACH = 125, DROP = 185;
const CLOTH = [ '#8c2f2a', '#2e5a46', '#28466e', '#b3862f', '#5b3f57', '#c9bfa8', '#33383c' ];
const hash = ( a, b ) => { let h = ( Math.round( a * 10 ) * 73856093 ) ^ ( Math.round( b * 10 ) * 19349663 ); return () => { h = Math.imul( h ^ ( h >>> 15 ), 2246822519 ) + 0x6d2b79f5 | 0; return ( ( h ^ ( h >>> 13 ) ) >>> 0 ) / 4294967296; }; };

export function makeDetail( THREE, { walls, roads, windows } ) {

	const group = new THREE.Group(), cells = new Map(), byCell = new Map(), key = ( x, z ) => Math.floor( x / CELL ) + ',' + Math.floor( z / CELL ); group.name = 'place_detail'; group.userData.runtime = group.userData.helper = true; group.userData.solid = false;
	const at = ( x, z ) => { const k = key( x, z ); let c = byCell.get( k ); if ( ! c ) byCell.set( k, c = { walls: [], roads: [] } ); return c; };
	for ( const w of walls ) at( ( w.p[ 0 ] + w.q[ 0 ] ) / 2, ( w.p[ 1 ] + w.q[ 1 ] ) / 2 ).walls.push( w );
	for ( const r of roads ) for ( let i = 0; i + 1 < r.p.length; i ++ ) { const a = r.p[ i ], b = r.p[ i + 1 ], L = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ); if ( L < 0.5 ) continue; const u = [ ( b[ 0 ] - a[ 0 ] ) / L, ( b[ 1 ] - a[ 1 ] ) / L ]; for ( let d = 4 + ( Math.abs( a[ 0 ] * 7 + a[ 1 ] * 3 ) % 5 ); d < L - 2; d += 8 ) { const x = a[ 0 ] + u[ 0 ] * d, z = a[ 1 ] + u[ 1 ] * d; at( x, z ).roads.push( [ x, z, u, r.w, r.main ] ); } }
	const boxG = new THREE.BoxGeometry( 1, 1, 1 ), leaf = new THREE.IcosahedronGeometry( 0.5, 1 ), wedge = new THREE.BufferGeometry(), disc = new THREE.CircleGeometry( 0.5, 20 ).rotateX( - Math.PI / 2 ), flat = new THREE.PlaneGeometry( 1, 1 ).rotateX( - Math.PI / 2 );
	{ const P = leaf.attributes.position; for ( let i = 0; i < P.count; i ++ ) { const r = 0.78 + ( Math.abs( Math.sin( P.getX( i ) * 91 + P.getY( i ) * 57 + P.getZ( i ) * 33 ) ) ) * 0.4; P.setXYZ( i, P.getX( i ) * r, P.getY( i ) * r, P.getZ( i ) * r ); } leaf.computeVertexNormals(); }
	{ // an awning: 1 wide, 1 deep to +z, 1 high, with a hanging edge
		const v = [], q = ( a, b, c, d ) => v.push( ...a, ...b, ...c, ...a, ...c, ...d ), A = [ - 0.5, 0, 0 ], B = [ 0.5, 0, 0 ], C = [ 0.5, - 0.7, 1 ], D = [ - 0.5, - 0.7, 1 ], E = [ 0.5, - 1, 1 ], F = [ - 0.5, - 1, 1 ]; q( A, D, C, B ); q( D, F, E, C ); v.push( ...A, ...[ - 0.5, - 0.7, 0 ], ...D, ...B, ...C, ...[ 0.5, - 0.7, 0 ] ); wedge.setAttribute( 'position', new THREE.Float32BufferAttribute( v, 3 ) ); wedge.computeVertexNormals(); }
	const solid = new THREE.MeshStandardMaterial( { name: 'detail_stone', roughness: 0.8 } ), cloth = new THREE.MeshStandardMaterial( { name: 'detail_cloth', roughness: 0.95, side: THREE.DoubleSide } ), green = new THREE.MeshStandardMaterial( { name: 'detail_leaf', roughness: 1, flatShading: true } ), tar = new THREE.MeshStandardMaterial( { name: 'detail_road', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 8, transparent: true, opacity: 0.55, depthWrite: false } ), iron = new THREE.MeshStandardMaterial( { name: 'detail_iron', roughness: 0.55, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: - 3, polygonOffsetUnits: - 12 } ), paper = new THREE.MeshStandardMaterial( { name: 'detail_paper', roughness: 0.9, map: posters( THREE ), polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 4 } );
	const KIND = { stone: [ boxG, solid, true ], cloth: [ wedge, cloth, true ], leaf: [ leaf, green, true ], patch: [ flat, tar, false ], cover: [ disc, iron, false ] };
	// one hidden thing with each material, so that weather and light know them from the start
	for ( const m of [ solid, cloth, green, tar, iron, paper ] ) { const o = new THREE.Mesh( flat, m ); o.name = 'detail_seed'; o.visible = false; o.raycast = () => {}; group.add( o ); }
	const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3( 0, 1, 0 ), col = new THREE.Color();

	function fill( k, level ) {

		const src = byCell.get( k ), lists = { stone: [], cloth: [], leaf: [], patch: [], cover: [] }, quads = [], few = level === 'low';
		const put = ( kind, x, y, z, w, h, d, turn, color ) => { M.compose( P.set( x, y, z ), Q.setFromAxisAngle( UP, turn ), Z.set( w, h, d ) ); lists[ kind ].push( [ ...M.elements ], col.set( color ).toArray() ); };
		for ( const w of src?.walls || [] ) {

			const L = Math.hypot( w.q[ 0 ] - w.p[ 0 ], w.q[ 1 ] - w.p[ 1 ] ), u = [ ( w.q[ 0 ] - w.p[ 0 ] ) / L, ( w.q[ 1 ] - w.p[ 1 ] ) / L ], turn = Math.atan2( w.n[ 0 ], w.n[ 1 ] ), rnd = hash( w.p[ 0 ] + 3, w.p[ 1 ] ), light = '#' + col.set( w.tint ).lerp( new THREE.Color( '#ffffff' ), 0.28 ).getHexString(), dark = '#' + col.set( w.tint ).multiplyScalar( 0.62 ).getHexString();
			const on = ( d, y, out, a, b, c, color, kind = 'stone' ) => put( kind, w.p[ 0 ] + u[ 0 ] * d + w.n[ 0 ] * out, y, w.p[ 1 ] + u[ 1 ] * d + w.n[ 1 ] * out, a, b, c, turn, color );
			if ( w.shop ) {

				const B = L / w.bays, T = w.shop, frame = rnd() < 0.5 ? dark : [ '#2a2d2f', '#5a4632', '#d8d2c4', '#3b4a44' ][ rnd() * 4 | 0 ]; for ( let i = 0; i <= w.bays; i ++ ) on( Math.min( L - 0.13, Math.max( 0.13, i * B ) ), T / 2, 0.08, 0.26, T, 0.2, light ); on( L / 2, T + 0.02, 0.12, L + 0.1, 0.2, 0.34, light ); on( L / 2, 0.21, 0.05, L, 0.42, 0.14, frame );
				const same = CLOTH[ rnd() * CLOTH.length | 0 ], all = rnd(); for ( let i = 0; i < w.bays; i ++ ) { on( ( i + 0.5 ) * B, T * 0.715, 0.05, B * 0.92, 0.08, 0.14, frame ); if ( B > 2 && ( all < 0.22 || rnd() < 0.2 ) ) on( ( i + 0.5 ) * B, T * 0.7, 0.05, B * 0.94, 0.8, 1.15 + rnd() * 0.25, all < 0.22 ? same : CLOTH[ rnd() * CLOTH.length | 0 ], 'cloth' ); if ( ! few && rnd() < 0.12 ) { const d = ( i + 0.2 ) * B, s = 0.42 + rnd() * 0.2; on( d, s / 2, 0.42, s, s, s, [ '#5b4b3e', '#8a8780', '#7a3d2b' ][ rnd() * 3 | 0 ] ); on( d, s + 0.28, 0.42, 0.62 + rnd() * 0.25, 0.75 + rnd() * 0.5, 0.62, [ '#47612f', '#5d7a3a', '#3b5230' ][ rnd() * 3 | 0 ], 'leaf' ); } }

			}
			const f = windows[ w.kind ], floors = Math.min( w.rows, few ? 0 : 9 ), W = L / Math.max( 1, w.cols ), H = ( w.h - w.y1 ) / Math.max( 1, w.rows ); if ( ! w.cols || ! f || w.h - w.y1 < 2 ) { if ( ! w.shop && w.street && w.y1 < 0.1 && L > 5 && rnd() < 0.5 ) paste( w, u, L, rnd, quads ); continue; }
			if ( w.kind === 'glass' || w.kind === 'office' && w.rows > 9 ) { const top = Math.min( w.h, w.y1 + H * 14 ), deep = w.kind === 'glass' ? 0.16 : 0.26; if ( ! few ) { for ( let c = 0; c <= w.cols; c ++ ) on( Math.min( L - 0.06, Math.max( 0.06, c * W ) ), ( w.y1 + top ) / 2, deep / 2, 0.12, top - w.y1, deep, w.kind === 'glass' ? '#59646b' : light ); if ( w.kind === 'office' ) for ( let r = 0; r < 14 && w.y1 + r * H < w.h; r ++ ) on( L / 2, w.y1 + r * H + 0.1, 0.06, L, 0.24, 0.16, light ); } }
			else {

				const [ mx, top, low ] = f, ww = W * ( 1 - 2 * mx ), hh = H * ( 1 - top - low ), balcony = ( w.kind === 'home' || w.kind === 'stone' ) && w.street && L > 6 && rnd() < 0.3, every = 2 + ( rnd() * 2 | 0 ), rail = rnd() < 0.5 ? '#2b2e30' : light;
				for ( let r = 0; r < floors; r ++ ) for ( let c = 0; c < w.cols; c ++ ) {

					const d = ( c + 0.5 ) * W, y = w.y1 + r * H + H * low; on( d, y - 0.06, 0.1, ww + 0.26, 0.12, 0.26, light ); on( d, y + hh + 0.08, 0.06, ww + 0.2, 0.16, 0.16, light ); if ( w.street ) for ( const s of [ - 1, 1 ] ) on( d + s * ( ww / 2 + 0.05 ), y + hh / 2, 0.05, 0.1, hh, 0.13, light );
					const lot = rnd(); if ( balcony && c % every === 0 && ( r > 0 || w.shop ) ) { const b = Math.min( W * 0.94, ww + 0.8 ), deep = 1.05; on( d, y - 0.24, deep / 2, b, 0.14, deep, light ); on( d, y + 0.78, deep - 0.04, b, 0.06, 0.06, rail ); for ( const s of [ - 1, 1 ] ) on( d + s * ( b / 2 - 0.03 ), y + 0.78, deep / 2, 0.05, 0.05, deep, rail ); for ( let k = 0, n = Math.round( b / 0.16 ); k <= n; k ++ ) on( d - b / 2 + 0.03 + k * ( b - 0.06 ) / n, y + 0.3, deep - 0.04, 0.025, 0.94, 0.025, rail ); if ( lot < 0.35 ) on( d + b * 0.25, y + 0.12, deep - 0.3, 0.5, 0.6, 0.4, '#4c6a35', 'leaf' ); }
					else if ( lot < 0.05 && w.kind !== 'office' ) { on( d, y + 0.2, 0.24, 0.62, 0.42, 0.5, '#c9cac6' ); } else if ( lot > 0.94 && w.kind === 'home' ) { on( d, y + 0.08, 0.28, ww * 0.9, 0.2, 0.24, '#6d4a34' ); on( d, y + 0.26, 0.3, ww * 0.8, 0.34, 0.3, [ '#5d7a3a', '#8a4660' ][ rnd() * 2 | 0 ], 'leaf' ); }

				}
				if ( floors ) on( L / 2, w.y1 + 0.02 + ( w.shop ? 0.2 : 0 ), 0.05, L, 0.14, 0.14, light );

			}
			if ( ! w.shop && w.street && w.y1 < 0.1 && L > 5 && rnd() < 0.25 ) paste( w, u, L, rnd, quads );

		}
		for ( const [ x, z, u, w, main ] of src?.roads || [] ) {

			const rnd = hash( x, z ), turn = Math.atan2( u[ 0 ], u[ 1 ] ), side = ( o, d = 0 ) => [ x - u[ 1 ] * o + u[ 0 ] * d, z + u[ 0 ] * o + u[ 1 ] * d ], half = w / 2 - 0.8; let p;
			for ( let t = 0; t < 2; t ++ ) if ( rnd() < 0.4 ) { p = side( ( rnd() * 2 - 1 ) * ( half - 0.8 ), rnd() * 5 ); put( 'patch', p[ 0 ], 0.006, p[ 1 ], 0.9 + rnd() * 1.6, 1, 1.4 + rnd() * 4.5, turn, rnd() < 0.7 ? '#1d1e20' : '#75736e' ); }
			if ( rnd() < 0.75 ) { let o = ( rnd() * 2 - 1 ) * half; for ( let k = 0; k < 4; k ++ ) { p = side( o, k * 1.9 - 3 ); put( 'patch', p[ 0 ], 0.007, p[ 1 ], 0.08 + rnd() * 0.08, 1, 2.1, turn + ( rnd() - 0.5 ) * 0.35, '#0e0f10' ); o += ( rnd() - 0.5 ) * 0.4; } } // tar in the cracks
			if ( main && rnd() < 0.2 ) { p = side( ( rnd() < 0.5 ? - 1 : 1 ) * half * 0.5 ); put( 'cover', p[ 0 ], 0.012, p[ 1 ], 0.74, 1, 0.74, 0, '#3d3b38' ); put( 'cover', p[ 0 ], 0.016, p[ 1 ], 0.6, 1, 0.6, 0, '#54514c' ); }
			if ( few ) continue; const n = rnd() < 0.8 ? 1 + ( rnd() * 5 | 0 ) : 0; for ( let k = 0; k < n; k ++ ) { p = side( ( rnd() < 0.5 ? - 1 : 1 ) * ( w / 2 - 0.25 + rnd() * rnd() * 3 ), rnd() * 8 - 4 ); put( 'stone', p[ 0 ], 0.012 + rnd() * 0.02, p[ 1 ], 0.05 + rnd() * 0.1, 0.006 + rnd() * 0.02, 0.04 + rnd() * 0.08, rnd() * 6, [ '#d8d4c8', '#b9b29f', '#9c3b30', '#e6e6e2', '#6b5a3c', '#4a5a38' ][ rnd() * 6 | 0 ] ); }

		}
		const G = new THREE.Group(); G.name = 'detail_' + k; for ( const [ kind, l ] of Object.entries( lists ) ) { if ( ! l.length ) continue; const [ geo, mat, shadow ] = KIND[ kind ], n = l.length / 2, m = new THREE.InstancedMesh( geo, mat, n ), c = new Float32Array( n * 3 ); for ( let i = 0; i < n; i ++ ) { m.instanceMatrix.array.set( l[ i * 2 ], i * 16 ); c.set( l[ i * 2 + 1 ], i * 3 ); } m.instanceColor = new THREE.InstancedBufferAttribute( c, 3 ); m.name = 'detail_' + kind; m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); m.raycast = () => {}; G.add( m ); }
		if ( quads.length ) { const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( quads.flatMap( ( q ) => q.p ), 3 ) ); g.setAttribute( 'normal', new THREE.Float32BufferAttribute( quads.flatMap( ( q ) => q.n ), 3 ) ); g.setAttribute( 'uv', new THREE.Float32BufferAttribute( quads.flatMap( ( q ) => q.u ), 2 ) ); const m = new THREE.Mesh( g, paper ); m.name = 'detail_posters'; m.receiveShadow = true; m.raycast = () => {}; G.add( m ); }
		G.traverse( ( o ) => { o.userData.runtime = o.userData.helper = true; o.userData.solid = false; } ); return G;

	}
	const drop = ( k ) => { const G = cells.get( k ).G; G.removeFromParent(); for ( const m of G.children ) { if ( m.isInstancedMesh ) m.dispose(); else m.geometry.dispose(); } cells.delete( k ); };
	let was = '';
	/** Builds the nearest missing squares, two at most, and takes away what is far. */
	function update( x, z, level = 'high' ) {

		if ( ( level === 'low' ) !== ( was === 'low' ) ) { for ( const k of [ ...cells.keys() ] ) drop( k ); } was = level; const reach = level === 'low' ? 70 : REACH, far = level === 'low' ? 110 : DROP, want = [], mid = ( i ) => ( i + 0.5 ) * CELL, n = Math.ceil( reach / CELL ), I = Math.floor( x / CELL ), J = Math.floor( z / CELL );
		for ( let i = I - n; i <= I + n; i ++ ) for ( let j = J - n; j <= J + n; j ++ ) { const k = i + ',' + j, d = Math.hypot( mid( i ) - x, mid( j ) - z ); if ( d < reach && ! cells.has( k ) && byCell.has( k ) ) want.push( [ d, k, i, j ] ); }
		want.sort( ( a, b ) => a[ 0 ] - b[ 0 ] ); const t0 = performance.now(); for ( const [ , k, i, j ] of want ) { const G = fill( k, level ); group.add( G ); cells.set( k, { G, x: mid( i ), z: mid( j ) } ); if ( performance.now() - t0 > 5 ) break; }
		for ( const [ k, c ] of cells ) if ( Math.hypot( c.x - x, c.z - z ) > far ) drop( k ); return want.length;

	}
	function remove() { for ( const k of [ ...cells.keys() ] ) drop( k ); group.removeFromParent(); for ( const g of [ boxG, leaf, wedge, disc, flat ] ) g.dispose(); paper.map.dispose(); for ( const m of [ solid, cloth, green, tar, iron, paper ] ) m.dispose(); }
	return { group, update, remove, get size() { return cells.size; } };

}
/** A row of posters on a plain wall. */
function paste( w, u, L, rnd, quads ) { const n = 2 + ( rnd() * 4 | 0 ), W = 0.62, H = 0.9, d0 = 1 + rnd() * Math.max( 0, L - n * W - 2 ); for ( let i = 0; i < n && d0 + ( i + 1 ) * W < L - 0.4; i ++ ) { if ( rnd() < 0.12 ) continue; const k = rnd() * 8 | 0, y = 1.05 + rnd() * 0.05, d = d0 + i * ( W + 0.03 ), pt = ( e, h ) => [ w.p[ 0 ] + u[ 0 ] * e + w.n[ 0 ] * 0.02, h, w.p[ 1 ] + u[ 1 ] * e + w.n[ 1 ] * 0.02 ], a = pt( d, y ), b = pt( d, y + H ), c = pt( d + W, y + H ), e = pt( d + W, y ), x0 = ( k % 4 ) / 4, y0 = k < 4 ? 0.5 : 0; quads.push( { p: [ ...a, ...b, ...c, ...a, ...c, ...e ], n: Array( 6 ).fill( [ w.n[ 0 ], 0, w.n[ 1 ] ] ).flat(), u: [ x0 + 0.25, y0, x0 + 0.25, y0 + 0.5, x0, y0 + 0.5, x0 + 0.25, y0, x0, y0 + 0.5, x0, y0 ] } ); } }
/** Eight made-up posters: shapes and invented words, no real names. */
function posters( THREE ) {

	const c = document.createElement( 'canvas' ), g = c.getContext( '2d' ), rnd = hash( 5, 9 ), W = 128, H = 192; c.width = 512; c.height = 384; const T = [ [ '#e8dfc9', '#b7322c', 'NIGHT', 'MARKET' ], [ '#1f2a44', '#f0b23a', 'LOUD', 'SUNDAYS' ], [ '#d9502e', '#fff3dc', 'OPEN', 'STUDIO' ], [ '#f3f0e8', '#23272a', 'LOST', 'CAT' ], [ '#2f6b5d', '#f3e3b5', 'SLOW', 'JAZZ' ], [ '#f1c6cf', '#8a2350', 'DANCE', 'CLASS' ], [ '#22252a', '#7fd1d8', 'THE LATE', 'TRAIN' ], [ '#ead9a6', '#30557d', 'STREET', 'FAIR' ] ];
	T.forEach( ( [ paper, ink, a, b ], i ) => { const x = ( i % 4 ) * W, y = i < 4 ? 0 : H; g.save(); g.beginPath(); g.rect( x, y, W, H ); g.clip(); g.fillStyle = paper; g.fillRect( x, y, W, H ); g.fillStyle = ink; if ( i % 3 === 0 ) { g.beginPath(); g.arc( x + W / 2, y + 76, 42, 0, 7 ); g.fill(); g.fillStyle = paper; g.beginPath(); g.arc( x + W / 2 + 16, y + 66, 30, 0, 7 ); g.fill(); } else if ( i % 3 === 1 ) for ( let k = 0; k < 7; k ++ ) { g.save(); g.translate( x + W / 2, y + 78 ); g.rotate( k * 0.9 ); g.fillRect( - 4, 8, 8, 44 ); g.restore(); } else for ( let k = 0; k < 6; k ++ ) g.fillRect( x + 16 + k * 17, y + 118 - 20 - rnd() * 70, 11, 90 ); g.fillStyle = paper; g.fillRect( x, y + 124, W, 68 ); g.fillStyle = ink; g.textAlign = 'center'; g.font = '900 25px Arial, sans-serif'; g.fillText( a, x + W / 2, y + 148, W - 12 ); g.fillText( b, x + W / 2, y + 173, W - 12 ); for ( let k = 0; k < 60; k ++ ) { g.fillStyle = `rgba(90,80,65,${ rnd() * 0.16 })`; g.fillRect( x + rnd() * W, y + rnd() * H, 2 + rnd() * 14, 1 + rnd() * 3 ); } g.fillStyle = 'rgba(70,62,50,.5)'; g.beginPath(); g.moveTo( x + W, y ); g.lineTo( x + W - 8 - rnd() * 16, y ); g.lineTo( x + W, y + 8 + rnd() * 18 ); g.fill(); g.restore(); } );
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;

}
