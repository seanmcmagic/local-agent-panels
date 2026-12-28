// Export the scene and its game scripts as ONE standalone HTML file that runs offline
// (double-click it, no server). three.js is embedded as text and loaded from blob URLs.
// Add-ons: only the ones the scripts import (plus OrbitControls and RoomEnvironment), with every add-on file they in turn
// import; at load time each becomes a blob module, leaves first, with its relative imports pointed at the others' blobs.
// Rapier (4 MB), fonts and the physics helper are embedded only when a script uses them.

import { PAD_SRC, INPUT_SRC } from './gamepad.js';
import { vfxUsed, vfxPath } from './vfx.js';
import { wholeTurn } from './placement.js';
import { castData, atRest, castWords } from './cast.js';
import { CREDIT, FILES, clothesFiles } from './real-people.js';
import { loadBodies } from './real-person.js';
import { matureState } from './mature.js';
import { fetched } from './real-face.js';
import { rewriteImports, addonSpecs, relativeImports, joinPath, RAPIER_URL } from './addons.js';

const REAL_PEOPLE = /\bgame\s*\.\s*realPerson\b/;
const REAL_LOOK = /\bgame\s*\.\s*look\s*\([^)]*?['"`]real['"`]/, REAL_FILES = [ 'real-look.js', 'real-light.js', 'real-sky.js', 'real-weather.js' ]; // game.look( 'real' )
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
function base64( buffer ) { const b = new Uint8Array( buffer ), out = []; for ( let i = 0; i < b.length; i += 24576 ) out.push( btoa( String.fromCharCode( ...b.subarray( i, i + 24576 ) ) ) ); return out.join( '' ); } // (24576 divides by 3: the pieces join without padding)
const PACK_FROM = 2000; // shorter lists stay readable
function pack( list, type, from = PACK_FROM ) {

	const T = globalThis[ type ];
	if ( ! Array.isArray( list ) || list.length < from || ! /^(Uint8|Uint8Clamped|Int8|Uint16|Int16|Uint32|Int32|Float32)Array$/.test( type || '' ) || ! T ) return list;
	return { b64: base64( T.from( list ).buffer ), type };

}
const lists = ( json, f ) => {

	for ( const g of json.geometries || [] ) { const d = g.data; if ( ! d ) continue; if ( d.index?.array ) d.index.array = f( d.index.array, d.index.type ); for ( const a of [ ...Object.values( d.attributes || {} ), ...Object.values( d.morphAttributes || {} ).flat() ] ) if ( a?.array ) a.array = f( a.array, a.type ); }
	for ( const i of json.images || [] ) for ( const u of [ i.url ].flat() ) if ( u?.data ) u.data = f( u.data, u.type );
	return json;

};
const unpack = ( v ) => { if ( ! v?.b64 ) return v; const s = atob( v.b64 ), b = new Uint8Array( s.length ); for ( let i = 0; i < s.length; i ++ ) b[ i ] = s.charCodeAt( i ); return new globalThis[ v.type ]( b.buffer ); };

// three.js writes every picture as PNG: for skin, cloth and photos 5 to 10 times the size of WebP. Big ones become WebP, small ones
// stay exact, and so does any that would not get much smaller. Normal maps hold directions, not colours: WebP would smear them
// (it stores colour at half size; up to 3.6 degrees off on real skin), so they are kept exactly (quality 1 is lossless).
const PICTURE_FROM = 200000, NORMALS = [ 'normalMap', 'clearcoatNormalMap', 'bumpMap', 'displacementMap' ];
export async function shrinkPictures( json ) {

	const imageOf = new Map( ( json.textures || [] ).map( ( t ) => [ t.uuid, t.image ] ) ), exact = new Set(), jobs = [];
	for ( const m of json.materials || [] ) for ( const k of NORMALS ) if ( m[ k ] ) exact.add( imageOf.get( m[ k ] ) );
	const big = ( u ) => typeof u === 'string' && u.length > PICTURE_FROM && u.startsWith( 'data:image/png' );
	for ( const i of json.images || [] ) {

		const q = exact.has( i.uuid ) ? 1 : 0.9;
		if ( big( i.url ) ) jobs.push( { q, url: i.url, put: ( u ) => { i.url = u; } } );
		else if ( Array.isArray( i.url ) ) i.url.forEach( ( u, n ) => { if ( big( u ) ) jobs.push( { q, url: u, put: ( x ) => { i.url[ n ] = x; } } ); } );

	}
	const one = async ( j ) => {

		const bmp = await createImageBitmap( await ( await fetch( j.url ) ).blob(), { colorSpaceConversion: 'none' } );
		const c = document.createElement( 'canvas' ); c.width = bmp.width; c.height = bmp.height; c.getContext( '2d' ).drawImage( bmp, 0, 0 ); bmp.close();
		const b = await new Promise( ( ok ) => c.toBlob( ok, 'image/webp', j.q ) ); c.width = c.height = 0;
		if ( b?.type !== 'image/webp' || b.size * 4 / 3 > j.url.length * 0.9 ) return;
		j.put( await new Promise( ( ok, no ) => { const r = new FileReader(); r.onload = () => ok( r.result ); r.onerror = () => no( r.error ); r.readAsDataURL( b ); } ) );

	};
	// Four at a time. A picture that cannot be read stays as it was.
	await Promise.all( Array.from( { length: 4 }, async () => { for ( let j; ( j = jobs.shift() ); ) await one( j ).catch( () => {} ); } ) );
	return json;

}

/** What the characters do in the exported game, for the tool's answer. */
export function exportedCast( vp ) {

	const does = castWords( vp ), bad = vp.castProblems?.length ? { check_characters: vp.castProblems } : {}; if ( ! does.length ) return bad;
	return { ...bad, characters_do: does, characters_note: 'They do this from the start of the game, in this order.' + ( does.some( ( d ) => / says "/.test( d ) ) ? ' Browsers allow sound only after a click or key press, so the talking begins with the first one.' : '' ) };

}

// A recorded line: its sound file and the face curves, both inside the game file.
async function soundOf( line ) {

	const r = await fetch( '/api/assets/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { id: 'voice:' + line } ) } ).then( ( x ) => x.json() );
	if ( ! r.ok ) throw new Error( `The recorded line "${ line }" cannot be read any more: ${ r.error || 'not found' }.` );
	const f = await fetch( r.url ); if ( ! f.ok ) throw new Error( `The sound of the line "${ line }" cannot be read: ${ f.status }.` );
	return { b64: pack( Array.from( new Uint8Array( await f.arrayBuffer() ) ), 'Uint8Array', 0 ).b64, face: r.face };

}

/** Who made what is in this game: one line per work or library, and the licence texts that must travel with it. */
export function creditsOf( vp ) {

	const lines = new Set( vp.credits || [] ); if ( [ ...( vp.game?.scripts?.values() || [] ) ].some( ( c ) => REAL_PEOPLE.test( c ) ) ) lines.add( CREDIT );
	vp.scene.traverse( ( o ) => { if ( typeof o.userData?.credit === 'string' ) lines.add( o.userData.credit ); } );
	return { lines: [ ...lines ], notices: [ ...( vp.notices || [] ) ] };

}

// In the game: a small "Credits" at the bottom left, out of the way while somebody plays. Runs as source text.
function creditsButton( data, playing ) {

	const el = ( tag, css, text ) => { const e = document.createElement( tag ); e.style.cssText = css; if ( text ) e.textContent = text; return e; };
	const open = el( 'button', 'position:fixed;left:10px;bottom:8px;z-index:9998;border:0;background:rgba(0,0,0,.35);color:#fff;opacity:.75;font:12px system-ui,sans-serif;padding:4px 8px;border-radius:6px;cursor:pointer', data.lines.some( ( l ) => /OpenStreetMap/.test( l ) ) ? 'Credits · Map © OpenStreetMap' : 'Credits' ); open.id = 'creditsBtn';
	const box = el( 'div', 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.86);color:#eee;font:14px/1.5 system-ui,sans-serif;padding:32px;overflow:auto;display:none' ); box.id = 'creditsBox';
	const inner = el( 'div', 'max-width:760px;margin:0 auto' ), close = el( 'button', 'float:right;font:14px system-ui,sans-serif;padding:6px 12px;border-radius:6px;border:1px solid #888;background:none;color:#fff;cursor:pointer', 'Close' );
	inner.append( close, el( 'h2', 'font-size:20px;margin:0 0 12px', 'Credits' ) );
	for ( const l of data.lines ) { const p = el( 'p', 'margin:0 0 10px;overflow-wrap:anywhere' ); for ( const part of l.split( /(https:\/\/[^\s()]+)/ ) ) if ( part.startsWith( 'https://' ) ) { const a = el( 'a', 'color:#9cf', part ); a.href = part; a.target = '_blank'; a.rel = 'noopener'; p.append( a ); } else p.append( part ); inner.append( p ); }
	for ( const n of data.notices ) inner.append( el( 'p', 'margin:14px 0 0;color:#aaa;font-size:12px', n ) );
	box.append( inner ); document.body.append( open, box );
	const show = ( on ) => { box.style.display = on ? 'block' : 'none'; };
	open.onclick = ( e ) => { e.stopPropagation(); show( true ); }; close.onclick = ( e ) => { e.stopPropagation(); show( false ); };
	for ( const t of [ 'pointerdown', 'mousedown', 'click', 'wheel' ] ) for ( const e of [ open, box ] ) e.addEventListener( t, ( x ) => x.stopPropagation() );
	addEventListener( 'keydown', ( e ) => { if ( e.key === 'Escape' ) show( false ); } );
	const born = performance.now(); setInterval( () => { open.style.display = document.pointerLockElement || ( playing() && performance.now() - born > 12000 ) ? 'none' : ''; }, 400 );

}

// In the game: the recorded sounds (ambience, and what the scripts start). Runs as source text.
function playRecorded( list, THREE, scene, camera, sfx ) {

	const L = new THREE.AudioListener(), byId = new Map( list.map( ( s ) => [ s.id, s ] ) ); camera.add( L ); let awake = L.context.state === 'running'; const later = [];
	const bytes = ( t ) => { const s = atob( t ), b = new Uint8Array( s.length ); for ( let i = 0; i < s.length; i ++ ) b[ i ] = s.charCodeAt( i ); return b.buffer; };
	const play = ( id, { loop, volume } = {} ) => {

		const s = byId.get( id ); if ( ! s ) { console.warn( 'this sound is not in the game file: ' + id ); return null; }
		if ( loop != null && ! s.start ) s.loop = loop; if ( volume != null ) s.volume = volume;
		if ( ! awake ) { if ( ! later.includes( id ) ) later.push( id ); return null; }
		s.ready ??= L.context.decodeAudioData( bytes( s.b64 ) ).then( ( buf ) => { const o = s.at && scene.getObjectByName( s.at ), a = s.audio = o ? new THREE.PositionalAudio( L ) : new THREE.Audio( L ); s.b64 = ''; a.setBuffer( buf ); if ( o ) { a.setRefDistance( 4 ); o.add( a ); } } );
		s.ready.then( () => { const a = s.audio; a.setVolume( Math.max( 0, Math.min( 1, s.volume ) ) ); if ( a.isPlaying ) { if ( s.loop ) return; a.stop(); } a.setLoop( s.loop ); a.play(); } ).catch( ( e ) => console.error( 'sound ' + id + ': ' + e.message ) ); return null;

	};
	for ( const s of list ) if ( s.start ) play( s.id );
	const wake = () => { if ( awake ) return; L.context.resume().then( () => { awake = true; for ( const id of later.splice( 0 ) ) play( id ); } ).catch( () => {} ); };
	for ( const e of [ 'pointerdown', 'keydown', 'touchend' ] ) addEventListener( e, wake, true );
	setInterval( () => { for ( const s of list ) if ( s.start && s.audio ) s.audio.setVolume( Math.max( 0, Math.min( 1, s.volume * ( sfx()?.volume ?? 1 ) ) ) ); }, 500 );
	return Object.assign( play, { list, awake: () => awake } );

}

export async function buildStandaloneHTML( vp, { title = 'three.js game' } = {} ) {

	vp.finishPops();
	const core = await text( 'vendor/three/three.core.js' );
	const mod = await text( 'vendor/three/three.module.js' );
	const needs = await vp.prepareCast?.() || null; vp.castProblems = needs?.problems; // clips and lines the scripts start
	const castSoon = castData( vp, { pack, sound: soundOf, needs } ); castSoon.catch( () => {} ); // who does what; read in the same moment as the scene
	const scene = lists( vp.atStart( () => atRest( vp, () => vp.toJSON() ) ), pack );
	for ( const g of scene.geometries || [] ) if ( g.userData?.allTris || g.data?.userData?.allTris ) { delete g.userData; delete g.data?.userData; } // notes for dressing a MetaHuman: only the panel does that
	await shrinkPictures( scene );
	const recorded = await vp.soundtrack?.() || [], soundText = recorded.length ? JSON.stringify( recorded ) : '';
	const cast = await castSoon, castText = cast ? JSON.stringify( cast ) : '';
	const sceneText = JSON.stringify( scene ), mb = Math.round( ( sceneText.length + castText.length + soundText.length ) / 1e6 );
	if ( mb > 280 ) throw new Error( `This scene is ${ mb } MB, too big for a game file (limit 280 MB). Use fewer or lighter models: downloaded trees and scans are the usual cause.` );
	const cam = { position: vp.camera.position.toArray(), target: vp.controls.target.toArray(), fov: vp.camera.fov };
	// Import lines become game.addon() calls here, so the export runs exactly what ran in the panel.
	const scripts = [ ...vp.game.scripts ].map( ( [ name, code ] ) => ( { name, code: rewriteImports( code ) } ) );
	const need = await collectAddons( scripts );
	if ( need.missing.length ) throw new Error( `export: add-on files not found: ${ need.missing.join( ', ' ) }` );
	const helpers = [ await text( 'js/addons.js' ), need.physics ? await text( 'js/physics.js' ) : '', await text( 'js/placement.js' ), await text( 'js/kit.js' ), await text( 'js/deck.js' ), await text( 'vendor/zzfx/ZzFX.js' ), await text( 'js/starter.js' ) ];
	if ( cast ) for ( const f of [ 'cast.js', 'metahuman.js', 'metahuman-tuck.js', ...( cast.roles.length ? [ 'people.js', 'walkable.js' ] : [] ) ] ) need.files.set( 'panel/' + f, await text( 'js/' + f ) );
	if ( scripts.some( ( s ) => REAL_LOOK.test( s.code ) ) ) for ( const f of REAL_FILES ) need.files.set( 'panel/' + f, await text( 'js/' + f ) );
	for ( const [ word, f ] of [ [ /\bgame\s*\.\s*ocean\b/, 'sea.js' ], [ /\bgame\s*\.\s*breakApart\b/, 'breaking.js' ], [ /\bgame\s*\.\s*sculpt\b/, 'sculpt.js' ], [ /\bgame\s*\.\s*(traffic|rides)\b/, 'traffic.js' ], [ /\bgame\s*\.\s*(traffic|rides)\b/, 'rides.js' ], [ /\bgame\s*\.\s*(traffic|rides)\b/, 'metro.js' ], [ /\bgame\s*\.\s*traffic\b/, 'traffic-sim.js' ] ] ) if ( scripts.some( ( s ) => word.test( s.code ) ) ) need.files.set( 'panel/' + f, await text( 'js/' + f ) );
	if ( vp.scene.children.some( ( o ) => o.userData.map ) ) for ( const f of [ 'place.js', 'traffic-sim.js', 'horizon.js', 'street-detail.js' ] ) need.files.set( 'panel/' + f, await text( 'js/' + f ) ); // a real place travels as map data
	let folk = scripts.some( ( s ) => REAL_PEOPLE.test( s.code ) ); vp.scene.traverse( ( o ) => { if ( o.userData.realPerson ) folk = true; } ); const folkFiles = []; // realistic people: their data travels whole, a game may make new ones while it runs
	if ( folk ) { for ( const f of [ 'real-people.js', 'real-person.js', 'real-face.js' ] ) need.files.set( 'panel/' + f, await text( 'js/' + f ) ); const { meta } = await loadBodies(); for ( const [ dir, names ] of [ [ 'gnm', FILES.gnm ], [ 'makehuman', [ ...FILES.makehuman, ...clothesFiles( meta ) ] ] ] ) for ( const n of names ) folkFiles.push( fetched( `vendor/${ dir }/` )( n ).then( ( b ) => [ `${ dir }/${ n }`, base64( b ) ] ) ); }
	const folkData = await Promise.all( folkFiles ), folkLicence = folk ? await text( 'vendor/gnm/NOTICE.md' ) + '\n\n' + await text( 'vendor/gnm/LICENSE' ) + '\n\n' + await text( 'vendor/makehuman/NOTICE.md' ) : '';
	const vfx = [ ...need.files.keys() ].some( ( p ) => p.startsWith( 'vfx00/' ) ) ? await text( 'js/vfx.js' ) : '';
	const rapier = need.rapier ? await text( 'vendor/rapier/rapier.js' ) : '';
	const fonts = await Promise.all( [ ...need.fonts ].map( async ( f ) => [ f, await text( `vendor/three/fonts/${ f }.typeface.json` ) ] ) );
	const scriptFont = scripts.some( ( s ) => /\bgame\s*\.\s*shell\s*\(/.test( s.code ) ) && ( vp.scene.children.some( ( o ) => o.userData.place ) || scripts.some( ( s ) => /pacifico/i.test( s.code ) ) ); // the menu font travels with the game
	const pacifico = scriptFont ? await fetch( 'vendor/fonts/pacifico.woff2' ).then( ( r ) => { if ( ! r.ok ) throw new Error( 'the menu font is missing' ); return r.arrayBuffer(); } ).then( ( b ) => btoa( Array.from( new Uint8Array( b ), ( x ) => String.fromCharCode( x ) ).join( '' ) ) ) : '';
	const env = vp.scene.environmentIntensity;
	const credits = creditsOf( vp ), credited = credits.lines.length > 0;
	const safeTitle = String( title ).replace( /[<>&"]/g, '' );

	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${ safeTitle }</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}${ pacifico ? `@font-face{font-family:Pacifico;src:url(data:font/woff2;base64,${ pacifico }) format('woff2')}` : '' }</style>
${ pacifico ? '<!-- Menu font: Pacifico, Copyright 2018 The Pacifico Project Authors, SIL Open Font License 1.1 (https://openfontlicense.org). -->' : '' }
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
${ folk ? `<script type="text/plain" id="people-licences">${ embed( folkLicence ) }</script>\n${ folkData.map( ( [ n, b ] ) => `<script type="text/plain" data-people="${ n }">${ b }</script>` ).join( '\n' ) }` : '' }
<script type="application/json" id="scene">${ embed( sceneText ) }</script>
${ soundText ? `<script type="application/json" id="recorded">${ embed( soundText ) }</script>` : '' }
${ cast ? `<script type="application/json" id="cast">${ embed( castText ) }</script>` : '' }
${ credited ? `<script type="application/json" id="credits">${ embed( JSON.stringify( credits ) ) }</script>` : '' }
<script type="application/json" id="game">${ embed( JSON.stringify( { cam, scripts, env, mode: vp.game.mode || null, zones: vp.layout?.zones || [], mature: matureState.on === true, sculpt: scripts.some( ( s ) => /\bgame\s*\.\s*sculpt\b/.test( s.code ) ) } ) ) }</script>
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
if ( 'panel/place.js' in addonText ) ( await importAddon( 'panel/place.js' ) ).fillPlace( THREE, scene );
scene.traverse( ${ wholeTurn } );
scene.environment = new THREE.PMREMGenerator( renderer ).fromScene( new RoomEnvironment(), 0.04 ).texture;
scene.environmentIntensity = data.env ?? 0.6;
const camera = new THREE.PerspectiveCamera( data.cam.fov, innerWidth / innerHeight, 0.05, scene.children.some( ( o ) => o.userData.map ) ? 14000 : 5000 );
camera.position.fromArray( data.cam.position );
const controls = new OrbitControls( camera, renderer.domElement );
const state = { composer: null, phys: null }; // post-processing and physics set by the scripts (game.composer, game.physics())
window.__game = { THREE, scene, camera, renderer, mode: data.mode || null, state, inMenu: () => !! padFn( frameNo ).inMenu }; // for automated playtests (harness/run.mjs --page)
controls.target.fromArray( data.cam.target );
controls.update();
const resize = () => { renderer.setSize( innerWidth, innerHeight, false ); state.composer?.setSize?.( innerWidth, innerHeight ); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener( 'resize', resize ); resize();

let loading = true; // until every script has run once
const onFrame = ( f ) => { hooks.add( f ); return () => hooks.delete( f ); };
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
if ( data.sculpt ) game.sculpt = ( await importAddon( 'panel/sculpt.js' ) ).makeSculpt( THREE, scene, { adultOnly: () => data.mature === true } ); // game.sculpt.person({...}); mature: made with mature mode on, so the same rules hold in the game
if ( 'panel/real-people.js' in addonText ) { // game.realPerson({...})
	const wait = document.createElement( 'div' ); wait.id = 'peopleWait'; wait.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#ddd;font:16px system-ui,sans-serif;pointer-events:none'; wait.textContent = 'Getting everybody ready ...'; document.body.append( wait );
	const read = ( dir ) => async ( n ) => { const el = document.querySelector( 'script[data-people="' + dir + '/' + n + '"]' ); if ( ! el ) throw new Error( 'not in this game: ' + n ); const s = atob( el.textContent ), b = new Uint8Array( s.length ); for ( let i = 0; i < s.length; i ++ ) b[ i ] = s.charCodeAt( i ); el.remove(); return b.buffer; };
	game.realPerson = ( await importAddon( 'panel/real-people.js' ) ).makeRealPeople( scene, { camera, adultOnly: () => data.mature === true, files: { faces: read( 'gnm' ), bodies: read( 'makehuman' ) }, quality: () => ( game.quality?.() === 'low' ? 0.4 : 1 ) } ); game.realPerson.refill();
}
const recorded = document.getElementById( 'recorded' ) ? ( ${ playRecorded } )( JSON.parse( src( 'recorded' ) ), THREE, scene, camera, () => game.sfx ) : null; window.__game.recorded = recorded;
{ const z = await import( blob( src( 'helper-zzfx' ) ) ).catch( () => ( {} ) ); Object.assign( game, ( await import( blob( src( 'helper-deck' ) ) ) ).makeDeck( THREE, scene, game, { zzfx: z.zzfx, ZZFX: z.ZZFX, recorded } ) ); } // game.sfx, game.burst, game.trail
if ( document.getElementById( 'helper-vfx' ) ) Object.assign( game, ( await import( blob( src( 'helper-vfx' ) ) ) ).makeVfx( THREE, scene, { load: importAddon } ) ); // game.vfx
{ const zs = data.zones || [], out = ( z ) => ( { ...z, center: [ z.x, z.z ], area: [ z.x - z.w / 2, z.z - z.d / 2, z.x + z.w / 2, z.z + z.d / 2 ] } ); game.zones = () => zs.map( out ); game.zone = ( n ) => { const z = zs.find( ( q ) => q.name === n ); if ( ! z ) throw new Error( 'no zone named ' + n ); return out( z ); }; }
let madeOnce; { const s = await import( blob( src( 'helper-starter' ) ) ); madeOnce = s.madeOnce; { const T = s.makeAfter( game, onFrame, () => loading ); game.after = T.after; game.timers = T; } s.attachStarter( game, s.makeStarter( THREE, { scene, camera, renderer, game, onFrame, part: ( p ) => importAddon( 'panel/' + p ) } ) ); window.__game.api = game; } // game.look, game.shell, game.hud, game.win, game.lose
game.size = () => null; // the size sheet is a building aid: not shipped with the game
let cast = null; // the characters: clips, blinking, spoken lines
if ( document.getElementById( 'cast' ) ) try { cast = ( await importAddon( 'panel/cast.js' ) ).playCast( { scene, camera, renderer, mixers: new Set() }, JSON.parse( src( 'cast' ) ), { unpack: ${ unpack }, ready: () => /^(off|play)$/.test( game.shell?.state ?? 'off' ), game, makePeople: ${ cast?.roles.length ? `( await importAddon( 'panel/people.js' ) ).makePeople` : 'null' } } ); Object.assign( game, cast.actors.api, { newRun: () => { cast.actors.again(); game.timers?.again(); cast?.people?.again(); } } ); if ( cast.people ) game.people = Object.assign( cast.people.people, { report: cast.people.report } ); window.__game.cast = cast; } catch ( e ) { console.error( 'characters: ' + e.message ); }
const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
scene.updateMatrixWorld( true ); // or the first script measures people whose bones are not in place yet: a camera at knee height
for ( const s of data.scripts ) {
	const once = madeOnce( scene, s.name ); // the scene already holds what the script made
	try { await new AsyncFunction( 'scene', 'THREE', 'camera', 'renderer', 'controls', 'byName', 'print', 'onFrame', 'game', s.code )(
		scene, THREE, camera, renderer, controls, byName, ( ...a ) => console.log( ...a ), onFrame, game ); }
	catch ( e ) { console.error( 'script ' + s.name + ': ' + e.message ); }
	once();
}
if ( game.realPerson ) { await game.realPerson.done().catch( ( e ) => console.error( e.message ) ); document.getElementById( 'peopleWait' )?.remove(); }
loading = false; game.sculpt?.lamps();
controls.enabled = ! data.scripts.length; // a game with scripts drives its own camera
if ( document.getElementById( 'credits' ) ) ( ${ creditsButton } )( JSON.parse( src( 'credits' ) ), () => /^(off|play)$/.test( game.shell?.state ?? 'off' ) );
for ( const f of playFns ) { try { f(); } catch ( e ) { console.error( e ); } }
const timer = new THREE.Timer();
renderer.setAnimationLoop( ( t ) => {
	timer.update( t ); frameNo ++; const dt = timer.getDelta(), now = timer.getElapsed(); frameDt = dt;
	if ( cast ) try { cast.update( dt ); } catch ( e ) { console.error( 'characters stopped: ' + e.message ); cast = null; }
	if ( state.phys ) { try { state.phys.step( dt ); } catch ( e ) { console.error( 'physics step failed: ' + e.message ); } }
	try { padFn.tick( frameNo, document.body ); } catch ( e ) { console.error( 'gamepad: ' + e.message ); } // the pad drives the game's menus
	for ( const h of hooks ) { try { h( now, dt ); } catch ( e ) { hooks.delete( h ); console.error( e ); } }
	if ( game.realPerson ) try { game.realPerson.tick( dt ); game.realPerson.near( renderer.domElement.height ); } catch ( e ) { console.error( 'people: ' + e.message ); }
	if ( controls.enabled ) controls.update(); // update() re-aims at controls.target and would undo the game's camera script
	if ( state.composer ) { try { state.composer.render( dt ); } catch ( e ) { console.error( 'post-processing off: ' + e.message ); state.composer = null; } }
	else renderer.render( scene, camera );
} );
</script>
</body></html>
`;

}
