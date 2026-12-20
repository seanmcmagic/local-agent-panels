// Drops dataset scenes whose text would stop a release, then packs the reference scenes.
//   node harness/dataset/filter_leaks.mjs [--leaks <build_public.py>] [--dir datasets/ccore] [--refs data/ccore/ref]
// Patterns: release.mjs's LEAKS, plus (with --leaks) the desktop release's Python list, read at run time so it never
// lands in the repo. Every kept string of a row (id, title, domain, prompt) AND its reference HTML is checked; a hit drops
// the row, its thumbnail and its reference. Prints the count and ids (never the matched words).
// Then the kept references are packed into ref/<domain>.json.gz ({ id: html }), which the server inflates on demand.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const arg = ( n, d ) => { const i = process.argv.indexOf( '--' + n ); return i > 0 ? process.argv[ i + 1 ] : d; };
const dir = path.resolve( arg( 'dir', path.join( ROOT, 'datasets', 'ccore' ) ) );
const refs = path.resolve( arg( 'refs', path.join( ROOT, 'data', 'ccore', 'ref' ) ) );

const src = fs.readFileSync( path.join( ROOT, 'release.mjs' ), 'utf8' );
const LEAKS = [ ...( 0, eval )( src.match( /const LEAKS = (\[[\s\S]*?\n\]);/ )[ 1 ] ) ];
const py = arg( 'leaks' );
if ( py ) {

	const code = "import json,sys\nb=open(sys.argv[1],encoding='utf-8').read()\nexec(b[b.index('LEAKS = ['):b.index('# (path regex')])\nprint(json.dumps(LEAKS))";
	const list = JSON.parse( execFileSync( process.env.PYTHON || 'python', [ '-I', '-c', code, py ], { encoding: 'utf8' } ) );
	for ( const p of list ) LEAKS.push( new RegExp( p.replace( /^\(\?i\)/, '' ), 'i' ) );
	console.error( `release list: ${ list.length } patterns` );

}

const file = path.join( dir, 'index.json' );
const data = JSON.parse( fs.readFileSync( file, 'utf8' ) );
const dropped = [];
const refOf = ( id ) => { const f = path.join( refs, id + '.html' ); return fs.existsSync( f ) ? fs.readFileSync( f, 'utf8' ) : null; };
data.scenes = data.scenes.filter( ( e ) => {

	delete e.original; // the reworded prompt is enough; the original only repeats the "single HTML file" wrapper
	const html = refOf( e.id );
	const text = [ e.id, e.title, e.domain, e.prompt, html || '' ].join( '\n' );
	if ( ! LEAKS.some( ( r ) => r.test( text ) ) ) { e.ref = !! html; return true; }
	dropped.push( e.id );
	fs.rmSync( path.join( dir, 'thumb', e.id + '.webp' ), { force: true } );
	return false;

} );

// Pack the references: one gzip shard per domain.
fs.rmSync( path.join( dir, 'ref' ), { recursive: true, force: true } );
fs.mkdirSync( path.join( dir, 'ref' ), { recursive: true } );
const shards = {};
for ( const e of data.scenes ) if ( e.ref ) ( shards[ e.domain ] ??= {} )[ e.id ] = refOf( e.id );
let packed = 0;
for ( const [ dom, m ] of Object.entries( shards ) ) {

	const gz = zlib.gzipSync( JSON.stringify( m ), { level: 9 } );
	fs.writeFileSync( path.join( dir, 'ref', dom + '.json.gz' ), gz ); packed += gz.length;

}
data.meta.count = data.scenes.length;
data.meta.dropped = dropped.length;
data.meta.refs = 'ref/<domain>.json.gz';
fs.writeFileSync( file, JSON.stringify( data ) );
console.log( JSON.stringify( { kept: data.scenes.length, dropped: dropped.length, ids: dropped, ref_shards: Object.keys( shards ).length, ref_mb: + ( packed / 1048576 ).toFixed( 1 ) } ) );
