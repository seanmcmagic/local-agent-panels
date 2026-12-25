// Size sheet and scale check: objects far from the size their name says, and roofs built upside down.
//   node harness/run.mjs --eval "(await import('/tests/scale.page.js')).testScale()"
import { buildTools, runCode, SIZES } from '/js/tools.js';

const has = ( lines, ...words ) => ( lines || [] ).some( ( l ) => words.every( ( w ) => l.includes( w ) ) );
export const SCENE = `
const M = ( c ) => new THREE.MeshStandardMaterial( { color: c } );
const box = ( n, w, h, d, x, y, z, c = 0x888888, parent = scene ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), M( c ) ); m.name = n; m.position.set( x, y, z ); parent.add( m ); return m; };
box( 'Ground', 60, 0.2, 60, 0, -0.1, 0, 0x6a8f4e );
const slope = ( n, w, d, x, y, z, rot, parent ) => { const m = box( n, w, 0.15, d, x, y, z, 0x9a3b2e, parent ); m.rotation.x = rot; return m; };
const house = ( n, x, ridge ) => { const g = new THREE.Group(); g.name = n; g.position.set( x, 0, 0 ); scene.add( g ); box( n + '_walls', 6, 3, 5, 0, 1.5, 0, 0xd8c8a8, g ); box( n + '_door', 1, 2, 0.1, 0, 1, 2.55, 0x5a3a22, g );
	// two slopes: tilted to meet at a ridge over the middle (right), or tilted the other way (an open book)
	const t = ridge ? 0.55 : -0.55; slope( n + '_roof_front', 6.6, 3.4, 0, 3.85, 1.4, t, g ); slope( n + '_roof_back', 6.6, 3.4, 0, 3.85, -1.4, -t, g ); return g; };
house( 'House_good', -10, true ); house( 'House_book', 10, false );
box( 'Door_giant', 2.2, 5, 0.2, 0, 2.5, 8, 0x5a3a22 );
box( 'Person_tiny', 0.2, 0.6, 0.1, 3, 0.3, 8, 0x3355aa );
box( 'Person_ok', 0.5, 1.75, 0.3, 5, 0.875, 8, 0x3355aa );
box( 'Table_ok', 1.4, 0.75, 0.8, -4, 0.375, 8, 0x8a6a45 );
const boat = new THREE.Group(); boat.name = 'boat_1'; boat.position.set( 0, 0, 14 ); scene.add( boat ); box( 'hull', 1.6, 0.6, 4.5, 0, 0.3, 0, 0xb04a3a, boat ); box( 'cabin', 1.2, 1, 1.5, 0, 1.1, -0.5, 0xffffff, boat ); // a boat's cabin is not a house
const bin = new THREE.Group(); bin.name = 'Bin_1'; bin.userData.source = 'simready:x'; bin.position.set( 6, 0, 14 ); scene.add( bin ); box( 'bin_body', 0.47, 1, 0.47, 0, 0.5, 0, 0x3355aa, bin ); box( 'sm_door_b01_obj_00', 0.3, 0.22, 0.02, 0, 0.85, 0.24, 0x3355aa, bin ); // the flap of a bought model is not a house door
`;

export async function testScale() {

	const vp = window.__vp, THREE = vp.THREE, fail = ( m, extra ) => { throw new Error( m + ( extra ? ': ' + JSON.stringify( extra ) : '' ) ); };
	const tools = Object.fromEntries( buildTools( vp, {} ).map( ( t ) => [ t.name, t ] ) );
	if ( ! SIZES?.sizes?.length ) fail( 'the size sheet did not load' );
	vp.clear(); vp.progress = ''; vp.stageGate = null;
	await runCode( vp, SCENE );
	const a = JSON.parse( tools.look.run( {} ).text ), s = a.scale || [];
	if ( ! has( s, 'Door_giant', '5 m tall', 'scale it by 0.4' ) ) fail( 'giant door not found', s );
	if ( ! has( s, 'Person_tiny', '0.6 m tall' ) ) fail( 'tiny person not found', s );
	if ( ! has( s, 'House_book', 'highest at its edges' ) ) fail( 'open-book roof not found', s );
	for ( const good of [ 'House_good', 'Person_ok', 'Table_ok', 'Ground', 'cabin', 'boat_1', 'Bin_1', 'sm_door_b01_obj_00' ] ) if ( s.some( ( l ) => l.includes( `"${ good }` ) ) ) fail( 'false alarm for ' + good, s );
	if ( ! ( a.warnings || [] ).some( ( w ) => /^Scale/.test( w ) ) ) fail( 'no scale warning' );
	// a stage cannot be ticked over it
	tools.progress.run( { text: '# Goal: x\n- [ ] houses' } );
	if ( JSON.parse( tools.progress.run( { text: '# Goal: x\n- [x] houses' } ).text ).ok !== false ) fail( 'scale findings did not hold the stage' );
	// the fix resizes about the base
	const b = JSON.parse( tools.look.run( { fix_scale: true } ).text );
	const door = new THREE.Box3().setFromObject( vp.scene.getObjectByName( 'Door_giant' ) );
	if ( Math.abs( door.max.y - door.min.y - 2 ) > 0.05 || Math.abs( door.min.y ) > 0.01 ) fail( 'door not resized onto its base', [ door.min.y, door.max.y ] );
	if ( has( b.scale, 'Door_giant' ) || has( b.scale, 'Person_tiny' ) || ! has( b.scale, 'House_book' ) ) fail( 'after the fix', b.scale );
	// the sheet in scripts
	const out = []; await runCode( vp, `print( JSON.stringify( game.size( 'door' ) ) ); print( String( game.size( 'zzz' ) ) );`, ( x ) => out.push( x ) );
	if ( JSON.parse( out[ 0 ] ).typical !== 2 || out[ 1 ] !== 'null' ) fail( 'game.size', out );
	vp.clear(); vp.progress = '';
	return { ok: true, found: s.length, fixed: b.scale_fixed };

}
