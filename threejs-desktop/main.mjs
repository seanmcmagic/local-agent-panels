// three.js Local Agent Panel: desktop app.
// Runs the panel's own server (threejs/server.mjs) inside this process, unchanged, and opens it
// in a window. `node threejs/server.mjs` keeps working exactly as before; this file only imports it.
//
// Test mode (THREEJS_APP_TEST=1): the window is never shown, WebGL runs in software (SwiftShader),
// events go to THREEJS_APP_LOG, and THREEJS_APP_JOB (a descriptor) + THREEJS_APP_BASE run one
// harness build through the panel's ?job= flow, writing the result JSON to THREEJS_APP_RESULT.

import { app, BrowserWindow, shell, Menu, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHumanoitView } from './humanoit-view.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const TITLE = 'three.js Local Agent Panel';
const PREFERRED_PORT = + ( process.env.THREEJS_APP_PORT || 8870 );
const TEST = process.env.THREEJS_APP_TEST === '1';
const OFFSCREEN = TEST && process.env.THREEJS_APP_OFFSCREEN === '1'; // tests that need real drawing: shown far outside the desktop, never focused
const LOG = process.env.THREEJS_APP_LOG || null;

function log( event, data = {} ) {

	const line = JSON.stringify( { t: new Date().toISOString(), pid: process.pid, event, ...data } );
	if ( LOG ) fs.appendFileSync( LOG, line + '\n' );
	else console.log( line );

}

if ( TEST ) {

	process.on( 'uncaughtException', ( e ) => { log( 'error', { error: String( e.stack || e ) } ); app.exit( 2 ); } );
	app.commandLine.appendSwitch( 'use-angle', 'swiftshader' );
	app.commandLine.appendSwitch( 'enable-unsafe-swiftshader' );
	if ( OFFSCREEN ) app.commandLine.appendSwitch( 'disable-features', 'CalculateNativeWinOcclusion' );
	// The single-instance lock belongs to the user-data folder: a test run gets its own, so it
	// never meets (or focuses) a copy of the app that someone has open.
	if ( process.env.THREEJS_APP_USERDATA ) app.setPath( 'userData', process.env.THREEJS_APP_USERDATA );

}

app.setAppUserModelId( 'com.seanmcmagic.threejs-local-agent-panel' );

// One app at a time: a second launch focuses the first window and exits.
if ( ! app.requestSingleInstanceLock() ) {

	log( 'second-launch-exit' );
	app.quit();

} else {

	let win = null, server = null, port = 0;

	app.on( 'second-instance', () => {

		log( 'second-instance' );
		if ( ! win || TEST ) return; // never surface the hidden test window
		if ( win.isMinimized() ) win.restore();
		win.show();
		win.focus();

	} );

	// Where the panel's files live: the repo next door when run from source, a bundled copy when packaged.
	const panelRoot = app.isPackaged ? path.join( process.resourcesPath, 'panel', 'threejs' ) : path.resolve( HERE, '..', 'threejs' );

	// The server reads these when it loads, so set them before the import. A packaged app keeps
	// exports and models in a writable folder of the user's (the bundle may be read-only or temporary).
	if ( app.isPackaged ) {

		const home = path.join( app.getPath( 'documents' ), TITLE );
		process.env.THREEJS_PANEL_EXPORTS ||= path.join( home, 'exports' );
		process.env.THREEJS_PANEL_MODELS ||= path.join( home, 'models' );
		process.env.THREEJS_PANEL_SHARES ||= path.join( home, 'shares' );
		process.env.THREEJS_PANEL_KEYS ||= path.join( app.getPath( 'userData' ), 'cloud-keys.json' ); // cloud API keys: the app's own data folder
		// Test prompts: results are written under DATA, so it must be writable. The dataset is read from
		// DATA/ccore when present (a local copy or a link to one), else from a copy bundled with the app.
		process.env.THREEJS_PANEL_DATA ||= path.join( home, 'data' );
		for ( const d of [ process.env.THREEJS_PANEL_EXPORTS, process.env.THREEJS_PANEL_MODELS, process.env.THREEJS_PANEL_DATA ] ) fs.mkdirSync( d, { recursive: true } );
		const bundled = [ path.join( panelRoot, 'datasets', 'ccore' ), path.join( panelRoot, 'data', 'ccore' ) ].find( ( d ) => fs.existsSync( path.join( d, 'index.json' ) ) );
		if ( ! process.env.THREEJS_PANEL_DATASET && ! fs.existsSync( path.join( process.env.THREEJS_PANEL_DATA, 'ccore', 'index.json' ) ) && bundled )
			process.env.THREEJS_PANEL_DATASET = bundled;

	}

	// The panel keeps its settings (model, backend) in localStorage, which belongs to one origin,
	// port included. So try a short fixed range first: the app lands on the same port each launch
	// (8871 while the web panel holds 8870) and keeps its settings. A random port is the last resort.
	async function startServer( mod ) {

		const ports = [ ...Array.from( { length: 10 }, ( _, i ) => PREFERRED_PORT + i ), 0 ];
		for ( const p of ports ) {

			const s = mod.createServer();
			try {

				port = await mod.listen( s, p );
				server = s;
				return;

			} catch ( e ) {

				if ( e.code !== 'EADDRINUSE' || p === 0 ) throw e;
				log( 'port-busy', { port: p } );

			}

		}

	}

	function stopServer() {

		if ( ! server ) return;
		server.closeAllConnections?.();
		server.close();
		log( 'server-closed', { port } );
		server = null;

	}

	app.whenReady().then( async () => {

		const mod = await import( pathToFileURL( path.join( panelRoot, 'server.mjs' ) ).href );
		await startServer( mod );
		const origin = `http://127.0.0.1:${ port }`;
		log( 'server-listening', { port, panelRoot, exports: process.env.THREEJS_PANEL_EXPORTS || path.join( panelRoot, 'exports' ), data: process.env.THREEJS_PANEL_DATA || null, dataset: mod.DATASET || process.env.THREEJS_PANEL_DATASET || null } );

		let query = '';
		if ( TEST && process.env.THREEJS_APP_JOB ) {

			const id = 'app-test-' + Date.now().toString( 36 );
			const settings = process.env.THREEJS_APP_BASE ? { base: process.env.THREEJS_APP_BASE } : {};
			mod.addJob( id, process.env.THREEJS_APP_JOB, settings ).then( ( result ) => {

				if ( process.env.THREEJS_APP_RESULT ) fs.writeFileSync( process.env.THREEJS_APP_RESULT, JSON.stringify( result, null, 1 ) );
				log( 'job-result', { id, ok: result.ok, error: result.error || null } );

			} );
			query = '?job=' + encodeURIComponent( id );

		}

		Menu.setApplicationMenu( null );
		win = new BrowserWindow( {
			title: TITLE,
			width: 1500, height: 920, minWidth: 900, minHeight: 600,
			backgroundColor: '#16181d',
			icon: path.join( HERE, 'build', 'icon.png' ),
			show: false,
			paintWhenInitiallyHidden: true,
			webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join( HERE, 'preload.cjs' ) },
		} );
		// Character mode: the Humanoit editor in its own view beside the chat (nothing loads until the user opens it).
		createHumanoitView( { win, panelOrigin: origin, log, test: TEST, testUrl: process.env.THREEJS_APP_HUMANOIT || null } );

		// Same-origin links (exported games) open in an app window; anything else in the default browser.
		win.webContents.setWindowOpenHandler( ( { url } ) => {

			if ( url.startsWith( origin + '/' ) ) return { action: 'allow', overrideBrowserWindowOptions: { show: ! TEST, icon: path.join( HERE, 'build', 'icon.png' ), webPreferences: { backgroundThrottling: false } } };
			if ( /^https?:/i.test( url ) ) shell.openExternal( url );
			return { action: 'deny' };

		} );
		win.webContents.on( 'will-navigate', ( e, url ) => {

			if ( ! url.startsWith( origin + '/' ) ) { e.preventDefault(); if ( /^https?:/i.test( url ) ) shell.openExternal( url ); }

		} );

		win.once( 'ready-to-show', () => { if ( ! TEST ) win.show(); else if ( OFFSCREEN ) { win.setSkipTaskbar( true ); win.setPosition( - 12000, - 12000 ); win.showInactive(); } } );
		win.webContents.on( 'did-finish-load', () => log( 'page-loaded', { url: win.webContents.getURL(), title: win.webContents.getTitle(), windowTitle: win.getTitle(), visible: win.isVisible() } ) );
		win.on( 'closed', () => { win = null; } );
		await win.loadURL( origin + '/' + query );

	} ).catch( ( e ) => {

		log( 'start-failed', { error: String( e.stack || e ) } );
		if ( ! TEST ) dialog.showErrorBox( TITLE, 'The panel server could not start:\n\n' + ( e.message || e ) );

		app.exit( 1 );

	} );

	app.on( 'window-all-closed', () => app.quit() );
	app.on( 'will-quit', stopServer ); // not before-quit: the user may still choose to stay (unsaved Humanoit work)
	app.on( 'will-quit', () => log( 'quit', { port } ) );

}
