// The building blocks kit: every block is the right size, stands on its base, has a correct roof, and a village
// built only from blocks and the placement helpers has nothing for the checks to find.
//   node harness/run.mjs --eval "(await import('/tests/kit.page.js')).testKit()"
import { buildTools, runCode, sceneChecks, SIZES } from '/js/tools.js';
import { findScale } from '/js/scale-check.js';
import { buildStandaloneHTML } from '/js/export.js';

export const VILLAGE = `
const k = game.kit;
const sea = new THREE.Mesh( new THREE.BoxGeometry( 200, 1, 200 ), new THREE.MeshStandardMaterial( { color: '#2a6f97' } ) ); sea.name = 'Sea'; sea.position.y = -0.5; scene.add( sea ); game.tagSurface( sea, 'water' );
k.terrace( { name: 'Terrace_1', w: 44, d: 14, h: 1.5, z: -12 } ); k.terrace( { name: 'Terrace_2', w: 44, d: 14, h: 3.5, z: -26 } ); k.terrace( { name: 'Terrace_3', w: 44, d: 14, h: 5.5, z: -40 } );
k.road( { name: 'Road_1', from: [ -20, -8 ], to: [ 20, -8 ], width: 4 } );
const spots = [ [ -14, -14 ], [ 0, -15 ], [ 14, -14 ], [ -10, -27 ], [ 8, -27 ], [ 0, -40 ] ];
spots.forEach( ( at, i ) => k.house( { at, roof: i % 3 === 2 ? 'hip' : 'gable', chimney: i % 2 === 0, rotY: 0 } ) );
k.dock( { name: 'Dock_1', at: [ 0, -5 ], rotY: 0, length: 12 } );
const b1 = k.boat( { name: 'Boat_1' } ), b2 = k.boat( { name: 'Boat_2', color: '#3a6ab0' } );
game.beside( b1, 'Dock_1', { side: 'x+', gap: 0.4, along: 0.2, on: 'water' } ); game.beside( b2, 'Dock_1', { side: 'x-', gap: 0.4, along: 0.25, on: 'water' } );
game.scatter( ( i ) => k.tree( { kind: i % 2 ? 'pine' : 'round', h: 5 + ( i % 3 ) } ), { count: 20, area: [ -21, -46, 21, -6 ], only: 'grass', avoid: [ 'House_*', 'Road_1' ], margin: 1.5, spacing: 3, seed: 5 } );
k.lampPost( { at: [ -6, -10.5 ] } ); k.bench( { at: [ 6, -10.6 ] } ); k.well( { at: [ -3, -30 ] } ); k.fence( { from: [ 12, -20.5 ], to: [ 20, -20.5 ] } );
`;

export async function testKit() {

	const vp = window.__vp, THREE = vp.THREE, fail = ( m, extra ) => { throw new Error( m + ( extra ? ': ' + JSON.stringify( extra ) : '' ) ); };
	const tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) );
	vp.clear(); vp.progress = ''; vp.checkSeen = null;

	// 1. every block alone: on its base at y = 0, named, the right size, nothing for the checks
	const out = [];
	await runCode( vp, `const k = game.kit, names = Object.keys( k.list() ); let x = -40;
		for ( const n of names ) { const o = n === 'terrace' ? k.terrace( { w: 4, d: 4, h: 1, x: x += 8, z: 20 } ) : n === 'road' ? k.road( { from: [ x += 8, 16 ], to: [ x, 24 ] } ) : n === 'fence' ? k.fence( { from: [ x += 8, 18 ], to: [ x, 23 ] } ) : k[ n ]( { at: [ x += 8, 20 ] } );
			const b = new THREE.Box3().setFromObject( o ); print( JSON.stringify( [ n, o.name, +b.min.y.toFixed( 3 ), +( b.max.y - b.min.y ).toFixed( 2 ), o.parent === scene ] ) ); }`, ( l ) => out.push( JSON.parse( l ) ) );
	if ( out.length < 13 ) fail( 'blocks missing', out.map( ( o ) => o[ 0 ] ) );
	for ( const [ n, name, minY, h, inScene ] of out ) {

		if ( ! inScene || ! name ) fail( n + ' not added or not named' );
		const base = n === 'dock' ? - 1.28 : n === 'boat' ? - 0.2 : 0; // piles and hulls reach under the water line
		if ( n === 'pool' ) { if ( minY > - 0.8 || minY < - 1.3 ) fail( 'the pool must go about a metre into the floor', minY ); continue; } // (sunk on purpose: its top is the floor)
		if ( Math.abs( minY - base ) > 0.3 ) fail( n + ' does not stand on its base', minY );

	}
	const alone = findScale( THREE, { roots: vp.contentRoots(), sizes: SIZES } );
	if ( ! alone.ok ) fail( 'a block is off the size sheet', alone.lines );

	// 2. the gable roof: a ridge over the middle, eaves past the walls, resting on the walls
	vp.clear();
	await runCode( vp, `game.kit.house( { name: 'H', w: 6, d: 5, h: 2.8 } );` );
	const roof = vp.scene.getObjectByName( 'H_roof' ), walls = new THREE.Box3().setFromObject( vp.scene.getObjectByName( 'H_walls' ) ), rb = new THREE.Box3().setFromObject( roof );
	const p = roof.geometry.attributes.position, top = []; for ( let i = 0; i < p.count; i ++ ) if ( p.getY( i ) > 0.01 ) top.push( p.getZ( i ) );
	if ( ! top.length || top.some( ( z ) => Math.abs( z ) > 1e-6 ) ) fail( 'the ridge is not over the middle', top );
	if ( rb.min.y - walls.max.y < 0 || rb.min.y - walls.max.y > 0.01 ) fail( 'roof not resting on the walls', rb.min.y - walls.max.y );
	if ( ! ( rb.max.x > walls.max.x + 0.2 && rb.max.z > walls.max.z + 0.2 ) ) fail( 'no overhang' );
	const door = new THREE.Box3().setFromObject( vp.scene.getObjectByName( 'H_door' ) );
	if ( Math.abs( door.max.y - door.min.y - 2 ) > 0.01 || Math.abs( door.min.y ) > 0.01 ) fail( 'door size', [ door.min.y, door.max.y ] );

	// 3. a terraced harbour village from blocks and helpers: nothing for any check to find
	vp.clear();
	await runCode( vp, VILLAGE );
	const c = sceneChecks( vp, { remember: false } );
	if ( c.all.length ) fail( 'the kit village has findings', c.all.map( ( f ) => f.line ) );
	const houses = vp.scene.children.filter( ( o ) => o.userData.kit === 'House' ).map( ( o ) => + new THREE.Box3().setFromObject( o ).min.y.toFixed( 2 ) );
	if ( JSON.stringify( [ ...new Set( houses ) ].sort() ) !== JSON.stringify( [ 1.5, 3.5, 5.5 ] ) ) fail( 'houses are not on their terraces', houses );
	const trees = vp.scene.children.filter( ( o ) => o.userData.kit === 'Tree' ).length;
	if ( trees < 16 ) fail( 'too few trees placed', trees );
	// 3b. framing looks at the village, not at the sea under it (80 m wide here, as in the live run that showed it)
	vp.scene.getObjectByName( 'Sea' ).scale.set( 0.45, 1, 0.45 );
	vp.camera.position.set( 30, 14, 30 ); vp.controls.target.set( 0, 2, -20 ); vp.controls.update(); vp.frame(); vp.finishPops?.();
	const far = vp.camera.position.distanceTo( new THREE.Vector3( 0, 3, -24 ) );
	if ( far > 125 ) fail( 'the framing is sized for the sea, not the village', Math.round( far ) );
	// 4. in exported games too
	const html = await buildStandaloneHTML( vp, { title: 't' } );
	if ( ! html.includes( 'id="helper-kit"' ) ) fail( 'export has no kit' );
	const look = JSON.parse( tools.look.run( { camera_position: [ 34, 16, 22 ], camera_target: [ 0, 3, -22 ], views: false } ).text );
	if ( look.placement || look.scale || look.flicker ) fail( 'look reports findings', look );
	return { ok: true, blocks: out.length, houses_at: houses, trees };

}
