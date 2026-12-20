// Critique test, headless, no real model: fake reviewer servers stand in for the local model and for a cloud one.
// Checks the reviewer really gets the pictures, prompt and steps; the reply's three parts show; the critique is saved
// with the run; a guide idea becomes a proposed lesson; a rerun with a lesson is stamped; "Mark proven" needs the
// right before/after pair; a cloud reviewer is offered only with a saved key, and the key never reaches the page.
//   node harness/critique.mjs [--out <dir>] [--record]   exit 0 = every check passed
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openPage, sleep } from './chrome.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const a = process.argv.slice( 2 );
const OUT = path.resolve( a.includes( '--out' ) ? a[ a.indexOf( '--out' ) + 1 ] : path.join( HERE, '..', 'out', new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-critique' ) );
const RECORD = a.includes( '--record' );
fs.mkdirSync( OUT, { recursive: true } );
const KEY = 'sk-test-critique-0000000000000000wxyz';

const SHAPED = `What worked
- The striped red and white tower stands out against the orange sky.
- 12 rounds with no failed tool calls.

Try next
- Move the camera lower and closer so the island fills more of the frame.

Guide idea
- Before the last look, pick a camera about twice the subject's height away and slightly above it.`;

// A fake OpenAI-compatible server. As a reviewer it answers SHAPED only when the request really carries a picture and
// the prompt; as a builder (a request with tools) it answers with a short final reply and no tool calls.
function fakeServer( name, { needKey = false, model } = {} ) {

	const seen = [];
	const srv = http.createServer( ( req, res ) => {

		let body = '';
		if ( process.env.CRIT_DEBUG ) console.log( `[${ name }]`, req.method, req.url, req.headers.authorization || '' );
		req.on( 'data', ( c ) => body += c );
		req.on( 'end', () => {

			const j = ( code, o ) => { res.writeHead( code, { 'Content-Type': 'application/json' } ); res.end( JSON.stringify( o ) ); };
			if ( needKey && req.headers.authorization !== 'Bearer ' + KEY ) return j( 401, { error: { message: 'no key' } } );
			if ( req.url.endsWith( '/models' ) ) return j( 200, { data: [ { id: model } ] } );
			const b = JSON.parse( body || '{}' );
			if ( ! b.messages ) return j( 200, {} );   // the page's other probes
			seen.push( { body: b, auth: req.headers.authorization || null } );
			if ( b.tools ) return j( 200, { model, choices: [ { message: { role: 'assistant', content: 'Built it (fake builder).' }, finish_reason: 'stop' } ], usage: { prompt_tokens: 10, completion_tokens: 5 } } );
			const user = b.messages?.find( ( m ) => m.role === 'user' );
			const parts = Array.isArray( user?.content ) ? user.content : [];
			const text = parts.filter( ( p ) => p.type === 'text' ).map( ( p ) => p.text ).join( '\n' );
			const pics = parts.filter( ( p ) => p.type === 'image_url' && /^data:image\/jpeg;base64,/.test( p.image_url?.url || '' ) );
			const content = seen.filter( ( s ) => ! s.body.tools ).length === 3 ? 'Nice island!' : pics.length && /lighthouse/i.test( text ) ? SHAPED : 'I was not sent a picture or the prompt.';
			j( 200, { model, choices: [ { message: { role: 'assistant', content }, finish_reason: 'stop' } ] } );

		} );

	} );
	return new Promise( ( r ) => srv.listen( 0, '127.0.0.1', () => r( { srv, port: srv.address().port, seen, name } ) ) );

}

const local = await fakeServer( 'local', { model: 'reviewer-local-test' } );
const cloud = await fakeServer( 'fakecloud', { needKey: true, model: 'fakecloud-model-1' } );
process.env.THREEJS_PANEL_DATA = path.join( OUT, 'data' );
process.env.THREEJS_PANEL_KEYS = path.join( OUT, 'cloud-keys.json' );
process.env.THREEJS_PANEL_SHARES = path.join( OUT, 'shares' );
process.env.THREEJS_PANEL_DETECT = '';
process.env.AGENT_GPU_LOCK = path.join( OUT, 'no.lock' );
process.env.THREEJS_PANEL_CLOUD_TEST = JSON.stringify( [ { id: 'fakecloud', name: 'Fake Cloud', base: `http://127.0.0.1:${ cloud.port }/v1`, cloud: true, tested: false,
	models: [ 'fakecloud-model-1' ], key_hint: 'A fake key', omit: [ 'temperature', 'top_p', 'n', 'chat_template_kwargs' ], tool_choice_auto: true } ] );
const { createServer, listen } = await import( '../server.mjs' );
const server = createServer();
const port = await listen( server, 0 );
const origin = `http://127.0.0.1:${ port }`;
const post = ( p, body, o = origin ) => fetch( origin + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: o }, body: JSON.stringify( body ) } );

const GAL = path.join( HERE, '..', '..', 'gallery', 'builds' );
const jpg = ( d ) => 'data:image/jpeg;base64,' + fs.readFileSync( path.join( GAL, d, 'picture.jpg' ) ).toString( 'base64' );
const steps = [ { name: 'skill', bad: false }, { name: 'add_object', bad: false }, { name: 'look', bad: false } ];
const before = await ( await post( '/api/results', { source: 'test', prompt_id: 'lighthouse', title: 'Lighthouse at sunset', model: 'builder-a.gguf', rounds: 12, wall_s: 27, tool_calls: 22, tool_errors: 0, finished: true, objects: 41, steps, thumb: jpg( '2026-12-20-three-js-lighthouse-island-at-sunset' ) } ) ).json();
const after = await ( await post( '/api/results', { source: 'test', prompt_id: 'lighthouse', title: 'Lighthouse at sunset', model: 'builder-a.gguf', rounds: 14, wall_s: 31, tool_calls: 24, tool_errors: 0, finished: true, objects: 44, steps,
	lesson_id: 'seed-hero-shot', lesson_text: 'Before your last look, choose the camera yourself.', thumb: jpg( '2026-12-20-unity-lighthouse-island-at-sunset-urp' ) } ) ).json();

const checks = [];
const check = ( name, ok, detail = '' ) => { checks.push( { name, ok: !! ok, detail } ); console.log( ( ok ? 'PASS ' : 'FAIL ' ) + name + ( detail ? ' - ' + detail : '' ) ); };
const b = await openPage( `${ origin }/?base=${ encodeURIComponent( `http://127.0.0.1:${ local.port }/v1` ) }`, { width: 1400, height: 1000 } );
const frames = path.join( OUT, 'frames' ); let fi = 0;
const stopRec = RECORD ? await b.record( frames ) : null;   // real time: a frame on every repaint
const pause = ( ms ) => sleep( RECORD ? ms : 50 );
let failure = null;
const openPair = async () => {

	await b.ev( "[...document.querySelectorAll('.view-tabs button')].find(x => /Test prompts/.test(x.textContent)).click()" );
	await b.waitFor( "[...document.querySelectorAll('button')].some(x => /Compare two runs/.test(x.textContent))", 10000 );
	await b.ev( "[...document.querySelectorAll('button')].find(x => /Compare two runs/.test(x.textContent)).click()" );
	await b.waitFor( "document.querySelectorAll('.crit-panel .crit-go').length === 2", 10000 );

};
try {

	await b.waitFor( "!!document.querySelector('.view-tabs')", 20000 );
	await b.waitFor( "window.panel?.agent?.server?.model === 'reviewer-local-test' || !!document.querySelector('.chip .dot.on, .status.on')", 8000 );
	await openPair();
	check( 'Compare two runs has a Critique row under both runs', await b.ev( "document.querySelectorAll('.crit-panel').length === 2" ) );
	const opts = await b.ev( "[...document.querySelector('.crit-reviewer').options].map(o => o.textContent)" );
	check( 'the reviewer is the local model by default, and no cloud model without a key', opts.length === 1 && /this PC/.test( opts[ 0 ] ), opts.join( ' | ' ) );
	await b.ev( "document.querySelector('.pair-table').scrollIntoView({block:'start'})" ); await pause( 1200 );

	// critique the left run with the local reviewer
	await b.ev( "document.querySelectorAll('.crit-go')[0].scrollIntoView({block:'center'})" ); await pause( 800 );
	await b.ev( "document.querySelectorAll('.crit-go')[0].click()" );
	check( 'the critique shows its three parts', await b.waitFor( "document.querySelectorAll('.crit-panel')[0].querySelectorAll('.crit-sec').length === 3", 15000 ) );
	const req = local.seen.find( ( s ) => ! s.body.tools )?.body;
	const parts = req?.messages?.[ 1 ]?.content || [];
	const txt = parts.filter( ( p ) => p.type === 'text' ).map( ( p ) => p.text ).join( '' );
	check( 'the reviewer got the picture (a small JPEG), the prompt, the numbers and the steps', parts.some( ( p ) => p.type === 'image_url' ) && /lighthouse/i.test( txt ) && /(12|14) rounds/.test( txt ) && /1\. skill/.test( txt ), txt.slice( 0, 160 ).replace( /\n/g, ' / ' ) );
	check( 'the system prompt asks for the fixed shape and no scores', /What worked/.test( req?.messages?.[ 0 ]?.content ) && /No scores/.test( req?.messages?.[ 0 ]?.content ) );
	check( 'local reviewer: thinking off, no key sent', req?.chat_template_kwargs?.enable_thinking === false && ! local.seen[ 0 ]?.auth );
	const shown = await b.ev( "document.querySelectorAll('.crit-panel')[0].textContent" );
	check( 'What worked / Try next / Guide idea read as the reviewer wrote them', /striped red and white tower/.test( shown ) && /camera lower and closer/.test( shown ) && /twice the subject's height/.test( shown ) && /reviewer-local-test/.test( shown ) );
	await pause( 2500 );
	await b.shot( path.join( OUT, 'critique.png' ) );
	const saved = await ( await fetch( origin + '/api/critiques' ) ).json();
	check( 'the critique is saved with the run', saved.critiques?.some( ( c ) => c.key === 'r:' + before.rid || c.key === 'r:' + after.rid ), saved.critiques?.map( ( c ) => c.key ).join() );

	// guide idea -> proposed lesson
	await b.ev( "document.querySelector('.crit-add').click()" );
	await sleep( 500 );
	const L = ( await ( await fetch( origin + '/api/lessons' ) ).json() ).lessons;
	const added = L.find( ( l ) => /twice the subject's height/.test( l.text ) );
	check( 'Add to proposed lessons makes a proposed lesson that names its reviewer', added?.status === 'proposed' && /reviewer-local-test/.test( added.source ), JSON.stringify( added ) );
	check( 'the seed lessons are there for three.js (Blender\'s inner box is not)', [ 'seed-hero-shot', 'seed-sunset-sky', 'seed-look-vs-numbers' ].every( ( id ) => L.some( ( l ) => l.id === id ) ) && ! L.some( ( l ) => l.id === 'seed-inner-box' ) );

	// a reply without the shape is shown as it came
	await b.ev( "document.querySelectorAll('.crit-go')[1].click()" );
	await b.waitFor( "!!document.querySelectorAll('.crit-panel')[1].querySelector('.crit')", 15000 );
	await sleep( 300 );
	await b.ev( "[...document.querySelectorAll('.crit-go')].at(-1).click()" );   // the third reviewer call answers 'Nice island!'
	check( 'a reply without the three headings is shown as it came, marked', await b.waitFor( "/as it came/.test(document.querySelectorAll('.crit-panel')[1].textContent) && /Nice island/.test(document.querySelectorAll('.crit-panel')[1].textContent)", 15000 ) );

	// before/after with one lesson -> Mark proven
	const wrong = await post( '/api/lessons', { action: 'prove', id: 'seed-hero-shot', before: after.rid, after: after.rid } );
	check( 'a lesson cannot be proven without a run that did not use it', wrong.status === 400 );
	const foreign = await post( '/api/lessons', { action: 'add', text: 'x' }, 'http://evil.example' );
	check( 'another site cannot add lessons', foreign.status === 403 );
	await b.ev( "document.querySelector('.crit-prove')?.scrollIntoView({block:'center'})" ); await pause( 1500 );
	check( 'the same prompt without and with a lesson offers Mark proven', await b.waitFor( "/Mark proven/.test(document.querySelector('.crit-prove')?.textContent || '')", 8000 ) );
	{ const side = await b.ev( "(() => { const r = [...document.querySelectorAll('.pair-table tr')].find(x => /Lesson used/.test(x.textContent)); const c = r ? [...r.children].slice(1).map(x => x.textContent.trim()) : []; return c[0] && c[0] !== '–' ? 'left' : 'right'; })()" );
	  check( 'the note names the side that used the lesson', await b.ev( `document.querySelector('.crit-prove').textContent.includes('only the ${ side } one used')` ), side ); }
	await b.ev( "[...document.querySelectorAll('.crit-prove button')].find(x => /Mark proven/.test(x.textContent)).click()" );
	await sleep( 500 );
	const hero = ( await ( await fetch( origin + '/api/lessons' ) ).json() ).lessons.find( ( l ) => l.id === 'seed-hero-shot' );
	check( 'the lesson is proven with the two runs named', hero?.status === 'proven' && hero.proven?.before === before.rid && hero.proven?.after === after.rid, JSON.stringify( hero?.proven ) );
	await pause( 1500 );
	await b.shot( path.join( OUT, 'prove.png' ) );

	// Proposed lessons page + rerun with a lesson (the fake builder answers at once)
	await b.ev( "[...document.querySelectorAll('.tp-rail button')].find(x => /Proposed lessons/.test(x.textContent)).click()" );
	check( 'the Proposed lessons page lists them with their state', await b.waitFor( "document.querySelectorAll('.lesson').length >= 4 && !!document.querySelector('.lesson.proven')", 8000 ) );
	await pause( 2000 );
	await b.shot( path.join( OUT, 'lessons.png' ) );
	await b.ev( "const c = document.querySelector('.lesson[data-id=seed-sunset-sky]'); c.querySelector('select').value = 'lighthouse'; c.querySelector('button').click()" );
	await sleep( 1500 ); await b.waitFor( "!window.panel.agent.busy", 60000 ); await sleep( 1000 );
	const rows = ( await ( await fetch( origin + '/api/results' ) ).json() ).results;
	const rerun = rows.find( ( r ) => r.lesson_id === 'seed-sunset-sky' );
	const asked = local.seen.find( ( s ) => s.body.tools )?.body.messages?.filter( ( m ) => m.role === 'user' ).map( ( m ) => typeof m.content === 'string' ? m.content : '' ).join( ' ' ) || '';
	check( 'Rerun with this lesson adds it to that run only and stamps the result', rerun?.prompt_id === 'lighthouse' && /Lesson to apply in this build: For a sunset/.test( asked ), `${ rerun?.lesson_id } / ${ asked.slice( - 120 ) }` );

	// a build card opened from disk: critique it, then save a copy of the card with the critique on it
	{
		await b.ev( "document.querySelectorAll('.view-tabs button')[0].click()" );
		await openPair();
		const doc = await b.send( 'DOM.getDocument', { depth: - 1 } );
		const { nodeId } = await b.send( 'DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#pairFiles' } );
		const g = path.join( GAL, '2026-12-20-three-js-lighthouse-island-at-sunset' );
		await b.send( 'DOM.setFileInputFiles', { nodeId, files: [ path.join( g, 'card.json' ), path.join( g, 'picture.jpg' ) ] } );
		await b.waitFor( "/card:/.test(document.querySelectorAll('.pair-pick')[0].selectedOptions[0].textContent) && document.querySelectorAll('.crit-go').length === 2", 10000 );
		await b.ev( "document.querySelectorAll('.crit-go')[0].click()" );
		await b.waitFor( "!!document.querySelectorAll('.crit-panel')[0].querySelector('.crit-card')", 15000 );
		await b.ev( "document.querySelector('.crit-card').click()" );
		await b.waitFor( "/Saved as|Not saved/.test(document.querySelectorAll('.crit-panel')[0].textContent)", 10000 );
		const dirs = fs.existsSync( path.join( OUT, 'shares' ) ) ? fs.readdirSync( path.join( OUT, 'shares' ) ) : [];
		const kc = dirs[ 0 ] && JSON.parse( fs.readFileSync( path.join( OUT, 'shares', dirs[ 0 ], 'card.json' ), 'utf8' ) );
		check( 'a copy of the card carries the critique, still unapproved', kc?.critique?.worked?.length === 2 && kc.critique.reviewer?.model === 'reviewer-local-test' && kc.approved === false && kc.numbers?.rounds === 12,
			JSON.stringify( kc?.critique || null ).slice( 0, 160 ) );
		await b.ev( "document.querySelectorAll('.view-tabs button')[0].click()" );
		await openPair();
		await b.send( 'DOM.setFileInputFiles', { nodeId: ( await b.send( 'DOM.querySelector', { nodeId: ( await b.send( 'DOM.getDocument', { depth: - 1 } ) ).root.nodeId, selector: '#pairFiles' } ) ).nodeId, files: [ path.join( g, 'card.json' ), path.join( g, 'picture.jpg' ) ] } );
		check( 'the card\'s critique shows again when the card is opened again', await b.waitFor( "/card:/.test(document.querySelectorAll('.pair-pick')[0].selectedOptions[0].textContent) && !!document.querySelectorAll('.crit-panel')[0].querySelector('.crit-sec')", 10000 ) );
	}

	// a cloud reviewer appears only once its key is saved, and gets the key from the server, never the page
	await post( '/api/keys', { provider: 'fakecloud', key: KEY } );
	await b.ev( "document.querySelectorAll('.view-tabs button')[0].click()" );
	await openPair();
	const opts2 = await b.ev( "[...document.querySelector('.crit-reviewer').options].map(o => o.textContent)" );
	check( 'with a saved key the cloud model is offered too', opts2.some( ( o ) => /fakecloud-model-1/.test( o ) ), opts2.join( ' | ' ) );
	await b.ev( "const s = document.querySelectorAll('.crit-reviewer')[0]; s.value = [...s.options].find(o => /fakecloud/.test(o.textContent)).value; document.querySelectorAll('.crit-go')[0].click()" );
	await b.waitFor( "/fakecloud-model-1 \\(cloud\\)/.test(document.querySelectorAll('.crit-panel')[0].querySelector('.crit-by')?.textContent || '') || /The critique failed/.test(document.querySelectorAll('.crit-panel')[0].textContent)", 60000 );
	const creq = cloud.seen.find( ( s ) => ! s.body.tools );
	check( 'the cloud reviewer got the key from the server, without the local-only fields', creq?.auth === 'Bearer ' + KEY && creq.body.temperature === undefined && creq.body.chat_template_kwargs === undefined,
		await b.ev( "document.querySelectorAll('.crit-panel')[0].textContent.slice(-300)" ) );
	const page = await b.ev( "document.documentElement.outerHTML + JSON.stringify(localStorage)" );
	const store = fs.readFileSync( path.join( OUT, 'data', 'critiques.jsonl' ), 'utf8' );
	check( 'the key is not on the page or in the saved critiques', ! page.includes( KEY ) && ! store.includes( KEY ) );
	check( 'no page errors', ! b.consoleLines.some( ( l ) => /\[exception\]/.test( l ) ), b.consoleLines.filter( ( l ) => /exception/.test( l ) ).slice( 0, 2 ).join( ' | ' ) );

} catch ( e ) { failure = String( e.stack || e ); console.error( failure ); } finally {

	if ( stopRec ) fi = await stopRec();
	fs.writeFileSync( path.join( OUT, 'seen.json' ), JSON.stringify( { local: local.seen.map( ( x ) => ( { auth: x.auth, keys: Object.keys( x.body ), sys: String( x.body.messages?.[ 0 ]?.content ).slice( 0, 60 ) } ) ), cloud: cloud.seen.map( ( x ) => ( { auth: x.auth, keys: Object.keys( x.body ) } ) ) }, null, 1 ) );
	await b.close(); server.close(); local.srv.close(); cloud.srv.close();

}
if ( RECORD && fi ) {

	spawnSync( 'ffmpeg', [ '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join( frames, 'list.txt' ), '-vf', 'scale=1400:-2,format=yuv420p', '-r', '30', '-c:v', 'libx264', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', path.join( OUT, 'critique.mp4' ) ], { stdio: 'inherit' } );

}
const ok = ! failure && checks.every( ( c ) => c.ok );
console.log( JSON.stringify( { ok, out: OUT, passed: checks.filter( ( c ) => c.ok ).length, failed: checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.name ) } ) );
process.exit( ok ? 0 : 1 );
