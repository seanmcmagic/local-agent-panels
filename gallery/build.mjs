// Checks every gallery/builds/<folder>/ and writes gallery/README.md and gallery/index.html, grouped by engine
// and then by model. No dependencies (Node 18+). Format: gallery/FORMAT.md.
//   node gallery/build.mjs            check, then write both files
//   node gallery/build.mjs --check    check only; exit 1 if any folder is wrong
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT, leaks, privateWords } from '../shared/agent-core/share-card.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const BUILDS = path.join( HERE, 'builds' );
const CHECK_ONLY = process.argv.includes( '--check' );
const MB = 1024 * 1024;
const words = privateWords( path.join( HERE, '..', 'shared', 'agent-core' ) );

const problems = [];
const entries = [];
for ( const name of fs.existsSync( BUILDS ) ? fs.readdirSync( BUILDS ).sort() : [] ) {

	const dir = path.join( BUILDS, name );
	if ( ! fs.statSync( dir ).isDirectory() ) continue;
	const bad = ( m ) => problems.push( `${ name }: ${ m }` );
	let card;
	try { card = JSON.parse( fs.readFileSync( path.join( dir, 'card.json' ), 'utf8' ) ); } catch ( e ) { bad( 'card.json missing or not JSON' ); continue; }
	if ( card.format !== FORMAT ) bad( `format is not ${ FORMAT }` );
	for ( const k of [ 'title', 'prompt', 'date', 'engine', 'model', 'numbers', 'files' ] ) if ( card[ k ] == null ) bad( `no ${ k }` );
	const allowed = [ 'format', 'title', 'prompt', 'date', 'engine', 'panel', 'model', 'numbers', 'hardware', 'credits', 'notes', 'critique', 'files', 'approved' ];
	for ( const k of Object.keys( card ) ) if ( ! allowed.includes( k ) ) bad( `field "${ k }" is not in the format` );
	if ( ! [ 'local', 'cloud' ].includes( card.model?.where ) ) bad( 'model.where must be local or cloud' );
	if ( card.model?.where === 'cloud' && card.hardware ) bad( 'a cloud run carries no hardware' );
	if ( ! /^\d{4}-\d{2}-\d{2}$/.test( card.date || '' ) ) bad( 'date is not YYYY-MM-DD' );
	const pic = path.join( dir, card.files?.picture || 'picture.jpg' );
	if ( ! fs.existsSync( pic ) ) bad( 'no picture' ); else if ( fs.statSync( pic ).size > 1.5 * MB ) bad( 'picture over 1.5 MB' );
	if ( card.files?.clip ) { const c = path.join( dir, card.files.clip ); if ( ! fs.existsSync( c ) ) bad( 'clip named but missing' ); else if ( fs.statSync( c ).size > 6 * MB ) bad( 'clip over 6 MB' ); }
	const log = card.files?.run_log && path.join( dir, card.files.run_log );
	const found = leaks( [ card, log && fs.existsSync( log ) ? fs.readFileSync( log, 'utf8' ) : null ], words );
	if ( found.length ) bad( 'leak check: ' + found.join( '; ' ) );
	for ( const f of fs.readdirSync( dir ) ) if ( ! [ 'card.json', card.files?.picture, card.files?.clip, card.files?.run_log ].includes( f ) ) bad( `unexpected file ${ f }` );
	entries.push( { name, card } );

}

if ( problems.length ) { console.error( problems.map( ( p ) => '  ' + p ).join( '\n' ) ); }
console.log( `${ entries.length } build(s), ${ problems.length } problem(s)` );
if ( CHECK_ONLY || problems.length ) process.exit( problems.length ? 1 : 0 );

// ------------------------------------------------------------------ write
const ENGINE_ORDER = [ 'three.js', 'Blender', 'Unity', 'Unreal' ];
const byEngine = ( list ) => {

	const g = new Map();
	for ( const e of list ) {

		const eng = e.card.engine?.name || 'other', mod = e.card.model?.name || 'unknown model';
		if ( ! g.has( eng ) ) g.set( eng, new Map() );
		if ( ! g.get( eng ).has( mod ) ) g.get( eng ).set( mod, [] );
		g.get( eng ).get( mod ).push( e );

	}

	return [ ...g ].sort( ( a, b ) => ( ENGINE_ORDER.indexOf( a[ 0 ] ) + 99 ) % 99 - ( ENGINE_ORDER.indexOf( b[ 0 ] ) + 99 ) % 99 || a[ 0 ].localeCompare( b[ 0 ] ) );

};
const nums = ( n = {} ) => [ n.rounds != null && `${ n.rounds } rounds`, n.seconds != null && `${ n.seconds } s`, n.tool_calls != null && `${ n.tool_calls } tool calls`,
	n.errors != null && `${ n.errors } error${ n.errors === 1 ? '' : 's' }`, n.fixes ? `${ n.fixes } fixed` : null, n.guides_read ? `${ n.guides_read } guide${ n.guides_read === 1 ? "" : "s" } read` : null, n.objects != null && `${ n.objects } objects` ].filter( Boolean ).join( ' · ' );
const where = ( c ) => c.model.where === 'cloud' ? `cloud (${ c.model.provider || '?' })` : `local (${ c.model.provider || '?' })`;
const hw = ( c ) => c.model.where === 'local' && c.hardware ? [ c.hardware.gpu, c.hardware.vram_gb && `${ c.hardware.vram_gb } GB`, c.hardware.ram_gb && `${ c.hardware.ram_gb } GB RAM` ].filter( Boolean ).join( ', ' ) : '';
const engineV = ( c ) => [ c.engine?.name, c.engine?.version ].filter( Boolean ).join( ' ' );
const credits = ( c ) => ( c.credits || [] ).map( ( x ) => `${ x.what } (${ x.license }${ x.source ? ', ' + x.source : '' })` ).join( '; ' );

const approved = entries.filter( ( e ) => e.card.approved === true ), waiting = entries.filter( ( e ) => e.card.approved !== true );
const mdSection = ( list ) => byEngine( list ).map( ( [ eng, models ] ) => `### ${ eng }\n\n` + [ ...models ].map( ( [ mod, es ] ) => `#### ${ mod }\n\n| | Build |\n|---|---|\n` + es.map( ( { name, card: c } ) => {

	const link = c.files.clip ? `builds/${ name }/${ c.files.clip }` : `builds/${ name }/${ c.files.picture }`;
	const lines = [ `**${ c.title }**${ c.files.clip ? ` · [clip](builds/${ name }/${ c.files.clip })` : '' }`, nums( c.numbers ), `${ where( c ) } · ${ engineV( c ) } · ${ c.date }`, hw( c ),
		c.files.run_log ? `[run log](builds/${ name }/${ c.files.run_log })` : '', c.critique ? `<sub>Critique by ${ c.critique.reviewer?.model || 'a reviewer' }: ${ critLine( c.critique ) }</sub>` : '', credits( c ) ? `Credits: ${ credits( c ) }` : '', c.notes ? `<sub>${ c.notes }</sub>` : '' ].filter( Boolean );
	return `| [<img src="builds/${ name }/${ c.files.picture }" width="260">](${ link }) | ${ lines.join( '<br>' ).replace( /\|/g, '\\|' ) } |`;

} ).join( '\n' ) ).join( '\n\n' ) ).join( '\n\n' );

// a critique on a card (critique.mjs, attached with the builder's approval): its three parts in one line
const critLine = ( k ) => k.worked?.length ? `worked: ${ k.worked.join( '; ' ) } · try next: ${ ( k.next || [] ).join( '; ' ) } · guide idea: ${ k.guide || '' }` : String( k.raw || '' ).slice( 0, 300 );

const md = `<!-- Generated by gallery/build.mjs from gallery/builds/*/card.json. Edit the cards, not this file. -->
# Gallery

Builds made with the panels, each with the prompt, the model and what the panel measured on that run (rounds, time,
tool calls, errors). Local runs list the PC they ran on. To add yours, press **Share this build** after a run and
follow [CONTRIBUTING.md](../CONTRIBUTING.md#submitting-a-build-to-the-gallery). Format: [FORMAT.md](FORMAT.md).

${ approved.length ? mdSection( approved ) : '_No approved builds yet._' }
${ waiting.length ? `\n## Waiting for approval\n\nNot public yet: every entry is approved by the maintainer first, and release builds leave these out.\n\n${ mdSection( waiting ) }\n` : '' }`;

const waitNote = waiting.length ? `\n_${ waiting.length } more build${ waiting.length === 1 ? ' is' : 's are' } waiting for the maintainer's approval._\n` : '';
const publicMd = md.replace( /\n## Waiting for approval[\s\S]*$/, '\n' ) + waitNote;

const esc = ( s ) => String( s ?? '' ).replace( /[&<>"]/g, ( m ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ m ] );
const htmlSection = ( list ) => byEngine( list ).map( ( [ eng, models ] ) => `<h2>${ esc( eng ) }</h2>` + [ ...models ].map( ( [ mod, es ] ) => `<h3>${ esc( mod ) }</h3><div class="grid">` + es.map( ( { name, card: c } ) => `
<figure><a href="builds/${ esc( name ) }/${ esc( c.files.clip || c.files.picture ) }"><img src="builds/${ esc( name ) }/${ esc( c.files.picture ) }" alt="${ esc( c.title ) }" loading="lazy"></a>
<figcaption><b>${ esc( c.title ) }</b>${ c.approved === true ? '' : ' <span class="wait">waiting for approval</span>' }<span class="n">${ esc( nums( c.numbers ) ) }</span>
<span>${ esc( where( c ) ) } · ${ esc( engineV( c ) ) } · ${ esc( c.date ) }</span>${ hw( c ) ? `<span>${ esc( hw( c ) ) }</span>` : '' }
<details><summary>Prompt</summary><p>${ esc( c.prompt ) }</p>${ c.notes ? `<p class="m">${ esc( c.notes ) }</p>` : '' }${ credits( c ) ? `<p class="m">Credits: ${ esc( credits( c ) ) }</p>` : '' }</details>${ c.critique ? `<details><summary>Critique by ${ esc( c.critique.reviewer?.model || 'a reviewer' ) }</summary><p class="m">${ esc( critLine( c.critique ) ) }</p></details>` : '' }</figcaption></figure>` ).join( '' ) + '</div>' ).join( '' ) ).join( '' );

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Local Agent Panels gallery</title>
<!-- Generated by gallery/build.mjs. Edit the cards, not this file. -->
<style>
:root { color-scheme: dark; --bg: #18181b; --surf: #232326; --line: #38383a; --text: #fafafa; --muted: #b4b4b5; --acc: #86b4f3; --warn: #f7be6c; }
body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.45 system-ui, "Segoe UI", sans-serif; }
main { max-width: 1180px; margin: 0 auto; padding: 28px 22px 60px; }
h1 { font-size: 26px; margin: 0 0 6px; } h2 { font-size: 20px; margin: 30px 0 4px; border-bottom: 1px solid var(--line); padding-bottom: 6px; }
h3 { font-size: 14px; color: var(--acc); font-weight: 600; margin: 16px 0 10px; } p.lead { color: var(--muted); max-width: 760px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
figure { margin: 0; background: var(--surf); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
figure img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: contain; background: #0e0e10; }
figcaption { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 3px; } figcaption span { color: var(--muted); font-size: 12.5px; }
figcaption .n { color: var(--text); } .wait { color: var(--warn) !important; font-size: 11.5px; margin-left: 6px; }
details { margin-top: 4px; } summary { cursor: pointer; color: var(--acc); font-size: 12.5px; } details p { margin: 6px 0 0; font-size: 12.5px; } .m { color: var(--muted); }
.banner { margin: 18px 0 0; padding: 8px 12px; border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); border-radius: 8px; color: var(--warn); font-size: 13px; }
</style></head><body><main>
<h1>Gallery</h1>
<p class="lead">Builds made with the Local Agent Panels: the prompt, the model, and what the panel measured on that run. Local runs list the PC they ran on. Grouped by engine, then by model.</p>
${ approved.length ? htmlSection( approved ) : '<p class="lead">No approved builds yet.</p>' }
${ waiting.length ? `<div class="banner">Waiting for approval: not public yet. Every entry is approved by the maintainer first.</div>${ htmlSection( waiting ) }` : '' }
</main></body></html>
`;

// The committed pages list approved builds only; the maintainer's review copy (gitignored) has every entry.
const publicHtml = html.replace( /<div class="banner">[\s\S]*?(?=\n<\/main>)/, waiting.length ? `<p class="lead">${ waiting.length } more build${ waiting.length === 1 ? ' is' : 's are' } waiting for the maintainer's approval.</p>` : '' );
fs.writeFileSync( path.join( HERE, 'README.md' ), publicMd );
fs.writeFileSync( path.join( HERE, 'index.html' ), publicHtml );
fs.writeFileSync( path.join( HERE, 'review.local.html' ), html );
console.log( `wrote gallery/README.md and gallery/index.html (${ approved.length } approved), and gallery/review.local.html (all ${ entries.length })` );
