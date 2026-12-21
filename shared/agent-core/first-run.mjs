// First-run model setup for Node-served panels (three.js and its desktop app). No dependencies.
// The Python twin is first_run.py (Blender, Unreal); keep them in step.
//   loadProviders(dir)  providers.json with providers.local.json's presets first (the local file is optional)
//   gpuInfo()           { name, vram_gb } of the first NVIDIA card via nvidia-smi, or null
//   tierFor(p, gb)      the providers.json recommendation row for that much VRAM
//   demoReply(s, body)  the scripted demo model's next message (demo-scripts.json)
//   gpuLock(dir)        who holds the shared GPU lock file, if this PC has one (see readGpuLock)
// The browser does the detecting itself (through the server's /llm proxy), so the order lives in providers.json.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const readJSON = ( f, fallback ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ) ); } catch { return fallback; } };

export function loadProviders( dir ) {

	const d = readJSON( path.join( dir, 'providers.json' ), { presets: [], detect_order: [], tiers: [], apps: [] } );
	const lp = readJSON( path.join( dir, 'providers.local.json' ), {} )?.presets || [];
	const ids = new Set( lp.map( ( p ) => p.id ) );
	d.presets = [ ...lp, ...d.presets.filter( ( p ) => ! ids.has( p.id ) ) ];
	d.detect_order = [ ...lp.map( ( p ) => p.id ), ...d.detect_order.filter( ( i ) => ! ids.has( i ) ) ];
	d.has_local = lp.length > 0;
	return d;

}

/**
 * This computer's own view of the tuned-model list (model-profiles.local.json, gitignored): `order` (profile ids,
 * first is the daily pick) and a `label` per model. The shared list itself stays as it is.
 */
export function localProfiles( data, local ) {

	const models = ( data?.models || [] ).map( ( m ) => ( typeof local?.models?.[ m.id ]?.label === 'string' ? { ...m, label: local.models[ m.id ].label } : m ) );
	const order = Array.isArray( local?.order ) ? local.order.map( String ) : [];
	const rank = ( m ) => { const i = order.indexOf( m.id ); return i < 0 ? order.length : i; };
	return { ...data, models: models.map( ( m, i ) => [ m, i ] ).sort( ( a, b ) => rank( a[ 0 ] ) - rank( b[ 0 ] ) || a[ 1 ] - b[ 1 ] ).map( ( x ) => x[ 0 ] ) };

}

let gpuCache;
export function gpuInfo() {

	if ( gpuCache !== undefined ) return Promise.resolve( gpuCache );
	return new Promise( ( resolve ) => {

		execFile( 'nvidia-smi', [ '--query-gpu=name,memory.total', '--format=csv,noheader,nounits' ], { timeout: 5000, windowsHide: true }, ( err, out ) => {

			const [ name, mib ] = ( err ? '' : String( out ).trim().split( /\r?\n/ )[ 0 ] || '' ).split( ',' ).map( ( s ) => s.trim() );
			gpuCache = name && + mib ? { name, vram_gb: Math.round( + mib / 1024 ) } : null;
			resolve( gpuCache );

		} );

	} );

}

export function tierFor( providers, gb ) {

	return gb == null ? null : ( providers.tiers || [] ).find( ( t ) => t.min_gb <= gb && gb <= t.max_gb ) || null;

}

/** The next message of the scripted demo. Steps count from the previous run's final reply, so the panel's own
 *  mid-run user messages (viewport images, reminders) never restart the script. */
export function demoReply( script, body ) {

	const msgs = body.messages || [];
	const last = msgs.at( -1 );
	const lastText = typeof last?.content === 'string' ? last.content : '';
	if ( /^Do not use tools\. Suggest/.test( lastText ) ) return { role: 'assistant', content: JSON.stringify( script.followups || [] ) };
	if ( body.tool_choice === 'none' || ! body.tools?.length ) return { role: 'assistant', content: script.steps.findLast?.( ( s ) => s[ 0 ] === 'progress' )?.[ 1 ].text || 'Scripted demo.' };
	let lastFinal = - 1;
	msgs.forEach( ( m, i ) => { if ( m.role === 'assistant' && ! m.tool_calls?.length ) lastFinal = i; } );
	const n = msgs.slice( lastFinal + 1 ).filter( ( m ) => m.role === 'assistant' && m.tool_calls?.length ).length;
	if ( n < script.steps.length ) {

		const [ name, args ] = script.steps[ n ];
		return { role: 'assistant', content: '', tool_calls: [ { id: 'demo' + n, type: 'function', function: { name, arguments: JSON.stringify( args ) } } ] };

	}

	return { role: 'assistant', content: script.reply || '' };

}

/** Answer /demo/v1/* and /demo/props for the scripted demo. Returns false when `sub` is not a demo path. */
export function demoRoute( dir, app, sub, body ) {

	const all = readJSON( path.join( dir, 'demo-scripts.json' ), {} );
	const script = all[ app ] || { steps: [], reply: '' };
	const id = all.model_id || 'demo-scripted';
	if ( sub.startsWith( '/v1/models' ) ) return { data: [ { id, meta: { n_ctx: 32768 } } ] };
	if ( sub.startsWith( '/props' ) ) return { modalities: { vision: false }, default_generation_settings: { n_ctx: 32768 } };
	if ( sub.startsWith( '/v1/chat/completions' ) ) {

		const msg = demoReply( script, body || {} );
		return { model: id, choices: [ { index: 0, message: msg, finish_reason: msg.tool_calls ? 'tool_calls' : 'stop' } ], usage: { prompt_tokens: 1800, completion_tokens: 60 } };

	}

	return false;

}

// "Waiting for the GPU": some PCs share one GPU between several jobs through a lock file holding one line,
// "<holder> <since>" (absent = free). Its path comes from AGENT_GPU_LOCK or providers.local.json's "gpu_lock";
// without either the panels never show the note. Returns { configured, held, holder, since }.
export function gpuLock( dir ) {

	const file = process.env.AGENT_GPU_LOCK || readJSON( path.join( dir, 'providers.local.json' ), {} )?.gpu_lock;
	if ( ! file ) return { configured: false, held: false };
	let line = '';
	try { line = fs.readFileSync( file, 'utf8' ).trim().split( /\r?\n/ )[ 0 ] || ''; } catch { return { configured: true, held: false }; }
	if ( ! line ) return { configured: true, held: false };
	const [ holder, ...rest ] = line.split( /\s+/ );
	return { configured: true, held: true, holder, since: rest.join( ' ' ) };

}
