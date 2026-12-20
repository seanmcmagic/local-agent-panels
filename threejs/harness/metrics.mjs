#!/usr/bin/env node
// One line of numbers from a harness run folder: node harness/metrics.mjs out/<run>/
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[ 2 ];
const l = JSON.parse( fs.readFileSync( path.join( dir, 'log.json' ), 'utf8' ) );
const rounds = l.runs.flatMap( ( r ) => r.rounds || [] );
const t = rounds.map( ( r ) => r.timings ).filter( Boolean );
const med = ( a ) => { a = a.filter( ( x ) => x > 0 ).sort( ( x, y ) => x - y ); return a.length ? Math.round( a[ a.length >> 1 ] ) : null; };
const sum = ( a ) => a.reduce( ( n, x ) => n + ( x || 0 ), 0 );
const decode = med( t.map( ( x ) => x.predicted_per_second ) );
const prefill = med( t.filter( ( x ) => x.prompt_n >= 256 ).map( ( x ) => x.prompt_per_second ) );
const last = l.runs.at( - 1 ) || {};
const progress = fs.existsSync( path.join( dir, 'progress.md' ) ) ? fs.readFileSync( path.join( dir, 'progress.md' ), 'utf8' ) : '';
const stages = ( progress.match( /^\s*(?:[-*] )?\[[ xX]\]/gm ) || [] ).length;
const ticked = ( progress.match( /^\s*(?:[-*] )?\[[xX]\]/gm ) || [] ).length;
const out = {
	model: l.server?.model, ok: l.ok, error: l.error || null, wall_s: l.wall_s, rounds: l.rounds, round_cap: l.settings?.rounds,
	tool_calls: l.tool_calls, tool_errors: l.tool_errors, context_budget: l.context?.budget, server_ctx: l.server?.ctx,
	decode_tok_s_median: decode, prefill_tok_s_median: prefill, completion_tokens: sum( t.map( ( x ) => x.predicted_n ) ),
	stages: `${ ticked }/${ stages }`, compactions: ( l.compactions || [] ).length, cutoffs: sum( l.runs.map( ( r ) => r.cutoffs || 0 ) ),
	stage_stall: last.stage_stall_stopped ? 'stopped at ' + last.stage_stall_stopped : last.stage_stall_warned ? 'warned at ' + last.stage_stall_warned : 'none',
	objects: JSON.parse( fs.readFileSync( path.join( dir, 'summary.json' ), 'utf8' ) ).objects?.length ?? null,
};
console.log( JSON.stringify( out ) );
