// A real place in the scene: streets, pavements, parks, water and buildings at their true size and height, from map data
// (places.mjs on the server). One group named "place"; everything in it is plain geometry, so an export needs no map and no web.
//
//   layStreets( data )            where things can stand: { walks, parking, trees, lamps, corners, start } in metres
//   buildPlace( THREE, data )     the group; its userData.spots holds the same lists for scripts and people
import * as THREE_ from 'three';
import { makeNetwork, lanesOf, alongside, along, drivesLeft } from './traffic-sim.js';
import { makeHills, makeLandmarks } from './horizon.js';
import { makeDetail } from './street-detail.js';

export const ROAD = { motorway: 16, trunk: 14, primary: 15, secondary: 13, tertiary: 11, minor: 8, busway: 7, service: 4 }; // metres from kerb to kerb
const WALKED = new Set( [ 'trunk', 'primary', 'secondary', 'tertiary', 'minor' ] ), PATHS = { path: 3, pedestrian: 6, track: 3 }, PAVE = 3.6, BLOCK = 100, SHOP = 4.2, PX = 1024;
// parts of 100 m near the start, of 150 m further out: fewer things to draw
const cell = ( x, z ) => { const far = Math.max( Math.abs( x ), Math.abs( z ) ) > 350, b = far ? 150 : BLOCK; return `${ far ? 'f' : '' }${ Math.floor( x / b ) }_${ Math.floor( z / b ) }`; };
const seeded = ( s ) => () => ( s = s * 16807 % 2147483647 ) / 2147483647;
const r1 = ( n ) => Math.round( n * 10 ) / 10;

function inRing( r, x, z ) { let c = false; for ( let i = 0, j = r.length - 1; i < r.length; j = i ++ ) { const a = r[ i ], b = r[ j ]; if ( ( a[ 1 ] > z ) !== ( b[ 1 ] > z ) && x < ( b[ 0 ] - a[ 0 ] ) * ( z - a[ 1 ] ) / ( b[ 1 ] - a[ 1 ] ) + a[ 0 ] ) c = ! c; } return c; }
function toLine( a, b, x, z ) { const dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], t = Math.max( 0, Math.min( 1, ( ( x - a[ 0 ] ) * dx + ( z - a[ 1 ] ) * dz ) / ( dx * dx + dz * dz || 1 ) ) ); return Math.hypot( x - a[ 0 ] - dx * t, z - a[ 1 ] - dz * t ); }

/** Where streets meet: { at, arms: [ { d: [ x, z ] (away from the crossing), w, len, o } ], w: the widest } */
export function crossings( data ) {

	const nodes = new Map(), key = ( p ) => Math.round( p[ 0 ] / 1.5 ) + ',' + Math.round( p[ 1 ] / 1.5 );
	for ( const r of data.roads ) if ( WALKED.has( r.k ) ) r.p.forEach( ( p, i ) => { const k = key( p ); let n = nodes.get( k ); if ( ! n ) nodes.set( k, n = { at: p, arms: [], w: 0 } ); for ( const j of [ i - 1, i + 1 ] ) { const q = r.p[ j ]; if ( ! q ) continue; const len = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ); if ( len < 0.5 ) continue; const d = [ ( q[ 0 ] - p[ 0 ] ) / len, ( q[ 1 ] - p[ 1 ] ) / len ]; if ( ! n.arms.some( ( a ) => a.d[ 0 ] * d[ 0 ] + a.d[ 1 ] * d[ 1 ] > 0.94 ) ) n.arms.push( { d, w: ROAD[ r.k ], len, o: r.o, k: r.k } ); } } );
	const out = []; for ( const n of nodes.values() ) { if ( n.arms.length < 3 ) continue; n.w = Math.max( ...n.arms.map( ( a ) => a.w ) ); if ( out.every( ( m ) => Math.hypot( m.at[ 0 ] - n.at[ 0 ], m.at[ 1 ] - n.at[ 1 ] ) > 9 ) ) out.push( n ); }
	return out;

}

/** Walls of two buildings that lie in the same plane, face the same way and overlap would flicker. -> Map "building,ring,edge" -> 'skip' (hidden behind an equal one) or metres to move it out. */
export function doubleWalls( buildings ) {

	const W = [], out = new Map(); buildings.forEach( ( b, bi ) => b.p.forEach( ( r, ri ) => r.forEach( ( p, i ) => { const q = r[ ( i + 1 ) % r.length ], L = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ); if ( L > 0.3 && ! b.open?.[ ri ]?.includes( i ) ) W.push( { bi, k: `${ bi },${ ri },${ i }`, p, q, L, x: ( q[ 0 ] - p[ 0 ] ) / L, z: ( q[ 1 ] - p[ 1 ] ) / L, y: b.y, h: b.h } ); } ) ) );
	const cells = new Map(), put = ( w ) => { const n = Math.max( 1, Math.ceil( w.L / 20 ) ), s = new Set(); for ( let i = 0; i <= n; i ++ ) s.add( Math.floor( ( w.p[ 0 ] + w.x * w.L * i / n ) / 25 ) + ',' + Math.floor( ( w.p[ 1 ] + w.z * w.L * i / n ) / 25 ) ); return s; };
	for ( const a of W ) { const seen = new Set(); for ( const c of put( a ) ) { let l = cells.get( c ); if ( ! l ) cells.set( c, l = [] ); for ( const b of l ) {

		if ( b.bi === a.bi || seen.has( b ) || a.x * b.x + a.z * b.z < 0.999 ) continue; seen.add( b );
		const e = ( k ) => [ ( k[ 0 ] - b.p[ 0 ] ) * b.x + ( k[ 1 ] - b.p[ 1 ] ) * b.z, Math.abs( ( k[ 1 ] - b.p[ 1 ] ) * b.x - ( k[ 0 ] - b.p[ 0 ] ) * b.z ) ], s = e( a.p ), t = e( a.q ); if ( Math.max( s[ 1 ], t[ 1 ] ) > 0.12 ) continue;
		const lo = Math.min( s[ 0 ], t[ 0 ] ), hi = Math.max( s[ 0 ], t[ 0 ] ); if ( Math.min( b.L, hi ) - Math.max( 0, lo ) < 0.2 || Math.min( a.h, b.h ) - Math.max( a.y, b.y ) < 0.2 ) continue;
		out.set( a.k, lo > - 0.2 && hi < b.L + 0.2 && a.h <= b.h + 0.2 && a.y >= b.y - 0.2 && out.get( b.k ) !== 'skip' ? 'skip' : Math.max( out.get( a.k ) || 0, ( + out.get( b.k ) || 0 ) + 0.12 ) );

	} l.push( a ); } }
	return out;

}

/** Where people walk, cars park and trees stand, near the middle. Every point is on a real pavement: not in a wall, not in a road. */
export function layStreets( data, { reach = 110 } = {} ) {

	const near = ( p, m ) => Math.abs( p[ 0 ] ) < reach + m && Math.abs( p[ 1 ] ) < reach + m;
	const walls = data.buildings.filter( ( b ) => ! ( b.y > 2.5 ) && b.p[ 0 ].some( ( p ) => near( p, 60 ) ) ).map( ( b ) => { const xs = b.p[ 0 ].map( ( p ) => p[ 0 ] ), zs = b.p[ 0 ].map( ( p ) => p[ 1 ] ); return { r: b.p[ 0 ], x0: Math.min( ...xs ), x1: Math.max( ...xs ), z0: Math.min( ...zs ), z1: Math.max( ...zs ) }; } );
	const left = drivesLeft( data.lat, data.lon ), side = new Map( alongside( data.roads.map( ( r ) => ( { ...r } ) ), ( k ) => ROAD[ k ] ).map( ( r, i ) => [ data.roads[ i ], lanesOf( r, ROAD[ r.k ] || 4, left ).park ] ) );
	const segs = data.roads.filter( ( r ) => ROAD[ r.k ] ).flatMap( ( r, of ) => r.p.slice( 1 ).map( ( b, i ) => ( { a: r.p[ i ], b, w: ROAD[ r.k ], of, k: r.k, o: r.o, park: side.get( r ) } ) ) ).filter( ( s ) => near( s.a, 80 ) || near( s.b, 80 ) );
	const inWall = ( x, z, m ) => walls.some( ( w ) => x > w.x0 - m && x < w.x1 + m && z > w.z0 - m && z < w.z1 + m && ( inRing( w.r, x, z ) || w.r.some( ( a, i ) => toLine( a, w.r[ ( i + 1 ) % w.r.length ], x, z ) < m ) ) );
	const wet = ( x, z ) => data.water.some( ( w ) => inRing( w[ 0 ], x, z ) );
	const inRoad = ( x, z, m, but ) => segs.some( ( s ) => s !== but && toLine( s.a, s.b, x, z ) < s.w / 2 + m );
	const out = { walks: [], parking: [], trees: [], lamps: [], benches: [], bins: [], corners: [], start: null }, apart = ( l, x, z, d ) => l.every( ( q ) => Math.hypot( q[ 0 ] - x, q[ 1 ] - z ) >= d );
	const order = segs.filter( ( s ) => WALKED.has( s.k ) ).sort( ( p, q ) => Math.hypot( p.a[ 0 ] + p.b[ 0 ], p.a[ 1 ] + p.b[ 1 ] ) - Math.hypot( q.a[ 0 ] + q.b[ 0 ], q.a[ 1 ] + q.b[ 1 ] ) );
	for ( const s of order ) {

		const L = Math.hypot( s.b[ 0 ] - s.a[ 0 ], s.b[ 1 ] - s.a[ 1 ] ); if ( L < 6 ) continue;
		const ux = ( s.b[ 0 ] - s.a[ 0 ] ) / L, uz = ( s.b[ 1 ] - s.a[ 1 ] ) / L;
		for ( const side of [ 1, - 1 ] ) {

			const at = ( d, off ) => [ s.a[ 0 ] + ux * d - uz * side * off, s.a[ 1 ] + uz * d + ux * side * off ], turn = Math.round( Math.atan2( uz * side, - ux * side ) * 180 / Math.PI ); // turn: facing the road (a person or bench; +z is forward)
			let run = null; const end = () => { if ( run && Math.hypot( run.at( - 1 )[ 0 ] - run[ 0 ][ 0 ], run.at( - 1 )[ 1 ] - run[ 0 ][ 1 ] ) >= 14 ) out.walks.push( [ run[ 0 ], run.at( - 1 ) ].map( ( p ) => p.map( r1 ) ) ); run = null; };
			for ( let d = 1; d <= L - 1; d += 2 ) {

				const [ x, z ] = at( d, s.w / 2 + 2 ); if ( Math.max( Math.abs( x ), Math.abs( z ) ) > reach || inWall( x, z, 0.7 ) || inRoad( x, z, 0.5, s ) || wet( x, z ) || ! apart( out.walks.flat(), x, z, 1.5 ) ) { end(); continue; }
				( run ||= [] ).push( [ x, z ] );

			}
			end();
			for ( let d = 4, i = 0; d <= L - 4; d += 2, i ++ ) {

				const [ x, z ] = at( d, s.w / 2 + 0.7 ); if ( Math.max( Math.abs( x ), Math.abs( z ) ) > reach || inRoad( x, z, 3, s ) || inWall( x, z, 1.2 ) || wet( x, z ) ) continue;
				if ( apart( out.lamps, x, z, 26 ) ) {

					out.lamps.push( [ r1( x ), r1( z ), turn ] );
					for ( const [ l, e, o ] of [ [ out.benches, d + 2.3, 1.1 ], [ out.bins, d - 1.6, 0.8 ] ] ) { const [ X, Z ] = at( e, s.w / 2 + o ); if ( e > 1 && e < L - 1 && ! inRoad( X, Z, 0.5, s ) && ! inWall( X, Z, 1 ) ) l.push( [ r1( X ), r1( Z ), turn ] ); } // beside the lamp, clear of the kerb and of the line people walk on

				} else if ( apart( out.trees, x, z, 9 ) && apart( out.lamps, x, z, 5 ) ) out.trees.push( [ r1( x ), r1( z ) ] );
				const [ cx, cz ] = at( d, s.w / 2 - 1.15 ); const ahead = s.o || ( side > 0 ) !== left ? 1 : - 1; if ( s.park[ side > 0 ? 'r' : 'l' ] && ! inRoad( cx, cz, 5, s ) && apart( out.parking, cx, cz, 7 ) ) out.parking.push( [ r1( cx ), r1( cz ), Math.round( Math.atan2( ux * ahead, uz * ahead ) * 180 / Math.PI ) ] ); // cars park the way they drive

			}

		}

	}
	for ( const w of out.walks ) for ( const p of w ) if ( apart( out.corners, p[ 0 ], p[ 1 ], 12 ) ) out.corners.push( p );
	// the player starts on a good long pavement near the middle, where shops are; everything else is listed from there outward
	const len = ( w ) => Math.hypot( w[ 1 ][ 0 ] - w[ 0 ][ 0 ], w[ 1 ][ 1 ] - w[ 0 ][ 1 ] ), on = ( w, t ) => [ w[ 0 ][ 0 ] + ( w[ 1 ][ 0 ] - w[ 0 ][ 0 ] ) * t, w[ 0 ][ 1 ] + ( w[ 1 ][ 1 ] - w[ 0 ][ 1 ] ) * t ]; let best = Infinity;
	for ( const w of out.walks ) for ( const t of [ 0.15, 0.35, 0.65, 0.85 ] ) for ( const to of w ) {

		const p = on( w, t ), far = Math.hypot( to[ 0 ] - p[ 0 ], to[ 1 ] - p[ 1 ] ); if ( far < len( w ) * 0.6 ) continue; // the long way
		const u = [ ( to[ 0 ] - p[ 0 ] ) / far, ( to[ 1 ] - p[ 1 ] ) / far ], seen = ( data.shops || [] ).filter( ( s ) => { const x = s.x - p[ 0 ], z = s.z - p[ 1 ], a = x * u[ 0 ] + z * u[ 1 ]; return a > 6 && a < 60 && Math.abs( x * u[ 1 ] - z * u[ 0 ] ) < 32; } ).length; // shops in view, not behind the player
		const c = Math.hypot( ...p ) - Math.min( 60, len( w ) ) * 0.7 - Math.min( 9, seen ) * 9; if ( c >= best ) continue; best = c; out.start = [ r1( p[ 0 ] ), r1( p[ 1 ] ), Math.round( Math.atan2( to[ 0 ] - p[ 0 ], to[ 1 ] - p[ 1 ] ) * 180 / Math.PI ) ];

	}
	const from = out.start || [ 0, 0 ], off = ( p ) => Math.hypot( p[ 0 ] - from[ 0 ], p[ 1 ] - from[ 1 ] ), clear = ( p ) => off( p ) > 2.5;
	const parked = ( p ) => out.parking.some( ( [ x, z, t ] ) => { const a = t * Math.PI / 180, dx = p[ 0 ] - x, dz = p[ 1 ] - z; return Math.abs( dx * Math.sin( a ) + dz * Math.cos( a ) ) < 3 && Math.abs( dx * Math.cos( a ) - dz * Math.sin( a ) ) < 1.6; } ); // a tree of the next street stood in a parked car
	for ( const k of [ 'trees', 'lamps', 'benches', 'bins' ] ) out[ k ] = out[ k ].filter( ( p ) => ! parked( p ) );
	for ( const k of [ 'parking', 'trees', 'lamps', 'benches', 'bins', 'corners' ] ) out[ k ] = out[ k ].filter( clear ).sort( ( a, b ) => off( a ) - off( b ) ).slice( 0, 40 );
	out.walks = out.walks.sort( ( a, b ) => toLine( ...a, ...from ) - toLine( ...b, ...from ) ).slice( 0, 16 );
	return out;

}

// ---- fronts: a wall picture and the same picture with some windows lit. cols x rows windows per picture; w x h metres each
const FRONTS = {
	glass: { cols: 8, rows: 8, w: 1.7, h: 3.9, lit: 0.2, rough: 0.28, metal: 0.35 }, office: { cols: 8, rows: 8, w: 3, h: 3.7, lit: 0.18, rough: 0.7, metal: 0 },
	stone: { cols: 8, rows: 8, w: 2.7, h: 3.5, lit: 0.2, rough: 0.88, metal: 0 }, home: { cols: 6, rows: 4, w: 3.6, h: 3.2, lit: 0.3, rough: 0.92, metal: 0 }, shop: { cols: 8, rows: 1, w: 4.6, h: SHOP, lit: 0.6, rough: 0.5, metal: 0 },
};
const SIGNS = [ [ 'CAFE', '#ff9a4a' ], [ 'BOOKS', '#ffd27a' ], [ 'TACOS', '#ff5a4a' ], [ 'RECORDS', '#7ab8ff' ], [ 'FLOWERS', '#ff8fc0' ], [ 'BAKERY', '#ffc27a' ], [ 'LAUNDRY', '#8fe0ff' ], [ 'DINER', '#ff4f6d' ], [ 'PHARMACY', '#6de08a' ], [ 'BARBER', '#e8f0ff' ], [ 'NOODLES', '#ffb03a' ] ];
/** A lit window: not a flat bright field but a room behind it, with a ceiling lamp, darker low down, curtains or shelves. */
function room( n, rnd, kind, warm, X, Y, w, h ) {

	n.save(); n.beginPath(); n.rect( X, Y, w, h ); n.clip(); n.globalAlpha = 0.4 + rnd() * 0.5; const s = n.createLinearGradient( 0, Y, 0, Y + h ); s.addColorStop( 0, warm ); s.addColorStop( 0.35, '#b98a58' ); s.addColorStop( 1, '#4a3524' ); n.fillStyle = kind === 'glass' || kind === 'office' ? warm : s; n.fillRect( X, Y, w, h );
	if ( kind === 'glass' || kind === 'office' ) { n.fillStyle = 'rgba(60,52,46,.55)'; n.fillRect( X, Y + h * 0.3, w, h * 0.7 ); n.fillStyle = 'rgba(0,0,0,.55)'; for ( let i = 0; i < 3; i ++ ) n.fillRect( X + w * rnd(), Y + h * ( 0.6 + rnd() * 0.15 ), w * 0.2, h ); }
	else if ( kind === 'shop' ) { for ( let i = 0; i < 5; i ++ ) { const x = X + w * ( 0.1 + i * 0.2 ), g = n.createRadialGradient( x, Y + 3, 0, x, Y + 3, h * 0.6 ); g.addColorStop( 0, 'rgba(255,240,210,.95)' ); g.addColorStop( 1, 'rgba(255,220,170,0)' ); n.fillStyle = g; n.fillRect( X, Y, w, h ); } n.fillStyle = 'rgba(18,12,8,.8)'; for ( let r = 0; r < 3; r ++ ) { const y = Y + h * ( 0.42 + r * 0.2 ); n.fillRect( X, y, w * 0.62, 1.5 ); for ( let x = X; x < X + w * 0.6; x += 4 + rnd() * 5 ) n.fillRect( x, y - h * ( 0.05 + rnd() * 0.09 ), 2 + rnd() * 4, h * 0.14 ); } n.fillStyle = 'rgba(8,6,5,.9)'; n.fillRect( X + w * 0.655, Y, 3, h ); if ( rnd() < 0.7 ) { const x = X + w * ( 0.15 + rnd() * 0.4 ); n.beginPath(); n.arc( x, Y + h * 0.5, h * 0.055, 0, 7 ); n.fill(); n.fillRect( x - h * 0.08, Y + h * 0.56, h * 0.16, h * 0.5 ); } }
	else { const x = X + w * ( 0.25 + rnd() * 0.5 ), g = n.createRadialGradient( x, Y + h * 0.18, 0, x, Y + h * 0.18, w * 0.8 ); g.addColorStop( 0, 'rgba(255,238,205,.9)' ); g.addColorStop( 1, 'rgba(255,220,170,0)' ); n.fillStyle = g; n.fillRect( X, Y, w, h ); n.fillStyle = 'rgba(150,96,60,.75)'; const c = w * ( 0.08 + rnd() * 0.22 ); n.fillRect( X, Y, c, h ); n.fillRect( X + w - c, Y, c, h ); n.fillStyle = 'rgba(10,8,6,.85)'; if ( kind === 'home' ) n.fillRect( X + w / 2 - 1, Y, 2, h ); else n.fillRect( X, Y + h / 2 - 1, w, 2 ); }
	n.restore();

}
/** Where the glass is in one window's part of the wall: left and right, above, below. */
const HOLES = { glass: [ 0.05, 0.05, 0.16 ], office: [ 0.08, 0.2, 0.24 ], stone: [ 0.26, 0.18, 0.24 ], home: [ 0.3, 0.22, 0.34 ], shop: [ 0.05, 0.3, 0.1 ] };
const GONE = new WeakMap(), DETAIL = new WeakMap(); // place -> what js/street-detail.js needs of its walls and roads
function front( THREE, kind, seed, plain = false ) { // plain: shop fronts without made-up names, because the place has real ones

	const F = FRONTS[ kind ], rnd = seeded( seed ), pic = () => { const c = document.createElement( 'canvas' ); c.width = kind === 'shop' ? PX * 2 : PX; c.height = kind === 'shop' ? PX / 4 : PX; return c; }, day = pic(), night = pic(), g = day.getContext( '2d' ), n = night.getContext( '2d' ), W = day.width / F.cols, H = day.height / F.rows;
	g.fillStyle = '#fff'; g.fillRect( 0, 0, day.width, PX ); n.fillStyle = '#000'; n.fillRect( 0, 0, day.width, PX );
	if ( kind === 'stone' || kind === 'home' ) for ( let y = 0, r = 0; y < PX; y += 4, r ++ ) for ( let x = r % 2 ? - 5 : 0; x < PX; x += 10 ) { const v = kind === 'home' ? 226 + rnd() * 29 | 0 : 178 + rnd() * 77 | 0; g.fillStyle = `rgb(${ v },${ v },${ v })`; g.fillRect( x, y, 9, 3 ); } // courses
	for ( let i = 0; i < 2600; i ++ ) { const v = 205 + rnd() * 50 | 0; g.fillStyle = `rgba(${ v },${ v },${ v },.35)`; g.fillRect( rnd() * PX, rnd() * PX, 1 + rnd() * 5, 1 + rnd() * 3 ); } // the wall is not one flat colour
	for ( let r = 0; r < F.rows; r ++ ) for ( let c = 0; c < F.cols; c ++ ) {

		const x = c * W, y = r * H, [ mx, top, low ] = HOLES[ kind ], X = x + W * mx, Y = y + H * top, w = W * ( 1 - 2 * mx ), h = H * ( 1 - top - low ), v = rnd();
		const s = g.createLinearGradient( 0, Y, 0, Y + h ), t = 34 + v * 26 | 0; s.addColorStop( 0, `rgb(${ t + 26 },${ t + 40 },${ t + 54 })` ); s.addColorStop( 1, `rgb(${ t },${ t + 8 },${ t + 15 })` );
		if ( kind !== 'glass' ) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect( X - 2, Y - 2, w + 4, h + 3 ); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect( X - 3, Y + h, w + 6, 3 ); }
		g.fillStyle = s; g.fillRect( X, Y, w, h );
		if ( kind !== 'glass' && v > 0.55 ) { g.fillStyle = 'rgba(225,218,205,.55)'; g.fillRect( X, Y, w, h * ( 0.2 + rnd() * 0.5 ) ); } // a blind
		g.fillStyle = 'rgba(20,22,24,.8)'; if ( kind === 'office' || kind === 'home' ) g.fillRect( X + w / 2 - 1, Y, 2, h ); if ( kind === 'stone' ) g.fillRect( X, Y + h / 2 - 1, w, 2 );
		if ( kind === 'shop' ) { g.fillStyle = [ '#6d2f2b', '#2f4a3d', '#2c3f58', '#5a4a33' ][ c % 4 ]; g.fillRect( x + W * 0.03, y + H * 0.09, W * 0.94, H * 0.17 ); g.fillStyle = 'rgba(20,22,24,.9)'; g.fillRect( X + w * 0.66, Y, 2, h ); g.fillRect( X + w * 0.96, Y, 3, h ); }
		if ( rnd() < F.lit ) { const warm = [ '#ffd6a0', '#ffe6c4', '#ffc987', '#e9efff' ][ rnd() * 4 | 0 ]; room( n, rnd, kind, warm, X, Y, w, h ); }
		if ( kind === 'shop' && ! plain ) { const [ word, colour ] = SIGNS[ ( seed + c * 3 ) % SIGNS.length ], font = `bold ${ H * 0.125 | 0 }px Arial, sans-serif`; for ( const q of [ g, n ] ) { q.font = font; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = q === g ? '#f2ead8' : colour; if ( q === n ) { q.shadowColor = colour; q.shadowBlur = 9; } q.fillText( word, x + W / 2, y + H * 0.18, W * 0.8 ); q.shadowBlur = 0; } }

	}
	const tex = ( c ) => { const t = new THREE.CanvasTexture( c ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t; };
	const m = new THREE.MeshStandardMaterial( { map: tex( day ), emissiveMap: tex( night ), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: F.rough, metalness: F.metal } ); m.name = 'front_' + kind; m.userData.night = kind === 'shop' ? 0.75 : 0.7; return m; // userData.night: how bright after dark (js/real-look.js)

}
const GROUND = { // metres one picture covers, and how to draw it
	pavement: [ 6, ( g, rnd ) => { g.fillStyle = '#fff'; g.fillRect( 0, 0, 512, 512 ); for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 4; j ++ ) { const v = 222 + rnd() * 33 | 0; g.fillStyle = `rgb(${ v },${ v },${ v - 3 })`; g.fillRect( i * 128 + 1, j * 128 + 1, 126, 126 ); } for ( let i = 0; i < 5000; i ++ ) { g.fillStyle = `rgba(60,55,50,${ rnd() * 0.12 })`; g.fillRect( rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2 ); } g.strokeStyle = 'rgba(70,66,60,.75)'; g.lineWidth = 2; for ( let i = 0; i < 4; i ++ ) { g.strokeRect( i * 128, - 5, 128, 522 ); g.strokeRect( - 5, i * 128, 522, 128 ); } for ( let i = 0; i < 22; i ++ ) { g.fillStyle = `rgba(35,32,30,${ 0.15 + rnd() * 0.3 })`; g.beginPath(); g.arc( rnd() * 512, rnd() * 512, 1.5 + rnd() * 2, 0, 7 ); g.fill(); } } ],
	road: [ 9, ( g, rnd ) => { g.fillStyle = '#dcdcdc'; g.fillRect( 0, 0, 512, 512 ); for ( let i = 0; i < 26000; i ++ ) { const v = 120 + rnd() * 135 | 0; g.fillStyle = `rgba(${ v },${ v },${ v },.5)`; g.fillRect( rnd() * 512, rnd() * 512, 1 + rnd(), 1 + rnd() ); } g.strokeStyle = 'rgba(20,20,22,.55)'; for ( let i = 0; i < 7; i ++ ) { let x = rnd() * 512, y = rnd() * 512; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo( x, y ); for ( let k = 0; k < 9; k ++ ) g.lineTo( x += rnd() * 50 - 25, y += rnd() * 50 - 12 ); g.stroke(); } } ],
};
function groundPicture( THREE, what ) { const [ m, draw ] = GROUND[ what ], c = document.createElement( 'canvas' ); c.width = c.height = 512; draw( c.getContext( '2d' ), seeded( 77 ) ); const t = new THREE.CanvasTexture( c ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set( 1 / m, 1 / m ); t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t; }
const TINT = { glass: [ '#8fa3b3', '#a9b4ba', '#7d8d9b', '#b7bdc0' ], office: [ '#c9c3b8', '#b3aca0', '#d6d0c5', '#9da1a3' ], stone: [ '#b98f72', '#c7b092', '#d8c9ae', '#a37a62', '#cfc4b4' ], home: [ '#e6d9c2', '#d9b99a', '#c8d1cf', '#efe6d6', '#d8a88c', '#b9c6b4' ] };
const kindOf = ( h ) => ( h > 75 ? 'glass' : h > 28 ? 'office' : h > 9 ? 'stone' : 'home' );

const short = ( n ) => n.replace( /\b(Street|Avenue|Boulevard|Place|North|South|East|West|Drive|Road)\b/g, ( w ) => ( { Street: 'St', Avenue: 'Ave', Boulevard: 'Blvd', Place: 'Pl', North: 'N', South: 'S', East: 'E', West: 'W', Drive: 'Dr', Road: 'Rd' } )[ w ] );
const bays = ( L ) => Math.max( 1, Math.round( L / FRONTS.shop.w ) ), LOW = 3.4, END = [ - 0.47, - 0.24, 0, 0.24, 0.47 ]; // shop windows on a wall of L metres; the lowest building that can be a shop

/**
 * Which shop of the map stands at which shop window: Map "building,edge" -> [ { i: window, n: name, shop } ]. A shop goes to the building it lies in,
 * else to a wall within 12 m, on the wall nearest to its point that looks at a street and is not behind another house. When that is not clear it gets no sign: a wrong name is worse than none.
 */
export function matchShops( data, faces, twice = doubleWalls( data.buildings ) ) {

	const out = new Map(), why = { no_wall: 0, taken: 0 }, box = data.buildings.map( ( b ) => { const x = b.p[ 0 ].map( ( p ) => p[ 0 ] ), z = b.p[ 0 ].map( ( p ) => p[ 1 ] ); return [ Math.min( ...x ), Math.max( ...x ), Math.min( ...z ), Math.max( ...z ) ]; } );
	const inside = ( bi, x, z ) => { const b = box[ bi ], r = data.buildings[ bi ].p; return x >= b[ 0 ] && x <= b[ 1 ] && z >= b[ 2 ] && z <= b[ 3 ] && inRing( r[ 0 ], x, z ) && ! r.slice( 1 ).some( ( h ) => inRing( h, x, z ) ); };
	const walls = []; data.buildings.forEach( ( b, bi ) => { if ( b.y || b.h < LOW ) return; const r = b.p[ 0 ]; r.forEach( ( p, i ) => { const q = r[ ( i + 1 ) % r.length ], L = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ); if ( L < 3.5 || b.open?.[ 0 ]?.includes( i ) || twice.get( `${ bi },0,${ i }` ) === 'skip' ) return; const n = [ ( q[ 1 ] - p[ 1 ] ) / L, - ( q[ 0 ] - p[ 0 ] ) / L ]; const f = + faces( ( p[ 0 ] + q[ 0 ] ) / 2 + n[ 0 ] * 4, ( p[ 1 ] + q[ 1 ] ) / 2 + n[ 1 ] * 4 ); if ( f ) walls.push( { f, bi, key: `${ bi },${ i }`, p, L, d: [ ( q[ 0 ] - p[ 0 ] ) / L, ( q[ 1 ] - p[ 1 ] ) / L ], n, k: bays( L ) } ); } ); } );
	const jobs = []; for ( const s of data.shops || [] ) {

		const home = new Set( data.buildings.flatMap( ( b, bi ) => ( ! b.y && inside( bi, s.x, s.z ) ? [ bi ] : [] ) ) ); let best = null;
		for ( const w of walls ) { if ( home.size && ! home.has( w.bi ) ) continue; const x = s.x - w.p[ 0 ], z = s.z - w.p[ 1 ], t = x * w.d[ 0 ] + z * w.d[ 1 ], o = x * w.n[ 0 ] + z * w.n[ 1 ], far = Math.abs( o ); if ( t < - 0.5 || t > w.L + 0.5 || far > ( home.size ? 25 : 12 ) || ( home.size ? o > 0.5 : o < - 0.5 ) ) continue; if ( ! best || far * w.f < best.far ) best = { s, w, t, far: far * w.f }; }
		if ( best ) jobs.push( best ); else why.no_wall ++;

	}
	for ( const { s, w, t } of jobs.sort( ( a, b ) => a.far - b.far ) ) {

		const l = out.get( w.key ) || [], at = Math.max( 0, Math.min( w.k - 1, Math.floor( t / w.L * w.k ) ) ), side = t / w.L * w.k - at > 0.5 ? 1 : - 1;
		const i = [ at, at + side, at - side ].find( ( i ) => { if ( i < 0 || i >= w.k || l.some( ( e ) => e.i === i ) ) return false; const u = ( i + 0.5 ) / w.k * w.L, x = w.p[ 0 ] + w.d[ 0 ] * u + w.n[ 0 ] * 1.5, z = w.p[ 1 ] + w.d[ 1 ] * u + w.n[ 1 ] * 1.5; return ! data.buildings.some( ( b, bi ) => b.y < 3.2 && ( inside( bi, x, z ) || END.some( ( e ) => inside( bi, x + w.d[ 0 ] * e * w.L / w.k - w.n[ 0 ] * 1.35, z + w.d[ 1 ] * e * w.L / w.k - w.n[ 1 ] * 1.35 ) ) ) ); } ); // the whole board is free: no end of it inside the house next door
		if ( i === undefined ) { why.taken ++; continue; } l.push( { i, n: s.n, shop: s } ); out.set( w.key, l );

	}
	return Object.assign( out, { why } );

}
/** Boards with the real names, over the shop windows: one mesh, one picture. Plain letters only: the logos belong to the shops. */
const BOARDS = [ [ '#1d1d1f', '#f2efe6' ], [ '#20372c', '#e6cf8a' ], [ '#f3f1ea', '#1d1d1d' ], [ '#7d2620', '#faf3e3' ], [ '#233147', '#f0e8d2' ], [ '#f5e9c9', '#7a1d1d' ], [ '#1f5a5a', '#faf7f0' ], [ '#3b2a24', '#f0d9a8' ] ];
const TYPES = [ '700 #px "Helvetica Neue", Arial, sans-serif', '700 #px Georgia, "Times New Roman", serif', '600 #px "Trebuchet MS", Verdana, sans-serif', '700 #px "Arial Narrow", Arial, sans-serif' ], CW = 512, CH = 84;
function shopSigns( THREE, boards ) { // one sheet for the 192 names nearest the start, two more further out

	boards.sort( ( a, b ) => Math.hypot( ...a.at ) - Math.hypot( ...b.at ) ); const all = [ ...new Set( boards.map( ( b ) => b.n ) ) ];
	return [ 0, 1, 2 ].flatMap( ( i ) => { const l = all.slice( i * 192, i * 192 + 192 ), m = l.length ? signSheet( THREE, boards, l ) : []; if ( i ) for ( const o of m ) o.name += '_' + ( i + 1 ); return m; } );

}
function signSheet( THREE, boards, names ) {

	const rows = Math.ceil( names.length / 4 ), c = document.createElement( 'canvas' ), P = { p: [], n: [], u: [] }; c.width = CW * 4; c.height = rows * CH;
	const g = c.getContext( '2d' ); g.textAlign = 'center'; g.textBaseline = 'middle';
	names.forEach( ( n, i ) => {

		const X = i % 4 * CW, Y = ( i / 4 | 0 ) * CH, h = [ ...n ].reduce( ( s, l ) => ( s * 31 + l.codePointAt( 0 ) ) >>> 0, 7 ), [ back, ink ] = BOARDS[ h % BOARDS.length ], type = TYPES[ ( h >>> 4 ) % TYPES.length ];
		g.fillStyle = back; g.fillRect( X, Y, CW, CH ); g.strokeStyle = ink; g.globalAlpha = 0.35; g.lineWidth = 2; g.strokeRect( X + 6, Y + 6, CW - 12, CH - 12 ); g.globalAlpha = 1; g.fillStyle = ink;
		const fit = ( t, z ) => { do g.font = type.replace( '#', z ); while ( g.measureText( t ).width > CW - 44 && -- z > 12 ); return z; }, w = n.split( ' ' ); let lines = [ n ], z = fit( n, 52 );
		if ( z < 34 && w.length > 1 ) { const two = w.slice( 1 ).map( ( _, j ) => [ w.slice( 0, j + 1 ).join( ' ' ), w.slice( j + 1 ).join( ' ' ) ] ).sort( ( a, b ) => Math.max( a[ 0 ].length, a[ 1 ].length ) - Math.max( b[ 0 ].length, b[ 1 ].length ) )[ 0 ], y = Math.min( ...two.map( ( t ) => fit( t, 33 ) ) ); if ( y > z ) { lines = two; z = y; } }
		g.font = type.replace( '#', z ); lines.forEach( ( t, j ) => g.fillText( t, X + CW / 2, Y + CH / 2 + 2 + ( lines.length > 1 ? ( j - 0.5 ) * 35 : 0 ), CW - 30 ) );

	} );
	for ( const b of boards ) { const i = names.indexOf( b.n ); if ( i < 0 ) continue; const u0 = ( i % 4 + 0.004 ) / 4, u1 = ( i % 4 + 0.996 ) / 4, v1 = 1 - ( ( i / 4 | 0 ) + 0.02 ) / rows, v0 = 1 - ( ( i / 4 | 0 ) + 0.98 ) / rows, [ p, q ] = b.ends, put = ( e, y, u, v ) => { P.p.push( e[ 0 ], y, e[ 1 ] ); P.n.push( b.out[ 0 ], 0, b.out[ 1 ] ); P.u.push( u, v ); }; for ( const [ e, up ] of [ [ p, 0 ], [ p, 1 ], [ q, 1 ], [ p, 0 ], [ q, 1 ], [ q, 0 ] ] ) put( e, up ? b.y1 : b.y0, e === p ? u1 : u0, up ? v1 : v0 ); } // right to left, as the wall runs: see the shop fronts
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const geo = new THREE.BufferGeometry(); for ( const [ k, l, s ] of [ [ 'position', P.p, 3 ], [ 'normal', P.n, 3 ], [ 'uv', P.u, 2 ] ] ) geo.setAttribute( k, new THREE.Float32BufferAttribute( l, s ) );
	const m = new THREE.Mesh( geo, new THREE.MeshStandardMaterial( { name: 'place_shop_signs', map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55 } ) ); m.name = 'place_shop_signs'; m.material.userData.night = 0.6; m.receiveShadow = true; m.userData.surface = 'building'; return [ m ];

}

/** Signs with the real street names, on the corners nearest the middle. */
function streetSigns( THREE, data, meets ) {

	const named = data.named || [], to = ( l, x, z ) => Math.min( ...l.p.slice( 1 ).map( ( b, i ) => toLine( l.p[ i ], b, x, z ) ) ), names = [], P = { p: [], n: [], u: [] }, poles = [], SHEET = 39;
	const list = meets.filter( ( n ) => n.w > 8 ).sort( ( a, b ) => Math.hypot( ...a.at ) - Math.hypot( ...b.at ) ).slice( 0, 60 );
	for ( const n of list ) {

		const arms = []; for ( const m of n.arms ) { const q = [ n.at[ 0 ] + m.d[ 0 ] * Math.min( 14, m.len * 0.6 ), n.at[ 1 ] + m.d[ 1 ] * Math.min( 14, m.len * 0.6 ) ], l = named.map( ( e ) => [ to( e, ...q ), e.n ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] )[ 0 ]; if ( l && l[ 0 ] < 5 && ! arms.some( ( a ) => a.n === l[ 1 ] ) ) arms.push( { n: l[ 1 ], d: m.d, w: m.w } ); }
		if ( arms.length < 2 ) continue; const [ a, b ] = arms, x = n.at[ 0 ] + a.d[ 0 ] * ( b.w / 2 + 0.9 ) + b.d[ 0 ] * ( a.w / 2 + 0.9 ), z = n.at[ 1 ] + a.d[ 1 ] * ( b.w / 2 + 0.9 ) + b.d[ 1 ] * ( a.w / 2 + 0.9 ); poles.push( [ x, z ] );
		arms.slice( 0, 2 ).forEach( ( m, i ) => { let k = names.indexOf( m.n ); if ( k < 0 ) { if ( names.length >= SHEET ) return; k = names.push( m.n ) - 1; } const y = 3.05 + i * 0.3, h = 0.13, l = 0.62, v0 = 1 - ( k + 1 ) / SHEET, v1 = 1 - k / SHEET; for ( const s of [ 1, - 1 ] ) { const nx = - m.d[ 1 ] * s, nz = m.d[ 0 ] * s, rx = nz, rz = - nx, c = ( e, f ) => [ x + rx * e * l + nx * 0.02, y + f * h, z + rz * e * l + nz * 0.02 ]; for ( const [ e, f ] of [ [ - 1, - 1 ], [ 1, - 1 ], [ 1, 1 ], [ - 1, - 1 ], [ 1, 1 ], [ - 1, 1 ] ] ) { P.p.push( ...c( e, f ) ); P.n.push( nx, 0, nz ); P.u.push( ( e + 1 ) / 2, f > 0 ? v1 : v0 ); } } } );

	}
	if ( ! poles.length ) return [];
	const c = document.createElement( 'canvas' ); c.width = 512; c.height = SHEET * 104; const g = c.getContext( '2d' ); g.textAlign = 'center'; g.textBaseline = 'middle';
	names.forEach( ( n, i ) => { g.fillStyle = '#12418a'; g.fillRect( 0, i * 104, 512, 104 ); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect( 7, i * 104 + 7, 498, 90 ); g.fillStyle = '#fff'; const s = short( n ); let z = 62; do g.font = `600 ${ z -= 3 }px "Arial Narrow", Arial, sans-serif`; while ( g.measureText( s ).width > 460 && z > 20 ); g.fillText( s, 256, i * 104 + 55 ); } );
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const geo = new THREE.BufferGeometry(); for ( const [ k, l, s ] of [ [ 'position', P.p, 3 ], [ 'normal', P.n, 3 ], [ 'uv', P.u, 2 ] ] ) geo.setAttribute( k, new THREE.Float32BufferAttribute( l, s ) );
	const signs = new THREE.Mesh( geo, new THREE.MeshStandardMaterial( { name: 'place_signs', map: t, roughness: 0.5 } ) ), pole = new THREE.InstancedMesh( new THREE.CylinderGeometry( 0.04, 0.05, 3.55, 8 ).translate( 0, 1.775, 0 ), new THREE.MeshStandardMaterial( { name: 'place_poles', color: '#6d7275', roughness: 0.5, metalness: 0.6 } ), poles.length ), m = new THREE.Matrix4(); signs.name = 'place_signs'; pole.name = 'place_sign_poles';
	poles.forEach( ( p, i ) => pole.setMatrixAt( i, m.makeTranslation( p[ 0 ], 0, p[ 1 ] ) ) ); for ( const o of [ signs, pole ] ) { o.castShadow = o.receiveShadow = true; o.userData.surface = 'building'; } return [ signs, pole ];

}

export function buildPlace( THREE = THREE_, data, { name = 'place' } = {} ) {

	const group = new THREE.Group(), bins = new Map(), rnd = seeded( 11 ), col = new THREE.Color(), R = data.radius; group.name = name;
	const bin = ( what, x, z, cut = true ) => { const k = what + ( cut ? `_${ cell( x, z ) }` : '' ); let b = bins.get( k ); if ( ! b ) bins.set( k, b = { what, k, p: [], n: [], u: [], c: [] } ); return b; };
	const tri = ( b, pts, n, uv, c ) => { for ( let i = 0; i < pts.length; i ++ ) { b.p.push( ...pts[ i ] ); b.n.push( ...n ); if ( uv ) b.u.push( ...uv[ i ] ); if ( c ) b.c.push( c.r, c.g, c.b ); } };
	const fill = ( b, rings, y, c, dir ) => { const v = rings.map( ( r ) => r.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) ) ), f = v.flat(); for ( const t of THREE.ShapeUtils.triangulateShape( v[ 0 ], v.slice( 1 ) ) ) { const q = t.map( ( i ) => [ f[ i ].x, y, f[ i ].y ] ), up = ( q[ 1 ][ 2 ] - q[ 0 ][ 2 ] ) * ( q[ 2 ][ 0 ] - q[ 0 ][ 0 ] ) - ( q[ 1 ][ 0 ] - q[ 0 ][ 0 ] ) * ( q[ 2 ][ 2 ] - q[ 0 ][ 2 ] ); tri( b, up > 0 ? q : [ q[ 0 ], q[ 2 ], q[ 1 ] ], [ 0, 1, 0 ], dir && ( up > 0 ? q : [ q[ 0 ], q[ 2 ], q[ 1 ] ] ).map( ( e ) => [ e[ 0 ] * dir[ 0 ] + e[ 2 ] * dir[ 1 ], e[ 2 ] * dir[ 0 ] - e[ 0 ] * dir[ 1 ] ] ), c ); } }; // dir: the picture runs along the street

	// buildings
	const streets = data.roads.filter( ( r ) => WALKED.has( r.k ) || r.k === 'pedestrian' ).flatMap( ( r ) => r.p.slice( 1 ).map( ( b, i ) => [ r.p[ i ], b, ROAD[ r.k ] || 6, /minor|service/.test( r.k ) ? 1 : 0.7 ] ) ).concat( ( data.paths || [] ).filter( ( r ) => r.street ).flatMap( ( r ) => r.p.slice( 1 ).map( ( b, i ) => [ r.p[ i ], b, 8, 0.5 ] ) ) ); // the last number: a shop has its door on the promenade or the main street before the alley behind
	const twice = doubleWalls( data.buildings ), grid = new Map(), onStreet = ( x, z ) => ( grid.get( Math.floor( x / 40 ) + ',' + Math.floor( z / 40 ) ) || [] ).reduce( ( m, s ) => ( ( ! m || s[ 3 ] < m ) && toLine( s[ 0 ], s[ 1 ], x, z ) < s[ 2 ] / 2 + 9 ? s[ 3 ] : m ), 0 ), shops = ( streets.forEach( ( s ) => { const m = s[ 2 ] / 2 + 9, c = ( v ) => Math.floor( v / 40 ); for ( let i = c( Math.min( s[ 0 ][ 0 ], s[ 1 ][ 0 ] ) - m ); i <= c( Math.max( s[ 0 ][ 0 ], s[ 1 ][ 0 ] ) + m ); i ++ ) for ( let j = c( Math.min( s[ 0 ][ 1 ], s[ 1 ][ 1 ] ) - m ); j <= c( Math.max( s[ 0 ][ 1 ], s[ 1 ][ 1 ] ) + m ); j ++ ) { const k = i + ',' + j; let l = grid.get( k ); if ( ! l ) grid.set( k, l = [] ); l.push( s ); } } ), matchShops( data, onStreet, twice ) ), boards = [], real = shops.size > 0, sides = [];
	for ( const [ bi, b0 ] of data.buildings.entries() ) {

		const b = { ...b0, h: b0.h + ( bi % 13 ) * 0.03 }; // equal roofs of neighbours that overlap on the map: never at exactly the same height
		const kind = kindOf( b.h ), F = FRONTS[ kind ], c0 = b.p[ 0 ][ 0 ], tint = col.set( b.c || TINT[ kind ][ rnd() * TINT[ kind ].length | 0 ] ).clone(), shift = rnd() * F.cols | 0, up = rnd() * F.rows | 0;
		b.p.forEach( ( ring, ri ) => {

			let run = shift; const open = new Set( b.open?.[ ri ] || [] );
			for ( let i = 0; i < ring.length; i ++ ) {

				let p = ring[ i ], q = ring[ ( i + 1 ) % ring.length ]; const L = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ), dbl = twice.get( `${ bi },${ ri },${ i }` ); if ( L < 0.05 || open.has( i ) || dbl === 'skip' ) continue;
				const n = [ ( q[ 1 ] - p[ 1 ] ) / L, 0, - ( q[ 0 ] - p[ 0 ] ) / L ]; if ( dbl ) { p = [ p[ 0 ] + n[ 0 ] * dbl, p[ 1 ] + n[ 2 ] * dbl ]; q = [ q[ 0 ] + n[ 0 ] * dbl, q[ 1 ] + n[ 2 ] * dbl ]; }
				const mx = ( p[ 0 ] + q[ 0 ] ) / 2, mz = ( p[ 1 ] + q[ 1 ] ) / 2;
				const wall = ( what, y0, y1, u0, u1, v0, v1, c ) => tri( bin( what, c0[ 0 ], c0[ 1 ] ), [ [ p[ 0 ], y0, p[ 1 ] ], [ p[ 0 ], y1, p[ 1 ] ], [ q[ 0 ], y1, q[ 1 ] ], [ p[ 0 ], y0, p[ 1 ] ], [ q[ 0 ], y1, q[ 1 ] ], [ q[ 0 ], y0, q[ 1 ] ] ], n, [ [ u0, v0 ], [ u0, v1 ], [ u1, v1 ], [ u0, v0 ], [ u1, v1 ], [ u1, v0 ] ], c );
				const signs = ri === 0 && shops.get( `${ bi },${ i }` ), shop = signs || ( ! b.y && b.h >= 5.5 && L >= 3.5 && ri === 0 && onStreet( mx + n[ 0 ] * 4, mz + n[ 2 ] * 4 ) ), top = b.h < 5.5 ? b.h : SHOP, low = shop ? top : b.y; // a low shop is a shop front up to its roof
				if ( shop ) { const k = bays( L ), s = run * 3 % 8; wall( 'shop', 0, top, ( s + k ) / 8, s / 8, 0, 1, tint ); } // from right to left, or the signs are in mirror writing
				for ( const e of signs || [] ) { const k = bays( L ), W = L / k * 0.94, at = ( d ) => [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * d / L + n[ 0 ] * 0.08, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * d / L + n[ 2 ] * 0.08 ], mid = ( e.i + 0.5 ) * L / k; boards.push( { n: e.n, at: at( mid ), ends: [ at( mid - W / 2 ), at( mid + W / 2 ) ], out: [ n[ 0 ], n[ 2 ] ], y0: top * 0.735, y1: top * 0.915 } ); }
				const wide = Math.max( L < F.w * 0.6 ? 0 : 1, Math.round( L / F.w ) ), tall = Math.max( 1, Math.round( ( b.h - low ) / F.h ) ); // whole windows only; a sliver of wall gets none
				if ( b.h - low > 0.05 ) wall( 'front_' + kind, low, b.h, run / F.cols, wide ? ( run + wide ) / F.cols : run / F.cols + 0.004, up / F.rows, ( up + tall ) / F.rows, tint ); run += wide;
				if ( ri === 0 && L > 1.2 ) sides.push( { p, q, n: [ n[ 0 ], n[ 2 ] ], y1: low, h: b.h, kind, bays: shop ? bays( L ) : 0, cols: wide, rows: tall, tint: tint.getHex(), shop: shop ? top : 0, street: !! ( shop || ( ! b.y && onStreet( mx + n[ 0 ] * 4, mz + n[ 2 ] * 4 ) ) ) } );
				if ( b.h > 4 && L > 0.5 ) { const e = bin( 'roof', c0[ 0 ], c0[ 1 ] ), H = b.h + ( kind === 'home' ? 0.35 : 0.9 ), g = col.copy( tint ).multiplyScalar( 0.86 ), o = kind === 'stone' ? 0.28 : 0.06, A = [ p[ 0 ] + n[ 0 ] * o, p[ 1 ] + n[ 2 ] * o ], B = [ q[ 0 ] + n[ 0 ] * o, q[ 1 ] + n[ 2 ] * o ], C = [ q[ 0 ] - n[ 0 ] * 0.25, q[ 1 ] - n[ 2 ] * 0.25 ], D = [ p[ 0 ] - n[ 0 ] * 0.25, p[ 1 ] - n[ 2 ] * 0.25 ], y = b.h - ( kind === 'stone' ? 0.5 : 0.05 ), quad = ( a, y0, c, y1, m ) => tri( e, [ [ a[ 0 ], y0, a[ 1 ] ], [ a[ 0 ], y1, a[ 1 ] ], [ c[ 0 ], y1, c[ 1 ] ], [ a[ 0 ], y0, a[ 1 ] ], [ c[ 0 ], y1, c[ 1 ] ], [ c[ 0 ], y0, c[ 1 ] ] ], m, null, g ); quad( A, y, B, H, n ); quad( C, b.h, D, H, [ - n[ 0 ], 0, - n[ 2 ] ] ); fill( e, [ [ A, B, C, D ] ], H, g ); } // the edge of the roof, on some a cornice

			}

		} );
		fill( bin( 'roof', c0[ 0 ], c0[ 1 ] ), b.p, b.h, col.set( kind === 'home' ? '#7c6f66' : '#6f7071' ).lerp( tint, 0.25 ) );

		// boxes on flat roofs: cooling, stairs
		const xs = b.p[ 0 ].map( ( p ) => p[ 0 ] ), zs = b.p[ 0 ].map( ( p ) => p[ 1 ] ), X0 = Math.min( ...xs ), X1 = Math.max( ...xs ), Z0 = Math.min( ...zs ), Z1 = Math.max( ...zs ), size = ( X1 - X0 ) * ( Z1 - Z0 );
		if ( b.h > 6 && size > 120 ) for ( let k = 0, n = Math.min( 7, size / 160 | 0 ) + 1; k < n; k ++ ) { const x = X0 + ( X1 - X0 ) * ( 0.15 + rnd() * 0.7 ), z = Z0 + ( Z1 - Z0 ) * ( 0.15 + rnd() * 0.7 ), w = 0.9 + rnd() * 1.6, d = 0.8 + rnd() * 1.2, h = 1 + rnd() * 1.6; if ( ! [ [ - w, - d ], [ w, - d ], [ w, d ], [ - w, d ] ].every( ( q ) => inRing( b.p[ 0 ], x + q[ 0 ], z + q[ 1 ] ) && ! b.p.slice( 1 ).some( ( r ) => inRing( r, x + q[ 0 ], z + q[ 1 ] ) ) ) ) continue; const e = bin( 'roof', c0[ 0 ], c0[ 1 ] ), g = col.set( [ '#9a9c9d', '#b4b3ae', '#83878a' ][ k % 3 ] ), c = [ [ x - w, z - d ], [ x + w, z - d ], [ x + w, z + d ], [ x - w, z + d ] ]; fill( e, [ c ], b.h + h, g ); c.forEach( ( p, i ) => { const q = c[ ( i + 1 ) % 4 ], L = Math.hypot( q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ] ), y0 = b.h, y1 = b.h + h; tri( e, [ [ p[ 0 ], y0, p[ 1 ] ], [ p[ 0 ], y1, p[ 1 ] ], [ q[ 0 ], y1, q[ 1 ] ], [ p[ 0 ], y0, p[ 1 ] ], [ q[ 0 ], y1, q[ 1 ] ], [ q[ 0 ], y0, q[ 1 ] ] ], [ ( q[ 1 ] - p[ 1 ] ) / L, 0, - ( q[ 0 ] - p[ 0 ] ) / L ], null, g ); } ); }

	}

	// ground, from the bottom up; every layer lies at the same height and is drawn over the one before, ahead of everything else and without a depth test, so nothing flickers however far away
	const cut = ( b, k ) => bin( b, k[ 0 ], k[ 1 ] );
	for ( const [ k, l ] of [ [ 'grass', data.green ], [ 'sand', data.sand ], [ 'water', data.water ] ] ) for ( const p of l ) fill( bin( k, 0, 0, false ), p, 0 );
	const ribbon = ( what, p, w, round = true ) => { for ( let i = 0; i + 1 < p.length; i ++ ) { const a = p[ i ], q = p[ i + 1 ], L = Math.hypot( q[ 0 ] - a[ 0 ], q[ 1 ] - a[ 1 ] ); if ( L < 0.01 ) continue; const u = [ ( q[ 0 ] - a[ 0 ] ) / L, ( q[ 1 ] - a[ 1 ] ) / L ], x = - u[ 1 ] * w / 2, z = u[ 0 ] * w / 2, dir = GROUND[ what ] && u; fill( cut( what, a ), [ [ [ a[ 0 ] - x, a[ 1 ] - z ], [ q[ 0 ] - x, q[ 1 ] - z ], [ q[ 0 ] + x, q[ 1 ] + z ], [ a[ 0 ] + x, a[ 1 ] + z ] ] ], 0, null, dir ); if ( round ) for ( const c of i ? [ q ] : [ a, q ] ) fill( cut( what, c ), [ Array.from( { length: 12 }, ( _, k ) => [ c[ 0 ] + Math.cos( k / 6 * Math.PI ) * w / 2, c[ 1 ] + Math.sin( k / 6 * Math.PI ) * w / 2 ] ) ], 0, null, dir ); } };
	for ( const r of data.roads ) { const w = ROAD[ r.k ]; if ( WALKED.has( r.k ) ) { ribbon( 'pavement', r.p, w + PAVE * 2 ); ribbon( 'kerb', r.p, w + 0.36 ); ribbon( 'gutter', r.p, w ); ribbon( 'road', r.p, w - 0.7 ); } else if ( PATHS[ r.k ] ) ribbon( 'pavement', r.p, PATHS[ r.k ] ); else if ( w ) ribbon( 'road', r.p, w ); }
	// lines, zebras and stop lines come from the same lanes that the traffic drives on (js/traffic-sim.js)
	const meets = crossings( data ), left = drivesLeft( data.lat, data.lon ), net = makeNetwork( data.roads, { width: ( k ) => ROAD[ k ], left } );
	for ( const e of net.edges ) { if ( e.k === 'minor' ) continue; const path = e.line; for ( const l of e.plan.lines ) for ( let d = e.cutA, k = 0; d < path.L - e.cutB - 0.5; d += 3, k ++ ) {

		const [ s, t ] = [ along( path, d ), along( path, Math.min( path.L - e.cutB, d + 3 ) ) ], at = ( q, o ) => [ q[ 0 ] - q[ 3 ] * o, q[ 1 ] + q[ 2 ] * o ]; if ( l.k === 'yellow' ) for ( const o of [ - 0.14, 0.14 ] ) ribbon( 'yellow', [ at( s, l.o + o ), at( t, l.o + o ) ], 0.11, false ); else if ( k % 4 === 0 ) ribbon( 'line', [ at( s, l.o ), at( t, l.o ) ], 0.12, false );

	} }
	for ( const j of net.junctions ) if ( j.ends.some( ( q ) => q.w > 8 ) ) for ( const m of j.ends ) { // on every arm: broad bars, and the line where cars stop

		if ( m.cut < 5.5 || m.e.L < m.cut + 3 ) continue; const at = ( d, o ) => [ m.at[ 0 ] + m.d[ 0 ] * d - m.d[ 1 ] * o, m.at[ 1 ] + m.d[ 1 ] * d + m.d[ 0 ] * o ], W = m.w - 1.4, d0 = m.cut - 4.1;
		for ( let o = - W / 2 + 0.3; o <= W / 2; o += 1.15 ) ribbon( 'line', [ at( d0, o ), at( d0 + 2.8, o ) ], 0.55, false );
		if ( m.ins.length ) { const o = m.ins.map( ( l ) => - l.o ), h = m.ins.length > 1 ? Math.abs( o[ 1 ] - o[ 0 ] ) / 2 : 1.5; ribbon( 'line', [ at( m.cut, Math.max( - W / 2, Math.min( ...o ) - h ) ), at( m.cut, Math.min( W / 2, Math.max( ...o ) + h ) ) ], 0.35, false ); }

	}

	const LOOK = { roof: [ '#ffffff', 0.95 ], sand: [ '#d9c79c', 1 ], grass: [ '#5d7443', 1 ], water: [ '#2b5566', 0.12 ], pavement: [ '#b3aea4', 0.93 ], kerb: [ '#c9c5bb', 0.9 ], gutter: [ '#2c2c2d', 0.95 ], road: [ '#4b4c4f', 0.92 ], yellow: [ '#d9a520', 0.75 ], line: [ '#dcdad2', 0.75 ] }, LAYER = [ 'grass', 'sand', 'water', 'pavement', 'kerb', 'gutter', 'road', 'yellow', 'line' ], mats = {};
	const material = ( what ) => ( mats[ what ] ||= LOOK[ what ] ? new THREE.MeshStandardMaterial( { name: 'place_' + what, color: LOOK[ what ][ 0 ], ...( GROUND[ what ] ? { map: groundPicture( THREE, what ) } : {} ), roughness: LOOK[ what ][ 1 ], vertexColors: what === 'roof', ...( LAYER.includes( what ) ? { depthWrite: false, depthTest: false } : {} ) } ) : front( THREE, what.replace( 'front_', '' ), 7 + Object.keys( mats ).length * 13, real ) );
	const base = new THREE.Mesh( ( data.hills ? new THREE.CircleGeometry( R * 1.5, 48 ) : new THREE.PlaneGeometry( 6000, 6000 ) ).rotateX( - Math.PI / 2 ), new THREE.MeshStandardMaterial( { name: 'place_ground', color: '#8f8a80', roughness: 1 } ) ); base.name = 'place_ground'; base.receiveShadow = true; base.userData.surface = 'road'; group.add( base );
	let triangles = 2;
	for ( const b of bins.values() ) {

		if ( ! b.p.length ) continue; const g = new THREE.BufferGeometry(), i = LAYER.indexOf( b.what ), attr = ( k, a, s ) => a.length && g.setAttribute( k, new THREE.Float32BufferAttribute( a, s ) ); attr( 'position', b.p, 3 ); attr( 'normal', b.n, 3 ); attr( 'uv', b.u, 2 ); attr( 'color', b.c, 3 ); g.computeBoundingSphere(); g.computeBoundingBox();
		const m = new THREE.Mesh( g, material( b.what ) ); m.name = 'place_' + b.k; m.receiveShadow = true; m.castShadow = i < 0; if ( i >= 0 ) m.renderOrder = - 20 + i; m.userData.surface = i < 0 ? 'building' : { line: 'road', yellow: 'road', kerb: 'road', gutter: 'road', pavement: 'road', sand: 'grass' }[ b.what ] || b.what; group.add( m ); triangles += b.p.length / 9;

	}
	base.renderOrder = - 30; group.add( ...streetSigns( THREE, data, meets ), ...shopSigns( THREE, boards ) ); const hills = makeHills( THREE, data ), marks = makeLandmarks( THREE, data ); if ( hills ) group.add( hills ); if ( marks.parts.length ) group.add( ...marks.parts );
	Object.assign( group.userData, { place: { name: data.name || null, lat: data.lat, lon: data.lon, radius: R, streets: data.names }, credit: data.credit, ...( hills ? { hills_credit: data.hills_credit } : {} ), landmarks: marks.names, spots: layStreets( data ), triangles, traffic: { left, width: ROAD, roads: data.roads.filter( ( r ) => WALKED.has( r.k ) && ! r.b ).map( ( r ) => ( { k: r.k, ...( r.o ? { o: true } : {} ), p: r.p.map( ( q ) => q.map( ( n ) => Math.round( n * 100 ) / 100 ) ) } ) ) }, label: ( ( n ) => ( ( data.named || [] ).some( ( w ) => short( w.n ).toLowerCase() === short( n ).toLowerCase() ) ? '' : n ) )( String( data.name || '' ).replace( /(^|\s)\S/g, ( c ) => c.toUpperCase() ) ), // no "Hollywood Boulevard" under "Hollywood Blvd"
		shops: boards.map( ( b ) => [ b.n, r1( b.at[ 0 ] + b.out[ 0 ] * 1.5 ), r1( b.at[ 1 ] + b.out[ 1 ] * 1.5 ) ] ), ways: [ ...( data.named || [] ), ...( data.paths || [] ).filter( ( w ) => w.street ) ].map( ( w ) => [ short( w.n ), ...w.p.flat().map( Math.round ) ] ) } ); // ways: for the street name on the screen (js/starter.js)
	group.traverse( ( o ) => { for ( const x of [].concat( o.material || [] ) ) if ( x.color ) x.userData.first = x.color.getHex(); } );
	DETAIL.set( group, { THREE, walls: sides, roads: data.roads.filter( ( r ) => WALKED.has( r.k ) && ! r.b ).map( ( r ) => ( { p: r.p, w: ROAD[ r.k ], main: r.k !== 'minor' } ) ) } );
	return group;

}

const FINE = { line: 330, yellow: 330, kerb: 260, gutter: 260 };
/** What nobody can see from here is not drawn: paint and kerbs far away; with the Low graphics also streets and houses beyond `reach`. Called a few times a second. */
export function sleepPlace( scene, camera, reach = Infinity, level = 'high' ) {

	const g = scene.children.find( ( o ) => o.userData.map ), p = camera.position, D = g && DETAIL.get( g );
	for ( const o of [ ...scene.children ] ) if ( o.name === 'place_detail' && o !== D?.made?.group ) GONE.get( o )?.(); // of a place that is not there any more
	if ( D ) { if ( ! D.made ) { D.made = makeDetail( D.THREE, { ...D, windows: HOLES } ); GONE.set( D.made.group, D.made.remove ); } if ( D.made.group.parent !== scene ) scene.add( D.made.group ); D.made.group.position.copy( g.position ); D.made.group.visible = g.visible; D.made.update( p.x - g.position.x, p.z - g.position.z, level ); } if ( ! g || g.userData.map.radius < 350 ) return; const up = Math.max( 0, p.y - 20 ) * 2;
	for ( const m of g.children ) { if ( ! /_-?\d+$/.test( m.name ) || ! m.geometry?.boundingSphere ) continue; const s = m.geometry.boundingSphere, far = Math.hypot( s.center.x - p.x, s.center.z - p.z ) - s.radius > Math.min( reach, FINE[ m.name.split( '_' )[ 1 ] ] || Infinity ) + up; if ( far === !! m.userData.asleep ) continue; if ( far ) { if ( ! m.visible ) continue; m.visible = false; m.userData.asleep = true; } else { m.visible = true; delete m.userData.asleep; } }

}
/** The map data of a place, small enough to be saved: walls and streets are made from it again (fillPlace). A saved scene or an exported game holds this, not its triangles. */
export const compact = ( data ) => JSON.parse( JSON.stringify( data, ( k, v ) => ( k === 'ok' || k === 'near' ? undefined : typeof v === 'number' && k !== 'lat' && k !== 'lon' ? Math.round( v * 100 ) / 100 : v ) ) );
/** Before saving: takes the parts out of the place. The function that comes back puts them in again. */
export function emptyPlace( scene ) {

	const g = scene.children.find( ( o ) => o.userData.map ), kids = g?.children; if ( ! kids?.length ) return () => {};
	const paint = {}, hidden = []; for ( const m of kids ) { if ( ! m.visible && ! m.userData.asleep ) hidden.push( m.name ); for ( const x of [].concat( m.material || [] ) ) if ( x.color && x.userData.first !== undefined && x.color.getHex() !== x.userData.first ) paint[ x.name ] = x.color.getHex(); }
	if ( hidden.length || Object.keys( paint ).length ) g.userData.changed = { paint, hidden }; else delete g.userData.changed; g.children = []; return () => { g.children = kids; };

}
/** After loading: builds the parts of a saved place. A place from an older version still has its own and stays as it is. */
export function fillPlace( THREE, scene ) {

	for ( const g of scene.children ) { if ( ! g.userData.map || g.children.length ) continue; const { paint = {}, hidden = [] } = g.userData.changed || {}; g.add( ...buildPlace( THREE, g.userData.map ).children ); for ( const m of g.children ) { if ( hidden.includes( m.name ) ) m.visible = false; for ( const x of [].concat( m.material || [] ) ) if ( x.name in paint ) x.color.setHex( paint[ x.name ] ); } }

}

// Cities and sights people name. A word that is also a common one (Nice, Bath, Reading) is left out.
const PLACES = /\b(los angeles|l\.a\.|hollywood|venice beach|santa monica|beverly hills|malibu|long beach|new york|nyc|manhattan|brooklyn|times square|harlem|san francisco|chicago|miami|las vegas|seattle|boston|philadelphia|new orleans|houston|dallas|austin|denver|atlanta|san diego|detroit|honolulu|washington,? d\.?c|toronto|montr[eé]al|vancouver|mexico city|havana|rio de janeiro|s[aã]o paulo|buenos aires|london|piccadilly|soho|camden|westminster|manchester|liverpool|edinburgh|glasgow|dublin|paris|montmartre|marseille|lyon|berlin|munich|hamburg|cologne|frankfurt|vienna|z[uü]rich|geneva|amsterdam|rotterdam|brussels|antwerp|bruges|copenhagen|stockholm|oslo|helsinki|warsaw|krakow|prague|budapest|rome|milan|florence|naples|venice|barcelona|madrid|seville|lisbon|porto|athens|istanbul|moscow|kyiv|cairo|cape town|nairobi|lagos|marrakesh|dubai|tel aviv|jerusalem|mumbai|delhi|bangkok|singapore|kuala lumpur|jakarta|manila|hanoi|hong kong|shanghai|beijing|taipei|seoul|gangnam|tokyo|shibuya|shinjuku|akihabara|ginza|osaka|kyoto|sydney|melbourne|auckland)\b/i;
const MADE_UP = /\b(fictional|made[- ]up|imaginary|invented|not (?:a )?real|inspired by)\b/i;
/** The real place a request names, or null. */
export const namedPlace = ( text ) => { const t = String( text || '' ); return MADE_UP.test( t ) ? null : t.match( PLACES )?.[ 0 ] || null; };
/** Said before the build: a model that drew its own London made boxes round a square. */
export const placeRule = ( text ) => { const n = namedPlace( text ); return n ? `The request names a real place (${ n }). Its streets and buildings come from the map: call real_place first (guide "real-places"), before asset_looks and in place of layout, and build no streets or houses of your own. Then use the spots it returns.` : ''; };

/** The tool the model calls. */
export function placeTool( vp ) {

	return {
		name: 'real_place',
		icon: 'pi-map-marker',
		label: ( a ) => `Building ${ a.where || 'a real place' } from the map`,
		description: 'Build a real place on Earth from OpenStreetMap: its true streets, pavements, parks, water and buildings with their real heights. For every request that names a real city, street or neighborhood. One call; it replaces an earlier place. You get ready spots back: pavement walks for people, parking places for cars, places for trees and street lamps, and where the player starts. Then fill it with add_asset and game.people. Guide: skill "real-places".',
		parameters: { type: 'object', properties: {
			where: { type: 'string', description: 'A pasted Google Maps or OpenStreetMap link, "lat, lon", or one of: downtown Los Angeles, Pershing Square, Venice Beach, Hollywood Boulevard, Santa Monica, Times Square, Shibuya Crossing, Piccadilly Circus, Union Square San Francisco.' },
			lat: { type: 'number', description: 'Any other place: its latitude, from what you know.' }, lon: { type: 'number', description: 'Its longitude (west is negative).' },
			radius: { type: 'number', description: 'Metres from the middle to the edge, 80 to 1500. Leave it out: the usual 1200 is a city to drive through.' },
		} },
		async run( a ) {

			const d = await fetch( '/api/place', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( a ) } ).then( ( r ) => r.json() );
			if ( ! d.ok ) throw new Error( d.error || 'the map did not answer' );
			// kiosks and shafts of a few square metres would stand on the pavement as thin towers with windows
			d.buildings = d.buildings.filter( ( b ) => { const r = b.p[ 0 ]; let a = 0; for ( let i = 0; i < r.length; i ++ ) { const q = r[ ( i + 1 ) % r.length ]; a += r[ i ][ 0 ] * q[ 1 ] - q[ 0 ] * r[ i ][ 1 ]; } return b.y > 2.5 || Math.abs( a ) / 2 > 16; } );
			if ( ! d.buildings.length && ! d.roads.length ) throw new Error( `There are no streets or buildings at ${ d.lat }, ${ d.lon }. Check the coordinates (west and south are negative).` );
			for ( const o of [ ...vp.scene.children ] ) if ( o.userData.place ) { o.removeFromParent(); o.traverse( ( m ) => { m.geometry?.dispose(); if ( m.material ) { m.material.map?.dispose(); m.material.emissiveMap?.dispose(); m.material.dispose(); } } ); }
			if ( ! d.name ) d.name = String( a.where || d.near?.[ 0 ] || '' ).split( ',' )[ 0 ].trim() || null; // chosen by its coordinates: the menu and the screen still need a name
			const map = compact( d ), g = buildPlace( THREE_, map ); g.userData.map = map; vp.scene.add( g ); ( vp.credits ??= new Set() ).add( d.credit ); if ( d.hills ) vp.credits.add( d.hills_credit ); if ( vp.camera.far < 14000 ) { vp.camera.far = 14000; vp.camera.updateProjectionMatrix(); }
			const near = ( w ) => { const L = Math.hypot( w[ 1 ][ 0 ] - w[ 0 ][ 0 ], w[ 1 ][ 1 ] - w[ 0 ][ 1 ] ), u = [ ( w[ 1 ][ 0 ] - w[ 0 ][ 0 ] ) / L, ( w[ 1 ][ 1 ] - w[ 0 ][ 1 ] ) / L ], t = Math.max( 0, Math.min( L, ( st[ 0 ] - w[ 0 ][ 0 ] ) * u[ 0 ] + ( st[ 1 ] - w[ 0 ][ 1 ] ) * u[ 1 ] ) ), a = Math.max( 0, Math.min( t - 20, L - 40 ) ), b = Math.min( L, a + 40 ); return [ a, b ].map( ( d ) => [ r1( w[ 0 ][ 0 ] + u[ 0 ] * d ), r1( w[ 0 ][ 1 ] + u[ 1 ] * d ) ] ); }; // the 40 m of a pavement next to the player: people further off are never met
			const s = g.userData.spots, st = s.start || [ 0, 0, 0 ], q = st[ 2 ] * Math.PI / 180, dx = Math.sin( q ), dz = Math.cos( q ), pos = ( l, n ) => l.slice( 0, n ).map( ( p ) => [ p[ 0 ], p[ 1 ], ...( p.length > 2 ? [ p[ 2 ] ] : [] ) ] );
			vp.camera.position.set( st[ 0 ] - dx * 5, 2.4, st[ 1 ] - dz * 5 ); vp.controls?.target.set( st[ 0 ] + dx * 10, 2, st[ 1 ] + dz * 10 ); vp.controls?.update(); // look down the street from behind the player
			g.userData.walks = s.walks.slice( 0, 6 ).map( near ); g.userData.start = [ st[ 0 ], st[ 1 ], st[ 2 ] ]; // add_asset turns the player this way when no turn is given
			const guess = d.buildings.filter( ( b ) => b.guess ).length;
			return { text: JSON.stringify( { ok: true, name: 'place', at: [ d.lat, d.lon ], neighborhood: d.near, streets: d.names, buildings: d.buildings.length, tallest_m: Math.round( d.buildings.reduce( ( m, b ) => Math.max( m, b.h ), 0 ) ), ...( guess ? { heights_guessed: guess } : {} ), size_m: d.radius * 2, ...( g.userData.landmarks.length ? { landmarks_built: g.userData.landmarks } : {} ), ...( d.hills ? { hills: 'the real hills are on the horizon' } : {} ), axes: 'x east, z south, ground at y 0',
				player_start: { position: [ st[ 0 ], st[ 1 ] ], turn: st[ 2 ] }, chat_here: [ [ 4.2, - 0.6 ], [ 5.3, 0.5 ] ].map( ( [ d, o ] ) => [ r1( st[ 0 ] + dx * d - dz * o ), r1( st[ 1 ] + dz * d + dx * o ) ] ), walks: s.walks.slice( 0, 6 ).map( near ), parking_places: pos( s.parking, 12 ), tree_places: pos( s.trees, 14 ), lamp_places: pos( s.lamps, 10 ), bench_places: pos( s.benches, 6 ), bin_places: pos( s.bins, 6 ), ...( g.userData.shops.length ? { shops_near_player: g.userData.shops.map( ( e ) => [ Math.hypot( e[ 1 ] - st[ 0 ], e[ 2 ] - st[ 1 ] ), e ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] ).slice( 0, 10 ).map( ( e ) => e[ 1 ] ) } : {} ), format: 'Every list starts next to the player. position and chat_here: [x, z]. walks: both ends of a pavement. shops_near_player: [name, x, z] of real shops whose signs are on the walls already, x and z on the pavement before the door. *_places: pass them unchanged as `places` of add_asset. All free of walls and traffic. The size and position of the place are right: never move or scale its parts.', after_the_player_and_the_camera: 'Ready-made, never write them yourself: run_js script "traffic": await game.traffic(); (cars, buses, taxis, lights, and the player can drive every car) and script "rides": await game.rides( { bikes: 2, skateboards: 1, helicopter: true, plane: true } ); with what fits the wish. Guide traffic-and-rides.', credit: 'recorded; shown in exported games' } ) };

		},
	};

}
