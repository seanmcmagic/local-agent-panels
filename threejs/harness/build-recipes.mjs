#!/usr/bin/env node
// Build the official-examples recipe set and the manual text from a three.js checkout (MIT, three.js authors).
//
//   git clone --depth 1 --branch r188 --filter=blob:none --sparse https://github.com/mrdoob/three.js.git three-r188
//   git -C three-r188 sparse-checkout set --no-cone '/examples/*.html' '/manual/pages/**'
//   node harness/build-recipes.mjs <path to three-r188>
//
// Writes, next to the bundled docs (no dependencies, same style as docs-search.mjs):
//   vendor/three/examples/<name>.js   the example's module script, with a header: title, add-ons used, assets it loads
//   vendor/three/manual/<name>.md     each manual page as plain text with its code blocks
//   vendor/three/addons/index.json    every add-on file this panel ships (what scripts can import)
// WebGPU examples (webgpu_*, or any that import three/webgpu or three/tsl) are left out: the panel draws with WebGLRenderer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const SRC = process.argv[ 2 ];
if ( ! SRC || ! fs.existsSync( path.join( SRC, 'examples' ) ) ) { console.error( 'usage: node harness/build-recipes.mjs <three.js checkout>' ); process.exit( 1 ); }

const decode = ( s ) => s.replace( /&lt;/g, '<' ).replace( /&gt;/g, '>' ).replace( /&quot;/g, '"' ).replace( /&#39;/g, "'" ).replace( /&nbsp;/g, ' ' ).replace( /&amp;/g, '&' );
const strip = ( s ) => decode( s.replace( /<[^>]+>/g, '' ) ).replace( /[ \t]+/g, ' ' ).trim();
const dedent = ( s ) => { const lines = s.replace( /^\s*\n/, '' ).replace( /\s+$/, '' ).split( '\n' ); const ind = Math.min( ...lines.filter( ( l ) => l.trim() ).map( ( l ) => l.match( /^\s*/ )[ 0 ].length ) ); return lines.map( ( l ) => l.slice( ind ) ).join( '\n' ); };

// ---------------------------------------------------------------- examples
const exDir = path.join( ROOT, 'vendor', 'three', 'examples' );
fs.rmSync( exDir, { recursive: true, force: true } );
fs.mkdirSync( exDir, { recursive: true } );
let kept = 0, skipped = 0, bytes = 0;
for ( const f of fs.readdirSync( path.join( SRC, 'examples' ) ).filter( ( f ) => f.endsWith( '.html' ) && f !== 'index.html' ) ) {

	const html = fs.readFileSync( path.join( SRC, 'examples', f ), 'utf8' );
	const name = f.replace( /\.html$/, '' );
	const scripts = [ ...html.matchAll( /<script type="module">([\s\S]*?)<\/script>/g ) ].map( ( m ) => m[ 1 ] );
	const code = scripts.join( '\n\n' );
	if ( name.startsWith( 'webgpu_' ) || /from\s*['"]three\/(webgpu|tsl)['"]/.test( code ) || ! code.trim() ) { skipped ++; continue; }
	const info = strip( ( html.match( /<div id="info"[^>]*>([\s\S]*?)<\/div>/ ) || [ , '' ] )[ 1 ] ).replace( /^three\.js\s*-?\s*/i, '' ).split( '\n' )[ 0 ].slice( 0, 160 );
	const title = strip( ( html.match( /<title>([\s\S]*?)<\/title>/ ) || [ , name ] )[ 1 ] ).replace( /^three\.js\s*-?\s*/i, '' );
	const addons = [ ...new Set( [ ...code.matchAll( /from\s*['"]three\/addons\/([^'"]+)['"]/g ) ].map( ( m ) => m[ 1 ] ) ) ];
	const assets = [ ...new Set( [ ...code.matchAll( /['"`]((?:\.\/)?(?:textures|models|sounds|fonts|files|luts|materialx)\/[^'"`]+)['"`]/g ) ].map( ( m ) => m[ 1 ] ) ) ].slice( 0, 12 );
	const head = [
		`// three.js r188 official example: ${ name }  (https://threejs.org/examples/#${ name }, MIT, three.js authors)`,
		`// ${ title }${ info && info.toLowerCase() !== title.toLowerCase() ? ' | ' + info : '' }`,
		addons.length ? `// Add-ons: ${ addons.join( ', ' ) }` : '// Add-ons: none',
		assets.length ? `// Loads files this panel does not ship (use your own shapes or game.font/game.waterNormals instead): ${ assets.join( ', ' ) }` : null,
	].filter( Boolean ).join( '\n' );
	const out = head + '\n\n' + dedent( code ) + '\n';
	fs.writeFileSync( path.join( exDir, name + '.js' ), out );
	kept ++; bytes += out.length;

}

fs.copyFileSync( path.join( ROOT, 'vendor', 'three', 'LICENSE' ), path.join( exDir, 'LICENSE' ) );
console.log( `examples: ${ kept } kept, ${ skipped } WebGPU-only left out, ${ ( bytes / 1e6 ).toFixed( 2 ) } MB` );

// ---------------------------------------------------------------- manual
const manDir = path.join( ROOT, 'vendor', 'three', 'manual' );
fs.rmSync( manDir, { recursive: true, force: true } );
fs.mkdirSync( manDir, { recursive: true } );
let pages = 0, mbytes = 0;
const pagesDir = path.join( SRC, 'manual', 'pages' );
if ( fs.existsSync( pagesDir ) ) for ( const f of fs.readdirSync( pagesDir ).filter( ( f ) => f.endsWith( '.html' ) ) ) {

	const html = fs.readFileSync( path.join( pagesDir, f ), 'utf8' );
	const name = f.replace( /\.html$/, '' );
	const title = strip( ( html.match( /<h1>([\s\S]*?)<\/h1>/ ) || html.match( /<title>([\s\S]*?)<\/title>/ ) || [ , name ] )[ 1 ] );
	let body = ( html.match( /<div class="lesson-main">([\s\S]*)<\/div>\s*<\/div>\s*<\/div>/ ) || [ , html ] )[ 1 ];
	const codes = [];
	body = body.replace( /<pre[^>]*>([\s\S]*?)<\/pre>/g, ( m, c ) => { codes.push( dedent( decode( c.replace( /<[^>]+>/g, '' ) ) ) ); return `\n@@CODE${ codes.length - 1 }@@\n`; } );
	body = body.replace( /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/g, ( m, n, t ) => `\n${ '#'.repeat( + n + 1 ) } ${ strip( t ) }\n` )
		.replace( /<li[^>]*>/g, '\n- ' ).replace( /<\/p>|<br\s*\/?>/g, '\n' ).replace( /<code>([\s\S]*?)<\/code>/g, '`$1`' )
		.replace( /<(object|iframe|script|style)[\s\S]*?<\/\1>/g, '' );
	body = decode( body.replace( /<[^>]+>/g, '' ) ).split( '\n' ).map( ( l ) => l.trim() ).join( '\n' ).replace( /\n{3,}/g, '\n\n' ).trim();
	body = body.replace( /@@CODE(\d+)@@/g, ( m, i ) => '```js\n' + codes[ + i ] + '\n```' );
	const out = `# ${ title }\n\n(three.js r188 manual: https://threejs.org/manual/#en/${ name }, MIT, three.js authors)\n\n${ body }\n`;
	fs.writeFileSync( path.join( manDir, name + '.md' ), out );
	pages ++; mbytes += out.length;

}

console.log( `manual: ${ pages } pages, ${ ( mbytes / 1e6 ).toFixed( 2 ) } MB` );

// ---------------------------------------------------------------- add-on list
const addDir = path.join( ROOT, 'vendor', 'three', 'addons' );
const walk = ( d ) => fs.readdirSync( d, { withFileTypes: true } ).flatMap( ( e ) => e.isDirectory() ? walk( path.join( d, e.name ) ) : [ path.join( d, e.name ) ] );
const files = walk( addDir ).map( ( f ) => path.relative( addDir, f ).replace( /\\/g, '/' ) ).filter( ( f ) => f.endsWith( '.js' ) && ! /three\/(webgpu|tsl)/.test( fs.readFileSync( path.join( addDir, f ), 'utf8' ) ) ).sort(); // WebGPU/TSL add-ons are shipped for ?renderer=webgpu only
fs.writeFileSync( path.join( addDir, 'index.json' ), JSON.stringify( { revision: 'r188', note: 'WebGL add-ons from three.js r188 examples/jsm (MIT). Files that need three/webgpu or three/tsl, and the ones that load code from a CDN (TTFLoader, demuxer_mp4, AmmoPhysics, JoltPhysics), are left out.', files }, null, '\t' ) + '\n' );
console.log( `add-ons: ${ files.length } files listed` );
