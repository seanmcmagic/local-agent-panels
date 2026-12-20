#!/usr/bin/env node
// Headless batch over the Test prompts list. Each prompt is one harness/run.mjs build; its numbers go to the same
// results store the panel's Test prompts page shows (data/test-results.jsonl, testlib.mjs).
//
//   node harness/suite.mjs --suite scenes|games|stress|local|all          (a group of examples/test-prompts.json)
//   node harness/suite.mjs --suite lighthouse,fp-maze                      (prompt ids)
//   node harness/suite.mjs --suite dataset:random:10                       (10 random dataset scenes)
//   node harness/suite.mjs --suite dataset:domain:41                       (one per domain)
//   node harness/suite.mjs --suite dataset:domain=aircraft,level=1-3:5     (filtered, then 5 at random)
//   node harness/suite.mjs --list --suite <spec>                           (show what would run, run nothing)
//   node harness/suite.mjs --import-demos                                  (add the README lighthouse runs as results)
//
// Other options go to run.mjs as they are: --base --model --context --rounds --timeout --label --record --mode.
// Without --mode each prompt uses its own mode (dataset scenes: scene); "auto" lets the model choose.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadTests, testItem, datasetQuery, parseDatasetSpec, addResult, ROOT } from '../testlib.mjs';
import { runMetrics } from '../js/run-metrics.js';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const argv = process.argv.slice( 2 );
const opt = ( k ) => { const i = argv.indexOf( '--' + k ); return i < 0 ? null : argv[ i + 1 ] && ! argv[ i + 1 ].startsWith( '--' ) ? argv[ i + 1 ] : true; };

export function metricsFromRun( dir ) {

	const l = JSON.parse( fs.readFileSync( path.join( dir, 'log.json' ), 'utf8' ) );
	const progress = fs.existsSync( path.join( dir, 'progress.md' ) ) ? fs.readFileSync( path.join( dir, 'progress.md' ), 'utf8' ) : '';
	const summary = fs.existsSync( path.join( dir, 'summary.json' ) ) ? JSON.parse( fs.readFileSync( path.join( dir, 'summary.json' ), 'utf8' ) ) : {};
	return runMetrics( { runs: l.runs || [], progress, server: l.server, settings: l.settings, wall_s: l.wall_s, objects: summary.objects?.length ?? summary.count ?? null, ok: l.ok, error: l.error } );

}

function select( spec ) {

	if ( String( spec ).startsWith( 'dataset:' ) ) return datasetQuery( parseDatasetSpec( spec ) ).rows.map( ( r ) => r.id );
	const { groups, prompts } = loadTests();
	if ( spec === 'all' ) return prompts.filter( ( p ) => ! p.local ).map( ( p ) => p.id );
	if ( groups.some( ( g ) => g.id === spec ) ) return prompts.filter( ( p ) => p.group === spec ).map( ( p ) => p.id );
	return String( spec ).split( ',' ).filter( Boolean );

}

function importDemos() {

	const dir = path.join( ROOT, 'shots', 'release-demos' );
	const names = { qwen4: 'Qwen 4', nemochonk: 'NemoChonk', muse: 'Muse' };
	for ( const [ key, label ] of Object.entries( names ) ) {

		const m = path.join( dir, `lighthouse_${ key }_metrics.json` );
		if ( ! fs.existsSync( m ) ) { console.log( 'missing ' + m ); continue; }
		const x = JSON.parse( fs.readFileSync( m, 'utf8' ) );
		const rel = ( f ) => path.relative( ROOT, path.join( dir, f ) ).replace( /\\/g, '/' );
		const row = addResult( {
			prompt_id: 'lighthouse', title: 'Lighthouse at sunset', label, model: x.model, mode: 'scene', budget: x.context_budget, source: 'release demo 2026-12-19',
			finished: !! x.ok && ! x.error, error: x.error, wall_s: x.wall_s, rounds: x.rounds, round_cap: x.round_cap, tool_calls: x.tool_calls, tool_errors: x.tool_errors,
			decode_tok_s: x.decode_tok_s_median, prefill_tok_s: x.prefill_tok_s_median, completion_tokens: x.completion_tokens, stages: x.stages, objects: x.objects,
			at: '2026-12-19T19:00:00.000Z', files: { clip: rel( `lighthouse_${ key }.mp4` ), render: rel( `lighthouse_${ key }.png` ), panel: rel( `lighthouse_${ key }_panel.png` ) },
		}, path.join( dir, `lighthouse_${ key }.png` ) );
		console.log( 'imported ' + label + ' ' + row.rid );

	}

}

async function main() {

	if ( opt( 'import-demos' ) ) return importDemos();
	const spec = opt( 'suite' );
	if ( ! spec || spec === true ) throw new Error( 'pass --suite <group | ids | dataset:filter:n>' );
	const ids = select( spec );
	const items = ids.map( ( id ) => testItem( id ) ).filter( Boolean );
	if ( opt( 'list' ) ) { for ( const it of items ) console.log( `${ it.id }\t${ it.mode || '-' }\t${ it.title }` ); console.log( items.length + ' prompts' ); return; }
	const stamp = new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 );
	const pass = [ 'base', 'model', 'context', 'rounds', 'timeout', 'label', 'size' ].flatMap( ( k ) => opt( k ) && opt( k ) !== true ? [ '--' + k, opt( k ) ] : [] );
	if ( opt( 'record' ) ) pass.push( '--record' );
	if ( opt( 'thinking' ) ) pass.push( '--thinking' );
	const summary = [];
	for ( const [ i, it ] of items.entries() ) {

		const out = path.join( ROOT, 'out', `suite-${ stamp }`, it.id.replace( /[^\w-]+/g, '_' ) );
		fs.mkdirSync( out, { recursive: true } );
		const desc = path.join( out, 'prompt.txt' );
		fs.writeFileSync( desc, it.text );
		const mode = opt( 'mode' ) && opt( 'mode' ) !== true ? opt( 'mode' ) : it.mode || 'auto';
		console.log( `[${ i + 1 }/${ items.length }] ${ it.id } (${ mode }) ...` );
		const r = spawnSync( process.execPath, [ path.join( HERE, 'run.mjs' ), '--descriptor', desc, '--out', out, '--mode', mode, ...pass ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } );
		let m = null;
		try { m = metricsFromRun( out ); } catch ( e ) { m = { finished: false, error: 'no log: ' + ( r.stderr || r.stdout || '' ).slice( - 300 ) }; }
		const row = addResult( {
			prompt_id: it.id, title: it.title, mode, ...m, label: opt( 'label' ) !== true ? opt( 'label' ) : null, source: 'suite ' + spec,
			run_dir: path.relative( ROOT, out ).replace( /\\/g, '/' ), files: { render: path.relative( ROOT, path.join( out, 'render.png' ) ).replace( /\\/g, '/' ), panel: path.relative( ROOT, path.join( out, 'panel.png' ) ).replace( /\\/g, '/' ), ...( fs.existsSync( path.join( out, 'demo.mp4' ) ) ? { clip: path.relative( ROOT, path.join( out, 'demo.mp4' ) ).replace( /\\/g, '/' ) } : {} ) },
		}, fs.existsSync( path.join( out, 'render.png' ) ) ? path.join( out, 'render.png' ) : null );
		summary.push( { id: it.id, finished: row.finished, rounds: row.rounds, wall_s: row.wall_s, stages: row.stages, tool_errors: row.tool_errors, decode_tok_s: row.decode_tok_s } );
		console.log( '   ' + JSON.stringify( summary.at( - 1 ) ) );

	}
	console.log( JSON.stringify( { suite: spec, prompts: items.length, finished: summary.filter( ( s ) => s.finished ).length } ) );

}

if ( process.argv[ 1 ] && path.resolve( process.argv[ 1 ] ) === fileURLToPath( import.meta.url ) ) main().catch( ( e ) => { console.error( e.message || e ); process.exit( 1 ); } );
