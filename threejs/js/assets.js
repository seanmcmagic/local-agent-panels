// Asset tools for the model: search_assets, add_asset, play_animation, play_sound (server side: assets.mjs).
// Written from what went wrong when a local model had to do this by hand through run_js: it could not find the
// files, the loader refused compressed files, it loaded one body per clip, clips popped instead of blending, a clip
// that travels was also moved by code, and a clip from another skeleton turned the character upside down.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SFX } from './deck.js';

const r2 = ( v ) => Math.round( v * 100 ) / 100;
const post = ( url, body ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );
const human = ( n ) => String( n || '' ).replace( /^[a-z0-9]+:/i, '' ).replace( /\.\w+$/, '' ).replace( /[_-]+/g, ' ' ).trim();
const WORDS = { mixamo: 'Mixamo skeleton', mannequin: 'Unreal-mannequin skeleton (the motion-capture sets)', biped: 'Biped skeleton', other: 'its own skeleton', none: 'no skeleton' };
const ROOT_BONE = /^(root|pelvis|hips|.*hips|bip0?1)$/i;

/** A glTF loader that also opens meshopt-compressed files (the motion-capture sets are stored that way). */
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

/** The skeleton family of an object in the scene, from its bone names. */
export function familyOf( root ) {

	const names = [];
	root.traverse( ( o ) => { if ( o.isBone ) names.push( o.name ); } );
	if ( ! names.length ) return 'none';
	if ( names.some( ( n ) => /mixamorig/i.test( n ) ) ) return 'mixamo';
	if ( names.includes( 'thigh_l' ) && names.includes( 'spine_01' ) ) return 'mannequin';
	if ( names.some( ( n ) => /^Bip0?1/.test( n ) ) ) return 'biped';
	return 'other';

}

const rigs = new WeakMap(); // character root -> rig

function rigOf( vp, root ) {

	let rig = rigs.get( root );
	if ( rig ) return rig;
	const bones = new Map();
	root.traverse( ( o ) => { if ( o.isBone ) bones.set( o.name, o ); } );
	if ( ! bones.size ) return null;
	const mixer = new THREE.AnimationMixer( root );
	vp.mixers.add( mixer );
	const rest = new Map( [ ...bones ].map( ( [ n, b ] ) => [ n, b.position.clone() ] ) ); // before any clip moves them
	rig = { root, mixer, bones, rest, family: familyOf( root ), clips: new Map(), current: null, seq: null };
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
		for ( let i = 0; i < n; i ++ ) {

			d.set( v[ i * 3 ] - v0[ 0 ], v[ i * 3 + 1 ] - v0[ 1 ], v[ i * 3 + 2 ] - v0[ 2 ] ).multiply( ps ).applyQuaternion( pq );
			if ( i === n - 1 ) far = Math.hypot( d.x, d.z );
			if ( inPlace ) { d.x = 0; d.z = 0; }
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

export function assetTools( vp, opts = {} ) {

	const credits = ( vp.credits ??= new Set() );
	const note = ( r ) => {

		const line = r.credit || ( r.source === 'Poly Haven' ? 'Models, skies and textures from Poly Haven (polyhaven.com), CC0.' : r.source === 'SFXMint' ? 'Sound effects from SFXMint (sfxmint.com), CC0, AI-generated.' : '' );
		if ( ! line || credits.has( line ) ) return line && r.credit ? line : '';
		credits.add( line );
		post( '/api/assets/credits', { lines: [ ...credits ] } ).catch( () => {} );
		return r.credit ? line : '';

	};

	const resolve = async ( id ) => {

		const r = await post( '/api/assets/resolve', { id } );
		if ( ! r.ok ) throw new Error( r.error || 'That asset could not be fetched.' );
		return r;

	};

	// One clip onto a character: from an asset id, or by the name of a clip the character already has.
	async function clipFor( rig, ref, inPlaceArg, loop ) {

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
			if ( r.family !== 'none' && rig.family !== r.family ) throw new Error( `That clip was made for a different skeleton (${ WORDS[ r.family ] || r.family }) than ${ rig.root.name } (${ WORDS[ rig.family ] }). This is final: nothing in this panel, no tool and no run_js code, converts a clip to another skeleton (it twists the character). Do not probe or retarget. Do this instead: search with for: "${ rig.root.name }" for clips that fit; if none fit, finish the scene with ${ rig.root.name } standing, and tell the user in your reply that their clips are for a different skeleton, offering the clip's own body (add_asset with this id adds it as a character) or clips made for ${ rig.root.name }.` );
			const m = await loadMesh( r.url, r.ext );
			if ( ! m.animations.length ) throw new Error( `"${ key }" has no animation in it.` );
			const clip = m.animations.reduce( ( a, b ) => ( b.duration > a.duration ? b : a ) );
			raw = { name: human( r.name || key ), id: r.id || key, clip, credit: note( r ) };
			rig.clips.set( raw.id, raw );

		}

		const probe = fitClip( raw.clip, rig, { inPlace: false } );
		if ( probe.fit < 0.6 ) throw new Error( `That clip does not fit ${ rig.root.name }: only ${ Math.round( probe.fit * 100 ) }% of its bones exist on this character, so it is for a different skeleton. The panel does not convert clips between skeletons. Search again with for: "${ rig.root.name }".` );
		// a clip that travels and loops is played on the spot unless told otherwise: the caller moves the character
		const inPlace = inPlaceArg === true || ( inPlaceArg !== false && loop && probe.travel > 0.3 );
		const cacheKey = ( inPlace ? 'p:' : 'r:' ) + ( raw.id || raw.name );
		raw.fitted ??= {};
		raw.fitted[ cacheKey ] ??= inPlace ? fitClip( raw.clip, rig, { inPlace: true } ).clip : probe.clip;
		return { raw, clip: raw.fitted[ cacheKey ], inPlace, travel: probe.travel, fit: probe.fit, speed: raw.clip.duration > 0 ? probe.travel / raw.clip.duration : 0 };

	}

	function start( rig, c, { loop = true, fade = 0.3 } = {} ) {

		const action = rig.mixer.clipAction( c.clip );
		if ( rig.current === action ) return action;
		action.reset();
		action.setLoop( loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity );
		action.clampWhenFinished = ! loop;
		action.enabled = true;
		if ( rig.current && fade > 0 ) action.crossFadeFrom( rig.current, fade, false ); else { if ( rig.current ) rig.current.stop(); if ( fade > 0 ) action.fadeIn( fade ); }
		action.play();
		rig.current = action; rig.playing = c.raw.name;
		return action;

	}

	// Steps that repeat: play a clip for some seconds, optionally walking to a point (facing the way it goes).
	function runSteps( rig, steps, repeat, fade ) {

		if ( rig.seq ) { rig.seq.dead = true; vp.mixers.delete( rig.seq.driver ); }
		const seq = rig.seq = { i: - 1, t: 0, dead: false, from: null };
		const next = () => {

			seq.i ++;
			if ( seq.i >= steps.length ) { if ( ! repeat ) { seq.dead = true; return; } seq.i = 0; }
			const s = steps[ seq.i ];
			seq.t = 0; seq.from = rig.root.position.clone();
			start( rig, s.c, { loop: s.loop, fade } );
			if ( s.to ) { const dx = s.to[ 0 ] - seq.from.x, dz = s.to[ 1 ] - seq.from.z; if ( Math.hypot( dx, dz ) > 0.05 ) rig.root.rotation.y = Math.atan2( dx, dz ); }

		};
		next();
		// Stepped with the mixers, not as an onFrame callback: saving a script in run_js drops those.
		seq.driver = { getRoot: () => null, update( dt ) {

			if ( seq.dead || ! rig.root.parent ) { vp.mixers.delete( seq.driver ); return; }
			const s = steps[ seq.i ];
			seq.t += dt;
			if ( s.to ) { const k = Math.min( 1, seq.t / s.seconds ); rig.root.position.x = seq.from.x + ( s.to[ 0 ] - seq.from.x ) * k; rig.root.position.z = seq.from.z + ( s.to[ 1 ] - seq.from.z ) * k; }
			if ( seq.t >= s.seconds ) next();

		} };
		vp.mixers.add( seq.driver );

	}

	const sounds = ( vp.sounds ??= new Map() );
	let listener = null;

	return [

		{
			name: 'search_assets',
			icon: 'pi-search',
			label: ( a ) => `Searching ${ a.kind || 'asset' }s${ a.query ? ` for "${ a.query }"` : '' }`,
			description: 'Find ready-made assets: the user\'s own files (models folder and the folders named in Settings) and free online libraries. kind: "model" (props, furniture, characters), "motion" (animation clips), "sound", "hdri" (sky and lighting), "texture". An empty query lists what the user has. Each result has an id for add_asset, play_animation or play_sound, and its licence. For motion, pass `for` with the character\'s name: only clips made for that character\'s skeleton are listed.',
			parameters: {
				type: 'object',
				properties: {
					kind: { type: 'string', enum: [ 'model', 'motion', 'sound', 'hdri', 'texture' ] },
					query: { type: 'string', description: 'One to three plain words, e.g. "walk", "wooden chair", "footsteps grass".' },
					for: { type: 'string', description: 'Motion only: name of the character in the scene the clip is for.' },
					limit: { type: 'number', description: 'How many results, default 12.' },
				},
				required: [ 'kind' ],
			},
			async run( a ) {

				let family = '', who = '';
				let early = '';
				if ( a.kind === 'motion' ) { try { const c = findCharacter( vp, a.for ); family = familyOf( c ); who = c.name; } catch { if ( a.for ) early = `"${ a.for }" is not in the scene yet, so every clip is listed. Add the character first (add_asset), then search with for: "${ a.for }" to see only clips that fit it.`; } }
				const r = await post( '/api/assets/search', { kind: a.kind, query: a.query || '', family, limit: a.limit } );
				if ( r.error ) throw new Error( r.error );
				if ( who ) r.for = `${ who } (${ WORDS[ family ] })`;
				if ( early ) r.note = early;
				if ( r.hidden ) r.hidden.what_to_do = 'Do not convert them yourself in run_js. Use clips that fit, or tell the user those clips are for a different skeleton and offer the clips\' own body instead (add_asset with a clip that has_own_body).';
				if ( ! r.results.length ) r.tip = r.hidden ? 'Nothing fits this character under that word. Try another word (walk, run, idle, wave, sit, jump, dance).' : 'Nothing found. Try one plain word.';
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
					height: { type: 'number', description: 'Optional: scale the model to this height in metres.' },
					on: { type: 'string', description: 'Texture only: name of the object to cover.' },
					repeat: { type: 'number', description: 'Texture only: how many times it repeats across the object, default 1.' },
				},
				required: [ 'id' ],
			},
			async run( a ) {

				const r = await resolve( a.id );
				const out = { ok: true, source: r.source, licence: r.licence };
				if ( r.kind === 'sound' ) throw new Error( 'That is a sound: use play_sound with this id.' );
				if ( r.kind === 'hdri' ) {

					const tex = await new HDRLoader().loadAsync( r.url );
					tex.mapping = THREE.EquirectangularReflectionMapping;
					vp.scene.environment = tex; vp.scene.background = tex;
					out.sky = human( r.name ); out.next = 'The sky now lights the scene. Lower your own lights if it is too bright, then look.';

				} else if ( r.kind === 'texture' ) {

					const target = a.on ? vp.scene.getObjectByName( a.on ) : null;
					if ( ! target ) throw new Error( a.on ? `No object named "${ a.on }".` : 'Say which object the texture goes on: pass `on`.' );
					const load = async ( u, srgb ) => { const t = await new THREE.TextureLoader().loadAsync( u ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar( a.repeat || 1 ); if ( srgb ) t.colorSpace = THREE.SRGBColorSpace; return t; };
					const map = await load( r.url, true ), normalMap = r.normal_url ? await load( r.normal_url ) : null, roughnessMap = r.rough_url ? await load( r.rough_url ) : null;
					let n = 0;
					target.traverse( ( o ) => { if ( o.isMesh && o.material?.isMeshStandardMaterial ) { o.material = o.material.clone(); o.material.map = map; o.material.color.set( 0xffffff ); if ( normalMap ) o.material.normalMap = normalMap; if ( roughnessMap ) o.material.roughnessMap = roughnessMap; o.material.needsUpdate = true; n ++; } } );
					out.textured = a.on; out.meshes = n;

				} else {

					const m = await loadMesh( r.url, r.ext );
					let bodies = 0; m.root.traverse( ( o ) => { if ( o.isMesh ) bodies ++; } );
					if ( ! bodies ) throw new Error( 'That file is a clip without a body. Add a character first, then use play_animation with this id as the clip.' );
					const name = String( a.name || human( r.name ) ).trim();
					if ( vp.scene.getObjectByName( name ) ) throw new Error( `An object named "${ name }" already exists; pass a different name.` );
					const root = new THREE.Group(); root.name = name; root.add( m.root );
					root.userData.source = r.id; if ( r.credit ) root.userData.credit = r.credit;
					root.traverse( ( o ) => { if ( o.isMesh ) { o.castShadow = true; o.receiveShadow = true; } if ( o.isSkinnedMesh ) o.frustumCulled = false; } );
					vp.scene.add( root ); root.updateMatrixWorld( true );
					let box = new THREE.Box3().setFromObject( root ), size = box.getSize( new THREE.Vector3() );
					// files saved in centimetres come in a hundred times too big; a person is never 20 m tall
					const fam = familyOf( root );
					if ( fam !== 'none' && size.y > 20 ) m.root.scale.multiplyScalar( 0.01 );
					if ( a.height > 0 ) { root.updateMatrixWorld( true ); const h = new THREE.Box3().setFromObject( root ).getSize( new THREE.Vector3() ).y; if ( h > 0 ) m.root.scale.multiplyScalar( a.height / h ); }
					root.updateMatrixWorld( true ); box = new THREE.Box3().setFromObject( root );
					const c = box.getCenter( new THREE.Vector3() );
					m.root.position.sub( new THREE.Vector3( c.x, box.min.y, c.z ) ); // origin at the middle of the feet
					if ( Array.isArray( a.position ) ) root.position.set( + a.position[ 0 ] || 0, 0, + a.position[ a.position.length > 2 ? 2 : 1 ] || 0 );
					root.updateMatrixWorld( true ); size = new THREE.Box3().setFromObject( root ).getSize( new THREE.Vector3() );
					vp.added?.( root );
					out.added = name; out.size_m = { width_x: r2( size.x ), height_y: r2( size.y ), depth_z: r2( size.z ) };
					if ( fam !== 'none' ) {

						const rig = rigOf( vp, root );
						for ( const clip of m.animations ) rig.clips.set( r.kind === 'motion' ? r.id : 'own:' + clip.name, { name: r.kind === 'motion' ? human( r.name ) : clip.name, id: r.kind === 'motion' ? r.id : null, clip } );
						out.character = { skeleton: WORDS[ fam ], clips: [ ...rig.clips.values() ].map( ( x ) => x.name ) };
						out.next = `It stands still until you call play_animation (character: "${ name }"). Find clips that fit with search_assets kind "motion", for "${ name }".`;

					} else out.next = 'Place it with game.placeOn or game.beside if needed, then look.';

				}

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
					loop: { type: 'boolean', description: 'Repeat the clip (default true). false plays it once and holds the last pose.' },
					steps: {
						type: 'array',
						description: 'A routine instead of one clip. It repeats.',
						items: { type: 'object', properties: {
							clip: { type: 'string' },
							seconds: { type: 'number', description: 'How long this step lasts. Left out: the time the walk takes, or one play of the clip.' },
							move_to: { type: 'array', items: { type: 'number' }, description: '[x, z]: walk there during this step.' },
						}, required: [ 'clip' ] },
					},
					fade: { type: 'number', description: 'Seconds of blend between clips, default 0.3.' },
					in_place: { type: 'boolean', description: 'Force a clip to stay on the spot (true) or to keep its own travel (false). Default: looping clips stay on the spot.' },
					stop: { type: 'boolean', description: 'Stop the animation.' },
				},
				required: [ 'character' ],
			},
			async run( a ) {

				const root = findCharacter( vp, a.character ), rig = rigOf( vp, root );
				if ( ! rig ) throw new Error( `"${ root.name }" has no skeleton, so it cannot play clips. Use a character (search_assets kind "model" or "motion").` );
				if ( a.stop ) { if ( rig.seq ) rig.seq.dead = true; rig.mixer.stopAllAction(); rig.current = null; return { text: JSON.stringify( { ok: true, stopped: root.name } ) }; }
				const fade = a.fade ?? 0.3, out = { ok: true, character: root.name };
				if ( Array.isArray( a.steps ) && a.steps.length ) {

					const steps = [], notes = [];
					let at = [ root.position.x, root.position.z ];
					for ( const s of a.steps ) {

						const to = Array.isArray( s.move_to ) ? [ + s.move_to[ 0 ] || 0, + s.move_to[ s.move_to.length > 2 ? 2 : 1 ] || 0 ] : null;
						const loop = !! to || s.seconds > 0;
						const c = await clipFor( rig, s.clip, true, loop ); // the routine owns the character's place: every step plays on the spot
						let seconds = + s.seconds || 0;
						if ( to ) { const dist = Math.hypot( to[ 0 ] - at[ 0 ], to[ 1 ] - at[ 1 ] ), speed = c.speed > 0.2 ? c.speed : 1.3; if ( ! seconds ) seconds = dist / speed; else if ( c.speed > 0.2 && Math.abs( dist / seconds - c.speed ) > c.speed * 0.4 ) notes.push( `"${ c.raw.name }" moves at ${ r2( c.speed ) } m/s but this step covers ${ r2( dist ) } m in ${ seconds } s (${ r2( dist / seconds ) } m/s): feet will slide. Leave seconds out to use the clip's own speed.` ); at = to; }
						if ( ! seconds ) seconds = c.clip.duration;
						steps.push( { c, to, seconds: Math.max( 0.1, seconds ), loop: loop && ! ( ! to && ! s.seconds ) } );

					}

					runSteps( rig, steps, true, fade );
					out.routine = steps.map( ( s ) => ( { clip: s.c.raw.name, seconds: r2( s.seconds ), ...( s.to ? { walks_to: s.to } : {} ) } ) );
					out.repeats_every_s = r2( steps.reduce( ( n, s ) => n + s.seconds, 0 ) );
					if ( notes.length ) out.notes = notes;

				} else {

					if ( rig.seq ) rig.seq.dead = true;
					const loop = a.loop !== false, c = await clipFor( rig, a.clip, a.in_place, loop );
					start( rig, c, { loop, fade } );
					Object.assign( out, { playing: c.raw.name, seconds: r2( c.clip.duration ), loop, on_the_spot: c.inPlace } );
					if ( c.travel > 0.3 ) out.note = c.inPlace ? `This clip travels ${ r2( c.travel ) } m per play (${ r2( c.speed ) } m/s). It is played on the spot; to walk somewhere use steps with move_to.` : `This clip travels ${ r2( c.travel ) } m by itself and the character snaps back when it repeats.`;

				}

				out.clips_on_character = [ ...new Set( [ ...rig.clips.values() ].map( ( x ) => x.name ) ) ];
				const cr = [ ...rig.clips.values() ].map( ( x ) => x.credit ).filter( Boolean );
				if ( cr.length ) out.credit_recorded = [ ...new Set( cr ) ];
				out.next = 'Check with look (it shows one moment; look twice a second apart to see movement).';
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
				if ( ! a.sound ) throw new Error( 'Pass `sound`: a built-in name (' + Object.keys( SFX ).join( ', ' ) + ') or an id from search_assets (kind "sound").' );
				if ( SFX[ a.sound ] ) { // built-in: made on the spot, nothing to fetch

					const game = opts.game?.() || vp.game;
					game.sfx.play( a.sound, { volume: a.volume ?? 1, pitch: a.pitch ?? 1 } );
					return { text: JSON.stringify( { ok: true, sound: a.sound, built_in: true, in_scripts: `game.sfx.play("${ a.sound }")`, note: 'Heard after the user\'s first click or key press. To play it on an event (a jump, a pickup), call game.sfx.play in that script.' } ) };

				}

				if ( ! String( a.sound ).includes( ':' ) && ! /\.\w+$/.test( a.sound ) ) throw new Error( `No built-in sound called "${ a.sound }". Built-in: ${ Object.keys( SFX ).join( ', ' ) }. For other sounds use search_assets (kind "sound") and pass the id.` );
				const r = await resolve( a.sound );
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
				sounds.set( a.sound, s );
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

}

// What the model is told about these tools in every chat (short: the tool descriptions carry the detail).
export const ASSET_RULE = 'If a clip does not fit a character\'s skeleton, say so and offer what fits; never convert it by hand. ' + 'Ready-made assets: search_assets finds models, characters, motion clips, sounds, skies and textures in the user\'s folders and in free online libraries; add_asset places one; play_animation plays clips on a character; play_sound plays a sound. Use them before building a person or an animation by hand, and never write your own loader or AnimationMixer code in run_js. Guides: assets-characters, assets-models, assets-sounds.';
