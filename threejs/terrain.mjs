// The land around a real place, for hills on the horizon: heights from the open Terrain Tiles on AWS (Mapzen/Tilezen "terrarium" pictures),
// turned into a small round grid. Kept on disk like the map tiles.
import zlib from 'node:zlib';

export const TERRAIN_CREDIT = 'Hills: Mapzen Terrain Tiles. ArcticDEM (DigitalGlobe, Inc., funded under National Science Foundation awards 1043681, 1559691, 1542736); Australia © Commonwealth of Australia (Geoscience Australia) 2017; Austria © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich; Canada: Open Government Licence – Canada; Europe: Copernicus data and information funded by the European Union – EU-DEM layers; Global ETOPO1: U.S. National Oceanic and Atmospheric Administration; Mexico: INEGI, Continental relief, 2016; New Zealand: Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved); Norway © Kartverket; United Kingdom © Environment Agency copyright and/or database right 2015, all rights reserved; United States 3DEP, GMTED2010 and SRTM courtesy of the U.S. Geological Survey.';
const Z = 11, N = 2 ** Z, REACH = 12500, RINGS = 64, TURNS = 240;
export const tileUrl = ( x, y ) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ Z }/${ x }/${ y }.png`;

/** An 8-bit RGB(A) PNG without interlace -> { w, h, n (bytes a pixel), px }. */
export function readPng( buf ) {

	if ( buf.readUInt32BE( 0 ) !== 0x89504e47 ) throw new Error( 'not a PNG' );
	let at = 8, w = 0, h = 0, n = 0; const data = [];
	while ( at + 8 <= buf.length ) { const len = buf.readUInt32BE( at ), kind = buf.toString( 'latin1', at + 4, at + 8 ), d = buf.subarray( at + 8, at + 8 + len ); at += 12 + len; if ( kind === 'IHDR' ) { w = d.readUInt32BE( 0 ); h = d.readUInt32BE( 4 ); n = { 2: 3, 6: 4 }[ d[ 9 ] ]; if ( d[ 8 ] !== 8 || ! n || d[ 12 ] || w > 1024 || h > 1024 ) throw new Error( 'a kind of PNG that is not read here' ); } else if ( kind === 'IDAT' ) data.push( d ); else if ( kind === 'IEND' ) break; }
	const raw = zlib.inflateSync( Buffer.concat( data ), { maxOutputLength: ( w * n + 1 ) * h } ), row = w * n, px = new Uint8Array( row * h );
	for ( let y = 0; y < h; y ++ ) { const f = raw[ y * ( row + 1 ) ]; for ( let x = 0; x < row; x ++ ) { const a = x >= n ? px[ y * row + x - n ] : 0, b = y ? px[ ( y - 1 ) * row + x ] : 0, c = x >= n && y ? px[ ( y - 1 ) * row + x - n ] : 0; let p = 0; if ( f === 1 ) p = a; else if ( f === 2 ) p = b; else if ( f === 3 ) p = ( a + b ) >> 1; else if ( f === 4 ) { const q = a + b - c, A = Math.abs( q - a ), B = Math.abs( q - b ), C = Math.abs( q - c ); p = A <= B && A <= C ? a : B <= C ? b : c; } px[ y * row + x ] = raw[ y * ( row + 1 ) + 1 + x ] + p; } }
	return { w, h, n, px };

}

/** { from, to, rings, turns, base, h: [ metres above the middle, ring by ring from the inside, starting at +x and turning to +z ], sea: true when some of it is sea } or null when the land is flat. tile( x, y ) -> the PNG's bytes. */
export async function hillsAround( { lat, lon, radius }, tile ) {

	const m = 40075016.686 * Math.cos( lat * Math.PI / 180 ) / N, fx = ( lon + 180 ) / 360 * N, fy = ( 1 - Math.asinh( Math.tan( lat * Math.PI / 180 ) ) / Math.PI ) / 2 * N, k = REACH / m, jobs = [], got = new Map();
	for ( let y = Math.floor( fy - k ); y <= fy + k; y ++ ) for ( let x = Math.floor( fx - k ); x <= fx + k; x ++ ) if ( y >= 0 && y < N ) jobs.push( [ x, y ] ); if ( jobs.length > 16 ) return null;
	await Promise.all( Array.from( { length: 4 }, async () => { for ( let j; ( j = jobs.shift() ); ) got.set( j.join(), readPng( await tile( ( j[ 0 ] + N ) % N, j[ 1 ] ) ) ); } ) );
	const one = ( X, Y ) => { const x = Math.floor( X / 256 ), y = Math.floor( Y / 256 ), t = got.get( `${ x },${ y }` ); if ( ! t ) return 0; const i = ( ( Y - y * 256 ) * t.w + X - x * 256 ) * t.n; return t.px[ i ] * 256 + t.px[ i + 1 ] + t.px[ i + 2 ] / 256 - 32768; };
	const high = ( x, z ) => { const X = ( fx + x / m ) * 256 - 0.5, Y = ( fy + z / m ) * 256 - 0.5, i = Math.floor( X ), j = Math.floor( Y ), u = X - i, v = Y - j; return ( one( i, j ) * ( 1 - u ) + one( i + 1, j ) * u ) * ( 1 - v ) + ( one( i, j + 1 ) * ( 1 - u ) + one( i + 1, j + 1 ) * u ) * v; };
	let base = 0; for ( let i = - 2; i <= 2; i ++ ) for ( let j = - 2; j <= 2; j ++ ) base += high( i * radius / 4, j * radius / 4 ) / 25;
	const from = radius * 1.43, step = ( REACH / from ) ** ( 1 / ( RINGS - 1 ) ), h = []; let top = 0, sea = false;
	for ( let r = 0; r < RINGS; r ++ ) for ( let t = 0; t < TURNS; t ++ ) { const d = from * step ** r, a = t / TURNS * Math.PI * 2, e = high( Math.cos( a ) * d, Math.sin( a ) * d ); if ( e < 0.6 ) sea = true; top = Math.max( top, e - base ); h.push( e < 0.6 ? - 9999 : Math.round( e - base ) + 0 ); } // -9999: sea
	return top > 25 || sea ? { from: Math.round( from ), to: REACH, rings: RINGS, turns: TURNS, base: Math.round( base ), h } : null;

}
