// critique.mjs — friendly peer review of a build by a reviewer model, shared by every panel (Python twin: critique.py).
//
// A run (a Test prompts result, a build card, or the chat that just finished) goes to a reviewer model the user picks.
// It gets the prompt, the numbers the panel measured, the steps the builder took and the run's pictures, and writes a
// short review in a fixed shape: "What worked" (2-3 points), "Try next" (1-2 fixes) and "Guide idea" (one line).
// No scores, no ranking. The words are in prompts.json (critique_*), so all panels ask the same way.
//
// A "Guide idea" can become a proposed lesson (lessons.local.json next to each panel's own data; seeds in
// lessons-seed.json). A lesson is only "proven" after the user reruns the same prompt with it and looks at the two
// runs side by side in Compare runs. Nothing here writes to the shipped guides.

// Loads in the browser too (the panels' pages import it from /shared/agent-core/), so file access is passed in to
// createLessonStore by the server rather than imported here.

export const SECTIONS = [ [ 'worked', /^what\s+worked\b/i ], [ 'next', /^try\s+next\b/i ], [ 'guide', /^guide\s+idea\b/i ] ];

const fill = ( s, vars ) => String( s || '' ).replace( /\{(\w+)\}/g, ( m, k ) => vars[ k ] ?? m );

/** Plain text of what the reviewer is told about the run, plus a list of what could not be sent. */
export function describeRun( run ) {

	const lines = [], missing = [];
	if ( run.prompt ) lines.push( 'Prompt the builder was given:', run.prompt.trim(), '' ); else missing.push( 'the prompt' );
	const n = run.numbers || {};
	const nums = [ [ 'rounds', 'rounds' ], [ 'seconds', 's' ], [ 'tool_calls', 'tool calls' ], [ 'errors', 'failed tool calls' ], [ 'fixes', 'fixed' ], [ 'guides_read', 'guides read' ], [ 'objects', 'objects in the scene' ] ]
		.filter( ( [ k ] ) => n[ k ] != null ).map( ( [ k, w ] ) => `${ n[ k ] } ${ w }` );
	if ( run.finished != null ) nums.push( run.finished ? 'finished' : 'did not finish' );
	lines.push( 'Measured by the panel: ' + ( nums.length ? nums.join( ', ' ) : 'nothing recorded' ) + '.' );
	if ( run.engine ) lines.push( 'Engine: ' + run.engine + '.' );
	if ( run.model ) lines.push( 'Builder model: ' + run.model + '.' );
	if ( run.steps?.length ) {

		const s = run.steps.slice( 0, 60 ).map( ( x, i ) => `${ i + 1 }. ${ x.name }${ x.bad ? ' (failed)' : '' }` );
		lines.push( '', 'Steps (tool calls in order):', ...s );
		if ( run.steps.length > 60 ) lines.push( `... and ${ run.steps.length - 60 } more` );

	} else missing.push( 'the steps (no run log)' );
	if ( run.reply ) lines.push( '', 'The builder\'s final reply:', String( run.reply ).slice( 0, 1500 ) );
	if ( ! run.images?.length ) missing.push( 'any picture' );
	return { text: lines.join( '\n' ), missing };

}

/** Chat messages for the reviewer (OpenAI-compatible; pictures as image_url parts, data URLs or http URLs). */
export function buildMessages( run, P = {} ) {

	const { text, missing } = describeRun( run );
	const note = missing.length ? '\n\n' + fill( P.critique_missing || 'Not sent to you: {what}. Do not guess about those.', { what: missing.join( ', ' ) } ) : '';
	const pics = ( run.images || [] ).slice( 0, 4 );
	const intro = pics.length ? fill( P.critique_pictures || '{n} picture(s) of the result follow, the last one is the final view.', { n: pics.length } ) : '';
	const content = [ { type: 'text', text: text + note + ( intro ? '\n\n' + intro : '' ) } ];
	for ( const url of pics ) content.push( { type: 'image_url', image_url: { url } } );
	return [ { role: 'system', content: P.critique_system || DEFAULT_SYSTEM }, { role: 'user', content } ];

}

export const DEFAULT_SYSTEM = 'You are a friendly peer reviewing another model\'s build.';

/** { worked: [], next: [], guide: '', ok } from the reviewer's text. ok is false when a section is missing; the panel
 *  then shows the text as it came. Bullets may start with -, *, a bullet sign or a number. */
export function parseCritique( text ) {

	const out = { worked: [], next: [], guide: '', raw: String( text || '' ).trim(), ok: false };
	let cur = null;
	for ( let line of out.raw.split( /\r?\n/ ) ) {

		line = line.replace( /^\s*#+\s*/, '' ).replace( /\*\*/g, '' ).trim();
		if ( ! line ) continue;
		const head = SECTIONS.find( ( [ , re ] ) => re.test( line.replace( /[:：]\s*$/, '' ) ) || re.test( line ) );
		if ( head ) {

			cur = head[ 0 ];
			const rest = line.replace( head[ 1 ], '' ).replace( /^\s*[:：\-–]\s*/, '' ).trim();   // "Guide idea: text" on one line
			if ( rest ) push( cur, rest );
			continue;

		}
		if ( cur ) push( cur, line.replace( /^([-*•]|\d+[.)])\s*/, '' ) );

	}
	function push( k, t ) { if ( ! t ) return; if ( k === 'guide' ) out.guide = out.guide ? out.guide + ' ' + t : t; else out[ k ].push( t ); }
	out.ok = out.worked.length > 0 && out.next.length > 0 && !! out.guide;
	return out;

}

/** The critique as it is saved with a run or put on a build card. */
export function critiqueRecord( parsed, { reviewer, where, at = new Date().toISOString(), sent } = {} ) {

	return { worked: parsed.worked.slice( 0, 3 ), next: parsed.next.slice( 0, 2 ), guide: parsed.guide, ok: parsed.ok,
		raw: parsed.ok ? undefined : parsed.raw.slice( 0, 4000 ), reviewer: { model: reviewer || 'unknown', where: where || 'local' }, at, sent };

}

// ------------------------------------------------------------------ lessons

/** Lessons for one panel: the shipped seeds (lessons-seed.json) merged with the user's own (file).
 *  io: { fs, path } from node (the server passes them in). */
export function createLessonStore( file, seedFile, { fs, path } ) {

	const read = ( f ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ) ); } catch { return null; } };
	const save = ( own ) => { fs.mkdirSync( path.dirname( file ), { recursive: true } ); fs.writeFileSync( file, JSON.stringify( own, null, 1 ) ); };
	const own = () => read( file ) || { lessons: [] };
	return {

		list( panel ) {

			const seeds = ( read( seedFile )?.lessons || [] ).filter( ( l ) => ! panel || l.panel === panel || l.panel === 'all' );
			const mine = own().lessons;
			const byId = new Map( seeds.map( ( l ) => [ l.id, { ...l, seed: true } ] ) );
			for ( const l of mine ) byId.set( l.id, { ...( byId.get( l.id ) || {} ), ...l } );   // a seed's status lives in the user's file
			return [ ...byId.values() ].filter( ( l ) => ! l.removed && ( ! panel || l.panel === panel || l.panel === 'all' ) );

		},
		add( { text, panel, source } ) {

			const t = String( text || '' ).trim().slice( 0, 400 );
			if ( ! t ) return null;
			const o = own();
			const l = { id: 'l-' + Date.now().toString( 36 ) + Math.random().toString( 36 ).slice( 2, 5 ), panel, text: t, source: String( source || '' ).slice( 0, 200 ), status: 'proposed', created: new Date().toISOString() };
			o.lessons.push( l ); save( o ); return l;

		},
		/** Proven only with a before/after pair: same prompt, the after run made with this lesson, the before without. */
		prove( id, before, after ) {

			if ( ! canProve( id, before, after ) ) return null;
			return patch( id, { status: 'proven', proven: { before: before.rid, after: after.rid, prompt_id: after.prompt_id, at: new Date().toISOString() } } );

		},
		unprove( id ) { return patch( id, { status: 'proposed', proven: null } ); },
		remove( id ) { return patch( id, { removed: true } ); },

	};
	function patch( id, change ) {

		const o = own();
		let l = o.lessons.find( ( x ) => x.id === id );
		if ( ! l ) { l = { id }; o.lessons.push( l ); }
		Object.assign( l, change ); save( o ); return l;

	}

}

/** Two runs prove a lesson only when they ran the same prompt and exactly the later one used it. */
export function canProve( id, before, after ) {

	return !! ( id && before && after && before.prompt_id && before.prompt_id === after.prompt_id && after.lesson_id === id && before.lesson_id !== id );

}

/** The prompt for a rerun with one lesson added (that run only). */
export function withLesson( prompt, lesson, P = {} ) {

	return prompt.trimEnd() + '\n\n' + fill( P.critique_lesson_add || 'Lesson to apply in this build: {text}', { text: lesson.text } );

}
