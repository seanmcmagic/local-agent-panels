// Humanoit link for the panel server: Character mode drives a local Humanoit editor
// (https://github.com/azakhary/humanoit, MIT) through Humanoit's own MCP stdio server.
//
// Nothing of Humanoit ships with this panel. The user installs Humanoit, accepts its asset terms in the
// editor, turns on "AI assistant (MCP)" in the editor's Settings and pastes the one-time pairing line here.
// The editor keeps every permission (control, captures, project files); this file only forwards calls.
//
// No npm dependencies: MCP over stdio is newline-delimited JSON-RPC, spoken here by hand.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DESCRIBE_PROMPT, coarse } from './js/character-describe.js';

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i;
const PORTS = [ 5867, 15867, 25867 ];

// A pairing line names a program this computer then starts, and in the desktop app it comes from the editor page's own
// clipboard write, with nobody pasting it. So its shape is exact: node, Humanoit's script, the editor, the saved profile.
const onThisDisk = ( p ) => path.isAbsolute( p ) && ( process.platform !== 'win32' || /^[a-z]:[\\/]/i.test( p ) ); // no \\server\share, no \\?\
const real = ( p ) => { try { return fs.realpathSync.native( p ); } catch { return ''; } }; // follows links and mapped drives
const inside = ( dir, p ) => { const r = dir && p ? path.relative( dir, p ) : ''; return !! r && ! r.startsWith( '..' ) && ! path.isAbsolute( r ); };
const companionDir = () => path.join( process.env.HUMANOIT_HOME || path.join( os.homedir(), 'Humanoit' ), 'Companion' ); // where Humanoit's installer puts it

/** Read the editor's "Copy instructions" line: { command, args, code, port }. Throws plain-language errors. */
export function parsePairingLine( text ) {

	const line = String( text || '' ).trim();
	// Humanoit 1.2 adds "--profile=<uuid>" to the server's arguments and remembers the pairing, so a reconnect
	// line has no one-time code. Take the code only from outside the profile argument.
	const code = line.replace( /--profile=[0-9a-f-]{36}/gi, '' ).match( UUID )?.[ 0 ];
	const profiled = /--profile=[0-9a-f-]{36}/i.test( line );
	if ( ! code && ! profiled ) throw new Error( 'No pairing code found. In Humanoit open Settings > AI assistant (MCP), click Enable MCP, then Copy instructions and paste the whole line.' );
	const portHit = line.match( /\bport\s+(\d{4,5})\b/i );
	const port = portHit ? Number( portHit[ 1 ] ) : undefined;
	if ( port !== undefined && ! PORTS.includes( port ) ) throw new Error( `Unexpected port ${ port }. Humanoit uses ${ PORTS.join( ', ' ) }.` );
	let command = null, args = null;
	const cfg = line.match( /\{"command".*?\]\}/ );
	if ( cfg ) {

		const c = JSON.parse( cfg[ 0 ] );
		command = c.command; args = c.args;

	} else {

		// Source checkout form: "node mcp/server.mjs http://localhost:5848"
		const m = line.match( /node\s+(\S*mcp[\\/]server\.mjs)\s+(https?:\/\/[^\s),]+)[),]?(?:\s+(--profile=[0-9a-f-]{36}))?/i );
		if ( m ) { command = process.execPath; args = [ m[ 1 ], m[ 2 ].replace( /[),.]+$/, '' ), ...( m[ 3 ] ? [ m[ 3 ] ] : [] ) ]; }

	}

	if ( ! command || ! Array.isArray( args ) || ! args.length ) throw new Error( 'Could not read how to start Humanoit\'s MCP server from that line. Paste the whole "Copy instructions" line.' );
	// Only ever start Humanoit's own MCP script with node, and only for a loopback editor.
	const [ script, origin, profile ] = args.map( ( a ) => String( a ) );
	if ( ! /(^|[\\/])mcp[\\/]server\.mjs$/i.test( script ) || script.startsWith( '-' ) ) throw new Error( 'That line does not start Humanoit\'s mcp/server.mjs.' );
	if ( args.length > 3 || ( profile !== undefined && ! /^--profile=[0-9a-f-]{36}$/i.test( profile ) ) ) throw new Error( 'Unexpected option in the MCP command.' );
	if ( ! /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test( origin ) && origin !== HOSTED_EDITOR ) throw new Error( `Character mode only connects to a Humanoit editor on this computer or to ${ HOSTED_EDITOR }.` );
	command = String( command );
	if ( command !== process.execPath && ! /^node(\.exe)?$/i.test( command ) && ! ( /^node(\.exe)?$/i.test( path.basename( command ) ) && onThisDisk( command ) && onThisDisk( real( command ) ) ) ) throw new Error( 'The MCP command must be node on this computer.' );
	if ( ! onThisDisk( script ) || ! fs.existsSync( script ) || ! onThisDisk( real( script ) ) ) throw new Error( `Humanoit's MCP script is not at ${ script } on this computer.` );
	return { command, args: profile === undefined ? [ script, origin ] : [ script, origin, profile ], code, port, origin, script };

}

// Adults only, enforced here because every caller passes through this link (the character tools, the page's own
// fetch from run_js, anything else). Sliders that could push a body or face towards a child are clamped; slider
// groups Character mode does not offer are refused.
export const ADULT_LIMITS = {
	'body.0': { min: 155 }, // height, cm
	'head.scale': { max: 1.05 },
	'sculpt.head': { max: 15 },
	'face.eyeSize': { max: 30 },
};
export const BLOCKED_SLIDERS = /^(digits|foot|activation|breasts|glutes|offset|identity|anatomy)\./;
// Mature mode (consent gate, off by default) opens the breast and glute shape sliders and taking clothes off. Raw
// identity coefficients, the face-anatomy rig, fingers and toes stay closed. The adult limits get STRICTER, not
// looser: an older-looking adult body and face, never a small or childlike one.
export const MATURE_BLOCKED = /^(digits|foot|activation|offset|identity|anatomy)\./;
export const MATURE_LIMITS = {
	'body.0': { min: 160 },
	'head.scale': { max: 1.0 },
	'sculpt.head': { max: 0 },
	'face.eyeSize': { max: 10 },
};

/** Clamp a humanoit_set_controls batch. Returns { args, clamped, refused }. */
export function guardControls( args, mature = false ) {

	const BLOCK = mature ? MATURE_BLOCKED : BLOCKED_SLIDERS, LIMITS = mature ? MATURE_LIMITS : ADULT_LIMITS;
	const clamped = [], refused = [];
	const changes = [];
	for ( const c of args?.changes || [] ) {

		const id = String( c.id );
		if ( BLOCK.test( id ) ) { refused.push( id ); continue; }
		const lim = LIMITS[ id ];
		let v = + c.value;
		if ( lim && Number.isFinite( v ) ) {

			const nv = Math.min( lim.max ?? Infinity, Math.max( lim.min ?? - Infinity, v ) );
			if ( nv !== v ) clamped.push( `${ id } ${ v } -> ${ nv }` );
			v = nv;

		}
		const { expected, ...rest } = c;
		changes.push( { ...rest, id, value: v, ...( expected !== undefined && ! lim ? { expected } : {} ) } );

	}
	return { args: { ...args, changes }, clamped, refused };

}

// Humanoit 1.2's hosted editor (the local `npm run dev` now needs the creator's private preview files).
export const HOSTED_EDITOR = 'https://humanoit.dev';

// Only these Humanoit tools are reachable from the panel. Left out on purpose: saving and opening projects (the
// creator's guide: never save on your own initiative), photo/scan likeness fitting (fit_mesh, head fitting, the New
// Human wizard), paid cloud jobs (Tripo through the wizard), research-only hair design, garment imports and bakes.
export const ALLOWED_TOOLS = new Set( [
	'humanoit_inspect', 'humanoit_open_panel', 'humanoit_set_hair_color', 'humanoit_set_garment_color',
	'humanoit_list_controls', 'humanoit_set_controls', 'humanoit_measurements', 'humanoit_capture', 'humanoit_smooth_face',
	'humanoit_measure_extremity', 'humanoit_measure_hair_guides', // read-only: sizes of hands, feet and hair guides (Humanoit's hands, feet and hair workflows)
	'humanoit_get_preview', 'humanoit_set_preview',
	'humanoit_list_outfit', 'humanoit_wear_garment', 'humanoit_adjust_garment', 'humanoit_remove_garment',
	'humanoit_list_hairstyles', 'humanoit_apply_hairstyle', 'humanoit_groom_hair', 'humanoit_curl_hair',
	'humanoit_list_projects', 'humanoit_export',
] );
// Always clothed: only accessories may be removed or hidden; clothes are changed by wearing a replacement.
export const ACCESSORY_TYPES = new Set( [ 'glasses', 'beanie', 'choker', 'velvetBand', 'pendant', 'crossChain', 'lockChain', 'hipChain', 'eyeletBelt', 'accessory' ] );

/**
 * Mature mode: one small JSON file per install (data/character-mature.local.json, never committed). on needs an
 * explicit 18+ confirmation. picture_used: a reference picture was used for the character in Humanoit; mature mode
 * cannot be turned on until the user starts a new character (and mature mode refuses reference pictures).
 * scope 'panel': the user agreed to it for the whole panel. Before 0.5.0 they agreed for Character mode only, and that
 * was saved without a scope: it counts as off, and ask is true until they answer the card again (0.5.1).
 */
export function createMatureStore( file ) {

	const FORCED_OFF = /^(off|0|false|no)$/i.test( process.env.THREEJS_PANEL_MATURE || '' );
	const read = () => { try { return JSON.parse( fs.readFileSync( file, 'utf8' ) ); } catch { return {}; } };
	const write = ( v ) => { fs.mkdirSync( path.dirname( file ), { recursive: true } ); fs.writeFileSync( file, JSON.stringify( v, null, 1 ) ); return v; };
	const agreed = ( v ) => ! FORCED_OFF && v.on === true && v.scope === 'panel';
	return {
		get on() { return agreed( read() ); }, // THREEJS_PANEL_MATURE=off: off for this one server, whatever is saved
		state() { const v = read(); return { on: agreed( v ), ask: ! FORCED_OFF && v.on === true && v.scope !== 'panel', confirmed_at: v.confirmed_at || null, picture_used: v.picture_used === true }; },
		set( on, confirm18 ) {

			const v = read();
			if ( ! on ) { write( { ...v, on: false } ); return { ok: true, ...this.state() }; }
			if ( confirm18 !== true ) return { ok: false, error: 'Mature mode needs the 18+ confirmation.' };
			if ( v.picture_used ) return { ok: false, error: 'This character was built from a picture, so mature mode stays off. Start a new character in Humanoit first (New character in the pane).' };
			write( { ...v, on: true, scope: 'panel', confirmed_at: new Date().toISOString() } );
			return { ok: true, ...this.state() };

		},
		markPicture() { write( { ...read(), picture_used: true, picture_at: new Date().toISOString() } ); },
		newCharacter() { write( { ...read(), picture_used: false } ); return this.state(); },
	};

}

/**
 * In mature mode the user's photos never go to the model. What does: the pictures the server itself got from Humanoit,
 * the model's own view of its scene, and pictures of objects from the Assets tab (isThing( id ), never of a person).
 * The line right before a picture says what it is; an attached picture always has "Reference picture from the user".
 */
export function filterLlmBody( buf, seen, isThing = () => false ) {

	let b; try { b = JSON.parse( buf.toString( 'utf8' ) ); } catch { return { buf, stripped: 0 }; }
	let stripped = 0;
	for ( const m of b.messages || [] ) {

		if ( ! Array.isArray( m.content ) ) continue;
		m.content = m.content.map( ( c, i, all ) => {

			if ( c?.type !== 'image_url' ) return c;
			const data = String( c.image_url?.url || '' ).split( ',' )[ 1 ] || '';
			if ( seen.has( crypto.createHash( 'sha1' ).update( data ).digest( 'hex' ) ) ) return c;
			const said = all[ i - 1 ]?.type === 'text' ? String( all[ i - 1 ].text ) : '', id = /^Picture of the asset (\S+) from the Assets tab:$/.exec( said )?.[ 1 ];
			if ( said === 'Current view of the scene:' || said === 'Pictures of the things found (not your scene):' || id && isThing( id ) ) return c;
			stripped ++;
			return { type: 'text', text: '[picture removed: mature mode sends no photos and no pictures of people]' };

		} );

	}
	return { buf: Buffer.from( JSON.stringify( b ) ), stripped };

}

const SHORT_LIMIT = new Set( [ 'humanoit_inspect', 'humanoit_open_panel', 'humanoit_set_hair_color', 'humanoit_set_garment_color' ] );
const NO_RETRY = new Set( [ 'humanoit_export', 'humanoit_save_project', 'humanoit_open_project', 'humanoit_apply_fit' ] ); // not safe to repeat
const GLB_NAME = /^[\w .()-]{1,120}\.glb$/i;

/**
 * HTTP routes under /humanoit/ for the page. `h` = { send, readBody, serveFile, exportsDir, modelsDir }.
 * Status, pair, call, choose the Projects folder, fetch an exported GLB, save a slimmed GLB, list walk clips.
 */
export async function handleHumanoit( link, req, res, url, h ) {

	const p = url.pathname;
	const json = async () => JSON.parse( ( await h.readBody( req, 2 * 1024 * 1024 ) ).toString( 'utf8' ) || '{}' );
	if ( p === '/humanoit/status' ) return h.send( res, 200, await link.status() );
	if ( p === '/humanoit/pair' && req.method === 'POST' ) {

		try { const { line, auto } = await json(); return h.send( res, 200, await link.pair( line, { auto: !! auto } ) ); }
		catch ( e ) { return h.send( res, 200, { connected: false, error: e.message } ); }

	}
	if ( p === '/humanoit/reconnect' && req.method === 'POST' ) {

		try { return h.send( res, 200, await link.reconnect() ); }
		catch ( e ) { return h.send( res, 200, { connected: false, saved: true, error: e.message } ); }

	}
	const M = h.mature;
	if ( p === '/humanoit/mature' ) {

		if ( req.method !== 'POST' ) return h.send( res, 200, M.state() );
		const b = await json();
		return h.send( res, 200, M.set( b.on === true, b.confirm18 ) );

	}
	if ( p === '/humanoit/new-character' && req.method === 'POST' ) return h.send( res, 200, M.newCharacter() );
	if ( p === '/humanoit/reference' && req.method === 'POST' ) {

		// "Build from my picture": the picture is kept with the run (exports/references/, gitignored) so Compare can
		// show it beside the result. Never in mature mode, and it locks mature mode off for this character.
		if ( M.on ) return h.send( res, 200, { ok: false, error: 'Mature mode is on, so pictures are not used. Mature characters come from a text description only.' } );
		const { image } = JSON.parse( ( await h.readBody( req, 30 * 1024 * 1024 ) ).toString( 'utf8' ) || '{}' );
		const m = String( image || '' ).match( /^data:image\/(jpeg|png|webp);base64,(.+)$/ );
		if ( ! m ) return h.send( res, 400, { ok: false, error: 'a JPEG, PNG or WebP data URL is needed' } );
		const dir = path.join( h.exportsDir, 'references' );
		fs.mkdirSync( dir, { recursive: true } );
		const name = new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '.' + ( m[ 1 ] === 'jpeg' ? 'jpg' : m[ 1 ] );
		fs.writeFileSync( path.join( dir, name ), Buffer.from( m[ 2 ], 'base64' ) );
		M.markPicture();
		return h.send( res, 200, { ok: true, url: '/exports/references/' + name, file: name } );

	}
	if ( p === '/humanoit/describe' && req.method === 'POST' ) {

		// "Describe my picture": the server asks the model with its own fixed prompt and keeps only coarse traits
		// (js/character-describe.js). The picture is not kept and not passed on; only the text goes back.
		const b = JSON.parse( ( await h.readBody( req, 30 * 1024 * 1024 ) ).toString( 'utf8' ) || '{}' );
		if ( ! /^data:image\/(jpeg|png|webp);base64,/.test( b.image || '' ) ) return h.send( res, 400, { ok: false, error: 'a picture is needed' } );
		let base; try { base = new URL( b.base || 'http://127.0.0.1:8080/v1' ); } catch { return h.send( res, 400, { ok: false, error: 'bad model address' } ); }
		if ( ! [ 'localhost', '127.0.0.1', '[::1]' ].includes( base.hostname ) ) return h.send( res, 403, { ok: false, error: 'Describe my picture uses a model on this computer only.' } );
		const body = { model: b.model || '', temperature: 0.2, max_tokens: 400, stream: false, chat_template_kwargs: { enable_thinking: false },
			messages: [ { role: 'system', content: DESCRIBE_PROMPT }, { role: 'user', content: [ { type: 'text', text: 'Describe the main figure.' }, { type: 'image_url', image_url: { url: b.image } } ] } ] };
		try {

			const r = await fetch( base.href.replace( /\/$/, '' ) + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } );
			const out = await r.json();
			if ( ! r.ok ) return h.send( res, 200, { ok: false, error: out.error?.message || `the model answered ${ r.status }` } );
			const text = out.choices?.[ 0 ]?.message?.content || '';
			const c = coarse( text );
			return h.send( res, 200, c.ok ? { ok: true, text: c.text, traits: c.traits, dropped: c.dropped } : { ok: false, error: c.refused } );

		} catch ( e ) { return h.send( res, 200, { ok: false, error: 'cannot reach the model: ' + ( e.cause?.code || e.message ) } ); }

	}
	if ( p === '/humanoit/unpair' && req.method === 'POST' ) { link.stop( 'Disconnected from the panel.' ); return h.send( res, 200, await link.status() ); }
	if ( p === '/humanoit/call' && req.method === 'POST' ) {

		const { name, args } = await json();
		try { return h.send( res, 200, await link.call( name, args || {} ) ); }
		catch ( e ) { return h.send( res, 200, { ok: false, data: e.message } ); }

	}
	if ( p === '/humanoit/projects' && req.method === 'POST' ) {

		const { dir } = await json();
		if ( dir && ! fs.existsSync( dir ) ) return h.send( res, 200, { ok: false, error: `No folder at ${ dir }` } );
		return h.send( res, 200, { ok: true, projects: link.setProjects( dir ) } );

	}
	if ( p.startsWith( '/humanoit/file/' ) ) {

		// An export Humanoit wrote into the user's Projects folder. Only a bare *.glb name, never a path.
		const name = decodeURIComponent( p.slice( '/humanoit/file/'.length ) );
		if ( ! GLB_NAME.test( name ) || name.includes( '..' ) ) return h.send( res, 400, { error: 'bad file name' } );
		if ( ! link.projects ) return h.send( res, 404, { error: 'The panel does not know your Humanoit Projects folder yet. Set it in the Character pane (or start the server with HUMANOIT_PROJECTS=<folder>).' } );
		const f = path.join( link.projects, name );
		if ( ! fs.existsSync( f ) ) return h.send( res, 404, { error: `${ name } is not in ${ link.projects }` } );
		return h.serveFile( res, f );

	}
	if ( p === '/humanoit/slim' && req.method === 'POST' ) {

		// The slimmed copy goes to exports/characters/ (gitignored), never next to the original.
		let name = String( url.searchParams.get( 'name' ) || 'character' ).replace( /[^\w-]+/g, '-' ).slice( 0, 60 ) || 'character';
		if ( M.on && ! name.startsWith( 'mature-' ) ) name = 'mature-' + name; // mature exports are marked by name and a note
		const dir = path.join( h.exportsDir, 'characters' );
		fs.mkdirSync( dir, { recursive: true } );
		const body = await h.readBody( req, 300 * 1024 * 1024 );
		fs.writeFileSync( path.join( dir, name + '.glb' ), body );
		if ( M.on ) fs.writeFileSync( path.join( dir, name + '.mature.txt' ), 'Made in Character mode with mature mode on (18+). Not for the gallery or public sharing.\n' );
		return h.send( res, 200, { ok: true, url: `/exports/characters/${ name }.glb`, bytes: body.length } );

	}
	if ( p === '/humanoit/walks' ) {

		// Walk clips the user put in the models folder: any .fbx/.glb under models/walks/.
		const dir = path.join( h.modelsDir, 'walks' );
		const files = fs.existsSync( dir ) ? fs.readdirSync( dir ).filter( ( f ) => /\.(fbx|glb)$/i.test( f ) ) : [];
		return h.send( res, 200, { files: files.map( ( f ) => 'models/walks/' + f ) } );

	}
	return h.send( res, 404, { error: 'not found' } );

}

/** One connection to one editor tab. */
export function createHumanoitLink( { log = () => {}, mature = () => false, store = null } = {} ) {

	// Remembered between starts (one small file, never committed or served): how to start the user's Humanoit MCP
	// script with its own saved profile, and the Projects folder. Never the one-time pairing code.
	const saved = ( () => { try { return JSON.parse( fs.readFileSync( store, 'utf8' ) ); } catch { return {}; } } )();
	const remember = ( v ) => { Object.assign( saved, v ); if ( ! store ) return; try { fs.mkdirSync( path.dirname( store ), { recursive: true } ); fs.writeFileSync( store, JSON.stringify( saved, null, 1 ) ); } catch ( e ) { log( '[humanoit] could not save the link: ' + e.message ); } };

	const seen = new Set(); // sha1 of capture pictures Humanoit gave us (filterLlmBody)
	let child = null, buf = '', nextId = 1, pending = new Map(), state = { connected: false, origin: null, since: null, error: null };
	let projects = process.env.HUMANOIT_PROJECTS || saved.projects || '', scriptDir = null;

	function stop( reason ) {

		if ( child ) { try { child.kill(); } catch {} }
		child = null;
		for ( const p of pending.values() ) p.reject( new Error( reason || 'Humanoit link closed.' ) );
		pending.clear();
		state = { connected: false, origin: null, since: null, error: reason || null };

	}

	function rpc( method, params, timeoutMs = 130000 ) {

		if ( ! child ) return Promise.reject( new Error( 'Not connected to Humanoit. Pair first.' ) );
		const id = nextId ++;
		return new Promise( ( resolve, reject ) => {

			const t = setTimeout( () => { pending.delete( id ); reject( new Error( `Humanoit did not answer ${ method } in ${ Math.round( timeoutMs / 1000 ) } s.` ) ); }, timeoutMs );
			pending.set( id, { resolve: ( v ) => { clearTimeout( t ); resolve( v ); }, reject: ( e ) => { clearTimeout( t ); reject( e ); } } );
			child.stdin.write( JSON.stringify( { jsonrpc: '2.0', id, method, params } ) + '\n' );

		} );

	}

	function onData( chunk ) {

		buf += chunk;
		let i;
		while ( ( i = buf.indexOf( '\n' ) ) >= 0 ) {

			const line = buf.slice( 0, i ).trim(); buf = buf.slice( i + 1 );
			if ( ! line ) continue;
			let msg; try { msg = JSON.parse( line ); } catch { continue; }
			if ( msg.id != null && pending.has( msg.id ) ) {

				const p = pending.get( msg.id ); pending.delete( msg.id );
				if ( msg.error ) p.reject( new Error( msg.error.message || 'MCP error' ) ); else p.resolve( msg.result );

			}

		}

	}

	/** May this line start by itself? Only Humanoit's own Companion install, or what the user already connected once. */
	function known( cfg ) {

		if ( saved.command === cfg.command && saved.args?.[ 0 ] === cfg.script ) return true;
		const dir = real( companionDir() );
		return inside( dir, real( cfg.script ) ) && ( inside( dir, real( cfg.command ) ) || cfg.command === process.execPath );

	}

	/** auto: the app picked the line up, nobody pasted it. An unknown program then waits for the user's click (confirm). */
	async function pair( text, { auto = false } = {} ) {

		const cfg = parsePairingLine( text );
		// The editor page can write into the Projects folder, so nothing in there is ever started.
		if ( [ cfg.script, cfg.command ].some( ( f ) => inside( real( projects ), real( f ) ) ) ) throw new Error( 'That line starts a program from your Projects folder. Humanoit\'s own program is never there, so the panel did not start it.' );
		if ( auto && ! known( cfg ) ) return { ...state, confirm: { script: cfg.script, command: cfg.command } };
		stop();
		scriptDir = path.dirname( path.dirname( cfg.script ) ); // the user's Humanoit folder: its skills/ feed the humanoit-* guides
		child = spawn( cfg.command, cfg.args, { stdio: [ 'pipe', 'pipe', 'pipe' ], windowsHide: true } );
		child.stdout.setEncoding( 'utf8' );
		child.stdout.on( 'data', onData );
		child.stderr.on( 'data', ( d ) => log( '[humanoit-mcp] ' + String( d ).trim() ) );
		const me = child;
		child.on( 'exit', ( code ) => { if ( child === me ) stop( `Humanoit's MCP server stopped (exit ${ code }). Enable MCP in the editor and pair again.` ); } );
		await rpc( 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'threejs-local-agent-panel', version: '0.1' } }, 20000 );
		child.stdin.write( JSON.stringify( { jsonrpc: '2.0', method: 'notifications/initialized' } ) + '\n' );
		if ( cfg.code ) {

			const r = await rpc( 'tools/call', { name: 'humanoit_pair', arguments: cfg.port ? { code: cfg.code, port: cfg.port } : { code: cfg.code } }, 30000 );
			if ( r?.isError ) { const msg = r.content?.[ 0 ]?.text || 'Pairing failed.'; stop( msg ); throw new Error( msg ); }

		} else {

			// Reconnect line (1.2+): the server restores the saved pairing for this profile by itself.
			const r = await rpc( 'tools/call', { name: 'humanoit_inspect', arguments: {} }, 30000 );
			if ( r?.isError ) { const msg = r.content?.[ 0 ]?.text || 'Reconnect failed.'; stop( msg ); throw new Error( msg ); }

		}
		state = { connected: true, origin: cfg.origin, since: new Date().toISOString(), error: null };
		if ( cfg.args.some( ( a ) => /^--profile=/.test( a ) ) ) remember( { command: cfg.command, args: cfg.args } );
		return { ...state };

	}

	/** Call one Humanoit tool: { ok, data (parsed JSON or text), image (data URL) } */
	async function call( name, args = {} ) {

		if ( ! /^humanoit_[a-z_]+$/.test( name ) || name === 'humanoit_pair' ) throw new Error( 'Unknown Humanoit tool.' );
		if ( ! ALLOWED_TOOLS.has( name ) ) return { ok: false, data: `Refused: Character mode does not use ${ name }.` };
		if ( JSON.stringify( args ).includes( 'baseCoverage' ) ) return { ok: false, data: 'Refused: Character mode does not change base coverage.' };
		const M = mature();
		if ( M && name === 'humanoit_set_preview' && args?.renderStyle === 'anime' ) return { ok: false, data: 'Refused: mature mode keeps the realistic renderer (no anime look for mature characters).' };
		if ( ! M && ( name === 'humanoit_remove_garment' || ( name === 'humanoit_adjust_garment' && args?.visible === false ) ) ) {

			const o = await rpc( 'tools/call', { name: 'humanoit_list_outfit', arguments: {} } );
			let outfit = null; try { outfit = JSON.parse( ( o?.content || [] ).find( ( c ) => c.type === 'text' )?.text || '' ); } catch {}
			const layer = outfit?.layers?.find( ( l ) => l.id === args?.id );
			if ( ! layer ) return { ok: false, data: 'No worn layer with that id. Call humanoit_list_outfit first.' };
			if ( ! ACCESSORY_TYPES.has( layer.type ) && ! ACCESSORY_TYPES.has( layer.preset ) ) return { ok: false, data: `Refused: Character mode keeps characters clothed. ${ layer.type } is clothing, so wear a replacement instead of removing it.` };

		}
		if ( name === 'humanoit_apply_hairstyle' && /\.hair$/i.test( String( args?.id ) ) ) return { ok: false, data: 'Refused: Character mode uses included and package hairstyles, not .hair files from the Projects folder.' };
		// Humanoit's bridge gives these commands only 12 s and then closes the whole link (mcp/bridge.mjs:
		// `tool.handler ? 120000 : 12000`). Right after a slider change the editor can still be busy refitting
		// clothes for longer than that (MEASURED in software rendering), so first wait for it with a cheap
		// command that has the 120 s limit.
		let guard = null;
		if ( name === 'humanoit_set_controls' ) {

			guard = guardControls( args, M );
			if ( ! guard.args.changes.length ) return { ok: false, data: `Refused: Character mode does not change ${ guard.refused.join( ', ' ) }.` };
			args = guard.args;

		}
		if ( SHORT_LIMIT.has( name ) ) await rpc( 'tools/call', { name: 'humanoit_list_controls', arguments: { ids: [ 'body.0' ], limit: 1 } } ).catch( () => {} );
		const r = await rpc( 'tools/call', { name, arguments: args } );
		const text = ( r?.content || [] ).filter( ( c ) => c.type === 'text' ).map( ( c ) => c.text ).join( '\n' );
		const img = ( r?.content || [] ).find( ( c ) => c.type === 'image' );
		if ( img?.data ) { seen.add( crypto.createHash( 'sha1' ).update( img.data ).digest( 'hex' ) ); if ( seen.size > 400 ) seen.delete( seen.values().next().value ); }
		let data = text; try { data = JSON.parse( text ); } catch {}
		if ( guard && ( guard.clamped.length || guard.refused.length ) && data && typeof data === 'object' ) data = { ...data, ...( guard.clamped.length ? { clamped_adult: guard.clamped } : {} ), ...( guard.refused.length ? { refused: guard.refused } : {} ) };
		if ( r?.isError && /disconnected|Pair again|pair first/i.test( text ) ) state = { ...state, connected: false, error: text };
		// SAFE-Hair (internal noncommercial research only) marks its output researchOnly. Never keep it applied.
		if ( name === 'humanoit_apply_hairstyle' && data?.researchOnly === true ) {

			await rpc( 'tools/call', { name: 'humanoit_apply_hairstyle', arguments: { id: 'none', expected: data.revision } } ).catch( () => {} );
			return { ok: false, data: 'Refused: that hairstyle is research-only (noncommercial terms), so it was removed again. Pick an included style.' };

		}
		return { ok: ! r?.isError, data, image: img ? `data:${ img.mimeType };base64,${ img.data }` : null };

	}

	// Headless test runs only (no person to paste the line): HUMANOIT_PAIR_FILE names a file holding a pairing
	// line. When the link is down and that file is newer than the last line used, pair with it.
	let fileUsed = 0;
	async function autoPair() {

		const f = process.env.HUMANOIT_PAIR_FILE;
		if ( ! f || state.connected || ! fs.existsSync( f ) ) return;
		const t = fs.statSync( f ).mtimeMs;
		if ( t <= fileUsed ) return;
		fileUsed = t;
		try { await pair( fs.readFileSync( f, 'utf8' ) ); log( '[humanoit] paired from HUMANOIT_PAIR_FILE' ); } catch ( e ) { log( '[humanoit] auto-pair failed: ' + e.message ); }

	}

	/** Pick up the pairing from last time. The saved start line goes through the same checks as a pasted one. */
	async function reconnect() {

		if ( state.connected ) return { ...state };
		if ( ! saved.command || ! saved.args ) return { connected: false, error: null, saved: false };
		return pair( JSON.stringify( { command: saved.command, args: saved.args } ) );

	}

	return {
		pair, stop, seen, reconnect, dir: () => scriptDir,
		async call( name, args ) {

			await autoPair();
			let r = await call( name, args ).catch( ( e ) => ( { ok: false, data: e.message } ) );
			// Humanoit 1.1+ resumes a remembered pairing by itself after a drop, then refuses commands until the assistant
			// inspects ("Editor reopened. Inspect it before continuing."). A refused command never ran, so inspect (as the
			// creator's guide says) and send it once more. An edit cut off by the drop itself is not replayed: that error
			// goes back to the model.
			if ( ! r.ok && /Editor reopened\. Inspect it/i.test( String( r.data ) ) ) {

				log( `[humanoit] editor reopened; inspecting, then retrying ${ name }` );
				await call( 'humanoit_inspect', {} ).catch( () => {} );
				r = await call( name, args ).catch( ( e ) => ( { ok: false, data: e.message } ) );

			}
			// Test runs only: when the link dropped, wait up to 90 s for a fresh line in HUMANOIT_PAIR_FILE and retry once.
			if ( r.ok || NO_RETRY.has( name ) || ! process.env.HUMANOIT_PAIR_FILE || ! /pair|disconnect|Enable MCP|stopped|timed out|Not connected/i.test( String( r.data ) ) ) return r;
			state = { ...state, connected: false };
			for ( let i = 0; i < 90 && ! state.connected; i ++ ) { await new Promise( ( z ) => setTimeout( z, 1000 ) ); await autoPair(); }
			if ( ! state.connected ) return r;
			log( `[humanoit] re-paired, retrying ${ name }` );
			return call( name, args );

		},
		async status() { await autoPair(); return { ...state, projects: projects || null, saved: !! saved.args }; },
		setProjects( dir ) { projects = dir ? path.resolve( dir ) : ''; remember( { projects } ); return projects; },
		get projects() { return projects; },
	};

}
