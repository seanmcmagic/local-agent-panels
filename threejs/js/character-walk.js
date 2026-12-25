// Play a walk clip on a Humanoit game GLB. The export's bones carry Mixamo names but sit in Humanoit's own
// bind pose, so a clip played straight onto it breaks the body (hips ~20 m up, MEASURED 2026-12-17).
// This retargets per frame: each target bone takes the source bone's world rotation times a fixed rest offset,
// and the hips follow the source hips scaled by leg length, grounded on the clip's lowest toe.
// Ported from the 12-17 test viewer (all 52 bones mapped, stance-foot slide under 2 cm per step there).
// Reads Mixamo names (mixamorig*) and 3ds Max biped names (Bip01 ..., e.g. Microsoft Rocketbox, MIT).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const BIP = { Pelvis: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head', Clavicle: 'Shoulder', UpperArm: 'Arm', Forearm: 'ForeArm', Hand: 'Hand', Thigh: 'UpLeg', Calf: 'Leg', Foot: 'Foot', Toe0: 'ToeBase' };
const FING = [ 'Thumb', 'Index', 'Middle', 'Ring', 'Pinky' ];

/** A bone name in one common form: "LeftUpLeg", "Hips", "LeftHandIndex1". */
export function boneKey( n ) {

	n = n.replace( /^mixamorig\d*[:_]?/i, '' );
	const m = n.match( /^Bip0?1[ _](?:([LR])[ _])?(.+)$/ );
	if ( ! m ) return n;
	const side = m[ 1 ] === 'L' ? 'Left' : m[ 1 ] === 'R' ? 'Right' : '', r = m[ 2 ];
	if ( BIP[ r ] ) return side + BIP[ r ];
	const f = r.match( /^Finger(\d)(\d?)$/ );
	if ( f && side ) return side + 'Hand' + FING[ + f[ 1 ] ] + ( f[ 2 ] === '' ? 1 : + f[ 2 ] + 1 );
	return n;

}

export async function loadClip( url ) {

	if ( /\.fbx$/i.test( url ) ) { const g = await new FBXLoader().loadAsync( url ); return { root: g, clip: g.animations[ 0 ] }; }
	const g = await new GLTFLoader().loadAsync( url );
	return { root: g.scene, clip: g.animations[ 0 ] };

}

/**
 * Bind a walk to a character. `inPlace` keeps the hips over the start point (no drift and no snap back at the
 * end of each loop). Returns { update(t), duration, mapped, unmapped }.
 */
export function retarget( character, source, clip, { inPlace = true } = {} ) {

	const cb = {}, sb = {};
	character.traverse( ( o ) => { if ( o.isBone ) cb[ boneKey( o.name ) ] = o; } );
	source.traverse( ( o ) => { if ( o.isBone || /Hips|Spine|Leg|Arm|Foot|Hand|Head|Neck|Shoulder|Toe|Bip/.test( o.name ) ) sb[ boneKey( o.name ) ] ??= o; } );
	if ( ! cb.Hips || ! sb.Hips ) throw new Error( 'Walk: no Hips bone in the character or the clip.' );
	const mixer = new THREE.AnimationMixer( source );
	mixer.clipAction( clip ).play();
	source.updateMatrixWorld( true ); character.updateMatrixWorld( true );
	const wq = ( o ) => o.getWorldQuaternion( new THREE.Quaternion() ), wp = ( o ) => o.getWorldPosition( new THREE.Vector3() );
	const order = [];
	character.traverse( ( o ) => { if ( o.isBone && sb[ boneKey( o.name ) ] ) order.push( boneKey( o.name ) ); } );
	const srcRest = {}, tgtRest = {};
	for ( const n of order ) srcRest[ n ] = wq( sb[ n ] );
	// Swing each target limb so it points the way the source rest pose points (parents first).
	for ( const n of order ) {

		const tb = cb[ n ], sbn = sb[ n ];
		const tc = tb.children.find( ( k ) => k.isBone && sb[ boneKey( k.name ) ] ), sc = tc && sb[ boneKey( tc.name ) ];
		if ( tc && sc && ! /Hips|Spine|Neck|Head/.test( n ) ) {

			const dt = wp( tc ).sub( wp( tb ) ).normalize(), ds = wp( sc ).sub( wp( sbn ) ).normalize();
			const nw = new THREE.Quaternion().setFromUnitVectors( dt, ds ).multiply( wq( tb ) );
			tb.quaternion.copy( wq( tb.parent ).invert().multiply( nw ) ); tb.updateMatrixWorld( true );

		}
		tgtRest[ n ] = wq( tb );

	}
	const off = {};
	for ( const n of order ) off[ n ] = srcRest[ n ].clone().invert().multiply( tgtRest[ n ] );
	const footS = sb.LeftFoot || sb.LeftToeBase, footT = cb.LeftFoot || cb.LeftToeBase;
	const scale = ( wp( cb.Hips ).y - wp( footT ).y ) / ( wp( sb.Hips ).y - wp( footS ).y );
	const tgtHip0 = cb.Hips.position.clone();
	const sT = [ sb.LeftToeBase || sb.LeftFoot, sb.RightToeBase || sb.RightFoot ].filter( Boolean );
	const tT = [ cb.LeftToeBase || cb.LeftFoot, cb.RightToeBase || cb.RightFoot ].filter( Boolean );
	let srcGround = 1e9;
	for ( let i = 0; i <= 60; i ++ ) { mixer.setTime( clip.duration * i / 60 ); source.updateMatrixWorld( true ); for ( const b of sT ) srcGround = Math.min( srcGround, wp( b ).y ); }
	mixer.setTime( 0 ); source.updateMatrixWorld( true );
	const srcHipA = wp( sb.Hips ), tgtGround = Math.min( ...tT.map( ( b ) => wp( b ).y ) );
	const tmp = new THREE.Quaternion();
	function update( t ) {

		mixer.setTime( t % clip.duration ); source.updateMatrixWorld( true );
		for ( const n of order ) {

			const b = cb[ n ], w = wq( sb[ n ] ).multiply( off[ n ] );
			b.quaternion.copy( b.parent.getWorldQuaternion( tmp ).clone().invert().multiply( w ) ); b.updateMatrixWorld( true );

		}
		const sh = wp( sb.Hips ), par = cb.Hips.parent; par.updateMatrixWorld( true );
		const base = par.localToWorld( tgtHip0.clone() );
		const target = new THREE.Vector3(
			inPlace ? base.x : base.x + ( sh.x - srcHipA.x ) * scale,
			tgtGround + ( sh.y - srcGround ) * scale,
			inPlace ? base.z : base.z + ( sh.z - srcHipA.z ) * scale );
		cb.Hips.position.copy( par.worldToLocal( target ) );
		character.updateMatrixWorld( true );

	}
	return { update, order: order.map( ( n ) => cb[ n ] ), hips: cb.Hips, duration: clip.duration, mapped: order.length, unmapped: Object.keys( cb ).filter( ( n ) => ! sb[ n ] ) };

}

/** The fitted walk as an ordinary clip for this character: it blends with other clips, stays when scripts are saved and goes into exported games. */
export function bakeWalk( rt, name = 'walk', fps = 30 ) {

	const n = Math.max( 2, Math.ceil( rt.duration * fps ) + 1 ), times = new Float32Array( n ), q = rt.order.map( () => new Float32Array( n * 4 ) ), p = new Float32Array( n * 3 );
	for ( let f = 0; f < n; f ++ ) {

		times[ f ] = f / ( n - 1 ) * rt.duration; rt.update( Math.min( times[ f ], rt.duration - 1e-4 ) ); // (the very end would wrap to the start)
		rt.order.forEach( ( b, i ) => b.quaternion.toArray( q[ i ], f * 4 ) ); rt.hips.position.toArray( p, f * 3 );

	}
	return new THREE.AnimationClip( name, rt.duration, [ ...rt.order.map( ( b, i ) => new THREE.QuaternionKeyframeTrack( b.name + '.quaternion', times, q[ i ] ) ), new THREE.VectorKeyframeTrack( rt.hips.name + '.position', times, p ) ] );

}
