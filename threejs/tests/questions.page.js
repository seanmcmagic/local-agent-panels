// Plan mode (js/questions.js): the questions card, the plan that waits, and every way around it. The model is a stand-in that
// answers the panel's own requests, so this checks what is really sent and what the user sees.
//   node harness/run.mjs --eval "(await import('/tests/questions.page.js')).testPlanMode()"
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );
const until = async ( f, what, ms = 6000 ) => { const t = performance.now(); while ( performance.now() - t < ms ) { const v = f(); if ( v ) return v; await sleep( 40 ); } throw new Error( 'never happened: ' + what ); };
const same = ( a, b, what ) => { if ( JSON.stringify( a ) !== JSON.stringify( b ) ) throw new Error( `${ what }: ${ JSON.stringify( a ) }, expected ${ JSON.stringify( b ) }` ); };
const is = ( v, what ) => { if ( ! v ) throw new Error( 'not true: ' + what ); };

const QUESTIONS = [
	{ topic: 'Place', ask: 'What kind of town is it?', several: false, answers: [ { label: 'Quiet old town', means: 'brick houses and trees', things: [ 'old house', 'fountain' ] }, { label: 'Cartoon city', means: 'bright and silly', things: [ 'carousel' ] } ] },
	{ topic: 'Leave out', ask: 'What must not be in it?', several: true, answers: [ { label: 'No fighting' }, { label: 'No timer' }, { label: 'No cars' } ] },
];
const PLAN = '# Goal: A quiet town to walk through\nDecided: old town, no fighting\n- [ ] A street you can walk\n- [ ] Houses and people\n- [ ] Evening light\nFinished when: you can walk the whole street and somebody greets you';

export async function testReadQuestions() {

	const { readQuestions, answersText, isBroad, pickThing } = await import( '/js/questions.js' );
	const json = JSON.stringify( QUESTIONS );
	for ( const [ name, reply ] of [ [ 'plain', json ], [ 'code fence', '```json\n' + json + '\n```' ], [ 'inside an object', `{"questions":${ json }}` ], [ 'after a sentence', 'Here they are:\n' + json ], [ 'comma too many', json.replace( /\}\]\}\]$/, '},]}]' ) ], [ 'thinking first', '<think>[1] hm</think>' + json ] ] ) same( readQuestions( reply ).map( ( q ) => q.answers.length ), [ 2, 3 ], name );
	const two = readQuestions( JSON.stringify( [ QUESTIONS[ 1 ], { ask: 'Place?', answers: [ { label: 'a', things: [ 'old house' ] }, { label: 'b', things: 'boat' } ] }, { ask: 'Mood?', answers: [ { label: 'c', things: [ 'sunset sky' ] }, { label: 'd', things: [ 'lamp' ] } ] } ] ) ); same( two.map( ( q ) => q.answers.map( ( o ) => o.things.length ).join( '' ) ), [ '000', '11', '00' ], 'pictures for one question only' );
	for ( const bad of [ '', '[]', 'I would build a town.', '[{"ask":"Only one?","answers":["yes"]}]', '[1,2]', '[{"answers":["a","b"]}]', null ] ) same( readQuestions( bad ), [], 'nothing usable in ' + bad );
	same( readQuestions( '[{"question":"Which?","options":["A","A","B","C","D","E"]}]' )[ 0 ].answers.map( ( a ) => a.label ), [ 'A', 'B', 'C', 'D' ], 'other field names, doubles gone, four at most' );
	const said = answersText( QUESTIONS, [ { chosen: [ 0 ], own: '' }, { chosen: [ 0, 2 ], own: 'no phones' } ], '', new Map( [ [ QUESTIONS[ 0 ].answers[ 0 ], [ { id: 'lib:house_1', words: 'old house' } ] ] ] ) );
	is( /Place: Quiet old town \(brick houses and trees\)\. They were shown these models with it: old house = lib:house_1/.test( said ), 'the answer and the model the user saw: ' + said );
	is( /Leave out: No fighting; and No cars; and no phones/.test( said ), 'several answers and own words' ); is( ! /cartoon|timer/i.test( said ), 'answers not chosen are never sent' );
	same( answersText( QUESTIONS, [ {}, {} ] ), '', 'nothing chosen, nothing added' );
	same( [ 'Build a small town at dusk. Just build it.', 'Make a street corner, no questions', 'Build a village, don\'t ask me anything', 'Create a farm without questions' ].map( ( t ) => isBroad( t, true ) ), [ false, false, false, false ], 'asked although the user said not to' );
	same( [ 'Build a small town at dusk', 'Make me a chair', 'Make the street wider', 'What is a town?' ].map( ( t ) => isBroad( t, false ) ), [ true, false, true, false ], 'what counts as a big request' ); // "wider" only asks in an empty scene
	// rather no picture than a wrong one (all of these came up in a real search, 2026-12-24)
	const list = ( ...names ) => names.map( ( n, i ) => ( { id: 'm' + i, name: n.replace( / \*.*/, '' ), thumb: '/x', ...( n.includes( ' *' ) ? { realistic: true } : {} ), ...( / \*(.+)/.test( n ) ? { is: n.match( / \*(.+)/ )[ 1 ] } : {} ) } ) );
	for ( const [ words, names, want ] of [ [ 'fountain', [ 'Fountain Pens', 'Lion fountain head', 'TeaScroll Clubhouse - Fountain Prop' ], 'm2' ], [ 'small town', [ 'Generic Town Bus *bus', '70s italian concept car' ], null ], [ 'old house', [ 'American Old Barn *', 'Three-storey house *' ], 'm1' ], [ 'vintage car', [ 'SM Vintage Scooter 01 A *scooter vintage', '1933 Pierce-Arrow "Silver Arrow" *car vintage old' ], 'm1' ],
		[ 'dining table', [ 'table: SuccessfulHome Dining Table Sturdy Wo *' ], 'm0' ], [ 'church', [ 'Church - Abandoned' ], 'm0' ], [ 'fishing boat', [ 'Life Jacket *', 'Fishing Boat', 'Wooden Boat *' ], 'm2' ], [ 'street lamp', [ 'Old English Street Lamp (.obj)' ], 'm0' ], [ 'barrels', [ 'Barrel_01 *' ], 'm0' ], [ 'country cafe', [ 'bed: Barrett French Country Metal Twin Daybed Frame, 91" L' ], null ] ] ) same( pickThing( words, list( ...names ) )?.id ?? null, want, `the picture for "${ words }"` );
	same( pickThing( 'old house', list( 'House *', 'Modern Home *' ), new Set( [ 'm0' ] ) ).id, 'm1', 'no picture twice' );
	return { ok: true };

}

export async function testPlanMode() {

	const { agent, vp, settings } = window.panel, sent = [], out = {}; agent.server = { ...( agent.server || {} ), online: true, ctx: 65536 }; settings.planFirst = undefined; settings.modelFollowups = false;
	let asks = () => JSON.stringify( QUESTIONS ), plays = []; const real = agent.api, build = [];
	const tool = agent.byName.run_js, run0 = tool.run; tool.run = async ( a ) => { build.push( a.code ); return 'done'; };
	const call = ( name, args ) => ( { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + Math.random(), type: 'function', function: { name, arguments: JSON.stringify( args ) } } ] } } ], usage: { prompt_tokens: 100, completion_tokens: 10 } } );
	const words = ( content ) => ( { choices: [ { message: { role: 'assistant', content } } ], usage: { prompt_tokens: 100, completion_tokens: 10 } } );
	agent.api = async ( path, body ) => {

		if ( path !== '/chat/completions' ) throw new Error( 'not in this test: ' + path );
		const text = body.messages.map( ( m ) => ( typeof m.content === 'string' ? m.content : JSON.stringify( m.content ) ) ); sent.push( { text, last: text.at( - 1 ), choice: body.tool_choice, tools: body.tools.length } );
		if ( body.tool_choice === 'none' ) { const r = await asks(); if ( r instanceof Error ) throw r; return words( r ); }
		return plays.shift() || words( 'All done.' );

	};
	const realFetch = window.fetch, dot = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
	window.fetch = ( u, o ) => ( String( u ).endsWith( '/api/assets/search' ) ? Promise.resolve( new Response( JSON.stringify( { results: /house/.test( o.body ) ? [ { id: 'lib:house_7', name: 'Old House', thumb: dot, realistic: true } ] : [ { id: 'lib:pen', name: 'Fountain Pen', thumb: dot } ] } ) ) ) : realFetch( u, o ) );
	const card = () => document.querySelector( '.askcard:not(.done)' ), ready = () => document.querySelector( '.planready' ), idle = () => ! agent.busy;
	const say = ( t ) => { $( 'input' ).value = t; $( 'send' ).click(); }, fresh = async () => { await until( idle, 'idle' ); $( 'newChat' ).click(); sent.length = build.length = 0; plays = []; asks = () => JSON.stringify( QUESTIONS ); await sleep( 30 ); };
	const tap = ( label ) => [ ...document.querySelectorAll( '.askcard:not(.done) .mode' ) ].find( ( b ) => b.textContent.startsWith( label ) ).click(), press = ( act ) => document.querySelector( `.askcard:not(.done) [data-act="${ act }"]` ).click();
	try {

		// 1. The whole way: questions, answers, a plan, and nothing built before "Build it".
		await fresh(); plays = [ call( 'run_js', { code: 'too early' } ), call( 'progress', { text: PLAN } ), call( 'run_js', { code: 'after go' } ) ];
		say( 'Build a small town I can walk through in the evening' ); await until( () => card()?.querySelectorAll( '.ask' ).length === 2, 'two questions in one card' );
		same( [ sent.length, sent[ 0 ].choice, idle() ], [ 1, 'none', true ], 'one small request, nothing running while the user reads' ); is( sent[ 0 ].tools > 10, 'same tools as the build, so the server keeps what it read' );
		await until( () => card().querySelector( '.askpics img' ), 'a picture' ); same( [ ...card().querySelectorAll( '.askpics img' ) ].map( ( i ) => i.alt ), [ 'old house' ], 'the house has its picture, and no pen stands in for the fountain' );
		tap( 'Quiet old town' ); is( card().querySelector( '.ask' ).classList.contains( 'answered' ), 'an answered question folds up' ); tap( 'No fighting' ); tap( 'No timer' ); tap( 'No timer' ); tap( 'Cartoon city' ); tap( 'Quiet old town' );
		same( [ ...card().querySelectorAll( '.mode.on b' ) ].map( ( b ) => b.textContent ), [ 'Quiet old town', 'No fighting' ], 'one answer for the first question, a second tap takes an answer back' );
		press( 'plan' ); await until( ready, 'the plan waits' );
		same( build, [], 'nothing is built before the go' ); is( sent.some( ( s ) => /Not run: the user reads the plan first/.test( s.last ) ), 'a build call that comes too early is sent back' );
		const asked = agent.requests.join( ' ' ); is( /old house = lib:house_7/.test( asked ) && ! /lib:pen/.test( asked ), 'the model hears which house the user saw: ' + asked ); is( /small town/.test( asked ) && /Place: Quiet old town/.test( asked ) && /Leave out: No fighting/.test( asked ), 'answers are part of the request: ' + asked ); is( ! /Cartoon/i.test( asked ), 'the answer not taken is not' );
		same( document.querySelectorAll( '.bubble.user' ).length, 1, 'the user sees their own words once' ); is( /walk the whole street/.test( ready().textContent ), 'finished when' ); same( [ ...ready().querySelectorAll( 'li' ) ].map( ( l ) => l.textContent ), [ 'A street you can walk', 'Houses and people', 'Evening light' ], 'every stage is there to read' );
		same( document.querySelectorAll( '.followups' ).length, 0, 'no next steps before anything is built' );
		// 2. A change to the plan is typed, not built.
		plays = [ call( 'progress', { text: PLAN.replace( 'Evening light', 'Snow' ) } ), ...plays ]; say( 'make it snow instead' ); await until( () => /Snow/.test( ready()?.textContent ) && idle(), 'the changed plan' ); same( build, [], 'still nothing built' );
		ready().querySelector( '.askgo' ).click(); await until( () => build.length && idle(), 'building' ); same( build, [ 'after go' ], 'built after the go' ); is( ! ready(), 'the waiting note is gone' ); out.whole_way = true;

		// 3. "Just build it", also while the model still thinks of its questions.
		await fresh(); let late; asks = () => new Promise( ( r ) => { late = r; } ); plays = [ call( 'progress', { text: PLAN } ), call( 'run_js', { code: 'straight' } ) ];
		say( 'Build a small town' ); await until( card, 'the card is there at once' ); press( 'skip' ); await until( () => build.length && idle(), 'built straight away' ); late( JSON.stringify( QUESTIONS ) ); await sleep( 60 ); is( ! card() && ! ready(), 'late questions change nothing' ); is( ! /What the user decided/.test( agent.requests[ 0 ] ), 'no answers made up' ); out.skip = true;
		// 4. Typed instead of tapped: an answer, not a second request.
		await fresh(); plays = [ call( 'progress', { text: PLAN } ) ]; say( 'Build a small town' ); await until( () => card()?.querySelector( '.ask' ), 'questions' ); tap( 'Quiet old town' ); say( 'by the sea, and a dog' ); await until( ready, 'plan' );
		same( agent.requests.length, 1, 'one request' ); is( /In their own words: by the sea, and a dog/.test( agent.requests[ 0 ] ) && /Quiet old town/.test( agent.requests[ 0 ] ), 'own words and taps together' ); out.typed = true;
		// 5. New chat throws the card and the waiting plan away.
		$( 'newChat' ).click(); await sleep( 40 ); is( ! ready(), 'waiting plan gone' ); say( 'Build a small town' ); await until( card, 'card' ); $( 'newChat' ).click(); await sleep( 80 ); is( ! document.querySelector( '.askcard' ), 'card gone' ); same( agent.requests, [], 'nothing sent' ); out.new_chat = true;
		// 6. The model cannot be asked: build. It has no question: show the plan.
		await fresh(); asks = () => new Error( 'offline' ); plays = [ call( 'progress', { text: PLAN } ), call( 'run_js', { code: 'no questions' } ) ]; say( 'Build a small town' ); await until( () => build.length && idle(), 'built without questions' ); is( ! document.querySelector( '.askcard' ), 'no empty card' );
		await fresh(); asks = () => '[]'; plays = [ call( 'progress', { text: PLAN } ) ]; say( 'Build a small town' ); await until( ready, 'the plan without questions' ); same( build, [], 'and nothing built' ); out.no_questions = true;
		// 7. Small things, changes to a scene, and the button switched off: no questions. /plan: always.
		await fresh(); say( 'Make me a wooden chair' ); await until( () => sent.length && idle(), 'chair' ); is( ! sent.some( ( s ) => s.choice === 'none' ), 'a chair needs no questions' );
		await fresh(); vp.scene.add( Object.assign( new vp.THREE.Mesh( new vp.THREE.BoxGeometry(), new vp.THREE.MeshBasicMaterial() ), { name: 'House' } ) ); say( 'Make the town bigger' ); await until( () => sent.length && idle(), 'change' ); is( ! sent.some( ( s ) => s.choice === 'none' ), 'a change to what is there needs none' );
		await fresh(); $( 'planBtn' ).click(); say( 'Build a small town' ); await until( () => sent.length && idle(), 'switched off' ); is( ! sent.some( ( s ) => s.choice === 'none' ), 'switched off' ); is( ! $( 'planBtn' ).classList.contains( 'on' ), 'the button says so' );
		await fresh(); say( '/plan a wooden chair' ); await until( () => card()?.querySelector( '.ask' ), '/plan asks' ); $( 'planBtn' ).click(); out.when = true;
		// 8. A game without a camera: first the camera card, then the questions.
		await fresh(); say( 'Make a game where you collect glowing coins in a haunted mansion before the ghosts catch you' ); ( await until( () => document.querySelector( '[data-mode="third-person"]' ), 'camera card' ) ).click(); await until( () => card()?.querySelector( '.ask' ), 'then the questions' ); is( sent[ 0 ].text[ 0 ].includes( 'Third person' ), 'the model knows the camera when it asks' ); out.after_camera = true;

	} finally { window.fetch = realFetch; agent.api = real; tool.run = run0; $( 'newChat' ).click(); }
	return { ok: true, ...out };

}
