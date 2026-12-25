// materials.mjs against a stand-in ComfyUI: no models, no GPU, no network.   node tests/materials.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createMaterials, handleMaterials, mapGraph, textureGraph, pickFiles, slugOf, MAPS } from '../materials.mjs';

const PNG = Buffer.from( 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64' );
const T = 'tatami\\', NAMES = {
	UNETLoader: { unet_name: [ [ 'other.safetensors', T + 'qwen_image_edit_2509_int8_convrot.safetensors', 'z_image_turbo_fp8.safetensors' ] ] },
	LoraLoaderModelOnly: { lora_name: [ MAPS.map( ( m ) => `${ T }comfy_tatami_${ m }.safetensors` ) ] },
	ConditioningLoader: { conditioning_name: [ 'COMBO', { options: [ 'albedo', 'normals', 'depth' ].map( ( c ) => `${ T }marigold_v2_${ c }_conditioning.safetensors` ) } ] },
	VAELoader: { vae_name: [ [ ...[ 'albedo', 'normals', 'depth_log_stage2' ].map( ( c ) => `${ T }marigold_v2_${ c }_vae.safetensors` ), 'z-image-ae.safetensors' ] ] },
	CLIPLoader: { clip_name: [ [ 'qwen_3_4b.safetensors' ] ] }, MarigoldV2PostProcess: {}, SeamlessTiling: {}, SaveImageAdvanced: {},
};
const jobs = [], done = new Map(); let failNext = [], uploads = 0, freed = 0;
const comfy = http.createServer( async ( q, s ) => {

	const chunks = []; for await ( const c of q ) chunks.push( c );
	const body = Buffer.concat( chunks ), u = new URL( q.url, 'http://x' ), j = ( o, c = 200 ) => { s.writeHead( c, { 'Content-Type': 'application/json' } ); s.end( JSON.stringify( o ) ); };
	if ( u.pathname === '/system_stats' ) return j( {} );
	if ( u.pathname.startsWith( '/object_info/' ) ) { const n = u.pathname.slice( 13 ); return j( NAMES[ n ] ? { [ n ]: { input: { required: NAMES[ n ] } } } : {} ); }
	if ( u.pathname === '/upload/image' ) { uploads ++; return j( { name: /filename="([^"]+)"/.exec( body.toString( 'latin1' ) )[ 1 ], subfolder: '' } ); }
	if ( u.pathname === '/prompt' ) { const g = JSON.parse( body ).prompt, id = 'p' + jobs.length; jobs.push( g ); const f = failNext.shift(); done.set( id, f ? { status: { status_str: 'error', messages: [ [ 'execution_error', { exception_message: f } ] ] } } : { status: { completed: true }, outputs: { 9: { images: [ { filename: 'a.png', type: 'output' } ] } } } ); return j( { prompt_id: id } ); }
	if ( u.pathname.startsWith( '/history/' ) ) { const id = u.pathname.slice( 9 ); return j( { [ id ]: done.get( id ) } ); }
	if ( u.pathname === '/view' ) { s.writeHead( 200 ); return s.end( PNG ); }
	if ( u.pathname === '/free' ) { freed ++; return j( {} ); }
	j( {}, 404 );

} );
await new Promise( ( r ) => comfy.listen( 0, '127.0.0.1', r ) );
const url = `http://127.0.0.1:${ comfy.address().port }`, tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'mat-' ) ), dir = path.join( tmp, 'mine' ), packDir = path.join( tmp, 'pack' );
const make = ( o = {} ) => createMaterials( { dir, packDir, url, env: {}, poll: 5, ...o } );
let n = 0; const ok = ( name ) => { n ++; console.log( '  ok', name ); };
try {

	// wiring: roughness and ao must not get a last step (they came out white and inside out with one)
	const f = pickFiles( { unet: NAMES.UNETLoader.unet_name[ 0 ], lora: NAMES.LoraLoaderModelOnly.lora_name[ 0 ], cond: NAMES.ConditioningLoader.conditioning_name[ 1 ].options, vae: NAMES.VAELoader.vae_name[ 0 ], clip: [ 'qwen_3_4b.safetensors' ] } );
	assert.deepEqual( f.missing, [] ); assert.equal( f.words, true );
	const last = ( m ) => mapGraph( f.files, m, { image: 'x.png', prefix: 'p' } )[ 16 ]?.inputs.prediction;
	assert.deepEqual( MAPS.map( last ), [ 'albedo', 'normals', 'depth', undefined, undefined ] );
	assert.equal( mapGraph( f.files, 'height', { image: 'x', prefix: 'p' } )[ 17 ].inputs[ 'format.bit_depth' ], '16-bit' );
	assert.equal( mapGraph( f.files, 'ao', { image: 'x', prefix: 'p', photo: true } )[ 9 ].inputs.pixels[ 0 ], '18' ); ok( 'wiring' );
	assert.equal( f.files.drawer, 'Z-Image Turbo' );
	const newer = pickFiles( { unet: [ 'z_image_turbo_fp8.safetensors', 'moss_image_base_int8_convrot.safetensors' ], clip: [ 'qwen_3_4b.safetensors', 'qwen3.5_9b_w4a8_gptq.safetensors' ], vae: [ 'ae.safetensors', 'flux2-vae_small.safetensors' ] } );
	assert.equal( newer.files.drawer, 'MOSS-Image' );
	const g = textureGraph( newer.files, { prompt: 'p', seed: 1, size: 2048, prefix: 'x' } );
	assert.deepEqual( [ g[ 1 ].inputs.unet_name, g[ 2 ].inputs.type, g[ 9 ].inputs.model[ 0 ], g[ 11 ].inputs.vae[ 0 ] ], [ 'moss_image_base_int8_convrot.safetensors', 'moss_image', '6', '10' ] ); ok( 'MOSS-Image is used before Z-Image, and tiles' );
	assert.equal( slugOf( '../../Diner  Floor!' ), 'diner-floor' ); ok( 'names become safe folder names' );

	const m = make(), st = await m.status();
	assert.deepEqual( st, { available: true, words: true, missing: [] } ); ok( 'finds the models in a subfolder' );

	// a batch: pictures first, then map by map; the chat model is unloaded before and loaded after
	const order = [];
	const m2 = make( { pause: async ( c ) => { order.push( 'pause ' + c.port + ' ' + jobs.length ); return { resume: async () => { order.push( 'resume ' + jobs.length ); return { ok: true }; } }; } } );
	failNext = [ 'list index out of range' ]; // a passing error: tried again
	assert.equal( ( await m2.start( [ { name: 'Floor', describe: 'red tiles', seed: 7 }, { name: 'Bare Steel', describe: 'steel', metal: true, finish: 'polished' } ], { model: { port: 8080 } } ) ).ok, true );
	assert.match( ( await m2.start( [ { name: 'x', describe: 'y' } ] ) ).error, /already/ );
	let r = await m2._wait();
	assert.equal( r.state, 'ready', r.error ); assert.equal( r.done, 12 ); assert.equal( jobs.length, 13 ); assert.equal( uploads, 2 ); assert.equal( freed, 1 );
	assert.deepEqual( order, [ 'pause 8080 0', 'resume 13' ] );
	const lora = jobs.slice( 3 ).map( ( g ) => g[ 5 ].inputs.lora_name.match( /tatami_(\w+)\./ )[ 1 ] ); assert.deepEqual( lora, MAPS.flatMap( ( x ) => [ x, x ] ) );
	assert.equal( m2.read( 'floor' ).seed, 7 ); assert.equal( m2.urls( 'bare-steel' ).metalness, 1 ); assert.match( m2.urls( 'floor' ).ao_url, /floor\/ao\?v=/ );
	assert.deepEqual( fs.readdirSync( dir ).sort(), [ 'bare-steel', 'floor' ] ); ok( 'batch, retry, unload and reload' );

	// out of memory is said in plain words, is not tried again, keeps the old material, and the chat model still comes back
	order.length = 0; failNext = [ 'CUDA out of memory' ]; const before = jobs.length;
	await m2.start( [ { name: 'Floor', describe: 'blue tiles' } ], { model: { port: 8080 } } ); r = await m2._wait();
	assert.equal( r.state, 'failed' ); assert.match( r.error, /ran out of memory/ ); assert.equal( jobs.length, before + 1 ); assert.equal( order.length, 2 ); assert.equal( m2.read( 'floor' ).seed, 7 );
	assert.ok( ! fs.readdirSync( dir ).some( ( x ) => x.startsWith( '.tmp' ) ) ); ok( 'a failure leaves nothing half made' );

	// a picture instead of words
	await m.start( [ { name: 'Photo', picture: PNG } ] ); r = await m._wait(); assert.equal( r.state, 'ready', r.error ); assert.equal( r.total, 5 );
	assert.equal( m.read( 'photo' ).tiles, false ); ok( 'from a picture' );

	// refusals
	fs.mkdirSync( path.join( packDir, 'diner' ), { recursive: true } ); fs.writeFileSync( path.join( packDir, 'diner', 'material.json' ), '{"name":"Diner","metal":false}' ); fs.writeFileSync( path.join( packDir, 'diner', 'basecolor.jpg' ), 'x' );
	assert.match( ( await m.start( [ { name: 'Diner', describe: 'x' } ] ) ).error, /sample pack/ );
	assert.match( ( await m.start( [ { name: '//', describe: 'x' } ] ) ).error, /name/ ); assert.match( ( await m.start( [ { name: 'a' } ] ) ).error, /Describe/ );
	assert.match( ( await m.start( Array.from( { length: 9 }, ( _, i ) => ( { name: 'a' + i, describe: 'x' } ) ) ) ).error, /At most 8/ );
	assert.match( ( await make( { gpuLock: () => ( { held: true, holder: 'render' } ) } ).start( [ { name: 'a', describe: 'x' } ] ) ).error, /in use by render/ );
	assert.equal( ( await make( { url: 'http://example.com' } ).status() ).available, false ); assert.equal( ( await make( { env: { THREEJS_MATERIALS: 'off' } } ).status() ).available, false );
	assert.equal( ( await make( { url: 'http://127.0.0.1:9' } ).status() ).available, false ); ok( 'refusals' );
	assert.deepEqual( m.list().map( ( x ) => x.slug ).sort(), [ 'bare-steel', 'diner', 'floor', 'photo' ] );
	assert.equal( m.fileFor( '../mine/floor', 'ao' ), null ); assert.equal( m.fileFor( 'floor', '../material' ), null ); ok( 'library' );

	// routes: only the panel's own page
	const call = async ( method, p, headers, body ) => { let out; await handleMaterials( m, { method, headers }, {}, new URL( 'http://h' + p ), { send: ( _, c, o ) => { out = [ c, o ]; }, readBody: async () => JSON.stringify( body || {} ), serveFile: ( _, f ) => { out = [ 200, f ]; }, local: ( q ) => q.headers.host === '127.0.0.1:1' } ); return out; };
	assert.equal( ( await call( 'GET', '/api/materials', { host: 'evil' } ) )[ 0 ], 403 );
	assert.equal( ( await call( 'POST', '/api/materials/make', { host: '127.0.0.1:1', origin: 'null' }, {} ) )[ 0 ], 403 );
	assert.equal( ( await call( 'GET', '/api/materials/file/floor/normal', { host: '127.0.0.1:1' } ) )[ 0 ], 200 ); ok( 'routes' );


	// finish and metal map: a polished material is shinier, and the bundled pack is complete
	assert.equal( m2.urls( 'bare-steel' ).roughness, 0.2 ); assert.equal( m2.urls( 'floor' ).roughness, 0.65 ); assert.equal( createMaterials( { dir: path.join( tmp, 'none' ), packDir: new URL( '../materials', import.meta.url ).pathname.replace( /^\/(\w:)/, '$1' ), url, env: {} } ).urls( 'diner-floor' ).roughness, 1 );
	const real = createMaterials( { dir: path.join( tmp, 'none' ), packDir: new URL( '../materials', import.meta.url ).pathname.replace( /^\/(\w:)/, '$1' ), url, env: {} } ), pack = real.list();
	assert.deepEqual( pack.map( ( p ) => p.slug ).sort(), [ 'cracked-red-vinyl', 'diner-floor', 'rusted-chrome', 'stained-wall-tile', 'worn-wood-counter' ] );
	for ( const p of pack ) { const u = real.urls( p.slug ); assert.ok( u.url && u.normal_url && u.rough_url && u.ao_url && p.licence, p.slug ); assert.equal( !! u.metal_url, p.slug === 'rusted-chrome' ); }
	assert.ok( real.fileFor( 'rusted-chrome', 'metal' ) ); ok( 'finish, metal map and the bundled sample pack' );
	console.log( `materials: ${ n } groups passed` );
} finally { comfy.close(); comfy.closeAllConnections(); fs.rmSync( tmp, { recursive: true, force: true } ); }
