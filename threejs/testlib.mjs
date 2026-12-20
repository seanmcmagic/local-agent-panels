// Test prompts, the dataset group and the results store. Shared by server.mjs (the Test prompts page) and
// harness/suite.mjs (headless batches), so both read the same prompt list and write the same results.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

export const ROOT = path.dirname( fileURLToPath( import.meta.url ) );
const PROMPTS = path.join( ROOT, 'examples', 'prompts' );
const LIST = path.join( ROOT, 'examples', 'test-prompts.json' );
const LOCAL = path.join( ROOT, 'test-prompts.local.json' ); // private prompts: gitignored, never shipped
export const DATA = path.resolve( process.env.THREEJS_PANEL_DATA || path.join( ROOT, 'data' ) );
// The converted dataset ships in datasets/ccore: index.json, thumb/<id>.webp and the reference scenes packed per domain
// in ref/<domain>.json.gz. A copy in DATA/ccore (made by harness/dataset/convert_ccore.py) wins when it is there;
// loose reference files in DATA/ccore/ref/<id>.html win over the packed ones.
export const DATASET = path.resolve( process.env.THREEJS_PANEL_DATASET
	|| ( fs.existsSync( path.join( DATA, 'ccore', 'index.json' ) ) ? path.join( DATA, 'ccore' ) : path.join( ROOT, 'datasets', 'ccore' ) ) );
export const REFS = path.resolve( process.env.THREEJS_PANEL_REFS || path.join( DATA, 'ccore', 'ref' ) );
const hasRef = ( id ) => !! dataset()?.byId.get( id )?.ref || fs.existsSync( path.join( REFS, id + '.html' ) );
const shardCache = new Map(); // domain -> { id: html }, the last few shards only
/** A scene's thumbnail as WebP bytes: from its domain shard (thumb_file + thumb_at), else a loose thumb/<id>.webp. */
export function thumbBytes( id ) {

	if ( ! /^[\w-]+$/.test( id ) ) return null;
	const s = dataset()?.byId.get( id );
	if ( s?.thumb_at && s.thumb_file ) {

		const f = path.join( DATASET, s.thumb_file );
		if ( ! fs.existsSync( f ) ) return null;
		const [ off, len ] = s.thumb_at, b = Buffer.alloc( len ), fd = fs.openSync( f, 'r' );
		try { fs.readSync( fd, b, 0, len, off ); } finally { fs.closeSync( fd ); }
		return b;

	}
	const loose = path.join( DATASET, 'thumb', id + '.webp' );
	return fs.existsSync( loose ) ? fs.readFileSync( loose ) : null;

}

/** The dataset's own answer for a scene, as HTML, or null. */
export function refHtml( id ) {

	const loose = path.join( REFS, id + '.html' );
	if ( /^[\w-]+$/.test( id ) && fs.existsSync( loose ) ) return fs.readFileSync( loose, 'utf8' );
	const s = dataset()?.byId.get( id );
	if ( ! s?.ref ) return null;
	let shard = shardCache.get( s.domain );
	if ( ! shard ) {

		const f = path.join( DATASET, 'ref', s.domain + '.json.gz' );
		if ( ! fs.existsSync( f ) ) return null;
		shard = JSON.parse( zlib.gunzipSync( fs.readFileSync( f ) ).toString( 'utf8' ) );
		shardCache.set( s.domain, shard );
		if ( shardCache.size > 4 ) shardCache.delete( shardCache.keys().next().value );

	}
	return shard[ id ] ?? null;

}
const RESULTS = path.join( DATA, 'test-results.jsonl' );
const THUMBS = path.join( DATA, 'results' );

const readJSON = ( f, fallback ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ) ); } catch { return fallback; } };

/** The text of a prompt file: everything after its first line that is just "---". */
function fileText( rel ) {

	const f = path.resolve( PROMPTS, rel );
	if ( ! f.startsWith( PROMPTS + path.sep ) || ! fs.existsSync( f ) ) return null;
	const s = fs.readFileSync( f, 'utf8' ).replace( /\r\n/g, '\n' );
	const i = s.search( /^---\s*$/m );
	return ( i >= 0 ? s.slice( s.indexOf( '\n', i ) + 1 ) : s ).trim();

}

export function loadTests() {

	const base = readJSON( LIST, { groups: [], prompts: [] } );
	const local = readJSON( LOCAL, null );
	const groups = [ ...base.groups ];
	const prompts = base.prompts.map( ( p ) => ( { ...p, local: false } ) );
	if ( local?.prompts?.length ) {

		groups.push( { id: 'local', name: 'Local (private)', icon: 'pi-lock', local: true } );
		for ( const p of local.prompts ) prompts.push( { ...p, group: 'local', local: true } );

	}
	return { groups, prompts };

}

export function promptText( p ) {

	if ( ! p ) return null;
	if ( p.text ) return p.text;
	if ( p.file ) return fileText( p.file );
	return null;

}

/** One test prompt with its text; dataset scenes are "ds:<id>". */
export function testItem( id ) {

	if ( String( id ).startsWith( 'ds:' ) ) {

		const s = dataset()?.byId.get( id.slice( 3 ) );
		return s ? { id, group: 'dataset', title: s.title, mode: 'scene', text: s.prompt, ref: hasRef( s.id ), scene: s } : null;

	}
	const p = loadTests().prompts.find( ( x ) => x.id === id );
	return p ? { ...p, text: promptText( p ) } : null;

}

// ------------------------------------------------------------------ dataset

let ds = null;
export function dataset() {

	if ( ds ) return ds;
	const idx = readJSON( path.join( DATASET, 'index.json' ), null );
	if ( ! idx ) return null;
	ds = { meta: idx.meta, scenes: idx.scenes, byId: new Map( idx.scenes.map( ( s ) => [ s.id, s ] ) ) };
	const dom = {};
	for ( const s of idx.scenes ) dom[ s.domain ] = ( dom[ s.domain ] || 0 ) + 1;
	ds.domains = Object.entries( dom ).sort( ( a, b ) => a[ 0 ].localeCompare( b[ 0 ] ) ).map( ( [ name, n ] ) => ( { name, n } ) );
	return ds;

}

/** A small seeded random, so "Random 10" with a seed gives the same 10 each time. */
function rng( seed ) { let s = seed >>> 0 || 1; return () => ( s = ( s * 1664525 + 1013904223 ) >>> 0 ) / 4294967296; }

/**
 * Filter and sample the dataset. q: words in title or prompt; domain; level "3" or "2-5"; voxel "true"/"false";
 * sample "random" (n scenes, seed) or "domain" (one per domain); n; offset.
 */
export function datasetQuery( { q = '', domain = '', level = '', voxel = '', sample = '', n = 50, offset = 0, seed = 1 } = {} ) {

	const d = dataset();
	if ( ! d ) return { total: 0, rows: [] };
	let list = d.scenes;
	if ( domain ) list = list.filter( ( s ) => s.domain === domain );
	if ( level ) { const [ a, b = a ] = String( level ).split( '-' ).map( Number ); list = list.filter( ( s ) => s.level >= a && s.level <= b ); }
	if ( voxel === 'true' || voxel === true ) list = list.filter( ( s ) => s.voxel );
	if ( voxel === 'false' || voxel === false ) list = list.filter( ( s ) => ! s.voxel );
	if ( q ) { const words = String( q ).toLowerCase().split( /\s+/ ).filter( Boolean ); list = list.filter( ( s ) => words.every( ( w ) => ( s.title + ' ' + s.prompt ).toLowerCase().includes( w ) ) ); }
	if ( sample === 'random' ) {

		const r = rng( + seed ), a = [ ...list ];
		for ( let i = a.length - 1; i > 0; i -- ) { const j = Math.floor( r() * ( i + 1 ) ); [ a[ i ], a[ j ] ] = [ a[ j ], a[ i ] ]; }
		list = a.slice( 0, + n );

	} else if ( sample === 'domain' ) {

		const r = rng( + seed ), seen = new Map();
		for ( const s of list ) { const k = s.domain; if ( ! seen.has( k ) ) seen.set( k, [] ); seen.get( k ).push( s ); }
		list = [ ...seen.values() ].map( ( a ) => a[ Math.floor( r() * a.length ) ] );

	}
	const total = list.length;
	const rows = ( sample ? list : list.slice( + offset, + offset + + n ) ).map( ( s ) => ( { id: 'ds:' + s.id, sid: s.id, title: s.title, level: s.level, domain: s.domain, voxel: s.voxel, prompt: s.prompt, ref: hasRef( s.id ), thumb: s.thumb, thumb_url: s.thumb ? `/dataset/thumb/${ s.id }.webp` : null } ) );
	return { total, rows };

}

/** "dataset:<filter>:<n>" (harness/suite.mjs). Filter: "random", "domain" (one per domain), or key=value pairs joined by
 *  commas: domain=aircraft,level=1-3,voxel=false,q=bridge,sample=random,seed=7 */
export function parseDatasetSpec( spec ) {

	const [ , filter = 'random', n = '10' ] = String( spec ).split( ':' );
	const o = { n: + n || 10 };
	if ( filter === 'random' || filter === 'domain' ) o.sample = filter;
	else for ( const kv of filter.split( ',' ) ) { const [ k, v ] = kv.split( '=' ); if ( k ) o[ k ] = v ?? ''; }
	if ( ! o.sample && o.n ) o.sample = 'random';
	return o;

}

// ------------------------------------------------------------------ results

export function readResults() {

	if ( ! fs.existsSync( RESULTS ) ) return [];
	return fs.readFileSync( RESULTS, 'utf8' ).split( '\n' ).filter( Boolean ).map( ( l ) => { try { return JSON.parse( l ); } catch { return null; } } ).filter( Boolean );

}

/** Append one result. thumb: a data URL (from the panel) or a file path (from the suite) to copy. */
export function addResult( r, thumb = null ) {

	fs.mkdirSync( THUMBS, { recursive: true } );
	const rid = r.rid || `${ new Date().toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) }-${ Math.random().toString( 36 ).slice( 2, 6 ) }`;
	let thumbFile = null;
	if ( thumb && /^data:image\/(png|jpeg);base64,/.test( thumb ) ) {

		thumbFile = rid + ( thumb.startsWith( 'data:image/png' ) ? '.png' : '.jpg' );
		fs.writeFileSync( path.join( THUMBS, thumbFile ), Buffer.from( thumb.split( ',' )[ 1 ], 'base64' ) );

	} else if ( thumb && fs.existsSync( thumb ) ) {

		thumbFile = rid + path.extname( thumb );
		fs.copyFileSync( thumb, path.join( THUMBS, thumbFile ) );

	}
	const row = { ...r, rid, at: r.at || new Date().toISOString(), thumb: thumbFile };
	fs.mkdirSync( DATA, { recursive: true } );
	fs.appendFileSync( RESULTS, JSON.stringify( row ) + '\n' );
	return row;

}

export const thumbPath = ( name ) => { const f = path.resolve( THUMBS, name ); return f.startsWith( THUMBS + path.sep ) ? f : null; };

/** A file of a result: files.<key> (a path under the panel folder, e.g. files.clip) or <name> in its run folder. */
export function resultFile( rid, name ) {

	const r = readResults().find( ( x ) => x.rid === rid );
	if ( ! r || ! /^[\w.-]+$/.test( name ) ) return null;
	const rel = r.files?.[ name ] || ( r.run_dir ? path.join( r.run_dir, name ) : null );
	if ( ! rel ) return null;
	const f = path.resolve( ROOT, rel );
	return f.startsWith( ROOT + path.sep ) && fs.existsSync( f ) ? f : null;

}
