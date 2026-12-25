// Placement check and helpers, on a small terraced village with planted mistakes.
//   node harness/run.mjs --eval "(await import('/tests/placement.page.js')).testPlacement()"
import { buildTools, runCode } from '/js/tools.js';
import { findPlacement } from '/js/placement.js';
import { buildStandaloneHTML } from '/js/export.js';

const FIXTURE = `
const M = ( c ) => new THREE.MeshStandardMaterial( { color: c } );
const box = ( n, w, h, d, x, y, z, c = 0x888888 ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), M( c ) ); m.name = n; m.position.set( x, y, z ); return m; };
const tree = ( n, x, y, z ) => { const g = new THREE.Group(); g.name = n; const t = new THREE.Mesh( new THREE.CylinderGeometry( 0.2, 0.25, 2 ), M( 0x6b4a2b ) ); t.name = n + '_trunk'; t.position.y = 1;
	const c = new THREE.Mesh( new THREE.ConeGeometry( 1, 3, 8 ), M( 0x2f6b34 ) ); c.name = n + '_crown'; c.position.y = 3.4; g.add( t, c ); g.position.set( x, y, z ); scene.add( g ); return g; };
const house = ( n, x, y, z, roofUp = 0 ) => { const g = new THREE.Group(); g.name = n; const w = box( n + '_walls', 6, 3, 5, 0, 1.5, 0, 0xd8c8a8 );
	const r = new THREE.Mesh( new THREE.ConeGeometry( 4.6, 2, 4 ), M( 0x9a3b2e ) ); r.name = n + '_roof'; r.rotation.y = Math.PI / 4; r.position.y = 4.002 + roofUp; g.add( w, r ); g.position.set( x, y, z ); scene.add( g ); return g; };
const water = box( 'Water', 120, 0.2, 120, 0, -0.1, 0, 0x2a6f97 ); scene.add( water );
scene.add( box( 'Terrace_1', 40, 2, 20, 0, 1, -30, 0x6a8f4e ), box( 'Terrace_2', 40, 4, 20, 0, 2, -50, 0x6a8f4e ) );
scene.add( box( 'Road_1', 40, 0.1, 3, 0, 2.05, -22, 0x444444 ) );
scene.add( box( 'Dock_1', 3, 0.3, 12, 0, 0.85, -14, 0x8a6a45 ), box( 'Dock_1_post_a', 0.3, 1.2, 0.3, 0, 0.1, -9, 0x5a452d ), box( 'Dock_1_post_b', 0.3, 1.2, 0.3, 0, 0.1, -19, 0x5a452d ) );
// right
house( 'House_ok', -12, 2, -32 ); tree( 'Tree_ok', 14, 2, -34 ); tree( 'Tree_ok2', -14, 4, -52 );
scene.add( box( 'Boat_ok', 1.4, 0.8, 3.5, 4, 0.2, -12, 0xb04a3a ) );
const cloud = box( 'Cloud_1', 6, 1.5, 4, 0, 25, -30, 0xffffff ); scene.add( cloud );
scene.add( box( 'Lamp_dock', 0.2, 2, 0.2, 0, 2, -10, 0x222222 ) );
scene.add( box( 'Retaining_wall_1', 40, 4.4, 0.6, 0, 2.2, -40.1, 0x999999 ) ); // across the edge of the upper terrace: meant
// wrong
house( 'House_roof', 6, 2, -34, 0.5 );          // roof 0.5 m too high
house( 'House_tree', 0, 4, -52 ); tree( 'Tree_in_house', 0.5, 4, -52 ); // a tree through a house
tree( 'Tree_hover', 12, 5, -50 );               // 1 m over the upper terrace
tree( 'Tree_road', -8, 2.1, -22 );              // on the road
scene.add( box( 'Boat_3', 1.4, 0.8, 3.5, 0, 0.2, -14, 0xb04a3a ) ); // under the dock
// a flat roof whose sides are flush with its walls (flicker)
const shed = new THREE.Group(); shed.name = 'Shed'; shed.add( box( 'Shed_walls', 3, 2, 3, 0, 1, 0, 0xcccccc ), box( 'Shed_roof', 3, 0.4, 3, 0, 1.9, 0, 0x774433 ) ); shed.position.set( 14, 4, -44 ); scene.add( shed );
`;

const has = ( lines, ...words ) => lines.some( ( l ) => words.every( ( w ) => l.includes( w ) ) );

/** A tilted model is measured by its points, not by the box round its box; a tree or a car asked into a house goes next to it. */
export async function testTilted() {

	const vp = window.__vp, tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) ), bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = vp.THREE;
	vp.clear(); await runCode( vp, `const M = new THREE.MeshStandardMaterial(), g = new THREE.Mesh( new THREE.BoxGeometry( 80, 0.2, 80 ), M ); g.name = 'Lawn'; g.position.y = - 0.1; scene.add( g );
const w = new THREE.Mesh( new THREE.BoxGeometry( 8, 5, 6 ), M ); w.name = 'House_1'; w.position.set( 0, 2.5, 0 ); scene.add( w );
const inner = new THREE.Mesh( new THREE.BoxGeometry( 10, 8, 9 ).rotateX( 0.7 ).rotateZ( 0.5 ), M ); inner.rotation.set( 0, 0, - 0.5 ); inner.updateMatrix(); const back = new THREE.Group(); back.rotation.set( - 0.7, 0, 0 ); back.add( inner ); const h = new THREE.Group(); h.name = 'House_tilted'; h.add( back ); h.position.set( 20, 4, 0 ); scene.add( h );
for ( const n of [ 'Tree_1', 'Car_1' ] ) { const t = new THREE.Mesh( new THREE.BoxGeometry( 2, 3, 2 ), M ); t.name = n; t.position.set( - 20, 1.5, 10 ); scene.add( t ); }` );
	const at = ( n ) => vp.scene.getObjectByName( n ), exact = ( n ) => new T.Box3().setFromObject( at( n ), true );
	need( Math.abs( exact( 'House_tilted' ).min.y ) < 0.01, 'the test house itself is not on the ground' );
	const told = findPlacement( T, { roots: vp.scene.children } ).lines.filter( ( l ) => l.includes( 'House_tilted' ) ); need( ! told.length, 'a tilted house on the ground is complained about: ' + told );
	at( 'House_tilted' ).position.y += 3; await runCode( vp, "game.placeOn( 'House_tilted' );" ); need( Math.abs( exact( 'House_tilted' ).min.y ) < 0.02, 'a tilted house stands ' + exact( 'House_tilted' ).min.y.toFixed( 2 ) + ' m off the ground' );
	for ( const [ n, spot ] of [ [ 'Tree_1', '[ 1, 2 ]' ], [ 'Car_1', '[ - 1, - 2 ]' ] ] ) { await runCode( vp, `game.placeOn( '${ n }', ${ spot } );` ); const b = exact( n ), c = b.getCenter( new T.Vector3() ); need( Math.abs( b.min.y ) < 0.01, n + ' asked into a house stands at ' + b.min.y.toFixed( 2 ) ); need( Math.abs( c.x ) > 4 || Math.abs( c.z ) > 3, n + ' is still inside the house' ); }
	await runCode( vp, "game.placeOn( 'Tree_1', 'House_1' );" ); need( Math.abs( exact( 'Tree_1' ).min.y - 5 ) < 0.01, 'a tree put on a house on purpose is not on it' );
	void tools; vp.clear(); return { ok: ! bad.length, problems: bad };

}

/** "Park Bench" is not a park and "Street Lamp" is not a street; a lamp post through the seat of a bench is seen, a sitting person is not. */
export async function testPostThroughBench() {

	const vp = window.__vp, T = vp.THREE, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	vp.clear(); await runCode( vp, `const M = new THREE.MeshStandardMaterial(), box = ( n, w, h, d, x, y, z, to = scene ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), M ); m.name = n; m.position.set( x, y, z ); to.add( m ); return m; };
box( 'Park_ground', 40, 0.2, 40, 0, - 0.1, 0 ); box( 'Street_1', 40, 0.02, 4, 0, 0.01, 10 );
const g = new THREE.Group(); g.name = 'Park Bench'; box( 'seat', 3, 0.08, 0.6, 0, 0.42, 0, g ); box( 'leg_l', 0.1, 0.4, 0.6, - 1.4, 0.2, 0, g ); box( 'leg_r', 0.1, 0.4, 0.6, 1.4, 0.2, 0, g ); box( 'back', 3, 0.5, 0.08, 0, 0.7, - 0.3, g ); scene.add( g );
box( 'Street Lamp Left', 0.3, 3.5, 0.2, - 1, 1.75, 0 ); box( 'LampPost_2', 0.3, 3.5, 0.2, 1, 1.75, 0 ); box( 'Street Lamp Beside', 0.3, 3.5, 0.2, 2.2, 1.75, 0 );
const geo = new THREE.BoxGeometry( 0.5, 1.3, 0.55 ), k = geo.attributes.position.count, w = new Float32Array( k * 4 ); for ( let i = 0; i < k; i ++ ) w[ i * 4 ] = 1;
geo.setAttribute( 'skinIndex', new THREE.BufferAttribute( new Uint16Array( k * 4 ), 4 ) ); geo.setAttribute( 'skinWeight', new THREE.BufferAttribute( w, 4 ) );
for ( const [ n, x, z ] of [ [ 'Anna', 0, 0.1 ], [ 'Bob', 0.2, - 0.3 ] ] ) { const p = new THREE.Group(), b = new THREE.Bone(), s = new THREE.SkinnedMesh( geo, M ); p.name = n; s.add( b ); s.bind( new THREE.Skeleton( [ b ] ) ); s.position.y = 0.65; p.add( s ); p.position.set( x, 0, z ); scene.add( p ); }` );
	const { lines } = findPlacement( T, { roots: vp.scene.children } );
	need( has( lines, 'Street Lamp Left', 'Park Bench' ), 'a lamp through the seat is not seen' ); need( has( lines, 'LampPost_2', 'Park Bench' ), 'a lamp post through the seat is not seen' );
	need( ! has( lines, 'Street Lamp Beside' ), 'a lamp beside the bench is complained about' ); need( ! has( lines, 'Anna' ), 'a sitting person is complained about' ); need( has( lines, 'Bob', 'Park Bench' ), 'a person standing in the back of the bench is not seen' ); need( ! lines.some( ( l ) => /Street_1|Park_ground/.test( l ) ), 'the ground is complained about' );
	vp.clear(); if ( bad.length ) throw new Error( bad.join( ' | ' ) + ' :: ' + lines.join( ' / ' ) ); return { ok: true };

}

/** Stage gate: a stage with open findings is not ticked until they are fixed or marked as meant; two refusals at most. */
export async function testStageGate() {

	const vp = window.__vp;
	const tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) );
	vp.clear(); vp.progress = ''; vp.stageGate = null; vp.lookRepeat = null;
	await runCode( vp, FIXTURE.split( '// wrong' )[ 0 ] );
	const fail = ( m, extra ) => { throw new Error( m + ( extra ? ': ' + JSON.stringify( extra ) : '' ) ); };
	const note = ( a, b, c, more = '' ) => `# Goal: village\n- [${ a }] ground\n- [${ b }] trees\n- [${ c }] boats${ more }`;
	const tick = ( ...a ) => JSON.parse( tools.progress.run( { text: note( ...a ) } ).text );
	const done = () => ( vp.progress.match( /\[x\]/g ) || [] ).length;
	tick( ' ', ' ', ' ' );
	if ( ! tick( 'x', ' ', ' ' ).ok || done() !== 1 ) fail( 'a clean stage was not ticked', vp.progress );

	// a floating tree: the tick is refused, the note keeps the stage open, the findings come back
	vp.scene.getObjectByName( 'Tree_ok' ).position.y += 1;
	const no = tick( 'x', 'x', ' ' );
	if ( no.ok !== false || done() !== 1 || ! has( no.findings || [], 'Tree_ok', 'floats' ) || no.stage_not_ticked?.[ 0 ] !== 'trees' ) fail( 'stage with a finding was ticked', no );
	// fixed: the tick goes through
	tools.look.run( { fix_placement: true } );
	if ( ! tick( 'x', 'x', ' ' ).ok || done() !== 2 ) fail( 'stage not ticked after the fix', vp.progress );

	// meant: an Intended line lets it through
	vp.scene.getObjectByName( 'Boat_ok' ).position.y += 2;
	if ( tick( 'x', 'x', 'x' ).ok !== false ) fail( 'lifted boat did not hold the stage' );
	const meant = tick( 'x', 'x', 'x', '\nIntended: Boat_ok, it hangs from a crane' );
	if ( ! meant.ok || done() !== 3 ) fail( 'Intended line did not open the gate', meant );

	// a finding that will not go away holds a stage twice, then the tick is accepted with it listed
	vp.stageGate = null;
	tick( 'x', 'x', ' ' );
	let r = tick( 'x', 'x', 'x' ); if ( r.ok !== false ) fail( 'first refusal missing', r );
	r = tick( 'x', 'x', 'x' ); if ( r.ok !== false ) fail( 'second refusal missing', r );
	r = tick( 'x', 'x', 'x' ); if ( ! r.ok || ! r.stage_check?.accepted_with_open || done() !== 3 ) fail( 'third tick should be accepted with the finding listed', r );

	// the same list three looks running: look says so
	const looks = [ 1, 2, 3 ].map( () => JSON.parse( tools.look.run( {} ).text ) );
	if ( ! ( looks[ 2 ].warnings || [] ).some( ( w ) => /same findings/.test( w ) ) || ( looks[ 0 ].warnings || [] ).some( ( w ) => /same findings/.test( w ) ) ) fail( 'no hint after three identical looks', looks[ 2 ].warnings );
	vp.clear(); vp.progress = ''; vp.stageGate = null;
	return { ok: true, refused: no.stage_not_ticked, accepted_with_open: r.stage_check.accepted_with_open };

}

/** Better eyes: look gives one picture with extra views for a big scene and close-ups of flagged objects. */
export async function testLookViews() {

	const vp = window.__vp;
	const tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) );
	const fail = ( m, extra ) => { throw new Error( m + ( extra ? ': ' + JSON.stringify( extra ) : '' ) ); };
	const open = async ( url ) => { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement( 'canvas' ); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext( '2d' ); x.drawImage( im, 0, 0 );
		const tile = ( i ) => { const w = Math.floor( c.width / 3 ), d = x.getImageData( i * w + 20, 560 + 30, w - 40, c.height - 560 - 40 ).data; let s = 0, s2 = 0, n = d.length / 4; for ( let k = 0; k < d.length; k += 4 ) { const v = d[ k ] + d[ k + 1 ] + d[ k + 2 ]; s += v; s2 += v * v; } return { mean: Math.round( s / n ), spread: Math.round( Math.sqrt( s2 / n - ( s / n ) ** 2 ) ) }; };
		return { w: c.width, h: c.height, tile }; };
	vp.clear(); vp.progress = ''; vp.lookRepeat = null;

	// a small scene with nothing wrong: the one picture, as before
	await runCode( vp, `const m = new THREE.Mesh( new THREE.BoxGeometry( 2, 2, 2 ), new THREE.MeshStandardMaterial( { color: 0xaa5533 } ) ); m.name = 'Crate'; m.position.y = 1; scene.add( m );` );
	let r = tools.look.run( {} ), j = JSON.parse( r.text ), im = await open( r.image );
	if ( im.w !== 896 || im.h !== 560 || j.picture ) fail( 'small clean scene should get the plain picture', [ im.w, im.h, j.picture ] );

	// one thing flagged: a close-up under the main view
	vp.scene.getObjectByName( 'Crate' ).position.y = 2.5;
	await runCode( vp, `const g = new THREE.Mesh( new THREE.BoxGeometry( 20, 0.2, 20 ), new THREE.MeshStandardMaterial( { color: 0x6a8f4e } ) ); g.name = 'Ground'; g.position.y = -0.1; scene.add( g );` );
	r = tools.look.run( {} ); j = JSON.parse( r.text ); im = await open( r.image );
	if ( im.h <= 560 || ! /close-up: Crate/.test( j.picture || '' ) || /from above/.test( j.picture ) ) fail( 'flagged object got no close-up', j.picture );
	if ( im.tile( 0 ).spread < 5 || im.tile( 1 ).spread > 2 ) fail( 'close-up tile empty, or an unused tile drawn', [ im.tile( 0 ), im.tile( 1 ) ] );

	// the big village: from above, the other side, and the first flagged object; the camera is left where it was
	vp.clear();
	await runCode( vp, FIXTURE );
	tools.look.run( {} );
	const before = vp.camera.position.toArray().concat( vp.controls.target.toArray() );
	r = tools.look.run( { frame: false } ); j = JSON.parse( r.text ); im = await open( r.image );
	const after = vp.camera.position.toArray().concat( vp.controls.target.toArray() );
	if ( before.some( ( v, i ) => Math.abs( v - after[ i ] ) > 1e-6 ) ) fail( 'look moved the camera', [ before, after ] );
	if ( im.w !== 896 || im.h !== 746 ) fail( 'sheet size', [ im.w, im.h ] );
	if ( ! /from above, other side, close-up: /.test( j.picture || '' ) ) fail( 'big scene views missing', j.picture );
	const t = [ 0, 1, 2 ].map( im.tile );
	if ( t.some( ( x ) => x.spread < 5 ) ) fail( 'a view is blank', t );
	if ( new Set( t.map( ( x ) => x.mean ) ).size < 3 ) fail( 'the three views look the same', t );
	const plain = await open( tools.look.run( { frame: false, views: false } ).image );
	if ( plain.h !== 560 ) fail( 'views: false should give the main picture alone', plain.h );
	// kept cheap to read: 40 objects listed at most, and a smaller picture when the server reads slowly
	await runCode( vp, `for ( let i = 0; i < 60; i ++ ) { const m = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial() ); m.name = 'Extra_' + i; m.position.set( -50 + i * 1.5, 0.5, 30 ); scene.add( m ); }` );
	const many = JSON.parse( tools.look.run( { views: false } ).text );
	if ( many.objects.length !== 40 || ! /more top-level objects/.test( many.objects_more || '' ) || many.objects.some( ( o ) => /_walls|_trunk/.test( o.name ) ) ) fail( 'look object list not capped to top-level objects', [ many.objects.length, many.objects_more ] );
	const slow = await open( buildTools( vp, { lookWidth: 640, lookHeight: 400 } ).find( ( t ) => t.name === 'look' ).run( { views: false } ).image );
	if ( slow.w !== 640 || slow.h !== 400 ) fail( 'small picture for slow servers', [ slow.w, slow.h ] );
	vp.clear();
	return { ok: true, sheet: [ im.w, im.h ], picture: j.picture, tiles: t };

}

/** Somebody put under a palm or where a car stands goes on the ground, not on top. */
export async function testPersonOnGround() {

	const vp = window.__vp, THREE = vp.THREE; vp.clear();
	const box = ( n, w, h, d, x, y, z ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), new THREE.MeshStandardMaterial() ); m.name = n; m.position.set( x, y, z ); vp.scene.add( m ); return m; };
	box( 'ground', 40, 0.2, 40, 0, - 0.1, 0 ); box( 'palm_1', 4, 1, 4, 5, 5, 0 ); box( 'car_2', 2, 1.4, 4, - 5, 0.7, 0 ); box( 'stage', 4, 1, 4, 0, 0.5, 8 );
	const g = new THREE.BoxGeometry( 0.4, 1.7, 0.3 ).translate( 0, 0.85, 0 ), n = g.attributes.position.count, bone = new THREE.Bone(); g.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( new Uint16Array( n * 4 ), 4 ) ); g.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( Array.from( { length: n * 4 }, ( _, i ) => ( i % 4 ? 0 : 1 ) ), 4 ) );
	const ben = new THREE.Group(), skin = new THREE.SkinnedMesh( g, new THREE.MeshStandardMaterial() ); ben.name = 'Ben'; skin.add( bone ); skin.bind( new THREE.Skeleton( [ bone ] ) ); ben.add( skin ); vp.scene.add( ben );
	const at = async ( x, z ) => { await runCode( vp, `game.placeOn( byName( 'Ben' ), [ ${ x }, ${ z } ] );` ); return ben.position.y; }, palm = await at( 5, 0 ), car = await at( - 5, 0 ), stage = await at( 0, 8 ); vp.clear();
	if ( Math.abs( palm ) > 0.05 || Math.abs( car ) > 0.05 || Math.abs( stage - 1 ) > 0.05 ) throw new Error( `heights under the palm, at the car, on the stage: ${ [ palm, car, stage ] }` );
	return { ok: true };

}

export async function testPlacement() {

	const vp = window.__vp, THREE = vp.THREE;
	const tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) );
	vp.clear();
	await runCode( vp, FIXTURE );
	vp.finishPops?.();
	const fail = ( m, extra ) => { throw new Error( m + ( extra ? ': ' + JSON.stringify( extra ) : '' ) ); };

	// 1. look lists each planted mistake by name, and nothing that is right
	const first = JSON.parse( tools.look.run( {} ).text ), p = first.placement || [];
	if ( ! has( p, 'House_roof_roof', 'House_roof' ) ) fail( 'roof 0.5 m too high not found', p );
	if ( ! has( p, 'Tree_in_house', 'inside', 'House_tree' ) ) fail( 'tree inside a house not found', p );
	if ( ! has( p, 'Tree_hover', 'floats 1 m', 'Terrace_2' ) ) fail( 'hovering tree not found', p );
	if ( ! has( p, 'Boat_3', 'under', 'Dock_1' ) ) fail( 'boat under the dock not found', p );
	if ( ! has( p, 'Tree_road', 'Road_1', 'road' ) ) fail( 'tree on the road not found', p );
	for ( const good of [ 'House_ok', 'Tree_ok', 'Boat_ok', 'Cloud_1', 'Lamp_dock', 'Shed', 'Retaining_wall_1' ] ) if ( p.some( ( l ) => l.startsWith( `"${ good }` ) ) ) fail( 'false alarm for ' + good, p );
	if ( ! ( first.flicker || [] ).some( ( l ) => l.includes( 'Shed_roof' ) ) ) fail( 'flush roof not in the flicker list', first.flicker );
	if ( ! ( first.warnings || [] ).some( ( w ) => /^Placement/.test( w ) ) ) fail( 'no placement warning', first.warnings );

	// 2. the scripted fix settles what needs no decision; the rest stays listed
	const fixed = JSON.parse( tools.look.run( { fix_placement: true } ).text ), left = fixed.placement || [];
	if ( ( fixed.placement_fixed || [] ).length < 2 ) fail( 'fix_placement fixed too little', fixed.placement_fixed );
	if ( has( left, 'Tree_hover' ) || has( left, 'House_roof_roof' ) ) fail( 'floating tree or roof still listed after the fix', left );
	const roof = vp.scene.getObjectByName( 'House_roof_roof' ), walls = vp.scene.getObjectByName( 'House_roof_walls' );
	const gap = new THREE.Box3().setFromObject( roof ).min.y - new THREE.Box3().setFromObject( walls ).max.y;
	if ( gap < 0 || gap > 0.01 ) fail( 'roof not set on its walls', gap );
	if ( ! has( left, 'Boat_3' ) || ! has( left, 'Tree_in_house' ) ) fail( 'findings that need a decision were dropped', left );

	// 3. the helpers put things right
	const out = [];
	await runCode( vp, `
		print( JSON.stringify( game.beside( 'Boat_3', 'Dock_1', { side: 'x-', gap: 0.4, on: 'water' } ) ) ); // a kind of surface, whatever the sea is called
		print( JSON.stringify( game.beside( 'Tree_in_house', 'House_tree', { side: 'x+', gap: 1 } ) ) );
		print( JSON.stringify( game.placeOn( 'Tree_road', [ -8, -36 ] ) ) );
		const made = game.scatter( ( i ) => { const m = new THREE.Mesh( new THREE.ConeGeometry( 0.8, 3, 6 ), new THREE.MeshStandardMaterial( { color: 0x2f6b34 } ) ); m.name = 'Pine_' + i; return m; },
			{ count: 30, area: [ -20, -60, 20, -20 ], avoid: [ 'House_ok', 'House_roof', 'House_tree', 'Shed' ], only: 'grass', spacing: 2, seed: 7 } );
		print( made.placed.length );
		const chimney = new THREE.Mesh( new THREE.BoxGeometry( 0.5, 1, 0.5 ), new THREE.MeshStandardMaterial() ); chimney.name = 'Chimney'; scene.add( chimney ); chimney.position.set( 14, 20, -44 );
		print( JSON.stringify( game.stack( chimney, 'Shed' ) ) );
	`, ( ...a ) => out.push( a.join( ' ' ) ) );
	if ( JSON.parse( out[ 0 ] ).surface !== 'water' ) fail( 'beside did not put the boat on the water', out[ 0 ] );
	if ( JSON.parse( out[ 2 ] ).on !== 'Terrace_1' ) fail( 'placeOn did not land on the terrace', out[ 2 ] );
	if ( + out[ 3 ] < 20 ) fail( 'scatter placed too few', out[ 3 ] );
	const boxes = [ 'House_ok', 'House_roof', 'House_tree', 'Shed', 'Road_1', 'Dock_1' ].map( ( n ) => new THREE.Box3().setFromObject( vp.scene.getObjectByName( n ) ) );
	for ( const o of vp.scene.children.filter( ( c ) => c.name.startsWith( 'Pine_' ) ) ) {

		const b = new THREE.Box3().setFromObject( o ), c = b.getCenter( new THREE.Vector3() );
		if ( boxes.some( ( k ) => c.x > k.min.x && c.x < k.max.x && c.z > k.min.z && c.z < k.max.z ) ) fail( 'scatter put ' + o.name + ' on a house, the road or the dock' );
		if ( Math.abs( b.min.y - 2 ) > 0.01 && Math.abs( b.min.y - 4 ) > 0.01 ) fail( 'scatter left ' + o.name + ' off the terraces', b.min.y );

	}
	const after = findPlacement( THREE, { roots: vp.contentRoots() } );
	if ( ! after.ok ) fail( 'findings left after the helpers', after.lines );

	// 4. a line in the note marks a finding as meant
	vp.scene.getObjectByName( 'Tree_ok' ).position.y += 1;
	vp.progress = '# Goal: village\n- [ ] trees\nIntended: Tree_ok floats, it is being lifted by a crane';
	if ( ( JSON.parse( tools.look.run( {} ).text ).placement || [] ).length ) fail( 'an intended finding was still listed' );
	vp.progress = '';
	if ( ! ( JSON.parse( tools.look.run( {} ).text ).placement || [] ).length ) fail( 'the moved tree was not found without the note' );
	vp.scene.getObjectByName( 'Tree_ok' ).position.y -= 1;

	// 4b. ticking a stage runs the checks and hands back only what is new; the open ones survive a compaction
	vp.checkSeen = new Set();
	tools.progress = buildTools( vp, { stageGate: false } ).find( ( t ) => t.name === 'progress' ); // the report alone; testStageGate covers the gate
	tools.progress.run( { text: '# Goal: village\n- [ ] ground\n- [ ] trees' } );
	vp.scene.getObjectByName( 'Tree_ok' ).position.y += 1;
	const tick1 = JSON.parse( tools.progress.run( { text: '# Goal: village\n- [x] ground\n- [ ] trees' } ).text ).stage_check;
	if ( ! tick1 || ! has( tick1.new_findings, 'Tree_ok', 'floats' ) ) fail( 'ticking a stage did not report the new finding', tick1 );
	const { Agent } = await import( '/js/agent.js' );
	const text = await ( await fetch( '/shared/agent-core/prompts.json' ) ).json();
	const ag = new Agent( { tools: Object.values( tools ), settings: () => ( {} ), system: () => 'sys', vp, ui: {} } ); ag.coreText = text; ag.requests = [ 'village' ]; ag.recent = [];
	if ( ! JSON.stringify( ag.compacted( 'compacted' ) ).includes( 'Tree_ok' ) ) fail( 'open finding lost in compaction' );
	if ( ! /helpers/.test( text.place_rule || '' ) ) fail( 'no placement rule in the shared prompts' );
	vp.scene.getObjectByName( 'Tree_ok2' ).position.y += 1;
	const tick2 = JSON.parse( tools.progress.run( { text: '# Goal: village\n- [x] ground\n- [x] trees' } ).text ).stage_check;
	if ( tick2.new_findings.length !== 1 || ! has( tick2.new_findings, 'Tree_ok2' ) || tick2.open_in_all < 2 ) fail( 'second tick should report only the new finding', tick2 );
	vp.scene.getObjectByName( 'Tree_ok' ).position.y -= 1; vp.scene.getObjectByName( 'Tree_ok2' ).position.y -= 1; vp.progress = '';
	if ( ! [ ...document.querySelectorAll( '.followups button, .followups .chip' ) ].length && ! ( await ( await fetch( '/js/app.js' ) ).text() ).includes( "label: 'Fix placement'" ) ) fail( 'no Fix placement chip' );

	// 5. cheap on a big scene: 900 objects
	await runCode( vp, `const g = new THREE.BoxGeometry( 1, 2, 1 ), m = new THREE.MeshStandardMaterial(); for ( let i = 0; i < 900; i ++ ) { const b = new THREE.Mesh( g, m ); b.name = 'Crate_' + i; b.position.set( -58 + ( i % 30 ) * 2, 1 + ( i % 7 === 0 ? 0.5 : 0 ), 10 + Math.floor( i / 30 ) * 1.6 ); scene.add( b ); }` );
	const t0 = performance.now(), big = findPlacement( THREE, { roots: vp.contentRoots() } ), ms = Math.round( performance.now() - t0 );
	if ( big.counts.floating !== 129 ) fail( 'wrong count on the big scene', big.counts );
	if ( big.lines.length > 13 || ! /more/.test( big.lines.at( - 1 ) ) ) fail( 'big list not capped with a count', big.lines );
	if ( ms > 400 ) fail( 'placement check too slow', ms );

	// 6. exported games carry the helpers
	const html = await buildStandaloneHTML( vp, { title: 't' } );
	if ( ! html.includes( 'id="helper-placement"' ) || ! html.includes( 'placementHelpers( THREE, scene )' ) ) fail( 'export has no placement helpers' );
	vp.clear();
	return { ok: true, found: p.length, fixed: fixed.placement_fixed.length, scattered: + out[ 3 ], big_scene_ms: ms, objects: big.objects };

}
