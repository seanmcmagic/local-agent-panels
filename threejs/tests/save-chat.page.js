// Save the chat: a scripted run is written to the runs folder as it goes, scrubbed, with an "Open run folder" link.
// Needs a runs folder: THREEJS_PANEL_RUNS=out/_runs-test node harness/run.mjs --eval "(await import('/tests/save-chat.page.js')).testSaveChat()"
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );
const get = async ( id ) => ( await fetch( '/api/runs/transcript?id=' + encodeURIComponent( id ) ) ).json();

export async function testSaveChat() {

	const agent = window.panel.agent, vp = window.panel.vp, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const realApi = agent.api.bind( agent ), server = agent.server;
	agent.server = { ...( agent.server || {} ), online: true, vision: false };
	const note = ( n ) => '# Goal: a crate over a floor\n' + [ 'floor', 'crate' ].map( ( t, i ) => `- [${ i < n ? 'x' : ' ' }] ${ t }` ).join( '\n' );
	const script = [ [ 'progress', { text: note( 0 ) } ], [ 'add_object', { type: 'box', name: 'Floor', size: [ 10, 0.2, 10 ], position: [ 0, - 0.1, 0 ] } ], [ 'progress', { text: note( 1 ) } ],
		[ 'add_object', { type: 'box', name: 'Crate', size: [ 1, 1, 1 ], position: [ 0, 2, 0 ] } ], [ 'look', {} ] ];
	let n = 0, during = null, id = null;
	agent.api = async () => {

		if ( n === 4 ) { await sleep( 3200 ); } // let the "as it goes" save window pass once
		if ( n === 5 && id ) during = await get( id );
		const step = script[ n ++ ];
		return step ? { choices: [ { message: { role: 'assistant', content: n === 1 ? 'Planning first.' : '', tool_calls: [ { id: 'c' + n, type: 'function', function: { name: step[ 0 ], arguments: JSON.stringify( step[ 1 ] ) } } ] } } ], usage: {} }
			: { choices: [ { message: { role: 'assistant', content: 'Done (scripted).' } } ], usage: {} };

	};
	const prompt = 'Put a crate over a floor. My notes are in C:\\' + 'Users\\somebody\\Desktop\\brief.txt and the key is sk-ant-abcdefghijklmnopqrstuv';
	// the run's folder id is made from its start time and prompt: find it from the link after the run, and during the run from the list the page keeps
	const runP = ( async () => { $( 'newChat' ).click(); await sleep( 50 ); return agent.run( prompt ); } )();
	const peek = setInterval( () => { const r = agent.log?.at( - 1 ); if ( r?.started && ! id ) id = new Date( r.started ).toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-put-a-crate-over-a-floor-my-notes-are-in'; }, 50 );
	let run;
	try { run = await runP; await sleep( 400 ); } finally { clearInterval( peek ); agent.api = realApi; agent.server = server; }

	const link = [ ...document.querySelectorAll( '.saved-run .linkbtn' ) ].at( - 1 );
	need( !! link && /Open run folder/.test( link.textContent ), 'no "Open run folder" link under the turn' );
	const folder = link?.title || '', realId = folder.split( /[\\/]/ ).pop();
	const saved = await get( realId );
	need( saved.ok, 'transcript not readable: ' + JSON.stringify( saved ).slice( 0, 200 ) );
	const t = saved.transcript || { rounds: [] }, text = JSON.stringify( t );
	need( t.finished === true && t.ok === true && t.rounds.length === run.rounds.length, 'finished transcript is not complete' );
	need( /crate over a floor/.test( t.prompt || '' ) && ! /somebody|sk-ant-abcdef/.test( text ) && text.includes( '<path>' ) && text.includes( '<key>' ), 'prompt not scrubbed: ' + t.prompt );
	need( /\[x\] floor/.test( t.plan || '' ), 'plan missing' );
	need( t.rounds[ 0 ]?.reply === 'Planning first.' && t.rounds.at( - 1 )?.reply === 'Done (scripted).', 'replies missing' );
	const tools = t.rounds.flatMap( ( r ) => r.tools );
	need( tools.map( ( x ) => x.name ).join() === 'progress,add_object,progress,add_object,look', 'tool rows: ' + tools.map( ( x ) => x.name ) );
	need( ( tools.at( - 1 ).findings?.placement || [] ).some( ( l ) => /Crate.*floats/.test( l ) ), 'look findings not in the transcript' );
	need( /### Round 1/.test( saved.markdown || '' ) && /placement: "Crate" floats/.test( saved.markdown ), 'markdown file incomplete' );
	need( during?.ok && during.transcript.finished === false && during.transcript.rounds.length >= 3 && during.transcript.rounds.length < run.rounds.length, 'not saved while the run was going: ' + JSON.stringify( during ).slice( 0, 160 ) );
	// open: an id only, and only a run that exists; dry so no window opens in a test
	const open = async ( body ) => ( await fetch( '/api/runs/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ) );
	need( ( await ( await open( { id: realId, dry: true } ) ).json() ).ok === true, 'open refused a saved run' );
	need( ( await open( { id: '../' + realId, dry: true } ) ).status === 400 && ( await open( { id: 'no-such-run', dry: true } ) ).status === 404 && ( await open( { path: folder, dry: true } ) ).status === 400, 'open took something other than a saved run id' );
	// switched off in Settings: nothing is written
	window.panel.settings.saveRuns = false; n = 0;
	const before = document.querySelectorAll( '.saved-run' ).length;
	agent.server = { ...( agent.server || {} ), online: true, vision: false }; agent.api = async () => ( { choices: [ { message: { role: 'assistant', content: 'Nothing to do.' } } ], usage: {} } );
	try { await agent.run( 'second run, not saved' ); await sleep( 300 ); } finally { agent.api = realApi; agent.server = server; window.panel.settings.saveRuns = true; }
	need( document.querySelectorAll( '.saved-run' ).length <= before, 'a run was saved with the setting off' );
	vp.clear();
	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true, id: realId, rounds: t.rounds.length, saved_during_run_at_round: during.transcript.rounds.length };

}

/** Repeated findings: the same kind of finding in three runs comes back as a proposed lesson, once.
 *  Needs its own data folder: THREEJS_PANEL_RUNS=out/_runs-test THREEJS_PANEL_DATA=out/_data-test node harness/run.mjs --eval "(await import('/tests/save-chat.page.js')).testRepeatedFindings()" */
export async function testRepeatedFindings() {

	const agent = window.panel.agent, realApi = agent.api.bind( agent ), server = agent.server, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const before = ( await ( await fetch( '/api/lessons' ) ).json() ).lessons.filter( ( l ) => /^findings:floating/.test( l.source || '' ) ).length;
	if ( before ) throw new Error( 'this test needs an empty data folder (THREEJS_PANEL_DATA)' );
	const one = async ( i ) => {

		const script = [ [ 'progress', { text: '# Goal: a crate\n- [ ] crate' } ], [ 'add_object', { type: 'box', name: 'Floor', size: [ 10, 0.2, 10 ], position: [ 0, - 0.1, 0 ] } ], [ 'add_object', { type: 'box', name: 'Crate', size: [ 1, 1, 1 ], position: [ 0, 2, i ] } ], [ 'look', {} ] ];
		let n = 0;
		agent.server = { ...( agent.server || {} ), online: true, vision: false };
		agent.api = async () => { const step = script[ n ++ ]; return step ? { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + n, type: 'function', function: { name: step[ 0 ], arguments: JSON.stringify( step[ 1 ] ) } } ] } } ], usage: {} } : { choices: [ { message: { role: 'assistant', content: 'Done.' } } ], usage: {} }; };
		try { $( 'newChat' ).click(); await sleep( 60 ); await agent.run( `Run ${ i }: put a crate up in the air, number ${ Date.now() }` ); await sleep( 700 ); } finally { agent.api = realApi; agent.server = server; }
		return document.querySelectorAll( '.lesson-proposed' ).length;

	};
	const shown = []; for ( let i = 1; i <= 4; i ++ ) { shown.push( await one( i ) ); await sleep( 1100 ); } // run ids are made from the second they start in
	need( shown[ 0 ] === 0 && shown[ 1 ] === 0, 'a lesson was proposed before the third run: ' + shown );
	need( shown[ 2 ] === 1, 'no proposed lesson in the chat after the third run: ' + shown );
	need( shown[ 3 ] === 0, 'the lesson was proposed again in the fourth run: ' + shown );
	const lessons = ( await ( await fetch( '/api/lessons' ) ).json() ).lessons.filter( ( l ) => /^findings:floating/.test( l.source || '' ) );
	need( lessons.length === 1 && lessons[ 0 ].status === 'proposed' && /placement helper/.test( lessons[ 0 ].text ), 'lesson store: ' + JSON.stringify( lessons ) );
	window.panel.vp.clear();
	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true, shown, lesson: lessons[ 0 ].text };

}
