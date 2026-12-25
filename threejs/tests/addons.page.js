// Add-ons, post-processing, text and physics, run inside the panel page (headless):
//   node harness/run.mjs --eval "(await import('/tests/addons.page.js')).testAddonsLoad()"
//   node harness/run.mjs --eval "(await import('/tests/addons.page.js')).testSunset()"      (Sky + Water + bloom, look, save/undo)
//   node harness/run.mjs --eval "(await import('/tests/addons.page.js')).testText()"        (TextGeometry, RoundedBox, saving)
//   node harness/run.mjs --eval "(await import('/tests/addons.page.js')).testPhysics()"     (crates, impulse, onHit, character, stop resets)
//   node harness/run.mjs --eval "(await import('/tests/addons.page.js')).testExport('sunset')"  (export: then run --page on the file)
import { buildTools } from '/js/tools.js';

const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

function setup() {

	const vp = window.__vp, tools = buildTools( vp, {} );
	const t = Object.fromEntries( tools.map( ( x ) => [ x.name, x ] ) );
	const call = async ( name, a ) => { const r = await t[ name ].run( a ); const s = typeof r === 'string' ? r : r.text; let j; try { j = JSON.parse( s ); } catch { j = s; } return r.image ? { result: j, image: r.image } : j; };
	return { vp, call };

}

async function fresh( vp, call ) {

	if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
	vp.clear(); vp.game.scripts = new Map(); vp.resetCallbacks();
	vp.effects.follow = false; vp.effects.popIn = false; // a follow-camera move would override look's own camera_position

}

/** Mean brightness and the share of bright pixels in a data URL image. */
async function stats( url ) {

	const img = new Image(); img.src = url; await img.decode();
	const c = document.createElement( 'canvas' ); c.width = 160; c.height = 100;
	const g = c.getContext( '2d' ); g.drawImage( img, 0, 0, 160, 100 );
	const d = g.getImageData( 0, 0, 160, 100 ).data;
	let sum = 0, bright = 0, n = d.length / 4, r = 0, b = 0;
	for ( let i = 0; i < d.length; i += 4 ) { const l = ( d[ i ] + d[ i + 1 ] + d[ i + 2 ] ) / 3; sum += l; if ( l > 230 ) bright ++; r += d[ i ]; b += d[ i + 2 ]; }
	return { mean: + ( sum / n ).toFixed( 1 ), bright_share: + ( bright / n ).toFixed( 3 ), red: + ( r / n ).toFixed( 1 ), blue: + ( b / n ).toFixed( 1 ) };

}

/** Import every add-on file the panel ships. Some need a DOM, WebXR or wasm at use time, not at import time. */
export async function testAddonsLoad() {

	const list = await ( await fetch( '/vendor/three/addons/index.json' ) ).json();
	const failed = [];
	let ok = 0;
	for ( const f of list.files ) {

		try { await import( '/vendor/three/addons/' + f ); ok ++; } catch ( e ) { failed.push( f + ': ' + ( e.message || e ).slice( 0, 120 ) ); }

	}

	// the import-map route scripts use, plus Rapier through three's own RapierPhysics add-on (CDN URL mapped to the local copy)
	const { vp, call } = setup();
	await fresh( vp, call );
	const r = await call( 'run_js', { code: RAPIER_ADDON + `
import * as SkyMod from 'three/addons/objects/Sky.js';
const RAPIER = await import( 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs' );
await RAPIER.init();
await new Promise( ( r ) => setTimeout( r, 1200 ) ); // RapierPhysics steps on its own timer
return { rapierPhysics: typeof RapierPhysics, sky: typeof SkyMod.Sky, rapierVersion: RAPIER.version(), drop_y: +byName( 'rp_box' ).position.y.toFixed( 2 ) };` } );
	const v = JSON.parse( r.printed || '{}' );
	return { files: list.files.length, imported: ok, failed, import_route: v, ok: ok === list.files.length && v.rapierPhysics === 'function' && v.sky === 'function' && v.rapierVersion === '0.21.0' && v.drop_y < 4 };

}

// three.js's own RapierPhysics add-on (its CDN URL is mapped to vendor/rapier/ by the import map, and rewritten in exports)
export const RAPIER_ADDON = `import { RapierPhysics } from 'three/addons/physics/RapierPhysics.js';
const rp = await RapierPhysics();
let rpBox = byName( 'rp_box' );
if ( ! rpBox ) { rpBox = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial( { color: '#4c8' } ) ); rpBox.name = 'rp_box'; rpBox.position.set( 3, 6, 0 ); scene.add( rpBox ); }
rp.addMesh( rpBox, 1 );
const rpFloor = new THREE.Mesh( new THREE.BoxGeometry( 20, 0.2, 20 ) ); rpFloor.position.set( 3, - 0.1, 0 ); rp.addMesh( rpFloor, 0 );`;

export const SUNSET = `import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
const sun = new THREE.Vector3().setFromSphericalCoords( 1, THREE.MathUtils.degToRad( 88 ), THREE.MathUtils.degToRad( 180 ) );
let sky = byName( 'sky' );
if ( ! sky ) { sky = new Sky(); sky.name = 'sky'; sky.scale.setScalar( 10000 ); scene.add( sky ); }
const u = sky.material.uniforms;
u.turbidity.value = 10; u.rayleigh.value = 2; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.8;
u.sunPosition.value.copy( sun );
let water = byName( 'sea' );
if ( ! water ) {
	water = new Water( new THREE.PlaneGeometry( 10000, 10000 ), { textureWidth: 512, textureHeight: 512, waterNormals: game.waterNormals(),
		sunDirection: sun.clone(), sunColor: 0xffffff, waterColor: 0x001e0f, distortionScale: 3.7 } );
	water.name = 'sea'; water.rotation.x = - Math.PI / 2; scene.add( water );
}
const pm = new THREE.PMREMGenerator( renderer );
const envScene = new THREE.Scene(); envScene.add( sky.clone() );
scene.environment = pm.fromScene( envScene ).texture;
const composer = new EffectComposer( renderer );
composer.addPass( new RenderPass( scene, camera ) );
composer.addPass( new UnrealBloomPass( new THREE.Vector2( 512, 512 ), 0.4, 0.2, 1.2 ) );
composer.addPass( new OutputPass() );
game.composer = composer;
onFrame( ( t ) => { water.material.uniforms.time.value = t; } );
print( 'sunset ready' );`;

const BUOY = `if ( ! byName( 'buoy' ) ) { const m = new THREE.Mesh( new THREE.SphereGeometry( 0.6 ), new THREE.MeshStandardMaterial( { color: '#ff5522', emissive: '#ff5500', emissiveIntensity: 2 } ) ); m.name = 'buoy'; m.position.set( 0, 0.6, 0 ); scene.add( m ); }`;

export async function testSunset( shots = false ) {

	const { vp, call } = setup();
	await fresh( vp, call );
	const out = {};
	await call( 'run_js', { code: BUOY } );
	const plain = await call( 'look', { camera_position: [ 8, 3, 10 ], camera_target: [ 0, 1, 0 ] } );
	out.before = await stats( plain.image );
	const r = await call( 'run_js', { code: SUNSET, script: 'sunset' } );
	out.run = { ok: r.ok, printed: r.printed, error: r.error };
	const after = await call( 'look', { camera_position: [ 8, 3, 10 ], camera_target: [ 0, 1, 0 ] } );
	out.after = await stats( after.image );
	out.composer_on = !! vp.game.composer;
	window.__sunsetShot = after.image;
	// bloom off for the same view: the difference is the bloom
	const comp = vp.game.composer; vp.game.composer = null;
	const nobloom = await call( 'look', { camera_position: [ 8, 3, 10 ], camera_target: [ 0, 1, 0 ] } );
	out.no_bloom = await stats( nobloom.image );
	vp.game.composer = comp;
	// saving: Sky and Water stay out of the JSON (the script rebuilds them), and undo brings them back
	const json = vp.toJSON();
	const names = []; ( function walk( o ) { names.push( o.name ); ( o.children || [] ).forEach( walk ); } )( json.object );
	out.json_has_sky_or_sea = names.includes( 'sky' ) || names.includes( 'sea' );
	const snap = vp.snapshot();
	vp.clear();
	out.after_clear = { composer: !! vp.game.composer, tone: vp.renderer.toneMapping };
	await vp.restore( snap );
	const { runScripts } = await import( '/js/tools.js' );
	await runScripts( vp );
	out.after_restore = { sky: !! vp.scene.getObjectByName( 'sky' ), sea: !! vp.scene.getObjectByName( 'sea' ), seas: vp.scene.children.filter( ( o ) => o.name === 'sea' ).length, composer: !! vp.game.composer, buoy: !! vp.scene.getObjectByName( 'buoy' ) };
	if ( shots ) out.shots = { sunset_before: plain.image, sunset_after: after.image, sunset_no_bloom: nobloom.image };
	out.ok = out.run.ok && out.composer_on && ! out.json_has_sky_or_sea && out.after_restore.sky && out.after_restore.seas === 1 && out.after_restore.composer && out.after.mean !== out.before.mean;
	return out;

}

export const TEXT = `import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const font = await game.font( 'helvetiker_bold' );
const g = new TextGeometry( 'HELLO', { font, size: 0.8, depth: 0.2, curveSegments: 4, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02 } );
g.center();
const t = new THREE.Mesh( g, new THREE.MeshStandardMaterial( { color: '#ffcc33', metalness: 0.3, roughness: 0.4 } ) );
t.name = 'title'; t.position.y = 1.6; scene.add( t );
const b = new THREE.Mesh( new RoundedBoxGeometry( 3, 0.6, 1, 4, 0.15 ), new THREE.MeshStandardMaterial( { color: '#3366cc' } ) );
b.name = 'plinth'; b.position.y = 0.3; scene.add( b );
print( 'text ready' );`;

export async function testText() {

	const { vp, call } = setup();
	await fresh( vp, call );
	const r = await call( 'run_js', { code: TEXT } );
	const look = await call( 'look', {} );
	const json = vp.toJSON();
	const loaded = await new vp.THREE.ObjectLoader().parseAsync( json );
	const title = loaded.getObjectByName( 'title' ), plinth = loaded.getObjectByName( 'plinth' );
	return { run: r.ok ? 'ok' : r, look: await stats( look.image ), saved_title_vertices: title?.geometry?.attributes?.position?.count ?? null, saved_plinth_vertices: plinth?.geometry?.attributes?.position?.count ?? null,
		live_title_type: vp.scene.getObjectByName( 'title' )?.geometry.type, ok: !! r.ok && title?.geometry?.attributes?.position?.count > 100 && plinth?.geometry?.attributes?.position?.count > 24 };

}

export const CRATES = `const physics = await game.physics();
physics.ground();
const mat = new THREE.MeshStandardMaterial( { color: '#b07a3c' } );
if ( ! byName( 'floor' ) ) { const f = new THREE.Mesh( new THREE.BoxGeometry( 30, 0.2, 30 ), new THREE.MeshStandardMaterial( { color: '#4a5a44' } ) ); f.name = 'floor'; f.position.y = - 0.1; scene.add( f ); }
for ( let row = 0; row < 4; row ++ ) for ( let i = 0; i < 4 - row; i ++ ) {
	const n = 'crate_' + row + '_' + i;
	let c = byName( n );
	if ( ! c ) { c = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), mat ); c.name = n; c.castShadow = true; c.position.set( i - ( 3 - row ) / 2, 0.5 + row, 0 ); scene.add( c ); }
	physics.dynamic( c, { mass: 1 } );
}
let ball = byName( 'ball' );
if ( ! ball ) { ball = new THREE.Mesh( new THREE.SphereGeometry( 0.4 ), new THREE.MeshStandardMaterial( { color: '#dd3333' } ) ); ball.name = 'ball'; ball.position.set( 0, 2.5, 6 ); scene.add( ball ); }
physics.dynamic( ball, { mass: 8, ccd: true } );
game.hits = 0;
physics.onHit( ball, ( other ) => { if ( other && other.name.startsWith( 'crate' ) ) game.hits ++; } );
game.onPlay( () => physics.impulse( ball, [ 0, 0, -150 ] ) ); // 8 kg at about 19 m/s, aimed at mid-stack
print( 'crates ready', physics.count );`;

export async function testPhysics( shots = false ) {

	const { vp, call } = setup();
	await fresh( vp, call );
	const out = {};
	const r = await call( 'run_js', { code: CRATES, script: 'crates' } );
	out.run = r.ok ? r.printed : r;
	const top = () => vp.scene.getObjectByName( 'crate_3_0' );
	const start = new Map( vp.scene.children.filter( ( o ) => o.name.startsWith( 'crate' ) ).map( ( o ) => [ o.name, o.position.clone() ] ) );
	const y0 = top().position.y, ball0 = vp.scene.getObjectByName( 'ball' ).position.z;
	window.__physicsBefore = ( await call( 'look', { camera_position: [ 6, 4, 12 ], camera_target: [ 0, 1, 0 ] } ) ).image;
	await sleep( 500 );
	out.edit_mode_still = Math.abs( top().position.y - y0 ) < 1e-6; // no stepping outside play mode
	await call( 'game', { action: 'play' } );
	await sleep( 3000 );
	out.top_crate_y = { before: y0, after: + top().position.y.toFixed( 2 ) };
	out.ball_z = { before: ball0, after: + vp.scene.getObjectByName( 'ball' ).position.z.toFixed( 2 ) };
	out.hits = vp.gameApi.hits;
	out.crates_moved = [ ...start ].filter( ( [ n, p ] ) => vp.scene.getObjectByName( n ).position.distanceTo( p ) > 0.3 ).length;
	const shot = await call( 'look', { frame: false } );
	window.__physicsShot = shot.image;
	await call( 'game', { action: 'stop' } );
	out.after_stop_top_y = + top().position.y.toFixed( 3 );
	out.reset_ok = Math.abs( top().position.y - y0 ) < 1e-3;

	// character controller: walk into a wall and stop; fall onto the floor; jump
	await fresh( vp, call );
	const c = await call( 'run_js', { script: 'player', code: `const physics = await game.physics();
physics.ground();
let wall = byName( 'wall' ); if ( ! wall ) { wall = new THREE.Mesh( new THREE.BoxGeometry( 6, 3, 0.5 ), new THREE.MeshStandardMaterial() ); wall.name = 'wall'; wall.position.set( 0, 1.5, -4 ); scene.add( wall ); }
physics.fixed( wall );
let p = byName( 'player' ); if ( ! p ) { p = new THREE.Group(); p.name = 'player'; const b = new THREE.Mesh( new THREE.CapsuleGeometry( 0.3, 1.2 ), new THREE.MeshStandardMaterial() ); b.position.y = 0.9; p.add( b ); p.position.set( 0, 2, 0 ); scene.add( p ); }
const ctl = physics.character( p );
game.ctl = ctl;
onFrame( ( t, dt ) => { if ( ! game.playing ) return; ctl.move( 0, game.key( 'w' ) ? - 4 * dt : 0 ); if ( game.key( ' ' ) ) ctl.jump( 6 ); } );` } );
	out.character_run = c.ok ? 'ok' : c;
	await call( 'game', { action: 'play' } );
	await sleep( 1500 );
	out.character_landed_y = + vp.scene.getObjectByName( 'player' ).position.y.toFixed( 2 );
	out.character_grounded = vp.gameApi.ctl.grounded;
	const press = await call( 'game', { action: 'press', keys: [ 'w' ], seconds: 3 } );
	out.character_z_after_walk = + vp.scene.getObjectByName( 'player' ).position.z.toFixed( 2 );
	out.press_errors = press.result?.errors || press.errors || null;
	await call( 'game', { action: 'stop' } );
	if ( shots ) out.shots = { physics_before: window.__physicsBefore, physics_after: window.__physicsShot };
	out.ok = !! r.ok && out.edit_mode_still && out.top_crate_y.after < 1.5 && out.crates_moved >= 5 && out.hits > 0 && out.reset_ok && Math.abs( out.character_landed_y ) < 0.1 && out.character_z_after_walk < - 2.5 && out.character_z_after_walk > - 3.9;
	return out;

}

/** A script that guards with obj.userData.physics (as Qwen 4 wrote on 2026-12-20) keeps its bodies after undo. */
export async function testPhysicsGuardAfterUndo() {

	const { vp, call } = setup();
	await fresh( vp, call );
	await call( 'run_js', { code: `for ( let i = 0; i < 3; i ++ ) { const c = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial() ); c.name = 'g_' + i; c.position.set( i * 1.5, 3, 0 ); scene.add( c ); }` } );
	await call( 'run_js', { script: 'phys', code: `const physics = await game.physics(); physics.ground();
for ( let i = 0; i < 3; i ++ ) { const c = byName( 'g_' + i ); if ( c && ! c.userData.physics ) physics.dynamic( c, { mass: 1 } ); }` } );
	const before = vp.game.phys.count;
	const snap = vp.snapshot();
	// An export loads this JSON as-is, so a saved marker would make the guard skip every body there.
	const marker_saved = JSON.stringify( snap ).includes( '"physics":{' );
	await vp.restore( snap ); await ( await import( '/js/tools.js' ) ).runScripts( vp );
	const after = vp.game.phys.count;
	await call( 'game', { action: 'play' } ); await sleep( 1500 );
	const y = + vp.scene.getObjectByName( 'g_0' ).position.y.toFixed( 2 );
	await call( 'game', { action: 'stop' } );
	return { bodies_before: before, bodies_after_undo: after, fell_to: y, marker_saved, ok: ! marker_saved && before === 3 && after === 3 && y < 1 };

}

/** Build a scene with the given kits and export it; returns the export file for harness/run.mjs --page. */
export async function testExport( which = 'all' ) {

	const { vp, call } = setup();
	await fresh( vp, call );
	if ( which === 'sunset' || which === 'all' ) { await call( 'run_js', { code: BUOY } ); await call( 'run_js', { code: SUNSET, script: 'sunset' } ); }
	if ( which === 'text' || which === 'all' ) await call( 'run_js', { code: TEXT.replace( "t.name = 'title'", "t.name = 'title'; t.position.z = -3" ).replace( /const t = /, "if ( byName( 'title' ) ) return;\nconst t = " ), script: 'title' } );
	if ( which === 'physics' || which === 'all' ) await call( 'run_js', { code: CRATES, script: 'crates' } );
	if ( which === 'rapierphysics' ) await call( 'run_js', { code: RAPIER_ADDON, script: 'rp' } );
	vp.camera.position.set( 6, 4, 12 ); vp.controls.target.set( 0, 1, 0 ); vp.controls.update();
	const r = await call( 'game', { action: 'export', title: 'addons-test-' + which } );
	return r;

}

/** Run every code block marked "// tested:" in the panel's add-on guides, each in a fresh scene as a saved script. */
export async function testGuides( names = [ 'addons', 'post-effects', 'sky-and-water', 'sea-and-ships', 'break-apart', 'text-3d', 'physics' ], shots = false ) {

	const { vp, call } = setup();
	const out = {}, pics = {};
	const errs = [];
	const onErr = ( e ) => errs.push( String( e.message || e ) );
	window.addEventListener( 'error', onErr );
	const realError = console.error; console.error = ( ...a ) => { errs.push( a.join( ' ' ) ); realError( ...a ); };
	try {

		for ( const name of names ) {

			const g = await ( await fetch( '/api/skills/' + name ) ).json();
			const text = g.text || g.content || '';
			const blocks = [ ...text.replace( /\r\n/g, "\n" ).matchAll( /```js\n(\/\/ tested: ([\w-]+)\n[\s\S]*?)```/g ) ];
			out[ name ] = { blocks: blocks.length, chars: text.length };
			for ( const [ , code, id ] of blocks ) {

				await fresh( vp, call );
				errs.length = 0;
				const r = await call( 'run_js', { code, script: id } );
				const res = { ok: !! r.ok, error: r.ok ? undefined : ( r.error || JSON.stringify( r ).slice( 0, 300 ) ) };
				// a saved script runs again (undo, play, export): it must not make a second copy of anything
				const count = () => vp.contentRoots().length;
				const n1 = count(), b1 = vp.game.phys?.count ?? 0;
				const snap = vp.snapshot(); await vp.restore( snap ); await ( await import( '/js/tools.js' ) ).runScripts( vp );
				res.objects = [ n1, count() ];
				res.bodies = [ b1, vp.game.phys?.count ?? 0 ]; // physics bodies made again after undo
				const names = vp.contentRoots().map( ( o ) => o.name ).filter( Boolean );
				res.duplicates = names.filter( ( n, i ) => names.indexOf( n ) !== i );
				if ( /game\.physics/.test( code ) ) { await call( 'game', { action: 'play' } ); await sleep( 1500 ); }
				const shot = await call( 'look', {} );
				res.look = await stats( shot.image );
				if ( vp.game.playing ) await call( 'game', { action: 'stop' } );
				res.console_errors = errs.slice( 0, 5 );
				if ( shots ) pics[ 'guide_' + id ] = shot.image;
				out[ name ][ id ] = res;

			}

		}

	} finally { window.removeEventListener( 'error', onErr ); console.error = realError; }

	const all = Object.values( out ).flatMap( ( g ) => Object.values( g ).filter( ( x ) => x && typeof x === 'object' ) );
	out.ok = all.length > 0 && all.every( ( x ) => x.ok && ! x.console_errors.length && x.look.mean > 5 && ! x.duplicates.length && x.objects[ 0 ] === x.objects[ 1 ] && x.bodies[ 0 ] === x.bodies[ 1 ] );
	if ( shots ) out.shots = pics;
	return out;

}
