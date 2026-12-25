// The Humanoit editor (https://github.com/azakhary/humanoit, MIT code, a separate product) inside the app window.
//
// It is a normal top-level browser page in its own view and its own storage, not a frame inside the panel, and it
// is loaded unmodified from the user's own local copy (localhost:5848) or from humanoit.dev. Nothing of Humanoit
// ships with this app. Its terms, its Companion prompt and its Allow switches are the user's to answer, in the editor.

import { WebContentsView, ipcMain, session, shell, clipboard, dialog } from 'electron';
import { themeCSS, cleanTheme } from './humanoit-theme.mjs';

const HOSTED = 'https://humanoit.dev', LOCAL = 'http://localhost:5848', COMPANION = 'http://127.0.0.1:5868';
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const originOf = ( u ) => { try { return new URL( u ).origin; } catch { return ''; } };
// What the editor may use without asking again: its Projects folder (the user picks it in the system's own dialog),
// the clipboard write behind its Copy buttons, and its Companion on this computer. Everything else is refused.
const ALLOW = new Set( [ 'fileSystem', 'clipboard-sanitized-write', 'loopback-network', 'local-network', 'local-network-access', 'persistent-storage', 'background-sync', 'fullscreen', 'pointerLock' ] );

/** A pairing or reconnect line from Humanoit's "Copy instructions" button (same shapes humanoit.mjs accepts). */
export const isPairingLine = ( s ) => typeof s === 'string' && s.length < 8000 && /mcp[\\/]+server\.mjs/i.test( s ) && /humanoit/i.test( s );

export function createHumanoitView( { win, panelOrigin, log, test = false, testUrl = null } ) {

	let view = null, origin = null, css = '', opening = null, closed = false;
	let page = { state: 'loading' }; // what the panel is told; it asks again after its own page reloads
	const emit = ( d ) => { if ( ! win.isDestroyed() ) win.webContents.send( 'humanoit:event', d ); };
	const external = ( url ) => { log( 'humanoit-external', { url: originOf( url ) } ); if ( ! test && /^https:/i.test( url ) ) shell.openExternal( url ); };

	async function pickOrigin() {

		if ( test && testUrl && LOOPBACK.test( originOf( testUrl ) ) ) return originOf( testUrl );
		const mine = await fetch( LOCAL + '/editor', { signal: AbortSignal.timeout( 1200 ) } ).then( ( r ) => r.ok ? r.text() : '' ).catch( () => '' );
		return /<title>Humanoit/i.test( mine ) ? LOCAL : HOSTED;

	}

	function permissions( ses ) {

		const allowed = ( name, from ) => ALLOW.has( name ) && originOf( from ) === origin;
		ses.setPermissionCheckHandler( ( _wc, name, from ) => allowed( name, from ) );
		ses.setPermissionRequestHandler( ( wc, name, done, d ) => {

			const ok = allowed( name, d?.requestingUrl || wc?.getURL() || '' );
			log( 'humanoit-permission', { name, ok } );
			if ( ok && name === 'clipboard-sanitized-write' ) copied(); // asked for just before each write
			// The Projects folder the user just chose is also where exports land: tell the panel, so nobody types it twice.
			if ( ok && name === 'fileSystem' && d?.isDirectory && d.filePath && d.fileAccessType === 'writable' ) emit( { type: 'folder', dir: d.filePath } );
			done( ok );

		} );

	}

	// "Copy instructions" puts the pairing line on the clipboard. The clipboard is read only right after the editor
	// itself wrote to it, and only a line that pairs Humanoit is passed on. It holds a one-time code: never logged.
	// The same line can be copied again after a failed try, so it is passed on again and marked: the panel then uses it
	// only while it is not connected.
	let watch = null, sent = '';
	function copied() {

		clearInterval( watch );
		let n = 0, told = false;
		const me = watch = setInterval( async () => {

			if ( ++ n >= 10 ) clearInterval( me );
			const now = await clipboard.readText().catch( () => '' ); // a promise since Electron 45
			// A line seen before may just be what the clipboard still held: wait for a new one until the last look.
			if ( told || watch !== me || ! isPairingLine( now ) || ( now === sent && n < 10 ) ) return;
			told = true; clearInterval( me );
			log( 'humanoit-line', { again: now === sent } );
			emit( { type: 'line', line: now, again: now === sent } );
			sent = now;

		}, 100 );

	}

	function say( state, error ) { page = error ? { state, error } : { state }; emit( { type: 'state', ...page, origin } ); }
	/** Load the editor. The user may have started their local copy since the last try, so choose again each time. */
	async function load() {

		page = { state: 'loading' };
		origin = await pickOrigin();
		log( 'humanoit-open', { origin } );
		view.webContents.loadURL( origin + '/editor' ).catch( () => {} ); // did-fail-load reports it

	}

	async function create( theme ) {

		css = themeCSS( theme );
		const ses = session.fromPartition( 'persist:humanoit' );
		permissions( ses );
		view = new WebContentsView( { webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } } );
		view.setBackgroundColor( cleanTheme( theme ).base );
		view.setVisible( false );
		win.contentView.addChildView( view );
		const wc = view.webContents;
		wc.on( 'dom-ready', () => { wc.insertCSS( css ).catch( () => {} ); } );
		// Chromium finishes loading its own error page after a failure, so a failure stands until the next load().
		wc.on( 'did-finish-load', () => { log( 'humanoit-loaded', { origin, after: page.state } ); if ( page.state !== 'failed' ) say( 'ready' ); } );
		wc.on( 'did-fail-load', ( _e, code, text, url, main ) => { if ( main && code !== - 3 ) { log( 'humanoit-failed', { code, text } ); say( 'failed', text ); } } );
		wc.on( 'render-process-gone', ( _e, d ) => say( 'failed', 'The editor stopped (' + d.reason + ').' ) );
		wc.on( 'will-prevent-unload', ( e ) => {

			// Humanoit has unsaved work. Leaving is the user's choice, and they may take as long as they like.
			const closing = !! asking;
			clearTimeout( asking );
			const leave = test ? process.env.THREEJS_APP_UNSAVED !== 'stay' || stays ++ > 0 : dialog.showMessageBoxSync( win, { type: 'question', buttons: [ 'Stay', 'Leave without saving' ], defaultId: 0, cancelId: 0, message: 'Humanoit has unsaved changes.', detail: 'Save the project in Humanoit first if you want to keep them.' } ) === 1;
			log( 'humanoit-unsaved', { leave } );
			if ( leave ) e.preventDefault();
			if ( closing ) { if ( leave ) asking = setTimeout( closeNow, 4000 ); else stayed(); }

		} );
		wc.on( 'will-navigate', ( e ) => { if ( originOf( e.url ) !== origin ) { e.preventDefault(); external( e.url ); } } );
		wc.setWindowOpenHandler( ( { url } ) => {

			// The Companion's Connect button opens an empty window first and then sends it to the Companion on this computer.
			if ( url === 'about:blank' || originOf( url ) === COMPANION ) return { action: 'allow', overrideBrowserWindowOptions: { show: ! test, parent: win, autoHideMenuBar: true, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } } };
			external( url );
			return { action: 'deny' };

		} );
		wc.on( 'did-create-window', ( w ) => {

			const only = ( e ) => { if ( e.url !== 'about:blank' && originOf( e.url ) !== COMPANION ) { e.preventDefault(); log( 'humanoit-popup-blocked', { url: originOf( e.url ) } ); } };
			w.webContents.on( 'will-navigate', only );
			w.webContents.on( 'will-redirect', only );
			w.webContents.setWindowOpenHandler( () => ( { action: 'deny' } ) );
			log( 'humanoit-popup' );

		} );
		await load();

	}

	// Only the panel's own top page may talk to this.
	const fromPanel = ( e ) => ! win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && originOf( e.senderFrame.url ) === panelOrigin;
	ipcMain.handle( 'humanoit:open', async ( e, theme ) => {

		if ( ! fromPanel( e ) ) return { ok: false };
		opening ??= create( theme ).catch( ( err ) => { opening = null; throw err; } );
		await opening;
		return { ok: true, origin, ...page };

	} );
	ipcMain.on( 'humanoit:place', ( e, r ) => {

		if ( ! view || ! fromPanel( e ) ) return;
		const n = r && [ r.x, r.y, r.width, r.height ].map( ( v ) => Math.round( + v ) );
		if ( ! n || n.some( ( v ) => ! Number.isFinite( v ) ) || n[ 2 ] < 40 || n[ 3 ] < 40 ) { view.setVisible( false ); if ( test ) log( 'humanoit-place', { rect: null } ); return; }
		view.setBounds( { x: n[ 0 ], y: n[ 1 ], width: n[ 2 ], height: n[ 3 ] } );
		view.setVisible( true );
		if ( test ) log( 'humanoit-place', { rect: view.getBounds() } );

	} );
	ipcMain.on( 'humanoit:reload', ( e ) => { if ( view && fromPanel( e ) ) load(); } );

	// Closing the app window: give the editor its say about unsaved work first.
	let asking = null, stays = 0;
	function stayed() { clearTimeout( asking ); asking = null; }
	function closeNow() { stayed(); closed = true; if ( ! win.isDestroyed() ) win.close(); }
	win.on( 'close', ( e ) => {

		if ( closed || ! view || view.webContents.isDestroyed() ) return;
		e.preventDefault();
		if ( asking ) return;
		view.webContents.off( 'destroyed', closeNow );
		view.webContents.once( 'destroyed', closeNow );
		asking = setTimeout( closeNow, 4000 ); // a hung editor must not keep the app open
		view.webContents.close( { waitForBeforeUnload: true } );

	} );
}
