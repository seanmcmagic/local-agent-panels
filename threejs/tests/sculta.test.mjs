// node tests/sculta.test.mjs: the optional Sculta tool (sculta.mjs). No Sculta needed: a stand-in program is used
// for the process checks, and the guide's worked examples are run only when a real Sculta is found (SCULTA_PATH or PATH).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSculta, checkPath, findOnPath, runFile, hintFor, PROGRAM_CAP } from '../sculta.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'sculta-test-' ) );
let n = 0; const ok = async ( name, fn ) => { await fn(); n ++; console.log( '  ok  ' + name ); };
const EXE = process.platform === 'win32' ? 'sculta.exe' : 'sculta';

await ok( 'absent: not available, nothing runs', async () => {

	const s = createSculta( { file: path.join( tmp, 'none.json' ), env: { PATH: tmp } } );
	assert.equal( s.available(), false );
	assert.equal( ( await s.status() ).available, false );
	assert.equal( ( await s.make( 'a = box(1,1,1)' ) ).ok, false );
	assert.equal( await s.spec(), '' );
	const off = createSculta( { file: path.join( tmp, 'none.json' ), env: { SCULTA_PATH: 'off', PATH: process.env.PATH } } );
	assert.equal( off.available(), false, 'SCULTA_PATH=off switches it off even when it is on PATH' );

} );

await ok( 'path: only a file called sculta or sculta.exe is accepted', async () => {

	const other = path.join( tmp, 'notepad.exe' ), good = path.join( tmp, EXE );
	fs.writeFileSync( other, 'x' ); fs.writeFileSync( good, 'x' );
	assert.equal( checkPath( other ), null );
	assert.equal( checkPath( good + '\n& calc' ), null );
	assert.equal( checkPath( path.join( tmp, 'missing', EXE ) ), null );
	assert.equal( checkPath( '' ), null );
	assert.equal( checkPath( `"${ good }"` ), good, 'quotes pasted from Explorer are fine' );
	assert.equal( findOnPath( { PATH: [ path.join( tmp, 'nowhere' ), tmp ].join( path.delimiter ) } ), good );
	// a file with the right name that is not Sculta is refused, and nothing is saved
	const file = path.join( tmp, 'saved.json' ), s = createSculta( { file, env: { PATH: '' } } );
	const r = await s.setPath( good );
	assert.equal( r.available, false ); assert.match( r.error, /did not answer as Sculta/ );
	assert.equal( fs.existsSync( file ), false );
	assert.match( ( await s.setPath( other ) ).error, /sculta or sculta\.exe/ );

} );

await ok( 'no shell: arguments arrive as written, shell characters and all', async () => {

	const odd = 'a & echo HACKED > "' + path.join( tmp, 'hacked.txt' ) + '" | $(whoami) `id` %PATH%';
	const r = await runFile( process.execPath, [ '-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', odd, '; rm -rf x' ] );
	assert.equal( r.code, 0 );
	assert.deepEqual( JSON.parse( r.stdout ), [ odd, '; rm -rf x' ] );
	assert.equal( fs.existsSync( path.join( tmp, 'hacked.txt' ) ), false );
	const slow = await runFile( process.execPath, [ '-e', 'setTimeout(()=>{},20000)' ], { timeout: 400 } );
	assert.match( slow.error, /stopped after/ );
	assert.match( ( await runFile( path.join( tmp, 'missing', EXE ), [] ) ).error, /ENOENT/ );

} );

await ok( 'hints: the three slips from the trial each get the right form', () => {

	assert.match( hintFor( 'line 16: mat(): expected mesh' ), /piped into it/ );
	assert.match( hintFor( 'line 17: bevel(): expected mesh' ), /never `part = mat/ );
	assert.match( hintFor( "line 31: unexpected character '\\'" ), /start the next line with `\|`/ );
	assert.equal( hintFor( 'something else' ), '' );

} );

// The rest needs the real program.
const real = checkPath( process.env.SCULTA_PATH ) || findOnPath();
if ( ! real ) console.log( '  skip  Sculta is not installed: the worked examples and the real run were not checked' );
else {

	const s = createSculta( { file: path.join( tmp, 'real.json' ), env: { SCULTA_PATH: real, PATH: '' } } );

	await ok( 'real: found, version read, reference and grammar come from the program', async () => {

		const st = await s.status();
		assert.equal( st.available, true ); assert.match( st.version, /^\d/ );
		assert.ok( ( await s.spec() ).length > 300 ); assert.match( await s.gbnf(), /::=/ );

	} );

	await ok( 'real: errors come back in Sculta\'s own words with a hint; helper notes are passed on', async () => {

		const e = await s.make( 'a = box(1,1,1)\nb = mat("x", color=(1,0,0))' );
		assert.equal( e.ok, false ); assert.equal( e.error, 'line 2: mat(): expected mesh' ); assert.match( e.hint, /piped into it/ );
		const b = await s.make( 'a = box(1,1,1) \\\n | move(0,0,1)\nc = [1, \\\n 2]' );
		if ( ! b.ok ) assert.match( b.error, /line \d+/ );
		const h = await s.make( 'body = cyl(0.04, 0.09, z0=0)\nhole = cyl(0.034, 0.09, z0=0.006)\nmug = body | cut(hole)' );
		assert.equal( h.ok, true ); assert.match( h.notes, /helper part/ ); assert.match( h.notes, /'_'/ );
		assert.equal( ( await s.make( 'x'.repeat( PROGRAM_CAP + 1 ) ) ).ok, false );
		assert.equal( ( await s.make( 'a = load("C:/secret.glb")' ) ).ok, false, 'a program cannot read files' );

	} );

	await ok( 'real: a model comes back as GLB, Y up, and the temp folder is gone', async () => {

		const before = fs.readdirSync( os.tmpdir() ).filter( ( f ) => f.startsWith( 'panel-sculta-' ) ).length;
		const r = await s.make( 'a = box(1, 2, 3, z0=0)' );
		assert.equal( r.ok, true ); assert.equal( r.glb.subarray( 0, 4 ).toString(), 'glTF' );
		const j = JSON.parse( r.glb.subarray( 20, 20 + r.glb.readUInt32LE( 12 ) ).toString() );
		const pos = j.accessors.find( ( a ) => a.type === 'VEC3' && a.max );
		assert.ok( Math.abs( pos.max[ 1 ] - 3 ) < 1e-5 && Math.abs( pos.min[ 1 ] ) < 1e-5, 'the 3 m the program built along Z is along Y in the file' );
		assert.equal( fs.readdirSync( os.tmpdir() ).filter( ( f ) => f.startsWith( 'panel-sculta-' ) ).length, before );

	} );

	await ok( 'real: every worked example in the guide runs, with no stray helper parts', async () => {

		const guide = fs.readFileSync( path.join( HERE, '..', 'skills', 'sculta-props.md' ), 'utf8' );
		const blocks = [ ...guide.matchAll( /```\r?\n([\s\S]*?)```/g ) ].map( ( m ) => m[ 1 ] );
		assert.ok( blocks.length >= 3 );
		for ( const b of blocks ) { const r = await s.make( b ); assert.equal( r.ok, true, r.error + '\n' + b ); assert.equal( r.notes, '', r.notes ); }

	} );

}

await ok( 'the guide is the panel\'s own words: short, optional, GPL named, no copied reference', () => {

	const guide = fs.readFileSync( path.join( HERE, '..', 'skills', 'sculta-props.md' ), 'utf8' );
	assert.ok( guide.length < 5000, guide.length + ' characters' );
	assert.match( guide, /GPL-3\.0-or-later/ ); assert.match( guide, /not part of this panel/ );
	assert.doesNotMatch( guide, /Sculta-Pipe \(Z-up/ ); // the tool's reference is fetched at run time, never stored here
	for ( const f of [ 'sculta.mjs', 'js/tools.js' ] ) assert.doesNotMatch( fs.readFileSync( path.join( HERE, '..', f ), 'utf8' ), /Sculta-Pipe \(Z-up|pipeline ::=/ );

} );

fs.rmSync( tmp, { recursive: true, force: true } );
console.log( `sculta: ${ n } checks passed` );
