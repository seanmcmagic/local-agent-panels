// The traffic of a real place, without any graphics: lanes, crossings, lights and drivers. Pure numbers, so node can test it (tests/traffic.test.mjs).
//   lanesOf( road, left )            what lies between the kerbs: lanes, painted lines, parking. The paint, the parked cars and the drivers all use this one answer.
//   makeNetwork( roads, { width } )  roads of the map -> lanes, connectors through each crossing, lights
//   makeTraffic( net, { count } )    -> { cars, step( dt, world ), lights }
// x is east, z is south; right of a heading [ ux, uz ] is [ -uz, ux ].

export const PARKED = 2.3;
const MAJOR = /^(trunk|primary|secondary|tertiary)$/, DRIVEN = /^(trunk|primary|secondary|tertiary|minor)$/;
const SPEED = { trunk: 14, primary: 13, secondary: 12, tertiary: 10.5, minor: 8 }; // m/s

/** Countries that drive on the left, by rough boxes: [ south, north, west, east ]. */
const LEFT = [ [ 49.8, 61, - 11, 1.9 ], [ 30, 46, 129, 146 ], [ 24, 30, 123, 131 ], [ - 48, - 9.5, 112, 180 ], [ 6, 32, 68, 89 ], [ - 35, - 15, 11.5, 41 ], [ - 11, 7.4, 95, 141 ], [ 7, 20.4, 97.4, 105.5 ], [ 22.1, 22.57, 113.82, 114.5 ], [ - 12, 5, 29.5, 42 ], [ 17.6, 18.6, - 78.5, - 76 ], [ 34.5, 35.8, 32, 34.7 ] ];
export const drivesLeft = ( lat, lon ) => LEFT.some( ( [ s, n, w, e ] ) => lat >= s && lat <= n && lon >= w && lon <= e );

/** r: { k: kind, o: one-way, l, r: free metres to a road running alongside }. W: metres from kerb to kerb. o in the answer: metres right of the middle line. */
export function lanesOf( r, W, left = false ) {

	const both = ! ( r.k === 'minor' && ! r.o ), park = { r: r.r === undefined && W >= 8, l: r.l === undefined && W >= 8 && both }; // two-way side streets: parking on one side
	let lo = Math.max( - W / 2 + ( park.l ? PARKED : 0.4 ), r.l === undefined ? - 99 : - r.l + 0.2 ), hi = Math.min( W / 2 - ( park.r ? PARKED : 0.4 ), r.r === undefined ? 99 : r.r - 0.2 ); const w = Math.max( 2.6, hi - lo ), mid = ( lo + hi ) / 2; lo = mid - w / 2; hi = mid + w / 2;
	const lanes = [], lines = [];
	if ( r.o ) { const n = Math.max( 1, Math.min( 4, Math.floor( w / 3 ) ) ), s = w / n; for ( let i = 0; i < n; i ++ ) { lanes.push( { o: lo + s * ( i + 0.5 ), d: 1 } ); if ( i ) lines.push( { o: lo + s * i, k: 'line' } ); } }
	else { const turn = w >= 9.2 ? 3 : 0, s = ( w - turn ) / 2, side = left ? - 1 : 1; lanes.push( { o: mid + side * ( turn / 2 + s / 2 ), d: 1 }, { o: mid - side * ( turn / 2 + s / 2 ), d: - 1 } ); for ( const o of turn ? [ mid - turn / 2, mid + turn / 2 ] : [ mid ] ) lines.push( { o, k: 'yellow' } ); }
	return { lanes, lines, park };

}

/** A road that runs beside another one (the two halves of an avenue) has less room on that side. Sets l and r on such roads. */
export function alongside( roads, width ) {

	const S = roads.filter( ( r ) => DRIVEN.test( r.k ) && ! r.b ).flatMap( ( r ) => r.p.slice( 1 ).map( ( b, i ) => { const a = r.p[ i ], L = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) || 1; return { r, a, L, u: [ ( b[ 0 ] - a[ 0 ] ) / L, ( b[ 1 ] - a[ 1 ] ) / L ] }; } ) );
	for ( const s of S ) if ( s.L > 12 ) for ( const t of S ) {

		if ( t.r === s.r || t.L < 12 || Math.abs( s.u[ 0 ] * t.u[ 0 ] + s.u[ 1 ] * t.u[ 1 ] ) < 0.97 ) continue;
		const at = ( d ) => { const x = t.a[ 0 ] + t.u[ 0 ] * d - s.a[ 0 ], z = t.a[ 1 ] + t.u[ 1 ] * d - s.a[ 1 ]; return [ x * s.u[ 0 ] + z * s.u[ 1 ], - x * s.u[ 1 ] + z * s.u[ 0 ] ]; }, p = at( 0 ), q = at( t.L ), over = Math.min( s.L, Math.max( p[ 0 ], q[ 0 ] ) ) - Math.max( 0, Math.min( p[ 0 ], q[ 0 ] ) ); if ( over < 8 ) continue;
		const o = ( p[ 1 ] + q[ 1 ] ) / 2, wide = ( width( s.r.k ) + width( t.r.k ) ) / 2; if ( Math.abs( o ) < 1.5 || Math.abs( o ) > wide ) continue;
		const side = o > 0 ? 'r' : 'l', half = Math.abs( o ) * width( s.r.k ) / ( width( s.r.k ) + width( t.r.k ) ); s.r[ side ] = Math.min( s.r[ side ] ?? 99, half );

	}
	return roads;

}

const line = ( pts ) => { const c = [ 0 ]; for ( let i = 1; i < pts.length; i ++ ) c.push( c[ i - 1 ] + Math.hypot( pts[ i ][ 0 ] - pts[ i - 1 ][ 0 ], pts[ i ][ 1 ] - pts[ i - 1 ][ 1 ] ) ); return { pts, c, L: c.at( - 1 ) }; };
/** [ x, z, ux, uz ] at s metres along a path; before the start and after the end it goes straight on. */
export function along( g, s ) {

	let i = 1; while ( i < g.pts.length - 1 && g.c[ i ] < s ) i ++; const a = g.pts[ i - 1 ], b = g.pts[ i ], L = g.c[ i ] - g.c[ i - 1 ] || 1e-6, u = [ ( b[ 0 ] - a[ 0 ] ) / L, ( b[ 1 ] - a[ 1 ] ) / L ], d = s - g.c[ i - 1 ];
	return [ a[ 0 ] + u[ 0 ] * d, a[ 1 ] + u[ 1 ] * d, u[ 0 ], u[ 1 ] ];

}
const shift = ( pts, o ) => pts.map( ( p, i ) => { const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( pts.length - 1, i + 1 ) ], n = ( s, t ) => { const L = Math.hypot( t[ 0 ] - s[ 0 ], t[ 1 ] - s[ 1 ] ) || 1; return [ - ( t[ 1 ] - s[ 1 ] ) / L, ( t[ 0 ] - s[ 0 ] ) / L ]; }; const m = i ? n( a, p ) : n( p, b ), k = i < pts.length - 1 ? n( p, b ) : m, x = m[ 0 ] + k[ 0 ], z = m[ 1 ] + k[ 1 ], f = o * 2 / Math.max( 0.8, x * x + z * z ); return [ p[ 0 ] + x * f, p[ 1 ] + z * f ]; } );
const cutPath = ( pts, s0, s1 ) => { const g = line( pts ), out = [ along( g, s0 ).slice( 0, 2 ) ]; for ( let i = 1; i < pts.length - 1; i ++ ) if ( g.c[ i ] > s0 + 0.3 && g.c[ i ] < s1 - 0.3 ) out.push( pts[ i ] ); out.push( along( g, s1 ).slice( 0, 2 ) ); return line( out ); };

export function makeNetwork( roads0, { width, left = false, back = new Map(), pass = 0 } ) { // back: how much further from a crossing a stop line stands, so that turning cars pass the ones that wait

	const roads = alongside( roads0.filter( ( r ) => DRIVEN.test( r.k ) && ! r.b && r.p.length > 1 ).map( ( r ) => ( { ...r, p: r.p.slice() } ) ), width );
	// points that belong together: road ends cut at a border of the map tiles, and a road that ends on the side of another
	const cells = new Map(), nodes = [], node = ( p ) => { const X = Math.floor( p[ 0 ] / 2 ), Z = Math.floor( p[ 1 ] / 2 ); for ( let i = - 1; i < 2; i ++ ) for ( let j = - 1; j < 2; j ++ ) for ( const n of cells.get( `${ X + i },${ Z + j }` ) || [] ) if ( Math.hypot( n.at[ 0 ] - p[ 0 ], n.at[ 1 ] - p[ 1 ] ) < 1.2 ) return n; const n = { at: p, id: nodes.length, arms: [] }; nodes.push( n ); const k = `${ X },${ Z }`; cells.set( k, [ ...( cells.get( k ) || [] ), n ] ); return n; };
	for ( const r of roads ) for ( const e of [ r.p[ 0 ], r.p.at( - 1 ) ] ) for ( const t of roads ) { if ( t === r || t.p.some( ( q ) => Math.hypot( q[ 0 ] - e[ 0 ], q[ 1 ] - e[ 1 ] ) < 1.2 ) ) continue; for ( let i = 0; i + 1 < t.p.length; i ++ ) { const a = t.p[ i ], b = t.p[ i + 1 ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], k = ( ( e[ 0 ] - a[ 0 ] ) * dx + ( e[ 1 ] - a[ 1 ] ) * dz ) / ( dx * dx + dz * dz || 1 ); if ( k > 0 && k < 1 && Math.hypot( a[ 0 ] + dx * k - e[ 0 ], a[ 1 ] + dz * k - e[ 1 ] ) < 1.2 ) { t.p.splice( i + 1, 0, e ); break; } } }
	const use = new Map(); for ( const r of roads ) { r.n = r.p.map( node ); r.n.forEach( ( n, i ) => use.set( n, ( use.get( n ) || 0 ) + ( i && i < r.n.length - 1 ? 2 : 1 ) ) ); }
	let edges = []; for ( const r of roads ) { let from = 0; for ( let i = 1; i < r.p.length; i ++ ) if ( i === r.p.length - 1 || use.get( r.n[ i ] ) > 2 ) { const p = r.p.slice( from, i + 1 ).map( ( _, j ) => r.n[ from + j ].at ).filter( ( q, j, l ) => ! j || q !== l[ j - 1 ] ); if ( p.length > 1 ) edges.push( { k: r.k, o: !! r.o, l: r.l, r: r.r, p, a: r.n[ from ], b: r.n[ i ] } ); from = i; } }
	// pieces of one street with nothing in between become one
	for ( let again = true; again; ) { again = false; const at = new Map(); for ( const e of edges ) for ( const n of [ e.a, e.b ] ) at.set( n, [ ...( at.get( n ) || [] ), e ] ); for ( const [ n, l ] of at ) { if ( l.length !== 2 || l[ 0 ] === l[ 1 ] ) continue; let [ e, f ] = l; if ( e.k !== f.k || e.o !== f.o ) continue; if ( e.b !== n ) [ e, f ] = [ f, e ]; if ( e.b !== n ) { if ( e.o ) continue; e.p.reverse(); [ e.a, e.b ] = [ e.b, e.a ]; [ e.l, e.r ] = [ e.r, e.l ]; } if ( f.a !== n ) { if ( f.o ) continue; f.p.reverse(); [ f.a, f.b ] = [ f.b, f.a ]; [ f.l, f.r ] = [ f.r, f.l ]; } if ( f.a !== n || e.b !== n ) continue; e.p.push( ...f.p.slice( 1 ) ); e.b = f.b; e.l = e.l === undefined ? f.l : Math.min( e.l, f.l ?? 99 ); e.r = e.r === undefined ? f.r : Math.min( e.r, f.r ?? 99 ); edges = edges.filter( ( x ) => x !== f ); again = true; break; } }
	for ( const [ i, e ] of edges.entries() ) { e.L = line( e.p ).L; e.w = width( e.k ); e.id = i; }
	// crossings: points closer together than a street is wide are one crossing
	const top = new Map( nodes.map( ( n ) => [ n, n ] ) ), root = ( n ) => { while ( top.get( n ) !== n ) n = top.get( n ); return n; }; for ( const e of edges ) if ( e.L < Math.max( 15, e.w * 1.15 ) ) top.set( root( e.a ), root( e.b ) );
	edges = edges.filter( ( e ) => root( e.a ) !== root( e.b ) || e.L > 60 );
	const J = new Map(), junction = ( n ) => { const r = root( n ); let j = J.get( r ); if ( ! j ) J.set( r, j = { id: J.size, at: [ 0, 0 ], ends: [], links: [], granted: new Set(), phase: 0 } ); return j; };
	for ( const e of edges ) for ( const end of [ 'a', 'b' ] ) { const j = junction( e[ end ] ), p = end === 'a' ? e.p : [ ...e.p ].reverse(), d = along( line( p ), 4 ); j.ends.push( { e, end, at: p[ 0 ], d: [ d[ 2 ], d[ 3 ] ], w: e.w, ins: [], outs: [] } ); }
	const lanes = [];
	for ( const j of J.values() ) { j.at = [ 0, 1 ].map( ( i ) => j.ends.reduce( ( s, q ) => s + q.at[ i ], 0 ) / j.ends.length ); for ( const q of j.ends ) { const others = j.ends.filter( ( t ) => t !== q ); let c = 0; for ( const t of others ) { const cos = q.d[ 0 ] * t.d[ 0 ] + q.d[ 1 ] * t.d[ 1 ], sin = Math.abs( q.d[ 0 ] * t.d[ 1 ] - q.d[ 1 ] * t.d[ 0 ] ); if ( cos < - 0.94 ) continue; const far = ( t.at[ 0 ] - q.at[ 0 ] ) * q.d[ 0 ] + ( t.at[ 1 ] - q.at[ 1 ] ) * q.d[ 1 ]; c = Math.max( c, far + ( t.w / 2 + q.w / 2 * Math.max( 0, cos ) ) / Math.max( cos > 0 ? 0.3 : 0.5, sin ) ); } q.cut = j.ends.length > 2 ? Math.min( c + 5.2 + ( back.get( q.e.id + q.end ) || 0 ), q.e.L * 0.42, 30 ) : 0.6; } } // the stop line, behind the zebra
	for ( const e of edges ) { const [ A, B ] = [ 'a', 'b' ].map( ( k ) => junction( e[ k ] ).ends.find( ( q ) => q.e === e && q.end === k ) ); e.plan = lanesOf( e, e.w, left ); e.line = line( e.p ); e.cutA = A.cut; e.cutB = B.cut; for ( const l of e.plan.lanes ) { const p = shift( e.p, l.o ), g0 = line( p ), g = cutPath( p, Math.min( A.cut, g0.L * 0.45 ), g0.L - Math.min( B.cut, g0.L * 0.45 ) ), lane = { id: lanes.length, e, o: l.o * l.d, v: SPEED[ e.k ], cars: [], next: [], prev: 0, ...( l.d > 0 ? g : line( [ ...g.pts ].reverse() ) ) }; lanes.push( lane ); const [ from, to ] = l.d > 0 ? [ [ e.a, A ], [ e.b, B ] ] : [ [ e.b, B ], [ e.a, A ] ]; lane.to = junction( to[ 0 ] ); lane.arm = to[ 1 ]; from[ 1 ].outs.push( lane ); to[ 1 ].ins.push( lane ); } }
	// two lanes on top of each other without a crossing (a gap in the map, a very sharp fork): the smaller street gives way for good
	const gone = new Set(), boxes = lanes.map( ( l ) => { const x = l.pts.map( ( p ) => p[ 0 ] ), z = l.pts.map( ( p ) => p[ 1 ] ); return [ Math.min( ...x ) - 2, Math.max( ...x ) + 2, Math.min( ...z ) - 2, Math.max( ...z ) + 2 ]; } );
	for ( const [ i, a ] of lanes.entries() ) for ( let k = i + 1; k < lanes.length && ! gone.has( a ); k ++ ) { const b = lanes[ k ], A = boxes[ i ], B = boxes[ k ]; if ( gone.has( b ) || A[ 0 ] > B[ 1 ] || B[ 0 ] > A[ 1 ] || A[ 2 ] > B[ 3 ] || B[ 2 ] > A[ 3 ] ) continue; if ( a.pts.some( ( p, s ) => s < a.pts.length - 1 && b.pts.some( ( q, t ) => t < b.pts.length - 1 && apart( p, a.pts[ s + 1 ], q, b.pts[ t + 1 ] ) < 2.45 ) ) ) gone.add( ( a.e.w - b.e.w || a.L - b.L ) > 0 ? b : a ); }
	for ( const j of J.values() ) for ( const q of j.ends ) { q.ins = q.ins.filter( ( l ) => ! gone.has( l ) ); q.outs = q.outs.filter( ( l ) => ! gone.has( l ) ); }
	const kept = lanes.filter( ( l ) => ! gone.has( l ) );
	for ( const j of J.values() ) {

		for ( const q of j.ends ) { q.ins.sort( ( a, b ) => a.o - b.o ); q.outs.sort( ( a, b ) => a.o - b.o ); } // from left to right as the driver sees it
		for ( const q of j.ends ) q.ins.forEach( ( l, i ) => { const n = q.ins.length; for ( const t of j.ends ) {

			if ( t === q || ! t.outs.length ) continue; const h = [ - q.d[ 0 ], - q.d[ 1 ] ], cos = h[ 0 ] * t.d[ 0 ] + h[ 1 ] * t.d[ 1 ], ang = Math.atan2( h[ 0 ] * t.d[ 1 ] - h[ 1 ] * t.d[ 0 ], cos ), way = Math.abs( ang ) < 0.6 ? 0 : ang > 0 ? 1 : - 1; if ( Math.abs( ang ) > 2.5 ) continue; // way: 1 turns right
			if ( n > 1 && ( way > 0 && i < n - 1 || way < 0 && i > 0 ) ) continue;
			const m = t.outs.length, out = t.outs[ way > 0 ? m - 1 : way < 0 ? 0 : n > 1 ? Math.min( m - 1, Math.round( i * ( m - 1 ) / ( n - 1 ) ) ) : m - 1 >> ( left ? 5 : 0 ) ], a = along( l, l.L ), b = along( out, 0 ), D = Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ), k = D * ( way ? 0.39 : 0.33 ), P = [ [ a[ 0 ], a[ 1 ] ], [ a[ 0 ] + a[ 2 ] * k, a[ 1 ] + a[ 3 ] * k ], [ b[ 0 ] - b[ 2 ] * k, b[ 1 ] - b[ 3 ] * k ], [ b[ 0 ], b[ 1 ] ] ];
			const N = Math.max( 2, Math.min( 14, Math.ceil( D / 2 ) ) ), pts = Array.from( { length: N + 1 }, ( _, s ) => { const f = s / N, g = 1 - f; return [ 0, 1 ].map( ( c ) => g * g * g * P[ 0 ][ c ] + 3 * g * g * f * P[ 1 ][ c ] + 3 * g * f * f * P[ 2 ][ c ] + f * f * f * P[ 3 ][ c ] ); } );
			const c = { link: true, from: l, out, j, way, cars: [], v: way ? 4.8 + Math.min( 3, D / 12 ) : l.v, clash: new Set(), ...line( pts ) }; l.next.push( c ); out.prev ++; j.links.push( c );

		} } );
		for ( const [ i, a ] of j.links.entries() ) for ( const b of j.links.slice( i + 1 ) ) { if ( a.from === b.from ) continue; const near = a.out === b.out || a.pts.some( ( p, s ) => s < a.pts.length - 1 && b.pts.some( ( q, t ) => t < b.pts.length - 1 && apart( p, a.pts[ s + 1 ], q, b.pts[ t + 1 ] ) < 3.1 ) ); if ( near ) { a.clash.add( b ); b.clash.add( a ); } }
		// lights where a bigger street is crossed; the arms that face each other are green together
		const arms = j.ends.filter( ( q ) => q.ins.length ); j.lit = j.ends.length > 2 && arms.length > 1 && j.ends.filter( ( q ) => MAJOR.test( q.e.k ) ).length > 1 && j.links.some( ( a ) => a.clash.size );
		if ( j.lit ) { const big = [ ...arms ].sort( ( a, b ) => b.w - a.w )[ 0 ]; for ( const q of arms ) q.phase = Math.abs( q.d[ 0 ] * big.d[ 0 ] + q.d[ 1 ] * big.d[ 1 ] ) > 0.7 ? 0 : 1; if ( new Set( arms.map( ( q ) => q.phase ) ).size < 2 ) j.lit = false; }
		j.t = ( j.id * 7.3 ) % 36;

	}
	let tight = 0; if ( pass < 4 ) for ( const j of J.values() ) for ( const q of j.ends ) if ( q.ins.some( ( l ) => { const a = along( l, Math.max( 0, l.L - 6 ) ), b = along( l, l.L ); return j.links.some( ( m ) => m.from.arm !== q && m.pts.some( ( p, s ) => s < m.pts.length - 1 && apart( a, b, p, m.pts[ s + 1 ] ) < 2.6 ) ); } ) ) { const k = q.e.id + q.end; back.set( k, ( back.get( k ) || 0 ) + 2.5 ); tight ++; }
	if ( tight ) return makeNetwork( roads0, { width, left, back, pass: pass + 1 } );
	return { lanes: kept, dropped: gone.size, edges, junctions: [ ...J.values() ].filter( ( j ) => j.ends.length > 2 ), all: [ ...J.values() ], left };

}
function apart( a, b, c, d ) { const o = ( p, q, r ) => ( q[ 0 ] - p[ 0 ] ) * ( r[ 1 ] - p[ 1 ] ) - ( q[ 1 ] - p[ 1 ] ) * ( r[ 0 ] - p[ 0 ] ); if ( o( a, b, c ) * o( a, b, d ) < 0 && o( c, d, a ) * o( c, d, b ) < 0 ) return 0; const t = ( p, q, r ) => { const x = q[ 0 ] - p[ 0 ], z = q[ 1 ] - p[ 1 ], k = Math.max( 0, Math.min( 1, ( ( r[ 0 ] - p[ 0 ] ) * x + ( r[ 1 ] - p[ 1 ] ) * z ) / ( x * x + z * z || 1 ) ) ); return Math.hypot( r[ 0 ] - p[ 0 ] - x * k, r[ 1 ] - p[ 1 ] - z * k ); }; return Math.min( t( a, b, c ), t( a, b, d ), t( c, d, a ), t( c, d, b ) ); }

const GREEN = 15, YELLOW = 3, CLEAR = 2, HALF = GREEN + YELLOW + CLEAR;
/** 'green' | 'yellow' | 'red' for an arm of a crossing with lights. */
export const lightOf = ( j, q ) => { const t = ( j.t % ( HALF * 2 ) ) - ( q.phase ? HALF : 0 ); return t < 0 || t >= GREEN + YELLOW ? 'red' : t < GREEN ? 'green' : 'yellow'; };

/** kinds: [ { len, w, share, slow } ]. world: { things: [ { x, z, r } ] people and the player's car, seen( x, z ) -> true where the player looks }. */
// near: [ x, z ] of the player. In a big city the cars stay within `range` metres of him: one that falls behind comes back in another street, out of sight.
export function makeTraffic( net, { count = 40, kinds = [ { len: 4.6, w: 1.9 } ], seed = 5, near = null, range = 270 } = {} ) {

	const rnd = () => ( seed = seed * 16807 % 2147483647 ) / 2147483647, cars = [], ways = net.lanes.filter( ( l ) => l.next.length || l.prev || l.L > 40 ), starts = ways.filter( ( l ) => ! l.prev );
	let local = null, clock = 0; const away = ( x, z ) => ( near ? Math.hypot( x - near[ 0 ], z - near[ 1 ] ) : 0 ), look = () => { local = near && ways.filter( ( l ) => { for ( let s = 0; s < l.L; s += 40 ) { const p = along( l, s ); if ( away( p[ 0 ], p[ 1 ] ) < range ) return true; } return false; } ); }; look();
	const total = kinds.reduce( ( s, k ) => s + ( k.share ?? 1 ), 0 ), pickKind = () => { let r = rnd() * total; for ( const [ i, k ] of kinds.entries() ) if ( ( r -= k.share ?? 1 ) <= 0 ) return i; return 0; };
	// a bus goes straight on or takes a wide turn
	const first = ( g ) => g.cars[ 0 ], choose = ( c ) => { const l = c.on.next.filter( ( n ) => n.out.L > c.len + 5 && ( c.len < 7 || ! n.way || n.L > 19 ) ); c.link = l.length ? l[ rnd() * l.length | 0 ] : null; c.waited = 0; };
	const put = ( c, g, s ) => { c.on = g; c.s = s; let i = 0; while ( i < g.cars.length && g.cars[ i ].s < s ) i ++; g.cars.splice( i, 0, c ); choose( c ); };
	const free = ( g, s, len ) => g.cars.every( ( o ) => Math.abs( o.s - s ) > ( o.len + len ) / 2 + 4 );
	/** A place for one more car: at first anywhere, later at the edge of the map or out of sight. */
	const enter = ( c, anywhere, seen, things = [] ) => { for ( let i = 0; i < 24; i ++ ) { const edge = ! anywhere && ! near && starts.length && i < 12, from = edge ? starts : local || ways, l = from[ rnd() * from.length | 0 ]; if ( ! l || l.L < c.len + 8 ) continue; const s = edge ? c.len / 2 + 0.5 : c.len / 2 + 1 + rnd() * ( l.L - c.len - 6 ), p = along( l, s ); if ( ! free( l, s, c.len ) || away( p[ 0 ], p[ 1 ] ) > range || seen?.( p[ 0 ], p[ 1 ] ) || things.some( ( t ) => Math.hypot( t.x - p[ 0 ], t.z - p[ 1 ] ) < c.len / 2 + 4 ) ) continue; put( c, l, s ); c.v = anywhere ? 0 : 5; c.off = false; pose( c ); return true; } return false; };
	const pose = ( c ) => { const a = c.on, half = c.len * 0.3, f = where( c, c.s + half ), b = where( c, c.s - half ), x = ( f[ 0 ] + b[ 0 ] ) / 2, z = ( f[ 1 ] + b[ 1 ] ) / 2; c.x = x; c.z = z; c.a = Math.atan2( f[ 0 ] - b[ 0 ], f[ 1 ] - b[ 1 ] ); return a; }; // a: turn for a model that looks along +z
	const where = ( c, s ) => { if ( s > c.on.L && ! c.on.link && c.go && c.link ) return along( c.link, s - c.on.L ); if ( s > c.on.L && c.on.link ) return along( c.on.out, s - c.on.L ); if ( s < 0 && c.was ) return along( c.was, c.was.L + s ); return along( c.on, s ); };
	const n = Math.min( count, ( local || ways ).reduce( ( s, l ) => s + Math.floor( l.L / 16 ), 0 ) ); for ( let i = 0; i < n; i ++ ) { const k = pickKind(), c = { id: i, kind: k, len: kinds[ k ].len, w: kinds[ k ].w, v: 0, s: 0, nerve: 0.88 + rnd() * 0.24, waited: 0, stuck: 0, off: true, brake: false }; cars.push( c ); if ( ! enter( c, true ) ) c.off = true; }

	/** May this car go into the crossing now? */
	function may( c, d ) {

		const L = c.link, j = L.j; if ( c.go ) return true; if ( j.ends.length < 3 && ! L.clash.size ) return true;
		if ( j.lit ) { const s = lightOf( j, c.on.arm ); if ( s === 'red' || ( s === 'yellow' && d > c.v * c.v / 7 ) ) return false; }
		let need = c.len + 1.5; for ( const o of j.granted ) { if ( o === c ) continue; const M = o.on.link ? o.on : o.on === o.link?.out || ! o.link || o.link.j !== j ? o.was : o.link; if ( ! M?.link ) continue; if ( M.from === L.from ? M !== L : L.clash.has( M ) ) return false; if ( M.out === L.out && o.on !== M.out ) need += o.len + 2; }
		const f = first( L.out ); if ( ( f ? f.s - f.len / 2 : L.out.L ) + ( f && f.v > 4 ? 4 : 0 ) < need ) return false; // no room behind the crossing: wait before it
		const across = net.left ? L.way > 0 : L.way < 0; // turning through the oncoming cars: let them pass first
		if ( ( across || ! j.lit ) && c.waited < 7 ) for ( const M of L.clash ) { if ( M.from.arm === c.on.arm ) continue; if ( j.lit ? lightOf( j, M.from.arm ) === 'red' : M.from.e.w <= c.on.e.w && ! across ) continue; const o = M.from.cars.at( - 1 ); if ( o && o !== c && o.link === M && M.from.L - o.s < 6 + o.v * 2.6 && ( o.v > 1.5 || j.lit ) && ! ( across && o.link.way === L.way ) ) return false; }
		return true;

	}
	function step( dt, { things = [], seen = null, at = null } = {} ) {

		if ( at && near ) { near = at; if ( ( clock += dt ) > 1.5 ) { clock = 0; look(); for ( const c of cars ) if ( ! c.off && ! c.taken && away( c.x, c.z ) > range * 1.2 && ! seen?.( c.x, c.z ) ) leave( c ); } }
		for ( const j of net.junctions ) if ( j.lit ) j.t += dt;
		for ( const c of cars ) {

			if ( c.off ) { if ( rnd() < dt * 0.8 ) enter( c, false, seen, things ); continue; }
			const g = c.on, front = c.s + c.len / 2, i = g.cars.indexOf( c ), lead = g.cars[ i + 1 ]; let gap = 200, dv = 0, top = g.v * c.nerve; const see = ( d, v ) => { if ( d < gap ) { gap = d; dv = c.v - v; } };
			if ( lead ) see( lead.s - lead.len / 2 - front, lead.v );
			if ( ! g.link && c.link && ! lead ) {

				const d = g.L - front; if ( c.go && c.link.j.lit && lightOf( c.link.j, g.arm ) === 'red' && d > c.v * c.v / 12 ) { c.go = false; c.link.j.granted.delete( c ); } // it was held up until the light changed
				if ( ! c.go && d < 8 + c.v * c.v / 5 ) { if ( may( c, d ) ) { c.go = true; c.link.j.granted.add( c ); c.waited = 0; } else { c.waited += c.v < 0.5 ? dt : 0; if ( c.waited > 25 && ( ! c.link.j.lit || lightOf( c.link.j, g.arm ) === 'green' ) ) choose( c ); } }
				top = Math.min( top, Math.sqrt( c.link.v * c.link.v + 2 * 2.2 * Math.max( 0, d ) ) );
				if ( ! c.go ) see( d - 0.3, 0 ); else { const a = first( c.link ), b = first( c.link.out ); if ( a ) see( g.L + a.s - a.len / 2 - front, a.v ); else if ( b ) see( g.L + c.link.L + b.s - b.len / 2 - front, b.v ); }

			} else if ( g.link && ! lead ) { const b = first( g.out ); if ( b ) see( g.L + b.s - b.len / 2 - front, b.v ); }
			// people and the player's car on the way: brake in time
			for ( const t of things ) { const dx = t.x - c.x, dz = t.z - c.z; if ( dx * dx + dz * dz > 900 ) continue; const reach = 5 + c.v * c.v / 6; for ( let d = 0; d <= reach; d += 1.5 ) { const p = where( c, front + d ), e = Math.hypot( t.x - p[ 0 ], t.z - p[ 1 ] ); if ( e < c.w / 2 + t.r + 0.35 ) { see( Math.max( 0.05, d - 1.2 ), Math.max( 0, t.v || 0 ) ); break; } } }
			const A = 2.1, B = 3, want = 2 + Math.max( 0, c.v * 1.15 + c.v * dv / ( 2 * Math.sqrt( A * B ) ) ); let acc = A * ( 1 - ( c.v / Math.max( 0.5, top ) ) ** 4 - ( want / Math.max( 0.1, gap ) ) ** 2 ); acc = Math.max( - 8.5, acc ); if ( gap < 0.6 ) c.v = 0; else c.v = Math.max( 0, c.v + acc * dt ); if ( c.v * dt > gap - 0.3 ) c.v = Math.max( 0, ( gap - 0.3 ) / dt ); c.brake = acc < - 0.7 || c.v < 0.3;
			c.stuck = c.v < 0.2 ? c.stuck + dt : 0; c.s += c.v * dt;
			if ( c.stuck > 75 && ! seen?.( c.x, c.z ) ) { leave( c ); continue; } // never for ever in a jam
			if ( ! g.link && c.link && c.s > g.L && c.go ) { g.cars.splice( g.cars.indexOf( c ), 1 ); c.was = g; c.s -= g.L; c.on = c.link; c.link.cars.unshift( c ); }
			else if ( g.link && c.s > g.L ) { g.cars.splice( g.cars.indexOf( c ), 1 ); c.was = g; c.s -= g.L; c.on = g.out; g.out.cars.unshift( c ); c.go = false; choose( c ); }
			else if ( ! g.link && ! c.link && c.s > g.L - 0.5 ) { leave( c ); continue; }
			if ( ! c.on.link && c.was?.link && c.s > c.len / 2 + 0.3 ) c.was.j.granted.delete( c );
			pose( c );

		}

	}
	function leave( c ) { const l = c.on.cars, i = l.indexOf( c ); if ( i >= 0 ) l.splice( i, 1 ); for ( const j of net.all ) j.granted.delete( c ); c.off = true; c.go = false; c.was = null; c.v = 0; c.stuck = 0; }
	return { cars, step, net, leave };

}
