// Where people can walk: a grid read from the triangles of the scene. Used by js/people.js, in the panel and in exported games.
//
//   const g = makeGround( { scene, area: [ x0, z0, x1, z1 ], y: 0 } )
//   g.floor( x, z, y )      height of the ground a person at height y stands on there, or null
//   g.path( from, to )      [ [ x, y, z ], ... ] round houses, cars and lamps, or null when there is no way
//   g.shelters( from )      places under a roof that can be reached, nearest first (a porch, an awning, a bus stop)
//   g.sees( a, b )          false when a wall stands between two points at eye height
//
// Every cell keeps the heights of its floors and, in steps of 25 cm, where something solid is. So a road under a bridge,
// a pavement and a porch are all just floors, and a roof is something solid well above one of them.
import * as THREE from 'three';

const BIN = 0.25, BINS = 64, STEP = 0.38, LOW = 0.42, TALL = 1.7; // a person steps up 38 cm; between 42 cm and 1.7 m above the floor nothing may be in the way
const SKIP = /^(look_|wx|sky)|sky|cloud|rain|glow|beam|halo/i, GREEN = /tree|bush|plant|hedge|foliage|leaf|leaves|branch/i; // a tree keeps the rain off a little: second choice after a real roof

/** Every solid surface near `box`: calls back with three corners in world space. People, sky and see-through glows are left out. */
export function eachTriangle( scene, box, f, skip = () => false ) {

	const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), b = new THREE.Box3();
	const visit = ( o, green = false ) => {

		green ||= GREEN.test( o.name || '' );
		if ( ! o.visible || o.userData?.helper || skip( o ) || o.isLight || o.isCamera ) return;
		if ( o.isMesh && ! o.isSkinnedMesh && o.geometry?.attributes?.position && ! SKIP.test( o.name || '' ) ) mesh( o, green );
		for ( const c of o.children ) visit( c, green );

	};
	const mesh = ( o, green ) => {

		const mats = [].concat( o.material || [] ); if ( ! mats.length || mats.every( ( m ) => m.side === THREE.BackSide || m.isShaderMaterial || ( m.transparent && m.opacity < 0.35 ) ) ) return;
		const leaf = green || mats.every( ( m ) => m.alphaTest > 0 || m.transparent );
		const g = o.geometry, p = g.attributes.position, at = g.index, n = at ? at.count : p.count; if ( ! g.boundingBox ) g.computeBoundingBox();
		const from = Math.max( 0, g.drawRange.start || 0 ), to = Math.min( n, from + ( g.drawRange.count === Infinity ? n : g.drawRange.count ) );
		const world = new Float32Array( p.count * 3 );
		for ( let i = 0, k = o.isInstancedMesh ? o.count : 1; i < k; i ++ ) {

			if ( o.isInstancedMesh ) { o.getMatrixAt( i, m4 ); m4.premultiply( o.matrixWorld ); } else m4.copy( o.matrixWorld );
			if ( ! b.copy( g.boundingBox ).applyMatrix4( m4 ).intersectsBox( box ) ) continue;
			for ( let k = 0; k < p.count; k ++ ) { v.fromBufferAttribute( p, k ).applyMatrix4( m4 ); world[ k * 3 ] = v.x; world[ k * 3 + 1 ] = v.y; world[ k * 3 + 2 ] = v.z; }
			for ( let k = from; k + 2 < to; k += 3 ) f( world, ( at ? at.getX( k ) : k ) * 3, ( at ? at.getX( k + 1 ) : k + 1 ) * 3, ( at ? at.getX( k + 2 ) : k + 2 ) * 3, leaf );

		}

	};
	scene.updateMatrixWorld( true ); visit( scene );

}

export function makeGround( { scene, area, y = 0, cell = 0.35, skip } ) {

	const [ x0, z0, x1, z1 ] = area; while ( ( x1 - x0 ) * ( z1 - z0 ) / cell / cell > 120000 ) cell *= 1.15;
	const W = Math.max( 1, Math.ceil( ( x1 - x0 ) / cell ) ), H = Math.max( 1, Math.ceil( ( z1 - z0 ) / cell ) ), N = W * H, low = y - 4, high = low + BIN * BINS;
	const solid = new Uint32Array( N * 2 ), roof = new Uint32Array( N * 2 ), green = new Uint32Array( N * 2 ), tops = new Float32Array( N * BINS ).fill( - 1e9 );
	const bin = ( h ) => Math.floor( ( h - low ) / BIN );
	const mark = ( list, c, a, b ) => { a = Math.max( 0, a ); b = Math.min( BINS - 1, b ); for ( let i = a; i <= b; i ++ ) list[ c * 2 + ( i >> 5 ) ] |= 1 << ( i & 31 ); };
	const any = ( list, c, a, b ) => { a = Math.max( 0, a ); b = Math.min( BINS - 1, b ); for ( let i = a; i <= b; i ++ ) if ( list[ c * 2 + ( i >> 5 ) ] & ( 1 << ( i & 31 ) ) ) return true; return false; };
	const cellAt = ( x, z ) => { const i = Math.floor( ( x - x0 ) / cell ), j = Math.floor( ( z - z0 ) / cell ); return i < 0 || j < 0 || i >= W || j >= H ? - 1 : j * W + i; };
	const put = ( x, h, z, flat, leaf ) => { const c = cellAt( x, z ), b = bin( h ); if ( c < 0 || b < 0 || b >= BINS ) return; mark( solid, c, b, b ); if ( flat ) { if ( h > tops[ c * BINS + b ] ) tops[ c * BINS + b ] = h; mark( leaf ? green : roof, c, b, b ); } };

	eachTriangle( scene, new THREE.Box3( new THREE.Vector3( x0, low, z0 ), new THREE.Vector3( x1, high + 20, z1 ) ), ( w, a, b, c, leaf ) => {

		const ax = w[ a ], ay = w[ a + 1 ], az = w[ a + 2 ], ux = w[ b ] - ax, uy = w[ b + 1 ] - ay, uz = w[ b + 2 ] - az, vx = w[ c ] - ax, vy = w[ c + 1 ] - ay, vz = w[ c + 2 ] - az;
		if ( Math.min( ax, ax + ux, ax + vx ) > x1 || Math.max( ax, ax + ux, ax + vx ) < x0 || Math.min( az, az + uz, az + vz ) > z1 || Math.max( az, az + uz, az + vz ) < z0 ) return;
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot( nx, ny, nz ); if ( len < 1e-9 ) return;
		const flat = Math.abs( ny ) / len > 0.64, long = Math.max( Math.hypot( ux, uy, uz ), Math.hypot( vx, vy, vz ), Math.hypot( ux - vx, uy - vy, uz - vz ) );
		if ( flat && long > cell * 2 ) { // ground, floors, roofs: ask every cell for its height, however big the triangle is

			const i0 = Math.max( 0, Math.floor( ( Math.min( ax, ax + ux, ax + vx ) - x0 ) / cell ) ), i1 = Math.min( W - 1, Math.floor( ( Math.max( ax, ax + ux, ax + vx ) - x0 ) / cell ) );
			const j0 = Math.max( 0, Math.floor( ( Math.min( az, az + uz, az + vz ) - z0 ) / cell ) ), j1 = Math.min( H - 1, Math.floor( ( Math.max( az, az + uz, az + vz ) - z0 ) / cell ) ), d = ux * vz - uz * vx, m = cell * 0.5 / Math.sqrt( Math.abs( d ) );
			for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) {

				const px = x0 + ( i + 0.5 ) * cell - ax, pz = z0 + ( j + 0.5 ) * cell - az, s = ( px * vz - pz * vx ) / d, t = ( ux * pz - uz * px ) / d;
				if ( s >= - m && t >= - m && s + t <= 1 + m ) put( ax + px, ay + s * uy + t * vy, az + pz, true, leaf );

			}
			return;

		}
		const n = Math.min( 700, Math.max( 1, Math.ceil( long / ( Math.min( cell, BIN ) * 0.7 ) ) ) );
		for ( let i = 0; i <= n; i ++ ) for ( let j = 0; j <= n - i; j ++ ) { const s = i / n, t = j / n; put( ax + s * ux + t * vx, ay + s * uy + t * vy, az + s * uz + t * vz, flat, leaf ); }

	}, skip );

	// A floor is a flat surface with room for a body above it. Its number: cell * BINS + bin.
	const free = ( c, h ) => ! any( solid, c, bin( h + LOW ), bin( h + TALL ) );
	const floorIn = ( c, h ) => { // the highest floor of a cell that somebody at height h can step onto

		if ( c < 0 ) return - 1;
		for ( let b = Math.min( BINS - 1, bin( h + STEP ) ), e = Math.max( 0, bin( h - STEP * 1.6 ) ); b >= e; b -- ) { const t = tops[ c * BINS + b ]; if ( t > - 1e8 && t <= h + STEP && t >= h - STEP * 1.6 && free( c, t ) ) return c * BINS + b; }
		return - 1;

	};
	const xOf = ( n ) => x0 + ( Math.floor( n / BINS ) % W + 0.5 ) * cell, zOf = ( n ) => z0 + ( Math.floor( Math.floor( n / BINS ) / W ) + 0.5 ) * cell, yOf = ( n ) => tops[ n ];
	const covered = ( c, h, list = roof ) => any( list, c, bin( h + 2 ), bin( h + 9 ) );
	const NEXT = [ [ 1, 0, 1 ], [ - 1, 0, 1 ], [ 0, 1, 1 ], [ 0, - 1, 1 ], [ 1, 1, 1.42 ], [ 1, - 1, 1.42 ], [ - 1, 1, 1.42 ], [ - 1, - 1, 1.42 ] ];
	const near = ( n, dx, dz ) => { const c = Math.floor( n / BINS ), i = c % W + dx, j = Math.floor( c / W ) + dz; return i < 0 || j < 0 || i >= W || j >= H ? - 1 : floorIn( j * W + i, tops[ n ] ); };
	const tight = new Map(), isTight = ( n ) => { let t = tight.get( n ); if ( t === undefined ) { t = NEXT.some( ( [ x, z ] ) => near( n, x, z ) < 0 ); tight.set( n, t ); } return t; }; // right beside a wall or a lamp

	/** The floor nearest to a point, up to `far` metres away: people are often put a little into a wall or a lamp. */
	function stand( x, z, h = y, far = 1.8 ) {

		let best = floorIn( cellAt( x, z ), h ), d = 1e9; if ( best >= 0 ) return best;
		const r = Math.ceil( far / cell );
		for ( let i = - r; i <= r; i ++ ) for ( let j = - r; j <= r; j ++ ) { const q = Math.hypot( i, j ); if ( q * cell > far || q >= d ) continue; const n = floorIn( cellAt( x + i * cell, z + j * cell ), h ); if ( n >= 0 ) { best = n; d = q; } }
		return best;

	}

	/** Spread out from `from` like water, nearest first. stop( n, metres ): true ends it there. */
	function flood( from, stop, guess = () => 0, far = Infinity ) {

		const cost = new Map( [ [ from, 0 ] ] ), back = new Map(), heap = [ [ guess( from ), from, 0 ] ], done = new Set();
		const push = ( e ) => { let i = heap.push( e ) - 1; while ( i > 0 ) { const p = ( i - 1 ) >> 1; if ( heap[ p ][ 0 ] <= e[ 0 ] ) break; heap[ i ] = heap[ p ]; i = p; } heap[ i ] = e; };
		const pop = () => { const top = heap[ 0 ], e = heap.pop(); if ( heap.length ) { let i = 0; for ( ;; ) { let k = i * 2 + 1; if ( k >= heap.length ) break; if ( k + 1 < heap.length && heap[ k + 1 ][ 0 ] < heap[ k ][ 0 ] ) k ++; if ( heap[ k ][ 0 ] >= e[ 0 ] ) break; heap[ i ] = heap[ k ]; i = k; } heap[ i ] = e; } return top; };
		while ( heap.length ) {

			const [ , n, g ] = pop(); if ( done.has( n ) ) continue; done.add( n );
			if ( g > far ) break;
			if ( stop( n, g ) ) return { end: n, back, cost };
			for ( const [ dx, dz, k ] of NEXT ) {

				const m = near( n, dx, dz ); if ( m < 0 || done.has( m ) || ( dx && dz && ( near( n, dx, 0 ) < 0 || near( n, 0, dz ) < 0 ) ) ) continue;
				const c = g + k * cell * ( isTight( m ) ? 2.2 : 1 ); if ( c < ( cost.get( m ) ?? Infinity ) ) { cost.set( m, c ); back.set( m, n ); push( [ c + guess( m ), m, c ] ); }

			}

		}
		return { end: - 1, back, cost };

	}

	/** Can somebody walk the straight line from a to b with their shoulders clear? */
	function straight( a, b ) {

		const dx = b[ 0 ] - a[ 0 ], dz = b[ 2 ] - a[ 2 ], d = Math.hypot( dx, dz ); if ( d < 0.01 ) return true;
		const sx = - dz / d * 0.24, sz = dx / d * 0.24, n = Math.ceil( d / ( cell * 0.5 ) ); let h = a[ 1 ];
		for ( let i = 1; i <= n; i ++ ) { const x = a[ 0 ] + dx * i / n, z = a[ 2 ] + dz * i / n, f = floorIn( cellAt( x, z ), h ); if ( f < 0 || floorIn( cellAt( x + sx, z + sz ), h ) < 0 || floorIn( cellAt( x - sx, z - sz ), h ) < 0 ) return false; h = tops[ f ]; }
		return Math.abs( h - b[ 1 ] ) < 0.5;

	}

	const known = [ new Map(), new Map() ]; // floor number -> kept, so everybody asks once
	return {
		cell, W, H, area: [ x0, z0, x0 + W * cell, z0 + H * cell ], stand, at: ( n ) => [ xOf( n ), yOf( n ), zOf( n ) ],
		floor( x, z, h = y ) { const n = floorIn( cellAt( x, z ), h ); return n < 0 ? null : tops[ n ]; },
		covered: ( x, z, h = y ) => { const c = cellAt( x, z ); return c >= 0 && covered( c, h ); },

		path( from, to ) {

			const a = stand( from[ 0 ], from[ 2 ], from[ 1 ] ); let b = stand( to[ 0 ], to[ 2 ] ?? to[ 1 ], to.length > 2 ? to[ 1 ] : from[ 1 ] ); if ( a < 0 ) return null;
			if ( b < 0 ) b = stand( to[ 0 ], to[ 2 ] ?? to[ 1 ], y, 3 ); if ( b < 0 ) return null; // another height than where they are now: the usual one
			const tx = xOf( b ), tz = zOf( b ), r = flood( a, ( n ) => n === b, ( n ) => Math.hypot( xOf( n ) - tx, zOf( n ) - tz ) ); if ( r.end < 0 ) return null;
			const all = []; for ( let n = b; n !== undefined; n = r.back.get( n ) ) all.unshift( [ xOf( n ), yOf( n ), zOf( n ) ] );
			all[ 0 ] = [ from[ 0 ], yOf( a ), from[ 2 ] ]; if ( floorIn( cellAt( to[ 0 ], to[ 2 ] ?? to[ 1 ] ), yOf( b ) ) === b ) all[ all.length - 1 ] = [ to[ 0 ], yOf( b ), to[ 2 ] ?? to[ 1 ] ];
			const out = [ all[ 0 ] ]; for ( let i = 0; i < all.length - 1; ) { let k = Math.min( all.length - 1, i + 60 ); while ( k > i + 1 && ! straight( all[ i ], all[ k ] ) ) k --; out.push( all[ k ] ); i = k; }
			return out;

		},

		/** [ { at: [ x, y, z ], metres, out: [ x, z ] } ] under a roof, nearest first, at least 0.8 m apart. out: the way to the open sky from there. */
		shelters( from, { far = 45, most = 40, leaves = false } = {} ) {

			const shelterOf = known[ + leaves ], list = leaves ? green : roof, a = stand( from[ 0 ], from[ 2 ], from[ 1 ] ), out = []; if ( a < 0 ) return out;
			flood( a, ( n, g ) => {

				let s = shelterOf.get( n );
				if ( s === undefined ) {

					s = false; const c = Math.floor( n / BINS ), h = tops[ n ], i = c % W, j = Math.floor( c / W );
					if ( covered( c, h, list ) && ! isTight( n ) && NEXT.every( ( [ x, z ] ) => { const k = ( j + z ) * W + i + x; return i + x >= 0 && i + x < W && j + z >= 0 && j + z < H && covered( k, h, list ); } ) ) {

						let best = 1e9; for ( let q = 0; q < 16; q ++ ) { const w = q / 16 * Math.PI * 2, dx = Math.sin( w ), dz = Math.cos( w ); for ( let r = cell; r < 6; r += cell ) { const k = cellAt( xOf( n ) + dx * r, zOf( n ) + dz * r ); if ( k < 0 || ! free( k, h ) ) break; if ( ! covered( k, h, list ) ) { if ( r < best ) { best = r; s = [ dx, dz ]; } break; } } }

					}
					shelterOf.set( n, s );

				}
				if ( s ) { const at = [ xOf( n ), yOf( n ), zOf( n ) ]; if ( out.every( ( o ) => Math.hypot( o.at[ 0 ] - at[ 0 ], o.at[ 2 ] - at[ 2 ] ) > 0.8 ) ) out.push( { at, metres: g, out: s } ); }
				return out.length >= most;

			}, () => 0, far );
			return out;

		},

		/** The same against the nearest high wall, for places without a single roof to stand under. */
		walls( from, { far = 30, most = 20 } = {} ) {

			const a = stand( from[ 0 ], from[ 2 ], from[ 1 ] ), out = []; if ( a < 0 ) return out;
			flood( a, ( n, g ) => {

				const c = Math.floor( n / BINS ), h = tops[ n ], i = c % W, j = Math.floor( c / W ); let wall = null;
				for ( const [ x, z ] of NEXT.slice( 0, 4 ) ) { let tall = true; for ( let k = 1; k <= 3 && tall; k ++ ) { const ii = i + x + z * ( k - 2 ), jj = j + z + x * ( k - 2 ), q = jj * W + ii; tall = ii >= 0 && jj >= 0 && ii < W && jj < H && any( solid, q, bin( h + 1.2 ), bin( h + 1.6 ) ) && any( solid, q, bin( h + 2.2 ), bin( h + 2.8 ) ); } if ( tall ) wall = [ - x, - z ]; }
				if ( wall ) { const at = [ xOf( n ), h, zOf( n ) ]; if ( out.every( ( o ) => Math.hypot( o.at[ 0 ] - at[ 0 ], o.at[ 2 ] - at[ 2 ] ) > 0.8 ) ) out.push( { at, metres: g, out: wall } ); }
				return out.length >= most;

			}, () => 0, far );
			return out;

		},

		sees( a, b ) {

			const dx = b[ 0 ] - a[ 0 ], dy = b[ 1 ] - a[ 1 ], dz = b[ 2 ] - a[ 2 ], n = Math.ceil( Math.hypot( dx, dz ) / ( cell * 0.7 ) );
			for ( let i = 1; i < n; i ++ ) { const k = i / n, c = cellAt( a[ 0 ] + dx * k, a[ 2 ] + dz * k ), h = bin( a[ 1 ] + dy * k ); if ( c >= 0 && any( solid, c, h, h ) && any( solid, c, h - 1, h - 1 ) ) return false; }
			return true;

		},
		straight,
	};

}
