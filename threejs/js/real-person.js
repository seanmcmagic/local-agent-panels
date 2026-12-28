// Realistic people: a head from real-face.js on MakeHuman's body (CC0), dressed, with a Mixamo-style skeleton.
// Everything is worked out from one body shape: the clothes are tied to the body's points, so they fit every build and height.
import * as THREE from 'three';
import { makeHead, unpack, pictures, fetched, seeded, MOODS } from './real-face.js';

const packs = new Map();
export function loadBodies( base = 'vendor/makehuman/', bytes = fetched( base ) ) {

	if ( ! packs.has( base ) ) packs.set( base, ( async () => ( { ...await unpack( await bytes( 'body.bin.gz' ) ), pic: pictures( bytes ) } ) )().catch( ( e ) => { packs.delete( base ); throw e; } ) );
	return packs.get( base );

}

const clamp = ( v, a, b ) => Math.max( a, Math.min( b, v ) ), lerp = ( a, b, t ) => a + ( b - a ) * t, smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); }, rad = ( d ) => d * Math.PI / 180;
export const BUILDS = { slim: { weight: - 0.75, muscle: - 0.2 }, average: { weight: 0, muscle: 0 }, athletic: { weight: - 0.1, muscle: 0.75 }, stocky: { weight: 0.45, muscle: 0.45 }, heavy: { weight: 1, muscle: 0 } };

/** The body's points in metres for one person. weight and muscle: -1 .. 1; height in metres. */
export function bodyOf( { A, meta }, { sex = 'female', age = 30, ancestry = { white: 1 }, weight = 0, muscle = 0, height } ) {

	const B = Float32Array.from( A.base ), old = clamp( ( age - 25 ) / 65, 0, 1 ), add = ( n, w ) => { if ( ! w ) return; const i = meta.targets.indexOf( n ), T = A[ 't' + i ], s = A[ `t${ i }_s` ][ 0 ] * w; for ( let k = 0; k < B.length; k ++ ) B[ k ] += T[ k ] * s; }, sum = Object.values( ancestry ).reduce( ( a, b ) => a + b, 0 );
	for ( const [ a, w ] of [ [ 'young', 1 - old ], [ 'old', old ] ] ) {

		for ( const [ k, v ] of Object.entries( ancestry ) ) add( `${ sex }_${ a }_${ { white: 'caucasian', middle_eastern: 'caucasian', asian: 'asian', black: 'african' }[ k ] }`, w * v / sum );
		add( `${ sex }_${ a }_${ weight < 0 ? 'thin' : 'heavy' }`, w * Math.abs( weight ) ); add( `${ sex }_${ a }_${ muscle < 0 ? 'weak' : 'strong' }`, w * Math.abs( muscle ) );

	}
	add( `${ sex }_ideal`, 0.35 );
	const tall = () => { let a = 9, b = - 9; for ( const b0 of meta.bones ) for ( const i of b0.tail ) { const y = B[ i * 3 + 1 ]; a = Math.min( a, y ); b = Math.max( b, y ); } return b - a; }, eyes = () => { let s = 0; for ( const i of meta.eyes ) s += B[ i * 3 + 1 ]; return s / meta.eyes.length; }, toes = () => { let a = 9; for ( const b0 of meta.bones ) for ( const i of b0.tail ) a = Math.min( a, B[ i * 3 + 1 ] ); return a; };
	const full = () => eyes() - toes() + 0.115 + 0.015; // to the crown, and the sole of the bare foot
	if ( height ) { const now = full(), n = height > now ? 'tall' : 'short', b0 = B.slice(); add( `${ sex }_${ n }`, 1 ); const far = full() - now, w = clamp( ( height - now ) / far, 0, 1.15 ); for ( let k = 0; k < B.length; k ++ ) B[ k ] = b0[ k ] + ( B[ k ] - b0[ k ] ) * w; }
	return B;

}

/** The axes of a bone: y runs along it, z looks to the front (feet: up). */
function boneTurn( head, tail, face ) {

	const y = tail.clone().sub( head ).normalize(), z = face === 'up' ? new THREE.Vector3( 0, 1, 0 ) : new THREE.Vector3( 0, 0, 1 ), x = y.clone().cross( z ).normalize();
	return new THREE.Quaternion().setFromRotationMatrix( new THREE.Matrix4().makeBasis( x, y, x.clone().cross( y ) ) );

}

const unit3 = ( [ a, b, c ], V ) => { const ux = V[ b ] - V[ a ], uy = V[ b + 1 ] - V[ a + 1 ], uz = V[ b + 2 ] - V[ a + 2 ], wx = V[ c ] - V[ a ], wy = V[ c + 1 ] - V[ a + 1 ], wz = V[ c + 2 ] - V[ a + 2 ], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot( x, y, z ) || 1; return [ x / l, y / l, z / l ]; };
const skinned = ( g, material, skeleton, name, bone_i, bone_w ) => { g.setAttribute( 'skinIndex', new THREE.BufferAttribute( bone_i, 4 ) ); g.setAttribute( 'skinWeight', new THREE.BufferAttribute( bone_w, 4 ) ); const m = new THREE.SkinnedMesh( g, material ); m.name = name; m.castShadow = m.receiveShadow = true; m.bind( skeleton, new THREE.Matrix4() ); m.frustumCulled = false; return m; };

/** Skin under a collar: what nobody can look at from any side is left out, near the opening it is drawn in a little, so it cannot come through when the head turns. */
/** A bare chest: the lower edge of the head's skin fades out over the body's skin, so no line shows where one ends. */
function fadeRim( g, mat, pid, eyeY ) {

	const ix = g.index.array, P = g.attributes.position.array, n = P.length / 3, used = new Map(), fade = new Float32Array( n ).fill( 1 ), rim = new Set();
	for ( let i = 0; i < ix.length; i += 3 ) for ( let k = 0; k < 3; k ++ ) { const a = ix[ i + k ], b = ix[ i + ( k + 1 ) % 3 ], A = pid[ a ], B = pid[ b ], key = A < B ? A * 100000 + B : B * 100000 + A, e = used.get( key ); e ? e[ 0 ] ++ : used.set( key, [ 1, a, b ] ); }
	for ( const [ c, a, b ] of used.values() ) if ( c === 1 ) for ( const q of [ a, b ] ) if ( P[ q * 3 + 1 ] < eyeY - 0.15 ) rim.add( q );
	const R = [ ...rim ]; for ( let i = 0; i < n; i ++ ) { if ( P[ i * 3 + 1 ] > eyeY - 0.12 ) continue; let d = 1; for ( const q of R ) d = Math.min( d, Math.hypot( P[ i * 3 ] - P[ q * 3 ], P[ i * 3 + 1 ] - P[ q * 3 + 1 ], P[ i * 3 + 2 ] - P[ q * 3 + 2 ] ) ); const t = Math.min( 1, Math.max( 0, ( d - 0.001 ) / 0.02 ) ); fade[ i ] = t * t * ( 3 - 2 * t ); }
	fadeSkin( g, mat, fade );

}

/** fade: 0..1 for every point of this skin; 0 is not drawn. Given twice, the two multiply. */
export function fadeSkin( g, mat, fade ) {

	const had = g.attributes.fade; if ( had ) { for ( let i = 0; i < fade.length; i ++ ) had.array[ i ] *= fade[ i ]; had.needsUpdate = true; return; }
	g.setAttribute( 'fade', new THREE.BufferAttribute( fade, 1 ) ); const before = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() ?? '';
	mat.onBeforeCompile = function ( sh, r ) { before?.call( this, sh, r ); sh.vertexShader = 'attribute float fade; varying float vFade;\n' + sh.vertexShader.replace( '#include <begin_vertex>', '#include <begin_vertex>\n vFade = fade;' ); sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace( '#include <alphahash_fragment>', 'diffuseColor.a *= vFade;\n#include <alphahash_fragment>' ); };
	mat.customProgramCacheKey = () => key + ' rim'; mat.alphaHash = true; mat.needsUpdate = true;

}

function under( g, { n, P, ix: own }, A, top, body = false ) { // body: arms and legs, only drawn in, from top to bottom

	const v = A[ n + '_v' ], ix = own ?? A[ n + '_i' ], pos = g.attributes.position.array, nor = g.attributes.normal.array, edges = new Map(), C = 0.008, full = new Set(), id = ( x, y, z ) => ( Math.floor( x / C ) + 256 ) * 262144 + ( Math.floor( y / C ) + 64 ) * 512 + Math.floor( z / C ) + 256;
	for ( let i = 0; i < ix.length; i += 3 ) { const t = [ v[ ix[ i ] ], v[ ix[ i + 1 ] ], v[ ix[ i + 2 ] ] ]; if ( ! body && P[ t[ 0 ] * 3 + 1 ] < top - 0.22 ) continue; const [ a, b, c ] = t.map( ( q ) => [ P[ q * 3 ], P[ q * 3 + 1 ], P[ q * 3 + 2 ] ] ); for ( const [ p, q ] of [ [ t[ 0 ], t[ 1 ] ], [ t[ 1 ], t[ 2 ] ], [ t[ 2 ], t[ 0 ] ] ] ) { const e = p < q ? p + '_' + q : q + '_' + p; edges.set( e, ( edges.get( e ) ?? 0 ) + 1 ); }
		const m = Math.ceil( Math.max( Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ), Math.hypot( c[ 0 ] - a[ 0 ], c[ 1 ] - a[ 1 ], c[ 2 ] - a[ 2 ] ), 1e-4 ) / 0.005 ); for ( let p = 0; p <= m; p ++ ) for ( let q = 0; q <= m - p; q ++ ) { const x = p / m, y = q / m, w = 1 - x - y; full.add( id( a[ 0 ] * w + b[ 0 ] * x + c[ 0 ] * y, a[ 1 ] * w + b[ 1 ] * x + c[ 1 ] * y, a[ 2 ] * w + b[ 2 ] * x + c[ 2 ] * y ) ); } }
	const rim = []; for ( const [ e, c ] of edges ) if ( c === 1 ) for ( const q of e.split( '_' ) ) rim.push( [ P[ q * 3 ], P[ q * 3 + 1 ], P[ q * 3 + 2 ] ] );
	let neck = 0; for ( let i = 0; i < pos.length; i += 3 ) if ( Math.abs( pos[ i + 1 ] - top + 0.02 ) < 0.006 && pos[ i + 2 ] < 0.03 ) neck = Math.max( neck, Math.abs( pos[ i ] ) ); neck = Math.min( neck, 0.085 );
	const deep = new Uint8Array( pos.length / 3 ), move = new Float32Array( pos.length / 3 ), hits = ( x, y, z, dx, dy, dz ) => { const l = Math.hypot( dx, dy, dz ); for ( let t = body ? - 0.004 : 0; t < ( body ? 0.03 : 0.12 ); t += 0.004 ) if ( full.has( id( x + dx / l * t, y + dy / l * t, z + dz / l * t ) ) ) return true; return false; };
	for ( let i = 0; i < deep.length; i ++ ) { const x = pos[ i * 3 ], y = pos[ i * 3 + 1 ], z = pos[ i * 3 + 2 ]; if ( y > top || ! body && y < top - 0.2 ) continue; const a = nor[ i * 3 ], b = nor[ i * 3 + 1 ], c = nor[ i * 3 + 2 ]; if ( ! hits( x, y, z, a, b, c ) ) continue;
		let d = 9; for ( const r of rim ) d = Math.min( d, Math.hypot( r[ 0 ] - x, r[ 1 ] - y, r[ 2 ] - z ) ); move[ i ] = - ( body ? 0.007 : 0.005 ) * smooth( 0.001, 0.015, d ); deep[ i ] = ! body && d > 0.015 && Math.abs( x ) > neck + 0.022 && [ [ 0, 1, 0 ], [ 0, 0.5, 0.8 ], [ 0, 0, 1 ], [ 0.8, 0.5, 0 ], [ - 0.8, 0.5, 0 ], [ 0.7, 0.3, 0.7 ], [ - 0.7, 0.3, 0.7 ], [ 0, 0.5, - 0.8 ] ].every( ( [ p, q, r ] ) => { const X = a + p * 1.2, Y = b + q * 1.2, Z = c + r * 1.2; return X * a + Y * b + Z * c < 0.15 || hits( x, y, z, X, Y, Z ); } ) ? 1 : 0; }
	for ( let i = 0; i < deep.length; i ++ ) if ( move[ i ] ) for ( let k = 0; k < 3; k ++ ) pos[ i * 3 + k ] += nor[ i * 3 + k ] * move[ i ];
	if ( body ) return; const old = g.index.array, keep = []; for ( let i = 0; i < old.length; i += 3 ) if ( ! ( deep[ old[ i ] ] && deep[ old[ i + 1 ] ] && deep[ old[ i + 2 ] ] ) ) keep.push( old[ i ], old[ i + 1 ], old[ i + 2 ] ); g.setIndex( new THREE.BufferAttribute( new Uint16Array( keep ), 1 ) );

}

/** Cloth with a colour of its own for each part: the folds and seams of the picture stay, what is much lighter or darker (buttons, a white collar) keeps its colour. */
function clothMaterial( map, normalMap, lum, tint, roughness ) {

	const m = new THREE.MeshStandardMaterial( { map, normalMap, roughness, side: THREE.DoubleSide } ), u = { lums: { value: new THREE.Vector3( ...lum.map( ( v ) => new THREE.Color().setRGB( v, v, v, THREE.SRGBColorSpace ).r ) ) }, tints: { value: tint.map( ( c ) => new THREE.Color( c ?? '#fff' ) ) }, dyed: { value: new THREE.Vector3( ...tint.map( ( c ) => c ? 1 : 0 ) ) } }; m.userData.u = u; if ( ! tint.some( Boolean ) ) return m;
	m.onBeforeCompile = ( s ) => { Object.assign( s.uniforms, u ); s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nattribute float part; varying float vPart;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;' );
		s.fragmentShader = s.fragmentShader.replace( '#include <common>', '#include <common>\nvarying float vPart; uniform vec3 lums, dyed, tints[ 3 ];' ).replace( '#include <map_fragment>', '#include <map_fragment>\n{ int p = int( vPart + 0.5 ); float l0 = p == 0 ? lums.x : p == 1 ? lums.y : lums.z, on = p == 0 ? dyed.x : p == 1 ? dyed.y : dyed.z, l = dot( diffuseColor.rgb, vec3( 0.21, 0.72, 0.07 ) ); vec3 c = tints[ p ]; on *= 1.0 - smoothstep( 0.22, 0.42, abs( sqrt( l ) - sqrt( l0 ) ) ); c *= clamp( pow( l / max( l0, 0.004 ), 0.65 ), 0.25, 1.7 ); c *= min( 1.0, 0.74 / max( c.r, max( c.g, c.b ) ) ); diffuseColor.rgb = mix( diffuseColor.rgb, c, on ); }' ); };
	m.customProgramCacheKey = () => 'real-cloth-2'; return m;

}

/** An apron over the clothes: bib, waist band, neck straps, and a front that hangs over both legs and goes with them. */
function apron( { P, v, ix }, cloth, bones, by, rest, { color = '#f3f1ea', length = 0.5 } = {}, eyeY ) {

	const h = ( n ) => rest[ bones.indexOf( by[ n ] ) ].h, hip = h( 'LeftUpLeg' ).y, knee = h( 'LeftLeg' ).y, waist = h( 'Spine' ).y + 0.02, top = eyeY - 0.36, low = Math.max( 0.1, length < 0.95 ? Math.min( hip - 0.1, length ) : knee ), C = 0.01, W = 0.26, NX = Math.round( W * 2 / C ) + 1, y0 = low - 0.04, y1 = eyeY - 0.1, NY = Math.round( ( y1 - y0 ) / C ) + 1, Z = new Float32Array( NX * NY ).fill( - 9 ), belt = [];
	// how far the clothes reach to the front, in cells of 1 cm
	for ( let i = 0; i < ix.length; i += 3 ) { const [ a, b, c ] = [ ix[ i ], ix[ i + 1 ], ix[ i + 2 ] ].map( ( q ) => [ P[ v[ q ] * 3 ], P[ v[ q ] * 3 + 1 ], P[ v[ q ] * 3 + 2 ] ] ), m = Math.ceil( Math.max( Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ), Math.hypot( c[ 0 ] - a[ 0 ], c[ 1 ] - a[ 1 ] ), 1e-4 ) / 0.006 ); for ( let p = 0; p <= m; p ++ ) for ( let q = 0; q <= m - p; q ++ ) { const x = p / m, y = q / m, w = 1 - x - y, X = Math.round( ( a[ 0 ] * w + b[ 0 ] * x + c[ 0 ] * y + W ) / C ), Y = Math.round( ( a[ 1 ] * w + b[ 1 ] * x + c[ 1 ] * y - y0 ) / C ); if ( X < 0 || Y < 0 || X >= NX || Y >= NY ) continue; const z = a[ 2 ] * w + b[ 2 ] * x + c[ 2 ] * y; if ( Math.abs( Y * C + y0 - waist ) < 0.016 ) belt.push( a[ 0 ] * w + b[ 0 ] * x + c[ 0 ] * y, z ); if ( z > Z[ Y * NX + X ] ) Z[ Y * NX + X ] = z; } }
	const near = ( x, y, r ) => { const X = clamp( Math.round( ( x + W ) / C ), 0, NX - 1 ), Y = clamp( Math.round( ( y - y0 ) / C ), 0, NY - 1 ); let z = - 9; for ( let j = - r; j <= r; j ++ ) for ( let i = - r; i <= r; i ++ ) { const q = Z[ clamp( Y + j, 0, NY - 1 ) * NX + clamp( X + i, 0, NX - 1 ) ]; if ( q > z ) z = q; } return z; };
	const wide = ( y ) => { let n = 0; const Y = clamp( Math.round( ( y - y0 ) / C ), 0, NY - 1 ), mid = ( NX - 1 ) / 2; while ( n < mid && Z[ Y * NX + mid + n ] > - 9 ) n ++; return n * C; }, hold = wide( waist ), bib = Math.min( 0.135, hold * 0.85 ), side = Math.max( hold, wide( hip - 0.02 ) ) * 0.97;
	const half = ( y ) => y > waist ? lerp( bib, hold * 0.88, 1 - smooth( waist, waist + 0.07, y ) ) : lerp( side, hold * 0.88, smooth( hip, waist, y ) ), pos = [], nor = [], idx = [], bi = [], bw = [], src = cloth.attributes, at = ( n ) => bones.indexOf( by[ n ] ), HI = at( 'Hips' ), LI = at( 'LeftUpLeg' ), RI = at( 'RightUpLeg' );
	const like = ( x, y, z ) => { let d = 9, k = 0; for ( let i = 0; i < src.position.count; i ++ ) { const e = ( src.position.getX( i ) - x ) ** 2 + ( src.position.getY( i ) - y ) ** 2 + ( src.position.getZ( i ) - z ) ** 2; if ( e < d ) { d = e; k = i; } } for ( let q = 0; q < 4; q ++ ) { bi.push( src.skinIndex.array[ k * 4 + q ] ); bw.push( src.skinWeight.array[ k * 4 + q ] ); } };
	const sheet = ( nx, ny, f, weigh ) => { const s = pos.length / 3; for ( let j = 0; j <= ny; j ++ ) for ( let i = 0; i <= nx; i ++ ) { const q = f( i / nx, j / ny ); pos.push( ...q ); weigh( ...q ); } for ( let j = 0; j < ny; j ++ ) for ( let i = 0; i < nx; i ++ ) { const a = s + j * ( nx + 1 ) + i; idx.push( a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1 ); } return s; };
	// the front: over the chest it lies on the shirt, below the hip it hangs and does not follow the gap between the legs
	const NXA = 28, NYA = 46, grid = []; for ( let j = 0; j <= NYA; j ++ ) { const y = lerp( low, top, j / NYA ), row = []; for ( let i = 0; i <= NXA; i ++ ) row.push( near( ( i / NXA * 2 - 1 ) * half( y ), y, 2 ) ); const best = Math.max( ...row ); for ( let i = 0; i <= NXA; i ++ ) { const u = i / NXA * 2 - 1, free = 1 - smooth( hip - 0.12, hip + 0.02, y ); row[ i ] = Math.max( row[ i ], best - 0.05 - 0.10 * Math.abs( u ) ** 2.5, free ? best - 0.05 * ( 1 - free ) - 0.35 * Math.max( 0, Math.abs( u ) - 0.62 ) ** 1.5 : - 9 ); } grid.push( row ); }
	for ( let n = 0; n < 3; n ++ ) for ( let j = 0; j <= NYA; j ++ ) grid[ j ] = grid[ j ].map( ( z, i ) => { let s = 0, w = 0; for ( let b = - 1; b < 2; b ++ ) for ( let a = - 1; a < 2; a ++ ) { const q = grid[ j + b ]?.[ i + a ]; if ( q === undefined ) continue; s += q; w ++; } return Math.max( s / w, z - 0.004 ); } );
	sheet( NXA, NYA, ( a, b ) => { const y = lerp( low, top, b ), i = Math.round( a * NXA ), j = Math.round( b * NYA ), x = ( a * 2 - 1 ) * half( y ), d = 1 - smooth( low, hip, y ); return [ x, y, grid[ j ][ i ] + 0.007 + 0.016 * Math.exp( - ( ( ( y - hip + 0.05 ) / 0.07 ) ** 2 ) ) + 0.005 * d * Math.sin( a * 21 + Math.sin( a * 7 ) * 2 ) ]; }, ( x, y, z ) => { if ( y > hip + 0.03 ) return like( x, y, z ); const leg = smooth( hip + 0.03, hip - 0.13, y ), l = smooth( - 0.09, 0.09, x ); bi.push( HI, LI, RI, 0 ); bw.push( 1 - leg, leg * l, leg * ( 1 - l ), 0 ); } );
	// the band round the waist, and the straps that go up under the collar
	const ring = 56, R = Array.from( { length: ring }, () => 0 ), cz = ( () => { let a = 9, b = - 9; for ( let i = 0; i < belt.length; i += 2 ) if ( Math.abs( belt[ i ] ) < 0.05 ) { a = Math.min( a, belt[ i + 1 ] ); b = Math.max( b, belt[ i + 1 ] ); } return ( a + b ) / 2; } )(); for ( let i = 0; i < belt.length; i += 2 ) { const x = belt[ i ], z = belt[ i + 1 ] - cz, c = Math.round( ( Math.atan2( x, z ) / ( 2 * Math.PI ) + 1 ) * ring ) % ring; R[ c ] = Math.max( R[ c ], Math.hypot( x, z ) ); }
	const mean = R.map( ( r, i ) => ( R[ ( i + ring - 1 ) % ring ] + r * 2 + R[ ( i + 1 ) % ring ] ) / 4 ); sheet( ring, 2, ( a, b ) => { const i = Math.round( a * ring ) % ring, r = Math.max( mean[ i ], R[ i ] ) + 0.003 + 0.008 * smooth( 0, 0.5, Math.cos( a * 2 * Math.PI ) ), t = a * 2 * Math.PI; return [ Math.sin( t ) * r, waist - 0.017 + b * 0.034, cz + Math.cos( t ) * r ]; }, like );
	for ( const s of [ - 1, 1 ] ) sheet( 1, 16, ( a, b ) => { const y = lerp( top - 0.02, y1 - 0.05, b ), x = s * lerp( bib - 0.014, 0.066, b ) + ( a - 0.5 ) * 0.022; return [ x, y, near( x, y, 2 ) + 0.009 ]; }, like );
	const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) ); void nor; g.setIndex( idx ); g.computeVertexNormals(); g.setAttribute( 'skinIndex', new THREE.Uint8BufferAttribute( bi, 4 ) ); g.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( bw, 4 ) );
	const m = new THREE.SkinnedMesh( g, new THREE.MeshStandardMaterial( { color, roughness: 0.9, side: THREE.DoubleSide } ) ); m.castShadow = m.receiveShadow = true; return m;

}

/**
 * One dressed person. o: everything makeHead takes, and { height: metres, build: 'slim' | 'average' | 'athletic' | 'stocky' | 'heavy' or weight and muscle -1..1, wear: outfit name, shoes: shoe name }.
 * Stands on y = 0, looks along +z.
 */
export async function makePerson( faces, bodies, o = {} ) {

	const { A, meta, pic } = bodies, sex = o.sex ?? 'female', ancestry = o.ancestry ?? { white: 1 }, own = seeded( ( o.seed ?? 1 ) + 31 ), b0 = BUILDS[ o.build ?? 'average' ], B = bodyOf( bodies, { sex, ancestry, age: o.age ?? 30, weight: o.weight ?? b0.weight + ( own() - 0.5 ) * 0.2, muscle: o.muscle ?? b0.muscle + ( own() - 0.5 ) * 0.2, height: o.height ?? ( sex === 'male' ? 1.77 : 1.64 ) + ( own() - 0.5 ) * 0.12 } );
	const at = ( list, P = B ) => { const v = new THREE.Vector3(); for ( const i of list ) v.add( new THREE.Vector3( P[ i * 3 ], P[ i * 3 + 1 ], P[ i * 3 + 2 ] ) ); return v.divideScalar( list.length ); };

	// 1. The head comes over: same eye height, same middle of the neck. Around the neck both skins follow one surface, half head and half body in between.
	const eyes = at( meta.eyes ), middle = ( P, list ) => { let a = 9, b = - 9; for ( const i of list ) { a = Math.min( a, P[ i * 3 + 2 ] ); b = Math.max( b, P[ i * 3 + 2 ] ); } return ( a + b ) / 2; }, tri = ( P, T, W, k ) => [ 0, 1, 2 ].map( ( c ) => P[ T[ k * 3 ] * 3 + c ] * W[ k * 3 ] + P[ T[ k * 3 + 1 ] * 3 + c ] * W[ k * 3 + 1 ] + P[ T[ k * 3 + 2 ] * 3 + c ] * W[ k * 3 + 2 ] );
	let around = null; const head = await makeHead( faces, { ...o, around: () => around, fit( V, J ) {

		const dy = eyes.y - ( J[ 7 ] + J[ 10 ] ) / 2, dz = middle( B, A.ringB ) - middle( V, A.ringG ); for ( let i = 0; i < V.length; i += 3 ) { V[ i + 1 ] += dy; V[ i + 2 ] += dz; } for ( let i = 0; i < 12; i += 3 ) { J[ i + 1 ] += dy; J[ i + 2 ] += dz; }
		const V0 = V.slice(), B0 = B.slice(), N = A.hg_v.length, M = A.bh_v.length;
		for ( let k = 0; k < N; k ++ ) { const s = A.hg_s[ k ], q = tri( B0, A.hg_t, A.hg_w, k ), i = A.hg_v[ k ] * 3; for ( let c = 0; c < 3; c ++ ) V[ i + c ] = lerp( q[ c ], V0[ i + c ], s ); }
		for ( let k = 0; k < M; k ++ ) { const s = A.bh_s[ k ], q = tri( V0, A.bh_t, A.bh_w, k ), i = A.bh_v[ k ] * 3; for ( let c = 0; c < 3; c ++ ) B[ i + c ] = lerp( B0[ i + c ], q[ c ], s ); }
		{ const pts = [], ix = A.body_i, v = A.body_v, top = eyes.y - 0.08, low = eyes.y - 0.62; for ( let i = 0; i < ix.length; i += 3 ) { const a = v[ ix[ i ] ] * 3, b = v[ ix[ i + 1 ] ] * 3, c = v[ ix[ i + 2 ] ] * 3; if ( B[ a + 1 ] > top || B[ a + 1 ] < low || Math.abs( B[ a ] ) > 0.23 ) continue; for ( let u = 0; u <= 4; u ++ ) for ( let w = 0; w <= 4 - u; w ++ ) { const p = u / 4, q = w / 4, r = 1 - p - q; pts.push( B[ a ] * r + B[ b ] * p + B[ c ] * q, B[ a + 1 ] * r + B[ b + 1 ] * p + B[ c + 1 ] * q, B[ a + 2 ] * r + B[ b + 2 ] * p + B[ c + 2 ] * q ); } } around = pts; around.pad = ( o.wear ?? '' ) === 'none' ? 0.003 : 0.012; } // (clothes are a little thicker than skin) // shoulders, back and chest, for long hair to lie on

	} } );

	// 2. Clothes: each point hangs on three points of the body, a little away from it
	const wear = o.wear ?? ( sex === 'male' ? 'male_casualsuit04' : 'female_casualsuit01' ), shoes = o.shoes ?? 'shoes01', cloth = [];
	const anat = o.anatomy && wear === 'none' && ! o.paint && meta.clothes[ 'anat_' + sex ] ? 'anat_' + sex : null; // an undressed adult: makeRealPeople only asks for it with mature mode on
	for ( const n of [ wear, shoes, anat ] ) { if ( ! n || n === 'none' ) continue; const c = meta.clothes[ n ]; if ( ! c ) throw new Error( `no clothes called ${ n }. There are: ${ Object.keys( meta.clothes ).join( ', ' ) }` );
		const b = A[ n + '_b' ], w = A[ n + '_w' ], f = A[ n + '_o' ], P = new Float32Array( b.length ), sc = [ 'x', 'y', 'z' ].map( ( k, i ) => { const s = c.scale[ k ]; return s ? Math.abs( B[ s[ 0 ] * 3 + i ] - B[ s[ 1 ] * 3 + i ] ) / s[ 2 ] : 1; } );
		for ( let k = 0; k < b.length / 3; k ++ ) { const q = tri( B, b, w, k ); for ( let i = 0; i < 3; i ++ ) P[ k * 3 + i ] = q[ i ] + f[ k * 3 + i ] * sc[ i ]; } cloth.push( { n, P, shoe: /^shoes/.test( n ), skin: n === anat } ); }
	// collars lie outside the neck, trouser legs outside the socks
	const outfit = cloth.find( ( c ) => ! c.shoe && ! c.skin ), boots = cloth.find( ( c ) => c.shoe );
	if ( outfit ) {

		const S = faces.A.skin_v, SI = faces.A.skin_i, V = head.points, y0 = eyes.y - 0.24, y1 = eyes.y - 0.12, T = []; for ( let i = 0; i < SI.length; i += 3 ) { const a = S[ SI[ i ] ] * 3; if ( V[ a + 1 ] > y0 && V[ a + 1 ] < y1 ) T.push( [ a, S[ SI[ i + 1 ] ] * 3, S[ SI[ i + 2 ] ] * 3 ] ); }
		const cells = new Map(), C = 0.02, id = ( x, y, z ) => `${ Math.floor( x / C ) },${ Math.floor( y / C ) },${ Math.floor( z / C ) }`; for ( const t of T ) { const m = [ 0, 1, 2 ].map( ( k ) => ( V[ t[ 0 ] + k ] + V[ t[ 1 ] + k ] + V[ t[ 2 ] + k ] ) / 3 ), u = unit3( t, V ), k = id( ...m ); cells.has( k ) ? cells.get( k ).push( [ m, u ] ) : cells.set( k, [ [ m, u ] ] ); }
		const P = outfit.P; for ( let i = 0; i < P.length; i += 3 ) { if ( P[ i + 1 ] < y0 || P[ i + 1 ] > y1 ) continue; let d = 0.02, b = null; for ( let x = - 1; x < 2; x ++ ) for ( let y = - 1; y < 2; y ++ ) for ( let z = - 1; z < 2; z ++ ) for ( const q of cells.get( id( P[ i ] + x * C, P[ i + 1 ] + y * C, P[ i + 2 ] + z * C ) ) ?? [] ) { const r = Math.hypot( q[ 0 ][ 0 ] - P[ i ], q[ 0 ][ 1 ] - P[ i + 1 ], q[ 0 ][ 2 ] - P[ i + 2 ] ); if ( r < d ) { d = r; b = q; } } if ( ! b ) continue; const out = ( P[ i ] - b[ 0 ][ 0 ] ) * b[ 1 ][ 0 ] + ( P[ i + 1 ] - b[ 0 ][ 1 ] ) * b[ 1 ][ 1 ] + ( P[ i + 2 ] - b[ 0 ][ 2 ] ) * b[ 1 ][ 2 ]; if ( out < 0.0035 ) for ( let k = 0; k < 3; k ++ ) P[ i + k ] += b[ 1 ][ k ] * ( 0.0035 - out ); }
		if ( boots ) { const low = P.reduce( ( m, v, i ) => i % 3 === 1 && v < m ? v : m, 9 ), part = A[ boots.n + '_part' ], Q = boots.P; if ( low < at( meta.bones.find( ( b ) => /LeftLeg/.test( b.name ) ).head ).y - 0.2 ) for ( const s of [ 'Left', 'Right' ] ) { const k = at( meta.bones.find( ( b ) => b.name.endsWith( s + 'Leg' ) ).head ), f = at( meta.bones.find( ( b ) => b.name.endsWith( s + 'Leg' ) ).tail ); for ( let i = 0; i < part.length; i ++ ) { if ( part[ i ] !== 2 || ( Q[ i * 3 ] > 0 ) !== ( k.x > 0 ) ) continue; const t = ( Q[ i * 3 + 1 ] - f.y ) / ( k.y - f.y ), w = smooth( low - 0.005, low + 0.03, Q[ i * 3 + 1 ] ) * 0.45; Q[ i * 3 ] += ( lerp( f.x, k.x, t ) - Q[ i * 3 ] ) * w; Q[ i * 3 + 2 ] += ( lerp( f.z, k.z, t ) - Q[ i * 3 + 2 ] ) * w; } } }

	}
	// trousers cut off above the knee: shorts
	const cut = o.short && outfit ? at( meta.bones.find( ( b ) => /LeftLeg$/.test( b.name ) ).head ).y + 0.05 : - 9; if ( cut > - 9 ) { const v = A[ outfit.n + '_v' ], ix = A[ outfit.n + '_i' ], P = outfit.P, keep = []; for ( let i = 0; i < ix.length; i += 3 ) if ( [ 0, 1, 2 ].some( ( k ) => P[ v[ ix[ i + k ] ] * 3 + 1 ] > cut ) ) keep.push( ix[ i ], ix[ i + 1 ], ix[ i + 2 ] ); for ( const i of new Set( keep.map( ( q ) => v[ q ] ) ) ) if ( P[ i * 3 + 1 ] < cut ) P[ i * 3 + 1 ] = cut; outfit.ix = new Uint16Array( keep ); }
	let ground = 9; for ( const c of cloth ) for ( let i = 1; i < c.P.length; i += 3 ) ground = Math.min( ground, c.P[ i ] ); if ( ! boots ) for ( let i = 1; i < B.length; i += 3 ) ground = Math.min( ground, B[ i ] );
	const down = ( P ) => { for ( let i = 1; i < P.length; i += 3 ) P[ i ] -= ground; }; down( B ); for ( const c of cloth ) down( c.P ); // (the outfit's points move with it)

	// 3. The skeleton, from the same points
	const root = o.root ?? new THREE.Group(), bones = [], by = {}, rest = []; if ( ! o.root ) root.name = o.name ?? 'Person'; const [ stay, turned, big ] = [ root.position.clone(), root.quaternion.clone(), root.scale.clone() ]; root.position.set( 0, 0, 0 ); root.quaternion.identity(); root.scale.set( 1, 1, 1 ); const above = root.parent; above?.remove( root ); // (built standing at the middle of the world, then put back)
	for ( const b of meta.bones ) { const h = at( b.head ), t = at( b.tail ), q = boneTurn( h, t, b.face ), bone = new THREE.Bone(), p = b.parent < 0 ? null : rest[ b.parent ]; bone.name = b.name.replace( ':', '' ); rest.push( { h, q } ); if ( p ) { const inv = p.q.clone().invert(); bone.position.copy( h ).sub( p.h ).applyQuaternion( inv ); bone.quaternion.copy( inv ).multiply( q ); bones[ b.parent ].add( bone ); } else { bone.position.copy( h ); bone.quaternion.copy( q ); root.add( bone ); } bones.push( bone ); by[ bone.name.replace( 'mixamorig', '' ) ] = bone; }
	root.updateMatrixWorld( true ); const skeleton = new THREE.Skeleton( bones ), headBone = by.Head, iHead = bones.indexOf( headBone ), parts = {};

	const lay = ( P, v, uv, ix, normals ) => { // points of a part -> geometry, with normals taken over the whole part so picture seams do not show
		const n = v.length, pos = new Float32Array( n * 3 ), nor = new Float32Array( n * 3 ), u = new Float32Array( n * 2 ), g = new THREE.BufferGeometry(); for ( let i = 0; i < n; i ++ ) { for ( let k = 0; k < 3; k ++ ) { pos[ i * 3 + k ] = P[ v[ i ] * 3 + k ]; nor[ i * 3 + k ] = normals[ v[ i ] * 3 + k ]; } u[ i * 2 ] = uv[ i * 2 ] / 65535; u[ i * 2 + 1 ] = uv[ i * 2 + 1 ] / 65535; }
		g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) ); g.setAttribute( 'normal', new THREE.BufferAttribute( nor, 3 ) ); g.setAttribute( 'uv', new THREE.BufferAttribute( u, 2 ) ); g.setIndex( new THREE.BufferAttribute( ix, 1 ) ); return g; };
	const round = ( P, v, ix ) => { const N = new Float32Array( P.length ); for ( let i = 0; i < ix.length; i += 3 ) { const a = v[ ix[ i ] ] * 3, b = v[ ix[ i + 1 ] ] * 3, c = v[ ix[ i + 2 ] ] * 3, ux = P[ b ] - P[ a ], uy = P[ b + 1 ] - P[ a + 1 ], uz = P[ b + 2 ] - P[ a + 2 ], wx = P[ c ] - P[ a ], wy = P[ c + 1 ] - P[ a + 1 ], wz = P[ c + 2 ] - P[ a + 2 ], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; for ( const k of [ a, b, c ] ) { N[ k ] += x; N[ k + 1 ] += y; N[ k + 2 ] += z; } } for ( let i = 0; i < N.length; i += 3 ) { const l = Math.hypot( N[ i ], N[ i + 1 ], N[ i + 2 ] ) || 1; N[ i ] /= l; N[ i + 1 ] /= l; N[ i + 2 ] /= l; } return N; };
	const pick = ( v, bi, bw ) => { const I = new Uint8Array( v.length * 4 ), W = new Float32Array( v.length * 4 ); for ( let i = 0; i < v.length; i ++ ) for ( let k = 0; k < 4; k ++ ) { I[ i * 4 + k ] = bi[ v[ i ] * 4 + k ]; W[ i * 4 + k ] = bw[ v[ i ] * 4 + k ] / 255; } return [ I, W ]; };

	// 4. Skin that shows: hands, forearms, legs. What the clothes hide is left out.
	const hide = new Uint8Array( A.body_v.length ); for ( const c of cloth ) { const h = A[ c.n + '_hide' ]; for ( let i = 0; i < h.length; i ++ ) if ( c.shoe || B[ A.body_v[ i ] * 3 + 1 ] + ground > cut + 0.05 ) hide[ i ] |= h[ i ]; }
	const all = A.body_i, kept = [], core = A.body_core, ring = ( A.body_ring?.[ 0 ] ?? 0 ) * 3, paint = ! outfit && A.body_rest && o.paint ? o.paint : null; for ( let i = 0; i < all.length; i += 3 ) { const t = [ all[ i ], all[ i + 1 ], all[ i + 2 ] ]; if ( ( outfit && i >= all.length - ring ) || t.every( ( q ) => hide[ q ] ) || ( outfit && core && t.some( ( q ) => core[ q ] ) ) ) continue; kept.push( ...t ); } // a dressed person has no torso or hips: the clothes are there. Underwear and swimwear are the body's own surface in another material
	const skinColor = head.tone.clone(), dark = skinColor.r * 0.21 + skinColor.g * 0.72 + skinColor.b * 0.07 < 0.13, bodyMat = new THREE.MeshPhysicalMaterial( { map: await pic( outfit || ! core ? ( dark ? 'body_dark.jpg' : 'body_light.jpg' ) : dark ? ( sex === 'female' ? 'body_dark_f.jpg' : 'body_dark.jpg' ) : sex === 'male' ? 'body_light_m.jpg' : 'body_light.jpg', true ), color: skinColor.multiplyScalar( 2.4 ), // the picture holds how skin varies, 1 being 1 / 2.4
		 polygonOffset: ! outfit, polygonOffsetFactor: 1, polygonOffsetUnits: 2, roughness: 0.55, specularIntensity: 0.7, sheen: 0.1, sheenColor: new THREE.Color( '#ffd9c4' ) } );
	parts.body = skinned( lay( B, A.body_v, A.body_uv, new Uint16Array( kept ), round( B, A.body_v, all ) ), bodyMat, skeleton, root.name + '_body', ...pick( A.body_v, A.bone_i, A.bone_w ) ); root.add( parts.body ); for ( const c of cloth ) if ( ! c.skin ) under( parts.body.geometry, c, A, 9, true );
	if ( paint ) { // underwear and swimwear: the body's own surface, drawn as cloth. Where the cloth is comes from where each point is on the standing body, so its edges are clean lines. paint: { zones: [ 2 briefs, 3 chest, 4 middle, 5 trunks ], top, bottom, stockings: colour, trim: true }
		const g = parts.body.geometry, n = A.body_v.length, tor = new Float32Array( n ); for ( let i = 0; i < n; i ++ ) tor[ i ] = A.body_tor[ i ]; g.setAttribute( 'rest', new THREE.BufferAttribute( new Float32Array( A.body_rest ), 3 ) ); g.setAttribute( 'tor', new THREE.BufferAttribute( tor, 1 ) ); parts.body.userData.wearing = paint;
		const Z = paint.zones ?? [], U = { gK: { value: new THREE.Vector3( ...meta.garment ) }, gOn: { value: new THREE.Vector4( + Z.includes( 2 ), + Z.includes( 3 ), + Z.includes( 4 ), + Z.includes( 5 ) ) }, gTop: { value: new THREE.Color( paint.top ?? '#fff' ) }, gBottom: { value: new THREE.Color( paint.bottom ?? paint.top ?? '#fff' ) }, gSt: { value: new THREE.Vector4( ...new THREE.Color( paint.stockings ?? '#000' ).toArray(), paint.stockings ? 1 : 0 ) }, gTrim: { value: paint.trim ? 1 : 0 } };
		bodyMat.onBeforeCompile = ( sh ) => { Object.assign( sh.uniforms, U ); sh.vertexShader = 'attribute vec3 rest; attribute float tor; varying vec3 vRest; varying float vTor;\n' + sh.vertexShader.replace( '#include <begin_vertex>', '#include <begin_vertex>\n vRest = rest; vTor = tor;' );
			sh.fragmentShader = 'varying vec3 vRest; varying float vTor; uniform vec3 gK, gTop, gBottom; uniform vec4 gOn, gSt; uniform float gTrim; float gWorn = 0.0;\n' + sh.fragmentShader.replace( '#include <map_fragment>', `#include <map_fragment>
	if ( vTor > 0.5 ) { float ax = abs( vRest.x ), y = vRest.y, f = smoothstep( - 0.03, 0.03, vRest.z );
		float br = min( gK.x + 0.075 - y, y - ( gK.y - 0.012 + mix( 0.45, 0.75, f ) * ax ) ), bra = min( y - ( gK.z - mix( 0.05, 0.06, f ) ), gK.z + mix( - 0.012, 0.055 - 0.035 * exp( - ax * ax / 0.0012 ), f ) - y ), mid = min( y - gK.x, gK.z - y ), tr = min( gK.x + 0.075 - y, y - ( gK.y - 0.10 ) );
		float lower = max( gOn.x > 0.5 ? br : - 1.0, gOn.w > 0.5 ? tr : - 1.0 ), upper = max( gOn.y > 0.5 ? bra : - 1.0, gOn.z > 0.5 ? mid : - 1.0 ), g = max( lower, upper );
		if ( gSt.a > 0.5 && y < gK.y - 0.13 ) { diffuseColor.rgb = mix( diffuseColor.rgb, gSt.rgb, y > gK.y - 0.165 ? 0.96 : 0.74 ); gWorn = 0.5; }
		if ( g > 0.0 ) { vec3 c = upper > lower ? gTop : gBottom; if ( gTrim > 0.5 && g < 0.006 ) c = mix( c, vec3( dot( c, vec3( 0.33 ) ) > 0.2 ? 0.0 : 1.0 ), 0.3 ); diffuseColor.rgb = c; gWorn = 1.0; } }` ).replace( '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, 0.85, gWorn );' ); }; bodyMat.customProgramCacheKey = () => 'worn'; }
	for ( const c of cloth ) {

		const n = c.n, v = A[ n + '_v' ], b = A[ n + '_b' ], w = A[ n + '_w' ], P = c.P, g = lay( P, v, A[ n + '_uv' ], c.ix ?? A[ n + '_i' ], round( P, v, c.ix ?? A[ n + '_i' ] ) ), I = new Uint8Array( v.length * 4 ), W = new Float32Array( v.length * 4 );
		for ( let i = 0; i < v.length; i ++ ) { const sum = new Map(); for ( let k = 0; k < 3; k ++ ) { const j = b[ v[ i ] * 3 + k ], q = Math.max( 0, w[ v[ i ] * 3 + k ] ); for ( let e = 0; e < 4; e ++ ) { const x = A.bone_w[ j * 4 + e ] * q; if ( x ) sum.set( A.bone_i[ j * 4 + e ], ( sum.get( A.bone_i[ j * 4 + e ] ) ?? 0 ) + x ); } } const top = [ ...sum ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 4 ), t = top.reduce( ( s, x ) => s + x[ 1 ], 0 ) || 1; top.forEach( ( [ q, x ], k ) => { I[ i * 4 + k ] = q; W[ i * 4 + k ] = x / t; } ); }
		g.setAttribute( 'part', new THREE.BufferAttribute( Float32Array.from( v, ( q, i ) => A[ n + '_tint' ]?.[ i ] ?? A[ n + '_part' ][ q ] ), 1 ) );
		const info = meta.clothes[ n ], tint = c.shoe ? [ o.shoeColor, null, null ] : [ o.top, o.bottom, o.shirt ], mat = c.skin ? Object.assign( bodyMat.clone(), { map: await pic( n + '.jpg', true ), polygonOffset: false, side: THREE.DoubleSide } ) : clothMaterial( await pic( n + '.jpg', true ), info.normal ? await pic( n + '_n.jpg' ) : null, info.lum, tint, c.shoe ? 0.55 : 0.88 );
		const kind = c.skin ? 'anatomy' : c.shoe ? 'shoes' : 'clothes', m = skinned( g, mat, skeleton, `${ root.name }_${ kind }`, I, W ); parts[ kind ] = m; root.add( m );

	}

	if ( o.apron && outfit ) { const m = apron( { P: outfit.P, v: A[ outfit.n + '_v' ], ix: A[ outfit.n + '_i' ] }, parts.clothes.geometry, bones, by, rest, o.apron, eyes.y - ground ); m.bind( skeleton, new THREE.Matrix4() ); m.name = root.name + '_apron'; parts.apron = m; root.add( m ); }

	// 5. The head: its skin bends with neck and chest; eyes, teeth and hair ride on the head bone
	const lower = new THREE.Matrix4().makeTranslation( 0, - ground, 0 ), inv = new THREE.Matrix4().copy( headBone.matrixWorld ).invert();
	for ( const [ n, m ] of Object.entries( head.parts ) ) {

		if ( n === 'skin' ) { m.geometry.translate( 0, - ground, 0 ); if ( ! outfit ) fadeRim( m.geometry, m.material, faces.A.skin_v, eyes.y - ground ); if ( outfit ) under( m.geometry, outfit, A, eyes.y - 0.13 - ground ); const s = skinned( m.geometry, m.material, skeleton, root.name + '_face', ...pick( faces.A.skin_v, A.head_bone_i, A.head_bone_w ) ); s.userData.at = m.userData.at; s.updateMorphTargets(); head.parts.skin = s; parts.face = s; root.add( s ); continue; }
		m.applyMatrix4( lower ); m.applyMatrix4( inv ); m.name = m.name.replace( 'RealHead', root.name ); headBone.add( m ); parts[ n ] = m;

	}
	void iHead;

	// 6. Turning bones in the body's own directions: x to its left, y up, z ahead
	const local = bones.map( ( b, i ) => { const p = meta.bones[ i ].parent, qp = p < 0 ? new THREE.Quaternion() : rest[ p ].q; return { a: qp.clone().invert(), b: rest[ i ].q }; } ), E = new THREE.Euler(), Q = new THREE.Quaternion();
	const turn = ( name, x = 0, y = 0, z = 0, order = 'XYZ' ) => { const i = bones.indexOf( by[ name ] ); by[ name ].quaternion.copy( local[ i ].a ).multiply( Q.setFromEuler( E.set( x, y, z, order ) ) ).multiply( local[ i ].b ); };
	const q3 = ( x, y = 0, z = 0 ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( x, y, z ) ), swing = ( name, q ) => { const i = bones.indexOf( by[ name ] ); by[ name ].quaternion.copy( local[ i ].a ).multiply( q ).multiply( local[ i ].b ); }, from = ( a, b ) => new THREE.Quaternion().setFromUnitVectors( a.clone().normalize(), b.clone().normalize() );
	const p = ( n ) => rest[ bones.indexOf( by[ n ] ) ].h, tall = head.crown - ground, api = { object: root, group: root, bones: by, skeleton, parts, head, turn, height: tall,
		/** How far the clothes reach to the front (or, with -1, to the back) at this height on the standing body. */
		front( y, way = 1 ) { let z = 0; const q = ( parts.clothes ?? parts.body ).geometry.attributes.position; for ( let i = 0; i < q.count; i ++ ) if ( Math.abs( q.getY( i ) - y ) < 0.03 && Math.abs( q.getX( i ) ) < 0.06 ) z = way * Math.max( way * z, way * q.getZ( i ) ); return z; } };
	{ const size = new THREE.Box3( new THREE.Vector3( - 0.34, 0, - 0.3 ), new THREE.Vector3( 0.34, tall + 0.02, 0.34 ) ), ball = new THREE.Sphere( new THREE.Vector3( 0, tall / 2, 0 ), tall * 0.75 ); for ( const m of Object.values( parts ) ) if ( m.isSkinnedMesh ) { m.computeBoundingBox = () => {}; m.computeBoundingSphere = () => {}; m.boundingBox = size; m.boundingSphere = ball; m.frustumCulled = true; } }
	root.position.copy( stay ); root.quaternion.copy( turned ); root.scale.copy( big ); above?.add( root );
	mover( api, { p, swing, turn, q3, from, tall, hips: by.Hips, faces } );
	return api;

}

/** What an arm can do besides hanging and swinging. In degrees, from the hanging arm (k: 1 left, -1 right; t: seconds): first a twist about itself, then forward ( - ) or back, inward, and out to the side. fist: how far the fingers close, index: that one alone. hand: the wrist bends down. thumb: away from the palm. */
export const ARMS = {
	down: null,
	hold: () => ( { up: [ 0, 4, 0, 5 ], low: [ 0, - 48, 3, 0 ], hand: 34, fist: 1.1 } ), // a closed hand holds a rod across the forearm: this way it points ahead,
	upright: () => ( { up: [ 0, - 4, 0, 4 ], low: [ 0, - 84, 6, 0 ], fist: 1.1 } ), // and this way it stands
	carry: () => ( { up: [ 25, - 14, 0, 4 ], low: [ 84, - 80, 14, 0 ], fist: 0.05, thumb: - 60 } ),
	point: () => ( { up: [ 0, - 84, 4, 0 ], low: [ 0, - 87, 4, 0 ], fist: 1.25, index: 0.04 } ),
	raise: () => ( { up: [ 0, - 132, 0, 8 ], low: [ 0, - 164, 0, 4 ], fist: 0.25 } ),
	wave: ( t ) => ( { up: [ 40, - 12, 0, 62 ], low: [ 85, - 8, 0, 168 + 17 * Math.sin( t * 7.5 ) ], fist: 0.1 } ),
	talk: ( t, k ) => { const a = t * 1.9 + k, b = Math.sin( a ) * 0.6 + Math.sin( a * 1.7 + 2 * k ) * 0.4, c = Math.sin( a * 0.8 + 1 ); return { up: [ 15, - 12 - 6 * b, 0, 8 ], low: [ 45, - 66 - 20 * b, 14 + 12 * c, 0 ], fist: 0.3 }; },
	reach: () => ( { up: [ 0, - 68, 0, 6 ], low: [ 0, - 96, 10, 0 ], fist: 0.15 } ), // both hands on the shoulders of someone who stands 0.45 m ahead, face to face
	embrace: () => ( { up: [ 20, - 48, 0, 10 ], low: [ 60, - 74, 46, 0 ], fist: 0.2 } ), // arms round someone who stands 0.3 m ahead
	hips: () => ( { up: [ 0, 20, 0, 40 ], low: [ - 20, - 14, 0, - 50 ], fist: 0.75 } ),
};

/** Standing, walking and running on this person's own legs. The feet are placed first (a foot on the ground moves back exactly as fast as the body goes forward, so it cannot slide), then knees and hips follow from them. */
function mover( api, { p, swing, turn, q3, from, tall, hips } ) {

	const GAIT = { walk: { cycle: 1.06, duty: 0.62, lift: 0.055, strike: 17, push: 40, lean: 2, swing: 19, bend: 12, twist: 5, bob: 0 }, run: { cycle: 0.70, duty: 0.36, lift: 0.22, strike: 6, push: 48, lean: 8, swing: 38, bend: 78, twist: 9, bob: 0.03 } }, V3 = ( x, y, z ) => new THREE.Vector3( x, y, z ), size = tall / 1.75;
	const leg = {}; for ( const [ s, S ] of [ [ 'L', 'Left' ], [ 'R', 'Right' ] ] ) { const h = p( S + 'UpLeg' ), k = p( S + 'Leg' ), a = p( S + 'Foot' ), t = p( S + 'ToeBase' ); leg[ s ] = { h, L1: h.distanceTo( k ), L2: k.distanceTo( a ), ank: [ a.y, 0 ], ball: [ t.y, t.z - a.z ], heel: [ 0.006, - 0.055 * size ], z0: a.z - h.z,
		up: from( k.clone().sub( h ), V3( ( s === 'L' ? 1 : - 1 ) * 0.012, - 1, 0 ) ), low: from( a.clone().sub( k ), V3( ( s === 'L' ? 1 : - 1 ) * 0.012, - 1, 0 ) ) }; }
	const arm = {}; for ( const [ s, S, k ] of [ [ 'L', 'Left', 1 ], [ 'R', 'Right', - 1 ] ] ) { const a = p( S + 'Arm' ), e = p( S + 'ForeArm' ), w = p( S + 'Hand' ), f = p( S + 'HandMiddle1' ), i1 = p( S + 'HandIndex1' ), p1 = p( S + 'HandPinky1' ); arm[ s ] = { ru: e.clone().sub( a ).normalize(), rl: w.clone().sub( e ).normalize(), L1: a.distanceTo( e ), L2: e.distanceTo( w ), up: from( e.clone().sub( a ), V3( k * 0.17, - 1, 0 ) ), low: from( w.clone().sub( e ), V3( k * 0.05, - 1, 0.03 ) ), S, k, along: f.clone().sub( w ).normalize(), across: p1.clone().sub( i1 ).normalize(), f, close: Object.fromEntries( [ 'Index', 'Ring', 'Pinky' ].map( ( n ) => { const d = ( q ) => p( `${ S }Hand${ q }2` ).clone().sub( p( `${ S }Hand${ q }1` ) ); return [ n, new THREE.Quaternion().slerp( from( d( n ), d( 'Middle' ) ), 0.7 ) ]; } ) ) }; }
	const st = { head: { at: null, turn: 0, nod: 0, tilt: 0, y: 0, p: 0, r: 0 }, sit: null, lean: 0, k: 1, snap: null, last: null, motion: null, reach: { L: null, R: null }, speed: 0, phase: 0, t: Math.random() * 50, v: 0, path: null, mood: {}, arms: { L: { way: 'down', k: 1 }, R: { way: 'down', k: 1 } }, still: false, blink: 2 + Math.random() * 3, eye: [ 0, 0 ], eyeTo: [ 0, 0 ], eyeAt: 1 }, hipY = Math.min( leg.L.h.y, leg.R.h.y ), top = hips.position.clone();
	api.object.updateMatrixWorld( true ); const chest0 = api.object.getWorldQuaternion( new THREE.Quaternion() ).invert().multiply( api.bones.Spine2.getWorldQuaternion( new THREE.Quaternion() ) ); // how the chest is turned when standing straight: arms are set from the chest, so a hand's place must be seen from there
	const about = ( l, piv, pitch, z ) => { const y = l.ank[ 0 ] - piv[ 0 ], d = - piv[ 1 ], c = Math.cos( pitch ), s = Math.sin( pitch ); return [ piv[ 0 ] + y * c - d * s, z + piv[ 1 ] + y * s + d * c ]; };
	const foot = ( l, u, g, step, w ) => { // u: 0 the heel touches .. duty the toes leave .. 1

		const strike = - rad( g.strike ) * w, push = rad( g.push ) * w, d = g.duty, stance = ( q ) => { const a = strike * ( 1 - smooth( 0, 0.22, q ) ) + push * smooth( 0.55, 1, q ); return [ ...about( l, a < 0 ? l.heel : l.ball, a, lerp( step / 2, - step / 2, q ) ), a ]; };
		if ( u < d ) return stance( u / d );
		const q = ( u - d ) / ( 1 - d ), a = stance( 1 ), b = stance( 0 ), e = q * q * ( 3 - 2 * q ), up = Math.sin( Math.PI * q ), f = lerp( a[ 2 ], b[ 2 ], smooth( 0, 0.85, q ) ), toe = lerp( 1, 0.4, smooth( 0, 0.5, q ) ), least = about( l, f < 0 ? l.heel : l.ball, f, 0 )[ 0 ] + 0.07 * Math.sin( Math.max( 0, f ) * ( 1 - toe ) );
		return [ Math.max( lerp( a[ 0 ], b[ 0 ], e ) + g.lift * size * w * up, least + 0.025 * w * Math.sqrt( up ) ), lerp( a[ 1 ], b[ 1 ], e ), f, toe ];

	};
	const pose = () => {

		const v = st.v / api.object.scale.x, r = smooth( 1.9, 3.1, v / Math.sqrt( size ) ), g = Object.fromEntries( Object.keys( GAIT.walk ).map( ( k ) => [ k, lerp( GAIT.walk[ k ], GAIT.run[ k ], r ) ] ) ), w = smooth( 0, 0.7, v ), idle = 1 - w, sway = Math.sin( st.t * 0.55 ) * idle, breath = Math.sin( st.t * 1.6 );
		const cyc = Math.min( g.cycle * Math.sqrt( size ) * lerp( 1.25, 1, smooth( 0.3, 1.4, v ) ), 1.02 * size / Math.max( 1e-6, v * g.duty ) ), step = v * cyc * g.duty; st.cycle = cyc;
		const F = { L: foot( leg.L, st.phase % 1, g, step, w ), R: foot( leg.R, ( st.phase + 0.5 ) % 1, g, step, w ) }; F.L[ 1 ] += 0.015 * idle; F.R[ 1 ] -= 0.015 * idle;
		const sit = st.sit; if ( sit ) for ( const s of [ 'L', 'R' ] ) { const l = leg[ s ]; F[ s ] = sit.kneel ? [ 0.075 * size, - l.L2 * 0.985 - l.z0 * 0.5, 1.25, 0 ] : [ l.ank[ 0 ] + sit.feet, l.L1 * sit.out - l.z0 * 0.5, 0, 1 ]; } // kneeling: the knees on the ground, the feet behind // sitting: the feet go ahead of the seat and the knees fold as far as the seat is low
		let hip = hipY - ( 0.004 + 0.010 * w + 0.03 * r ) * size + g.bob * w * Math.cos( ( st.phase - g.duty / 2 ) * 4 * Math.PI + Math.PI ); for ( const s of [ 'L', 'R' ] ) hip = Math.min( hip, F[ s ][ 0 ] + Math.sqrt( Math.max( 0.01, ( ( leg[ s ].L1 + leg[ s ].L2 ) * 0.998 ) ** 2 - ( F[ s ][ 1 ] + leg[ s ].z0 * 0.5 ) ** 2 ) ) );
		if ( sit ) hip = sit.kneel ? Math.min( leg.L.L1, leg.R.L1 ) + 0.05 * size : sit.seat + 0.085 * size;
		let wideNow = sit ? sit.spread : 0, leanNow = st.lean, side = 0; for ( const s of [ 'L', 'R' ] ) F[ s ][ 3 ] ??= 1;
		if ( st.k < 1 && st.snap ) { const e = smooth( 0, 1, st.k ), o = st.snap; for ( const s of [ 'L', 'R' ] ) for ( let i = 0; i < 4; i ++ ) F[ s ][ i ] = lerp( o.F[ s ][ i ], F[ s ][ i ], e ); hip = lerp( o.hip, hip, e ); wideNow = lerp( o.wide, wideNow, e ); leanNow = lerp( o.lean, leanNow, e ); } // from one way of standing, sitting or kneeling to the next, in 0.7 s
		st.last = { F: { L: F.L.slice(), R: F.R.slice() }, hip, wide: wideNow, lean: leanNow };
		let fore = 0; if ( st.motion ) { const mo = st.motion, ph = ( st.t / mo.period + mo.phase ) * 2 * Math.PI; hip += mo.bob * size * Math.sin( ph ); leanNow += rad( mo.rock ) * Math.sin( ph + 1.2 ); side = mo.sway * Math.sin( ph ); fore = mo.push * size * Math.sin( ph ); } // a movement that repeats, on top of how they stand, sit or kneel
		hips.position.copy( top ); hips.position.y += hip - hipY; hips.position.x += sway * 0.006 + side; hips.position.z += fore; // (push: the hips go forward and back, the way most movement between two people goes)
		{ const H = st.head, aim = H.at?.(); let y = rad( H.turn ), p = rad( H.nod ); if ( aim ) { const d = api.object.worldToLocal( aim.clone() ).sub( api.object.worldToLocal( api.bones.Head.getWorldPosition( V3( 0, 0, 0 ) ) ) ); y += clamp( Math.atan2( d.x, d.z ), - 1.05, 1.05 ); p += clamp( - Math.atan2( d.y, Math.hypot( d.x, d.z ) ) - leanNow, - 0.75, 0.75 ); } H.y += ( y - H.y ) * 0.18; H.p += ( p - H.p ) * 0.18; H.r += ( rad( H.tilt ) - H.r ) * 0.18; } // the head turns to somebody, a little each frame
		const c = Math.cos( st.phase * 2 * Math.PI ), tw = rad( g.twist ) * w * c;
		for ( const [ s, S ] of [ [ 'L', 'Left' ], [ 'R', 'Right' ] ] ) {

			const l = leg[ s ], [ fy, fz0, fp, toe = 1 ] = F[ s ], fz = fz0 + l.z0 * 0.5, dy = hip - fy, D = Math.min( Math.hypot( dy, fz ), l.L1 + l.L2 - 1e-4 ), to = Math.atan2( fz, dy ), a = Math.acos( clamp( ( l.L1 ** 2 + D * D - l.L2 ** 2 ) / ( 2 * l.L1 * D ), - 1, 1 ) ), k = Math.PI - Math.acos( clamp( ( l.L1 ** 2 + l.L2 ** 2 - D * D ) / ( 2 * l.L1 * l.L2 ), - 1, 1 ) ), th = - ( to + a );
			const wide = q3( 0, ( s === 'L' ? 1 : - 1 ) * rad( wideNow ), 0 ), up = wide.clone().multiply( q3( th ) ).multiply( l.up ), low = wide.clone().multiply( q3( th + k ) ).multiply( l.low ), ft = wide.clone().multiply( q3( fp ) ); swing( S + 'UpLeg', up ); swing( S + 'Leg', up.clone().invert().multiply( low ) ); swing( S + 'Foot', low.clone().invert().multiply( ft ) ); swing( S + 'ToeBase', q3( - Math.max( 0, fp ) * toe ) );

		}
		turn( 'Spine', rad( g.lean ) * w + 0.006 * breath * idle + leanNow * 0.5, tw * 0.4, - sway * 0.012 ); turn( 'Spine1', leanNow * 0.5, tw * 0.4, 0 ); turn( 'Spine2', 0.008 * breath, tw * 0.4, sway * 0.010 ); turn( 'Neck', - rad( g.lean ) * 0.5 * w + st.head.p * 0.4, - tw * 0.5 + st.eye[ 0 ] * 0.10 + st.head.y * 0.4, st.head.r * 0.4 ); turn( 'Head', - rad( g.lean ) * 0.4 * w + st.head.p * 0.6 + 0.01 * Math.sin( st.t * 0.8 ) * idle, - tw * 0.6 + st.head.y * 0.6 + st.eye[ 0 ] * 0.25 + 0.03 * Math.sin( st.t * 0.31 ) * idle, st.head.r * 0.6 + 0.012 * Math.sin( st.t * 0.43 ) * idle );
		for ( const [ s, k ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) {

			const a = arm[ s ], f = k * c, up = q3( rad( g.swing ) * w * f + 0.02 * breath * idle ).multiply( a.up ), low = q3( rad( g.swing ) * w * f - rad( g.bend + ( f < 0 ? 12 : 0 ) * Math.abs( f ) * ( 1 - r ) ) * lerp( 0.8, 1, w ) ).multiply( a.low ), m = st.arms[ s ], own = st.reach[ s ] ? { fist: 0.2 } : ARMS[ m.way ]?.( st.still ? 0 : st.t, k ), put = ( q, [ t, x, y, z ], rest ) => q.copy( q3( 0, 0, rad( k * z ) ) ).multiply( q3( 0, rad( - k * y ), 0 ) ).multiply( q3( rad( x + g.swing * 0.12 * w * f ) ) ).multiply( q3( 0, rad( k * t ), 0 ) ).multiply( rest );
			if ( own?.up ) { put( up, own.up, a.up ); put( low, own.low, a.low ); }
			const aim = st.reach[ s ]?.(); if ( aim ) { // the hand goes to a place in the world: shoulder, elbow and wrist are found from it
				const sh = api.object.worldToLocal( api.bones[ a.S + 'Arm' ].getWorldPosition( V3( 0, 0, 0 ) ) ), d = api.object.worldToLocal( aim.clone() ).sub( sh ), D = clamp( d.length() - 0.06, Math.abs( a.L1 - a.L2 ) + 0.01, a.L1 + a.L2 - 0.004 ), dir = d.normalize(), x = ( a.L1 * a.L1 - a.L2 * a.L2 + D * D ) / ( 2 * D ), h = Math.sqrt( Math.max( 0, a.L1 * a.L1 - x * x ) ), bent = api.object.getWorldQuaternion( new THREE.Quaternion() ).invert().multiply( api.bones.Spine2.getWorldQuaternion( new THREE.Quaternion() ) ).multiply( chest0.clone().invert() ).invert(); dir.applyQuaternion( bent ); const hint = V3( k * 0.5, - 1, - 0.35 ), perp = hint.sub( dir.clone().multiplyScalar( hint.dot( dir ) ) ).normalize(), E = dir.clone().multiplyScalar( x ).addScaledVector( perp, h ); // (bent: what leaning does to the chest, taken out again)
				up.copy( from( a.ru, E ) ); low.copy( from( a.rl, dir.clone().multiplyScalar( D ).sub( E ) ) ); } if ( m.k < 1 && m.from ) { const e = smooth( 0, 1, m.k ); up.copy( m.from[ 0 ].clone().slerp( up, e ) ); low.copy( m.from[ 1 ].clone().slerp( low, e ) ); } m.now = [ up, low ];
			swing( a.S + 'Arm', up ); swing( a.S + 'ForeArm', up.clone().invert().multiply( low ) ); swing( a.S + 'Hand', q3( rad( own?.hand ?? 0 ) * ( m.k < 1 ? m.k : 1 ) ) );
			swing( a.S + 'HandThumb1', new THREE.Quaternion().setFromAxisAngle( a.along, k * rad( own?.thumb ?? 0 ) ) );
			for ( const n of [ 'Index', 'Middle', 'Ring', 'Pinky' ] ) for ( const j of [ 1, 2, 3 ] ) swing( `${ a.S }Hand${ n }${ j }`, new THREE.Quaternion().setFromAxisAngle( a.across, k * ( own ? n === 'Index' && own.index || own.fist : lerp( { Index: 0.16, Middle: 0.22, Ring: 0.26, Pinky: 0.28 }[ n ], 0.9, r ) ) * ( j === 1 ? 0.8 : 1 ) ).multiply( j === 1 && a.close[ n ] || new THREE.Quaternion() ) );

		}

	};
	const face = () => { const b = st.blink < 0.16 ? Math.sin( Math.PI * Math.min( 1, st.blink / 0.16 ) ) : 0; api.head.set( { ...st.mood, ...( b > ( st.mood.eyes_closed ?? 0 ) ? { eyes_closed: b } : {} ) } ); api.head.look( st.eye[ 0 ], st.eye[ 1 ] ); };
	const follow = ( dt ) => { const w = st.path, o = api.object, [ x, z ] = w.points[ w.i ], dx = x - o.position.x, dz = z - o.position.z, d = Math.hypot( dx, dz ); if ( d < Math.max( 0.08, st.v * 0.06 ) ) { if ( w.i + 1 < w.points.length ) w.i ++; else if ( w.loop && w.points.length > 1 ) w.i = 0; else { st.path = null; st.speed = 0; } return; } const off = Math.atan2( Math.sin( Math.atan2( dx, dz ) - o.rotation.y ), Math.cos( Math.atan2( dx, dz ) - o.rotation.y ) ); o.rotation.y += clamp( off, - 3.2 * dt, 3.2 * dt ); st.speed = w.speed * clamp( 1.25 - Math.abs( off ) * 1.2, 0.12, 1 ) * clamp( d / 0.35, 0.35, 1 ); };
	Object.defineProperties( api, Object.getOwnPropertyDescriptors( { // (Object.assign would copy the value of speed, not the setter)
		gait: GAIT, state: st, pose,
		get speed() { return st.speed; }, get path() { return st.path; }, set speed( v ) { st.speed = Math.max( 0, + v || 0 ); },
		/** Walk along points [ x, z ] in turn and start again: [ [ 0, 3 ], [ 0, -3 ] ]. loop: false stops at the last. */
		walk( points, { speed = 1.35, loop = true } = {} ) { st.path = { points: points.map( ( q ) => q.isVector3 ? [ q.x, q.z ] : [ q[ 0 ], q.at( - 1 ) ] ), i: 0, speed, loop }; return api; },
		stop() { st.path = null; st.speed = 0; return api; },
		/** The head turns to where place() says (a Vector3 in the world, asked every frame); null: straight ahead again. */
		face( place ) { st.head.at = place || null; return api; },
		/** The head by hand, in degrees, on top of face(): turn to their left, nod down (minus: back), tilt to the shoulder. */
		headPose( { turn = 0, nod = 0, tilt = 0 } = {} ) { Object.assign( st.head, { turn: clamp( turn, - 70, 70 ), nod: clamp( nod, - 50, 50 ), tilt: clamp( tilt, - 35, 35 ) } ); return api; },
		/** hand 'L' or 'R' goes to where place() says (a Vector3 in the world, asked every frame), or back to its arm pose with null. */
		reach( s, place ) { const m = st.arms[ s ]; m.from = m.now?.map( ( x ) => x.clone() ); m.k = 0; st.reach[ s ] = place || null; return api; },
		/** A movement that repeats: { bob: metres the hips go up and down, rock: degrees the back rocks, sway: metres the hips go side to side, period: seconds, phase: 0..1 }, or null to stop. */
		motion( m ) { st.motion = m ? { bob: clamp( + m.bob || 0, 0, 0.25 ), rock: clamp( + m.rock || 0, 0, 40 ), sway: clamp( + m.sway || 0, 0, 0.2 ), push: clamp( + m.push || 0, 0, 0.2 ), period: clamp( + m.period || 1.2, 0.25, 20 ), phase: + m.phase || 0 } : null; return api; },
		/** What was just asked for is there at once, not after 0.7 s. */
		settle() { st.k = 1; for ( const m of Object.values( st.arms ) ) m.k = 1; for ( let i = 0; i < 30; i ++ ) pose(); return api; },
		/** Sit on something seat metres above the feet's ground. spread: degrees each knee turns outwards; lean: degrees the back leans forward; out: how far ahead the feet are (1 a thigh's length); feet: metres the feet are above the ground. */
		sit( seat = 0.45, { spread = 8, lean = 0, out = 0.95, feet = 0 } = {} ) { st.path = null; st.speed = 0; st.v = 0; st.snap = st.last; st.k = 0; st.sit = { seat: clamp( seat, 0.02, 1.2 ), spread: clamp( spread, 0, 75 ), out: clamp( out, 0.1, 1.9 ), feet: clamp( feet, - 0.5, 1 ) }; st.lean = rad( clamp( lean, - 40, 60 ) ); pose(); return api; },
		/** On the knees, upright. spread: degrees each knee turns outwards; lean: degrees the back leans forward. */
		kneel( { spread = 6, lean = 0 } = {} ) { st.path = null; st.speed = 0; st.v = 0; st.snap = st.last; st.k = 0; st.sit = { kneel: true, seat: 0, spread: clamp( spread, 0, 75 ), out: 0, feet: 0 }; st.lean = rad( clamp( lean, - 40, 80 ) ); pose(); return api; },
		stand() { st.snap = st.last; st.k = 0; st.sit = null; st.lean = 0; pose(); return api; },
		lean( deg = 0 ) { st.snap = st.last; st.k = 0; st.lean = rad( clamp( deg, - 40, 60 ) ); pose(); return api; },
		/** { L: 'hold', R: 'wave' }, names from ARMS. at once: no movement towards it. */
		arms( q, atOnce ) { for ( const s of [ 'L', 'R' ] ) { const m = st.arms[ s ]; if ( ! q[ s ] || q[ s ] === m.way ) continue; m.from = m.now?.map( ( x ) => x.clone() ); m.way = q[ s ]; m.k = atOnce ? 1 : 0; } pose(); return api; },
		/** A mood by name, or expressions by name 0..1. */
		mood( m ) { const v = typeof m === 'string' ? MOODS[ m ] : m; if ( ! v ) throw new Error( `no mood called ${ m }. There are: ${ Object.keys( MOODS ).join( ', ' ) }` ); api.head.set( v ); st.mood = { ...v }; face(); return api; },
		look( yaw, pitch = 0 ) { st.eyeTo = [ clamp( yaw, - 0.6, 0.6 ), clamp( pitch, - 0.4, 0.4 ) ]; st.eyeAt = 1e9; st.eye = st.eyeTo.slice(); face(); return api; },
		update( dt, { forward = false } = {} ) {

			dt = Math.min( dt, 0.1 ); if ( st.path ) follow( dt ); st.t += dt; st.k = Math.min( 1, st.k + dt / 0.7 ); for ( const m of Object.values( st.arms ) ) m.k = Math.min( 1, m.k + dt / 0.45 ); st.v += ( st.speed - st.v ) * Math.min( 1, dt * 6 ); if ( Math.abs( st.speed - st.v ) < 0.004 ) st.v = st.speed; pose(); st.phase = ( st.phase + dt / Math.max( 0.2, st.cycle ) * ( st.v > 0.01 ? 1 : 0 ) ) % 1; if ( forward || st.path ) { const o = api.object; o.position.x += Math.sin( o.rotation.y ) * st.v * dt; o.position.z += Math.cos( o.rotation.y ) * st.v * dt; }
			st.blink -= dt; if ( st.blink < 0 ) st.blink = 2 + Math.random() * 4; st.eyeAt -= dt; if ( st.eyeAt < 0 ) { st.eyeAt = 0.6 + Math.random() * 2.6; st.eyeTo = Math.random() < 0.55 ? [ 0, 0 ] : [ ( Math.random() - 0.5 ) * 0.5, ( Math.random() - 0.5 ) * 0.16 ]; } for ( const k of [ 0, 1 ] ) st.eye[ k ] += ( st.eyeTo[ k ] - st.eye[ k ] ) * Math.min( 1, dt * 16 ); face();

		},
	} ) );
	pose();

}
