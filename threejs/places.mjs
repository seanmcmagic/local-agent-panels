// Real places: streets and buildings of a small area, from OpenStreetMap by way of OpenFreeMap's map tiles.
// Used by server.mjs (/api/place) for the `real_place` tool (js/place.js).
//
// OpenFreeMap allows apps to fetch small areas: at most 4 requests at a time, with the app's own User-Agent. The public
// OpenStreetMap servers (Overpass, Nominatim) ask apps not to lean on them, so they are never called from here:
// a place is a known name, coordinates or a pasted map link, and nothing is searched online.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { hillsAround, tileUrl, TERRAIN_CREDIT } from './terrain.mjs';

export const PLACE_CREDIT = 'Map data: OpenFreeMap © OpenMapTiles, data from OpenStreetMap contributors (ODbL, openstreetmap.org/copyright).';
const PLANET = 'https://tiles.openfreemap.org/planet', Z = 14, N = 2 ** Z, EXT = 4096, MAX_TILES = 9;
export const RADIUS = { min: 80, usual: 1200, max: 1500 }, MOST = 4800; // metres from the middle to the edge; houses that a graphics card takes easily

export const KNOWN = {
	'downtown los angeles': [ 34.047, - 118.257 ], 'pershing square': [ 34.0484, - 118.2533 ], 'venice beach': [ 33.9876, - 118.4725 ],
	'hollywood boulevard': [ 34.1016, - 118.3371 ], 'santa monica': [ 34.0136, - 118.4951 ], 'times square': [ 40.758, - 73.9855 ],
	'shibuya crossing': [ 35.6595, 139.7005 ], 'piccadilly circus': [ 51.5101, - 0.1346 ], 'union square san francisco': [ 37.788, - 122.4075 ],
};

/** { lat, lon, name? } from a known name, "34.05, -118.25" or a pasted Google Maps / OpenStreetMap / Apple Maps link; null when it is none of these. */
export function readPlace( text ) {

	const s = String( text || '' ).trim(), n = '(-?\\d{1,3}(?:\\.\\d+)?)', ok = ( a, b, name ) => ( Math.abs( a ) <= 85 && Math.abs( b ) <= 180 ? { lat: + a, lon: + b, ...( name ? { name } : {} ) } : null );
	for ( const r of [ `!3d${ n }!4d${ n }`, `@${ n },${ n }`, `#map=[\\d.]+/${ n }/${ n }`, `[?&](?:q|ll|query|center|coordinate)=${ n }(?:,|%2C)\\s*${ n }`, `^${ n }\\s*[,;\\s]\\s*${ n }$` ] ) { const m = s.match( new RegExp( r, 'i' ) ); if ( m ) return ok( m[ 1 ], m[ 2 ] ); }
	const a = s.match( new RegExp( `[?&]mlat=${ n }` ) ), b = s.match( new RegExp( `[?&]mlon=${ n }` ) ); if ( a && b ) return ok( a[ 1 ], b[ 1 ] );
	if ( /^https?:/i.test( s ) ) return null;
	const low = s.toLowerCase().replace( /\bla\b|\bl\.a\.(?=\s|$)/g, 'los angeles' ).replace( /[^a-z ]+/g, ' ' ).replace( /\s+/g, ' ' ).trim();
	const hit = low && Object.keys( KNOWN ).find( ( k ) => low === k || low.includes( k ) ); return hit ? ok( ...KNOWN[ hit ], hit ) : null;

}

// ---- vector tiles (protobuf), read without a library
function reader( b ) {

	let p = 0;
	const num = () => { let r = 0, m = 1, x; do { if ( p >= b.length ) throw new Error( 'the map tile is cut off' ); x = b[ p ++ ]; r += ( x & 127 ) * m; m *= 128; } while ( x & 128 ); return r; };
	return { num, more: () => p < b.length, each( f ) { while ( p < b.length ) { const k = num(), t = Math.floor( k / 8 ), w = k & 7; if ( w === 0 ) { f( t, num() ); continue; } const n = w === 2 ? num() : w === 5 ? 4 : w === 1 ? 8 : - 1; if ( n < 0 ) throw new Error( 'not a map tile' ); f( t, b.subarray( p, p + n ) ); p += n; } } };

}
const zig = ( n ) => ( n % 2 ? - ( n + 1 ) / 2 : n / 2 );
export function decodeTile( buf ) {

	const out = {};
	reader( buf ).each( ( t, l ) => {

		if ( t !== 3 ) return;
		const L = { feats: [], keys: [], vals: [], extent: EXT };
		reader( l ).each( ( k, d ) => {

			if ( k === 1 ) L.name = Buffer.from( d ).toString(); else if ( k === 2 ) L.feats.push( d ); else if ( k === 3 ) L.keys.push( Buffer.from( d ).toString() ); else if ( k === 5 ) L.extent = d;
			else if ( k === 4 ) { let v; reader( d ).each( ( i, x ) => { v = i === 1 ? Buffer.from( x ).toString() : i === 2 ? Buffer.from( x ).readFloatLE( 0 ) : i === 3 ? Buffer.from( x ).readDoubleLE( 0 ) : i === 6 ? zig( x ) : i === 7 ? !! x : x; } ); L.vals.push( v ); }

		} );
		out[ L.name ] = L.feats.map( ( f ) => {

			const o = { tags: {}, type: 0, parts: [] };
			reader( f ).each( ( k, d ) => {

				if ( k === 3 ) o.type = d;
				if ( k === 2 ) { const r = reader( d ); while ( r.more() ) { const a = r.num(), b = r.num(); o.tags[ L.keys[ a ] ] = L.vals[ b ]; } }
				if ( k === 4 ) { const r = reader( d ), s = EXT / L.extent; let x = 0, y = 0, c = null; while ( r.more() ) { const h = r.num(), id = h & 7; if ( id === 7 ) continue; for ( let i = h >> 3; i > 0; i -- ) { x += zig( r.num() ); y += zig( r.num() ); if ( id === 1 ) o.parts.push( c = [] ); c.push( [ x * s, y * s ] ); } } }

			} );
			return o;

		} );

	} );
	return out;

}

// ---- cutting to a box, so that nothing is drawn twice where two tiles meet
export function clipRing( ring, [ x0, y0, x1, y1 ] ) {

	let out = ring;
	for ( const [ i, lim, s ] of [ [ 0, x0, 1 ], [ 0, x1, - 1 ], [ 1, y0, 1 ], [ 1, y1, - 1 ] ] ) {

		const inp = out; out = [];
		for ( let j = 0; j < inp.length; j ++ ) { const a = inp[ j ], b = inp[ ( j + 1 ) % inp.length ], da = ( a[ i ] - lim ) * s, db = ( b[ i ] - lim ) * s; if ( da >= 0 ) out.push( a ); if ( ( da > 0 && db < 0 ) || ( da < 0 && db > 0 ) ) { const t = da / ( da - db ), q = [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * t ]; q[ i ] = lim; out.push( q ); } }

	}
	return out.length >= 3 ? out : [];

}
export function clipLine( line, [ x0, y0, x1, y1 ] ) {

	const out = []; let run = null;
	for ( let j = 0; j + 1 < line.length; j ++ ) {

		const a = line[ j ], b = line[ j + 1 ], d = [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ]; let t0 = 0, t1 = 1, keep = true;
		for ( const [ p, q ] of [ [ - d[ 0 ], a[ 0 ] - x0 ], [ d[ 0 ], x1 - a[ 0 ] ], [ - d[ 1 ], a[ 1 ] - y0 ], [ d[ 1 ], y1 - a[ 1 ] ] ] ) { if ( p === 0 ) { if ( q < 0 ) keep = false; } else if ( p < 0 ) t0 = Math.max( t0, q / p ); else t1 = Math.min( t1, q / p ); }
		if ( ! keep || t0 >= t1 ) { run = null; continue; }
		const at = ( t ) => ( t === 0 ? a : t === 1 ? b : [ a[ 0 ] + d[ 0 ] * t, a[ 1 ] + d[ 1 ] * t ] );
		if ( ! run || t0 > 0 ) out.push( run = [ at( t0 ) ] ); run.push( at( t1 ) ); if ( t1 < 1 ) run = null;

	}
	return out;

}
const ROADLIKE = /^(trunk|primary|secondary|tertiary|minor)$/;
// What has a sign over its door on the street. Offices, clinics, bus stops, murals and machines do not; "library/books" is a book shop.
const SELLS = /^(shop|grocery|clothing_store|restaurant|fast_food|cafe|bar|beer|bakery|ice_cream|alcohol_shop|hairdresser|laundry|music|bank|pharmacy|theatre|cinema|museum|lodging)$/;
const sells = ( t ) => ( SELLS.test( t.class ) || ( t.class === 'library' && t.subclass === 'books' ) || ( t.class === 'art_gallery' && /^(gallery|art)$/.test( t.subclass ) ) ) && ! /erotic|stripclub|swinger|brothel|cannabis|food_court|artwork/.test( t.subclass || '' )
	&& ! + t.indoor && ( t.level === undefined || t.level === '' || String( t.level ).split( /[;,]/ ).some( ( l ) => l.trim() === '0' ) ); // upstairs or inside a mall: no sign on the street
const nameOf = ( s ) => String( s || '' ).replace( /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ' ).replace( /\s+/g, ' ' ).trim();
const areaOf = ( r ) => r.reduce( ( s, p, i ) => { const q = r[ ( i + 1 ) % r.length ]; return s + p[ 0 ] * q[ 1 ] - q[ 0 ] * p[ 1 ]; }, 0 ) / 2;
const shapes = ( f ) => { const l = []; for ( const r of f.parts ) if ( areaOf( r ) > 0 ) l.push( [ r ] ); else l.at( - 1 )?.push( r ); return l; }; // an outer ring, then its holes

/** The tiles to fetch for a place, and how to turn tile units into metres (x east, z south, 0,0 = the place). */
export function gridFor( lat, lon, radius ) {

	const mPer = 40075016.686 * Math.cos( lat * Math.PI / 180 ) / N, fx = ( lon + 180 ) / 360 * N, fy = ( 1 - Math.asinh( Math.tan( lat * Math.PI / 180 ) ) / Math.PI ) / 2 * N, k = radius / mPer, tiles = [];
	for ( let y = Math.floor( fy - k ); y <= fy + k; y ++ ) for ( let x = Math.floor( fx - k ); x <= fx + k; x ++ ) if ( y >= 0 && y < N ) tiles.push( [ ( x + N ) % N, y, x ] );
	return { mPer, fx, fy, tiles };

}

/** Decoded tiles -> { buildings: [ { h, y, c?, guess?, p: [ ring ], open: [ [ i ] ] } ], roads, water, green, sand, names }. `open` = edges without a wall: the cut at a tile's border. */
export function layPlace( decoded, { lat, lon, radius } ) {

	const { mPer, fx, fy } = gridFor( lat, lon, radius ), box = [ - radius, - radius, radius, radius ], TILE = [ 0, 0, EXT, EXT ];
	const out = { buildings: [], roads: [], water: [], green: [], sand: [], names: [], named: [], paths: [], shops: [], stations: [] }, streets = new Map(), places = new Set(), stops = [];
	for ( const { x, y, layers: d } of decoded ) {

		const m = ( [ a, c ] ) => [ + ( ( x + a / EXT - fx ) * mPer ).toFixed( 2 ), + ( ( y + c / EXT - fy ) * mPer ).toFixed( 2 ) ];
		const seam = ( a, b ) => [ 0, 1 ].some( ( i ) => a[ i ] === b[ i ] && ( a[ i ] === 0 || a[ i ] === EXT ) );
		for ( const f of d.building || [] ) {

			if ( f.type !== 3 || f.tags.hide_3d ) continue;
			for ( const p of shapes( f ) ) {

				const cut = p.map( ( r ) => clipRing( r, TILE ) ); if ( ! cut[ 0 ].length ) continue;
				const rings = cut.filter( ( r ) => r.length ), P = rings.map( ( r ) => r.map( m ) ); if ( ! P[ 0 ].some( ( q ) => Math.abs( q[ 0 ] ) <= radius && Math.abs( q[ 1 ] ) <= radius ) || Math.abs( areaOf( P[ 0 ] ) ) < 4 ) continue;
				const h = + f.tags.render_height || 0, low = + f.tags.render_min_height || 0;
				out.buildings.push( { h: h > low ? h : low + 5, y: low, ...( h > low ? {} : { guess: true } ), ...( /^#[\da-f]{3,8}$/i.test( f.tags.colour || '' ) ? { c: f.tags.colour } : {} ), p: P, open: rings.map( ( r ) => r.flatMap( ( a, i ) => ( seam( a, r[ ( i + 1 ) % r.length ] ) ? [ i ] : [] ) ) ) } );

			}

		}
		const line = ( f, to ) => { for ( const l of f.parts ) for ( const c of clipLine( l, TILE ) ) for ( const q of clipLine( c.map( m ), box ) ) to( q ); };
		for ( const f of d.transportation || [] ) if ( f.type === 2 && f.tags.brunnel !== 'tunnel' ) line( f, ( p ) => out.roads.push( { k: f.tags.class, ...( f.tags.brunnel === 'bridge' ? { b: true } : {} ), ...( f.tags.oneway ? { o: true } : {} ), p: + f.tags.oneway === - 1 ? [ ...p ].reverse() : p } ) ); // -1: one-way against the direction it is drawn in
		for ( const f of d.transportation_name || [] ) { const n = f.tags[ 'name:latin' ] || f.tags.name; if ( n && f.type === 2 ) line( f, ( p ) => { if ( ROADLIKE.test( f.tags.class ) ) out.named.push( { n, p } ); else if ( /^(pedestrian|footway|cycleway|path)$/.test( f.tags.subclass || '' ) ) out.paths.push( { n, p, k: f.tags.subclass } ); const len = p.reduce( ( s, q, i ) => s + ( i ? Math.hypot( q[ 0 ] - p[ i - 1 ][ 0 ], q[ 1 ] - p[ i - 1 ][ 1 ] ) : 0 ), 0 ); streets.set( n, ( streets.get( n ) || 0 ) + len ); } ); }
		for ( const f of d.poi || [] ) { // a point near a tile's border is in both tiles: only the tile it lies in counts

			const q = f.type === 1 && f.parts[ 0 ]?.[ 0 ], n = nameOf( f.tags.name || f.tags[ 'name:latin' ] ); if ( ! q || q[ 0 ] < 0 || q[ 1 ] < 0 || q[ 0 ] >= EXT || q[ 1 ] >= EXT || ! n || n.length > 44 ) continue;
			if ( f.tags.class === 'railway' ) { const [ x, z ] = m( q ), t = /^(subway|station|halt|train_station)$/.test( f.tags.subclass || '' ) && Math.max( Math.abs( x ), Math.abs( z ) ) < radius - 25; if ( t ) stops.push( { n, x, z, metro: f.tags.subclass === 'subway' } ); continue; }
			if ( ! sells( f.tags ) ) continue;
			const [ X, Z ] = m( q ); if ( Math.abs( X ) <= radius && Math.abs( Z ) <= radius && ! out.shops.some( ( s ) => s.n === n && Math.hypot( s.x - X, s.z - Z ) < 12 ) ) out.shops.push( { n, x: X, z: Z, k: f.tags.class } );

		}
		for ( const f of d.place || [] ) { const n = f.tags[ 'name:latin' ] || f.tags.name; if ( n ) places.add( n ); }
		for ( const [ k, l ] of [ [ 'water', d.water ], [ 'green', [ ...( d.park || [] ), ...( d.landcover || [] ).filter( ( f ) => /grass|wood/.test( f.tags.class ) ) ] ], [ 'sand', ( d.landcover || [] ).filter( ( f ) => f.tags.class === 'sand' ) ] ] )
			for ( const f of l || [] ) if ( f.type === 3 && f.tags.brunnel !== 'tunnel' ) for ( const p of shapes( f ) ) { const c = p.map( ( r ) => clipRing( clipRing( r, TILE ).map( m ), box ) ); if ( c[ 0 ].length ) out[ k ].push( c.filter( ( r ) => r.length ) ); }

	}
	// one stop where the map has several points for it: the underground ones first, then the rest; those nearest the middle
	for ( const s of stops.sort( ( a, b ) => b.metro - a.metro || Math.hypot( a.x, a.z ) - Math.hypot( b.x, b.z ) ) ) if ( out.stations.length < 8 && ! out.stations.some( ( o ) => o.n === s.n || Math.hypot( o.x - s.x, o.z - s.z ) < 170 ) ) out.stations.push( { n: s.n, x: s.x, z: s.z } );
	// a promenade (Ocean Front Walk) is a street of its own; a named pavement beside a road (the Walk of Fame) is not
	const off = ( [ x, z ] ) => Math.min( Infinity, ...out.named.flatMap( ( l ) => l.p.slice( 1 ).map( ( b, i ) => { const a = l.p[ i ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], t = Math.max( 0, Math.min( 1, ( ( x - a[ 0 ] ) * dx + ( z - a[ 1 ] ) * dz ) / ( dx * dx + dz * dz || 1 ) ) ); return Math.hypot( x - a[ 0 ] - dx * t, z - a[ 1 ] - dz * t ); } ) ) );
	for ( const w of out.paths ) { const at = w.p.slice( 1 ).flatMap( ( b, i ) => [ 0.25, 0.75 ].map( ( t ) => [ w.p[ i ][ 0 ] + ( b[ 0 ] - w.p[ i ][ 0 ] ) * t, w.p[ i ][ 1 ] + ( b[ 1 ] - w.p[ i ][ 1 ] ) * t ] ) ); if ( w.k === 'pedestrian' || ( w.k === 'footway' && at.filter( ( q ) => off( q ) > 14 ).length > at.length * 0.6 ) ) w.street = true; }
	out.names = [ ...streets ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 12 ).map( ( e ) => e[ 0 ] ); out.near = [ ...places ].slice( 0, 6 );
	return out;

}

export function createPlaces( { cacheDir, version = '0', fetchImpl = fetch, online = () => ! /^(off|0|false|no)$/i.test( process.env.THREEJS_PANEL_ASSETS_ONLINE || '' ) } ) {

	const UA = `local-agent-panels-threejs/${ version }`;
	async function get( url ) { const r = await fetchImpl( url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout( 30000 ) } ); if ( ! r.ok ) throw new Error( `the map server answered ${ r.status }` ); return Buffer.from( await r.arrayBuffer() ); }
	let source = null;
	async function template() {

		if ( source && Date.now() - source.at < 6 * 3600e3 ) return source.url;
		const u = JSON.parse( ( await get( PLANET ) ).toString() ).tiles?.[ 0 ]; if ( ! /^https:\/\/tiles\.openfreemap\.org\//.test( u || '' ) ) throw new Error( 'the map server gave no tile address' );
		source = { url: u, at: Date.now() }; return u;

	}
	async function tile( x, y ) { // kept on disk for good: a scene built yesterday can be built again offline

		const f = path.join( cacheDir, 'places', `${ Z }-${ x }-${ y }.pbf` ); if ( fs.existsSync( f ) ) return fs.readFileSync( f );
		if ( ! online() ) throw new Error( 'online asset sources are switched off, and this place was not fetched before' );
		let b = await get( ( await template() ).replace( '{z}', Z ).replace( '{x}', x ).replace( '{y}', y ) ); if ( b[ 0 ] === 31 && b[ 1 ] === 139 ) b = zlib.gunzipSync( b );
		decodeTile( b ); fs.mkdirSync( path.dirname( f ), { recursive: true } ); fs.writeFileSync( f, b ); return b;

	}
	async function land( x, y ) {

		const f = path.join( cacheDir, 'places', `land-${ x }-${ y }.png` ); if ( fs.existsSync( f ) ) return fs.readFileSync( f ); if ( ! online() ) throw new Error( 'online asset sources are switched off' );
		const b = await get( tileUrl( x, y ) ); if ( b[ 0 ] !== 0x89 ) throw new Error( 'no heights here' ); fs.mkdirSync( path.dirname( f ), { recursive: true } ); fs.writeFileSync( f, b ); return b;

	}
	/** One area. Throws with a sentence the model can act on. */
	async function place( { where, lat, lon, radius } = {} ) {

		const at = Number.isFinite( lat ) && Number.isFinite( lon ) ? readPlace( `${ lat }, ${ lon }` ) : readPlace( where );
		if ( ! at ) throw new Error( `I do not know where "${ String( where ?? '' ).slice( 0, 80 ) }" is. Pass lat and lon, or a full Google Maps or OpenStreetMap link. Known by name: ${ Object.keys( KNOWN ).join( ', ' ) }.` );
		const R = Math.min( RADIUS.max, Math.max( RADIUS.min, + radius || RADIUS.usual ) ), g = gridFor( at.lat, at.lon, R ); if ( g.tiles.length > MAX_TILES ) throw new Error( 'that area is too big: use a smaller radius' );
		const decoded = [], jobs = [ ...g.tiles ];
		await Promise.all( Array.from( { length: Math.min( 4, jobs.length ) }, async () => { for ( let j; ( j = jobs.shift() ); ) decoded.push( { x: j[ 2 ], y: j[ 1 ], layers: decodeTile( await tile( j[ 0 ], j[ 1 ] ) ) } ); } ) );
		let r = R, map = layPlace( decoded, { ...at, radius: r } ); while ( map.buildings.length > MOST && r > 300 ) { r = Math.round( Math.max( 300, r * Math.max( 0.7, Math.sqrt( MOST / map.buildings.length ) * 0.98 ) ) ); map = layPlace( decoded, { ...at, radius: r } ); } // Tokyo has more houses in a square kilometre than Los Angeles in four
		const hills = r >= 280 ? await hillsAround( { ...at, radius: r }, land ).catch( () => null ) : null; // no hills is no reason to have no city
		return { ok: true, ...at, radius: r, credit: PLACE_CREDIT, ...map, ...( hills ? { hills, hills_credit: TERRAIN_CREDIT } : {} ) };

	}
	return { place, tile };

}
