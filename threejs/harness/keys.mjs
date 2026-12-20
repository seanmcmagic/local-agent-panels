// Cloud API key test, headless, no real provider and no real key. A fake OpenAI-compatible "cloud" server on a local
// port answers only when the Authorization header carries the key typed in the picker; a second server must never
// see it. Also checks: the page only ever sees the last four characters, exports run sandboxed, private files are
// not served, and a share card of a cloud run has no hardware and no key.
//   node harness/keys.mjs [--out <dir>]      exit 0 = every check passed
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage, sleep } from './chrome.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const a = process.argv.slice( 2 );
const OUT = path.resolve( a.includes( '--out' ) ? a[ a.indexOf( '--out' ) + 1 ] : path.join( HERE, '..', 'out', new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-keys' ) );
fs.mkdirSync( OUT, { recursive: true } );
const KEY = 'sk-fake-TESTKEY-' + Math.random().toString( 36 ).slice( 2 ) + 'Q7z9';

function fakeServer( name, { needKey } ) {

	const seen = [];
	const s = http.createServer( ( req, res ) => {

		let body = '';
		req.on( 'data', ( c ) => body += c );
		req.on( 'end', () => {

			seen.push( { url: req.url, auth: req.headers.authorization || null, body } );
			if ( needKey && req.headers.authorization !== 'Bearer ' + KEY ) { res.writeHead( 401, { 'Content-Type': 'application/json' } ); return res.end( '{"error":{"message":"bad key"}}' ); }
			res.writeHead( 200, { 'Content-Type': 'application/json' } );
			if ( req.url.endsWith( '/models' ) ) return res.end( JSON.stringify( { data: [ { id: name + '-model-1' } ] } ) );
			if ( req.url.endsWith( '/chat/completions' ) ) return res.end( JSON.stringify( { id: 'x', choices: [ { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'Hello from the fake cloud.' } } ], usage: { prompt_tokens: 10, completion_tokens: 5 } } ) );
			res.end( '{}' );

		} );

	} );
	return new Promise( ( r ) => s.listen( 0, '127.0.0.1', () => r( { s, seen, port: s.address().port } ) ) );

}

const cloud = await fakeServer( 'fakecloud', { needKey: true } );
const other = await fakeServer( 'other', { needKey: false } );
process.env.THREEJS_PANEL_KEYS = path.join( OUT, 'cloud-keys.json' );
process.env.THREEJS_PANEL_SHARES = path.join( OUT, 'shares' );
process.env.THREEJS_PANEL_EXPORTS = path.join( OUT, 'exports' );
process.env.THREEJS_PANEL_DETECT = '';
process.env.AGENT_GPU_LOCK = path.join( OUT, 'no.lock' );
process.env.THREEJS_PANEL_CLOUD_TEST = JSON.stringify( [ { id: 'fakecloud', name: 'Fake Cloud', base: `http://127.0.0.1:${ cloud.port }/v1`, cloud: true, tested: false,
	models: [ 'fakecloud-model-1' ], key_hint: 'A fake key', omit: [ 'temperature', 'top_p', 'n', 'chat_template_kwargs' ], tool_choice_auto: true } ] );
const { createServer, listen } = await import( '../server.mjs' );
const server = createServer();
const port = await listen( server, 0 );
const origin = `http://127.0.0.1:${ port }`;
const checks = [];
const check = ( name, ok, detail = '' ) => { checks.push( { name, ok: !! ok, detail } ); console.log( ( ok ? 'PASS ' : 'FAIL ' ) + name + ( detail ? ' - ' + detail : '' ) ); };
const b = await openPage( `${ origin }/?base=${ encodeURIComponent( 'http://127.0.0.1:9/v1' ) }` );
let failure = null;
try {

	await b.waitFor( "!!document.querySelector('.setup')", 20000 );   // the provider list has loaded
	await b.ev( "document.getElementById('modelChip').click()" );
	await b.waitFor( "!!document.querySelector('.model-nav')" );
	await b.ev( "[...document.querySelectorAll('.model-nav button')].find(x => x.textContent === 'Provider').click()" );
	check( 'the picker lists the cloud provider with a key box', await b.waitFor( "!!document.querySelector('.keybox[data-provider=fakecloud] input[type=password]')", 8000 ) );
	check( 'it is labelled untested', /Not tested by us yet/.test( await b.ev( "document.querySelector('.keybox[data-provider=fakecloud]').textContent" ) ) );
	await b.ev( "document.querySelector('.keybox[data-provider=fakecloud]').scrollIntoView({block:'center'})" ); await sleep( 200 );
	await b.shot( path.join( OUT, 'keybox_empty.png' ) );
	// type the key the way a person does, then press Save
	await b.ev( "document.querySelector('.keybox[data-provider=fakecloud] input').focus()" );
	await b.send( 'Input.insertText', { text: KEY } );
	await b.ev( "document.querySelector('.keybox[data-provider=fakecloud] button[type=submit]').click()" );
	check( 'the saved key shows masked (last four only)', await b.waitFor( `/Key saved ····${ KEY.slice( - 4 ) }/.test(document.querySelector('.keybox[data-provider=fakecloud]')?.textContent || '')`, 8000 ),
		await b.ev( "document.querySelector('.keybox[data-provider=fakecloud]')?.textContent" ) );
	await b.ev( "document.querySelector('.keybox[data-provider=fakecloud]').scrollIntoView({block:'center'})" ); await sleep( 200 );
	await b.shot( path.join( OUT, 'keybox_saved.png' ) );
	check( 'the key is in the server-side file', fs.readFileSync( process.env.THREEJS_PANEL_KEYS, 'utf8' ).includes( KEY ) );
	const pageText = await b.ev( "document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + JSON.stringify(window.panel.settings)" );
	check( 'the page holds no copy of the key (DOM, storage, settings)', ! pageText.includes( KEY ) && ! pageText.includes( KEY.slice( 0, 12 ) ) );
	const api = await ( await fetch( origin + '/api/keys' ) ).text();
	check( 'GET /api/keys never returns the key', ! api.includes( KEY ) && api.includes( KEY.slice( - 4 ) ), api );
	check( 'the cloud provider shows its model once the key is set', await b.waitFor( "/1 model/.test(document.querySelector('.keybox[data-provider=fakecloud]')?.previousElementSibling?.textContent || '')", 8000 ) );

	// use it: pick the provider and run a request
	await b.ev( `(() => { const s = window.panel.settings; s.preset = 'fakecloud'; s.base = 'http://127.0.0.1:${ cloud.port }/v1'; s.model = 'fakecloud-model-1'; s.temperature = 0.6; window.panel.agent.server = null; return window.panel.probe(); })()` );
	await b.ev( "window.panel.run('Say hello.').then(() => 1)" );
	await b.waitFor( '!window.panel.agent.busy', 30000 );
	const chat = cloud.seen.filter( ( x ) => x.url.endsWith( '/chat/completions' ) );
	check( 'the fake cloud got the key in the Authorization header', chat.length > 0 && chat.every( ( x ) => x.auth === 'Bearer ' + KEY ), `${ chat.length } chat request(s)` );
	const body0 = chat[ 0 ] ? JSON.parse( chat[ 0 ].body ) : {};
	check( 'temperature, top_p and llama.cpp-only fields are left out for this provider', chat.length && ! ( 'temperature' in body0 ) && ! ( 'top_p' in body0 ) && ! ( 'chat_template_kwargs' in body0 ), Object.keys( body0 ).join( ',' ) );
	const { adaptBody } = await import( '../cloud-keys.mjs' );
	const adapted = JSON.parse( adaptBody( { omit: [ 'temperature' ], tool_choice_auto: true }, JSON.stringify( { temperature: 0.6, tool_choice: { type: 'function', function: { name: 'look' } }, model: 'm' } ) ) );
	check( 'a forced tool choice becomes auto (adaptBody)', adapted.tool_choice === 'auto' && ! ( 'temperature' in adapted ) && adapted.model === 'm' );

	// the key never goes anywhere else
	await b.ev( `fetch('/llm/models?base=' + encodeURIComponent('http://127.0.0.1:${ other.port }/v1')).then(r => r.status)` );
	await b.ev( `fetch('/llm/models?base=' + encodeURIComponent('http://127.0.0.1:${ cloud.port }/v1/../v2')).then(r => r.status)` );
	check( 'another server never sees the key', other.seen.length > 0 && other.seen.every( ( x ) => ! x.auth ), JSON.stringify( other.seen.map( ( x ) => x.auth ) ) );
	const nul = await fetch( `${ origin }/llm/models?base=${ encodeURIComponent( `http://127.0.0.1:${ cloud.port }/v1` ) }`, { headers: { Origin: 'null' } } );
	check( 'a sandboxed page (Origin: null) cannot use the key', nul.status === 403, String( nul.status ) );
	const rebind = await new Promise( ( r ) => http.get( { host: '127.0.0.1', port, path: `/llm/models?base=${ encodeURIComponent( `http://127.0.0.1:${ cloud.port }/v1` ) }`, headers: { Host: 'evil.example:' + port } }, ( x ) => { x.resume(); r( x.statusCode ); } ) );
	check( 'a page under another host name (DNS rebinding) cannot use the key', rebind === 403, String( rebind ) );
	const foreign = await fetch( `${ origin }/api/keys`, { method: 'POST', headers: { Origin: 'http://evil.example', 'Content-Type': 'application/json' }, body: JSON.stringify( { provider: 'fakecloud', remove: true } ) } );
	check( 'another site cannot change or remove a key', foreign.status === 403 && fs.readFileSync( process.env.THREEJS_PANEL_KEYS, 'utf8' ).includes( KEY ) );
	const ex = await ( await fetch( origin + '/api/export?name=keytest', { method: 'POST', body: '<!DOCTYPE html><title>t</title>' } ) ).json();
	const exr = await fetch( origin + ex.url );
	check( 'exported games are served sandboxed', /sandbox/.test( exr.headers.get( 'content-security-policy' ) || '' ) && ! /allow-same-origin/.test( exr.headers.get( 'content-security-policy' ) || '' ), exr.headers.get( 'content-security-policy' ) );
	const priv = await Promise.all( [ '/shared/agent-core/providers.local.json', '/shared/agent-core/model-profiles.local.json', '/test-prompts.local.json' ].map( ( u ) => fetch( origin + u ).then( ( r ) => r.status ) ) );
	const pub = await fetch( origin + '/shared/agent-core/prompts.json' ).then( ( r ) => r.status );
	check( 'machine-local files are not served, shared ones are', priv.every( ( s ) => s === 403 || s === 404 ) && pub === 200, `${ priv.join( ',' ) } / ${ pub }` );

	// a share card of the cloud run
	await b.ev( "document.querySelector('.share-btn')?.click(); 1" );
	await b.waitFor( "/Saved a build card|Not saved/.test(document.querySelector('.share-note')?.textContent || '')", 15000 );
	const dirs = fs.existsSync( process.env.THREEJS_PANEL_SHARES ) ? fs.readdirSync( process.env.THREEJS_PANEL_SHARES ) : [];
	const card = dirs[ 0 ] ? JSON.parse( fs.readFileSync( path.join( process.env.THREEJS_PANEL_SHARES, dirs[ 0 ], 'card.json' ), 'utf8' ) ) : {};
	check( 'a cloud run is marked cloud, with its provider and no hardware', card.model?.where === 'cloud' && card.model?.provider === 'Fake Cloud' && ! card.hardware, JSON.stringify( card.model ) );
	check( 'the card has no key', dirs[ 0 ] && ! fs.readFileSync( path.join( process.env.THREEJS_PANEL_SHARES, dirs[ 0 ], 'card.json' ), 'utf8' ).includes( KEY.slice( 0, 12 ) ) );
	check( 'the console never printed the key', ! b.consoleLines.join( '\n' ).includes( KEY.slice( 0, 12 ) ) );

	// remove it
	if ( await b.ev( "document.querySelector('.model-pop').hidden" ) ) await b.ev( "document.getElementById('modelChip').click()" );
	await b.ev( "[...document.querySelectorAll('.model-nav button')].find(x => x.textContent === 'Provider').click()" );
	await b.waitFor( "!!document.querySelector('.keybox[data-provider=fakecloud] .keybtn')", 8000 );
	await b.ev( "[...document.querySelectorAll('.keybox[data-provider=fakecloud] button')].find(x => x.textContent === 'Remove').click()" );
	check( 'Remove deletes the key', await b.waitFor( "!!document.querySelector('.keybox[data-provider=fakecloud] input[type=password]')", 8000 ) && ! fs.readFileSync( process.env.THREEJS_PANEL_KEYS, 'utf8' ).includes( KEY ),
		await b.ev( "document.querySelector('.keybox[data-provider=fakecloud]')?.textContent || 'no key box'" ) );
	check( 'the card leaves out settings the provider never got', ! ( 'temperature' in ( card.model?.settings || {} ) ), JSON.stringify( card.model?.settings ) );

} catch ( e ) { failure = String( e.stack || e ); console.error( failure ); } finally { await b.close(); server.close(); cloud.s.close(); other.s.close(); }

const ok = ! failure && checks.every( ( c ) => c.ok );
fs.writeFileSync( path.join( OUT, 'keys-report.json' ), JSON.stringify( { ok, checks, failure }, null, 1 ).split( KEY ).join( '<key>' ) );
console.log( JSON.stringify( { ok, out: OUT, passed: checks.filter( ( c ) => c.ok ).length, failed: checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.name ) } ) );
process.exit( ok ? 0 : 1 );
