// The Start button in the model picker's tuned list, run in the empty panel:
//   node harness/run.mjs --eval "(await import('/tests/picker-start.page.js')).testPickerStart()"
// The server routes are stubbed here (their own test is tests/model-start.test.mjs): this checks the page's side.
// Nothing real is started or stopped.
import { setBuiltin } from '/js/picker.js';
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const until = async ( f, ms = 8000 ) => { const t = Date.now(); while ( Date.now() - t < ms ) { if ( await f() ) return true; await sleep( 100 ); } return false; };

export async function testPickerStart() {

	const out = {}, realFetch = window.fetch, posts = [];
	const fr = await ( await realFetch( '/api/firstrun' ) ).json();
	setBuiltin( fr.presets || [], { hasLocal: true, cloud: fr.cloud_presets || [] } ); // show the tuned list as on the PC it was measured on
	const prof = await ( await realFetch( '/api/profiles' ) ).json();
	const first = prof.models[ 0 ], second = prof.models[ 1 ];
	const states = [ 'stopping', 'starting', 'loading', 'loading', 'ready' ];
	let gpuHeld = false;
	const reply = ( o ) => Promise.resolve( new Response( JSON.stringify( o ), { headers: { 'content-type': 'application/json' } } ) );
	window.fetch = ( url, opts = {} ) => {

		const u = String( url );
		if ( ! u.includes( '/api/model-start' ) ) return realFetch( url, opts );
		if ( opts.method === 'POST' ) posts.push( [ u, JSON.parse( opts.body ) ] );
		if ( u.endsWith( '/plan' ) ) return reply( { ok: true, id: first.id, will_stop: [ { name: 'Other model', where: 'port 8081' } ], stays_on: [] } );
		if ( u.includes( '/status' ) ) return reply( { id: first.id, state: states.length > 1 ? states.shift() : states[ 0 ] } );
		if ( opts.method === 'POST' ) return reply( { ok: true, id: first.id, state: 'stopping' } );
		return reply( { gpu: gpuHeld ? { held: true, holder: 'render-job' } : { held: false }, models: [ { id: first.id, can_start: true, how: 'command' }, ...( second ? [ { id: second.id, can_start: false, how: null } ] : [] ) ] } );

	};
	const pop = () => document.querySelector( '.model-pop' );
	const rowOf = ( m ) => [ ...pop().querySelectorAll( '.model-option-row' ) ].find( ( r ) => r.querySelector( '.pname' )?.textContent === m.label );
	const btn = () => rowOf( first )?.querySelector( '.modelstart' );
	try {

		document.getElementById( 'modelChip' ).click();
		out.button = await until( () => btn() ) ? btn().textContent : null;
		out.no_button_without_command = second ? ! rowOf( second )?.querySelector( '.modelstart' ) : true;
		btn().click();
		await until( () => pop().querySelector( '.modelstart-note' ) );
		out.warning = pop().querySelector( '.modelstart-note span' )?.textContent || null;
		out.started_before_confirm = posts.some( ( [ u ] ) => u.endsWith( '/api/model-start' ) );
		pop().querySelector( '.modelstart.yes' ).click();
		const labels = new Set();
		await until( () => { const t = btn()?.textContent; if ( t ) labels.add( t ); return t === 'Ready'; }, 12000 );
		out.labels = [ ...labels ];
		out.start_request = posts.find( ( [ u ] ) => u.endsWith( '/api/model-start' ) )?.[ 1 ] || null;
		await until( () => window.panel.settings?.profile === first.id, 4000 ); // chosen just after "Ready" is drawn
		out.selected = window.panel.settings?.profile ?? JSON.parse( JSON.stringify( window.panel.export?.().settings || {} ) ).profile ?? null;
		out.picker_still_open = ! pop().hidden;

		// GPU lock held: the button is off and says why
		gpuHeld = true;
		document.getElementById( 'modelChip' ).click(); await sleep( 100 ); document.getElementById( 'modelChip' ).click();
		await until( () => btn()?.disabled );
		out.gpu_held = { disabled: !! btn()?.disabled, title: btn()?.title };

	} finally { window.fetch = realFetch; }

	const bad = [];
	if ( out.button !== 'Start' && out.button !== 'Restart' ) bad.push( 'no Start button' );
	if ( ! out.no_button_without_command ) bad.push( 'a model with no command has a button' );
	if ( ! /This stops Other model \(port 8081\)/.test( out.warning || '' ) ) bad.push( 'no warning before stopping' );
	if ( out.started_before_confirm ) bad.push( 'started before the user confirmed' );
	if ( ! [ 'Stopping…', 'Starting…', 'Loading…', 'Ready' ].every( ( l ) => out.labels.includes( l ) ) ) bad.push( 'labels ' + out.labels );
	if ( JSON.stringify( out.start_request ) !== JSON.stringify( { id: first.id, confirm: true } ) ) bad.push( 'request ' + JSON.stringify( out.start_request ) );
	if ( out.selected !== first.id ) bad.push( 'not selected: ' + out.selected );
	if ( ! out.gpu_held.disabled || ! /in use by render-job/.test( out.gpu_held.title ) ) bad.push( 'gpu lock not shown' );
	if ( bad.length ) throw new Error( 'picker start: ' + bad.join( '; ' ) + ' ' + JSON.stringify( out ) );
	return out;

}
