// "Start" for the model picker: stop the other local models and start the chosen one. No dependencies.
//
// What a request may say: a model id (one of shared/agent-core/model-profiles.json), and nothing else. What then runs
// is decided here, from files only the user writes:
//   LM Studio (profile port 1234, or "via": "lmstudio")  its own REST API: POST /api/v1/models/load and /unload
//   Ollama    (profile port 11434, or "via": "ollama")   its own API: POST /api/generate (load, or keep_alive 0 to unload)
//   anything else (llama.cpp, Strata, ...)               the "start" and "stop" commands the user wrote for that id in
//                                                        providers.local.json: { "models": { "<id>": { "start": "...", "stop": "..." } } }
// An id with no user-written start command and no LM Studio / Ollama model is refused. Command text never comes from
// a request, a model, a tool or the page, and is never sent back to the page. Only the panel's own page on this PC
// may call the routes (handleModelStart). The shared GPU lock (AGENT_GPU_LOCK or providers.local.json gpu_lock) is
// respected: while someone holds it, nothing is stopped or started.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const readJSON = ( f, d ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ).replace( /^\uFEFF/, '' ) ); } catch { return d; } };
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

async function http( url, { method = 'GET', body, timeout = 2000 } = {} ) {

	const r = await fetch( url, { method, signal: AbortSignal.timeout( timeout ), ...( body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } : {} ) } );
	const text = await r.text();
	let json = null; try { json = JSON.parse( text ); } catch { /* not JSON */ }
	return { ok: r.ok, status: r.status, json, text };

}

export function createModelStarter( { dir, gpuLock = () => ( { held: false } ), log = () => {}, host = '127.0.0.1' } ) {

	const profiles = () => ( readJSON( path.join( dir, 'model-profiles.json' ), {} ).models || [] ).filter( ( m ) => m && typeof m.id === 'string' && Number.isInteger( m.port ) );
	const userModels = () => { const m = readJSON( path.join( dir, 'providers.local.json' ), {} ).models; return m && typeof m === 'object' ? m : {}; };
	const cmd = ( v ) => ( typeof v === 'string' && v.trim() ? v.trim() : null );
	const base = ( port ) => `http://${ host }:${ port }`;
	const viaOf = ( m ) => ( m.via === 'lmstudio' || m.via === 'ollama' ? m.via : m.port === 1234 ? 'lmstudio' : m.port === 11434 ? 'ollama' : null );

	/** How this id would be started: { how: 'command' | 'lmstudio' | 'ollama' | null, ... }. */
	function howTo( m ) {

		const u = userModels()[ m.id ] || {};
		if ( cmd( u.start ) ) return { how: 'command', start: cmd( u.start ), stop: cmd( u.stop ), cwd: typeof u.cwd === 'string' ? u.cwd : undefined, timeout: Number( u.ready_timeout_s ) > 0 ? Number( u.ready_timeout_s ) : 300 };
		const via = viaOf( m ), key = [ u.model, m.load, m.model ].find( ( x ) => typeof x === 'string' && x );
		if ( via && key ) return { how: via, key, timeout: Number( u.ready_timeout_s ) > 0 ? Number( u.ready_timeout_s ) : 300 };
		return { how: null, why: via ? `no model name is set for it (add "load" to its profile)` : 'no start command is set for it in providers.local.json' };

	}

	const up = async ( port ) => { try { await http( base( port ) + '/v1/models', { timeout: 1500 } ); return true; } catch { return false; } };
	/** Does /v1/models answer with a loaded model? */
	async function ready( port ) {

		try {

			const r = await http( base( port ) + '/v1/models', { timeout: 2500 } );
			const data = r.json?.data;
			return r.ok && Array.isArray( data ) && data.length > 0 && data.every( ( x ) => ! x?.status?.value || x.status.value === 'loaded' );

		} catch { return false; }

	}

	/** What LM Studio or Ollama has in memory on a port: [ { name, id } ]. null when the app does not answer. */
	async function loaded( via, port ) {

		try {

			if ( via === 'lmstudio' ) {

				const r = await http( base( port ) + '/api/v1/models' );
				return ( r.json?.models || [] ).flatMap( ( x ) => ( x.loaded_instances || [] ).map( ( i ) => ( { name: x.display_name || x.key, key: x.key, id: i.id } ) ) );

			}
			const r = await http( base( port ) + '/api/ps' );
			return ( r.json?.models || [] ).map( ( x ) => ( { name: x.name || x.model, key: x.model || x.name, id: x.model || x.name } ) );

		} catch { return null; }

	}

	/** What Start would do for this id, without doing it. */
	async function plan( id ) {

		const all = profiles(), target = all.find( ( m ) => m.id === id );
		if ( ! target ) return { ok: false, error: 'No such model.' };
		const how = howTo( target );
		if ( ! how.how ) return { ok: false, error: `"${ target.label || id }" cannot be started from here: ${ how.why }.` };
		const g = gpuLock();
		if ( g.held ) return { ok: false, error: `The GPU is in use by ${ g.holder || 'another job' }. Try again when it is free.` };
		const willStop = [], staysOn = [], steps = [];
		for ( const port of [ ...new Set( all.map( ( m ) => m.port ) ) ] ) {

			const here = all.filter( ( m ) => m.port === port ), via = viaOf( here[ 0 ] );
			if ( via ) {

				for ( const x of ( await loaded( via, port ) ) || [] ) {

					if ( port === target.port && how.how === via && x.key === how.key ) continue; // the one we want is already loaded
					willStop.push( { name: x.name, where: via === 'lmstudio' ? 'LM Studio' : 'Ollama' } );
					steps.push( { via, port, id: x.id } );

				}
				continue;

			}
			if ( ! await up( port ) ) continue;
			const stops = [ ...new Set( here.map( ( m ) => cmd( userModels()[ m.id ]?.stop ) ).filter( Boolean ) ) ];
			const names = here.map( ( m ) => m.label || m.id ).join( ' / ' );
			if ( stops.length ) { willStop.push( { name: names, where: 'port ' + port } ); for ( const s of stops ) steps.push( { stop: s, port, cwd: here.map( ( m ) => userModels()[ m.id ]?.cwd ).find( ( c ) => typeof c === 'string' ) } ); }
			else if ( port === target.port ) return { ok: false, error: `Something is already running on port ${ port } and no stop command is set for it. Stop it yourself, then press Start.` };
			else staysOn.push( { name: names, where: 'port ' + port } );

		}
		return { ok: true, id, label: target.label || id, how: how.how, will_stop: willStop, stays_on: staysOn, _steps: steps, _how: how, _target: target };

	}

	function run( command, cwd, { wait = false } = {} ) {

		return new Promise( ( resolve ) => {

			let child;
			try { child = spawn( command, { shell: true, detached: ! wait, stdio: 'ignore', windowsHide: true, cwd: cwd || undefined } ); } catch ( e ) { return resolve( { ok: false, error: e.message } ); }
			child.once( 'error', ( e ) => resolve( { ok: false, error: e.message } ) );
			if ( ! wait ) { child.unref(); child.once( 'spawn', () => resolve( { ok: true } ) ); return; }
			const t = setTimeout( () => resolve( { ok: true, slow: true } ), 30000 );
			child.once( 'exit', ( code ) => { clearTimeout( t ); resolve( { ok: true, code } ); } );

		} );

	}

	let job = null; // { id, state: 'stopping' | 'starting' | 'loading' | 'ready' | 'failed', error, at }
	const set = ( state, error ) => { job = { ...job, state, error: error || undefined, at: Date.now() }; log( `[model-start] ${ job.id }: ${ state }${ error ? ' (' + error + ')' : '' }` ); };
	const busy = () => !! job && [ 'stopping', 'starting', 'loading' ].includes( job.state );

	async function work( p ) {

		const how = p._how, port = p._target.port;
		try {

			if ( p._steps.length ) set( 'stopping' );
			for ( const s of p._steps ) {

				if ( s.stop ) await run( s.stop, s.cwd, { wait: true } );
				else if ( s.via === 'lmstudio' ) await http( base( s.port ) + '/api/v1/models/unload', { method: 'POST', body: { instance_id: s.id }, timeout: 30000 } ).catch( () => null );
				else await http( base( s.port ) + '/api/generate', { method: 'POST', body: { model: s.id, keep_alive: 0 }, timeout: 30000 } ).catch( () => null );

			}
			// a stopped server must let go of its port (and its memory) before the next one starts
			for ( const s of p._steps.filter( ( x ) => x.stop ) ) {

				for ( let i = 0; i < 60 && await up( s.port ); i ++ ) await sleep( 500 );
				if ( s.port === port && await up( port ) ) return set( 'failed', `The model on port ${ port } did not stop.` );

			}
			if ( gpuLock().held ) return set( 'failed', 'The GPU was taken by another job.' );

			if ( how.how === 'command' ) {

				set( 'starting' );
				const r = await run( how.start, how.cwd );
				if ( ! r.ok ) return set( 'failed', 'The start command could not be run: ' + r.error );
				const end = Date.now() + how.timeout * 1000;
				while ( Date.now() < end ) {

					if ( await ready( port ) ) return set( 'ready' );
					if ( job.state === 'starting' && await up( port ) ) set( 'loading' );
					await sleep( 700 );

				}
				return set( 'failed', `No answer from port ${ port } after ${ how.timeout } s.` );

			}

			set( 'loading' );
			if ( ( await loaded( how.how, port ) ) === null ) return set( 'failed', how.how === 'lmstudio' ? 'LM Studio\'s local server is not running. Turn it on in LM Studio (Developer tab), then press Start.' : 'Ollama is not running. Start Ollama, then press Start.' );
			const r = how.how === 'lmstudio'
				? await http( base( port ) + '/api/v1/models/load', { method: 'POST', body: { model: how.key }, timeout: how.timeout * 1000 } )
				: await http( base( port ) + '/api/generate', { method: 'POST', body: { model: how.key }, timeout: how.timeout * 1000 } );
			if ( ! r.ok ) return set( 'failed', String( r.json?.error?.message || r.json?.error || `it answered ${ r.status }` ).slice( 0, 200 ) );
			return set( 'ready' );

		} catch ( e ) { set( 'failed', String( e.message || e ).slice( 0, 200 ) ); }

	}

	return {
		/** For the picker: which ids have a Start button. No commands, no paths. */
		list() {

			const g = gpuLock();
			return { gpu: { held: !! g.held, holder: g.held ? g.holder || null : null }, busy: busy() ? job.id : null,
				models: profiles().map( ( m ) => { const h = howTo( m ); return { id: m.id, can_start: !! h.how, how: h.how, has_stop: h.how === 'command' ? !! h.stop : !! h.how }; } ) };

		},
		async plan( id ) { const { _steps, _how, _target, ...pub } = await plan( String( id ) ); return pub; },
		async start( id ) {

			if ( busy() ) return { ok: false, status: 409, error: 'Another model is being started.' };
			const p = await plan( String( id ) );
			if ( ! p.ok ) return { ...p, status: /GPU is in use/.test( p.error ) ? 409 : 400 };
			job = { id: p.id, state: p._steps.length ? 'stopping' : firstState( p ), at: Date.now() };
			work( p );
			return { ok: true, id: p.id, state: job.state };

		},
		/**
		 * Free the graphics card for another job on this PC (materials.mjs): unload the chat model that answers on this
		 * port and give back how to load it again. chat: { port, model }. A model this panel cannot start again is left alone.
		 */
		async pause( chat ) {

			const port = Number( chat?.port ), here = profiles().filter( ( m ) => m.port === port );
			if ( ! port || busy() ) return null;
			const via = here.length ? viaOf( here[ 0 ] ) : port === 1234 ? 'lmstudio' : port === 11434 ? 'ollama' : null;
			if ( via ) {

				const on = ( await loaded( via, port ) ) || [];
				for ( const x of on ) await ( via === 'lmstudio' ? http( base( port ) + '/api/v1/models/unload', { method: 'POST', body: { instance_id: x.id }, timeout: 30000 } ) : http( base( port ) + '/api/generate', { method: 'POST', body: { model: x.id, keep_alive: 0 }, timeout: 30000 } ) ).catch( () => null );
				const again = on.find( ( x ) => x.key === chat.model || x.name === chat.model || x.id === chat.model ) || on[ 0 ];
				if ( ! again ) return null;
				return { resume: async () => { const r = await ( via === 'lmstudio' ? http( base( port ) + '/api/v1/models/load', { method: 'POST', body: { model: again.key }, timeout: 300000 } ) : http( base( port ) + '/api/generate', { method: 'POST', body: { model: again.key }, timeout: 300000 } ) ); return { ok: r.ok, error: r.ok ? undefined : `it answered ${ r.status }` }; } };

			}
			if ( ! await up( port ) ) return null;
			const both = here.filter( ( m ) => cmd( userModels()[ m.id ]?.start ) && cmd( userModels()[ m.id ]?.stop ) );
			const m = both.find( ( x ) => [ x.id, x.model, x.load ].includes( chat.model ) ) || ( both.length === 1 ? both[ 0 ] : null );
			if ( ! m ) return { note: 'The chat model stayed loaded because the panel does not know how to start it again, so this was slower.' };
			const u = userModels()[ m.id ];
			await run( cmd( u.stop ), typeof u.cwd === 'string' ? u.cwd : undefined, { wait: true } );
			for ( let i = 0; i < 60 && await up( port ); i ++ ) await sleep( 500 );
			return { resume: async () => {

				if ( await ready( port ) ) return { ok: true }; // something else brought it back
				const r = await this.start( m.id );
				if ( ! r.ok ) return r;
				while ( busy() ) await sleep( 500 );
				return { ok: job.state === 'ready', error: job.error };

			} };

		},
		status( id ) { return job && ( ! id || job.id === id ) ? { id: job.id, state: job.state, error: job.error } : { id: id || null, state: 'idle' }; },
	};

	function firstState( p ) { return p._how.how === 'command' ? 'starting' : 'loading'; }

}

/**
 * The routes. GET /api/model-start (the list), GET /api/model-start/status?id=, POST /api/model-start/plan { id },
 * POST /api/model-start { id, confirm: true }. Only "id" and "confirm" are read from a request.
 */
export async function handleModelStart( starter, req, res, url, { send, readBody } ) {

	const host = req.headers.host || '', origin = req.headers.origin;
	const local = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test( host );
	// The page itself sends Origin on POST. An exported game (sandboxed, Origin: null), another site or a DNS-rebinding
	// page is refused; so is a GET that carries a foreign Origin.
	if ( ! local || ( req.method !== 'GET' && origin !== `http://${ host }` ) || ( origin && origin !== `http://${ host }` ) ) return send( res, 403, { ok: false, error: 'only the panel on this PC' } );
	const p = url.pathname;
	if ( req.method === 'GET' && p === '/api/model-start' ) return send( res, 200, starter.list() );
	if ( req.method === 'GET' && p === '/api/model-start/status' ) return send( res, 200, starter.status( url.searchParams.get( 'id' ) || '' ) );
	if ( req.method !== 'POST' ) return send( res, 405, { ok: false, error: 'method not allowed' } );
	let body = {};
	try { body = JSON.parse( String( await readBody( req, 4096 ) ) || '{}' ); } catch { return send( res, 400, { ok: false, error: 'bad request' } ); }
	const id = typeof body.id === 'string' ? body.id : '';
	if ( ! /^[\w.:-]{1,120}$/.test( id ) ) return send( res, 400, { ok: false, error: 'No such model.' } );
	if ( p === '/api/model-start/plan' ) return send( res, 200, await starter.plan( id ) );
	if ( p === '/api/model-start' ) {

		if ( body.confirm !== true ) return send( res, 400, { ok: false, error: 'confirm is needed' } );
		const r = await starter.start( id );
		const { status = 200, _steps, _how, _target, ...pub } = r;
		return send( res, r.ok ? 200 : status, pub );

	}
	return send( res, 404, { ok: false, error: 'not found' } );

}
