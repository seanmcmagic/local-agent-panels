#!/usr/bin/env node
// three.js Local Agent Panel server. Zero dependencies (Node 18+).
//   node server.mjs [--port 8870]
// Serves the panel, forwards /llm/* to the chosen OpenAI-compatible backend (so the page needs
// no CORS from llama.cpp or Strata), lists the models folder, and takes harness jobs/results.
// Listens on 127.0.0.1 only. Backends are limited to loopback hosts unless ALLOW_REMOTE_LLM=1.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDocs, loadRecipes, searchDocs, getDoc, trimDoc } from './docs-search.mjs';
import { createHumanoitLink, handleHumanoit, createMatureStore, filterLlmBody } from './humanoit.mjs';
import { humanoitDir, humanoitGuide } from './humanoit-guides.mjs';
import { createSculta, handleSculta } from './sculta.mjs';
import { createAndroid, handleAndroid } from './android.mjs';
import { createMaterials, handleMaterials } from './materials.mjs';
import { createAssets, handleAssets } from './assets.mjs';
import { createPlaces } from './places.mjs';
import { loadProviders, gpuInfo, tierFor, demoRoute, gpuLock, localProfiles } from '../shared/agent-core/first-run.mjs';
import { createModelStarter, handleModelStart } from './model-start.mjs';
import { buildCard, runNumbers, runLog, writeCard, privateWords } from '../shared/agent-core/share-card.mjs';
import { createLessonStore } from '../shared/agent-core/critique.mjs';
import { buildTranscript, writeTranscript } from '../shared/agent-core/transcript.mjs';
import { createFindingLog, proposeLessons } from '../shared/agent-core/findings.mjs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { createKeyStore, cloudPresetFor, adaptBody } from './cloud-keys.mjs';
import { refHtml, thumbBytes, loadTests, testItem, dataset, datasetQuery, readResults, addResult, thumbPath, resultFile, DATASET, DATA } from './testlib.mjs';

const ROOT = path.dirname( fileURLToPath( import.meta.url ) );
const VERSION = '0.5.1'; // the one copy: /api/health, share cards, release.mjs and the viewport status line read it
let DOCS = null; // official three.js r188 docs, loaded on first use
const AGENT_CORE = path.join( ROOT, '..', 'shared', 'agent-core' );
const EXPORTS = path.resolve( process.env.THREEJS_PANEL_EXPORTS || path.join( ROOT, 'exports' ) );
// "Share this build" card folders (gallery/FORMAT.md). Not served: you copy one into gallery/ yourself.
// Cloud API keys (cloud-keys.mjs): outside the served folders, on this PC only.
const cloudKeys = createKeyStore( path.resolve( process.env.THREEJS_PANEL_KEYS || path.join( os.homedir(), '.local-agent-panels', 'cloud-keys.json' ) ) );
// Files the page must never be able to fetch: machine-local lists and anything key-like.
// Extra cloud presets for tests only (THREEJS_PANEL_CLOUD_TEST, a JSON array): a fake provider on a local port.
const EXTRA_CLOUD = ( () => { try { return JSON.parse( process.env.THREEJS_PANEL_CLOUD_TEST || '[]' ); } catch { return []; } } )();
// A key is only used for a page served as this PC itself: a DNS-rebinding page arrives under another host name.
const LOCAL_HOST = ( req ) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test( req.headers.host || '' );
const CRITIQUES = path.join( DATA, 'critiques.jsonl' );
const readCritiques = () => { try { return fs.readFileSync( CRITIQUES, 'utf8' ).split( '\n' ).filter( Boolean ).map( ( l ) => JSON.parse( l ) ); } catch { return []; } };
const lessons = createLessonStore( path.join( DATA, 'lessons.local.json' ), path.join( ROOT, '..', 'shared', 'agent-core', 'lessons-seed.json' ), { fs, path } );
// The picker's Start button (model-start.mjs): a request names a model id only; commands come from providers.local.json.
const STARTER = createModelStarter( { dir: AGENT_CORE, gpuLock: () => gpuLock( AGENT_CORE ), log: ( l ) => console.log( l ) } );
const PRIVATE_FILE = /(\.local\.json|keys?\.json|\.env|\.token)$/i;
// Character mode (humanoit.mjs). Mature mode is a per-install consent setting, off by default.
const MATURE = createMatureStore( path.join( DATA, 'character-mature.local.json' ) );
const HUMANOIT = createHumanoitLink( { log: ( l ) => console.log( l ), mature: () => MATURE.on, store: path.join( DATA, 'humanoit-link.local.json' ) } );
// Sculta (sculta.mjs): an optional modelling tool the user installs; found by SCULTA_PATH, Settings or PATH.
const SCULTA = createSculta( { file: path.join( DATA, 'sculta.local.json' ), log: ( l ) => console.log( l ) } );
// Android apps (android.mjs): optional, needs the Android SDK and a JDK that the user installed.
const ANDROID = createAndroid( { data: DATA, exportsDir: EXPORTS, log: ( l ) => console.log( l ) } );
// Saved chats: one folder per run (transcript.json + transcript.md), scrubbed like share cards. THREEJS_PANEL_RUNS=off switches it off.
const runsDir = () => ( process.env.THREEJS_PANEL_RUNS === 'off' ? null : path.resolve( process.env.THREEJS_PANEL_RUNS || path.join( DATA, 'runs' ) ) );
const SHARES = path.resolve( process.env.THREEJS_PANEL_SHARES || path.join( ROOT, 'shares' ) );
const MODELS = path.resolve( process.env.THREEJS_PANEL_MODELS || path.join( ROOT, 'models' ) );
// Asset library (assets.mjs): free online sources fetched per asset, plus folders the user names. Nothing bundled.
// Materials (materials.mjs): the sample pack, what the user made, and, with their own ComfyUI running, new ones.
const MATERIALS = createMaterials( { dir: path.join( DATA, 'materials' ), packDir: path.join( ROOT, 'materials' ), gpuLock: () => gpuLock( AGENT_CORE ), pause: ( m ) => STARTER.pause( m ), log: ( l ) => console.log( l ) } );
const ASSETS = createAssets( { materials: MATERIALS, dataDir: DATA, modelsDir: MODELS, version: VERSION, mature: () => MATURE.on, log: ( l ) => console.log( l ) } );
const PLACES = createPlaces( { cacheDir: path.join( DATA, 'asset-cache' ), version: VERSION } ); // real streets from OpenStreetMap (places.mjs)
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png',
	'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
	'.txt': 'text/plain; charset=utf-8', '.ktx2': 'image/ktx2', '.webp': 'image/webp', '.mp4': 'video/mp4',
};

// Skills: the panel's own guides (skills/*.md), the CloudAI-X three.js reference skills shipped
// with it (skills/cloudai-x/, MIT), and optional local skill folders read at runtime and never
// copied: THREEJS_PANEL_SKILLS = folders separated by the path delimiter (off when unset).
const SKILL_SOURCES = [
	{ dir: path.join( ROOT, 'skills' ), filter: null, source: 'panel' },
	{ dir: path.join( ROOT, 'skills', 'cloudai-x' ), filter: null, source: 'cloudai-x' },
	{ dir: path.join( ROOT, 'skills', 'gamedev' ), filter: null, source: 'gamedev' },
	...( process.env.THREEJS_PANEL_SKILLS || '' ).split( path.delimiter ).filter( Boolean )
		.map( ( d ) => ( { dir: path.resolve( d ), filter: /^threejs-/, source: 'local' } ) ),
];

function parseSkill( file ) {

	const text = fs.readFileSync( file, 'utf8' ).replace( /^\uFEFF/, '' );
	const m = text.match( /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/ );
	const meta = {};
	let last = null;
	if ( m ) for ( const line of m[ 1 ].split( /\r?\n/ ) ) {

		const kv = line.match( /^(\w[\w-]*):\s*(.*)$/ );
		if ( kv ) { last = kv[ 1 ]; meta[ last ] = kv[ 2 ].replace( /^["']|["']$/g, '' ).replace( /^[>|]-?$/, '' ); }
		else if ( last && /^\s+\S/.test( line ) ) meta[ last ] = ( meta[ last ] + ' ' + line.trim() ).trim(); // folded YAML (description: >)

	}

	return { meta, body: m ? text.slice( m[ 0 ].length ) : text };

}

/** One short line per skill: the name and the first sentence of its description, cut to ~15 words. */
function shortDescription( d ) {

	const first = String( d || '' ).split( /(?<=\.)\s/ )[ 0 ].replace( /\.$/, '' );
	const words = first.split( /\s+/ ).filter( Boolean );
	return words.length > 15 ? words.slice( 0, 15 ).join( ' ' ) + '…' : words.join( ' ' );

}

// Short how-to guides the model loads by name: listed in one names-only line of the skills index (agent.js), so
// adding one costs a word of prompt, not a sentence.
const DECK = new Set( [ 'finished-game', 'sfx', 'vfx-bursts', 'vfx-effects', 'errors', 'why-invisible', 'many-things' ] );

function listSkills() {

	const out = new Map();
	const sculta = SCULTA.available(); // its guide is listed only when the tool is installed
	const an = ANDROID.status(), android = an.available && an.on;
	for ( const src of SKILL_SOURCES ) {

		if ( ! fs.existsSync( src.dir ) ) continue;
		for ( const e of fs.readdirSync( src.dir, { withFileTypes: true } ) ) {

			const base = e.name.replace( /\.md$/i, '' );
			if ( src.filter && ! src.filter.test( base ) ) continue;
			let isDir = e.isDirectory();
			if ( e.isSymbolicLink() ) try { isDir = fs.statSync( path.join( src.dir, e.name ) ).isDirectory(); } catch { continue; }
			const file = isDir ? path.join( src.dir, e.name, 'SKILL.md' ) : ( /\.md$/i.test( e.name ) && e.name !== 'README.md' ? path.join( src.dir, e.name ) : null );
			if ( ! file || ! fs.existsSync( file ) ) continue;
			try {

				const { meta } = parseSkill( file );
				const name = meta.name || base;
				if ( ( name === 'sculta-props' || name === 'print-parts' ) && ! sculta ) continue;
				if ( name === 'android-apps' && ! android ) continue;
				// Humanoit's workflows are their own group: named in the index, described only in Character mode's instructions
				if ( ! out.has( name ) ) out.set( name, { name, description: shortDescription( meta.description ), source: src.source === 'panel' && /^humanoit-/.test( name ) ? 'humanoit' : src.source === 'panel' && DECK.has( name ) ? 'deck' : src.source, file } );

			} catch { /* unreadable: skip */ }

		}

	}

	return [ ...out.values() ];

}

const jobs = new Map(); // id -> { descriptor, settings, resolve }

function send( res, code, body, type = 'application/json' ) {

	const data = typeof body === 'string' || Buffer.isBuffer( body ) ? body : JSON.stringify( body );
	res.writeHead( code, { 'Content-Type': type, 'Cache-Control': 'no-store' } );
	res.end( data );

}

function readBody( req, limit = 200 * 1024 * 1024 ) {

	return new Promise( ( resolve, reject ) => {

		const parts = [];
		let n = 0;
		req.on( 'data', ( c ) => { n += c.length; if ( n > limit ) { reject( new Error( 'body too large' ) ); req.destroy(); } else parts.push( c ); } );
		req.on( 'end', () => resolve( Buffer.concat( parts ) ) );
		req.on( 'error', reject );

	} );

}

function isLoopback( u ) {

	return [ '127.0.0.1', 'localhost', '[::1]', '::1' ].includes( u.hostname );

}

async function proxy( req, res, url, root ) {

	let base;
	try { base = new URL( url.searchParams.get( 'base' ) || 'http://127.0.0.1:8080/v1' ); } catch { return send( res, 400, { error: 'bad base URL' } ); }
	const cloud = cloudPresetFor( [ ...( loadProviders( AGENT_CORE ).cloud_presets || [] ), ...EXTRA_CLOUD ], base.href );
	if ( ! cloud && ! isLoopback( base ) && process.env.ALLOW_REMOTE_LLM !== '1' ) return send( res, 403, { error: 'non-loopback backend refused; set ALLOW_REMOTE_LLM=1 to allow' } );
	const sub = url.pathname.replace( /^\/llm(root)?/, '' );
	let basePath = base.pathname.replace( /\/$/, '' );
	if ( root ) basePath = basePath.replace( /\/v1$/, '' );
	const target = new URL( base.origin + basePath + sub );
	let body = req.method === 'POST' ? await readBody( req ) : undefined;
	// Mature mode: no user photos and no pictures of people reach the model, whatever the page sends.
	if ( body && MATURE.on ) { const f = filterLlmBody( body, HUMANOIT.seen, ASSETS.isThing ); body = f.buf; if ( f.stripped ) console.log( `[mature] removed ${ f.stripped } picture(s) from a model request` ); }
	const headers = { 'Content-Type': 'application/json' };
	if ( process.env.LLM_API_KEY ) headers.Authorization = 'Bearer ' + process.env.LLM_API_KEY;
	if ( cloud ) {

		// Only the panel's own page (same origin) may use a saved key; an exported game is served sandboxed, so its
		// requests carry Origin: null and are refused here.
		const origin = req.headers.origin;
		if ( ! LOCAL_HOST( req ) || ( origin && origin !== `http://${ req.headers.host }` ) ) return send( res, 403, { error: 'a cloud key is only used for the panel itself' } );
		const key = cloudKeys.get( cloud.id );
		if ( ! key && ! process.env.LLM_API_KEY ) return send( res, 401, { error: `no API key saved for ${ cloud.name }: add one in the model picker (Provider tab)` } );
		if ( key ) headers.Authorization = 'Bearer ' + key;
		body = body && adaptBody( cloud, body );

	}
	try {

		const r = await fetch( target, { method: req.method, headers, body } );
		const buf = Buffer.from( await r.arrayBuffer() );
		send( res, r.status, buf, r.headers.get( 'content-type' ) || 'application/json' );

	} catch ( e ) {

		send( res, 502, { error: `cannot reach ${ target.origin }: ${ e.cause?.code || e.message }` } );

	}

}

function listModels() {

	const out = [];
	const walk = ( dir, rel ) => {

		for ( const e of fs.readdirSync( dir, { withFileTypes: true } ) ) {

			const r = rel ? rel + '/' + e.name : e.name;
			if ( e.isDirectory() ) walk( path.join( dir, e.name ), r );
			else if ( /\.(glb|gltf)$/i.test( e.name ) ) out.push( r );

		}

	};
	if ( fs.existsSync( MODELS ) ) walk( MODELS, '' );
	return out.sort();

}

function serveFile( res, file, extra = {} ) {

	fs.stat( file, ( err, st ) => {

		if ( err || ! st.isFile() ) return send( res, 404, { error: 'not found' } );
		res.writeHead( 200, { 'Content-Type': TYPES[ path.extname( file ).toLowerCase() ] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store', ...extra } );
		fs.createReadStream( file ).pipe( res );

	} );

}

/** Resolve a URL path inside `base`, refusing anything that escapes it. */
function inside( base, rel ) {

	const p = path.resolve( base, '.' + path.posix.normalize( '/' + decodeURIComponent( rel ) ) );
	return p === base || p.startsWith( base + path.sep ) ? p : null;

}

export function createServer() {

	return http.createServer( async ( req, res ) => {

		const url = new URL( req.url, 'http://127.0.0.1' );
		const p = url.pathname;
		try {

			// Mature mode (18+) for the whole panel: one consent setting per install, off by default (js/mature.js).
			// /humanoit/mature is the same setting under its first name.
			if ( p === '/api/mature' ) {

				if ( req.method !== 'POST' ) return send( res, 200, MATURE.state() );
				const b = JSON.parse( String( await readBody( req, 64 * 1024 ) ) || '{}' );
				return send( res, 200, MATURE.set( b.on === true, b.confirm18 ) );

			}
			if ( p.startsWith( '/humanoit/' ) ) return await handleHumanoit( HUMANOIT, req, res, url, { send, readBody, serveFile, exportsDir: EXPORTS, modelsDir: MODELS, mature: MATURE } );
			// "Try it without a model": a scripted OpenAI-compatible model (shared/agent-core/demo-scripts.json).
			if ( p.startsWith( '/demo/' ) ) {

				const out = demoRoute( AGENT_CORE, 'threejs', p.slice( '/demo'.length ), req.method === 'POST' ? JSON.parse( String( await readBody( req ) ) || '{}' ) : null );
				return out ? send( res, 200, out ) : send( res, 404, { error: 'not a demo path' } );

			}

			// First-run setup: the servers to try, in order, and a model suggestion for this GPU.
			// THREEJS_PANEL_DETECT (comma-separated /v1 URLs, may be empty) replaces the list, for tests and recordings.
			if ( p === '/api/firstrun' ) {

				const prov = loadProviders( AGENT_CORE );
				const env = process.env.THREEJS_PANEL_DETECT;
				const detect = env != null ? env.split( ',' ).map( ( b ) => b.trim() ).filter( Boolean ) : prov.detect_order.map( ( id ) => prov.presets.find( ( x ) => x.id === id )?.base ).filter( Boolean );
				const gpu = process.env.THREEJS_PANEL_GPU ? JSON.parse( process.env.THREEJS_PANEL_GPU ) : await gpuInfo();
				return send( res, 200, { ...prov, cloud_presets: [ ...( prov.cloud_presets || [] ), ...EXTRA_CLOUD ], detect, gpu, tier: tierFor( prov, gpu?.vram_gb ) } );

			}

			// Cloud API keys: the page can save or remove one, and see only whether it is set and its last four characters.
			if ( p === '/api/keys' ) {

				const origin = req.headers.origin;
				if ( ! LOCAL_HOST( req ) ) return send( res, 403, { error: 'keys are only shown to the panel on this PC' } );
				if ( req.method !== 'GET' && origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'keys can only be changed from the panel' } );
				const known = [ ...( loadProviders( AGENT_CORE ).cloud_presets || [] ), ...EXTRA_CLOUD ].map( ( x ) => x.id );
				if ( req.method === 'POST' ) {

					const b = JSON.parse( String( await readBody( req, 64 * 1024 ) ) || '{}' );
					if ( ! known.includes( b.provider ) ) return send( res, 400, { error: 'unknown provider' } );
					if ( b.remove ) cloudKeys.remove( b.provider );
					else if ( ! cloudKeys.set( b.provider, b.key ) ) return send( res, 400, { error: 'that does not look like an API key' } );

				}

				return send( res, 200, { keys: cloudKeys.masked() } );

			}

			// "Waiting for the GPU" note: who holds this PC's shared GPU lock, if it has one (AGENT_GPU_LOCK or
			// providers.local.json gpu_lock). Only the holder's name and time leave the server, never the file path.
			if ( p === '/api/model-start' || p.startsWith( '/api/model-start/' ) ) return await handleModelStart( STARTER, req, res, url, { send, readBody } );

			if ( p === '/api/gpulock' ) {

				const g = gpuLock( AGENT_CORE );
				return send( res, 200, { held: g.held, holder: g.holder, since: g.since } );

			}

			// "Share this build": the page sends the run and a viewport picture; the card is built from an allow-list,
			// scrubbed, leak-checked and written to SHARES. Keys, paths and user names never get in (share-card.mjs).
			if ( p === '/api/share' && req.method === 'POST' ) {

				const b = JSON.parse( String( await readBody( req, 40 * 1024 * 1024 ) ) || '{}' );
				if ( MATURE.on || ( b.runs || [] ).some( ( r ) => r?.mature || JSON.stringify( r ?? '' ).includes( 'age_restricted' ) ) ) return send( res, 403, { ok: false, error: 'Mature builds are never shared to the gallery.' } );
				if ( ( b.runs || [] ).some( ( r ) => r?.metahuman || JSON.stringify( r ?? '' ).includes( 'metahuman:' ) ) ) return send( res, 403, { ok: false, error: 'Builds with MetaHumans are not shared to the gallery (Epic licence: no AI training or testing).' } );
				const prov = loadProviders( AGENT_CORE );
				const local = JSON.parse( ( () => { try { return fs.readFileSync( path.join( AGENT_CORE, 'providers.local.json' ), 'utf8' ); } catch { return '{}'; } } )() );
				const words = privateWords( AGENT_CORE ), secrets = cloudKeys.all();
				const preset = [ ...prov.presets, ...( prov.cloud_presets || [] ), ...EXTRA_CLOUD ].find( ( x ) => x.id === b.provider ) || {};
				const where = preset.cloud ? 'cloud' : 'local';
				const port = ( () => { try { return + new URL( b.base || preset.base || '' ).port; } catch { return 0; } } )();
				const provider = where === 'cloud' ? preset.name : port === 1234 ? 'LM Studio' : port === 11434 ? 'Ollama' : b.demo ? 'scripted demo' : 'llama.cpp-compatible server';
				const id = String( b.model || '' ).split( /[\\/]/ ).pop().replace( /\.gguf$/i, '' );
				const gpu = where === 'local' ? await gpuInfo() : null;
				const runs = Array.isArray( b.runs ) ? b.runs : [];
				const card = buildCard( {
					title: b.title, prompt: b.prompt, engine: { name: 'three.js', version: 'r' + ( b.three || '' ) }, panel: { name: 'threejs', version: VERSION },
					model: { name: ( local.share_names || {} )[ id ] || id, where, provider,
						settings: Object.fromEntries( Object.entries( b.settings || {} ).filter( ( [ k ] ) => ! ( preset.omit || [] ).includes( k ) ) ) },   // what the provider actually got
					numbers: runNumbers( runs.at( - 1 ) || {} ), objects: b.objects,
					hardware: gpu ? { gpu: gpu.name, vram_gb: gpu.vram_gb, ram_gb: Math.round( os.totalmem() / 2 ** 30 ) } : null,
					files: { picture: 'picture.jpg', run_log: b.include_log ? 'run-log.json' : null },
				}, new Date(), { secrets, words } );
				const pic = /^data:image\/jpeg;base64,/.test( b.picture || '' ) ? Buffer.from( b.picture.split( ',' )[ 1 ], 'base64' ) : null;
				if ( ! pic ) return send( res, 400, { error: 'the picture must be a JPEG data URL' } );
				fs.mkdirSync( SHARES, { recursive: true } );
				const out = writeCard( SHARES, card, { 'picture.jpg': pic, 'run-log.json': b.include_log ? runLog( runs, secrets, words ) : null }, { words, secrets } );
				return out.ok ? send( res, 200, { ok: true, name: out.name, folder: out.dir, card } ) : send( res, 422, { ok: false, leaks: out.leaks } );

			}

			// A copy of a build card with its critique on it (the user pressed the button): the card goes through the
			// same allow-list and leak check as Share this build, into the same shares folder, still unapproved.
			if ( p === '/api/share/with-critique' && req.method === 'POST' ) {

				if ( MATURE.on ) return send( res, 403, { ok: false, error: 'Mature builds are never shared to the gallery.' } );

				if ( ! LOCAL_HOST( req ) || req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
				const b = JSON.parse( String( await readBody( req, 20 * 1024 * 1024 ) ) || '{}' );
				const words = privateWords( AGENT_CORE ), secrets = cloudKeys.all();
				const c = b.card || {};
				if ( ! b.critique || c.format !== 'local-agent-panels/build-card@1' ) return send( res, 400, { error: 'a build card and a critique are needed' } );
				const card = buildCard( { ...c, objects: c.numbers?.objects, files: { picture: 'picture.jpg' }, critique: b.critique }, c.date ? new Date( c.date ) : new Date(), { secrets, words } );
				const pic = /^data:image\/jpeg;base64,/.test( b.picture || '' ) ? Buffer.from( b.picture.split( ',' )[ 1 ], 'base64' ) : null;
				if ( ! pic ) return send( res, 400, { error: 'the picture must be a JPEG data URL' } );
				fs.mkdirSync( SHARES, { recursive: true } );
				const out = writeCard( SHARES, card, { 'picture.jpg': pic }, { words, secrets } );
				return out.ok ? send( res, 200, { ok: true, name: out.name, card } ) : send( res, 422, { ok: false, leaks: out.leaks } );

			}

			// Save the chat: the panel posts the run as it goes and the transcript is written into the runs folder.
			// Only the panel's own page may call these; the folder name is made from the id here, and "open" takes an
			// id only, never a path.
			if ( ( p === '/api/runs/save' || p === '/api/runs/open' ) && req.method === 'POST' ) {

				if ( ! LOCAL_HOST( req ) || req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
				const RUNS = runsDir();
				if ( ! RUNS ) return send( res, 200, { ok: false, off: true } );
				const b = JSON.parse( String( await readBody( req, 8 * 1024 * 1024 ) ) || '{}' );
				if ( ! /^[A-Za-z0-9_-]{1,80}$/.test( String( b.id || '' ) ) ) return send( res, 400, { error: 'a run id is needed' } );
				if ( p === '/api/runs/save' ) {

					if ( MATURE.on || b.run?.mature ) return send( res, 200, { ok: false, off: true } ); // mature builds are not written down
					const t = buildTranscript( { run: b.run || {}, plan: b.plan, model: b.model, engine: 'three.js r' + String( b.three || '' ).replace( /[^\w.]/g, '' ), panel: 'threejs panel ' + VERSION }, { secrets: cloudKeys.all(), words: privateWords( AGENT_CORE ) } );
					const out = writeTranscript( RUNS, b.id, t );
					return send( res, 200, { ok: true, id: out.id, folder: out.dir, rounds: t.rounds.length } );

				}
				const dir = path.join( RUNS, b.id );
				if ( ! fs.existsSync( path.join( dir, 'transcript.json' ) ) ) return send( res, 404, { error: 'no saved run with this id' } );
				if ( ! b.dry && process.env.THREEJS_PANEL_NO_OPEN !== '1' ) spawn( process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open', [ dir ], { detached: true, stdio: 'ignore' } ).on( 'error', () => {} ).unref();
				return send( res, 200, { ok: true, folder: dir } );

			}

			// Repeated findings: the panel reports the kinds of findings a run had; a kind seen in three runs gets a proposed lesson.
			if ( p === '/api/findings' && req.method === 'POST' ) {

				if ( ! LOCAL_HOST( req ) || req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
				const RUNS = runsDir();
				if ( ! RUNS || MATURE.on ) return send( res, 200, { ok: false, off: true } );
				const b = JSON.parse( String( await readBody( req, 64 * 1024 ) ) || '{}' );
				const log = createFindingLog( path.join( RUNS, 'findings.jsonl' ) );
				if ( ! log.add( { id: b.id, kinds: b.kinds, model: b.model } ) ) return send( res, 400, { error: 'a run id is needed' } );
				const proposed = proposeLessons( log, lessons, { panel: 'threejs', lessonsFile: path.join( DATA, 'lessons.local.json' ) } );
				return send( res, 200, { ok: true, proposed: proposed.map( ( l ) => ( { id: l.id, text: l.text, kind: l.kind, runs: l.runs } ) ) } );

			}

			if ( p === '/api/runs/transcript' && req.method === 'GET' ) { // a saved transcript, for the panel on this PC

				const id = url.searchParams.get( 'id' ) || '', RUNS = runsDir();
				if ( ! LOCAL_HOST( req ) || ( req.headers.origin && req.headers.origin !== `http://${ req.headers.host }` ) || req.headers[ 'sec-fetch-site' ] === 'cross-site' ) return send( res, 403, { error: 'only the panel on this PC' } );
				if ( ! RUNS || ! /^[A-Za-z0-9_-]{1,80}$/.test( id ) ) return send( res, 404, { error: 'no saved run with this id' } );
				try { return send( res, 200, { ok: true, transcript: JSON.parse( fs.readFileSync( path.join( RUNS, id, 'transcript.json' ), 'utf8' ) ), markdown: fs.readFileSync( path.join( RUNS, id, 'transcript.md' ), 'utf8' ) } ); } catch { return send( res, 404, { error: 'no saved run with this id' } ); }

			}

			if ( p.startsWith( '/llmroot/' ) ) return await proxy( req, res, url, true );
			if ( p.startsWith( '/llm/' ) ) return await proxy( req, res, url, false );
			if ( p === '/api/export' && req.method === 'POST' ) {

				const slug = ( url.searchParams.get( 'name' ) || 'game' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 60 ) || 'game';
				fs.mkdirSync( EXPORTS, { recursive: true } );
				const file = path.join( EXPORTS, slug + '.html' );
				fs.writeFileSync( file, await readBody( req, 300 * 1024 * 1024 ) );
				return send( res, 200, { ok: true, file: 'exports/' + slug + '.html', url: '/exports/' + slug + '.html' } );

			}

			// A part for a 3D printer (make_part), saved beside the exported games.
			if ( p === '/api/export-stl' && req.method === 'POST' ) {

				const slug = ( url.searchParams.get( 'name' ) || 'part' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 60 ) || 'part';
				const body = await readBody( req, 100 * 1024 * 1024 );
				if ( body.length < 84 || body.length !== 84 + body.readUInt32LE( 80 ) * 50 ) return send( res, 400, { error: 'not an STL file' } );
				fs.mkdirSync( EXPORTS, { recursive: true } );
				fs.writeFileSync( path.join( EXPORTS, slug + '.stl' ), body );
				return send( res, 200, { ok: true, file: 'exports/' + slug + '.stl', url: '/exports/' + slug + '.stl' } );

			}

			if ( p.startsWith( '/exports/' ) ) {

				const f = inside( EXPORTS, p.slice( '/exports/'.length ) );
				// sandboxed: an exported game runs with no origin of its own, so it can't call the panel's API or use its keys
				return f ? serveFile( res, f, { 'Content-Security-Policy': 'sandbox allow-scripts allow-pointer-lock allow-popups' } ) : send( res, 403, { error: 'outside the exports folder' } );

			}

			// App launchers and dashboards check this to show the panel as up.
			if ( p === '/api/health' ) return send( res, 200, { ok: true, app: 'threejs-panel', version: VERSION, three: 'r188' } );

			if ( p === '/api/profiles' ) {

				const f = path.join( ROOT, '..', 'shared', 'agent-core', 'model-profiles.json' );
				if ( ! fs.existsSync( f ) ) return send( res, 200, { models: [] } );
				try {

					// Re-read on every request: the file changes after each tune. Local file paths never leave the machine.
					const strip = ( v ) => Array.isArray( v ) ? v.map( strip ) : v && typeof v === 'object'
						? Object.fromEntries( Object.entries( v ).filter( ( [ k ] ) => k !== 'files' && k !== 'file' ).map( ( [ k, x ] ) => [ k, strip( x ) ] ) )
						: typeof v === 'string' && /^[A-Za-z]:[\\/]|^\/(home|Users)\//.test( v ) ? '(local path)' : v;
					// model-profiles.local.json may reorder and relabel the list for this computer (first = the daily pick).
					const local = ( () => { try { return JSON.parse( fs.readFileSync( f.replace( /\.json$/, '.local.json' ), 'utf8' ) ); } catch { return null; } } )();
					return send( res, 200, strip( localProfiles( JSON.parse( fs.readFileSync( f, 'utf8' ) ), local ) ) );

				} catch ( e ) { return send( res, 200, e.code === 'ENOENT' ? { models: [] } : { models: [], error: 'model-profiles.json could not be read: ' + ( e instanceof SyntaxError ? e.message : e.code || 'error' ) } ); }

			}

			if ( p === '/api/docs' ) {

				DOCS ??= [ ...loadDocs( path.join( ROOT, 'vendor', 'three', 'docs' ) ), ...loadRecipes( path.join( ROOT, 'vendor', 'three' ) ) ]; // + official examples and manual
				const name = url.searchParams.get( 'name' );
				if ( name ) {

					const d = getDoc( DOCS, name );
					if ( ! d ) return send( res, 200, { error: `No page "${ name }".`, close: searchDocs( DOCS, name, 6 ).map( ( x ) => x.name ) } );
					return send( res, 200, { name: d.name, kind: d.kind, text: trimDoc( d, url.searchParams.get( 'focus' ) || '' ) } );

				}

				const q = url.searchParams.get( 'q' ) || '';
				return send( res, 200, { results: searchDocs( DOCS, q, 8, url.searchParams.get( 'kind' ) || null ).map( ( d ) => ( { name: d.name, kind: d.kind, summary: d.summary.slice( 0, 140 ) } ) ) } );

			}

			if ( p.startsWith( '/shared/agent-core/' ) ) {

				const f = inside( path.join( ROOT, '..', 'shared', 'agent-core' ), p.slice( '/shared/agent-core/'.length ) );
				return f && ! PRIVATE_FILE.test( f ) ? serveFile( res, f ) : send( res, 403, { error: 'forbidden' } );

			}

			// Test prompts page (testlib.mjs): the prompt list, the dataset group and the results store.
			if ( p === '/api/tests' ) {

				const t = loadTests(), d = dataset();
				return send( res, 200, { ...t, prompts: t.prompts.map( ( { text, ...x } ) => x ), dataset: d ? { ...d.meta, domains: d.domains } : null } );

			}
			if ( p === '/api/tests/item' ) { const it = testItem( url.searchParams.get( 'id' ) ); return it ? send( res, 200, it ) : send( res, 404, { error: 'no such test prompt' } ); }
			if ( p === '/api/dataset' ) return send( res, 200, datasetQuery( Object.fromEntries( url.searchParams ) ) );
			if ( p.startsWith( '/dataset/' ) ) {

				// thumb/<id>.webp from datasets/ccore, ref/<id>.html from the local refs folder. The page shows a reference only
				// in a sandboxed iframe (no same-origin).
				const d = dataset(), rel = p.slice( '/dataset/'.length );
				const rm = rel.match( /^ref\/([\w-]+)\.html$/ );
				if ( d && rm ) {

					// Offline: the references import three.js 0.160 from cdnjs; point them at the panel's own copy (r188).
					// A few use the old non-module r128 build, which has no local copy: those still need internet.
					const html = refHtml( rm[ 1 ] );
					if ( ! html ) return send( res, 404, { error: 'no reference for this scene' } );
					const local = `http://${ req.headers.host }/vendor/three/three.module.js`;
					const out = html.replace( /https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/0\.160\.0\/three\.module(?:\.min)?\.js/g, local );
					res.writeHead( 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } );
					return res.end( out );

				}
				const tm = rel.match( /^thumb\/([\w-]+)\.(?:webp|jpg)$/ ); // .jpg kept for older callers; the bytes are WebP
				if ( d && tm ) {

					const b = thumbBytes( tm[ 1 ] );
					if ( ! b ) return send( res, 404, { error: 'no thumbnail' } );
					res.writeHead( 200, { 'Content-Type': 'image/webp', 'Content-Length': b.length, 'Cache-Control': 'max-age=86400' } );
					return res.end( b );

				}
				return send( res, 404, { error: 'no dataset' } );

			}
			// Critiques (shared/agent-core/critique.mjs): saved with the run they review, keyed by the Compare view's key
			// (r:<rid> for a result, c:<folder> for a card, chat:<time> for a chat run). Lessons: seeds + the user's own.
			if ( p === '/api/critiques' || p === '/api/lessons' ) {

				if ( ! LOCAL_HOST( req ) || ( req.method !== 'GET' && req.headers.origin !== `http://${ req.headers.host }` ) ) return send( res, 403, { error: 'only the panel on this PC' } );
				if ( p === '/api/critiques' ) {

					if ( req.method === 'GET' ) return send( res, 200, { critiques: readCritiques() } );
					const { key, critique } = JSON.parse( ( await readBody( req, 256 * 1024 ) ).toString( 'utf8' ) );
					if ( ! key || ! critique ) return send( res, 400, { error: 'key and critique needed' } );
					fs.mkdirSync( DATA, { recursive: true } );
					fs.appendFileSync( CRITIQUES, JSON.stringify( { key: String( key ).slice( 0, 200 ), critique } ) + '\n' );
					return send( res, 200, { ok: true } );

				}
				if ( req.method === 'GET' ) return send( res, 200, { lessons: lessons.list( 'threejs' ) } );
				const b = JSON.parse( ( await readBody( req, 64 * 1024 ) ).toString( 'utf8' ) );
				const rows = readResults(), row = ( rid ) => rows.find( ( r ) => r.rid === rid );
				const out = b.action === 'add' ? lessons.add( { text: b.text, panel: 'threejs', source: b.source } )
					: b.action === 'prove' ? lessons.prove( b.id, row( b.before ), row( b.after ) )
						: b.action === 'unprove' ? lessons.unprove( b.id ) : b.action === 'remove' ? lessons.remove( b.id ) : null;
				return out ? send( res, 200, { lesson: out, lessons: lessons.list( 'threejs' ) } ) : send( res, 400, { error: b.action === 'prove' ? 'a lesson is proven only by the same prompt run without it and then with it' : 'nothing to do' } );

			}
			if ( p === '/api/results' && req.method === 'POST' ) {

				const body = JSON.parse( ( await readBody( req, 20 * 1024 * 1024 ) ).toString( 'utf8' ) );
				const { thumb, ...row } = body;
				return send( res, 200, addResult( row, thumb ) );

			}
			if ( p === '/api/results' ) return send( res, 200, { results: readResults() } );
			if ( p.startsWith( '/results/thumb/' ) ) { const f = thumbPath( decodeURIComponent( p.slice( 15 ) ) ); return f ? serveFile( res, f ) : send( res, 403, { error: 'forbidden' } ); }
			if ( p === '/api/results/file' ) { const f = resultFile( url.searchParams.get( 'rid' ), url.searchParams.get( 'name' ) || '' ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }

			if ( p === '/api/place' ) {

				if ( ! LOCAL_HOST( req ) || req.method !== 'POST' || req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
				const b = JSON.parse( String( await readBody( req, 8192 ) ) || '{}' );
				try { return send( res, 200, await PLACES.place( { where: b.where, lat: b.lat, lon: b.lon, radius: b.radius } ) ); } catch ( e ) { return send( res, 200, { ok: false, error: e.message } ); }

			}
			if ( p === '/api/assets' || p.startsWith( '/api/assets/' ) ) return await handleAssets( ASSETS, req, res, url, { send, readBody, serveFile, local: LOCAL_HOST, exportsDir: EXPORTS } );
			if ( p === '/api/materials' || p.startsWith( '/api/materials/' ) ) return await handleMaterials( MATERIALS, req, res, url, { send, readBody, serveFile, local: LOCAL_HOST } );
			if ( p === '/api/android' || p.startsWith( '/api/android/' ) ) return await handleAndroid( ANDROID, req, res, url, { send, readBody, local: LOCAL_HOST } );
			if ( p === '/api/sculta' || p.startsWith( '/api/sculta/' ) ) return await handleSculta( SCULTA, req, res, url, { send, readBody, local: LOCAL_HOST } );
			if ( p === '/api/skills' ) return send( res, 200, { skills: listSkills().map( ( { file, ...k } ) => k ) } );
			if ( p.startsWith( '/api/skills/' ) ) {

				const k = listSkills().find( ( x ) => x.name === decodeURIComponent( p.slice( 12 ) ) );
				if ( ! k ) return send( res, 404, { error: 'no such skill' } );
				const { body } = parseSkill( k.file );
				// Humanoit's workflows: the panel's copy, plus the user's installed Humanoit skill when its folder is known.
				if ( k.source === 'humanoit' ) { const g = humanoitGuide( k.name, body.trim(), humanoitDir( HUMANOIT.dir?.() ) ); return send( res, 200, { name: k.name, source: g.source, text: g.text } ); }
				// Sculta's guide ends with the tool's own language reference, asked from the installed program each time.
				if ( k.name === 'sculta-props' ) { const spec = await SCULTA.spec(), st = await SCULTA.status(); return send( res, 200, { name: k.name, source: k.source, text: body.trim() + ( spec ? `\n\n## Language reference (printed by your installed Sculta ${ st.version })\n${ spec }` : '' ) } ); }
				return send( res, 200, { name: k.name, source: k.source, text: body.trim() } );

			}

			if ( p === '/models/index.json' ) return send( res, 200, { files: listModels() } );
			if ( p.startsWith( '/models/' ) ) {

				const f = inside( MODELS, p.slice( '/models/'.length ) );
				return f ? serveFile( res, f ) : send( res, 403, { error: 'outside the models folder' } );

			}

			if ( p.startsWith( '/api/job/' ) ) {

				const job = jobs.get( decodeURIComponent( p.slice( 9 ) ) );
				return job ? send( res, 200, { descriptor: job.descriptor, settings: job.settings } ) : send( res, 404, { error: 'no such job' } );

			}

			if ( p.startsWith( '/api/result/' ) && req.method === 'POST' ) {

				const id = decodeURIComponent( p.slice( 12 ) );
				const job = jobs.get( id );
				if ( ! job ) return send( res, 404, { error: 'no such job' } );
				const result = JSON.parse( ( await readBody( req ) ).toString( 'utf8' ) );
				job.resolve( result );
				return send( res, 200, { ok: true } );

			}

			if ( p.startsWith( '/harness/' ) || p.startsWith( '/out/' ) || p.startsWith( '/data/' ) || p.endsWith( '.mjs' ) || p.endsWith( '.local.json' ) ) return send( res, 404, { error: 'not found' } );
			const f0 = inside( ROOT, p === '/' ? 'index.html' : p.slice( 1 ) );
			const f = f0 && ! PRIVATE_FILE.test( f0 ) ? f0 : null;
			// three.js may be loaded by the sandboxed reference frames (opaque origin), which need CORS for module scripts.
			return f ? serveFile( res, f, p.startsWith( '/vendor/three/' ) ? { 'Access-Control-Allow-Origin': '*' } : {} ) : send( res, 403, { error: 'forbidden' } );

		} catch ( e ) {

			send( res, 500, { error: String( e.message || e ) } );

		}

	} );

}

/** Register a harness job; returns a promise of the page's result. */
export function addJob( id, descriptor, settings ) {

	return new Promise( ( resolve ) => jobs.set( id, { descriptor, settings, resolve } ) );

}

export function listen( server, port ) {

	return new Promise( ( resolve, reject ) => {

		server.once( 'error', reject );
		server.listen( port, '127.0.0.1', () => resolve( server.address().port ) );

	} );

}

if ( process.argv[ 1 ] && path.resolve( process.argv[ 1 ] ) === fileURLToPath( import.meta.url ) ) {

	const i = process.argv.indexOf( '--port' );
	const port = i > 0 ? + process.argv[ i + 1 ] : + ( process.env.PORT || 8870 );
	const s = createServer();
	listen( s, port ).then( ( p ) => console.log( `three.js Local Agent Panel: http://127.0.0.1:${ p }/  (models folder: ${ MODELS })` ) );

}
