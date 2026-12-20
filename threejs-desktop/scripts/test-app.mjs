#!/usr/bin/env node
// Headless end-to-end check of the desktop app. No window is ever shown (THREEJS_APP_TEST=1).
//   node scripts/test-app.mjs                 (from source: electron .)
//   node scripts/test-app.mjs "<path to exe>" (a packaged build)
// Checks: the server starts (off 8870 when 8870 is taken), the page loads with the right title and
// header, a scripted fake-model build finishes ok:true through the app, a second launch exits and
// reaches the first, and closing the window quits the app and frees the port.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const FAKE = path.resolve( HERE, '..', 'threejs', 'harness', 'fake-llm.mjs' );
const exe = process.argv[ 2 ] ? path.resolve( process.argv[ 2 ] ) : path.join( HERE, 'node_modules', 'electron', 'dist', 'electron.exe' );
const appArgs = process.argv[ 2 ] ? [] : [ HERE ];
// A portable build is a wrapper that unpacks the app to %TEMP% and runs it, so launches are slower
// and the app's pid is not the spawned one: the app's own pid comes from its log.
const slow = /portable/i.test( exe ) ? 4 : 1;
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const results = [];
const check = ( name, ok, detail ) => { results.push( { name, ok: !! ok, detail } ); console.log( `${ ok ? 'PASS' : 'FAIL' }  ${ name }  ${ JSON.stringify( detail ) }` ); };

const freePort = () => new Promise( ( r ) => { const s = net.createServer().listen( 0, '127.0.0.1', () => { const p = s.address().port; s.close( () => r( p ) ); } ); } );
const portOpen = ( port ) => new Promise( ( r ) => { const c = net.connect( port, '127.0.0.1' ); c.once( 'connect', () => { c.destroy(); r( true ); } ); c.once( 'error', () => r( false ) ); } );
const readLog = ( f ) => fs.existsSync( f ) ? fs.readFileSync( f, 'utf8' ).trim().split( '\n' ).filter( Boolean ).map( ( l ) => JSON.parse( l ) ) : [];
async function waitFor( fn, ms, what ) {

	const end = Date.now() + ms;
	while ( Date.now() < end ) { const v = await fn(); if ( v ) return v; await sleep( 250 ); }
	throw new Error( 'timed out waiting for ' + what );

}

function cdp( wsUrl ) {

	const ws = new WebSocket( wsUrl );
	let n = 0; const pending = new Map();
	ws.onmessage = ( m ) => { const d = JSON.parse( m.data ); if ( pending.has( d.id ) ) { pending.get( d.id )( d ); pending.delete( d.id ); } };
	const ready = new Promise( ( r, j ) => { ws.onopen = r; ws.onerror = j; } );
	return { ready, ws, send: ( method, params = {} ) => new Promise( ( r ) => { const id = ++ n; pending.set( id, r ); ws.send( JSON.stringify( { id, method, params } ) ); } ) };

}

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'threejs-app-test-' ) );
const LOG = path.join( tmp, 'app.log' ), RESULT = path.join( tmp, 'result.json' );
const started = [];
let holder = null;

try {

	// Take 8870 ourselves if it is free, so the fallback path is what gets tested.
	const preferred = 8870;
	if ( await portOpen( preferred ) ) check( '8870 already in use by something else (fallback case)', true, { port: preferred } );
	else { holder = net.createServer().listen( preferred, '127.0.0.1' ); await sleep( 200 ); check( 'held 8870 to force the fallback', true, { port: preferred } ); }

	const fakePort = await freePort();
	const fake = spawn( process.execPath, [ FAKE, '--port', String( fakePort ) ], { stdio: 'ignore' } );
	started.push( fake );
	await waitFor( () => portOpen( fakePort ), 10000, 'fake LLM' );

	const dbg = await freePort();
	const env = {
		...process.env, THREEJS_APP_TEST: '1', THREEJS_APP_LOG: LOG, THREEJS_APP_USERDATA: path.join( tmp, 'userdata' ),
		THREEJS_PANEL_EXPORTS: path.join( tmp, 'exports' ), THREEJS_PANEL_MODELS: path.join( tmp, 'models' ),
		// Results go to a throwaway folder; the dataset is read from THREEJS_APP_TEST_DATASET if given, else the bundled copy.
		THREEJS_PANEL_DATA: path.join( tmp, 'data' ),
		...( process.env.THREEJS_APP_TEST_DATASET ? { THREEJS_PANEL_DATASET: process.env.THREEJS_APP_TEST_DATASET } : {} ),
	};
	fs.mkdirSync( env.THREEJS_PANEL_MODELS, { recursive: true } );
	const t0 = Date.now();
	const first = spawn( exe, [ ...appArgs, `--remote-debugging-port=${ dbg }` ], {
		env: { ...env, THREEJS_APP_JOB: 'Build a small test scene (scripted fake model).', THREEJS_APP_BASE: `http://127.0.0.1:${ fakePort }/v1`, THREEJS_APP_RESULT: RESULT },
		stdio: 'ignore',
	} );
	started.push( first );
	let firstExit = null; first.on( 'exit', ( c ) => { firstExit = c ?? 'signal'; } );

	const listening = await waitFor( () => readLog( LOG ).find( ( e ) => e.event === 'server-listening' ), 30000 * slow, 'server-listening' );
	check( 'server started inside the app', true, { port: listening.port, ms: Date.now() - t0, panelRoot: listening.panelRoot } );
	check( 'picked a free port in 8871-8879 when 8870 was taken (same port each launch, so settings persist)', listening.port > preferred && listening.port < preferred + 10 && await portOpen( listening.port ), { port: listening.port } );
	const profiles = await fetch( `http://127.0.0.1:${ listening.port }/api/profiles` ).then( ( r ) => r.json() );
	const core = await fetch( `http://127.0.0.1:${ listening.port }/shared/agent-core/prompts.json` ).then( ( r ) => r.status );
	check( 'model profiles and shared agent-core served', ( profiles.models?.length || 0 ) > 0 && core === 200, { profiles: profiles.models?.length, ids: ( profiles.models || [] ).map( ( m ) => m.id || m.name ).slice( 0, 8 ), promptsJson: core } );
	// First-run setup: the server list and the scripted demo model (shared/agent-core/providers.json, demo-scripts.json).
	const fr = await fetch( `http://127.0.0.1:${ listening.port }/api/firstrun` ).then( ( r ) => r.json() ).catch( () => ( {} ) );
	const demo = await fetch( `http://127.0.0.1:${ listening.port }/demo/v1/models` ).then( ( r ) => r.json() ).catch( () => ( {} ) );
	check( 'first-run server list and demo model served', ( fr.presets || [] ).some( ( p ) => p.id === 'lmstudio' ) && ( fr.tiers || [] ).length > 0 && demo.data?.[ 0 ]?.id === 'demo-scripted', { presets: ( fr.presets || [] ).map( ( p ) => p.id ), detect: fr.detect, tiers: ( fr.tiers || [] ).length, demo: demo.data?.[ 0 ]?.id } );
	const tests = await fetch( `http://127.0.0.1:${ listening.port }/api/tests` ).then( ( r ) => r.json() ).catch( ( e ) => ( { error: String( e ) } ) );
	const ds = await fetch( `http://127.0.0.1:${ listening.port }/api/dataset?n=3` ).then( ( r ) => r.json() ).catch( ( e ) => ( { error: String( e ) } ) );
	const thumbUrl = ds.rows?.[ 0 ]?.thumb_url || ( ds.rows?.[ 0 ]?.sid && `/dataset/thumb/${ ds.rows[ 0 ].sid }.jpg` ); // older datasets had no thumb_url
	const thumb = thumbUrl ? await fetch( new URL( thumbUrl, `http://127.0.0.1:${ listening.port }/` ) ).then( ( r ) => r.status ) : null;
	const testCount = tests.prompts?.length ?? ( Array.isArray( tests ) ? tests.length : null );
	check( 'Test prompts list and dataset served', ! tests.error && ( ds.total || 0 ) > 0 && thumb === 200, { tests: testCount, datasetTotal: ds.total, firstRow: ds.rows?.[ 0 ]?.id, thumbUrl, thumbStatus: thumb } );
	const health = await fetch( `http://127.0.0.1:${ listening.port }/api/health` ).then( ( r ) => r.json() );
	check( '/api/health', health.ok === true, health );

	const loaded = await waitFor( () => readLog( LOG ).find( ( e ) => e.event === 'page-loaded' ), 30000, 'page-loaded' );
	const targets = await fetch( `http://127.0.0.1:${ dbg }/json/list` ).then( ( r ) => r.json() );
	const page = targets.find( ( t ) => t.type === 'page' && t.url.includes( `127.0.0.1:${ listening.port }` ) );
	const c = cdp( page.webSocketDebuggerUrl ); await c.ready;
	const ev = async ( expression ) => ( await c.send( 'Runtime.evaluate', { expression, returnByValue: true } ) ).result.result.value;
	const header = await waitFor( () => ev( "document.querySelector('.header .brand')?.textContent.trim()" ), 15000, 'header' );
	const htmlTitle = await ev( "document.querySelector('title').textContent" );
	check( 'window loads the panel (title + header)', htmlTitle === 'three.js Local Agent Panel' && header === 'three.js Local Agent Panel', { htmlTitle, header } );
	check( 'window title, and window never shown in test mode', loaded.windowTitle === 'three.js Local Agent Panel' && loaded.visible === false, { windowTitle: loaded.windowTitle, visible: loaded.visible } );

	const jr = await waitFor( () => readLog( LOG ).find( ( e ) => e.event === 'job-result' ), 180000, 'fake build result' );
	const result = JSON.parse( fs.readFileSync( RESULT, 'utf8' ) );
	if ( result.screenshot ) fs.writeFileSync( path.join( tmp, 'build.png' ), Buffer.from( result.screenshot.split( ',' )[ 1 ], 'base64' ) );
	const exported = fs.existsSync( env.THREEJS_PANEL_EXPORTS ) ? fs.readdirSync( env.THREEJS_PANEL_EXPORTS ) : [];
	check( 'fake-model build through the app', jr.ok === true && result.ok === true, { ok: result.ok, error: result.error, s: Math.round( ( Date.now() - t0 ) / 1000 ), objects: result.summary?.count, rounds: result.log?.[ 0 ]?.rounds?.length, exported } );

	// Second launch: must exit on its own and reach the first instance.
	const t1 = Date.now();
	const second = spawn( exe, appArgs, { env, stdio: 'ignore' } );
	started.push( second );
	const code2 = await waitFor( () => new Promise( ( r ) => { if ( second.exitCode !== null ) r( { code: second.exitCode } ); else setTimeout( () => r( null ), 200 ); } ), 20000 * slow, 'second launch to exit' );
	const seen = await waitFor( () => readLog( LOG ).find( ( e ) => e.event === 'second-instance' && e.pid === listening.pid ), 5000, 'second-instance event' ).catch( () => null );
	check( 'second launch exits and focuses the first', code2.code === 0 && !! seen && firstExit === null, { exitCode: code2.code, ms: Date.now() - t1, firstGotEvent: !! seen, firstStillRunning: firstExit === null } );

	// Quit: close the window like a user would; the app must exit and free its port.
	const ver = await fetch( `http://127.0.0.1:${ dbg }/json/version` ).then( ( r ) => r.json() );
	const b = cdp( ver.webSocketDebuggerUrl ); await b.ready;
	const t2 = Date.now();
	b.send( 'Browser.close' ).catch( () => {} );
	await waitFor( () => firstExit !== null, 15000, 'app to exit' );
	await sleep( 300 );
	const stillOpen = await portOpen( listening.port );
	const log = readLog( LOG );
	check( 'closing the window quits and frees the port', ! stillOpen && log.some( ( e ) => e.event === 'server-closed' ), { exitCode: firstExit, ms: Date.now() - t2, portOpenAfter: stillOpen } );

} catch ( e ) {

	check( 'test run', false, { error: String( e.message || e ) } );

} finally {

	// Stop only what this run started, with its children (taskkill /T), including a portable build's unpacked app.
	for ( const p of started ) if ( p.exitCode === null ) spawnSync( 'taskkill', [ '/T', '/F', '/PID', String( p.pid ) ], { stdio: 'ignore' } );
	const logged = readLog( LOG ), quit = new Set( logged.filter( ( x ) => x.event === 'quit' ).map( ( x ) => x.pid ) );
	for ( const e of logged.filter( ( x ) => x.event === 'server-listening' && ! quit.has( x.pid ) ) ) spawnSync( 'taskkill', [ '/T', '/F', '/PID', String( e.pid ) ], { stdio: 'ignore' } );
	if ( holder ) holder.close();
	console.log( 'log:', LOG );

}

const failed = results.filter( ( r ) => ! r.ok );
console.log( JSON.stringify( { ok: failed.length === 0, passed: results.length - failed.length, failed: failed.map( ( f ) => f.name ), exe } ) );
process.exit( failed.length ? 1 : 0 );
