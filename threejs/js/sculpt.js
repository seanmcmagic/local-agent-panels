// game.sculpt: models made of numbers. A body is a table of cross-sections (rings) with a smooth skin over them, a limb
// is a path with a radius at each point, a coat is a wider table that is open at the front, hair is many ribbons.
// Self-contained (no imports): the panel and exported games both load it.
//
//   makeSculpt( THREE, scene, { adultOnly() } ) -> { person, skin, tube, toon, ink, tables }
//
// Units are metres, y is up, the front is +z.
// A ring is [ y, halfWidth, front, back, power = 2.2, x = 0 ]: front and back are z values, power 2 is an ellipse and
// 4 is nearly a box. A path point is [ x, y, z, radiusAcross, radiusDeep = radiusAcross ].

export const TABLES = {
	torso: [ [ 0.835, 0.10, 0.060, - 0.080, 2.4 ], [ 0.90, 0.158, 0.080, - 0.112, 2.3 ], [ 0.95, 0.166, 0.084, - 0.116 ], [ 1.00, 0.148, 0.083, - 0.095 ], [ 1.08, 0.116, 0.077, - 0.074 ],
		[ 1.15, 0.117, 0.084, - 0.075 ], [ 1.22, 0.131, 0.112, - 0.085 ], [ 1.265, 0.139, 0.124, - 0.091 ], [ 1.32, 0.146, 0.100, - 0.092 ], [ 1.37, 0.143, 0.064, - 0.080, 2.4 ],
		[ 1.405, 0.100, 0.040, - 0.064 ], [ 1.43, 0.052, 0.038, - 0.054, 2 ], [ 1.47, 0.043, 0.036, - 0.049, 2 ], [ 1.51, 0.043, 0.034, - 0.049, 2 ] ],
	skull: [ [ 1.478, 0.013, 0.080, 0.046, 2 ], [ 1.486, 0.027, 0.087, 0.018, 2.1 ], [ 1.503, 0.045, 0.091, - 0.026, 2.2 ], [ 1.53, 0.060, 0.093, - 0.062, 2.3 ], [ 1.56, 0.070, 0.094, - 0.082, 2.3 ],
		[ 1.60, 0.076, 0.094, - 0.094, 2.2 ], [ 1.64, 0.075, 0.088, - 0.096, 2.1 ], [ 1.675, 0.060, 0.066, - 0.080, 2 ], [ 1.695, 0.036, 0.036, - 0.050, 2 ], [ 1.703, 0.012, 0.006, - 0.018, 2 ] ],
	arm: [ [ 0.138, 1.366, - 0.012, 0.044, 0.046 ], [ 0.180, 1.330, - 0.013, 0.044, 0.046 ], [ 0.240, 1.249, - 0.014, 0.036, 0.039 ], [ 0.313, 1.145, - 0.015, 0.031, 0.034 ], [ 0.350, 1.092, - 0.013, 0.032, 0.036 ], [ 0.410, 1.006, - 0.010, 0.025, 0.028 ], [ 0.451, 0.948, - 0.008, 0.019, 0.024 ], [ 0.462, 0.932, - 0.007, 0.018, 0.024 ] ],
	leg: [ [ 0.084, 0.915, - 0.008, 0.080, 0.092 ], [ 0.091, 0.80, - 0.002, 0.077, 0.085 ], [ 0.094, 0.64, 0.004, 0.060, 0.066 ], [ 0.094, 0.50, 0.008, 0.046, 0.051 ], [ 0.095, 0.40, - 0.006, 0.047, 0.053 ], [ 0.095, 0.33, - 0.012, 0.045, 0.051 ], [ 0.095, 0.20, - 0.012, 0.033, 0.037 ], [ 0.095, 0.10, - 0.012, 0.030, 0.035 ], [ 0.095, 0.05, - 0.010, 0.030, 0.038 ] ],
	coat: [ [ 0.36, 0.265, 0.185, - 0.275, 2.3 ], [ 0.60, 0.232, 0.160, - 0.215, 2.3 ], [ 0.85, 0.200, 0.135, - 0.158, 2.3 ], [ 1.00, 0.176, 0.122, - 0.125, 2.3 ], [ 1.10, 0.160, 0.120, - 0.110, 2.3 ], [ 1.22, 0.166, 0.142, - 0.114, 2.3 ], [ 1.30, 0.176, 0.138, - 0.118, 2.4 ], [ 1.355, 0.176, 0.098, - 0.112, 2.6 ], [ 1.40, 0.130, 0.066, - 0.092, 2.4 ], [ 1.425, 0.085, 0.056, - 0.080, 2.1 ] ],
};

const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) ), lerp = ( a, b, t ) => a + ( b - a ) * t;
const smooth = ( a, b, v ) => { const t = clamp( ( v - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); };
const rad = ( d ) => d * Math.PI / 180;

/** A smooth curve through (x, y) points that never overshoots them (monotone cubic): no bulges between two rings. */
function through( X, Y ) {

	const n = X.length, d = [], m = [];
	for ( let i = 0; i < n - 1; i ++ ) d.push( ( Y[ i + 1 ] - Y[ i ] ) / ( X[ i + 1 ] - X[ i ] || 1e-9 ) );
	for ( let i = 0; i < n; i ++ ) m.push( i === 0 ? d[ 0 ] : i === n - 1 ? d[ n - 2 ] : d[ i - 1 ] * d[ i ] <= 0 ? 0 : 2 * d[ i - 1 ] * d[ i ] / ( d[ i - 1 ] + d[ i ] ) );
	return ( x ) => {

		x = clamp( x, X[ 0 ], X[ n - 1 ] ); let i = 0; while ( i < n - 2 && x > X[ i + 1 ] ) i ++;
		const h = X[ i + 1 ] - X[ i ] || 1e-9, t = ( x - X[ i ] ) / h, t2 = t * t, t3 = t2 * t;
		return ( 2 * t3 - 3 * t2 + 1 ) * Y[ i ] + ( t3 - 2 * t2 + t ) * h * m[ i ] + ( 3 * t2 - 2 * t3 ) * Y[ i + 1 ] + ( t3 - t2 ) * h * m[ i + 1 ];

	};

}

/** A ring table as a function: at( angle, y, out ) -> point. Angle 0 is the front (+z), 90 degrees is +x. */
export function surface( rings, what = 'rings' ) {

	if ( ! Array.isArray( rings ) || rings.length < 2 || rings.some( ( r ) => ! Array.isArray( r ) || r.length < 4 || r.some( ( v ) => ! Number.isFinite( v ) ) ) ) throw new Error( `game.sculpt: ${ what } is a list of at least 2 rings [y, halfWidth, front, back, power], all numbers` );
	const R = [ ...rings ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), Y = R.map( ( r ) => r[ 0 ] );
	const bad = R.find( ( r ) => r[ 2 ] <= r[ 3 ] ); if ( bad ) throw new Error( `game.sculpt: ${ what }: the ring at y ${ bad[ 0 ] } has its front (${ bad[ 2 ] }) behind its back (${ bad[ 3 ] }); front is the larger z` );
	const f = [ 1, 2, 3, 4, 5 ].map( ( k ) => through( Y, R.map( ( r ) => r[ k ] ?? ( k === 4 ? 2.2 : 0 ) ) ) );
	const at = ( a, y, out = 0 ) => {

		const w = f[ 0 ]( y ) + out, front = f[ 1 ]( y ) + out, back = f[ 2 ]( y ) - out, p = 2 / f[ 3 ]( y ), mid = ( front + back ) / 2, half = ( front - back ) / 2, s = Math.sin( a ), c = Math.cos( a );
		return [ f[ 4 ]( y ) + w * Math.sign( s ) * Math.abs( s ) ** p, y, mid + half * Math.sign( c ) * Math.abs( c ) ** p ];

	};
	return { at, y0: Y[ 0 ], y1: Y.at( - 1 ), rings: R };

}

export function makeSculpt( THREE, scene, opts = {} ) {

	const adultOnly = () => opts.adultOnly?.() === true; // mature mode (js/mature.js): people are held to an adult look

	const V = ( a ) => new THREE.Vector3( ...a );

	// ---------------------------------------------------------------- settings: a wrong value says what it should be, a wrong name is reported and left out
	const people = new Map(), notes = [], show = ( v ) => typeof v === 'function' ? 'a function' : typeof v === 'number' ? String( v ) : JSON.stringify( v )?.slice( 0, 60 ) ?? String( v );
	const num = ( a, b ) => ( { say: `a number from ${ a } to ${ b }`, ok: ( v ) => Number.isFinite( v ) && v >= a && v <= b } ), whole = ( a, b ) => ( { say: `a whole number from ${ a } to ${ b }`, ok: ( v ) => Number.isInteger( v ) && v >= a && v <= b } );
	const one = ( ...l ) => ( { say: l.map( ( v ) => JSON.stringify( v ) ).join( ' or ' ), ok: ( v ) => l.includes( v ) } ), text = { say: 'a text', ok: ( v ) => typeof v === 'string' && v !== '' }, func = { say: 'a function', ok: ( v ) => typeof v === 'function' }, any = { say: 'anything', ok: () => true };
	const colour = { say: 'a colour such as "#aa3344" or "navy"', ok: ( v ) => v?.isColor || ( Number.isInteger( v ) && v >= 0 && v <= 0xffffff ) || ( typeof v === 'string' && ( /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test( v ) || /^(rgb|hsl)a?\([^()]+\)$/i.test( v ) || Object.hasOwn( THREE.Color.NAMES, v.toLowerCase() ) ) ) };
	const triple = { say: 'three numbers [ x, y, z ]', ok: ( v ) => v?.isVector3 || ( Array.isArray( v ) && v.length === 3 && v.every( Number.isFinite ) ) }, place = { say: '[ x, z ] or [ x, y, z ]', ok: ( v ) => triple.ok( v ) || ( Array.isArray( v ) && v.length === 2 && v.every( Number.isFinite ) ) };
	const gaps = { say: 'degrees from 0 to 170, or a list [ [ y, degrees ], [ y, degrees ], ... ]', ok: ( v ) => Array.isArray( v ) ? v.length > 1 && v.every( ( q ) => Array.isArray( q ) && q.length === 2 && Number.isFinite( q[ 0 ] ) && q[ 1 ] >= 0 && q[ 1 ] <= 170 ) : Number.isFinite( v ) && v >= 0 && v <= 170 };
	const set = ( spec ) => ( { say: 'settings in { }', spec } );
	const check = ( where, v, types ) => { const wrong = []; look( where, v, types, wrong ); if ( wrong.length ) throw new Error( wrong.join( '; also ' ) ); }; // every mistake at once, so one more try is enough
	const look = ( where, v, types, wrong ) => {

		if ( v === undefined || v === null ) return;
		for ( const t of [ types ].flat() ) {

			if ( t.ok?.( v ) ) return;
			if ( t.spec && typeof v === 'object' && ! Array.isArray( v ) && ! v.isColor ) {

				const at = where.endsWith( ': ' ) ? where : where + '.', odd = Object.keys( v ).filter( ( k ) => ! t.spec[ k ] );
				if ( odd.length ) { const m = `${ where.replace( /: $/, '' ) }: ${ odd.map( ( k ) => `"${ k }"` ).join( ', ' ) } is not a setting and does nothing. Settings here: ${ Object.keys( t.spec ).join( ', ' ) }`; notes.push( m ); console.warn( m ); }
				for ( const [ k, q ] of Object.entries( t.spec ) ) look( at + k, v[ k ], q, wrong );
				return;

			}

		}

		wrong.push( `${ where.replace( /: $/, '' ) } must be ${ [ types ].flat().map( ( t ) => t.say ).join( ', or ' ) }, not ${ show( v ) }` );

	};
	const inOrder = ( where, from, to ) => { if ( from >= to ) throw new Error( `${ where }: from (${ from }) must be smaller than to (${ to })` ); };
	const bit = num( 0, 1 ), swap = one( true, false ), off = one( false ), on = one( true, false ), out = num( - 0.05, 0.5 );
	const HELPER = {
		skin: set( { out: num( - 1e3, 1e3 ), from: num( - 1e4, 1e4 ), to: num( - 1e4, 1e4 ), around: whole( 3, 512 ), up: num( 2, 1000 ), shape: func, what: text } ),
		drape: set( { open: gaps, out: num( - 1e3, 1e3 ), from: num( - 1e4, 1e4 ), to: num( - 1e4, 1e4 ), around: whole( 3, 512 ), folds: num( 0, 100 ), foldCount: num( 0, 100 ), thick: num( 0.0001, 100 ), what: text } ),
		tube: set( { ref: triple, refAt: func, around: whole( 3, 512 ), out: num( - 1e3, 1e3 ), from: bit, to: bit, round: one( true, false, 'start' ), step: num( 0.0001, 1e3 ), what: text } ),
		toon: set( { finish: one( 'toon', 'real' ), vertexColors: swap, roughness: bit, metalness: bit } ),
	};
	const pace = set( { cycle: num( 0.2, 4 ), duty: num( 0.15, 0.9 ), lift: num( 0, 0.6 ), strike: num( 0, 60 ), push: num( 0, 85 ), lean: num( - 45, 60 ), swing: num( 0, 120 ), bend: num( 0, 140 ), twist: num( 0, 45 ), bob: num( 0, 0.15 ) } ), rows = { say: 'a list of rows', ok: Array.isArray };
	const worn = { on: any, name: text, from: num( 0, 2 ), to: num( 0, 2 ), out, color: colour, side: one( 'L', 'R' ), tip: colour, roughness: bit, metalness: bit, line: on, shadow: on };
	const PERSON = set( {
		name: text, height: num( 0.02, 200 ), at: place, rotY: num( - 1e6, 1e6 ), skin: colour, finish: one( 'toon', 'real' ), light: on, headScale: num( 0.8, 3 ),
		line: [ on, colour, set( { color: colour, width: num( 0, 0.05 ) } ) ],
		face: [ on, set( { eyes: [ colour, on ], brow: [ colour, on ], lip: [ colour, on ], blush: [ colour, on ], line: [ colour, on ], age: num( 18, 100 ), moustache: [ on, colour ], beard: [ on, colour ], eyeY: num( 1.53, 1.595 ), gap: num( 0.02, 0.046 ), size: num( 0.3, 2 ), tilt: num( - 30, 30 ), smile: num( - 2, 2 ), open: num( 0, 1.4 ), closed: one( 'calm', 'happy' ), mouth: num( 0, 1 ), browTilt: num( - 30, 30 ), browUp: num( - 1, 1 ), flush: num( 0, 3 ), draw: func } ) ],
		hair: [ on, colour, set( { color: colour, tip: colour, length: num( 0.1, 1.66 ), bangs: [ off, num( 1.48, 1.66 ) ], bangCount: whole( 0, 60 ), volume: num( 0, 0.035 ), locks: whole( 0, 80 ), side: num( 0.1, 1.66 ), part: num( - 0.06, 0.06 ) } ) ],
		wear: rows, apron: [ on, colour, set( { color: colour, length: num( 0.1, 0.95 ), top: num( 1.06, 1.42 ) } ) ], shoes: [ on, colour, set( { color: colour, sole: colour, trim: colour, high: [ off, num( 0, 0.8 ) ] } ) ], gloves: [ on, colour ],
		coat: [ on, set( { color: colour, trim: colour, length: num( 0.05, 1.3 ), open: gaps, closed: on, folds: num( 0, 0.06 ), rings: rows, collar: on, sleeves: [ on, set( { to: num( 0.1, 1 ), out: num( 0, 0.12 ), cuff: on } ) ] } ) ],
		tables: set( { torso: any, skull: any, arm: any, leg: any, coat: any } ), gait: set( { walk: pace, run: pace } ),
	} );

	// ---------------------------------------------------------------- shapes
	const build = ( pos, idx, extra = {} ) => {

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		if ( extra.uv ) g.setAttribute( 'uv', new THREE.Float32BufferAttribute( extra.uv, 2 ) );
		if ( extra.t ) g.userData.t = extra.t; // 0..1 along the part, for colours
		g.setIndex( idx ); g.computeVertexNormals();
		return g;

	};

	/** Closed skin from a grid of rings (each the same number of points); both ends closed with a point. */
	const closed = ( grid, t ) => {

		const n = grid[ 0 ].length, pos = grid.flat( 2 ), T = grid.flatMap( ( r, i ) => r.map( () => t ? t[ i ] : i / ( grid.length - 1 ) ) ), idx = [];
		for ( let j = 0; j < grid.length - 1; j ++ ) for ( let i = 0; i < n; i ++ ) { const a = j * n + i, b = j * n + ( i + 1 ) % n; idx.push( a, b, a + n, b, b + n, a + n ); }
		for ( const end of [ 0, grid.length - 1 ] ) {

			const r = grid[ end ], c = [ 0, 1, 2 ].map( ( k ) => r.reduce( ( s, p ) => s + p[ k ], 0 ) / n ), at = pos.length / 3; pos.push( ...c ); T.push( T[ end * n ] );
			for ( let i = 0; i < n; i ++ ) { const a = end * n + i, b = end * n + ( i + 1 ) % n; end ? idx.push( a, b, at ) : idx.push( b, a, at ); }

		}

		return build( pos, idx, { t: T } );

	};

	/** A sheet of cloth from an open grid, with a real thickness and closed edges. inward( p ) -> the direction the lining lies. */
	const cloth = ( grid, thick, t ) => {

		const h = grid.length, w = grid[ 0 ].length, flat = grid.flat( 2 ), face = [];
		for ( let j = 0; j < h - 1; j ++ ) for ( let i = 0; i < w - 1; i ++ ) { const a = j * w + i; face.push( a, a + 1, a + w, a + 1, a + w + 1, a + w ); }
		const g = build( flat, face ), N = g.attributes.normal.array, m = flat.length / 3, pos = [ ...flat ], idx = [ ...face ];
		for ( let i = 0; i < m; i ++ ) for ( let k = 0; k < 3; k ++ ) pos.push( flat[ i * 3 + k ] - N[ i * 3 + k ] * thick );
		for ( let i = 0; i < face.length; i += 3 ) idx.push( face[ i ] + m, face[ i + 2 ] + m, face[ i + 1 ] + m );
		const edge = ( a, b ) => idx.push( b, a, a + m, b, a + m, b + m );
		for ( let i = 0; i < w - 1; i ++ ) { edge( i, i + 1 ); edge( ( h - 1 ) * w + i + 1, ( h - 1 ) * w + i ); }
		for ( let j = 0; j < h - 1; j ++ ) { edge( ( j + 1 ) * w, j * w ); edge( j * w + w - 1, ( j + 1 ) * w + w - 1 ); }
		const T = grid.flatMap( ( r, j ) => r.map( () => t ? t[ j ] : j / ( h - 1 ) ) );
		return build( pos, idx, { t: [ ...T, ...T ] } );

	};

	/** A smooth body over a ring table. o: { out, from, to, around: 40, up: rings between, shape( point, angle, y ) }. */
	const skin = ( rings, o = {} ) => {

		check( 'game.sculpt.skin: ', o, HELPER.skin ); if ( o.from != null && o.to != null ) inOrder( 'game.sculpt.skin', o.from, o.to );
		const s = surface( rings, o.what ), y0 = Math.max( s.y0, o.from ?? s.y0 ), y1 = Math.min( s.y1, o.to ?? s.y1 );
		if ( y1 <= y0 ) throw new Error( `game.sculpt: nothing between y ${ o.from } and ${ o.to }; the rings run from ${ s.y0 } to ${ s.y1 }` );
		const n = o.around ?? 40, m = Math.max( 2, Math.round( o.up ?? clamp( ( y1 - y0 ) / 0.012, 4, 70 ) ) ), grid = [];
		for ( let j = 0; j <= m; j ++ ) { const y = lerp( y0, y1, j / m ), r = []; for ( let i = 0; i < n; i ++ ) { const a = i / n * Math.PI * 2, p = s.at( a, y, o.out ?? 0 ); r.push( o.shape ? o.shape( p, a, y ) : p ); } grid.push( r ); }
		if ( o.shape && grid.some( ( r ) => r.some( ( p ) => ! triple.ok( p ) ) ) ) throw new Error( 'game.sculpt.skin: shape( point, angle, y ) must return the point as three numbers [ x, y, z ]' );
		return closed( grid );

	};

	/** Cloth over a ring table, open at the front. open: half the gap in degrees, a number or [ [ y, degrees ], ... ]. */
	const drape = ( rings, o = {} ) => {

		check( 'game.sculpt.drape: ', o, HELPER.drape );
		const s = surface( rings, o.what ), y0 = Math.max( s.y0, o.from ?? s.y0 ), y1 = Math.min( s.y1, o.to ?? s.y1 ), n = o.around ?? 48, m = Math.round( clamp( ( y1 - y0 ) / 0.02, 4, 60 ) ), grid = []; if ( y1 <= y0 ) throw new Error( `game.sculpt.drape: nothing between from ${ y0 } and to ${ y1 }; the rings run from ${ s.y0 } to ${ s.y1 }` );
		const gap = Array.isArray( o.open ) ? ( ( q ) => through( q.map( ( v ) => v[ 0 ] ), q.map( ( v ) => v[ 1 ] ) ) )( [ ...o.open ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ) ) : () => o.open ?? 20;
		for ( let j = 0; j <= m; j ++ ) {

			const y = lerp( y0, y1, j / m ), g = rad( gap( y ) ), r = [], fold = ( o.folds ?? 0 ) * smooth( y1 - ( y1 - y0 ) * 0.35, y0, y );
			for ( let i = 0; i <= n; i ++ ) { const a = lerp( g, Math.PI * 2 - g, i / n ); r.push( s.at( a, y, ( o.out ?? 0 ) + fold * Math.sin( a * ( o.foldCount ?? 9 ) ) ) ); }
			grid.push( r );

		}

		return cloth( grid, o.thick ?? 0.006 );

	};

	/** A limb, cable, horn, finger or lock of hair along a path. o: { ref: [0,0,1], refAt( point ), around: 16, out, from, to (0..1 along it), round: true }. */
	const tube = ( path, o = {} ) => {

		check( 'game.sculpt.tube: ', o, HELPER.tube ); inOrder( 'game.sculpt.tube', o.from ?? 0, o.to ?? 1 );
		if ( ! Array.isArray( path ) || path.length < 2 || path.some( ( p ) => ! Array.isArray( p ) || p.length < 4 || p.some( ( v ) => ! Number.isFinite( v ) ) ) ) throw new Error( ( o.what ? `game.sculpt: ${ o.what }` : 'game.sculpt: a path' ) + ' is a list of at least 2 points [x, y, z, radius, radiusDeep], all numbers' );
		const P = path.map( ( p ) => V( p.slice( 0, 3 ) ) ), L = [ 0 ]; for ( let i = 1; i < P.length; i ++ ) L.push( L[ i - 1 ] + Math.max( 1e-5, P[ i ].distanceTo( P[ i - 1 ] ) ) );
		const len = L.at( - 1 ), f = [ 0, 1, 2 ].map( ( k ) => through( L, path.map( ( p ) => p[ k ] ) ) ), ra = through( L, path.map( ( p ) => p[ 3 ] ) ), rd = through( L, path.map( ( p ) => p[ 4 ] ?? p[ 3 ] ) );
		const a0 = ( o.from ?? 0 ) * len, a1 = ( o.to ?? 1 ) * len, n = o.around ?? 16, m = Math.round( clamp( ( a1 - a0 ) / ( o.step ?? 0.018 ), 3, 60 ) ), grid = [], T = [], out = o.out ?? 0;
		const at = ( s ) => new THREE.Vector3( f[ 0 ]( s ), f[ 1 ]( s ), f[ 2 ]( s ) );
		const ring = ( c, dir, a, d, t ) => {

			const ref = o.refAt ? V( o.refAt( c.toArray() ) ) : V( o.ref ?? [ 0, 0, 1 ] ), deep = ref.addScaledVector( dir, - ref.dot( dir ) ); if ( deep.lengthSq() < 1e-8 ) deep.set( dir.y, dir.z, dir.x ).cross( dir ); deep.normalize();
			const across = new THREE.Vector3().crossVectors( dir, deep ), r = [];
			for ( let i = 0; i < n; i ++ ) { const q = i / n * Math.PI * 2; r.push( c.clone().addScaledVector( across, Math.sin( q ) * a ).addScaledVector( deep, Math.cos( q ) * d ).toArray() ); }
			grid.push( r ); T.push( t );

		};
		const dirAt = ( s ) => at( Math.min( len, s + 0.004 ) ).sub( at( Math.max( 0, s - 0.004 ) ) ).normalize();
		const cap = ( s, sign ) => { if ( o.round === false || ( o.round === 'start' && sign > 0 ) ) return; const c = at( s ), d = dirAt( s ), a = ra( s ) + out, e = rd( s ) + out, h = Math.min( a, e ); for ( const q of sign < 0 ? [ 80, 55, 28 ] : [ 28, 55, 80 ] ) ring( c.clone().addScaledVector( d, sign * h * Math.sin( rad( q ) ) ), d, a * Math.cos( rad( q ) ), e * Math.cos( rad( q ) ), sign < 0 ? 0 : 1 ); };
		cap( a0, - 1 );
		for ( let j = 0; j <= m; j ++ ) { const s = lerp( a0, a1, j / m ); ring( at( s ), dirAt( s ), ra( s ) + out, rd( s ) + out, j / m ); }
		cap( a1, 1 );
		return closed( grid, T );

	};

	// ---------------------------------------------------------------- looks
	let steps = null;
	const ramp = () => steps ??= Object.assign( new THREE.DataTexture( new Uint8Array( [ 135, 135, 238, 255 ] ), 4, 1, THREE.RedFormat ), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, needsUpdate: true } );
	/** A drawn colour stays that colour: light above 1.3 times the paint is squeezed, never past 1.6 times, so a strong lamp close by cannot burn a face to white; and a shaded side keeps a fifth of it, because this kind of material gets nothing from the sky picture. */
	const paint = ( s ) => { s.fragmentShader = s.fragmentShader.replace( '#include <opaque_fragment>', `{ vec3 k = outgoingLight / max( diffuseColor.rgb, vec3( 0.02 ) ); float m = max( k.r, max( k.g, k.b ) ); if ( m > 1.3 ) outgoingLight *= ( 1.3 + 0.3 * ( 1.0 - 1.3 / m ) ) / m; outgoingLight = max( outgoingLight, diffuseColor.rgb * 0.2 ); }\n#include <opaque_fragment>` ); };
	/** Flat drawn shading (two tones). finish: 'toon' (default) or 'real'. */
	const toon = ( color, o = {} ) => check( 'game.sculpt.toon: the colour', color, colour ) ?? check( 'game.sculpt.toon: ', o, HELPER.toon ) ?? o.finish === 'real'
		? new THREE.MeshStandardMaterial( { color: o.vertexColors ? '#ffffff' : color, vertexColors: !! o.vertexColors, roughness: o.roughness ?? 0.75, metalness: o.metalness ?? 0 } )
		: Object.assign( new THREE.MeshToonMaterial( { color: o.vertexColors ? '#ffffff' : color, vertexColors: !! o.vertexColors, gradientMap: ramp() } ), { onBeforeCompile: paint, customProgramCacheKey: () => 'sculpt-toon' } );
	/** A drawn line around a mesh: a slightly larger copy that shows only its far side. Width in metres at 3 m away. */
	const inkMat = ( color = '#1a1420', width = 0.0022 ) => {

		const m = new THREE.MeshBasicMaterial( { color, side: THREE.BackSide } );
		m.onBeforeCompile = ( s ) => { s.vertexShader = s.vertexShader.replace( '#include <begin_vertex>', `#include <begin_vertex>\n\ttransformed += normalize( normal ) * clamp( distance( cameraPosition, ( modelMatrix * vec4( position, 1.0 ) ).xyz ) / 3.0, 0.35, 3.0 ) * ${ width.toFixed( 5 ) };` ); };
		m.customProgramCacheKey = () => 'sculpt-ink-' + width;
		return m;

	};
	const ink = ( mesh, color, width ) => {

		if ( ! mesh?.isMesh ) throw new Error( 'game.sculpt.ink: the first value must be a mesh (a Group has no surface of its own: call it for each mesh inside)' );
		check( 'game.sculpt.ink: the colour', color, colour ); check( 'game.sculpt.ink: the width', width, num( 0, 10 ) ); color ??= undefined; width ??= undefined;
		const m = mesh.isSkinnedMesh ? new THREE.SkinnedMesh( mesh.geometry, inkMat( color, width ) ) : new THREE.Mesh( mesh.geometry, inkMat( color, width ) );
		m.name = ( mesh.name || 'part' ) + '_line'; m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.raycast = () => {};
		if ( mesh.isSkinnedMesh ) { m.bind( mesh.skeleton, mesh.bindMatrix ); mesh.parent.add( m ); } else mesh.add( m );
		return m;

	};

	// ---------------------------------------------------------------- a person
	const BONES = { // name: [ parent, x, y, z, end of the bone ]. L is the person's left, +x.
		Hips: [ null, 0, 0.95, 0, [ 0, 1.05, 0 ] ], Spine: [ 'Hips', 0, 1.05, 0, [ 0, 1.19, 0 ] ], Chest: [ 'Spine', 0, 1.19, - 0.005, [ 0, 1.40, - 0.01 ] ], Neck: [ 'Chest', 0, 1.42, - 0.01, [ 0, 1.49, 0 ] ], Head: [ 'Neck', 0, 1.49, 0, [ 0, 1.70, 0 ] ],
		HairA: [ 'Head', 0, 1.50, - 0.09, [ 0, 1.25, - 0.13 ] ], HairB: [ 'HairA', 0, 1.25, - 0.13, [ 0, 0.95, - 0.14 ] ],
	};
	for ( const [ s, k ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) Object.assign( BONES, {
		[ 'Arm' + s ]: [ 'Chest', k * 0.155, 1.370, - 0.012, [ k * 0.313, 1.145, - 0.015 ] ], [ 'Fore' + s ]: [ 'Arm' + s, k * 0.313, 1.145, - 0.015, [ k * 0.451, 0.948, - 0.008 ] ], [ 'Hand' + s ]: [ 'Fore' + s, k * 0.451, 0.948, - 0.008, [ k * 0.54, 0.82, 0 ] ],
		[ 'Thigh' + s ]: [ 'Hips', k * 0.090, 0.915, 0, [ k * 0.094, 0.495, 0.008 ] ], [ 'Shin' + s ]: [ 'Thigh' + s, k * 0.094, 0.495, 0.008, [ k * 0.095, 0.085, - 0.012 ] ], [ 'Foot' + s ]: [ 'Shin' + s, k * 0.095, 0.085, - 0.012, [ k * 0.098, 0.03, 0.10 ] ], [ 'Toe' + s ]: [ 'Foot' + s, k * 0.098, 0.03, 0.10, [ k * 0.10, 0.02, 0.18 ] ],
		[ 'CoatF' + s ]: [ 'Hips', k * 0.12, 1.0, 0.08, [ k * 0.15, 0.4, 0.14 ] ], [ 'CoatB' + s ]: [ 'Hips', k * 0.10, 1.0, - 0.09, [ k * 0.13, 0.4, - 0.20 ] ],
	} );
	const nearest = ( p, b ) => { const a = BONES[ b ].slice( 1, 4 ), e = BONES[ b ][ 4 ], d = [ 0, 1, 2 ].map( ( k ) => e[ k ] - a[ k ] ), t = clamp( [ 0, 1, 2 ].reduce( ( s, k ) => s + ( p[ k ] - a[ k ] ) * d[ k ], 0 ) / d.reduce( ( s, v ) => s + v * v, 0 ), 0, 1 ); return Math.hypot( ...[ 0, 1, 2 ].map( ( k ) => p[ k ] - a[ k ] - d[ k ] * t ) ); };
	const byDistance = ( names ) => ( p ) => names.map( ( b ) => [ b, 1 / ( nearest( p, b ) ** 4 + 1e-9 ) ] );
	const mirror = ( path ) => path.map( ( [ x, ...r ] ) => [ - x, ...r ] );

	/** The face, drawn on a canvas in metres: x from the middle, y up. */
	const drawFace = ( f, S, W, H, Y0, hairs ) => {

		const c = document.createElement( 'canvas' ), k = 1024 / W; c.width = 1024; c.height = Math.round( H * k ); const g = c.getContext( '2d' );
		g.setTransform( k, 0, 0, - k, 512, c.height + Y0 * k ); g.lineCap = g.lineJoin = 'round';
		const { eyes = '#3f8fd0', brow = '#33202a', lip = '#b5525a', blush = '#f08a80', line = '#241820', eyeY = 1.572, gap = 0.0345, size = 1.12, tilt = 4, smile = 0.25, open = 1, closed = 'calm', mouth = 0, browTilt = 0, browUp = 0, flush = 1 } = Object.fromEntries( Object.entries( f ).filter( ( [ , v ] ) => v != null && v !== true ).map( ( [ k, v ] ) => [ k, v !== false && [ 'eyes', 'brow', 'lip', 'blush', 'line' ].includes( k ) ? '#' + new THREE.Color( v ).getHexString() : v ] ) ); // a canvas knows fewer ways to write a colour than three.js
		const col = new THREE.Color( eyes ), tone = ( l ) => '#' + col.clone().offsetHSL( 0, 0, l ).getHexString();
		const old = clamp( ( ( f.age ?? 25 ) - 32 ) / 45, 0, 1 ), ew = 0.0165 * size * ( 1 - 0.12 * old ), ehFull = 0.0165 * size * ( 1 - 0.30 * old ), shut = open <= 0.06, eh = ehFull * ( shut ? 1 : Math.max( 0.28, open ) ), none = 'rgba(0,0,0,0)'; // eyes get smaller and lower-lidded with the years
		for ( const s of [ 1, - 1 ] ) {

			g.save(); g.translate( s * gap, eyeY ); g.scale( s, 1 ); g.rotate( rad( tilt ) ); // from here +x is the outer corner
			const eye = () => { g.beginPath(); g.moveTo( - ew, - eh * 0.15 ); g.bezierCurveTo( - ew * 0.75, eh * 0.75, ew * 0.45, eh * 1.05, ew * 1.05, eh * 0.2 ); g.bezierCurveTo( ew * 0.85, - eh * 0.75, - ew * 0.4, - eh * 0.95, - ew, - eh * 0.15 ); g.closePath(); };
			if ( eyes !== false && shut ) { const up = closed === 'happy' ? 1 : - 1; g.beginPath(); g.moveTo( - ew, 0 ); g.quadraticCurveTo( 0, up * ehFull * 0.75, ew * 1.05, 0 ); g.lineWidth = 0.0022; g.strokeStyle = line || none; g.stroke(); g.beginPath(); g.moveTo( ew * 1.05, 0 ); g.lineTo( ew * 1.35, up * - ehFull * 0.12 ); g.lineWidth = 0.0013; g.stroke(); } // shut eyes: one curved line of lashes (happy: arched up)
			if ( eyes !== false && ! shut ) {

			eye(); g.fillStyle = '#fbf7f5'; g.fill(); g.save(); g.clip();
			const iw = ew * 0.60, ih = eh * 0.84, ix = - ew * 0.02, iris = g.createLinearGradient( 0, ih, 0, - ih ); iris.addColorStop( 0, tone( - 0.24 ) ); iris.addColorStop( 0.5, tone( 0 ) ); iris.addColorStop( 1, tone( 0.2 ) );
			g.beginPath(); g.ellipse( ix, 0, iw, ih, 0, 0, 7 ); g.fillStyle = iris; g.fill(); g.lineWidth = 0.0011; g.strokeStyle = tone( - 0.32 ); g.stroke();
			g.beginPath(); g.ellipse( ix, 0, iw * 0.4, ih * 0.44, 0, 0, 7 ); g.fillStyle = '#140d18'; g.fill();
			g.beginPath(); g.rect( - ew * 1.2, eh * 0.42, ew * 2.6, eh ); g.fillStyle = 'rgba(40,25,50,0.28)'; g.fill(); // the lid's shadow
			g.beginPath(); g.ellipse( ix - s * iw * 0.36, ih * 0.38, iw * 0.27, ih * 0.22, 0, 0, 7 ); g.fillStyle = '#ffffff'; g.fill();
			g.beginPath(); g.ellipse( ix + s * iw * 0.35, - ih * 0.45, iw * 0.14, ih * 0.11, 0, 0, 7 ); g.fill();
			g.restore();
			g.beginPath(); g.moveTo( - ew * 1.03, - eh * 0.18 ); g.bezierCurveTo( - ew * 0.75, eh * 0.78, ew * 0.45, eh * 1.08, ew * 1.05, eh * 0.2 ); g.lineTo( ew * 1.4, eh * 0.34 ); g.bezierCurveTo( ew * 0.7, eh * 1.42, - ew * 0.7, eh * 1.12, - ew * 1.03, - eh * 0.18 ); g.fillStyle = line || none; g.fill(); // upper lashes
			g.beginPath(); g.moveTo( ew * 0.98, eh * 0.1 ); g.quadraticCurveTo( ew * 0.7, - eh * 0.68, ew * 0.05, - eh * 0.78 ); g.lineWidth = 0.0009; g.strokeStyle = line || none; g.stroke();
			g.beginPath(); g.moveTo( - ew * 0.6, eh * 1.12 ); g.quadraticCurveTo( ew * 0.2, eh * 1.5, ew * 1.0, eh * 0.85 ); g.lineWidth = 0.0007; g.globalAlpha = 0.6; g.stroke(); g.globalAlpha = 1; // fold of the lid

			}

			{ const bt = Math.tan( rad( browTilt ) ) * ew, by = browUp * ehFull * 0.55 + ( ehFull - eh ) * 0.35; g.beginPath(); g.moveTo( - ew * 0.95, ehFull * 1.72 + by + bt ); g.quadraticCurveTo( ew * 0.3, ehFull * 2.22 + by, ew * 1.35, ehFull * 1.55 + by - bt * 0.6 ); g.lineWidth = 0.0024 * ( 1 + 0.7 * old ); g.strokeStyle = brow || none; g.stroke(); } // browTilt: the inner end up (sad, pleading) or down (angry)
			g.restore();
			if ( blush === false ) continue;
			const b = g.createRadialGradient( s * 0.041, eyeY - 0.026, 0, s * 0.041, eyeY - 0.026, 0.016 ); b.addColorStop( 0, blush + Math.round( clamp( 0.4 * flush, 0, 1 ) * 255 ).toString( 16 ).padStart( 2, '0' ) ); b.addColorStop( 1, blush + '00' ); g.fillStyle = b; g.fillRect( s * 0.041 - 0.02, eyeY - 0.046, 0.04, 0.04 );

		}

		g.strokeStyle = '#9a4f48'; g.lineWidth = 0.0009; g.beginPath(); g.moveTo( - 0.0025, 1.5395 ); g.lineTo( 0.0015, 1.5385 ); g.stroke();
		if ( mouth > 0.04 ) { const mw = 0.0075 + 0.003 * Math.max( 0, smile ), mh = 0.0035 + 0.0085 * mouth, my = 1.5155; g.beginPath(); g.ellipse( 0, my, mw, mh, 0, 0, 7 ); g.fillStyle = '#4a1722'; g.fill(); g.save(); g.clip(); g.beginPath(); g.ellipse( 0, my - mh * 0.75, mw * 0.7, mh * 0.55, 0, 0, 7 ); g.fillStyle = '#d0606a'; g.fill(); g.beginPath(); g.rect( - mw, my + mh * 0.55, mw * 2, mh ); g.fillStyle = '#fbf7f5'; g.fill(); g.restore(); g.beginPath(); g.ellipse( 0, my, mw, mh, 0, 0, 7 ); g.lineWidth = 0.0012; g.strokeStyle = lip || none; g.stroke(); } // an open mouth: dark inside, tongue below, teeth above
		else { g.strokeStyle = lip || none; g.lineWidth = 0.0015; g.beginPath(); g.moveTo( - 0.0115, 1.5165 + smile * 0.006 ); g.quadraticCurveTo( 0, 1.5165 - smile * 0.012, 0.0115, 1.5165 + smile * 0.006 ); g.stroke(); }
		g.strokeStyle = lip ? lip + '88' : none; g.lineWidth = 0.001; g.beginPath(); g.moveTo( - 0.004, 1.5095 ); g.lineTo( 0.004, 1.5095 ); g.stroke();
		if ( old > 0 ) { // the lines of the years: nose to mouth, under the eyes, at their corners, across the forehead

			g.strokeStyle = '#7a4238'; const mark = ( a, w, pts ) => { g.globalAlpha = a * ( 0.35 + 0.65 * old ); g.lineWidth = w; for ( const s of [ 1, - 1 ] ) { g.beginPath(); g.moveTo( s * pts[ 0 ], pts[ 1 ] ); g.quadraticCurveTo( s * pts[ 2 ], pts[ 3 ], s * pts[ 4 ], pts[ 5 ] ); g.stroke(); } };
			mark( 0.75, 0.0011, [ 0.0105, 1.541, 0.0185, 1.532, 0.0195, 1.519 ] ); mark( 0.55, 0.0009, [ gap - ew * 0.7, eyeY - eh * 1.25, gap + ew * 0.1, eyeY - eh * 1.75, gap + ew * 0.9, eyeY - eh * 1.0 ] );
			for ( const d of [ 0.0025, - 0.0015, - 0.0055 ] ) mark( 0.5 * old, 0.0008, [ gap + ew * 1.45, eyeY + d * 0.6, gap + ew * 1.7, eyeY + d, gap + ew * 1.95, eyeY + d * 1.7 ] );
			for ( const y of [ 1.606, 1.6135 ] ) mark( 0.45 * old, 0.0008, [ 0, y, 0.012, y + 0.0012, 0.026, y - 0.001 ] ); g.globalAlpha = 1;

		}

		const fur = ( v ) => v === true ? hairs : '#' + new THREE.Color( v ).getHexString();
		if ( f.beard ) { // cheeks to chin, the mouth left free

			g.fillStyle = fur( f.beard ); g.beginPath(); g.moveTo( - 0.075, 1.556 ); g.quadraticCurveTo( - 0.052, 1.528, - 0.030, 1.5255 ); g.quadraticCurveTo( - 0.018, 1.527, - 0.0165, 1.5185 ); g.quadraticCurveTo( 0, 1.5065, 0.0165, 1.5185 ); g.quadraticCurveTo( 0.018, 1.527, 0.030, 1.5255 ); g.quadraticCurveTo( 0.052, 1.528, 0.075, 1.556 ); g.lineTo( 0.075, Y0 ); g.lineTo( - 0.075, Y0 ); g.closePath(); g.fill();

		}

		if ( f.moustache ) { const c = fur( f.moustache ); g.fillStyle = c; for ( const s of [ 1, - 1 ] ) { g.beginPath(); g.moveTo( 0, 1.5315 ); g.bezierCurveTo( s * 0.008, 1.5345, s * 0.017, 1.5295, s * 0.0225, 1.5155 ); g.bezierCurveTo( s * 0.016, 1.5205, s * 0.008, 1.5205, 0, 1.5215 ); g.closePath(); g.fill(); } }
		f.draw?.( g ); // anything else, in metres: a scar, face paint, freckles
		const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;

	};

	/**
	 * A whole grown person: body, face, hair and clothes from numbers, one skeleton, a walk that keeps its feet on the ground.
	 * Every table has a default, so give only what is different. See the guide "sculpt".
	 */
	const person = ( o = {} ) => {

		const me = 'game.sculpt.person: '; check( me, o, PERSON ); o = { ...o, wear: o.wear ?? [] };
		if ( adultOnly() ) { // an adult face and head size, whatever was asked

			const f = o.face === false ? false : { ...( o.face && o.face !== true ? o.face : {} ) }, head = Math.min( o.headScale ?? 1, 1 );
			const held = ( o.headScale ?? 1 ) > 1 || f && ( f.age < 25 || f.size > 1 );
			if ( f ) { f.age = Math.max( f.age ?? 35, 25 ); f.size = Math.min( f.size ?? 1, 1 ); }
			o = { ...o, headScale: head, face: f };
			if ( held ) { const m = me + 'mature mode keeps people adult: face.age 25 or more, face.size and headScale 1 or less. The values were changed to fit.'; notes.push( m ); console.warn( m ); }

		}
		o.wear.forEach( ( w, i ) => {

			const at = `${ me }wear[${ i }]`; if ( ! w || typeof w !== 'object' || Array.isArray( w ) ) throw new Error( `${ at } must be settings in { }, such as { on: 'torso', from: 1.02, to: 1.44, color: '#445566' }, not ${ show( w ) }` );
			if ( ! [ 'torso', 'legs', 'arms' ].includes( w.on ) ) throw new Error( `${ at }: wear needs on: 'torso', 'legs' or 'arms', not ${ show( w.on ) }` );
			check( at, w, set( w.on === 'torso' ? worn : { ...worn, from: bit, to: bit } ) ); if ( w.from != null && w.to != null ) inOrder( at, w.from, w.to );

		} );
		for ( const k of [ 'torso', 'skull', 'coat' ] ) if ( o.tables?.[ k ] ) surface( o.tables[ k ], 'tables.' + k );
		if ( o.coat?.rings ) surface( o.coat.rings, 'coat.rings' );
		const finish = o.finish ?? 'toon', S = { ...TABLES, ...( o.tables || {} ) }, group = new THREE.Group();
		let name = o.name; if ( ! name ) { let i = 1; while ( scene.getObjectByName( 'person_' + i ) ) i ++; name = 'person_' + i; }
		group.name = name; group.userData.sculpt = true;
		const bones = {}, rest = {}; for ( const [ n, [ parent, x, y, z ] ] of Object.entries( BONES ) ) { const b = new THREE.Bone(), p = parent ? BONES[ parent ].slice( 1, 4 ) : [ 0, 0, 0 ]; b.name = n; b.position.set( x - p[ 0 ], y - p[ 1 ], z - p[ 2 ] ); rest[ n ] = b.position.clone(); ( parent ? bones[ parent ] : group ).add( b ); bones[ n ] = b; }
		group.updateMatrixWorld( true );
		const list = Object.values( bones ), at = Object.fromEntries( list.map( ( b, i ) => [ b.name, i ] ) ), skeleton = new THREE.Skeleton( list ), parts = {};
		const add = ( part, geo, color, weigh, q = {} ) => {

			const P = geo.attributes.position, si = [], sw = [];
			for ( let i = 0; i < P.count; i ++ ) { const w = weigh( [ P.getX( i ), P.getY( i ), P.getZ( i ) ] ).filter( ( v ) => v[ 1 ] > 0 ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 4 ), sum = w.reduce( ( s, v ) => s + v[ 1 ], 0 ); for ( let k = 0; k < 4; k ++ ) { si.push( w[ k ] ? at[ w[ k ][ 0 ] ] : 0 ); sw.push( w[ k ] ? w[ k ][ 1 ] / sum : 0 ); } }
			geo.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( si, 4 ) ); geo.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( sw, 4 ) );
			if ( q.tip ) { const A = new THREE.Color( color ), B = new THREE.Color( q.tip ), c = new THREE.Color(), T = geo.userData.t, col = []; for ( let i = 0; i < P.count; i ++ ) { c.lerpColors( A, B, smooth( 0.45, 1, T?.[ i ] ?? 0 ) ); col.push( c.r, c.g, c.b ); } geo.setAttribute( 'color', new THREE.Float32BufferAttribute( col, 3 ) ); }
			const m = new THREE.SkinnedMesh( geo, q.material ?? toon( color, { finish, vertexColors: !! q.tip, roughness: q.roughness, metalness: q.metalness } ) );
			let n = `${ name }_${ part }`, i = 2; while ( parts[ n ] ) n = `${ name }_${ part }_${ i ++ }`; m.name = n; parts[ n ] = m; m.castShadow = q.shadow !== false; m.receiveShadow = q.shadow !== false; m.frustumCulled = false;
			group.add( m ); m.bind( skeleton, new THREE.Matrix4() );
			if ( finish !== 'real' && o.line !== false && q.line !== false ) ink( m, o.line === true ? undefined : colour.ok( o.line ) ? o.line : o.line?.color, o.line?.width );
			return m;

		};
		const sideOf = ( fn ) => { for ( const [ s, k ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) fn( s, k > 0 ? ( p ) => p : mirror ); }; for ( const k of [ 'arm', 'leg' ] ) tube( S[ k ], { what: 'tables.' + k } );
		const skinColor = o.skin ?? '#f0c4a8', trunk = byDistance( [ 'Hips', 'Spine', 'Chest', 'Neck' ] ), head = () => [ [ 'Head', 1 ] ];

		// body
		add( 'body', skin( S.torso, { what: 'tables.torso' } ), skinColor, trunk );
		const legW = ( s ) => byDistance( [ 'Thigh' + s, 'Shin' + s, 'Foot' + s ] ), armW = ( s ) => ( p ) => [ ...byDistance( [ 'Arm' + s, 'Fore' + s, 'Hand' + s ] )( p ), [ 'Chest', Math.abs( p[ 0 ] ) < 0.2 ? 1 / ( ( Math.abs( p[ 0 ] ) - 0.09 ) ** 4 + 1e-9 ) : 0 ] ];
		sideOf( ( s, m ) => {

			add( 'arm' + s, tube( m( S.arm ), { what: 'tables.arm' } ), skinColor, armW( s ) ); add( 'leg' + s, tube( m( S.leg ), { around: 22, what: 'tables.leg' } ), skinColor, legW( s ) );
			const g = o.gloves ? { c: o.gloves === true ? '#2a2630' : o.gloves, r: 0.0018 } : { c: skinColor, r: 0 }, w = byDistance( [ 'Hand' + s ] ), D = [ 0.55, - 0.835 ], at0 = [ 0.451, 0.948 ], q = ( a, z, r, r2, inward = 0 ) => [ at0[ 0 ] + D[ 0 ] * a - 0.835 * inward, at0[ 1 ] + D[ 1 ] * a - 0.55 * inward, z - 0.004, r + g.r, ( r2 ?? r ) + g.r ];
			add( 'hand' + s, tube( m( [ q( - 0.012, - 0.002, 0.016, 0.022 ), q( 0.03, 0, 0.015, 0.033 ), q( 0.075, 0, 0.0125, 0.036 ), q( 0.09, 0, 0.011, 0.033 ) ] ) ), g.c, w );
			for ( const [ i, z, l ] of [ [ 1, 0.027, 0.066 ], [ 2, 0.009, 0.074 ], [ 3, - 0.009, 0.068 ], [ 4, - 0.026, 0.054 ] ] ) add( `finger${ i }${ s }`, tube( m( [ q( 0.078, z, 0.0088 ), q( 0.088 + l * 0.4, z * 1.04, 0.0082, 0.0082, 0.004 ), q( 0.086 + l * 0.8, z, 0.0074, 0.0074, 0.016 ), q( 0.084 + l, z * 0.95, 0.0062, 0.0062, 0.026 ) ] ), { around: 10, step: 0.012 } ), g.c, w );
			add( 'thumb' + s, tube( m( [ q( 0.022, 0.022, 0.0125 ), q( 0.05, 0.043, 0.0105, 0.0105, 0.008 ), q( 0.078, 0.049, 0.0088, 0.0088, 0.014 ), q( 0.094, 0.048, 0.007, 0.007, 0.018 ) ] ), { around: 10, step: 0.012 } ), g.c, w );

		} );

		let reface = null;
		// head: the skull table plus a small nose; bigger than life for a drawn look
		const big = o.headScale ?? ( finish === 'real' ? 1 : 1.12 ), hs = ( p ) => [ p[ 0 ] * big, 1.482 + ( p[ 1 ] - 1.482 ) * big, p[ 2 ] * big ];
		const skull = surface( S.skull, 'tables.skull' ), nose = ( x, y ) => 0.0095 * Math.exp( - ( ( x / 0.0065 ) ** 2 ) ) * ( y > 1.5435 ? Math.exp( - ( ( ( y - 1.5435 ) / 0.017 ) ** 2 ) ) : Math.exp( - ( ( ( y - 1.5435 ) / 0.0055 ) ** 2 ) ) );
		const face = ( a, y, out = 0 ) => { const p = skull.at( a, y, out ); if ( Math.cos( a ) > 0 ) p[ 2 ] += nose( p[ 0 ], y ); return p; };
		add( 'head', skin( S.skull, { around: 96, up: 60, what: 'tables.skull', shape: ( p, a ) => { if ( Math.cos( a ) > 0 ) p[ 2 ] += nose( p[ 0 ], p[ 1 ] ); return hs( p ); } } ), skinColor, head ).receiveShadow = false;
		const normal = surface( TABLES.skull ), wider = ( y ) => skull.at( Math.PI / 2, y )[ 0 ] - normal.at( Math.PI / 2, y )[ 0 ]; // a wider head carries its ears further out
		for ( const k of [ 1, - 1 ] ) add( 'ear' + ( k > 0 ? 'L' : 'R' ), tube( [ [ k * 0.070, 1.545, - 0.004, 0.006, 0.008 ], [ k * 0.078, 1.562, - 0.010, 0.008, 0.014 ], [ k * 0.082, 1.585, - 0.014, 0.007, 0.013 ] ].map( ( p ) => [ ...hs( [ p[ 0 ] + k * wider( p[ 1 ] ), p[ 1 ], p[ 2 ] ] ), p[ 3 ], p[ 4 ] ] ), { around: 12, step: 0.008 } ), skinColor, head );
		if ( o.face !== false ) {

			const W = 0.15, y0 = 1.482, y1 = 1.625, nx = 48, ny = 44, pos = [], uv = [], idx = [];
			for ( let j = 0; j <= ny; j ++ ) for ( let i = 0; i <= nx; i ++ ) { const y = lerp( y0, y1, j / ny ), p = face( lerp( - 1.2, 1.2, i / nx ), y, 0.0006 ); pos.push( ...hs( p ) ); uv.push( p[ 0 ] / W + 0.5, ( y - y0 ) / ( y1 - y0 ) ); }
			for ( let j = 0; j < ny; j ++ ) for ( let i = 0; i < nx; i ++ ) { const a = j * ( nx + 1 ) + i; idx.push( a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1 ); }
			const map = drawFace( o.face === true ? {} : o.face ?? {}, S, W, y1 - y0, y0, '#' + new THREE.Color( o.hair ? ( colour.ok( o.hair ) ? o.hair : o.hair.color ) ?? '#7a2f35' : '#33202a' ).getHexString() ), mat = toon( '#ffffff', { finish } ); Object.assign( mat, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 } );
			add( 'face', build( pos, idx, { uv } ), '#ffffff', head, { material: mat, line: false, shadow: false } );
			const first = o.face === true ? {} : { ...( o.face ?? {} ) }, hairs = '#' + new THREE.Color( o.hair ? ( colour.ok( o.hair ) ? o.hair : o.hair.color ) ?? '#7a2f35' : '#33202a' ).getHexString(); reface = ( more = {} ) => { const t = drawFace( { ...first, ...more }, S, W, y1 - y0, y0, hairs ); mat.map?.dispose(); mat.map = t; mat.needsUpdate = true; }; // another expression: the same face drawn again

		}

		// clothes that follow the body: { on: 'torso' | 'legs' | 'arms', from, to, out, color }. Torso: y in metres. Limbs: 0 (top) to 1 (end).
		for ( const w of o.wear ) {

			const n = w.name ?? w.on + 'Wear', out = w.out ?? 0.006;
			if ( w.on === 'torso' ) add( n, skin( S.torso, { from: w.from, to: w.to, out, what: 'this part of wear' } ), w.color ?? '#30303a', trunk, w );
			else sideOf( ( s, m ) => { if ( ! w.side || w.side === s ) add( n + s, tube( m( S[ w.on === 'legs' ? 'leg' : 'arm' ] ), { from: w.from, to: w.to, out, around: 22, round: ( w.from ?? 0 ) <= 0.001 ? 'start' : false } ), w.color ?? '#30303a', w.on === 'legs' ? legW( s ) : armW( s ), w ); } );

		}

		// shoes
		if ( o.shoes !== false ) {

			const sh = { color: '#2b2a33', sole: '#15141a', high: 0.36, ...( colour.ok( o.shoes ) ? { color: o.shoes } : o.shoes === true ? {} : o.shoes ) };
			sideOf( ( s, m ) => {

				const w = ( p ) => [ [ 'Foot' + s, 1 - smooth( 0.07, 0.12, p[ 2 ] ) ], [ 'Toe' + s, smooth( 0.07, 0.12, p[ 2 ] ) ] ], k = s === 'L' ? 1 : - 1;
				add( 'shoe' + s, tube( m( [ [ 0.096, 0.060, - 0.052, 0.036, 0.044 ], [ 0.097, 0.064, - 0.010, 0.039, 0.050 ], [ 0.098, 0.054, 0.045, 0.043, 0.040 ], [ 0.099, 0.044, 0.105, 0.046, 0.030 ], [ 0.099, 0.040, 0.142, 0.040, 0.026 ] ] ), { ref: [ 0, 1, 0 ], around: 20 } ), sh.color, w );
				add( 'sole' + s, skin( [ [ 0, 0.042, 0.170, - 0.090, 2.5, k * 0.098 ], [ 0.022, 0.0445, 0.172, - 0.092, 2.5, k * 0.098 ] ], { up: 2, around: 32 } ), sh.sole, w );
				if ( sh.high ) { const top = clamp( sh.high, 0.12, 0.8 ), t = 1 - ( top - 0.05 ) / 0.865, over = Math.max( 0.005, ...o.wear.filter( ( q ) => q.on === 'legs' && ( q.to ?? 1 ) > t ).map( ( q ) => q.out ?? 0.006 ) ) + 0.003; // trousers go into the boot, never over it
				 add( 'shaft' + s, tube( m( S.leg ), { from: t, to: 1, out: over, around: 22, round: false } ), sh.color, legW( s ) ); add( 'cuff' + s, tube( m( S.leg ), { from: t - 0.004, to: t + 0.022, out: over + 0.0035, around: 22, round: false } ), sh.trim ?? sh.sole, legW( s ) ); }

			} );

		}

		// cloth over the thighs hangs on four panels of its own
		const cw = ( p ) => { const low = smooth( 1.04, 0.86, p[ 1 ] ), l = smooth( - 0.07, 0.07, p[ 0 ] ), f = smooth( - 0.05, 0.05, p[ 2 ] ); return [ ...( ( t ) => { const s = t.reduce( ( a, v ) => a + v[ 1 ], 0 ); return t.map( ( [ b, v ] ) => [ b, v / s * ( 1 - low ) ] ); } )( trunk( p ) ), [ 'CoatFL', low * l * f ], [ 'CoatFR', low * ( 1 - l ) * f ], [ 'CoatBL', low * l * ( 1 - f ) ], [ 'CoatBR', low * ( 1 - l ) * ( 1 - f ) ] ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ); };

		// apron: a bib and a skirt in front, a string around the waist
		if ( o.apron ) {

			const q = { color: '#f2efe8', length: 0.58, top: 1.33, ...( colour.ok( o.apron ) ? { color: o.apron } : o.apron === true ? {} : o.apron ) }, off = Math.max( 0.016, ...o.wear.filter( ( w ) => w.on === 'torso' ).map( ( w ) => ( w.out ?? 0.006 ) + 0.005 ) ), near = [ ...S.torso ].filter( ( r ) => r[ 0 ] >= 0.95 ).map( ( r ) => [ r[ 0 ], r[ 1 ] + off, Math.max( r[ 2 ] + off, r[ 0 ] < 1 ? 0.112 + off : 0 ), r[ 3 ] - off, r[ 4 ] ?? 2.2 ] ), hip = near.reduce( ( m, r ) => r[ 0 ] < m[ 0 ] ? r : m ), wide = hip[ 1 ] / 0.182;
			const form = surface( [ [ 0.10, 0.225 * wide, 0.185, - 0.20, 2.3 ], [ 0.50, 0.20 * wide, 0.150, - 0.17, 2.3 ], [ 0.80, 0.187 * wide, Math.max( 0.132, hip[ 2 ] ), - 0.14, 2.3 ], ...near ] ), rowsUp = Math.round( clamp( ( q.top - q.length ) / 0.02, 6, 60 ) ), grid = [];
			for ( let j = 0; j <= rowsUp; j ++ ) { const y = lerp( q.length, q.top, j / rowsUp ), half = rad( lerp( 84, 44, smooth( 1.045, 1.12, y ) ) ), r = []; for ( let i = 0; i <= 28; i ++ ) { const a = lerp( - half, half, i / 28 ); r.push( form.at( a, y, 0.004 * Math.sin( a * 7 ) * smooth( 0.95, 0.6, y ) ) ); } grid.push( r ); }
			add( 'apron', cloth( grid, 0.004 ), q.color, cw ); add( 'apronString', skin( S.torso, { from: 1.045, to: 1.063, out: off + 0.003 } ), q.color, trunk );

		}

		// coat or jacket: its own ring table, open at the front, in four panels that the thighs push out of the way
		if ( o.coat ) {

			const c = o.coat === true ? {} : o.coat, own = [ ...( c.rings ?? S.coat ) ].sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), hem = own[ 0 ], more = hem[ 0 ] - ( c.length ?? 9 ), rings = more > 0 ? [ [ c.length, hem[ 1 ] + more * 0.14, hem[ 2 ] + more * 0.10, hem[ 3 ] - more * 0.18, ...hem.slice( 4 ) ], ...own ] : own, y0 = Math.max( Math.min( ...rings.map( ( r ) => r[ 0 ] ) ), c.length ?? - 1 ), open = c.open ?? ( c.closed ? [ [ 0.36, 0.8 ], [ 0.80, 0.3 ], [ 1.30, 0.3 ], [ 1.40, 22 ] ] : [ [ 0.36, 40 ], [ 0.95, 26 ], [ 1.25, 30 ], [ 1.40, 62 ] ] );
			add( 'coat', drape( rings, { open, from: y0, folds: c.folds ?? 0.007, thick: 0.007, what: 'coat.rings' } ), c.color ?? '#d9a441', cw );
			const slv = c.sleeves === true ? {} : c.sleeves ?? { to: 0.93, out: 0.016 };
			if ( slv ) sideOf( ( s, m ) => {

				const path = S.arm.map( ( p, i ) => { const t = i / ( S.arm.length - 1 ); return [ p[ 0 ], p[ 1 ], p[ 2 ], p[ 3 ] + ( slv.out ?? 0.016 ) + 0.010 * t, ( p[ 4 ] ?? p[ 3 ] ) + ( slv.out ?? 0.016 ) + 0.010 * t ]; } );
				add( 'sleeve' + s, tube( m( path ), { to: slv.to ?? 0.93, around: 22, round: 'start' } ), c.color ?? '#d9a441', armW( s ) );
				if ( slv.cuff !== false ) add( 'sleeveCuff' + s, tube( m( path ), { from: Math.max( 0, ( slv.to ?? 0.93 ) - 0.13 ), to: Math.min( 1, ( slv.to ?? 0.93 ) + 0.004 ), out: 0.006, around: 22, round: false } ), c.trim ?? c.color ?? '#d9a441', armW( s ) );

			} );
			if ( c.collar !== false ) add( 'collar', drape( [ [ 1.385, 0.118, 0.070, - 0.090, 2.2 ], [ 1.42, 0.086, 0.066, - 0.082, 2.1 ], [ 1.462, 0.094, 0.082, - 0.090, 2.1 ] ], { open: 48, thick: 0.007 } ), c.trim ?? c.color ?? '#d9a441', () => [ [ 'Chest', 1 ] ] );

		}

		// hair: a cap over the skull with a hairline, then ribbons that follow the head and hang
		if ( o.hair !== false ) {

			const h = { color: '#7a2f35', length: 1.02, bangs: 1.592, volume: 0.013, locks: 15, side: 1.44, ...( colour.ok( o.hair ) ? { color: o.hair } : o.hair === true ? {} : o.hair ) }, tip = h.tip ?? h.color, back = surface( S.torso ), coat = o.coat ? surface( o.coat.rings ?? S.coat ) : null;
			const hw = ( p ) => { const a = smooth( 1.50, 1.36, p[ 1 ] ) * ( p[ 2 ] < 0.06 ? 1 : 0.35 ), b = smooth( 1.30, 1.10, p[ 1 ] ); return [ [ 'Head', 1 - a ], [ 'HairA', a * ( 1 - b ) ], [ 'HairB', a * b ] ]; };
			const line = ( a ) => { const d = Math.abs( Math.atan2( Math.sin( a ), Math.cos( a ) ) ) * 180 / Math.PI; return lerp( lerp( 1.648, 1.600, smooth( 25, 62, d ) ), 1.505, smooth( 72, 112, d ) ); }, N = 64, M = 16, grid = [];
			for ( let j = 0; j <= M; j ++ ) { const r = []; for ( let i = 0; i <= N; i ++ ) { const a = i / N * Math.PI * 2, lo = line( a ), y = lo + ( 1.7028 - lo ) * Math.sin( j / M * Math.PI / 2 ), p = skull.at( a, y, h.volume * lerp( 0.55, 1, j / M ) ); p[ 1 ] += h.volume * 1.5 * smooth( 1.65, 1.703, y ); r.push( hs( p ) ); } grid.push( r ); }
			add( 'hairCap', cloth( grid, 0.004 ), h.color, head );
			const crown = [ ( h.part ?? 0.012 ), 1.7028, - 0.012 ], outOf = ( c ) => [ c[ 0 ], ( c[ 1 ] - 1.60 ) * 0.6 * ( c[ 1 ] > 1.6 ? 1 : 0 ), c[ 2 ] + 0.01 ];
			const lock = ( n, deg, end, w, q = {} ) => {

				end = Math.min( end, 1.66 ); w *= big / 1.12; // a lock ends below the crown, and is as wide as the head asks
				const a = rad( deg ), path = [], hang = q.leave ?? 1.555, steps = 5;
				for ( let i = 0; i <= steps; i ++ ) { const u = i / steps, y = lerp( crown[ 1 ], Math.max( hang, end ), 1 - Math.cos( u * Math.PI / 2 ) ), p = skull.at( a, y, h.volume * 1.05 + ( q.lift ?? 0.003 ) ); if ( ! i ) p.splice( 0, 3, lerp( crown[ 0 ], p[ 0 ], 0.35 ), crown[ 1 ], lerp( crown[ 2 ], p[ 2 ], 0.35 ) ); p[ 1 ] += h.volume * 1.5 * smooth( 1.65, 1.703, p[ 1 ] ); path.push( [ ...hs( p ), w * lerp( 0.45, 1, smooth( 0, 0.6, u ) ), q.thick ?? 0.006 ] ); }
				const lastP = path.at( - 1 ), floor = end > 1.482 ? hs( [ 0, end, 0 ] )[ 1 ] : end, drop = lastP[ 1 ] - floor; // on the head it grows with the head
				if ( drop > 0.02 ) for ( let i = 1; i <= 6; i ++ ) { // it hangs, outside the body and the coat

					const u = i / 6, y = lastP[ 1 ] - drop * u; let x = lastP[ 0 ] * lerp( 1, q.spread ?? 1.12, u ), z = lerp( lastP[ 2 ], q.z ?? lastP[ 2 ], smooth( 0, 0.7, u ) );
					const b = ( coat && y < coat.y1 ? coat : back ).at( Math.PI, clamp( y, back.y0, back.y1 ) )[ 2 ] - 0.018 - ( coat && y > 1.38 ? 0.012 : 0 ), clear = smooth( lastP[ 1 ], 1.44, y ); if ( z < 0.02 && y < 1.50 ) z = Math.min( z, lerp( z, b * Math.sqrt( Math.max( 0.35, 1 - ( x / 0.26 ) ** 2 ) ), clear ) );
					x += Math.sin( u * 4 + deg ) * 0.004 * u; path.push( [ x, y, z, w * ( u < 0.55 ? 1.05 : lerp( 1.05, 0.12, ( ( u - 0.55 ) / 0.45 ) ** 1.3 ) ), 0.007 * lerp( 1, 0.4, u ) ] );

				} else { path.at( - 1 )[ 3 ] *= 0.06; path.at( - 1 )[ 4 ] = 0.002; path.at( - 2 )[ 3 ] *= 0.95; }
				const geo = tube( path, { refAt: outOf, around: 10, step: 0.016 } ), Y = geo.attributes.position; geo.userData.t = Array.from( { length: Y.count }, ( _, i ) => ( 1.52 - Y.getY( i ) ) / Math.max( 0.06, 1.52 - h.length ) ); // the tip colour goes by height, so a fringe keeps the root colour
				add( n, geo, h.color, hw, { tip } );

			};
			const wob = ( i, k ) => Math.sin( i * 12.9898 * k ) * 0.5, nB = h.bangCount ?? 9;
			if ( h.bangs !== false ) for ( let i = 0; i < nB; i ++ ) { const u = nB > 1 ? i / ( nB - 1 ) * 2 - 1 : 0; lock( 'bang' + i, u * 62, h.bangs - 0.012 * wob( i, 1.7 ) * 2 - 0.022 * Math.abs( u ) ** 2 + ( Math.abs( u - 0.12 ) < 0.14 ? 0.012 : 0 ), 0.0165, { lift: 0.005 + 0.002 * ( i % 2 ), leave: 1.5 } ); }
			for ( const k of [ 1, - 1 ] ) for ( const [ i, d, e ] of [ [ 0, 70, h.side ], [ 1, 84, h.side - 0.05 ], [ 2, 97, h.side - 0.09 ] ] ) lock( `side${ i }${ k > 0 ? 'L' : 'R' }`, k * d, Math.max( e, h.length ), 0.016, { lift: 0.006, z: 0.045 - i * 0.03, spread: 1.0 } );
			for ( let r = 0; r < 2; r ++ ) for ( let i = 0; i < h.locks; i ++ ) { const u = h.locks > 1 ? i / ( h.locks - 1 ) * 2 - 1 : 0; lock( `back${ r }_${ i }`, 180 + u * ( 84 - r * 14 ), h.length + 0.05 * Math.abs( u ) ** 2 + 0.035 * wob( i + r * 7, 2.3 ) + r * 0.03, 0.022, { lift: 0.001 + r * 0.005, spread: h.length < 1.42 ? 1.12 : 1.02 } ); }

		}

		if ( o.height ) group.scale.setScalar( o.height / ( 1.482 + 0.221 * big + 0.013 ) );
		if ( o.at ) { const q = o.at.isVector3 ? o.at.toArray() : o.at; group.position.set( q[ 0 ], q.length > 2 ? q[ 1 ] : 0, q.at( - 1 ) ); }
		if ( o.rotY ) group.rotation.y = rad( o.rotY );
		const old = scene.getObjectByName( name ); if ( old?.userData.sculpt ) { old.removeFromParent(); old.traverse( ( m ) => { m.geometry?.dispose(); } ); } // the same name again: the new one takes its place, once it is whole
		scene.add( group );
		let lit = false; scene.traverse( ( l ) => { if ( l.isDirectionalLight || l.isSpotLight || l.isPointLight ) lit = true; } );
		const soft = scene.getObjectByName( 'SculptKey' ); if ( soft?.userData.dim && finish !== 'real' && o.light !== false ) { soft.userData.dim = false; soft.intensity = 2.6; const f = scene.getObjectByName( 'SculptFill' ); if ( f ) f.intensity = 1.5; } // a drawn person needs the full lamp
		if ( ! lit && o.light !== false ) { // drawn shading needs a lamp: a sky picture alone leaves it black

			const dim = finish === 'real' && scene.environment ? 0.35 : 1; // real materials already get light from the sky picture
			const key = new THREE.DirectionalLight( '#fff4e2', 2.6 * dim ), fill = new THREE.HemisphereLight( '#dfe8ff', '#8a7f8c', 1.5 * dim * dim ); key.name = 'SculptKey'; key.userData.dim = dim < 1; fill.name = 'SculptFill'; key.position.set( 2.2, 4.2, 3.4 );
			key.castShadow = true; key.shadow.mapSize.set( 2048, 2048 ); Object.assign( key.shadow.camera, { left: - 3, right: 3, top: 3, bottom: - 3, near: 0.5, far: 14 } ); key.shadow.bias = - 0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 2; scene.add( key, fill );

		}

		// ---------------------------------------------------------------- moving
		// A walk from a few numbers. The feet are placed first (a planted foot moves back exactly as fast as the body moves
		// forward, so it cannot slide), then the knees and hips are worked out from the feet.
		const GAIT = { walk: { cycle: 1.04, duty: 0.62, lift: 0.075, strike: 20, push: 46, lean: 2, swing: 24, bend: 14, twist: 7, bob: 0 }, run: { cycle: 0.70, duty: 0.36, lift: 0.24, strike: 8, push: 52, lean: 9, swing: 44, bend: 82, twist: 11, bob: 0.035 } };
		for ( const k of [ 'walk', 'run' ] ) Object.assign( GAIT[ k ], o.gait?.[ k ] ?? {} );
		const L1 = Math.hypot( 0.915 - 0.495, 0.008 ), L2 = Math.hypot( 0.495 - 0.085, 0.02 ), ANK = [ 0.085, - 0.012 ], BALL = [ 0.0, 0.10 ], HEEL = [ 0.0, - 0.08 ], bendK = Math.atan2( 0.008, 0.42 ), bendA = Math.atan2( - 0.02, 0.41 );
		const st = { speed: 0, phase: 0, t: 0, v: 0, sway: [ 0, 0 ] };
		/** Where the ankle is when the foot is turned by pitch (positive: toes down) around a point that stays on the ground. */
		const about = ( piv, pitch, z ) => { const y = ANK[ 0 ] - piv[ 0 ], d = ANK[ 1 ] - piv[ 1 ], c = Math.cos( pitch ), s = Math.sin( pitch ); return [ piv[ 0 ] + y * c - d * s, z + piv[ 1 ] + y * s + d * c ]; };
		const foot = ( u, g, step, w ) => { // u: 0 heel strike .. duty toe off .. 1

			const strike = - rad( g.strike ) * w, push = rad( g.push ) * w, d = g.duty;
			const stance = ( q ) => { const z = lerp( step / 2, - step / 2, q ), hs1 = strike * ( 1 - smooth( 0, 0.22, q ) ), po = push * smooth( 0.55, 1, q ), p = hs1 + po; return [ ...about( p < 0 ? HEEL : BALL, p, z ), p ]; };
			if ( u < d ) return stance( u / d );
			const q = ( u - d ) / ( 1 - d ), a = stance( 1 ), b = stance( 0 ), e = q * q * ( 3 - 2 * q ), up = Math.sin( Math.PI * q );
			const p = lerp( a[ 2 ], b[ 2 ], smooth( 0, 0.85, q ) ), toe = lerp( 1, 0.4, smooth( 0, 0.5, q ) ); // the toes straighten once they are off the ground
			const least = about( p < 0 ? HEEL : BALL, p, 0 )[ 0 ] + 0.08 * Math.sin( Math.max( 0, p ) * ( 1 - toe ) ); // never through the floor
			return [ Math.max( lerp( a[ 0 ], b[ 0 ], e ) + g.lift * w * up, least + 0.03 * w * Math.sqrt( up ) ), lerp( a[ 1 ], b[ 1 ], e ), p, toe ];

		};
		const pose = () => {

			const v = st.v / group.scale.x, r = smooth( 2.0, 3.2, v ), g = Object.fromEntries( Object.keys( GAIT.walk ).map( ( k ) => [ k, lerp( GAIT.walk[ k ], GAIT.run[ k ], r ) ] ) ), w = smooth( 0, 0.7, v );
			const cyc = Math.min( g.cycle * lerp( 1.25, 1, smooth( 0.3, 1.4, v ) ), 1.05 / Math.max( 1e-6, v * g.duty ) ), step = v * cyc * g.duty; st.cycle = cyc;
			const F = { L: foot( st.phase % 1, g, step, w ), R: foot( ( st.phase + 0.5 ) % 1, g, step, w ) }, idle = 1 - w, breath = Math.sin( st.t * 1.7 );
			let hip = 0.915 - 0.012 * w - 0.03 * r + g.bob * w * Math.cos( ( st.phase - g.duty / 2 ) * 4 * Math.PI + Math.PI );
			for ( const f of [ F.L, F.R ] ) hip = Math.min( hip, f[ 0 ] + Math.sqrt( Math.max( 0.01, ( ( L1 + L2 ) * 0.997 ) ** 2 - f[ 1 ] ** 2 ) ) );
			bones.Hips.position.copy( rest.Hips ); bones.Hips.position.y += hip - 0.915;
			const c = Math.cos( st.phase * 2 * Math.PI ), tw = rad( g.twist ) * w * c, B = bones, thigh = {};
			for ( const s of [ 'L', 'R' ] ) {

				const [ fy, fz, fp, toe = 1 ] = F[ s ], dy = hip - fy, D = Math.min( Math.hypot( dy, fz ), L1 + L2 - 1e-4 ), to = Math.atan2( fz, dy ), A = Math.acos( clamp( ( L1 * L1 + D * D - L2 * L2 ) / ( 2 * L1 * D ), - 1, 1 ) ), K = Math.PI - Math.acos( clamp( ( L1 * L1 + L2 * L2 - D * D ) / ( 2 * L1 * L2 ), - 1, 1 ) );
				const th = - ( to + A ) + bendK, sh = K - bendK + bendA; // forward is a negative turn about x
				B[ 'Thigh' + s ].rotation.x = th; B[ 'Shin' + s ].rotation.x = sh; B[ 'Foot' + s ].rotation.x = fp - th - sh; B[ 'Toe' + s ].rotation.x = - Math.max( 0, fp ) * toe; thigh[ s ] = [ th, th + sh ];

			}

			B.Spine.rotation.set( rad( g.lean ) * w + 0.008 * breath * idle, tw * 0.5, 0 ); B.Chest.rotation.set( 0.012 * breath * idle, tw, 0 ); B.Neck.rotation.set( - rad( g.lean ) * 0.5 * w, - tw * 0.8, 0 ); B.Head.rotation.set( - rad( g.lean ) * 0.4 * w, - tw * 0.7 + 0.06 * Math.sin( st.t * 0.5 ) * idle, 0 );
			for ( const [ s, k ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) {

				const f = k * c, down = rad( o.coat ? 24 : 27 ); // left arm goes back when the left leg goes forward
				B[ 'Arm' + s ].rotation.set( rad( g.swing ) * w * f, 0, - k * down ); B[ 'Fore' + s ].rotation.set( - rad( g.bend + 8 + ( f < 0 ? 12 : 0 ) * Math.abs( f ) * ( 1 - r ) ) * lerp( 0.6, 1, w ), 0, - k * rad( 5 ) );
				const front = Math.min( 0, thigh[ s ][ 0 ] ), backT = Math.max( 0, thigh[ s ][ 0 ], thigh[ s ][ 1 ] * 0.75 );
				B[ 'CoatF' + s ].rotation.x = front * 0.80 - 0.03 * w; B[ 'CoatB' + s ].rotation.x = backT * 0.5 + 0.06 * w + 0.10 * r + 0.03 * Math.sin( st.phase * 4 * Math.PI ) * w;

			}

			const swing = 0.07 * w + 0.22 * r; B.HairA.rotation.x = swing + 0.04 * w * Math.sin( st.phase * 4 * Math.PI ) + rad( g.lean ) * w * 0.4; B.HairB.rotation.x = swing * 0.5 + 0.06 * w * Math.sin( st.phase * 4 * Math.PI - 0.9 ); B.HairA.rotation.z = - 0.05 * w * c;

		};
		/** Turn to the next point of the walk and slow down in the turn, so that the feet do not skate sideways. */
		const follow = ( dt ) => {

			const w = st.path, [ x, z ] = w.points[ w.i ], dx = x - group.position.x, dz = z - group.position.z, d = Math.hypot( dx, dz );
			if ( d < Math.max( 0.08, st.v * 0.06 ) ) { if ( w.i + 1 < w.points.length ) w.i ++; else if ( w.loop && w.points.length > 1 ) w.i = 0; else { st.path = null; st.speed = 0; } return; }
			const off = Math.atan2( Math.sin( Math.atan2( dx, dz ) - group.rotation.y ), Math.cos( Math.atan2( dx, dz ) - group.rotation.y ) );
			group.rotation.y += clamp( off, - 3.2 * dt, 3.2 * dt ); st.speed = w.speed * clamp( 1.25 - Math.abs( off ) * 1.2, 0.12, 1 ) * clamp( d / 0.35, 0.35, 1 );

		};
		const api = {
			/** Walk along points [ x, z ] in turn and start again at the first: [ [ 0, 3 ], [ 0, - 3 ] ] goes up and down. loop: false stops at the last. */
			walk( points, { speed = 1.4, loop = true } = {} ) {

				if ( Array.isArray( points ) && points.length === 2 && points.every( Number.isFinite ) ) points = [ points ];
				if ( ! Array.isArray( points ) || ! points.length || points.some( ( q ) => ! place.ok( q ) ) ) throw new Error( `game.sculpt.person: walk( points ) needs a list of places [ [ x, z ], [ x, z ] ], not ${ show( points ) }` );
				check( 'game.sculpt.person: walk: the speed', speed, num( 0.05, 12 ) ); st.path = { points: points.map( ( q ) => q.isVector3 ? [ q.x, q.z ] : [ q[ 0 ], q.at( - 1 ) ] ), i: 0, speed, loop }; return api;

			},
			stop() { st.path = null; st.speed = 0; return api; },
			/** Another expression on the drawn face: the face settings that change, as { smile: 1.2, open: 0, closed: 'happy', mouth: 0.4, browTilt: 12, flush: 2 }. */
			express( more = {} ) { reface?.( more ); return api; },
			object: group, group, bones, parts, gait: GAIT,
			get speed() { return st.speed; }, set speed( v ) { st.speed = Math.max( 0, + v || 0 ); }, // metres a second, whatever the height
			/** Every frame: moves the legs for the present speed. forward: true also walks the person along its own front. */
			update( dt, { forward = !! st.path } = {} ) { dt = clamp( dt || 0, 0, 0.1 ); if ( st.t < 1 ) lamps(); st.t += dt; if ( st.path ) follow( dt ); st.v += ( st.speed - st.v ) * ( 1 - Math.exp( - dt * 8 ) ); if ( Math.abs( st.speed - st.v ) < 0.004 ) st.v = st.speed; pose(); st.phase = ( st.phase + dt / st.cycle ) % 1; if ( forward ) group.translateZ( st.v * dt ); },
			/** One exact moment, for a picture or a test. */
			poseAt( phase, speed = st.speed ) { st.speed = st.v = Math.max( 0, + speed || 0 ); st.phase = ( ( ( + phase || 0 ) % 1 ) + 1 ) % 1; pose(); group.updateMatrixWorld( true ); },
			/** Hang something on a bone at a place given in the standing body's own metres: a badge, a bag, a sword. */
			attach( bone, object, at = null ) { const b = bones[ bone ]; if ( ! b ) throw new Error( `game.sculpt.person: no bone "${ bone }". Bones: ${ Object.keys( bones ).join( ', ' ) }` ); if ( ! object?.isObject3D ) throw new Error( `game.sculpt.person: attach( bone, object, [ x, y, z ] ) needs a mesh or a group, not ${ show( object ) }` ); check( 'game.sculpt.person: attach: the place', at, triple ); if ( at?.isVector3 ) at = at.toArray(); const r = BONES[ bone ]; if ( at ) object.position.set( at[ 0 ] - r[ 1 ], at[ 1 ] - r[ 2 ], at[ 2 ] - r[ 3 ] ); b.add( object ); if ( finish !== 'real' && o.line !== false ) object.traverse( ( m ) => { if ( m.isMesh && ! m.name.endsWith( '_line' ) && ! m.userData.inked ) { m.userData.inked = true; m.castShadow = true; } } ); return object; },
		};
		pose(); people.set( name, api );
		return api;

	};

	/** The lamp of its own was for an empty scene. As soon as the scene has lamps, it goes, or everything is lit twice and burns out. */
	const lamps = () => { const own = scene.getObjectByName( 'SculptKey' ); if ( ! own ) return false; let other = false; scene.traverse( ( l ) => { if ( l !== own && ( l.isDirectionalLight || l.isSpotLight || l.isPointLight ) && l.visible && l.intensity > 0 ) other = true; } ); if ( other ) { own.removeFromParent(); own.dispose?.(); scene.getObjectByName( 'SculptFill' )?.removeFromParent(); } return other; };

	/** The person of that name again, in another script: { walk, attach, speed, object, ... }. */
	const get = ( n ) => { const p = people.get( n ); if ( ! p || ! p.object.parent ) throw new Error( `game.sculpt.get: no person called ${ show( n ) }. There are: ${ [ ...people ].filter( ( [ , q ] ) => q.object.parent ).map( ( [ k ] ) => k ).join( ', ' ) || 'none yet' }` ); return p; };

	return { get, lamps, person, skin, drape, tube, toon, ink, surface, tables: TABLES, said: () => notes.splice( 0 ) };

}
