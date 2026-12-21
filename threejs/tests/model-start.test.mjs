// node tests/model-start.test.mjs — the picker's Start button, server side (model-start.mjs), against stand-in
// servers only: two fake command-started model servers, a fake LM Studio and a fake Ollama, on free ports, with a
// temporary config folder. It never touches a real model server, and never reads this PC's providers.local.json.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createModelStarter, handleModelStart } from '../model-start.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const FAKE = path.join( HERE, 'fixtures', 'fake-model-server.mjs' );
const NODE = `"${ process.execPath }"`;
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const freePort = () => new Promise( ( r ) => { const s = net.createServer().listen( 0, '127.0.0.1', () => { const p = s.address().port; s.close( () => r( p ) ); } ); } );
const answers = async ( port ) => { try { await fetch( `http://127.0.0.1:${ port }/v1/models`, { signal: AbortSignal.timeout( 800 ) } ); return true; } catch { return false; } };
let pass = 0;
const aok = async ( name, fn ) => { await fn(); pass ++; console.log( '  ok  ' + name ); };

const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'modelstart-' ) );
const [ pA, pB, pC, pLM, pOL, pApi ] = await Promise.all( [ 1, 2, 3, 4, 5, 6 ].map( freePort ) );
const marker = path.join( dir, 'INJECTED' );
fs.writeFileSync( path.join( dir, 'model-profiles.json' ), JSON.stringify( { models: [
	{ id: 'alpha', label: 'Alpha', port: pA },
	{ id: 'beta', label: 'Beta', port: pB },
	{ id: 'gamma', label: 'Gamma (no command)', port: pC, start: `${ NODE } -e "require('fs').writeFileSync('${ marker.replace( /\\/g, '/' ) }','x')"` }, // a "start" in the shared file is never run
	{ id: 'lm', label: 'LM model', port: pLM, via: 'lmstudio', load: 'pub/lm-model' },
	{ id: 'ol', label: 'Ollama model', port: pOL, via: 'ollama', load: 'ol-model:latest' },
] } ) );
const writeLocal = ( extra = {} ) => fs.writeFileSync( path.join( dir, 'providers.local.json' ), JSON.stringify( { models: {
	alpha: { start: `${ NODE } "${ FAKE }" --port ${ pA } --name alpha --load-ms 1500`, stop: `${ NODE } "${ FAKE }" --stop ${ pA }`, ready_timeout_s: 30 },
	beta: { start: `${ NODE } "${ FAKE }" --port ${ pB } --name beta --load-ms 300`, stop: `${ NODE } "${ FAKE }" --stop ${ pB }`, ready_timeout_s: 30 },
}, ...extra } ) );
writeLocal();

// fake LM Studio and Ollama: record what they are asked
const lm = { loaded: [ { key: 'pub/old-model', id: 'pub/old-model' } ], calls: [] }, ol = { loaded: [ 'old:latest' ], calls: [] };
const json = ( res, code, o ) => { res.writeHead( code, { 'Content-Type': 'application/json' } ); res.end( JSON.stringify( o ) ); };
const body = ( req ) => new Promise( ( r ) => { let s = ''; req.on( 'data', ( c ) => s += c ); req.on( 'end', () => r( s ? JSON.parse( s ) : {} ) ); } );
const lmSrv = http.createServer( async ( req, res ) => {

	if ( req.url === '/api/v1/models' ) return json( res, 200, { models: [ 'pub/old-model', 'pub/lm-model' ].map( ( key ) => ( { key, display_name: key, loaded_instances: lm.loaded.filter( ( x ) => x.key === key ).map( ( x ) => ( { id: x.id } ) ) } ) ) } );
	const b = await body( req ); lm.calls.push( [ req.url, b ] );
	if ( req.url === '/api/v1/models/unload' ) { lm.loaded = lm.loaded.filter( ( x ) => x.id !== b.instance_id ); return json( res, 200, { instance_id: b.instance_id } ); }
	if ( req.url === '/api/v1/models/load' ) { lm.loaded.push( { key: b.model, id: b.model } ); return json( res, 200, { instance_id: b.model, status: 'loaded' } ); }
	json( res, 404, {} );

} ).listen( pLM, '127.0.0.1' );
const olSrv = http.createServer( async ( req, res ) => {

	if ( req.url === '/api/ps' ) return json( res, 200, { models: ol.loaded.map( ( m ) => ( { name: m, model: m } ) ) } );
	const b = await body( req ); ol.calls.push( [ req.url, b ] );
	if ( req.url === '/api/generate' ) { if ( b.keep_alive === 0 ) ol.loaded = ol.loaded.filter( ( m ) => m !== b.model ); else ol.loaded.push( b.model ); return json( res, 200, { done: true } ); }
	json( res, 404, {} );

} ).listen( pOL, '127.0.0.1' );

let lock = { held: false };
const starter = createModelStarter( { dir, gpuLock: () => lock } );
const until = async ( want, ms = 30000 ) => { const seen = new Set(), t = Date.now(); while ( Date.now() - t < ms ) { const s = starter.status().state; seen.add( s ); if ( want.includes( s ) ) return [ ...seen ]; await sleep( 100 ); } throw new Error( 'timed out, saw ' + [ ...seen ] ); };

// the HTTP routes, as server.mjs wires them
const send = ( res, code, o ) => json( res, code, o );
const readBody = ( req ) => new Promise( ( r ) => { let s = ''; req.on( 'data', ( c ) => s += c ); req.on( 'end', () => r( s ) ); } );
const api = http.createServer( ( req, res ) => handleModelStart( starter, req, res, new URL( req.url, 'http://x' ), { send, readBody } ) ).listen( pApi, '127.0.0.1' );
const call = async ( p, { method = 'GET', origin, body: b } = {} ) => { const r = await fetch( `http://127.0.0.1:${ pApi }${ p }`, { method, headers: { ...( origin ? { Origin: origin } : {} ), 'Content-Type': 'application/json' }, body: b ? JSON.stringify( b ) : undefined } ); return { status: r.status, json: await r.json() }; };
const OWN = `http://127.0.0.1:${ pApi }`;

try {

	await aok( 'list: which ids can start, and no command text or path leaves the server', async () => {

		const l = ( await call( '/api/model-start' ) ).json;
		assert.deepEqual( l.models.map( ( m ) => [ m.id, m.can_start, m.how ] ), [ [ 'alpha', true, 'command' ], [ 'beta', true, 'command' ], [ 'gamma', false, null ], [ 'lm', true, 'lmstudio' ], [ 'ol', true, 'ollama' ] ] );
		assert.ok( ! /fake-model-server|--port|node/i.test( JSON.stringify( l ) ) );

	} );

	await aok( 'only the panel\'s own page may ask: no Origin, a foreign Origin and Origin null are refused', async () => {

		for ( const origin of [ undefined, 'http://evil.example', 'null' ] ) assert.equal( ( await call( '/api/model-start', { method: 'POST', origin, body: { id: 'alpha', confirm: true } } ) ).status, 403 );
		assert.equal( ( await call( '/api/model-start', { origin: 'http://evil.example' } ) ).status, 403 );
		assert.equal( await answers( pA ), false );

	} );

	await aok( 'a request cannot bring its own command: unknown ids, ids without a user-written command and extra fields do nothing', async () => {

		const inject = `${ NODE } -e "require('fs').writeFileSync('${ marker.replace( /\\/g, '/' ) }','x')"`;
		const a = await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'gamma', confirm: true, start: inject, command: inject, stop: inject } } );
		assert.equal( a.status, 400 ); assert.match( a.json.error, /no start command is set/ );
		assert.equal( ( await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'nope', confirm: true } } ) ).status, 400 );
		assert.equal( ( await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: inject, confirm: true } } ) ).status, 400 );
		assert.equal( ( await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'alpha' } } ) ).status, 400 ); // no confirm
		await sleep( 600 );
		assert.equal( fs.existsSync( marker ), false );
		assert.equal( starter.status().state, 'idle' );

	} );

	await aok( 'GPU lock held: nothing starts', async () => {

		lock = { held: true, holder: 'render-job' };
		const r = await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'alpha', confirm: true } } );
		assert.equal( r.status, 409 ); assert.match( r.json.error, /in use by render-job/ );
		assert.equal( ( await call( '/api/model-start' ) ).json.gpu.held, true );
		lock = { held: false };

	} );

	await aok( 'start alpha: stopping (LM Studio and Ollama unload through their own APIs), starting, loading, then ready once /v1/models answers', async () => {

		const plan = ( await call( '/api/model-start/plan', { method: 'POST', origin: OWN, body: { id: 'alpha' } } ) ).json;
		assert.equal( plan.ok, true ); assert.deepEqual( plan.will_stop.map( ( x ) => `${ x.name } (${ x.where })` ), [ 'pub/old-model (LM Studio)', 'old:latest (Ollama)' ] ); // other apps' models are unloaded too
		assert.ok( ! /fake-model-server/.test( JSON.stringify( plan ) ) );
		const r = await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'alpha', confirm: true } } );
		assert.equal( r.json.state, 'stopping' );
		assert.equal( ( await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'beta', confirm: true } } ) ).status, 409 ); // one at a time
		const seen = await until( [ 'ready', 'failed' ] );
		assert.equal( starter.status().state, 'ready' );
		assert.ok( seen.includes( 'loading' ), 'saw ' + seen );
		assert.deepEqual( lm.loaded, [] ); assert.deepEqual( ol.loaded, [] );
		assert.deepEqual( lm.calls.at( - 1 ), [ '/api/v1/models/unload', { instance_id: 'pub/old-model' } ] );
		assert.deepEqual( ol.calls.at( - 1 ), [ '/api/generate', { model: 'old:latest', keep_alive: 0 } ] );
		assert.equal( ( await ( await fetch( `http://127.0.0.1:${ pA }/v1/models` ) ).json() ).data[ 0 ].id, 'alpha' );

	} );

	await aok( 'start beta: the plan warns that Alpha stops, then alpha is stopped and beta answers', async () => {

		const plan = ( await call( '/api/model-start/plan', { method: 'POST', origin: OWN, body: { id: 'beta' } } ) ).json;
		assert.deepEqual( plan.will_stop, [ { name: 'Alpha', where: 'port ' + pA } ] );
		await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'beta', confirm: true } } );
		const seen = await until( [ 'ready', 'failed' ] );
		assert.equal( starter.status().state, 'ready', JSON.stringify( starter.status() ) );
		assert.ok( seen.includes( 'stopping' ) );
		assert.equal( await answers( pA ), false ); assert.equal( await answers( pB ), true );

	} );

	await aok( 'LM Studio and Ollama models load through their own APIs (and beta is stopped first)', async () => {

		await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'lm', confirm: true } } );
		await until( [ 'ready', 'failed' ] );
		assert.equal( starter.status().state, 'ready', JSON.stringify( starter.status() ) );
		assert.deepEqual( lm.calls.at( - 1 ), [ '/api/v1/models/load', { model: 'pub/lm-model' } ] );
		assert.equal( await answers( pB ), false );
		await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'ol', confirm: true } } );
		await until( [ 'ready', 'failed' ] );
		assert.equal( starter.status().state, 'ready', JSON.stringify( starter.status() ) );
		assert.deepEqual( ol.calls.at( - 1 ), [ '/api/generate', { model: 'ol-model:latest' } ] );
		assert.deepEqual( lm.loaded, [] ); // starting the Ollama model unloaded LM Studio's

	} );

	await aok( 'a server with no stop command on the wanted port is not killed: Start is refused with what to do', async () => {

		writeLocal(); // gamma still has no command; start a stray server on alpha's port with alpha's stop removed
		fs.writeFileSync( path.join( dir, 'providers.local.json' ), JSON.stringify( { models: { alpha: { start: `${ NODE } "${ FAKE }" --port ${ pA }` } } } ) );
		const stray = http.createServer( ( q, s ) => json( s, 200, { data: [ { id: 'stray' } ] } ) ).listen( pA, '127.0.0.1' );
		const r = await call( '/api/model-start', { method: 'POST', origin: OWN, body: { id: 'alpha', confirm: true } } );
		assert.equal( r.status, 400 ); assert.match( r.json.error, /no stop command is set/ );
		assert.equal( await answers( pA ), true );
		stray.close();

	} );

	console.log( `model-start: ${ pass } checks passed` );

} finally {

	for ( const p of [ pA, pB ] ) await fetch( `http://127.0.0.1:${ p }/quit`, { method: 'POST' } ).catch( () => {} );
	lmSrv.close(); olSrv.close(); api.close();
	fs.rmSync( dir, { recursive: true, force: true } );

}
