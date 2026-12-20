// "Compare two runs" test, headless, no model: two Test prompts results and two build cards from gallery/builds
// side by side, with the numbers each recorded.
//   node harness/compare.mjs [--out <dir>]      exit 0 = every check passed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage, sleep } from './chrome.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const a = process.argv.slice( 2 );
const OUT = path.resolve( a.includes( '--out' ) ? a[ a.indexOf( '--out' ) + 1 ] : path.join( HERE, '..', 'out', new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-compare' ) );
fs.mkdirSync( OUT, { recursive: true } );
process.env.THREEJS_PANEL_DATA = path.join( OUT, 'data' );
process.env.THREEJS_PANEL_DETECT = '';
process.env.AGENT_GPU_LOCK = path.join( OUT, 'no.lock' );
const { createServer, listen } = await import( '../server.mjs' );
const server = createServer();
const port = await listen( server, 0 );
const origin = `http://127.0.0.1:${ port }`;
const GAL = path.join( HERE, '..', '..', 'gallery', 'builds' );
const jpg = ( d ) => 'data:image/jpeg;base64,' + fs.readFileSync( path.join( GAL, d, 'picture.jpg' ) ).toString( 'base64' );
const [ g3, gU ] = [ '2026-12-20-three-js-lighthouse-island-at-sunset', '2026-12-20-unity-lighthouse-island-at-sunset-urp' ];
for ( const r of [
	{ prompt_id: 'lighthouse', title: 'Lighthouse', model: 'model-a.gguf', rounds: 12, wall_s: 27, tool_calls: 22, tool_errors: 0, fixes: 0, guides_read: 1, finished: true, objects: 41, thumb: jpg( g3 ) },
	{ prompt_id: 'lighthouse', title: 'Lighthouse', model: 'model-b.gguf', rounds: 19, wall_s: 53, tool_calls: 30, tool_errors: 2, fixes: 2, guides_read: 3, finished: true, objects: 35, thumb: jpg( gU ) },
] ) await fetch( origin + '/api/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { source: 'test', ...r } ) } );

const checks = [];
const check = ( name, ok, detail = '' ) => { checks.push( { name, ok: !! ok, detail } ); console.log( ( ok ? 'PASS ' : 'FAIL ' ) + name + ( detail ? ' - ' + detail : '' ) ); };
const b = await openPage( `${ origin }/?base=${ encodeURIComponent( 'http://127.0.0.1:9/v1' ) }`, { width: 1400, height: 1000 } );
let failure = null;
const cell = ( row, side ) => `[...document.querySelectorAll('.pair-table tr')].find(r => r.firstChild.textContent === ${ JSON.stringify( row ) })?.children[${ side }]`;
try {

	await b.waitFor( "!!document.querySelector('.view-tabs')", 20000 );
	await b.ev( "[...document.querySelectorAll('.view-tabs button')].find(x => /Test prompts/.test(x.textContent)).click()" );
	await b.waitFor( "[...document.querySelectorAll('button')].some(x => /Compare two runs/.test(x.textContent))", 10000 );
	await b.ev( "[...document.querySelectorAll('button')].find(x => /Compare two runs/.test(x.textContent)).click()" );
	check( 'the view opens with two runs picked', await b.waitFor( "document.querySelectorAll('.pair-pick').length === 2", 8000 ) );
	const read = async ( row ) => [ await b.ev( cell( row, 1 ) + '?.textContent' ), await b.ev( cell( row, 2 ) + '?.textContent' ) ];
	const rounds = await read( 'Rounds' ), errs = await read( 'Errors' ), time = await read( 'Time' ), guides = await read( 'Guides read' ), fixed = await read( 'Fixed' );
	check( 'rounds side by side', rounds.sort().join() === '12,19', rounds.join( ' | ' ) );
	check( 'time, errors, fixes and guides read shown', time.includes( '27 s' ) && time.includes( '53 s' ) && errs.sort().join() === '0,2' && fixed.sort().join() === '0,2' && guides.sort().join() === '1,3', [ time, errs, fixed, guides ].map( ( x ) => x.join( '/' ) ).join( '  ' ) );
	check( 'the better time and error count are marked', await b.ev( `[${ cell( 'Time', 1 ) }, ${ cell( 'Time', 2 ) }].filter(c => c.classList.contains('better')).length === 1 && [${ cell( 'Errors', 1 ) }, ${ cell( 'Errors', 2 ) }].filter(c => c.classList.contains('better')).length === 1` ) );
	check( 'both final pictures show', await b.waitFor( "[...document.querySelectorAll('.pair-table td img')].filter(i => i.complete && i.naturalWidth > 0).length === 2", 8000 ) );
	await b.shot( path.join( OUT, 'compare_results.png' ) );

	// open two build cards from the gallery (as a person picks the folders' files)
	const doc = await b.send( 'DOM.getDocument', { depth: - 1 } );
	const { nodeId } = await b.send( 'DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#pairFiles' } );
	const files = [ g3, gU ].flatMap( ( d ) => [ 'card.json', 'picture.jpg' ].map( ( f ) => path.join( GAL, d, f ) ) );
	await b.send( 'DOM.setFileInputFiles', { nodeId, files } );
	check( 'build cards open into the two sides', await b.waitFor( `/card:/.test(document.querySelectorAll('.pair-pick')[0].selectedOptions[0].textContent) && /card:/.test(document.querySelectorAll('.pair-pick')[1].selectedOptions[0].textContent)`, 8000 ),
		await b.ev( "[...document.querySelectorAll('.pair-pick')].map(s => s.selectedOptions[0]?.textContent).join(' | ')" ) );
	const w = await read( 'Where' ), e2 = await read( 'Engine' ), r2 = await read( 'Rounds' );
	check( 'cards show where, engine and their recorded numbers', w.every( ( x ) => /local/.test( x ) ) && e2.some( ( x ) => /three\.js/.test( x ) ) && e2.some( ( x ) => /Unity/.test( x ) ) && r2.sort().join() === '12,37', [ w, e2, r2 ].map( ( x ) => x.join( '/' ) ).join( '  ' ) );
	await b.waitFor( "[...document.querySelectorAll('.pair-table td img')].filter(i => i.complete && i.naturalWidth > 0).length === 2", 8000 );
	await b.shot( path.join( OUT, 'compare_cards.png' ) );
	check( 'no page errors', ! b.consoleLines.some( ( l ) => /\[exception\]/.test( l ) ), b.consoleLines.filter( ( l ) => /exception/.test( l ) ).slice( 0, 2 ).join( ' | ' ) );

} catch ( e ) { failure = String( e.stack || e ); console.error( failure ); } finally { await b.close(); server.close(); }

const ok = ! failure && checks.every( ( c ) => c.ok );
console.log( JSON.stringify( { ok, out: OUT, passed: checks.filter( ( c ) => c.ok ).length, failed: checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.name ) } ) );
process.exit( ok ? 0 : 1 );
