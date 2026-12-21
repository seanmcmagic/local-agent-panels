// Character entry points, run in the empty panel:
//   node harness/run.mjs --eval "(await import('/tests/character-entry.page.js')).testCharacterEntry()"
// A Character button beside the view tabs and an example card both open the Humanoit pane; when Humanoit is not
// connected the pane says what to install and where. /humanoit/status is stubbed, so no Humanoit is needed.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );

export async function testCharacterEntry() {

	const out = {}, realFetch = window.fetch;
	let connected = false;
	window.fetch = ( url, opts ) => String( url ).endsWith( '/humanoit/status' ) ? Promise.resolve( new Response( JSON.stringify( { connected } ), { headers: { 'content-type': 'application/json' } } ) ) : realFetch( url, opts );
	try {

		const tab = [ ...document.querySelectorAll( '.view-tabs button' ) ].find( ( b ) => /Character/.test( b.textContent ) );
		out.tab = !! tab;
		const card = [ ...document.querySelectorAll( '.example' ) ].find( ( b ) => /Humanoit/.test( b.textContent ) );
		out.example = card?.textContent || null;
		const paneOpen = () => !! $( 'charPane' ) && ! $( 'charPane' ).hidden;

		tab?.click(); await sleep( 300 );
		out.tab_opens_pane = paneOpen();
		out.tab_lit = !! tab?.classList.contains( 'on' );
		out.chip = $( 'modeChip' ).hidden ? null : $( 'modeName' ).textContent;
		const setup = document.querySelector( '#charPane .ch-setup' );
		out.setup_shown = !! setup && setup.offsetParent !== null;
		out.setup_steps = setup ? setup.querySelectorAll( 'li' ).length : 0;
		out.setup_link = setup?.querySelector( 'a' )?.href || null;
		out.setup_says_companion = /Companion/.test( setup?.textContent || '' );

		tab?.click(); await sleep( 100 );
		out.tab_closes_pane = ! paneOpen();

		card?.click(); await sleep( 300 );
		out.card_opens_pane = paneOpen();
		out.card_fills_input = $( 'input' ).value;

		connected = true; // paired: the setup steps go away
		tab?.click(); await sleep( 50 ); tab?.click(); await sleep( 300 );
		out.setup_hidden_when_connected = !! setup && setup.offsetParent === null;

		const mode = [ ...( $( 'modeChip' ).click(), $( 'modeMenu' ).querySelectorAll( 'button' ) ) ].map( ( b ) => b.textContent );
		out.mode_menu_keeps_character = mode.some( ( t ) => /Character \(Humanoit\)/.test( t ) );
		$( 'modeChip' ).click();

	} finally { window.fetch = realFetch; }

	// The viewport status line names the panel version (from the server's /api/health, not a second copy).
	const health = await ( await fetch( '/api/health' ) ).json();
	await sleep( 600 );
	out.status_line = $( 'hud' ).textContent;
	out.status_has_version = !! health.version && out.status_line.endsWith( ' · panel ' + health.version );

	const want = { tab: true, tab_opens_pane: true, tab_lit: true, chip: 'Character (Humanoit)', setup_shown: true, setup_steps: 3, setup_link: 'https://humanoit.dev/editor', setup_says_companion: true,
		tab_closes_pane: true, card_opens_pane: true, card_fills_input: 'Create a character in Humanoit', setup_hidden_when_connected: true, mode_menu_keeps_character: true, status_has_version: true };
	const failed = Object.keys( want ).filter( ( k ) => out[ k ] !== want[ k ] );
	if ( failed.length ) throw new Error( 'character entry: ' + failed.map( ( k ) => `${ k }=${ JSON.stringify( out[ k ] ) }` ).join( ', ' ) );
	return out;

}
