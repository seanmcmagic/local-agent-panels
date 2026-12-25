// Test prompts page test, run in the empty panel (harness/run.mjs --eval). With base set to harness/fake-llm.mjs it also
// runs one prompt end to end and checks that a result row arrives.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const until = async ( f, ms = 20000 ) => { const t = Date.now(); while ( Date.now() - t < ms ) { if ( await f() ) return true; await sleep( 200 ); } return false; };

export async function testTestPrompts( { base = null, shot = 'dataset' } = {} ) {

	const out = {};
	const tabs = document.querySelectorAll( '.view-tabs button' ), tests = [ ...tabs ].find( ( b ) => /Test prompts/.test( b.textContent ) );
	out.tabs = [ ...tabs ].map( ( b ) => b.textContent );
	tests.click();
	await until( () => document.querySelector( '.tp-rail button' ) );
	const rail = () => [ ...document.querySelectorAll( '.tp-rail button' ) ];
	out.rail = rail().map( ( b ) => b.textContent );
	out.scene_rows = document.querySelectorAll( '.tp-row' ).length;
	const click = async ( name ) => { rail().find( ( b ) => b.textContent.startsWith( name ) )?.click(); await sleep( 400 ); };

	await click( 'Games by mode' );
	out.game_rows = [ ...document.querySelectorAll( '.tp-row .tp-name b' ) ].map( ( b ) => b.textContent );
	out.game_modes = [ ...document.querySelectorAll( '.tp-row .tp-tag.mode' ) ].map( ( b ) => b.textContent );

	await click( 'Local' );
	out.local_rows = document.querySelectorAll( '.tp-row' ).length;

	await click( 'Dataset' );
	await until( () => document.querySelectorAll( '.tp-row' ).length > 0 );
	out.dataset_rows_first_page = document.querySelectorAll( '.tp-row' ).length;
	const btn = ( t ) => [ ...document.querySelectorAll( '.tp-btn' ) ].find( ( b ) => b.textContent.startsWith( t ) );
	btn( 'Random 10' ).click(); await sleep( 600 );
	out.random_rows = document.querySelectorAll( '.tp-row' ).length;
	btn( 'One per domain' ).click(); await sleep( 600 );
	out.per_domain_rows = document.querySelectorAll( '.tp-row' ).length;
	const sel = document.querySelectorAll( '.tp-sel' );
	sel[ 0 ].value = 'aircraft'; sel[ 0 ].dispatchEvent( new Event( 'change' ) ); await sleep( 600 );
	out.aircraft_domains = [ ...new Set( [ ...document.querySelectorAll( '.tp-row .tp-tag' ) ].map( ( t ) => t.textContent ).filter( ( t ) => ! /^L\d|voxel|scene/.test( t ) ) ) ];
	out.thumbs_loaded = await until( () => [ ...document.querySelectorAll( '.tp-row img.tp-thumb' ) ].some( ( i ) => i.complete && i.naturalWidth > 0 ), 5000 );
	out.about = document.querySelector( '.tp-about' )?.textContent.slice( 0, 90 );

	await click( 'Compare models' );
	out.compare_cards = [ ...document.querySelectorAll( '.tp-card .body b' ) ].map( ( b ) => b.textContent );

	if ( base ) {

		window.panel.settings.base = base;
		await window.panel.probe();
		await click( 'Scenes' );
		const before = ( await ( await fetch( '/api/results' ) ).json() ).results.length;
		document.querySelector( '.tp-row .tp-btn.primary' ).click();
		const done = await until( async () => ( await ( await fetch( '/api/results' ) ).json() ).results.length > before, 90000 );
		const rs = ( await ( await fetch( '/api/results' ) ).json() ).results;
		out.run = { result_added: done, last: rs.at( - 1 ) && { prompt_id: rs.at( - 1 ).prompt_id, model: rs.at( - 1 ).model, rounds: rs.at( - 1 ).rounds, stages: rs.at( - 1 ).stages, finished: rs.at( - 1 ).finished, thumb: !! rs.at( - 1 ).thumb } };
		document.querySelectorAll( '.view-tabs button' )[ 1 ].click(); await sleep( 600 );

	}

	// Leave the requested view on screen for the screenshot.
	await click( shot === 'compare' ? 'Compare models' : shot === 'games' ? 'Games by mode' : 'Dataset' );
	if ( shot === 'dataset' ) { btn( 'Random 10' )?.click(); await sleep( 800 ); }
	await sleep( 800 );
	return out;

}
