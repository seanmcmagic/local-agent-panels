// MetaHumans in the panel: people the user exported from their own Unreal project and packed for the web (one skeleton in
// metres, face shapes with ARKit names, garments as separate files). Nothing of Epic's ships with the panel; without a
// folder that has a metahumans.json, this file does nothing. Server side: assets.mjs. Guide: metahumans.
//
// - fitMocap: a clip made for the mocap sets' mannequin becomes an ordinary clip for this skeleton, so blending, routines
//   and move_to in assets.js work unchanged.
// - wear: garments are bound to the body's own bones; the skin under them is tucked in and the feet are cut under shoes.
// - a small driver per person blinks, eases between expressions and turns the eyes.
import * as THREE from 'three';
import { tuckBody } from './metahuman-tuck.js';

const V = ( x, y, z ) => new THREE.Vector3( x, y, z ), Q = () => new THREE.Quaternion();
const swing = ( a, b ) => Q().setFromUnitVectors( a.clone().normalize(), b.clone().normalize() );

/** The packed character node inside an object, or null. */
export function personOf( root ) { let p = null; root?.traverse( ( o ) => { if ( ! p && o.userData.metahuman ) p = o; } ); return p; }

// ---- skeleton
const boneMap = ( node ) => { const m = new Map(); node.traverse( ( o ) => { if ( o.isBone ) m.set( o.name, o ); } ); return m; };

// The bind pose, kept with the character: poses change, and clips and clothes are fitted against the bind.
function bindOf( node ) {

	if ( ! node.userData.bind ) { const b = {}; for ( const [ n, o ] of boneMap( node ) ) b[ n ] = [ ...o.position.toArray(), ...o.quaternion.toArray() ].map( ( v ) => + v.toFixed( 6 ) ); node.userData.bind = b; }
	return node.userData.bind;

}

// Parents first, with bind positions and turns in the character's own frame.
function skeletonOf( node ) {

	const bind = bindOf( node ), list = [], at = new Map();
	const walk = ( o, parent ) => {

		let me = parent;
		if ( o.isBone && bind[ o.name ] ) {

			const b = bind[ o.name ], p = V( b[ 0 ], b[ 1 ], b[ 2 ] ), q = Q().set( b[ 3 ], b[ 4 ], b[ 5 ], b[ 6 ] ).normalize(), up = parent >= 0 ? list[ parent ] : null;
			me = list.length; at.set( o.name, me );
			list.push( { name: o.name, parent, p, q, wq: up ? up.wq.clone().multiply( q ) : q.clone(), wp: up ? p.clone().applyQuaternion( up.wq ).add( up.wp ) : p.clone() } );

		}

		for ( const c of o.children ) walk( c, me );

	};
	walk( node, - 1 );
	return { list, at };

}

/** Stand easily instead of in the A-pose: arms down with a soft elbow, palms to the thighs. */
export function relax( node ) {

	const b = boneMap( node ), bind = bindOf( node );
	for ( const [ n, o ] of b ) if ( bind[ n ] ) { o.position.fromArray( bind[ n ], 0 ); o.quaternion.fromArray( bind[ n ], 3 ); }
	node.updateWorldMatrix( true, true );
	const rq = node.getWorldQuaternion( Q() ), rqi = rq.clone().invert();
	const pos = ( o ) => o.getWorldPosition( V() ), toW = ( v ) => v.applyQuaternion( rq ), toL = ( v ) => v.applyQuaternion( rqi );
	const turn = ( o, q ) => { const w = o.getWorldQuaternion( Q() ).premultiply( q ); o.quaternion.copy( o.parent.getWorldQuaternion( Q() ).invert().multiply( w ) ); o.updateMatrixWorld( true ); };
	for ( const s of [ 'l', 'r' ] ) {

		const cl = b.get( 'clavicle_' + s ), ua = b.get( 'upperarm_' + s ), la = b.get( 'lowerarm_' + s ), h = b.get( 'hand_' + s ); if ( ! cl || ! ua || ! la || ! h ) continue;
		const side = Math.sign( toL( pos( la ).sub( pos( ua ) ) ).x ) || 1;
		let d = pos( ua ).sub( pos( cl ) ).normalize(), t = toL( d.clone() ); t.y -= 0.05; turn( cl, swing( d, toW( t ) ) );
		turn( ua, swing( pos( la ).sub( pos( ua ) ), toW( V( side * 0.14, - 1, - 0.01 ) ) ) );
		d = pos( h ).sub( pos( la ) ).normalize(); t = toL( d.clone() ); t.z += 0.08; turn( la, swing( d, toW( t ) ) );
		const i1 = b.get( 'index_01_' + s ), p1 = b.get( 'pinky_01_' + s ); if ( ! i1 || ! p1 ) continue;
		const ax = pos( h ).sub( pos( la ) ).normalize(), flat = ( v ) => v.sub( ax.clone().multiplyScalar( v.dot( ax ) ) ).normalize();
		const a = flat( pos( i1 ).sub( pos( p1 ) ) ), w = flat( toW( V( - side * 0.35, 0, 1 ) ) );
		turn( la, Q().setFromAxisAngle( ax, Math.atan2( a.clone().cross( w ).dot( ax ), a.dot( w ) ) ) );

	}

}

// ---- clips
// Which source bone turns which of ours. Two names: halfway between them (we have more spine and neck bones).
const TURNS = { pelvis: [ 'pelvis' ], spine_01: [ 'spine_01' ], spine_02: [ 'spine_01', 'spine_02' ], spine_03: [ 'spine_02' ], spine_04: [ 'spine_02', 'spine_03' ], spine_05: [ 'spine_03' ], neck_01: [ 'neck_01' ], neck_02: [ 'neck_01', 'head' ], head: [ 'head' ] };
for ( const s of [ '_l', '_r' ] ) for ( const n of [ 'clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball' ] ) TURNS[ n + s ] = [ n + s ];
// Limbs whose rest direction differs between the two bodies (A-pose against T-pose): bone -> the child that shows it.
const LIMB = { upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', thigh: 'calf', calf: 'foot' };

// A 3ds Max Biped (the Rocketbox people): its bones under the names used here, in metres in the character's own frame.
const BIPED = { Pelvis: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'head', Clavicle: 'clavicle', UpperArm: 'upperarm', Forearm: 'lowerarm', Hand: 'hand', Thigh: 'thigh', Calf: 'calf', Foot: 'foot', Toe0: 'ball', Finger1: 'index_01', Finger2: 'middle_01', Finger4: 'pinky_01' };
/** @param {Map} [pose] bone -> { p, q }: how the body stands without a clip (its own transforms when left out) */
export function bipedSkeleton( root, pose ) {

	const list = [], at = new Map();
	const walk = ( o, parent ) => {

		const up = parent >= 0 ? list[ parent ] : null, r = pose?.get( o ), q = ( r?.q || o.quaternion ).clone(), p = ( r?.p || o.position ).clone().multiplyScalar( up ? up.scale : 1 );
		const m = /^Bip0?1[ _]+(?:([LR])[ _]+)?(\w+)$/i.exec( o.name ), n = m && BIPED[ m[ 2 ] ] ? BIPED[ m[ 2 ] ] + ( m[ 1 ] ? '_' + m[ 1 ].toLowerCase() : '' ) : o.name, me = list.length;
		if ( ! at.has( n ) ) at.set( n, me );
		list.push( { name: n, track: o.name, parent, p, q, scale: ( up ? up.scale : 1 ) * o.scale.x, wq: up ? up.wq.clone().multiply( q ) : q.clone(), wp: up ? p.clone().applyQuaternion( up.wq ).add( up.wp ) : p.clone() } );
		for ( const c of o.children ) if ( ! c.isMesh || c.children.length ) walk( c, me );

	};
	for ( const c of root.children ) walk( c, - 1 );
	return { list, at, turns: { ...TURNS, spine_02: [ 'spine_02' ], spine_03: [ 'spine_03' ] } };

}

/**
 * A clip made on the mocap sets' mannequin (or another body with the same bone names) as an ordinary clip for this body.
 * @param {object} node  a MetaHuman, or what bipedSkeleton() answered for a Biped character
 */
export function fitMocap( clip, source, node, fps = 30 ) {

	const sb = new Map(); source.traverse( ( o ) => { const n = o.name.toLowerCase(); if ( TURNS[ n ] || /^(middle|index|pinky)_01_[lr]$/.test( n ) ) sb.set( n, sb.get( n ) || o ); } );
	for ( const n of [ 'pelvis', 'spine_01', 'thigh_l', 'calf_l', 'foot_l', 'upperarm_l', 'hand_l' ] ) if ( ! sb.has( n ) ) throw new Error( `This clip cannot be fitted to this character: its skeleton has no ${ n }.` );
	if ( ! sb.has( 'spine_03' ) ) sb.set( 'spine_03', sb.get( 'spine_02' ) || sb.get( 'spine_01' ) );
	if ( ! sb.has( 'spine_02' ) ) sb.set( 'spine_02', sb.get( 'spine_01' ) );
	if ( ! sb.has( 'neck_01' ) ) sb.set( 'neck_01', sb.get( 'spine_03' ) );
	if ( ! sb.has( 'head' ) ) sb.set( 'head', sb.get( 'neck_01' ) );
	source.updateMatrixWorld( true );
	const wq = ( n ) => sb.get( n ).getWorldQuaternion( Q() ), wp = ( n ) => sb.get( n ).getWorldPosition( V() );
	const { list, at, turns = TURNS } = node.list ? node : skeletonOf( node ), T = ( n ) => list[ at.get( n ) ];
	for ( const n of [ 'pelvis', 'thigh_l', 'calf_l', 'foot_l', 'upperarm_l' ] ) if ( ! at.has( n ) ) throw new Error( `This clip cannot be fitted to this character: it has no ${ n } bone.` );

	// our bones as they would be at the source's rest pose
	const restInv = {}; for ( const n of sb.keys() ) restInv[ n ] = wq( n ).invert();
	const start = {};
	for ( const n of Object.keys( turns ) ) {

		if ( ! at.has( n ) ) continue;
		start[ n ] = T( n ).wq.clone();
		const m = n.match( /^(\w+)(_[lr])$/ ), to = m && LIMB[ m[ 1 ] ] && LIMB[ m[ 1 ] ] + m[ 2 ];
		if ( ! to || ! at.has( to ) || ! sb.has( to ) || ! sb.has( n ) ) continue;
		const dt = T( to ).wp.clone().sub( T( n ).wp ).normalize(), ds = wp( to ).sub( wp( n ) ).normalize(), q = swing( dt, ds );
		const i = 'index_01' + m[ 2 ], p = 'pinky_01' + m[ 2 ];
		if ( m[ 1 ] === 'hand' && at.has( i ) && at.has( p ) && sb.has( i ) && sb.has( p ) ) { // the palm must face the same way too

			const flat = ( v ) => v.sub( ds.clone().multiplyScalar( v.dot( ds ) ) ).normalize();
			const a = flat( T( i ).wp.clone().sub( T( p ).wp ).applyQuaternion( q ) ), b = flat( wp( i ).sub( wp( p ) ) );
			q.premultiply( Q().setFromAxisAngle( ds, Math.atan2( a.clone().cross( b ).dot( ds ), a.dot( b ) ) ) );

		}

		start[ n ].premultiply( q );

	}

	const feet = [ 'foot_l', 'foot_r', 'ball_l', 'ball_r' ].filter( ( n ) => sb.has( n ) && at.has( n ) );
	const hip0 = wp( 'pelvis' ), low0 = Math.min( ...feet.map( ( n ) => wp( n ).y ) ), restLow = Math.min( ...feet.map( ( n ) => T( n ).wp.y ) );
	const size = ( T( 'pelvis' ).wp.y - restLow ) / Math.max( 1e-6, hip0.y - low0 ); // leg length, ours over theirs

	const mixer = new THREE.AnimationMixer( source ); mixer.clipAction( clip ).play();
	const n = Math.max( 2, Math.min( 6000, Math.ceil( clip.duration * fps ) + 1 ) ), times = new Float32Array( n ), hips = new Float32Array( n * 3 );
	const names = list.filter( ( b ) => start[ b.name ] ).map( ( b ) => b.name ), out = Object.fromEntries( names.map( ( k ) => [ k, new Float32Array( n * 4 ) ] ) );
	const W = list.map( () => Q() ), P = list.map( () => V() ), D = {}, tmp = Q();
	let low = Infinity, srcLow = Infinity; const hipW = [], gap = [], fwd = []; // gap: the lower foot above where it stands at rest
	const up = list[ at.get( 'pelvis' ) ].parent, upq = up >= 0 ? list[ up ].wq.clone().invert() : Q(), upp = up >= 0 ? list[ up ].wp : V(), per = 1 / ( up >= 0 ? list[ up ].scale || 1 : 1 ); // per: the parent bone may count in centimetres
	for ( let f = 0; f < n; f ++ ) {

		// the last sample just before the end, or a looping clip would wrap to its start
		const t = times[ f ] = Math.min( clip.duration, f / ( n - 1 ) * clip.duration ); mixer.setTime( Math.min( t, clip.duration - 1e-4 ) ); source.updateMatrixWorld( true );
		for ( const k of sb.keys() ) D[ k ] = wq( k ).multiply( restInv[ k ] );
		const hip = wp( 'pelvis' ).sub( hip0 ).multiplyScalar( size ).add( T( 'pelvis' ).wp );
		for ( let i = 0; i < list.length; i ++ ) {

			const b = list[ i ], s = start[ b.name ], pq = b.parent >= 0 ? W[ b.parent ] : null;
			if ( s ) { const k = turns[ b.name ]; tmp.copy( D[ k[ 0 ] ] ); if ( k[ 1 ] ) tmp.slerp( D[ k[ 1 ] ], 0.5 ); W[ i ].copy( tmp ).multiply( s ); } else if ( pq ) W[ i ].copy( pq ).multiply( b.q ); else W[ i ].copy( b.q );
			if ( b.name === 'pelvis' ) P[ i ].copy( hip ); else if ( pq ) P[ i ].copy( b.p ).applyQuaternion( pq ).add( P[ b.parent ] ); else P[ i ].copy( b.p );
			if ( s ) ( pq ? tmp.copy( pq ).invert().multiply( W[ i ] ) : tmp.copy( W[ i ] ) ).toArray( out[ b.name ], f * 4 );

		}

		let above = Infinity; for ( const k of feet ) { low = Math.min( low, P[ at.get( k ) ].y ); srcLow = Math.min( srcLow, wp( k ).y ); above = Math.min( above, P[ at.get( k ) ].y - T( k ).wp.y ); }
		gap.push( above );
		hipW.push( hip ); fwd.push( V( 0, 0, 1 ).applyQuaternion( D.pelvis ).setY( 0 ) );

	}

	// Studio floors slope: over one walk the feet climb or sink a few centimetres. Level that. (Stairs and jumps are far more: left alone.)
	const from = hipW[ 0 ].clone(), way = hipW.at( - 1 ).clone().sub( from ).setY( 0 ), third = Math.ceil( n / 3 ), lowest = ( a ) => a.reduce( ( m, x ) => Math.min( m, x ), Infinity );
	const climb = lowest( gap.slice( - third ) ) - lowest( gap.slice( 0, third ) );
	if ( way.length() > 0.5 && Math.abs( climb ) < 0.12 ) hipW.forEach( ( h, f ) => { const d = 1.5 * climb * ( ( h.x - from.x ) * way.x + ( h.z - from.z ) * way.z ) / way.lengthSq(); h.y -= d; gap[ f ] -= d; } );
	const ground = [ ...gap ].sort( ( a, b ) => a - b )[ Math.floor( n * 0.1 ) ];

	// A capture faces wherever the actor stood in the studio. Turn the clip so it goes forward, or, on the spot, faces forward.
	// Forward is where they go in the first metre, not at the first frame: some actors turn round before they set off.
	const off = hipW.findIndex( ( h ) => Math.hypot( h.x - from.x, h.z - from.z ) > 1 ), begin = off < 0 ? 0 : hipW.findIndex( ( h ) => Math.hypot( h.x - from.x, h.z - from.z ) > 0.3 );
	const walk = off < 0 ? V() : hipW[ off ].clone().sub( hipW[ begin ] ).setY( 0 ), face0 = off < 0 ? fwd.reduce( ( a, x ) => a.add( x ), V() ).divideScalar( n ) : fwd[ off ].clone();
	if ( face0.length() > 0.5 ) { // (not for someone lying down)

		const dir = walk.length() > 0.5 && walk.angleTo( face0 ) < 1 ? walk : face0, un = Q().setFromAxisAngle( V( 0, 1, 0 ), - Math.atan2( dir.x, dir.z ) );
		const pel = T( 'pelvis' ), pq = Q(), back = upq.clone().multiply( un ).multiply( upq.clone().invert() ); // the turn, in the parent bone's axes
		for ( let f = 0; f < n; f ++ ) { pq.fromArray( out.pelvis, f * 4 ).premultiply( back ).toArray( out.pelvis, f * 4 ); hipW[ f ].sub( pel.wp ).applyQuaternion( un ).add( pel.wp ).sub( upp ).applyQuaternion( upq ).toArray( hips, f * 3 ); }

	} else hipW.forEach( ( h, f ) => h.sub( upp ).applyQuaternion( upq ).toArray( hips, f * 3 ) );

	// One lift for the whole clip: feet that are near the ground stand on it; otherwise the lowest foot stays as far off it as in the source.
	const wanted = ( srcLow - low0 ) * size, lift = V( 0, Math.abs( wanted ) < 0.12 ? - ground : wanted - ( low - restLow ), 0 ).applyQuaternion( upq );
	for ( let f = 0; f < n; f ++ ) { hips[ f * 3 ] += lift.x; hips[ f * 3 + 1 ] += lift.y; hips[ f * 3 + 2 ] += lift.z; }
	if ( per !== 1 ) for ( let i = 0; i < hips.length; i ++ ) hips[ i ] *= per;
	mixer.stopAllAction(); mixer.uncacheRoot( source );
	const called = ( k ) => T( k ).track || k, tracks = names.map( ( k ) => new THREE.QuaternionKeyframeTrack( called( k ) + '.quaternion', times, out[ k ] ) );
	tracks.push( new THREE.VectorKeyframeTrack( called( 'pelvis' ) + '.position', times, hips ) );
	return new THREE.AnimationClip( clip.name, clip.duration, tracks );

}

// ---- clothes
const SLOTS = [ 'top', 'bottom', 'shoes' ], FIRST = { top: [ 'Crewneckt', 'TshirtLngSlv', 'Sweater', 'Hoodie' ], bottom: [ 'Jeans', 'Cargopants', 'Shorts' ], shoes: [ 'CasualSneakers', 'Runningshoes', 'Chelseaboots' ] };
const plain = ( s ) => String( s ).toLowerCase().replace( /[^a-z0-9]+/g, '' );
const parts = ( node, kind ) => { const l = []; node.traverse( ( o ) => { if ( o.isMesh ) { let p = o; while ( p !== node && ! p.userData.part ) p = p.parent; if ( p.userData.part === kind ) l.push( o ); } } ); return l; };

/** Words ("jeans", "Hoodie", "running shoes") to garments. Everyone always wears a top, a bottom and shoes, or a full outfit. */
export function pickOutfit( garments, want = [], now = [] ) {

	const by = {}, unknown = [], find = ( w ) => garments.find( ( g ) => plain( g.id ) === plain( w ) || plain( g.label ) === plain( w ) ) || garments.find( ( g ) => plain( g.label ).includes( plain( w ) ) || plain( w ).includes( plain( g.label ) ) );
	for ( const id of now ) { const g = garments.find( ( x ) => x.id === id ); if ( g ) by[ g.slot ] = g; }
	for ( const w of want ) { const g = plain( w ) ? find( w ) : null; if ( ! g ) { unknown.push( w ); continue; } if ( g.slot === 'full' ) for ( const s of SLOTS ) delete by[ s ]; else delete by.full; by[ g.slot ] = g; }
	if ( ! by.full ) for ( const s of SLOTS ) by[ s ] ??= FIRST[ s ].map( ( id ) => garments.find( ( g ) => g.id === id ) ).find( Boolean ) || garments.find( ( g ) => g.slot === s );
	return { list: ( by.full ? [ by.full ] : SLOTS.map( ( s ) => by[ s ] ).filter( Boolean ) ), unknown };

}

// Skin a garment to the body's own bones. Its file has the full Unreal skeleton; a bone we do not have goes to its nearest parent that we do.
function bindGarment( scene, node, id ) {

	const { list, at } = skeletonOf( node ), bones = boneMap( node ), out = [];
	scene.updateMatrixWorld( true );
	const bare = ( n ) => n.replace( /_[1-9]$/, '' ), rest = list.map( ( b ) => new THREE.Matrix4().compose( b.wp, b.wq, V( 1, 1, 1 ) ).invert() ), mine = list.map( ( b ) => bones.get( b.name ) );
	scene.traverse( ( o ) => {

		if ( ! o.isSkinnedMesh ) return;
		const sk = o.skeleton, lut = sk.bones.map( ( b ) => { for ( let p = b; p; p = p.parent ) { const i = at.get( p.name ) ?? at.get( bare( p.name ) ); if ( i !== undefined ) return i; } return 0; } );
		const A = new THREE.Matrix4().multiplyMatrices( sk.bones[ 0 ].matrixWorld, sk.boneInverses[ 0 ] );
		const g = o.geometry.clone(), si = g.attributes.skinIndex, idx = new Uint16Array( si.count * 4 );
		for ( let i = 0; i < si.count; i ++ ) for ( let k = 0; k < 4; k ++ ) idx[ i * 4 + k ] = lut[ si.getComponent( i, k ) ];
		g.setAttribute( 'skinIndex', new THREE.BufferAttribute( idx, 4 ) );
		const m = new THREE.SkinnedMesh( g, o.material );
		m.name = `${ node.name }_${ id }${ out.length ? out.length + 1 : '' }`; m.userData = { part: 'garment', garment: id };
		m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
		node.add( m );
		m.bind( new THREE.Skeleton( mine, rest.map( ( r ) => r.clone().multiply( A ) ) ), new THREE.Matrix4() );
		out.push( m );

	} );
	return out;

}

// Leave out skin nobody can see: well under cloth (it comes through when a leg bends) and feet in shoes. The full list is kept.
function trimBody( body, shoes, legs = [] ) {

	const g = body.geometry; if ( ! g.index ) return;
	g.userData.allTris ??= g.index;
	const p = g.attributes.position, all = g.userData.allTris.array;
	const under = Uint8Array.from( g.userData.under || new Uint8Array( p.count ) ), si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
	// Legs inside trousers or shorts, from the waistband to a little above the hem: thighs that rub together push through any cloth.
	for ( const m of legs ) { const y0 = minY( [ m ] ) + 0.05, y1 = maxY( m ) - 0.08; for ( let i = 0; i < p.count; i ++ ) {

		const y = p.getY( i ); if ( under[ i ] || y < y0 || y > y1 ) continue;
		let best = 0; for ( let k = 1; k < 4; k ++ ) if ( sw.getComponent( i, k ) > sw.getComponent( i, best ) ) best = k;
		if ( /^(thigh|calf)/.test( body.skeleton.bones[ si.getComponent( i, best ) ].name ) ) under[ i ] = 1;

	} }
	const hid = ( i ) => under[ i ] === 1 || ( shoes && p.getY( i ) <= cut );
	let lo = Infinity, hi = - Infinity;
	for ( let i = 0; i < p.count; i ++ ) { const y = p.getY( i ); if ( y < lo ) lo = y; if ( y > hi ) hi = y; }
	const cut = lo + ( hi - lo ) * 0.06, keep = [];
	for ( let i = 0; i < all.length; i += 3 ) if ( ! ( hid( all[ i ] ) && hid( all[ i + 1 ] ) && hid( all[ i + 2 ] ) ) ) keep.push( all[ i ], all[ i + 1 ], all[ i + 2 ] );
	g.setIndex( new THREE.BufferAttribute( new all.constructor( g.userData.under ? dropIslands( keep, p ) : keep ), 1 ) );

}

// A palm-sized piece of skin with cloth all round it (between the thighs, usually) is a gap in the test above, not bare skin.
// Ankles are left alone: the strip between trousers and shoes is real.
function dropIslands( tri, p, area = 0.006, above = 0.2 ) {

	const key = new Map(), up = [], id = new Int32Array( p.count ), find = ( a ) => { while ( up[ a ] !== a ) a = up[ a ] = up[ up[ a ] ]; return a; };
	for ( let i = 0; i < p.count; i ++ ) { const k = `${ Math.round( p.getX( i ) * 1e4 ) },${ Math.round( p.getY( i ) * 1e4 ) },${ Math.round( p.getZ( i ) * 1e4 ) }`; let n = key.get( k ); if ( n === undefined ) { n = up.length; up.push( n ); key.set( k, n ); } id[ i ] = n; }
	for ( let i = 0; i < tri.length; i += 3 ) { const a = find( id[ tri[ i ] ] ); up[ find( id[ tri[ i + 1 ] ] ) ] = a; up[ find( id[ tri[ i + 2 ] ] ) ] = a; }
	const size = new Map(), low = new Map(), A = V(), B = V(), C = V();
	for ( let i = 0; i < tri.length; i += 3 ) {

		const r = find( id[ tri[ i ] ] ); A.fromBufferAttribute( p, tri[ i ] ); B.fromBufferAttribute( p, tri[ i + 1 ] ).sub( A ); C.fromBufferAttribute( p, tri[ i + 2 ] ).sub( A );
		size.set( r, ( size.get( r ) || 0 ) + B.cross( C ).length() / 2 ); low.set( r, Math.min( low.get( r ) ?? Infinity, A.y ) );

	}
	const out = []; for ( let i = 0; i < tri.length; i += 3 ) { const r = find( id[ tri[ i ] ] ); if ( size.get( r ) > area || low.get( r ) < above ) out.push( tri[ i ], tri[ i + 1 ], tri[ i + 2 ] ); }
	return out;

}

const minY = ( meshes ) => { let y = Infinity; for ( const m of meshes ) { m.geometry.computeBoundingBox(); y = Math.min( y, m.geometry.boundingBox.min.y ); } return y; };
const maxY = ( m ) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y; };

/** Put these garments on (and take the others off). load( garmentId ) gives the garment's scene. */
export async function wear( node, list, load ) {

	const scenes = await Promise.all( list.map( ( g ) => load( g.id ) ) ); // load everything first: nobody stands undressed while files arrive
	for ( const o of parts( node, 'garment' ) ) { o.removeFromParent(); o.geometry.dispose(); }
	for ( const o of parts( node, 'outfit' ) ) o.visible = list.length === 0;
	const meshes = scenes.flatMap( ( s, i ) => bindGarment( s, node, list[ i ].id ) );
	const shoes = list.some( ( g ) => g.slot === 'shoes' || g.slot === 'full' );
	const legs = meshes.filter( ( m ) => /^(bottom|full)$/.test( list.find( ( g ) => g.id === m.userData.garment )?.slot ) );
	const bodies = parts( node, 'body' ), soles = meshes.filter( ( m ) => /shoe|sneaker|boot/i.test( m.userData.garment + ' ' + [ m.material ].flat().map( ( x ) => x.name ).join( ' ' ) ) );
	node.position.y = shoes && soles.length && bodies.length ? THREE.MathUtils.clamp( minY( bodies ) - minY( soles ), 0, 0.06 ) : 0; // stand on the sole
	for ( const b of bodies ) { tuckBody( b, meshes ); trimBody( b, shoes, legs ); }
	node.userData.wearing = list.map( ( g ) => g.id );
	node.updateMatrixWorld( true );
	return meshes.length;

}

// ---- face
export const EXPRESSIONS = {
	neutral: {},
	smile: { mouthSmileLeft: 1, mouthSmileRight: 1, cheekSquintLeft: 0.6, cheekSquintRight: 0.6, mouthUpperUpLeft: 0.15, mouthUpperUpRight: 0.15 },
	grin: { mouthSmileLeft: 1, mouthSmileRight: 1, jawOpen: 0.25, mouthUpperUpLeft: 0.4, mouthUpperUpRight: 0.4, cheekSquintLeft: 0.5, cheekSquintRight: 0.5 },
	sad: { mouthFrownLeft: 1, mouthFrownRight: 1, browInnerUp: 1, mouthShrugLower: 0.5, mouthPressLeft: 0.2, mouthPressRight: 0.2 },
	angry: { browDownLeft: 1, browDownRight: 1, noseSneerLeft: 0.9, noseSneerRight: 0.9, mouthPressLeft: 0.8, mouthPressRight: 0.8, mouthFrownLeft: 0.5, mouthFrownRight: 0.5, cheekSquintLeft: 0.4, cheekSquintRight: 0.4 },
	surprised: { browInnerUp: 0.9, browOuterUpLeft: 0.8, browOuterUpRight: 0.8, eyeWideLeft: 0.7, eyeWideRight: 0.7, jawOpen: 0.35 },
	wink: { eyeBlinkLeft: 1, mouthSmileRight: 0.6, cheekSquintLeft: 0.4 },
};

/** A recorded line's face curves ({ fps, curves: { shape: [ ... ] } }) read at `clock()` seconds; null clock = not started, past the end = done(). */
export function speech( face, clock, done ) {

	const names = Object.keys( face.curves ), n = Math.max( ...names.map( ( k ) => face.curves[ k ].length ) ), now = {};
	return () => {

		const t = clock(); if ( t === null ) return null;
		const x = Math.max( 0, t * face.fps ), i = Math.floor( x ), k = x - i; if ( i >= n ) { done?.(); return null; }
		for ( const s of names ) { const c = face.curves[ s ], a = c[ i ] || 0; now[ s ] = a + ( ( c[ i + 1 ] || 0 ) - a ) * k; }
		return now;

	};

}

const faces = new WeakMap(); // character node -> its face driver

/** The driver that keeps a face alive. Stepped with the animation mixers, so it stops when game time stops. */
export function faceOf( vp, node ) {

	let f = faces.get( node );
	if ( f ) { vp.mixers.add( f.driver ); return f; }
	const meshes = []; node.traverse( ( o ) => { if ( o.morphTargetDictionary?.jawOpen !== undefined ) meshes.push( o ); } );
	const b = boneMap( node ), eyes = [ 'FACIAL_L_Eye', 'FACIAL_R_Eye' ].map( ( n ) => b.get( n ) ).filter( Boolean ), eye0 = eyes.map( ( e ) => Q().fromArray( bindOf( node )[ e.name ], 3 ) );
	const now = {}, headBind = skeletonOf( node ).list.find( ( x ) => x.name === 'head' ).wq.clone().invert();
	f = { target: { ...EXPRESSIONS[ node.userData.expression ] }, look: null, speech: null, now, next: 1 + Math.random() * 3, blink: 0 };
	const fwd = V(), at = V(), q = Q(), e = new THREE.Euler( 0, 0, 0, 'YXZ' ); let yaw = 0, pitch = 0;
	f.driver = { getRoot: () => null, update( dt ) {

		if ( ! dt ) return;
		let top = node; while ( top.parent ) top = top.parent;
		if ( ! top.isScene ) { vp.mixers.delete( f.driver ); return; }
		const k = 1 - Math.exp( - dt * 9 );
		for ( const n of new Set( [ ...Object.keys( now ), ...Object.keys( f.target ) ] ) ) now[ n ] = ( now[ n ] || 0 ) + ( ( f.target[ n ] || 0 ) - ( now[ n ] || 0 ) ) * k;
		// a blink every few seconds: 0.07 s down, 0.11 s up
		f.next -= dt; if ( f.next <= 0 ) { f.next = 2 + Math.random() * 4.5; f.blink = 0.18; }
		f.blink = Math.max( 0, f.blink - dt ); const lid = f.blink > 0.11 ? ( 0.18 - f.blink ) / 0.07 : f.blink / 0.11;
		const say = f.speech?.( dt ) || null;
		for ( const m of meshes ) { const d = m.morphTargetDictionary, inf = m.morphTargetInfluences; for ( const n in d ) {

			let v = now[ n ] || 0;
			if ( say && say[ n ] !== undefined ) v = Math.min( 1, /^(jaw|mouth)/.test( n ) ? say[ n ] + v * 0.35 : Math.max( v, say[ n ] ) );
			if ( n === 'eyeBlinkLeft' || n === 'eyeBlinkRight' ) v = Math.max( v, lid );
			inf[ d[ n ] ] = v;

		} }
		// eyes: towards the target, no further than eyes go
		let wantYaw = 0, wantPitch = 0; const head = b.get( 'head' );
		if ( f.look && eyes.length ) {

			const o = f.look === 'camera' ? vp.camera : f.look; o.getWorldPosition( at );
			fwd.copy( at ).sub( eyes[ 0 ].getWorldPosition( V() ).add( eyes.at( - 1 ).getWorldPosition( V() ) ).multiplyScalar( 0.5 ) );
			head.getWorldQuaternion( q ).multiply( headBind ).invert(); fwd.applyQuaternion( q ).normalize(); // in the face's frame: +Z out of the face
			if ( fwd.z > 0.2 ) { wantYaw = THREE.MathUtils.clamp( Math.atan2( fwd.x, fwd.z ), - 0.5, 0.5 ); wantPitch = THREE.MathUtils.clamp( - Math.asin( fwd.y ), - 0.3, 0.3 ); }

		}

		const fast = 1 - Math.exp( - dt * 18 ); yaw += ( wantYaw - yaw ) * fast; pitch += ( wantPitch - pitch ) * fast;
		q.setFromEuler( e.set( pitch, yaw, 0 ) ).premultiply( headBind ).multiply( headBind.clone().invert() ); // the same turn in the head bone's axes
		eyes.forEach( ( o, i ) => o.quaternion.copy( q ).multiply( eye0[ i ] ) );

	} };
	faces.set( node, f ); vp.mixers.add( f.driver );
	return f;

}

/** Only the part of a clip above the hips, for a gesture on standing legs. The tilt of the hips goes into the spine: without it a wave leans over. */
export function upperBody( clip, node ) {

	const tracks = clip.tracks.filter( ( t ) => /^(spine|clavicle|upperarm|lowerarm|hand|neck|head|thumb|index|middle|ring|pinky)(_|\.)/.test( t.name ) ).map( ( t ) => t.clone() );
	const hips = clip.tracks.find( ( t ) => t.name === 'pelvis.quaternion' ), spine = tracks.find( ( t ) => t.name === 'spine_01.quaternion' ), rest = bindOf( node ).pelvis;
	if ( hips && spine && rest ) {

		const at = hips.createInterpolant(), inv = Q().fromArray( rest, 3 ).invert(), q = Q();
		for ( let i = 0; i < spine.times.length; i ++ ) q.fromArray( spine.values, i * 4 ).premultiply( Q().fromArray( at.evaluate( spine.times[ i ] ) ) ).premultiply( inv ).toArray( spine.values, i * 4 );

	}
	return new THREE.AnimationClip( clip.name + ' (upper body)', clip.duration, tracks );

}

/** First touch after loading: bind pose kept, a relaxed stand, clothes on, a living face. */
export async function welcome( vp, node, r, load ) {

	bindOf( node );
	node.userData.garments = r.garments || [];
	const pick = pickOutfit( node.userData.garments );
	if ( pick.list.length ) await wear( node, pick.list, load );
	relax( node );
	// Strands are cut-out pictures: blend their edges, or they look sawn off. The inside of the mouth gets no light of its own.
	for ( const kind of [ 'hair', 'eyebrows', 'beard', 'mustache' ] ) for ( const o of parts( node, kind ) ) for ( const m of [ o.material ].flat() ) Object.assign( m, { side: THREE.DoubleSide, transparent: true, depthWrite: true, alphaTest: kind === 'hair' ? 0.2 : 0.08 } );
	for ( const o of parts( node, 'face' ) ) for ( const m of [ o.material ].flat() ) if ( /_teeth$/.test( m.name ) ) { m.color.multiplyScalar( 0.62 ); m.envMapIntensity = 0.4; }
	return { pose: 'standing and blinking, facing +Z: needs no idle clip. Turn them with metahuman face', wearing: pick.list.map( ( g ) => g.label ), can_wear: Object.fromEntries( [ ...SLOTS, 'full' ].map( ( s ) => [ s, node.userData.garments.filter( ( g ) => g.slot === s ).map( ( g ) => g.label ) ] ).filter( ( [ , l ] ) => l.length ) ) };

}

// ---- the tool
export function metahumanTool( vp, load ) {

	return {
		name: 'metahuman',
		icon: 'pi-user-edit',
		label: ( a ) => a.wear ? `Dressing ${ a.character }` : a.say ? `${ a.character } speaks` : a.expression ? `${ a.character }: ${ a.expression }` : a.face ? `Turning ${ a.character }` : `${ a.character }: eyes`,
		description: 'Change a MetaHuman (a realistic person added with add_asset, id "metahuman:Name"): clothes, expression, a spoken line, who they face, where the eyes look. They blink by themselves. Bodies move with play_animation. Pass only what should change.',
		parameters: {
			type: 'object',
			properties: {
				character: { type: 'string', description: 'Name of the person in the scene.' },
				wear: { type: 'array', items: { type: 'string' }, description: 'Garments from can_wear, e.g. ["hoodie", "jeans"]. A slot you leave out keeps what they have on.' },
				expression: { type: 'string', enum: Object.keys( EXPRESSIONS ) },
				say: { type: 'string', description: 'Name of a recorded line of the user (sound with a matching face). A wrong name lists them. "none" takes their lines away again.' },
				after: { type: 'string', description: 'With say: name of the person who speaks before. This line starts when theirs is over.' },
				face: { type: 'string', description: 'Turn the whole body toward this object or person (its name), or "camera". For two people facing each other call it once for each.' },
				look_at: { type: 'string', description: 'Eyes only: "camera", the name of an object, or "ahead".' },
			},
			required: [ 'character' ],
		},
		async run( a ) {

			const root = vp.scene.getObjectByName( String( a.character || '' ) ), node = personOf( root );
			if ( ! node ) { const all = []; for ( const c of vp.scene.children ) if ( personOf( c ) ) all.push( c.name ); throw new Error( all.length ? `"${ a.character }" is not a MetaHuman. In the scene: ${ all.join( ', ' ) }.` : 'There is no MetaHuman in the scene. Find one with search_assets (kind "model", query "metahuman") and add it with add_asset.' ); }
			const out = { ok: true, character: root.name }, face = faceOf( vp, node );
			if ( a.wear?.length ) {

				const g = node.userData.garments || [], p = pickOutfit( g, [ a.wear ].flat(), node.userData.wearing );
				if ( p.unknown.length === [ a.wear ].flat().length ) throw new Error( `${ root.name } has no ${ p.unknown.join( ', ' ) }. Can wear: ${ g.map( ( x ) => x.label ).join( ', ' ) }.` );
				await wear( node, p.list, load( node ) );
				out.wearing = p.list.map( ( x ) => x.label ); if ( p.unknown.length ) out.not_found = p.unknown;

			}

			if ( a.expression ) {

				if ( ! EXPRESSIONS[ a.expression ] ) throw new Error( `expression must be one of: ${ Object.keys( EXPRESSIONS ).join( ', ' ) }.` );
				face.target = { ...EXPRESSIONS[ a.expression ] }; node.userData.expression = out.expression = a.expression;

			}

			if ( a.face ) {

				const o = /^camera$/i.test( a.face ) ? vp.camera : vp.scene.getObjectByName( a.face );
				if ( ! o || o === root ) throw new Error( `No ${ o ? 'other ' : '' }object named "${ a.face }" to face.` );
				const to = root.parent.worldToLocal( o.getWorldPosition( V() ) ).sub( root.position );
				if ( Math.hypot( to.x, to.z ) < 0.05 ) throw new Error( `${ root.name } and ${ a.face } are in the same place. Move one first.` );
				root.rotation.set( 0, Math.atan2( to.x, to.z ), 0 ); out.facing = a.face; out.rotation_y_degrees = Math.round( root.rotation.y * 180 / Math.PI );

			}

			if ( a.look_at ) {

				const o = /^(camera|ahead)$/i.test( a.look_at ) ? a.look_at.toLowerCase() : vp.scene.getObjectByName( a.look_at );
				if ( ! o ) throw new Error( `No object named "${ a.look_at }" to look at.` );
				face.look = o === 'ahead' ? null : o; out.looking_at = a.look_at;

			}

			if ( /^none$/i.test( a.say || '' ) ) { vp.cast?.forget( root, 'line' ); vp.lines?.delete( root ); face.speech = null; root.traverse( ( o ) => { if ( /^voice:/.test( o.name ) && o.isPlaying ) o.stop(); } ); out.lines = 'none, here and in an exported game'; }
			else if ( a.say ) {

				const st = await fetch( '/api/assets' ).then( ( r ) => r.json() ), lines = st.voices || [];
				if ( ! lines.includes( a.say ) ) throw new Error( lines.length ? `No line called "${ a.say }". Lines: ${ lines.join( ', ' ) }.` : 'The user has no recorded lines with a face. They are made from a sound file with Unreal Engine 5.9, outside this panel.' );
				const wait = a.after ? vp.afterLine( a.after ) : null; let s = {};
				if ( wait ) { vp.sayAfter( root, a.say, wait ); Object.assign( out, { will_say: a.say, starts: `when ${ a.after } has finished speaking` } ); }
				else { s = await vp.say( root, a.say ); Object.assign( out, { saying: a.say, seconds: s.seconds, then: `The line is playing now. What comes after it gets after: "${ root.name }" (in play_animation, or here with say); without that it starts during the line.` } ); }
				const cue = vp.cast?.line( root, a.say, a.after ); vp.lines?.get( root )?.then( () => vp.cast.done( cue ) );
				if ( s.waiting ) out.note = 'Starts at the user\'s first click or key press (browsers do not allow sound before that).';

			}

			out.next = 'Check with look, close to the face for expressions.';
			return { text: JSON.stringify( out ) };

		},
	};

}

/** The tool exists only while the user has packed MetaHumans in an asset folder. */
export function syncMetaHumans( on, { tools, agent, vp } ) {

	const i = tools.findIndex( ( t ) => t.name === 'metahuman' );
	if ( on && i < 0 ) tools.push( metahumanTool( vp, ( node ) => vp.garmentOf( node ) ) );
	if ( ! on && i >= 0 ) tools.splice( i, 1 );
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}
