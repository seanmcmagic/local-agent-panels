// Realistic heads: a new face from a number, a sex, an age and an ancestry, worked out here in a few hundredths of a second.
// Shape and expressions: Google's GNM Head v4 (Apache 2.0, vendor/gnm). Skins: MakeHuman (CC0), fitted to that head.
// Hairs are real strands: the file knows where each grows and which way, so they fit every face and follow its expressions.
import * as THREE from 'three';

const TYPES = { '<f4': [ Float32Array, 4 ], '<u2': [ Uint16Array, 2 ], '<u4': [ Uint32Array, 4 ], '<i2': [ Int16Array, 2 ], '<i1': [ Int8Array, 1 ], '<u1': [ Uint8Array, 1 ] };
const packs = new Map();

/** The data every face is made from (8.4 MB, read once). bytes: a function name -> ArrayBuffer | Promise, for exported games. */
/** One of the packed files: arrays by name, and what the file says about itself. */
export async function unpack( z ) {

	const b = await new Response( new Blob( [ z ] ).stream().pipeThrough( new DecompressionStream( 'gzip' ) ) ).arrayBuffer(), n = new DataView( b ).getUint32( 0, true ), meta = JSON.parse( new TextDecoder().decode( new Uint8Array( b, 4, n ) ) ), at = Math.ceil( ( n + 4 ) / 4 ) * 4, A = {};
	for ( const [ k, [ o, size, t ] ] of Object.entries( meta.arrays ) ) A[ k ] = new TYPES[ t ][ 0 ]( b, at + o, size );
	return { A, meta };

}

/** Pictures of a folder, each read once. */
export const pictures = ( bytes ) => { const pics = new Map(); return ( f, color ) => { if ( ! pics.has( f ) ) pics.set( f, ( async () => { const t = new THREE.Texture( await createImageBitmap( new Blob( [ await bytes( f ) ] ), { imageOrientation: 'flipY', colorSpaceConversion: 'none' } ) ); t.flipY = false; if ( color ) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; } )() ); return pics.get( f ); }; };
export const fetched = ( base ) => async ( f ) => { const r = await fetch( base + f ); if ( ! r.ok ) throw new Error( `real people: ${ f } is missing (${ r.status })` ); return r.arrayBuffer(); };

export function loadPack( base = 'vendor/gnm/', bytes = fetched( base ) ) {

	if ( ! packs.has( base ) ) packs.set( base, ( async () => ( { ...await unpack( await bytes( 'face.bin.gz' ) ), tones: JSON.parse( new TextDecoder().decode( await bytes( 'skins.json' ) ) ), pic: pictures( bytes ) } ) )().catch( ( e ) => { packs.delete( base ); throw e; } ) );
	return packs.get( base );

}

export const seeded = ( n ) => { let a = ( Math.imul( n | 0, 2654435761 ) ^ 0x9e3779b9 ) >>> 0; return () => { a = ( a + 0x6D2B79F5 ) | 0; let t = Math.imul( a ^ ( a >>> 15 ), 1 | a ); t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t; return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; }; };
const ANCESTRY = { middle_eastern: 0, asian: 1, white: 2, black: 3 };

/** The shape of one face: every point in metres, and its joints. ancestry: { asian: 0.5, white: 0.5 }; variety: 0 average .. 1 as different as people are. */
export function shapeOf( { A, meta }, { seed = 1, sex = 'female', ancestry = { white: 1 }, variety = 0.9, latent, difference = sex === 'female' ? 0.7 : 0.25 } = {} ) {

	const r = seeded( seed ), g = () => Math.sqrt( - 2 * Math.log( 1 - r() ) ) * Math.cos( 2 * Math.PI * r() ), sum = Object.values( ancestry ).reduce( ( a, b ) => a + b, 0 ) || 1;
	const z = new Float32Array( 70 ); for ( let i = 0; i < 64; i ++ ) z[ i ] = Math.max( - 2.2, Math.min( 2.2, g() ) ) * variety; if ( latent ) z.set( latent ); for ( const [ k, v ] of Object.entries( ancestry ) ) z[ 66 + ANCESTRY[ k ] ] = v / sum;
	const decode = ( male ) => { let x = z.slice(); x[ male ? 65 : 64 ] = 1; for ( let l = 0; l < meta.layers; l ++ ) {

		const K = A[ 'k' + l ], S = A[ `k${ l }_s` ], B = A[ 'b' + l ], n = B.length, y = Float32Array.from( B );
		for ( let i = 0; i < x.length; i ++ ) { const v = x[ i ] * S[ i ]; if ( v ) for ( let j = 0, o = i * n; j < n; j ++ ) y[ j ] += v * K[ o + j ]; }
		if ( l < meta.layers - 1 ) for ( let j = 0; j < n; j ++ ) if ( y[ j ] < 0 ) y[ j ] = 0; x = y;

	} return x; };
	const x = decode( sex === 'male' ); if ( difference ) { const y = decode( sex !== 'male' ); for ( let i = 0; i < x.length; i ++ ) x[ i ] += ( x[ i ] - y[ i ] ) * difference; } // the same person as the other sex, and a step further away from it

	const V = Float32Array.from( A.pos ), J = Float32Array.from( A.joints ), I = A.identity, n = V.length;
	for ( let i = 0; i < x.length; i ++ ) { const v = x[ i ] * A.identity_s[ i ]; for ( let j = 0, o = i * n; j < n; j ++ ) V[ j ] += v * I[ o + j ]; for ( let j = 0; j < 12; j ++ ) J[ j ] += x[ i ] * A.joint_identity[ i * 12 + j ]; }
	// resting lips meet: a few faces come out with the mouth a little open. Look at it from the front, and lift the jaw until no light passes.
	const mark = ( k, c ) => [ 0, 1, 2 ].reduce( ( s, q ) => s + V[ A.mark_v[ k * 3 + q ] * 3 + c ] * A.mark_w[ k * 3 + q ], 0 ), jaw = meta.names.indexOf( 'jaw_drop' ), e = A[ 'e' + jaw ], v = A[ `e${ jaw }_v` ], es = A[ `e${ jaw }_s` ][ 0 ], S = A.skin_v, SI = A.skin_i;
	const x0 = mark( 62, 0 ), y0 = mark( 66, 1 ) - 0.004, y1 = mark( 62, 1 ) + 0.004, near = []; for ( let i = 0; i < SI.length; i += 3 ) { const a = S[ SI[ i ] ] * 3; if ( Math.abs( V[ a ] - x0 ) < 0.02 && V[ a + 1 ] > y0 - 0.012 && V[ a + 1 ] < y1 + 0.012 && V[ a + 2 ] > mark( 62, 2 ) - 0.03 ) near.push( a, S[ SI[ i + 1 ] ] * 3, S[ SI[ i + 2 ] ] * 3 ); }
	let teeth = - 9; for ( const i of A.mouth_v ) teeth = Math.max( teeth, V[ i * 3 + 2 ] );
	const open = () => { let most = 0; for ( const dx of [ - 0.011, - 0.005, 0, 0.005, 0.011 ] ) { let run = 0; for ( let y = y0; y < y1; y += 2.5e-4 ) { const x = x0 + dx; let hit = false; for ( let i = 0; i < near.length && ! hit; i += 3 ) { const a = near[ i ], b = near[ i + 1 ], c = near[ i + 2 ], d = ( V[ b + 1 ] - V[ c + 1 ] ) * ( V[ a ] - V[ c ] ) + ( V[ c ] - V[ b ] ) * ( V[ a + 1 ] - V[ c + 1 ] ); if ( Math.abs( d ) < 1e-14 ) continue; const p = ( ( V[ b + 1 ] - V[ c + 1 ] ) * ( x - V[ c ] ) + ( V[ c ] - V[ b ] ) * ( y - V[ c + 1 ] ) ) / d, q = ( ( V[ c + 1 ] - V[ a + 1 ] ) * ( x - V[ c ] ) + ( V[ a ] - V[ c ] ) * ( y - V[ c + 1 ] ) ) / d; hit = p >= 0 && q >= 0 && p + q <= 1 && p * V[ a + 2 ] + q * V[ b + 2 ] + ( 1 - p - q ) * V[ c + 2 ] > teeth + 0.0006; } run = hit ? 0 : run + 2.5e-4; most = Math.max( most, run ); } } return most; };
	let gap = 0, lifted = 0; for ( let t = 0; t < 8; t ++ ) { const g = open(); if ( ! t ) gap = g; if ( g < 1e-9 && t === 0 ) break; const k = 0.02; for ( let i = 0; i < v.length; i ++ ) for ( let c = 0; c < 3; c ++ ) V[ v[ i ] * 3 + c ] -= e[ i * 3 + c ] * es * k; lifted += k; if ( g < 1e-9 ) break; } // one more step after they meet
	return { V, J, id: x, gap, lifted };

}

const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ], unit = ( a ) => { const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1e-9; return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ]; };

/** Normals of all points, worked out over whole parts so that no seam of the skin picture shows. */
function normalsOf( { A }, V ) {

	const N = new Float32Array( V.length );
	for ( const p of [ 'skin', 'mouth', 'leftEye', 'rightEye', 'leftCornea', 'rightCornea' ] ) { const v = A[ p + '_v' ], ix = A[ p + '_i' ]; for ( let i = 0; i < ix.length; i += 3 ) {

		const a = v[ ix[ i ] ] * 3, b = v[ ix[ i + 1 ] ] * 3, c = v[ ix[ i + 2 ] ] * 3, ux = V[ b ] - V[ a ], uy = V[ b + 1 ] - V[ a + 1 ], uz = V[ b + 2 ] - V[ a + 2 ], wx = V[ c ] - V[ a ], wy = V[ c + 1 ] - V[ a + 1 ], wz = V[ c + 2 ] - V[ a + 2 ], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
		for ( const k of [ a, b, c ] ) { N[ k ] += x; N[ k + 1 ] += y; N[ k + 2 ] += z; }

	} }
	for ( let i = 0; i < N.length; i += 3 ) { const l = Math.hypot( N[ i ], N[ i + 1 ], N[ i + 2 ] ) || 1; N[ i ] /= l; N[ i + 1 ] /= l; N[ i + 2 ] /= l; }
	return N;

}

/** Flat ribbons, narrow at the tip, one per hair. list: [ { pts: [ [ x, y, z ] ... ], n: normal or one per point, r: 0..1 } ] */
function ribbons( list, SEG, wide ) { // in a mixed order, so that the first part of the file is a thinner head of hair (thin())

	{ const r = seeded( 5 ); for ( let i = list.length - 1; i > 0; i -- ) { const j = Math.floor( r() * ( i + 1 ) ), t = list[ i ]; list[ i ] = list[ j ]; list[ j ] = t; } }
	const m = list.length, pos = new Float32Array( m * SEG * 6 ), nor = new Float32Array( m * SEG * 6 ), al = new Float32Array( m * SEG * 6 ), st = new Float32Array( m * SEG * 4 ), idx = new Uint32Array( m * ( SEG - 1 ) * 6 );
	for ( let i = 0; i < m; i ++ ) {

		const { pts, n, r } = list[ i ]; let last;
		for ( let s = 0; s < SEG; s ++ ) {

			const A = pts[ Math.max( 0, s - 1 ) ], B = pts[ Math.min( SEG - 1, s + 1 ) ], t = s > 1 && pts[ s ] === pts[ s - 1 ] ? last : unit( [ B[ 0 ] - A[ 0 ], B[ 1 ] - A[ 1 ], B[ 2 ] - A[ 2 ] ] ), nn = n[ 0 ].length ? n[ s ] : n, side = unit( cross( t, nn ) ), w = wide * ( 1 - ( s / ( SEG - 1 ) ) ** 2.2 * 0.9 ); last = t;
			for ( let q = 0; q < 2; q ++ ) { const j = ( i * SEG + s ) * 2 + q, x = w * ( q ? 0.5 : - 0.5 ), y = q ? 0.45 : - 0.45, N = unit( [ nn[ 0 ] + side[ 0 ] * y, nn[ 1 ] + side[ 1 ] * y, nn[ 2 ] + side[ 2 ] * y ] ); for ( let k = 0; k < 3; k ++ ) { pos[ j * 3 + k ] = pts[ s ][ k ] + side[ k ] * x; nor[ j * 3 + k ] = N[ k ]; al[ j * 3 + k ] = t[ k ]; } st[ j * 2 ] = r; st[ j * 2 + 1 ] = s / ( SEG - 1 ); }

		}
		for ( let s = 0, o = i * ( SEG - 1 ) * 6; s < SEG - 1; s ++ ) { const a = ( i * SEG + s ) * 2; idx[ o ++ ] = a; idx[ o ++ ] = a + 1; idx[ o ++ ] = a + 2; idx[ o ++ ] = a + 1; idx[ o ++ ] = a + 3; idx[ o ++ ] = a + 2; }

	}
	const g = new THREE.BufferGeometry(); for ( const [ k, a, n ] of [ [ 'position', pos, 3 ], [ 'normal', nor, 3 ], [ 'along', al, 3 ], [ 'strand', st, 2 ] ] ) g.setAttribute( k, new THREE.BufferAttribute( a, n ) ); g.setIndex( new THREE.BufferAttribute( idx, 1 ) ); g.userData.seg = SEG;
	return g;

}

/** How far the skin reaches from the middle of the head, in every direction: keeps hair outside it. Above the middle by direction, below it by height. */
function outside( { A }, V, eyeY, around = null ) { // around: points of the body under the head (x, y, z, ...), for hair that hangs below the chin

	const cy = eyeY + 0.02, TH = 72, PH = 60, up = new Float32Array( TH * PH ), low = new Float32Array( TH * PH ), DY = around ? 0.009 : 0.005, v = A.skin_v; let z0 = 9, z1 = - 9;
	for ( const i of v ) if ( Math.abs( V[ i * 3 + 1 ] - cy ) < 0.01 ) { z0 = Math.min( z0, V[ i * 3 + 2 ] ); z1 = Math.max( z1, V[ i * 3 + 2 ] ); }
	const cz = z0 + ( z1 - z0 ) * 0.45, turn = ( x, z ) => ( ( Math.atan2( x, z - cz ) / ( 2 * Math.PI ) + 1 ) % 1 ) * TH;
	for ( const i of v ) { const x = V[ i * 3 ], y = V[ i * 3 + 1 ] - cy, z = V[ i * 3 + 2 ], h = Math.hypot( x, z - cz ), t = Math.floor( turn( x, z ) ) % TH; if ( y > - 0.01 ) { const r = Math.hypot( h, y ), p = Math.min( PH - 1, Math.max( 0, Math.floor( Math.atan2( h, y ) / ( Math.PI / 2 ) * ( PH - 1 ) ) ) ), k = p * TH + t; up[ k ] = Math.max( up[ k ], r ); } if ( y < 0.01 ) { const p = Math.floor( - y / DY ); if ( p >= 0 && p < PH ) { const k = p * TH + t; low[ k ] = Math.max( low[ k ], h ); } } }
	if ( around ) for ( let i = 0; i < around.length; i += 3 ) { const x = around[ i ], y = around[ i + 1 ] - cy, z = around[ i + 2 ], p = Math.floor( - y / DY ); if ( y < - 0.1 && p < PH ) { const k = p * TH + Math.floor( turn( x, z ) ) % TH; low[ k ] = Math.max( low[ k ], Math.hypot( x, z - cz ) + ( around.pad ?? 0 ) ); } }
	for ( const M of [ up, low ] ) for ( let q = 0; q < 6; q ++ ) { const c = M.slice(); for ( let p = 0; p < PH; p ++ ) for ( let t = 0; t < TH; t ++ ) { if ( c[ p * TH + t ] && q < 5 ) continue; let s = 0, n = 0; for ( let a = - 1; a < 2; a ++ ) for ( let b = - 1; b < 2; b ++ ) { const y = p + a; if ( y < 0 || y >= PH ) continue; const w = c[ y * TH + ( t + b + TH ) % TH ]; if ( w ) { s += w; n ++; } } if ( n ) M[ p * TH + t ] = s / n; } }
	const at = ( M, p, t ) => { p = Math.max( 0, Math.min( PH - 1.001, p ) ); t = ( t - 0.5 + TH ) % TH; const p0 = Math.floor( p ), t0 = Math.floor( t ), a = p - p0, b = t - t0, t1 = ( t0 + 1 ) % TH; return ( M[ p0 * TH + t0 ] * ( 1 - b ) + M[ p0 * TH + t1 ] * b ) * ( 1 - a ) + ( M[ ( p0 + 1 ) * TH + t0 ] * ( 1 - b ) + M[ ( p0 + 1 ) * TH + t1 ] * b ) * a; };
	return { cy, cz, /** Moves p out to at least gap metres from the skin; returns the way out. */ push( p, gap, hold = 0 ) { const x = p[ 0 ], y = p[ 1 ] - cy, z = p[ 2 ] - cz, h = Math.hypot( x, z ) || 1e-6, t = turn( x, p[ 2 ] ); if ( y > 0 ) { const r = Math.hypot( h, y ), R = at( up, Math.atan2( h, y ) / ( Math.PI / 2 ) * ( PH - 1 ), t ) + gap; if ( r < R || hold ) { const f = r < R ? R / r : 1 + ( R / r - 1 ) * hold; p[ 0 ] = x * f; p[ 1 ] = cy + y * f; p[ 2 ] = cz + z * f; } return [ x / r, y / r, z / r ]; } const R = at( low, - y / DY - 0.5, t ) + gap; const free = hold * smooth( - 0.075, - 0.03, y ); if ( h < R || free ) { const f = h < R ? R / h : 1 + ( R / h - 1 ) * free; p[ 0 ] = x * f; p[ 2 ] = cz + z * f; } return [ x / h, 0, z / h ]; } };

}

const smooth = ( a, b, x ) => { const t = Math.max( 0, Math.min( 1, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

/** Longer hair, combed: way( p, n, rnd ) is the way it is combed at a root; it then bends to the ground as it leaves the head. Lengths in metres. */
const COMBED = {
	swept_back: { len: ( p, s ) => 0.045 + 0.035 * s.top, way: ( p, s ) => [ p[ 0 ] * 2.5, 0.2 - 0.6 * ( 1 - s.top ), - 1 ], lift: 0.42, fall: 0.10, comb: 0.5, volume: 0.011, hold: 0.45 },
	side_part: { len: ( p, s ) => 0.024 + 0.056 * s.top, way: ( p, s ) => { const k = Math.tanh( ( p[ 0 ] - 0.028 ) / 0.004 ); return [ k * 0.9 * s.top * s.mid + p[ 0 ] * 3 * ( 1 - s.top * s.mid ), 0.05 - 0.6 * ( 1 - s.top ), - 0.42 * s.front - 0.55 * ( 1 - s.top ) - 0.1 ]; }, lift: 0.34, fall: 0.10, comb: 0.45, volume: 0.010 },
	pixie: { len: ( p, s ) => 0.032 + 0.050 * s.top, way: ( p, s ) => { const f = s.front; return [ p[ 0 ] * 8 + 0.55 * f, - 0.25 + 0.1 * f, 0.9 * f - 0.6 * ( 1 - s.top ) * ( 1 - f ) + ( p[ 2 ] - s.cz ) * 6 ]; }, lift: 0.34, fall: 0.22, comb: 0.3, volume: 0.009, hold: 0.25 },
	bob: { len: ( p, s ) => Math.max( 0.05, s.along( p, s.chin + 0.004 ) ), way: ( p, s ) => { const k = Math.tanh( ( p[ 0 ] - 0.02 ) / 0.004 ); return [ k * 0.9 * s.mid + p[ 0 ] * 3 * ( 1 - s.mid ), - 0.5, - 0.55 * s.front - 0.12 - 0.3 * ( 1 - s.mid ) * s.top ]; }, cut: 0.002, lift: 0.2, fall: 0.38, comb: 0.12, volume: 0.012, hold: 0.7 },
	shoulder: { len: ( p, s ) => Math.max( 0.05, s.along( p, s.chin - 0.07 ) ), way: ( p, s ) => { const k = Math.tanh( ( p[ 0 ] - 0.02 ) / 0.004 ); return [ k * 0.9 * s.mid + p[ 0 ] * 3 * ( 1 - s.mid ), - 0.5, - 0.55 * s.front - 0.12 - 0.3 * ( 1 - s.mid ) * s.top ]; }, cut: - 0.07, lift: 0.2, fall: 0.38, comb: 0.12, volume: 0.012, hold: 0.7, gather: true }, // to the shoulders
	long: { len: ( p, s ) => Math.max( 0.05, s.along( p, s.chin - 0.19 ) ), way: ( p, s ) => { const k = Math.tanh( ( p[ 0 ] - 0.02 ) / 0.004 ); return [ k * 0.9 * s.mid + p[ 0 ] * 3 * ( 1 - s.mid ), - 0.5, - 0.55 * s.front - 0.12 - 0.3 * ( 1 - s.mid ) * s.top ]; }, cut: - 0.19, lift: 0.2, fall: 0.38, comb: 0.12, volume: 0.012, hold: 0.7, gather: true }, // down the back
	curly: { len: ( p, s ) => 0.030 + 0.026 * s.top, way: ( p, s ) => [ p[ 0 ] * 4, - 0.1, ( p[ 2 ] - s.cz ) * 4 ], lift: 1.1, fall: 0.09, comb: 0, volume: 0.022, hold: 0.3, curl: 0.0036, turns: 5 },
};
export const HAIR = [ 'crop', 'buzz', 'receding', 'bald', 'none', ...Object.keys( COMBED ) ];

function combed( pack, V, N, name, { detail = 1, length = 1, eyeY, chin, crown, around = null } ) {

	const { A } = pack, H = COMBED[ name ], T = A.scalp_t, W = A.scalp_w, R = A.roots, body = H.gather ? around : null, out = outside( pack, V, eyeY, body ), SEG = H.curl ? 26 : body ? 20 : 11, count = Math.round( ( H.curl ? 9000 : 24000 ) * Math.max( 0.12, detail ) ), rnd = seeded( 9 ), list = [], own = new Map(), cell = 0.007;
	const s = { cz: out.cz, chin, along: ( p, y ) => ( p[ 1 ] - y ) + Math.max( 0, p[ 1 ] - eyeY - 0.03 ) * 0.75 + 0.01 };
	for ( let i = 0; i < count; i ++ ) {

		const t = T[ i ] * 3, a = R[ t ] * 3, b = R[ t + 1 ] * 3, c = R[ t + 2 ] * 3, w0 = W[ i * 2 ] / 255, w1 = W[ i * 2 + 1 ] / 255, w2 = 1 - w0 - w1, p = [ 0, 1, 2 ].map( ( k ) => V[ a + k ] * w0 + V[ b + k ] * w1 + V[ c + k ] * w2 ), n = unit( [ 0, 1, 2 ].map( ( k ) => N[ a + k ] * w0 + N[ b + k ] * w1 + N[ c + k ] * w2 ) );
		// neighbours move together: a lock shares its bend, its length and its height
		const key = `${ Math.round( p[ 0 ] / cell + ( rnd() - 0.5 ) * 0.8 ) } ${ Math.round( p[ 1 ] / cell + ( rnd() - 0.5 ) * 0.8 ) } ${ Math.round( p[ 2 ] / cell + ( rnd() - 0.5 ) * 0.8 ) }`; let L = own.get( key ); if ( ! L ) own.set( key, L = { d: [ rnd() - 0.5, rnd() - 0.5, rnd() - 0.5 ], l: 0.86 + rnd() * 0.28, h: rnd(), a: rnd() * 6.28, s: rnd() < 0.5 ? - 1 : 1 } );
		s.top = smooth( eyeY + 0.035, eyeY + 0.075, p[ 1 ] ); s.mid = smooth( out.cz - 0.045, out.cz + 0.01, p[ 2 ] ); s.front = smooth( out.cz + 0.02, out.cz + 0.075, p[ 2 ] ) * s.top;
		const flat = ( v, q ) => { const k = v[ 0 ] * q[ 0 ] + v[ 1 ] * q[ 1 ] + v[ 2 ] * q[ 2 ]; return unit( [ v[ 0 ] - q[ 0 ] * k, v[ 1 ] - q[ 1 ] * k, v[ 2 ] - q[ 2 ] * k ] ); }, len = H.len( p, s ) * length * L.l * ( 0.88 + 0.2 * rnd() ), ds = len / ( SEG - 1 ), way = flat( H.way( p, s ), n ), lift = H.lift * ( 0.4 + 0.6 * s.top ), gap = 0.0012 + H.volume * ( 0.25 + 0.75 * s.top ) * ( 0.35 * L.h + 0.65 * rnd() );
		let d = unit( [ 0, 1, 2 ].map( ( k ) => way[ k ] + n[ k ] * lift + L.d[ k ] * 0.34 + ( rnd() - 0.5 ) * 0.12 ) ), q = p.slice(); const pts = [ p ], nn = [ n ], r = 0.3 * L.h + 0.7 * rnd(), cut = Math.min( p[ 1 ] - 0.004, chin + ( H.cut ?? 0.018 ) ) + ( rnd() + L.h - 1 ) * 0.004;
		for ( let j = 1; j < SEG; j ++ ) {

			const f = j / ( SEG - 1 ), e = nn[ j - 1 ], w = H.comb ? flat( H.way( q, s ), e ) : d; d = unit( [ d[ 0 ] + w[ 0 ] * H.comb, d[ 1 ] + w[ 1 ] * H.comb - H.fall * ( 0.4 + f ), d[ 2 ] + w[ 2 ] * H.comb ] );
			q = [ q[ 0 ] + d[ 0 ] * ds, q[ 1 ] + d[ 1 ] * ds, q[ 2 ] + d[ 2 ] * ds ]; if ( body && q[ 1 ] < chin ) { // below the chin no hair lies over the top of a shoulder: it goes behind it, or in front if it started in front
				const h = Math.hypot( q[ 0 ], q[ 2 ] - out.cz ), a = Math.abs( Math.atan2( q[ 0 ], q[ 2 ] - out.cz ) ) * 180 / Math.PI, to = a < 72 ? Math.min( a, 42 ) : Math.max( a, 138 ), b = ( a + ( to - a ) * smooth( chin, chin - 0.05, q[ 1 ] ) ) * Math.PI / 180, sx = q[ 0 ] < 0 ? - 1 : 1; q[ 0 ] = Math.sin( b ) * h * sx; q[ 2 ] = out.cz + Math.cos( b ) * h; }
			const before = q.slice(), o = out.push( q, gap * Math.min( 1, f * 4 ), ( H.hold ?? 0.6 ) * Math.min( 1, f * 3 ) ); if ( q[ 0 ] !== before[ 0 ] || q[ 2 ] !== before[ 2 ] ) d = unit( [ q[ 0 ] - pts[ j - 1 ][ 0 ], q[ 1 ] - pts[ j - 1 ][ 1 ], q[ 2 ] - pts[ j - 1 ][ 2 ] ] );
			// the scissors: ends at one height, give or take
			if ( q[ 1 ] < cut ) { const a = pts[ j - 1 ], u = Math.max( 0, Math.min( 1, ( a[ 1 ] - cut ) / ( a[ 1 ] - q[ 1 ] || 1 ) ) ), e = a.map( ( v, k ) => v + ( q[ k ] - v ) * u ); while ( pts.length < SEG ) { pts.push( e ); nn.push( o ); } break; }
			pts.push( q ); nn.push( o );

		}
		if ( H.curl ) for ( let j = 1; j < SEG; j ++ ) { const f = j / ( SEG - 1 ), A0 = L.a + L.s * f * H.turns * 6.28, t0 = unit( [ 0, 1, 2 ].map( ( k ) => pts[ Math.min( SEG - 1, j + 1 ) ][ k ] - pts[ j - 1 ][ k ] ) ), x = unit( cross( t0, nn[ j ] ) ), y = cross( t0, x ), c0 = H.curl * Math.min( 1, f * 3 ); pts[ j ] = pts[ j ].map( ( v, k ) => v + ( x[ k ] * Math.cos( A0 ) + y[ k ] * Math.sin( A0 ) ) * c0 ); }
		list.push( { pts, n: nn, r } );

	}
	return { g: ribbons( list, SEG, ( H.curl ? 0.00042 : 0.00030 ) / Math.sqrt( Math.max( 0.12, detail ) ) ), at: {}, count: list.length };

}

/** Strands of one kind. o: { share: 0..1 of the hairs, length, width in mm, keep( point, normal ) -> 0..1, curl } */
function strands( pack, V, N, kind, o = {}, moves = [] ) {

	const { A } = pack, T = A[ kind + '_t' ], W = A[ kind + '_w' ], D0 = A[ kind + '_0' ], D1 = A[ kind + '_1' ], L = A[ kind + '_l' ], R = A.roots, total = T.length, most = Math.round( total * Math.min( 1, o.share ?? 1 ) ), SEG = o.seg ?? 4, pick = [], P = [], rnd = seeded( 5 );
	for ( let i = 0; i < most; i ++ ) {

		const t = T[ i ] * 3, a = R[ t ] * 3, b = R[ t + 1 ] * 3, c = R[ t + 2 ] * 3, w0 = W[ i * 2 ] / 255, w1 = W[ i * 2 + 1 ] / 255, w2 = 1 - w0 - w1, p = [ 0, 1, 2 ].map( ( k ) => V[ a + k ] * w0 + V[ b + k ] * w1 + V[ c + k ] * w2 ), n = unit( [ 0, 1, 2 ].map( ( k ) => N[ a + k ] * w0 + N[ b + k ] * w1 + N[ c + k ] * w2 ) );
		const chance = rnd(); if ( o.keep && chance > o.keep( p, n ) ) continue;
		const e0 = [ 0, 1, 2 ].map( ( k ) => V[ b + k ] - V[ a + k ] ), q = e0[ 0 ] * n[ 0 ] + e0[ 1 ] * n[ 1 ] + e0[ 2 ] * n[ 2 ], e = unit( e0.map( ( v, k ) => v - q * n[ k ] ) ), f = cross( n, e ), dir = ( D ) => unit( [ 0, 1, 2 ].map( ( k ) => ( D[ i * 3 ] * e[ k ] + D[ i * 3 + 1 ] * f[ k ] + D[ i * 3 + 2 ] * n[ k ] * ( o.lift ?? 1 ) ) / 127 ) );
		pick.push( i ); P.push( { a, b, c, w0, w1, w2, p, n, d0: dir( D0 ), d1: dir( D1 ), l: L[ i ] / 1e4 * ( typeof o.length === 'function' ? o.length( p, n ) : o.length ?? 1 ), r: chance } );

	}

	const m = P.length, g = ribbons( P.map( ( h ) => { const pts = [ h.p.map( ( v, k ) => v + h.n[ k ] * 2e-4 ) ]; for ( let s = 1; s < SEG; s ++ ) { const u = ( s - 0.5 ) / ( SEG - 1 ), d = unit( h.d0.map( ( v, k ) => v * ( 1 - u ) + h.d1[ k ] * u ) ); pts.push( pts[ s - 1 ].map( ( v, k ) => v + d[ k ] * h.l / ( SEG - 1 ) ) ); } return { pts, n: h.n, r: h.r }; } ), SEG, ( o.width ?? 0.115 ) / 1000 * Math.sqrt( 1 / Math.max( 0.05, o.share ?? 1 ) ) ), pos = g.attributes.position.array;
	const at = {}; if ( moves.length ) { g.morphAttributes.position = []; g.morphTargetsRelative = true; for ( const [ name, full ] of moves ) {

		const f = new Float32Array( pos.length ); let any = 0;
		P.forEach( ( h, i ) => { for ( let k = 0; k < 3; k ++ ) { const v = full[ h.a + k ] * h.w0 + full[ h.b + k ] * h.w1 + full[ h.c + k ] * h.w2; any = Math.max( any, Math.abs( v ) ); for ( let j = 0; j < SEG * 2; j ++ ) f[ ( i * SEG * 2 + j ) * 3 + k ] = v; } } );
		if ( any > 5e-5 ) { at[ name ] = g.morphAttributes.position.length; g.morphAttributes.position.push( new THREE.BufferAttribute( f, 3 ) ); }

	} }
	return { g, at, count: m };

}

/** Skin. Diffuse light is worked out per colour: red travels furthest under the skin, blue hardly at all. */
function skinMaterial( o = {} ) {

	const m = new THREE.MeshPhysicalMaterial( { map: o.map, normalMap: o.normalMap, normalScale: new THREE.Vector2( o.bump ?? 0.7, o.bump ?? 0.7 ), roughnessMap: o.orm, aoMap: o.orm, roughness: 1, metalness: 0, ior: 1.4, specularIntensity: 0.9, sheen: 0.12, sheenRoughness: 0.45, sheenColor: new THREE.Color( '#ffd9c4' ) } );
	m.userData.u = { scatter: { value: o.scatter ?? 1 }, through: { value: o.through ?? 1 }, hairs: { value: o.hairs }, tone: { value: o.tone ?? new THREE.Color( 1, 1, 1 ) }, hairColor: { value: o.hairColor ?? new THREE.Color( '#1a120d' ) }, grown: { value: o.grown ?? new THREE.Vector3( 0.6, 0, 0.2 ) } }; // grown: how much the skin darkens under scalp, beard and brows
	m.onBeforeCompile = ( s ) => {

		Object.assign( s.uniforms, m.userData.u );
		s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nattribute float ear;\nvarying float vEar;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvEar = ear;' );
		s.fragmentShader = s.fragmentShader.replace( '#include <common>', '#include <common>\nvarying float vEar;\nuniform float scatter, through; uniform sampler2D hairs; uniform vec3 tone, hairColor, grown;\nvec3 softN; float softAO;' )
			.replace( '#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace( 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );', `
				{
					vec3 L = directLight.direction; float smoothNL = dot( softN, L ), bumpNL = dot( geometryNormal, L );
					vec3 nl = mix( vec3( bumpNL ), vec3( smoothNL ), vec3( 0.85, 0.55, 0.35 ) * scatter );
					vec3 w = vec3( 0.32, 0.10, 0.05 ) * scatter; // how far each colour wraps past the shadow edge
					vec3 lit = saturate( ( nl + w ) / ( 1.0 + w ) ); lit *= mix( vec3( 1.0 ), lit, 0.18 );
					float back = pow( saturate( dot( geometryViewDir, - normalize( L + softN * 0.35 ) ) ), 3.0 ) + 0.35 * saturate( - smoothNL );
					vec3 thin = vec3( 1.0, 0.17, 0.07 ) * back * vEar * 0.9 * through;
					reflectedLight.directDiffuse += ( lit + thin ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
				}` ) )
			.replace( '#include <map_fragment>', '#include <map_fragment>\nvec3 hm = texture2D( hairs, vMapUv ).rgb * grown; diffuseColor.rgb = mix( diffuseColor.rgb * tone, hairColor, clamp( max( hm.r, max( hm.g, hm.b ) ), 0.0, 1.0 ) );' )
			.replace( '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nsoftN = nonPerturbedNormal;' )
			// shadowed creases in skin glow a little red instead of going grey
			.replace( '#include <aomap_fragment>', `#ifdef USE_AOMAP
				float ambientOcclusion = texture2D( aoMap, vAoMapUv ).r; vec3 warmAO = pow( vec3( ambientOcclusion ), vec3( 0.72, 1.05, 1.18 ) );
				reflectedLight.indirectDiffuse *= warmAO; reflectedLight.directDiffuse *= mix( vec3( 1.0 ), warmAO, 0.45 );
				float specAO = computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), ambientOcclusion, material.roughness ); reflectedLight.indirectSpecular *= specAO; reflectedLight.directSpecular *= mix( 1.0, ambientOcclusion, 0.7 ); sheenSpecularIndirect *= specAO;
			#endif` );

	};
	m.customProgramCacheKey = () => 'real-face-skin-2';
	return m;

}

function eyeMaterial( o = {} ) {

	const m = new THREE.MeshPhysicalMaterial( { roughness: 0.55, specularIntensity: 0.15 } );
	const u = { iris: { value: new THREE.Color( o.color ?? '#3b2213' ) }, ring: { value: new THREE.Color( o.ring ?? '#150b07' ) }, inner: { value: new THREE.Color( o.inner ?? '#6b4020' ) }, pupil: { value: o.pupil ?? 1.75 }, age: { value: o.age ?? 0.5 }, lid: { value: new THREE.Vector4( 0, 1.6, 0, 0 ) } };
	m.userData.u = u;
	m.onBeforeCompile = ( s ) => {

		Object.assign( s.uniforms, u );
		s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nvarying vec3 vE, vStill;\nuniform mat3 still;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvE = position * 1000.0; vStill = mat3( modelMatrix ) * vE;' ).replace( 'uniform mat3 still;', '' );
		s.fragmentShader = s.fragmentShader.replace( '#include <common>', `#include <common>
			varying vec3 vE, vStill; uniform vec3 iris, ring, inner; uniform float pupil, age; uniform vec4 lid;
			float h1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
			float n2( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }
			float ring2( float a, float k, float r ) { return n2( vec2( cos( a ), sin( a ) ) * k + r ); }` )
			.replace( '#include <map_fragment>', `
				float r = length( vE.xy ), a = atan( vE.y, vE.x );
				float fib = ring2( a, 26.0, r * 0.35 ) * 0.6 + ring2( a, 55.0, 3.0 + r * 0.5 ) * 0.4;
				vec3 ir = mix( inner, iris, smoothstep( pupil + 0.1, pupil + 2.1 + fib, r ) ) * ( 0.45 + 1.1 * fib );
				ir = mix( ir, ring, smoothstep( 4.5, 5.5, r + fib * 0.35 ) * 0.9 );
				ir *= smoothstep( pupil - 0.12, pupil + 0.22, r + ( fib - 0.5 ) * 0.2 );
				float far = smoothstep( 6.0, 13.0, r );
				vec3 white = mix( vec3( 0.40, 0.352, 0.315 ), vec3( 0.33, 0.185, 0.15 ), far * ( 0.55 + 0.35 * age ) ); white = mix( white, white * vec3( 1.0, 0.94, 0.80 ), age * 0.6 );
				vec2 q = vec2( a * 5.0, r * 0.55 ); float vein = 1.0 - smoothstep( 0.0, 0.055, abs( n2( q * 2.2 + n2( q * 3.0 ) * 1.5 ) - 0.5 ) ); vein += 0.6 * ( 1.0 - smoothstep( 0.0, 0.04, abs( n2( q * 4.6 + 9.0 + n2( q * 5.0 ) ) - 0.5 ) ) );
				white = mix( white, vec3( 0.55, 0.12, 0.09 ), clamp( vein, 0.0, 1.0 ) * smoothstep( 5.6, 11.0, r ) * ( 0.34 + 0.4 * age ) );
				vec3 eye = mix( ir, white, smoothstep( 5.15, 5.95, r ) );
				float under = smoothstep( lid.y - 5.6, lid.y + 1.4, vStill.y ), side = smoothstep( 6.5, 12.5, abs( vStill.x ) ), low = smoothstep( -3.4, -5.6, vStill.y ); // shadow of the lids
				eye *= mix( 1.0, 0.16, under ) * mix( 1.0, 0.42, side ) * mix( 1.0, 0.6, low );
				diffuseColor.rgb = eye;` );

	};
	m.customProgramCacheKey = () => 'realhead-eye-1';
	return m;

}

/** Hair: two shines along the strand, as real hair has: a white one and, a little further down, one in the colour of the hair. */
export const SCREEN = { value: 1080 }, measure = () => { SCREEN.value = innerHeight * Math.min( devicePixelRatio || 1, 2 ); }; if ( typeof addEventListener === 'function' ) { measure(); addEventListener( 'resize', measure ); }
const hairMaterial = ( color, o = {} ) => {


	const m = new THREE.MeshPhysicalMaterial( { color, roughness: 0.7, specularIntensity: 0.12, side: THREE.DoubleSide } ), u = { grey: { value: o.grey ?? 0 }, shine: { value: o.shine ?? 1 }, wide: { value: o.wide ?? 0.0003 }, fill: { value: o.fill ?? 0.8 }, tall: SCREEN, bulk: { value: 1 } }; m.userData.u = u;
	m.onBeforeCompile = ( s ) => {

		Object.assign( s.uniforms, u );
		s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nattribute vec2 strand; attribute vec3 along; varying vec2 vS; varying vec3 vAlong; varying float vFar; uniform float wide, fill, tall, bulk;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvS = strand; vAlong = normalMatrix * along;' )
			// From far a hair is thinner than a dot of the screen and would sparkle: it is drawn a dot wide there, and all hairs take on their common colour.
			.replace( '#include <project_vertex>', `float dot1 = 2.0 * length( ( modelViewMatrix * vec4( transformed, 1.0 ) ).xyz ) / ( projectionMatrix[ 1 ][ 1 ] * tall ); vFar = 0.8 * smoothstep( 0.8, 5.0, dot1 / wide );
				transformed += normalize( cross( along, normal ) ) * ( ( gl_VertexID & 1 ) == 1 ? 0.5 : - 0.5 ) * max( 0.0, max( fill * dot1, wide * bulk ) - wide ) * ( 1.0 - 0.6 * strand.y );\n#include <project_vertex>` );
		s.fragmentShader = s.fragmentShader.replace( '#include <common>', '#include <common>\nvarying vec2 vS; varying vec3 vAlong; varying float vFar; uniform float grey, shine;' )
			.replace( '#include <map_fragment>', 'float gr = mix( step( 1.0 - grey, fract( vS.x * 7.31 ) ), grey, vFar ); diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.6 + 0.8 * mix( vS.x, 0.5, vFar ) ), vec3( 0.42, 0.41, 0.39 ), gr ) * mix( 0.4, 1.1, smoothstep( 0.0, 0.7, vS.y ) );' )
			.replace( '#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace( 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );', `
				{
					vec3 T = normalize( vAlong + geometryNormal * ( vS.x - 0.5 ) * 0.18 * ( 1.0 - vFar ) ), H = normalize( directLight.direction + geometryViewDir ), n = nonPerturbedNormalH; float wrap = saturate( ( dot( n, directLight.direction ) + 0.25 ) / 1.25 ), a = dot( normalize( T - n * 0.06 ), H ), b = dot( normalize( T + n * 0.14 ), H );
					vec3 c = material.diffuseContribution; float first = pow( max( 0.0, 1.0 - a * a ), 60.0 ), second = pow( max( 0.0, 1.0 - b * b ), 14.0 );
					reflectedLight.directDiffuse += wrap * directLight.color * ( BRDF_Lambert( c ) + shine * ( first * vec3( 0.022 ) + second * ( c * 0.28 + 0.003 ) ) * smoothstep( 0.05, 0.4, vS.y ) );
				}` ) )
			.replace( '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnonPerturbedNormalH = nonPerturbedNormal * ( gl_FrontFacing ? 1.0 : 1.0 );' ).replace( 'uniform float grey, shine;', 'uniform float grey, shine; vec3 nonPerturbedNormalH;' );

	};
	m.customProgramCacheKey = () => 'real-face-hair-4'; return m;

};


const SKIN = { white: '#c79a80', middle_eastern: '#b0825f', asian: '#c3967a', black: '#6b4a3a' };

export const MOODS = {
	calm: {}, happy: { lip_corner_puller: 0.75, cheek_raiser: 0.65, eyes_closed: 0.08 }, smile: { lip_corner_puller: 0.4, cheek_raiser: 0.25 }, sad: { inner_brow_raiser: 0.9, lip_corner_depressor: 0.6, eyes_closed: 0.15 }, angry: { brow_lowerer: 1, lid_tightener: 0.35, lip_pressor: 0.6 },
	surprised: { upper_lid_raiser: 0.8, inner_brow_raiser: 0.8, outer_brow_raiser: 0.8, jaw_drop: 0.45 }, tired: { eyes_closed: 0.35, inner_brow_raiser: 0.3, lip_corner_depressor: 0.2 }, worried: { inner_brow_raiser: 1, brow_lowerer: 0.4, lip_stretcher: 0.3 },
	sultry: { eyes_closed: 0.42, lip_corner_puller: 0.3, jaw_drop: 0.12 }, bliss: { eyes_closed: 0.88, jaw_drop: 0.32, inner_brow_raiser: 0.55, lip_corner_puller: 0.15 }, gasp: { jaw_drop: 0.6, upper_lid_raiser: 0.3, inner_brow_raiser: 0.65 }, strain: { eyes_closed: 0.7, brow_lowerer: 0.6, lid_tightener: 0.4, jaw_drop: 0.28 }, // for close scenes between adults
};

/**
 * One head. o: { seed, sex: 'female' | 'male', age: 18..90, ancestry: { white: 1 }, skin: '#c89a7c' | none, eyes: '#3b2213', hair: { color, style: 'crop' | 'buzz' | 'receding' | 'bald' | 'none', length: 1, grey: 0..1 },
 * beard: 0..1, moustache: 0..1, brows: 1, detail: 0..1, expressions: [ names ] | 'all' }. Metres; the neck stands on y = 0.066, the eyes are near y = 0.30, the front is +z.
 */
export async function makeHead( pack, o = {} ) {

	const { A, meta, tones, pic } = pack, sex = o.sex ?? 'female', age = o.age ?? 30, band = age < 37 ? 'young' : age < 58 ? 'middleage' : 'old', anc = o.ancestry ?? { white: 1 }, top = Object.entries( anc ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] )[ 0 ][ 0 ], skinName = `${ band }_${ { white: 'caucasian', middle_eastern: 'caucasian', asian: 'asian', black: 'african' }[ top ] }_${ sex }`;
	const { V, J, id, gap, lifted } = shapeOf( pack, { seed: o.seed, sex, ancestry: anc, variety: o.variety } ); o.fit?.( V, J ); const N = normalsOf( pack, V ), hair = { color: '#1c130e', style: sex === 'female' ? 'bob' : 'crop', length: 1, grey: age > 45 ? Math.min( 0.9, ( age - 45 ) / 35 ) : 0, ...o.hair }, detail = o.detail ?? 1;
	const mean = new THREE.Color().setRGB( ...tones[ skinName ].map( ( v ) => v / 255 ), THREE.SRGBColorSpace ), want = new THREE.Color( 0, 0, 0 ), sum = Object.values( anc ).reduce( ( a, b ) => a + b, 0 ), own = seeded( ( o.seed ?? 1 ) + 77 )(); // everyone is a little lighter or darker than the next
	if ( o.skin ) want.set( o.skin ); else { for ( const [ k, v ] of Object.entries( anc ) ) { const c = new THREE.Color( SKIN[ k ] ); want.r += c.r * v / sum; want.g += c.g * v / sum; want.b += c.b * v / sum; } want.multiplyScalar( 0.78 + 0.44 * own ); }
	const tone = new THREE.Color( want.r / mean.r, want.g / mean.g, want.b / mean.b );
	const [ map, normalMap, orm, hairs ] = await Promise.all( [ pic( `skin_${ skinName }.jpg`, true ), pic( `bumps_${ band }.jpg` ), pic( 'shade.jpg' ), pic( 'hairmap.jpg' ) ] );
	const root = new THREE.Group(), parts = {}, color = new THREE.Color( hair.color ), under = color.clone().lerp( new THREE.Color( '#8d8a86' ), hair.grey * 0.6 ), scalp = { crop: 0.9, buzz: 0.72, receding: 0.6, bald: 0.12, none: 0 }[ hair.style ] ?? 1.3;
	root.name = o.name ?? 'RealHead';
	const cornea = new THREE.MeshPhysicalMaterial( { color: 0, roughness: 0.035, ior: 1.45, specularIntensity: 1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.3 } ), eye = eyeMaterial( { color: o.eyes ?? ( top === 'white' ? [ '#3f5f70', '#4a3018', '#5d6b45', '#3b2213' ][ ( o.seed ?? 1 ) % 4 ] : '#2c190e' ), age: Math.min( 1, Math.max( 0, ( age - 20 ) / 60 ) ) } );
	const mats = { skin: skinMaterial( { map, normalMap, orm, hairs, tone, hairColor: under.clone().multiplyScalar( 0.6 ), grown: new THREE.Vector3( scalp, ( o.beard ?? 0 ) * 0.42 + ( o.stubble ?? ( sex === 'male' ? 0.10 : 0 ) ), 0.14 ) } ), leftEye: eye, rightEye: eye, leftCornea: cornea, rightCornea: cornea, mouth: new THREE.MeshPhysicalMaterial( { vertexColors: true, roughness: 0.3, envMapIntensity: 0.3 } ) };
	// expressions, spread out to every point
	const wanted = o.expressions === 'all' || ! o.expressions ? meta.expressions : meta.expressions.filter( ( i ) => o.expressions.includes( meta.names[ i ] ) || o.expressions.includes( meta.names[ i ].replace( /_[lr]$/, '' ) ) );
	const moves = wanted.map( ( i ) => { const v = A[ `e${ i }_v` ], e = A[ 'e' + i ], s = A[ `e${ i }_s` ][ 0 ], f = new Float32Array( V.length ); for ( let k = 0; k < v.length; k ++ ) for ( let c = 0; c < 3; c ++ ) f[ v[ k ] * 3 + c ] = e[ k * 3 + c ] * s; return [ meta.names[ i ], f ]; } );
	const mesh = ( n, g, at ) => { const m = new THREE.Mesh( g, mats[ n ] ); m.name = `${ root.name }_${ n }`; m.userData.at = at; m.castShadow = ! /Cornea|lashes|Eye/.test( n ); m.receiveShadow = ! /Cornea/.test( n ); if ( Object.keys( at ).length ) m.updateMorphTargets(); parts[ n ] = m; root.add( m ); return m; };
	for ( const n of [ 'skin', 'mouth', 'leftEye', 'rightEye', 'leftCornea', 'rightCornea' ] ) {

		const v = A[ n + '_v' ], m = v.length, isEye = /Eye|Cornea/.test( n ), c = isEye ? ( n.startsWith( 'left' ) ? 6 : 9 ) : - 1, pos = new Float32Array( m * 3 ), nor = new Float32Array( m * 3 ), uv = new Float32Array( m * 2 ), g = new THREE.BufferGeometry(), at = {};
		for ( let i = 0; i < m; i ++ ) for ( let k = 0; k < 3; k ++ ) { pos[ i * 3 + k ] = V[ v[ i ] * 3 + k ] - ( isEye ? J[ c + k ] : 0 ); nor[ i * 3 + k ] = N[ v[ i ] * 3 + k ]; if ( k < 2 ) uv[ i * 2 + k ] = A[ n + '_uv' ][ i * 2 + k ] / 65535; }
		g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) ); g.setAttribute( 'normal', new THREE.BufferAttribute( nor, 3 ) ); g.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) ); g.setIndex( new THREE.BufferAttribute( A[ n + '_i' ], 1 ) );
		if ( n === 'skin' ) g.setAttribute( 'ear', new THREE.BufferAttribute( Float32Array.from( v, ( q ) => A.ear[ q ] / 255 ), 1 ) );
		if ( n === 'mouth' ) { const col = new Float32Array( m * 3 ), t = new THREE.Color( age > 55 ? '#c2a983' : '#d6c6a8' ), gum = new THREE.Color( '#8c3b36' ), k = new THREE.Color(), front = J[ 8 ]; for ( let i = 0; i < m; i ++ ) { const w = A.gum[ v[ i ] ] / 85; k.lerpColors( t, gum, Math.min( 1, w ) ); if ( w > 1.5 ) k.set( '#93483f' ); k.multiplyScalar( Math.max( 0.12, Math.min( 1, 0.35 + ( A.ao[ v[ i ] ] / 255 ) * 0.9 ) ) * Math.max( 0.25, Math.min( 1, 1 + ( pos[ i * 3 + 2 ] - front ) * 22 ) ) ); col.set( [ k.r, k.g, k.b ], i * 3 ); } g.setAttribute( 'color', new THREE.BufferAttribute( col, 3 ) ); }
		if ( ! isEye ) { g.morphAttributes.position = []; g.morphTargetsRelative = true; for ( const [ name, full ] of moves ) { const f = new Float32Array( m * 3 ); let any = 0; for ( let i = 0; i < m; i ++ ) for ( let k = 0; k < 3; k ++ ) { const q = full[ v[ i ] * 3 + k ]; f[ i * 3 + k ] = q; any = Math.max( any, Math.abs( q ) ); } if ( any > 5e-5 ) { at[ name ] = g.morphAttributes.position.length; g.morphAttributes.position.push( new THREE.BufferAttribute( f, 3 ) ); } } }
		const q = mesh( n, g, at ); if ( isEye ) q.position.set( J[ c ], J[ c + 1 ], J[ c + 2 ] ); if ( /Cornea/.test( n ) ) q.renderOrder = 2;

	}

	const browC = color.clone().lerp( new THREE.Color( '#8d8a86' ), hair.grey * 0.5 ).multiplyScalar( 0.8 ), grow = ( n, kind, c, s, mv, grey = hair.grey ) => { const { g, at, count } = strands( pack, V, N, kind, s, mv ); if ( ! count ) return; mats[ n ] = hairMaterial( c, { grey, shine: n === 'hair' ? hair.shine ?? 0.7 : 0.3, wide: ( s.width ?? 0.1 ) / 1000, fill: n === 'hair' || n === 'beard' ? 0.8 : n === 'moustache' ? 0.4 : 0.1 } ); mesh( n, g, at ); };
	const around = moves.filter( ( [ n ] ) => /brow|eye|lid|cheek|squint|blink/i.test( n ) ), below = moves.filter( ( [ n ] ) => ! /eyes?_|lid|blink/i.test( n ) );
	if ( ( o.brows ?? 1 ) > 0 ) grow( 'brows', 'brows', browC, { share: ( o.brows ?? 1 ) * ( sex === 'female' ? 0.36 : 0.85 ), width: sex === 'female' ? 0.06 : 0.09, length: sex === 'female' ? 0.72 : 0.95 }, around, hair.grey * 0.6 );
	grow( 'lashes', 'lashes', new THREE.Color( '#0d0a09' ), { width: 0.13, length: sex === 'female' ? 1.25 : 0.95 }, around, 0 );
	if ( o.moustache ) grow( 'moustache', 'moustache', browC, { share: Math.min( 1, 0.35 + o.moustache * 0.65 ), length: 0.4 + 0.4 * o.moustache, width: 0.11, lift: 0.7 }, below );
	if ( o.beard ) grow( 'beard', 'beard', browC, { share: Math.min( 1, 0.3 + o.beard * 0.7 ), length: 0.35 + 1.1 * o.beard, width: 0.125 }, below );
	const eyeY = ( J[ 7 ] + J[ 10 ] ) / 2, crown = V.reduce( ( m, v, i ) => i % 3 === 1 && v > m ? v : m, 0 ), front = J[ 8 ];
	const keep = { receding: ( p ) => { const f = ( p[ 2 ] - front + 0.10 ) / 0.075, u = ( p[ 1 ] - eyeY - 0.035 ) / 0.05; return u > 0 && f > 0 ? Math.max( 0, 1 - f * 1.5 - Math.abs( Math.abs( p[ 0 ] ) - 0.045 ) * - 8 ) * 0.5 : 1; }, bald: ( p ) => p[ 1 ] > eyeY + 0.035 ? 0 : p[ 1 ] > eyeY + 0.015 ? 0.35 : 0.8 }[ hair.style ];
	if ( ! HAIR.includes( hair.style ) ) throw new Error( `no hair called ${ hair.style }. There are: ${ HAIR.join( ', ' ) }` );
	if ( COMBED[ hair.style ] ) { const { g } = combed( pack, V, N, hair.style, { detail, length: hair.length, eyeY, crown, chin: V[ A.mark_v[ 24 ] * 3 + 1 ], around: o.around?.() } ); mats.hair = hairMaterial( color, { grey: hair.grey, shine: hair.shine } ); mesh( 'hair', g, {} ); }
	else if ( hair.style !== 'none' ) grow( 'hair', 'scalp', color, { share: detail * ( hair.style === 'buzz' ? 0.75 : 1 ), length: hair.style === 'buzz' ? 0.22 : hair.style === 'bald' ? 0.4 : hair.length, width: 0.125, lift: 0.6, seg: detail < 0.5 ? 3 : 4, keep }, [] );

	const api = { object: root, parts, names: meta.names,
		/** Fewer and wider hairs, 0.05 .. 1: from a few metres away nobody sees the difference, and most of the work is gone. */
		thin( share ) { for ( const n of [ 'hair', 'beard', 'moustache', 'brows', 'lashes' ] ) { const m = parts[ n ]; if ( ! m ) continue; const part = n === 'hair' || n === 'beard' ? share : Math.min( 1, share * 5 ), all = m.geometry.index.count, one = ( m.geometry.userData.seg - 1 ) * 6; m.geometry.setDrawRange( 0, Math.max( one, Math.round( all / one * part ) * one ) ); m.material.userData.u.bulk.value = part ** - 0.85; } return api; }, points: V, joints: J, id, gap, lifted, eyeY, tone: want, crown,
		/** Expressions by name, 0 to 1: { jaw_drop: 0.3, lip_corner_puller: 0.6 }; a name without _l or _r moves both sides. */
		set( v ) { const no = []; for ( const k of Object.keys( v ) ) if ( ! meta.names.some( ( n ) => n === k || n === k + '_l' || n === k + '_r' ) ) no.push( k ); if ( no.length ) throw new Error( `no expression called ${ no.join( ', ' ) }. There are: ${ [ ...new Set( meta.names.map( ( n ) => n.replace( /_[lr]$/, '' ) ) ) ].join( ', ' ) }` ); for ( const m of Object.values( parts ) ) { if ( ! m.morphTargetInfluences ) continue; m.morphTargetInfluences.fill( 0 ); for ( const [ k, x ] of Object.entries( v ) ) for ( const n of [ k, k + '_l', k + '_r' ] ) if ( n in m.userData.at ) m.morphTargetInfluences[ m.userData.at[ n ] ] = x * ( k.startsWith( 'eyes_closed' ) ? 1.06 : 1 ); } return api; },
		look( yaw, pitch = 0 ) { for ( const n of [ 'leftEye', 'rightEye', 'leftCornea', 'rightCornea' ] ) parts[ n ].rotation.set( - pitch, yaw, 0, 'YXZ' ); return api; } };
	return api;

}
