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

	for ( const d of docs ) {

		d.nameW = new Set( nameWords( d.name.replace( /^TSL: /, '' ) ) );
		d.lower = d.name.toLowerCase().replace( /^tsl: /, '' );
		const tf = new Map();
		for ( const w of words( d.text.slice( 0, 20000 ) ) ) tf.set( w, ( tf.get( w ) || 0 ) + 1 );
		d.tf = tf;

	}

	return docs;

}

export function searchDocs( docs, query, limit = 6 ) {

	const q = String( query || '' ).trim();
	const qw = words( q );
	const exact = q.toLowerCase().replace( /\s+/g, '' );
	const scored = [];
	for ( const d of docs ) {

		let s = 0;
		if ( d.lower === exact || d.lower.replace( /\s+/g, '' ) === exact ) s += 100;
		for ( const w of qw ) {

			if ( d.nameW.has( w ) ) s += 12;
			else if ( d.lower.includes( w ) ) s += 6;
			const n = d.tf.get( w ) || 0;
			if ( n ) s += Math.min( 6, 1 + Math.log2( n ) );

		}

		if ( s > 0 ) scored.push( [ s - d.name.length * 0.02, d ] );

	}

	return scored.sort( ( a, b ) => b[ 0 ] - a[ 0 ] ).slice( 0, limit ).map( ( [ , d ] ) => d );

}

export function getDoc( docs, name ) {

	const n = String( name || '' ).toLowerCase().replace( /^tsl:\s*/, '' );
	return docs.find( ( d ) => d.name.toLowerCase() === String( name || '' ).toLowerCase() ) ||
		docs.find( ( d ) => d.lower === n ) || null;

}

/** A page cut to fit: intro and code example, then the blocks that match `focus`, then the other headings. */
export function trimDoc( doc, focus = '', max = 5000 ) {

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
