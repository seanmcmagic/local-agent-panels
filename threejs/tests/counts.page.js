// Sidebar counts on the Test prompts page, run in the empty panel:
//   node harness/run.mjs --eval "(await import('/tests/counts.page.js')).testCounts()"
// With no dataset on disk (the installed app) the Dataset count used to read "NaN". /api/tests is stubbed to say so.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );

export async function testCounts() {

	const out = {}, realFetch = window.fetch;
	let dataset = null, answered = 0;
	window.fetch = async ( url, opts ) => {

		const r = await realFetch( url, opts );
		if ( String( url ).split( '?' )[ 0 ].endsWith( '/api/tests' ) ) { const j = await r.json(); setTimeout( () => { answered ++; }, 50 ); return new Response( JSON.stringify( { ...j, dataset } ), { headers: { 'content-type': 'application/json' } } ); }
		return r;

	};
	const tabs = document.querySelectorAll( '.view-tabs button' ), tests = [ ...tabs ].find( ( b ) => /Test prompts/.test( b.textContent ) );
	const rail = () => Object.fromEntries( [ ...document.querySelectorAll( '.tp-rail button' ) ].map( ( b ) => [ b.children[ 1 ].textContent, b.querySelector( '.n' ).textContent ] ) );
	const open = async () => { const n = answered; tabs[ 0 ].click(); tests.click(); for ( let i = 0; i < 100 && answered === n; i ++ ) await sleep( 100 ); await sleep( 400 ); return rail(); }; // the answer, not a fixed time: four tests at once are slow
	try {

		out.no_dataset = await open();
		[ ...document.querySelectorAll( '.tp-rail button' ) ].find( ( b ) => b.textContent.startsWith( 'Dataset' ) )?.click(); await sleep( 300 );
		out.no_dataset_page = document.querySelector( '.tp-main' ).textContent.slice( 0, 60 );
		dataset = { name: 'broken index', domains: [] }; // an index with no count
		out.no_count = await open();
		out.no_count_page = document.querySelector( '.tp-main' ).textContent.slice( 0, 60 );
		dataset = { name: 'ok', count: 12345, domains: [] };
		out.with_count = ( await open() ).Dataset;

	} finally { window.fetch = realFetch; tests.click(); await sleep( 300 ); [ ...document.querySelectorAll( '.tp-rail button' ) ][ 0 ]?.click(); }

	const bad = [];
	for ( const k of [ 'no_dataset', 'no_count' ] ) for ( const [ name, n ] of Object.entries( out[ k ] ) ) if ( /NaN|undefined|null/.test( n ) ) bad.push( `${ k }: ${ name } shows "${ n }"` );
	if ( out.no_dataset.Dataset !== '' ) bad.push( `Dataset count with no dataset is "${ out.no_dataset.Dataset }", want blank` );
	if ( /NaN|undefined/.test( out.no_dataset_page + out.no_count_page ) ) bad.push( 'page text: ' + out.no_count_page );
	if ( ! /^12[,.\s]?345$/.test( out.with_count ) ) bad.push( `with a dataset: "${ out.with_count }"` );
	if ( bad.length ) throw new Error( 'counts: ' + bad.join( '; ' ) );
	return out;

}
