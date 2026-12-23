// Stands in for adb in tests/android.test.mjs. FAKE_ADB = a JSON file { devices, install }; every call is logged next to it.
import fs from 'node:fs';
const a = process.argv.slice( 2 ), cfg = JSON.parse( fs.readFileSync( process.env.FAKE_ADB, 'utf8' ) );
fs.appendFileSync( process.env.FAKE_ADB + '.log', JSON.stringify( a ) + '\n' );
if ( a[ 0 ] === 'devices' ) console.log( 'List of devices attached\n' + cfg.devices.map( ( d ) => d.serial + '\t' + ( d.state || 'device' ) ).join( '\n' ) + '\n' );
else {

	const d = cfg.devices.find( ( x ) => x.serial === a[ 1 ] ), c = a.slice( 2 ).join( ' ' );
	if ( c.startsWith( 'install' ) ) console.log( cfg.install || 'Performing Streamed Install\nSuccess' );
	else if ( c.includes( 'characteristics' ) ) console.log( d.characteristics || 'default' );
	else if ( c.includes( 'product.brand' ) ) console.log( d.brand || 'Brand' );
	else if ( c.includes( 'product.model' ) ) console.log( d.model || 'Model' );
	else if ( c.includes( 'wm size' ) ) console.log( 'Physical size: ' + ( d.size || '1080x2400' ) );
	else if ( c.includes( 'wm density' ) ) console.log( 'Physical density: ' + ( d.dpi || 420 ) );
	else if ( c.includes( 'pm path' ) ) console.log( 'package:/data/app/x/base.apk' );
	else if ( c.includes( 'am start' ) ) console.log( 'Starting: Intent' );

}
