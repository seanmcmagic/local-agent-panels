// One row of numbers for a build: used by the panel (Test prompts), harness/metrics.mjs and harness/suite.mjs.
// No imports, so Node and the browser share it.
//   runMetrics( { runs, progress, server, settings, wall_s, objects, ok, error } )

export function runMetrics( { runs = [], progress = '', server = {}, settings = {}, wall_s = null, objects = null, ok = null, error = null } ) {

	const rounds = runs.flatMap( ( r ) => r.rounds || [] );
	const t = rounds.map( ( r ) => r.timings ).filter( Boolean );
	const med = ( a ) => { a = a.filter( ( x ) => x > 0 ).sort( ( x, y ) => x - y ); return a.length ? Math.round( a[ a.length >> 1 ] ) : null; };
	const sum = ( a ) => a.reduce( ( n, x ) => n + ( x || 0 ), 0 );
	const tools = rounds.flatMap( ( r ) => r.tools || [] );
	const stages = ( String( progress ).match( /^\s*(?:[-*] )?\[[ xX]\]/gm ) || [] ).length;
	const ticked = ( String( progress ).match( /^\s*(?:[-*] )?\[[xX]\]/gm ) || [] ).length;
	const last = runs.at( - 1 ) || {};
	const finished = ok ?? runs.every( ( r ) => r.ok );
	return {
		model: server?.model || settings?.model || null,
		finished: !! finished && ! error, error: error || null,
		wall_s: wall_s ?? ( + ( sum( rounds.map( ( r ) => r.model_s ) ) + sum( tools.map( ( x ) => x.s ) ) ).toFixed( 1 ) ),
		rounds: rounds.length, round_cap: settings?.rounds ?? null,
		tool_calls: tools.length, tool_errors: tools.filter( ( x ) => /^Tool failed/.test( x.result || '' ) ).length,
		// a fix: a failed call redone later with the same tool, without error; guides: skill and docs reads
		fixes: tools.filter( ( x, i ) => /^Tool failed/.test( x.result || '' ) && tools.slice( i + 1 ).some( ( y ) => y.name === x.name && ! /^Tool failed/.test( y.result || '' ) ) ).length,
		guides_read: tools.filter( ( x ) => x.name === 'skill' || x.name === 'docs' ).length,
		decode_tok_s: med( t.map( ( x ) => x.predicted_per_second ) ),
		prefill_tok_s: med( t.filter( ( x ) => x.prompt_n >= 256 ).map( ( x ) => x.prompt_per_second ) ),
		completion_tokens: sum( t.map( ( x ) => x.predicted_n ) ),
		stages: stages ? `${ ticked }/${ stages }` : null,
		stage_stall: last.stage_stall_stopped ? 'stopped' : last.stage_stall_warned ? 'warned' : null,
		objects,
	};

}
