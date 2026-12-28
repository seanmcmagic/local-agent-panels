#!/usr/bin/env node
// Headless build-from-descriptor run. Zero dependencies (Node 22+ for the global WebSocket).
//
//   node harness/run.mjs --descriptor harness/descriptors/table-and-mug.txt
//   node harness/run.mjs --descriptor "Build a snowman" --base http://127.0.0.1:8080/v1
//   node harness/run.mjs --mock [empty|picker]  (no model: the scripted demo, the empty chat or the picker)
//   node harness/run.mjs --page exports/my-game.html [--keys w,space --wait 4] [--check "<js>"]  (smoke-test an exported game; --check reads window.__game)
//   node harness/run.mjs --page exports/my-game.html --controls [--mode third-person] [--actions a,b] [--pre "<js>"]  (controls check: js/controls-check.js)
//   node harness/run.mjs --eval "(await import('/tests/rigs.page.js')).testRigs()"  (run a page test in the empty panel)
//
// Starts the panel server on a free port, opens the panel in headless Chrome (software GL, so
// the browser never takes GPU memory from the model), lets the model build, and writes to
// out/<stamp>-<slug>/:  render.png (framed final view), panel.png (the whole page with the chat),
// scene.json (three.js scene.toJSON()), summary.json (objects with world boxes),
// log.json (every model round and tool call, timings, server info), console.txt.
//
// Options: --descriptor <file or text>  --image <picture, Character mode>  --out <dir>  --base <url>  --model <id>  --thinking
//          --rounds <n>  --vision auto|on|off  --timeout <minutes, default 20>  --chrome <path>
//          --size <w>x<h> (viewport, default 1400x860)  --gpu (use the GPU for WebGL)
//          --label <text> (model name shown in the panel)  --credit <text> (line in the viewport corner)
//          --demo (watch mode: types the prompt, objects grow in, camera follows, slow orbit at the end)
//          --context small|medium|large|max|<tokens> (working budget; auto-compacts at 75%)
//          --record (writes demo.mp4 of the whole page; needs ffmpeg on PATH or FFMPEG=<path>)
//          --mode first-person|third-person|top-down|side-scroller|isometric|racing|scene|auto (game mode; default:
//            auto, the model chooses, so a headless run never waits on the mode card)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer, listen, addJob } from '../server.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const ROOT = path.resolve( HERE, '..' );

// Harness runs keep their own log (out/<run>/log.json): no saved chats and no file-manager windows unless asked for.
process.env.THREEJS_PANEL_RUNS ??= 'off';
process.env.THREEJS_PANEL_NO_OPEN ??= '1';

function args() {

	const a = process.argv.slice( 2 ), o = {};
	for ( let i = 0; i < a.length; i ++ ) {

		if ( ! a[ i ].startsWith( '--' ) ) continue;
		const k = a[ i ].slice( 2 );
		const v = a[ i + 1 ] && ! a[ i + 1 ].startsWith( '--' ) ? a[ ++ i ] : true;
		o[ k ] = v;

	}

	return o;

}

function findChrome( given ) {

	const c = [ given, process.env.CHROME_PATH,
		process.platform === 'win32' && path.join( process.env.PROGRAMFILES || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe' ),
		process.platform === 'win32' && path.join( process.env[ 'PROGRAMFILES(X86)' ] || 'C:\\Program Files (x86)', 'Google/Chrome/Application/chrome.exe' ),
		process.platform === 'win32' && path.join( process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe' ),
		process.platform === 'win32' && path.join( process.env[ 'PROGRAMFILES(X86)' ] || 'C:\\Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe' ),
		process.platform === 'darwin' && '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser' ].filter( Boolean );
	const hit = c.find( ( p ) => { try { return fs.statSync( p ).isFile(); } catch { return false; } } );
	if ( ! hit ) throw new Error( 'Chrome not found: pass --chrome <path> or set CHROME_PATH' );
	return hit;

}

const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

/** Minimal Chrome DevTools Protocol client over the page's WebSocket. */
async function cdpConnect( userDir, timeoutMs = 20000 ) {

	const portFile = path.join( userDir, 'DevToolsActivePort' );
	const t0 = Date.now();
	while ( ! fs.existsSync( portFile ) ) { if ( Date.now() - t0 > timeoutMs ) throw new Error( 'Chrome did not start' ); await sleep( 100 ); }
	const port = fs.readFileSync( portFile, 'utf8' ).split( '\n' )[ 0 ].trim();
	let page;
	while ( ! page ) {

		const list = await fetch( `http://127.0.0.1:${ port }/json/list` ).then( ( r ) => r.json() ).catch( () => [] );
		page = list.find( ( t ) => t.type === 'page' );
		if ( ! page ) { if ( Date.now() - t0 > timeoutMs ) throw new Error( 'no page target' ); await sleep( 100 ); }

	}

	const ws = new WebSocket( page.webSocketDebuggerUrl );
	await new Promise( ( res, rej ) => { ws.onopen = res; ws.onerror = rej; } );
	let id = 0;
	const pending = new Map(), listeners = [];
	ws.onmessage = ( ev ) => {

		const m = JSON.parse( ev.data );
		if ( m.id && pending.has( m.id ) ) { const p = pending.get( m.id ); pending.delete( m.id ); m.error ? p.rej( new Error( m.error.message ) ) : p.res( m.result ); } else for ( const l of listeners ) l( m );

	};
	return {
		send: ( method, params = {} ) => new Promise( ( res, rej ) => { const i = ++ id; pending.set( i, { res, rej } ); ws.send( JSON.stringify( { id: i, method, params } ) ); } ),
		on: ( fn ) => listeners.push( fn ),
		close: () => ws.close(),
	};

}

/** Close the whole browser of this run through its own DevTools address, whatever process it lives in now. */
async function closeBrowser( userDir ) {

	try {

		const [ port, where ] = fs.readFileSync( path.join( userDir, 'DevToolsActivePort' ), 'utf8' ).trim().split( /\r?\n/ );
		const ws = new WebSocket( `ws://127.0.0.1:${ port }${ where }` );
		await Promise.race( [ sleep( 5000 ), new Promise( ( done ) => { ws.onopen = () => ws.send( JSON.stringify( { id: 1, method: 'Browser.close' } ) ); ws.onclose = ws.onerror = done; } ) ] );

	} catch { /* it never started */ }

}

/** A run that is stopped from outside (a test's time limit, a closed terminal) cannot close its own browser: on Windows it gets no warning. So every run first closes test browsers whose run is gone, and removes their folders. One evening left 15 of them drawing on the graphics card, and the local model ran ten times slower. */
function sweep() {

	try {

		if ( process.platform === 'win32' ) { const out = execFileSync( 'powershell', [ '-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -notmatch '--type=' -and $_.CommandLine -match 'threejs-(panel|firstrun)-chrome-' } | ForEach-Object { if ( -not ( Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue ) ) { $_.ProcessId } }" ], { encoding: 'utf8', timeout: 20000, stdio: [ 'ignore', 'pipe', 'ignore' ] } ); for ( const pid of out.split( /\s+/ ).filter( Boolean ) ) killTree( + pid ); }
		for ( const d of fs.readdirSync( os.tmpdir() ) ) if ( /^threejs-(panel|firstrun)-chrome-/.test( d ) ) { const p = path.join( os.tmpdir(), d ); try { if ( Date.now() - fs.statSync( p ).mtimeMs > 6 * 3600e3 ) fs.rmSync( p, { recursive: true, force: true } ); } catch { /* in use */ } }

	} catch { /* a sweep that fails must not stop the run */ }

}

function killTree( pid ) {

	try {

		if ( process.platform === 'win32' ) execFileSync( 'taskkill', [ '/T', '/F', '/PID', String( pid ) ], { stdio: 'ignore' } );
		else process.kill( - pid, 'SIGKILL' );

	} catch ( e ) { try { process.kill( pid, 0 ); console.error( `could not close the test browser ${ pid }: ${ e.message }` ); } catch { /* already gone */ } }

}

const dataUrlToBuf = ( u ) => Buffer.from( u.slice( u.indexOf( ',' ) + 1 ), 'base64' );

async function main() {

	const o = args();
	const evalExpr = typeof o.eval === 'string' ? o.eval : null;
	const mock = !! o.mock || !! evalExpr, page = typeof o.page === 'string' ? o.page : null;
	if ( evalExpr ) o.mock = 'empty';
	let descriptor = '';
	if ( ! mock && ! page ) {

		if ( ! o.descriptor ) throw new Error( 'pass --descriptor <file or text> (or --mock)' );
		descriptor = fs.existsSync( o.descriptor ) ? fs.readFileSync( o.descriptor, 'utf8' ).trim() : String( o.descriptor );

	}

	const slug = page ? 'page-' + path.basename( page ).replace( /\.\w+$/, '' ) : mock ? 'mock' : ( fs.existsSync( o.descriptor ) ? path.basename( o.descriptor ).replace( /\.\w+$/, '' ) : descriptor.toLowerCase().replace( /[^a-z0-9]+/g, '-' ).slice( 0, 40 ) );
	const stamp = new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 );
	const out = path.resolve( o.out || path.join( ROOT, 'out', `${ stamp }-${ slug }` ) );
	fs.mkdirSync( out, { recursive: true } );

	const settings = {};
	if ( o.base ) settings.base = o.base;
	if ( o.model ) settings.model = o.model;
	if ( o.thinking ) settings.thinking = true;
	if ( o.rounds ) settings.rounds = + o.rounds;
	if ( o.vision ) settings.vision = o.vision;
	if ( typeof o.label === 'string' ) settings.label = o.label;
	if ( typeof o.credit === 'string' ) settings.credit = o.credit;
	if ( o.context ) settings.contextPreset = String( o.context );
	// Character mode "Build from my picture": --image <file> attaches a reference picture to the request.
	if ( typeof o.image === 'string' ) settings.image = `data:image/${ /\.png$/i.test( o.image ) ? 'png' : /\.webp$/i.test( o.image ) ? 'webp' : 'jpeg' };base64,` + fs.readFileSync( o.image ).toString( 'base64' );
	settings.mode = typeof o.mode === 'string' ? o.mode : 'auto';
	if ( o.demo ) settings.demo = { introMs: 2500, typeMs: + o[ 'type-ms' ] || 28, outroMs: 7000 };

	const server = createServer();
	const port = await listen( server, 0 );
	const id = `${ stamp }-${ Math.random().toString( 36 ).slice( 2, 8 ) }`;
	const result = mock || page ? null : addJob( id, descriptor, settings );
	const mockKind = [ 'empty', 'picker' ].includes( o.mock ) ? o.mock : '1';
	const url = page ? ( /^https?:/.test( page ) ? page : 'file:///' + path.resolve( page ).replace( /\\/g, '/' ) )
		: `http://127.0.0.1:${ port }/?${ mock ? 'mock=' + mockKind : 'job=' + encodeURIComponent( id ) }${ o.renderer === 'webgpu' ? '&renderer=webgpu' : '' }`;
	const showPath = typeof o.path === 'string' ? `http://127.0.0.1:${ port }${ o.path }` : null; // --path /showcase/x.html with --eval: open that page of this server instead of the panel

	const [ w, h ] = String( o.size || '1400x860' ).split( 'x' ).map( Number );
	sweep();
	const userDir = fs.mkdtempSync( path.join( os.tmpdir(), 'threejs-panel-chrome-' ) );
	const chromeArgs = [
		...( o.headful ? [ '--window-position=40,40' ] : [ '--headless=new' ] ), `--user-data-dir=${ userDir }`, '--remote-debugging-port=0', `--window-size=${ w },${ h }`,
		'--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars', ...( o.sound ? [ '--autoplay-policy=no-user-gesture-required' ] : [] ), // --sound: as after the user's first click
		'--disable-background-timer-throttling', '--disable-renderer-backgrounding',
		...( o.gpu ? [ '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ignore-gpu-blocklist', ...( o.uncapped ? [ '--disable-frame-rate-limit', '--disable-gpu-vsync' ] : [] ) ] : [ '--use-angle=swiftshader', '--enable-unsafe-swiftshader' ] ),
		'about:blank',
	];
	const chrome = spawn( findChrome( o.chrome ), chromeArgs, { stdio: 'ignore', detached: process.platform !== 'win32' } );
	const consoleLines = [];
	const framesDir = path.join( out, 'frames' ), frames = [];
	const t0 = Date.now();
	let res = null, failure = null;

	try {

		const cdp = await cdpConnect( userDir );
		cdp.on( ( m ) => {

			if ( m.method === 'Runtime.consoleAPICalled' ) consoleLines.push( `[${ m.params.type }] ` + m.params.args.map( ( a ) => a.value ?? a.description ?? '' ).join( ' ' ) );
			if ( m.method === 'Runtime.exceptionThrown' ) consoleLines.push( '[exception] ' + ( m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text ) );

		} );
		await cdp.send( 'Runtime.enable' );
		// The window size is not the viewport size in headless Chrome: pin the viewport exactly.
		await cdp.send( 'Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false } );
		if ( o.record ) {

			// Frames arrive only when the page repaints; each carries its own timestamp.
			fs.mkdirSync( framesDir, { recursive: true } );
			cdp.on( ( m ) => {

				if ( m.method !== 'Page.screencastFrame' ) return;
				const f = path.join( framesDir, String( frames.length ).padStart( 6, '0' ) + '.jpg' );
				fs.writeFileSync( f, Buffer.from( m.params.data, 'base64' ) );
				frames.push( { f, t: m.params.metadata.timestamp } );
				cdp.send( 'Page.screencastFrameAck', { sessionId: m.params.sessionId } ).catch( () => {} );

			} );
			await cdp.send( 'Page.enable' );
			await cdp.send( 'Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: w, maxHeight: h, everyNthFrame: 1 } );

		}

		await cdp.send( 'Page.navigate', { url: showPath || url } );

		if ( page && o.controls ) {

			// Controls check: press each action and check the screen-space result (js/controls-check.js).
			await sleep( ( + o.wait || 4 ) * 1000 );
			const src = [ 'framing-check.js', 'controls-check.js' ].map( ( n ) => fs.readFileSync( path.join( ROOT, 'js', n ), 'utf8' ).replace( /^export /gm, '' ) ).join( '\n' );
			const mode = typeof o.mode === 'string' ? o.mode : null;
			if ( o.pre ) await cdp.send( 'Runtime.evaluate', { expression: String( o.pre ), returnByValue: true } ); // e.g. keep the hero alive for the check
			const r = await cdp.send( 'Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { ${ src }; const g = window.__game; if ( ! g ) return { skipped: 'no window.__game' };
				return controlsCheck( { THREE: g.THREE, scene: g.scene, camera: g.camera, hero: findHero( g.scene ), mode: ${ JSON.stringify( mode ) } || g.mode || 'third-person', actions: ${ JSON.stringify( o.actions ? String( o.actions ).split( ',' ) : null ) }, inMenu: g.inMenu || null } ); })()` } );
			res = { ok: ! consoleLines.some( ( l ) => /^\[(error|exception)/.test( l ) ) };
			res.controls = r.result?.value ?? { error: r.exceptionDetails?.exception?.description || r.exceptionDetails?.text };
			if ( res.controls?.ok === false ) res.ok = false;

		} else if ( page ) {

			await sleep( ( + o.wait || 4 ) * 1000 );
			// Third-person games: sample the hero's framing every 0.4 s while the keys are pressed (js/framing-check.js).
			const check = fs.readFileSync( path.join( ROOT, 'js', 'framing-check.js' ), 'utf8' ).replace( /^export /gm, '' );
			await cdp.send( 'Runtime.evaluate', { expression: `(() => { ${ check }; window.__framing = []; const g = window.__game; if ( ! g ) return; const h = findHero( g.scene ); if ( ! h && ( g.mode || ${ JSON.stringify( o.mode || '' ) } ) !== 'first-person' ) return; const take = () => window.__framing.push( modeFraming( g.THREE, g.scene, g.camera, h, ${ JSON.stringify( typeof o.mode === 'string' ? o.mode : null ) } || g.mode, document ) ); take(); window.__framingTimer = setInterval( take, 400 ); window.__fps = { n: 0, t0: performance.now(), on: true }; const tick = () => { if ( window.__fps.on ) { window.__fps.n ++; requestAnimationFrame( tick ); } }; requestAnimationFrame( tick ); })()` } );
			for ( const k of String( o.keys || '' ).split( ',' ).filter( Boolean ) ) {

				await cdp.send( 'Input.dispatchKeyEvent', { type: 'keyDown', key: k === 'space' ? ' ' : k } );
				await sleep( 800 );
				await cdp.send( 'Input.dispatchKeyEvent', { type: 'keyUp', key: k === 'space' ? ' ' : k } );

			}

			await sleep( 1000 );
			res = { ok: ! consoleLines.some( ( l ) => /^\[(error|exception)/.test( l ) ) };
			const fr = await cdp.send( 'Runtime.evaluate', { returnByValue: true, expression: `(() => { clearInterval( window.__framingTimer ); const s = window.__framing;
				if ( ! window.__game ) return { skipped: 'no window.__game (exported before 0.1.1)' };
				if ( ! s || ! s.length ) return { skipped: 'no object named player/hero' };
				const bad = s.filter( ( x ) => ! x.ok ), counts = {};
				for ( const x of bad ) for ( const p of x.problems ) { const k = p.replace( /[0-9.]+%?|"[^"]*"/g, '#' ); counts[ k ] = ( counts[ k ] || 0 ) + 1; }
				const hs = s.map( ( x ) => x.height_frac ).filter( ( v ) => v != null ).sort( ( a, b ) => a - b );
				const F = window.__fps; F.on = false; const fps = +( F.n / ( ( performance.now() - F.t0 ) / 1000 ) ).toFixed( 1 );
				const info = window.__game.renderer.info.render;
				return { ok: bad.length / s.length <= 0.2, fps, draw_calls: info.calls, triangles: info.triangles, samples: s.length, failed: bad.length, fail_share: +( bad.length / s.length ).toFixed( 2 ), hero: s[ 0 ].hero,
					height_frac_median: hs.length ? hs[ hs.length >> 1 ] : null, height_frac_min: hs[ 0 ] ?? null, problems: counts, worst: bad.at( -1 ) || null, last: s.at( -1 ) };
			})()` } );
			res.framing = fr.result?.value ?? { error: fr.exceptionDetails?.text };
			if ( res.framing && res.framing.ok === false ) res.ok = false;
			if ( typeof o.check === 'string' ) { // --check "<js expression>": read the game's state (window.__game) after the run
				const c = await cdp.send( 'Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => ( ${ o.check } ))()` } );
				res.check = c.exceptionDetails ? { error: c.exceptionDetails.exception?.description || c.exceptionDetails.text } : c.result.value;
			}

		} else if ( mock ) {

			// The scripted demo needs a few seconds (fonts, PMREM, tool steps).
			for ( let i = 0; i < 100; i ++ ) {

				const r = await cdp.send( 'Runtime.evaluate', { expression: showPath ? 'window.__ready === true' : mockKind === 'picker' ? "!!document.querySelector('.model-pop .modelrow')" : mockKind === 'empty' ? "!!document.querySelector('.example')" : "!!document.querySelector('.bubble.agent')", returnByValue: true } );
				if ( r.result.value ) break;
				await sleep( 200 );

			}

			await sleep( 800 );
			if ( evalExpr ) {

				const r = await cdp.send( 'Runtime.evaluate', { expression: `(async () => ( ${ evalExpr } ))()`, awaitPromise: true, returnByValue: true } );
				res = r.exceptionDetails ? { ok: false, error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : { ok: true, eval: r.result.value };

			} else {

				const r = await cdp.send( 'Runtime.evaluate', { expression: 'JSON.stringify(window.panel.export())', returnByValue: true } );
				res = { ok: true, ...JSON.parse( r.result.value ) };

			}

		} else {

			const minutes = + ( o.timeout || 20 );
			res = await Promise.race( [ result, sleep( minutes * 60000 ).then( () => null ) ] );
			if ( ! res ) {

				failure = `timed out after ${ minutes } min`;
				const r = await cdp.send( 'Runtime.evaluate', { expression: 'window.panel.agent.stop(); JSON.stringify(window.panel.export())', returnByValue: true } );
				res = { ok: false, error: failure, ...JSON.parse( r.result.value ) };

			}

		}

		await sleep( 300 );
		if ( o.record ) await cdp.send( 'Page.stopScreencast' ).catch( () => {} );
		const shot = await cdp.send( 'Page.captureScreenshot', { format: 'png' } );
		fs.writeFileSync( path.join( out, 'panel.png' ), Buffer.from( shot.data, 'base64' ) );
		cdp.close();

	} catch ( e ) {

		failure = String( e.stack || e );

	} finally {

		await closeBrowser( userDir ); // ask first: Chrome may have moved to another process, and one left behind draws on in the dark and eats every core
		killTree( chrome.pid );
		server.close();
		await sleep( 300 );
		try { fs.rmSync( userDir, { recursive: true, force: true } ); } catch { /* Chrome may still hold a file */ }

	}

	const wall = + ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 );
	if ( res && res.scene ) {

		if ( res.screenshot ) fs.writeFileSync( path.join( out, 'render.png' ), dataUrlToBuf( res.screenshot ) );
		fs.writeFileSync( path.join( out, 'scene.json' ), JSON.stringify( res.scene ) );
		if ( res.progress ) fs.writeFileSync( path.join( out, 'progress.md' ), res.progress + '\n' );
		fs.writeFileSync( path.join( out, 'summary.json' ), JSON.stringify( res.summary, null, 1 ) );
		const toolCalls = ( res.log || [] ).flatMap( ( r ) => r.rounds.flatMap( ( x ) => x.tools ) );
		fs.writeFileSync( path.join( out, 'log.json' ), JSON.stringify( {
			descriptor, ok: res.ok, error: res.error || failure, wall_s: wall, three: res.three,
			server: res.server, settings: res.settings, rounds: ( res.log || [] ).reduce( ( n, r ) => n + r.rounds.length, 0 ),
			context: res.context, compactions: ( res.log || [] ).flatMap( ( r ) => r.compactions || [] ),
			tool_calls: toolCalls.length, tool_errors: toolCalls.filter( ( t ) => /^Tool failed/.test( t.result ) ).length,
			runs: res.log, messages: res.messages,
		}, null, 1 ) );

	}

	if ( o.record && frames.length > 1 ) {

		// Concat list with each frame's real duration, then a constant 30 fps H.264 file.
		const lines = [];
		for ( let i = 0; i < frames.length; i ++ ) {

			const d = i + 1 < frames.length ? Math.max( 0.001, frames[ i + 1 ].t - frames[ i ].t ) : 1;
			lines.push( `file '${ frames[ i ].f.replace( /\\/g, '/' ) }'`, `duration ${ d.toFixed( 4 ) }` );

		}

		lines.push( `file '${ frames.at( - 1 ).f.replace( /\\/g, '/' ) }'` );
		const list = path.join( framesDir, 'list.txt' );
		fs.writeFileSync( list, lines.join( '\n' ) + '\n' );
		try {

			execFileSync( process.env.FFMPEG || 'ffmpeg', [ '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
				'-vf', `fps=30,scale=${ w }:${ h }:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart',
				path.join( out, 'demo.mp4' ) ], { stdio: 'inherit' } );
			fs.rmSync( framesDir, { recursive: true, force: true } );

		} catch ( e ) { console.error( 'ffmpeg failed; frames kept in ' + framesDir ); }

	}

	if ( descriptor ) fs.writeFileSync( path.join( out, 'descriptor.txt' ), descriptor + '\n' );
	fs.writeFileSync( path.join( out, 'console.txt' ), consoleLines.join( '\n' ) + '\n' );
	const n = res?.summary?.count ?? 0;
	if ( res?.framing ) fs.writeFileSync( path.join( out, 'framing.json' ), JSON.stringify( res.framing, null, 1 ) );
	console.log( JSON.stringify( { ok: !! res?.ok && ! failure, out, wall_s: wall, objects: n, error: res?.error || failure || null, ...( res?.framing ? { framing: res.framing } : {} ), ...( res && 'eval' in res ? { eval: res.eval } : {} ), ...( res?.controls ? { controls: res.controls } : {} ), ...( res && 'check' in res ? { check: res.check } : {} ) } ) );
	// exit explicitly: the page server and DevTools socket would otherwise keep the process (and a GPU lock) alive
	process.exit( res?.ok && ! failure ? 0 : 1 );

}

main().catch( ( e ) => { console.error( e ); process.exit( 2 ); } );
