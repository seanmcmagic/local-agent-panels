// The drivers of a real place (js/traffic-sim.js) on a small made-up town: node --test tests/traffic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeNetwork, makeTraffic, lanesOf, drivesLeft, lightOf } from '../js/traffic-sim.js';

const W = { primary: 15, secondary: 13, tertiary: 11, minor: 8 }, width = ( k ) => W[ k ];
// four streets by four, 90 m apart; one avenue is one-way north, one is cut in two like at the border of a map tile
const X = [ - 135, - 45, 45, 135 ], row = ( z ) => [ - 200, ...X, 200 ].map( ( x ) => [ x, z ] ), col = ( x ) => [ - 200, ...X, 200 ].map( ( z ) => [ x, z ] );
const TOWN = [ { k: 'primary', p: row( - 135 ) }, { k: 'secondary', p: row( - 45 ).slice( 0, 3 ) }, { k: 'secondary', p: row( - 45 ).slice( 2 ) }, { k: 'tertiary', p: row( 45 ) }, { k: 'minor', p: row( 135 ) },
	{ k: 'primary', o: true, p: col( - 135 ).reverse() }, { k: 'secondary', p: col( - 45 ) }, { k: 'secondary', o: true, p: col( 45 ) }, { k: 'minor', p: col( 135 ) }, { k: 'motorway', p: [ [ - 200, 0 ], [ 200, 0 ] ] }, { k: 'primary', b: true, p: [ [ - 200, 10 ], [ 200, 10 ] ] } ];
const touch = ( a, b ) => { const A = [ Math.sin( a.a ), Math.cos( a.a ) ], B = [ Math.sin( b.a ), Math.cos( b.a ) ], dx = b.x - a.x, dz = b.z - a.z; return [ A, [ A[ 1 ], - A[ 0 ] ], B, [ B[ 1 ], - B[ 0 ] ] ].every( ( u ) => { const h = ( c, f ) => Math.abs( f[ 0 ] * u[ 0 ] + f[ 1 ] * u[ 1 ] ) * ( c.len / 2 - 0.15 ) + Math.abs( f[ 1 ] * u[ 0 ] - f[ 0 ] * u[ 1 ] ) * ( c.w / 2 - 0.1 ); return Math.abs( dx * u[ 0 ] + dz * u[ 1 ] ) <= h( a, A ) + h( b, B ); } ); };

for ( const left of [ false, true ] ) test( `ten minutes of traffic, on the ${ left ? 'left' : 'right' }`, () => {

	const net = makeNetwork( structuredClone( TOWN ), { width, left } ); assert.equal( net.junctions.length, 16 ); assert.ok( net.junctions.filter( ( j ) => j.lit ).length >= 9 ); assert.ok( net.lanes.every( ( l ) => l.e.k !== 'motorway' ) );
	for ( const l of net.lanes ) if ( ! l.e.o ) assert.ok( left ? l.o < 0 : l.o > 0, 'a two-way street is driven on the wrong side' );
	const T = makeTraffic( net, { count: 40, kinds: [ { len: 4.6, w: 1.9, share: 8 }, { len: 11, w: 2.5, share: 1 } ] } ), hits = new Set(); let red = 0, way = 0, still = 0; const was = new Map();
	for ( let i = 0; i < 18000; i ++ ) {

		for ( const c of T.cars ) was.set( c, c.on ); T.step( 1 / 30 );
		for ( const c of T.cars ) { if ( c.off ) continue; way += c.v / 30; still = Math.max( still, c.stuck ); const p = was.get( c ); if ( p && ! p.link && c.on.link && c.on.j.lit && lightOf( c.on.j, p.arm ) === 'red' ) red ++; }
		if ( i % 6 === 0 ) T.cars.forEach( ( a, m ) => { if ( ! a.off ) for ( const b of T.cars.slice( m + 1 ) ) if ( ! b.off && Math.hypot( a.x - b.x, a.z - b.z ) < 12 && touch( a, b ) ) hits.add( a.id + ' ' + b.id ); } );

	}
	assert.equal( hits.size, 0, 'cars drove into each other: ' + [ ...hits ] ); assert.ok( red <= 2, red + ' red lights ignored' ); assert.ok( way / 40 > 1500, `each car drove only ${ way / 40 | 0 } m in ten minutes` ); assert.ok( still < 80, 'a jam that lasts: ' + still );

} );

test( 'a car stops for somebody on the road and goes on afterwards', () => {

	const net = makeNetwork( [ { k: 'secondary', o: true, p: [ [ - 150, 0 ], [ 150, 0 ] ] } ], { width } ), T = makeTraffic( net, { count: 1 } ), c = T.cars[ 0 ]; for ( let i = 0; i < 4000 && ( c.off || c.x > - 60 ); i ++ ) T.step( 1 / 30 );
	const who = { x: c.x + 45, z: c.z, r: 0.3 }; for ( let i = 0; i < 450; i ++ ) { T.step( 1 / 30, { things: [ who ] } ); assert.ok( c.x + c.len / 2 < who.x - 0.3, 'the car hits a person' ); } assert.ok( c.v < 0.1 && who.x - c.x < 9, 'it stops too far away or not at all' );
	const x = c.x; for ( let i = 0; i < 120; i ++ ) T.step( 1 / 30 ); assert.ok( c.x > x + 10, 'it does not drive on' );

} );

test( 'lanes, parked cars and painted lines leave each other room', () => {

	for ( const k of Object.keys( W ) ) for ( const o of [ true, false ] ) { const p = lanesOf( { k, o }, W[ k ] ); for ( const l of p.lanes ) { assert.ok( l.o + 1.05 <= W[ k ] / 2 - ( p.park.r ? 2.1 : 0 ) && l.o - 1.05 >= - W[ k ] / 2 + ( p.park.l ? 2.1 : 0 ), `${ k } ${ o }: a lane runs through the parked cars` ); for ( const s of p.lines ) assert.ok( Math.abs( s.o - l.o ) > 1.2, `${ k }: a line in the middle of a lane` ); } }
	assert.ok( drivesLeft( 51.51, - 0.13 ) && drivesLeft( 35.66, 139.7 ) && drivesLeft( - 33.9, 151.2 ) && ! drivesLeft( 34.05, - 118.25 ) && ! drivesLeft( 48.86, 2.35 ) && ! drivesLeft( 40.76, - 73.98 ) && ! drivesLeft( 52.09, 5.12 ) );

} );
