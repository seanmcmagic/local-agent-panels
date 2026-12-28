// Mature mode (18+) for the whole panel, run in the empty panel:
//   node harness/run.mjs --eval "(await import('/tests/mature.page.js')).testMature()"
// The switch sits in Settings, is off by default and needs the consent card; on, the header shows a badge, the model
// is told what is open and what never is, runs are tagged, and drawn people are held to an adult look.
// /api/mature is stubbed with a small in-page copy of the server's rule, so the real setting is never touched.
import { runCode } from '/js/tools.js';
import { matureState, refreshMature, matureInstructions, LIMITS } from '/js/mature.js';

const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );

export async function testMature() {

	const out = {}, realFetch = window.fetch, fail = ( m, x ) => { throw new Error( m + ( x === undefined ? '' : ': ' + JSON.stringify( x ) ) ); };
	const st = { on: false, confirmed_at: null, picture_used: false }, json = ( v ) => Promise.resolve( new Response( JSON.stringify( v ), { headers: { 'content-type': 'application/json' } } ) );
	window.fetch = ( url, o ) => {

		if ( ! /\/(api|humanoit)\/mature$/.test( String( url ) ) ) return realFetch( url, o );
		if ( o?.method !== 'POST' ) return json( st );
		const b = JSON.parse( o.body || '{}' );
		if ( b.on !== true ) { st.on = false; return json( { ok: true, ...st } ); }
		if ( b.confirm18 !== true ) return json( { ok: false, error: 'Mature mode needs the 18+ confirmation.' } );
		st.on = true; st.confirmed_at = new Date().toISOString(); return json( { ok: true, ...st } );

	};
	const vp = window.__vp, agent = window.panel.agent;
	try {

		// 1. off by default: no badge, the model is told to stay safe for work, a drawn person keeps what was asked
		await refreshMature();
		if ( matureState.on ) fail( 'on before any consent' );
		if ( ! $( 'matureBadge' ).hidden ) fail( 'badge shown while off' );
		if ( $( 'maturePill' ).textContent !== 'off' ) fail( 'pill', $( 'maturePill' ).textContent );
		if ( ! /safe for work/.test( agent.system() ) || /Mature mode is ON/.test( agent.system() ) ) fail( 'off: the model is not told to stay safe for work' );
		if ( agent.runTags().mature ) fail( 'off: run tagged mature' );
		vp.clear(); await runCode( vp, 'game.a = game.sculpt.person( { name: "a", headScale: 1.6, face: { age: 18, size: 1.5 } } );' );
		out.off_notes = vp.gameApi.sculpt.said().filter( ( n ) => /mature mode/.test( n ) ).length;
		if ( out.off_notes ) fail( 'off: a drawn person was changed' );
		const headOff = new vp.THREE.Box3().setFromObject( vp.gameApi.a.parts.a_head ).getSize( new vp.THREE.Vector3() ).x;

		// 2. the consent card: nothing happens without the tick; cancel leaves it off
		$( 'matureBtn' ).click(); await sleep( 50 );
		const card = $( 'matureConsent' ); if ( ! card ) fail( 'no consent card' );
		out.card_lines = card.querySelectorAll( 'li' ).length;
		{ const s = getComputedStyle( card ), h = card.querySelector( 'h3' ).getBoundingClientRect(), at = document.elementFromPoint( h.left + 5, h.top + h.height / 2 ); // styled and on top without Character mode ever opened
			if ( s.position !== 'fixed' || ! card.contains( at ) ) fail( 'the card is not laid over the page: its heading is covered', [ s.position, at?.className ] ); }
		if ( ! LIMITS.every( ( t ) => card.textContent.includes( t ) ) ) fail( 'the card does not state the three limits' );
		if ( ! $( 'matureOn' ).disabled ) fail( 'Turn on is enabled before the tick' );
		[ ...card.querySelectorAll( 'button' ) ].find( ( b ) => b.textContent === 'Cancel' ).click(); await sleep( 50 );
		if ( $( 'matureConsent' ) || matureState.on || st.on ) fail( 'cancel turned it on or left the card' );

		// 3. tick and turn on: badge, pill, note, the model's lines, the run tag
		$( 'matureBtn' ).click(); await sleep( 50 );
		$( 'matureConfirm' ).checked = true; $( 'matureConfirm' ).onchange(); $( 'matureOn' ).click(); await sleep( 100 );
		if ( ! st.on || ! matureState.on ) fail( 'not on after consent' );
		if ( $( 'matureConsent' ) ) fail( 'card still there' );
		if ( $( 'matureBadge' ).hidden || $( 'maturePill' ).textContent !== 'on' || $( 'matureBtn' ).textContent !== 'Turn off' ) fail( 'Settings or badge not updated' );
		if ( ! /^On since /.test( $( 'matureNote' ).textContent ) ) fail( 'note', $( 'matureNote' ).textContent );
		const sys = agent.system();
		if ( ! /Mature mode is ON/.test( sys ) || /safe for work/.test( sys ) ) fail( 'on: the model is not told' );
		if ( ! LIMITS.every( ( t ) => sys.includes( t ) ) ) fail( 'on: the model is not given the three limits' );
		if ( ! agent.runTags().mature ) fail( 'on: run not tagged mature (so it could be shared)' );
		if ( /game\.sculpt/.test( matureInstructions( 'character' ) ) ) fail( 'Character mode gets the drawn-people line' );

		// 4. on: a drawn person is held to an adult face and head, and the model is told the values were changed
		vp.clear(); await runCode( vp, 'game.b = game.sculpt.person( { name: "b", headScale: 1.6, face: { age: 18, size: 1.5 } } ); game.c = game.sculpt.person( { name: "c", at: [ 2, 0, 0 ] } );' );
		const notes = vp.gameApi.sculpt.said().filter( ( n ) => /mature mode keeps people adult/.test( n ) );
		out.on_notes = notes.length;
		if ( notes.length !== 1 ) fail( 'expected one note, for the person that asked for more', notes );
		const size = ( p ) => new vp.THREE.Box3().setFromObject( p.parts[ p.object.name + '_head' ] ).getSize( new vp.THREE.Vector3() ).x;
		out.head = { asked_1_6_off: + headOff.toFixed( 3 ), asked_1_6_on: + size( vp.gameApi.b ).toFixed( 3 ), default_on: + size( vp.gameApi.c ).toFixed( 3 ) };
		if ( ! ( size( vp.gameApi.b ) < headOff * 0.75 ) ) fail( 'head not held', out.head );
		if ( Math.abs( size( vp.gameApi.b ) - size( vp.gameApi.c ) ) > 1e-6 ) fail( 'a default person and a held one differ in head size', out.head );

		// 5. off again, from Settings
		$( 'matureBtn' ).click(); await sleep( 100 );
		if ( st.on || matureState.on || ! $( 'matureBadge' ).hidden || ! /safe for work/.test( agent.system() ) ) fail( 'not off again' );

		// 6. a yes from before 0.5.0, for Character mode only: the card says what changed; Keep it off is saved; yes needs the tick
		const { matureConsent } = await import( '/js/mature.js' ); let saved = null; const stub = window.fetch;
		window.fetch = ( url, o ) => { if ( o?.method === 'POST' && /\/api\/mature$/.test( String( url ) ) ) saved = JSON.parse( o.body ); return stub( url, o ); };
		const answer = matureConsent( true ); await sleep( 50 ); const c2 = $( 'matureConsent' );
		if ( ! /now covers the whole panel/.test( c2.textContent ) || ! /only for Character mode/.test( c2.textContent ) || ! $( 'matureOn' ).disabled ) fail( 'asking again: the card does not say what changed' );
		[ ...c2.querySelectorAll( 'button' ) ].find( ( b ) => b.textContent === 'Keep it off' ).click();
		if ( await answer !== false || saved?.on !== false || $( 'matureConsent' ) || matureState.on ) fail( 'asking again: Keep it off was not saved', saved );
		return { ok: true, ...out };

	} finally { window.fetch = realFetch; vp.clear(); await refreshMature(); }

}
