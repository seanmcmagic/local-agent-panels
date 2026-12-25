// "Share this build": one build card folder per build (card.json + picture.jpg [+ clip.mp4] [+ run-log.json]).
// The format is gallery/FORMAT.md. No dependencies; the Python twin is share_card.py (Blender, Unreal). Keep them in step.
//   buildCard(input)        the card from an allow-list of fields: nothing else from the panel's settings gets in
//   runNumbers(run)         rounds, seconds, tool calls, errors, fixes, guides read, from one run of the agent loop
//   scrub(text, secrets, words)  machine paths, API keys, the given secrets and private words replaced by placeholders
//   leaks(obj, secrets)     what scrub would still find (an empty list = clean); a card with any is not written
//   writeCard(dir, card, files)  writes the folder; refuses if leaks() finds anything
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FORMAT = 'local-agent-panels/build-card@1';
const readJSON = ( f, fallback ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ) ); } catch { return fallback; } };

/** Words that must never leave this PC: the user name, the home folder, the host name, and the private words a
 *  providers.local.json lists under share_private ([] when there is none). */
export function privateWords( dir ) {

	const w = [ os.userInfo().username, os.hostname(), os.homedir() ];
	const local = dir ? readJSON( path.join( dir, 'providers.local.json' ), {} ) : {};
	return [ ...w, ...( local.share_private || [] ) ].filter( ( x ) => x && String( x ).length >= 3 );

}

const KEY_RES = [
	/sk-ant-[A-Za-z0-9_-]{10,}/g, /sk-(?:proj-)?[A-Za-z0-9_-]{16,}/g, /\bAIza[0-9A-Za-z_-]{20,}/g, /\bhf_[A-Za-z0-9]{20,}/g,
	/\bgh[pousr]_[A-Za-z0-9]{20,}/g, /\bxai-[A-Za-z0-9]{20,}/g, /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
	/("?(?:api[_-]?key|authorization|x-api-key|token|secret|password)"?\s*[:=]\s*)"[^"]{6,}"/gi,
];
const PATH_RES = [ /\b[A-Za-z]:[\\/](?:[^\s"'<>|*?]+)/g, /(?:^|[\s"'(])(\/(?:Users|home|root|mnt|Volumes|var|tmp)\/[^\s"')]+)/g, /\\\\[A-Za-z0-9._-]+\\[^\s"']+/g ];
const esc = ( s ) => String( s ).replace( /[.*+?^${}()|[\]\\]/g, '\\$&' );

export function scrub( text, secrets = [], words = [], { paths = true } = {} ) {

	let s = String( text ?? '' );
	for ( const k of secrets.filter( ( x ) => x && String( x ).length >= 6 ) ) s = s.split( String( k ) ).join( '<key>' );
	for ( const re of KEY_RES ) s = s.replace( re, ( m, pre ) => typeof pre === 'string' && pre && m.startsWith( pre ) ? pre + '"<key>"' : '<key>' );
	if ( paths ) for ( const re of PATH_RES ) s = s.replace( re, ( m, inner ) => typeof inner === 'string' ? m.replace( inner, '<path>' ) : '<path>' );
	for ( const w of [ ...words ].sort( ( a, b ) => String( b ).length - String( a ).length ) ) s = s.replace( new RegExp( esc( w ), 'gi' ), '<name>' );
	return s;

}

/** Everything in obj (any depth) that looks like a key or a path, or contains a private word. */
export function leaks( obj, words = [], secrets = [] ) {

	const text = typeof obj === 'string' ? obj : JSON.stringify( obj );
	const out = [];
	for ( const k of secrets.filter( ( x ) => x && String( x ).length >= 6 ) ) if ( text.includes( String( k ) ) ) out.push( 'a saved API key' );
	for ( const re of [ ...KEY_RES, ...PATH_RES ] ) for ( const m of text.matchAll( new RegExp( re.source, re.flags ) ) ) out.push( 'looks like a key or path: ' + m[ 0 ].slice( 0, 12 ) + '…' );
	for ( const w of words ) {

		const v = String( w ).replace( /\\/g, '\\\\' ); // as JSON.stringify writes it
		if ( new RegExp( esc( w ), 'i' ).test( text ) || ( v !== w && text.toLowerCase().includes( v.toLowerCase() ) ) ) out.push( 'a private word (' + String( w ).slice( 0, 2 ) + '…)' );

	}

	return [ ...new Set( out ) ];

}

/** The numbers a card shows, from one run of the agent loop ({ rounds: [{ model_s, tools: [{ name, s, result }] }], total_s }). */
export function runNumbers( run = {}, { guideTools = [ 'guide', 'skill', 'docs' ] } = {} ) {

	const rounds = run.rounds || [];
	const tools = rounds.flatMap( ( r ) => r.tools || [] );
	const failed = ( t ) => /^Tool failed|^Error\b|"error"\s*:/i.test( String( t.result || '' ) ) || t.ok === false;
	let fixes = 0;
	tools.forEach( ( t, i ) => { if ( failed( t ) && tools.slice( i + 1 ).some( ( u ) => u.name === t.name && ! failed( u ) ) ) fixes ++; } );
	const sum = ( a ) => a.reduce( ( n, x ) => n + ( + x || 0 ), 0 );
	return {
		rounds: rounds.length,
		seconds: run.total_s != null ? Math.round( run.total_s ) : Math.round( sum( rounds.map( ( r ) => r.model_s ) ) + sum( tools.map( ( t ) => t.s ) ) ),
		tool_calls: tools.length,
		errors: tools.filter( failed ).length,
		fixes,
		guides_read: tools.filter( ( t ) => guideTools.includes( t.name ) ).length,
	};

}

const pick = ( o, keys ) => Object.fromEntries( keys.filter( ( k ) => o?.[ k ] != null && o[ k ] !== '' ).map( ( k ) => [ k, o[ k ] ] ) );
const str = ( v, n = 200 ) => v == null ? null : String( v ).slice( 0, n );
const num = ( v ) => Number.isFinite( + v ) && v !== null && v !== '' ? + v : null;

/**
 * input: { title, prompt, engine: {name, version}, panel: {name, version}, model: {name, where: 'local'|'cloud',
 * provider, settings: {context, thinking, temperature, preset, reasoning}}, numbers: runNumbers(), objects,
 * hardware: {gpu, vram_gb, ram_gb}, credits: [{what, license, source}], notes, files: {picture, clip, run_log} }
 * Only these fields are copied, each trimmed and type-checked; hardware only for local runs.
 */
export function buildCard( input = {}, date = new Date(), { secrets = [], words = [] } = {} ) {

	const where = input.model?.where === 'cloud' ? 'cloud' : 'local';
	const s = input.model?.settings || {};
	const card = {
		format: FORMAT,
		title: str( input.title, 80 ) || 'Untitled build',
		prompt: str( input.prompt, 4000 ) || '',
		date: date.toISOString().slice( 0, 10 ),
		engine: { name: str( input.engine?.name, 40 ), version: str( input.engine?.version, 40 ) },
		panel: { name: str( input.panel?.name, 40 ), version: str( input.panel?.version, 20 ) },
		model: {
			name: str( input.model?.name, 80 ) || 'unknown model', where, provider: str( input.model?.provider, 40 ),
			settings: pick( { context: num( s.context ), thinking: typeof s.thinking === 'boolean' ? s.thinking : null, temperature: num( s.temperature ), preset: str( s.preset, 20 ), reasoning: str( s.reasoning, 20 ) },
				[ 'context', 'thinking', 'temperature', 'preset', 'reasoning' ] ),
		},
		numbers: { ...pick( Object.fromEntries( Object.entries( input.numbers || {} ).map( ( [ k, v ] ) => [ k, num( v ) ] ) ), [ 'rounds', 'seconds', 'tool_calls', 'errors', 'fixes', 'guides_read' ] ), ...( num( input.objects ) != null ? { objects: num( input.objects ) } : {} ) },
		...( where === 'local' && input.hardware ? { hardware: pick( { gpu: str( input.hardware.gpu, 60 ), vram_gb: num( input.hardware.vram_gb ), ram_gb: num( input.hardware.ram_gb ) }, [ 'gpu', 'vram_gb', 'ram_gb' ] ) } : {} ),
		credits: ( input.credits || [] ).slice( 0, 30 ).map( ( c ) => pick( { what: str( c.what, 120 ), license: str( c.license, 40 ), source: str( c.source, 200 ) }, [ 'what', 'license', 'source' ] ) ),
		...( input.notes ? { notes: str( input.notes, 400 ) } : {} ),
		// a critique by a reviewer model (critique.mjs), only when the user ticks "include the critique"
		...( input.critique ? { critique: critiqueField( input.critique ) } : {} ),
		files: pick( { picture: input.files?.picture || 'picture.jpg', clip: input.files?.clip || null, run_log: input.files?.run_log || null }, [ 'picture', 'clip', 'run_log' ] ),
		approved: false,
	};
	return JSON.parse( scrub( JSON.stringify( card ), secrets, words.map( ( w ) => JSON.stringify( String( w ) ).slice( 1, -1 ) ) ) );

}

/** The allow-listed part of a critique: its three parts, or its raw reply when it had no shape, and who reviewed. */
export function critiqueField( c = {} ) {

	const list = ( a, n ) => ( Array.isArray( a ) ? a : [] ).slice( 0, n ).map( ( t ) => str( t, 300 ) ).filter( Boolean );
	return pick( { worked: list( c.worked, 3 ), next: list( c.next, 2 ), guide: str( c.guide, 300 ), raw: c.ok ? null : str( c.raw, 1500 ),
		reviewer: { model: str( c.reviewer?.model, 80 ) || 'unknown', where: c.reviewer?.where === 'cloud' ? 'cloud' : 'local' }, date: str( c.at, 10 ) }, [ 'worked', 'next', 'guide', 'raw', 'reviewer', 'date' ] );

}

/** The run log for the optional "include the full run log" box: requests, model rounds and tool calls, scrubbed. */
export function runLog( runs = [], secrets = [], words = [] ) {

	return JSON.parse( scrub( JSON.stringify( runs.map( ( r ) => ( {
		request: r.request, ok: r.ok, total_s: r.total_s,
		rounds: ( r.rounds || [] ).map( ( x ) => ( { model_s: x.model_s, cutoff: x.cutoff, text: x.text ? String( x.text ).slice( 0, 4000 ) : undefined,
			tools: ( x.tools || [] ).map( ( t ) => ( { name: t.name, s: t.s, args: JSON.stringify( t.args ?? null ).slice( 0, 4000 ), result: String( t.result ?? '' ).slice( 0, 1200 ) } ) ) } ) ),
	} ) ) ), secrets, words ) );

}

export const slug = ( s ) => String( s || 'build' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 48 ) || 'build';

/** files: { 'picture.jpg': Buffer, 'clip.mp4'?: Buffer, 'run-log.json'?: object }. Returns { ok, dir } or { ok: false, leaks }. */
export function writeCard( parent, card, files = {}, { words = [], secrets = [] } = {} ) {

	const found = leaks( [ card, files[ 'run-log.json' ] ?? null ], words, secrets );
	if ( found.length ) return { ok: false, leaks: found };
	const name = `${ card.date }-${ slug( card.engine?.name ) }-${ slug( card.title ) }`;
	let dir = path.join( parent, name );
	for ( let i = 2; fs.existsSync( dir ); i ++ ) dir = path.join( parent, `${ name }-${ i }` );
	fs.mkdirSync( dir, { recursive: true } );
	fs.writeFileSync( path.join( dir, 'card.json' ), JSON.stringify( card, null, 2 ) + '\n' );
	for ( const [ f, v ] of Object.entries( files ) ) if ( v != null ) fs.writeFileSync( path.join( dir, f ), Buffer.isBuffer( v ) ? v : JSON.stringify( v, null, 1 ) );
	return { ok: true, dir, name: path.basename( dir ) };

}
