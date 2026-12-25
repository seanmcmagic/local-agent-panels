#!/usr/bin/env node
// Headless check of the Humanoit editor view in the desktop app. No window is shown and no Humanoit is needed:
// a small stand-in page and a stand-in MCP script play its part.
//   node scripts/test-humanoit.mjs [<path to exe>]
//   node scripts/test-humanoit.mjs [<path to exe>] --real [--shots <folder>]   opens the real editor and saves pictures
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const argv = process.argv.slice( 2 ), REAL = argv.includes( '--real' ), si = argv.indexOf( '--shots' ), SHOTS = si >= 0 ? path.resolve( argv[ si + 1 ] ) : null;
const given = argv.find( ( a, i ) => ! a.startsWith( '--' ) && i !== si + 1 || ( si < 0 && ! a.startsWith( '--' ) ) );
const exe = given ? path.resolve( given ) : path.join( HERE, 'node_modules', 'electron', 'dist', 'electron.exe' ), appArgs = given ? [] : [ HERE ];
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const results = [], check = ( name, ok, detail ) => { results.push( { name, ok: !! ok } ); console.log( `${ ok ? 'PASS' : 'FAIL' }  ${ name }  ${ JSON.stringify( detail ?? null ) }` ); };
const freePort = () => new Promise( ( r ) => { const s = net.createServer().listen( 0, '127.0.0.1', () => { const p = s.address().port; s.close( () => r( p ) ); } ); } );
async function until( fn, ms, what ) { const end = Date.now() + ms; while ( Date.now() < end ) { const v = await fn(); if ( v ) return v; await sleep( 120 ); } throw new Error( 'timed out: ' + what ); }
async function cdp( t ) {

	const ws = new WebSocket( t.webSocketDebuggerUrl ); let n = 0; const wait = new Map();
	ws.onmessage = ( m ) => { const d = JSON.parse( m.data ); wait.get( d.id )?.( d ); wait.delete( d.id ); };
	await new Promise( ( r, j ) => { ws.onopen = r; ws.onerror = j; } );
	const send = ( method, params = {} ) => new Promise( ( r ) => { const id = ++ n; wait.set( id, r ); ws.send( JSON.stringify( { id, method, params } ) ); } );
	return { send, async ev( expression, userGesture = false ) { const r = await send( 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture } ); if ( r.result?.exceptionDetails ) throw new Error( r.result.exceptionDetails.exception?.description || 'page error' ); return r.result?.result?.value; },
		async shot( f ) { const r = await Promise.race( [ send( 'Page.captureScreenshot', { format: 'png' } ), sleep( 15000 ) ] ); if ( r?.result?.data ) fs.writeFileSync( f, Buffer.from( r.result.data, 'base64' ) ); return !! r?.result?.data; } };

}

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'threejs-humanoit-test-' ) ), LOG = path.join( tmp, 'app.log' );
const log = () => fs.existsSync( LOG ) ? fs.readFileSync( LOG, 'utf8' ).trim().split( '\n' ).filter( Boolean ).map( ( l ) => JSON.parse( l ) ) : [];
const has = ( e, f = () => true ) => log().findLast( ( x ) => x.event === e && f( x ) );
const started = [];
/** A 1.7 m tall sheet of 800 triangles as a GLB: stands in for an exported character. */
function sheet( n = 20 ) {

	const pos = [], idx = [];
	for ( let y = 0; y <= n; y ++ ) for ( let x = 0; x <= n; x ++ ) pos.push( x / n - 0.5, 1.7 * y / n, 0 );
	for ( let y = 0; y < n; y ++ ) for ( let x = 0; x < n; x ++ ) { const a = y * ( n + 1 ) + x; idx.push( a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1 ); }
	const p = Buffer.from( Float32Array.from( pos ).buffer ), i = Buffer.from( Uint32Array.from( idx ).buffer ), bin = Buffer.concat( [ p, i ] );
	const json = Buffer.from( JSON.stringify( { asset: { version: '2.0' }, scene: 0, scenes: [ { nodes: [ 0 ] } ], nodes: [ { mesh: 0, name: 'Body' } ], materials: [ {} ],
		meshes: [ { primitives: [ { attributes: { POSITION: 0 }, indices: 1, material: 0 } ] } ], buffers: [ { byteLength: bin.length } ], bufferViews: [ { buffer: 0, byteLength: p.length }, { buffer: 0, byteOffset: p.length, byteLength: i.length } ],
		accessors: [ { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [ - 0.5, 0, 0 ], max: [ 0.5, 1.7, 0 ] }, { bufferView: 1, componentType: 5125, count: idx.length, type: 'SCALAR' } ] } ) );
	const pad = ( b, c ) => Buffer.concat( [ b, Buffer.alloc( ( 4 - b.length % 4 ) % 4, c ) ] ), u = ( ...v ) => Buffer.from( Uint32Array.from( v ).buffer ), j = pad( json, 32 );
	return Buffer.concat( [ u( 0x46546c67, 2, 28 + j.length + bin.length, j.length, 0x4e4f534a ), j, u( bin.length, 0x004e4942 ), bin ] );

}
let stub = null, clip = '';
const ps = ( c, extra = {} ) => spawnSync( 'powershell', [ '-NoProfile', '-Command', c ], { encoding: 'utf8', env: { ...process.env, ...extra } } ).stdout.trim();

try {

	// The stand-in editor: same headers and colour variables as Humanoit, a Copy button, a Companion-style popup.
	const projects = path.join( tmp, 'projects' ), model = path.join( tmp, 'model.glb' ); fs.mkdirSync( projects ); fs.writeFileSync( model, sheet() );
	const script = path.join( tmp, 'humanoit', 'mcp', 'server.mjs' ); fs.mkdirSync( path.dirname( script ), { recursive: true } );
	fs.writeFileSync( script, `import fs from 'node:fs';import readline from 'node:readline';const refuse=${ JSON.stringify( path.join( tmp, 'refuse' ) ) };readline.createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);if(m.id==null)return;const ok=m.method!=='tools/call'||(m.params.name==='humanoit_pair'&&!fs.existsSync(refuse))||m.params.name!=='humanoit_pair'&&process.argv.some(a=>a.startsWith('--profile='));let text='{}',no=!ok;if(m.method==='tools/call'&&m.params.name==='humanoit_export'){if(fs.existsSync(refuse)){no=true;text='The export terms were not accepted.'}else{const file=m.params.arguments.name+'.glb';fs.copyFileSync(${ JSON.stringify( model ) },${ JSON.stringify( projects + path.sep ) }+file);text=JSON.stringify({file,bytes:fs.statSync(${ JSON.stringify( model ) }).size})}}console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:m.method==='tools/call'?{isError:no,content:[{type:'text',text}]}:{}}))})` );
	const stubPort = await freePort(), origin = `http://localhost:${ stubPort }`;
	const line = 'Pair Humanoit: code 0d9f8c1e-1111-4222-8333-444455556666 on port 5867, MCP config ' + JSON.stringify( { command: process.execPath, args: [ script, origin, '--profile=0d9f8c1e-7777-4222-8333-444455556666' ] } );
	stub = http.createServer( ( q, r ) => { r.setHeader( 'content-security-policy', "frame-ancestors 'none'" ); r.setHeader( 'content-type', 'text/html' ); r.end( `<!doctype html><title>Humanoit Editor</title><style>:root{--pg-panel:#252220;--pg-accent:#cc785c}body{background:var(--pg-panel)}</style><button id=copy style="position:fixed;left:0;top:0;width:200px;height:60px">Copy instructions</button><script>window.frames_=0;(function f(){frames_++;requestAnimationFrame(f)})();copy.onclick=()=>navigator.clipboard.writeText(${ JSON.stringify( line ) }).then(()=>window.copied=true,e=>window.copied=e.message);onbeforeunload=e=>{if(window.dirty)e.preventDefault()}</script>` ); } );
	await new Promise( ( r ) => stub.listen( stubPort, '127.0.0.1', r ) );

	const env = { ...process.env, THREEJS_APP_TEST: '1', THREEJS_APP_OFFSCREEN: '1', THREEJS_APP_LOG: LOG, THREEJS_APP_PORT: String( await freePort() ), THREEJS_APP_USERDATA: path.join( tmp, 'userdata' ),
		THREEJS_PANEL_EXPORTS: path.join( tmp, 'exports' ), THREEJS_PANEL_MODELS: path.join( tmp, 'models' ), THREEJS_PANEL_DATA: path.join( tmp, 'data' ), ...( REAL ? {} : { THREEJS_APP_HUMANOIT: origin } ) };
	delete env.HUMANOIT_PAIR_FILE; delete env.HUMANOIT_PROJECTS;
	fs.mkdirSync( env.THREEJS_PANEL_MODELS, { recursive: true } );

	async function launch( extra = {} ) {

		const from = log().length, dbg = await freePort();
		const p = spawn( exe, [ ...appArgs, `--remote-debugging-port=${ dbg }` ], { env: { ...env, ...extra }, stdio: 'ignore' } ); started.push( p );
		p.gone = new Promise( ( r ) => p.on( 'exit', r ) );
		const l = await until( () => log().slice( from ).find( ( e ) => e.event === 'server-listening' ), 30000, 'server' );
		await until( () => log().slice( from ).find( ( e ) => e.event === 'page-loaded' ), 30000, 'page' );
		const list = () => fetch( `http://127.0.0.1:${ dbg }/json/list` ).then( ( r ) => r.json() ).catch( () => [] );
		const target = ( f, ms = 20000 ) => until( async () => ( await list() ).find( f ), ms, 'target' ).then( cdp );
		const panel = await target( ( t ) => t.url.startsWith( `http://127.0.0.1:${ l.port }` ) );
		await until( () => panel.ev( "!!document.getElementById('charTab')" ), 20000, 'Character tab' );
		return { p, dbg, port: l.port, list, target, panel };

	}

	const a = await launch( REAL ? {} : { THREEJS_APP_UNSAVED: 'stay' } ), P = a.panel;
	await P.ev( "document.getElementById('charTab').click()" ); await sleep( 400 );
	check( 'nothing is loaded before the user opens the editor', ! has( 'humanoit-open' ) && await P.ev( "!!document.getElementById('charOpen')" ) );
	await P.ev( "document.getElementById('charOpen').click()" );
	await until( () => has( 'humanoit-loaded' ), 60000, 'editor load' );
	const E = await a.target( ( t ) => REAL ? /humanoit\.dev\/editor|localhost:5848/.test( t.url ) : t.url.startsWith( origin ) );
	const rect = await until( () => has( 'humanoit-place', ( x ) => x.rect ), 5000, 'placement' ).then( ( x ) => x.rect );
	const stage = () => P.ev( "(()=>{const r=document.getElementById('charStage').getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}})()" );
	check( 'the editor sits on its box in the panel', JSON.stringify( rect ) === JSON.stringify( await stage() ), rect );
	const v = await E.ev( "[getComputedStyle(document.documentElement).getPropertyValue('--pg-panel').trim(),getComputedStyle(document.documentElement).getPropertyValue('--pg-accent').trim()]" );
	const want = await P.ev( "['--surface','--blue'].map(k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim())" );
	check( 'the editor wears the panel colours', JSON.stringify( v ) === JSON.stringify( want ), { v, want } );
	check( 'the editor gets no Node and no panel bridge', await E.ev( "typeof require+typeof process+typeof panelDesktop" ) === 'undefinedundefinedundefined' );

	if ( REAL ) {

		await until( () => E.ev( "/Reset Body|Proportions/.test(document.body.innerText)" ), 90000, 'editor ready' ); await sleep( 6000 );
		if ( SHOTS ) {

			fs.mkdirSync( SHOTS, { recursive: true } );
			console.log( 'panel shot', await P.shot( path.join( SHOTS, 'panel.png' ) ), 'editor shot', await E.shot( path.join( SHOTS, 'editor.png' ) ) );
			fs.writeFileSync( path.join( SHOTS, 'rect.json' ), JSON.stringify( await stage() ) );
			for ( const b of [ 'Settings', 'Hair', 'Clothing', 'Face' ] ) { await E.ev( `(()=>{document.querySelector('dialog[open]')?.close();const b=[...document.querySelectorAll('button,[role=tab]')].find(x=>x.innerText?.trim()===${ JSON.stringify( b ) }||x.getAttribute('aria-label')===${ JSON.stringify( b ) });b?.click();return !!b})()`, true ).then( ( x ) => console.log( b, x ) ); await sleep( 1800 ); await E.shot( path.join( SHOTS, b.toLowerCase() + '.png' ) ); }

		}

	} else {

		const base = await E.ev( 'frames_' ); await sleep( 500 ); check( 'the editor draws while shown', await E.ev( 'frames_' ) > base );
		const hidden = async ( name, open, close ) => {

			const n = log().length; await P.ev( open ); const off = await until( () => log().slice( n ).find( ( x ) => x.event === 'humanoit-place' && ! x.rect ), 3000, name ).catch( () => null );
			const f0 = await E.ev( 'frames_' ); await sleep( 500 ); const drew = await E.ev( 'frames_' ) - f0;
			const m = log().length; await P.ev( close ); const back = await until( () => log().slice( m ).find( ( x ) => x.event === 'humanoit-place' && x.rect ), 3000, name ).catch( () => null );
			check( name, off && back, { hidden: !! off, back: !! back, framesWhileHidden: drew } );

		};
		await hidden( 'a dialog over the editor hides it', "document.body.append(Object.assign(document.createElement('div'),{className:'ch-modal',id:'t1'}))", "document.getElementById('t1').remove()" );
		await hidden( 'the Test prompts page hides it', "[...document.querySelectorAll('.view-tabs button')].find(b=>/Test/.test(b.textContent)).click()", "[...document.querySelectorAll('.view-tabs button')].find(b=>/Viewport/.test(b.textContent)).click()" );
		await hidden( 'Show scene and Show editor', "document.getElementById('charPeek').click()", "document.getElementById('charPeek').click()" );
		await hidden( 'leaving Character mode hides it', "document.getElementById('charTab').click()", "document.getElementById('charTab').click()" );
		await hidden( 'Play shows the game, not the editor', "document.getElementById('playBtn').click()", "document.getElementById('playBtn').click();document.getElementById('charPeek').click()" );
		await P.ev( "document.getElementById('charSide').click()" ); await sleep( 400 );
		check( 'it follows its box when the side panel folds', JSON.stringify( has( 'humanoit-place' ).rect ) === JSON.stringify( await stage() ), { was: rect.width, now: ( await stage() ).width } );

		// Pairing by the Copy button alone
		await E.send( 'Emulation.setFocusEmulationEnabled', { enabled: true } );
		const st = () => fetch( `http://127.0.0.1:${ a.port }/humanoit/status` ).then( ( r ) => r.json() );
		// The user's own clipboard text, put back below. A copied picture or file cannot be put back, so then this stops.
		if ( ps( "Add-Type -AssemblyName System.Windows.Forms; $c=[Windows.Forms.Clipboard]; $c::ContainsImage() -or $c::ContainsFileDropList()" ) === 'True' ) throw new Error( 'the clipboard holds a picture or files: copy some text and run this again' );
		clip = ps( '$o=Get-Clipboard -Raw; if($null -eq $o){""}else{[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($o))}' );
		const copy = async () => { for ( const type of [ 'mousePressed', 'mouseReleased' ] ) await E.send( 'Input.dispatchMouseEvent', { type, x: 50, y: 30, button: 'left', clickCount: 1 } ); };
		const refuse = path.join( tmp, 'refuse' ), lines = () => log().filter( ( x ) => x.event === 'humanoit-line' ).length;
		const asked = ( what ) => until( () => P.ev( "document.getElementById('charConfirm')?.offsetParent?.innerText||''" ), 5000, what ).catch( () => '' ), yes = () => P.ev( "document.getElementById('charConfirm').click()" );
		fs.writeFileSync( refuse, '' ); await copy();
		const ask = await asked( 'question' );
		check( 'the copied line reaches the panel, which asks before starting an unknown program', ask.includes( script ) && ! ( await st() ).connected && ! ( await st() ).error, { lines: lines(), ask: ask.slice( 0, 90 ) } );
		await yes(); const said = await until( async () => ( await st() ).error, 8000, 'refusal' ).catch( () => '' ); await sleep( 300 );
		fs.unlinkSync( refuse ); await copy(); await asked( 'second question' ); await yes();
		const paired = await until( async () => ( await st() ).connected, 8000, 'pairing' ).catch( () => false );
		check( 'the same line works again after Humanoit refused it once', said && paired, { said, copied: await E.ev( 'window.copied' ), status: await st() } );
		const since = ( await st() ).since; await copy(); await until( () => lines() === 3, 5000, 'third copy' ).catch( () => {} ); await sleep( 800 );
		check( 'copying that line again while connected leaves the connection alone', since && ( await st() ).since === since, { lines: lines() } );
		const file = path.join( tmp, 'data', 'humanoit-link.local.json' ), kept = fs.existsSync( file ) ? fs.readFileSync( file, 'utf8' ) : '';
		check( 'the start line is remembered without the one-time code, and nothing logs the code', /--profile=/.test( kept ) && ! kept.includes( '1111-4222' ) && ! fs.readFileSync( LOG, 'utf8' ).includes( '1111-4222' ) );
		check( 'the saved link cannot be read through the panel server', ( await fetch( `http://127.0.0.1:${ a.port }/data/humanoit-link.local.json` ) ).status >= 400 );

		// Bring into scene: needs the Projects folder, reports a refusal as one, then puts the character in the scene
		const into = () => P.ev( "document.getElementById('charInto').disabled" ), note = ( re, ms ) => until( () => P.ev( "document.querySelector('.ch-state').textContent" ).then( ( t ) => re.test( t ) && t ), ms, 'note' ).catch( () => '' );
		const before = await into();
		await P.ev( `(()=>{const i=[...document.querySelectorAll('.charpane input')].find(x=>/Projects folder/.test(x.placeholder));i.value=${ JSON.stringify( projects ) };[...document.querySelectorAll('.charpane button')].find(b=>/Use this folder/.test(b.textContent)).click()})()` );
		await P.ev( "document.getElementById('charTab').click();document.getElementById('charTab').click()" ); // opening the pane reads the status again
		check( 'Bring into scene waits for the connection and the Projects folder', before === true && await until( async () => ! await into(), 5000, 'button' ).catch( () => false ) );
		fs.writeFileSync( refuse, '' ); await P.ev( "document.getElementById('charInto').click()" );
		const no = await note( /not accepted/, 8000 ); fs.unlinkSync( refuse );
		check( 'a refused export says so and leaves the editor open', no && ! /in the scene/i.test( no ) && !! await P.ev( "!document.querySelector('.charpane').classList.contains('peek')" ), no );
		await until( async () => ! await into(), 5000, 'button' ); await P.ev( "document.getElementById('charInto').click()" );
		const yep = await note( /^The character is in the scene/, 30000 );
		check( 'Bring into scene exports the character and shows the scene', yep && await P.ev( "document.querySelector('.charpane').classList.contains('peek')" ) && has( 'humanoit-place' ).rect === null, { yep, files: fs.readdirSync( path.join( tmp, 'exports', 'characters' ) ) } );
		await P.ev( "document.getElementById('charPeek').click()" );

		await E.ev( "(window.p_=window.open('about:blank','c','popup,width=490,height=515'),!!p_&&!!p_.document.body)", true ).then( async ( ok ) => { await sleep( 300 ); check( 'the Companion Connect window opens with its opener', ok && has( 'humanoit-popup' ) ); } );
		const n = ( await a.list() ).length; await E.ev( "window.open('https://example.com/x')", true ); await E.ev( "setTimeout(()=>location.href='https://example.com/y',0)", true ); await sleep( 800 );
		check( 'other sites never open inside the app', ( await a.list() ).length === n && ( await E.ev( 'location.origin' ) ) === origin && log().filter( ( x ) => x.event === 'humanoit-external' ).length === 2 );
		check( 'notifications, camera and location are refused', await E.ev( "Promise.all(['notifications','camera','geolocation'].map(n=>navigator.permissions.query({name:n}).then(r=>r.state))).then(s=>s.every(x=>x==='denied'))" ) );

		// The panel page reloads around the open editor: it must come back, not wait for a load that already happened
		const k = log().length; await P.send( 'Page.reload' ); await sleep( 500 ); await until( () => P.ev( "!!document.getElementById('charTab')" ).catch( () => false ), 20000, 'panel again' ); await sleep( 800 );
		if ( ! await P.ev( "!!document.getElementById('charStage')?.offsetParent" ) ) await P.ev( "document.getElementById('charTab').click()" );
		const again = await until( () => log().slice( k ).findLast( ( x ) => x.event === 'humanoit-place' && x.rect ), 6000, 'placement after reload' ).catch( () => null );
		check( 'the editor comes back when the panel page reloads', again && ! log().slice( k ).find( ( x ) => x.event === 'humanoit-open' ), { rect: again?.rect } );

		// Unsaved work, then a second start reconnects without a new code
		await E.ev( 'window.dirty=true;document.body.focus()', true );
		for ( const type of [ 'mousePressed', 'mouseReleased' ] ) await E.send( 'Input.dispatchMouseEvent', { type, x: 300, y: 300, button: 'left', clickCount: 1 } );

	}
	if ( ! REAL ) {

		// "Stay" in the unsaved-work question: the app must still be there after the 4 s it gives a hung editor
		ps( `(Get-Process -Id ${ a.p.pid }).CloseMainWindow()` ); await sleep( 5000 ); // the window's own X
		check( 'Stay keeps the app and the unsaved work open', a.p.exitCode === null && has( 'humanoit-unsaved' )?.leave === false && ! has( 'server-closed' ) && await E.ev( 'window.dirty' ) === true, has( 'humanoit-unsaved' ) );

	}
	const quit = async ( app ) => { const ver = await fetch( `http://127.0.0.1:${ app.dbg }/json/version` ).then( ( r ) => r.json() ); const t = Date.now(); ( await cdp( ver ) ).send( 'Browser.close' ); await Promise.race( [ app.p.gone, sleep( 12000 ) ] ); return { exited: app.p.exitCode !== null, ms: Date.now() - t }; };
	const q = await quit( a ); check( 'the app closes with the editor open', q.exited, { ...q, askedAboutUnsaved: !! has( 'humanoit-unsaved' ) } );
	if ( ! REAL ) {

		const b = await launch();
		await b.panel.ev( "document.getElementById('charTab').click()" );
		const again = await until( () => fetch( `http://127.0.0.1:${ b.port }/humanoit/status` ).then( ( r ) => r.json() ).then( ( s ) => s.connected ), 20000, 'reconnect' ).catch( () => false );
		check( 'the next start reopens the editor and reconnects by itself', again );
		await quit( b );

		// Nothing answers: say so, and Try again finds the editor once it runs
		const gone = await freePort(), c = await launch( { THREEJS_APP_HUMANOIT: `http://localhost:${ gone }` } ), from = log().length;
		await c.panel.ev( "document.getElementById('charTab').click()" );
		const retry = await until( () => c.panel.ev( "!!document.getElementById('charRetry')" ), 15000, 'Try again' ).catch( () => false ); await sleep( 700 );
		check( 'an editor that does not open says so instead of showing a blank page', retry && await c.panel.ev( "!!document.getElementById('charRetry')" ) && ! log().slice( from ).find( ( x ) => x.event === 'humanoit-place' && x.rect ) );
		const late = http.createServer( stub.listeners( 'request' )[ 0 ] ); await new Promise( ( r ) => late.listen( gone, '127.0.0.1', r ) );
		await c.panel.ev( "document.getElementById('charRetry').click()" );
		check( 'Try again opens it once it runs', await until( () => log().slice( from ).find( ( x ) => x.event === 'humanoit-place' && x.rect ), 10000, 'second try' ).catch( () => false ) );
		await quit( c ); late.closeAllConnections(); late.close();

	}

} catch ( e ) { check( 'test run', false, e.stack || String( e ) ); } finally {

	for ( const p of started ) if ( p.exitCode === null ) spawnSync( 'taskkill', [ '/T', '/F', '/PID', String( p.pid ) ], { stdio: 'ignore' } );
	if ( clip ) ps( 'Set-Clipboard -Value ([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($env:TEST_CLIP)))', { TEST_CLIP: clip } );
	stub?.closeAllConnections(); stub?.close();
	console.log( 'log:', LOG );

}
const failed = results.filter( ( r ) => ! r.ok );
console.log( JSON.stringify( { ok: ! failed.length, passed: results.length - failed.length, failed: failed.map( ( f ) => f.name ) } ) );
process.exit( failed.length ? 1 : 0 );
