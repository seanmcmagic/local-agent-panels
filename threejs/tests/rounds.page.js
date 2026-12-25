// Context size from the server and "rounds without progress", run in the empty panel with a scripted fake model.
//   node harness/run.mjs --eval "(await import('/tests/rounds.page.js')).testRoundsAndContext()"
import { contextBudget } from '/shared/agent-core/compact.mjs';
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );

/** Look after look with nothing built in between: from the third on the model is told to stop looking. */
export async function testLookLoop() {

	const agent = window.panel.agent, realApi = agent.api.bind( agent ), server = agent.server;
	agent.server = { ...( agent.server || {} ), online: true, vision: false };
	const script = [ [ 'progress', { text: '# Goal: a box\n- [ ] box' } ], [ 'add_object', { type: 'box', name: 'Box', size: [ 1, 1, 1 ], position: [ 0, 0.5, 0 ] } ], [ 'look', {} ], [ 'look', {} ], [ 'look', {} ], [ 'look', {} ], [ 'add_object', { type: 'box', name: 'Box2', size: [ 1, 1, 1 ], position: [ 2, 0.5, 0 ] } ], [ 'look', {} ] ];
	let n = 0;
	agent.api = async () => { const step = script[ n ++ ]; return step ? { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + n, type: 'function', function: { name: step[ 0 ], arguments: JSON.stringify( step[ 1 ] ) } } ] } } ], usage: {} } : { choices: [ { message: { role: 'assistant', content: 'Done.' } } ], usage: {} }; };
	let run;
	try { document.getElementById( 'newChat' ).click(); await new Promise( ( r ) => setTimeout( r, 50 ) ); run = await agent.run( 'a box' ); } finally { agent.api = realApi; agent.server = server; }
	const looks = agent.messages.filter( ( m ) => m.role === 'tool' && /"camera"/.test( m.content ) ).map( ( m ) => /look number (\d+) in a row/.exec( m.content )?.[ 1 ] || null );
	const ok = JSON.stringify( looks ) === JSON.stringify( [ null, null, '3', '4', null ] );
	window.panel.vp.clear();
	if ( ! ok ) throw new Error( 'look loop hint: ' + JSON.stringify( looks ) );
	return { ok, looks, rounds: run.rounds.length };

}

export async function testRoundsAndContext() {

	const P = window.panel, agent = P.agent, out = {}, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const realApi = agent.api.bind( agent ), server = agent.server, rounds = P.settings.rounds, preset = P.settings.contextPreset;

	// 1. the budget follows the server's window
	out.budget = { strata_512k: contextBudget( 'auto', 524288 ), small_server: contextBudget( 'auto', 40000 ), unknown: contextBudget( 'auto', 0 ), medium_override: contextBudget( 'medium', 524288 ) };
	need( out.budget.strata_512k === 262144 && out.budget.small_server === 40000 && out.budget.unknown === 65536 && out.budget.medium_override === 65536, 'budget ' + JSON.stringify( out.budget ) );
	out.default_preset = preset;
	need( preset === 'auto', 'default preset is ' + preset );

	try {

		// 2. probe reads the window: max_model_len (vLLM-style servers), then LM Studio's and Ollama's own APIs
		const probeWith = async ( routes ) => { agent.api = async ( path ) => { if ( path in routes ) return routes[ path ]; throw new Error( '404' ); }; return ( await agent.probe() ).ctx; };
		out.ctx = {
			max_model_len: await probeWith( { '/models': { data: [ { id: 'm', max_model_len: 524288 } ] } } ),
			llamacpp: await probeWith( { '/models': { data: [ { id: 'm' } ] }, '/props': { default_generation_settings: { n_ctx: 32768 } } } ),
			lmstudio: await probeWith( { '/models': { data: [ { id: 'pub/m' } ] }, '/api/v1/models': { models: [ { key: 'pub/m', loaded_instances: [ { id: 'pub/m', config: { context_length: 16384 } } ] } ] } } ),
			ollama: await probeWith( { '/models': { data: [ { id: 'q:latest' } ] }, '/api/ps': { models: [ { name: 'q:latest', context_length: 8192 } ] } } ),
		};
		need( JSON.stringify( out.ctx ) === JSON.stringify( { max_model_len: 524288, llamacpp: 32768, lmstudio: 16384, ollama: 8192 } ), 'ctx ' + JSON.stringify( out.ctx ) );
		agent.api = async ( path ) => { if ( path === '/models' ) return { data: [ { id: 'm', max_model_len: 524288 } ] }; throw new Error( '404' ); };
		await window.panel.probe(); $( 'status' ).click(); await sleep( 300 );
		out.settings_note = $( 'ctxNote' ).textContent; $( 'status' ).click();
		need( /server window 512K · using 256K, compacts at 192K/.test( out.settings_note ), 'settings note: ' + out.settings_note );

		// 3. rounds: a plan that keeps finishing stages runs past the setting; one that stops moving ends after it
		const note = ( n, done ) => '# Goal: six things\n' + Array.from( { length: n }, ( _, i ) => `- [${ i < done ? 'x' : ' ' }] thing ${ i + 1 }` ).join( '\n' );
		const play = async ( script ) => { let k = 0; agent.api = async () => { const st = script[ k ++ ]; return st ? { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + k, type: 'function', function: { name: st[ 0 ], arguments: JSON.stringify( st[ 1 ] ) } } ] } } ], usage: {} } : { choices: [ { message: { role: 'assistant', content: 'Done.' } } ], usage: {} }; };
			$( 'newChat' ).click(); await sleep( 50 ); agent.server = { online: true, model: 'm', ctx: 524288, vision: false }; await agent.run( 'Build six things' ); return agent.log.at( - 1 ); };
		P.settings.rounds = 4;
		const box = ( i ) => [ 'add_object', { type: 'box', name: 'thing_' + i, size: [ 1, 1, 1 ], position: [ i * 2, 0.5, 0 ] } ];
		const moving = [ [ 'progress', { text: note( 6, 0 ) } ] ]; for ( let i = 1; i <= 6; i ++ ) moving.push( box( i ), [ 'look', { frame: false } ], [ 'progress', { text: note( 6, i ) } ] );
		const a = await play( moving );
		out.moving = { ok: a.ok, rounds: a.rounds.length, extended: a.extended ?? null, objects: P.vp.contentRoots().length };
		need( a.ok && a.rounds.length === 20 && a.extended > 4 && out.moving.objects === 6, 'a moving plan did not run to the end: ' + JSON.stringify( out.moving ) );
		const stuck = [ [ 'progress', { text: note( 6, 0 ) } ], box( 1 ), [ 'progress', { text: note( 6, 1 ) } ] ]; for ( let i = 0; i < 20; i ++ ) stuck.push( [ 'look', { frame: false } ] );
		const b = await play( stuck );
		out.stuck = { ok: b.ok, rounds: b.rounds.length, notice: [ ...document.querySelectorAll( '.bubble.info' ) ].at( - 1 )?.textContent || '' };
		need( ! b.ok && b.rounds.length === 7 && /4 steps in a row brought nothing new \(7 steps in all\)/.test( out.stuck.notice ) && /Keep going/.test( out.stuck.notice ), 'a plan that stopped moving: ' + JSON.stringify( out.stuck ) );
		for ( let i = 0; i < 50 && document.querySelector( '.followup' )?.textContent !== 'Keep going'; i ++ ) await sleep( 60 ); // the row comes once the chat is saved
		out.chip = document.querySelector( '.followup' )?.textContent; need( out.chip === 'Keep going', 'no Keep going button: ' + out.chip );
		// a build that keeps placing new things is never cut off, although no stage was ticked; moving one thing about, or stacking copies in one spot, is not building
		const placing = [ [ 'progress', { text: note( 6, 0 ) } ] ]; for ( let i = 1; i <= 12; i ++ ) placing.push( box( i ) );
		const c = await play( placing ); out.placing = { ok: c.ok, rounds: c.rounds.length };
		need( c.ok && c.rounds.length === 14, 'a build that keeps placing things was cut off: ' + JSON.stringify( out.placing ) );
		const fuss = [ [ 'progress', { text: note( 6, 0 ) } ], box( 1 ) ]; for ( let i = 0; i < 20; i ++ ) fuss.push( i % 2 ? [ 'modify_object', { name: 'thing_1', position: [ i, 0.5, 0 ] } ] : [ 'add_object', { type: 'box', name: 'copy_' + i, size: [ 1, 1, 1 ], position: [ 40, 0.5, 0 ] } ] );
		const d = await play( fuss ); out.fuss = { ok: d.ok, rounds: d.rounds.length };
		need( ! d.ok && d.rounds.length < 10, 'fussing counts as building: ' + JSON.stringify( out.fuss ) );
		// the same error: seven calls in ONE reply are one mistake; the same mistake in six replies ends the run
		const same = async ( perReply ) => { let k = 0; agent.api = async () => { k ++; const plan = k === 1, end = perReply > 1 && k > 2; return end ? { choices: [ { message: { role: 'assistant', content: 'Done.' } } ], usage: {} } : { choices: [ { message: { role: 'assistant', content: '', tool_calls: Array.from( { length: plan ? 1 : perReply }, ( _, i ) => ( { id: `s${ k }_${ i }`, type: 'function', function: { name: plan ? 'progress' : 'no_such_tool', arguments: JSON.stringify( plan ? { text: note( 6, 0 ) } : {} ) } } ) ) } } ], usage: {} }; };
			P.settings.rounds = 12; $( 'newChat' ).click(); await sleep( 50 ); agent.server = { online: true, model: 'm', ctx: 524288, vision: false }; await agent.run( 'Build six things' ); P.settings.rounds = 4; return agent.log.at( - 1 ); };
		const once = await same( 7 ), often = await same( 1 );
		out.same_error = { one_reply: once.ok, replies: often.rounds.length };
		need( once.ok && ! often.ok && often.rounds.length === 7, 'same error: ' + JSON.stringify( out.same_error ) );
		const noPlan = await play( Array.from( { length: 20 }, () => [ 'look', { frame: false } ] ) );
		out.no_plan = { ok: noPlan.ok, rounds: noPlan.rounds.length };
		need( ! noPlan.ok && noPlan.rounds.length === 4, 'no plan: ' + JSON.stringify( out.no_plan ) );

	} finally { agent.api = realApi; agent.server = server; P.settings.rounds = rounds; $( 'newChat' ).click(); }
	if ( bad.length ) throw new Error( 'rounds/context: ' + bad.join( '; ' ) );
	return out;

}
