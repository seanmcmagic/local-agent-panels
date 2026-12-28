// The agent's tools: one registry table of { name, icon, description, parameters, run }.
// The design follows the three.js tools in comfyui-mcp (panel_three_exec / panel_three_look):
// the same scene-summary shape, `print()` inside code, and a picture back from `look`.
// run(args) returns { text, image? }: `text` goes to the model as the tool result,
// `image` (a data URL) is attached as a picture when the model can see images.

import { REAL_LIGHT } from './looks.js';
import { RECIPES, recipeProgram, recipeList, printCheck, openingsFromAbove, printerSize, toSTL } from './cad.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildStandaloneHTML, exportedCast, creditsOf } from './export.js';
import { findHero, modeFraming, startsAway, VIEWMODEL } from './framing-check.js';
import { findFlicker, fixFlicker } from './flicker-check.js';
import { findPlacement, fixPlacement, placementHelpers, looseParts, looseLine, boxOf } from './placement.js';
import { parsePlan, untick } from './plan.js';
import { makeKit } from './kit.js';
import { makeSculpt } from './sculpt.js';
import { matureState } from './mature.js';
import { makeDeck } from './deck.js';
import { makeVfx, vfxHint } from './vfx.js';
import { madeOnce, makeStarter, attachStarter, makeAfter } from './starter.js';
import { zzfx, ZZFX } from '../vendor/zzfx/ZzFX.js';
import { withHints } from './error-hints.js';
import { checkLayout, drawLayout, zoneApi } from './layout.js';
import { findScale, fixScale, sizeOf } from './scale-check.js';
// The size sheet (shared/agent-core/sizes.json): what the scale check measures against and game.size() answers from.
export const SIZES = await fetch( '/shared/agent-core/sizes.json' ).then( ( r ) => ( r.ok ? r.json() : null ) ).catch( () => null );
import { MODES, modeFromNote } from './modes.js';
const MODE_GUIDES = Object.fromEntries( MODES.map( ( m ) => [ m.id, m.guide ] ) );
import { makePad, makeInput } from './gamepad.js';
import { controlsCheck } from './controls-check.js';
import { attachAddonApi, rewriteImports } from './addons.js';
import { createPhysics } from './physics.js';
import { drawnFrames } from './frames.js';
import { namedPlace } from './place.js';

// Add-ons, fonts and Rapier for game scripts (js/addons.js): from the page's import map, all local, no network.
const addonDeps = ( vp ) => ( { THREE, renderer: vp.renderer, state: vp.game, createPhysics,
	importAddon: ( p ) => import( 'three/addons/' + p ), importRapier: () => import( 'rapier' ),
	fontJSON: ( f ) => fetch( 'vendor/three/fonts/' + f + '.typeface.json' ).then( ( r ) => r.json() ) } );

/** Third-person games: is the hero framed? Null when the scene has no player object. Plain words for the model. */
/** What a playtest says about the camera. One short miss passes, and then nothing may ask for a fix (a model kept tuning a camera that had passed). */
export function cameraVerdict( checks, guide = 'third-person-camera' ) {

	if ( ! checks ) return undefined;
	const failed = checks.filter( ( x ) => ! x ).length, ok = failed / checks.length <= 0.2;
	return { ok, failed_moves: failed, of: checks.length, ...( ! failed ? {} : ok ? { note: 'Passed. One short miss while the camera turns is normal: leave the camera as it is and go on.' }
		: { fix: 'The hero was badly framed after some moves (see camera_problems). Fix the camera script: read the ' + guide + ' guide.' } ) };

}

/** The game's mode: set in the panel, said in the note, or seen. A camera at the eyes of a player without a body is first person, whatever the note forgot. */
export function playMode( vp ) {

	const set = vp.game.mode; if ( set && set !== 'auto' ) return set;
	const said = modeFromNote( vp.progress ), hero = said ? null : findHero( vp.scene ); if ( said || ! hero ) return said || 'third-person';
	let body = false; hero.traverseVisible( ( o ) => { if ( o.isMesh && ! o.userData.viewmodel && ! VIEWMODEL.test( o.name ) ) body = true; } );
	const a = hero.getWorldPosition( new THREE.Vector3() ), b = vp.camera.getWorldPosition( new THREE.Vector3() );
	return ! body && Math.hypot( a.x - b.x, a.z - b.z ) < 0.5 && b.y - a.y > - 0.5 && b.y - a.y < 2.5 ? 'first-person' : 'third-person';

}

/** A few lines saved under the name of a long script would throw that script away (two lines about the view once deleted a whole camera). '' when it is fine. */
export function losesScript( name, old, code ) {

	const bare = ( s ) => String( s || '' ).replace( /\/\*[\s\S]*?\*\/|\/\/.*$/gm, '' ).replace( /\s+/g, ' ' ).trim(), a = bare( old ), b = bare( code ); if ( a.length < 900 || ! b || b.length > a.length * 0.2 ) return '';
	const doing = [ ...new Set( a.match( /\bonFrame\s*\(|\bgame\s*\.\s*(?:actions|moveVector|onPlay|look|people|shell|traffic|rides|ocean)\s*\(/g ) || [] ) ].map( ( s ) => s.replace( /\s/g, '' ) ), gone = doing.filter( ( s ) => ! b.replace( /\s/g, '' ).includes( s ) ); if ( ! gone.length || gone.length < doing.length ) return '';
	return `Nothing was changed. The script "${ name }" is ${ String( old ).split( '\n' ).length } lines long (${ gone.map( ( s ) => s + ')' ).join( ', ' ) }), and this code would replace all of it, not add to it. For a one-time change run the code without "script". For something that belongs to the script, save it under a new name, or change the text of game.source( "${ name }" ) and save the whole of it. To get rid of the script on purpose, save "// removed" under its name first.`;

}

/** A script that failed is not kept: it would run again before every later one and fail those too (one wrong game.people call once made twenty good ones fail). The version before it runs again. */
async function takeBack( vp, name, was, draft = null ) {

	name = String( name ); if ( was === undefined ) vp.game.scripts.delete( name ); else vp.game.scripts.set( name, was ); if ( draft ) ( vp.game.drafts ??= new Map() ).set( name, draft );
	vp.resetCallbacks(); for ( const [ n, c ] of [ ...vp.game.scripts ] ) try { await runCode( vp, c, undefined, n ); } catch { /* said when it is saved */ }

}

/** What a ride did, in words. The last speed alone said 0 km/h after a car had driven 17 m into a parked one, and a model then looked for a fault for 30 steps. */
export function tripSaid( r, keys ) {

	const t = r?.trip; if ( ! t || ! keys ) return ''; const HIT = { wall: 'a wall', thing: 'a tree, a post or something else that stands there', person: 'a person', ride: 'a parked vehicle', car: 'a car in traffic' };
	return ` It drove ${ Math.round( t.far ) } m, top speed ${ Math.round( t.top * 3.6 ) } km/h.${ t.hit ? ` On the way it ran into ${ HIT[ t.hit ] || 'something' }${ Math.abs( r.v ) < 1 ? ' and stands there now' : '' }.${ t.far > 4 ? ' The ride works; that is only where straight ahead leads. Steer (a, d) or hold the keys for less time.' : '' }` : '' }`;

}

/** The playtest move { ride: "car" }: the player stands beside the nearest one; the caller then presses E like anybody else. */
async function stepUpTo( vp, kind ) {

	const g = vp.gameApi, all = g?.riding?.all || [], hero = findHero( vp.scene ), word = String( kind ).toLowerCase(); if ( ! hero ) throw new Error( 'ride: there is no object named "player".' ); if ( g?.riding?.now ) g.riding.leave();
	const p = hero.getWorldPosition( new THREE.Vector3() ), far = ( r ) => Math.hypot( r.x - p.x, r.z - p.z ), r = all.filter( ( e ) => word.includes( e.kind ) || e.kind.includes( word ) ).sort( ( a, b ) => far( a ) - far( b ) )[ 0 ];
	if ( ! r ) throw new Error( `ride: there is no "${ kind }" to take. ${ all.length ? 'There are: ' + [ ...new Set( all.map( ( e ) => e.kind ) ) ].join( ', ' ) + '.' : 'Park a car (add_asset), then call game.traffic or game.rides in a script.' }` );
	const out = r.w / 2 + 0.7, spot = [ 1, - 1 ].map( ( s ) => [ r.x + s * Math.cos( r.a ) * out, r.z - s * Math.sin( r.a ) * out ] ).find( ( s ) => { const n = g.riding.near( s[ 0 ], s[ 1 ] ); return n && ( n.ride === r || n.kind === r.kind ); } ) || [ r.x + Math.cos( r.a ) * out, r.z - Math.sin( r.a ) * out ];
	hero.position.x += spot[ 0 ] - p.x; hero.position.z += spot[ 1 ] - p.z; g.jumped = true; await new Promise( ( f ) => setTimeout( f, 400 ) );

}

function cameraCheck( vp ) {

	if ( vp.gameApi?.riding?.now ) return null; // the driver sits inside: the ride has a camera of its own

	const hero = findHero( vp.scene );
	const mode = playMode( vp );
	if ( ! hero && mode !== 'first-person' ) return null;
	if ( mode === 'scene' ) return null;
	const r = modeFraming( THREE, vp.scene, vp.camera, hero, mode, document );
	const guide = MODE_GUIDES[ r.mode ] || 'third-person-camera';
	if ( r.ok ) return { ok: true, mode: r.mode, ...( r.height_frac != null ? { hero_height: r.height_frac, hero_center: r.center } : {} ) };
	return { ok: false, mode: r.mode, problems: r.problems, fix: `Fix the camera script before anything else: read the ${ guide } guide (skill "${ guide }").` };

}

/** The playtest move { meet: "Anna" }: the player stands before somebody and looks at them; after() says in words what they did. */
async function walkUpTo( vp, name, turn ) {

	const who = vp.scene.getObjectByName( name ), hero = findHero( vp.scene ), p = vp.people?.all.find( ( x ) => x.root === who );
	if ( ! who ) throw new Error( `meet: there is nobody named "${ name }".${ vp.people?.all.length ? ' There are ' + vp.people.all.map( ( x ) => x.name ).join( ', ' ) + '.' : '' }` );
	if ( ! hero ) throw new Error( 'meet: there is no object named "player".' );
	const w = who.getWorldPosition( new THREE.Vector3() ), h = hero.getWorldPosition( new THREE.Vector3() ), f = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( who.getWorldQuaternion( new THREE.Quaternion() ) ), face = Math.atan2( f.x, f.z );
	const ground = vp.people?.ground, floor = ( x, z, y ) => ground ? ground.floor( x, z, y ) : y, own = h.y - ( floor( h.x, h.z, h.y ) ?? h.y );
	const spots = [ 0, 0.7, - 0.7, 1.5, - 1.5, 2.3, - 2.3, Math.PI ].map( ( a ) => { const x = w.x + Math.sin( face + a ) * 2.2, z = w.z + Math.cos( face + a ) * 2.2; return [ x, floor( x, z, w.y ), z ]; } );
	const to = spots.find( ( s ) => s[ 1 ] !== null && Math.abs( s[ 1 ] - w.y ) < 0.6 && ( ! ground || ground.sees( [ s[ 0 ], s[ 1 ] + 1.5, s[ 2 ] ], [ w.x, w.y + 1.5, w.z ] ) ) );
	if ( ! to ) return { after: () => `There is no free place to stand in front of ${ name }: something is in the way or there is no ground.` };
	const before = { noticed: 0, greeted: 0, said: 0, ...p?.did }; // counted before the player arrives: a greeting can come at once
	const at = new THREE.Vector3( to[ 0 ], to[ 1 ] + own, to[ 2 ] ); hero.position.copy( hero.parent ? hero.parent.worldToLocal( at ) : at );
	const frames = ( n ) => new Promise( ( r ) => { const go = () => n -- > 0 ? requestAnimationFrame( go ) : r(); go(); } ), wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
	const yaw = () => { const d = vp.camera.getWorldDirection( new THREE.Vector3() ); return Math.atan2( d.x, d.z ); }, off = () => { const c = vp.camera.getWorldPosition( new THREE.Vector3() ), n = who.getWorldPosition( new THREE.Vector3() ); return wrap( Math.atan2( n.x - c.x, n.z - c.z ) - yaw() ); };
	await frames( 4 ); const y0 = yaw(); turn( 60 ); await frames( 4 ); let k = wrap( yaw() - y0 ) / 60; // how far this game's mouse look turns
	if ( Math.abs( k ) > 1e-4 ) for ( let i = 0; i < 3 && Math.abs( off() ) > 0.05; i ++ ) { turn( Math.round( off() / k ) ); await frames( 4 ); }
	return { after() {

		if ( ! p ) return `${ name } does not react: they are not in game.people.`; const did = p.did || {}, d = who.getWorldPosition( new THREE.Vector3() ).distanceTo( hero.getWorldPosition( new THREE.Vector3() ).setY( who.position.y ) );
		const saw = did.noticed > before.noticed || p.looking > 0, hello = did.greeted > before.greeted, said = did.said > before.said;
		return `${ name } ${ hello ? 'greeted the player' + ( said ? ' and spoke' : '' ) : saw ? before.greeted ? 'looked at the player (they had met already)' : 'looked at the player' : 'did not look at the player' }, ${ r3( d ).toFixed( 1 ) } m away.`;

	} };

}

const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
const DEG = Math.PI / 180;
const r3 = ( v ) => Math.round( v * 1000 ) / 1000;
const vec = ( v ) => v.toArray().map( r3 );

const vec3 = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const SHAPES = [ 'box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'group' ];
const human = ( n ) => String( n || '' ).replace( /[_-]+/g, ' ' ).trim();
const LIGHTS = [ 'point_light', 'spot_light', 'directional_light', 'ambient_light', 'hemisphere_light' ];

const MATERIAL_PROPS = {
	color: { type: 'string', description: 'CSS colour: "#c0392b", "red", "rgb(200,40,40)".' },
	roughness: { type: 'number', description: '0 = mirror-smooth, 1 = matte (default 0.6).' },
	metalness: { type: 'number', description: '0 = plastic/wood/stone, 1 = metal (default 0).' },
	emissive: { type: 'string', description: 'Glow colour, e.g. "#ffcc66" for a lamp shade.' },
	emissive_intensity: { type: 'number' },
	opacity: { type: 'number', description: '1 = solid; below 1 turns on transparency (glass ~0.3).' },
};

// ------------------------------------------------------------------ helpers

function isHelper( o ) {

	for ( let p = o; p; p = p.parent ) if ( p.userData?.helper || p.userData?.lightTarget ) return true;
	return false;

}

function findByName( vp, name ) {

	let hit = null;
	vp.scene.traverse( ( o ) => {

		if ( ! hit && o.name === name && ! isHelper( o ) && o !== vp.scene ) hit = o;

	} );
	return hit;

}

function requireObject( vp, name ) {

	const o = findByName( vp, name );
	if ( ! o ) {

		const names = [];
		vp.scene.traverse( ( c ) => { if ( c !== vp.scene && c.name && ! isHelper( c ) ) names.push( c.name ); } );
		throw new Error( `No object named "${ name }". Existing names: ${ names.slice( 0, 60 ).join( ', ' ) || '(none: the scene is empty)' }` );

	}

	return o;

}

function sizeArray( size, n, defaults ) {

	const a = Array.isArray( size ) ? size : ( size == null ? [] : [ size ] );
	return defaults.map( ( d, i ) => ( Number.isFinite( +a[ i ] ) && i < n ? +a[ i ] : d ) );

}

function makeGeometry( type, size ) {

	switch ( type ) {

		case 'box': { const [ w, h, d ] = sizeArray( size, 3, [ 1, 1, 1 ] ); return new THREE.BoxGeometry( w, h, d ); }
		case 'sphere': { const [ r ] = sizeArray( size, 1, [ 0.5 ] ); return new THREE.SphereGeometry( r, 48, 24 ); }
		case 'cylinder': { const [ r, h, r2 ] = sizeArray( size, 3, [ 0.5, 1, NaN ] ); return new THREE.CylinderGeometry( r, Number.isFinite( r2 ) ? r2 : r, h, 40 ); }
		case 'cone': { const [ r, h ] = sizeArray( size, 2, [ 0.5, 1 ] ); return new THREE.ConeGeometry( r, h, 40 ); }
		case 'plane': { const [ w, d ] = sizeArray( size, 2, [ 10, 10 ] ); const g = new THREE.PlaneGeometry( w, d ); g.rotateX( - Math.PI / 2 ); return g; }
		case 'torus': { const [ r, t ] = sizeArray( size, 2, [ 0.5, 0.15 ] ); return new THREE.TorusGeometry( r, t, 24, 64 ); }
		case 'capsule': { const [ r, l ] = sizeArray( size, 2, [ 0.3, 1 ] ); return new THREE.CapsuleGeometry( r, l, 8, 24 ); }
		default: throw new Error( `Unknown shape "${ type }". Shapes: ${ SHAPES.join( ', ' ) }; lights: ${ LIGHTS.join( ', ' ) }.` );

	}

}

function applyMaterial( mesh, a ) {

	if ( ! mesh.isMesh ) return;
	let m = mesh.material;
	if ( ! m || ! m.isMeshStandardMaterial ) {

		m = new THREE.MeshStandardMaterial( { color: 0xb8b8bc, roughness: 0.6 } );
		mesh.material = m;

	}

	if ( a.color != null ) m.color.set( a.color );
	if ( a.roughness != null ) m.roughness = +a.roughness;
	if ( a.metalness != null ) m.metalness = +a.metalness;
	if ( a.emissive != null ) m.emissive.set( a.emissive );
	if ( a.emissive_intensity != null ) m.emissiveIntensity = +a.emissive_intensity;
	if ( a.opacity != null ) { m.opacity = +a.opacity; m.transparent = m.opacity < 1; }
	m.needsUpdate = true;

}

function makeLight( type, a ) {

	const color = a.color ?? '#ffffff';
	let l;
	switch ( type ) {

		case 'point_light': l = new THREE.PointLight( color, a.intensity ?? 20, a.distance ?? 0 ); break;
		case 'spot_light': l = new THREE.SpotLight( color, a.intensity ?? 40, a.distance ?? 0, ( a.angle ?? 35 ) * DEG, 0.3 ); break;
		case 'directional_light': l = new THREE.DirectionalLight( color, a.intensity ?? 2.5 ); break;
		case 'ambient_light': l = new THREE.AmbientLight( color, a.intensity ?? 0.4 ); break;
		case 'hemisphere_light': l = new THREE.HemisphereLight( color, a.ground_color ?? '#444444', a.intensity ?? 1 ); break;

	}

	if ( l.shadow && type !== 'point_light' ) {

		l.castShadow = true;
		l.shadow.mapSize.set( 2048, 2048 );
		l.shadow.bias = - 0.0004; l.shadow.normalBias = 0.02; // no shadow acne (js/flicker-check.js uses the same numbers)
		if ( l.isDirectionalLight ) Object.assign( l.shadow.camera, { left: - 12, right: 12, top: 12, bottom: - 12, far: 60 } );

	}

	return l;

}

function applyTransform( o, a ) {

	// one number that is missing makes the whole picture black (NaN reaches the light and the sound), so every list is checked first
	const three = ( v, what ) => { const l = ( Array.isArray( v ) ? v : [ v ] ).map( Number ); if ( l.length !== 3 || ! l.every( Number.isFinite ) ) throw new Error( `${ what } is three numbers, got ${ JSON.stringify( v ) }.` ); return l; };
	const place = a.position && three( a.position.length === 2 ? [ a.position[ 0 ], o.position.y, a.position[ 1 ] ] : a.position, 'position: [ x, y, z ], or [ x, z ] to keep the height,' ), turned = a.rotation != null && three( typeof a.rotation === 'number' ? [ 0, a.rotation, 0 ] : a.rotation, 'rotation: [ x, y, z ] in degrees' );
	if ( a.scale != null ) three( Array.isArray( a.scale ) ? a.scale : [ a.scale, a.scale, a.scale ], 'scale: one number, or [ x, y, z ],' );
	if ( place ) o.position.fromArray( place );
	if ( turned ) o.rotation.set( ...turned.map( ( d ) => d * DEG ) );
	if ( a.scale != null ) {

		const s = Array.isArray( a.scale ) ? a.scale.map( Number ) : [ + a.scale, + a.scale, + a.scale ];
		o.scale.fromArray( s );

	}

	if ( a.target && ( o.isDirectionalLight || o.isSpotLight ) ) {

		o.target.position.fromArray( a.target.map( Number ) );
		o.target.updateMatrixWorld();

	}

}

/** Move o vertically so its lowest point rests on y = 0 (or on top of `onTop`). */
function dropTo( o, floorY = 0 ) {

	o.updateWorldMatrix( true, true );
	const box = boxOf( THREE, o );
	if ( ! box ) return;
	o.position.y += floorY - box.min.y;

}

function worldBox( o ) {

	const b = boxOf( THREE, o );
	return ! b ? null : { min: vec( b.min ), max: vec( b.max ) };

}

function describe( o, vp ) {

	const d = { name: o.name || '(unnamed)', type: o.type };
	if ( o.userData.shape ) d.shape = o.userData.shape;
	if ( o.userData.source ) d.source = o.userData.source;
	d.position = vec( o.position );
	if ( o.rotation.x || o.rotation.y || o.rotation.z ) d.rotation_deg = [ o.rotation.x, o.rotation.y, o.rotation.z ].map( ( r ) => Math.round( r / DEG * 10 ) / 10 );
	if ( o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1 ) d.scale = vec( o.scale );
	if ( o.parent && o.parent !== vp.scene ) d.parent = o.parent.name || o.parent.uuid;
	if ( o.isMesh ) {

		const b = worldBox( o );
		if ( b ) d.world_box = b;
		const m = o.material;
		if ( m?.color ) d.color = '#' + m.color.getHexString();
		if ( m?.metalness ) d.metalness = r3( m.metalness );
		if ( m?.opacity != null && m.opacity < 1 ) d.opacity = r3( m.opacity );

	} else if ( o.isLight ) {

		d.color = '#' + o.color.getHexString();
		d.intensity = r3( o.intensity );

	} else if ( o.children.length ) {

		const b = worldBox( o );
		if ( b ) d.world_box = b;

	}

	if ( ! o.visible ) d.visible = false;
	return d;

}

export function sceneSummary( vp, limit = 200 ) {

	vp.finishPops?.();
	const objects = [];
	let total = 0;
	vp.scene.traverse( ( o ) => {

		if ( o === vp.scene || isHelper( o ) ) return;
		// Inside a loaded model, list only the root: its meshes are parts, not scene objects.
		for ( let p = o.parent; p && p !== vp.scene; p = p.parent ) if ( p.userData.source ) return;
		total ++;
		if ( objects.length < limit ) objects.push( describe( o, vp ) );

	} );
	return { count: total, listed: objects.length, units: 'metres, Y up, rotation in degrees', objects };

}

function cameraPose( vp ) {

	return { position: vec( vp.camera.position ), target: vec( vp.controls.target ), fov: vp.camera.fov };

}

// ------------------------------------------------------------------- tools

/**
 * The extra views of a look, for one picture (vp.captureViews): the main view on top and a row of three small ones
 * under it. A big scene gets a view from above and one from the other side; objects the checks flagged get a close-up.
 * Returns null when the main view alone is enough (a small scene with nothing flagged).
 */
export function lookTiles( vp, flagged = [], { width = 896, height = 560, bigSpan = 40, bigCount = 60 } = {} ) {

	const T = vp.THREE, roots = vp.contentRoots().filter( ( o ) => ! o.isLight && ! o.isCamera );
	const solid = roots.filter( ( o ) => o.userData.shape !== 'plane' );
	// What the extra views frame: everything but a sea or ground far bigger than what stands on it
	let boxes = ( solid.length ? solid : roots ).map( ( o ) => new T.Box3().setFromObject( o ) ).filter( ( b ) => ! b.isEmpty() && b.getSize( new T.Vector3() ).length() < 2000 );
	const union = ( l ) => l.reduce( ( u, b ) => u.union( b ), new T.Box3() ), spanOf = ( b ) => { const s = b.getSize( new T.Vector3() ); return Math.max( s.x, s.z ); };
	for ( let i = 0; i < 2 && boxes.length > 3; i ++ ) {

		const biggest = boxes.reduce( ( a, b ) => ( spanOf( b ) > spanOf( a ) ? b : a ) ), rest = boxes.filter( ( b ) => b !== biggest );
		if ( spanOf( union( rest ) ) < spanOf( union( boxes ) ) * 0.5 ) boxes = rest; else break;

	}
	const box = union( boxes );
	if ( box.isEmpty() ) return null;
	const size = box.getSize( new T.Vector3() ), c = box.getCenter( new T.Vector3() ), span = Math.max( size.x, size.z );
	let count = 0; for ( const o of roots ) o.traverse( ( m ) => { if ( m.isMesh ) count ++; } );
	const big = span > bigSpan || count > bigCount, small = [];
	const k = 1 / ( 2 * Math.tan( T.MathUtils.degToRad( vp.camera.fov ) / 2 ) );
	if ( big ) {

		small.push( { label: 'from above', position: [ c.x, box.max.y + Math.max( size.x / 1.6, size.z ) * k * 1.15, c.z + 0.01 ], target: [ c.x, c.y, c.z ] } );
		const d = vp.camera.position.clone().sub( vp.controls.target ).setY( 0 ); if ( d.lengthSq() < 1e-6 ) d.set( 1, 0, 1 ); // the other side: opposite the main camera
		d.normalize().multiplyScalar( - Math.max( span, size.y ) * k * 1.5 );
		small.push( { label: 'other side', position: [ c.x + d.x, c.y + d.length() * 0.45, c.z + d.z ], target: [ c.x, c.y, c.z ] } );

	}
	const dir = vp.camera.position.clone().sub( vp.controls.target ).setY( 0 ); if ( dir.lengthSq() < 1e-6 ) dir.set( 1, 0, 1 ); dir.normalize();
	for ( const name of [ ...new Set( flagged ) ] ) {

		if ( small.length >= 3 ) break;
		const o = vp.scene.getObjectByName( name ); if ( ! o ) continue;
		const b = new T.Box3().setFromObject( o ); if ( b.isEmpty() ) continue;
		const s = b.getSize( new T.Vector3() ), oc = b.getCenter( new T.Vector3() ), dist = Math.max( s.length() * k * 1.8, 2 );
		small.push( { label: 'close-up: ' + name, position: [ oc.x + dir.x * dist, oc.y + dist * 0.45, oc.z + dir.z * dist ], target: oc.toArray() } );

	}
	if ( ! small.length ) return null;
	const w = Math.floor( width / 3 ), h = Math.round( w * height / width );
	const tiles = [ { x: 0, y: 0, w: width, h: height, label: 'main view' }, ...small.map( ( s, i ) => ( { ...s, x: i * w, y: height, w, h } ) ) ];
	return { tiles, width, height: height + h, views: tiles.map( ( t ) => t.label ), big };

}

const LOOK_OBJECTS = 40;

/** Lines of the progress note that say a finding is meant: "Intended: Boat_3, it is sinking". */
/**
 * The scripted checks (flicker and placement) as one list of open findings, each with a stable key.
 * `fresh` holds the ones not seen at an earlier check of this viewport.
 */
export function sceneChecks( vp, { remember = true } = {} ) {

	vp.finishPops?.(); // objects still growing in would be measured at a fraction of their size
	const flicker = findFlicker( vp.THREE, { roots: vp.contentRoots(), cameras: [ vp.camera ], renderer: vp.renderer } );
	const placement = findPlacement( vp.THREE, { roots: vp.contentRoots(), intended: intendedLines( vp.progress ) } );
	const scale = findScale( vp.THREE, { roots: vp.contentRoots(), sizes: SIZES, intended: intendedLines( vp.progress ) } );
	const all = [ ...scale.findings.map( ( f ) => ( { key: `${ f.kind }:${ f.objects[ 0 ] }`, line: `${ f.problem }: ${ f.fix }` } ) ), ...placement.findings.map( ( f ) => ( { key: `${ f.kind }:${ f.objects[ 0 ] }`, line: `${ f.problem }: ${ f.fix }` } ) ),
		...flicker.findings.map( ( f, i ) => ( { key: `${ f.kind }:${ f.objects.join( '+' ) }`, line: 'flicker: ' + flicker.lines[ i ] } ) ) ];
	noteKinds( vp, [ ...scale.findings, ...placement.findings, ...flicker.findings ] );
	const seen = vp.checkSeen ??= new Set();
	const fresh = all.filter( ( f ) => ! seen.has( f.key ) );
	if ( remember ) { for ( const k of [ ...seen ] ) if ( ! all.some( ( f ) => f.key === k ) ) seen.delete( k ); for ( const f of all ) seen.add( f.key ); }
	return { all, fresh };

}

/** How many findings of each kind the checks have made in this run, at most at one time (reset when a turn starts): what "repeated findings" counts. */
function noteKinds( vp, findings ) {

	const now = {}; for ( const f of findings ) now[ f.kind ] = ( now[ f.kind ] || 0 ) + 1;
	const k = vp.findingKinds ??= {}; for ( const [ kind, n ] of Object.entries( now ) ) k[ kind ] = Math.max( k[ kind ] || 0, n );

}

export const intendedLines = ( note ) => String( note || '' ).split( /\r?\n/ ).filter( ( l ) => /^\s*(?:[-*]\s*)?intended\b/i.test( l ) ).join( '\n' );

/** Run JavaScript with the same scope run_js gives the model. */
/** The user has models sorted by look and none was chosen: said with the layout, and once when houses or cars are about to be made of boxes. */
function modelsFirst( vp, code = null ) {

	if ( ! vp.hasLooks ) return realModels( vp, code );
	if ( vp.looks?.length || vp.testing || ( code !== null && ( vp.looksAsked || ! /\bgame\s*\.\s*kit\b|\b(k|kit)\s*\.\s*(house|tree|lampPost|bench|fence)\s*\(/.test( code ) ) ) ) return {};
	if ( code !== null ) vp.looksAsked = true;
	return { models_first: 'The user has thousands of finished models sorted by look (houses, cars, trees, lamps, furniture, people). Call asset_looks() and choose a look that fits the request before you build such things from game.kit or shapes; they look far better.' };

}

/** No library of their own, but a realistic build: the free online libraries have houses, lamps, trees, cars and people. Said with the layout, and at most twice when such things are made of plain shapes without having looked. */
const KIT_WORDS = { house: [ 'house', /house|building|home|cottage|villa|apartment/, /house|building|home|cottage|villa|shop|hall|apartment|storey/i ], tree: [ 'tree', /tree|oak|pine|maple|birch/ ], lampPost: [ 'street lamp', /lamp|street ?light|lantern/, /lamp|light/i ], bench: [ 'bench', /bench/ ], car: [ 'car', /car|van|truck|vehicle|taxi/, /car|van|truck|taxi|jaguar|vaz|zaz/i ], fence: [ 'fence', /fence/ ], well: [ 'well', /\bwell\b/ ], boat: [ 'boat', /boat/ ], barrel: [ 'barrel', /barrel/ ], crate: [ 'crate', /crate/ ], rock: [ 'rock', /rock|stone|boulder/ ], bush: [ 'bush', /bush|shrub/ ] };
/** Houses, trees, lamps, benches and cars that code makes itself: a function or a name for one, together with solid shapes. */
const OWN = [ [ 'house', 'house|building|cottage|townhouse' ], [ 'tree', 'tree' ], [ 'lampPost', 'lamp|street_?light|lamp_?post' ], [ 'bench', 'bench' ], [ 'car', 'car|van|truck' ] ].map( ( [ k, w ] ) => [ k, new RegExp( `function\\s+(?:make|build|add|create)?_?(?:${ w })s?\\s*\\(|\\b(?:make|build|add|create)_?(?:${ w })s?\\s*=|\\bname\\s*[=:]\\s*['"\`](?:${ w })(?:_|\\d|['"\`$])`, 'i' ) ] );
const ownShapes = ( code ) => ( /new\s+THREE\s*\.\s*(Box|Cylinder|Cone|Sphere|Lathe|Extrude|Capsule)Geometry/.test( code ) ? OWN.filter( ( [ , re ] ) => re.test( code ) ).map( ( [ k ] ) => k ) : [] );
export function realModels( vp, code = null ) {

	const asked = String( vp.request || '' );
	if ( ! vp.libraries || vp.testing || vp.looks?.length || ! /\breal(istic\w*|ism)?\b|photo-?real|life-?like|true to life/i.test( asked ) || /low.?poly|cartoon|toon\b|blocky|voxel|styli[sz]ed/i.test( asked ) ) return {};
	if ( code === null ) return { models_first: 'The user wants it realistic. The free online libraries have real models, and game.kit only plain shapes. Before you build, call search_assets (kind "model", one or two plain words) for each kind of thing in the request, such as "house", "street lamp", "bench", "tree", "car" or "person". Look at the picture that comes with the results, choose two or three that fit together, and place them with add_asset (many at once with places). size_m says how much room each needs: keep that free and change the layout if it does not fit. Make only the ground, roads and pavements yourself.' };
	const made = [ ...new Set( [ ...[ ...code.matchAll( /\b(?:k|kit)\s*\.\s*(\w+)\s*\(/g ) ].map( ( m ) => m[ 1 ] ), ...ownShapes( code ) ] ) ].filter( ( k ) => KIT_WORDS[ k ] ), used = new Set(), ready = [], look = [];
	vp.scene?.traverse( ( o ) => { if ( o.userData?.source ) used.add( o.userData.source ); } );
	for ( const k of made ) {

		const [ word, asked, is = asked ] = KIT_WORDS[ k ], hits = ( vp.foundModels || [] ).filter( ( f ) => asked.test( f.q ) ), good = [ ...new Map( hits.flatMap( ( f ) => f.items ).filter( ( x ) => is.test( x.name.toLowerCase() ) ).map( ( x ) => [ x.id, x ] ) ).values() ];
		if ( good.some( ( x ) => used.has( x.id ) ) ) continue; // real ones stand there already; this one is an extra
		if ( good.length ) ready.push( `${ word }: ${ good.slice( 0, 3 ).map( ( x ) => `${ x.id }${ x.size ? ` (${ x.size.join( ' x ' ) } m)` : '' }` ).join( ', ' ) }` ); else if ( ! hits.length ) look.push( word );

	}
	if ( ! ( ready.length || look.length ) || ( vp.modelNotes || 0 ) >= 3 ) return {};
	vp.modelNotes = ( vp.modelNotes || 0 ) + 1;
	return { models_first: `The user wants it realistic, and this code makes such things from plain shapes. ${ ready.length ? `Your search found real ones (width x height x depth): ${ ready.join( '; ' ) }. ` : '' }${ look.length ? `Not searched for yet: ${ look.join( ', ' ) } (search_assets, kind "model", one word). ` : '' }Delete the plain ones and put real ones in the same places: add_asset( { id, name, places: [ [ x, z, turn ], ... ] } ) sets many at once.` };

}

/** "This effect is ready-made", for a plan or a script that is about to build one by hand: twice per build at most, and never once a script uses game.vfx. */
function effectsNote( vp, text ) {

	if ( ( vp.game.effectNotes || 0 ) >= 2 || [ ...vp.game.scripts.values() ].some( ( c ) => /\bgame\s*\.\s*vfx\b/.test( c ) ) ) return '';
	const note = vfxHint( text );
	if ( note ) vp.game.effectNotes = ( vp.game.effectNotes || 0 ) + 1;
	return note;

}

/** A sun, fog or rain written by hand in a build of realistic models: the realistic look has all of it. Three times per build at most. */
function realLightNote( vp, code ) {

	const on = vp.gameApi?.look?.real?.(), sun = /new\s+THREE\s*\.\s*(DirectionalLight|HemisphereLight|AmbientLight|Fog|FogExp2)\b/.test( code );
	const rain = /\b(rain|snow)/i.test( code ) && /new\s+THREE\s*\.\s*(InstancedMesh|Points|LineSegments)\b/.test( code );
	if ( vp.renderer?.isWebGPURenderer || ( vp.game.realNotes || 0 ) >= 3 || ! ( on ? rain : vp.looksReal && ( sun || rain ) ) ) return {};
	vp.game.realNotes = ( vp.game.realNotes || 0 ) + 1;
	return { light_and_weather: on ? 'The realistic look already has rain and snow, with wet streets, splashes and sound: game.weather( "rain", 20 ) in a script turns to it within 20 seconds. Take your own drops out again.' : `Take this ${ sun ? 'light and fog' : 'rain' } out again. ${ REAL_LIGHT }` };

}

/** game.sfx, game.burst, game.trail (js/deck.js) and game.vfx (js/vfx.js): attached once per scene, for scripts and for play_sound. */
export function attachDeck( vp, scriptGame = vp.gameApi ) {

	if ( vp.deckScene !== vp.scene ) { vp.deck = { ...makeDeck( THREE, vp.scene, vp.game, { zzfx, ZZFX, recorded: ( ...x ) => vp.playRecorded?.( ...x ) } ), ...makeVfx( THREE, vp.scene, { load: ( p ) => import( '../vendor/' + p ) } ) }; vp.deckScene = vp.scene; }
	Object.assign( vp.game, vp.deck ); // the tools' side
	if ( scriptGame ) Object.assign( scriptGame, vp.deck ); // the `game` that run_js scripts see
	return vp.game;

}

const standing = ( o ) => [ ...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray(), o.visible ].join();

/**
 * A value as the model gets it: plain data stays whole, a model, a material or a page element becomes a few words.
 * JSON.stringify writes out every triangle of an object: one car was 220 MB, and the answer ended the run.
 */
export function brief( v, depth = 0, path = [] ) {

	if ( typeof v === 'function' ) return 'function';
	if ( typeof v === 'bigint' ) return String( v );
	if ( ! v || typeof v !== 'object' ) return v;
	if ( v.isObject3D ) return `[${ v.type } "${ v.name || '' }" at ${ v.position.toArray().map( ( n ) => + n.toFixed( 2 ) ).join( ', ' ) }]`;
	if ( v.isMaterial || v.isBufferGeometry || v.isTexture ) return `[${ v.type || 'Texture' } "${ v.name || '' }"]`;
	if ( typeof Node !== 'undefined' && v instanceof Node ) return `[${ v.nodeName.toLowerCase() } element]`;
	if ( path.includes( v ) ) return '[the same object again]';
	if ( depth > 6 ) return '[more inside]';
	const on = [ ...path, v ], go = ( x ) => brief( x, depth + 1, on );
	if ( v instanceof Map ) return go( Object.fromEntries( v ) );
	if ( v instanceof Date ) return v;
	if ( Array.isArray( v ) || ArrayBuffer.isView( v ) || v instanceof Set ) { const l = [ ...( v.length > 400 ? v.slice( 0, 400 ) : v ) ].slice( 0, 400 ).map( go ), n = v.length ?? v.size ?? l.length; if ( n > l.length ) l.push( `... ${ n - l.length } more` ); return l; }
	const keys = Object.keys( v ), out = {}; for ( const k of keys.slice( 0, 200 ) ) out[ k ] = go( v[ k ] ); if ( keys.length > 200 ) out[ '...' ] = `${ keys.length - 200 } more`;
	return out;

}

/** Never more than this in one answer: it has to fit beside the rest of the talk. */
const MOST = 40000, short = ( s ) => typeof s === 'string' && s.length > MOST ? s.slice( 0, MOST ) + ` ... (${ s.length - MOST } more characters left out: print less)` : s;

export async function runCode( vp, code, print = ( ...a ) => console.log( ...a ), script = '' ) {

	vp.finishPops?.(); // a hero still growing in would be measured as a dwarf, and the camera would sit at his ankles
	const byName = ( n ) => findByName( vp, n );
	// One game object per viewport, so values a script stores on it (game.score, game.state) are visible to
	// every later script, playtest watch and the exported game.
	const game = vp.gameApi ??= attachAddonApi( {
		get playing() { return vp.game.playing; },
		key: ( k ) => vp.game.keys.has( String( k ).toLowerCase() ),
		...( ( p ) => {

			// One pad reader and one action map per viewport (js/gamepad.js): game.pad(), game.actions(), game.moveVector().
			const input = makeInput( THREE, vp.game.keys, p );
			return {
				pad: () => p( vp.game.frameNo ),
				actions: () => input.actions( vp.game.frameNo, vp.game.dt || 1 / 60 ),
				cameraBasis: ( cam = vp.camera ) => input.cameraBasis( cam ),
				moveVector: ( cam = vp.camera, a = null ) => input.moveVector( cam, a || input.actions( vp.game.frameNo, vp.game.dt || 1 / 60 ) ),
				input: input.settings,
			};

		} )( ( ( p ) => { vp.game.padTick = () => p.tick( vp.game.frameNo, gameUI() ); return p; } )( makePad() ) ),
		get mode() { return vp.game.mode; },
		onPlay: ( f ) => { vp.game.playFns.add( f ); return () => vp.game.playFns.delete( f ); },
		onStop: ( f ) => { vp.game.stopFns.add( f ); return () => vp.game.stopFns.delete( f ); },
		get ui() { return gameUI(); },
		scripts: () => [ ...vp.game.scripts.keys() ],
		source: ( name ) => vp.game.drafts?.get( name ) ?? vp.game.scripts.get( name ) ?? null, // a draft: text that failed and was not saved
		// Save (or replace) a game script from code, e.g. after editing game.source(name). Same effect as
		// run_js with script: the old callbacks are dropped and every script runs again.
		saveScript: async ( name, code ) => {

			const lost = losesScript( name, vp.game.scripts.get( String( name ) ), code ); if ( lost ) throw new Error( lost );
			const before = vp.game.scripts.get( String( name ) ); vp.game.scripts.set( String( name ), String( code ?? '' ) );
			vp.resetCallbacks();
			for ( const [ n, c ] of vp.game.scripts ) {

				try { await runCode( vp, c, undefined, n ); } catch ( e ) { await takeBack( vp, name, before, String( code ?? '' ) ); throw new Error( n === String( name ) ? `The script "${ n }" was not saved, it fails: ${ e.message || e }` : `"${ name }" was not saved: the saved script "${ n }" fails: ${ e.message || e }` ); }

			}
			vp.game.drafts?.delete( String( name ) );

			return `saved script "${ name }"`;

		},
	}, addonDeps( vp ) );
	if ( ! game.zone ) Object.assign( game, zoneApi( () => vp.layout?.zones ) ); // game.zone('Terrace_1'): the layout's zones (js/layout.js)
	game.size ??= ( word ) => { const s = sizeOf( SIZES, word ); return s ? { measure: s.measure, min: s.min, max: s.max, typical: s.typical, ...( s.note ? { note: s.note } : {} ) } : null; }; // the size sheet: game.size('door')
	if ( game.placeScene !== vp.scene ) { const place = placementHelpers( THREE, vp.scene ); Object.assign( game, place, { placeScene: vp.scene, kit: makeKit( THREE, vp.scene, place ), sculpt: makeSculpt( THREE, vp.scene, { adultOnly: () => matureState.on } ), realPerson: vp.realPeople } ); vp.realPeople.sculpt = game.sculpt; } // game.kit.house(...): js/kit.js // game.placeOn, stack, beside, scatter (js/placement.js)
	if ( ! game.starter ) { attachStarter( game, makeStarter( THREE, { scene: vp.scene, camera: vp.camera, renderer: vp.renderer, game, onFrame: ( f ) => vp.onFrame( f ), part: ( p ) => import( './' + p ) } ) ); vp.game.resetStarter = () => game.starter.reset(); } // game.look('dusk'), game.shell({...}), game.hud, win, lose, running
	if ( vp.people ) game.people = Object.assign( vp.people.people, { report: vp.people.report } ); // game.people({...}) (js/people.js)
	if ( vp.actors ) Object.assign( game, vp.actors.api, { newRun: () => { vp.actors.again(); vp.timers?.again(); vp.people?.again(); } } ); // game.say, game.animate, game.speaking (js/cast.js)
	if ( ! game.after ) { vp.timers = makeAfter( game, ( f ) => vp.onFrame( f ), () => vp.loadingScript > 0 ); game.after = vp.timers.after; } // game.after( 40, f )
	attachDeck( vp, game ); // game.sfx.play('coin'), game.burst('sparks', pos), game.trail(obj)
	const src = rewriteImports( String( code || '' ) ); // import lines from the official examples work as they are
	vp.loadingScript = ( vp.loadingScript || 0 ) + 1;
	const once = script ? madeOnce( vp.scene, String( script ) ) : null; // js/starter.js
	try {

		const fn = new AsyncFunction( 'scene', 'THREE', 'camera', 'renderer', 'controls', 'byName', 'print', 'onFrame', 'game', src );
		return await fn( vp.scene, THREE, vp.camera, vp.renderer, vp.controls, byName, print, ( f ) => vp.onFrame( f ), game );

	} catch ( e ) {

		// Say which line failed, so the model fixes it instead of re-sending the same code.
		const m = String( e?.stack || '' ).match( /<anonymous>:(\d+):(\d+)/ );
		const n = m ? + m[ 1 ] - 2 : 0;
		const line = n > 0 ? src.split( '\n' )[ n - 1 ] : null;
		if ( line != null && e instanceof Error ) e.message += ` (line ${ n }: ${ line.trim().slice( 0, 160 ) })`;
		throw e;

	} finally { vp.loadingScript --; if ( once ) vp.madeAgain = once(); }

}

/** Re-run the saved game scripts in order (after undo or loading a scene). */
export async function runScripts( vp ) {

	for ( const [ name, code ] of vp.game.scripts ) {

		try { await runCode( vp, code, undefined, name ); } catch ( e ) { console.error( `script "${ name }" failed: ${ e.message || e }` ); }

	}

}

// Elements the page had before any game script ran: anything added to <body> later is the game's HUD.
const BASE_BODY = typeof document !== 'undefined' ? new Set( document.body.children ) : new Set();
// The game's HUD and menus live inside the viewport, never over the chat column: scripts get `game.ui`, and anything
// they add straight to <body> is moved into it (fixed positions then count from the viewport, see .view in panel.css).
function gameUI() {

	let el = document.getElementById( 'gameUI' );
	if ( ! el ) { el = document.createElement( 'div' ); el.id = 'gameUI'; ( document.getElementById( 'view' ) || document.body ).append( el ); }
	return el;

}

if ( typeof document !== 'undefined' && document.getElementById( 'view' ) ) new MutationObserver( ( list ) => {

	for ( const m of list ) for ( const n of m.addedNodes ) if ( n.nodeType === 1 && ! BASE_BODY.has( n ) && n.tagName !== 'SCRIPT' && ! n.dataset?.panel ) gameUI().append( n );

} ).observe( document.body, { childList: true } );
const KEY_NAMES = { space: ' ', spacebar: ' ', esc: 'Escape', escape: 'Escape', enter: 'Enter', shift: 'Shift', ctrl: 'Control', tab: 'Tab',
	arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const keyName = ( k ) => KEY_NAMES[ String( k ).toLowerCase() ] || String( k );
function fireKey( type, key ) {

	const code = key === ' ' ? 'Space' : key.length === 1 ? ( /\d/.test( key ) ? 'Digit' + key : 'Key' + key.toUpperCase() ) : key;
	window.dispatchEvent( new KeyboardEvent( type, { key, code, bubbles: true } ) );
	document.dispatchEvent( new KeyboardEvent( type, { key, code, bubbles: true } ) );

}

function hudText() {

	const parts = [];
	for ( const el of [ ...document.body.children, ...gameUI().children ] ) if ( ! BASE_BODY.has( el ) && el.tagName !== 'SCRIPT' && el.id !== 'gameUI' ) {

		const t = ( el.innerText || '' ).replace( /\s+/g, ' ' ).trim();
		if ( t ) parts.push( t );

	}

	return parts.join( ' | ' ).slice( 0, 400 );

}

async function tileImages( urls, w = 384, h = 240, cols = 4 ) {

	const rows = Math.ceil( urls.length / cols );
	const c = document.createElement( 'canvas' );
	c.width = w * Math.min( cols, urls.length ); c.height = h * rows;
	const g = c.getContext( '2d' );
	g.fillStyle = '#000'; g.fillRect( 0, 0, c.width, c.height );
	for ( let i = 0; i < urls.length; i ++ ) {

		const img = new Image(); img.src = urls[ i ]; await img.decode();
		const x = ( i % cols ) * w, y = Math.floor( i / cols ) * h;
		g.drawImage( img, x, y, w, h );
		g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect( x, y, 26, 20 );
		g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.fillText( String( i + 1 ), x + 7, y + 15 );

	}

	return c.toDataURL( 'image/jpeg', 0.8 );

}

/**
 * Top-level objects that cannot show in the current view, with the reason: switched off, shrunk to nothing, see-through,
 * no shape, outside the view or too small to draw. Cheap checks only (no rendering); five at most.
 */
export function notInPicture( vp, max = 5 ) {

	const out = [], cam = vp.camera, fr = new THREE.Frustum(), box = new THREE.Box3(), size = new THREE.Vector3(), c = new THREE.Vector3();
	cam.updateMatrixWorld(); fr.setFromProjectionMatrix( new THREE.Matrix4().multiplyMatrices( cam.projectionMatrix, cam.matrixWorldInverse ) );
	const h = vp.renderer.domElement.height || 600, tan = Math.tan( ( cam.fov || 50 ) * Math.PI / 360 );
	for ( const o of vp.contentRoots() ) {

		if ( out.length >= max ) break;
		if ( ! o.name || o.isLight || o.isCamera || o.userData.effect || o.isAudio ) continue;
		let meshes = 0, shown = 0, solid = 0;
		o.traverse( ( m ) => { if ( m.isMesh || m.isPoints || m.isLine || m.isSprite ) { meshes ++; let v = true; for ( let q = m; q; q = q.parent ) if ( ! q.visible ) { v = false; break; } if ( v ) shown ++; const mats = [].concat( m.material || [] ); if ( mats.some( ( x ) => ! x.transparent || x.opacity > 0.02 ) ) solid ++; } } );
		let why = '';
		if ( ! meshes ) { if ( o.isGroup && ! o.children.length ) why = 'an empty group: nothing was added to it'; else continue; }
		else if ( ! shown ) why = 'visible is false on it or on its parent';
		else if ( ! solid ) why = 'its material is fully see-through (opacity 0)';
		else {

			box.setFromObject( o );
			if ( box.isEmpty() ) why = 'its shape has no size';
			else {

				box.getSize( size ); box.getCenter( c );
				const big = Math.max( size.x, size.y, size.z ), dist = c.distanceTo( cam.position );
				if ( ! isFinite( big ) || ! isFinite( dist ) ) why = 'its position or size is not a number (NaN)';
				else if ( big < 1e-4 ) why = 'its scale is zero';
				else if ( ! fr.intersectsBox( box ) ) why = 'outside the camera view';
				else if ( big / ( 2 * tan * Math.max( dist, 1e-6 ) ) * h < 1 ) why = `too small to see from here (${ r3( big ) } m across, ${ Math.round( dist ) } m away)`;

			}

		}

		if ( why ) out.push( { name: o.name, why } );

	}

	return out;

}

export function buildTools( vp, opts = {} ) {

	// a capsule in the middle of a realistic street, left over from the first minute
	vp.placeholder = () => { const h = findHero( vp.scene ), third = /third|top/.test( playMode( vp ) || '' ), parts = []; if ( h && third && ( vp.looksReal || vp.scene.children.some( ( o ) => o.userData.place ) ) ) h.traverse( ( o ) => { if ( o.isMesh && o.visible ) parts.push( o ); } ); return parts.length && parts.length < 4 && parts.every( ( o ) => /^(Capsule|Box|Sphere|Cylinder|Cone)Geometry$/.test( o.geometry.type ) ) ? { player_is_a_placeholder: `"${ h.name }" is still a plain ${ parts[ 0 ].geometry.type.replace( 'Geometry', '' ).toLowerCase() } in a realistic scene. Not finished: remove it (modify_object remove: true), add_asset a person with the name "${ h.name }", save the camera script again.` } : {}; };
	const SILENT = 'No looping sound is on, so this street is silent. search_assets({ kind: "sound", query: "city traffic" }) (or "sea waves" at a beach), then play_sound with loop: true and volume 0.25.';
	const NO_MENU = 'There is no main menu. run_js with script: "menu" and this code: game.shell( { title: "<a name for this game>", tagline: "<one short line>" } ); The font, Play, How to play, Graphics, pause and the controller come by themselves.';
	const NO_TRAFFIC = 'The streets are empty: no car moves. run_js with script: "traffic" and code: await game.traffic( { cars: 32 } ); then script: "rides" and code: await game.rides( { bikes: 2 } ); so that the player can drive (guide traffic-and-rides). Leave it out only if the user wants empty streets.';
	const PANEL_MENU = '// The main menu, added by the panel.';
	/** A real place that somebody can walk through gets its main menu by itself: a model that runs out of steps never comes to it. */
	async function placeMenu() {

		const place = vp.scene.children.find( ( o ) => o.userData.place ), all = [ ...vp.game.scripts.values() ]; if ( ! place || ! findHero( vp.scene ) || all.some( ( c ) => /\bgame\s*\.\s*shell\s*\(/.test( c ) ) || ! all.some( ( c ) => /\b(moveVector|game\s*\.\s*actions)\s*\(/.test( c ) ) ) return '';
		const title = String( place.userData.label || place.userData.place.name || place.name ).split( ',' )[ 0 ]; vp.game.scripts.set( 'menu', `${ PANEL_MENU }\ngame.shell( { title: ${ JSON.stringify( title ) } } );` ); await runCode( vp, vp.game.scripts.get( 'menu' ) );
		return `The main menu is there, called "${ title }". For a name and a line of your own: run_js with script: "menu" and game.shell( { title: "...", tagline: "..." } ).`;

	}
	vp.silentStreet = () => ( ! vp.soundsUsedUp && vp.scene.children.some( ( o ) => o.userData.place ) && ! [ ...( vp.sounds?.values() || [] ) ].some( ( s ) => s.getLoop?.() ) ? { silent_street: SILENT } : {} );
	/** What a real place still lacks when the model says it is done (js/agent.js asks once). */
	vp.stillOpen = () => { if ( ! vp.scene.children.some( ( o ) => o.userData.place ) ) return []; const out = [ ...Object.values( vp.placeholder() ), ...Object.values( vp.silentStreet() ), ...( vp.gameApi?.shell?.made || ! findHero( vp.scene ) ? [] : [ NO_MENU ] ), ...( vp.gameApi?.cars || ! vp.scene.children.some( ( o ) => o.userData.traffic?.roads?.length ) ? [] : [ NO_TRAFFIC ] ) ], hero = findHero( vp.scene ), idle = vp.scene.children.filter( ( o ) => o !== hero && /rocketbox|real_people/.test( o.userData.source || '' ) && ! ( vp.people?.all || [] ).some( ( p ) => p.root === o ) ); if ( idle.length > 1 ) out.push( `${ idle.map( ( o ) => o.name ).slice( 0, 8 ).join( ', ' ) } stand still for ever: one call to game.people for all of them (guide people).` ); return out; };

	const modelBase = opts.modelBase || 'models/';
	const loader = new GLTFLoader();
	loader.setMeshoptDecoder( MeshoptDecoder ); // meshopt-compressed files (many free motion and model sets) open too
	const consoleLines = opts.consoleLines || [];
	let skillIndex = null;
	const skills = async () => skillIndex ??= ( await fetch( '/api/skills' ).then( ( r ) => r.json() ).catch( () => ( { skills: [] } ) ) ).skills;

	async function loadModel( a ) {

		const list = await fetch( modelBase + 'index.json' ).then( ( r ) => r.ok ? r.json() : { files: [] } ).catch( () => ( { files: [] } ) );
		if ( ! a.file ) return { text: JSON.stringify( { files: list.files, note: list.files.length ? 'Pass one of these as file.' : 'The models folder is empty: build from shapes instead.' } ) };
		const file = String( a.file ).replace( /\\/g, '/' );
		if ( ! list.files.includes( file ) ) throw new Error( `"${ file }" is not in the models folder. Available: ${ list.files.join( ', ' ) || '(none)' }` );
		const name = a.name || file.replace( /\.(glb|gltf)$/i, '' ).split( '/' ).pop();
		if ( findByName( vp, name ) ) throw new Error( `An object named "${ name }" already exists; pass a different name.` );
		const gltf = await loader.loadAsync( modelBase + file.split( '/' ).map( encodeURIComponent ).join( '/' ) );
		const root = gltf.scene;
		root.name = name;
		root.userData.source = file;
		root.traverse( ( c ) => { if ( c.isMesh ) { c.castShadow = true; c.receiveShadow = true; } } );
		const size = a.model_size ?? ( Array.isArray( a.size ) ? a.size[ 0 ] : a.size );
		if ( size ) {

			const s = new THREE.Box3().setFromObject( root ).getSize( new THREE.Vector3() );
			const ref = a.fit === 'height' ? s.y : Math.max( s.x, s.y, s.z );
			if ( ref > 0 ) root.scale.multiplyScalar( size / ref );

		}

		applyTransform( root, { position: a.position, rotation: a.rotation } );
		( a.parent ? requireObject( vp, a.parent ) : vp.scene ).add( root );
		if ( a.on_ground !== false ) dropTo( root, a.position ? +a.position[ 1 ] : 0 );
		if ( gltf.animations.length ) {

			vp.cast?.rest( root ); vp.cast?.own( root, gltf.animations[ 0 ] );
			const mixer = new THREE.AnimationMixer( root );
			mixer.clipAction( gltf.animations[ 0 ] ).play();
			vp.mixers.add( mixer );

		}

		const text = JSON.stringify( { ok: true, added: describe( root, vp ), animations: gltf.animations.map( ( c ) => c.name ) } );
		vp.added?.( root );
		return { text };

	}

	const tools = [

		{
			name: 'get_scene',
			icon: 'pi-list',
			label: () => 'Looking at what is in the scene',
			description: 'List every object in the scene: name, type, position, rotation (degrees), scale, colour, world bounding box (world_box min/max in metres), lights and their intensity. Call it first, and whenever you need exact names or sizes.',
			parameters: { type: 'object', properties: {} },
			run() {

				return { text: JSON.stringify( sceneSummary( vp ) ) };

			},
		},

		{
			name: 'inspect_object',
			icon: 'pi-search',
			label: ( a ) => a.name ? `Taking a closer look at the ${ human( a.name ) }` : `Looking for "${ a.find || '' }"`,
			description: 'Everything about one object by name: transform, world box, material settings, geometry parameters, light settings, children. Without a name, lists names containing `find`.',
			parameters: {
				type: 'object',
				properties: {
					name: { type: 'string' },
					find: { type: 'string', description: 'Part of a name, to search when you do not know the exact one.' },
				},
			},
			run( a ) {

				if ( ! a.name ) {

					const q = String( a.find || '' ).toLowerCase(), hits = [];
					vp.scene.traverse( ( o ) => { if ( o !== vp.scene && ! isHelper( o ) && o.name.toLowerCase().includes( q ) ) hits.push( o.name ); } );
					return { text: JSON.stringify( { matches: hits.slice( 0, 100 ) } ) };

				}

				vp.finishPops?.();
				const o = requireObject( vp, a.name );
				const d = describe( o, vp );
				if ( o.isMesh ) {

					const m = o.material;
					d.geometry = { type: o.geometry.type, parameters: o.geometry.parameters };
					d.material = { type: m.type, color: m.color && '#' + m.color.getHexString(), roughness: m.roughness, metalness: m.metalness,
						emissive: m.emissive && '#' + m.emissive.getHexString(), emissive_intensity: m.emissiveIntensity, opacity: m.opacity, transparent: m.transparent };
					d.shadows = { cast: o.castShadow, receive: o.receiveShadow };

				}

				if ( o.isLight ) {

					if ( o.distance != null ) d.distance = o.distance;
					if ( o.angle != null ) d.angle_deg = Math.round( o.angle / DEG );
					if ( o.target ) d.target = vec( o.target.position );
					d.cast_shadow = o.castShadow;

				}

				d.children = o.children.filter( ( c ) => ! isHelper( c ) ).map( ( c ) => c.name || c.type ).slice( 0, 50 );
				return { text: JSON.stringify( d ) };

			},
		},

		{
			name: 'add_object',
			icon: 'pi-plus-circle',
			label: ( a ) => a.type === 'model' ? ( a.file ? `Placing the ${ human( a.name || a.file.replace( /\.\w+$/, '' ) ) } model` : 'Checking which models are available' )
				: /light/.test( a.type || '' ) ? `Adding light: ${ human( a.name ) }` : `Adding the ${ human( a.name ) }`,
			description: 'Add a primitive shape, an empty group, or a light. Units are metres, Y is up, the ground is y = 0. `position` is the CENTRE of the shape, so a 1 m box resting on the ground sits at y = 0.5; or set on_ground: true and the tool lowers it onto y = 0 for you. Sizes by type: box [width, height, depth]; sphere [radius]; cylinder [radius, height] (or [radiusTop, height, radiusBottom]); cone [radius, height]; plane [width, depth] (lies flat, for floors); torus [radius, tube]; capsule [radius, length]. Give every object a unique, descriptive name. Use parent to attach it to a group or object (position is then relative to the parent). type "model" places a GLB from the models folder (file; size = metres; no file lists them).',
			parameters: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: [ ...SHAPES, ...LIGHTS, 'model' ] },
					file: { type: 'string', description: 'type "model" only: a file from the models folder.' },
					name: { type: 'string', description: 'Unique name, e.g. "table_top".' },
					size: { type: 'array', items: { type: 'number' }, description: 'Dimensions in metres, by type (see the description).' },
					position: { ...vec3, description: '[x, y, z] in metres.' },
					rotation: { ...vec3, description: '[x, y, z] in degrees.' },
					scale: { description: 'A number or [x, y, z].' },
					on_ground: { type: 'boolean', description: 'Lower the object so its bottom touches y = 0.' },
					parent: { type: 'string', description: 'Name of an existing object or group to attach to.' },
					intensity: { type: 'number', description: 'Lights only. Defaults: directional 2.5, point 20, spot 40, ambient 0.4, hemisphere 1.' },
					target: { ...vec3, description: 'Directional and spot lights: the point they aim at (default [0,0,0]).' },
					...MATERIAL_PROPS,
				},
				required: [ 'type', 'name' ],
			},
			async run( a ) {

				if ( ! a.name && a.type !== 'model' ) throw new Error( 'name is required.' );
				if ( findByName( vp, a.name ) ) throw new Error( `An object named "${ a.name }" already exists. Pick a new name, or use modify_object to change it.` );
				const type = String( a.type || '' ).toLowerCase();
				if ( type === 'model' ) return loadModel( a );
				let o;
				if ( LIGHTS.includes( type ) ) {

					o = makeLight( type, a );
					if ( ! a.position && ! o.isAmbientLight && ! o.isHemisphereLight ) o.position.set( 5, 8, 4 );

				} else if ( type === 'group' ) {

					o = new THREE.Group();

				} else {

					o = new THREE.Mesh( makeGeometry( type, a.size ) );
					o.castShadow = type !== 'plane';
					o.receiveShadow = true;
					applyMaterial( o, a );

				}

				o.name = a.name;
				o.userData.shape = type;
				applyTransform( o, a );
				const parent = a.parent ? requireObject( vp, a.parent ) : vp.scene;
				parent.add( o );
				if ( o.target && ( o.isDirectionalLight || o.isSpotLight ) ) { o.target.userData.lightTarget = true; o.target.name = o.name + '_target'; vp.scene.add( o.target ); }
				if ( a.on_ground ) dropTo( o );
				const text = JSON.stringify( { ok: true, added: describe( o, vp ) } );
				vp.added?.( o );
				return { text };

			},
		},

		{
			name: 'modify_object',
			icon: 'pi-arrows-alt',
			label: ( a ) => a.remove ? `Removing the ${ human( a.name ) }` : a.position && Object.keys( a ).length <= 2 ? `Moving the ${ human( a.name ) }` : `Adjusting the ${ human( a.name ) }`,
			description: 'Change an existing object by name: move (position), rotate (rotation, degrees), scale, resize a primitive (size, same format as add_object), recolour and other material settings, light intensity, visibility, rename (new_name), re-parent (parent), drop it onto the ground (on_ground), or delete it (remove: true). Only the fields you pass change.',
			parameters: {
				type: 'object',
				properties: {
					name: { type: 'string' },
					position: vec3, rotation: { ...vec3, description: 'Degrees.' }, scale: { description: 'A number or [x, y, z].' },
					size: { type: 'array', items: { type: 'number' } },
					on_ground: { type: 'boolean' },
					visible: { type: 'boolean' },
					new_name: { type: 'string' },
					parent: { type: 'string', description: 'New parent name, or "scene" for the top level.' },
					intensity: { type: 'number' },
					target: vec3,
					remove: { type: 'boolean', description: 'Delete the object and its children.' },
					...MATERIAL_PROPS,
				},
				required: [ 'name' ],
			},
			run( a ) {

				vp.finishPops?.();
				const o = requireObject( vp, a.name );
				if ( a.remove ) {

					o.removeFromParent();
					o.traverse( ( c ) => { c.geometry?.dispose?.(); } );
					return { text: JSON.stringify( { ok: true, removed: a.name } ) };

				}

				if ( a.size && o.isMesh && SHAPES.includes( o.userData.shape ) ) {

					o.geometry.dispose();
					o.geometry = makeGeometry( o.userData.shape, a.size );

				}

				applyTransform( o, a );
				if ( o.isLight ) {

					if ( a.color != null ) o.color.set( a.color );
					if ( a.intensity != null ) o.intensity = +a.intensity;

				} else {

					o.traverse( ( c ) => applyMaterial( c, a ) );

				}

				if ( a.visible != null ) o.visible = !! a.visible;
				if ( a.parent ) ( a.parent === 'scene' ? vp.scene : requireObject( vp, a.parent ) ).attach( o );
				if ( a.new_name ) {

					if ( findByName( vp, a.new_name ) ) throw new Error( `"${ a.new_name }" is taken.` );
					o.name = a.new_name;

				}

				if ( a.on_ground ) dropTo( o );
				vp.keepPose?.( o, a );
				return { text: JSON.stringify( { ok: true, now: describe( o, vp ) } ) };

			},
		},

		{
			name: 'run_js',
			icon: 'pi-bolt',
			label: ( a ) => { const m = String( a.code || '' ).match( /name\s*=\s*[`'"]([^`'"$]+)/ ); return m ? `Building the ${ human( m[ 1 ] ) } with code` : 'Building with code'; },
			description: 'Escape hatch: run JavaScript in the page for anything the other tools cannot do (loops of many objects, custom geometry, fog, shadows, animation). In scope: `scene`, `THREE` (three.js r188), `camera`, `renderer`, `controls` (the orbit controls), `byName(name)`, `print(...)` to send text back, `onFrame((t, dt) => ...)` to animate (t is not 0 at Play: for something 40 seconds into the game use game.after(40, fn)), and `game` (game.playing, game.key("w"), game.onPlay(fn), game.onStop(fn), game.scripts() lists saved scripts, game.source(name) returns its code, await game.saveScript(name, code) saves an edited version) for play mode. Variables do not carry over between calls: find objects again with byName. Pass `script: "name"` to save the code as a game script: it is kept, re-run after undo, and included in the exported game, so a script must find its objects with byName and only create the ones that are missing. Same name = replace. Top-level await works; a returned value is printed. Official three.js add-ons work with their usual import lines (import { Sky } from "three/addons/objects/Sky.js"); game.physics() gives real physics, game.composer = an EffectComposer turns on post effects (guides: addons, physics, post-effects, sky-and-water, text-3d). Batch a whole step into one call (but keep each call under about 150 lines: split a big game into several named scripts), set .name on every object you add, and print what you made. Units are metres, Y up.',
			parameters: {
				type: 'object',
				properties: {
					code: { type: 'string', description: 'JavaScript to run.' },
					script: { type: 'string', description: 'Save as a game script with this name (gameplay, input, animation).' },
				},
				required: [ 'code' ],
			},
			async run( a ) {

				// Loading files and playing clips by hand is where builds went wrong: one body per clip, popping, clips
				// from another skeleton turning the character upside down. Those jobs have tools.
				if ( /\bAudioContext\b|createOscillator|\bnew Audio\(/.test( a.code || '' ) ) throw new Error( 'run_js does not take hand-written sound code. Sounds are ready: game.sfx.play("coin") with coin, pickup, jump, land, step, hit, hurt, explode, laser, powerup, click, door, splash, win, lose (options: { volume, pitch }). They also work in the exported game. Replace your sound functions with game.sfx.play calls and send the code again. Guide: sfx.' );
				if ( /\bAnimationMixer\b|\b(GLTF|FBX)Loader\b|\bAnimationClip\b|KeyframeTrack\b|\.isBone\b|\.skeleton\b/.test( a.code || '' ) ) throw new Error( 'run_js does not load model files, drive AnimationMixer or edit skeletons and clips. Use the tools: search_assets to find a file, add_asset to place it, play_animation to play clips on a character (one body, many clips, with steps and move_to). A clip that does not fit a character\'s skeleton cannot be converted in this panel, by any tool or code: stop trying, finish the rest of the build, and tell the user plainly, offering clips that fit or the clip\'s own body. A person made with game.realPerson has no clips and needs none: p.walk( points ), p.arms( "hold" ), p.mood( "happy" ), p.attach( "HandR", thing ), guide real-person.' );
				// A tool called as if it were a function: the browser's own error ("not defined") sent a model hunting for it for 15 steps.
				const asCall = /(?<![\w$.])(?:(?:game|window|panel|__vp)\.)?(add_?asset|search_?assets|asset_?looks|play_animation)\s*\(/i.exec( String( a.code || '' ).replace( /\/\*[\s\S]*?\*\/|\/\/.*$/gm, '' ) );
				if ( asCall && ! new RegExp( `(function|const|let|var)\\s+${ asCall[ 1 ] }\\b|${ asCall[ 1 ] }\\s*\\([^)]*\\)\\s*\\{` ).test( a.code ) ) { // its own helper of that name is fine

					const t = { a: 'add_asset', s: 'search_assets', p: 'play_animation' }[ asCall[ 1 ][ 0 ].toLowerCase() ], tool = /looks/i.test( asCall[ 1 ] ) ? 'asset_looks' : t;
					throw new Error( `${ asCall[ 1 ] } is not a function in run_js, and there is none to look for: ${ tool } is one of your tools, so call the tool itself.${ tool === 'add_asset' ? ' For the same model in many places (tiles, lamps, trees) one call is enough: add_asset({ id, name, places: [ [x, z, turn], ... ] }), turn in degrees. Nothing of this code ran; keep run_js for the parts without models.' : '' }` );

				}

				const printed = [];
				const print = ( ...v ) => printed.push( v.map( ( x ) => short( typeof x === 'string' ? x : JSON.stringify( brief( x ) ) ) ).join( ' ' ) );
				const before = new Set( vp.contentRoots() );
				// A look switched on by a one-off run is gone as soon as any script is saved again, without a word: keep it as the script "look".
				const bare = String( a.code || '' ).replace( /\/\*[\s\S]*?\*\/|\/\/.*$/gm, '' ), lights = ! a.script && /\bgame\s*\.\s*look\s*\(/.test( bare ), builds = lights && /\bscene\s*\.\s*add\b|\bnew\s+THREE\.(?!Color|Vector)|\bgame\s*\.\s*(kit|scatter|place\w*|beside)\b/.test( bare );
				const folk = ! a.script && ! lights && /\bgame\s*\.\s*people\s*\(/.test( bare ), oldFolk = vp.game.scripts.get( 'people' ); if ( folk ) a = { ...a, script: 'people' }; // the same for the people
				const oldLook = vp.game.scripts.get( 'look' ); if ( lights && ! builds ) a = { ...a, script: 'look' };
				// Saving a script while the game runs starts the game again, so its onPlay runs (an aim dot shown there stayed hidden before).
				const lost = a.script && losesScript( a.script, vp.game.scripts.get( a.script ), a.code ); if ( lost ) throw new Error( lost );
				let was, others = null, at = 0; const again = a.script && vp.game.playing; if ( again ) vp.play( false );
				if ( a.script ) {

					// Replacing a script: stop the old version's callbacks by re-running all scripts fresh.
					const own = a.script !== 'menu' && /\bgame\s*\.\s*shell\s*\(/.test( a.code || '' ) && vp.game.scripts.get( 'menu' )?.startsWith( PANEL_MENU ); if ( own ) vp.game.scripts.delete( 'menu' ); // the game brings its own menu
					const had = own || vp.game.scripts.has( a.script );
					was = vp.game.scripts.get( a.script );
					vp.game.scripts.set( a.script, String( a.code || '' ) );
					others = async ( from, to ) => { for ( const [ n, c ] of [ ...vp.game.scripts ].slice( from, to ) ) try { await runCode( vp, c, undefined, n ); } catch ( e ) { await takeBack( vp, a.script, was ); throw new Error( `The fault is in the saved script "${ n }", not in the code you sent (which was not saved): ${ e.message || e } Correct "${ n }" first, or save "// removed" under its name.` ); } };
					// in the saved order, as in the exported game: the scripts after this one look things up again and find what it makes now
					at = [ ...vp.game.scripts.keys() ].indexOf( String( a.script ) ); if ( had ) { vp.resetCallbacks(); await others( 0, at ); }

				}

				const turned = new Map( vp.contentRoots().map( ( o ) => [ o, o.rotation.toArray().slice( 0, 3 ).join() ] ) );
				// Moving things while the game runs: Stop puts them back, and a player turned the right way round faced backwards again. Said, not kept: it may be a test.
				const stood = vp.game.playing ? new Map( vp.contentRoots().map( ( o ) => [ o, standing( o ) ] ) ) : null; let undone = [];
				let result; try { const going = runCode( vp, a.code, print, a.script ); if ( stood ) undone = [ ...stood ].filter( ( [ o, was ] ) => o.parent && standing( o ) !== was ).map( ( [ o ] ) => o.name || o.type ); result = await going; if ( /\bgame\s*\.\s*look\s*\(/.test( bare ) ) await vp.gameApi?.look?.settled?.(); } catch ( e ) { if ( lights && ! builds ) { await takeBack( vp, 'look', oldLook ); if ( oldLook !== undefined ) e.message += ' The look from before is back.'; } else if ( a.script ) { await takeBack( vp, a.script, was, String( a.code || '' ) ); e.message += ` The script "${ a.script }" was not saved${ was === undefined ? '' : ', the version before it is back' } (game.source( "${ a.script }" ) gives the failed text).`; } throw e; } finally { if ( again ) vp.play( true ); }
				const short_of = vp.fixInstances?.() || [];
				const remade = a.script ? vp.madeAgain || [] : []; if ( others ) await others( at + 1 );
				// An earlier script that looked such a thing up once, at its top, holds the one that was replaced.
				const holders = remade.flatMap( ( n ) => [ ...vp.game.scripts ].slice( 0, at ).filter( ( [ , c ] ) => c.includes( `'${ n }'` ) || c.includes( `"${ n }"` ) ).map( ( [ s ] ) => `"${ s }" uses "${ n }"` ) );
				// Tools take degrees, code takes radians: rotation.y = 90 is a common slip and leaves things a little off.
				const slip = vp.contentRoots().filter( ( o ) => { const r = o.rotation.toArray().slice( 0, 3 ); return turned.get( o ) !== r.join() && r.some( ( x ) => Math.abs( x ) >= 10 && Number.isInteger( x ) ); } ).map( ( o ) => o.name || o.type );
				for ( const o of vp.contentRoots() ) if ( ! before.has( o ) ) vp.added?.( o );
				if ( result !== undefined ) print( result );
				const parts = a.script ? await vp.prepareCast?.() : null; // clips and lines the scripts name: loaded now, wrong names said now
				const lives = /\bgame\s*\.\s*people\s*\(/.test( a.code || '' ) ? ( await vp.people?.ready(), vp.people?.said() ) : '';
				if ( lives && vp.people.failed() ) { if ( a.script ) await takeBack( vp, a.script, folk ? oldFolk : was, String( a.code || '' ) ); throw new Error( `${ lives } Nobody lives here yet: correct it and run the call again.` ); }
				if ( a.script ) vp.game.drafts?.delete( a.script );
				const menu = a.script ? await placeMenu() : '';
				await vp.realPeople.done(); vp.gameApi?.sculpt?.lamps(); const ignored = [ ...( vp.gameApi?.sculpt?.said() ?? [] ), ...vp.realPeople.said() ]; // a misspelt setting of game.sculpt does nothing: say so
				const sum = sceneSummary( vp, 0 );
				const ready = /new THREE\./.test( a.code || '' ) ? effectsNote( vp, a.code ) : '';
				// Said here because a model that does not print the answer of game.traffic never learns it, and then writes driving of its own.
				const taken = [ ...new Set( ( vp.gameApi?.riding?.all || [] ).map( ( r ) => r.kind ) ) ], own = a.script && ! /\bgame\s*\.\s*(rides|traffic|riding)\b/.test( bare ) && /\bdriv(?:e|ing|able)\b|\bgetIn|\benterCar/i.test( a.code || '' ) && /\bonFrame\s*\(/.test( bare );
				const wheel = taken.length && ( own || /\bgame\s*\.\s*(rides|traffic)\s*\(/.test( bare ) ) ? `The player can already take these: ${ taken.join( ', ' ) } (E or X beside it; camera, controls and sound are included).${ own && taken.includes( 'car' ) ? ` The script "${ a.script }" does the same a second time and the two will fight: remove it by saving "// removed" under its name, and keep the third-person camera as it is.` : ' Write no driving of your own.' }` : '';
				return { text: JSON.stringify( { ok: true, ...( short_of.length ? { copies_missing: short_of } : {} ), ...( ignored.length ? { settings_ignored: ignored } : {} ), ...( holders.length ? { made_again: `This script makes things anew each time the scripts run, and an earlier script may hold the old one: ${ holders.slice( 0, 4 ).join( ', ' ) }. Either make it here only if ( ! byName( ... ) ), or call byName( ... ) inside onFrame there, not once at the top.` } : {} ), ...( /\bgame\s*\.\s*traffic\s*\(/.test( bare ) && vp.gameApi?.cars?.said ? { traffic: vp.gameApi.cars.said } : {} ), ...( wheel ? { rides_ready: wheel } : {} ), ...( lives ? { people: lives } : {} ), ...( menu ? { main_menu: menu } : {} ), ...( undone.length ? { stop_undoes_this: `The game is running, and Stop puts back what this code moved or turned: ${ undone.slice( 0, 6 ).join( ', ' ) }${ undone.length > 6 ? ' ...' : '' }. If it should stay, call game({ action: "stop" }) first and run the code again.` } : {} ), ...( slip.length ? { check_rotation: `${ slip.slice( 0, 6 ).join( ', ' ) }: rotation in code is in radians, and these look like degrees. Use THREE.MathUtils.degToRad( 90 ), or modify_object, which takes degrees.` } : {} ), ...( parts?.problems.length ? { check_characters: parts.problems } : {} ), ...( ready ? { ready_made: ready } : {} ), ...( builds ? { look_not_saved: 'game.look lasts only until the next script is saved. Call run_js once more with script: "look" and only the game.look line.' } : {} ), ...modelsFirst( vp, bare ), ...realLightNote( vp, a.code || '' ), printed: printed.join( '\n' ).slice( 0, 4000 ), object_count: sum.count, saved_as: a.script || undefined, scripts: [ ...vp.game.scripts.keys() ] } ) };

			},
		},

		{
			name: 'look',
			icon: 'pi-eye',
			label: () => 'Checking how it looks',
			description: 'Take a picture of the scene to check your work. By default the camera frames everything you built. Returns the camera pose and each object\'s world bounding box as text, plus the image when the model can see images. Call it before you say you are done.',
			parameters: {
				type: 'object',
				properties: {
					frame: { type: 'boolean', description: 'Frame every object (default true). False keeps the current camera.' },
					camera_position: { ...vec3, description: 'Optional: put the camera here (metres).' },
					camera_target: { ...vec3, description: 'Optional: point the camera at this point.' },
					fix_flicker: { type: 'boolean', description: 'Apply the fixes from the flicker list of an earlier look (lift overlays, camera near/far, shadow bias).' },
					views: { type: 'boolean', description: 'False for the main picture alone. By default a big scene also gets small views from above and from the other side, and each flagged object a close-up, all in the one picture.' },
					fix_scale: { type: 'boolean', description: 'Resize the objects in the scale list to their usual real size.' },
					fix_placement: { type: 'boolean', description: 'Apply the fixes from the placement list that need no decision: floating and sunk objects go onto the surface under them, loose parts back onto their object.' },
				},
			},
			run( a ) {

				if ( a.camera_position || a.camera_target ) {

					if ( a.camera_position ) vp.camera.position.fromArray( a.camera_position.map( Number ) );
					if ( a.camera_target ) vp.controls.target.fromArray( a.camera_target.map( Number ) );
					vp.controls.update();

				} else if ( a.frame !== false ) vp.frame();

				vp.finishPops?.(); // measure and check objects at their full size, not while they grow in
				// Flicker (z-fighting): surfaces in the same plane, a camera range too wide, shadow lights without bias.
				const fctx = { roots: vp.contentRoots(), cameras: [ vp.camera ], renderer: vp.renderer };
				const flickerFixed = a.fix_flicker ? fixFlicker( vp.THREE, fctx ).fixed : null;
				const flicker = findFlicker( vp.THREE, fctx );
				// Placement: floating, sunk, loose parts, under or inside another object, on the wrong kind of surface.
				const pctx = { roots: vp.contentRoots(), intended: intendedLines( vp.progress ) };
				const placementFixed = a.fix_placement ? fixPlacement( vp.THREE, pctx ).fixed : null;
				const placement = findPlacement( vp.THREE, pctx );
				// Scale: an object far from the size its name says (a 4 m door), and roofs that open upward.
				const sctx = { roots: vp.contentRoots(), sizes: SIZES, intended: pctx.intended };
				const scaleFixed = a.fix_scale ? fixScale( vp.THREE, sctx ).fixed : null;
				const scale = findScale( vp.THREE, sctx );
				noteKinds( vp, [ ...scale.findings, ...placement.findings, ...flicker.findings ] );
				// Better eyes: one picture with the main view, and under it views from above and the other side (big scenes) and close-ups of what the checks flagged.
				const lw = opts.lookWidth || 896, lh = opts.lookHeight || 560;
				const flagged = [ ...scale.findings.map( ( f ) => f.objects[ 0 ] ), ...placement.findings.map( ( f ) => f.objects[ 0 ] ), ...flicker.findings.filter( ( f ) => f.kind === 'coplanar' ).map( ( f ) => f.objects[ 0 ] ) ];
				const sheet = a.views === false || opts.lookViews === false ? null : lookTiles( vp, flagged, { width: lw, height: lh } );
				const image = sheet ? vp.captureViews( sheet.tiles, { width: sheet.width, height: sheet.height } ) : vp.capture( { width: lw, height: lh } );
				// The object list is for finding things in the picture, not an inventory: top-level objects only, 40 at most
				// (measured: 172 objects made every look cost about 8,400 tokens to read; get_scene has the full list).
				const top = new Set( vp.contentRoots().map( ( o ) => o.name ).filter( Boolean ) );
				const allObjs = sceneSummary( vp, 400 ).objects.filter( ( o ) => o.world_box && top.has( o.name ) ).map( ( o ) => ( { name: o.name, world_box: o.world_box, color: o.color } ) );
				const objs = allObjs.slice( 0, LOOK_OBJECTS );
				const backdrop = a.frame !== false && ! a.camera_position && ! a.camera_target ? vp.backdrops?.() || [] : [];
				const note = backdrop.length ? { framing: `left ${ backdrop.join( ', ' ) } out of the framing: it wraps around the scene like a sky, so the camera stays inside it` } : {};
				const sv = vp.subjectView?.(), warnings = [];
				// A shot often crops things on purpose, so "outside the camera view" is not a warning here (the guide covers it).
				const unseen = notInPicture( vp, 20 ).filter( ( u ) => u.why !== 'outside the camera view' ).slice( 0, 5 );
				if ( unseen.length ) warnings.push( `In the scene but not in this picture: ${ unseen.map( ( u ) => `${ u.name } (${ u.why })` ).join( '; ' ) }. Guide: why-invisible.` );
				if ( sv && sv.share < 0.25 ) warnings.push( `The subject fills only ${ Math.round( sv.share * 100 ) }% of the picture. For the hero shot put the camera low (2-4 m) and closer, so subject_share is 0.4 to 0.6.` );
				if ( sv && sv.share > 0.85 ) warnings.push( `The subject fills ${ Math.round( sv.share * 100 ) }% of the picture and is probably cut off at the edges: move the camera back until subject_share is 0.4 to 0.6.` );
				if ( sv && sv.share >= 0.25 && sv.share <= 0.85 && ! sv.fog_hides ) note.framing_check = 'ok: the subject is well in the picture, no need to move the camera again';
				if ( sv && sv.fog_hides ) warnings.push( `The fog hides the subject: the camera is ${ sv.distance } m away. Move closer, or push scene.fog.near and far out (far at least 3x the camera distance).` );
				if ( ! flicker.ok ) warnings.push( `Flicker (z-fighting): ${ flicker.findings.length } cause${ flicker.findings.length > 1 ? 's' : '' }, listed in "flicker". Call look with fix_flicker: true to apply the fixes; if a script builds these objects or sets the camera, make the same change in the script.` );
				if ( ! placement.ok ) warnings.push( `Placement: ${ placement.findings.length } object${ placement.findings.length > 1 ? 's are' : ' is' } in the wrong place, listed in "placement". Call look with fix_placement: true for the floating and sunk ones, move the others with game.beside or game.placeOn, and make the same change in the script that builds them. If one is meant, add a line "Intended: <name>, <why>" to your progress note.` );
				// The same list three looks running: the model is going in circles (measured in a live run: 15 looks on one finding).
				if ( ! scale.ok ) warnings.push( `Scale: ${ scale.findings.length } object${ scale.findings.length > 1 ? 's do' : ' does' } not fit real sizes, listed in "scale". Call look with fix_scale: true to resize them, and use the same sizes in the script (game.size('door') gives the usual size).` );
				const sig = [ ...scale.findings.map( ( f ) => f.kind + f.objects[ 0 ] ), ...placement.findings.map( ( f ) => f.kind + f.objects[ 0 ] ), ...flicker.findings.map( ( f ) => f.kind + f.objects.join() ) ].join( '|' ), rep = vp.lookRepeat ??= { sig: '', n: 0 };
				if ( sig && sig === rep.sig ) rep.n ++; else { rep.sig = sig; rep.n = sig ? 1 : 0; }
				if ( rep.n >= 3 ) warnings.push( `The last ${ rep.n } looks listed the same findings. Looking again will not change them: apply the fix written after each one, or if it is meant add the line "Intended: <name>, <why>" to your progress note, then go on with the plan.` );
				if ( sheet ) note.picture = `one picture: the main view on top; under it, left to right: ${ sheet.views.slice( 1 ).join( ', ' ) }`;
				return { text: JSON.stringify( { camera: cameraPose( vp ), ...note, ...( sv ? { subject_share: sv.share } : {} ), ...( warnings.length ? { warnings } : {} ), ...( flickerFixed?.length ? { flicker_fixed: flickerFixed } : {} ), ...( flicker.ok ? {} : { flicker: flicker.lines } ),
					...( placementFixed?.length ? { placement_fixed: placementFixed.slice( 0, 20 ) } : {} ), ...( placement.ok ? {} : { placement: placement.lines } ),
					...( scaleFixed?.length ? { scale_fixed: scaleFixed } : {} ), ...( scale.ok ? {} : { scale: scale.lines } ), objects: objs,
					...( allObjs.length > objs.length ? { objects_more: `${ allObjs.length - objs.length } more top-level objects not listed: get_scene has them all` } : {} ) } ), image };

			},
		},

		{
			name: 'game',
			icon: 'pi-play',
			label: ( a ) => ( { play: 'Pressing play', stop: 'Stopping play mode', press: `Playtesting: pressing ${ ( a.keys || [] ).join( ' + ' ) || 'keys' }`, playtest: `Playing the game (${ ( a.steps || [] ).length } moves)`, controls: 'Checking the controls', live: 'Starting to play the game', act: `Playing: ${ a.move?.note || ( a.move?.keys || a.keys || [] ).join( ' + ' ) || ( a.move?.click || a.click ? 'click' : a.move?.look || a.look ? 'looking around' : 'waiting' ) }`, export: 'Exporting the game' } )[ a.action ] || 'Play mode',
			description: 'Play mode and export. play: start the game (game.playing = true, game.onPlay callbacks run, orbit controls off). press: while playing, hold keys for `seconds`, then get a picture back. playtest: PLAY YOUR OWN GAME like a player: a list of moves (keys, clicks, mouse-look, waits); you get one strip of numbered pictures (one after each move), your `watch` values after each move, the on-screen HUD text, console errors and frames per second. Use it after every gameplay stage to check that controls, goals and scoring really work, then fix what you saw. live + act: really PLAY it, move by move: live shows the current frame (game time freezes while you think), each act runs one move and shows the next frame with your watch values and the HUD. Use it to play a level, find a bug, or check that it is fun. stop ends it. controls: the controls check: presses every action like a player (W A S D, mouse, gamepad sticks, jump) and checks what happens on screen (W moves the hero up the screen, D right, mouse or stick right turns the view right, stick up looks up, jump goes up). Run it after the camera and controls stage and after any change to movement; fix what it reports (read the controls guide) until it passes. stop: leave play mode. export: save the scene plus all game scripts as one standalone HTML file that runs offline; returns its link.',
			parameters: {
				type: 'object',
				properties: {
					action: { type: 'string', enum: [ 'play', 'stop', 'press', 'playtest', 'controls', 'live', 'act', 'export' ] },
					move: { type: 'object', description: 'act: one move, same form as a playtest step, e.g. {"keys":["w"],"seconds":0.5} or {"click":[0.5,0.4]} or {"look":[-150,0]}.' },
					steps: { type: 'array', description: 'playtest: up to 8 moves, played in order. Each: { "keys": ["w","space"], "seconds": 1 } holds keys; { "click": [0.5, 0.5] } clicks at that point of the view (0 to 1); { "look": [dx, dy] } moves the mouse by pixels (mouse-look); { "wait": 1 } just waits; { "meet": "Anna" } takes the player to a person of game.people, looks at them and says how they reacted; { "ride": "car", "keys": ["w"], "seconds": 3 } takes the player to the nearest car (bike, plane ...), presses E and then holds the keys: the way to test driving, never move the player or a car for it. Add "note" to say what you expect.', items: { type: 'object' } },
					watch: { type: 'array', items: { type: 'string' }, description: 'playtest: JavaScript expressions read after every move, e.g. "byName(\'player\').position.y", "game.score". Same scope as run_js.' },
					keys: { type: 'array', items: { type: 'string' }, description: 'press: key names, e.g. "w", "a", "space", "shift", "e", "arrowup".' },
					seconds: { type: 'number', description: 'press: how long to hold them (default 1, max 10).' },
					title: { type: 'string', description: 'export: the game title (also the file name).' },
				},
				required: [ 'action' ],
			},
			async run( a ) {

				// moves are for the game: with the main menu still open nothing would happen, and a model looks for the fault in its own code
				const pastMenu = ( keys, click ) => ( ! click && ! ( keys || [] ).some( ( k ) => /^(enter|return|esc|escape|arrow\w+|up|down|left|right)$/i.test( k ) ) && vp.gameApi?.shell?.begin?.() ? { menu: 'The main menu was open. Play was pressed first, as a player does.' } : {} );
				const state = () => ( { playing: vp.game.playing, scripts: [ ...vp.game.scripts.keys() ] } );
				if ( a.action === 'play' ) { vp.play( true ); return { text: JSON.stringify( { ok: true, ...state() } ) }; }
				if ( a.action === 'stop' ) { vp.play( false ); return { text: JSON.stringify( { ok: true, ...state() } ) }; }
				if ( a.action === 'press' ) {

					if ( ! vp.game.playing ) vp.play( true );
					const names = { space: ' ', spacebar: ' ', esc: 'Escape', escape: 'Escape', enter: 'Enter', shift: 'Shift', arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
					const keys = ( a.keys || [] ).map( ( k ) => names[ String( k ).toLowerCase() ] || String( k ) );
					const fire = ( type, key ) => window.dispatchEvent( new KeyboardEvent( type, { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, bubbles: true } ) );
					const n0 = consoleLines.length, menu = pastMenu( a.keys );
					for ( const k of keys ) fire( 'keydown', k );
					await new Promise( ( r ) => setTimeout( r, Math.min( 10, Math.max( 0.1, + a.seconds || 1 ) ) * 1000 ) );
					for ( const k of keys ) fire( 'keyup', k );
					const image = vp.capture( { width: opts.lookWidth || 896, height: opts.lookHeight || 560 } );
					const cam = cameraCheck( vp );
					return { text: JSON.stringify( { ok: true, ...menu, ...state(), held: keys, ...( vp.people?.all.length ? { people: vp.people.report() } : {} ), new_console: consoleLines.slice( n0 ).slice( - 15 ), ...( cam ? { camera_check: cam } : {} ) } ), image };

				}

				const canvas = vp.renderer.domElement;
				const watch = ( Array.isArray( a.watch ) ? a.watch : a.action === 'act' ? vp.liveWatch || [] : [] ).slice( 0, 6 );
				if ( a.action === 'live' ) vp.liveWatch = watch;
				const read = async () => {

					const out = {};
					for ( const ex of watch ) {

						try {

							let v = await runCode( vp, 'return (' + ex + ')' );
							if ( v && typeof v === 'object' && 'x' in v && 'y' in v ) v = [ v.x, v.y, v.z ].filter( ( n ) => n !== undefined ).map( ( n ) => + Number( n ).toFixed( 2 ) );
							v = brief( v ); const text = typeof v === 'object' && v ? JSON.stringify( v ) : v; if ( typeof text === 'string' && text.length > 3000 ) v = text.slice( 0, 3000 ) + ' ... (more left out: watch one value of it)';
							out[ ex ] = v === undefined ? 'undefined' : typeof v === 'number' ? + v.toFixed( 3 ) : v;

						} catch ( e ) { out[ ex ] = 'error: ' + ( e.message || e ); }

					}

					return out;

				};
				const mouse = ( type, x, y, extra = {} ) => {

					const r = canvas.getBoundingClientRect();
					const init = { clientX: r.left + x * r.width, clientY: r.top + y * r.height, bubbles: true, button: 0, buttons: type === 'mouseup' || type === 'pointerup' ? 0 : 1, ...extra };
					const E = type.startsWith( 'pointer' ) ? PointerEvent : MouseEvent;
					canvas.dispatchEvent( new E( type, init ) ); document.dispatchEvent( new E( type, init ) );

				};
				// one move: keys held for `seconds`, a click, mouse-look or a wait; returns what happened during it
				const doMove = async ( st = {} ) => {

					const c0 = consoleLines.length, menu = st.keys?.length || st.meet || st.ride || st.look ? pastMenu( st.keys, st.click ) : {}; if ( menu.menu ) await new Promise( ( r ) => setTimeout( r, 150 ) );
					let fps = 0, running = true;
					const count = () => { if ( running ) { fps ++; requestAnimationFrame( count ); } };
					requestAnimationFrame( count );
					const t0 = performance.now();
					if ( st.click ) {

						const [ x, y ] = st.click;
						for ( const t of [ 'pointerdown', 'mousedown' ] ) mouse( t, x, y );
						await new Promise( ( r ) => setTimeout( r, 80 ) );
						for ( const t of [ 'pointerup', 'mouseup', 'click' ] ) mouse( t, x, y );

					}

					if ( st.look ) {

						const [ dx, dy ] = st.look, n = 10;
						for ( let k = 0; k < n; k ++ ) { mouse( 'pointermove', 0.5, 0.5, { movementX: dx / n, movementY: dy / n, buttons: 0 } ); mouse( 'mousemove', 0.5, 0.5, { movementX: dx / n, movementY: dy / n, buttons: 0 } ); await new Promise( ( r ) => setTimeout( r, 16 ) ); }

					}

					const meeting = st.meet ? await walkUpTo( vp, String( st.meet ), ( dx ) => { for ( const t of [ 'pointermove', 'mousemove' ] ) mouse( t, 0.5, 0.5, { movementX: dx, movementY: 0, buttons: 0 } ); } ) : null;
					let rode = null; if ( st.ride ) { const drawn = async ( n ) => { const f0 = vp.game.frameNo, end = performance.now() + 8000; while ( vp.game.frameNo < f0 + n && performance.now() < end ) await new Promise( ( r ) => setTimeout( r, 20 ) ); }; await drawn( 2 ); await stepUpTo( vp, st.ride ); await drawn( 3 ); fireKey( 'keydown', 'e' ); await drawn( 3 ); fireKey( 'keyup', 'e' ); await drawn( 3 ); rode = vp.gameApi.riding.now?.kind || ''; }
					if ( st.meet ) st = { wait: 4, ...st };
					const keys = ( st.keys || [] ).map( keyName );
					for ( const k of keys ) fireKey( 'keydown', k );
					const secs = Math.min( 5, Math.max( 0.1, + ( st.seconds ?? st.wait ?? ( keys.length ? 1 : 0.3 ) ) ) );
					await new Promise( ( r ) => setTimeout( r, secs * 1000 ) );
					for ( const k of keys ) fireKey( 'keyup', k );
					running = false;
					const s = ( performance.now() - t0 ) / 1000;
					return { ...menu, ...( meeting ? { met: meeting.after() } : {} ), ...( rode === null ? {} : { rode: rode ? `The player got in: ${ rode }.${ tripSaid( vp.gameApi.riding.now, keys.length ) }` : `E beside the ${ st.ride } did nothing.` } ), what: st.note || [ st.meet ? 'meet ' + st.meet : '', st.ride ? 'ride ' + st.ride : '', keys.length ? 'hold ' + keys.join( '+' ) + ' ' + secs + 's' : '', st.click ? 'click ' + st.click : '', st.look ? 'look ' + st.look : '', ! keys.length && ! st.click && ! st.look && ! st.meet ? 'wait ' + secs + 's' : '' ].filter( Boolean ).join( ', ' ),
						fps: Math.round( fps / s ), errors: consoleLines.slice( c0 ).filter( ( l ) => /^\[(error|warn)\]/.test( l ) ).slice( - 3 ) };

				};

				// Live play: the model looks, decides and acts one move at a time; game time is frozen while it thinks.
				if ( a.action === 'live' ) {

					if ( ! vp.game.playing ) vp.play( true );
					vp.game.frozen = true;
					const image = vp.capture( { width: 768, height: 480 } );
					return { text: JSON.stringify( { ok: true, live: true, note: 'Game time is frozen while you think. Send one move at a time with action "act"; stop ends live play.', values: await read(), hud: hudText() } ), image };

				}

				if ( a.action === 'act' ) {

					if ( ! vp.game.playing ) vp.play( true );
					const st = a.move || { keys: a.keys, seconds: a.seconds, click: a.click, look: a.look, wait: a.wait, note: a.note };
					vp.game.frozen = false;
					let m;
					try {

						m = await doMove( st );
						// the game sees the keys go up before time stops, or it takes the next press of the same key for one long hold
						for ( const f0 = vp.game.frameNo, end = performance.now() + 3000; vp.game.frameNo < f0 + 3 && performance.now() < end; ) await new Promise( ( r ) => setTimeout( r, 15 ) );

					} finally { vp.game.frozen = true; }
					const image = vp.capture( { width: 768, height: 480 } );
					const cam = cameraCheck( vp );
					return { text: JSON.stringify( { ok: true, ...m, values: await read(), hud: hudText(), ...( cam ? { camera_check: cam } : {} ) } ), image };

				}

				const stand = () => vp.placeholder();
				if ( a.action === 'controls' ) {

					// Press every action and check the screen-space result (js/controls-check.js). The hero is put back afterwards.
					let mode = playMode( vp );
					if ( mode === 'scene' ) return JSON.stringify( { ok: true, skipped: 'scene mode has no controls' } );
					const was = vp.game.playing;
					if ( ! was ) vp.play( true );
					const hero = findHero( vp.scene );
					const saved = hero && { p: hero.position.clone(), r: hero.rotation.clone() };
					if ( document.activeElement && document.activeElement !== document.body ) document.activeElement.blur?.(); // keys must reach the game, not the chat box
					const n0 = consoleLines.length;
					const r = await controlsCheck( { THREE, scene: vp.scene, camera: vp.camera, hero, mode, invertY: !! vp.gameApi?.input?.invertY, inMenu: () => !! vp.gameApi?.pad?.().inMenu } );
					if ( saved ) { hero.position.copy( saved.p ); hero.rotation.copy( saved.r ); }
					if ( ! was ) vp.play( false ); // or the next playtest starts in the middle of this run, with its clock half gone
					return JSON.stringify( { ok: r.ok, mode, ...stand(), passed: `${ r.passed ?? 0 }/${ r.of ?? 0 }`, actions: r.actions.map( ( x ) => `${ x.ok ? 'ok' : 'WRONG' } ${ x.action }: ${ x.observed }` ),
						...( r.menus ? { menus: `got through ${ r.menus } menu${ r.menus > 1 ? 's' : '' } with A, like a player` } : {} ),
						...( r.ok ? {} : { problems: r.problems, fix: 'Read the controls guide (skill "controls"): take every input from game.actions() and move with game.moveVector(camera). Then run controls again.' } ),
						new_errors: consoleLines.slice( n0 ).filter( ( l ) => /^\[error\]/.test( l ) ).slice( - 4 ) } );

				}
				if ( a.action === 'playtest' ) {

					const fresh = ! vp.game.playing; if ( fresh ) vp.play( true );
					const steps = ( Array.isArray( a.steps ) ? a.steps : [] ).slice( 0, 8 );
					if ( ! steps.length ) throw new Error( 'playtest needs steps, e.g. [{"keys":["w"],"seconds":2},{"keys":["space"],"seconds":0.5}]' );
					const n0 = consoleLines.length;
					const log = [ { step: 0, what: 'start', values: await read(), hud: hudText() } ];
					const frames = [];
					let camChecks = null, away = null;
					if ( fresh ) await new Promise( ( r ) => setTimeout( r, 150 ) );
					if ( fresh && playMode( vp ) === 'first-person' ) { away = startsAway( THREE, vp.scene, vp.camera, findHero( vp.scene ) ); }
					for ( let i = 0; i < steps.length; i ++ ) {

						const m = await doMove( steps[ i ] || {} );
						frames.push( vp.capture( { width: 384, height: 240 } ) );
						const cam = cameraCheck( vp );
						log.push( { step: i + 1, what: m.what, values: await read(), hud: hudText(), fps: m.fps, errors: m.errors, ...( m.met ? { met: m.met } : {} ), ...( m.rode ? { rode: m.rode } : {} ), ...( cam && ! cam.ok ? { camera_problems: cam.problems } : {} ) } );
						if ( cam ) ( camChecks ??= [] ).push( cam.ok );

					}

					// drop repeated HUD text to keep the result short
					for ( let i = log.length - 1; i > 0; i -- ) if ( log[ i ].hud === log[ i - 1 ].hud ) delete log[ i ].hud;
					const image = await tileImages( frames );
					const camera_check = cameraVerdict( camChecks, MODE_GUIDES[ playMode( vp ) ] ), folk = vp.people?.all || [], alone = folk.length && ! steps.some( ( s ) => s?.meet ) && ! folk.some( ( p ) => p.did?.noticed || p.did?.greeted );
					return { text: JSON.stringify( { ok: true, playing: vp.game.playing, ...stand(), ...( away ? { start_view: away } : {} ), ...( camera_check ? { camera_check } : {} ), moves: log, ...( vp.people?.all.length ? { people: vp.people.report() } : {} ), ...vp.silentStreet(), ...( alone ? { people_note: `The player did not come near anybody (they notice within 7 m), so nothing is wrong. To see a meeting, play a move { "meet": "${ folk[ 0 ].name }" }: it takes the player to them.` } : {} ), all_errors: consoleLines.slice( n0 ).filter( ( l ) => /^\[error\]/.test( l ) ).slice( - 6 ), picture: 'one numbered frame per move, left to right, top to bottom' } ), image };

				}

				if ( a.action === 'export' ) {

					const title = a.title || 'three.js game';
					const html = await buildStandaloneHTML( vp, { title } );
					const r = await fetch( '/api/export?name=' + encodeURIComponent( title ), { method: 'POST', headers: { 'Content-Type': 'text/html' }, body: html } ).then( ( x ) => x.json() );
					if ( ! r.ok ) throw new Error( r.error || 'export failed' );
					return { text: JSON.stringify( { ok: true, file: r.file, url: r.url, bytes: html.length, scripts: state().scripts, ...( creditsOf( vp ).lines.length ? { credits: 'The makers of the models, clips and sounds are named inside the game, under Credits.' } : {} ), ...( vp.soundsLeft?.length ? { sounds_left_out: vp.soundsLeft } : {} ), ...exportedCast( vp ) } ) };

				}

				throw new Error( 'action must be play, stop, press or export' );

			},
		},

		{
			name: 'docs',
			icon: 'pi-book',
			label: ( a ) => a.name ? `Reading the three.js docs: ${ a.name }` : `Searching the three.js docs for "${ a.query || '' }"`,
			description: 'The official three.js r188 documentation, its official examples and its manual. Pass query (words) to find pages, then name (e.g. "LatheGeometry", "webgl_shaders_ocean", "manual: fog") to read one; add focus (a property, function or topic) to see just that part. Use it whenever you are unsure of a class, a constructor argument or a property, and to see how three.js itself does water, sky, bloom, outlines, text or physics (kind "example"). Pages marked WebGPU only, and node/TSL classes, need the WebGPU renderer, which this viewport does not use.',
			parameters: { type: 'object', properties: {
				query: { type: 'string', description: 'What to look for, e.g. "rounded box", "spotlight shadow", "ocean sky bloom".' },
				kind: { type: 'string', enum: [ 'all', 'api', 'example', 'manual' ], description: 'Optional: search only class pages (api), official examples or the manual.' },
				name: { type: 'string', description: 'A page name from a search result.' },
				focus: { type: 'string', description: 'Optional: a property or topic inside the page.' },
			} },
			async run( a ) {

				const u = a.name ? `/api/docs?name=${ encodeURIComponent( a.name ) }&focus=${ encodeURIComponent( a.focus || '' ) }` : `/api/docs?q=${ encodeURIComponent( a.query || '' ) }&kind=${ encodeURIComponent( a.kind || '' ) }`;
				const r = await ( await fetch( u ) ).json();
				return { text: r.text ? `three.js r188 ${ r.kind === 'example' ? 'official example' : r.kind === 'manual' ? 'manual' : 'docs' }: ${ r.name }\n\n${ r.text }` : JSON.stringify( r ) };

			},
		},

		{
			name: 'layout',
			icon: 'pi-map',
			label: () => 'Laying out the scene',
			description: 'Plan a scene with several areas as zones on a map before building: land and water first, then what stands on them. Returns what cannot work (a house on water, two houses on one spot). The user sees the map in the Plan card. Scripts read a zone with game.zone(name): { x, z, w, d, y, center, area } (area fits game.scatter).',
			parameters: { type: 'object', properties: { zones: { type: 'array', description: 'Every zone: name, kind (grass, water, sand, plaza, road, building, dock, trees, boat), x and z of its middle, w (along x) and d (along z) in metres, y = height of its top for land and water.',
				items: { type: 'object', properties: { name: { type: 'string' }, kind: { type: 'string' }, x: { type: 'number' }, z: { type: 'number' }, w: { type: 'number' }, d: { type: 'number' }, y: { type: 'number' } }, required: [ 'name', 'kind', 'x', 'z', 'w', 'd' ] } } }, required: [ 'zones' ] },
			run( a ) {

				const city = ! vp.scene.children.some( ( o ) => o.userData.place ) && namedPlace( vp.request ); if ( city ) return { text: JSON.stringify( { ok: false, problems: [ `${ city } is a real place, so its streets and buildings are not laid out by hand. Call real_place({ where: "..." }) now (another place than the listed ones: with lat and lon). It builds them from the map and returns where people, cars, trees and lamps go. No layout is needed after it.` ] } ) };
				const r = checkLayout( a.zones );
				if ( ! r.zones.length ) return { text: JSON.stringify( { ok: false, problems: r.problems.length ? r.problems : [ 'no zones given' ] } ) };
				vp.layout = { zones: r.zones, map: drawLayout( r.zones ), problems: r.problems.length };
				return { text: JSON.stringify( { ok: ! r.problems.length, zones: r.zones.length, ...( r.problems.length ? { problems: r.problems.slice( 0, 12 ), next: 'Send layout again with these fixed, then build.' }
					: { next: 'Build each zone where the layout says: game.zone(name) gives its x, z, w, d, y and area.', ...modelsFirst( vp ) } ) } ) };

			},
		},

		{
			name: 'progress',
			icon: 'pi-list-check',
			label: () => 'Updating the build plan',
			description: 'Replace your progress note (markdown): the goal, stages with [x] done / [ ] not done, the current stage, known bugs, key object and script names. Keep it short. It is what you continue from if the conversation is compacted. Ticking a stage runs the placement and flicker checks: with open findings the stage stays open until they are fixed or marked "Intended: <name>, <why>".',
			parameters: { type: 'object', properties: { text: { type: 'string', description: 'The whole note.' } }, required: [ 'text' ] },
			run( a ) {

				const old = parsePlan( vp.progress || '' ), before = old.done;
				if ( ! vp.progress ) vp.game.effectNotes = vp.game.realNotes = 0; // a new build
				vp.progress = String( a.text || '' ).slice( 0, 8000 );
				// A stage was ticked: run the scripted checks and hand back only what is new since the last check.
				let check = null;
				const now = parsePlan( vp.progress );
				if ( now.done > before ) {

					const c = sceneChecks( vp );
					// Stage gate: a stage with open findings is not ticked. The way out is to fix them, or to say in the note
					// that one is meant ("Intended: <name>, <why>"). After two refusals of the same stage the tick is accepted
					// with the findings still listed, so a wrong finding cannot hold a build for ever.
					const newly = now.stages.map( ( s, i ) => ( s.done && ! old.stages[ i ]?.done ? i : - 1 ) ).filter( ( i ) => i >= 0 );
					if ( c.all.length && opts.stageGate !== false && newly.length ) {

						const gate = vp.stageGate ??= { key: '', n: 0 }, key = newly.join( ',' ) + '/' + now.stages.length;
						if ( gate.key !== key ) { gate.key = key; gate.n = 0; }
						if ( ++ gate.n <= 2 ) {

							vp.progress = untick( vp.progress, newly );
							return { text: JSON.stringify( { ok: false, saved_chars: vp.progress.length, stage_not_ticked: newly.map( ( i ) => now.stages[ i ].text ),
								findings: c.all.slice( 0, 12 ).map( ( f ) => f.line ), ...( c.all.length > 12 ? { more: c.all.length - 12 } : {} ),
								how: 'The note is saved with this stage still open. Fix the findings (look with fix_placement: true and fix_flicker: true, or game.placeOn, game.stack, game.beside), or for one that is meant add a line "Intended: <name>, <why>" to the note. Then tick the stage again.' } ) };

						}
						return { text: JSON.stringify( { ok: true, saved_chars: vp.progress.length, stage_check: { accepted_with_open: c.all.length, findings: c.all.slice( 0, 12 ).map( ( f ) => f.line ), note: 'Ticked with these still open. Name them under "Known bugs" in the note.' } } ) };

					}
					check = c.fresh.length ? { new_findings: c.fresh.slice( 0, 12 ).map( ( f ) => f.line ), ...( c.fresh.length > 12 ? { more: c.fresh.length - 12 } : {} ), open_in_all: c.all.length,
						next: 'Fix these before the next stage: look with fix_placement / fix_flicker, or game.placeOn, game.stack, game.beside. A finding that is meant: add "Intended: <name>, <why>" to this note.' }
						: { new_findings: [], open_in_all: c.all.length };

				}
				const ready = effectsNote( vp, vp.progress );
				return { text: JSON.stringify( { ok: true, saved_chars: vp.progress.length, ...( ready ? { ready_made: ready } : {} ), ...( check ? { stage_check: check } : {} ) } ) };

			},
		},

		{
			name: 'read_console',
			icon: 'pi-info-circle',
			label: () => 'Checking for errors',
			description: 'The page console: errors and warnings (newest last), including errors thrown inside onFrame animations, each kind with a one-line fix. Read it when something does not appear or an animation stops. Guides: errors, why-invisible.',
			parameters: { type: 'object', properties: { clear: { type: 'boolean', description: 'Empty the log after reading.' } } },
			run( a ) {

				const lines = consoleLines.slice( - 40 );
				if ( a.clear ) consoleLines.length = 0;
				return { text: lines.length ? withHints( lines ).join( '\n' ) : '(no errors or warnings)' }; // each kind of error gets one "fix:" line (js/error-hints.js)

			},
		},

		{
			name: 'scene_diff',
			icon: 'pi-arrows-h',
			label: () => 'Checking what changed',
			description: 'What changed in the scene since the last scene_diff call: objects added, removed, moved, turned, resized, recoloured or hidden. Much shorter than get_scene: use it after a run_js to confirm the change did what you meant. The first call just remembers the scene.',
			parameters: { type: 'object', properties: {} },
			run() {

				const now = new Map();
				for ( const o of sceneSummary( vp, 2000 ).objects ) if ( o.name && o.name !== '(unnamed)' ) now.set( o.name, { p: o.position, r: o.rotation_deg || [ 0, 0, 0 ], s: o.scale || [ 1, 1, 1 ], c: o.color || '', v: o.visible !== false, par: o.parent || '' } );
				const old = vp.diffBase; vp.diffBase = now;
				if ( ! old ) return { text: JSON.stringify( { remembered: now.size, note: 'Scene remembered. Call scene_diff again after your next change.' } ) };
				const far = ( a, b, eps ) => a.some( ( v, i ) => Math.abs( v - b[ i ] ) > eps );
				const added = [], removed = [], changed = [];
				for ( const [ n, a ] of now ) {

					const b = old.get( n );
					if ( ! b ) { added.push( n ); continue; }
					const d = {};
					if ( far( a.p, b.p, 0.005 ) ) d.moved = { from: b.p, to: a.p };
					if ( far( a.r, b.r, 0.5 ) ) d.turned = { from: b.r, to: a.r };
					if ( far( a.s, b.s, 0.005 ) ) d.resized = { from: b.s, to: a.s };
					if ( a.c !== b.c ) d.colour = { from: b.c, to: a.c };
					if ( a.v !== b.v ) d.visible = a.v;
					if ( a.par !== b.par ) d.parent = { from: b.par || 'scene', to: a.par || 'scene' };
					if ( Object.keys( d ).length ) changed.push( { name: n, ...d } );

				}

				for ( const n of old.keys() ) if ( ! now.has( n ) ) removed.push( n );
				const cap = ( l ) => ( l.length > 40 ? [ ...l.slice( 0, 40 ), `(+${ l.length - 40 } more)` ] : l );
				const out = { added: cap( added ), removed: cap( removed ), changed: cap( changed ) };
				if ( ! added.length && ! removed.length && ! changed.length ) return { text: JSON.stringify( { nothing_changed: true, objects: now.size, note: 'No named object was added, removed, moved or restyled since the last call. If you expected a change, read_console.' } ) };
				for ( const k of Object.keys( out ) ) if ( ! out[ k ].length ) delete out[ k ];
				return { text: JSON.stringify( out ) };

			},
		},

		{
			name: 'perf_check',
			icon: 'pi-gauge',
			label: () => 'Measuring speed',
			description: 'How fast the scene draws: frames per second (average and the slow 5%), draw calls, triangles, and the five heaviest objects. Use it when the user says it is slow or after adding many objects. Guide: many-things.',
			parameters: { type: 'object', properties: { seconds: { type: 'number', description: 'How long to measure, default 1.5.' } } },
			async run( a ) {

				const secs = Math.max( 0.3, Math.min( 5, + a.seconds || 1.5 ) ), times = await drawnFrames( secs * 1000 ), seen = times.length > 1;
				times.sort( ( x, y ) => x - y );
				const avg = times.reduce( ( n, v ) => n + v, 0 ) / Math.max( 1, times.length ), p95 = times[ Math.min( times.length - 1, Math.floor( times.length * 0.95 ) ) ] || avg;
				const info = vp.renderer.info.render, heavy = [];
				for ( const o of vp.contentRoots() ) {

					let tris = 0, meshes = 0;
					o.traverse( ( m ) => { if ( m.isMesh && m.geometry ) { meshes ++; const g = m.geometry, n = g.index ? g.index.count : g.attributes.position?.count || 0; tris += n / 3 * ( m.isInstancedMesh ? m.count : 1 ); } } );
					if ( meshes ) heavy.push( { name: o.name || '(unnamed)', triangles: Math.round( tris ), meshes } );

				}

				heavy.sort( ( x, y ) => y.triangles - x.triangles );
				const fps = Math.round( 1000 / avg ), slow = Math.round( 1000 / p95 ), meshTotal = heavy.reduce( ( n, h ) => n + h.meshes, 0 );
				const out = { ...( seen ? { fps, fps_slowest_5_percent: slow } : { not_measured: 'The window is covered or minimised, so nothing is being drawn and the speed cannot be measured now. Do not repeat this check; judge by the counts below.' } ), frames_measured: times.length, draw_calls: info.calls, triangles: info.triangles, meshes: meshTotal, heaviest: heavy.slice( 0, 5 ) };
				const tips = [];
				if ( info.calls > 300 || meshTotal > 300 ) tips.push( 'Over 300 separate meshes: draw repeated things as one InstancedMesh (guide: many-things).' );
				if ( info.triangles > 1500000 ) tips.push( 'Over 1.5 million triangles: use fewer segments on round shapes, or lighter models.' );
				if ( heavy[ 0 ] && heavy[ 0 ].triangles > info.triangles * 0.5 && info.triangles > 300000 ) tips.push( `${ heavy[ 0 ].name } is more than half of all triangles.` );
				if ( seen && ! tips.length && fps < 30 ) tips.push( 'Few objects but slow: look at shadows (smaller shadow map, fewer lights that cast shadows) and post effects.' );
				if ( tips.length ) out.tips = tips;
				out.note = 'Measured in this panel window; a hidden or headless window draws slower than the user\'s screen.';
				return { text: JSON.stringify( out ) };

			},
		},

		{
			name: 'skill',
			icon: 'pi-book',
			label: ( a ) => `Reading the ${ human( a.name ) } guide`,
			description: 'Load a guide from the skills index in your instructions (how-tos, recipes, the three.js API). Read the matching one before building something you are unsure about.',
			parameters: { type: 'object', properties: { name: { type: 'string' } }, required: [ 'name' ] },
			async run( a ) {

				const list = await skills();
				const k = list.find( ( x ) => x.name === a.name ) || list.find( ( x ) => x.name.includes( String( a.name || '' ).toLowerCase() ) );
				if ( ! k ) throw new Error( `No skill "${ a.name }". Skills: ${ list.map( ( x ) => x.name ).join( ', ' ) }` );
				const r = await fetch( '/api/skills/' + encodeURIComponent( k.name ) ).then( ( x ) => x.json() );
				return { text: `# skill: ${ k.name }\n${ r.text }` };

			},
		},

	];

	return tools;

}

/**
 * make_prop: one prop modelled by Sculta, an optional program the user installs (sculta.mjs runs it). The tool is
 * only in the list when the server found it. opts.settings() gives the model server; opts.grammar is true when
 * that server applies grammars (then a plain `brief` can be turned into a program the grammar keeps well-formed).
 */
export function scultaTool( vp, opts = {} ) {

	const post = ( url, body ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );

	async function fromBrief( brief ) {

		const s = opts.settings?.() || {};
		const [ guide, g ] = await Promise.all( [ fetch( '/api/skills/sculta-props' ).then( ( r ) => r.json() ), fetch( '/api/sculta/grammar' ).then( ( r ) => r.json() ) ] );
		if ( ! g.grammar ) throw new Error( 'Sculta gave no grammar; pass `program` instead.' );
		const r = await post( '/llm/chat/completions?base=' + encodeURIComponent( s.base || '' ), {
			model: s.model || 'local', temperature: 0.2, max_tokens: 4000, grammar: g.grammar, chat_template_kwargs: { enable_thinking: false },
			messages: [ { role: 'system', content: guide.text + '\n\nReply with one complete program and nothing else.' }, { role: 'user', content: String( brief ) } ],
		} );
		const text = String( r.choices?.[ 0 ]?.message?.content || '' ).trim();
		if ( ! text ) throw new Error( 'The model wrote no program for that brief; pass `program` instead.' );
		return text;

	}

	return {
		name: 'make_prop',
		icon: 'pi-box',
		label: ( a ) => `Modelling the ${ human( a.name || 'prop' ) } with Sculta`,
		description: 'Model ONE prop with Sculta (curved, hollow or cut shapes: hulls, lamps, furniture, mugs, machine parts) and add it to the scene as one group named `name`, standing at the origin in metres. Read the guide `sculta-props` first: it has the rules and the language. Pass the whole program' + ( opts.grammar ? ', or a plain `brief` and the panel writes the program' : '' ) + '. On an error you get Sculta\'s own message: fix the program and call again. Then place the group with game.placeOn / game.beside and check with look.',
		parameters: {
			type: 'object',
			properties: {
				name: { type: 'string', description: 'Name for the new group, e.g. "Boat_1".' },
				program: { type: 'string', description: 'The complete Sculta program for this one prop.' },
				...( opts.grammar ? { brief: { type: 'string', description: 'Instead of program: what to build, with sizes in metres.' } } : {} ),
			},
			required: [ 'name' ],
		},
		async run( a ) {

			const name = String( a.name || '' ).trim();
			if ( ! name ) throw new Error( 'Give the prop a name.' );
			if ( findByName( vp, name ) ) throw new Error( `An object named "${ name }" already exists; pass a different name.` );
			let program = a.program;
			if ( ! program && a.brief && opts.grammar ) program = await fromBrief( a.brief );
			if ( ! program ) throw new Error( 'Pass `program`: the complete Sculta program for this prop.' );
			const r = await post( '/api/sculta/make', { program } );
			// Sculta's own words first, unchanged; then what they mean; then any notes it printed.
			if ( ! r.ok ) throw new Error( [ 'Sculta: ' + ( r.error || 'failed' ), r.hint, r.notes ].filter( Boolean ).join( '\n' ) + ( a.program ? '' : '\nProgram written from your brief:\n' + program ) );
			const bytes = Uint8Array.from( atob( r.glb ), ( c ) => c.charCodeAt( 0 ) );
			const gltf = await new GLTFLoader().parseAsync( bytes.buffer, '' ); // glTF is Y up and in metres, like the panel
			const root = gltf.scene;
			root.name = name;
			root.userData.source = 'sculta';
			root.userData.program = program;
			root.traverse( ( c ) => { if ( c.isMesh ) { c.castShadow = true; c.receiveShadow = true; } } );
			vp.scene.add( root );
			root.updateMatrixWorld( true );
			// The group's own origin becomes the middle of its base, wherever the program built it, so it stands on the
			// ground at the scene origin and the placement helpers move it by its foot.
			const b0 = new THREE.Box3().setFromObject( root ), c = b0.getCenter( new THREE.Vector3() );
			for ( const k of root.children ) k.position.sub( new THREE.Vector3( c.x, b0.min.y, c.z ) );
			root.updateMatrixWorld( true );
			const box = new THREE.Box3().setFromObject( root ), size = box.getSize( new THREE.Vector3() );
			const loose = looseParts( THREE, root ).map( ( f ) => { const l = looseLine( f, name ); return `${ l.problem }: ${ l.fix }`; } ); // before it grows in
			vp.added?.( root );
			const out = { ok: true, added: name, size_m: { width_x: r3( size.x ), height_y: r3( size.y ), depth_z: r3( size.z ) }, world_box: { min: vec( box.min ), max: vec( box.max ) }, parts: r.parts.map( ( p ) => p.name ), triangles: r.parts.reduce( ( n, p ) => n + ( p.tris || 0 ), 0 ) };
			if ( r.warnings?.length ) out.warnings = r.warnings;
			if ( r.notes ) out.sculta_notes = r.notes; // e.g. helper parts that were exported too, and how to hide them
			if ( ! a.program ) out.program = program;
			if ( loose.length ) out.not_attached = loose; // measured on the finished model, in panel axes (y up)
			out.next = ( loose.length ? 'A part is not attached (see not_attached): delete this group, fix the program and call make_prop again. ' : '' ) + 'It stands on the ground at the scene origin (its own origin is the middle of its base). Place it with game.placeOn or game.beside, then look.';
			return { text: JSON.stringify( out ) };

		},
	};

}

/** Triangles of a part in the scene, in mm with Z up, for the print checks and the STL. */
export function partTriangles( root ) {

	root.updateMatrixWorld( true );
	const back = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), out = [], k = root.userData.mm_per_unit;
	root.traverse( ( c ) => {

		if ( ! c.isMesh ) return;
		m.multiplyMatrices( back, c.matrixWorld );
		const pos = c.geometry.attributes.position, idx = c.geometry.index, count = ( idx || pos ).count;
		for ( let i = 0; i < count; i ++ ) { v.fromBufferAttribute( pos, idx ? idx.getX( i ) : i ).applyMatrix4( m ); out.push( v.x * k, - v.z * k, v.y * k ); }

	} );
	return out;

}

const SHOWN = 10; // a part is shown ten times its size (80 mm = 0.8 on the grid), so the camera and grid work as usual

/**
 * make_part (3D print mode): a real-size part from a recipe (js/cad.js) or a Sculta program in millimetres, checked for
 * printing and saved as an STL. The same name replaces the part, so changing a size is the same call again.
 */
export function partTool( vp, opts = {} ) {

	const bed = () => printerSize( opts.settings?.().bed );
	return {
		name: 'make_part',
		icon: 'pi-box',
		label: ( a ) => a.recipe || a.program ? `Designing the ${ human( a.name || 'part' ) }${ a.save ? ' and saving its STL' : '' }` : `Saving the ${ human( a.name || 'part' ) } as an STL`,
		description: 'Make ONE real-size part for a 3D printer and check it. Sizes are millimetres. Pass `recipe` with `sizes` (only the ones you want to change), or `program`: a Sculta program in mm, Z up, flat side on z = 0, for anything the recipes do not cover. Calling again with the same name replaces the part. The answer has the measured size and five checks (closed, fits the printer, flat on the bed, thinnest wall, supports). `save: true` also writes the STL file; name + save alone saves the part as it is. Guide: print-parts.\nRecipes:\n' + recipeList(),
		parameters: { type: 'object', properties: {
			name: { type: 'string', description: 'Name of the part, e.g. "Headphone hook".' },
			recipe: { type: 'string', enum: Object.keys( RECIPES ) },
			sizes: { type: 'object', description: 'For recipe: sizes in mm by name, e.g. {"width": 90, "wall": 2.4}.', additionalProperties: { type: 'number' } },
			text: { type: 'string', description: 'For the sign recipe: the words on it.' },
			color: { type: 'string', description: 'Colour on screen, e.g. "#d97757".' },
			program: { type: 'string', description: 'Instead of recipe: the whole Sculta program, in millimetres.' },
			save: { type: 'boolean', description: 'Also write the STL file.' },
		}, required: [ 'name' ] },
		async run( a ) {

			const name = String( a.name || '' ).trim();
			if ( ! name ) throw new Error( 'Give the part a name.' );
			const old = findByName( vp, name );
			if ( old && ! old.userData.mm_per_unit ) throw new Error( `An object named "${ name }" is already in the scene and is not a part; pass a different name.` );
			let root = old, sizes = null;
			if ( a.recipe || a.program ) {

				if ( a.recipe && a.program ) throw new Error( 'Pass recipe or program, not both.' );
				let program = a.program;
				if ( a.recipe ) ( { program, sizes } = recipeProgram( a.recipe, a.sizes, { text: a.text, color: a.color } ) );
				const r = await fetch( '/api/sculta/make', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { program, unit: 'mm' } ) } ).then( ( x ) => x.json() );
				if ( ! r.ok ) throw new Error( [ 'Sculta: ' + ( r.error || 'failed' ), r.hint, /multi-shell/.test( r.error || '' ) && 'Two pieces that must stay apart (a box and its lid) cannot be one shape: give each its own name without _ and lay them side by side, e.g. body = _box | mat(...) and lid = _lid | move(100, 0, 0) | mat(...). Or use recipe "box", which has a lid and compartments (columns, rows).', r.notes ].filter( Boolean ).join( '\n' ) );
				const gltf = await new GLTFLoader().parseAsync( Uint8Array.from( atob( r.glb ), ( c ) => c.charCodeAt( 0 ) ).buffer, '' );
				root = new THREE.Group(); root.name = name; root.add( gltf.scene );
				gltf.scene.name = name + ' (shape)'; gltf.scene.scale.setScalar( SHOWN );
				Object.assign( root.userData, { source: 'sculta', program, mm_per_unit: 1000 / SHOWN, recipe: a.recipe, sizes } );
				root.traverse( ( c ) => { if ( c.isMesh ) { c.castShadow = true; c.receiveShadow = true; } } );
				const b = new THREE.Box3().setFromObject( root ), c = b.getCenter( new THREE.Vector3() );
				gltf.scene.position.sub( new THREE.Vector3( c.x, b.min.y, c.z ) );
				root.userData.named = r.parts.length;

			} else if ( ! old ) throw new Error( 'There is no such part yet: pass recipe (with sizes) or program.' );
			else if ( ! a.save ) throw new Error( 'Nothing to do: pass recipe or program to change the part, or save: true to write its STL.' );
			const t = partTriangles( root ), c = printCheck( t, { bed: bed() } ), wrong = c.checks.filter( ( k ) => ! k.ok ).map( ( k ) => k.check );
			if ( root !== old ) {

				if ( old ) { root.position.copy( old.position ); root.quaternion.copy( old.quaternion ); old.removeFromParent(); old.traverse( ( o ) => { o.geometry?.dispose(); } ); }
				vp.scene.add( root ); root.updateMatrixWorld( true );
				vp.added?.( root );

			}

			const out = { ok: true, part: name, size_mm: { x: c.size[ 0 ], y: c.size[ 1 ], z_up: c.size[ 2 ] }, plastic_cm3: c.volume_cm3, checks: c.checks };
			const holes = openingsFromAbove( t );
			out.openings_from_above = holes.length ? { count: holes.length, list: holes.slice( 0, 12 ).map( ( h ) => `${ h.x } x ${ h.y } mm, ${ h.through ? 'through' : h.deep + ' deep' }, at ${ h.at.join( ', ' ) }` ) } : 'none';
			if ( sizes ) out.sizes = sizes;
			if ( c.pieces > ( root.userData.named || 1 ) ) out.loose_pieces = `${ c.pieces } separate pieces but ${ root.userData.named } named: something is not joined. Pieces that belong together must overlap a little.`;
			if ( a.save ) {

				if ( wrong.includes( 'closed' ) ) out.not_saved = 'The surface is not closed, so no STL was written. Fix the shape first.';
				else {

					const e = await fetch( '/api/export-stl?name=' + encodeURIComponent( name ), { method: 'POST', headers: { 'Content-Type': 'model/stl' }, body: toSTL( t, name ) } ).then( ( x ) => x.json() );
					if ( ! e.ok ) throw new Error( e.error || 'the STL could not be saved' );
					out.stl = e.url; out.file = e.file;

				}

			}

			out.next = wrong.includes( 'fits the printer' ) && sizes && Math.round( sizes.lid ) === 1 ? 'Box and lid together are too big for the printer. Make them as two parts: lid: 0 for the box and, under another name, the same sizes with lid: 2 for the lid.' : wrong.length ? `Not ok: ${ wrong.join( ', ' ) }. Change the sizes or the shape and call make_part again with the same name, or tell the user why it is fine.` : out.loose_pieces ? 'Join the loose pieces and call make_part again.' : a.save ? 'Tell the user the sizes, the file and how to lay it on the bed. The checks measure shape, not strength.' : 'All checks are ok. Compare openings_from_above with what the user asked for (every hole, slot and compartment), look at it once, then save: true. It is shown at ten times its size.';
			return { text: JSON.stringify( out ) };

		},
	};

}

/** make_part is in the list only in 3D print mode, and only with Sculta. */
export function syncPrint( on, { tools, agent, vp, settings } ) {

	for ( let i = tools.length - 1; i >= 0; i -- ) if ( tools[ i ].name === 'make_part' ) tools.splice( i, 1 );
	if ( on ) tools.push( partTool( vp, { settings } ) );
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}

/** Add or remove make_prop to match what the server found. Returns true when the tool is in the list. */
export function syncSculta( on, { tools, agent, vp, settings, grammar = false } ) {

	for ( let i = tools.length - 1; i >= 0; i -- ) if ( tools[ i ].name === 'make_prop' ) tools.splice( i, 1 );
	if ( on ) tools.push( scultaTool( vp, { settings, grammar } ) );
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}

/**
 * android: turn the open game into an Android app and put it on the user's own phone or tablet (android.mjs does the
 * work). In the list only when the Android tools are installed and the user switched it on in Settings.
 */
export function androidTool( vp ) {

	const post = ( url, body = {} ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );
	const icon = () => {

		// a square from the middle of the game view, so each game has its own icon
		vp.draw?.();
		const src = vp.renderer.domElement, n = Math.min( src.width, src.height ), c = document.createElement( 'canvas' );
		c.width = c.height = 192;
		c.getContext( '2d' ).drawImage( src, ( src.width - n ) / 2, ( src.height - n ) / 2, n, n, 0, 0, 192, 192 );
		return c.toDataURL( 'image/png' );

	};
	return {
		name: 'android',
		icon: 'pi-mobile',
		label: ( a ) => a.action === 'install' ? `Putting ${ a.title || 'the game' } on the ${ a.device === 'all' ? 'phone and tablet' : a.device || 'device' }` : a.action === 'devices' ? 'Looking for a connected phone or tablet' : `Building the Android app: ${ a.title || 'game' }`,
		description: 'Make the open game an Android app and put it on the user\'s own phone or tablet. build: pack the game (all saved scripts) as an .apk, about 10 seconds. devices: which phone or tablet is connected. install: put a built game on it and start it. Use it only when the user asks for an app, an APK, or the game on their phone or tablet. The player uses a gamepad there: check the game with a pad first (guide `controls`). Installing again keeps the player\'s saves.',
		parameters: { type: 'object', properties: {
			action: { type: 'string', enum: [ 'build', 'devices', 'install' ] },
			title: { type: 'string', description: 'The game\'s name, as shown under its icon. Use the same title every time, so the app is updated instead of added twice.' },
			device: { type: 'string', enum: [ 'phone', 'tablet', 'all' ], description: 'For install.' },
			orientation: { type: 'string', enum: [ 'landscape', 'portrait', 'any' ], description: 'For build. Default landscape.' },
		}, required: [ 'action' ] },
		async run( a ) {

			const title = String( a.title || '' ).trim();
			if ( a.action === 'devices' ) { const r = await post( '/api/android/devices' ); if ( r.error ) throw new Error( r.error ); return { text: JSON.stringify( r.devices.length ? r : { ...r, next: 'Nothing is connected. Tell the user to plug the phone or tablet in and allow USB debugging.' } ) }; }
			if ( ! title ) throw new Error( 'Pass `title`: the game\'s name.' );
			if ( a.action === 'build' ) {

				if ( ! vp.game.scripts.size ) throw new Error( 'There is no game yet: save the gameplay as scripts first (guide make-a-game).' );
				const html = await buildStandaloneHTML( vp, { title } );
				const e = await fetch( '/api/export?name=' + encodeURIComponent( title ), { method: 'POST', headers: { 'Content-Type': 'text/html' }, body: html } ).then( ( x ) => x.json() );
				if ( ! e.ok ) throw new Error( e.error || 'export failed' );
				const r = await post( '/api/android/build', { name: title, title, icon: icon(), orientation: a.orientation } );
				if ( ! r.ok ) throw new Error( r.error || 'the app could not be built' );
				return { text: JSON.stringify( { ...r, ...exportedCast( vp ), next: 'Built, not installed. Use install with device phone, tablet or all if the user asked for it on a device.' } ) };

			}

			if ( a.action === 'install' ) {

				const r = await post( '/api/android/install', { name: title, device: a.device } );
				if ( ! r.ok && ! r.results ) throw new Error( r.error || 'install failed' );
				return { text: JSON.stringify( r ) };

			}

			throw new Error( 'action must be build, devices or install' );

		},
	};

}

/** Add or remove a tool that depends on something the user installed or switched on. */
export function syncAndroid( on, { tools, agent, vp } ) {

	for ( let i = tools.length - 1; i >= 0; i -- ) if ( tools[ i ].name === 'android' ) tools.splice( i, 1 );
	if ( on ) tools.push( androidTool( vp ) );
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}

/** Does this model server apply a grammar? Ask for a word and force a different one. Ignored (as some servers do) = false. */
export async function grammarApplied( base, model ) {

	try {

		const r = await fetch( '/llm/chat/completions?base=' + encodeURIComponent( base || '' ), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( {
			model: model || 'local', temperature: 0, max_tokens: 6, grammar: 'root ::= "QZX7"', chat_template_kwargs: { enable_thinking: false },
			messages: [ { role: 'user', content: 'Reply with the word hello.' } ],
		} ) } ).then( ( x ) => x.json() );
		return String( r.choices?.[ 0 ]?.message?.content || '' ).trim() === 'QZX7';

	} catch { return false; }

}

export function toolSchemas( tools ) {

	return tools.map( ( t ) => ( { type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } } ) );

}
