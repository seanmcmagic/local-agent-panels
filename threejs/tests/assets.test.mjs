// node tests/assets.test.mjs: the asset library's server side (assets.mjs). No network and no real assets: the
// online sources are stood in for by a fake fetch, and the "user's folders" are tiny files made here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAssets, familyOf, MOTION_SETS } from '../assets.mjs';

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'assets-test-' ) );
let n = 0; const ok = async ( name, fn ) => { await fn(); n ++; console.log( '  ok  ' + name ); };
const put = ( rel, data ) => { const f = path.join( tmp, rel ); fs.mkdirSync( path.dirname( f ), { recursive: true } ); fs.writeFileSync( f, data ); return f; };

// A file that looks like a GLB to the first-bytes reader: header + JSON chunk.
const glb = ( json ) => { const j = Buffer.from( JSON.stringify( json ) ); const h = Buffer.alloc( 20 ); h.write( 'glTF', 0 ); h.writeUInt32LE( 2, 4 ); h.writeUInt32LE( 20 + j.length, 8 ); h.writeUInt32LE( j.length, 12 ); h.write( 'JSON', 16 ); return Buffer.concat( [ h, j ] ); };
const mixamoBody = glb( { nodes: [ { name: 'mixamorig:Hips' } ], skins: [ {} ], meshes: [ { primitives: [] } ] } );
const mixamoClip = glb( { nodes: [ { name: 'mixamorig:Hips' } ], skins: [ {} ], animations: [ { name: 'Walking', channels: [] } ] } );
const mocapClip = glb( { nodes: [ { name: 'pelvis' }, { name: 'thigh_l' }, { name: 'spine_01' } ], skins: [ {} ], meshes: [ { primitives: [] } ], animations: [ { name: 'walk', channels: [] } ] } );

const models = path.join( tmp, 'models' ), mine = path.join( tmp, 'my stuff' );
put( 'models/Hero.glb', mixamoBody );
put( 'models/Walking.glb', mixamoClip );
put( 'my stuff/mocap/02_01-walk.glb', mocapClip );
put( 'my stuff/Sonniss GDC 2024/doors/Door Creak 01.wav', 'RIFF' );
put( 'my stuff/skies/noon.hdr', '#?RADIANCE' );
put( 'my stuff/notes.txt', 'not an asset' );

// The online sources, faked. Every request is recorded.
const calls = [];
let sfxStatus = 200;
const res = ( body, status = 200 ) => new Response( typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify( body ), { status } );
const fakeFetch = async ( url, opts = {} ) => {

	calls.push( { url, ua: opts.headers?.[ 'User-Agent' ] } );
	if ( url === 'https://api.polyhaven.com/assets?type=models' ) return res( { wooden_stool_01: { name: 'Wooden Stool 01', tags: [ 'seat', 'furniture' ], categories: [ 'furniture' ], download_count: 5000 }, rock_01: { name: 'Rock 01', tags: [], categories: [ 'nature' ] } } );
	if ( url === 'https://api.polyhaven.com/assets?type=hdris' ) return res( { venice_sunset: { name: 'Venice Sunset', tags: [ 'sunset' ], categories: [] } } );
	if ( url === 'https://api.polyhaven.com/files/wooden_stool_01' ) return res( { gltf: { '1k': { gltf: { url: 'https://dl.example/stool.gltf', size: 10, include: { 'textures/stool_diff_1k.jpg': { url: 'https://dl.example/diff.jpg', size: 5 }, '../../escape.bin': { url: 'https://dl.example/evil.bin', size: 5 } } } } } } );
	if ( url.startsWith( 'https://dl.example/' ) ) return res( 'data:' + url.slice( 19 ) );
	if ( url.endsWith( 'cmu-mocap-glb/resolve/main/metadata.jsonl' ) ) return res( [ { id: '02_01-walk', title: 'walk', seconds: 2.5, web_bytes: 400000, retarget_ok: true, files: { web: 'objects/02_01-walk/02_01-walk.glb' } }, { id: '09_09-walk-broken', title: 'walk broken', seconds: 3, retarget_ok: false }, { id: '111_37-wave', title: 'Wave', seconds: 2.7, retarget_ok: true } ].map( ( r ) => JSON.stringify( r ) ).join( '\n' ) );
	if ( url.endsWith( '/metadata.jsonl' ) ) return res( '' );
	if ( url.endsWith( 'objects/02_01-walk/02_01-walk.glb' ) ) return res( new Uint8Array( mocapClip ) );
	if ( url.endsWith( 'sfxmint-cc0-sound-effects/resolve/main/catalog.csv' ) ) return res( 'id,title,description,category,tags,duration_s,loopable,mp3_url\nbirds-01,Morning Birds 01,"Birds, calm and ""bright"", for parks",Ambience & Nature,birds|park,8.00,true,https://sfxmint.com/dl/birds-01.mp3\nstep-01,Grass Footstep 01,A step,Footsteps,footstep|grass,1.00,false,https://sfxmint.com/dl/step-01.mp3\nbad-01,Bad Link,x,y,z,1.00,false,https://elsewhere.example/bad.mp3\n' );
	if ( url.includes( '/tree/main/sample' ) ) return res( [ { path: 'sample/birds-01.mp3' } ] );
	if ( url.endsWith( 'sample/birds-01.mp3' ) ) return res( 'mp3-from-the-sample-folder' );
	if ( url === 'https://sfxmint.com/dl/step-01.mp3' ) return res( 'x', sfxStatus );
	return res( 'not found', 404 );

};

const make = ( env = {} ) => createAssets( { dataDir: path.join( tmp, 'data' + Math.random().toString( 36 ).slice( 2, 8 ) ), modelsDir: models, version: '9.9.9', env: { THREEJS_PANEL_ASSETS: mine, ...env }, fetchImpl: fakeFetch } );
const noPaths = ( v ) => { const s = JSON.stringify( v ); assert.ok( ! s.includes( tmp ) && ! s.includes( tmp.replace( /\\/g, '\\\\' ) ) && ! s.includes( os.userInfo().username + path.sep ), 'a folder path leaked: ' + s.slice( 0, 300 ) ); };

await ok( 'skeleton family is read from bone names', () => {

	assert.equal( familyOf( mixamoBody ), 'mixamo' ); assert.equal( familyOf( mocapClip ), 'mannequin' );
	assert.equal( familyOf( glb( { nodes: [ { name: 'Chair' } ], meshes: [ {} ] } ) ), 'none' );

} );

await ok( 'an empty search lists the user\'s own files in one call, and asks nobody online', async () => {

	const a = make(); calls.length = 0;
	const r = await a.search( 'model', '' );
	assert.deepEqual( r.results.map( ( x ) => x.id ).sort(), [ 'folder1:mocap/02_01-walk.glb', 'models:Hero.glb' ] );
	assert.equal( r.results.find( ( x ) => x.id === 'models:Hero.glb' ).skeleton, 'mixamo' );
	assert.equal( calls.length, 0 );
	assert.match( r.notes.join( ' ' ), /own files/ );
	noPaths( r );
	const snd = await a.search( 'sound', '' );
	assert.equal( snd.results[ 0 ].name, 'Door Creak 01' ); assert.match( snd.results[ 0 ].licence, /Sonniss.*never share/ );
	assert.equal( ( await a.search( 'hdri', '' ) ).results[ 0 ].name, 'noon' );
	assert.match( ( await a.search( 'gun', 'x' ) ).error, /kind must be one of/ );

} );

await ok( 'motion search: clips for another skeleton are hidden, counted, and the reason is given', async () => {

	const a = make();
	const all = await a.search( 'motion', 'walk' );
	assert.ok( all.results.some( ( x ) => x.id === 'models:Walking.glb' && x.skeleton === 'mixamo' ) );
	assert.ok( all.results.some( ( x ) => x.id === 'cmu:02_01-walk' && x.skeleton === 'mannequin' && x.has_own_body ) );
	assert.ok( ! all.results.some( ( x ) => /broken/.test( x.id ) ), 'clips the set itself flags as bad are left out' );
	assert.match( all.note, /pass `for`/ );
	const forHero = await a.search( 'motion', 'walk', { family: 'mixamo' } );
	assert.deepEqual( forHero.results.map( ( x ) => x.id ), [ 'models:Walking.glb' ] );
	assert.equal( forHero.results[ 0 ].fits, true );
	assert.equal( forHero.hidden.count, 2 );
	assert.match( forHero.hidden.why, /different skeleton/ ); assert.match( forHero.hidden.why, /does not convert clips between skeletons/ );
	const forMocap = await a.search( 'motion', 'walk', { family: 'mannequin' } );
	assert.ok( forMocap.results.every( ( x ) => x.fits === true && ! x.skeleton ) ); assert.equal( forMocap.hidden.count, 1 );
	noPaths( forHero );

} );

await ok( 'every request names the panel and nothing about the user', async () => {

	const a = make(); calls.length = 0;
	await a.search( 'model', 'stool' ); await a.search( 'sound', 'birds' ); await a.search( 'motion', 'wave' );
	assert.ok( calls.length >= 3 );
	for ( const c of calls ) {

		assert.equal( c.ua, 'LocalAgentPanel/9.9.9 (three.js scene builder)' );
		assert.ok( ! c.url.includes( os.userInfo().username ) && ! /[?&](user|email|name|path)=/i.test( c.url ), c.url );

	}

} );

await ok( 'Poly Haven: found, credited, fetched into the cache one asset at a time, nothing written outside it', async () => {

	const a = make();
	const s = await a.search( 'model', 'stool' );
	assert.equal( s.results[ 0 ].id, 'polyhaven:wooden_stool_01' ); assert.equal( s.results[ 0 ].licence, 'CC0' ); assert.match( s.powered_by, /Poly Haven/ );
	calls.length = 0;
	const r = await a.resolve( 'polyhaven:wooden_stool_01' );
	assert.equal( r.ok, true ); assert.equal( r.url, '/api/assets/cache/polyhaven/wooden_stool_01/wooden_stool_01.gltf' );
	assert.ok( a.cacheFile( 'polyhaven/wooden_stool_01/textures/stool_diff_1k.jpg' ) );
	assert.ok( a.cacheFile( 'polyhaven/wooden_stool_01/escape.bin' ), 'a file listed with ../ stays inside the asset\'s folder' );
	assert.equal( a.cacheFile( '../../' + path.basename( tmp ) + '/models/Hero.glb' ), null );
	assert.equal( a.cacheFile( '..\\..\\x' ), null );
	const before = calls.length; await a.resolve( 'polyhaven:wooden_stool_01' );
	assert.equal( calls.length - before, 1, 'a second use reads the cache (only the file list is asked again)' );
	assert.equal( ( await a.search( 'hdri', 'sunset' ) ).results[ 0 ].id, 'polyhaven:venice_sunset' );
	noPaths( r );

} );

await ok( 'motion sets: fetched per clip with the credit line; a local copy of the set is used instead when present', async () => {

	const a = make(); calls.length = 0;
	const r = await a.resolve( 'cmu:02_01-walk' );
	assert.equal( r.ok, true ); assert.equal( r.family, 'mannequin' ); assert.match( r.credit, /CMU Graphics Lab Motion Capture Database/ ); assert.match( r.credit, /NSF EIA-0196217/ );
	assert.ok( calls.some( ( c ) => c.url.endsWith( 'objects/02_01-walk/02_01-walk.glb' ) ) );
	assert.ok( fs.existsSync( a.fileFor( r.url.split( '/' ).pop() ) ) );
	assert.equal( a.fileFor( 'nope.glb' ), null );
	for ( const k of Object.keys( MOTION_SETS ) ) assert.ok( MOTION_SETS[ k ].credit.length > 30 && MOTION_SETS[ k ].licence );
	// the same set downloaded by the user: read from their folder, no request at all
	put( 'my stuff/cmu-mocap-glb/metadata.jsonl', JSON.stringify( { id: 'local_01-jump', title: 'jump', seconds: 2, retarget_ok: true, files: { web: 'objects/local_01-jump/local_01-jump.glb' } } ) + '\n' );
	put( 'my stuff/cmu-mocap-glb/objects/local_01-jump/local_01-jump.glb', mocapClip );
	const b = make(); calls.length = 0;
	const s = await b.search( 'motion', 'jump' );
	assert.equal( s.results[ 0 ].id, 'cmu:local_01-jump' );
	const lr = await b.resolve( 'cmu:local_01-jump' );
	assert.equal( lr.ok, true ); assert.ok( ! calls.some( ( c ) => /cmu-mocap-glb/.test( c.url ) ), 'the local set was not used' );
	fs.rmSync( path.join( mine, 'cmu-mocap-glb' ), { recursive: true } );

} );

await ok( 'sounds: catalogue parsed, sample host preferred, a used-up allowance is said plainly, off-site links ignored', async () => {

	const a = make();
	const s = await a.search( 'sound', 'birds' );
	assert.equal( s.results[ 0 ].id, 'sfxmint:birds-01' ); assert.match( s.results[ 0 ].licence, /CC0.*AI-generated/ ); assert.equal( s.results[ 0 ].loopable, true );
	calls.length = 0;
	const r = await a.resolve( 'sfxmint:birds-01' );
	assert.equal( r.ok, true ); assert.ok( calls.some( ( c ) => c.url.endsWith( 'sample/birds-01.mp3' ) ) && ! calls.some( ( c ) => c.url.startsWith( 'https://sfxmint.com/dl/' ) ) );
	assert.equal( ( await a.search( 'sound', 'bad link' ) ).results.length, 0 );
	sfxStatus = 429;
	const full = await a.resolve( 'sfxmint:step-01' );
	assert.equal( full.ok, false ); assert.match( full.error, /daily download allowance/ );
	sfxStatus = 200;
	assert.equal( ( await a.resolve( 'sfxmint:step-01' ) ).ok, true );

} );

await ok( 'online sources off: only the user\'s folders, and it says so', async () => {

	const a = make( { THREEJS_PANEL_ASSETS_ONLINE: 'off' } ); calls.length = 0;
	const r = await a.search( 'model', 'stool' );
	assert.equal( r.results.length, 0 ); assert.equal( calls.length, 0 ); assert.match( r.notes.join( ' ' ), /switched off/ );
	assert.equal( ( await a.search( 'motion', 'walk' ) ).results.length, 2 );
	assert.equal( ( await a.resolve( 'models:Hero.glb' ) ).ok, true );

} );

await ok( 'folders in Settings: only real folders are kept; unknown ids and files are refused; credits file is written once per line', async () => {

	const a = make( { THREEJS_PANEL_ASSETS: '' } );
	assert.equal( ( await a.search( 'sound', '' ) ).results.length, 0 );
	const set = a.setFolders( [ `"${ mine }"`, path.join( tmp, 'missing' ), '' ] );
	assert.equal( set.folders.length, 1 ); assert.equal( set.not_found, 1 );
	assert.equal( ( await a.search( 'sound', 'door' ) ).results.length, 1 );
	assert.equal( a.status().folders, 1 );
	const bad = await a.resolve( 'folder0:../../etc/passwd' );
	assert.equal( bad.ok, false ); assert.match( bad.error, /search_assets/ );
	const out = path.join( tmp, 'exports' );
	const w = a.writeCredits( [ 'Motion: CMU', 'Motion: CMU', ' ', 'Line\nwith break' ], out );
	assert.equal( w.lines, 2 );
	const text = fs.readFileSync( path.join( out, 'CREDITS.txt' ), 'utf8' );
	assert.equal( text.match( /Motion: CMU/g ).length, 1 ); assert.match( text, /- Line with break/ );
	assert.equal( a.writeCredits( [], out ).lines, 0 );

} );

await ok( 'MetaHumans: only what metahumans.json lists, from inside its own folders; mocap clips count as fitting; raw Unreal exports stay unmatched', async () => {

	const people = { format: 'threejs-panel-metahumans', outfits_dir: '../web/outfits', people: {
		Testa: { file: 'Testa.glb', sex: 'woman', garments: [ { id: 'Jeans', slot: 'bottom', label: 'jeans', file: 'Testa_Jeans.glb' }, { id: 'Gone', slot: 'top', label: 'gone', file: 'missing.glb' }, { id: 'Out', slot: 'top', label: 'out', file: '../../../secret.glb' } ] },
		Escape: { file: '../web/Bare.glb', sex: 'man', garments: [] } } };
	put( 'mh/panel/metahumans.json', JSON.stringify( people ) ); put( 'mh/panel/Testa.glb', mixamoBody ); put( 'mh/web/Bare.glb', mixamoBody ); put( 'mh/web/outfits/Testa_Jeans.glb', mixamoBody ); put( 'secret.glb', mixamoBody );
	const a = make( { THREEJS_PANEL_ASSETS: [ mine, path.join( tmp, 'mh' ) ].join( path.delimiter ) } );
	assert.equal( a.status().metahumans, 1 ); // Escape points outside its folder
	const found = await a.search( 'model', 'woman metahuman' ); assert.equal( found.results[ 0 ].id, 'metahuman:Testa' ); assert.equal( found.results[ 0 ].sex, 'woman' ); noPaths( found );
	assert.equal( ( await a.search( 'model', 'bare' ) ).results.length, 0, 'the folders beside it are not offered' );
	assert.ok( ! ( await a.search( 'model', 'metahuman', { people: false } ) ).results.some( ( x ) => x.id.startsWith( 'metahuman:' ) ), 'not offered in model tests' );
	const r = await a.resolve( 'metahuman:Testa' ); assert.deepEqual( r.garments, [ { id: 'Jeans', slot: 'bottom', label: 'jeans' } ] ); assert.match( r.credit, /Epic/ ); noPaths( r );
	assert.equal( ( await a.resolve( 'metahuman:Testa/Jeans' ) ).ok, true ); assert.equal( ( await a.resolve( 'metahuman:Testa/Out' ) ).ok, false );
	const walk = await a.search( 'motion', 'walk', { family: 'metahuman' } ); assert.ok( walk.results.some( ( x ) => x.id.startsWith( 'cmu:' ) && x.fits && ! x.skeleton ) ); assert.ok( ! walk.results.some( ( x ) => x.skeleton === 'mixamo' ) );
	put( 'mh/panel/voices/hello.wav', 'RIFF' ); put( 'mh/panel/voices/hello.face.json', JSON.stringify( { fps: 30, curves: { jawOpen: [ 0, 1 ] } } ) ); put( 'mh/panel/voices/silent.face.json', '{}' );
	const b = make( { THREEJS_PANEL_ASSETS: path.join( tmp, 'mh' ) } ); assert.deepEqual( b.status().voices, [ 'hello' ] ); // a face without its sound is not a line
	assert.deepEqual( ( await b.search( 'sound', 'hello' ) ).spoken_lines, [ 'hello' ] ); assert.deepEqual( ( await b.search( 'sound', 'voice speech' ) ).spoken_lines, [ 'hello' ] ); assert.equal( ( await b.search( 'sound', 'door' ) ).spoken_lines, undefined ); assert.equal( ( await b.search( 'sound', 'hello', { people: false } ) ).spoken_lines, undefined );
	const line = await b.resolve( 'voice:hello' ); assert.deepEqual( line.face.curves.jawOpen, [ 0, 1 ] ); assert.ok( line.url ); noPaths( line );
	assert.equal( make().status().metahumans, 0 );
	assert.equal( familyOf( [ 'pelvis', 'spine_01', 'spine_05', 'thigh_l', 'FACIAL_L_Eye' ] ), 'other' );

} );

// ---- models sorted by look
const chair = glb( { nodes: [ { name: 'Chair' } ], meshes: [ { primitives: [] } ] } );
const lib = path.join( tmp, 'packs' ), at = ( rel, metres, more = {} ) => ( put( 'packs/' + rel, chair ), { file: rel, metres, licence: 'CC0', credit: '', triangles: 100, original: 'D:/Somebody/somebody/secret/' + rel, ...more } );
const homeItems = [ at( 'real_home/furniture/chair_1.glb', [ 0.5, 1, 0.5 ] ), at( 'real_home/furniture/sofa_2.glb', [ 2, 0.8, 0.9 ], { licence: 'CC BY 4.0', credit: '"Sofa" by Ann (CC BY 4.0)', triangles: 90000 } ), at( 'real_home/plants/fern_1.glb', [ 0.4, 0.6, 0.4 ] ) ];
for ( let k = 0; k < 130; k ++ ) homeItems.push( at( `real_home/decor/aa_thing_${ k }x.glb`, [ 0.1, 0.1, 0.1 ] ) ); // more files than one listing reads
const peopleItems = [ at( 'real_people/people/nurse_female_1.glb', [ 1.7, 1.75, 0.3 ] ), at( 'real_people/people/female_adult_2.glb', [ 1.7, 1.75, 0.3 ] ) ], blockItems = [ at( 'lowpoly_town/furniture/chair_1.glb', [ 0.6, 0.9, 0.6 ] ), at( 'lowpoly_town/cars/taxi.glb', [ 1.8, 1.5, 4 ] ) ];
for ( const [ n, items ] of [ [ 'real_home', homeItems ], [ 'real_people', peopleItems ], [ 'lowpoly_town', blockItems ] ] ) put( `packs/${ n }/INDEX.json`, JSON.stringify( { items } ) );
put( 'packs/_pictures/looks.jpg', 'jpg' ); put( 'packs/real_home/_pictures/_overview.jpg', 'jpg' );
for ( const f of [ 'furniture_1', 'furniture_2', 'furniture_3', 'furniture_old' ] ) put( `packs/real_home/_pictures/${ f }.jpg`, 'jpg' );
put( 'outside.jpg', 'jpg' );
put( 'packs/styles.json', JSON.stringify( { picture: '_pictures/looks.jpg', extras: [ { src: 'D:/Somebody/somebody/x' } ], styles: [
	{ style: 'real_home', look: 'realistic', about: 'Homes', people: 'real_people or MetaHumans', picture: 'real_home/_pictures/_overview.jpg' }, { style: 'real_people', look: 'realistic', about: 'People', people: '' },
	{ style: 'lowpoly_town', look: 'low-poly', about: 'A town', people: 'none', picture: '../outside.jpg' }, { style: '../my stuff', look: 'x' }, { style: 'not_there', look: 'x' } ] } ) );
const packs = ( env = {} ) => make( { THREEJS_PANEL_ASSETS: [ lib, mine ].join( path.delimiter ), ...env } ), HOME = { looks: [ 'real_home' ] };

await ok( 'looks: read from styles.json, only real folders inside the library, no path and no source file is told', () => {

	const a = packs(), r = a.looks();
	assert.deepEqual( r.looks.map( ( l ) => [ l.name, l.models ] ), [ [ 'real_home', 133 ], [ 'real_people', 2 ], [ 'lowpoly_town', 2 ] ] );
	assert.equal( r.looks[ 0 ].people, 'real_people', 'MetaHumans are named only when there are any' );
	assert.equal( r.pictures.length, 1 ); assert.ok( a.fileFor( r.pictures[ 0 ].split( '/' ).pop() ).endsWith( 'looks.jpg' ) );
	assert.deepEqual( a.looks( { show: 'lowpoly_town' } ).pictures, [], 'a picture outside the library is not served' );
	assert.equal( a.status().looks, 3 ); assert.equal( a.status().look_models, 137 );
	const g = a.looks( { show: 'Real Home/Furniture' } );
	assert.deepEqual( g.models, [ 'chair_1 (0.5 x 1 x 0.5)', 'sofa_2 (2 x 0.8 x 0.9)' ] ); assert.equal( g.pictures.length, 2, 'at most two sheets, and only this group\'s' );
	assert.match( a.looks( { show: 'real_house' } ).error, /real_home, real_people, lowpoly_town/ ); assert.match( a.looks( { show: 'real_home/cars' } ).error, /furniture/ );
	for ( const x of [ r, g, a.looks( { show: 'real_home' } ) ] ) { noPaths( x ); assert.ok( ! /somebody/.test( JSON.stringify( x ) ) ); }

} );

await ok( 'looks: a model search stays inside the chosen looks, says what others have, and asks nobody online', async () => {

	const a = packs(); calls.length = 0;
	const r = await a.search( 'model', 'chair', HOME );
	assert.deepEqual( r.results.map( ( x ) => x.id ), [ 'real_home/chair_1' ] ); assert.deepEqual( r.results[ 0 ].size_m, [ 0.5, 1, 0.5 ] ); assert.deepEqual( r.in_other_looks, { lowpoly_town: 1 } );
	assert.equal( ( await a.search( 'model', 'couch', HOME ) ).results[ 0 ].id, 'real_home/sofa_2', 'the same thing under another name' );
	assert.equal( ( await a.search( 'model', 'sofa', HOME ) ).results[ 0 ].heavy, true );
	const none = await a.search( 'model', 'woman', HOME ); assert.equal( none.results.length, 0 ); assert.deepEqual( none.in_other_looks, { real_people: 2 } ); assert.deepEqual( none.groups.real_home.sort(), [ 'decor', 'furniture', 'plants' ] );
	assert.ok( ( await a.search( 'model', 'yellow taxi chair', HOME ) ).results.every( ( x ) => x.look === 'real_home' ), 'the word-by-word search leaves the look' );
	assert.equal( ( await a.search( 'model', 'hero', HOME ) ).results[ 0 ].id, 'models:Hero.glb', 'the panel\'s own models folder is always searched' );
	for ( const q of [ 'person walking', 'woman', 'casual woman', 'pedestrian' ] ) assert.equal( ( await a.search( 'model', q, { looks: [ 'real_people' ] } ) ).results[ 0 ]?.id, 'real_people/female_adult_2', q + ': somebody in everyday clothes first' );
	assert.equal( ( await a.search( 'model', 'nurse', { looks: [ 'real_people' ] } ) ).results[ 0 ].id, 'real_people/nurse_female_1' );
	assert.equal( calls.length, 0 );
	assert.deepEqual( ( await a.search( 'model', 'chair' ) ).results.filter( ( x ) => x.look ).map( ( x ) => x.id ).sort(), [ 'lowpoly_town/chair_1', 'real_home/chair_1' ], 'no look chosen: everything' );
	assert.ok( ( await a.search( 'model', 'stool' ) ).results.some( ( x ) => x.id === 'polyhaven:wooden_stool_01' ) );
	assert.equal( ( await a.search( 'hdri', '', HOME ) ).results[ 0 ].name, 'noon', 'skies are not held to the look' );
	assert.ok( ( await a.search( 'motion', 'walk', HOME ) ).results.length > 1, 'nor are movements' ); noPaths( r );

} );

await ok( 'looks: a name read off a picture sheet finds its model, however many files there are, with its licence and credit', async () => {

	const a = packs(), id = async ( x, o = HOME ) => ( await a.resolve( x, o ) ).id;
	assert.equal( await id( 'real_home/sofa_2' ), 'real_home/sofa_2' ); assert.equal( await id( 'real_home/furniture/Sofa 2.glb' ), 'real_home/sofa_2' ); assert.equal( await id( 'fern 1' ), 'real_home/fern_1' );
	assert.equal( await id( 'fern' ), 'real_home/fern_1', 'a label read without its number' ); assert.equal( await id( 'chair 1', { looks: [ 'lowpoly_town' ] } ), 'lowpoly_town/chair_1', 'the chosen look first' );
	assert.equal( await id( 'real_people/nurse_female_1' ), 'real_people/nurse_female_1', 'a model of another look can still be named' ); assert.equal( ( await a.resolve( 'real_home/taxi', HOME ) ).ok, false );
	const r = await a.resolve( 'real_home/sofa_2' ); assert.match( r.credit, /by Ann/ ); assert.equal( r.licence, 'CC BY 4.0' ); assert.equal( r.look, 'real_home' ); assert.equal( r.kind, 'model' ); noPaths( r );
	assert.equal( ( await a.resolve( 'folder1:real_home/plants/fern_1.glb' ) ).ok, true, 'ids of earlier chats still work' );

} );

await ok( 'looks: a folder without a styles.json, or with a broken one, works as before', async () => {

	assert.equal( make().status().looks, 0 ); assert.match( make().looks().error, /search_assets/ );
	put( 'broken/styles.json', '{ "styles": 5' ); put( 'broken/thing/chair_9.glb', chair );
	const b = make( { THREEJS_PANEL_ASSETS: path.join( tmp, 'broken' ) } ); assert.equal( b.status().looks, 0 );
	assert.equal( ( await b.search( 'model', 'chair', HOME ) ).results[ 0 ].id, 'folder1:thing/chair_9.glb' );

} );

fs.rmSync( tmp, { recursive: true, force: true } );
console.log( `assets: ${ n } checks passed` );
