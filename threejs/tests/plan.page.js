// The Plan card, stage groups and the plan-first rule, run in the empty panel with a scripted fake model
// (agent.api is replaced: each request gets the next scripted tool call, then a final reply). Nothing is sent anywhere.
//   node harness/run.mjs --eval "(await import('/tests/plan.page.js')).testPlanCard()"
import { parsePlan, planMissing } from '/js/plan.js';
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );
const note = ( done ) => '# Goal: a crate on a floor\n' + [ 'floor', 'crate', 'light and a look' ].map( ( t, i ) => `- [${ i < done ? 'x' : ' ' }] ${ t }` ).join( '\n' );

async function play( script, text ) {

	const agent = window.panel.agent, seen = [];
	const realApi = agent.api.bind( agent ), server = agent.server;
	agent.server = { ...( agent.server || {} ), online: true, vision: false };
	let n = 0;
	agent.api = async ( path, body ) => {

		// what the user sees when the model is asked for its next step
		seen.push( { card: ! $( 'plan' ).hidden, count: $( 'plan' ).querySelector( '.plan-count' )?.textContent || null, active: $( 'plan' ).querySelector( '.plan-item.active span' )?.textContent || null,
			build_rows: [ ...document.querySelectorAll( '.act .txt' ) ].filter( ( e ) => /Adding/.test( e.textContent ) ).length, objects: window.panel.vp.contentRoots().length } );
		const step = script[ n ++ ];
		return step ? { choices: [ { message: { role: 'assistant', content: '', tool_calls: [ { id: 'c' + n, type: 'function', function: { name: step[ 0 ], arguments: JSON.stringify( step[ 1 ] ) } } ] } } ], usage: {} }
			: { choices: [ { message: { role: 'assistant', content: 'Done (scripted).' } } ], usage: {} };

	};
	try { $( 'newChat' ).click(); await sleep( 50 ); await agent.run( text ); await sleep( 100 ); } finally { agent.api = realApi; agent.server = server; }
	return { seen, run: agent.log.at( - 1 ), messages: agent.messages.slice() };

}

export async function testPlanCard() {

	const out = {}, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const box = ( name, x ) => [ 'add_object', { type: 'box', name, size: [ 1, 1, 1 ], position: [ x, 0.5, 0 ] } ];

	// the parser
	const p = parsePlan( 'Mode: Third person\n## Goal: **A fox platformer**\n1. [x] Camera and controls (third person rig, saved as "camera")\n2. [ ] Islands \u2014 next\n- [ ] 3) Lighthouse\nKnown bugs: none' );
	out.parse = { goal: p.goal, stages: p.stages.map( ( s ) => ( s.done ? 'x ' : '  ' ) + s.text ), current: p.current };
	need( p.goal === 'A fox platformer' && p.stages.length === 3 && p.current === 1 && p.stages[ 2 ].text === 'Lighthouse' && p.stages[ 0 ].text === 'Camera and controls' && p.stages[ 1 ].text === 'Islands' && /saved as/.test( p.stages[ 0 ].full ), 'parsePlan ' + JSON.stringify( out.parse ) );
	need( planMissing( '', [ 'game' ] ) === false && planMissing( '', [ 'get_scene' ] ) === false && planMissing( '', [ 'add_object' ] ) === true && planMissing( '', [ 'progress', 'add_object' ] ) === false && planMissing( '', [ 'add_object', 'progress' ] ) === true
		&& planMissing( note( 1 ), [ 'add_object' ] ) === false && planMissing( note( 3 ), [ 'run_js' ] ) === true, 'planMissing' );

	// 1. A run that plans: the card is up before any build row, ticks advance, rows sit under their stage.
	const a = await play( [ [ 'get_scene', {} ], [ 'progress', { text: note( 0 ) } ], box( 'floor', 0 ), [ 'progress', { text: note( 1 ) } ], box( 'crate', 2 ), box( 'crate_2', 4 ), [ 'progress', { text: note( 2 ) } ], [ 'look', {} ], [ 'progress', { text: note( 3 ) } ] ], 'Put a crate on a floor' );
	const firstBuild = a.seen.findIndex( ( s ) => s.build_rows > 0 );
	out.planned = {
		card_before_first_build_row: a.seen.slice( 0, firstBuild ).some( ( s ) => s.card ) && a.seen.filter( ( s ) => s.build_rows > 0 ).every( ( s ) => s.card ),
		counts: [ ...new Set( a.seen.map( ( s ) => s.count ).filter( Boolean ) ) ],
		active: [ ...new Set( a.seen.map( ( s ) => s.active ).filter( Boolean ) ) ],
		final_count: $( 'plan' ).querySelector( '.plan-count' )?.textContent, goal: $( 'plan' ).querySelector( '.plan-goal' )?.textContent,
		ticks: [ ...$( 'plan' ).querySelectorAll( '.plan-item' ) ].map( ( r ) => r.className.replace( 'plan-item', '' ).trim() ),
		groups: [ ...document.querySelectorAll( 'details.stage' ) ].map( ( g ) => ( { title: g.querySelector( 'summary' ).textContent, rows: [ ...g.querySelectorAll( '.act .txt' ) ].map( ( e ) => e.textContent ), open: g.open, done: g.classList.contains( 'done' ) } ) ),
		nudged: a.run.plan_nudged ?? null, ok: a.run.ok,
	};
	const g = out.planned.groups;
	need( out.planned.card_before_first_build_row, 'the card was not up before the first build row' );
	need( JSON.stringify( out.planned.counts ) === JSON.stringify( [ '0 of 3', '1 of 3', '2 of 3', '3 of 3' ] ), 'ticks ' + out.planned.counts );
	need( JSON.stringify( out.planned.active ) === JSON.stringify( [ 'floor', 'crate', 'light and a look' ] ), 'active ' + out.planned.active );
	need( out.planned.goal === 'a crate on a floor' && out.planned.ticks.every( ( t ) => t === 'done' ), 'final card' );
	need( g.length === 3 && /Stage 1 of 3.*floor/.test( g[ 0 ].title ) && g[ 1 ].rows.filter( ( r ) => /Adding/.test( r ) ).length === 2 && g.every( ( x ) => x.done && ! x.open ), 'groups ' + JSON.stringify( g ) );
	need( out.planned.nudged === null && out.planned.ok, 'a planned run was nudged' );

	// while a stage is open, its group is open and earlier ones are folded
	const mid = await play( [ [ 'progress', { text: note( 0 ) } ], box( 'floor', 0 ), [ 'progress', { text: note( 1 ) } ], box( 'crate', 2 ) ], 'Put a crate on a floor' );
	out.mid = [ ...document.querySelectorAll( 'details.stage' ) ].map( ( x ) => [ x.dataset.idx, x.open ] );
	need( JSON.stringify( out.mid ) === JSON.stringify( [ [ '0', false ], [ '1', true ] ] ) && mid.run.ok, 'open/folded ' + JSON.stringify( out.mid ) );

	// 2. A run that skips the plan: sent back once, unrun; the second time it goes through.
	const b = await play( [ box( 'floor', 0 ), box( 'floor', 0 ), box( 'crate', 2 ) ], 'Put a crate on a floor' );
	const nudges = b.messages.filter( ( m ) => m.role === 'tool' && /write your plan first/.test( m.content ) );
	out.skipped = { nudges: nudges.length, nudged_round: b.run.plan_nudged, objects_when_asked_again: b.seen[ 1 ]?.objects, objects_at_end: window.panel.vp.contentRoots().length, rounds: b.run.rounds.length,
		notice: [ ...document.querySelectorAll( '.bubble.info' ) ].some( ( e ) => /plan first/.test( e.textContent ) ), ok: b.run.ok };
	need( out.skipped.nudges === 1 && out.skipped.nudged_round === 1, 'nudges ' + JSON.stringify( out.skipped ) );
	need( out.skipped.objects_when_asked_again === 0 && out.skipped.objects_at_end === 2, 'the refused call ran, or later calls did not' );
	need( out.skipped.notice && out.skipped.ok && out.skipped.rounds === 4, 'skipped run ' + JSON.stringify( out.skipped ) );

	// 3. Character mode and the system prompt
	window.panel.setMode( 'character' );
	const c = await play( [ [ 'progress', { text: '# Goal: an everyday adult character\n- [ ] body\n- [ ] hair and outfit\n- [ ] export' } ] ], 'x' );
	out.character = { card: ! $( 'plan' ).hidden, stages: $( 'plan' ).querySelectorAll( '.plan-item' ).length, system_has_rule: /Plan first:/.test( c.messages[ 0 ].content ) };
	window.panel.setMode( null );
	need( out.character.card && out.character.stages === 3 && out.character.system_has_rule, 'character ' + JSON.stringify( out.character ) );

	// a new chat clears the card
	$( 'newChat' ).click(); await sleep( 600 );
	out.cleared = $( 'plan' ).hidden;
	need( out.cleared, 'the card stays after New chat' );

	if ( bad.length ) throw new Error( 'plan card: ' + bad.join( '; ' ) );
	return out;

}
