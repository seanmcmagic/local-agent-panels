// Export the scene and its game scripts as ONE standalone HTML file that runs offline
// (double-click it, no server). three.js is embedded as text and loaded from blob URLs.
// Add-ons: only the ones the scripts import (plus OrbitControls and RoomEnvironment), with every add-on file they in turn
// import; at load time each becomes a blob module, leaves first, with its relative imports pointed at the others' blobs.
// Rapier (4 MB), fonts and the physics helper are embedded only when a script uses them.

import { PAD_SRC, INPUT_SRC } from './gamepad.js';
import { vfxUsed, vfxPath } from './vfx.js';
import { rewriteImports, addonSpecs, relativeImports, joinPath, RAPIER_URL } from './addons.js';

const LOOK_ADDONS = [ 'EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass' ].map( ( n ) => `postprocessing/${ n }.js` ); // game.look (js/starter.js) loads these
const BASE_ADDONS = [ 'controls/OrbitControls.js', 'environments/RoomEnvironment.js' ];

async function text( url ) {

	const r = await fetch( url );
	if ( ! r.ok ) throw new Error( `cannot read ${ url }: ${ r.status }` );
	return r.text();

}

// Inside a <script type="text/plain"> block only "</script" needs escaping.
const embed = ( s ) => s.replace( /<\/script/gi, '<\\/script' );
const attr = ( s ) => String( s ).replace( /[^\w./-]/g, '' );

/** The add-on files a game needs: what its scripts import and everything those files import. */
export async function collectAddons( scripts ) {

	const want = new Set( BASE_ADDONS ), fonts = new Set();
	let rapier = false, physics = false, water = false;
	for ( const s of scripts ) {

		const u = addonSpecs( s.code );
		if ( /\bgame\s*\.\s*look\s*\(/.test( s.code ) ) for ( const a of LOOK_ADDONS ) want.add( a );
		for ( const a of u.addons ) want.add( a );
		for ( const n of vfxUsed( s.code ) ) want.add( vfxPath( n ) ); // game.vfx: only the effects named in the scripts
		for ( const f of u.fonts ) fonts.add( f );
		rapier ||= u.rapier; physics ||= u.physics; water ||= !! u.water;

	}

	const files = new Map(), queue = [ ...want ], missing = [];
	while ( queue.length ) {

		const p = queue.shift();
		if ( files.has( p ) ) continue;
		let t;
		try { t = await text( ( p.startsWith( 'vfx00/' ) ? 'vendor/' : 'vendor/three/addons/' ) + p ); } catch { missing.push( p ); continue; }
		files.set( p, t );
		if ( t.includes( RAPIER_URL ) ) rapier = true;
		for ( const rel of relativeImports( t ) ) queue.push( joinPath( p, rel ) );

	}

	return { files, fonts, rapier: rapier || physics, physics, water, missing };

}

// Numbers of meshes and HDR skies as base64 instead of decimal text: a third of the size or less, and exactly the same values.
const PACK_FROM = 2000; // shorter lists stay readable
function pack( list, type ) {

	const T = globalThis[ type ];
	if ( ! Array.isArray( list ) || list.length < PACK_FROM || ! /^(Uint8|Uint8Clamped|Int8|Uint16|Int16|Uint32|Int32|Float32)Array$/.test( type || '' ) || ! T ) return list;
	const b = new Uint8Array( T.from( list ).buffer ), out = [];
	for ( let i = 0; i < b.length; i += 24576 ) out.push( btoa( String.fromCharCode( ...b.subarray( i, i + 24576 ) ) ) ); // (24576 divides by 3: the pieces join without padding)
	return { b64: out.join( '' ), type };

}
const lists = ( json, f ) => {

	for ( const g of json.geometries || [] ) { const d = g.data; if ( ! d ) continue; if ( d.index?.array ) d.index.array = f( d.index.array, d.index.type ); for ( const a of [ ...Object.values( d.attributes || {} ), ...Object.values( d.morphAttributes || {} ).flat() ] ) if ( a?.array ) a.array = f( a.array, a.type ); }
	for ( const i of json.images || [] ) for ( const u of [ i.url ].flat() ) if ( u?.data ) u.data = f( u.data, u.type );
	return json;

};
const unpack = ( v ) => { if ( ! v?.b64 ) return v; const s = atob( v.b64 ), b = new Uint8Array( s.length ); for ( let i = 0; i < s.length; i ++ ) b[ i ] = s.charCodeAt( i ); return new globalThis[ v.type ]( b.buffer ); };

export async function buildStandaloneHTML( vp, { title = 'three.js game' } = {} ) {

	vp.finishPops();
	const core = await text( 'vendor/three/three.core.js' );
	const mod = await text( 'vendor/three/three.module.js' );
	const scene = lists( vp.atStart( () => vp.toJSON() ), pack );
	const sceneText = JSON.stringify( scene ), mb = Math.round( sceneText.length / 1e6 );
	if ( mb > 280 ) throw new Error( `This scene is ${ mb } MB, too big for a game file (limit 280 MB). Use fewer or lighter models: downloaded trees and scans are the usual cause.` );
	const cam = { position: vp.camera.position.toArray(), target: vp.controls.target.toArray(), fov: vp.camera.fov };
	// Import lines become game.addon() calls here, so the export runs exactly what ran in the panel.
	const scripts = [ ...vp.game.scripts ].map( ( [ name, code ] ) => ( { name, code: rewriteImports( code ) } ) );
	const need = await collectAddons( scripts );
	if ( need.missing.length ) throw new Error( `export: add-on files not found: ${ need.missing.join( ', ' ) }` );
	const helpers = [ await text( 'js/addons.js' ), need.physics ? await text( 'js/physics.js' ) : '', await text( 'js/placement.js' ), await text( 'js/kit.js' ), await text( 'js/deck.js' ), await text( 'vendor/zzfx/ZzFX.js' ), await text( 'js/starter.js' ) ];
	const vfx = [ ...need.files.keys() ].some( ( p ) => p.startsWith( 'vfx00/' ) ) ? await text( 'js/vfx.js' ) : '';
	const rapier = need.rapier ? await text( 'vendor/rapier/rapier.js' ) : '';
	const fonts = await Promise.all( [ ...need.fonts ].map( async ( f ) => [ f, await text( `vendor/three/fonts/${ f }.typeface.json` ) ] ) );
	const env = vp.scene.environmentIntensity;
	const safeTitle = String( title ).replace( /[<>&"]/g, '' );

	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${ safeTitle }</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style>
</head><body>
<!-- Made with the three.js Local Agent Panel. three.js r${ vp.THREE.REVISION } and its add-ons (MIT, three.js authors) are embedded below${ need.rapier ? ', with Rapier 0.21 (Apache-2.0, Dimforge: https://rapier.rs)' : '' }${ vfx ? ', and effects from the 00GameDevs VFX Library (MIT, 00GameDevs)' : '' }. -->
<script type="text/plain" id="three-core">${ embed( core ) }</script>
<script type="text/plain" id="three-module">${ embed( mod ) }</script>
${ [ ...need.files ].map( ( [ p, t ] ) => `<script type="text/plain" data-addon="${ attr( p ) }">${ embed( t ) }</script>` ).join( '\n' ) }
<script type="text/plain" id="helper-addons">${ embed( helpers[ 0 ] ) }</script>
<script type="text/plain" id="helper-placement">${ embed( helpers[ 2 ] ) }</script>
<script type="text/plain" id="helper-kit">${ embed( helpers[ 3 ] ) }</script>
<script type="text/plain" id="helper-deck">${ embed( helpers[ 4 ] ) }</script>
<script type="text/plain" id="helper-starter">${ embed( helpers[ 6 ] ) }</script>
<script type="text/plain" id="helper-zzfx">${ embed( helpers[ 5 ] ) }</script>
${ vfx ? `<script type="text/plain" id="helper-vfx">${ embed( vfx ) }</script>` : '' }
${ need.physics ? `<script type="text/plain" id="helper-physics">${ embed( helpers[ 1 ] ) }</script>` : '' }
${ need.rapier ? `<script type="text/plain" id="rapier">${ embed( rapier ) }</script>` : '' }
${ fonts.map( ( [ f, t ] ) => `<script type="application/json" data-font="${ attr( f ) }">${ embed( t ) }</script>` ).join( '\n' ) }
<script type="application/json" id="scene">${ embed( sceneText ) }</script>
<script type="application/json" id="game">${ embed( JSON.stringify( { cam, scripts, env, mode: vp.game.mode || null, zones: vp.layout?.zones || [] } ) ) }</script>
<script type="module">
const src = ( id ) => document.getElementById( id ).textContent;
const blob = ( s ) => URL.createObjectURL( new Blob( [ s ], { type: 'text/javascript' } ) );
const coreUrl = blob( src( 'three-core' ) );
const modUrl = blob( src( 'three-module' ).replace( /(['"])\\.\\/three\\.core\\.js\\1/g, JSON.stringify( coreUrl ) ) );
const THREE = await import( modUrl );
const RAPIER_URL = ${ JSON.stringify( RAPIER_URL ) };
const rapierUrl = document.getElementById( 'rapier' ) ? blob( src( 'rapier' ) ) : null;
const addonText = Object.fromEntries( [ ...document.querySelectorAll( 'script[data-addon]' ) ].map( ( s ) => [ s.dataset.addon, s.textContent ] ) );
const addonUrls = {};
const join = ( base, rel ) => { const p = base.split( '/' ).slice( 0, -1 ); for ( const x of rel.split( '/' ) ) { if ( x === '..' ) p.pop(); else if ( x !== '.' ) p.push( x ); } return p.join( '/' ); };
function addonUrl( p, stack = [] ) {
	if ( addonUrls[ p ] ) return addonUrls[ p ];
	if ( ! ( p in addonText ) ) throw new Error( 'add-on not included in this export: ' + p );
	if ( stack.includes( p ) ) throw new Error( 'add-on import cycle: ' + [ ...stack, p ].join( ' -> ' ) );
	let t = addonText[ p ].replace( /(from\\s*|import\\s*\\(\\s*|import\\s+)(['"])(\\.{1,2}\\/[^'"]+)\\2/g, ( m, pre, q, rel ) => pre + JSON.stringify( addonUrl( join( p, rel ), [ ...stack, p ] ) ) );
	t = t.replace( /from\\s*(['"])three\\1/g, 'from ' + JSON.stringify( modUrl ) );
	if ( rapierUrl ) t = t.split( RAPIER_URL ).join( rapierUrl );
	return addonUrls[ p ] = blob( t );
}
const importAddon = ( p ) => import( addonUrl( p ) );
const { attachAddonApi } = await import( blob( src( 'helper-addons' ) ) );
const createPhysics = document.getElementById( 'helper-physics' ) ? ( await import( blob( src( 'helper-physics' ) ) ) ).createPhysics : null;
const { OrbitControls } = await importAddon( 'controls/OrbitControls.js' );
const { RoomEnvironment } = await importAddon( 'environments/RoomEnvironment.js' );

const data = JSON.parse( src( 'game' ) );
const renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setPixelRatio( Math.min( devicePixelRatio, 2 ) );
renderer.shadowMap.enabled = true;
document.body.append( renderer.domElement );
const scene = await new THREE.ObjectLoader().parseAsync( ( ${ lists } )( JSON.parse( src( 'scene' ) ), ${ unpack } ) );
scene.environment = new THREE.PMREMGenerator( renderer ).fromScene( new RoomEnvironment(), 0.04 ).texture;
scene.environmentIntensity = data.env ?? 0.6;
const camera = new THREE.PerspectiveCamera( data.cam.fov, innerWidth / innerHeight, 0.05, 5000 );
camera.position.fromArray( data.cam.position );
const controls = new OrbitControls( camera, renderer.domElement );
const state = { composer: null, phys: null }; // post-processing and physics set by the scripts (game.composer, game.physics())
window.__game = { THREE, scene, camera, renderer, mode: data.mode || null, state, inMenu: () => !! padFn( frameNo ).inMenu }; // for automated playtests (harness/run.mjs --page)
controls.target.fromArray( data.cam.target );
controls.update();
const resize = () => { renderer.setSize( innerWidth, innerHeight, false ); state.composer?.setSize?.( innerWidth, innerHeight ); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener( 'resize', resize ); resize();

const hooks = new Set(), keys = new Set(), playFns = new Set();
addEventListener( 'keydown', ( e ) => keys.add( e.key.toLowerCase() ) );
addEventListener( 'keyup', ( e ) => keys.delete( e.key.toLowerCase() ) );
addEventListener( 'blur', () => keys.clear() );
const byName = ( n ) => scene.getObjectByName( n );
let frameNo = 0;
let frameDt = 1 / 60;
const padFn = ${ PAD_SRC };
const input = ${ INPUT_SRC }( THREE, keys, padFn );
const game = { playing: true, mode: data.mode || null, pad: () => padFn( frameNo ), actions: () => input.actions( frameNo, frameDt ),
	cameraBasis: ( cam = camera ) => input.cameraBasis( cam ), moveVector: ( cam = camera, a = null ) => input.moveVector( cam, a || input.actions( frameNo, frameDt ) ), input: input.settings, key: ( k ) => keys.has( String( k ).toLowerCase() ), onPlay: ( f ) => { playFns.add( f ); }, onStop: () => {}, scripts: () => [], source: () => null, saveScript: async () => '', ui: document.body };
attachAddonApi( game, { THREE, renderer, state, createPhysics, importAddon,
	importRapier: () => rapierUrl ? import( rapierUrl ) : Promise.reject( new Error( 'Rapier is not in this export' ) ),
	fontJSON: async ( f ) => { const el = document.querySelector( 'script[data-font="' + f + '"]' ); if ( ! el ) throw new Error( 'font not in this export: ' + f ); return JSON.parse( el.textContent ); } } );
Object.assign( game, ( await import( blob( src( 'helper-placement' ) ) ) ).placementHelpers( THREE, scene ) ); // game.placeOn, stack, beside, scatter
game.kit = ( await import( blob( src( 'helper-kit' ) ) ) ).makeKit( THREE, scene, game ); // game.kit.house(...)
{ const z = await import( blob( src( 'helper-zzfx' ) ) ).catch( () => ( {} ) ); Object.assign( game, ( await import( blob( src( 'helper-deck' ) ) ) ).makeDeck( THREE, scene, game, { zzfx: z.zzfx, ZZFX: z.ZZFX } ) ); } // game.sfx, game.burst, game.trail
if ( document.getElementById( 'helper-vfx' ) ) Object.assign( game, ( await import( blob( src( 'helper-vfx' ) ) ) ).makeVfx( THREE, scene, { load: importAddon } ) ); // game.vfx
{ const zs = data.zones || [], out = ( z ) => ( { ...z, center: [ z.x, z.z ], area: [ z.x - z.w / 2, z.z - z.d / 2, z.x + z.w / 2, z.z + z.d / 2 ] } ); game.zones = () => zs.map( out ); game.zone = ( n ) => { const z = zs.find( ( q ) => q.name === n ); if ( ! z ) throw new Error( 'no zone named ' + n ); return out( z ); }; }
{ const s = await import( blob( src( 'helper-starter' ) ) ); s.attachStarter( game, s.makeStarter( THREE, { scene, camera, renderer, game } ) ); window.__game.api = game; } // game.look, game.shell, game.hud, game.win, game.lose
game.size = () => null; // the size sheet is a building aid: not shipped with the game
const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
for ( const s of data.scripts ) {
	try { await new AsyncFunction( 'scene', 'THREE', 'camera', 'renderer', 'controls', 'byName', 'print', 'onFrame', 'game', s.code )(
		scene, THREE, camera, renderer, controls, byName, ( ...a ) => console.log( ...a ), ( f ) => hooks.add( f ), game ); }
	catch ( e ) { console.error( 'script ' + s.name + ': ' + e.message ); }
}
controls.enabled = ! data.scripts.length; // a game with scripts drives its own camera
for ( const f of playFns ) { try { f(); } catch ( e ) { console.error( e ); } }
const timer = new THREE.Timer();
renderer.setAnimationLoop( ( t ) => {
	timer.update( t ); frameNo ++; const dt = timer.getDelta(), now = timer.getElapsed(); frameDt = dt;
	if ( state.phys ) { try { state.phys.step( dt ); } catch ( e ) { console.error( 'physics step failed: ' + e.message ); } }
	try { padFn.tick( frameNo, document.body ); } catch ( e ) { console.error( 'gamepad: ' + e.message ); } // the pad drives the game's menus
	for ( const h of hooks ) { try { h( now, dt ); } catch ( e ) { hooks.delete( h ); console.error( e ); } }
	if ( controls.enabled ) controls.update(); // update() re-aims at controls.target and would undo the game's camera script
	if ( state.composer ) { try { state.composer.render( dt ); } catch ( e ) { console.error( 'post-processing off: ' + e.message ); state.composer = null; } }
	else renderer.render( scene, camera );
} );
</script>
</body></html>
`;

}
