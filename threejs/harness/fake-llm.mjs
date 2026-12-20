#!/usr/bin/env node
// A scripted OpenAI-compatible server for testing the panel loop without a GPU.
//   node harness/fake-llm.mjs [--port 8899]
// Answers /v1/models and /v1/chat/completions: each completion returns the next scripted
// tool call, then a final text reply. It also checks that tool results come back.

import http from 'node:http';

const SCRIPT = [
	[ 'get_scene', {} ],
	[ 'progress', { text: '# Goal: test scene\n- [x] read scene\n- [ ] floor and crate\n- [ ] game script\n- [ ] export' } ],
	[ 'add_object', { type: 'plane', name: 'floor', size: [ 8, 8 ], color: '#555555' } ],
	[ 'add_object', { type: 'box', name: 'crate', size: [ 1, 1, 1 ], on_ground: true, color: '#a0522d' } ],
	[ 'add_object', { type: 'sphere', name: 'ball', size: [ 0.3 ], position: [ 0, 1.3, 0 ], color: 'red' } ],
	[ 'modify_object', { name: 'nope', position: [ 0, 0, 0 ] } ], // must fail with a list of names
	[ 'run_js', { code: "const m = new THREE.Mesh(new THREE.TorusKnotGeometry(0.3,0.1), new THREE.MeshStandardMaterial({color:'#3985ee'})); m.name='knot'; m.position.set(1.5,0.5,0); scene.add(m); return 'knot added'" } ],
	[ 'add_object', { type: 'directional_light', name: 'sun', position: [ -4, 6, 3 ] } ],
	[ 'inspect_object', { name: 'crate' } ],
	[ 'inspect_object', { find: 'kno' } ],
	[ 'skill', { name: 'recipes' } ],
	[ 'add_object', { type: 'model' } ], // lists the models folder
	[ 'run_js', { code: "onFrame((t) => { byName('knot').rotation.y = t; }); onFrame(() => { throw new Error('boom'); }); return 'animating'" } ],
	[ 'read_console', {} ],
	[ 'run_js', { script: 'player', code: "const ball = byName('ball'); const v = new THREE.Vector3(); onFrame((t, dt) => { if (!game.playing) return; v.set((game.key('d')?1:0)-(game.key('a')?1:0), 0, (game.key('s')?1:0)-(game.key('w')?1:0)); ball.position.addScaledVector(v, dt * 3); }); game.onPlay(() => print('play started'));" } ],
	[ 'game', { action: 'play' } ],
	[ 'game', { action: 'press', keys: [ 'w' ], seconds: 1 } ],
	[ 'inspect_object', { name: 'ball' } ],
	[ 'game', { action: 'stop' } ],
	[ 'progress', { text: '# Goal: test scene\n- [x] read scene\n- [x] floor and crate\n- [x] game script\n- [ ] export' } ],
	[ 'game', { action: 'export', title: 'Fake Test Game' } ],
	[ 'look', {} ],
];

// The step counter lives here (not in the messages), so a compacted history does not restart the script.
let step = 0;
const i = process.argv.indexOf( '--port' );
const port = i > 0 ? + process.argv[ i + 1 ] : 8899;
http.createServer( ( req, res ) => {

	let body = '';
	req.on( 'data', ( c ) => body += c );
	req.on( 'end', () => {

		res.setHeader( 'Content-Type', 'application/json' );
		if ( req.url.startsWith( '/v1/models' ) ) step = 0;
		if ( req.url.startsWith( '/v1/models' ) ) return res.end( JSON.stringify( { data: [ { id: 'fake-scripted', meta: { n_ctx: 8192 } } ] } ) );
		if ( req.url.startsWith( '/props' ) ) return res.end( JSON.stringify( { modalities: { vision: false } } ) );
		const msgs = JSON.parse( body || '{}' ).messages || [];
		const last = msgs.at( -1 );
		if ( last?.role === 'user' && typeof last.content === 'string' && last.content.startsWith( 'Do not use tools. Suggest' ) )
			return res.end( JSON.stringify( { choices: [ { message: { role: 'assistant', content: '["Add a second crate stack", "Make the ball bounce higher", "Paint the floor like grass"]' }, finish_reason: 'stop' } ], usage: { prompt_tokens: 900, completion_tokens: 24 } } ) );
		if ( last?.role === 'user' && typeof last.content === 'string' && last.content.startsWith( 'Do not use tools. Rewrite your progress note' ) )
			return res.end( JSON.stringify( { choices: [ { message: { role: 'assistant', content: '# Goal: test scene\n- [x] read scene\n- [x] floor and crate\n- [ ] game script\n- [ ] export' }, finish_reason: 'stop' } ], usage: { prompt_tokens: 900, completion_tokens: 30 } } ) );
		// --stall: write a 3-stage note once, then keep making different working calls without ticking a stage
		if ( process.argv.includes( '--stall' ) ) {

			const n = step ++;
			const call = n === 0
				? { name: 'progress', arguments: JSON.stringify( { text: '# Goal: sky\n- [x] ground\n- [ ] sky\n- [ ] lights' } ) }
				: n % 5 === 0
					? { name: 'progress', arguments: JSON.stringify( { text: '# Goal: sky\n- [x] ground\n- [ ] sky (try ' + n + ')\n- [ ] lights' } ) }
					: { name: 'run_js', arguments: JSON.stringify( { code: 'print(' + n + ')' } ) };
			return res.end( JSON.stringify( { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + n, type: 'function', function: call } ] }, finish_reason: 'tool_calls' } ], usage: { prompt_tokens: 800, completion_tokens: 20 } } ) );

		}
		// --loop: keep sending the same failing call, like a stuck model
		if ( process.argv.includes( '--loop' ) ) { step ++; return res.end( JSON.stringify( { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + step, type: 'function', function: { name: 'run_js', arguments: JSON.stringify( { code: 'game.noSuchThing("player")' } ) } } ] }, finish_reason: 'tool_calls' } ], usage: { prompt_tokens: 800, completion_tokens: 20 } } ) ); }
		const done = step ++;
		// --cutoff N: answer step N the way llama.cpp does when a reply was cut off mid tool call
		const ci = process.argv.indexOf( '--cutoff' );
		if ( ci > 0 && done === + process.argv[ ci + 1 ] ) { res.statusCode = 500; return res.end( JSON.stringify( { error: { code: 500, message: 'Failed to parse tool call arguments as JSON: [json.exception.parse_error.101] syntax error while parsing value - invalid string: missing closing quote' } } ) ); }
		const compacted = msgs.some( ( m ) => typeof m.content === 'string' && m.content.includes( 'was compacted' ) );
		const msg = done < SCRIPT.length
			? { role: 'assistant', content: '', tool_calls: [ { id: 'c' + done, type: 'function', function: { name: SCRIPT[ done ][ 0 ], arguments: JSON.stringify( SCRIPT[ done ][ 1 ] ) } } ] }
			: { role: 'assistant', content: `Done (scripted). ${ done } steps${ compacted ? ', after a compaction' : '' }.` };
		// Token use from the real request size (~4 characters a token), so compaction really shrinks it.
		res.end( JSON.stringify( { choices: [ { message: msg, finish_reason: msg.tool_calls ? 'tool_calls' : 'stop' } ], usage: { prompt_tokens: Math.round( body.length / 4 ), completion_tokens: 40 } } ) );

	} );

} ).listen( port, '127.0.0.1', () => console.log( 'fake LLM on http://127.0.0.1:' + port + '/v1' ) );
