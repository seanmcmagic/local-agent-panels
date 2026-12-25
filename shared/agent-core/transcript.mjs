// A run saved as a transcript: the prompt, the plan, every round's reply and tool rows with short results, and what
// the scripted checks found. Engine-neutral: any panel whose runs look like { request, rounds: [ { content, tools } ] }
// can use it. Everything goes through the same scrub as share cards (keys, paths, user and machine names).
//
//   buildTranscript( { run, plan, model, engine, panel }, { secrets, words } ) -> object (already scrubbed)
//   transcriptMarkdown( t )                                                   -> the same as readable Markdown
//   writeTranscript( parent, id, t )                                          -> { dir } (transcript.json + transcript.md)
import fs from 'node:fs';
import path from 'node:path';
import { scrub, slug } from './share-card.mjs';

export const TRANSCRIPT = { ARGS: 6000, RESULT: 1200, TEXT: 8000, PLAN: 8000, ROUNDS: 400 };
const cut = ( s, n ) => { const t = String( s ?? '' ); return t.length > n ? t.slice( 0, n ) + ` ... (${ t.length - n } more characters)` : t; };

/** A safe folder name for a run: its start time and the first words of the prompt. */
export function runId( started, request ) {

	const d = new Date( started || Date.now() ), t = isNaN( d ) ? new Date() : d;
	return t.toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-' + slug( request ).slice( 0, 40 );

}

/** Clean every text in v, unpacked: in packed JSON a line break before "//" reads like a network path, and code came out as "<path>". */
function clean( v, secrets, words ) {

	if ( Array.isArray( v ) ) return v.map( ( x ) => clean( x, secrets, words ) );
	if ( v && typeof v === 'object' ) return Object.fromEntries( Object.entries( v ).map( ( [ k, x ] ) => [ k, clean( x, secrets, words ) ] ) );
	return typeof v === 'string' ? scrub( v, secrets, words ) : v;

}

export function buildTranscript( { run = {}, plan = '', model = '', engine = '', panel = '' } = {}, { secrets = [], words = [] } = {} ) {

	const text = ( v ) => { // what a tool got and gave: cleaned unpacked, stored packed

		let o = v; if ( typeof v === 'string' ) try { o = JSON.parse( v ); } catch { return scrub( v, secrets, words ); }
		return o && typeof o === 'object' ? scrub( JSON.stringify( clean( o, secrets, words ) ), secrets, words, { paths: false } ) : scrub( v, secrets, words );

	};
	const rounds = ( run.rounds || [] ).slice( 0, TRANSCRIPT.ROUNDS ).map( ( r, i ) => ( {
		n: i + 1, model_s: r.model_s,
		...( r.content ? { reply: cut( r.content, TRANSCRIPT.TEXT ) } : {} ),
		...( r.plan_first ? { note: 'sent back to write the plan first' } : {} ),
		tools: ( r.tools || [] ).map( ( t ) => ( { name: t.name, s: t.s, args: cut( text( t.args ?? {} ), TRANSCRIPT.ARGS ), result: cut( text( t.result ), TRANSCRIPT.RESULT ),
			...( t.findings ? { findings: t.findings } : {} ) } ) ),
	} ) );
	const t = {
		format: 'local-agent-panels/run-transcript@1', panel, engine, model: String( model || '' ).split( /[\\/]/ ).pop(),
		started: run.started || null, saved: new Date().toISOString(), finished: run.total_s != null, ok: !! run.ok, total_s: run.total_s ?? null,
		prompt: cut( run.request, TRANSCRIPT.TEXT ), ...( run.attachments?.length ? { attachments: run.attachments.map( ( a ) => a.name ) } : {} ),
		plan: cut( plan, TRANSCRIPT.PLAN ), rounds,
		...( run.error ? { error: cut( String( run.error ).split( '\n' )[ 0 ], 600 ) } : {} ),
	};
	return JSON.parse( scrub( JSON.stringify( { ...clean( { ...t, rounds: [] }, secrets, words ), rounds: rounds.map( ( r ) => ( { ...clean( { ...r, tools: [] }, secrets, words ), tools: r.tools.map( ( c ) => ( c.findings ? { ...c, findings: clean( c.findings, secrets, words ) } : c ) ) } ) ) } ), secrets, words, { paths: false } ) );

}

export function transcriptMarkdown( t ) {

	const L = [ `# ${ String( t.prompt || 'Run' ).split( '\n' )[ 0 ].slice( 0, 100 ) }`, '',
		[ t.model && `Model: ${ t.model }`, t.panel, t.engine, t.started && t.started.replace( 'T', ' ' ).slice( 0, 16 ), `${ t.rounds.length } rounds`, t.total_s != null ? `${ t.total_s } s` : 'still running', t.finished ? ( t.ok ? 'finished' : 'stopped' ) : '' ].filter( Boolean ).join( ' · ' ),
		'', '## Prompt', '', t.prompt || '', '' ];
	if ( t.attachments ) L.push( `Attached: ${ t.attachments.join( ', ' ) }`, '' );
	if ( t.plan ) L.push( '## Plan', '', t.plan, '' );
	L.push( '## Run', '' );
	for ( const r of t.rounds ) {

		L.push( `### Round ${ r.n }${ r.model_s != null ? ` (${ r.model_s } s)` : '' }`, '' );
		if ( r.note ) L.push( `_${ r.note }_`, '' );
		if ( r.reply ) L.push( r.reply, '' );
		for ( const c of r.tools ) {

			L.push( `- **${ c.name }** ${ '`' + c.args.replace( /`/g, "'" ).replace( /\s+/g, ' ' ).slice( 0, 300 ) + '`' }`, `  - result: ${ c.result.replace( /\s+/g, ' ' ).slice( 0, 500 ) }` );
			for ( const [ k, list ] of Object.entries( c.findings || {} ) ) for ( const f of list ) L.push( `  - ${ k }: ${ f }` );

		}
		L.push( '' );

	}
	if ( t.error ) L.push( '## Error', '', t.error, '' );
	return L.join( '\n' );

}

/** Write (or overwrite) a run's folder under parent. id is made safe here; nothing outside parent is touched. */
export function writeTranscript( parent, id, t ) {

	const safe = String( id || '' ).replace( /[^A-Za-z0-9_-]/g, '-' ).replace( /^-+/, '' ).slice( 0, 80 );
	if ( ! safe ) throw new Error( 'a run id is needed' );
	const dir = path.join( parent, safe );
	fs.mkdirSync( dir, { recursive: true } );
	fs.writeFileSync( path.join( dir, 'transcript.json' ), JSON.stringify( t, null, 1 ) );
	fs.writeFileSync( path.join( dir, 'transcript.md' ), transcriptMarkdown( t ) );
	return { dir, id: safe };

}
