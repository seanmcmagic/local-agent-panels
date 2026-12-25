// The sites asked live (shops.mjs) through createAssets: what is left out, whose licence says what, paging, the user's
// own key and where it may go. No network: node tests/shops.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAssets, handleAssets } from '../assets.mjs';
import { readRows } from '../libraries.mjs';
import { itchFeed, itchRows, sketchfabRow } from '../shops.mjs';

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'shops-' ) ), KEY = 'k3y0123456789abcdef0123456789abcd', uid = ( n ) => n.toString( 16 ).padStart( 32, '0' );
let done = 0; const ok = async ( name, fn ) => { await fn(); done ++; console.log( '  ok  ' + name ); };
const glb = ( () => { const j = Buffer.from( JSON.stringify( { asset: { version: '2.0' }, nodes: [ { name: 'Lamp', mesh: 0 } ], meshes: [ { primitives: [ { attributes: {} } ] } ] } ).padEnd( 160 ) ), h = Buffer.alloc( 20 ); h.write( 'glTF' ); h.writeUInt32LE( 2, 4 ); h.writeUInt32LE( 20 + j.length, 8 ); h.writeUInt32LE( j.length, 12 ); h.write( 'JSON', 16 ); return Buffer.concat( [ h, j ] ); } )();
const model = ( n, name, more = {} ) => ( { uid: uid( n ), name, license: { label: 'CC Attribution' }, tags: [], categories: [], isAgeRestricted: false, isDownloadable: true, faceCount: 5000, animationCount: 0, archives: { glb: { size: 2e6 } }, viewerUrl: 'https://sketchfab.com/3d-models/x-' + uid( n ), user: { displayName: 'Maker ' + n, username: 'm' + n }, thumbnails: { images: [ { url: `https://media.sketchfab.com/models/${ uid( n ) }/a.jpeg`, width: 640 }, { url: 'https://evil.example/x.jpeg', width: 500 } ] }, ...more } );
const lic = ( label ) => ( { license: { label } } ), tag = ( slug ) => ( { tags: [ { slug } ] } );
const FIRST = [ model( 1, 'Street lamp' ), model( 2, 'Lamp of my friend', tag( 'noai' ) ), model( 3, 'Night lamp', { isAgeRestricted: true } ), model( 4, 'Lamp', { categories: [ { slug: 'weapons-military' } ] } ), model( 5, 'Old rifle' ), model( 6, 'Lamp', lic( 'Some new licence' ) ), model( 7, 'Hobby lamp', lic( 'CC Attribution-NonCommercial' ) ), model( 8, 'Fixed lamp', lic( 'CC Attribution-NoDerivs' ) ), model( 9, 'Museum lamp', lic( 'CC0 Public Domain' ) ), model( 10, 'Huge lamp', { archives: { glb: { size: 3e8 } } } ), model( 13, 'Toy', tag( 'assault-rifle' ) ) ];
const FEED = ( items ) => `<?xml version="1.0"?><rss><channel>${ items.map( ( [ name, price, link, about = '' ] ) => `<item><title>x</title><plainTitle>${ name }</plainTitle><imageurl>https://img.itch.zone/a/b.png</imageurl><price>${ price }</price><link>${ link }</link><description><![CDATA[${ about }]]></description></item>` ).join( '' ) }</channel></rss>`;

function world( { keyOk = true, away = [], mature, results = FIRST } = {} ) {

	const seen = [], res = ( v, status = 200 ) => ( { ok: status < 400, status, json: async () => v, arrayBuffer: async () => { const b = Buffer.isBuffer( v ) ? v : Buffer.from( typeof v === 'string' ? v : JSON.stringify( v ) ); return b.buffer.slice( b.byteOffset, b.byteOffset + b.length ); } } );
	const fetchImpl = async ( url, o = {} ) => {

		const u = new URL( url ), auth = o.headers?.Authorization || ''; seen.push( { url: String( url ), auth, redirect: o.redirect } );
		if ( away.includes( u.host ) ) throw new Error( 'no answer' );
		if ( u.host === 'api.sketchfab.com' ) {

			if ( u.pathname === '/v3/me' ) return auth === `Token ${ KEY }` && keyOk ? res( { displayName: 'Sam', username: 'sam' } ) : res( {}, 401 );
			if ( u.pathname.endsWith( '/download' ) ) return auth === `Token ${ KEY }` ? res( { glb: { url: 'https://files.example/temp/lamp.glb?sig=1', size: 2e6 } } ) : res( {}, 401 );
			if ( u.pathname.startsWith( '/v3/models/' ) ) { const m = results.find( ( x ) => u.pathname.endsWith( x.uid ) ); return m ? res( m ) : res( {}, 404 ); }
			return u.searchParams.get( 'cursor' ) ? res( { results: [ model( 1, 'Street lamp' ), model( 11, 'Desk lamp' ) ], cursors: {} } ) : res( { results, cursors: { next: '24' } } );

		}
		if ( u.host === 'files.example' ) return res( glb );
		if ( u.host === 'media.sketchfab.com' ) return res( Buffer.from( 'jpeg' ) );
		if ( u.host === 'itch.io' ) return /tag-nothing/.test( url ) ? res( '', 404 ) : res( FEED( [ [ 'City &amp; Park', '$0.00', 'https://maker.itch.io/city' ], [ 'Gun pack', '$0.00', 'https://maker.itch.io/guns' ], [ 'Harbour', '$4.99', 'https://other.itch.io/harbour' ] ] ) );
		return res( 'nothing', 404 );

	};
	const dir = fs.mkdtempSync( path.join( tmp, 'w' ) ), models = path.join( dir, 'models' ), dataDir = path.join( dir, 'data' ); fs.mkdirSync( models );
	return { seen, dataDir, models, assets: createAssets( { dataDir, modelsDir: models, version: '9', env: { THREEJS_PANEL_ASSETS_ONLINE: 'on' }, fetchImpl, ...( mature ? { mature } : {} ) } ) };

}
const L = 'sketchfab-live:';

await ok( 'Sketchfab: NoAI, adult, weapons and unknown licences are never shown; the others say what is allowed', async () => {

	const w = world(), r = await w.assets.browse( { source: 'sketchfab-live' } ), by = Object.fromEntries( r.items.map( ( x ) => [ x.name, x ] ) );
	assert.deepEqual( r.items.map( ( x ) => x.name ), [ 'Street lamp', 'Hobby lamp', 'Fixed lamp', 'Museum lamp', 'Huge lamp', 'Desk lamp' ] );
	assert.equal( by[ 'Street lamp' ].use, 'Credit, and check' ); assert.equal( by[ 'Hobby lamp' ].use, 'Not in games you sell' ); assert.equal( by[ 'Museum lamp' ].use, 'Free to use' ); assert.ok( by[ 'Fixed lamp' ].link && by[ 'Huge lamp' ].link && ! by[ 'Street lamp' ].link );
	assert.equal( by[ 'Street lamp' ].author, 'Maker 1' ); assert.match( by[ 'Street lamp' ].page, /^https:\/\/sketchfab\.com\// ); assert.equal( r.connected, false ); assert.ok( r.groups.some( ( g ) => g.name === 'Game-ready' ) );
	assert.match( w.seen[ 0 ].url, /staffpicked=true/ );

} );

await ok( 'Sketchfab: a page with much left out goes on to the next, without showing one twice, and says where it ends', async () => {

	const r = await world().assets.browse( { source: 'sketchfab-live' } ); assert.equal( new Set( r.items.map( ( x ) => x.id ) ).size, r.items.length ); assert.equal( r.next, '' );
	assert.equal( ( await world().assets.browse( { source: 'sketchfab-live', cursor: 'x&license=evil' } ) ).items.length > 0, true );

} );

await ok( 'Sketchfab: a model that must not be shown is not to be had by its id either', async () => {

	const w = world(); await w.assets.connect( KEY );
	for ( const n of [ 2, 3, 4, 5, 6, 13 ] ) { const r = await w.assets.resolve( L + uid( n ) ); assert.equal( r.ok, false, 'given: ' + n ); }
	for ( const n of [ 8, 10 ] ) { const r = await w.assets.resolve( L + uid( n ) ); assert.equal( r.ok, false ); assert.match( r.error, /cannot fetch .*sketchfab\.com/ ); assert.equal( ( await w.assets.save( L + uid( n ) ) ).ok, false ); }
	assert.ok( ! w.seen.some( ( s ) => /download/.test( s.url ) ), 'a file was asked for' );

} );

await ok( 'Sketchfab: without an account the answer says what to do; the model is not offered what it cannot get', async () => {

	const w = world(); await assert.rejects( w.assets.resolve( L + uid( 1 ) ), /connects it once/ ); assert.ok( ! w.seen.some( ( s ) => s.auth ) );
	const r = await w.assets.search( 'model', 'lamp' ); assert.ok( ! r.results.some( ( x ) => x.id.startsWith( L ) ) );

} );

await ok( 'Sketchfab: the key goes to api.sketchfab.com only, never along a redirect, and no answer holds it', async () => {

	const w = world(), said = [], a = w.assets, say = async ( p ) => { const v = await p; said.push( JSON.stringify( v ) ); return v; };
	assert.equal( ( await say( a.connect( 'short' ) ) ).ok, false ); assert.equal( ( await say( a.connect( 'x'.repeat( 32 ) ) ) ).ok, false ); assert.equal( a.status().sketchfab, false );
	assert.deepEqual( await say( a.connect( ' ' + KEY + ' ' ) ), { ok: true, connected: true, name: 'Sam' } );
	const r = await say( a.resolve( L + uid( 1 ) ) ); assert.ok( r.ok && r.url && r.unit ); assert.equal( r.credit, `"Street lamp" by Maker 1 (https://sketchfab.com/3d-models/x-${ uid( 1 ) }), from Sketchfab, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: resized.` );
	await say( a.browse( { source: 'all' } ) ); await say( a.browse( { source: 'sketchfab-live' } ) ); await say( a.search( 'model', 'lamp' ) ); await say( a.save( L + uid( 1 ) ) ); said.push( JSON.stringify( a.status() ) ); a.setFolders( [] ); assert.equal( a.status().sketchfab, true );
	assert.ok( ! said.join().includes( KEY ), 'an answer holds the key' ); const sent = w.seen.filter( ( s ) => s.auth ); assert.ok( sent.length >= 3 && sent.every( ( s ) => new URL( s.url ).host === 'api.sketchfab.com' && s.redirect === 'error' ) ); assert.ok( w.seen.some( ( s ) => /files\.example/.test( s.url ) && ! s.auth ) );
	const all = ( d ) => fs.readdirSync( d, { withFileTypes: true } ).flatMap( ( e ) => ( e.isDirectory() ? all( path.join( d, e.name ) ) : [ path.join( d, e.name ) ] ) ), holds = all( path.dirname( w.dataDir ) ).filter( ( f ) => fs.readFileSync( f ).includes( KEY ) );
	assert.deepEqual( holds.map( ( f ) => path.basename( f ) ), [ 'sketchfab.local.json' ] );
	assert.match( fs.readFileSync( path.join( w.models, 'saved', 'CREDITS.txt' ), 'utf8' ), /"Street lamp" by Maker 1/ ); assert.equal( ( await a.browse( { source: 'saved' } ) ).items[ 0 ].name, 'Street lamp' );
	assert.deepEqual( await a.connect( '' ), { ok: true, connected: false } ); assert.equal( fs.existsSync( path.join( w.dataDir, 'sketchfab.local.json' ) ), false );

} );

await ok( 'Sketchfab: a key that stopped working says so', async () => {

	const w = world(); fs.mkdirSync( w.dataDir, { recursive: true } ); fs.writeFileSync( path.join( w.dataDir, 'sketchfab.local.json' ), JSON.stringify( { key: 'oldoldoldoldoldoldold' } ) );
	await assert.rejects( w.assets.resolve( L + uid( 1 ) ), ( e ) => /did not accept your key/.test( e.message ) && ! /oldold/.test( e.message ) );

} );

await ok( 'Sketchfab: with an account the model finds what may go in any game, and only that', async () => {

	const w = world(); await w.assets.connect( KEY ); const ids = ( await w.assets.search( 'model', 'lamp', { limit: 30 } ) ).results.filter( ( x ) => x.id.startsWith( L ) ).map( ( x ) => x.name ).sort();
	assert.deepEqual( ids, [ 'Desk lamp', 'Museum lamp', 'Street lamp' ] );

} );

await ok( 'the front page has a row from each live site; one that is away does not hold up or break the rest', async () => {

	const a = await world().assets.browse( { source: 'all' } ); assert.deepEqual( a.strips.map( ( s ) => s.source ), [ 'sketchfab-live', 'itch' ] );
	const b = await world( { away: [ 'api.sketchfab.com' ] } ).assets.browse( { source: 'all' } ); assert.deepEqual( b.strips.map( ( s ) => s.source ), [ 'itch' ] );
	const c = await world( { away: [ 'api.sketchfab.com' ] } ).assets.browse( { source: 'sketchfab-live' } ); assert.match( c.error, /Sketchfab does not answer/ ); assert.ok( c.sources.length > 5 );

} );

await ok( 'itch.io: names, prices and links are read from the feed; no weapons; nothing is fetched but the feed', async () => {

	const w = world(), r = await w.assets.browse( { source: 'itch', query: 'big city' } ); assert.deepEqual( r.items.map( ( x ) => [ x.name, x.price, x.link, x.use ] ), [ [ 'City & Park', 'Free', true, 'See its page' ], [ 'Harbour', '$4.99', true, 'See its page' ] ] );
	assert.deepEqual( w.seen.map( ( s ) => s.url ), [ 'https://itch.io/game-assets/free/tag-3d/tag-big-city.xml?page=1' ] ); assert.equal( ( await w.assets.resolve( r.items[ 0 ].id ) ).ok, false );
	assert.deepEqual( ( await w.assets.browse( { source: 'itch', query: 'nothing' } ) ).items, [] );
	assert.ok( ! /search|\.\.|\?q/.test( itchFeed( { query: '../search?q=x' } ).replace( 'tag-search-q-x', '' ) ) );
	assert.deepEqual( itchRows( FEED( [ [ 'A', '$0.00', 'javascript:alert(1)' ], [ 'B', '$0.00', 'https://evil.example/x' ], [ 'C', '$0.00', 'https://a.itch.io.evil.example/x' ] ] ) ), [] );

} );

await ok( 'a picture comes only from the site\'s own picture host', () => {

	assert.match( sketchfabRow( FIRST[ 0 ] ).thumb, /^https:\/\/media\.sketchfab\.com\// ); assert.equal( sketchfabRow( model( 1, 'x', { thumbnails: { images: [ { url: 'http://127.0.0.1:9/x.png', width: 500 } ] } } ) ).thumb, null );
	assert.match( sketchfabRow( model( 1, 'x', { viewerUrl: 'https://evil.example' } ) ).page, /^https:\/\/sketchfab\.com\// );

} );

await ok( 'the model can search one site only, when the user names it', async () => {

	const w = world(); let r = await w.assets.search( 'model', 'lamp', { from: 'sketchfab', people: false } );
	assert.ok( ! r.results.some( ( x ) => x.id.startsWith( 'sketchfab-live:' ) ) && /not connected/.test( JSON.stringify( r.notes ) ), 'without an account: ' + JSON.stringify( r ).slice( 0, 300 ) );
	await w.assets.connect( KEY ); r = await w.assets.search( 'model', 'lamp', { from: 'sketchfab', people: false } );
	assert.ok( r.results.length && r.results[ 0 ].id.startsWith( 'sketchfab-live:' ) && r.results.every( ( x ) => /^sketchfab(-live)?:/.test( x.id ) ), JSON.stringify( r.results ).slice( 0, 300 ) );
	r = await w.assets.search( 'model', 'lamp', { from: 'quaternius', people: false } ); assert.ok( r.results.every( ( x ) => x.id.startsWith( 'quaternius:' ) ) );
	assert.match( ( await w.assets.search( 'model', 'lamp', { from: 'fab' } ) ).error, /cannot search/ );

} );

await ok( 'a .jpeg from Sketchfab is served as a picture, so it can go along with a shared model', async () => {

	const w = world(), id = 'sketchfab-live:' + uid( 1 ), file = await w.assets.thumb( id ); assert.match( String( file ), /\.(jpg|png|webp|gif)$/ );

} );

await ok( 'Quaternius and scanned things: their ids survive, weapons do not', () => {

	const q = ( title, kit, f ) => JSON.stringify( { id: 'x/' + title, title, kit, files: { web: `objects/${ f }/${ f }.glb`, engine: `engine/${ f }/${ f }.glb` }, thumbnail: `thumbs/${ f }.webp`, size_units: [ 1, 2, 1 ], clips: [ 'Walk' ], source_url: 'https://quaternius.com/packs/x.html' } );
	const rows = readRows( 'quaternius', [ q( 'Alien', 'Animated Alien Pack', 'alien__Alien' ), q( 'Pistol', 'Sci-Fi Gun Pack', 'guns__Pistol' ), q( 'Sword', 'RPG Pack', 'rpg__Sword' ) ].join( '\n' ) );
	assert.deepEqual( rows.map( ( r ) => [ r.key, r.unit, r.has_clip ] ), [ [ 'alien__Alien', true, true ] ] );
	const s = readRows( 'scans', JSON.stringify( { id: 'Mug_1', name: 'Blue Mug', category: 'kitchen', file: 'objects/Mug_1/Mug_1.glb', file_name: 'engine/Mug_1/Mug_1.glb', thumb: 'thumbs/Mug_1.webp', size_metres: [ 0.1, 0.1, 0.1 ], pack_bytes: 1 } ) ); assert.deepEqual( [ s[ 0 ].name, s[ 0 ].size ], [ 'kitchen: Blue Mug', [ 0.1, 0.1, 0.1 ] ] );

} );

await ok( 'only the panel\'s own page can connect an account', async () => {

	const w = world(), call = async ( headers, local = true ) => { let out; await handleAssets( w.assets, { method: 'POST', headers }, {}, new URL( 'http://127.0.0.1:1/api/assets/connect' ), { send: ( r, status, v ) => { out = { status, v }; }, readBody: async () => JSON.stringify( { key: KEY } ), serveFile() {}, local: () => local } ); return out; };
	assert.equal( ( await call( { host: '127.0.0.1:1', origin: 'https://evil.example' } ) ).status, 403 ); assert.equal( ( await call( { host: '127.0.0.1:1', origin: 'http://127.0.0.1:1' }, false ) ).status, 403 ); assert.equal( w.assets.status().sketchfab, false );
	assert.equal( ( await call( { host: '127.0.0.1:1', origin: 'http://127.0.0.1:1' } ) ).v.connected, true );

} );

const adult = ( n, name, more = {} ) => model( n, name, { isAgeRestricted: true, ...more } ), cat = ( slug ) => ( { categories: [ { slug } ] } );
await ok( '18+ models: only while mature mode is on, and gone everywhere once it is off again', async () => {

	let on = false; const w = world( { mature: () => on, results: [ adult( 21, 'Night lamp' ), model( 22, 'Reading lamp' ) ] } ), names = async () => ( await w.assets.browse( { source: 'sketchfab-live', query: 'lamp' } ) ).items.map( ( x ) => x.name + ( x.restricted ? ' 18+' : '' ) ).sort();
	fs.mkdirSync( w.dataDir, { recursive: true } ); fs.writeFileSync( path.join( w.dataDir, 'sketchfab.local.json' ), JSON.stringify( { key: KEY } ) );
	assert.deepEqual( await names(), [ 'Desk lamp', 'Reading lamp', 'Street lamp' ] ); assert.ok( ! w.seen.some( ( x ) => /restricted=true/.test( x.url ) ) );
	on = true; assert.deepEqual( await names(), [ 'Desk lamp', 'Night lamp 18+', 'Reading lamp', 'Street lamp' ] );
	const id = L + uid( 21 ), found = ( await w.assets.search( 'model', 'lamp', { from: 'sketchfab' } ) ).results; assert.equal( found.find( ( x ) => x.id === id ).age_restricted, true ); assert.equal( found.at( - 1 ).id, id );
	assert.equal( ( await w.assets.resolve( id ) ).age_restricted, true ); const kept = await w.assets.save( id ); assert.equal( kept.ok, true, kept.error ); assert.equal( ( await w.assets.browse( { source: 'saved' } ) ).items.length, 1 );
	on = false; assert.equal( ( await w.assets.resolve( id ) ).ok, false ); assert.equal( await w.assets.thumb( id ), null ); assert.equal( ( await w.assets.save( id ) ).ok, false );
	assert.equal( ( await w.assets.browse( { source: 'saved' } ) ).items.length, 0 ); assert.ok( ! ( await w.assets.search( 'model', 'night lamp', {} ) ).results.some( ( x ) => /night/i.test( x.name ) ) );

} );

await ok( '18+ models: nobody young and no real person, whatever says so; ordinary models are not held to those words', () => {

	const row = ( name, more ) => sketchfabRow( adult( 30, name, more ), Infinity, true );
	assert.equal( row( 'Dancer' )?.restricted, true ); assert.equal( sketchfabRow( adult( 30, 'Dancer' ) ), null );
	for ( const name of [ 'Schoolgirl', 'Teen dancer', 'Dancer, 16 yo', 'Little dancer', 'Loli', 'Celebrity dancer', 'Dancer 3D scan', 'Portrait of a dancer' ] ) assert.equal( row( name ), null, name );
	assert.equal( row( 'Dancer', tag( 'young-woman' ) ), null ); assert.equal( row( 'Dancer', tag( 'photogrammetry' ) ), null ); assert.equal( row( 'Dancer', { description: 'She is a student.' } ), null );
	assert.ok( sketchfabRow( model( 31, 'School desk' ), Infinity, true ) );

} );

await ok( 'what is clearly an object is told apart from what may show a person', async () => {

	const w = world( { results: [ model( 41, 'Sofa', cat( 'furniture-home' ) ), model( 42, 'Anna', cat( 'people' ) ), model( 43, 'Woman on a sofa', cat( 'furniture-home' ) ), model( 44, 'Thing' ) ] } ), r = await w.assets.browse( { source: 'sketchfab-live' } );
	assert.deepEqual( r.items.filter( ( x ) => x.thing ).map( ( x ) => x.name ), [ 'Sofa' ] );
	assert.equal( w.assets.isThing( L + uid( 41 ) ), false ); for ( const n of [ 41, 42, 43, 44 ] ) await w.assets.thumb( L + uid( n ) );
	fs.mkdirSync( w.dataDir, { recursive: true } ); fs.writeFileSync( path.join( w.dataDir, 'sketchfab.local.json' ), JSON.stringify( { key: KEY } ) ); // saved ones: judged by what they were on the site
	for ( const n of [ 41, 42 ] ) { const s = await w.assets.save( L + uid( n ) ); assert.equal( s.ok, true, s.error ); }
	const mine = Object.fromEntries( ( await w.assets.browse( { source: 'saved' } ) ).items.map( ( x ) => [ x.name, x ] ) ); assert.equal( mine.Sofa.thing, true ); assert.equal( mine.Sofa.picture_of, L + uid( 41 ) ); assert.ok( ! mine.Anna.thing );
	assert.equal( ( await w.assets.resolve( mine.Anna.id ) ).web_person, true ); assert.ok( ! ( await w.assets.resolve( mine.Sofa.id ) ).web_person );
	assert.deepEqual( [ 41, 42, 43, 44 ].map( ( n ) => w.assets.isThing( L + uid( n ) ) ), [ true, false, false, false ] );

} );

fs.rmSync( tmp, { recursive: true, force: true } );
console.log( `shops: ${ done } checks passed` );

// A character out of a film, show or game is marked, so that the model's own search leaves it out (assets.mjs); ordinary things are not.
{ const { sketchfabRow } = await import( '../shops.mjs' ), row = ( name, tags = [] ) => sketchfabRow( { uid: 'a'.repeat( 32 ), name, license: { label: 'CC Attribution' }, tags: tags.map( ( slug ) => ( { slug } ) ) } );
	for ( const [ name, tags, known ] of [ [ 'Popee', [], true ], [ 'Dancing hero', [ 'fanart' ], true ], [ 'Elvis dancing', [], true ], [ 'Breakdancer', [ 'dance', 'animated' ], false ], [ 'Fan', [ 'cooling' ], false ], [ 'Street musician', [ 'marvellous' ], false ] ] ) if ( !! row( name, tags )?.known !== known ) { console.error( 'FAIL known character: ' + name ); process.exit( 1 ); } }
