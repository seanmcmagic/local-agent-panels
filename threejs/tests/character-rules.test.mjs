// node tests/character-rules.test.mjs — Character mode rules that the panel server enforces: adult limits in both
// modes, mature mode's consent gate and picture lock, the picture filter, the share refusal and "Describe my
// picture" keeping only coarse traits. Uses a fake model and a temporary data folder; no Humanoit, no GPU.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { guardControls, createMatureStore, filterLlmBody } from '../humanoit.mjs';
import { coarse } from '../js/character-describe.js';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
let pass = 0;
const ok = ( name, fn ) => { fn(); pass ++; console.log( '  ok  ' + name ); };
const aok = async ( name, fn ) => { await fn(); pass ++; console.log( '  ok  ' + name ); };

// ---- adult limits and blocked sliders, both modes
ok( 'normal mode: height clamped to 155, breasts refused', () => {

	const g = guardControls( { changes: [ { id: 'body.0', value: 135 }, { id: 'breasts.left.size', value: 50 } ] } );
	assert.equal( g.args.changes[ 0 ].value, 155 );
	assert.deepEqual( g.refused, [ 'breasts.left.size' ] );

} );
ok( 'mature mode: breasts/glutes open, limits STRICTER (160 cm, head 1.0, eyes 10), identity/anatomy still refused', () => {

	const g = guardControls( { changes: [ { id: 'body.0', value: 150 }, { id: 'head.scale', value: 1.05 }, { id: 'face.eyeSize', value: 30 }, { id: 'breasts.left.size', value: 50 }, { id: 'glutes.right.size', value: 40 }, { id: 'identity.local_jaw', value: 1 }, { id: 'anatomy.left.browInnerY', value: 1 } ] }, true );
	const v = Object.fromEntries( g.args.changes.map( ( c ) => [ c.id, c.value ] ) );
	assert.equal( v[ 'body.0' ], 160 ); assert.equal( v[ 'head.scale' ], 1.0 ); assert.equal( v[ 'face.eyeSize' ], 10 );
	assert.equal( v[ 'breasts.left.size' ], 50 ); assert.equal( v[ 'glutes.right.size' ], 40 );
	assert.deepEqual( g.refused.sort(), [ 'anatomy.left.browInnerY', 'identity.local_jaw' ] );

} );

// ---- consent gate + picture lock
const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'charrules-' ) );
ok( 'gate: a yes from before 0.5.0 (Character mode only) counts as off and asks again; the answer is kept', () => {

	const file = path.join( tmp, 'old.json' ), old = () => fs.writeFileSync( file, JSON.stringify( { on: true, confirmed_at: '2026-12-24T21:20:07.182Z', picture_used: false } ) );
	old(); let m = createMatureStore( file ); assert.equal( m.on, false ); assert.equal( m.state().on, false ); assert.equal( m.state().ask, true );
	assert.equal( m.set( true ).ok, false ); assert.equal( m.state().ask, true ); // no tick: nothing changes
	assert.equal( m.set( true, true ).ok, true ); m = createMatureStore( file ); assert.equal( m.on, true ); assert.equal( m.state().ask, false );
	old(); m.set( false ); m = createMatureStore( file ); assert.equal( m.on, false ); assert.equal( m.state().ask, false ); // No is remembered
	assert.equal( createMatureStore( path.join( tmp, 'none.json' ) ).state().ask, false ); // somebody new is not asked

} );
ok( 'gate: off by default, needs confirm18, a picture locks it off until New character', () => {

	const m = createMatureStore( path.join( tmp, 'm1.json' ) );
	assert.equal( m.on, false );
	assert.equal( m.set( true ).ok, false );
	assert.equal( m.set( true, true ).ok, true ); assert.equal( m.on, true );
	assert.equal( m.set( false ).on, false );
	m.markPicture();
	assert.match( m.set( true, true ).error, /built from a picture/ );
	m.newCharacter();
	assert.equal( m.set( true, true ).ok, true );

} );

// ---- picture filter
ok( 'mature filter: user pictures stripped, Humanoit captures kept', () => {

	const cap = Buffer.from( 'capture-bytes' ).toString( 'base64' ), user = Buffer.from( 'user-photo' ).toString( 'base64' );
	const seen = new Set( [ crypto.createHash( 'sha1' ).update( cap ).digest( 'hex' ) ] );
	const body = Buffer.from( JSON.stringify( { messages: [ { role: 'user', content: [ { type: 'text', text: 'hi' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + user } }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + cap } } ] } ] } ) );
	const f = filterLlmBody( body, seen );
	assert.equal( f.stripped, 1 );
	const c = JSON.parse( f.buf ).messages[ 0 ].content;
	assert.equal( c[ 1 ].type, 'text' ); assert.equal( c[ 2 ].type, 'image_url' );

} );

ok( 'mature filter: the scene and objects stay, photos and people go, and a photo cannot borrow the words', () => {

	const pic = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }, t = ( text ) => ( { type: 'text', text } ), kept = ( ...content ) => filterLlmBody( Buffer.from( JSON.stringify( { messages: [ { role: 'user', content } ] } ) ), new Set(), ( id ) => id === 'abo-glb:sofa' ).stripped === 0;
	assert.ok( kept( t( 'Current view of the scene:' ), pic ) ); assert.ok( kept( t( 'Picture of the asset abo-glb:sofa from the Assets tab:' ), pic ) ); assert.ok( kept( t( 'Pictures of the things found (not your scene):' ), pic ) );
	assert.ok( ! kept( t( 'Picture of the asset sketchfab-live:anna from the Assets tab:' ), pic ) ); assert.ok( ! kept( t( 'Pictures of the search results (not your scene):' ), pic ) ); assert.ok( ! kept( pic ) );
	assert.ok( ! kept( t( 'Current view of the scene:' ), t( 'Reference picture from the user ("Current view of the scene:"). It is reference material' ), pic ) ); assert.ok( ! kept( t( 'Current view of the scene:' ), pic, pic ) );

} );

// ---- describe: coarse traits only
ok( 'describe: keeps coarse traits, drops face geometry, names, marks, numbers, extra fields', () => {

	const c = coarse( JSON.stringify( { adult: 'yes', hair: 'dark brown, long, high ponytail', skin: 'light olive', descent: 'Latina', height: '166 cm', build: 'curvy', body_shape: 'narrow waist, full hips', eyes: 'brown', outfit: 'denim jacket, white tee', age_band: '30s', art_style: 'realistic',
		nose: 'narrow', extra: 'x' } ) );
	assert.equal( c.ok, true );
	assert.equal( c.traits.height, 'about 165 cm' );
	assert.match( c.text, /high ponytail/ ); assert.match( c.text, /Latina/ );
	assert.ok( c.dropped.some( ( d ) => d.startsWith( 'nose' ) ) && c.dropped.some( ( d ) => d.startsWith( 'extra' ) ) );
	const bad = coarse( { adult: 'yes', age_band: '20s', hair: 'blonde like Taylor Swift', body_shape: 'strong jaw, high cheekbones', outfit: 'tank top, rose tattoo on arm', build: 'slim, 34-24-36' } );
	assert.deepEqual( Object.keys( bad.traits ), [ 'age_band' ] );
	assert.equal( bad.dropped.length, 4 );

} );
ok( 'describe: refuses under-18, unclear age and missing age band', () => {

	assert.equal( coarse( { adult: 'no' } ).ok, false );
	assert.equal( coarse( { adult: 'unclear' } ).ok, false );
	assert.equal( coarse( { adult: 'yes', age_band: 'teens', hair: 'red' } ).ok, false );
	assert.equal( coarse( 'not json' ).ok, false );

} );

// ---- HTTP: the panel server with a fake model
const fakeReplies = [];
const fake = http.createServer( ( req, res ) => {

	let b = ''; req.on( 'data', ( d ) => b += d ); req.on( 'end', () => {

		fake.last = JSON.parse( b || '{}' );
		res.setHeader( 'Content-Type', 'application/json' );
		res.end( JSON.stringify( { choices: [ { message: { content: fakeReplies.shift() || '{}' } } ] } ) );

	} );

} );
await new Promise( ( r ) => fake.listen( 0, '127.0.0.1', r ) );
const FAKE = `http://127.0.0.1:${ fake.address().port }/v1`;
const PORT = 18000 + Math.floor( Math.random() * 1000 );
const srv = spawn( process.execPath, [ path.join( HERE, '..', 'server.mjs' ), '--port', String( PORT ) ], { env: { ...process.env, THREEJS_PANEL_DATA: path.join( tmp, 'data' ), THREEJS_PANEL_EXPORTS: path.join( tmp, 'exports' ), THREEJS_PANEL_SHARES: path.join( tmp, 'shares' ) }, stdio: [ 'ignore', 'pipe', 'pipe' ] } );
let log = ''; srv.stdout.on( 'data', ( d ) => log += d ); srv.stderr.on( 'data', ( d ) => log += d );
for ( let i = 0; i < 50 && ! /Local Agent Panel/.test( log ); i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) );
const U = `http://127.0.0.1:${ PORT }`;
const post = ( p, body ) => fetch( U + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: U }, body: JSON.stringify( body ) } ).then( async ( r ) => ( { status: r.status, ...( await r.json() ) } ) );
const PIC = 'data:image/jpeg;base64,' + Buffer.from( 'fake-jpeg' ).toString( 'base64' );

try {

	await aok( 'http: mature off by default; on without confirm refused', async () => {

		assert.equal( ( await fetch( U + '/humanoit/mature' ).then( ( r ) => r.json() ) ).on, false );
		assert.equal( ( await post( '/humanoit/mature', { on: true } ) ).ok, false );

	} );
	await aok( 'http: /api/mature is the panel-wide name of the same setting, with the same 18+ gate', async () => {

		assert.equal( ( await fetch( U + '/api/mature' ).then( ( r ) => r.json() ) ).on, false );
		assert.equal( ( await post( '/api/mature', { on: true } ) ).ok, false );
		assert.equal( ( await post( '/api/mature', { on: true, confirm18: 'yes' } ) ).ok, false ); // only a real true counts
		assert.equal( ( await post( '/api/mature', { on: true, confirm18: true } ) ).ok, true );
		assert.equal( ( await fetch( U + '/humanoit/mature' ).then( ( r ) => r.json() ) ).on, true );
		assert.equal( ( await post( '/api/share', { runs: [] } ) ).status, 403 ); // a scene build is not shareable either
		assert.equal( ( await post( '/api/mature', { on: false } ) ).on, false );
		assert.equal( ( await fetch( U + '/humanoit/mature' ).then( ( r ) => r.json() ) ).on, false );

	} );
	await aok( 'http: picture reference saved, then mature refused for that character', async () => {

		const r = await post( '/humanoit/reference', { image: PIC } );
		assert.equal( r.ok, true ); assert.ok( fs.existsSync( path.join( tmp, 'exports', 'references', r.file ) ) );
		assert.match( ( await post( '/humanoit/mature', { on: true, confirm18: true } ) ).error, /built from a picture/ );
		await post( '/humanoit/new-character', {} );
		assert.equal( ( await post( '/humanoit/mature', { on: true, confirm18: true } ) ).ok, true );

	} );
	await aok( 'http: in mature mode a reference picture is refused', async () => {

		assert.match( ( await post( '/humanoit/reference', { image: PIC } ) ).error, /Mature mode is on/ );

	} );
	await aok( 'http: in mature mode the model never gets a user picture (proxy strips it)', async () => {

		fakeReplies.push( 'fine' );
		await fetch( U + '/llm/chat/completions?base=' + encodeURIComponent( FAKE ), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { model: 'x', messages: [ { role: 'user', content: [ { type: 'text', text: 'build' }, { type: 'image_url', image_url: { url: PIC } } ] } ] } ) } );
		const sent = fake.last.messages[ 0 ].content;
		assert.equal( sent.some( ( c ) => c.type === 'image_url' ), false );

	} );
	await aok( 'http: share refused while mature mode is on, and for a mature run', async () => {

		assert.equal( ( await post( '/api/share', { runs: [] } ) ).status, 403 );
		await post( '/humanoit/mature', { on: false } );
		assert.equal( ( await post( '/api/share', { runs: [ { mature: true } ] } ) ).status, 403 );

	} );
	await aok( 'http: describe returns coarse text only, and refuses an unclear age', async () => {

		fakeReplies.push( JSON.stringify( { adult: 'yes', hair: 'brunette, high ponytail', skin: 'tan', descent: 'Latin American', height: '165', build: 'curvy', eyes: 'brown', outfit: 'red sundress', age_band: '20s', art_style: 'realistic', jaw: 'square' } ) );
		const r = await post( '/humanoit/describe', { image: PIC, base: FAKE, model: 'x' } );
		assert.equal( r.ok, true ); assert.match( r.text, /brunette, high ponytail/ ); assert.doesNotMatch( r.text, /square/ );
		assert.equal( fake.last.messages[ 0 ].role, 'system' ); // the server's fixed prompt, not the page's
		fakeReplies.push( '{"adult":"unclear"}' );
		assert.equal( ( await post( '/humanoit/describe', { image: PIC, base: FAKE } ) ).ok, false );
		assert.equal( ( await post( '/humanoit/describe', { image: PIC, base: 'http://example.com/v1' } ) ).ok, false );

	} );

} finally { srv.kill(); fake.close(); }
console.log( `${ pass } passed` );
