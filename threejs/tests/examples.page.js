// Worked examples (skills/example-*.md) run as tests: every example builds without an error and leaves nothing for
// the placement, scale and flicker checks to find. An example that drifts from the helpers fails here.
//   node harness/run.mjs --eval "(await import('/tests/examples.page.js')).testExamples()"
import { buildTools, runCode, sceneChecks } from '/js/tools.js';

export async function testExamples( only = null ) {

	const vp = window.__vp, out = {}, bad = [];
	const look = buildTools( vp, {} ).find( ( t ) => t.name === 'look' );
	const names = ( await ( await fetch( '/api/skills' ) ).json() ).skills.map( ( s ) => s.name ).filter( ( n ) => n.startsWith( 'example-' ) && ( ! only || n === only ) );
	if ( ! only && names.length < 3 ) throw new Error( 'worked examples missing: ' + names );
	for ( const name of names ) {

		const g = await ( await fetch( '/api/skills/' + name ) ).json(), text = ( g.text || g.content || '' ).replace( /\r\n/g, '\n' );
		const blocks = [ ...text.matchAll( /```js\n([\s\S]*?)```/g ) ].map( ( m ) => m[ 1 ] );
		vp.clear(); vp.progress = ''; vp.layout = null;
		let err = null;
		try { for ( const b of blocks ) await runCode( vp, b ); } catch ( e ) { err = String( e.message || e ).slice( 0, 300 ); }
		const c = sceneChecks( vp, { remember: false } ), shot = /Hero shot[^`]*`\[([^\]]+)\]`[^`]*`\[([^\]]+)\]`/i.exec( text );
		const view = shot ? JSON.parse( look.run( { camera_position: shot[ 1 ].split( ',' ).map( Number ), camera_target: shot[ 2 ].split( ',' ).map( Number ), views: false } ).text ) : JSON.parse( look.run( { views: false } ).text );
		out[ name ] = { blocks: blocks.length, lines: blocks.join( '' ).split( '\n' ).length, objects: vp.contentRoots().length, findings: c.all.map( ( f ) => f.line ), warnings: ( view.warnings || [] ).map( ( w ) => w.slice( 0, 90 ) ), share: view.subject_share, error: err };
		if ( err ) bad.push( `${ name }: ${ err }` );
		if ( ! blocks.length || vp.contentRoots().length < 10 ) bad.push( `${ name }: built too little` );
		if ( c.all.length ) bad.push( `${ name }: ${ c.all.length } finding(s): ${ c.all.slice( 0, 4 ).map( ( f ) => f.line ).join( ' | ' ) }` );
		if ( ( view.warnings || [] ).length ) bad.push( `${ name }: look warns: ${ view.warnings[ 0 ].slice( 0, 120 ) }` );
		if ( text.length > 4200 ) bad.push( `${ name }: ${ text.length } characters, keep an example under 4,200 (it is read by slow models)` );

	}
	if ( bad.length ) throw new Error( bad.join( ' || ' ) );
	return { ok: true, examples: out };

}
