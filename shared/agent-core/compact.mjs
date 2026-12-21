// Context budget and auto-compaction for the agent panels. App-independent, no dependencies:
// runs in a browser page or in Node. Python / C# panels port the same steps (see README.md)
// and read their text from prompts.json, so every panel compacts the same way.

export const AUTO_CAP = 262144; // "Auto" never plans for more than this, however big the server's window is
export const PRESETS = [
	{ id: 'auto', label: 'Auto', tokens: null },          // the server's own context window (up to AUTO_CAP); Medium when the server does not say
	{ id: 'small', label: 'Small', tokens: 32768 },
	{ id: 'medium', label: 'Medium', tokens: 65536 },   // default: room for a whole game build, keeps VRAM for the viewport
	{ id: 'large', label: 'Large', tokens: 131072 },
	{ id: 'max', label: 'Max', tokens: Infinity },      // whatever the server was started with
];
export const DEFAULT_PRESET = 'medium';
export const COMPACT_AT = 0.75;

/** The working budget: the preset, never more than the server's own window. "auto" follows the server's window. */
export function contextBudget( presetId, serverCtx ) {

	if ( presetId === 'auto' ) return serverCtx > 0 ? Math.min( serverCtx, AUTO_CAP ) : PRESETS.find( ( x ) => x.id === 'medium' ).tokens;
	const server = serverCtx > 0 ? serverCtx : Infinity;
	const asNumber = + presetId; // a plain token count works too (tests use small ones)
	const p = PRESETS.find( ( x ) => x.id === presetId ) || ( asNumber > 0 ? { tokens: asNumber } : PRESETS.find( ( x ) => x.id === DEFAULT_PRESET ) );
	const t = Math.min( p.tokens, server );
	return Number.isFinite( t ) ? t : 0; // 0 = unknown: no compaction

}

export function shouldCompact( usedTokens, budget, at = COMPACT_AT ) {

	return budget > 0 && usedTokens >= budget * at;

}

/** Stages done / total from a progress note's "[x]" / "[ ]" lines. */
export function stageCount( progress = '' ) {

	const done = ( progress.match( /^\s*[-*\d.)]*\s*\[[xX]\]/gm ) || [] ).length;
	const open = ( progress.match( /^\s*[-*\d.)]*\s*\[ \]/gm ) || [] ).length;
	return { done, total: done + open };

}

// Stage-stall guard (LESSONS.md #10): rounds spent with no new [x] in the progress note. Same as compact.py stage_stall.
export const STAGE_WARN_AT = 25;   // rounds on one stage before the model is told to change approach (prompts.json stage_stall)
export const STAGE_STOP_AT = 50;   // rounds on one stage before the panel stops the turn and asks the user (stage_stall_notice)

/**
 * Call once per tool round with the current progress note and an object the caller keeps for the whole request.
 * Returns 'ok', 'warn' (once per stage) or 'stop'. Only a newly ticked stage resets it: rewording the note does not.
 */
export function stageStall( progress, guard, roundNo, warnAt = STAGE_WARN_AT, stopAt = STAGE_STOP_AT ) {

	const { done, total } = stageCount( progress );
	if ( total === 0 ) return 'ok';
	if ( guard.done !== done ) { Object.assign( guard, { done, since: roundNo, warned: false } ); return 'ok'; }
	const n = roundNo - ( guard.since ?? roundNo );
	guard.rounds = n;
	if ( n >= stopAt ) return 'stop';
	if ( n >= warnAt && ! guard.warned ) { guard.warned = true; return 'warn'; }
	return 'ok';

}

/** {n}, {stage}, {total} for the stage_stall sentences. */
export function stallVars( progress, guard ) {

	const { done, total } = stageCount( progress );
	return { n: guard.rounds || 0, stage: Math.min( done + 1, total ), total };

}

const clip = ( s, n ) => ( s = String( s ?? '' ) ).length > n ? s.slice( 0, n - 1 ) + '…' : s;

/**
 * The compacted history: the system prompt and ONE user message that carries everything needed
 * to go on. One user message keeps the chat format valid (no orphaned tool results).
 * @param {object} o
 * @param {string} o.system           system prompt
 * @param {string} o.request          the user's original request (first message of the task)
 * @param {string} [o.progress]       the agent's progress note
 * @param {string} [o.state]          app state summary (scene graph, open files, …), already short
 * @param {string[]} [o.recent]       the last few tool results, newest last
 * @param {object} o.text             prompts.json
 * @param {'compacted'|'continue'} [o.kind]
 */
export function compactMessages( { system, request, progress, state, recent = [], text, kind = 'compacted' } ) {

	const parts = [
		kind === 'continue' ? text.continue_header : text.compacted_header,
		'', text.original_request, clip( request, 6000 ),
		'', text.progress_heading, progress?.trim() ? clip( progress, 6000 ) : text.no_progress,
	];
	if ( state ) parts.push( '', text.state_heading, clip( state, 8000 ) );
	if ( recent.length ) parts.push( '', text.recent_heading, ...recent.slice( - 3 ).map( ( r ) => '- ' + clip( r, 800 ) ) );
	parts.push( '', text.continue_line );
	return [ { role: 'system', content: system }, { role: 'user', content: parts.join( '\n' ) } ];

}

/** One line for the user, in plain words. */
export function compactNotice( progress, kind = 'compacted' ) {

	const { done, total } = stageCount( progress );
	const where = total ? `stage ${ Math.min( done + 1, total ) } of ${ total }` : 'where it left off';
	return kind === 'continue' ? `New session, continuing from ${ where }.` : `Compacted the conversation, continuing from ${ where }.`;

}

/** Fill {name} placeholders in a prompts.json sentence. */
export function fillText( template, vars = {} ) {

	return String( template ).replace( /\{(\w+)\}/g, ( m, k ) => ( k in vars ? String( vars[ k ] ) : m ) );

}
