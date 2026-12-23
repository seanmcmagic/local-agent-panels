// Android apps (optional): turn a game this panel exported into an .apk, and put it on a phone or tablet the user has
// connected. Needs the Android SDK (build-tools, one platform, platform-tools) and a JDK, which the user installs; without
// them, or with the switch off, the tool does not exist and nothing else changes. No Gradle: aapt2, javac, d8, zipalign
// and apksigner are run directly.
//
// What the model can and cannot do here: it names a game and a device, nothing else. It never passes a file path, a
// package name or a command. Only exports/<name>.html can be packed; only a package this module built, under
// com.threejspanel.*, can be installed or opened; nothing on the device is ever removed. The app asks for no permissions,
// so a game in it cannot reach the internet. Programs are started with an argument array.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFile } from './sculta.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const WIN = process.platform === 'win32', exe = ( n ) => n + ( WIN ? '.exe' : '' );
export const PREFIX = 'com.threejspanel.';
export const slugOf = ( s ) => String( s || '' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 60 ) || 'game'; // same rule as /api/export
export const packageOf = ( slug ) => PREFIX + 'g' + slugOf( slug ).replace( /-/g, '' );
const isFile = ( f ) => { try { return fs.statSync( f ).isFile(); } catch { return false; } };
const byVersion = ( a, b ) => a.localeCompare( b, 'en', { numeric: true } );
const list = ( d ) => { try { return fs.readdirSync( d ).sort( byVersion ); } catch { return []; } };
const xml = ( s ) => String( s ).replace( /[\u0000-\u001f]/g, ' ' ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' );
// in strings.xml a quote or backslash needs a backslash, and a leading @ or ? would be read as a resource name
export const resString = ( s ) => xml( s ).replace( /\\/g, '\\\\' ).replace( /'/g, "\\'" ).replace( /"/g, '\\"' ).replace( /^([@?])/, '\\$1' );

/** Find the SDK and JDK. Returns { ok, missing[], ...paths }. */
export function findToolchain( cfg = {}, env = process.env, home = os.homedir() ) {

	const sdks = [ cfg.sdk, env.ANDROID_HOME, env.ANDROID_SDK_ROOT, WIN ? path.join( home, 'AppData/Local/Android/Sdk' ) : path.join( home, process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk' ) ].filter( Boolean );
	const sdk = sdks.find( ( d ) => fs.existsSync( path.join( d, 'build-tools' ) ) ) || null;
	const bt = sdk && list( path.join( sdk, 'build-tools' ) ).reverse().map( ( v ) => path.join( sdk, 'build-tools', v ) ).find( ( d ) => isFile( path.join( d, exe( 'aapt2' ) ) ) && isFile( path.join( d, 'lib', 'd8.jar' ) ) );
	const platform = sdk && list( path.join( sdk, 'platforms' ) ).reverse().map( ( v ) => path.join( sdk, 'platforms', v, 'android.jar' ) ).find( isFile );
	const near = sdk ? path.join( sdk, '..', 'jdk' ) : null; // a JDK unpacked next to the SDK
	const jdks = [ cfg.jdk, env.JAVA_HOME, ...( near ? list( near ).reverse().map( ( v ) => path.join( near, v ) ) : [] ), WIN ? 'C:/Program Files/Android/Android Studio/jbr' : '/Applications/Android Studio.app/Contents/jbr/Contents/Home' ].filter( Boolean );
	const jdk = jdks.find( ( d ) => isFile( path.join( d, 'bin', exe( 'javac' ) ) ) ) || null;
	const adb = sdk && isFile( path.join( sdk, 'platform-tools', exe( 'adb' ) ) ) ? path.join( sdk, 'platform-tools', exe( 'adb' ) ) : null;
	const missing = [ ! sdk && 'the Android SDK', sdk && ! bt && 'SDK build-tools', sdk && ! platform && 'an SDK platform', ! jdk && 'a JDK' ].filter( Boolean );
	return { ok: ! missing.length, missing, sdk, bt, platform, jdk, adb };

}

// The page side of PadNative: used only when the WebView itself reports no pad 1.5 s after the app has seen one.
const PAD_SHIM = `<script>(()=>{const N=window.PadNative;if(!N)return;const real=navigator.getGamepads?navigator.getGamepads.bind(navigator):()=>[];let used=false;
Object.defineProperty(navigator,'getGamepads',{configurable:true,value(){const r=[...real()];if(r.some(p=>p&&p.connected)){if(used)N.use(used=false);return r;}
let s=null;try{s=JSON.parse(N.state());}catch{}if(!s||Date.now()-s.since<1500)return r;if(!used)N.use(used=true);
return[{id:'Gamepad',index:0,connected:true,mapping:'standard',timestamp:performance.now(),axes:s.axes,buttons:s.buttons.map(v=>({pressed:v>.12,touched:v>.12,value:v}))},null,null,null];}});})();</script>`;

const manifest = ( pkg, code, orientation ) => `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${ pkg }" android:versionCode="${ code }" android:versionName="1.0">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35" />
  <uses-feature android:name="android.hardware.gamepad" android:required="false" />
  <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
  <application android:label="@string/app_name" android:icon="@mipmap/ic_launcher" android:hardwareAccelerated="true" android:largeHeap="true" android:isGame="true" android:theme="@android:style/Theme.Material.NoActionBar.Fullscreen">
    <activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTask" android:screenOrientation="${ orientation }"
      android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden|navigation|uiMode|density">
      <intent-filter><action android:name="android.intent.action.MAIN" /><category android:name="android.intent.category.LAUNCHER" /></intent-filter>
    </activity>
  </application>
</manifest>`;

/** What each connected device is, from adb's own answers. Watches, TVs and emulators are left out. */
export function describeDevice( serial, props ) {

	const kind = /watch|tv/i.test( props.characteristics ) ? null : /tablet/i.test( props.characteristics ) || props.smallestDp >= 600 ? 'tablet' : 'phone';
	return { serial, kind, name: [ props.brand, props.model ].filter( Boolean ).join( ' ' ) || serial };

}

export function createAndroid( { data, exportsDir, env = process.env, log = () => {} } ) {

	const file = path.join( data, 'android.local.json' ), out = path.join( data, 'android' );
	const cfg = () => { try { return JSON.parse( fs.readFileSync( file, 'utf8' ) ); } catch { return {}; } };
	const tools = () => ( env.THREEJS_ANDROID === 'off' ? { ok: false, missing: [ 'nothing (switched off)' ] } : findToolchain( cfg(), env ) );
	const builtFile = path.join( out, 'built.json' ), built = () => { try { return JSON.parse( fs.readFileSync( builtFile, 'utf8' ) ); } catch { return {}; } };
	let busy = false;

	const adb = async ( args, timeout = 20000 ) => {

		const t = tools();
		if ( ! t.adb ) throw new Error( 'adb was not found (Android SDK platform-tools).' );
		return runFile( env.THREEJS_ADB_SCRIPT ? process.execPath : t.adb, env.THREEJS_ADB_SCRIPT ? [ env.THREEJS_ADB_SCRIPT, ...args ] : args, { timeout } ); // the script stands in for adb in tests

	};

	async function devices() {

		const r = await adb( [ 'devices' ] ), rows = r.stdout.split( /\r?\n/ ).slice( 1 ).map( ( l ) => l.trim().split( /\s+/ ) ).filter( ( c ) => c.length > 1 );
		const found = [], notReady = rows.filter( ( c ) => c[ 1 ] !== 'device' ).map( ( c ) => c[ 1 ] );
		for ( const [ serial, state ] of rows ) {

			if ( state !== 'device' ) continue;
			const sh = async ( ...a ) => ( await adb( [ '-s', serial, 'shell', ...a ] ) ).stdout.trim();
			const [ characteristics, brand, model, size, density ] = [ await sh( 'getprop', 'ro.build.characteristics' ), await sh( 'getprop', 'ro.product.brand' ), await sh( 'getprop', 'ro.product.model' ), await sh( 'wm', 'size' ), await sh( 'wm', 'density' ) ];
			const px = ( size.match( /(\d+)x(\d+)/ ) || [] ).slice( 1 ).map( Number ), dpi = Number( ( density.match( /(\d+)\s*$/ ) || [] )[ 1 ] ) || 420;
			const d = describeDevice( serial, { characteristics, brand, model, smallestDp: px.length ? Math.min( ...px ) * 160 / dpi : 0 } );
			if ( d.kind && ! found.some( ( f ) => f.name === d.name && f.kind === d.kind ) ) found.push( d ); // the same device over USB and Wi-Fi counts once

		}

		return { devices: found, notReady };

	}

	async function build( { name, title, icon, orientation } ) {

		const t = tools();
		if ( ! t.ok ) return { ok: false, error: 'Android apps need ' + t.missing.join( ', ' ) + '.' };
		if ( busy ) return { ok: false, error: 'Another app is being built. Try again when it is done.' };
		const slug = slugOf( name ), html = path.join( exportsDir, slug + '.html' ), pkg = packageOf( slug );
		if ( ! isFile( html ) ) return { ok: false, error: 'Export the game first.' };
		const png = Buffer.from( String( icon || '' ).replace( /^data:image\/png;base64,/, '' ), 'base64' );
		busy = true;
		const w = fs.mkdtempSync( path.join( os.tmpdir(), 'panel-apk-' ) ), at = ( ...p ) => path.join( w, ...p );
		try {

			for ( const d of [ 'res/values', 'res/mipmap-xxxhdpi', 'java', 'assets', 'gen', 'classes', 'dex' ] ) fs.mkdirSync( at( d ), { recursive: true } );
			fs.writeFileSync( at( 'AndroidManifest.xml' ), manifest( pkg, Math.floor( Date.now() / 1000 ), orientation === 'any' ? 'fullSensor' : orientation === 'portrait' ? 'sensorPortrait' : 'sensorLandscape' ) );
			fs.writeFileSync( at( 'res/values/strings.xml' ), `<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="app_name">${ resString( String( title || slug ).slice( 0, 40 ) ) }</string></resources>` );
			fs.writeFileSync( at( 'res/mipmap-xxxhdpi/ic_launcher.png' ), png.subarray( 1, 4 ).toString() === 'PNG' && png.length < 2e6 ? png : fs.readFileSync( path.join( HERE, 'android', 'icon.png' ) ) );
			fs.writeFileSync( at( 'java/MainActivity.java' ), fs.readFileSync( path.join( HERE, 'android', 'MainActivity.java' ), 'utf8' ).replace( 'PACKAGE_NAME', pkg ) );
			const page = fs.readFileSync( html, 'utf8' ), head = page.match( /<head[^>]*>/i );
			fs.writeFileSync( at( 'assets/game.html' ), head ? page.replace( head[ 0 ], () => head[ 0 ] + PAD_SHIM ) : PAD_SHIM + page );
			fs.mkdirSync( out, { recursive: true } );
			const java = path.join( t.jdk, 'bin', exe( 'java' ) ), bin = ( n ) => path.join( t.jdk, 'bin', exe( n ) ), key = path.join( out, 'panel-games.keystore' );
			const step = async ( what, prog, args ) => { const r = await runFile( prog, args, { cwd: w, timeout: 180000 } ); if ( r.code !== 0 ) throw new Error( `${ what } failed: ${ ( r.stderr || r.stdout || r.error || '' ).trim().slice( - 600 ) }` ); };
			await step( 'resources', path.join( t.bt, exe( 'aapt2' ) ), [ 'compile', '--dir', at( 'res' ), '-o', at( 'res.zip' ) ] );
			await step( 'packing', path.join( t.bt, exe( 'aapt2' ) ), [ 'link', '-o', at( 'base.apk' ), '-I', t.platform, '--manifest', at( 'AndroidManifest.xml' ), '-A', at( 'assets' ), at( 'res.zip' ) ] );
			await step( 'compiling', bin( 'javac' ), [ '-encoding', 'UTF-8', '--release', '11', '-Xlint:-options', '-classpath', t.platform, '-d', at( 'classes' ), at( 'java/MainActivity.java' ) ] );
			const classes = fs.readdirSync( at( 'classes' ), { recursive: true } ).filter( ( f ) => f.endsWith( '.class' ) ).map( ( f ) => at( 'classes', f ) );
			await step( 'converting', java, [ '-cp', path.join( t.bt, 'lib', 'd8.jar' ), 'com.android.tools.r8.D8', '--lib', t.platform, '--min-api', '26', '--output', at( 'dex' ), ...classes ] );
			await step( 'adding the code', bin( 'jar' ), [ 'uf', at( 'base.apk' ), '-C', at( 'dex' ), 'classes.dex' ] );
			await step( 'aligning', path.join( t.bt, exe( 'zipalign' ) ), [ '-f', '4', at( 'base.apk' ), at( 'aligned.apk' ) ] );
			// one key for every game, made once: Android only updates an app signed with the same key (losing it loses the saves)
			if ( ! isFile( key ) ) await step( 'making the signing key', bin( 'keytool' ), [ '-genkeypair', '-keystore', key, '-storepass', 'android', '-keypass', 'android', '-alias', 'panel', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=three.js panel games' ] );
			const apk = path.join( out, slug + '.apk' ), signer = path.join( t.bt, 'lib', 'apksigner.jar' );
			await step( 'signing', java, [ '-jar', signer, 'sign', '--ks', key, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--ks-key-alias', 'panel', '--out', apk, at( 'aligned.apk' ) ] );
			await step( 'checking the signature', java, [ '-jar', signer, 'verify', apk ] );
			fs.writeFileSync( builtFile, JSON.stringify( { ...built(), [ slug ]: { title: String( title || slug ).slice( 0, 40 ), pkg, when: new Date().toISOString() } }, null, 1 ) );
			log( `android: built ${ slug }.apk` );
			return { ok: true, name: slug, app: pkg, file: apk, mb: + ( fs.statSync( apk ).size / 1e6 ).toFixed( 1 ) };

		} catch ( e ) { return { ok: false, error: e.message }; } finally { busy = false; try { fs.rmSync( w, { recursive: true, force: true } ); } catch { /* a scanner may hold a file */ } }

	}

	/** A lock file another program on this PC may hold while it drives the tablet (optional: "lockFile" in android.local.json). */
	const heldBy = () => { try { const l = JSON.parse( fs.readFileSync( cfg().lockFile, 'utf8' ) ); return Date.parse( l.expires ) > Date.now() ? l.holder : null; } catch { return null; } };

	async function install( { name, device, open = true } ) {

		const slug = slugOf( name ), b = built()[ slug ], apk = path.join( out, slug + '.apk' );
		if ( ! b || ! isFile( apk ) || b.pkg !== packageOf( slug ) ) return { ok: false, error: `No app called "${ slug }" has been built here. Build it first.` };
		if ( ! [ 'phone', 'tablet', 'all' ].includes( device ) ) return { ok: false, error: 'device must be phone, tablet or all' };
		const { devices: found, notReady } = await devices(), to = found.filter( ( d ) => device === 'all' || d.kind === device );
		if ( ! to.length ) return { ok: false, error: `No ${ device === 'all' ? 'phone or tablet' : device } is connected.` + ( notReady.length ? ` One device is "${ notReady[ 0 ] }": the user has to unlock it and allow USB debugging.` : ' The user has to plug it in (or turn on wireless debugging).' ), connected: found.map( ( d ) => `${ d.kind }: ${ d.name }` ) };
		const results = [];
		for ( const d of to ) {

			const who = d.kind === 'tablet' ? heldBy() : null, row = { device: d.kind, name: d.name };
			results.push( row );
			if ( who ) { Object.assign( row, { ok: false, error: `The tablet is in use by "${ who }". Try again later.` } ); continue; }
			const r = await adb( [ '-s', d.serial, 'install', '-r', apk ], 180000 ), said = ( r.stdout + '\n' + r.stderr ).trim();
			if ( ! /^Success/m.test( said ) ) { Object.assign( row, { ok: false, error: /INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test( said ) ? 'An app with this name, signed with another key, is already there. The user has to remove it on the device; its saves go with it.' : said.slice( - 300 ) || r.error || 'install failed' } ); continue; }
			Object.assign( row, { ok: /package:/.test( ( await adb( [ '-s', d.serial, 'shell', 'pm', 'path', b.pkg ] ) ).stdout ), installed: b.title } );
			if ( open && row.ok ) { const s = await adb( [ '-s', d.serial, 'shell', 'am', 'start', '-n', `${ b.pkg }/.MainActivity` ] ); row.opened = ! /Error/i.test( s.stdout + s.stderr ); }

		}

		return { ok: results.every( ( r ) => r.ok ), results };

	}

	/** The user's switch in Settings. Off until they turn it on. */
	const allow = ( on ) => { fs.mkdirSync( data, { recursive: true } ); fs.writeFileSync( file, JSON.stringify( { ...cfg(), on: on === true }, null, 1 ) ); };

	return { allow, status: () => { const t = tools(); return { available: t.ok, missing: t.missing, install: !! t.adb, on: env.THREEJS_ANDROID !== 'off' && cfg().on === true, folder: out }; }, devices, build, install };

}

export async function handleAndroid( android, req, res, url, { send, readBody, local } ) {

	const p = url.pathname;
	if ( ! local( req ) ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( p === '/api/android' && req.method === 'GET' ) return send( res, 200, android.status() );
	if ( req.method !== 'POST' ) return send( res, 405, { error: 'POST only' } );
	if ( req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
	const b = JSON.parse( String( await readBody( req, 4 * 1024 * 1024 ) ) || '{}' );
	if ( p === '/api/android/allow' ) { android.allow( b.on ); return send( res, 200, android.status() ); }
	if ( ! android.status().on ) return send( res, 200, { ok: false, error: 'Android apps are switched off in Settings.' } );
	try {

		if ( p === '/api/android/devices' ) { const d = await android.devices(); return send( res, 200, { ok: true, devices: d.devices.map( ( { kind, name } ) => ( { kind, name } ) ), not_ready: d.notReady } ); }
		if ( p === '/api/android/build' ) return send( res, 200, await android.build( b ) );
		if ( p === '/api/android/install' ) return send( res, 200, await android.install( b ) );

	} catch ( e ) { return send( res, 200, { ok: false, error: e.message } ); }
	return send( res, 404, { error: 'not found' } );

}
