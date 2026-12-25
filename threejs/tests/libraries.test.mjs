// node tests/libraries.test.mjs: the free model libraries behind the Assets tab (libraries.mjs, assets.mjs).
// No network: every list, picture and model comes from a fake fetch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAssets } from '../assets.mjs';
import { LIBRARIES, readRows } from '../libraries.mjs';

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'libraries-test-' ) );
let n = 0; const ok = async ( name, fn ) => { await fn(); n ++; console.log( '  ok  ' + name ); };
const PICKS = JSON.parse( fs.readFileSync( new URL( '../library-picks.json', import.meta.url ), 'utf8' ) ).picks;

const abo = ( id, name, product_type, size = [ 1, 1, 1 ] ) => ( { id, name, product_type, brand: 'Rivet', file_name: `engine/${ id }/${ id }.glb`, file: `objects/${ id }/${ id }.glb`, size_metres: size, triangles: 9000, pack_bytes: 400000 } );
const sim = ( asset, category ) => ( { asset, category, file_name: `engine/${ asset }/${ asset }.glb`, thumbnail: `thumbs/${ asset }.webp`, glb: `glb/${ asset }.glb`, size_mb: 0.4, triangles: 4000 } );
const man = ( id, title, kind ) => ( { id, title, kind, thumbnail: `thumbs/${ id }.webp`, triangles: 8966, web_bytes: 500000, files: { web: `objects/${ id }/${ id }.glb`, engine: `engine/${ id }/${ id }.glb` } } );
const fab = ( id, title, category, more = {} ) => ( { id, title, category, authors: 'Some Maker', license: 'CC-BY-4.0', source_url: 'https://sketchfab.com/3d-models/' + id, thumbnail: `thumbs/${ id }.webp`, triangles: 20000, web_bytes: 300000, original_extents: [ 1, 2, 1 ], files: { web: `objects/${ id }/${ id }.glb`, engine: `engine/${ id }/${ id }.glb` }, ...more } );
const HOUSE = 'three-storey-house-049b9903';
const LISTS = {
	home: [ abo( 'SOFA1', 'Rivet Modern Sofa, Blue', 'sofa', [ 2.1, 0.8, 0.9 ] ), abo( 'SOFA2', 'Rivet Modern Sofa, Red', 'sofa', [ 2.1, 0.8, 0.9 ] ), abo( 'ART1', 'Rivet House by the Sea Print', 'wall art' ) ],
	simready: [ sim( 'bodyPart_car_view_mirror_a01', 'bodyPart' ), sim( 'powerTool_heatGun_electric_a01', 'powerTool' ) ],
	rocketbox: [ man( 'male-adult-01', 'Male Adult 1', 'adult' ), man( 'female-adult-01', 'Female Adult 1', 'adult' ) ],
	sketchfab: [ fab( HOUSE, 'Three-storey house', 'architecture' ), fab( 'toon-house-1', 'Cartoon house', 'architecture' ), fab( 'cat-1', 'Hero knight', 'characters-creatures' ), fab( 'evil-1', '../../etc', 'architecture', { files: { web: '../../../secret.glb' } } ),
		fab( 'w1', 'Whatever', 'weapons-military' ), fab( 'w2', 'Weapon - Gun', 'nature-plants' ), fab( 'w3', 'T90 main battle', 'cars-vehicles' ), fab( 'w4', 'Old Tank', 'cars-vehicles' ), fab( 'ok1', 'Water Tank', 'architecture' ), fab( 'ok2', 'Gungahlin bus stop', 'architecture' ), fab( 'generic-town-bus-14fe03d7', 'Generic Town Bus', 'cars-vehicles' ) ],
};
const calls = [];
let down = false, enginesFail = false;
const res = ( body, status = 200 ) => new Response( typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify( body ), { status } );
const fakeFetch = async ( url ) => {

	calls.push( url );
	if ( url === 'https://api.polyhaven.com/assets?type=models' ) return res( { film_tree_01: { name: 'Film Tree 01', tags: [ 'tree' ], categories: [ 'nature' ], polycount: 17400000, download_count: 9000 }, small_tree_01: { name: 'Small Tree 01', tags: [ 'tree' ], categories: [ 'nature' ], polycount: 90000, download_count: 10 } } );
	const list = Object.entries( LIBRARIES ).find( ( [ , l ] ) => l.repo && url.includes( l.repo + '/resolve/main/metadata.jsonl' ) );
	if ( list ) return down ? res( 'busy', 503 ) : res( LISTS[ list[ 0 ] ].map( ( r ) => JSON.stringify( r ) ).join( '\n' ) );
	if ( enginesFail && url.includes( '/engine/' ) ) return res( 'too big', 500 );
	if ( /\.(glb|webp)$/.test( url ) ) return res( 'glTF {"meshes":[{}]} bytes of ' + url.split( '/resolve/main/' )[ 1 ] );
	return res( 'not found', 404 );

};
const make = () => { const dir = path.join( tmp, 'p' + Math.random().toString( 36 ).slice( 2, 8 ) ), models = path.join( dir, 'models' ); fs.mkdirSync( models, { recursive: true } ); const a = createAssets( { dataDir: path.join( dir, 'data' ), modelsDir: models, version: '9.9.9', env: {}, fetchImpl: fakeFetch } ); return Object.assign( a, { models } ); };
const names = ( r ) => ( r.results || r.items ).map( ( x ) => x.name );

await ok( 'weapons stay out by drawer and by name, water tanks stay in, and a path outside the library is refused', () => {

	const keys = readRows( 'sketchfab', LISTS.sketchfab.map( ( r ) => JSON.stringify( r ) ).join( '\n' ) + '\nnot json\n' ).map( ( r ) => r.key );
	assert.deepEqual( keys, [ HOUSE, 'toon-house-1', 'cat-1', 'ok1', 'ok2', 'generic-town-bus-14fe03d7' ] );

} );

await ok( 'every hand-picked model has words and a believable height', () => {

	assert.ok( Object.keys( PICKS ).length > 90 );
	for ( const [ id, [ words, h ] ] of Object.entries( PICKS ) ) { assert.match( id, /^[\w.-]+$/ ); assert.ok( words.length > 2 && h > 0.1 && h < 120, id ); }

} );

await ok( 'search: a hand-picked house comes first with its real size; a picture of a house and a car mirror do not', async () => {

	const a = make(), r = await a.search( 'model', 'house' );
	assert.equal( r.results[ 0 ].id, 'sketchfab:' + HOUSE ); assert.equal( r.results[ 0 ].realistic, true ); assert.ok( r.results[ 0 ].size_m || r.results[ 0 ].size, 'its size is told' );
	for ( const q of [ 'town house building facade', 'realistic house', 'house residential building realistic' ] ) assert.equal( ( await a.search( 'model', q ) ).results[ 0 ].id, 'sketchfab:' + HOUSE, q );
	const at = names( r ).findIndex( ( x ) => /Print/.test( x ) ); assert.ok( at === - 1 || at > names( r ).indexOf( 'Cartoon house' ), 'wall art after real houses' );

} );

await ok( 'search: characters of unknown makers are for the user to pick, and a film tree of 17 million triangles is never offered', async () => {

	const a = make();
	assert.ok( ! names( await a.search( 'model', 'knight' ) ).includes( 'Hero knight' ) );
	assert.ok( names( await a.browse( { query: 'knight' } ) ).includes( 'Hero knight' ) );
	const t = names( await a.search( 'model', 'tree' ) ); assert.ok( t.includes( 'Small Tree 01' ) && ! t.includes( 'Film Tree 01' ), t.join() );

} );

await ok( 'tab: all libraries mixed, one library with its groups, pages, and what each may be used for', async () => {

	const a = make(), all = await a.browse( {} );
	assert.equal( all.total, 2 + 3 + 2 + 2 + 6 ); assert.equal( new Set( all.items.slice( 0, 5 ).map( ( x ) => x.lib ) ).size, 5, 'the first five come from five libraries' );
	const uses = Object.fromEntries( all.items.map( ( x ) => [ x.lib, x.use ] ) ); assert.equal( uses.polyhaven, 'Free to use' ); assert.equal( uses.home, 'Credit needed' ); assert.equal( uses.sketchfab, 'Credit, and check' );
	const one = await a.browse( { source: 'home', limit: 2 } ); assert.equal( one.items.length, 2 ); assert.equal( one.total, 3 ); assert.ok( one.groups.some( ( g ) => g.name === 'Seating' && g.count === 2 ) );
	const two = await a.browse( { source: 'home', limit: 2, offset: 2 } ); assert.equal( two.items.length, 1 ); assert.ok( ! one.items.some( ( x ) => x.id === two.items[ 0 ].id ) );
	const g = await a.browse( { source: 'home', group: 'Seating' } ); assert.equal( g.total, 2 );

} );

await ok( 'pictures: only for ids in a list, fetched once', async () => {

	const a = make(); assert.equal( await a.thumb( 'sketchfab:../../x' ), null ); assert.equal( await a.thumb( 'https://evil.example/x.webp' ), null );
	const f = await a.thumb( 'rocketbox:male-adult-01' ), before = calls.length; assert.match( fs.readFileSync( f, 'utf8' ), /thumbs\/male-adult-01\.webp/ );
	await a.thumb( 'rocketbox:male-adult-01' ); assert.equal( calls.length, before );

} );

await ok( 'using one: the maker is credited, the MIT text travels with the people, a picked model says its height', async () => {

	const a = make(), h = await a.resolve( 'sketchfab:' + HOUSE );
	assert.ok( h.ok ); assert.match( h.credit, /"Three-storey house" by Some Maker \(https:\/\/sketchfab\.com\/3d-models\/.+CC BY 4\.0/ ); assert.equal( h.height, PICKS[ HOUSE ][ 1 ] ); assert.ok( ! h.unit );
	const m = await a.resolve( 'rocketbox:male-adult-01' ); assert.match( m.notice, /^MIT License/ ); assert.match( m.credit, /Rocketbox/ );
	assert.equal( ( await a.resolve( 'sketchfab:w2' ) ).ok, false, 'a weapon cannot be fetched by its id either' );
	const u = await a.resolve( 'sketchfab:ok1' ); assert.equal( u.unit, true, 'a model of unknown size says so' );

} );

await ok( 'saving: a plain file, its credit beside it and one list of credits; found again under "saved"', async () => {

	const a = make(), r = await a.save( 'sketchfab:' + HOUSE ); assert.ok( r.ok, r.error );
	const file = path.join( a.models, r.folder, r.file ); assert.match( fs.readFileSync( file, 'utf8' ), /engine\// );
	await a.save( 'rocketbox:male-adult-01' );
	const c = fs.readFileSync( path.join( a.models, 'saved', 'CREDITS.txt' ), 'utf8' ); assert.match( c, /Some Maker/ ); assert.match( c, /MIT License/ );
	const s = await a.browse( { source: 'saved' } ); assert.equal( s.total, 2 ); assert.equal( s.saved, 2 ); assert.ok( s.items.some( ( x ) => x.person && x.moves ), 'a saved person can still move' );
	assert.ok( ( await a.browse( { query: 'three-storey' } ) ).items[ 0 ].saved, 'marked as saved in the list' );
	const back = await a.resolve( s.items.find( ( x ) => /house/i.test( x.name ) ).id ); assert.ok( back.ok ); assert.match( back.credit, /Some Maker/ );
	assert.equal( ( await a.save( 'model:somewhere/else.glb' ) ).ok, false );
	enginesFail = true; try { const small = await a.save( 'home:SOFA1' ); assert.ok( small.ok ); assert.match( fs.readFileSync( path.join( a.models, small.folder, small.file ), 'utf8' ), /objects\// ); } finally { enginesFail = false; }

} );

await ok( 'a library that does not answer is named, the others still show, and the next try works', async () => {

	const a = make(); down = true; let r; try { r = await a.browse( {} ); } finally { down = false; }
	assert.equal( r.total, 2 ); assert.ok( r.notes.some( ( x ) => /NVIDIA/.test( x ) ) );
	assert.equal( ( await a.browse( {} ) ).total, 15 );

} );

fs.rmSync( tmp, { recursive: true, force: true } );
assert.ok( calls.length > 10, 'the fake fetch was used' );
console.log( `libraries: ${ n } checks passed` );
