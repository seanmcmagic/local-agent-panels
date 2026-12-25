// Asset library: one search over free online sources and the user's own folders. Nothing is bundled.
//
//   Tier 1, fetched one asset at a time when the model or the user asks for it:
//     Poly Haven (models, HDRIs, textures; CC0)                         https://polyhaven.com
//     the model libraries of libraries.mjs (CC BY 4.0, MIT; on Hugging Face), also shown in the Assets tab
//     motion capture as GLB, converted by codepawl on Hugging Face:
//       CMU Graphics Lab Motion Capture Database (free with credit), The 100STYLE Dataset (CC BY 4.0),
//       hhtools Parkour Mocap (Apache-2.0)
//     SFXMint sound effects (CC0, AI-generated)                         https://sfxmint.com
//   MetaHumans (optional): a folder with a metahumans.json, made by the user from their own Unreal project. Nothing of
//     Epic's ships with the panel; js/metahuman.js dresses and moves them, and mocap-set clips are fitted to them.
//   Looks (optional): an asset folder with a styles.json is a library sorted by look, one folder per look with a folder per
//     group in it. A search can stay inside the looks chosen for a build, and the picture sheets are shown to the model.
//     README, "Models sorted by look", has the format.
//   Tier 2, never fetched and never shared by the panel: folders the user names in Settings (their own models,
//     animation downloads and sound libraries). Their licences are the user's to follow.
//
// The page never gets a path: an asset has an id, and a file is served only if the server itself put it in the
// cache or found it under one of the configured folders.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { LIBRARIES, USE, ROCKETBOX_CREDIT, ROCKETBOX_NOTICE, readRows } from './libraries.mjs';
import { PERSON, createSketchfab, SKETCHFAB_GROUPS, itchFeed, itchRows, ITCH_GROUPS } from './shops.mjs';

export const KINDS = [ 'model', 'motion', 'sound', 'hdri', 'texture' ];
const AUDIO = /\.(mp3|wav|ogg|flac|m4a)$/i, MESH = /\.(glb|gltf|fbx)$/i, HDR = /\.(hdr|exr)$/i;
const MAX_FILE = 80 * 1024 * 1024, SCAN_CAP = 40000, HEAVY = 60000, TOO_HEAVY = 1000000; // triangles: use a heavy model once or twice; the model is not offered one that is too heavy (film trees of 17 million)

// Motion sets: one shared body with Unreal-mannequin bone names, so every clip plays on every clip's body.
export const MOTION_SETS = {
	cmu: { repo: 'codepawl/cmu-mocap-glb', title: 'CMU mocap', licence: 'CMU Mocap terms: free to use, with credit',
		credit: 'Motion: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), created with funding from NSF EIA-0196217. GLB conversion by codepawl.' },
	'100style': { repo: 'codepawl/100style-glb', title: '100STYLE', licence: 'CC BY 4.0',
		credit: 'Motion: The 100STYLE Dataset by Ian Mason et al. (ianxmason.com/100style), CC BY 4.0. GLB conversion by codepawl.' },
	parkour: { repo: 'codepawl/parkour-mocap-glb', title: 'Parkour mocap', licence: 'Apache-2.0',
		credit: 'Motion: hhtools Parkour Mocap by YaojieShen, Apache-2.0. GLB conversion by codepawl.' },
	moves: { repo: 'codepawl/rocketbox-motions-glb', title: 'Rocketbox movements', licence: 'MIT', family: 'biped', credit: ROCKETBOX_CREDIT, notice: ROCKETBOX_NOTICE }, // for the Rocketbox people: idle, talk, listen, sit, phone, drink
};
const HF = ( repo, file ) => `https://huggingface.co/datasets/${ repo }/resolve/main/${ file }`;
const PH = 'https://api.polyhaven.com';

/** Which skeleton a file is built on, from the bone names in its first bytes. */
export function familyOf( buf ) {

	const s = buf.toString( 'latin1' );
	if ( /mixamorig/i.test( s ) ) return 'mixamo';
	if ( /FACIAL_[CLR]_/.test( s ) && /spine_05/.test( s ) ) return 'other'; // a MetaHuman straight from Unreal: several copies of one skeleton. Packed ones come from metahumans.json
	if ( /thigh_l/.test( s ) && /spine_01/.test( s ) ) return 'mannequin';
	if ( /Bip0?1/.test( s ) ) return 'biped';
	return /"skins"|Deformer|LimbNode/.test( s ) ? 'other' : 'none';

}

export const FAMILY_WORDS = { mixamo: 'Mixamo skeleton', mannequin: 'Unreal-mannequin skeleton (the motion-capture sets)', biped: 'Biped skeleton', metahuman: 'MetaHuman skeleton', other: 'its own skeleton' };

/** For the online libraries, where one word finds hundreds: whole words only, and what a thing is before what is said about it. */
const THINGS = { house: /^(town|row|terrace[d]?|farm)?-?(house|home|villa|cottage|terrace[d]?)$/, building: /^(building|apartment|block)$/, 'street lamp': /^(street|lamp)-?(lamp|light|post)$/, car: /^(car|sedan|automobile|hatchback)$/, truck: /^(truck|lorry)$/, bus: /^bus$/, tree: /^(tree|oak|maple|birch)$/, bench: /^bench$/, fence: /^fence$/ };
const thingOf = ( w ) => { const x = w.replace( /(ch|sh|ss|x|bus)es$/, '$1' ).replace( /([^s])s$/, '$1' ); for ( const k in THINGS ) if ( THINGS[ k ].test( x ) ) return k; return null; };

function scoreLib( q, head, more ) {

	const w = words( q ); if ( ! w.length ) return 1;
	const one = ( x ) => x.replace( /(ch|sh|ss|x|bus)es$/, '$1' ).replace( /([^s])s$/, '$1' );
	const n = words( head ).map( one ), m = words( more ).map( one ); let s = 0;
	for ( const x0 of w ) {

		const x = one( x0 ), also = ALSO[ x0 ] || ALSO[ x ], said = m.includes( x );
		if ( n.includes( x ) ) s += 4 + ( said ? 0.7 : 0 );
		else if ( also && n.includes( also ) ) s += 3.5;
		else if ( said || ( also && m.includes( also ) ) ) s += 2;
		else if ( x.length > 3 && n.some( ( y ) => y.startsWith( x ) ) ) s += 1.5;
		else if ( x.length > 3 && m.some( ( y ) => y.startsWith( x ) ) ) s += 1;
		else return 0;

	}

	return s / w.length + w.length - n.length / 40;

}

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

/** Clips of family `clip` can be played on a character of family `body`: the same skeleton, or a mocap-set clip on a MetaHuman (fitted by js/metahuman.js). */
export const clipFits = ( clip, body ) => clip === body || ( /^(metahuman|biped)$/.test( body ) && clip === 'mannequin' );

const words = ( q ) => String( q || '' ).toLowerCase().split( /[^a-z0-9]+/ ).filter( Boolean );
// The same thing under another name, for the user's own files.
const ALSO = { woman: 'female', women: 'female', lady: 'female', man: 'male', men: 'male', guy: 'male', person: 'people', pedestrian: 'adult', civilian: 'adult', citizen: 'adult', casual: 'adult', couch: 'sofa', settee: 'sofa', fridge: 'refrigerator', refrigerator: 'fridge', television: 'tv', cooker: 'stove', stove: 'oven', oven: 'stove', automobile: 'car', carpet: 'rug', rug: 'carpet', bin: 'trash', garbage: 'trash', rock: 'stone', stone: 'rock' };
// Every word must appear; a hit in the name counts more than one in the description.
function score( q, name, more = '', also = null ) {

	const w = words( q ); if ( ! w.length ) return 1;
	const n = ' ' + words( name ).join( ' ' ) + ' ', m = ' ' + words( more ).join( ' ' ) + ' ';
	let s = 0;
	for ( const x of w ) {

		if ( n.includes( ' ' + x ) ) s += n.includes( ' ' + x + ' ' ) ? 4 : 3;
		else if ( also?.[ x ] && n.includes( ' ' + also[ x ] ) ) s += 3;
		else if ( m.includes( ' ' + x ) || ( also?.[ x ] && m.includes( ' ' + also[ x ] ) ) ) s += 1;
		else return 0;

	}

	return s - Math.min( 2, n.length / 60 );

}

export function createAssets( { materials = null, dataDir, modelsDir, version = '0', env = process.env, log = () => {}, fetchImpl = globalThis.fetch, mature = () => false } = {} ) {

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

	async function get( url, { json = false, cap = MAX_FILE, wait = 60000, headers = {}, redirect = 'follow' } = {} ) {

		if ( ! online() ) throw new Error( 'online asset sources are switched off' );
		const r = await fetchImpl( url, { headers: { 'User-Agent': UA, ...headers }, redirect, signal: AbortSignal.timeout( wait ) } );
		if ( ! r.ok ) throw new Error( `${ new URL( url ).host } answered ${ r.status }` );
		if ( json ) return r.json();
		const buf = Buffer.from( await r.arrayBuffer() );
		if ( buf.length > cap ) throw new Error( `that file is too big (${ ( buf.length / 1048576 ).toFixed( 0 ) } MB)` );
		return buf;

	}

	// Fetch once, keep in the cache folder. `maxAge` in hours for lists that change.
	async function cached( rel, url, { maxAge = 0, wait } = {} ) {

		const f = path.join( cacheDir, rel );
		try { const st = fs.statSync( f ); if ( st.size && ( ! maxAge || Date.now() - st.mtimeMs < maxAge * 3600e3 ) ) return f; } catch { /* not cached */ }
		let buf;
		try { buf = await get( typeof url === 'function' ? await url() : url, { wait } ); } catch ( e ) { if ( fs.existsSync( f ) ) return f; throw e; } // offline: an old list is better than none
		fs.mkdirSync( path.dirname( f ), { recursive: true } );
		fs.writeFileSync( f, buf );
		return f;

	}

	// ---- the user's own folders (and the panel's models folder)
	function scan() {

		const roots = [ ...( modelsDir && fs.existsSync( modelsDir ) ? [ modelsDir ] : [] ), ...folders() ];
		const key = roots.join( '|' );
		if ( scanCache?.key === key && Date.now() - scanCache.at < 30000 ) return scanCache;
		const out = [], sets = {}, looks = new Map(), people = Object.assign( new Map(), { voices: new Map() } ); let n = 0;
		roots.forEach( ( root, ri ) => {

			const walk = ( dir, rel, depth, lib = null ) => {

				if ( depth > 8 || n > SCAN_CAP ) return;
				let list; try { list = fs.readdirSync( dir, { withFileTypes: true } ); } catch { return; }
				// A downloaded motion set (metadata.jsonl + objects/): use its own list, do not walk thousands of files.
				if ( list.some( ( e ) => e.name === 'metadata.jsonl' ) && list.some( ( e ) => e.name === 'objects' && e.isDirectory() ) ) {

					const id = Object.keys( MOTION_SETS ).find( ( k ) => path.basename( dir ).toLowerCase().startsWith( k ) || path.basename( dir ).toLowerCase() === path.basename( MOTION_SETS[ k ].repo ) );
					if ( id ) { sets[ id ] = dir; return; }

				}

				// MetaHumans: only what metahumans.json lists. The folders beside it (sources, backups, bodies without
				// clothes) are never walked or offered.
				const mh = list.some( ( e ) => e.name === 'metahumans.json' ) ? dir : fs.existsSync( path.join( dir, 'panel', 'metahumans.json' ) ) ? path.join( dir, 'panel' ) : null;
				if ( mh && readPeople( mh, people ) ) return;
				if ( ! lib && list.some( ( e ) => e.name === 'styles.json' ) ) lib = readLooks( dir, looks );

				for ( const e of list ) {

					if ( e.name.startsWith( '.' ) || e.name === 'node_modules' ) continue;
					const r = rel ? rel + '/' + e.name : e.name;
					if ( e.isDirectory() ) walk( path.join( dir, e.name ), r, depth + 1, lib );
					else if ( MESH.test( e.name ) || AUDIO.test( e.name ) || HDR.test( e.name ) ) { n ++; const abs = path.join( dir, e.name ); out.push( { root: ri, mine: root === modelsDir, rel: r, abs, ...( lib && MESH.test( e.name ) ? placeInLook( lib, abs ) : {} ) } ); }

				}

			};
			walk( root, '', 0 );

		} );
		return ( scanCache = { key, at: Date.now(), out, sets, people, looks, capped: n > SCAN_CAP } );

	}

	// styles.json -> looks by name: { styles: [ { style, look, about, people, picture } ] }. A look is a folder beside it.
	// <look>/INDEX.json (optional) has { items: [ { file, metres, triangles, clips, licence, credit } ] }, files counted from styles.json.
	function readLooks( dir, looks ) {

		let m; try { m = JSON.parse( fs.readFileSync( path.join( dir, 'styles.json' ), 'utf8' ) ); } catch { return null; }
		if ( ! Array.isArray( m.styles ) ) return null;
		const lib = { dir, looks: new Map() }, text = ( v, n = 200 ) => String( v || '' ).replace( /\s+/g, ' ' ).trim().slice( 0, n );
		const picture = ( rel ) => { const f = path.resolve( dir, String( rel || '' ) ); return rel && f.startsWith( path.resolve( dir ) + path.sep ) && /\.(jpe?g|png|webp)$/i.test( f ) && fs.existsSync( f ) ? f : null; };
		for ( const x of m.styles ) {

			const name = text( x?.style, 60 );
			if ( ! /^[\w-]+$/.test( name ) || looks.has( name ) || ! fs.existsSync( path.join( dir, name ) ) ) continue;
			const items = new Map();
			try { for ( const i of JSON.parse( fs.readFileSync( path.join( dir, name, 'INDEX.json' ), 'utf8' ) ).items ) items.set( path.resolve( dir, String( i.file ) ).toLowerCase(), i ); } catch { /* no index: names only */ }
			const look = { name, look: text( x.look, 80 ), about: text( x.about ), people: text( x.people, 120 ), picture: picture( x.picture ), dir: path.join( dir, name ), sheets: picture( m.picture ), groups: new Map(), items, count: 0 };
			looks.set( name, look ); lib.looks.set( name, look );

		}

		return lib.looks.size ? lib : null;

	}

	// The look and group a model file belongs to, from where it lies.
	function placeInLook( lib, abs ) {

		const [ name, group ] = path.relative( lib.dir, abs ).split( path.sep ), look = lib.looks.get( name );
		if ( ! look ) return {};
		const g = /\.\w+$/.test( group ) ? 'models' : group;
		look.groups.set( g, ( look.groups.get( g ) || 0 ) + 1 ); look.count ++;
		return { look: name, group: g, info: look.items.get( abs.toLowerCase() ) || null };

	}

	const nameOf = ( f ) => path.basename( f.rel ).replace( /\.\w+$/, '' );
	const metres = ( f ) => ( Array.isArray( f.info?.metres ) ? f.info.metres.map( ( v ) => + ( + v ).toFixed( 2 ) ) : null );
	const plain = ( v ) => String( v || '' ).toLowerCase().replace( /\.\w{2,4}$/, '' ).replace( /[^a-z0-9]+/g, '' );

	/** The looks in the user's folders. `show` is a look or "look/group": its models with sizes and its picture sheets. */
	function listLooks( { show = '', people = true } = {} ) {

		const sc = scan(), all = [ ...sc.looks.values() ].filter( ( l ) => l.count );
		if ( ! all.length ) return { looks: [], error: 'No folder of models sorted by look. Use search_assets.' };
		const brief = ( l ) => ( { name: l.name, look: l.look, about: l.about, models: l.count, ...( l.people && ( people && sc.people.size || ! /metahuman/i.test( l.people ) ) ? { people: l.people } : l.people ? { people: l.people.replace( /\s*(,|or|and)\s*metahumans?/i, '' ) } : {} ) } );
		if ( ! show ) { const pics = [ ...new Set( all.map( ( l ) => l.sheets ).filter( Boolean ) ) ]; return { looks: all.map( brief ), pictures: pics.slice( 0, 2 ).map( urlFor ) }; }
		const [ a, b ] = String( show ).split( '/' ), look = all.find( ( l ) => plain( l.name ) === plain( a ) );
		if ( ! look ) return { error: `No look called "${ a }". The looks are: ${ all.map( ( l ) => l.name ).join( ', ' ) }.` };
		const groups = Object.fromEntries( [ ...look.groups ].sort( ( x, y ) => y[ 1 ] - x[ 1 ] ) );
		if ( ! b ) return { ...brief( look ), groups, pictures: look.picture ? [ urlFor( look.picture ) ] : [] };
		const group = [ ...look.groups.keys() ].find( ( g ) => plain( g ) === plain( b ) );
		if ( ! group ) return { error: `${ look.name } has no group "${ b }". Its groups: ${ Object.keys( groups ).join( ', ' ) }.` };
		const models = sc.out.filter( ( f ) => f.look === look.name && f.group === group ).map( ( f ) => { const m = metres( f ); return nameOf( f ) + ( m ? ` (${ m.join( ' x ' ) })` : '' ); } ).sort();
		let sheets = []; try { sheets = fs.readdirSync( path.join( look.dir, '_pictures' ) ).filter( ( n ) => new RegExp( `^${ group.replace( /[^\w-]/g, '.' ) }(_\\d+)?\\.(jpe?g|png|webp)$`, 'i' ).test( n ) ).sort( ( x, y ) => x.localeCompare( y, 'en', { numeric: true } ) ); } catch { /* no pictures */ }
		return { look: look.name, group, models, pictures: sheets.slice( 0, 2 ).map( ( n ) => urlFor( path.join( look.dir, '_pictures', n ) ) ) };

	}

	// metahumans.json -> people by name. Files must sit where the list says, inside its own folders.
	function readPeople( dir, people ) {

		let m; try { m = JSON.parse( fs.readFileSync( path.join( dir, 'metahumans.json' ), 'utf8' ) ); } catch { return false; }
		if ( m.format !== 'threejs-panel-metahumans' ) return false;
		// voices/<name>.wav with <name>.face.json beside it: a recorded line and the face that goes with it
		let lines = []; try { lines = fs.readdirSync( path.join( dir, 'voices' ) ); } catch { /* none */ }
		for ( const f of lines ) if ( /\.face\.json$/.test( f ) ) { const n = f.slice( 0, - 10 ), abs = path.join( dir, 'voices', n + '.wav' ); if ( fs.existsSync( abs ) && ! people.voices.has( n ) ) people.voices.set( n, { abs, face: path.join( dir, 'voices', f ) } ); }
		const clothes = path.resolve( dir, String( m.outfits_dir || 'outfits' ) );
		const inside = ( base, rel ) => { const f = path.resolve( base, String( rel || '' ) ); return f.startsWith( base + path.sep ) && /\.glb$/i.test( f ) && fs.existsSync( f ) ? f : null; };
		for ( const [ name, p ] of Object.entries( m.people || {} ) ) {

			const abs = inside( path.resolve( dir ), p.file ); if ( ! abs || people.has( name ) ) continue;
			people.set( name, { name, abs, sex: p.sex || '', licence: m.licence || 'Epic MetaHuman licence', credit: m.credit || 'MetaHuman characters by Epic Games.',
				garments: ( p.garments || [] ).map( ( g ) => ( { id: String( g.id ), slot: g.slot, label: g.label || g.id, abs: inside( clothes, g.file ) } ) ).filter( ( g ) => g.abs && [ 'top', 'bottom', 'shoes', 'full' ].includes( g.slot ) ) } );

		}

		return true;

	}

	const person = ( p ) => ( { id: 'metahuman:' + p.name, kind: 'model', name: p.name, source: 'your MetaHumans', licence: p.licence, credit: p.credit, abs: p.abs, family: 'metahuman', has_body: true, has_clip: false, sex: p.sex, garments: p.garments } );
	const peopleEntries = ( q ) => [ ...scan().people.values() ].map( ( p ) => ( { ...person( p ), score: score( q, p.name, `${ p.sex } metahuman person people human character realistic adult` ) } ) ).filter( ( e ) => e.score > 0 ).map( ( e ) => ( { ...e, score: e.score + 3 } ) );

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

	// `looks`: only models of these looks, and the panel's own models folder. What else has a match is counted in `outside`.
	function localEntries( kind, q, { looks = null, outside = null } = {} ) {

		const sc = scan(), hits = [];
		for ( const f of sc.out ) {

			const isAudio = AUDIO.test( f.rel ), isHdr = HDR.test( f.rel );
			if ( kind === 'sound' ? ! isAudio : kind === 'hdri' ? ! isHdr : kind === 'texture' ? true : isAudio || isHdr ) continue;
			const s = score( q, nameOf( f ), f.look ? `${ f.group } ${ f.look } ${ sc.looks.get( f.look ).look }` : f.rel, f.look ? ALSO : null );
			if ( ! ( s > 0 ) ) continue;
			const plainly = f.look && /\badult\b/.test( words( nameOf( f ) ).join( ' ' ) ) && /\b(person|people|man|men|woman|women|male|female|pedestrian)\b/i.test( q ) ? 0.5 : 0; // "a person" is somebody in everyday clothes, not a firefighter
			if ( kind === 'model' && looks && ! f.mine && ! looks.includes( f.look ) ) { if ( outside && ( s > 1 || ( f.look && score( q, f.group, '', ALSO ) ) ) ) { const k = f.look || 'other folders'; outside[ k ] = ( outside[ k ] || 0 ) + 1; } continue; }
			hits.push( { f, s: s + plainly } );

		}

		hits.sort( ( a, b ) => b.s - a.s );
		const out = [];
		for ( const { f, s } of hits.slice( 0, 120 ) ) { const e = fileEntry( f, kind, s + 2 ); if ( e ) out.push( e ); }
		return out;

	}

	// Age-restricted, and mature mode is off: not listed, not loaded, not saved, wherever it was found before.
	const restricted = ( e ) => !! ( e?.row?.restricted || e?.saved?.restricted || e?.restricted ), hidden = ( e ) => restricted( e ) && ! mature();
	// One of the user's files as a search result, or null when it is not of that kind.
	const longId = ( f ) => ( f.mine ? 'models:' : `folder${ f.root }:` ) + f.rel;
	function fileEntry( f, kind, points = 0 ) {

		const e = { id: f.look && kind === 'model' ? `${ f.look }/${ nameOf( f ) }` : longId( f ), name: nameOf( f ), source: f.mine ? 'models folder' : 'your folder', licence: f.mine ? 'your own file' : ownNote( f.abs ), abs: f.abs, score: points, kind };
		try { e.mb = + ( fs.statSync( f.abs ).size / 1048576 ).toFixed( 1 ); } catch { return null; }
		if ( f.mine ) { const n = savedNote( f.abs ); if ( n ) { e.saved = n; e.name = n.name || e.name; e.source = 'models folder'; e.licence = n.licence || e.licence; e.credit = n.credit; e.notice = n.notice; e.unit = n.unit; e.size = n.size; e.height = n.height; if ( hidden( e ) ) return null; } }
		if ( f.look ) {

			e.look = f.look; e.group = f.group; e.size = metres( f );
			if ( f.info?.licence ) e.licence = String( f.info.licence ).slice( 0, 200 );
			if ( f.info?.credit ) e.credit = String( f.info.credit ).slice( 0, 360 );
			if ( f.info?.triangles > HEAVY ) e.heavy = true;

		}

		if ( kind === 'model' || kind === 'motion' ) {

			const p = peek( f.abs );
			if ( kind === 'motion' ? ! p.clips : ! p.body ) return null;
			e.family = p.family; e.has_body = p.body; e.has_clip = p.clips;

		}

		return e;

	}

	// A file by its id or by a name read off a picture sheet: "real_home/sofa_2", "real_home/furniture/sofa 2", "Sofa 2".
	// The looks of this build come first; a name that several other looks have is not guessed.
	function findFile( id, looks ) {

		const sc = scan(), exact = sc.out.find( ( f ) => longId( f ) === id ); if ( exact ) return exact;
		if ( id.includes( ':' ) ) return null;
		const parts = id.split( /[\\/]/ ), want = plain( parts.at( - 1 ) ); if ( ! want ) return null;
		const named = parts.length > 1 ? [ ...sc.looks.keys() ].find( ( l ) => plain( l ) === plain( parts[ 0 ] ) ) : null;
		const pool = named ? sc.out.filter( ( f ) => f.look === named ) : looks?.length ? [ ...sc.out.filter( ( f ) => looks.includes( f.look ) ), ...sc.out.filter( ( f ) => ! looks.includes( f.look ) ) ] : sc.out;
		const same = pool.find( ( f ) => plain( nameOf( f ) ) === want ); if ( same ) return same;
		// a sheet label read without its last number: only when one model of the look fits
		const near = pool.filter( ( f ) => ( named || looks?.includes( f.look ) ) && plain( nameOf( f ).replace( /[_\s-]*\d+$/, '' ) ) === want );
		return near.length === 1 ? near[ 0 ] : null;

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
				const s = score( q, r.title || r.id, [ r.id, r.description, r.category, r.subcategory, r.style, r.movement, r.movement_name, r.move_name, /talk/.test( r.style ) ? 'talking speak conversation gesture' : /idle/.test( r.style ) ? 'stand standing wait' : '' ].join( ' ' ) );
				// short clips first: a 5 second walk is more use than a 90 second one
				if ( s > 0 ) out.push( { calm: MOTION_SETS[ set ].family === 'biped' ? ( /neutral|breathe|waiting|look around|relax/i.test( r.title ) ? 1.2 : /drunk|cough|angry|nervous|dust|sad|extreme/i.test( r.title ) ? - 0.8 : 0 ) : 0, id: `${ set }:${ r.id }`, kind: 'motion', name: r.title || r.id, source: MOTION_SETS[ set ].title, licence: MOTION_SETS[ set ].licence, seconds: + ( + r.seconds ).toFixed( 1 ), mb: + ( ( r.web_bytes || 0 ) / 1048576 ).toFixed( 1 ), family: MOTION_SETS[ set ].family || 'mannequin', has_body: true, has_clip: true, score: s - Math.min( 1.5, ( + r.seconds || 0 ) / 40 ), set, row: r } );

			}

		}

		return { out, notes };

	}

	// ---- Poly Haven
	async function polyhaven( type, q ) {

		const file = await cached( `polyhaven/${ type }.json`, `${ PH }/assets?type=${ type }`, { maxAge: 12 } );
		const all = JSON.parse( fs.readFileSync( file, 'utf8' ) ), out = [];
		for ( const [ slug, a ] of Object.entries( all ) ) {

			const about = [ slug, ...( a.tags || [] ), ...( a.categories || [] ), a.category ].join( ' ' ), s = type === 'models' ? scoreLib( q, a.name || slug, about ) : score( q, a.name || slug, about );
			if ( s > 0 ) out.push( { id: 'polyhaven:' + slug, kind: type === 'models' ? 'model' : type === 'hdris' ? 'hdri' : 'texture', name: a.name || slug, source: 'Poly Haven', licence: 'CC0', family: 'none', score: s + Math.min( 1, ( a.download_count || 0 ) / 200000 ), ph: type, ...( type === 'models' ? { hit: s, lib: 'polyhaven', group: phGroup( a ), size: phSize( a.dimensions ), triangles: a.polycount, author: Object.keys( a.authors || {} ).join( ', ' ).slice( 0, 80 ), page: 'https://polyhaven.com/a/' + slug, thumb: `https://cdn.polyhaven.com/asset_img/thumbs/${ encodeURIComponent( slug ) }.png?width=256&height=256&format=webp`, series: slug.replace( /_?\d+$/, '' ) } : {} ) } );

		}

		return out;

	}

	const phSize = ( d ) => ( Array.isArray( d ) && d.length === 3 ? [ d[ 0 ], d[ 2 ], d[ 1 ] ].map( ( v ) => + ( v / 1000 ).toFixed( 2 ) ) : null ); // millimetres, height last
	const phGroup = ( a ) => { const c = String( a.category || '' ).split( '/' )[ 0 ] || String( ( a.categories || [] ).find( ( x ) => ! x.includes( ':' ) ) || 'Other' ); return c.charAt( 0 ).toUpperCase() + c.slice( 1 ); };

	// ---- the model libraries of libraries.mjs
	const lists = new Map(); // library -> { rows } once its list is read, or the promise that reads it
	function libraryRows( id ) {

		const have = lists.get( id ); if ( have ) return have;
		const going = cached( `libraries/${ id }.jsonl`, HF( LIBRARIES[ id ].repo, 'metadata.jsonl' ), { maxAge: 24 * 30, wait: 180000 } )
			.then( ( f ) => { const rows = readRows( id, fs.readFileSync( f, 'utf8' ) ); if ( ! rows.length ) throw new Error( `the list of ${ LIBRARIES[ id ].title } is empty` ); const list = Promise.resolve( rows ); list.rows = rows; lists.set( id, list ); return rows; } );
		going.catch( () => { if ( lists.get( id ) === going ) lists.delete( id ); } ); // try again next time
		lists.set( id, going ); return going;

	}

	// ---- sites that are asked live (shops.mjs)
	const LIVE = 'sketchfab-live', sketchfab = createSketchfab( { dataDir, get, maxFile: MAX_FILE, mature } ), feeds = new Map();
	const liveEntry = ( lib, r ) => { const l = LIBRARIES[ lib ], e = { id: `${ lib }:${ r.key }`, kind: 'model', lib, live: true, row: r, name: r.name, source: l.title, licence: r.licence, use: r.use, link: r.link, price: r.price, family: 'none', has_body: true, has_clip: !! r.has_clip, unit: ! r.link, mb: r.mb, triangles: r.triangles, heavy: r.triangles > HEAVY, author: r.author, page: r.page, group: r.group, series: r.name, thumb: r.thumb, score: 0 }; if ( known.size > 5000 ) known.clear(); known.set( e.id, e ); return e; };
	async function itch( { query, group, page } ) {

		const url = itchFeed( { query, group, page } ), have = feeds.get( url ); if ( have && Date.now() - have.at < 30 * 60e3 ) return have.rows;
		let rows; try { rows = itchRows( ( await get( url, { wait: 15000 } ) ).toString( 'utf8' ) ); } catch ( e ) { if ( ! / 404$/.test( e.message ) ) throw e; rows = []; } // no such tag
		if ( feeds.size > 100 ) feeds.clear(); feeds.set( url, { at: Date.now(), rows } ); return rows;

	}
	/** One page of a live site, as entries, with the word that gets the next page. */
	async function livePage( source, { query, group, cursor = '' } ) {

		if ( source === LIVE ) { const r = await sketchfab.list( { query, group, cursor: String( cursor ) } ); return { list: r.rows.map( ( x ) => liveEntry( LIVE, x ) ), next: r.next }; }
		const page = Math.max( 1, + cursor || 1 ), rows = await itch( { query, group, page } ); return { list: rows.map( ( x ) => liveEntry( source, x ) ), next: rows.length > 20 && page < 50 ? String( page + 1 ) : '' };

	}
	const fileOf = ( e, wait = 120000 ) => cached( `libraries/${ e.lib }/${ e.row.key }.glb`, e.live ? () => sketchfab.file( e.row.key ) : HF( LIBRARIES[ e.lib ].repo, e.row.file ), { wait } );

	const inTime = ( p, ms ) => { let t; return Promise.race( [ p, new Promise( ( ok ) => { t = setTimeout( () => ok( null ), ms ); t.unref?.(); } ) ] ).finally( () => clearTimeout( t ) ); };
	const libEntry = ( id, r ) => { const l = LIBRARIES[ id ]; return { id: `${ id }:${ r.key }`, kind: 'model', lib: id, row: r, name: r.name, source: l.title, licence: r.licence || l.licence, family: r.family || 'none', has_body: true, has_clip: !! r.has_clip, sex: r.sex, size: r.size, height: r.height, picked: r.picked, unit: r.unit, ext: r.ext, mb: r.mb, triangles: r.triangles, heavy: r.triangles > HEAVY, author: r.author, page: r.page || l.page, group: r.group, series: r.series || r.name, thumb: r.thumb ? HF( l.repo, r.thumb ) : null }; };
	const ONLINE_LIBS = Object.keys( LIBRARIES ).filter( ( id ) => LIBRARIES[ id ].repo );

	// Every library at once. One whose list takes long is named in the notes instead of holding up the others.
	async function libraryEntries( q, notes, { all = false, ms = 20000 } = {} ) {

		const out = [];
		await Promise.all( ONLINE_LIBS.map( async ( id ) => {

			let rows; try { rows = await inTime( libraryRows( id ), ms ); } catch ( e ) { notes.push( `${ LIBRARIES[ id ].title }: ${ e.message }` ); return; }
			if ( ! rows ) { notes.push( `${ LIBRARIES[ id ].title } is still loading its list for the first time. Search again in a moment.` ); return; }
			for ( const r of rows ) { if ( r.shy && ! all ) continue; const s = scoreLib( q, r.head || r.name, `${ r.more } ${ r.group }` ); if ( s > 0 ) out.push( { ...libEntry( id, r ), hit: s, score: s + r.rank } ); }

		} ) );
		return out;

	}

	/** Not twelve colours of one sofa, and not one library only: the best of each series first, half the list per library, then the rest. */
	function spread( list, n ) {

		// Real hits first: a chair whose text mentions a house is no answer to "house" while there are houses.
		const top = Math.max( 0, ...list.filter( ( e ) => e.lib ).map( ( e ) => e.hit ) ), good = list.filter( ( e ) => ! e.lib || e.hit > top - 1.6 ); list = good.length >= 4 ? good : [ ...good, ...list.filter( ( e ) => ! good.includes( e ) ) ];
		const seen = new Map(), first = [], rest = [], count = ( k ) => { const c = ( seen.get( k ) || 0 ) + 1; seen.set( k, c ); return c; };
		for ( const e of list ) ( ! e.lib || ( count( e.lib + ':' + String( e.series ).toLowerCase() ) === 1 && ( e.picked || count( e.lib ) <= Math.ceil( n / 2 ) ) ) ? first : rest ).push( e );
		return [ ...first, ...rest ].slice( 0, n );

	}

	const turns = ( lists ) => { const out = []; for ( let i = 0, more = true; more; i ++ ) { more = false; for ( const l of lists ) if ( i < l.length ) { out.push( l[ i ] ); more = true; } } return out; };
	const ordered = ( m ) => [ ...m ].sort( ( a, b ) => ( a[ 0 ] === 'Other' ) - ( b[ 0 ] === 'Other' ) || b[ 1 ].length - a[ 1 ].length ).map( ( x ) => x[ 1 ] );
	const byGroup = ( rows ) => { const m = new Map(); for ( const r of rows ) ( m.get( r.group ) || m.set( r.group, [] ).get( r.group ) ).push( r ); return m; };

	/** What the Assets tab shows: one library (or all, or the saved ones), a group of it, a search, a page. */
	async function browse( { source = 'all', group = '', query = '', offset = 0, cursor = '', limit = 48 } = {} ) {

		const notes = [], q = String( query || '' ).slice( 0, 80 ), n = Math.max( 1, Math.min( 96, + limit || 48 ) ), from = Math.max( 0, + offset || 0 );
		const saved = scan().out.filter( ( f ) => f.mine && MESH.test( f.rel ) ).map( ( f ) => ( { f, note: savedNote( f.abs ) } ) ).filter( ( x ) => x.note && ! hidden( x.note ) );
		const known1 = async ( id ) => ( id === 'polyhaven' ? await polyhaven( 'models', '' ) : ( await libraryRows( id ) ).map( ( r ) => ( { ...libEntry( id, r ), score: r.rank } ) ) );
		let list = [], strips = null;
		if ( source === 'saved' ) list = saved.map( ( { f, note } ) => ( { restricted: note.restricted, person: note.person, id: longId( f ), of: note.id, name: note.name || nameOf( f ), lib: String( note.id || '' ).split( ':' )[ 0 ], source: note.source, licence: note.licence, author: note.author, page: note.page, group: note.source || 'Saved', size: note.size, unit: note.unit, triangles: note.triangles, sex: note.sex, family: note.family, thumb: true, score: 1, saved: true } ) );
		else {

			if ( ! online() ) return { error: 'Online sources are switched off on this computer.', sources: [], items: [], total: 0, groups: [], saved: saved.length };
			if ( LIBRARIES[ source ]?.live ) {

				const have = new Set( saved.map( ( x ) => x.note.id ) ), names = source === LIVE ? SKETCHFAB_GROUPS : ITCH_GROUPS.slice( 1 );
				let p; try { p = await livePage( source, { query: q, group: names.includes( group ) ? group : '', cursor } ); } catch ( e ) { return { error: `${ LIBRARIES[ source ].title } does not answer right now (${ e.message }). The other places still work.`, sources: sources(), items: [], total: 0, groups: [], saved: saved.length }; }
				return { source, live: true, total: 0, next: p.next, first: source === LIVE ? ( q ? 'All kinds' : 'Staff picks' ) : 'Free', groups: names.map( ( name ) => ( { name } ) ), items: p.list.map( ( e ) => card( e, have ) ), saved: saved.length, sources: sources(), connected: sketchfab.connected(), ...( source === LIVE ? {} : { notes: [ 'These packs are on itch.io. Open one to read its terms and download it there.' ] } ) };

			}
			const ids = LIBRARIES[ source ] ? [ source ] : Object.keys( LIBRARIES ).filter( ( id ) => ! LIBRARIES[ id ].live );
			// The front page, and every search, also shows what Sketchfab and itch.io have. If one of them is slow or away, the rest does not wait for it.
			if ( source === 'all' && ! from ) strips = Promise.all( [ LIVE, 'itch' ].map( async ( id ) => { const p = await inTime( livePage( id, { query: q, group: '' } ), 7000 ).catch( () => null ); return p?.list.length ? { source: id, title: id === LIVE ? ( q ? 'On Sketchfab' : 'Picked by Sketchfab' ) : ( q ? 'Packs on itch.io' : 'Popular free packs on itch.io' ), items: p.list.slice( 0, 12 ).map( ( e ) => card( e, new Set( saved.map( ( x ) => x.note.id ) ) ) ) } : null; } ) );
			const got = await Promise.all( ids.map( async ( id ) => { try { const l = await inTime( known1( id ), ids.length > 1 ? 25000 : 170000 ); if ( ! l ) notes.push( `${ LIBRARIES[ id ].title } is still loading. Come back in a moment.` ); return l || []; } catch ( e ) { notes.push( `${ LIBRARIES[ id ].title }: ${ e.message }` ); return []; } } ) );
			list = words( q ).length ? got.flat() : ids.length > 1 ? turns( got.map( ( l ) => turns( ordered( byGroup( l ) ) ) ) ) : got[ 0 ];

		}

		if ( words( q ).length ) list = list.map( ( e ) => ( { ...e, hit: scoreLib( q, e.row?.head || e.name, `${ e.row?.more || '' } ${ e.group } ${ e.author || '' }` ) } ) ).filter( ( e ) => e.hit > 0 ).sort( ( a, b ) => b.hit + b.score - a.hit - a.score );
		const m = byGroup( list ), groups = ids1( source ) ? [ ...m ].map( ( [ name, l ] ) => ( { name, count: l.length } ) ).sort( ( a, b ) => ( a.name === 'Other' ) - ( b.name === 'Other' ) || b.count - a.count ) : [];
		if ( group ) list = list.filter( ( e ) => e.group === group ); else if ( ids1( source ) && ! words( q ).length ) list = turns( ordered( m ) );
		const have = new Set( saved.map( ( x ) => x.note.id ) );
		return { source, total: list.length, groups, saved: saved.length, items: list.slice( from, from + n ).map( ( e ) => card( e, have ) ), ...( notes.length ? { notes } : {} ), ...( strips ? { strips: ( await strips ).filter( Boolean ) } : {} ), connected: sketchfab.connected(), sources: sources() };

	}

	const sources = () => Object.entries( LIBRARIES ).map( ( [ id, l ] ) => ( { id, ...( l.live ? { live: true } : {} ), title: l.title, about: l.about, look: l.look, use: USE[ l.use ].label, use_about: USE[ l.use ].about, licence: l.licence, by: l.by || l.title, page: l.page, count: id === 'polyhaven' || l.live ? null : lists.get( id )?.rows?.length || null } ) );

	const ids1 = ( source ) => source !== 'all';
	const card = ( e, have = new Set() ) => { const l = LIBRARIES[ e.lib ], use = e.use || ( e.licence === 'CC0' && l?.use !== 'check' ? 'free' : l?.use || 'credit' ); return { id: e.id, ...( e.live ? { live: true } : {} ), ...( e.link ? { link: true } : {} ), ...( e.price ? { price: e.price } : {} ), name: e.name, source: e.source, lib: e.lib, group: e.group, author: e.author || '', page: e.page || '', licence: e.licence, use: USE[ use ].label, use_about: USE[ use ].about, look: l?.look || '', size_m: e.size || null, unit: !! e.unit, mb: e.mb || null, triangles: e.triangles || null, moves: e.family === 'biped' || !! e.has_clip, person: !! e.sex, ...( restricted( e ) ? { restricted: true } : {} ), ...( isThing( e ) ? { thing: true, picture_of: e.of || e.id } : {} ), sex: e.sex || '', saved: !! e.saved || have.has( e.id ), thumb: '/api/assets/thumb/' + encodeURIComponent( e.of || e.id ) }; };

	/** The picture of a library model, fetched once. The page passes an id, never an address. */
	// Clearly an object, so its picture may go to the model in mature mode too. Whatever may show a person is not.
	const isThing = ( e ) => !! e?.lib && ! restricted( e ) && ! e.sex && ! e.row?.person && ! e.person && ( ! e.family || e.family === 'none' ) && ! ( LIBRARIES[ e.lib ]?.look === 'mixed' && ( ! e.group || e.group === 'Other' ) ) && ! PERSON.test( `${ e.name } , ${ e.group || '' } , ${ e.row?.more || '' }`.replace( /[_-]/g, ' ' ) );
	const things = new Set(); // ids whose picture the panel was given since it started
	async function thumb( id ) {

		const e = await entry( String( id || '' ) ); if ( ! e?.thumb || typeof e.thumb !== 'string' ) return null;
		if ( isThing( e ) ) things.add( e.id );
		const kind = e.live ? /\.(png|jpe?g|webp|gif)(?=$|\?)/i.exec( e.thumb )?.[ 0 ].toLowerCase().replace( 'jpeg', 'jpg' ) || '.jpg' : '.webp';
		return cached( `thumbs/${ e.lib }/${ e.id.slice( e.id.indexOf( ':' ) + 1 ).replace( /[^\w.-]+/g, '_' ) }${ kind }`, e.thumb, { wait: 30000 } );

	}

	// ---- models the user saved from a library: a plain file in the models folder, with its credit beside it
	const NOTE = '.credit.json';
	function savedNote( abs ) { try { const n = JSON.parse( fs.readFileSync( abs.replace( /\.\w+$/, NOTE ), 'utf8' ) ); return n && typeof n === 'object' ? n : null; } catch { return null; } }

	/** Save a library model for good, as a file other programs open too (no compression the panel alone can read). */
	async function save( id ) {

		const e = await entry( String( id || '' ) ); if ( ! e?.lib ) return { ok: false, error: 'Only models from the free libraries can be saved.' };
		if ( e.link ) return onlyThere( e );
		const slug = ( e.name.normalize( 'NFKD' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-+|-+$/g, '' ).slice( 0, 48 ).replace( /-+$/, '' ) || 'model' ) + '-' + crypto.createHash( 'sha1' ).update( e.id ).digest( 'hex' ).slice( 0, 6 );
		const dir = path.join( modelsDir, 'saved', e.lib ), note = { id: e.id, name: e.name, author: e.author || '', source: LIBRARIES[ e.lib ].title, page: e.page || '', licence: e.licence, credit: creditOf( e ), notice: LIBRARIES[ e.lib ].notice, unit: e.unit || undefined, height: e.height, size: e.size || undefined, triangles: e.triangles || undefined, sex: e.sex || undefined, family: e.family === 'biped' ? 'biped' : undefined, restricted: restricted( e ) || undefined, person: e.row?.person || undefined };
		let file, bytes = 0; const write = ( f, buf ) => { fs.mkdirSync( path.dirname( f ), { recursive: true } ); fs.writeFileSync( f, buf ); bytes += buf.length; };
		if ( e.ph ) {

			const r = await resolve( e.id ), from = path.join( cacheDir, 'polyhaven', e.id.slice( 10 ) ); if ( ! r.ok ) return r;
			file = path.join( dir, slug, path.basename( decodeURIComponent( r.url ) ) );
			const copy = ( a, b ) => { for ( const x of fs.readdirSync( a, { withFileTypes: true } ) ) x.isDirectory() ? copy( path.join( a, x.name ), path.join( b, x.name ) ) : write( path.join( b, x.name ), fs.readFileSync( path.join( a, x.name ) ) ); };
			copy( from, path.dirname( file ) );

		} else {

			const get1 = ( rel ) => get( HF( LIBRARIES[ e.lib ].repo, rel ), { wait: 180000 } );
			let buf; if ( e.live ) buf = fs.readFileSync( await fileOf( e, 180000 ) ); else try { buf = await get1( e.row.engine || e.row.file ); } catch ( err ) { if ( ! e.row.engine ) throw err; buf = await get1( e.row.file ); } // the plain copy can be too big: then the small one
			file = path.join( dir, slug + '.glb' ); write( file, buf );

		}

		fs.writeFileSync( file.replace( /\.\w+$/, NOTE ), JSON.stringify( note, null, 1 ) );
		scanCache = null;
		const all = [ ...new Set( scan().out.filter( ( f ) => f.mine ).map( ( f ) => savedNote( f.abs ) ).filter( Boolean ).flatMap( ( n ) => [ n.credit, n.notice ] ).filter( Boolean ) ) ];
		fs.writeFileSync( path.join( modelsDir, 'saved', 'CREDITS.txt' ), 'Credits for the models saved in this folder. Keep them with your game.\n\n' + all.map( ( l ) => '- ' + l ).join( '\n' ) + '\n' );
		return { ok: true, name: e.name, folder: path.relative( modelsDir, path.dirname( file ) ).split( path.sep ).join( '/' ), file: path.basename( file ), mb: + ( bytes / 1048576 ).toFixed( 1 ), credit: note.credit, ...( /\.glb$/i.test( file ) ? { url: '/models/' + path.relative( modelsDir, file ).split( path.sep ).map( encodeURIComponent ).join( '/' ) } : {} ) };

	}

	const onlyThere = ( e ) => ( { ok: false, error: `The panel cannot fetch "${ e.name }" from ${ e.source }${ e.use === 'look' ? ' (its maker allows no changed copies)' : e.mb > MAX_FILE / 1048576 ? ` (it is ${ e.mb } MB, too big for a game)` : '' }. Its page: ${ e.page }. A file the user downloads there can be used once it is in one of their asset folders (Settings).` } );
	const creditOf = ( e ) => ( e.ph ? 'Models, skies and textures from Poly Haven (polyhaven.com), CC0.' : LIBRARIES[ e.lib ].credit( e ) );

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

		if ( kind === 'model' ) { const said = String( query || '' ).split( /\s+/ ), plain = said.filter( ( x ) => ! /^(photo-?)?realistic$|^(3d|models?|detailed|assets?|props?)$/i.test( x ) ); if ( plain.length && plain.length < said.length ) query = plain.join( ' ' ); } // everything here is a model, and real ones come first anyway
		const r = await searchAll( kind, query, opts ), w = words( query );
		// "town house", "house residential building", "brick townhouse": the hand-picked houses belong in the answer, whatever the other words are
		const thing = kind === 'model' && ! r.error && ! r.looks && w.map( thingOf ).find( Boolean );
		if ( thing && ! ( w.length === 1 && thing === w[ 0 ] ) ) {

			const real = ( ( await searchAll( kind, thing, { ...opts, limit: 8 } ) ).results || [] ).filter( ( e ) => e.realistic );
			const all = thingOf( w.at( - 1 ) ) ? [ ...r.results.filter( ( e ) => e.realistic ), ...real, ...r.results ] : [ ...r.results, ...real ], ids = new Set(); // "house window" asks for windows
			if ( real.length ) return { ...r, results: all.filter( ( e ) => ! ids.has( e.id ) && ids.add( e.id ) ).slice( 0, Math.max( 1, Math.min( 12, opts.limit || 12 ) ) ) };

		}
		if ( r.error || w.length < 2 || r.results.length >= ( kind === 'model' && ! r.looks ? 4 : 1 ) ) return r;
		// several words and nothing has them all: search each word and say so
		const seen = new Set(), results = []; let hidden = null;
		for ( const x of w.slice( 0, 4 ) ) { const one = await searchAll( kind, x, { ...opts, limit: 5 } ); hidden ??= one.hidden; for ( const e of one.results || [] ) if ( ! seen.has( e.id ) ) { seen.add( e.id ); results.push( e ); } }
		if ( kind === 'model' ) { // what answers most of the words comes first: "town house building" is a house, not a town bus

			const points = new Map( r.results.map( ( e ) => [ e.id, 9 ] ) ), at = new Map( r.results.map( ( e ) => [ e.id, e ] ) );
			for ( const x of w.slice( 0, 4 ) ) for ( const [ i, e ] of ( ( await searchAll( kind, x, { ...opts, limit: 30 } ) ).results || [] ).entries() ) { at.set( e.id, e ); points.set( e.id, ( points.get( e.id ) || 0 ) + 1 + 1 / ( i + 1 ) ); }
			results.splice( 0, results.length, ...[ ...at.values() ].sort( ( a, b ) => points.get( b.id ) - points.get( a.id ) ).slice( 0, Math.max( 1, Math.min( 12, opts.limit || 12 ) ) ) );

		}
		if ( r.results.length ) return { ...r, results };
		return { ...r, results, ...( hidden ? { hidden } : {} ), notes: [ ...( r.notes || [] ), 'Nothing has all of those words, so each word was searched on its own. One or two words per search work best.' ] };

	}

	// Materials made on this PC and the sample pack (materials.mjs).
	const madeHere = ( m ) => ( { id: 'material:' + m.slug, kind: 'texture', name: m.name, source: m.from === 'pack' ? 'sample pack' : 'your materials', licence: m.from === 'pack' ? m.licence || 'CC0' : 'made on this PC', made: m.slug } );
	const ownMaterials = ( q ) => ( materials?.list() || [] ).map( ( m ) => ( { ...madeHere( m ), score: score( q, m.name, `${ m.describe || '' } ${ m.pack || '' }` ) } ) ).filter( ( e ) => e.score > 0 );

	/** For the model: only when the user's account is connected, and only what may go in any game. */
	async function fromSketchfab( query ) {

		if ( ! sketchfab.connected() ) return [];
		const p = await inTime( livePage( LIVE, { query, group: '' } ), 6000 ); if ( ! p ) return [];
		return p.list.filter( ( e ) => ! e.link && ! e.row.known && [ 'free', 'check' ].includes( e.use ) && ! ( e.triangles > TOO_HEAVY ) ).map( ( e ) => ( { ...e, hit: scoreLib( query, e.name, `${ e.row.more } ${ e.group }` ) } ) ).filter( ( e ) => e.hit > 0 ).map( ( e ) => ( { ...e, score: e.hit - ( e.triangles > 200000 ? 1.5 : 0.5 ) - ( restricted( e ) ? 2 : 0 ) } ) );

	}

	/** What the model reads about one find. */
	function resultOf( e, kind = 'model', family = '' ) {

		const o = { id: e.id, name: e.name, source: e.source, licence: e.licence, ...( restricted( e ) ? { age_restricted: true } : {} ), ...( isThing( e ) ? { thing: true } : {} ) };
		if ( e.mb != null && ! e.look ) o.mb = e.mb;
		if ( e.look && kind === 'model' ) { delete o.source; o.look = e.look; o.group = e.group; if ( e.size ) o.size_m = e.size; if ( e.heavy ) o.heavy = true; if ( e.has_clip ) o.has_clip = true; }
		if ( e.lib && kind === 'model' ) { delete o.mb; if ( e.size ) o.size_m = e.size; if ( e.unit ) { o.size_unknown = true; o.shape = e.ext; } if ( LIBRARIES[ e.lib ].look === 'mixed' && ! e.picked ) o.styles = 'mixed'; if ( LIBRARIES[ e.lib ].look === 'low-poly' ) o.styles = 'low-poly'; if ( e.heavy ) o.heavy = true; if ( e.has_clip ) o.has_clip = true; if ( e.thumb ) o.thumb = '/api/assets/thumb/' + encodeURIComponent( e.id ); if ( LIBRARIES[ e.lib ].look === 'realistic' || e.picked ) o.realistic = true; if ( e.picked && e.row?.is ) o.is = e.row.is; }
		if ( e.seconds ) o.seconds = e.seconds;
		if ( e.loopable ) o.loopable = true;
		if ( kind === 'motion' ) { if ( ! family || ! clipFits( e.family, family ) ) o.skeleton = e.family; o.fits = family ? clipFits( e.family, family ) : null; if ( e.has_body ) o.has_own_body = true; }
		if ( kind === 'model' && e.family && e.family !== 'none' ) { o.skeleton = e.family; if ( e.has_clip ) o.has_clip = true; if ( e.sex ) o.sex = e.sex; }
		return o;


	}

	/** One site only, because the user named it. Sketchfab: the live site first, then the models of the ready-made mix. */
	const SITES = { sketchfab: [ LIVE, 'sketchfab' ], polyhaven: [ 'polyhaven' ], ...Object.fromEntries( ONLINE_LIBS.filter( ( id ) => id !== 'sketchfab' ).map( ( id ) => [ id, [ id ] ] ) ) };
	async function searchOne( from, query, limit ) {

		const site = SITES[ from ]; if ( ! site ) return { error: `The panel cannot search "${ from }". It can search: ${ Object.keys( SITES ).join( ', ' ) }. For other sites the user downloads the file into an asset folder.` };
		if ( ! online() ) return { error: 'Online sources are switched off on this computer.' };
		if ( ! words( query ).length ) return { error: 'Say in one or two words what to look for.' };
		const notes = [], list = [], light = ( e ) => ! ( e.triangles > TOO_HEAVY );
		try {

			if ( site.includes( LIVE ) ) { if ( sketchfab.connected() ) list.push( ...( await fromSketchfab( query ) ).map( ( e ) => ( { ...e, score: e.score + 100 } ) ) ); else notes.push( 'Sketchfab itself is not connected. The user can do that once in the Assets tab, under Sketchfab. These come from the ready-made Sketchfab mix.' ); }
			if ( from === 'polyhaven' ) list.push( ...( await polyhaven( 'models', query ) ).filter( light ) );
			else list.push( ...( await libraryEntries( query, notes ) ).filter( ( e ) => site.includes( e.lib ) ) );

		} catch ( e ) { notes.push( String( e.message || e ) ); }
		list.sort( ( a, b ) => b.score - a.score ); const some = list.slice( 0, Math.max( 1, Math.min( 30, limit || 12 ) ) ); for ( const e of some ) known.set( e.id, e );
		return { kind: 'model', query, from, results: some.map( ( e ) => resultOf( e ) ), more: list.length - some.length, ...( some.some( ( e ) => e.source === 'Poly Haven' ) ? { powered_by: 'Poly Haven (polyhaven.com)' } : {} ), ...( notes.length ? { notes } : {} ) };

	}

	async function searchAll( kind, query, { family = '', limit = 12, people = true, looks = null, from = '' } = {} ) {

		if ( from && kind === 'model' ) return searchOne( String( from ).toLowerCase(), query, limit );
		if ( ! KINDS.includes( kind ) ) return { error: `kind must be one of: ${ KINDS.join( ', ' ) }` };
		const inside = kind === 'model' && scan().looks.size && Array.isArray( looks ) ? looks : null, outside = {};
		const notes = []; let list = localEntries( kind, query, { looks: inside, outside } );
		if ( kind === 'model' && people ) list.push( ...peopleEntries( query ) );
		// an empty query means "what do I have?": the user's own files only
		const live = async ( fn ) => { if ( ! online() || ! words( query ).length ) return []; try { return await fn(); } catch ( e ) { notes.push( String( e.message || e ) ); return []; } };
		if ( kind === 'motion' && words( query ).length ) { const m = await motionEntries( query ); if ( online() ) notes.push( ...m.notes ); list.push( ...m.out ); } // sets on this PC work offline too
		if ( kind === 'model' && ! inside ) list.push( ...( await Promise.all( [ live( async () => ( await polyhaven( 'models', query ) ).filter( ( e ) => ! ( e.triangles > TOO_HEAVY ) ).map( ( e ) => ( { ...e, score: e.score + ( e.triangles > 200000 ? - 1 : 1 ) } ) ) ), live( () => libraryEntries( query, notes ) ), live( () => fromSketchfab( query ) ) ] ) ).flat() ); // strangers to the chosen looks
		if ( kind === 'hdri' ) list.push( ...await live( () => polyhaven( 'hdris', query ) ) );
		if ( kind === 'texture' ) list = [ ...ownMaterials( query ), ...await live( () => polyhaven( 'textures', query ) ) ];
		if ( kind === 'sound' ) list.push( ...await live( () => sfx( query ) ) );
		let hidden = 0, hiddenFamilies = new Set();
		if ( kind === 'motion' && family && family !== 'none' ) list = list.filter( ( e ) => { if ( clipFits( e.family, family ) ) return true; hidden ++; hiddenFamilies.add( e.family ); return false; } );
		for ( const e of list ) if ( family && e.family === family ) e.score += 2; // made for this very skeleton
		for ( const e of list ) if ( e.calm ) e.score += e.calm; // of ten ways to stand around, the calm ones first
		list.sort( ( a, b ) => b.score - a.score );
		const total = list.length;
		list = spread( list, Math.max( 1, Math.min( 30, limit ) ) );
		for ( const e of list ) known.set( e.id, e );
		const results = list.map( ( e ) => resultOf( e, kind, family ) );
		const out = { kind, query: query || '', results, more: Math.max( 0, total - results.length ) };
		if ( inside?.length ) {

			out.looks = inside;
			const other = Object.entries( outside ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 5 );
			if ( results.length < 3 && other.length ) out.in_other_looks = Object.fromEntries( other );
			if ( ! results.length ) out.groups = Object.fromEntries( inside.map( ( l ) => [ l, [ ...( scan().looks.get( l )?.groups.keys() || [] ) ] ] ) );

		}

		if ( kind === 'sound' && people ) { // recorded lines are not sounds to place, but this is where a model looks for them
			const all = [ ...scan().people.voices.keys() ], q = words( query ), hit = /voice|speech|speak|say|talk|dialog|line/i.test( query || '' ) ? all : all.filter( ( n ) => q.some( ( w ) => n.toLowerCase().includes( w ) ) );
			if ( hit.length ) out.spoken_lines = hit;
		}
		if ( hidden ) out.hidden = { count: hidden, why: `made for a different skeleton (${ [ ...hiddenFamilies ].map( ( f ) => FAMILY_WORDS[ f ] || f ).join( ', ' ) }) than this character (${ FAMILY_WORDS[ family ] || family }). The panel does not convert clips between skeletons, so they are not offered.` };
		if ( kind === 'motion' && ! family ) out.note = 'No character named: pass `for` with the character\'s name to see only clips that fit it.';
		if ( results.some( ( r ) => r.source === 'Poly Haven' ) ) out.powered_by = 'Poly Haven (polyhaven.com)';
		if ( inside ) { /* the online libraries were left out on purpose */ }
		else if ( ! online() ) notes.push( 'Online sources are switched off: only your own folders were searched.' );
		else if ( ! words( query ).length ) notes.push( 'These are the user\'s own files. Search with a word to include the free online libraries.' );
		if ( notes.length ) out.notes = notes;
		if ( scan().capped ) ( out.notes ??= [] ).push( 'Your folders hold more files than were scanned; search with a word to narrow it.' );
		return out;

	}

	const anyKind = ( f, order ) => { for ( const k of AUDIO.test( f.rel ) ? [ 'sound' ] : HDR.test( f.rel ) ? [ 'hdri' ] : order ) { const e = fileEntry( f, k ); if ( e ) return e; } return null; };

	async function entry( id, looks ) { const e = await entry1( id, looks ); return e && hidden( e ) ? null : e; }
	async function entry1( id, looks ) {

		if ( known.has( id ) ) return known.get( id );
		if ( ! id.includes( ':' ) ) { const f = findFile( id, looks ); return f ? anyKind( f, f.look ? [ 'model', 'motion' ] : [ 'motion', 'model' ] ) : null; } // a file name, or look/name
		const [ src, key ] = [ id.slice( 0, id.indexOf( ':' ) ), id.slice( id.indexOf( ':' ) + 1 ) ];
		if ( MOTION_SETS[ src ] ) { const r = ( await motionRows( src ) ).rows.find( ( x ) => x.id === key ); if ( r ) return { id, kind: 'motion', name: r.title || r.id, source: MOTION_SETS[ src ].title, licence: MOTION_SETS[ src ].licence, family: MOTION_SETS[ src ].family || 'mannequin', has_body: true, has_clip: true, set: src, row: r }; }
		if ( src === 'models' || /^folder\d+$/.test( src ) ) { const f = findFile( id ); if ( f ) return anyKind( f, [ 'model', 'motion' ] ); }
		if ( src === 'voice' ) { const v = scan().people.voices.get( key ); return v ? { id, kind: 'voice', name: key, source: 'your voice lines', licence: 'your own', abs: v.abs, face: v.face } : null; }
		if ( src === 'metahuman' ) { // a person, or one of their garments (person/garment)

			const [ who, wear ] = key.split( '/' ), p = scan().people.get( who ); if ( ! p ) return null;
			if ( ! wear ) return person( p );
			const g = p.garments.find( ( x ) => x.id === wear ); return g ? { id, kind: 'garment', name: g.label, source: 'your MetaHumans', licence: p.licence, abs: g.abs } : null;

		}
		if ( src === 'material' ) { const m = materials?.read( key ); return m ? madeHere( m ) : null; }
		if ( src === LIVE ) { const r = await sketchfab.one( key ); return r ? liveEntry( LIVE, r ) : null; }
		if ( LIBRARIES[ src ]?.repo ) { const r = ( await libraryRows( src ) ).find( ( x ) => x.key === key ); return r ? libEntry( src, r ) : null; }
		if ( src === 'polyhaven' ) for ( const t of [ 'models', 'hdris', 'textures' ] ) { const e = ( await polyhaven( t, '' ) ).find( ( x ) => x.id === id ); if ( e ) return e; }
		if ( src === 'sfxmint' ) { const e = ( await sfx( '' ) ).find( ( x ) => x.id === id ); if ( e ) return e; }
		return null;

	}

	/** Make an asset loadable by the page: fetch it into the cache if it is online. Returns { url, kind, credit, ... }. */
	async function resolve( id, { looks = null } = {} ) {

		const e = await entry( String( id || '' ), looks );
		if ( ! e ) return { ok: false, error: `No asset with the id "${ id }". Use search_assets and pass an id from its results.` };
		const out = { ok: true, id: e.id, kind: e.kind, name: e.name, source: e.source, licence: e.licence, family: e.family || 'none', has_body: e.has_body !== false, has_clip: !! e.has_clip, ...( e.look ? { look: e.look } : {} ), ...( restricted( e ) ? { age_restricted: true } : {} ), ...( e.row?.person || e.saved?.person ? { web_person: true } : {} ) };
		if ( e.link ) return onlyThere( e );
		if ( e.made ) Object.assign( out, materials.urls( e.made ) );
		else if ( e.abs ) { out.url = urlFor( e.abs ); if ( e.credit ) out.credit = e.credit; if ( e.notice ) out.notice = e.notice; if ( e.unit ) out.unit = true; if ( e.height ) out.height = e.height; if ( e.saved && path.extname( e.abs ).toLowerCase() === '.gltf' ) out.url = '/models/' + path.relative( modelsDir, e.abs ).split( path.sep ).map( encodeURIComponent ).join( '/' ); if ( e.face ) out.face = JSON.parse( fs.readFileSync( e.face, 'utf8' ) ); if ( e.garments ) Object.assign( out, { sex: e.sex, garments: e.garments.map( ( { id, slot, label } ) => ( { id, slot, label } ) ) } ); }
		else if ( e.set ) {

			const rel = e.row.files?.web || `objects/${ e.row.id }/${ e.row.id }.glb`, local = scan().sets[ e.set ];
			const f = local && fs.existsSync( path.join( local, rel ) ) ? path.join( local, rel ) : await cached( `${ e.set }/${ e.row.id }.glb`, HF( MOTION_SETS[ e.set ].repo, rel ) );
			out.url = urlFor( f ); out.credit = MOTION_SETS[ e.set ].credit; if ( MOTION_SETS[ e.set ].notice ) out.notice = MOTION_SETS[ e.set ].notice;

		} else if ( e.row && e.lib ) {

			const l = LIBRARIES[ e.lib ];
			out.url = urlFor( await fileOf( e ) );
			Object.assign( out, { credit: l.credit( e ), mb: e.mb, ...( l.notice ? { notice: l.notice } : {} ), ...( e.unit ? { unit: true, group: e.group } : {} ), ...( l.look === 'realistic' || e.picked ? { realistic: true } : {} ), ...( e.height ? { height: e.height } : {} ) } );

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

			out.powered_by = 'Poly Haven (polyhaven.com)'; if ( e.ph === 'models' ) out.realistic = true;

		} else if ( e.url ) {

			try { out.url = urlFor( await cached( `sfxmint/${ e.id.slice( 8 ) }.mp3`, e.url, {} ) ); } catch ( err ) {

				if ( /429/.test( err.message ) ) return { ok: false, error: 'The sound site\'s free daily download allowance for this network is used up. Try at most one other sound: the first results may come from a different host, and the user\'s own folder always works. If that fails too, leave the sound out and tell the user it can be added tomorrow; do not search on.' };
				throw err;

			}

		}
		else return { ok: false, error: 'That asset has no file.' };
		if ( e.kind === 'model' || e.kind === 'motion' || e.kind === 'garment' ) out.ext = ( e.abs ? path.extname( e.abs ) : e.ph ? '.gltf' : '.glb' ).toLowerCase();
		return out;

	}

	/** Write the credits of this chat's build next to its exports. Lines are plain text, one per source. */
	function writeCredits( lines, exportsDir, notices = [] ) {

		const clean = [ ...new Set( ( Array.isArray( lines ) ? lines : [] ).map( ( l ) => String( l || '' ).replace( /[\r\n]+/g, ' ' ).trim().slice( 0, 400 ) ).filter( Boolean ) ) ].slice( 0, 200 );
		if ( ! clean.length ) return { ok: true, lines: 0 };
		fs.mkdirSync( exportsDir, { recursive: true } );
		fs.writeFileSync( path.join( exportsDir, 'CREDITS.txt' ), 'Credits for assets used in this build\n\n' + clean.map( ( l ) => '- ' + l ).join( '\n' ) + '\n' + [ ...new Set( ( Array.isArray( notices ) ? notices : [] ).map( ( l ) => String( l || '' ).trim().slice( 0, 4000 ) ).filter( Boolean ) ) ].slice( 0, 10 ).map( ( l ) => '\n' + l + '\n' ).join( '' ) );
		return { ok: true, lines: clean.length, file: 'CREDITS.txt' };

	}

	function fileFor( t ) { return files.get( t ) || null; }
	function cacheFile( rel ) { const f = path.resolve( cacheDir, rel ); return f.startsWith( cacheDir + path.sep ) && fs.existsSync( f ) ? f : null; }

	return { search, resolve, browse, thumb, save, isThing: ( id ) => things.has( id ), looks: listLooks, folders, setFolders, writeCredits, fileFor, cacheFile, online, connect: sketchfab.connect, userAgent: UA, status: () => ( { sketchfab: sketchfab.connected(), folders: folders().length, saved: readSet().folders || [], online: online(), metahumans: scan().people.size, looks: [ ...scan().looks.values() ].filter( ( l ) => l.count ).length, look_models: [ ...scan().looks.values() ].reduce( ( n, l ) => n + l.count, 0 ), voices: [ ...scan().people.voices.keys() ], sets: Object.keys( scan().sets ) } ) };

}

/** /api/assets routes. Only the panel's own page on this PC. Folder paths go in, never out (Settings shows what the user typed). */
export async function handleAssets( assets, req, res, url, { send, readBody, serveFile, local, exportsDir } ) {

	const p = url.pathname;
	if ( ! local( req ) ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( p.startsWith( '/api/assets/file/' ) ) { const f = assets.fileFor( decodeURIComponent( p.slice( 17 ) ) ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }
	if ( p.startsWith( '/api/assets/cache/' ) ) { const f = assets.cacheFile( decodeURIComponent( p.slice( 18 ) ) ); return f ? serveFile( res, f ) : send( res, 404, { error: 'not found' } ); }
	if ( p.startsWith( '/api/assets/thumb/' ) && req.method === 'GET' ) { const f = await assets.thumb( decodeURIComponent( p.slice( 18 ) ) ).catch( () => null ); return f ? serveFile( res, f, { 'Cache-Control': 'max-age=86400' } ) : send( res, 404, { error: 'no picture' } ); }
	if ( p === '/api/assets' && req.method === 'GET' ) return send( res, 200, assets.status() );
	if ( req.method !== 'POST' ) return send( res, 405, { error: 'POST only' } );
	if ( req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
	const b = JSON.parse( String( await readBody( req, 256 * 1024 ) ) || '{}' );
	const names = ( v ) => ( Array.isArray( v ) ? v.map( String ).slice( 0, 12 ) : null );
	try {

		if ( p === '/api/assets/search' ) return send( res, 200, await assets.search( b.kind, b.query, { family: b.family, limit: b.limit, people: b.people !== false, looks: names( b.looks ), from: b.from } ) );
		if ( p === '/api/assets/looks' ) return send( res, 200, assets.looks( { show: b.show, people: b.people !== false } ) );
		if ( p === '/api/assets/resolve' ) return send( res, 200, await assets.resolve( b.id, { looks: names( b.looks ) } ) );
		if ( p === '/api/assets/folders' ) return send( res, 200, assets.setFolders( b.folders ) );
		if ( p === '/api/assets/credits' ) return send( res, 200, assets.writeCredits( b.lines, exportsDir, b.notices ) );
		if ( p === '/api/assets/browse' ) return send( res, 200, await assets.browse( b ) );
		if ( p === '/api/assets/connect' ) return send( res, 200, await assets.connect( b.key ) );
		if ( p === '/api/assets/save' ) return send( res, 200, await assets.save( b.id ) );

	} catch ( e ) { return send( res, 200, { ok: false, error: String( e.message || e ) } ); }
	return send( res, 404, { error: 'not found' } );

}
