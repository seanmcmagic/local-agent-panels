// The build plan: the model's progress note (the progress tool) read as a goal and a checklist of stages.
// Used by the Plan card and the stage groups in the chat (app.js) and by the plan-first rule in the loop (agent.js).
// No imports, so Node can load it too.

/** A stage's name without the notes models add as they go: "Tent (group at [-1.6,0,-0.8], rot y 35)" -> "Tent", "Hero shot — next" -> "Hero shot". */
function shortStage( t ) {

	const s = t.replace( /\s*[([{].*$/, '' ).replace( /\s+[\u2014\u2013-]\s+.*$/, '' ).replace( /\s*[:;,]\s*$/, '' ).trim();
	return s.length >= 3 ? s : t;

}

/** { goal, stages: [ { text, done } ], current: index of the first open stage (stages.length when all are done), done } */
export function parsePlan( note ) {

	const lines = String( note || '' ).split( /\r?\n/ );
	let goal = '', finish = ''; // finish: how the user can tell that it is done
	const stages = [];
	for ( const l of lines ) {

		const s = l.match( /^\s*(?:[-*+]|\d+[.)])?\s*\[( |x|X)\]\s*(?:\d+[.)]\s*)?(.+?)\s*$/ );
		if ( s ) { const full = s[ 2 ].replace( /\*\*/g, '' ); stages.push( { text: shortStage( full.replace( /^\d+[.)]\s*/, '' ) ), full, done: s[ 1 ] !== ' ' } ); continue; }
		const g = l.match( /^\s*#*\s*\**goal\**\s*[:\-]\s*\**\s*(.+?)\s*\**\s*$/i );
		if ( g && ! goal ) goal = g[ 1 ];
		const f = l.match( /^\s*[-*#\s]*\**finished when\**\s*:\s*\**\s*(.+?)\s*\**\s*$/i ); if ( f ) finish = f[ 1 ];

	}
	if ( ! goal ) goal = ( lines.find( ( l ) => /^\s*#+\s*\S/.test( l ) ) || '' ).replace( /^\s*#+\s*/, '' ).trim();
	const open = stages.findIndex( ( s ) => ! s.done );
	return { goal, finish, stages, current: open < 0 ? stages.length : open, done: stages.filter( ( s ) => s.done ).length };

}

/** The note with the ticks taken off again for the stages at these indexes (the stage gate: a stage with open findings stays open). */
export function untick( note, indexes ) {

	let i = - 1;
	return String( note || '' ).split( /\r?\n/ ).map( ( l ) => {

		if ( ! /^\s*(?:[-*+]|\d+[.)])?\s*\[( |x|X)\]\s*\S/.test( l ) ) return l;
		i ++;
		return indexes.includes( i ) ? l.replace( /\[(x|X)\]/, '[ ]' ) : l;

	} ).join( '\n' );

}

// Tools that only read, look or playtest: they may run before there is a plan ("check the controls", "export it").
const READS = new Set( [ 'progress', 'layout', 'game', 'get_scene', 'inspect_object', 'look', 'skill', 'docs', 'read_console', 'character_status', 'character_look', 'character_sliders' ] );
export const isBuildTool = ( name ) => ! READS.has( name ) && ! /^(get_|list_|read_|search_)/.test( String( name ) );

/**
 * Plan first: should this round's tool calls be sent back so the model writes its plan? True when the round builds
 * something, the note has no open stage (no plan, or an old one that is finished), and the round does not write the
 * plan before its first build call.
 */
export function planMissing( note, names ) {

	const build = names.findIndex( isBuildTool );
	if ( build < 0 ) return false;
	const p = parsePlan( note );
	if ( p.stages.length && p.current < p.stages.length ) return false;
	const plan = names.indexOf( 'progress' );
	return plan < 0 || plan > build;

}
