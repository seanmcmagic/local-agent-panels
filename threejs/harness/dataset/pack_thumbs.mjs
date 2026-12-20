// Packs datasets/ccore/thumb/<id>.webp into one file per domain, thumb/<domain>.webp.bin (the WebP files back to back),
// and records each scene's [offset, length] in index.json as thumb_at. Thousands of small files made the portable app
// slow to start (it unpacks every file on each launch); 41 shards do not. Ids and file names stay readable in index.json.
//   node harness/dataset/pack_thumbs.mjs [datasets/ccore]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const dir = path.resolve( process.argv[ 2 ] || path.join( ROOT, 'datasets', 'ccore' ) );
const tdir = path.join( dir, 'thumb' );
const file = path.join( dir, 'index.json' );
const data = JSON.parse( fs.readFileSync( file, 'utf8' ) );
const loose = ( id ) => path.join( tdir, id + '.webp' );
const byDomain = {};
for ( const e of data.scenes ) if ( fs.existsSync( loose( e.id ) ) ) ( byDomain[ e.domain ] ??= [] ).push( e );
if ( ! Object.keys( byDomain ).length ) { console.log( 'no loose thumbnails to pack' ); process.exit( 0 ); }
let total = 0, n = 0;
for ( const [ dom, list ] of Object.entries( byDomain ) ) {

	const parts = [];
	let off = 0;
	for ( const e of list ) {

		const b = fs.readFileSync( loose( e.id ) );
		e.thumb = true; e.thumb_file = `thumb/${ dom }.webp.bin`; e.thumb_at = [ off, b.length ];
		parts.push( b ); off += b.length; n ++;

	}
	fs.writeFileSync( path.join( tdir, dom + '.webp.bin' ), Buffer.concat( parts ) );
	total += off;

}
for ( const e of data.scenes ) { if ( ! e.thumb_at ) e.thumb = false; if ( fs.existsSync( loose( e.id ) ) ) fs.rmSync( loose( e.id ) ); }
data.meta.thumbs = 'thumb/<domain>.webp.bin, scene.thumb_at = [offset, length]';
fs.writeFileSync( file, JSON.stringify( data ) );
console.log( JSON.stringify( { packed: n, shards: Object.keys( byDomain ).length, mb: + ( total / 1048576 ).toFixed( 1 ), left: fs.readdirSync( tdir ).filter( ( f ) => f.endsWith( '.webp' ) ).length } ) );
