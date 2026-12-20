// Search over the official three.js r187 docs (vendor/three/docs): the 760 per-class pages from
// threejs.org/docs/pages/*.html.md and the sections of threejs.org/docs/llms-full.txt (TSL reference and the
// "instructions for LLMs"). Loaded once, searched in memory, so the model gets one page or a short list,
// never the whole 4 MB. No dependencies.
import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set( 'a an the and or of to in on for with how do i is it by from as at be use using make what does three js threejs'.split( ' ' ) );
const words = ( s ) => String( s ).toLowerCase().split( /[^a-z0-9]+/ ).filter( ( w ) => w.length > 1 && ! STOP.has( w ) );
// split CamelCase names so "lathe" finds LatheGeometry and "node material" finds MeshStandardNodeMaterial
const nameWords = ( n ) => words( n.replace( /([a-z0-9])([A-Z])/g, '$1 $2' ).replace( /_/g, ' ' ) );

export function loadDocs( dir ) {

	const docs = [];
	const pages = path.join( dir, 'pages' );
	if ( fs.existsSync( pages ) ) for ( const f of fs.readdirSync( pages ) ) {

		if ( ! f.endsWith( '.md' ) ) continue;
		const text = fs.readFileSync( path.join( pages, f ), 'utf8' );
		const name = f.slice( 0, - 3 );
		const summary = ( text.split( '\n' ).find( ( l, i, a ) => i > 0 && l.trim() && ! l.startsWith( '#' ) && ! l.startsWith( '*' ) && a.slice( 0, i ).some( ( x ) => x.startsWith( '# ' ) ) ) || '' ).trim();
		docs.push( { name, kind: 'class', summary, text } );

	}

	const full = path.join( dir, 'llms-full.txt' );
	if ( fs.existsSync( full ) ) {

		const lines = fs.readFileSync( full, 'utf8' ).split( '\n' );
		let cur = null, top = 'three.js';
		const end = lines.findIndex( ( l ) => l.startsWith( '## Available Documentation' ) );
		for ( const l of ( end > 0 ? lines.slice( 0, end ) : lines ) ) {

			if ( l.startsWith( '# ' ) ) { top = l.slice( 2 ).trim(); continue; }
			if ( l.startsWith( '## ' ) ) {

				cur = { name: ( /TSL/.test( top ) ? 'TSL: ' : '' ) + l.slice( 3 ).trim(), kind: /TSL/.test( top ) ? 'tsl' : 'guide', summary: '', text: l + '\n' };
				docs.push( cur );
				continue;

			}

			if ( cur ) { cur.text += l + '\n'; if ( ! cur.summary && l.trim() && ! l.startsWith( '#' ) && ! l.startsWith( '`' ) ) cur.summary = l.trim().slice( 0, 160 ); }

		}

	}

	index( docs );
	// Add-on pages whose file this panel does not ship (WebGPU / TSL add-ons): say so and rank them last.
	const list = path.join( dir, '..', 'addons', 'index.json' );
	if ( fs.existsSync( list ) ) {

		const have = new Set( JSON.parse( fs.readFileSync( list, 'utf8' ) ).files );
		for ( const d of docs ) {

			const m = d.kind === 'class' && d.text.match( /from '(?:three\/addons|three\/examples\/jsm)\/([^']+)'/ );
			if ( m && ! have.has( m[ 1 ] ) ) { d.unavailable = true; d.summary = '[WebGPU only: not available in this panel] ' + d.summary; }

		}

	}

	return docs;

}

/**
 * The official r187 examples (vendor/three/examples/*.js, WebGL only, built by harness/build-recipes.mjs) and the
 * manual (vendor/three/manual/*.md) as extra pages: kind "example" and "manual".
 */
export function loadRecipes( threeDir ) {

	const out = [];
	const ex = path.join( threeDir, 'examples' );
	if ( fs.existsSync( ex ) ) for ( const f of fs.readdirSync( ex ) ) {

		if ( ! f.endsWith( '.js' ) ) continue;
		const text = fs.readFileSync( path.join( ex, f ), 'utf8' );
		const head = text.split( '\n' ).slice( 0, 4 );
		const title = ( head[ 1 ] || '' ).replace( /^\/\/\s*/, '' );
		const addons = ( head.find( ( l ) => l.startsWith( '// Add-ons:' ) ) || '' ).replace( '// Add-ons:', '' ).trim();
		out.push( { name: f.slice( 0, - 3 ), kind: 'example', summary: `${ title }${ addons && addons !== 'none' ? ' [' + addons.replace( /\.js/g, '' ).replace( /[a-z]+\//g, '' ) + ']' : '' }`, text } );

	}

	const man = path.join( threeDir, 'manual' );
	if ( fs.existsSync( man ) ) for ( const f of fs.readdirSync( man ) ) {

		if ( ! f.endsWith( '.md' ) ) continue;
		const text = fs.readFileSync( path.join( man, f ), 'utf8' );
		const title = ( text.match( /^# (.+)/ ) || [ , f ] )[ 1 ];
		const first = text.split( '\n' ).find( ( l, i ) => i > 3 && l.trim() && ! l.startsWith( '#' ) && ! l.startsWith( '(' ) ) || '';
		out.push( { name: 'manual: ' + f.slice( 0, - 3 ), kind: 'manual', summary: `${ title }: ${ first.slice( 0, 120 ) }`, text } );

	}

	index( out );
	return out;

}

function index( docs ) {

	for ( const d of docs ) {

		d.nameW = new Set( nameWords( d.name.replace( /^(TSL|manual): /, '' ).replace( /^(webgl|misc|css[23]d|webxr|physics|games|svg|webaudio)_/, '' ) ) );
		d.lower = d.name.toLowerCase().replace( /^(tsl|manual): /, '' );
		const tf = new Map();
		for ( const w of words( d.text.slice( 0, 20000 ) ) ) tf.set( w, ( tf.get( w ) || 0 ) + 1 );
		d.tf = tf;

	}

}

export function searchDocs( docs, query, limit = 6, kind = null ) {

	const q = String( query || '' ).trim();
	const qw = words( q );
	const exact = q.toLowerCase().replace( /\s+/g, '' );
	const scored = [];
	for ( const d of docs ) {

		if ( kind && kind !== 'all' && d.kind !== kind && ! ( kind === 'api' && ( d.kind === 'class' || d.kind === 'guide' || d.kind === 'tsl' ) ) ) continue;
		let s = 0;
		if ( d.lower === exact || d.lower.replace( /\s+/g, '' ) === exact ) s += 100;
		for ( const w of qw ) {

			if ( d.nameW.has( w ) ) s += 12;
			else if ( d.lower.includes( w ) ) s += 6;
			const n = d.tf.get( w ) || 0;
			if ( n ) s += Math.min( 6, 1 + Math.log2( n ) );

		}

		if ( d.unavailable ) s *= 0.4;
		if ( s > 0 ) scored.push( [ s - d.name.length * 0.02, d ] );

	}

	return scored.sort( ( a, b ) => b[ 0 ] - a[ 0 ] ).slice( 0, limit ).map( ( [ , d ] ) => d );

}

export function getDoc( docs, name ) {

	const n = String( name || '' ).toLowerCase().replace( /^(tsl|manual):\s*/, '' ).replace( /\.(js|html|md)$/, '' );
	return docs.find( ( d ) => d.name.toLowerCase() === String( name || '' ).toLowerCase() ) ||
		docs.find( ( d ) => d.lower === n ) || docs.find( ( d ) => d.kind === 'manual' && d.lower === n ) || null;

}

/** A page cut to fit: intro and code example, then the blocks that match `focus`, then the other headings. */
export function trimDoc( doc, focus = '', max = 5000 ) {

	if ( doc.kind === 'example' ) return trimExample( doc, focus, 6000 );
	if ( doc.kind === 'manual' ) return trimManual( doc, focus, 6000 );

	const blocks = doc.text.split( /\n(?=### )/ );
	const fw = words( focus );
	let out = blocks[ 0 ].slice( 0, 2600 );
	const rest = [], skipped = [];
	for ( const b of blocks.slice( 1 ) ) {

		const head = b.split( '\n' )[ 0 ].replace( /^### /, '' ).trim();
		const lw = b.toLowerCase();
		const hit = fw.length ? fw.reduce( ( n, w ) => n + ( lw.includes( w ) ? 1 : 0 ), 0 ) : 0;
		rest.push( { b, head, hit } );

	}

	for ( const r of rest.sort( ( a, b ) => b.hit - a.hit ) ) {

		if ( ( fw.length === 0 || r.hit > 0 ) && out.length + r.b.length < max ) out += '\n' + r.b;
		else skipped.push( r.head.replace( /\s*:.*$/, '' ).slice( 0, 40 ) );

	}

	if ( skipped.length ) out += `\n\n(Not shown: ${ skipped.slice( 0, 60 ).join( ', ' ) }${ skipped.length > 60 ? ', …' : '' }. Ask again with focus set to a name above to see it.)`;
	return out;

}

// How the panel runs example code: import lines work as they are inside run_js (they become game.addon calls).
const EXAMPLE_NOTE = `(Panel notes: paste the import lines as they are into run_js; they load the same add-on. Use the panel's scene, camera
and renderer instead of making new ones (no init(), no renderer.setAnimationLoop, no document.body.appendChild): put
per-frame code in onFrame((t, dt) => ...). For post-processing set game.composer = composer. renderer.setEffects() is not
available here (it needs a half-float renderer): use EffectComposer + RenderPass + your passes + OutputPass instead.
Save effects, sky, water and physics as a game script (run_js with script: "name") so they come back in play mode and exports.)`;

/** An example cut to fit: header and imports, then the functions that match `focus`, then the rest in order. */
function trimExample( doc, focus, max ) {

	const t = doc.text;
	const note = EXAMPLE_NOTE + ( /physics\/(Rapier|Ammo|Jolt)Physics/.test( t ) ? '\n(Physics: this example uses three\'s RapierPhysics/AmmoPhysics/JoltPhysics helper. In the panel use `const physics = await game.physics()` instead (guide "physics"): it steps only in play mode and resets on Stop; RapierPhysics keeps stepping on a timer, and Ammo and Jolt are not shipped.)' : '' );
	if ( t.length <= max ) return t + '\n' + note;
	const parts = t.split( /\n(?=(?:async )?function |class |const [\w$]+ = (?:async )?\()/ );
	const fw = words( focus );
	let out = parts[ 0 ].slice( 0, 3800 );
	const rest = parts.slice( 1 ).map( ( b, i ) => ( { b, i, name: ( b.match( /^(?:async )?(?:function|class|const)\s+([\w$]+)/ ) || [ , '?' ] )[ 1 ], hit: fw.reduce( ( n, w ) => n + ( b.toLowerCase().includes( w ) ? 1 : 0 ), 0 ) } ) );
	const skipped = [];
	for ( const r of [ ...rest ].sort( ( a, b ) => b.hit - a.hit || a.i - b.i ) ) {

		if ( out.length + r.b.length < max ) out += '\n' + r.b; else skipped.push( r.name );

	}

	if ( skipped.length ) out += `\n\n// (Not shown: ${ skipped.join( ', ' ) }. Ask again with focus set to one of these names.)`;
	return out + '\n' + note;

}

/** A manual page cut to fit: intro, then sections matching `focus`. */
function trimManual( doc, focus, max ) {

	const blocks = doc.text.split( /\n(?=#{2,4} )/ );
	if ( doc.text.length <= max ) return doc.text;
	const fw = words( focus );
	let out = blocks[ 0 ].slice( 0, 2000 );
	const skipped = [];
	const rest = blocks.slice( 1 ).map( ( b, i ) => ( { b, i, head: b.split( '\n' )[ 0 ].replace( /^#+ /, '' ), hit: fw.reduce( ( n, w ) => n + ( b.toLowerCase().includes( w ) ? 1 : 0 ), 0 ) } ) );
	const chosen = [];
	for ( const r of [ ...rest ].sort( ( a, b ) => b.hit - a.hit || a.i - b.i ) ) {

		if ( out.length + chosen.reduce( ( n, c ) => n + c.b.length, 0 ) + r.b.length < max ) chosen.push( r ); else skipped.push( r.head );

	}

	out += chosen.sort( ( a, b ) => a.i - b.i ).map( ( c ) => '\n' + c.b ).join( '' );
	if ( skipped.length ) out += `\n\n(Not shown: ${ skipped.slice( 0, 30 ).join( '; ' ) }. Ask again with focus set to a heading.)`;
	return out;

}
