// node tests/places.test.mjs — real places: reading a map link, cutting at tile borders, and the rules of the map server. No network.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { readPlace, clipRing, clipLine, layPlace, gridFor, createPlaces, PLACE_CREDIT } from '../places.mjs'; import { hillsAround, readPng } from '../terrain.mjs'; import zlib from 'node:zlib';
let n = 0; const ok = async ( name, f ) => { try { await f(); n ++; } catch ( e ) { console.error( 'FAIL ' + name ); throw e; } };
const vi = ( v ) => { const o = []; do { let b = v % 128; v = Math.floor( v / 128 ); if ( v ) b |= 128; o.push( b ); } while ( v ); return o; }, len = ( t, b ) => [ ...vi( t * 8 + 2 ), ...vi( b.length ), ...b ], str = ( s ) => [ ...Buffer.from( s ) ], zz = ( n ) => ( n < 0 ? - n * 2 - 1 : n * 2 );
const ringBytes = ( r ) => { const o = []; let x = 0, y = 0; r.forEach( ( p, i ) => { if ( i === 0 ) o.push( ...vi( 9 ) ); if ( i === 1 ) o.push( ...vi( ( r.length - 1 ) * 8 + 2 ) ); o.push( ...vi( zz( p[ 0 ] - x ) ), ...vi( zz( p[ 1 ] - y ) ) ); [ x, y ] = p; } ); return [ ...o, 15 ]; };
const house = ( r, h ) => Buffer.from( len( 3, [ ...len( 1, str( 'building' ) ), ...len( 2, [ ...len( 2, [ 0, 0 ] ), ...vi( 24 ), 3, ...len( 4, ringBytes( r ) ) ] ), ...len( 3, str( 'render_height' ) ), ...len( 4, [ ...vi( 40 ), h ] ), ...vi( 40 ), ...vi( 4096 ) ] ) );
await ok( 'places are read from names, numbers and links', () => {

	for ( const t of [ '34.05, -118.25', 'https://www.google.com/maps/@34.05,-118.25,17z', 'https://www.openstreetmap.org/#map=17/34.05/-118.25', 'https://www.openstreetmap.org/?mlat=34.05&mlon=-118.25', 'https://maps.apple.com/?ll=34.05,-118.25' ] ) assert.deepEqual( readPlace( t ), { lat: 34.05, lon: - 118.25 }, t );
	assert.equal( readPlace( 'downtown LA' ).name, 'downtown los angeles' ); assert.equal( readPlace( 'Venice Beach, Los Angeles' ).name, 'venice beach' );
	for ( const t of [ '', 'my street', '95, 10', 'https://maps.app.goo.gl/abc', 'https://example.com/venice beach' ] ) assert.equal( readPlace( t ), null, t );

} );
await ok( 'shapes and lines are cut at the box', () => {

	assert.deepEqual( clipRing( [ [ - 5, 0 ], [ 5, 0 ], [ 5, 5 ], [ - 5, 5 ] ], [ 0, 0, 10, 10 ] ).length, 4 ); assert.deepEqual( clipRing( [ [ 20, 0 ], [ 25, 0 ], [ 25, 5 ] ], [ 0, 0, 10, 10 ] ), [] );
	assert.deepEqual( clipLine( [ [ - 5, 5 ], [ 15, 5 ] ], [ 0, 0, 10, 10 ] ), [ [ [ 0, 5 ], [ 10, 5 ] ] ] ); assert.equal( clipLine( [ [ 5, 5 ], [ 15, 5 ], [ 15, 8 ], [ 5, 8 ] ], [ 0, 0, 10, 10 ] ).length, 2 );

} );
const at = { lat: 34.05, lon: - 118.25, radius: 200 }, g = gridFor( at.lat, at.lon, at.radius );
await ok( 'a building on a tile border is whole, once, and has no wall inside', () => {

	const x = Math.floor( g.fx ), lon = x / 2 ** 14 * 360 - 180, here = { ...at, lon }, y = Math.floor( g.fy ), v = Math.round( ( g.fy - y ) * 4096 ), R = ( a, b ) => [ [ a, v ], [ b, v ], [ b, v + 40 ], [ a, v + 40 ] ];
	const b = ( x, r ) => ( { x, y, layers: { building: [ { type: 3, tags: { render_height: 30 }, parts: [ r ] } ] } } );
	const p = layPlace( [ b( x - 1, R( 4056, 4136 ) ), b( x, R( - 40, 40 ) ) ], here ).buildings; assert.equal( p.length, 2 );
	const w = p.map( ( q ) => { const xs = q.p[ 0 ].map( ( c ) => c[ 0 ] ); return [ Math.min( ...xs ), Math.max( ...xs ) ]; } ); assert.ok( Math.abs( w[ 0 ][ 1 ] - w[ 1 ][ 0 ] ) < 0.03 ); assert.deepEqual( p.map( ( q ) => q.open[ 0 ].length ), [ 1, 1 ] );

} );
await ok( 'shops: once each, only what has a sign on the street', () => {

	const x = Math.floor( g.fx ), y = Math.floor( g.fy ), lon = x / 2 ** 14 * 360 - 180, v = Math.round( ( g.fy - y ) * 4096 ), s = ( name, cls, sub, X, more = {} ) => ( { type: 1, tags: { name, class: cls, subclass: sub, ...more }, parts: [ [ [ X, v ] ] ] } );
	const both = [ [ 'Corner Cafe', 'cafe', 'cafe', 10 ] ], own = [ [ 'Law Office', 'office', 'lawyer', 40 ], [ 'A Mural', 'art_gallery', 'artwork', 60 ], [ 'Books', 'library', 'books', 80 ], [ 'City Library', 'library', 'library', 90 ], [ 'Upstairs Bar', 'bar', 'bar', 100, { level: '4' } ], [ 'Mall Shop', 'shop', 'gift', 110, { indoor: 1 } ], [ 'Ground\u202e  Floor\n', 'bar', 'bar', 120, { level: '0' } ], [ '', 'shop', 'gift', 130 ] ];
	const l = layPlace( [ { x: x - 1, y, layers: { poi: both.map( ( [ n, c, k, X ] ) => s( n, c, k, X + 4096 ) ) } }, { x, y, layers: { poi: [ ...both, ...own ].map( ( a ) => s( ...a ) ) } } ], { ...at, lon } ).shops;
	assert.deepEqual( l.map( ( e ) => e.n ), [ 'Corner Cafe', 'Books', 'Ground Floor' ] );

} );
await ok( 'a promenade is a street, a pavement with a name is not', () => {

	const x = Math.floor( g.fx ), y = Math.floor( g.fy ), lon = x / 2 ** 14 * 360 - 180, v = Math.round( ( g.fy - y ) * 4096 ), w = ( name, cls, sub, z ) => ( { type: 2, tags: { name, class: cls, subclass: sub }, parts: [ [ [ 0, v + z ], [ 80, v + z ] ] ] } );
	const l = layPlace( [ { x, y, layers: { transportation_name: [ w( 'Main Street', 'primary', '', 0 ), w( 'Walk of Fame', 'path', 'footway', 4 ), w( 'Ocean Walk', 'path', 'footway', 60 ) ] } } ], { ...at, lon } ); assert.deepEqual( l.paths.map( ( p ) => [ p.n, !! p.street ] ), [ [ 'Walk of Fame', false ], [ 'Ocean Walk', true ] ] );

} );
await ok( 'the map server: own name, 4 at a time, kept on disk, off when switched off', async () => {

	const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'places-' ) ), seen = []; let now = 0, most = 0, on = true;
	const fx = Math.round( ( g.fx - Math.floor( g.fx ) ) * 4096 ), fy = Math.round( ( g.fy - Math.floor( g.fy ) ) * 4096 );
	const fetchImpl = async ( url, o ) => { seen.push( [ url, o.headers[ 'User-Agent' ] ] ); most = Math.max( most, ++ now ); await new Promise( ( r ) => setTimeout( r, 5 ) ); now --; return new Response( url.endsWith( '/planet' ) ? JSON.stringify( { tiles: [ 'https://tiles.openfreemap.org/planet/v/{z}/{x}/{y}.pbf' ] } ) : house( [ [ fx, fy ], [ fx + 60, fy ], [ fx + 60, fy + 60 ], [ fx, fy + 60 ] ], 50 ) ); };
	const P = createPlaces( { cacheDir: dir, version: '9', fetchImpl, online: () => on } ), a = await P.place( { where: '34.05, -118.25', radius: 200 } );
	assert.equal( a.buildings.length >= 1, true ); assert.equal( a.buildings[ 0 ].h, 50 ); assert.equal( a.credit, PLACE_CREDIT ); assert.match( a.credit, /openstreetmap\.org\/copyright/ );
	await P.place( { lat: 34.05, lon: - 118.25, radius: 9999 } ); assert.ok( most <= 4, 'too many at once: ' + most ); assert.ok( seen.every( ( s ) => s[ 1 ] === 'local-agent-panels-threejs/9' && [ 'tiles.openfreemap.org', 's3.amazonaws.com' ].includes( new URL( s[ 0 ] ).host ) ) );
	const c = seen.length; on = false; await P.place( { where: '34.05, -118.25', radius: 200 } ); assert.equal( seen.length, c );
	await assert.rejects( P.place( { lat: 10, lon: 10 } ), /switched off/ ); await assert.rejects( P.place( { where: 'my street' } ), /lat and lon/ ); fs.rmSync( dir, { recursive: true } );

} );
await ok( 'hills: a height picture is read, the land comes round the right way, the sea is known', async () => {

	const w = 256, tile = ( f ) => { const raw = Buffer.alloc( ( w * 3 + 1 ) * w ); for ( let y = 0; y < w; y ++ ) for ( let x = 0; x < w; x ++ ) { const v = f( x, y ) + 32768, i = y * ( w * 3 + 1 ) + 1 + x * 3; raw[ i ] = v >> 8; raw[ i + 1 ] = v & 255; } const c = ( k, d ) => { const o = Buffer.alloc( 12 + d.length ); o.writeUInt32BE( d.length ); o.write( k, 4, 'latin1' ); d.copy( o, 8 ); return o; }, h = Buffer.alloc( 13 ); h.writeUInt32BE( w ); h.writeUInt32BE( w, 4 ); h[ 8 ] = 8; h[ 9 ] = 2; return Buffer.concat( [ Buffer.from( [ 137, 80, 78, 71, 13, 10, 26, 10 ] ), c( 'IHDR', h ), c( 'IDAT', zlib.deflateSync( raw ) ), c( 'IEND', Buffer.alloc( 0 ) ) ] ); };
	assert.equal( readPng( tile( ( x ) => x ) ).px[ 5 * 3 + 1 ], 5 ); const n = 2 ** 11, fx = ( at.lon + 180 ) / 360 * n, fy = ( 1 - Math.asinh( Math.tan( at.lat * Math.PI / 180 ) ) / Math.PI ) / 2 * n;
	const H = await hillsAround( { ...at, radius: 600 }, async ( tx, ty ) => tile( ( x, y ) => { const X = tx + x / w - fx, Y = ty + y / w - fy; return Y < - 0.25 ? 500 : X < - 0.25 ? 0 : 10; } ) ), end = ( deg ) => H.h[ ( H.rings - 1 ) * H.turns + deg / 360 * H.turns ];
	assert.equal( end( 270 ), 490 ); assert.equal( end( 0 ), 0 ); assert.equal( end( 180 ), - 9999 ); assert.equal( await hillsAround( { ...at, radius: 600 }, async () => tile( () => 10 ) ), null ); // north, east, west; flat land has none

} );
console.log( `places: ${ n } checks passed` );
