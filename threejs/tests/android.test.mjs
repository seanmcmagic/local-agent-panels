// android.mjs: finding the tools, what it refuses, how it talks to adb (a stand-in), and, when this computer has the
// Android SDK and a JDK, one real build that is checked with the SDK's own tools. No device is needed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAndroid, findToolchain, packageOf, resString, handleAndroid, describeDevice } from '../android.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) ), dir = fs.mkdtempSync( path.join( os.tmpdir(), 'panel-android-' ) );
const data = path.join( dir, 'data' ), exportsDir = path.join( dir, 'exports' ), fake = path.join( dir, 'adb.json' );
fs.mkdirSync( data ); fs.mkdirSync( exportsDir );
process.env.FAKE_ADB = fake;
const phone = { serial: 'P1', brand: 'Acme', model: 'Phone' }, tablet = { serial: 'T1', brand: 'Acme', model: 'Pad', size: '2120x3000', dpi: 340 };
const setAdb = ( o ) => { fs.writeFileSync( fake, JSON.stringify( o ) ); fs.rmSync( fake + '.log', { force: true } ); };
const calls = () => fs.existsSync( fake + '.log' ) ? fs.readFileSync( fake + '.log', 'utf8' ).trim().split( '\n' ).map( ( l ) => JSON.parse( l ) ) : [];
try {

	assert.equal( packageOf( 'Coin Ball!' ), 'com.threejspanel.gcoinball' );
	assert.match( packageOf( '../../evil; rm' ), /^com\.threejspanel\.g[a-z0-9]+$/ );
	assert.equal( resString( `@it's "a" <b> & \\` ), `\\@it\\'s \\"a\\" &lt;b> &amp; \\\\`.replace( 'b>', 'b&gt;' ) );
	assert.deepEqual( findToolchain( {}, {}, path.join( dir, 'nobody' ) ).sdk, null );
	assert.equal( describeDevice( 'x', { characteristics: 'nosdcard,watch', smallestDp: 200 } ).kind, null, 'a watch is not a phone' );
	assert.equal( describeDevice( 'x', { characteristics: 'default', smallestDp: 997 } ).kind, 'tablet', 'a tablet that calls itself default' );

	const off = createAndroid( { data, exportsDir, env: { THREEJS_ANDROID: 'off' } } );
	assert.equal( off.status().available, false );
	assert.equal( ( await off.build( { name: 'x' } ) ).ok, false );

	// requests: only this PC, only the panel's own page, nothing while switched off
	const ask = async ( android, url, { method = 'POST', host = '127.0.0.1:1', origin = 'http://127.0.0.1:1', body = {}, local = true } = {} ) => { let out; await handleAndroid( android, { method, headers: { host, origin } }, null, new URL( url, 'http://x' ), { send: ( r, code, b ) => { out = { code, ...b }; }, readBody: async () => JSON.stringify( body ), local: () => local } ); return out; };
	assert.equal( ( await ask( off, '/api/android', { method: 'GET', local: false } ) ).code, 403 );
	assert.equal( ( await ask( off, '/api/android/allow', { origin: 'http://evil.example', body: { on: true } } ) ).code, 403 );
	assert.match( ( await ask( off, '/api/android/install', { body: { name: 'x', device: 'all' } } ) ).error, /switched off/ );

	const t = findToolchain();
	if ( ! t.ok || ! t.adb ) console.log( 'SKIP the real build: needs ' + ( t.missing.join( ', ' ) || 'adb' ) );
	else {

		const lock = path.join( dir, 'tablet.lock' );
		fs.writeFileSync( path.join( data, 'android.local.json' ), JSON.stringify( { lockFile: lock } ) );
		const A = createAndroid( { data, exportsDir, env: { ...process.env, THREEJS_ADB_SCRIPT: path.join( HERE, 'fake-adb.mjs' ) } } );
		assert.equal( A.status().on, false, 'off until the user switches it on' );
		assert.equal( ( await ask( A, '/api/android/allow', { body: { on: true } } ) ).on, true );
		assert.equal( JSON.parse( fs.readFileSync( path.join( data, 'android.local.json' ), 'utf8' ) ).lockFile, lock, 'the switch keeps the other settings' );
		assert.match( ( await A.build( { name: 'no such game' } ) ).error, /Export the game first/ );
		fs.writeFileSync( path.join( exportsDir, 'my-game.html' ), '<!doctype html><html><head><title>x</title></head><body>$& game</body></html>' );
		setAdb( { devices: [ phone, tablet ] } );
		assert.match( ( await A.install( { name: 'My Game', device: 'tablet' } ) ).error, /Build it first/ );
		const b = await A.build( { name: 'My Game', title: 'Sean\'s "Game" & <Co>' } );
		assert.equal( b.ok, true, b.error );
		const badging = spawnSync( path.join( t.bt, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2' ), [ 'dump', 'badging', b.file ], { encoding: 'utf8' } ).stdout;
		assert.match( badging, /package: name='com\.threejspanel\.gmygame'/ );
		assert.doesNotMatch( badging, /uses-permission/, 'the app asks for a permission' );
		const page = spawnSync( path.join( t.jdk, 'bin', 'jar' ), [ 'xf', b.file, 'assets/game.html', 'classes.dex' ], { cwd: dir } );
		assert.equal( page.status, 0 );
		assert.match( fs.readFileSync( path.join( dir, 'assets/game.html' ), 'utf8' ), /<head><script>.*PadNative[\s\S]*\$& game/ );
		const cert = () => spawnSync( path.join( t.jdk, 'bin', 'java' ), [ '-jar', path.join( t.bt, 'lib', 'apksigner.jar' ), 'verify', '--print-certs', b.file ], { encoding: 'utf8' } ).stdout.match( /SHA-256 digest: (\w+)/ )[ 1 ];
		const c1 = cert(); assert.equal( ( await A.build( { name: 'My Game', title: 'G' } ) ).ok, true ); assert.equal( cert(), c1, 'a second build must have the same key, or it cannot update the first' );

		const r = await A.install( { name: 'My Game', device: 'tablet' } );
		assert.deepEqual( r.results.map( ( x ) => [ x.device, x.name, x.ok, x.opened ] ), [ [ 'tablet', 'Acme Pad', true, true ] ] );
		const c = calls();
		assert.ok( c.some( ( x ) => x.join( ' ' ).startsWith( '-s T1 install -r' ) ) && ! c.some( ( x ) => x[ 1 ] === 'P1' && x[ 2 ] === 'install' ), 'installed on the wrong device' );
		assert.ok( ! c.some( ( x ) => /uninstall|pm clear| rm /.test( x.join( ' ' ) ) ), 'something was removed from the device' );
		assert.equal( ( await A.install( { name: 'My Game', device: 'all' } ) ).results.length, 2 );
		fs.writeFileSync( lock, JSON.stringify( { holder: 'someone', expires: new Date( Date.now() + 6e4 ).toISOString() } ) );
		assert.match( ( await A.install( { name: 'My Game', device: 'tablet' } ) ).results[ 0 ].error, /in use by "someone"/ );
		fs.writeFileSync( lock, JSON.stringify( { holder: 'someone', expires: new Date( Date.now() - 6e4 ).toISOString() } ) );
		assert.equal( ( await A.install( { name: 'My Game', device: 'tablet' } ) ).ok, true, 'an expired lock still blocks' );
		setAdb( { devices: [ tablet ], install: 'Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: signatures do not match]' } );
		assert.match( ( await A.install( { name: 'My Game', device: 'tablet' } ) ).results[ 0 ].error, /signed with another key/ );
		setAdb( { devices: [ { ...phone, state: 'unauthorized' } ] } );
		assert.match( ( await A.install( { name: 'My Game', device: 'phone' } ) ).error, /unauthorized.*allow USB debugging/ );
		assert.match( ( await A.install( { name: 'My Game', device: 'emulator; reboot' } ) ).error, /phone, tablet or all/ );

	}
	console.log( 'ok android' );

} finally { fs.rmSync( dir, { recursive: true, force: true } ); }
