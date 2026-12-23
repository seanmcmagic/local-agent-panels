// Loose parts (js/placement.js looseParts): a part whose surface nearly reaches its prop is found, named and can be
// closed; props that are fine, contents, and separate things standing together are left alone. No browser, no model.
import assert from 'node:assert/strict';
globalThis.self ??= globalThis;
const THREE = await import( '../vendor/three/three.module.js' );
const { looseParts, looseLine, findPlacement, fixPlacement } = await import( '../js/placement.js' );

const mesh = ( name, geo, x = 0, y = 0, z = 0 ) => { const m = new THREE.Mesh( geo, new THREE.MeshBasicMaterial() ); m.name = name; m.position.set( x, y, z ); return m; };
const group = ( name, ...parts ) => { const g = new THREE.Group(); g.name = name; g.add( ...parts ); g.updateMatrixWorld( true ); return g; };
const body = () => mesh( 'mug_body', new THREE.CylinderGeometry( 0.04, 0.04, 0.1, 48 ), 0, 0.05 );
const handle = ( gap ) => mesh( 'mug_handle', new THREE.BoxGeometry( 0.03, 0.05, 0.012 ), 0.04 + 0.015 + gap, 0.05 );

for ( const gap of [ 0.0012, 0.005, 0.015 ] ) {

	const mug = group( 'mug', body(), handle( gap ) ), l = looseParts( THREE, mug );
	assert.equal( l.length, 1, `gap ${ gap }` ); assert.equal( l[ 0 ].name, 'mug_handle' );
	assert.ok( Math.abs( l[ 0 ].gap - gap ) < 3e-4, `measured ${ l[ 0 ].gap } for ${ gap }` );
	assert.match( looseLine( l[ 0 ], 'mug' ).problem, /"mug_handle" of "mug" is not attached: [\d.]+ mm from "mug_body"/ );
	assert.equal( findPlacement( THREE, { roots: [ mug ] } ).findings.filter( ( f ) => f.kind === 'loose' ).length, 1 );
	assert.equal( findPlacement( THREE, { roots: [ mug ], intended: 'Intended: mug_handle, floats' } ).findings.length, 0, 'an intended gap is left alone' );
	assert.match( fixPlacement( THREE, { roots: [ mug ] } ).fixed.join(), /moved "mug_handle"/ );
	assert.equal( looseParts( THREE, mug ).length, 0, 'the fix closes it' );

}
const fine = ( what, g ) => assert.deepEqual( looseParts( THREE, g ).map( ( f ) => f.name ), [], what );
fine( 'attached handle', group( 'mug', body(), handle( - 0.004 ) ) );
fine( 'parts that only touch', group( 'mug', body(), handle( 0 ) ) );
fine( 'coffee', group( 'mug', body(), handle( - 0.004 ), mesh( 'coffee', new THREE.CylinderGeometry( 0.03, 0.03, 0.002, 24 ), 0, 0.104 ) ) );
fine( 'stones standing together', group( 'stones', ...[ 0, 1, 2 ].map( ( i ) => mesh( 'stone_' + i, new THREE.BoxGeometry( 0.2, 0.2, 0.2 ), i * 0.22, 0.1 ) ) ) );
fine( 'a flame over logs', group( 'campfire', mesh( 'log', new THREE.BoxGeometry( 0.5, 0.1, 0.1 ), 0, 0.05 ), mesh( 'flame', new THREE.ConeGeometry( 0.1, 0.3 ), 0, 0.27 ) ) );
fine( 'a house', group( 'house', mesh( 'walls', new THREE.BoxGeometry( 6, 3, 5 ), 0, 1.5 ), mesh( 'chimney', new THREE.BoxGeometry( 0.5, 1, 0.5 ), 0, 3.52 ) ) );
// One mesh holding two pieces: only taken apart for a make_prop model.
const a = new THREE.BoxGeometry( 0.1, 0.1, 0.1 ).toNonIndexed().attributes.position.array, b = new THREE.BoxGeometry( 0.02, 0.02, 0.02 ).translate( 0, 0.065, 0 ).toNonIndexed().attributes.position.array;
const both = new THREE.BufferGeometry(); both.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( [ ...a, ...b ] ), 3 ) );
fine( 'two pieces in an ordinary mesh', group( 'pot', mesh( 'pot', both ) ) );
const made = group( 'pot', mesh( 'pot', both.clone() ) ); made.userData.source = 'sculta';
const l = looseParts( THREE, made ); assert.equal( l.length, 1 ); assert.equal( l[ 0 ].objects.length, 0 ); assert.match( looseLine( l[ 0 ], 'pot' ).fix, /rebuild it/ );
made.userData.source = 'models/pot.glb'; fine( 'a downloaded model', made );
console.log( 'loose: ok' );
