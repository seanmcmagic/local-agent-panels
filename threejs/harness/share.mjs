// "Share this build" test, headless, no model: the scripted demo model builds a table, then the Share button
// writes a card folder. Leak bait is planted first (a fake API key, a home-folder path and the user name in the
// settings, the prompt and the page) and must not appear in card.json or run-log.json.
//   node harness/share.mjs [--out <dir>]      exit 0 = every check passed
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage, sleep } from './chrome.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const a = process.argv.slice( 2 );
const OUT = path.resolve( a.includes( '--out' ) ? a[ a.indexOf( '--out' ) + 1 ] : path.join( HERE, '..', 'out', new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-share' ) );
fs.mkdirSync( OUT, { recursive: true } );
process.env.THREEJS_PANEL_SHARES = path.join( OUT, 'shares' );
process.env.THREEJS_PANEL_DETECT = '';
process.env.AGENT_GPU_LOCK = path.join( OUT, 'no.lock' );
const { createServer, listen } = await import( '../server.mjs' );

const user = os.userInfo().username, home = os.homedir();
const FAKE_KEY = 'sk-ant-api03-FAKEFAKEFAKE0123456789abcdefXYZ';
const checks = [];
const check = ( name, ok, detail = '' ) => { checks.push( { name, ok: !! ok, detail } ); console.log( ( ok ? 'PASS ' : 'FAIL ' ) + name + ( detail ? ' - ' + detail : '' ) ); };
const server = createServer();
const port = await listen( server, 0 );
const origin = `http://127.0.0.1:${ port }`;
const b = await openPage( `${ origin }/?base=${ encodeURIComponent( origin + '/demo/v1' ) }` );
let failure = null;
try {

	check( 'panel connects to the scripted model', await b.waitFor( "document.getElementById('statusText').textContent === 'connected'", 20000 ) );
	await b.ev( `(() => { const s = window.panel.settings; s.label = ${ JSON.stringify( home + '\\private\\label' ) }; s.apiKey = ${ JSON.stringify( FAKE_KEY ) }; s.note = 'Bearer ' + ${ JSON.stringify( FAKE_KEY ) }; })()` );
	const prompt = `Build a wooden table with four legs and a red mug on top. Save notes to ${ home }\\notes.txt for ${ user }. key=${ FAKE_KEY }`;
	await b.ev( `window.panel.run(${ JSON.stringify( prompt ) }).then(() => 1)` );
	check( 'the run finished', await b.waitFor( '!window.panel.agent.busy', 60000 ) );
	check( 'Share this build shows after the run', await b.waitFor( "!!document.querySelector('.share-btn')", 8000 ) );
	await b.shot( path.join( OUT, 'share_button.png' ) );
	await b.ev( "document.querySelector('.share-btn').click()" );
	check( 'a card was saved (no run log)', await b.waitFor( "/Saved a build card/.test(document.querySelector('.share-note')?.textContent || '')", 15000 ), await b.ev( "document.querySelector('.share-note')?.textContent" ) );
	await b.ev( "document.getElementById('shareLog').click(); document.querySelector('.share-btn').click()" );
	check( 'a card with the run log was saved', await b.waitFor( "/run-log\\.json/.test(document.querySelector('.share-note')?.textContent || '')", 15000 ) );
	await b.ev( "document.querySelector('.share-note').scrollIntoView({block:'center'})" );
	await sleep( 300 );
	await b.shot( path.join( OUT, 'share_saved.png' ) );

	const dirs = fs.readdirSync( process.env.THREEJS_PANEL_SHARES ).map( ( d ) => path.join( process.env.THREEJS_PANEL_SHARES, d ) );
	check( 'two card folders', dirs.length === 2, dirs.map( ( d ) => path.basename( d ) ).join( ', ' ) );
	const withLog = dirs.find( ( d ) => fs.existsSync( path.join( d, 'run-log.json' ) ) );
	const card = JSON.parse( fs.readFileSync( path.join( withLog || dirs[ 0 ], 'card.json' ), 'utf8' ) );
	check( 'card has the format id', card.format === 'local-agent-panels/build-card@1' );
	check( 'card has the numbers', card.numbers?.rounds > 0 && card.numbers?.tool_calls > 0 && card.numbers?.seconds >= 0 && 'errors' in card.numbers, JSON.stringify( card.numbers ) );
	check( 'card has engine, panel and model', card.engine?.name === 'three.js' && /^r\d+/.test( card.engine.version ) && card.panel?.version && card.model?.name, `${ card.engine?.version } / ${ card.panel?.version } / ${ card.model?.name }` );
	check( 'a local run carries hardware', card.model.where === 'local' && card.hardware?.ram_gb > 0, JSON.stringify( card.hardware ) );
	check( 'only allow-listed fields', Object.keys( card ).every( ( k ) => [ 'format', 'title', 'prompt', 'date', 'engine', 'panel', 'model', 'numbers', 'hardware', 'credits', 'files', 'approved' ].includes( k ) ) && ! ( 'label' in card.model ) );
	check( 'not approved until a maintainer approves it', card.approved === false );
	const pic = fs.readFileSync( path.join( withLog, 'picture.jpg' ) );
	check( 'picture is a JPEG', pic[ 0 ] === 0xff && pic[ 1 ] === 0xd8 && pic.length > 5000, pic.length + ' bytes' );
	for ( const f of [ 'card.json', 'run-log.json' ] ) {

		const t = fs.readFileSync( path.join( withLog, f ), 'utf8' );
		const hits = [ [ 'fake key', FAKE_KEY ], [ 'key tail', 'FAKEFAKE' ], [ 'user name', user ], [ 'home folder', home ], [ 'home folder (JSON)', JSON.stringify( home ).slice( 1, -1 ) ] ].filter( ( [ , w ] ) => t.toLowerCase().includes( w.toLowerCase() ) ).map( ( [ n ] ) => n );
		check( `${ f } has no key, path or user name`, ! hits.length, hits.join( ', ' ) || `${ t.length } chars clean` );

	}

	check( 'prompt kept, private parts replaced', /wooden table/.test( card.prompt ) && /<path>/.test( card.prompt ) && /<key>/.test( card.prompt ), card.prompt.slice( 0, 160 ) );
	const r = await fetch( origin + '/api/share', { method: 'POST', body: JSON.stringify( { title: 'x', picture: 'data:image/png;base64,AAAA' } ) } );
	check( 'refuses a picture that is not a JPEG', r.status === 400 );
	check( 'no page errors', ! b.consoleLines.some( ( l ) => /\[exception\]|\[error\]/.test( l ) ), b.consoleLines.filter( ( l ) => /exception|error/.test( l ) ).slice( 0, 3 ).join( ' | ' ) );

} catch ( e ) { failure = String( e.stack || e ); console.error( failure ); } finally { await b.close(); server.close(); }

const ok = ! failure && checks.every( ( c ) => c.ok );
fs.writeFileSync( path.join( OUT, 'share-report.json' ), JSON.stringify( { ok, checks, failure }, null, 1 ) );
console.log( JSON.stringify( { ok, out: OUT, passed: checks.filter( ( c ) => c.ok ).length, failed: checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.name ) } ) );
process.exit( ok ? 0 : 1 );
