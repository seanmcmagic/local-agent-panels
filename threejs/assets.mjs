// Asset library: one search over free online sources and the user's own folders. Nothing is bundled.
//
//   Tier 1, fetched one asset at a time when the model asks for it:
//     Poly Haven (models, HDRIs, textures; CC0)                         https://polyhaven.com
//     motion capture as GLB, converted by codepawl on Hugging Face:
//       CMU Graphics Lab Motion Capture Database (free with credit), The 100STYLE Dataset (CC BY 4.0),
//       hhtools Parkour Mocap (Apache-2.0)
//     SFXMint sound effects (CC0, AI-generated)                         https://sfxmint.com
//   Tier 2, never fetched and never shared by the panel: folders the user names in Settings (their own models,
//     animation downloads and sound libraries). Their licences are the user's to follow.
//
// The page never gets a path: an asset has an id, and a file is served only if the server itself put it in the
// cache or found it under one of the configured folders.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const KINDS = [ 'model', 'motion', 'sound', 'hdri', 'texture' ];
const AUDIO = /\.(mp3|wav|ogg|flac|m4a)$/i, MESH = /\.(glb|gltf|fbx)$/i, HDR = /\.(hdr|exr)$/i;
const MAX_FILE = 80 * 1024 * 1024, SCAN_CAP = 40000;

// Motion sets: one shared body with Unreal-mannequin bone names, so every clip plays on every clip's body.
export const MOTION_SETS = {
	cmu: { repo: 'codepawl/cmu-mocap-glb', title: 'CMU mocap', licence: 'CMU Mocap terms: free to use, with credit',
		credit: 'Motion: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), created with funding from NSF EIA-0196217. GLB conversion by codepawl.' },
	'100style': { repo: 'codepawl/100style-glb', title: '100STYLE', licence: 'CC BY 4.0',
		credit: 'Motion: The 100STYLE Dataset by Ian Mason et al. (ianxmason.com/100style), CC BY 4.0. GLB conversion by codepawl.' },
	parkour: { repo: 'codepawl/parkour-mocap-glb', title: 'Parkour mocap', licence: 'Apache-2.0',
		credit: 'Motion: hhtools Parkour Mocap by YaojieShen, Apache-2.0. GLB conversion by codepawl.' },
};
const HF = ( repo, file ) => `https://huggingface.co/datasets/${ repo }/resolve/main/${ file }`;
const PH = 'https://api.polyhaven.com';

/** Which skeleton a file is built on, from the bone names in its first bytes. */
export function familyOf( buf ) {

	const s = buf.toString( 'latin1' );
	if ( /mixamorig/i.test( s ) ) return 'mixamo';
	if ( /thigh_l/.test( s ) && /spine_01/.test( s ) ) return 'mannequin';
	if ( /Bip0?1/.test( s ) ) return 'biped';
	return /"skins"|Deformer|LimbNode/.test( s ) ? 'other' : 'none';

}

export const FAMILY_WORDS = { mixamo: 'Mixamo skeleton', mannequin: 'Unreal-mannequin skeleton (the motion-capture sets)', biped: 'Biped skeleton', other: 'its own skeleton' };

function parseCsv( text ) {

	const rows = []; let row = [], cell = '', q = false;
	for ( let i = 0; i < text.length; i ++ ) {

		const c = text[ i ];
		if ( q ) { if ( c === '"' ) { if ( text[ i + 1 ] === '"' ) { cell += '"'; i ++; } else q = false; } else cell += c; }
		else if ( c === '"' ) q = true;
		else if ( c === ',' ) { row.push( cell ); cell = ''; }
		else if ( c === '\n' ) { row.push( cell ); rows.push( row ); row = []; cell = ''; }
		else if ( c !== '\r' ) cell += c;

	}

	if ( cell || row.length ) { row.push( cell ); rows.push( row ); }
	const head = rows.shift() || [];
	return rows.map( ( r ) => Object.fromEntries( head.map( ( h, i ) => [ h, r[ i ] ?? '' ] ) ) );

}

const words = ( q ) => String( q || '' ).toLowerCase().split( /[^a-z0-9]+/ ).filter( Boolean );
// Every word must appear; a hit in the name counts more than one in the description.
function score( q, name, more = '' ) {

	const w = words( q ); if ( ! w.length ) return 1;
	const n = ' ' + words( name ).join( ' ' ) + ' ', m = ' ' + words( more ).join( ' ' ) + ' ';
	let s = 0;
	for ( const x of w ) { if ( n.includes( ' ' + x ) ) s += n.includes( ' ' + x + ' ' ) ? 4 : 3; else if ( m.includes( ' ' + x ) ) s += 1; else return 0; }
	return s - Math.min( 2, n.length / 60 );

}

export function createAssets( { dataDir, modelsDir, version = '0', env = process.env, log = () => {}, fetchImpl = globalThis.fetch } = {} ) {

	const cacheDir = path.join( dataDir, 'asset-cache' ), setFile = path.join( dataDir, 'assets.local.json' );
	const online = () => env.THREEJS_PANEL_ASSETS_ONLINE !== 'off';
	// A named client, as Poly Haven's API terms ask, and nothing about the user or this computer.
	const UA = `LocalAgentPanel/${ version } (three.js scene builder)`;
	const readSet = () => { try { return JSON.parse( fs.readFileSync( setFile, 'utf8' ) ); } catch { return {}; } };
	const files = new Map(); // token -> absolute path the page may fetch
	const known = new Map(); // id -> entry
	let scanCache = null;

	function folders() {

		const list = [ ...String( env.THREEJS_PANEL_ASSETS || '' ).split( path.delimiter ), ...( readSet().folders || [] ) ]
			.map( ( d ) => String( d || '' ).trim() ).filter( Boolean ).map( ( d ) => path.resolve( d ) );
		return [ ...new Set( list ) ].filter( ( d ) => { try { return fs.statSync( d ).isDirectory(); } catch { return false; } } );

	}

	function setFolders( list ) {

		const good = [], bad = [];
		for ( const d of ( Array.isArray( list ) ? list : [] ).map( ( x ) => String( x || '' ).trim().replace( /^"(.*)"$/, '$1' ) ).filter( Boolean ) ) {

			try { if ( fs.statSync( d ).isDirectory() ) good.push( path.resolve( d ) ); else bad.push( d ); } catch { bad.push( d ); }

		}

		fs.mkdirSync( dataDir, { recursive: true } );
		fs.writeFileSync( setFile, JSON.stringify( { ...readSet(), folders: good }, null, 1 ) );
		scanCache = null;
		return { folders: good, not_found: bad.length };

	}

	const token = ( abs ) => { const t = crypto.createHash( 'sha1' ).update( abs ).digest( 'hex' ).slice( 0, 20 ) + path.extname( abs ).toLowerCase(); files.set( t, abs ); return t; };
	const urlFor = ( abs ) => '/api/assets/file/' + token( abs );

	async function get( url, { json = false, cap = MAX_FILE } = {} ) {

		if ( ! online() ) throw new Error( 'online asset sources are switched off' );
		const r = await fetchImpl( url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout( 60000 ) } );
		if ( ! r.ok ) throw new Error( `${ new URL( url ).host } answered ${ r.status }` );
		if ( json ) return r.json();
		const buf = Buffer.from( await r.arrayBuffer() );
		if ( buf.length > cap ) throw new Error( `that file is too big (${ ( buf.length / 1048576 ).toFixed( 0 ) } MB)` );
		return buf;

	}

	// Fetch once, keep in the cache folder. `maxAge` in hours for lists that change.
	async function cached( rel, url, { maxAge = 0 } = {} ) {

		const f = path.join( cacheDir, rel );
		try { const st = fs.statSync( f ); if ( st.size && ( ! maxAge || Date.now() - st.mtimeMs < maxAge * 3600e3 ) ) return f; } catch { /* not cached */ }
		let buf;
		try { buf = await get( url ); } catch ( e ) { if ( fs.existsSync( f ) ) return f; throw e; } // offline: an old list is better than none
		fs.mkdirSync( path.dirname( f ), { recursive: true } );
		fs.writeFileSync( f, buf );
		return f;

	}

	// ---- the user's own folders (and the panel's models folder)
	function scan() {

		const roots = [ ...( modelsDir && fs.existsSync( modelsDir ) ? [ modelsDir ] : [] ), ...folders() ];
		const key = roots.join( '|' );
		if ( scanCache?.key === key && Date.now() - scanCache.at < 30000 ) return scanCache;
		const out = [], sets = {}; let n = 0;
		roots.forEach( ( root, ri ) => {

			const walk = ( dir, rel, depth ) => {

				if ( depth > 8 || n > SCAN_CAP ) return;
				let list; try { list = fs.readdirSync( dir, { withFileTypes: true } ); } catch { return; }
				// A downloaded motion set (metadata.jsonl + objects/): use its own list, do not walk thousands of files.
				if ( list.some( ( e ) => e.name === 'metadata.jsonl' ) && list.some( ( e ) => e.name === 'objects' && e.isDirectory() ) ) {

					const id = Object.keys( MOTION_SETS ).find( ( k ) => path.basename( dir ).toLowerCase().startsWith( k ) );
					if ( id ) { sets[ id ] = dir; return; }

				}

				for ( const e of list ) {

					if ( e.name.startsWith( '.' ) || e.name === 'node_modules' ) continue;
					const r = rel ? rel + '/' + e.name : e.name;
					if ( e.isDirectory() ) walk( path.join( dir, e.name ), r, depth + 1 );
					else if ( MESH.test( e.name ) || AUDIO.test( e.name ) || HDR.test( e.name ) ) { n ++; out.push( { root: ri, mine: root === modelsDir, rel: r, abs: path.join( dir, e.name ) } ); }

				}

			};
			walk( root, '', 0 );

		} );
		return ( scanCache = { key, at: Date.now(), out, sets, capped: n > SCAN_CAP } );

	}

	// What a mesh file holds, read from its first bytes: skeleton family, clips, a body.
	function peek( abs ) {

		let buf;
		try { const fd = fs.openSync( abs, 'r' ); buf = Buffer.alloc( Math.min( 768 * 1024, fs.fstatSync( fd ).size ) ); fs.readSync( fd, buf, 0, buf.length, 0 ); fs.closeSync( fd ); } catch { return { family: 'none', clips: false, body: true }; }
		const s = buf.toString( 'latin1' ), fbx = /\.fbx$/i.test( abs );
		return { family: familyOf( buf ), clips: fbx ? /AnimationStack|AnimStack|Take/.test( s ) : /"animations"\s*:\s*\[\s*\{/.test( s ), body: fbx ? /Geometry/.test( s ) : /"meshes"\s*:\s*\[\s*\{/.test( s ) };

	}

	// A licence note for the user's own files, from the folder names only.
	function ownNote( abs ) {

		const p = abs.toLowerCase();
		if ( /sonniss|gdc/.test( p ) ) return 'your own file (Sonniss GDC licence: fine inside your game, never share the sound files themselves)';
		if ( /mixamo/.test( p ) ) return 'your own file (Adobe Mixamo terms: fine inside your game, never share the files themselves)';
		return 'your own file (its licence is yours to check)';

	}

	function localEntries( kind, q ) {

		const sc = scan(), hits = [];
		for ( const f of sc.out ) {

			const isAudio = AUDIO.test( f.rel ), isHdr = HDR.test( f.rel );
			if ( kind === 'sound' ? ! isAudio : kind === 'hdri' ? ! isHdr : kind === 'texture' ? true : isAudio || isHdr ) continue;
			const s = score( q, path.basename( f.rel ).replace( /\.\w+$/, '' ), f.rel );
			if ( s > 0 ) hits.push( { f, s } );

		}

		hits.sort( ( a, b ) => b.s - a.s );
		const out = [];
		for ( const { f, s } of hits.slice( 0, 120 ) ) {

			const e = { id: ( f.mine ? 'models:' : `folder${ f.root }:` ) + f.rel, name: path.basename( f.rel ).replace( /\.\w+$/, '' ), source: f.mine ? 'models folder' : 'your folder', licence: f.mine ? 'your own file' : ownNote( f.abs ), abs: f.abs, score: s + 2 };
			try { e.mb = + ( fs.statSync( f.abs ).size / 1048576 ).toFixed( 1 ); } catch { continue; }
			if ( kind === 'model' || kind === 'motion' ) {

				const p = peek( f.abs );
				if ( kind === 'motion' && ! p.clips ) continue;
				if ( kind === 'model' && ! p.body ) continue;
				e.kind = kind; e.family = p.family; e.has_body = p.body; e.has_clip = p.clips;

			} else e.kind = kind;
			out.push( e );

		}

		return out;

	}

	// ---- motion sets
	async function motionRows( set ) {

		const local = scan().sets[ set ];
		const file = local ? path.join( local, 'metadata.jsonl' ) : await cached( `${ set }/metadata.jsonl`, HF( MOTION_SETS[ set ].repo, 'metadata.jsonl' ) );
		const key = file + fs.statSync( file ).mtimeMs;
		if ( motionRows.cache?.[ set ]?.key !== key ) {

			const rows = fs.readFileSync( file, 'utf8' ).split( '\n' ).filter( Boolean ).map( ( l ) => { try { return JSON.parse( l ); } catch { return null; } } ).filter( Boolean );
			( motionRows.cache ??= {} )[ set ] = { key, rows, local };

		}

		return motionRows.cache[ set ];

	}

	async function motionEntries( q ) {

		const out = [], notes = [];
		for ( const set of Object.keys( MOTION_SETS ) ) {

			let m; try { m = await motionRows( set ); } catch ( e ) { notes.push( `${ MOTION_SETS[ set ].title }: ${ e.message }` ); continue; }
			for ( const r of m.rows ) {

				if ( r.retarget_ok === false || r.contact_ok === false ) continue; // the set's own quality flags
				const s = score( q, r.title || r.id, [ r.id, r.description, r.category, r.subcategory, r.style, r.movement_name, r.move_name ].join( ' ' ) );
				// short clips first: a 5 second walk is more use than a 90 second one
				if ( s > 0 ) out.push( { id: `${ set }:${ r.id }`, kind: 'motion', name: r.title || r.id, source: MOTION_SETS[ set ].title, licence: MOTION_SETS[ set ].licence, seconds: + ( + r.seconds ).toFixed( 1 ), mb: + ( ( r.web_bytes || 0 ) / 1048576 ).toFixed( 1 ), family: 'mannequin', has_body: true, has_clip: true, score: s - Math.min( 1.5, ( + r.seconds || 0 ) / 40 ), set, row: r } );

			}

		}

		return { out, notes };

	}

	// ---- Poly Haven
	async function polyhaven( type, q ) {

		const file = await cached( `polyhaven/${ type }.json`, `${ PH }/assets?type=${ type }`, { maxAge: 12 } );
		const all = JSON.parse( fs.readFileSync( file, 'utf8' ) ), out = [];
		for ( const [ slug, a ] of Object.entries( all ) ) {

			const s = score( q, a.name || slug, [ slug, ...( a.tags || [] ), ...( a.categories || [] ) ].join( ' ' ) );
			if ( s > 0 ) out.push( { id: 'polyhaven:' + slug, kind: type === 'models' ? 'model' : type === 'hdris' ? 'hdri' : 'texture', name: a.name || slug, source: 'Poly Haven', licence: 'CC0', family: 'none', score: s + Math.min( 1, ( a.download_count || 0 ) / 200000 ), ph: type } );

		}

		return out;

	}

	// ---- SFXMint
	async function sfx( q ) {

		const file = await cached( 'sfxmint/catalog.csv', HF( 'flreey/sfxmint-cc0-sound-effects', 'catalog.csv' ), { maxAge: 24 * 14 } );
		if ( sfx.key !== file + fs.statSync( file ).mtimeMs ) { sfx.rows = parseCsv( fs.readFileSync( file, 'utf8' ) ); sfx.key = file + fs.statSync( file ).mtimeMs; }
		// A few hundred of the sounds are also on Hugging Face (the set's sample folder): those never run into the
		// sound site's daily download allowance, so they are listed first.
		if ( ! sfx.samples ) {

			try { const t = await cached( 'sfxmint/sample.json', 'https://huggingface.co/api/datasets/flreey/sfxmint-cc0-sound-effects/tree/main/sample?limit=1000', { maxAge: 24 * 14 } ); sfx.samples = new Set( JSON.parse( fs.readFileSync( t, 'utf8' ) ).map( ( x ) => path.basename( x.path, '.mp3' ) ) ); } catch { sfx.samples = new Set(); }

		}

		const out = [];
		for ( const r of sfx.rows ) {

			const s = score( q, r.title || r.id, [ r.category, r.tags, r.description ].join( ' ' ) );
			if ( s > 0 && /^https:\/\/sfxmint\.com\//.test( r.mp3_url || '' ) ) out.push( { id: 'sfxmint:' + r.id, kind: 'sound', name: r.title, source: 'SFXMint', licence: 'CC0 (AI-generated sound)', seconds: + r.duration_s || 0, loopable: r.loopable === 'true', score: s + ( sfx.samples.has( r.id ) ? 3 : 0 ), url: sfx.samples.has( r.id ) ? HF( 'flreey/sfxmint-cc0-sound-effects', `sample/${ r.id }.mp3` ) : r.mp3_url } );

		}

		return out;

	}

	/**
	 * Search one kind. `family` is the skeleton of the character the motion is for: clips made for another skeleton
	 * are not listed (the panel does not retarget), only counted, so the model and the user are told why.
	 */
	async function search( kind, query, opts = {} ) {

		const r = await searchAll( kind, query, opts ), w = words( query );
		if ( r.error || r.results.length || w.length < 2 ) return r;
		// several words and nothing has them all: search each word and say so
		const seen = new Set(), results = []; let hidden = null;
		for ( const x of w.slice( 0, 4 ) ) { const one = await searchAll( kind, x, { ...opts, limit: 5 } ); hidden ??= one.hidden; for ( const e of one.results || [] ) if ( ! seen.has( e.id ) ) { seen.add( e.id ); results.push( e ); } }
		return { ...r, results, ...( hidden ? { hidden } : {} ), notes: [ ...( r.notes || [] ), 'Nothing has all of those words, so each word was searched on its own. One or two words per search work best.' ] };

	}

	async function searchAll( kind, query, { family = '', limit = 12 } = {} ) {

		if ( ! KINDS.includes( kind ) ) return { error: `kind must be one of: ${ KINDS.join( ', ' ) }` };
		const notes = []; let list = localEntries( kind, query );
		// an empty query means "what do I have?": the user's own files only
		const live = async ( fn ) => { if ( ! online() || ! words( query ).length ) return []; try { return await fn(); } catch ( e ) { notes.push( String( e.message || e ) ); return []; } };
		if ( kind === 'motion' ) { const m = await live( async () => { const r = await motionEntries( query ); notes.push( ...r.notes ); return r.out; } ); list.push( ...m ); }
		if ( kind === 'model' ) list.push( ...await live( () => polyhaven( 'models', query ) ) );
		if ( kind === 'hdri' ) list.push( ...await live( () => polyhaven( 'hdris', query ) ) );
		if ( kind === 'texture' ) list = await live( () => polyhaven( 'textures', query ) );
		if ( kind === 'sound' ) list.push( ...await live( () => sfx( query ) ) );
		let hidden = 0, hiddenFamilies = new Set();
		if ( kind === 'motion' && family && family !== 'none' ) list = list.filter( ( e ) => { if ( e.family === family ) return true; hidden ++; hiddenFamilies.add( e.family ); return false; } );
		list.sort( ( a, b ) => b.score - a.score );
		const total = list.length;
		list = list.slice( 0, Math.max( 1, Math.min( 30, limit ) ) );
		for ( const e of list ) known.set( e.id, e );
		const results = list.map( ( e ) => {

			const o = { id: e.id, name: e.name, source: e.source, licence: e.licence };
			if ( e.mb != null ) o.mb = e.mb;
			if ( e.seconds ) o.seconds = e.seconds;
			if ( e.loopable ) o.loopable = true;
			if ( kind === 'motion' ) { o.skeleton = e.family; o.fits = family ? e.family === family : null; if ( e.has_body ) o.has_own_body = true; }
			if ( kind === 'model' && e.family && e.family !== 'none' ) { o.skeleton = e.family; if ( e.has_clip ) o.has_clip = true; }
			return o;

		} );
		const out = { kind, query: query || '', results, more: Math.max( 0, total - results.length ) };
		if ( hidden ) out.hidden = { count: hidden, why: `made for a different skeleton (${ [ ...hiddenFamilies ].map( ( f ) => FAMILY_WORDS[ f ] || f ).join( ', ' ) }) than this character (${ FAMILY_WORDS[ family ] || family }). The panel does not convert clips between skeletons, so they are not offered.` };
		if ( kind === 'motion' && ! family ) out.note = 'No character named: pass `for` with the character\'s name to see only clips that fit it.';
		if ( results.some( ( r ) => r.source === 'Poly Haven' ) ) out.powered_by = 'Poly Haven (polyhaven.com)';
		if ( ! online() ) notes.push( 'Online sources are switched off: only your own folders were searched.' );
		else if ( ! words( query ).length ) notes.push( 'These are the user\'s own files. Search with a word to include the free online libraries.' );
		if ( notes.length ) out.notes = notes;
		if ( scan().capped ) ( out.notes ??= [] ).push( 'Your folders hold more files than were scanned; search with a word to narrow it.' );
		return out;

	}

	async function entry( id ) {

		if ( known.has( id ) ) return known.get( id );
		if ( ! id.includes( ':' ) ) { // a bare file name: one of the user's own files, by name
			const want = id.toLowerCase().replace( /\.\w+$/, '' ).replace( /[^a-z0-9]+/g, '' );
			for ( const k of [ 'motion', 'model', 'sound', 'hdri' ] ) { const e = localEntries( k, '' ).find( ( x ) => x.name.toLowerCase().replace( /[^a-z0-9]+/g, '' ) === want ); if ( e ) return e; }
			return null;
		}
		const [ src, key ] = [ id.slice( 0, id.indexOf( ':' ) ), id.slice( id.indexOf( ':' ) + 1 ) ];
		if ( MOTION_SETS[ src ] ) { const r = ( await motionRows( src ) ).rows.find( ( x ) => x.id === key ); if ( r ) return { id, kind: 'motion', name: r.title || r.id, source: MOTION_SETS[ src ].title, licence: MOTION_SETS[ src ].licence, family: 'mannequin', has_body: true, has_clip: true, set: src, row: r }; }
		if ( src === 'models' || /^folder\d+$/.test( src ) ) for ( const k of [ 'model', 'motion', 'sound', 'hdri' ] ) { const e = localEntries( k, '' ).find( ( x ) => x.id === id ); if ( e ) return e; }
		if ( src === 'polyhaven' ) for ( const t of [ 'models', 'hdris', 'textures' ] ) { const e = ( await polyhaven( t, '' ) ).find( ( x ) => x.id === id ); if ( e ) return e; }
		if ( src === 'sfxmint' ) { const e = ( await sfx( '' ) ).find( ( x ) => x.id === id ); if ( e ) return e; }
		return null;

	}

	/** Make an asset loadable by the page: fetch it into the cache if it is online. Returns { url, kind, credit, ... }. */
	async function resolve( id ) {

		const e = await entry( String( id || '' ) );
		if ( ! e ) return { ok: false, error: `No asset with the id "${ id }". Use search_assets and pass an id from its results.` };
		const out = { ok: true, id: e.id, kind: e.kind, name: e.name, source: e.source, licence: e.licence, family: e.family || 'none', has_body: e.has_body !== false, has_clip: !! e.has_clip };
		if ( e.abs ) out.url = urlFor( e.abs );
		else if ( e.set ) {

			const rel = e.row.files?.web || `objects/${ e.row.id }/${ e.row.id }.glb`, local = scan().sets[ e.set ];
			const f = local && fs.existsSync( path.join( local, rel ) ) ? path.join( local, rel ) : await cached( `${ e.set }/${ e.row.id }.glb`, HF( MOTION_SETS[ e.set ].repo, rel ) );
			out.url = urlFor( f ); out.credit = MOTION_SETS[ e.set ].credit;

		} else if ( e.ph ) {

			const slug = e.id.slice( 10 ), info = await get( `${ PH }/files/${ slug }`, { json: true } );
			const safe = ( p ) => p.split( '/' ).filter( ( x ) => x && x !== '..' && ! /[\\:]/.test( x ) ).join( '/' );
			if ( e.ph === 'models' ) {

				const g = info.gltf?.[ '1k' ]?.gltf || Object.values( info.gltf || {} )[ 0 ]?.gltf;
				if ( ! g ) return { ok: false, error: 'Poly Haven has no glTF file for that model.' };
				const total = g.size + Object.values( g.include || {} ).reduce( ( n, x ) => n + ( x.size || 0 ), 0 );
				if ( total > MAX_FILE ) return { ok: false, error: `That model is too big (${ ( total / 1048576 ).toFixed( 0 ) } MB). Pick another.` };
				const main = await cached( `polyhaven/${ slug }/${ slug }.gltf`, g.url );
				for ( const [ rel, x ] of Object.entries( g.include || {} ) ) await cached( `polyhaven/${ slug }/${ safe( rel ) }`, x.url );
				out.url = `/api/assets/cache/polyhaven/${ slug }/${ path.basename( main ) }`; out.mb = + ( total / 1048576 ).toFixed( 1 );

			} else if ( e.ph === 'hdris' ) {

				const h = info.hdri?.[ '1k' ]?.hdr; if ( ! h ) return { ok: false, error: 'Poly Haven has no 1k HDR file for that sky.' };
				out.url = urlFor( await cached( `polyhaven/${ slug }_1k.hdr`, h.url ) );

			} else {

				const d = ( info.Diffuse || info.diffuse || info.Color )?.[ '1k' ]?.jpg; if ( ! d ) return { ok: false, error: 'Poly Haven has no 1k colour map for that texture.' };
				out.url = urlFor( await cached( `polyhaven/${ slug }_diff_1k.jpg`, d.url ) );
				const n = info.nor_gl?.[ '1k' ]?.jpg, r = ( info.Rough || info.rough )?.[ '1k' ]?.jpg;
				if ( n ) out.normal_url = urlFor( await cached( `polyhaven/${ slug }_nor_1k.jpg`, n.url ) );
				if ( r ) out.rough_url = urlFor( await cached( `polyhaven/${ slug }_rough_1k.jpg`, r.url ) );

			}

			out.powered_by = 'Poly Haven (polyhaven.com)';

		} else if ( e.url ) {

			try { out.url = urlFor( await cached( `sfxmint/${ e.id.slice( 8 ) }.mp3`, e.url, {} ) ); } catch ( err ) {

				if ( /429/.test( err.message ) ) return { ok: false, error: 'The sound site\'s free daily download allowance for this network is used up. Pick another sound from the results (the first ones come from a different host), or use a sound from your own folder.' };
				throw err;

			}

		}
		else return { ok: false, error: 'That asset has no file.' };
		if ( e.kind === 'model' || e.kind === 'motion' ) out.ext = ( e.abs ? path.extname( e.abs ) : e.ph ? '.gltf' : '.glb' ).toLowerCase();
		return out;

	}

	/** Write the credits of this chat's build next to its exports. Lines are plain text, one per source. */
	function writeCredits( lines, exportsDir ) {

		const clean = [ ...new Set( ( Array.isArray( lines ) ? lines : [] ).map( ( l ) => String( l || '' ).replace( /[\r\n]+/g, ' ' ).trim().slice( 0, 400 ) ).filter( Boolean ) ) ].slice( 0, 200 );
		if ( ! clean.length ) return { ok: true, lines: 0 };
		fs.mkdirSync( exportsDir, { recursive: true } );
		fs.writeFileSync( path.join( exportsDir, 'CREDITS.txt' ), 'Credits for assets used in this build\n\n' + clean.map( ( l ) => '- ' + l ).join( '\n' ) + '\n' );
		return { ok: true, lines: clean.length, file: 'CREDITS.txt' };

	}

	function fileFor( t ) { return files.get( t ) || null; }
	function cacheFile( rel ) { const f = path.resolve( cacheDir, rel ); return f.startsWith( cacheDir + path.sep ) && fs.existsSync( f ) ? f : null; }

	return { search, resolve, folders, setFolders, writeCredits, fileFor, cacheFile, online, userAgent: UA, status: () => ( { folders: folders().length, saved: readSet().folders || [], online: online(), sets: Object.keys( scan().sets ) } ) };

}

/** /api/assets routes. Only the panel's own page on this PC. Folder paths go in, never out (Settings shows what the user typed). */
export async function handleAssets( assets, req, res, url, { send, readBody, serveFile, local, exportsDir } ) {

	const p = url.pathname;
	if ( ! local( req ) ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( p.startsWith( '/api/assets/file/' ) ) { const f = assets.fileFor( decodeURIComponent( p.slice( 17 ) ) ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }
	if ( p.startsWith( '/api/assets/cache/' ) ) { const f = assets.cacheFile( decodeURIComponent( p.slice( 18 ) ) ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }
	if ( p === '/api/assets' && req.method === 'GET' ) return send( res, 200, assets.status() );
	if ( req.method !== 'POST' ) return send( res, 405, { error: 'POST only' } );
	if ( req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
	const b = JSON.parse( String( await readBody( req, 256 * 1024 ) ) || '{}' );
	try {

		if ( p === '/api/assets/search' ) return send( res, 200, await assets.search( b.kind, b.query, { family: b.family, limit: b.limit } ) );
		if ( p === '/api/assets/resolve' ) return send( res, 200, await assets.resolve( b.id ) );
		if ( p === '/api/assets/folders' ) return send( res, 200, assets.setFolders( b.folders ) );
		if ( p === '/api/assets/credits' ) return send( res, 200, assets.writeCredits( b.lines, exportsDir ) );

	} catch ( e ) { return send( res, 200, { ok: false, error: String( e.message || e ) } ); }
	return send( res, 404, { error: 'not found' } );

}
