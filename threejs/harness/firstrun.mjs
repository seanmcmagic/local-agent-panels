#!/usr/bin/env node
// First-run check (and walkthrough recording) for the "Connect a model" flow. No model or GPU needed.
//
//   node harness/firstrun.mjs [--record] [--out <dir>] [--port 1234]
//
// Starts the panel server with its server list pointed at one port (default 1234, LM Studio's) and opens the panel
// in headless Chrome with a fresh profile and a saved server that never answers, so the page is in a stranger's
// first-run state. Then, in one take:
//   1. the "Connect a model" screen appears (nothing answers);       -> setup.png
//   2. "Try it without a model" runs the scripted demo to the end;     -> demo.png
//   3. New chat brings the setup screen back;
//   4. a stand-in server starts on the port (it answers like LM Studio, with the scripted model) and "Check again"
//      connects to it;                                                  -> connected.png
//   5. a second page load with the stand-in already running connects by itself, with no setup screen.
// Exits 0 only if every step did what it should. --record also writes firstrun.mp4 (needs ffmpeg).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const ROOT = path.resolve( HERE, '..' );
const a = process.argv.slice( 2 );
const opt = ( k, d ) => { const i = a.indexOf( '--' + k ); return i < 0 ? d : a[ i + 1 ] && ! a[ i + 1 ].startsWith( '--' ) ? a[ i + 1 ] : true; };
const RECORD = !! opt( 'record', false );
const PORT = + opt( 'port', 1234 );
const OUT = path.resolve( opt( 'out', path.join( ROOT, 'out', new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-firstrun' ) ) );
const [ W, H ] = [ 1400, 860 ];
fs.mkdirSync( OUT, { recursive: true } );

process.env.THREEJS_PANEL_DETECT = `http://127.0.0.1:${ PORT }/v1`;
// The GPU lock file the "Waiting for the GPU" note reads: our own, empty (free) until the lock check, so this PC's real lock never shows.
const LOCK = path.join( OUT, 'gpu.lock' );
process.env.AGENT_GPU_LOCK = LOCK;
const { createServer, listen } = await import( '../server.mjs' );
const { demoRoute } = await import( '../../shared/agent-core/first-run.mjs' );
const AGENT_CORE = path.join( ROOT, '..', 'shared', 'agent-core' );
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

// The stand-in for LM Studio: the scripted demo model under another name, so the video shows no real model's output.
function standIn() {

	return new Promise( ( resolve, reject ) => {

		const s = http.createServer( ( req, res ) => {

			let body = '';
			req.on( 'data', ( c ) => body += c );
			req.on( 'end', () => {

				const out = demoRoute( AGENT_CORE, 'threejs', req.url, body ? JSON.parse( body ) : null );
				if ( out?.data ) out.data[ 0 ].id = 'stand-in-model';
				res.writeHead( out ? 200 : 404, { 'Content-Type': 'application/json' } );
				res.end( JSON.stringify( out || { error: 'not found' } ) );

			} );

		} );
		s.on( 'error', reject );
		s.listen( PORT, '127.0.0.1', () => resolve( s ) );

	} );

}

function findChrome() {

	const c = [ process.env.CHROME_PATH, path.join( process.env.PROGRAMFILES || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe' ),
		path.join( process.env[ 'PROGRAMFILES(X86)' ] || 'C:\\Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe' ),
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium' ].filter( Boolean );
	const hit = c.find( ( p ) => { try { return fs.statSync( p ).isFile(); } catch { return false; } } );
	if ( ! hit ) throw new Error( 'Chrome not found: set CHROME_PATH' );
	return hit;

}

async function cdpConnect( userDir ) {

	const portFile = path.join( userDir, 'DevToolsActivePort' );
	const t0 = Date.now();
	while ( ! fs.existsSync( portFile ) ) { if ( Date.now() - t0 > 20000 ) throw new Error( 'Chrome did not start' ); await sleep( 100 ); }
	const port = fs.readFileSync( portFile, 'utf8' ).split( '\n' )[ 0 ].trim();
	let page;
	while ( ! page ) { page = ( await fetch( `http://127.0.0.1:${ port }/json/list` ).then( ( r ) => r.json() ).catch( () => [] ) ).find( ( t ) => t.type === 'page' ); if ( ! page ) await sleep( 100 ); }
	const ws = new WebSocket( page.webSocketDebuggerUrl );
	await new Promise( ( res, rej ) => { ws.onopen = res; ws.onerror = rej; } );
	let id = 0;
	const pending = new Map(), listeners = [];
	ws.onmessage = ( ev ) => { const m = JSON.parse( ev.data ); if ( m.id && pending.has( m.id ) ) { const p = pending.get( m.id ); pending.delete( m.id ); m.error ? p.rej( new Error( m.error.message ) ) : p.res( m.result ); } else for ( const l of listeners ) l( m ); };
	return {
		send: ( method, params = {} ) => new Promise( ( res, rej ) => { const i = ++ id; pending.set( i, { res, rej } ); ws.send( JSON.stringify( { id: i, method, params } ) ); } ),
		on: ( fn ) => listeners.push( fn ), close: () => ws.close(),
	};

}

const server = createServer();
const port = await listen( server, 0 );
// A saved server address that never answers: the state of a fresh install on a PC with no model running.
const pageUrl = `http://127.0.0.1:${ port }/?base=${ encodeURIComponent( 'http://127.0.0.1:9/v1' ) }`;
const userDir = fs.mkdtempSync( path.join( os.tmpdir(), 'threejs-firstrun-chrome-' ) );
const chrome = spawn( findChrome(), [ '--headless=new', `--user-data-dir=${ userDir }`, '--remote-debugging-port=0', `--window-size=${ W },${ H }`,
	'--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
	'--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank' ], { stdio: 'ignore' } );
const checks = [], frames = [], consoleLines = [];
const check = ( name, ok, detail = '' ) => { checks.push( { name, ok: !! ok, detail } ); console.log( ( ok ? 'PASS ' : 'FAIL ' ) + name + ( detail ? ' - ' + detail : '' ) ); };
let stand = null, failure = null;

try {

	const cdp = await cdpConnect( userDir );
	const ev = async ( expression ) => { const r = await cdp.send( 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true } ); if ( r.exceptionDetails ) throw new Error( r.exceptionDetails.exception?.description || r.exceptionDetails.text ); return r.result.value; };
	const waitFor = async ( expr, ms = 20000 ) => { const t0 = Date.now(); while ( Date.now() - t0 < ms ) { if ( await ev( expr ).catch( () => false ) ) return true; await sleep( 150 ); } return false; };
	const shot = async ( name ) => { const s = await cdp.send( 'Page.captureScreenshot', { format: 'png' } ); fs.writeFileSync( path.join( OUT, name ), Buffer.from( s.data, 'base64' ) ); };
	// A visible pointer for the video: glides to the button, then clicks it.
	const click = async ( sel ) => {

		await ev( `(() => { let c = document.getElementById('__cursor'); if (!c) { c = document.createElement('div'); c.id = '__cursor'; c.style.cssText = 'position:fixed;z-index:99999;width:18px;height:18px;border-radius:50%;border:2px solid #fff;background:rgba(57,133,238,.55);box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none;transition:left .6s ease,top .6s ease,transform .15s;left:700px;top:430px;transform:translate(-50%,-50%)'; document.body.append(c); }
			const b = document.querySelector(${ JSON.stringify( sel ) }); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); c.style.left = (r.left + Math.min(40, r.width / 2)) + 'px'; c.style.top = (r.top + r.height / 2) + 'px'; })()` );
		await sleep( 800 );
		await ev( `(() => { const c = document.getElementById('__cursor'); c.style.transform = 'translate(-50%,-50%) scale(.7)'; setTimeout(() => c.style.transform = 'translate(-50%,-50%)', 180); document.querySelector(${ JSON.stringify( sel ) }).click(); })()` );

	};
	cdp.on( ( m ) => {

		if ( m.method === 'Runtime.consoleAPICalled' ) consoleLines.push( `[${ m.params.type }] ` + m.params.args.map( ( x ) => x.value ?? x.description ?? '' ).join( ' ' ) );
		if ( m.method === 'Runtime.exceptionThrown' ) consoleLines.push( '[exception] ' + ( m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text ) );
		if ( m.method === 'Page.screencastFrame' ) {

			const f = path.join( OUT, 'frames', String( frames.length ).padStart( 6, '0' ) + '.jpg' );
			fs.writeFileSync( f, Buffer.from( m.params.data, 'base64' ) );
			frames.push( { f, t: m.params.metadata.timestamp } );
			cdp.send( 'Page.screencastFrameAck', { sessionId: m.params.sessionId } ).catch( () => {} );

		}

	} );
	await cdp.send( 'Runtime.enable' );
	await cdp.send( 'Page.enable' );
	await cdp.send( 'Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false } );
	if ( RECORD ) { fs.mkdirSync( path.join( OUT, 'frames' ), { recursive: true } ); await cdp.send( 'Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: W, maxHeight: H } ); }

	// 1. nothing answers -> setup screen
	await cdp.send( 'Page.navigate', { url: pageUrl } );
	check( 'setup screen shows when no model answers', await waitFor( "!!document.querySelector('.setup .setup-btn.primary')" ) );
	check( 'status pill says offline', await ev( "document.getElementById('statusText').textContent" ) === 'offline' );
	const tiers = await ev( "[...document.querySelectorAll('.setup-tier')].map(t => t.className + ' | ' + t.textContent)" );
	check( 'setup lists the VRAM rows', tiers.length === 4, tiers.length + ' rows' );
	check( 'setup links LM Studio and Ollama', await ev( "[...document.querySelectorAll('.setup-link')].map(a => a.href).join(' ')" ).then( ( h ) => /lmstudio\.ai/.test( h ) && /ollama\.com/.test( h ) ) );
	check( 'no private server names on screen', ! /strata|sc117|nemochonk|muse|inkling|:8081/i.test( await ev( 'document.body.innerText' ) ) );
	await sleep( 3500 );
	await shot( 'setup.png' );
	await ev( "document.querySelector('.setup-tiers').scrollIntoView({ behavior: 'smooth', block: 'center' })" );
	await sleep( 2500 );

	// 2. the scripted demo
	await click( '.setup-demo' );
	check( 'demo runs to its final reply', await waitFor( "[...document.querySelectorAll('.bubble.info')].some(b => /scripted demo/.test(b.textContent))", 60000 ) );
	const demoInfo = await ev( "({ chip: document.getElementById('chipName').textContent, objects: window.__vp.contentRoots().length, banner: document.querySelector('.bubble.info')?.textContent || '' })" );
	check( 'demo is labelled as a demo', /Demo/.test( demoInfo.chip ) && /scripted/.test( demoInfo.banner ), demoInfo.chip );
	check( 'demo built the scene with the real tools', demoInfo.objects >= 6, demoInfo.objects + ' objects' );
	check( 'demo address is not saved', ! /\/demo\//.test( await ev( "localStorage.getItem('threejs-panel-settings') || ''" ) ) );
	await sleep( 3000 );
	await shot( 'demo.png' );

	// 3. New chat -> setup again
	check( 'panel is idle after the demo', await waitFor( '! window.panel.agent.busy', 15000 ), String( await ev( 'window.panel.agent.busy' ) ) );
	await click( '#newChat' );
	check( 'New chat after the demo shows the setup screen again', await waitFor( "!!document.querySelector('.setup')", 8000 ) );
	await sleep( 2000 );

	// 4. a server starts -> Check again connects
	stand = await standIn();
	await click( '.setup-btn.primary' );
	check( 'Check again connects to the server that started', await waitFor( "document.getElementById('statusText').textContent === 'connected' && !!document.querySelector('.examples')", 15000 ) );
	const found = await ev( "document.querySelector('.setup-found')?.textContent || ''" );
	check( 'it says what it connected to', /Connected to .*stand-in-model/.test( found ), found );
	await sleep( 3500 );
	await shot( 'connected.png' );
	if ( RECORD ) await cdp.send( 'Page.stopScreencast' ).catch( () => {} );

	// 5. fresh load with the server already running -> connects by itself
	await ev( "localStorage.clear()" );
	await cdp.send( 'Page.navigate', { url: pageUrl } );
	check( 'launch with a model running connects with no setup screen', await waitFor( "document.getElementById('statusText').textContent === 'connected'", 15000 ) && ! await ev( "!!document.querySelector('.setup')" ) );
	check( 'the found server is saved for next time', /127\.0\.0\.1:1234|:\d+\/v1/.test( await ev( "localStorage.getItem('threejs-panel-settings') || ''" ) ) );
	if ( ! RECORD ) {

		check( 'no GPU note while the lock is free', await ev( "document.getElementById('gpuWait').hidden" ) === true );
		fs.writeFileSync( LOCK, 'render-qwen 2026-12-20 09:15:00\n' );
		check( 'GPU note shows who holds the lock', await waitFor( "!document.getElementById('gpuWait').hidden && /render-qwen/.test(document.getElementById('gpuWait').textContent)", 12000 ), await ev( "document.getElementById('gpuWait').textContent" ) );
		check( 'GPU lock route gives no file path', ! /[\\/]|lock/i.test( JSON.stringify( await ev( "fetch('/api/gpulock').then(r => r.json())" ) ).replace( /"(held|holder|since)"/g, '' ) ) );
		fs.unlinkSync( LOCK );
		check( 'GPU note goes away when the lock is given back', await waitFor( "document.getElementById('gpuWait').hidden", 12000 ) );

	}

	cdp.close();

} catch ( e ) {

	failure = String( e.stack || e );
	console.error( failure );

} finally {

	try { execFileSync( 'taskkill', [ '/T', '/F', '/PID', String( chrome.pid ) ], { stdio: 'ignore' } ); } catch { chrome.kill(); }
	server.close();
	stand?.close();
	await sleep( 300 );
	try { fs.rmSync( userDir, { recursive: true, force: true } ); } catch { /* Chrome may still hold a file */ }

}

if ( RECORD && frames.length > 1 ) {

	const lines = [];
	for ( let i = 0; i < frames.length; i ++ ) lines.push( `file '${ frames[ i ].f.replace( /\\/g, '/' ) }'`, `duration ${ ( i + 1 < frames.length ? Math.max( 0.001, frames[ i + 1 ].t - frames[ i ].t ) : 1 ).toFixed( 4 ) }` );
	lines.push( `file '${ frames.at( - 1 ).f.replace( /\\/g, '/' ) }'` );
	const list = path.join( OUT, 'frames', 'list.txt' );
	fs.writeFileSync( list, lines.join( '\n' ) + '\n' );
	try {

		execFileSync( process.env.FFMPEG || 'ffmpeg', [ '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'fps=24,scale=1120:-2:flags=lanczos,format=yuv420p',
			'-c:v', 'libx264', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', path.join( OUT, 'firstrun.mp4' ) ], { stdio: 'inherit' } );
		fs.rmSync( path.join( OUT, 'frames' ), { recursive: true, force: true } );

	} catch { console.error( 'ffmpeg failed; frames kept' ); }

}

fs.writeFileSync( path.join( OUT, 'console.txt' ), consoleLines.join( '\n' ) + '\n' );
fs.writeFileSync( path.join( OUT, 'checks.json' ), JSON.stringify( { failure, checks }, null, 1 ) );
const ok = ! failure && checks.every( ( c ) => c.ok );
console.log( JSON.stringify( { ok, out: OUT, passed: checks.filter( ( c ) => c.ok ).length, failed: checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.name ) } ) );
process.exit( ok ? 0 : 1 );
