// The print checks and the STL writer on shapes whose answers are known, and every recipe's sizes. With Sculta on this
// PC (SCULTA_PATH, or the path saved in the panel's Settings) every recipe is also built at its default, smallest-wall
// and changed sizes and has to pass its own checks.   node tests/cad.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RECIPES, recipeProgram, recipeList, printCheck, openingsFromAbove, printerSize, PRINTERS, toSTL } from '../js/cad.js';
import { createSculta } from '../sculta.mjs';

const boxTris = ( x0, y0, z0, x1, y1, z1, flip = false ) => {

	const p = ( i ) => [ i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0 ];
	const q = [ [ 0, 2, 3, 1 ], [ 4, 5, 7, 6 ], [ 0, 1, 5, 4 ], [ 2, 6, 7, 3 ], [ 0, 4, 6, 2 ], [ 1, 3, 7, 5 ] ];
	return q.flatMap( ( [ a, b, c, d ] ) => ( flip ? [ a, c, b, a, d, c ] : [ a, b, c, a, c, d ] ).flatMap( p ) );

};
const by = ( r ) => Object.fromEntries( r.checks.map( ( c ) => [ c.check, c ] ) );

{ // a plain block

	const r = printCheck( boxTris( 0, 0, 0, 20, 30, 10 ) );
	assert.deepEqual( r.size, [ 20, 30, 10 ] ); assert.equal( r.volume_cm3, 6 ); assert.equal( r.pieces, 1 );
	assert.ok( r.checks.every( ( c ) => c.ok ), JSON.stringify( r.checks ) );

}

{ // each fault is found, and only that one

	const bad = ( t, o ) => printCheck( t, o ).checks.filter( ( c ) => ! c.ok ).map( ( c ) => c.check );
	assert.deepEqual( bad( boxTris( 0, 0, 0, 20, 30, 10 ).slice( 9 ) ), [ 'closed' ] );
	assert.deepEqual( bad( boxTris( 0, 0, 0, 300, 30, 10 ) ), [ 'fits the printer' ] );
	assert.deepEqual( bad( boxTris( 0, 0, 0, 200, 30, 10 ), { bed: [ 60, 210, 100 ] } ), [] ); // fits when turned
	assert.deepEqual( bad( boxTris( 0, 0, 0, 5, 5, 60 ) ), [ 'flat on the bed' ] );
	assert.deepEqual( bad( boxTris( 0, 0, 0, 40, 30, 0.5 ) ), [ 'thinnest wall' ] );
	const table = [ ...boxTris( 0, 0, 0, 10, 10, 20 ), ...boxTris( - 20, - 20, 20.01, 30, 30, 24 ) ];
	assert.deepEqual( bad( table ), [ 'supports' ] ); assert.equal( printCheck( table ).pieces, 2 );
	assert.ok( bad( boxTris( 0, 0, 0, 20, 30, 10, true ) ).includes( 'closed' ), 'an inside-out solid passed' );
	// a hollow box: the wall is measured, not the whole width
	const hollow = [ ...boxTris( 0, 0, 0, 40, 40, 30 ), ...boxTris( 0.6, 2, 2, 38, 38, 28, true ) ];
	assert.match( by( printCheck( hollow ) )[ 'thinnest wall' ].says, /About 0\.6 mm/ );

}

{ // a 45 degree ramp: its sharp edge is not a thin wall

	const A = [ 0, 0, 0 ], B = [ 30, 0, 0 ], C = [ 0, 0, 30 ], D = [ 0, 20, 0 ], E = [ 30, 20, 0 ], F = [ 0, 20, 30 ];
	const ramp = [ A, B, C, D, F, E, A, D, E, A, E, B, A, C, F, A, F, D, B, E, F, B, F, C ].flat();
	assert.ok( printCheck( ramp ).checks.every( ( c ) => c.ok ), JSON.stringify( printCheck( ramp ).checks ) );

}

{ // STL: size, count, on the bed and centred

	const b = toSTL( boxTris( 5, 5, 5, 25, 35, 15 ), 'Tëst' ), v = new DataView( b );
	assert.equal( b.byteLength, 84 + 12 * 50 ); assert.equal( v.getUint32( 80, true ), 12 );
	const z = [], x = []; for ( let f = 0; f < 12; f ++ ) for ( let c = 0; c < 3; c ++ ) { x.push( v.getFloat32( 84 + f * 50 + 12 + c * 12, true ) ); z.push( v.getFloat32( 84 + f * 50 + 20 + c * 12, true ) ); }
	assert.deepEqual( [ Math.min( ...x ), Math.max( ...x ), Math.min( ...z ), Math.max( ...z ) ], [ - 10, 10, 0, 10 ] );

}

{ // wrong input says what is allowed

	assert.throws( () => recipeProgram( 'castle' ), /Recipes: box, tray/ );
	assert.throws( () => recipeProgram( 'constructor' ), /No recipe/ );
	assert.throws( () => recipeProgram( 'box', { lenght: 3 } ), /has no size "lenght".*width/ );
	assert.throws( () => recipeProgram( 'box', { wall: 0.2 } ), /wall must be 1\.2 to 8/ );
	assert.throws( () => recipeProgram( 'box', { wall: 'thick' } ), /wall must be/ );
	assert.throws( () => recipeProgram( 'sign', {}, { text: 'a") | cut(box(1,1,1' } ), /plain letters/ );
	assert.throws( () => recipeProgram( 'sign' ), /Pass `text`/ );
	assert.equal( recipeList().split( '\n' ).length, Object.keys( RECIPES ).length );

}

// built for real
const settings = [ process.env.THREEJS_PANEL_DATA, path.join( import.meta.dirname, '..', 'data' ) ].filter( Boolean ).map( ( d ) => path.join( d, 'sculta.local.json' ) ).find( ( f ) => fs.existsSync( f ) );
const sculta = createSculta( { file: settings || path.join( os.tmpdir(), 'none.json' ) } ), st = await sculta.status();
if ( ! st.available ) { console.log( 'PASS cad (checks and sizes; recipes not built: no Sculta here)' ); process.exit( 0 ); }
const VARIANTS = { holder: [ { holes: 2, hole: 16, space: 24, height: 80, deep: 70, slot_width: 45, slot_depth: 30, drain: 1 }, { holes: 1 }, { holes: 12, hole: 6, space: 4, height: 25, deep: 20 } ], box: [ { columns: 5, rows: 4, cell_width: 15.5, cell_depth: 15.5, cell_height: 51.5 }, { columns: 12, cell_width: 3.1, cell_depth: 25, cell_height: 33 }, { columns: 2, cell_width: 65, cell_depth: 91, cell_height: 24, lid: 2 }, { width: 84.6, depth: 67.6, height: 57, columns: 5, rows: 4 }, { width: 60, depth: 60, height: 20, corner: 0 }, { lid: 0, wall: 1.2, corner: 12 } ], tray: [ { columns: 1, rows: 1 }, { columns: 6, rows: 3, width: 210, wall: 1.2 } ], pot: [ { holes: 0, top: 60, base: 60 }, { top: 150, base: 70, height: 100 } ], hook: [ { width: 12, screw: 3, height: 60 }, { reach: 80, thick: 10, tip: 40, height: 120 } ], bracket: [ { brace: 0 }, { arm_a: 120, arm_b: 80, brace: 40, width: 40 } ], stand: [ { lean: 80, height: 60 }, { lean: 50, width: 180, height: 180, device: 9 } ], clip: [ { cable: 3 }, { cable: 25, width: 20, opening: 0.8 } ], knob: [ { grooves: 0 }, { across: 80, height: 25, grooves: 24 } ], spacer: [ { outside: 8, inside: 4.2, height: 2 } ], sign: [ { width: 160, letters: 20 } ] };
const failed = [];
for ( const [ text, want ] of [ [ '', [ 180, 180, 180 ] ], [ PRINTERS[ 0 ], [ 180, 180, 180 ] ], [ PRINTERS[ 1 ], [ 256, 256, 256 ] ], [ PRINTERS[ 4 ], [ 250, 210, 220 ] ], [ '100 x 100 x 100', [ 100, 100, 100 ] ], [ '220 220 250', [ 220, 220, 250 ] ], [ 'X1', [ 180, 180, 180 ] ] ] ) assert.deepEqual( printerSize( text ), want, text );
for ( const [ name, r ] of Object.entries( RECIPES ) ) for ( const v of [ {}, ...VARIANTS[ name ] ] ) {

	const { program, sizes } = recipeProgram( name, v, { text: 'SEAN' } ), m = await sculta.make( program, { unit: 'mm' } ), label = name + ' ' + JSON.stringify( v );
	if ( ! m.ok ) { failed.push( label + ': ' + m.error.slice( 0, 300 ) ); continue; }
	const t = glbTriangles( m.glb ), c = printCheck( t ), want = { box: sizes.lid === 1 ? 2 : 1 }[ name ] || 1;
	const wrong = c.checks.filter( ( k ) => ! k.ok ).map( ( k ) => k.check + ' (' + k.says + ')' );
	if ( c.pieces !== want ) wrong.push( `${ c.pieces } pieces, expected ${ want }` );
	if ( m.warnings.length || ! m.parts.every( ( p ) => p.watertight ) ) wrong.push( 'Sculta: ' + JSON.stringify( [ m.warnings, m.parts ] ) );
	const want_open = { box: sizes.lid === 2 ? 0 : ( sizes.columns || 1 ) * ( sizes.rows || 1 ), tray: sizes.columns * sizes.rows, holder: sizes.holes + ( sizes.slot_width ? 1 : 0 ), pot: 1, knob: 1, spacer: 1 }[ name ], open = openingsFromAbove( t );
	if ( want_open !== undefined && open.length !== want_open ) wrong.push( `${ open.length } openings from above, expected ${ want_open }: ${ JSON.stringify( open ) }` );
	if ( v.cell_width && v.lid !== 2 && ! open.every( ( o ) => o.x >= v.cell_width - 1 && o.x <= v.cell_width + 1 && o.y >= v.cell_depth - 1 && o.y <= v.cell_depth + 1 ) ) wrong.push( 'compartments ' + JSON.stringify( open[ 0 ] ) );
	const two = sizes.lid === 1, wide = sizes.width > sizes.depth;
	const outer = { box: sizes.lid === 2 ? [ sizes.width, sizes.depth, sizes.wall + Math.min( 5, sizes.height / 3 ) ] : [ two && ! wide ? sizes.width * 2 + 8 : sizes.width, two && wide ? sizes.depth * 2 + 8 : sizes.depth, sizes.height ], tray: [ sizes.width, sizes.depth, sizes.height ], pot: [ sizes.top, sizes.top, sizes.height ], hook: [ sizes.reach + sizes.thick, sizes.height, sizes.width ], bracket: [ sizes.arm_a, sizes.arm_b, sizes.width ], knob: [ sizes.across, sizes.across, sizes.height ], spacer: [ sizes.outside, sizes.outside, sizes.height ], sign: [ sizes.width, sizes.height, sizes.thick + sizes.raised ] }[ name ];
	if ( outer && outer.some( ( o, k ) => Math.abs( o - c.size[ k ] ) > ( name === 'knob' ? sizes.across * 0.08 : 0.11 ) ) ) wrong.push( `size ${ c.size } expected ${ outer }` );
	console.log( ( wrong.length ? 'FAIL ' : 'ok   ' ) + label, c.size.join( ' x ' ), c.volume_cm3 + ' cm3', 'wall', by( c )[ 'thinnest wall' ].says.match( /[\d.]+/ )?.[ 0 ], wrong.join( ' | ' ) );
	if ( wrong.length ) failed.push( label + ': ' + wrong.join( ' | ' ) );
	if ( process.env.CAD_OUT && ! Object.keys( v ).length ) fs.writeFileSync( path.join( process.env.CAD_OUT, name + '.stl' ), Buffer.from( toSTL( t, name ) ) );

}

// the guide's own example runs, is one piece and passes
for ( const [ , code ] of fs.readFileSync( path.join( import.meta.dirname, '..', 'skills', 'print-parts.md' ), 'utf8' ).matchAll( /```\r?\n([\s\S]*?)```/g ) ) {

	const m = await sculta.make( code, { unit: 'mm' } ), c = m.ok && printCheck( glbTriangles( m.glb ) );
	if ( ! m.ok || c.pieces !== 1 || c.checks.some( ( k ) => ! k.ok ) ) failed.push( 'guide example: ' + ( m.error || JSON.stringify( c ) ) );
	else console.log( 'ok   guide example', c.size.join( ' x ' ) );

}

assert.deepEqual( failed, [] );
console.log( `PASS cad (checks, sizes, and every recipe built with Sculta ${ st.version })` );

/** Triangles of a GLB in mm, Z up (a GLB is in metres with Y up). Enough of the format for Sculta's own files. */
function glbTriangles( b ) {

	const len = b.readUInt32LE( 12 ), j = JSON.parse( b.subarray( 20, 20 + len ).toString() ), bin = b.subarray( 28 + len ), out = [];
	for ( const node of j.nodes ) if ( node.mesh !== undefined ) for ( const p of j.meshes[ node.mesh ].primitives ) {

		const at = ( k ) => { const a = j.accessors[ k ], v = j.bufferViews[ a.bufferView ]; return { a, o: ( v.byteOffset || 0 ) + ( a.byteOffset || 0 ), s: v.byteStride }; };
		const P = at( p.attributes.POSITION ), I = p.indices === undefined ? null : at( p.indices ), n = ( I || P ).a.count, T = node.translation || [ 0, 0, 0 ];
		for ( let i = 0; i < n; i ++ ) { const k = I ? ( I.a.componentType === 5125 ? bin.readUInt32LE( I.o + i * 4 ) : bin.readUInt16LE( I.o + i * 2 ) ) : i; const [ x, y, z ] = [ 0, 1, 2 ].map( ( c ) => bin.readFloatLE( P.o + k * ( P.s || 12 ) + c * 4 ) + T[ c ] ); out.push( x * 1000, - z * 1000, y * 1000 ); }

	}

	return out;

}
