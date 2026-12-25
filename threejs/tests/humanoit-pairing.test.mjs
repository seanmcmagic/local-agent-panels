// node tests/humanoit-pairing.test.mjs — what the panel will start from a Humanoit pairing line. In the desktop app that
// line comes from the editor page's own clipboard write, so nothing but Humanoit's script, run by node, may start.
// Stand-in script and a temporary home folder; no Humanoit needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.realpathSync.native( fs.mkdtempSync( path.join( os.tmpdir(), 'humanoit-pairing-' ) ) );
process.env.HUMANOIT_HOME = path.join( tmp, 'home' );
delete process.env.HUMANOIT_PROJECTS; delete process.env.HUMANOIT_PAIR_FILE;
const { parsePairingLine, createHumanoitLink } = await import( '../humanoit.mjs' );

const started = path.join( tmp, 'started.txt' );
const CODE = `import fs from 'node:fs';import readline from 'node:readline';fs.appendFileSync(${ JSON.stringify( started ) },process.argv[1]+'\\n');readline.createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);if(m.id!=null)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:'{}'}]}}))})`;
const put = ( ...parts ) => { const f = path.join( tmp, ...parts ); fs.mkdirSync( path.dirname( f ), { recursive: true } ); fs.writeFileSync( f, CODE ); return f; };
const companion = put( 'home', 'Companion', '1.2.0', 'mcp', 'server.mjs' ), checkout = put( 'src', 'humanoit', 'mcp', 'server.mjs' ), planted = put( 'home', 'Projects', 'humanoit', 'mcp', 'server.mjs' ), other = put( 'other.mjs' );
const ORIGIN = 'https://humanoit.dev', PROFILE = '--profile=0d9f8c1e-7777-4222-8333-444455556666';
const line = ( command, args ) => 'Use the Humanoit MCP stdio server for this editor with this exact configuration ' + JSON.stringify( { command, args } );
const runs = () => fs.existsSync( started ) ? fs.readFileSync( started, 'utf8' ).trim().split( '\n' ).length : 0;
let pass = 0;
const ok = async ( name, fn ) => { await fn(); pass ++; console.log( '  ok  ' + name ); };

await ok( "Humanoit's own line is read as it is", () => {

	const c = parsePairingLine( line( process.execPath, [ checkout, ORIGIN, PROFILE ] ) );
	assert.deepEqual( [ c.command, c.args, c.origin ], [ process.execPath, [ checkout, ORIGIN, PROFILE ], ORIGIN ] );
	assert.equal( parsePairingLine( line( process.execPath, [ checkout, 'http://localhost:5848', PROFILE ] ) ).origin, 'http://localhost:5848' );

} );
const bad = {
	'another script first, Humanoit\'s after it': [ process.execPath, [ other, checkout, ORIGIN, PROFILE ] ],
	'node options before the script': [ process.execPath, [ '-e', checkout, ORIGIN, PROFILE ] ],
	'a long node option': [ process.execPath, [ '--import=' + other, checkout, ORIGIN, PROFILE ] ],
	'an extra argument at the end': [ process.execPath, [ checkout, ORIGIN, PROFILE, '--inspect' ] ],
	'a program that only ends in node.exe': [ path.join( tmp, 'notnode.exe' ), [ checkout, ORIGIN, PROFILE ] ],
	'another program': [ 'C:\\Windows\\System32\\cmd.exe', [ checkout, ORIGIN, PROFILE ] ],
	'node from another computer': [ '\\\\host\\share\\node.exe', [ checkout, ORIGIN, PROFILE ] ],
	'node that is not there': [ path.join( tmp, 'nowhere', 'node.exe' ), [ checkout, ORIGIN, PROFILE ] ],
	'a script from another computer': [ process.execPath, [ '\\\\host\\share\\humanoit\\mcp\\server.mjs', ORIGIN, PROFILE ] ],
	'the same with forward slashes': [ process.execPath, [ '//host/share/humanoit/mcp/server.mjs', ORIGIN, PROFILE ] ],
	'a device path': [ process.execPath, [ '\\\\?\\' + checkout, ORIGIN, PROFILE ] ],
	'a script without a folder': [ process.execPath, [ 'mcp/server.mjs', ORIGIN, PROFILE ] ],
	'a script that is not there': [ process.execPath, [ path.join( tmp, 'none', 'mcp', 'server.mjs' ), ORIGIN, PROFILE ] ],
	'another website': [ process.execPath, [ checkout, 'https://humanoit.dev.example.com', PROFILE ] ],
};
for ( const [ name, [ command, args ] ] of Object.entries( bad ) ) await ok( 'refused: ' + name, () => assert.throws( () => parsePairingLine( line( command, args ) ) ) );

const store = path.join( tmp, 'link.json' ), link = createHumanoitLink( { store } );
await ok( 'picked up by the app, unknown folder: asks first, starts nothing', async () => {

	const r = await link.pair( line( process.execPath, [ checkout, ORIGIN, PROFILE ] ), { auto: true } );
	assert.equal( r.connected, false ); assert.equal( r.confirm.script, checkout ); assert.equal( runs(), 0 );

} );
await ok( 'the user\'s click starts it, and that program is known from then on', async () => {

	assert.equal( ( await link.pair( line( process.execPath, [ checkout, ORIGIN, PROFILE ] ) ) ).connected, true ); assert.equal( runs(), 1 );
	link.stop();
	assert.equal( ( await createHumanoitLink( { store } ).pair( line( process.execPath, [ checkout, ORIGIN, PROFILE ] ), { auto: true } ) ).connected, true ); assert.equal( runs(), 2 );

} );
await ok( 'the Companion\'s own folder connects without a click', async () => {

	const l = createHumanoitLink(); assert.equal( ( await l.pair( line( process.execPath, [ companion, ORIGIN, PROFILE ] ), { auto: true } ) ).connected, true ); l.stop();

} );
await ok( 'a script in the Projects folder is never started, pasted or not', async () => {

	const l = createHumanoitLink(), n = runs(); l.setProjects( path.join( tmp, 'home', 'Projects' ) );
	for ( const auto of [ true, false ] ) await assert.rejects( l.pair( line( process.execPath, [ planted, ORIGIN, PROFILE ] ), { auto } ), /Projects folder/ );
	assert.equal( runs(), n );

} );
console.log( `${ pass } passed` );
process.exit( 0 ); // the stand-in servers are children of this process
