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
import { loadDocs, searchDocs, getDoc, trimDoc } from './docs-search.mjs';
import { refHtml, thumbBytes, loadTests, testItem, dataset, datasetQuery, readResults, addResult, thumbPath, resultFile, DATASET } from './testlib.mjs';

const ROOT = path.dirname( fileURLToPath( import.meta.url ) );
const VERSION = '0.1.1';
let DOCS = null; // official three.js r187 docs, loaded on first use
const EXPORTS = path.resolve( process.env.THREEJS_PANEL_EXPORTS || path.join( ROOT, 'exports' ) );
const MODELS = path.resolve( process.env.THREEJS_PANEL_MODELS || path.join( ROOT, 'models' ) );
const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png',
	'.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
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

function listSkills() {

	const out = new Map();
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
				if ( ! out.has( name ) ) out.set( name, { name, description: shortDescription( meta.description ), source: src.source, file } );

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
	if ( ! isLoopback( base ) && process.env.ALLOW_REMOTE_LLM !== '1' ) return send( res, 403, { error: 'non-loopback backend refused; set ALLOW_REMOTE_LLM=1 to allow' } );
	const sub = url.pathname.replace( /^\/llm(root)?/, '' );
	let basePath = base.pathname.replace( /\/$/, '' );
	if ( root ) basePath = basePath.replace( /\/v1$/, '' );
	const target = new URL( base.origin + basePath + sub );
	const body = req.method === 'POST' ? await readBody( req ) : undefined;
	const headers = { 'Content-Type': 'application/json' };
	if ( process.env.LLM_API_KEY ) headers.Authorization = 'Bearer ' + process.env.LLM_API_KEY;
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

			if ( p.startsWith( '/llmroot/' ) ) return await proxy( req, res, url, true );
			if ( p.startsWith( '/llm/' ) ) return await proxy( req, res, url, false );
			if ( p === '/api/export' && req.method === 'POST' ) {

				const slug = ( url.searchParams.get( 'name' ) || 'game' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 60 ) || 'game';
				fs.mkdirSync( EXPORTS, { recursive: true } );
				const file = path.join( EXPORTS, slug + '.html' );
				fs.writeFileSync( file, await readBody( req, 50 * 1024 * 1024 ) );
				return send( res, 200, { ok: true, file: 'exports/' + slug + '.html', url: '/exports/' + slug + '.html' } );

			}

			if ( p.startsWith( '/exports/' ) ) {

				const f = inside( EXPORTS, p.slice( '/exports/'.length ) );
				return f ? serveFile( res, f ) : send( res, 403, { error: 'outside the exports folder' } );

			}

			// App launchers and dashboards check this to show the panel as up.
			if ( p === '/api/health' ) return send( res, 200, { ok: true, app: 'threejs-panel', version: VERSION, three: 'r187' } );

			if ( p === '/api/profiles' ) {

				const f = path.join( ROOT, '..', 'shared', 'agent-core', 'model-profiles.json' );
				if ( ! fs.existsSync( f ) ) return send( res, 200, { models: [] } );
				try {

					// Re-read on every request: the file changes after each tune. Local file paths never leave the machine.
					const strip = ( v ) => Array.isArray( v ) ? v.map( strip ) : v && typeof v === 'object'
						? Object.fromEntries( Object.entries( v ).filter( ( [ k ] ) => k !== 'files' && k !== 'file' ).map( ( [ k, x ] ) => [ k, strip( x ) ] ) )
						: typeof v === 'string' && /^[A-Za-z]:[\\/]|^\/(home|Users)\//.test( v ) ? '(local path)' : v;
					return send( res, 200, strip( JSON.parse( fs.readFileSync( f, 'utf8' ) ) ) );

				} catch ( e ) { return send( res, 200, e.code === 'ENOENT' ? { models: [] } : { models: [], error: 'model-profiles.json could not be read: ' + ( e instanceof SyntaxError ? e.message : e.code || 'error' ) } ); }

			}

			if ( p === '/api/docs' ) {

				DOCS ??= loadDocs( path.join( ROOT, 'vendor', 'three', 'docs' ) );
				const name = url.searchParams.get( 'name' );
				if ( name ) {

					const d = getDoc( DOCS, name );
					if ( ! d ) return send( res, 200, { error: `No page "${ name }".`, close: searchDocs( DOCS, name, 6 ).map( ( x ) => x.name ) } );
					return send( res, 200, { name: d.name, kind: d.kind, text: trimDoc( d, url.searchParams.get( 'focus' ) || '' ) } );

				}

				const q = url.searchParams.get( 'q' ) || '';
				return send( res, 200, { results: searchDocs( DOCS, q, 8 ).map( ( d ) => ( { name: d.name, kind: d.kind, summary: d.summary.slice( 0, 140 ) } ) ) } );

			}

			if ( p.startsWith( '/shared/agent-core/' ) ) {

				const f = inside( path.join( ROOT, '..', 'shared', 'agent-core' ), p.slice( '/shared/agent-core/'.length ) );
				return f ? serveFile( res, f ) : send( res, 403, { error: 'forbidden' } );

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

					// Offline: the references import three.js 0.160 from cdnjs; point them at the panel's own copy (r187).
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
			if ( p === '/api/results' && req.method === 'POST' ) {

				const body = JSON.parse( ( await readBody( req, 20 * 1024 * 1024 ) ).toString( 'utf8' ) );
				const { thumb, ...row } = body;
				return send( res, 200, addResult( row, thumb ) );

			}
			if ( p === '/api/results' ) return send( res, 200, { results: readResults() } );
			if ( p.startsWith( '/results/thumb/' ) ) { const f = thumbPath( decodeURIComponent( p.slice( 15 ) ) ); return f ? serveFile( res, f ) : send( res, 403, { error: 'forbidden' } ); }
			if ( p === '/api/results/file' ) { const f = resultFile( url.searchParams.get( 'rid' ), url.searchParams.get( 'name' ) || '' ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }

			if ( p === '/api/skills' ) return send( res, 200, { skills: listSkills().map( ( { file, ...k } ) => k ) } );
			if ( p.startsWith( '/api/skills/' ) ) {

				const k = listSkills().find( ( x ) => x.name === decodeURIComponent( p.slice( 12 ) ) );
				if ( ! k ) return send( res, 404, { error: 'no such skill' } );
				const { body } = parseSkill( k.file );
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
			const f = inside( ROOT, p === '/' ? 'index.html' : p.slice( 1 ) );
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
