// Headless Chrome over the DevTools protocol, for the page tests (share.mjs, keys.mjs, compare.mjs). No dependencies.
//   const b = await openPage( url, { width, height } ); await b.ev( 'document.title' ); await b.close();
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

export const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

export function findChrome() {

	const c = [ process.env.CHROME_PATH, path.join( process.env.PROGRAMFILES || 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe' ),
		path.join( process.env[ 'PROGRAMFILES(X86)' ] || 'C:\\Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe' ),
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium' ].filter( Boolean );
	const hit = c.find( ( p ) => { try { return fs.statSync( p ).isFile(); } catch { return false; } } );
	if ( ! hit ) throw new Error( 'Chrome not found: set CHROME_PATH' );
	return hit;

}

export async function openPage( url, { width = 1400, height = 860 } = {} ) {

	const userDir = fs.mkdtempSync( path.join( os.tmpdir(), 'threejs-page-chrome-' ) );
	const chrome = spawn( findChrome(), [ '--headless=new', `--user-data-dir=${ userDir }`, '--remote-debugging-port=0', `--window-size=${ width },${ height }`,
		'--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
		'--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank' ], { stdio: 'ignore' } );
	const portFile = path.join( userDir, 'DevToolsActivePort' );
	const t0 = Date.now();
	while ( ! fs.existsSync( portFile ) ) { if ( Date.now() - t0 > 20000 ) throw new Error( 'Chrome did not start' ); await sleep( 100 ); }
	const port = fs.readFileSync( portFile, 'utf8' ).split( '\n' )[ 0 ].trim();
	let page;
	while ( ! page ) { page = ( await fetch( `http://127.0.0.1:${ port }/json/list` ).then( ( r ) => r.json() ).catch( () => [] ) ).find( ( t ) => t.type === 'page' ); if ( ! page ) await sleep( 100 ); }
	const ws = new WebSocket( page.webSocketDebuggerUrl );
	await new Promise( ( res, rej ) => { ws.onopen = res; ws.onerror = rej; } );
	let id = 0;
	const pending = new Map(), consoleLines = [];
	let onFrame = null;
	ws.onmessage = ( e ) => {

		const m = JSON.parse( e.data );
		if ( m.id && pending.has( m.id ) ) { const p = pending.get( m.id ); pending.delete( m.id ); m.error ? p.rej( new Error( m.error.message ) ) : p.res( m.result ); return; }
		if ( m.method === 'Runtime.consoleAPICalled' ) consoleLines.push( `[${ m.params.type }] ` + m.params.args.map( ( x ) => x.value ?? x.description ?? '' ).join( ' ' ) );
		if ( m.method === 'Page.screencastFrame' ) { onFrame?.( m.params ); return; }
		if ( m.method === 'Runtime.exceptionThrown' ) consoleLines.push( '[exception] ' + ( m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text ) );

	};
	const send = ( method, params = {} ) => new Promise( ( res, rej ) => { const i = ++ id; pending.set( i, { res, rej } ); ws.send( JSON.stringify( { id: i, method, params } ) ); } );
	await send( 'Runtime.enable' ); await send( 'Page.enable' );
	await send( 'Page.navigate', { url } );
	const ev = async ( expression ) => { const r = await send( 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true } ); if ( r.exceptionDetails ) throw new Error( r.exceptionDetails.exception?.description || r.exceptionDetails.text ); return r.result.value; };
	const waitFor = async ( expr, ms = 20000 ) => { const t = Date.now(); while ( Date.now() - t < ms ) { if ( await ev( expr ).catch( () => false ) ) return true; await sleep( 150 ); } return false; };
	const shot = async ( file, clip ) => { const s = await send( 'Page.captureScreenshot', { format: 'png', ...( clip ? { clip: { ...clip, scale: 1 } } : {} ) } ); fs.writeFileSync( file, Buffer.from( s.data, 'base64' ) ); };
	const close = async () => {

		try { ws.close(); } catch {}
		try { execFileSync( 'taskkill', [ '/T', '/F', '/PID', String( chrome.pid ) ], { stdio: 'ignore' } ); } catch { chrome.kill(); }
		await sleep( 300 );
		try { fs.rmSync( userDir, { recursive: true, force: true } ); } catch {}

	};
	/** Real-time recording: Chrome's screencast sends a JPEG on every repaint, with its time. stop() writes
	 *  <dir>/list.txt for ffmpeg's concat demuxer (each frame lasts until the next) and returns the frame count. */
	const record = async ( dir, { quality = 80 } = {} ) => {

		fs.mkdirSync( dir, { recursive: true } );
		const got = [];
		onFrame = ( p ) => {

			const f = `s${ String( got.length ).padStart( 5, '0' ) }.jpg`;
			fs.writeFileSync( path.join( dir, f ), Buffer.from( p.data, 'base64' ) );
			got.push( { f, t: p.metadata.timestamp } );
			send( 'Page.screencastFrameAck', { sessionId: p.sessionId } ).catch( () => {} );

		};
		for ( let i = 0; ; i ++ ) {   // right after navigate the page may not be attached yet

			try { await send( 'Page.startScreencast', { format: 'jpeg', quality, everyNthFrame: 1 } ); break; } catch ( e ) { if ( i > 100 ) throw e; await sleep( 100 ); }

		}
		return async () => {

			await send( 'Page.stopScreencast' ).catch( () => {} ); onFrame = null;
			const end = Date.now() / 1000;
			fs.writeFileSync( path.join( dir, 'list.txt' ), got.map( ( g, i ) => `file '${ g.f }'\nduration ${ Math.max( 0.01, ( got[ i + 1 ]?.t ?? Math.min( end, g.t + 2 ) ) - g.t ).toFixed( 3 ) }\n` ).join( '' ) + ( got.length ? `file '${ got.at( - 1 ).f }'\n` : '' ) );
			return got.length;

		};

	};
	return { send, ev, waitFor, shot, close, consoleLines, record };

}
