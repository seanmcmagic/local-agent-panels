// Page test for the asset tools (js/assets.js): search_assets, add_asset, play_animation, play_sound.
// No real assets and no network: the characters, clips and the sound are made in the page, and the server's
// answers are stood in for.   node harness/run.mjs --eval "(await import('/tests/assets.page.js')).testAssets()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// A small skinned figure: hips, spine, two legs. `names` picks the skeleton family, `unit` its file units.
function figure( names, unit = 1 ) {

	const bone = ( n, x, y ) => { const b = new THREE.Bone(); b.name = n; b.position.set( x * unit, y * unit, 0 ); return b; };
	const hips = bone( names[ 0 ], 0, 0.9 ), spine = bone( names[ 1 ], 0, 0.5 ), l = bone( names[ 2 ], 0.1, - 0.45 ), r = bone( names[ 3 ], - 0.1, - 0.45 );
	hips.add( spine, l, r );
	const geo = new THREE.BoxGeometry( 0.4 * unit, 1.8 * unit, 0.25 * unit ); geo.translate( 0, 0.9 * unit, 0 );
	const count = geo.attributes.position.count;
	geo.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( new Array( count * 4 ).fill( 0 ), 4 ) );
	geo.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( Array.from( { length: count * 4 }, ( _, i ) => ( i % 4 === 0 ? 1 : 0 ) ), 4 ) );
	const mesh = new THREE.SkinnedMesh( geo, new THREE.MeshStandardMaterial( { color: 0x8899aa } ) );
	const root = new THREE.Group(); root.name = 'Armature'; root.add( hips, mesh );
	root.updateMatrixWorld( true );
	mesh.bind( new THREE.Skeleton( [ hips, spine, l, r ] ) );
	return { root, hips, names };

}

const q = ( deg ) => new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), deg * Math.PI / 180 ).toArray();
// A clip on those bone names: legs swing; the hips travel `travel` metres along +Z over the clip.
function clip( name, names, seconds, travel, unit = 1 ) {

	const tracks = [
		new THREE.QuaternionKeyframeTrack( names[ 2 ] + '.quaternion', [ 0, seconds / 2, seconds ], [ ...q( 30 ), ...q( - 30 ), ...q( 30 ) ] ),
		new THREE.QuaternionKeyframeTrack( names[ 3 ] + '.quaternion', [ 0, seconds / 2, seconds ], [ ...q( - 30 ), ...q( 30 ), ...q( - 30 ) ] ),
		new THREE.QuaternionKeyframeTrack( names[ 1 ] + '.quaternion', [ 0, seconds ], [ ...q( 0 ), ...q( 0 ) ] ),
		new THREE.QuaternionKeyframeTrack( names[ 0 ] + '.quaternion', [ 0, seconds ], [ ...q( 0 ), ...q( 0 ) ] ),
		new THREE.VectorKeyframeTrack( names[ 0 ] + '.position', [ 0, seconds ], [ 0, 0.9 * unit, 0, 0, 0.9 * unit, travel * unit ] ),
		new THREE.VectorKeyframeTrack( names[ 2 ] + '.scale', [ 0, seconds ], [ 1, 1, 1, 3, 3, 3 ] ), // must be dropped
	];
	return new THREE.AnimationClip( name, seconds, tracks );

}

async function glbUrl( object, animations = [] ) {

	const scene = new THREE.Scene(); scene.add( object );
	const buf = await new GLTFExporter().parseAsync( scene, { binary: true, animations } );
	return URL.createObjectURL( new Blob( [ buf ], { type: 'model/gltf-binary' } ) );

}

function wavUrl( seconds = 0.2 ) {

	const rate = 8000, n = Math.floor( rate * seconds ), b = new DataView( new ArrayBuffer( 44 + n * 2 ) );
	const w = ( o, s ) => { for ( let i = 0; i < s.length; i ++ ) b.setUint8( o + i, s.charCodeAt( i ) ); };
	w( 0, 'RIFF' ); b.setUint32( 4, 36 + n * 2, true ); w( 8, 'WAVEfmt ' ); b.setUint32( 16, 16, true ); b.setUint16( 20, 1, true ); b.setUint16( 22, 1, true );
	b.setUint32( 24, rate, true ); b.setUint32( 28, rate * 2, true ); b.setUint16( 32, 2, true ); b.setUint16( 34, 16, true ); w( 36, 'data' ); b.setUint32( 40, n * 2, true );
	for ( let i = 0; i < n; i ++ ) b.setInt16( 44 + i * 2, Math.sin( i / 5 ) * 8000, true );
	return URL.createObjectURL( new Blob( [ b.buffer ], { type: 'audio/wav' } ) );

}

export async function testAssets() {

	const { gltfLoader, ASSET_RULE } = await import( '/js/assets.js' );
	const { buildSystem } = await import( '/js/agent.js' );
	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp, agent } = window.panel;
	const by = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	const run = async ( n, a ) => JSON.parse( ( await by[ n ].run( a ) ).text );
	const fails = async ( n, a ) => { try { await by[ n ].run( a ); return ''; } catch ( e ) { return e.message; } };
	const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
	const hipsOf = ( name ) => { let h; vp.scene.getObjectByName( name ).traverse( ( o ) => { if ( o.isBone && ! h ) h = o; } ); return h.getWorldPosition( new THREE.Vector3() ); };
	const popIn = vp.effects.popIn; vp.effects.popIn = false; // objects growing in would blur the measurements below
	const tick = ( s ) => { for ( const m of vp.mixers ) m.update( s ); vp.scene.updateMatrixWorld( true ); };

	// 1. The tools exist, the model is told, the guides are there, the loaders open compressed files, Settings has the row.
	for ( const n of [ 'search_assets', 'add_asset', 'play_animation', 'play_sound' ] ) need( !! by[ n ] && agent.byName[ n ] === by[ n ], 'no tool ' + n );
	need( ASSET_RULE.length < 600 && /never write your own loader or AnimationMixer/.test( ASSET_RULE ), 'the asset rule is missing or long' );
	const skills = ( await ( await fetch( '/api/skills' ) ).json() ).skills.map( ( s ) => s.name );
	for ( const g of [ 'assets-characters', 'assets-models', 'assets-sounds' ] ) need( skills.includes( g ), 'no guide ' + g );
	need( /assets-characters/.test( buildSystem( ( await ( await fetch( '/api/skills' ) ).json() ).skills ) ), 'the guides are not in the skills index' );
	need( !! gltfLoader().meshoptDecoder, 'the asset loader cannot open meshopt-compressed files' );
	need( /setMeshoptDecoder\( MeshoptDecoder \)/.test( await ( await fetch( '/js/tools.js' ) ).text() ), 'the add_object model loader cannot open meshopt-compressed files' );
	need( !! document.getElementById( 'assetFolders' ) && /Poly Haven/.test( document.getElementById( 'settings' ).textContent ), 'Settings has no asset folders row or no Poly Haven credit' );

	// 2. Stand-in server: two skeleton families, clips, a sound.
	const MIX = [ 'mixamorigHips', 'mixamorigSpine', 'mixamorigLeftUpLeg', 'mixamorigRightUpLeg' ], MAN = [ 'pelvis', 'spine_01', 'thigh_l', 'thigh_r' ];
	const sam = figure( MIX ), big = figure( MIX, 100 ), mo = figure( MAN );
	const files = {
		'models:Sam.glb': { kind: 'model', family: 'mixamo', url: await glbUrl( sam.root ), name: 'Sam' },
		'models:Big.glb': { kind: 'model', family: 'mixamo', url: await glbUrl( big.root ), name: 'Big' },
		'models:Walking.glb': { kind: 'motion', family: 'mixamo', has_clip: true, url: await glbUrl( figure( MIX ).hips, [ clip( 'Walking', MIX, 2, 3 ) ] ), name: 'Walking' },
		'models:Idle.glb': { kind: 'motion', family: 'mixamo', has_clip: true, url: await glbUrl( figure( MIX ).hips, [ clip( 'Idle', MIX, 2, 0 ) ] ), name: 'Idle' },
		'models:WalkCm.glb': { kind: 'motion', family: 'mixamo', has_clip: true, url: await glbUrl( figure( MIX, 100 ).hips, [ clip( 'WalkCm', MIX, 2, 3, 100 ) ] ), name: 'WalkCm' },
		'cmu:02_01-walk': { kind: 'motion', family: 'mannequin', has_clip: true, url: await glbUrl( mo.root, [ clip( 'walk', MAN, 2, 3 ) ] ), name: 'walk', source: 'CMU mocap', licence: 'CMU terms', credit: 'Motion: CMU Graphics Lab Motion Capture Database.' },
		'models:Liar.glb': { kind: 'motion', family: 'none', has_clip: true, url: await glbUrl( figure( MAN ).hips, [ clip( 'liar', MAN, 2, 3 ) ] ), name: 'Liar' }, // family unknown to the server
		'sfxmint:birds-01': { kind: 'sound', url: wavUrl(), name: 'Morning Birds 01', source: 'SFXMint', licence: 'CC0 (AI-generated sound)' },
	};
	const realFetch = window.fetch; const sent = { search: null, credits: [] };
	window.fetch = async ( url, o ) => {

		const u = String( url );
		if ( u === '/api/assets/resolve' ) { const id = JSON.parse( o.body ).id, f = files[ id ]; return new Response( JSON.stringify( f ? { ok: true, id, ext: '.glb', has_body: true, source: 'models folder', licence: 'your own file', ...f } : { ok: false, error: 'No asset with the id "' + id + '".' } ) ); }
		if ( u === '/api/assets/search' ) { sent.search = JSON.parse( o.body ); return new Response( JSON.stringify( { kind: sent.search.kind, query: sent.search.query, results: [], more: 0, hidden: { count: 5, why: 'made for a different skeleton' } } ) ); }
		if ( u === '/api/assets/credits' ) { sent.credits = JSON.parse( o.body ).lines; return new Response( '{"ok":true}' ); }
		return realFetch( url, o );

	};
	try {

		// 3. A character: one named group, standing on the ground, real size, even from a file in centimetres.
		const a = await run( 'add_asset', { id: 'models:Sam.glb', name: 'Sam', position: [ 2, - 1 ] } );
		const g = vp.scene.getObjectByName( 'Sam' );
		need( a.added === 'Sam' && g?.parent === vp.scene && g.position.x === 2 && g.position.z === - 1 && g.position.y === 0, 'Sam is not one named group at the asked place' );
		need( Math.abs( a.size_m.height_y - 1.8 ) < 0.05 && /Mixamo/.test( a.character.skeleton ), 'Sam: wrong size or skeleton: ' + JSON.stringify( a ) );
		need( Math.abs( new THREE.Box3().setFromObject( g ).min.y ) < 0.01, 'Sam does not stand on the ground' );
		const b = await run( 'add_asset', { id: 'models:Big.glb', name: 'Big', position: [ - 4, 0 ] } );
		need( Math.abs( b.size_m.height_y - 1.8 ) < 0.05, 'a character saved in centimetres comes in the wrong size: ' + b.size_m.height_y );
		need( /already exists/.test( await fails( 'add_asset', { id: 'models:Sam.glb', name: 'Sam' } ) ), 'a second object with the same name is not refused' );
		need( /clip without a body/.test( await fails( 'add_asset', { id: 'models:Walking.glb', name: 'W' } ) ), 'a clip-only file is added as if it were a model' );

		// 4. One body, many clips; a looping walk stays on the spot; clips blend.
		const skinned = () => { let n = 0; vp.scene.getObjectByName( 'Sam' ).traverse( ( o ) => { if ( o.isSkinnedMesh ) n ++; } ); return n; };
		const p1 = await run( 'play_animation', { character: 'Sam', clip: 'models:Walking.glb' } );
		need( p1.on_the_spot === true && Math.abs( /travels ([\d.]+) m/.exec( p1.note || '' )?.[ 1 ] - 3 ) < 0.05, 'the walk\'s own travel is not measured or not taken out: ' + JSON.stringify( p1 ) );
		const h0 = hipsOf( 'Sam' ); tick( 1 ); const h1 = hipsOf( 'Sam' );
		need( Math.hypot( h1.x - h0.x, h1.z - h0.z ) < 0.02, 'a looping walk still travels: ' + ( h1.z - h0.z ).toFixed( 2 ) + ' m in a second' );
		let legScale = 1; vp.scene.getObjectByName( 'Sam' ).traverse( ( o ) => { if ( o.name === MIX[ 2 ] ) legScale = o.scale.x; } );
		need( legScale === 1, 'a clip\'s scale track changed the character\'s limbs' );
		const p2 = await run( 'play_animation', { character: 'Sam', clip: 'models:Idle.glb' } );
		need( skinned() === 1 && p2.clips_on_character.length === 2, 'a second clip did not go onto the same body: ' + JSON.stringify( p2.clips_on_character ) );
		tick( 0.15 );
		const rig = [ ...vp.mixers ].find( ( m ) => m.getRoot() === g );
		const weights = [ 'Walking', 'Idle' ].map( ( n ) => rig._actions.find( ( x ) => x.getClip().name === n )?.getEffectiveWeight() );
		need( weights[ 0 ] > 0.05 && weights[ 0 ] < 0.95 && weights[ 1 ] > 0.05 && weights[ 1 ] < 0.95, 'clips do not blend into each other: weights ' + JSON.stringify( weights ) );
		need( ( await run( 'play_animation', { character: 'Sam', clip: 'walking' } ) ).playing === 'Walking', 'a clip the character already has is not found by name' );
		const p3 = await run( 'play_animation', { character: 'Sam', clip: 'models:Walking.glb', in_place: false } );
		const k0 = hipsOf( 'Sam' ); tick( 0.5 ); const k1 = hipsOf( 'Sam' );
		need( p3.on_the_spot === false && /snaps back/.test( p3.note ) && k1.z - k0.z > 0.3, 'in_place: false does not keep the clip\'s own travel' );
		// a clip saved in centimetres on a character in metres: the hips must not fly off
		await run( 'play_animation', { character: 'Sam', clip: 'models:WalkCm.glb' } ); tick( 0.6 );
		need( Math.abs( hipsOf( 'Sam' ).y - 0.9 ) < 0.1, 'a clip in other units throws the character off the ground: hips at ' + hipsOf( 'Sam' ).y.toFixed( 2 ) );

		// a capture that starts off to one side must not shove the character sideways when clips change
		const off = clip( 'Offset', MIX, 2, 0 ); off.tracks[ 4 ] = new THREE.VectorKeyframeTrack( MIX[ 0 ] + '.position', [ 0, 2 ], [ 0.62, 0.9, - 1.5, 0.62, 0.9, - 1.5 ] );
		files[ 'models:Offset.glb' ] = { kind: 'motion', family: 'mixamo', has_clip: true, url: await glbUrl( figure( MIX ).hips, [ off ] ), name: 'Offset' };
		await run( 'play_animation', { character: 'Sam', clip: 'models:Offset.glb', fade: 0 } ); tick( 0.5 );
		const o1 = hipsOf( 'Sam' );
		need( Math.abs( o1.x - 2 ) < 0.02 && Math.abs( o1.z + 1 ) < 0.02, 'a clip captured off-centre moves the character off its spot: ' + o1.x.toFixed( 2 ) + ', ' + o1.z.toFixed( 2 ) );

		// 5. A clip for another skeleton is refused in plain words and the character is left as it was.
		const before = hipsOf( 'Sam' ).toArray().join();
		const e1 = await fails( 'play_animation', { character: 'Sam', clip: 'cmu:02_01-walk' } );
		need( /different skeleton/.test( e1 ) && /converts a clip to another skeleton/.test( e1 ) && /for: "Sam"/.test( e1 ) && /tell the user/.test( e1 ), 'the refusal does not say why or what to do: ' + e1 );
		const e2 = await fails( 'play_animation', { character: 'Sam', clip: 'models:Liar.glb' } );
		need( /does not fit Sam/.test( e2 ) && /0%/.test( e2 ), 'a clip whose bones are not on the character is played anyway: ' + e2 );
		tick( 0 ); need( hipsOf( 'Sam' ).toArray().join() === before, 'a refused clip still moved the character' );
		await run( 'search_assets', { kind: 'motion', query: 'walk', for: 'Sam' } );
		need( sent.search?.family === 'mixamo', 'the motion search does not ask for clips that fit the character: ' + JSON.stringify( sent.search ) );
		need( /Nothing fits this character/.test( ( await run( 'search_assets', { kind: 'motion', query: 'walk', for: 'Sam' } ) ).tip ), 'no plain tip when every clip is hidden' );

		// 6. A motion-capture clip brings its own body, plays on it, and its credit is collected.
		const m = await run( 'add_asset', { id: 'cmu:02_01-walk', name: 'Mo', position: [ 0, 0 ] } );
		need( /mannequin/.test( m.character.skeleton ) && m.character.clips[ 0 ] === '02 01 walk' || m.character.clips[ 0 ] === 'walk', 'a clip with its own body is not added as a character with that clip: ' + JSON.stringify( m.character ) );
		need( /CMU Graphics Lab/.test( m.credit_recorded || '' ) && sent.credits.some( ( l ) => /CMU Graphics Lab/.test( l ) ), 'the credit was not collected' );

		// 7. A routine: walk to a point at the clip's own speed, facing the way it goes, then stand.
		const r = await run( 'play_animation', { character: 'Mo', steps: [ { clip: 'cmu:02_01-walk', move_to: [ 6, 0 ] }, { clip: 'cmu:02_01-walk', seconds: 1 } ] } );
		need( Math.abs( r.routine[ 0 ].seconds - 4 ) < 0.1, 'walking 6 m with a 1.5 m/s clip should take 4 s, not ' + r.routine[ 0 ].seconds );
		await wait( 700 );
		const moRoot = vp.scene.getObjectByName( 'Mo' );
		need( moRoot.position.x > 0.3 && moRoot.position.x < 3 && Math.abs( moRoot.position.z ) < 0.01, 'the character does not walk towards the point: x=' + moRoot.position.x.toFixed( 2 ) );
		need( Math.abs( moRoot.rotation.y - Math.PI / 2 ) < 0.01, 'the character does not face the way it walks' );
		const slide = await run( 'play_animation', { character: 'Mo', steps: [ { clip: 'cmu:02_01-walk', move_to: [ 30, 0 ], seconds: 2 } ] } );
		need( /feet will slide/.test( ( slide.notes || [] ).join( ' ' ) ), 'no warning when the asked speed does not match the clip' );
		need( ( await run( 'play_animation', { character: 'Mo', stop: true } ) ).stopped === 'Mo', 'stop does not work' );
		need( /no skeleton/.test( await fails( 'play_animation', { character: 'Grid', clip: 'x' } ) ) || /No object named/.test( await fails( 'play_animation', { character: 'Grid', clip: 'x' } ) ), 'a thing that is not a character is not refused' );

		// 8. Sound: loaded, attached, stoppable; the AI-generated licence is passed on.
		const s = await run( 'play_sound', { sound: 'sfxmint:birds-01', loop: true, volume: 0.3, at: 'Mo' } );
		need( s.ok && s.loop === true && s.seconds > 0.1 && /AI-generated/.test( s.licence ) && s.from === 'Mo', 'sound result is wrong: ' + JSON.stringify( s ) );
		need( vp.sounds.size === 1 && [ ...vp.sounds.values() ][ 0 ].parent === moRoot, 'the sound is not attached to the object' );
		need( sent.credits.some( ( l ) => /SFXMint/.test( l ) ), 'the sound source is not in the credits list' );
		need( ( await run( 'play_sound', { stop: true } ) ).stopped === 1 && vp.sounds.size === 0, 'sounds do not stop' );
		need( /use play_sound/.test( await fails( 'add_asset', { id: 'sfxmint:birds-01' } ) ), 'a sound passed to add_asset gets no plain pointer' );

		// 9. What the reruns showed: a search for a character that is not there yet still answers; a clip can be
		// named by its file name; run_js sends loader and mixer work to the tools; a routine outlives a script save.
		const early = await run( 'search_assets', { kind: 'motion', query: 'walk', for: 'Nobody' } );
		need( /not in the scene yet/.test( early.note || '' ) && sent.search.family === '', 'searching for a character that is not added yet fails instead of answering' );
		need( /Do not convert them yourself/.test( ( await run( 'search_assets', { kind: 'motion', query: 'walk', for: 'Sam' } ) ).hidden.what_to_do ), 'hidden clips come with no advice' );
		files[ 'Idle' ] = files[ 'models:Idle.glb' ];
		need( ( await run( 'play_animation', { character: 'Big', clip: 'Idle' } ) ).playing === 'Idle', 'a clip cannot be named by its file name' );
		for ( const code of [ 'const m = new THREE.AnimationMixer( scene );', 'scene.traverse( o => { if ( o.isBone ) o.rotation.x = 1 } )', 'const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");' ] ) need( /Use the tools: search_assets/.test( await fails( 'run_js', { code } ) ), 'run_js still takes hand-written loader or mixer code' );
		need( /printed|ok/.test( JSON.stringify( await run( 'run_js', { code: 'print( 1 + 1 )' } ) ) ), 'ordinary run_js stopped working' );
		await run( 'play_animation', { character: 'Mo', steps: [ { clip: 'cmu:02_01-walk', move_to: [ - 6, 0 ] } ] } );
		vp.resetCallbacks(); const x0 = moRoot.position.x; await wait( 500 );
		need( moRoot.position.x < x0 - 0.2, 'a routine stops when run_js drops its frame callbacks' );

	} finally { window.fetch = realFetch; vp.effects.popIn = popIn; }

	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true };

}
