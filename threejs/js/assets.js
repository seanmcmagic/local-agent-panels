// Asset tools for the model: search_assets, add_asset, play_animation, play_sound (server side: assets.mjs).
// Written from what went wrong when a local model had to do this by hand through run_js: it could not find the
// files, the loader refused compressed files, it loaded one body per clip, clips popped instead of blending, a clip
// that travels was also moved by code, and a clip from another skeleton turned the character upside down.
import { coverWith } from './materials.js';
import { boxOf } from './placement.js';
import { offTheRoad } from './layout.js';
import { carTurn } from './traffic.js';
import { allLooks, CAPTION, lightHint } from './looks.js';
import * as THREE from 'three';
import { dropFaceShapes, shrinkPictures } from './lighten.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SFX } from './deck.js';
import { personOf, welcome, faceOf, fitMocap, bipedSkeleton, upperBody, relax, wear, pickOutfit, speech, EXPRESSIONS } from './metahuman.js';
import { makePeople } from './people.js';
import { makeCast, start, settle, runSteps, whenFinished, makeActors, scanScripts, GESTURE } from './cast.js';

const r2 = ( v ) => Math.round( v * 100 ) / 100;
const post = ( url, body ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );
const human = ( n ) => String( n || '' ).replace( /^[a-z0-9]+:/i, '' ).replace( /\.\w+$/, '' ).replace( /[_-]+/g, ' ' ).trim();
const BUILDING = /house|\bhome\b|villa|cottage|building|apartment|shop|store|cabin|\bhut\b|church|\bhall\b|garage|barn|hotel|school|hospital|warehouse|office|cafe|bakery/i;
const WORDS = { mixamo: 'Mixamo skeleton', mannequin: 'Unreal-mannequin skeleton (the motion-capture sets)', biped: 'Biped skeleton', metahuman: 'MetaHuman skeleton', other: 'its own skeleton', none: 'no skeleton', real: 'a body of game.realPerson, which walks by itself: p.walk, p.speed, guide real-person' };
const ROOT_BONE = /^(root|pelvis|hips|.*hips|bip0?1|bip0?1[ _]pelvis)$/i;

/** A glTF loader that also opens meshopt-compressed files (the motion-capture sets are stored that way). */
/** Something to ride or fly that the panel brings along: said when it is looked for, before a model writes controls of its own. */
export function readyRide( words ) {

	const w = String( words || '' ).toLowerCase(); if ( /rack|toy|paper|pump|shed|poster|rental/.test( w ) ) return {};
	const k = [ [ 'plane: true', 'plane', /air.?plane|aeroplane|biplane|\bplane\b|aircraft/ ], [ 'helicopter: true', 'helicopter', /helicopter|chopper/ ], [ 'skateboards: 1', 'skateboard', /skate.?board/ ], [ 'scooters: 1', 'scooter', /scooter/ ], [ 'bikes: 1', 'bicycle', /bicycle|\bbikes?\b/ ], [ 'boat: true', 'boat', /speed.?boat|motor.?boat|rowing.?boat/ ], [ 'metro: true', 'Metro train', /subway|metro\b|underground train/ ] ].find( ( e ) => e[ 2 ].test( w ) );
	return k ? { ready_made: `For the player to use, a ${ k[ 1 ] } comes with the panel, with controls, camera and sound: run_js with script: "rides" and code: const r = await game.rides( { ${ k[ 0 ] } } ); print( r.said ); Then no model and no code of your own are needed (guide traffic-and-rides). Take a model only for something that just stands there.` } : {};

}

export function gltfLoader() {

	const l = new GLTFLoader();
	l.setMeshoptDecoder( MeshoptDecoder );
	return l;

}

async function loadMesh( url, ext ) {

	if ( ext === '.fbx' ) { const g = await new FBXLoader().loadAsync( url ); return { root: g, animations: g.animations || [] }; }
	const g = await gltfLoader().loadAsync( url );
	return { root: g.scene, animations: g.animations || [] };

}

// ---- models without a real size (libraries.mjs, `unit`): the size sheet says how big such a thing is
let sheet = null;
const sizes = async () => ( sheet ??= await fetch( '/shared/agent-core/sizes.json' ).then( ( r ) => ( r.ok ? r.json() : null ) ).catch( () => null ) );
const PARTS = /\b(wheels?|engine|interior|signs?|keys?|remote|cat|dog|kit|print|pack|set|collection|scene|landscape|room|subway|railway|train|tram|toy|stop|seat|wash|car park|cart|space ?ship|storey|story|apartments?|block|office|tower|flats)\b/i, BUILT = /^(house|church|storey|door|window|lighthouse|windmill|dock)$/;
/** The row of the size sheet a model's name stands for, or null when that is a guess. */
export function usualSize( sheet, name, group = '' ) {

	const plain = String( name || '' ).replace( /[^A-Za-z0-9]+/g, ' ' ).trim(); if ( ! sheet || ! plain || PARTS.test( plain ) ) return null;
	let row = null, end = 0; // the last word says what it is: a tree house is a house, a street lamp no street
	for ( const r of sheet.sizes || [] ) for ( const [ text, gap ] of [ [ plain, ' ' ], [ plain.replace( / /g, '_' ), '_' ] ] ) { const m = new RegExp( `(?:^|${ gap })(?:${ r.words })`, 'i' ).exec( text ), at = m ? m.index + m[ 0 ].replace( /_$/, '' ).length : 0; if ( at > end ) { end = at; row = r; } }
	return row && row.id !== 'road' && ( ! BUILT.test( row.id ) || /build|place|histor|other/i.test( group || 'other' ) ) ? row : null;

}
const scaleTo = ( row, s ) => row.typical / ( row.measure === 'height' ? s.y : row.measure === 'width' ? Math.min( s.x, s.z ) : Math.max( s.x, s.z ) );
const inWords = ( row ) => `${ row.typical } m ${ { height: 'tall', length: 'long', width: 'wide' }[ row.measure ] }`;

/** Small pictures of the results side by side, numbered like the list, so the model picks with its eyes. */
export async function pictureSheet( items, cell = 200 ) {

	const got = await Promise.all( items.map( async ( x ) => { try { const im = new Image(); im.src = x.thumb; await Promise.race( [ im.decode(), new Promise( ( _, no ) => setTimeout( no, 8000 ) ) ] ); return im; } catch { return null; } } ) );
	if ( ! got.some( Boolean ) ) return null;
	const cols = Math.min( 4, items.length ), rows = Math.ceil( items.length / cols ), bar = 22, c = document.createElement( 'canvas' ); c.width = cols * cell; c.height = rows * ( cell + bar );
	const g = c.getContext( '2d' ); g.fillStyle = '#d8d8d4'; g.fillRect( 0, 0, c.width, c.height ); g.font = '600 13px sans-serif'; g.textBaseline = 'middle';
	items.forEach( ( x, i ) => {

		const X = ( i % cols ) * cell, Y = Math.floor( i / cols ) * ( cell + bar ), im = got[ i ];
		if ( im ) { const k = Math.min( ( cell - 6 ) / im.naturalWidth, ( cell - 6 ) / im.naturalHeight ), w = im.naturalWidth * k, h = im.naturalHeight * k; g.drawImage( im, X + ( cell - w ) / 2, Y + ( cell - h ) / 2, w, h ); }
		g.fillStyle = '#1c1c1f'; g.fillRect( X, Y + cell, cell - 2, bar ); g.fillStyle = '#fff'; g.fillText( `${ i + 1 }  ${ x.name }`.slice( 0, 28 ), X + 6, Y + cell + bar / 2 );

	} );
	return c.toDataURL( 'image/jpeg', 0.85 );

}

/** The skeleton family of an object in the scene, from its bone names. */
export function familyOf( root ) {

	const names = [];
	root.traverse( ( o ) => { if ( o.isBone ) names.push( o.name ); } );
	if ( root.userData?.realPerson ) return 'real';
	if ( ! names.length ) return 'none';
	if ( personOf( root ) ) return 'metahuman';
	if ( names.some( ( n ) => /^FACIAL_[CLR]_/.test( n ) ) ) return 'other'; // a MetaHuman straight from Unreal, not packed
	if ( names.some( ( n ) => /mixamorig/i.test( n ) ) ) return 'mixamo';
	if ( names.includes( 'thigh_l' ) && names.includes( 'spine_01' ) ) return 'mannequin';
	if ( names.some( ( n ) => /^Bip0?1/.test( n ) ) ) return 'biped';
	return 'other';

}

const ARM = { // upper arm, forearm, hand by skeleton
	mannequin: ( s ) => [ `upperarm_${ s }`, `lowerarm_${ s }`, `hand_${ s }` ].map( ( n ) => ( x ) => x === n ),
	mixamo: ( s ) => [ 'Arm', 'ForeArm', 'Hand' ].map( ( n ) => ( x ) => new RegExp( `^mixamorig\\d*:?${ s === 'l' ? 'Left' : 'Right' }${ n }$` ).test( x ) ),
	biped: ( s ) => [ 'UpperArm', 'Forearm', 'Hand' ].map( ( n ) => ( x ) => new RegExp( `^Bip0?1[ _]${ s.toUpperCase() }[ _]${ n }$`, 'i' ).test( x ) ),
};
/** A character fresh from its file holds its arms straight out. Let them hang, so it looks like somebody even without a clip. A clip turns the same bones and is not disturbed. */
export function easeArms( root, family = familyOf( root ) ) {

	const find = ARM[ family ]; if ( ! find ) return false;
	root.updateWorldMatrix( true, true ); let eased = false;
	const rq = root.getWorldQuaternion( new THREE.Quaternion() ), inv = rq.clone().invert(), at = ( o ) => o.getWorldPosition( new THREE.Vector3() );
	const aim = ( o, from, to ) => { const w = o.getWorldQuaternion( new THREE.Quaternion() ).premultiply( new THREE.Quaternion().setFromUnitVectors( from.normalize(), to.normalize().applyQuaternion( rq ) ) ); o.quaternion.copy( o.parent.getWorldQuaternion( new THREE.Quaternion() ).invert().multiply( w ) ); o.updateMatrixWorld( true ); };
	for ( const s of [ 'l', 'r' ] ) {

		const bone = ( is ) => { let b = null; root.traverse( ( o ) => { if ( ! b && o.isBone && is( o.name ) ) b = o; } ); return b; }, [ up, low, hand ] = find( s ).map( bone ); if ( ! up || ! low || ! hand ) continue;
		const d = at( hand ).sub( at( up ) ).applyQuaternion( inv ).normalize(); if ( Math.abs( d.x ) < 0.5 ) continue; // hanging, or holding something in front
		const side = Math.sign( d.x );
		aim( up, at( low ).sub( at( up ) ), new THREE.Vector3( side * 0.15, - 1, - 0.02 ) ); aim( low, at( hand ).sub( at( low ) ), new THREE.Vector3( side * 0.08, - 1, 0.16 ) ); eased = true;

	}
	if ( eased ) root.traverse( ( o ) => { if ( o.isSkinnedMesh ) { o.boundingBox = null; o.boundingSphere = null; } } );
	return eased;

}

const rigs = new WeakMap(); // character root -> rig

function rigOf( vp, root ) {

	let rig = rigs.get( root );
	if ( rig ) { vp.mixers.add( rig.mixer ); return rig; } // (undo empties vp.mixers)
	const bones = new Map();
	root.traverse( ( o ) => { if ( o.isBone ) bones.set( o.name, o ); } );
	if ( ! bones.size ) return null;
	const mixer = new THREE.AnimationMixer( root );
	vp.mixers.add( mixer ); vp.cast?.rest( root );
	const rest = new Map( [ ...bones ].map( ( [ n, b ] ) => [ n, b.position.clone() ] ) ); // before any clip moves them
	const pose = new Map( [ ...bones.values() ].map( ( b ) => [ b, { p: b.position.clone(), q: b.quaternion.clone() } ] ) );
	rig = { root, mixer, bones, rest, pose, family: familyOf( root ), clips: new Map(), current: null, seq: null };
	rigs.set( root, rig );
	return rig;

}

/**
 * Make a clip safe for this character. Keeps the tracks whose bone exists on it, drops scale tracks and the
 * position tracks of every bone but the root ones (limb lengths stay the character's own), and reports how much
 * fitted. With `inPlace` the travel of the root bones is taken out, so a looping walk does not run off and snap back.
 */
export function fitClip( clip, rig, { inPlace = false } = {} ) {

	let rot = 0, kept = 0, travel = 0;
	const tracks = [];
	// Everything is measured in the character's own frame: its place, turn and size in the scene do not matter
	// (a new object is still growing in when its first clip arrives).
	rig.root.updateWorldMatrix( true, true );
	const rootInv = rig.root.matrixWorld.clone().invert(), rel = new THREE.Matrix4(), tmpP = new THREE.Vector3();
	for ( const t of clip.tracks ) {

		const dot = t.name.lastIndexOf( '.' ), node = t.name.slice( 0, dot ), prop = t.name.slice( dot + 1 );
		if ( prop === 'quaternion' ) rot ++;
		const bone = rig.bones.get( node );
		if ( ! bone ) continue;
		if ( prop === 'quaternion' ) { kept ++; tracks.push( t.clone() ); continue; }
		if ( prop !== 'position' || ! ROOT_BONE.test( node ) ) continue;
		const c = t.clone(), v = c.values, n = v.length / 3;
		// a clip saved in other units than the character (centimetres against metres): bring it to the character's
		const restPos = rig.rest?.get( node ) ?? bone.position.clone(), rest = restPos.length(), first = Math.hypot( v[ 0 ], v[ 1 ], v[ 2 ] );
		if ( rest > 1e-6 && first > 1e-6 && ( first / rest > 20 || first / rest < 0.05 ) ) for ( let i = 0; i < v.length; i ++ ) v[ i ] *= rest / first;
		// travel across the ground, measured in the character's own frame (its parent bones may be turned or scaled)
		const pq = new THREE.Quaternion(), ps = new THREE.Vector3( 1, 1, 1 );
		if ( bone.parent ) rel.multiplyMatrices( rootInv, bone.parent.matrixWorld ).decompose( tmpP, pq, ps );
		const inv = pq.clone().invert(), d = new THREE.Vector3();
		// A capture starts wherever the actor stood in the studio. Each clip is shifted so it starts over the
		// character's own feet: otherwise the body jumps sideways every time the clip changes.
		const v0 = [ v[ 0 ], v[ 1 ], v[ 2 ] ];
		const off = new THREE.Vector3( v0[ 0 ] - restPos.x, v0[ 1 ] - restPos.y, v0[ 2 ] - restPos.z ).multiply( ps ).applyQuaternion( pq );
		off.y = 0; off.applyQuaternion( inv ).divide( ps );
		let far = 0;
		// A walk is not an even glide: the hips speed up and slow down in every step. For MetaHumans that part stays in
		// (feet then hold the ground while move_to moves them); only the even travel goes. Not for curved paths.
		const step = ( i ) => new THREE.Vector3( v[ i * 3 ] - v0[ 0 ], v[ i * 3 + 1 ] - v0[ 1 ], v[ i * 3 + 2 ] - v0[ 2 ] ).multiply( ps ).applyQuaternion( pq );
		const end = step( n - 1 ), sway = [];
		if ( inPlace && /^(metahuman|biped)$/.test( rig.family ) ) for ( let i = 0; i < n; i ++ ) sway.push( step( i ).addScaledVector( end, - t.times[ i ] / ( t.times[ n - 1 ] || 1 ) ) );
		const keepSway = sway.length > 1 && sway.every( ( s ) => Math.hypot( s.x, s.z ) < 0.25 );
		for ( let i = 0; i < n; i ++ ) {

			d.set( v[ i * 3 ] - v0[ 0 ], v[ i * 3 + 1 ] - v0[ 1 ], v[ i * 3 + 2 ] - v0[ 2 ] ).multiply( ps ).applyQuaternion( pq );
			if ( i === n - 1 ) far = Math.hypot( d.x, d.z );
			if ( inPlace ) { d.x = keepSway ? sway[ i ].x : 0; d.z = keepSway ? sway[ i ].z : 0; }
			d.applyQuaternion( inv ).divide( ps );
			v[ i * 3 ] = v0[ 0 ] - off.x + d.x; v[ i * 3 + 1 ] = v0[ 1 ] - off.y + d.y; v[ i * 3 + 2 ] = v0[ 2 ] - off.z + d.z;

		}

		travel = Math.max( travel, far );
		tracks.push( c );

	}

	return { clip: new THREE.AnimationClip( clip.name, clip.duration, tracks ), fit: rot ? kept / rot : 0, travel };

}

function findCharacter( vp, name ) {

	const o = name ? vp.scene.getObjectByName( String( name ) ) : null;
	if ( name && ! o ) throw new Error( `No object named "${ name }". Add the character with add_asset first.` );
	if ( o ) return o;
	const all = [];
	for ( const c of vp.scene.children ) { let has = false; c.traverse( ( x ) => { if ( x.isBone ) has = true; } ); if ( has ) all.push( c ); }
	if ( all.length === 1 ) return all[ 0 ];
	throw new Error( all.length ? `Say which character: ${ all.map( ( c ) => c.name ).join( ', ' ) }.` : 'There is no character in the scene yet. Add one with add_asset first.' );

}

/** Some uploads have their whole paint marked as glass: a car you look through. When every part of a textured model is glass, that is a mistake of the file, and it is made solid. */
export function allGlass( root, name = '' ) {

	const mats = new Set(); root.traverse( ( o ) => { if ( o.isMesh ) for ( const m of [ o.material ].flat() ) mats.add( m ); } );
	if ( ! mats.size || /glass|bottle|vase|\bice\b|crystal|water|bubble|ghost|jelly|window/i.test( name ) || ! [ ...mats ].every( ( m ) => m.transmission > 0.5 && m.map ) ) return false;
	for ( const m of mats ) { m.transmission = 0; m.transparent = false; m.depthWrite = true; m.needsUpdate = true; } return true;

}

export function assetTools( vp, opts = {} ) {

	vp.cast ??= makeCast( vp ); // what everybody was told to do, for the exported game (cast.js)
	const credits = ( vp.credits ??= new Set() ), notices = ( vp.notices ??= new Set() );
	const note = ( r ) => {

		const line = r.credit || ( r.source === 'Poly Haven' ? 'Models, skies and textures from Poly Haven (polyhaven.com), CC0.' : r.source === 'SFXMint' ? 'Sound effects from SFXMint (sfxmint.com), CC0, AI-generated.' : '' );
		if ( ! line || credits.has( line ) ) return line && r.credit ? line : '';
		credits.add( line ); if ( r.notice ) notices.add( r.notice );
		post( '/api/assets/credits', { lines: [ ...credits ], notices: [ ...notices ] } ).catch( () => {} );
		return r.credit ? line : '';

	};

	const resolve = async ( id ) => {

		if ( vp.testing && /^(metahuman|voice):/.test( id ) ) throw new Error( 'MetaHumans are not available in model tests (Epic licence).' );
		const r = await post( '/api/assets/resolve', { id, ...( vp.looks?.length ? { looks: vp.looks } : {} ) } );
		if ( ! r.ok ) throw new Error( r.error || 'That asset could not be fetched.' );
		return r;

	};

	// A garment of this person as a loaded scene (assets.mjs serves only the ones its metahumans.json lists).
	const garmentOf = ( person ) => async ( id ) => { const g = await resolve( `metahuman:${ person.userData.metahuman }/${ id }` ); return ( await loadMesh( g.url, g.ext ) ).root; };
	vp.garmentOf = garmentOf;
	// A MetaHuman says a recorded line: the sound comes from their head, and the face follows the sound's own clock.
	// vp.lines: person -> a promise that is kept when their line is over, so others can take turns.
	vp.lines = new Map();
	vp.afterLine = ( name ) => {

		const who = vp.scene.getObjectByName( name ); if ( ! who || ! personOf( who ) ) throw new Error( `after: there is no MetaHuman named "${ name }" in the scene.` );
		return vp.lines.get( who ) || null;

	};
	vp.sayAfter = ( root, line, wait ) => { const turn = wait.then( async () => { if ( ! root.parent || vp.lines.get( root ) !== turn ) return; await vp.say( root, line ); await vp.lines.get( root ); } ).catch( () => {} ); vp.lines.set( root, turn ); };
	vp.say = async ( root, line ) => {

		const r = await resolve( 'voice:' + line ), node = personOf( root ), face = faceOf( vp, node );
		if ( ! listener ) { listener = new THREE.AudioListener(); vp.camera.add( listener ); }
		const buffer = await new THREE.AudioLoader().loadAsync( r.url ), id = 'voice of ' + root.name, old = sounds.get( id );
		if ( old ) { try { if ( old.isPlaying ) old.stop(); } catch { /* not started */ } old.removeFromParent(); }
		let head = node; node.traverse( ( o ) => { if ( o.isBone && o.name === 'head' ) head = o; } );
		const s = new THREE.PositionalAudio( listener ), ctx = listener.context; s.name = 'voice:' + line; s.setBuffer( buffer ); s.setRefDistance( 3 ); head.add( s ); sounds.set( id, s );
		let from = null; const start = () => { if ( sounds.get( id ) !== s || s.isPlaying ) return; s.play(); from = ctx.currentTime; };
		let over; const end = new Promise( ( ok ) => { over = ok; } ); face.lineOver?.(); face.lineOver = over; vp.lines.set( root, end ); end.then( () => { if ( vp.lines.get( root ) === end ) vp.lines.delete( root ); } );
		face.speech = speech( r.face, () => ( sounds.get( id ) !== s ? Infinity : from === null ? null : ctx.currentTime - from ), () => { face.speech = null; over(); } );
		const waiting = ctx.state !== 'running';
		if ( waiting ) { const go = () => { ctx.resume().then( start ).catch( () => {} ); }; window.addEventListener( 'pointerdown', go, { once: true } ); window.addEventListener( 'keydown', go, { once: true } ); } else start();
		return { seconds: r2( buffer.duration ), waiting };

	};
	// Undo keeps a MetaHuman itself and puts back what it wore and how it looked (viewport.js snapshot, restore).
	vp.personState = ( o ) => { const p = personOf( o ); return { wearing: p.userData.wearing || [], expression: p.userData.expression || 'neutral' }; };
	vp.setPersonState = async ( o, st ) => {

		const p = personOf( o ), rig = rigs.get( o );
		if ( rig ) { if ( rig.seq ) rig.seq.dead = true; rig.mixer.stopAllAction(); rig.current = null; rig.base = null; rig.turn = null; }
		vp.lines.delete( o ); relax( p );
		if ( String( st.wearing ) !== String( p.userData.wearing || [] ) ) await wear( p, pickOutfit( p.userData.garments || [], [], st.wearing ).list, garmentOf( p ) );
		p.userData.expression = st.expression; const f = faceOf( vp, p ); f.target = { ...EXPRESSIONS[ st.expression ] }; f.look = null;

	};

	// One clip onto a character: from an asset id, or by the name of a clip the character already has.
	async function clipFor( rig, ref, inPlaceArg, loop, upperArg ) {

		const key = String( ref || '' ).trim();
		if ( ! key ) throw new Error( 'Name a clip: an id from search_assets (kind "motion"), or one of the clips the character already has.' );
		const norm = ( s ) => String( s ).toLowerCase().replace( /^[a-z0-9]+:/, '' ).replace( /\.\w+$/, '' ).replace( /[^a-z0-9]+/g, '' );
		let raw = rig.clips.get( key ) || [ ...rig.clips.values() ].find( ( c ) => norm( c.name ) === norm( key ) || ( c.id && norm( c.id ) === norm( key ) ) );
		if ( ! raw && ! key.includes( ':' ) ) raw = [ ...rig.clips.values() ].find( ( c ) => norm( c.name ).includes( norm( key ) ) );
		if ( ! raw ) {

			// a bare name may be one of the user's own files
			let found = key.includes( ':' ) ? null : await post( '/api/assets/resolve', { id: key } ).catch( () => null );
			if ( ! key.includes( ':' ) && ! found?.ok ) throw new Error( `"${ key }" is not a clip on ${ rig.root.name }. It has: ${ [ ...new Set( [ ...rig.clips.values() ].map( ( c ) => c.name ) ) ].join( ', ' ) || '(none yet)' }. To add one, pass an id from search_assets (kind "motion", for "${ rig.root.name }").` );
			const r = found?.ok ? found : await resolve( key );
			if ( r.kind !== 'motion' && ! r.has_clip ) throw new Error( `"${ key }" has no animation in it.` );
			const fitted = /^(metahuman|biped)$/.test( rig.family ) && r.family === 'mannequin';
			if ( r.family !== 'none' && rig.family !== r.family && ! fitted ) throw new Error( `That clip was made for a different skeleton (${ WORDS[ r.family ] || r.family }) than ${ rig.root.name } (${ WORDS[ rig.family ] }). This is final: nothing in this panel, no tool and no run_js code, converts a clip to another skeleton (it twists the character). Do not probe or retarget. Do this instead: search with for: "${ rig.root.name }" for clips that fit; if none fit, finish the scene with ${ rig.root.name } standing, and tell the user in your reply that their clips are for a different skeleton, offering the clip's own body (add_asset with this id adds it as a character) or clips made for ${ rig.root.name }.` );
			const m = await loadMesh( r.url, r.ext );
			if ( ! m.animations.length ) throw new Error( `"${ key }" has no animation in it.` );
			let clip = m.animations.reduce( ( a, b ) => ( b.duration > a.duration ? b : a ) );
			// Same bone names, another body: the Rocketbox people with Unreal names have their bones turned another way, and a clip played as it is lays them on the ground.
			const renamed = ! fitted && rig.family === 'mannequin' && r.family === 'mannequin' && ( () => { const a = m.root.getObjectByName( 'thigh_l' ), b = rig.root.getObjectByName( 'thigh_l' ), q = b && ( rig.pose?.get( b )?.q || b.quaternion ); return a && b && ( a.parent?.name !== b.parent?.name || a.quaternion.angleTo( q ) > 0.6 ); } )();
			if ( fitted || renamed ) clip = fitMocap( clip, m.root, rig.family === 'metahuman' ? personOf( rig.root ) : bipedSkeleton( rig.root, rig.pose ) );
			raw = { name: human( r.name || key ), id: r.id || key, clip, credit: note( r ) };
			rig.clips.set( raw.id, raw );

		}

		const probe = fitClip( raw.clip, rig, { inPlace: false } );
		if ( probe.fit < 0.6 ) throw new Error( `That clip does not fit ${ rig.root.name }: only ${ Math.round( probe.fit * 100 ) }% of its bones exist on this character, so it is for a different skeleton. The panel does not convert clips between skeletons. Search again with for: "${ rig.root.name }".` );
		// a clip that travels and loops is played on the spot unless told otherwise: the caller moves the character
		// Gestures on a MetaHuman use the upper body only: recorded waves were often made while walking or crouching.
		const upper = rig.family === 'metahuman' && ( upperArg ?? ( ! loop && GESTURE.test( raw.name ) && ! /walk|run|jump/i.test( raw.name ) ) );
		const inPlace = upper || inPlaceArg === true || ( inPlaceArg !== false && loop && probe.travel > 0.3 );
		const cacheKey = ( inPlace ? 'p:' : 'r:' ) + ( raw.id || raw.name );
		raw.fitted ??= {};
		raw.fitted[ cacheKey ] ??= inPlace ? fitClip( raw.clip, rig, { inPlace: true } ).clip : probe.clip;
		if ( upper && ! raw.fitted.upper ) raw.fitted.upper = upperBody( raw.fitted[ cacheKey ], personOf( rig.root ) );
		return { raw, upper, clip: upper ? raw.fitted.upper : raw.fitted[ cacheKey ], inPlace, travel: probe.travel, fit: probe.fit, speed: raw.clip.duration > 0 ? probe.travel / raw.clip.duration : 0 };

	}

	const sounds = ( vp.sounds ??= new Map() );
	let listener = null;
	/** game.sfx.play( 'folder1:sounds/rain.ogg', { loop: true, volume: 0.3 } ) in a script: a recorded sound, like play_sound. */
	const asked = new Map();
	vp.playRecorded = ( id, { loop = false, volume = 0.6 } = {} ) => {

		const s = sounds.get( id ); if ( s ) { s.setVolume( Math.max( 0, Math.min( 1, volume ) ) ); if ( ! s.isPlaying ) { s.setLoop( loop ); s.play(); } else if ( ! loop && ! s.getLoop() ) { s.stop(); s.play(); } return s; }
		if ( ! asked.has( id ) ) asked.set( id, vp.playSound( { sound: id, loop, volume } ).then( () => { const n = sounds.get( id ); if ( n ) { n.byScript = true; if ( ! vp.game.playing ) quiet(); } } ).catch( ( e ) => console.error( `game.sfx.play( "${ id }" ): ${ e.message }` ) ).finally( () => asked.delete( id ) ) );
		return null;

	};
	const quiet = () => { for ( const [ id, s ] of sounds ) if ( s.byScript ) { try { if ( s.isPlaying ) s.stop(); } catch { /* not started */ } s.removeFromParent(); sounds.delete( id ); } };
	/** The recorded sounds of an exported game: every loop that is on, and those the scripts name. */
	const SOUND_ID = /\bsfx\s*\.\s*play\(\s*(['"`])([\w-]+:[^'"`]+)\1/g, SOUND_MB = 40;
	vp.soundtrack = async () => {

		const list = new Map(), left = []; let bytes = 0;
		for ( const [ id, s ] of sounds ) if ( s.file && ! s.byScript && s.getLoop() ) list.set( id, { id, url: s.file.url, at: s.file.at, volume: s.file.volume, loop: true, start: true } );
		for ( const code of vp.game.scripts.values() ) for ( const m of String( code ).replace( /^\s*\/\/.*$/gm, '' ).matchAll( SOUND_ID ) ) if ( ! list.has( m[ 2 ] ) ) { try { const r = await resolve( m[ 2 ] ); if ( r.kind !== 'sound' ) continue; note( r ); list.set( m[ 2 ], { id: m[ 2 ], url: r.url, at: '', volume: 0.6, loop: false, start: false } ); } catch ( e ) { left.push( `${ m[ 2 ] } (${ e.message })` ); } }
		const out = [];
		for ( const { url, ...s } of list.values() ) { const f = await fetch( url ).catch( () => null ), b = f?.ok && new Uint8Array( await f.arrayBuffer() ); if ( ! b ) { left.push( `${ s.id } (cannot be read)` ); continue; } if ( bytes + b.length > SOUND_MB * 1e6 ) { left.push( `${ s.id } (${ Math.round( b.length / 1e6 ) } MB: more than ${ SOUND_MB } MB of sound)` ); continue; } bytes += b.length; const t = []; for ( let i = 0; i < b.length; i += 24576 ) t.push( btoa( String.fromCharCode( ...b.subarray( i, i + 24576 ) ) ) ); out.push( { ...s, b64: t.join( '' ) } ); }
		vp.soundsLeft = left; return out;

	};

	// ---- game.say and game.animate in scripts (cast.js), only while the game is playing
	const MODES = { loop: [ undefined, true ], once: [ undefined, false ], to: [ true, true, false ] }, ready = new WeakMap(); // rig -> 'mode clip' -> clip
	const clipIn = ( rig, ref, mode ) => { const [ place, loop, upper ] = MODES[ mode ], m = ready.get( rig ) || ready.set( rig, new Map() ).get( rig ), k = mode + ' ' + ref; return m.get( k ) || clipFor( rig, ref, place, loop, upper ).then( ( c ) => { m.set( k, c ); return c; } ); };
	vp.actors = makeActors( { vp, playing: () => vp.game.playing, rig: ( root ) => rigOf( vp, root ), clip: clipIn, say: async ( root, line ) => {

		if ( ! personOf( root ) ) throw new Error( `${ root.name } cannot speak: only MetaHumans have a face that follows a line` );
		vp.actors.spoke = true; await vp.say( root, line ); await vp.lines.get( root );

	} } );
	const inGame = () => vp.gameApi; // (opts.game is the deck of cues, without weather or screen)
	vp.people = makePeople( { vp, playing: () => inGame()?.running ?? vp.game.playing, rig: ( root ) => rigOf( vp, root ), clip: clipIn, touched: vp.actors.touched, weather: () => inGame()?.weather?.(), ui: () => inGame()?.ui, face: ( root ) => ( personOf( root ) ? faceOf( vp, personOf( root ) ) : null ) } );
	// After Stop everybody goes back to what they were told to do before Play.
	vp.stopActors = () => {

		for ( const rig of vp.actors.touched ) {

			if ( rig.seq ) rig.seq.dead = true; rig.mixer.stopAllAction(); rig.current = null; rig.base = null;
			const c = vp.cast.cues.findLast( ( x ) => x.who === rig.root && x.repeat ); if ( ! c ) continue;
			if ( c.kind === 'steps' ) runSteps( vp, rig, c.steps, true, c.fade ); else { rig.base = c.c; start( rig, c.c, { loop: true, fade: 0 } ); }

		}
		if ( vp.actors.spoke ) for ( const [ id, s ] of sounds ) if ( /^voice of /.test( id ) ) { try { if ( s.isPlaying ) s.stop(); } catch { /* not started */ } s.removeFromParent(); sounds.delete( id ); } // (a face whose sound is gone closes its mouth)
		quiet(); vp.actors.spoke = false; vp.actors.clear();

	};
	/** Load what the scripts name, so it starts at once and goes into an exported game. problems: names that do not exist. */
	vp.prepareCast = async () => {

		const scan = scanScripts( vp.game.scripts.values() ), clips = new Map(), lines = new Set(), problems = [], live = [ ...vp.game.scripts.values() ].some( ( c ) => /\bgame\s*\.\s*people\s*\(/.test( String( c ).replace( /^\s*\/\/.*$/gm, '' ) ) ); if ( ! scan.uses && ! live ) return null;
		const everyone = []; vp.scene.traverse( ( o ) => { if ( rigs.has( o ) ) everyone.push( o ); } );
		const need = async ( root, ref ) => { const rig = rigOf( vp, root ); if ( ! rig ) throw new Error( `"${ root.name }" has no skeleton, so it cannot play clips.` ); const m = clips.get( root ) || clips.set( root, new Map() ).get( root ); if ( ! m.has( ref ) ) m.set( ref, { loop: await clipIn( rig, ref, 'loop' ), once: await clipIn( rig, ref, 'once' ), to: await clipIn( rig, ref, 'to' ) } ); };
		for ( const { who, what } of scan.moves ) {

			const root = who && vp.scene.getObjectByName( who ); if ( who && ! root ) { problems.push( `game.animate: there is no character named "${ who }".` ); continue; }
			if ( root ) { await need( root, what ).catch( ( e ) => problems.push( `game.animate( "${ who }", "${ what }" ): ${ e.message }` ) ); continue; }
			let fits = 0, why = ''; for ( const o of everyone ) await need( o, what ).then( () => { fits ++; }, ( e ) => { why = e.message; } ); if ( ! fits ) problems.push( `game.animate with "${ what }": ${ why || 'there is no character in the scene.' }` );

		}
		// clips and lines a script keeps in a variable: any word of it that is one
		const plain = ( s ) => String( s ).toLowerCase().replace( /[^a-z0-9]+/g, '' );
		for ( const o of everyone ) for ( const c of [ ...rigs.get( o ).clips.values() ] ) for ( const w of scan.words ) if ( w === c.id || plain( w ) === plain( c.name ) ) await need( o, w ).catch( () => {} );
		for ( const w of scan.words ) if ( /^[a-z][a-z0-9]*:[^/\s]/i.test( w ) ) for ( const o of everyone ) await need( o, w ).catch( () => {} ); // e.g. moving ? "cmu:02_01-walk" : null
		if ( /\bgame\s*\.\s*say\b/.test( [ ...vp.game.scripts.values() ].join( '\n' ) ) ) {

			const known = ( await fetch( '/api/assets' ).then( ( r ) => r.json() ) ).voices || [];
			for ( const w of scan.words ) if ( known.includes( w ) ) lines.add( w );
			for ( const { who, what } of scan.says ) { if ( ! known.includes( what ) ) problems.push( `game.say: no recorded line called "${ what }".${ known.length ? ' Lines: ' + known.join( ', ' ) + '.' : ' The user has none.' }` ); if ( who && ! personOf( vp.scene.getObjectByName( who ) ) ) problems.push( `game.say: "${ who }" is not a MetaHuman in the scene.` ); }

		}
		// game.people: the clips each of them uses, in the one way they use it
		if ( live ) await vp.people.ready();
		const roles = live ? vp.people.roles() : new Map(); if ( live && ! roles.size ) problems.push( 'game.people: nobody lives here yet. Run its script again and read what it says.' );
		for ( const [ root, uses ] of roles ) for ( const [ role, ref ] of Object.entries( uses ) ) { const mode = vp.people.once( role ) ? 'once' : 'loop', m = clips.get( root ) || clips.set( root, new Map() ).get( root ), have = m.get( ref ) || {}; if ( ! have[ mode ] ) m.set( ref, { ...have, [ mode ]: await clipIn( rigOf( vp, root ), ref, mode ) } ); }
		return { clips, lines, roles, problems: [ ...new Set( problems ) ] };

	};
	/** A character that comes with a ready clip (js/character.js): plays it in a loop, like play_animation. */
	vp.playOwn = ( root, clip ) => {

		const rig = rigOf( vp, root ), name = clip.name; rig.clips.set( 'own:' + name, { name, id: null, clip } );
		const c = { raw: { name }, clip, upper: false }; vp.cast.body( rig, { kind: 'clip', c, repeat: true, upper: false, fade: 0 } ); rig.base = c; start( rig, c, { loop: true, fade: 0 } );

	};

	const made = [

		{
			name: 'search_assets',
			icon: 'pi-search',
			label: ( a ) => `Searching ${ a.kind || 'asset' }s${ a.query ? ` for "${ a.query }"` : '' }`,
			description: 'Find ready-made assets: the user\'s own files (models folder and the folders named in Settings) and free online libraries. kind: "model" (props, furniture, characters), "motion" (animation clips), "sound", "texture". Skies are not searched for: game.look makes the sky, the light and the weather. An empty query lists what the user has. Each result has an id for add_asset, play_animation or play_sound, and its licence. For motion, pass `for` with the character\'s name: only clips made for that character\'s skeleton are listed.',
			parameters: {
				type: 'object',
				properties: {
					kind: { type: 'string', enum: [ 'model', 'motion', 'sound', 'texture' ] },
					query: { type: 'string', description: 'One to three plain words, e.g. "walk", "wooden chair", "footsteps grass".' },
					for: { type: 'string', description: 'Motion only: name of the character in the scene the clip is for.' },
					limit: { type: 'number', description: 'How many results, default 12.' },
					from: { type: 'string', enum: [ 'sketchfab', 'polyhaven', 'quaternius', 'home', 'simready', 'scans', 'rocketbox' ], description: 'Models only: search this one site. Pass it in every search when the user names a site ("use Sketchfab models"). home = real furniture, scans = real objects, rocketbox = people.' },
					anywhere: { type: 'boolean', description: 'Models only: also search outside the looks chosen with asset_looks, and online.' },
				},
				required: [ 'kind' ],
			},
			async run( a ) {

				let family = '', who = '';
				let early = '';
				if ( a.kind === 'hdri' || a.kind === 'sky' ) throw new Error( 'Skies are made, not searched for: in run_js call await game.look( "real", { hour: 18, weather: "auto" } ) (guide day-night-weather).' );
				if ( a.kind === 'motion' ) { try { const c = findCharacter( vp, a.for ); family = familyOf( c ); who = c.name; } catch { if ( a.for ) early = `"${ a.for }" is not in the scene yet, so every clip is listed. Add the character first (add_asset), then search with for: "${ a.for }" to see only clips that fit it.`; } }
				// Models sorted by look: the first model search of a chat without a chosen look shows the looks instead (once).
				const SITES = made.find( ( t ) => t.name === 'search_assets' ).parameters.properties.from.enum, real = ( vp.looks || [] ).some( ( l ) => /^real_/.test( l ) ); let only = null, swapped = '';
				if ( a.from && a.kind === 'model' && vp.hasLooks ) {

					if ( ! SITES.includes( a.from ) ) { only = [ a.from ]; a = { ...a, from: undefined }; } // the name of a look: search that look
					else if ( a.from === 'quaternius' && real && ! a.anywhere ) { // flat cartoon models in a realistic build: look among the realistic ones first

						const ask = ( looks ) => post( '/api/assets/search', { kind: 'model', query: a.query || '', family: '', limit: a.limit, people: ! vp.testing, looks } ), good = ( x ) => ( x.results || [] ).some( ( y ) => /^real_/.test( y.look || '' ) );
						let x = await ask( vp.looks ), use = vp.looks; if ( ! good( x ) ) { use = Object.keys( x.in_other_looks || {} ).filter( ( l ) => /^real_/.test( l ) ); x = use.length ? await ask( use ) : {}; }
						if ( good( x ) ) { only = use; a = { ...a, from: undefined }; swapped = 'This build is realistic and Quaternius models are flat low-poly, so these are the realistic matches. (Only if the user wants the low-poly ones: the same search with anywhere: true.)'; }

					}

				}
				const sorted = vp.hasLooks && a.kind === 'model' && ! a.anywhere && ! a.from, first = sorted && ! only && ! vp.looks?.length && ! vp.looksShown;
				const r = await post( '/api/assets/search', { kind: a.kind, query: a.query || '', family, limit: a.limit, people: ! vp.testing, ...( a.from ? { from: a.from } : {} ), ...( first ? { looks: [] } : only ? { looks: only } : sorted && vp.looks?.length ? { looks: vp.looks } : {} ) } );
				if ( r.error ) throw new Error( r.error ); if ( swapped ) r.realistic_instead = swapped;
				if ( first ) {

					vp.looksShown = true;
					const all = await allLooks( vp );
					return { image: all.image, caption: CAPTION, text: JSON.stringify( { choose_a_look_first: 'The user\'s models are sorted by look. Compare the picture and this list with the request, then call asset_looks({ use: [ "name" ] }) and search again.', looks: all.list, ...( r.results.length ? { also_there: r.results } : {} ) } ) };

				}

				if ( a.kind === 'model' ) Object.assign( r, readyRide( a.query ) ); Object.assign( r, readyPerson( a, vp ) );
				if ( r.in_other_looks ) r.tip_looks = 'in_other_looks has more matches. Add one only if it is the same kind of look (or for people): asset_looks({ use: [ ... ] }) with all the looks you want.';
				if ( sorted && ! vp.looks?.length && r.results.some( ( x ) => x.look ) ) r.tip_looks = 'No look is chosen, so these come from different looks and will not fit together. Choose with asset_looks({ use: [ ... ] }).';
				if ( who ) r.for = `${ who } (${ WORDS[ family ] })`; if ( who && a.kind === 'motion' && r.results.length ) r.ready = `Every clip listed plays on ${ who } as it is, and on others with the same kind of body: pass its id to play_animation. No further search for this movement is needed.`;
				if ( early ) r.note = early;
				if ( r.hidden ) r.hidden.what_to_do = 'Do not convert them yourself in run_js. Use clips that fit, or tell the user those clips are for a different skeleton and offer the clips\' own body instead (add_asset with a clip that has_own_body).';
				if ( a.kind === 'model' ) {

					for ( const w of String( a.query || '' ).toLowerCase().match( /[a-z]+/g ) || [] ) ( vp.searched ??= new Set() ).add( w );
					( vp.foundModels ??= [] ).push( { q: String( a.query || '' ).toLowerCase(), items: r.results.filter( ( x ) => x.realistic ).slice( 0, 4 ).map( ( x ) => ( { id: x.id, name: x.name, size: x.size_m } ) ) } );
					// what the free libraries found: sizes for models that have none, one hint about light, and the pictures
					const sheet = await sizes(), seen = r.results.map( ( x ) => ( { name: x.name, thumb: x.thumb, thing: x.thing } ) );
					for ( const x of r.results ) if ( x.size_unknown ) { 

						const row = usualSize( sheet, x.name ), e = x.shape; delete x.size_unknown; delete x.shape;
						if ( row && e ) { const k = scaleTo( row, { x: e[ 0 ], y: 1, z: e[ 2 ] } ); x.size_m = e.map( ( v ) => r2( v * k ) ); }
						if ( row ) x.placed_at = inWords( row ); else { x.needs_height = true; if ( e ) x.if_1m_tall = e.map( r2 ); }

					}
					if ( r.results.some( ( x ) => x.needs_height ) ) r.sizes = 'needs_height: this file has no real size, so pass height (metres) to add_asset; if_1m_tall shows how wide and deep it is for every metre of height.';
					if ( r.results.some( ( x ) => x.realistic ) && ! vp.lightTold ) { const h = lightHint( vp ); if ( h.light_and_weather ) { vp.lightTold = vp.looksReal = true; Object.assign( r, h ); } }
					for ( const x of r.results ) { delete x.thumb; delete x.realistic; delete x.thing; }
					if ( r.results.some( ( x ) => x.age_restricted ) ) r.age_restricted_note = 'age_restricted models are for adults. Use one only when the user asks for adult content.';
					if ( seen.some( ( x ) => x.thumb ) ) { // mature mode: whatever may show a person is left blank on the sheet, so that the rest of it can go to the model
						const all = seen.every( ( x ) => x.thing ), blank = ! all && await fetch( '/humanoit/mature' ).then( ( q ) => q.json() ).then( ( q ) => q.on === true, () => false ); if ( blank ) for ( const x of seen ) if ( ! x.thing ) x.thumb = '';
						const things = all || blank, image = seen.some( ( x ) => x.thumb ) ? await pictureSheet( seen ) : null; r.pictures = 'The picture shows these results in the same order. Choose by what you see: one kind of look for the whole build, single things rather than whole scenes.'; if ( image ) return { image, caption: things ? 'Pictures of the things found (not your scene):' : 'Pictures of the search results (not your scene):', text: JSON.stringify( r ) }; delete r.pictures; }

				}
				if ( r.spoken_lines ) r.say_them_with = 'metahuman({ character, say: "<line>" }), not play_sound';
				if ( ! r.results.length && ! r.spoken_lines ) r.tip = r.hidden ? 'Nothing fits this character under that word. Try another word (walk, run, idle, wave, sit, jump, dance).' : r.looks ? 'Nothing in the chosen looks has that name. Try another word, or see a whole group: asset_looks({ show: "look/group" }).' : 'Nothing found. Try one plain word.';
				return { text: JSON.stringify( r ) };

			},
		},

		{
			name: 'add_asset',
			icon: 'pi-download',
			label: ( a ) => `Adding ${ human( a.name || a.id ) }`,
			description: 'Put one asset from search_assets into the scene. A model or character is added as one named group standing on the ground, in metres (a character keeps any clips its file has). A motion clip that comes with its own body is added as a character. An hdri becomes the sky and lighting. A texture is applied to the object named in `on`. Credits for assets that need them are collected for you.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'The id from search_assets.' },
					name: { type: 'string', description: 'Name for the new object, e.g. "Sam".' },
					position: { type: 'array', items: { type: 'number' }, description: '[x, z] on the ground.' },
					turn: { type: 'number', description: 'Degrees to turn it around, default 0.' },
					places: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'The same model in many places in one call (tiles, lamps, trees, chairs): [ [x, z, turn], ... ], turn in degrees and optional. Named name, name_2, name_3 ...' },
					height: { type: 'number', description: 'Optional: scale the model to this height in metres.' },
					on: { type: 'string', description: 'Texture only: name of the object to cover.' },
					repeat: { type: 'number', description: 'Texture only: leave out, then the surface gets its real size on every side. A number forces that many repeats.' },
				},
				required: [ 'id' ],
			},
			async run( a ) {

				// "Add Celeste": a model once took another person and only gave them the name.
				const wants = String( a.name || '' ).trim(), person0 = /^metahuman:([^/]+)$/.exec( String( a.id || '' ) );
				if ( person0 && wants && wants.toLowerCase() !== person0[ 1 ].toLowerCase() && ! vp.testing ) {

					const real = await post( '/api/assets/search', { kind: 'model', query: wants } ).then( ( s ) => ( s.results || [] ).find( ( e ) => e.id.toLowerCase() === 'metahuman:' + wants.toLowerCase() ), () => null );
					if ( real ) throw new Error( `The user has a MetaHuman called ${ real.name }, and this id is ${ person0[ 1 ] }. Use id "${ real.id }" for ${ real.name }. If you do want ${ person0[ 1 ] }, give them another name.` );

				}
				if ( person0 && ! vp.testing ) { const here = new Set(); vp.scene.traverse( ( o ) => { if ( o.userData.metahuman ) here.add( o ); } ); const n = here.size + ( Array.isArray( a.places ) && a.places.length || 1 ); const town = vp.scene.children.some( ( o ) => o.userData.place ), most = town ? 1 : 4; if ( n > most ) throw new Error( `There ${ here.size === 1 ? 'is 1 MetaHuman' : `are ${ here.size } MetaHumans` } already, and ${ most } is the most that fits${ town ? ' in a real place' : '' }: more fill the graphics card and the game gets too big to export or to play on a phone. Everybody else: people of the free library, search_assets({ kind: "model", query: "person", from: "rocketbox" }).` ); }
				const places = Array.isArray( a.places ) && a.places.length ? a.places : null;
				if ( places && ( places.length > 300 || ! places.every( ( p ) => Array.isArray( p ) && p.length >= 2 && p.every( ( n ) => Number.isFinite( + n ) ) ) ) ) throw new Error( 'places is a list of [x, z] or [x, z, turn], at most 300 of them.' );
				const r = await resolve( a.id );
				const out = { ok: true, source: r.source, licence: r.licence };
				if ( r.look ) { out.look = r.look; if ( vp.looks?.length && ! vp.looks.includes( r.look ) ) out.careful = `${ r.look } is not one of the looks of this build (${ vp.looks.join( ', ' ) }).`; }
				if ( r.kind === 'sound' ) throw new Error( 'That is a sound: use play_sound with this id.' );
				if ( r.kind === 'hdri' ) {

					const tex = await new HDRLoader().loadAsync( r.url );
					tex.mapping = THREE.EquirectangularReflectionMapping;
					vp.scene.environment = tex; vp.scene.background = tex;
					out.sky = human( r.name ); out.next = 'The sky now lights the scene. Lower your own lights if it is too bright, then look.';

				} else if ( r.kind === 'texture' ) {

					const target = a.on ? vp.scene.getObjectByName( a.on ) : null;
					if ( ! target ) throw new Error( a.on ? `No object named "${ a.on }".` : 'Say which object the texture goes on: pass `on`.' );
					const n = await coverWith( target, r, a.repeat );
					out.textured = a.on; out.meshes = n;

				} else {

					const m = await loadMesh( r.url, r.ext );
					if ( r.family !== 'metahuman' && familyOf( m.root ) !== 'none' ) { dropFaceShapes( m.root, m.animations ); await shrinkPictures( m.root ); } // js/lighten.js: a crowd fits next to the model
					let bodies = 0; m.root.traverse( ( o ) => { if ( o.isMesh ) bodies ++; } );
					if ( ! bodies ) throw new Error( 'That file is a clip without a body. Add a character first, then use play_animation with this id as the clip.' );
					// a figure that came without its paint looks like plaster in the middle of a street; one flat colour over it is no better
					const paints = new Set(), hsl = {}; if ( /^sketchfab/.test( r.id || a.id ) ) m.root.traverse( ( o ) => { if ( o.isMesh ) for ( const q of [].concat( o.material ) ) paints.add( q ); } );
					const bare = paints.size > 0 && [ ...paints ].every( ( q ) => ! q.map && ! q.vertexColors && q.color && q.color.getHSL( hsl ).s < 0.12 && hsl.l > 0.3 );
					allGlass( m.root, `${ a.name } ${ r.name }` );
					if ( bare && ( vp.looksReal || vp.scene.children.some( ( o ) => o.userData.place ) ) && ! /statue|sculpt|bust|marble|plaster/i.test( `${ a.name } ${ r.name }` ) ) throw new Error( 'Not added: this file has no colours of its own, and a white figure spoils a realistic scene. Do not paint it yourself. Take another result of the same search. (A statue is wanted? Put "statue" in its name.)' );
					if ( places?.length > 1 && familyOf( m.root ) !== 'none' ) throw new Error( 'places is for things. Add each character with its own call and name.' );
					const name = String( a.name || human( r.name ) ).trim();
					if ( vp.scene.getObjectByName( name ) ) throw new Error( `An object named "${ name }" already exists; pass a different name.` );
					const root = new THREE.Group(); root.name = name; root.add( m.root );
					const person = r.family === 'metahuman' ? personOf( m.root ) : null;
					if ( person ) vp.onPerson?.();
					if ( person ) Object.assign( out, await welcome( vp, person, r, garmentOf( person ) ) ); // dressed and standing before it is measured
					root.userData.source = r.id; if ( r.age_restricted ) root.userData.age_restricted = true; if ( r.web_person ) root.userData.web_person = true; if ( r.credit ) root.userData.credit = r.credit;
					root.traverse( ( o ) => { if ( o.isMesh ) { o.castShadow = true; o.receiveShadow = true; } if ( o.isSkinnedMesh ) o.frustumCulled = false; } );
					vp.scene.add( root ); root.updateMatrixWorld( true );
					const fam = familyOf( root ); easeArms( root, fam );
					const measure = () => boxOf( THREE, root ) || new THREE.Box3();
					let box = measure(), size = box.getSize( new THREE.Vector3() );
					// files saved in centimetres come in a hundred times too big; a person is never 20 m tall
					if ( fam !== 'none' && size.y > 20 ) m.root.scale.multiplyScalar( 0.01 );
					if ( r.height && ! ( a.height > 0 ) ) { root.updateMatrixWorld( true ); m.root.scale.multiplyScalar( r.height / size.y ); } // one unit in its file, its real height is on our list
					else if ( r.unit && ! ( a.height > 0 ) ) { // one unit big, whatever it is: use the size such a thing usually has

						const row = usualSize( await sizes(), r.name, r.group ) || usualSize( await sizes(), a.name, r.group ), s = size; root.updateMatrixWorld( true );
						if ( ! row ) { vp.scene.remove( root ); throw new Error( `The file of "${ r.name }" has no real size. Call add_asset again with height: how tall it is in metres (it is ${ r2( s.x / s.y ) } times as wide and ${ r2( s.z / s.y ) } times as deep as it is tall).` ); }
						m.root.scale.multiplyScalar( scaleTo( row, s ) ); out.sized_as = `${ row.id.replace( /_/g, ' ' ) }, ${ inWords( row ) } (its file has no real size; pass height to change it)`;

					}
					if ( a.height > 0 ) { root.updateMatrixWorld( true ); const h = measure().getSize( new THREE.Vector3() ).y; if ( h > 0 ) m.root.scale.multiplyScalar( a.height / h ); }
					root.updateMatrixWorld( true ); box = measure();
					const quarter = carTurn( THREE, m.root, `${ r.id.split( '/' ).pop() } ${ r.name || '' }` ); if ( quarter ) { const w = new THREE.Group(); m.root.parent?.add( w ); w.add( m.root ); w.rotation.y = THREE.MathUtils.degToRad( quarter ); w.updateMatrixWorld( true ); m.root = w; box = measure(); out.front = 'turned so that its front follows turn, like a person'; } // a car looks along +z like a person: turn means the way it drives
					const c = box.getCenter( new THREE.Vector3() );
					m.root.position.sub( new THREE.Vector3( c.x, box.min.y, c.z ) ); // origin at the middle of the feet
					if ( Array.isArray( a.position ) ) root.position.set( + a.position[ 0 ] || 0, 0, + a.position[ a.position.length > 2 ? 2 : 1 ] || 0 );
					const turn = ( o, deg ) => { o.rotation.y = THREE.MathUtils.degToRad( + deg || 0 ); };
					const town = ! places && a.turn == null && /^(player|hero)$/i.test( name ) && vp.scene.children.find( ( o ) => o.userData.place )?.userData.start; if ( town && Math.hypot( root.position.x - town[ 0 ], root.position.z - town[ 1 ] ) < 5 ) { root.position.set( town[ 0 ], root.position.y, town[ 1 ] ); a = { ...a, turn: town[ 2 ] }; out.faces = `down the street (turn ${ town[ 2 ] }), at player_start`; } // or the game starts with a wall
					if ( ! places ) turn( root, a.turn ); // one thing: its size as it stands; many: the size of the model itself
					root.updateMatrixWorld( true ); size = measure().getSize( new THREE.Vector3() );
					if ( places ) {

						// Copies share the shapes and pictures of the first one, so many of them cost little.
						const put = ( o, p ) => { o.position.set( + p[ 0 ], 0, + p[ 1 ] ); turn( o, p[ 2 ] ?? a.turn ); };
						const copies = places.slice( 1 ).map( () => root.clone( true ) ); put( root, places[ 0 ] );
						let k = 1; copies.forEach( ( c, i ) => { do k ++; while ( vp.scene.getObjectByName( `${ name }_${ k }` ) ); c.name = `${ name }_${ k }`; put( c, places[ i + 1 ] ); vp.scene.add( c ); vp.added?.( c ); } );
						if ( copies.length ) { out.placed = places.length; out.names = `${ name }, ${ copies[ 0 ].name }${ copies.length > 1 ? ` ... ${ copies.at( - 1 ).name }` : '' }`; }

					}

					// A real house is often longer than its plot: set back until it is clear of the road and the pavement of the layout.
					if ( fam === 'none' && vp.layout?.zones && BUILDING.test( `${ r.name } ${ r.group || '' } ${ a.name || '' }` ) && Math.min( size.x, size.z ) > 3 ) {

						const moved = [];
						for ( const o of [ root, ...( out.placed ? vp.scene.children.filter( ( c ) => c !== root && c.name.startsWith( name + '_' ) && c.userData?.source === r.id ) : [] ) ] ) {

							o.updateMatrixWorld( true ); const b = boxOf( THREE, o ), by = b && offTheRoad( b, vp.layout.zones );
							if ( by ) { o.position.x += by[ 0 ]; o.position.z += by[ 1 ]; o.updateMatrixWorld( true ); moved.push( `${ o.name } to [${ r2( o.position.x ) }, ${ r2( o.position.z ) }]` ); }

						}
						if ( moved.length ) out.moved_off_the_road = `It is longer than its plot and stood in the road, so it was set back: ${ moved.join( ', ' ) }. Keep it there.`;

					}

					vp.added?.( root );
					if ( bare ) out.careful = 'This file has no colours of its own: it stands there white, like plaster. Remove it and take another search result, unless a statue is wanted.';
					out.added = name; out.size_m = { width_x: r2( size.x ), height_y: r2( size.y ), depth_z: r2( size.z ) };
					if ( person ) faceOf( vp, person );
					if ( fam !== 'none' ) {

						const rig = rigOf( vp, root );
						for ( const clip of m.animations ) rig.clips.set( r.kind === 'motion' ? r.id : 'own:' + clip.name, { name: r.kind === 'motion' ? human( r.name ) : clip.name, id: r.kind === 'motion' ? r.id : null, clip } );
						out.character = { skeleton: WORDS[ fam ], clips: [ ...rig.clips.values() ].map( ( x ) => x.name ) };
						out.next = `${ person || /\b(man|woman|male|female|people|person|girl|boy|guy|lady)\b|rocketbox/i.test( human( r.name ) + ' ' + r.id ) ? `Somebody who lives here (walks about, chats, notices the player, shelters from rain): one call to game.people for all of them, guide people. One fixed movement instead: play_animation (character: "${ name }").` : `It stands still until you call play_animation (character: "${ name }").`} Find clips that fit with search_assets kind "motion", for "${ name }".${ person ? ' Clothes, expression and eyes: metahuman. Guide: metahumans.' : '' }`;

					} else out.next = ! places && [ ...vp.scene.children ].filter( ( o ) => o.userData?.source === r.id ).length > 1 ? 'More of the same one? One call sets them all: places: [ [ x, z, turn ], ... ].' : 'Place it with game.placeOn or game.beside if needed, then look.';

				}

				if ( r.realistic ) { if ( ! vp.lightTold ) Object.assign( out, lightHint( vp ) ); vp.lightTold = vp.looksReal = true; }
				if ( r.kind !== 'motion' ) Object.assign( out, readyRide( human( r.name ) + ' ' + name ) );
				const cr = note( r );
				if ( cr ) out.credit_recorded = cr;
				if ( r.powered_by ) out.powered_by = r.powered_by;
				return { text: JSON.stringify( out ) };

			},
		},

		{
			name: 'play_animation',
			icon: 'pi-play',
			label: ( a ) => `Animating ${ human( a.character || 'the character' ) }`,
			description: 'Play animation clips on a character already in the scene. One body, many clips: every clip is loaded onto the same character and blended (never add a second copy of the character for another clip). Pass `clip` for one clip, or `steps` for a routine that repeats, e.g. walk to a point, stand idle 4 seconds, wave once. A clip is an id from search_assets (kind "motion") or the name of a clip the character already has. A looping clip that travels is played on the spot and `move_to` moves the character at the clip\'s own speed, so feet do not slide. Do not write your own AnimationMixer code.',
			parameters: {
				type: 'object',
				properties: {
					character: { type: 'string', description: 'Name of the character in the scene.' },
					clip: { type: 'string', description: 'One clip to play.' },
					loop: { type: 'boolean', description: 'Repeat the clip or the steps (default true). false: a clip plays once and holds the last pose; steps play once ("walks there, then waves").' },
					steps: {
						type: 'array',
						description: 'A routine instead of one clip. It repeats, unless loop is false.',
						items: { type: 'object', properties: {
							clip: { type: 'string' },
							seconds: { type: 'number', description: 'How long this step lasts. Left out: the time the walk takes, or one play of the clip.' },
							move_to: { type: 'array', items: { type: 'number' }, description: '[x, z]: walk there during this step.' },
						}, required: [ 'clip' ] },
					},
					fade: { type: 'number', description: 'Seconds of blend between clips, default 0.3.' },
					upper_body: { type: 'boolean', description: 'MetaHumans only: arms, chest and head play the clip while the legs keep standing, then they go back to standing. Automatic for waves and other gestures with loop false.' },
					in_place: { type: 'boolean', description: 'Force a clip to stay on the spot (true) or to keep its own travel (false). Default: looping clips stay on the spot.' },
					after: { type: 'string', description: 'MetaHumans: name of a person who is speaking. The clip starts when their line is over.' },
					stop: { type: 'boolean', description: 'Stop the animation.' },
				},
				required: [ 'character' ],
			},
			async run( a ) {

				const root = findCharacter( vp, a.character ), rig = rigOf( vp, root );
				if ( ! rig ) throw new Error( `"${ root.name }" has no skeleton, so it cannot play clips. Use a character (search_assets kind "model" or "motion").` );
				if ( a.say ) throw new Error( `play_animation does not speak. Use metahuman({ character: "${ root.name }", say: "${ a.say }" }), then play_animation without say.` );
				rig.turn = null; // a newer call replaces one that is still waiting for its turn
				if ( a.stop ) { vp.cast.forget( root, 'body' ); if ( rig.seq ) rig.seq.dead = true; rig.mixer.stopAllAction(); rig.current = null; rig.base = null; if ( rig.family === 'metahuman' ) relax( personOf( rig.root ) ); return { text: JSON.stringify( { ok: true, stopped: root.name } ) }; }
				const fade = a.fade ?? 0.3, out = { ok: true, character: root.name };
				if ( Array.isArray( a.steps ) && a.steps.length ) {

					const steps = [], notes = [];
					let at = [ root.position.x, root.position.z ];
					for ( const s of a.steps ) {

						const to = Array.isArray( s.move_to ) ? [ + s.move_to[ 0 ] || 0, + s.move_to[ s.move_to.length > 2 ? 2 : 1 ] || 0 ] : null;
						const loop = !! to || s.seconds > 0;
						const c = await clipFor( rig, s.clip, true, loop, ! to && ( a.upper_body ?? ( GESTURE.test( s.clip ) || undefined ) ) ); // the routine owns the character's place: every step plays on the spot
						let seconds = + s.seconds || 0;
						if ( to && Math.hypot( to[ 0 ] - at[ 0 ], to[ 1 ] - at[ 1 ] ) < 0.1 ) notes.push( `${ root.name } is already at [${ to.join( ', ' ) }], so this walk stays on the spot. To show it again put them back first (modify_object position).` );
						if ( to ) { const dist = Math.hypot( to[ 0 ] - at[ 0 ], to[ 1 ] - at[ 1 ] ), speed = c.speed > 0.2 ? c.speed : 1.3; if ( ! seconds ) seconds = dist / speed; else if ( c.speed > 0.2 && Math.abs( dist / seconds - c.speed ) > c.speed * 0.4 ) notes.push( `"${ c.raw.name }" moves at ${ r2( c.speed ) } m/s but this step covers ${ r2( dist ) } m in ${ seconds } s (${ r2( dist / seconds ) } m/s): feet will slide. Leave seconds out to use the clip's own speed.` ); at = to; }
						if ( ! to && ! c.upper && c.travel > 0.5 ) notes.push( `"${ c.raw.name }" has no move_to, so ${ root.name } walks on the spot and does not get anywhere. To cover ground give this step move_to: [x, z] (forward is +Z when not turned).` );
						if ( ! seconds ) seconds = c.clip.duration;
						steps.push( { c, to, seconds: Math.max( 0.1, seconds ), loop: loop && ! ( ! to && ! s.seconds ) } );

					}

					const again = a.loop !== false; const cue = vp.cast.body( rig, { kind: 'steps', steps, repeat: again, fade }, a.after );
					const wait = a.after ? vp.afterLine( a.after ) : null, go = () => runSteps( vp, rig, steps, again, fade, () => vp.cast.done( cue ) );
					if ( wait ) { const turn = rig.turn = {}; wait.then( () => { if ( rig.turn === turn && root.parent ) { rig.turn = null; go(); } } ); out.starts = `when ${ a.after } has finished speaking`; } else go();
					out.routine = steps.map( ( s ) => ( { clip: s.c.raw.name, seconds: r2( s.seconds ), ...( s.to ? { walks_to: s.to } : {} ) } ) );
					out[ again ? 'repeats_every_s' : 'plays_once_seconds' ] = r2( steps.reduce( ( n, s ) => n + s.seconds, 0 ) );
					if ( notes.length ) out.notes = notes;

				} else {

					const wait = a.after ? vp.afterLine( a.after ) : null;
					const loop = a.loop !== false, c = await clipFor( rig, a.clip, a.in_place, loop, a.upper_body );
					const cue = vp.cast.body( rig, { kind: 'clip', c, repeat: loop, upper: c.upper, fade }, a.after );
					const begin = () => {

						if ( rig.seq ) rig.seq.dead = true;
						const action = start( rig, c, { loop, fade } );
						if ( loop ) rig.base = c; else if ( c.upper ) settle( rig, action ); else rig.base = null;
						if ( ! loop ) whenFinished( rig, action, () => vp.cast.done( cue ) );

					};
					if ( wait ) { const turn = rig.turn = {}; wait.then( () => { if ( rig.turn === turn && root.parent ) { rig.turn = null; begin(); } } ); out.starts = `when ${ a.after } has finished speaking`; } else begin();
					if ( a.after && ! wait ) out.after = `${ a.after } is not speaking, so it started now. Start the line first (metahuman say), then this.`;
					Object.assign( out, { playing: c.raw.name, seconds: r2( c.clip.duration ), loop, on_the_spot: c.inPlace } );
					if ( c.upper ) out.upper_body = loop ? 'legs keep standing' : 'legs keep standing; goes back to how they stood when it ends';
					else if ( rig.family === 'metahuman' && loop && /idle|stand/i.test( c.raw.name ) ) out.note = `${ root.name } already stood naturally without a clip, and recorded idles often crouch or look about. If look shows a worse pose, call play_animation with stop: true.`;
					else if ( c.travel > 0.3 ) out.note = c.inPlace ? `This clip travels ${ r2( c.travel ) } m per play (${ r2( c.speed ) } m/s). It is played on the spot; to walk somewhere use steps with move_to.` : `This clip travels ${ r2( c.travel ) } m by itself and the character snaps back when it repeats.`;

				}

				out.clips_on_character = [ ...new Set( [ ...rig.clips.values() ].map( ( x ) => x.name ) ) ];
				const cr = [ ...rig.clips.values() ].map( ( x ) => x.credit ).filter( Boolean );
				if ( cr.length ) out.credit_recorded = [ ...new Set( cr ) ];
				out.next = out.starts ? 'It is queued and will play by itself. Do not replay it to check.' : 'Check with look (it shows one moment; look twice a second apart to see movement).';
				return { text: JSON.stringify( out ) };

			},
		},

		{
			name: 'play_sound',
			icon: 'pi-volume-up',
			label: ( a ) => ( a.stop ? 'Stopping the sound' : `Playing ${ human( a.sound || 'a sound' ) }` ),
			description: 'Play a sound. Instant game sounds by name, no search needed: ' + Object.keys( SFX ).join( ', ' ) + ' (in a script: game.sfx.play("coin")). Or a recorded sound: an id from search_assets (kind "sound"), once or looping for ambience; with `at` it comes from that object and fades with distance. Sounds start after the user\'s first click or key press. Never write AudioContext code. Guide: sfx.',
			parameters: {
				type: 'object',
				properties: {
					sound: { type: 'string', description: 'A built-in name (coin, jump, hit, ...) or an id from search_assets.' },
					pitch: { type: 'number', description: 'Built-in sounds only: 1 is normal, 2 an octave up.' },
					loop: { type: 'boolean', description: 'Repeat (default false).' },
					volume: { type: 'number', description: '0 to 1, default 0.6.' },
					at: { type: 'string', description: 'Optional: name of the object the sound comes from.' },
					stop: { type: 'boolean', description: 'Stop this sound (or every sound when no sound is named).' },
				},
			},
			async run( a ) {

				if ( a.stop ) { let n = 0; for ( const [ id, s ] of sounds ) if ( ! a.sound || id === a.sound ) { try { if ( s.isPlaying ) s.stop(); } catch { /* not started */ } s.removeFromParent(); sounds.delete( id ); n ++; } return { text: JSON.stringify( { ok: true, stopped: n } ) }; }
				if ( ! a.sound && a.id ) a = { ...a, sound: a.id }; // add_asset takes id, and models carry the word over
				if ( ! a.sound ) throw new Error( 'Pass `sound`: a built-in name (' + Object.keys( SFX ).join( ', ' ) + ') or an id from search_assets (kind "sound").' );
				if ( SFX[ a.sound ] ) { // built-in: made on the spot, nothing to fetch

					const game = opts.game?.() || vp.game;
					game.sfx.play( a.sound, { volume: a.volume ?? 1, pitch: a.pitch ?? 1 } );
					return { text: JSON.stringify( { ok: true, sound: a.sound, built_in: true, in_scripts: `game.sfx.play("${ a.sound }")`, note: 'Heard after the user\'s first click or key press. To play it on an event (a jump, a pickup), call game.sfx.play in that script.' } ) };

				}

				if ( ! String( a.sound ).includes( ':' ) && ! /\.\w+$/.test( a.sound ) ) throw new Error( `No built-in sound called "${ a.sound }". Built-in: ${ Object.keys( SFX ).join( ', ' ) }. For other sounds use search_assets (kind "sound") and pass the id.` );
				let r; try { r = await resolve( a.sound ); } catch ( e ) { if ( /daily download allowance/.test( e.message ) ) vp.soundsUsedUp = true; throw e; } // the last check then stops asking for a street sound
				if ( r.kind !== 'sound' ) throw new Error( 'That id is not a sound.' );
				const anchor = a.at ? vp.scene.getObjectByName( a.at ) : null;
				if ( a.at && ! anchor ) throw new Error( `No object named "${ a.at }".` );
				if ( ! listener ) { listener = new THREE.AudioListener(); vp.camera.add( listener ); }
				const buffer = await new THREE.AudioLoader().loadAsync( r.url );
				const old = sounds.get( a.sound ); if ( old ) { try { if ( old.isPlaying ) old.stop(); } catch { /* not started */ } old.removeFromParent(); }
				const s = anchor ? new THREE.PositionalAudio( listener ) : new THREE.Audio( listener );
				s.name = 'sound:' + human( r.name );
				s.setBuffer( buffer ); s.setLoop( !! a.loop ); s.setVolume( Math.max( 0, Math.min( 1, a.volume ?? 0.6 ) ) );
				if ( anchor ) { s.setRefDistance( 4 ); anchor.add( s ); } else vp.camera.add( s );
				sounds.set( a.sound, s ); s.file = { url: r.url, at: a.at || '', volume: Math.max( 0, Math.min( 1, a.volume ?? 0.6 ) ) }; // (the volume itself reads 1 until the browser lets the page make sound)
				const waiting = listener.context.state !== 'running';
				if ( waiting ) { const go = () => { listener.context.resume().then( () => { if ( sounds.get( a.sound ) === s && ! s.isPlaying ) s.play(); } ).catch( () => {} ); }; window.addEventListener( 'pointerdown', go, { once: true } ); window.addEventListener( 'keydown', go, { once: true } ); } else s.play();
				note( r );
				const out = { ok: true, sound: human( r.name ), seconds: r2( buffer.duration ), loop: !! a.loop, source: r.source, licence: r.licence };
				if ( anchor ) out.from = a.at;
				if ( waiting ) out.note = 'It starts at the user\'s first click or key press in the page (browsers do not let a page make sound before that).';
				return { text: JSON.stringify( out ) };

			},
		},

	];
	vp.playSound = ( a ) => made.find( ( t ) => t.name === 'play_sound' ).run( a );
	return made;

}

// What the model is told about these tools in every chat (short: the tool descriptions carry the detail).
/** Somebody looks for a person (or for a walk while nobody is there yet): one call makes the very one the user described. */
export function readyPerson( { kind, query = '', from }, vp ) {

	if ( from || /low.?poly|cartoon|toon\b|anime|blocky|voxel|styli[sz]ed|zombie|robot|monster|alien|knight|skeleton/i.test( `${ vp.request || '' } ${ query }` ) || ( vp.looks || [] ).some( ( l ) => ! /^real_/.test( l ) ) ) return {};
	const who = /\b(person|people|man|men|woman|women|human|character|pedestrian|crowd|runner|jogger|athlete|nurse|doctor|cook|chef|waiter|guard|farmer|mechanic|worker|grandmother|grandfather|businessm[ae]n|businesswom[ae]n|boss|teacher|shopkeeper|bartender)\b/i.test( query ), move = kind === 'motion' && /\b(walk|run|jog|stand|idle|talk|wave)/i.test( query ) && ! vp.scene?.children.some( ( o ) => { let s = false; o.traverse( ( x ) => { if ( x.isSkinnedMesh ) s = true; } ); return s; } );
	return ( kind === 'model' && who ) || move ? { or_make_exactly_who_you_need: 'run_js: const p = game.realPerson( { name: "Runner", sex: "female", age: 28, build: "athletic", clothes: "sport" } ); p.walk( points, { speed: 2.8 } ). A realistic person as described, who walks, runs, stands and talks without any clip. Guide real-person. A library person is for dances, fights and other movements that need a clip.' } : {};

}

export const ASSET_RULE = 'If a clip does not fit a character\'s skeleton, say so and offer what fits; never convert it by hand. ' + 'Ready-made assets: search_assets finds models, characters, motion clips, sounds and textures in the user\'s folders and free online libraries (look at the picture it answers with); add_asset places one; play_animation plays clips on a character; play_sound plays a sound. Use them before building a person, furniture, a car, a tree or an animation by hand, and never write your own loader or AnimationMixer code in run_js. Guides: assets-characters, assets-models, assets-sounds.';
