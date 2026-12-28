// Realistic people with mature mode off and on: intimate ways, movements, moods and clothes are refused in plain words while it is off, by every
// door they can come in through, and work while it is on. Ordinary ones always work. No setting of the user is touched.
//   node harness/run.mjs --gpu --eval "(await import('/tests/mature-people.page.js')).testMaturePeople()"
import { matureState } from '/js/mature.js';
import { buildStandaloneHTML } from '/js/export.js';

const fail = ( m, x ) => { throw new Error( m + ( x === undefined ? '' : ': ' + JSON.stringify( x ) ) ); };

export async function testMaturePeople() {

	const vp = window.__vp, P = vp.realPeople, was = matureState.on; vp.clear(); matureState.on = false;
	const says = ( f ) => { try { f(); return ''; } catch ( e ) { return e.message; } }, person = ( name, sex, more = {} ) => P( { name, sex, age: 34, clothes: 'casual', ...more } );
	try {

		const a = person( 'Ann', 'female' ), b = person( 'Ben', 'male' ), c = person( 'Cid', 'male' ); await P.done();
		const locked = { trio: () => P.trio( a, b, c ), touch: () => a.touch( 'right', b, 'bottom' ), pairMotion: () => P.pair( a, b, 'embrace', { motion: 'grind' } ), circleMotion: () => P.circle( [ a, b, c ], 'stand', { motion: 'thrust' } ), circleMood: () => P.circle( [ a, b, c ], 'stand', { mood: 'bliss' } ), moodSetting: () => person( 'Dee', 'female', { mood: 'sultry' } ), nude: () => person( 'Dee', 'female', { clothes: 'nude' } ) };
		for ( const how of [ 'lap', 'recline', 'astride', 'kneel', 'standkneel', 'behind', 'bentover', 'allfours', 'over', 'edge' ] ) locked[ 'pair ' + how ] = () => P.pair( a, b, how );
		for ( const m of [ 'grind', 'thrust', 'ride' ] ) locked[ 'motion ' + m ] = () => a.motion( m );
		for ( const m of [ 'sultry', 'bliss' ] ) locked[ 'mood ' + m ] = () => a.mood( m );
		for ( const [ k, f ] of Object.entries( locked ) ) { const m = says( f ); if ( ! /mature mode \(18\+\)/.test( m ) ) fail( 'off: not refused: ' + k, m ); }
		for ( const how of [ 'embrace', 'kiss', 'side', 'beside' ] ) { const m = says( () => P.pair( a, b, how, { motion: 'sway' } ) ); if ( m ) fail( 'off: an ordinary way is refused: ' + how, m ); }
		{ const m = says( () => { P.circle( [ a, b, c ], 'stand', { motion: 'sway', mood: 'happy' } ); a.mood( 'gasp' ); a.motion( 'bounce' ); a.touch( 'left', b, 'shoulder' ); } ); if ( m ) fail( 'off: ordinary things are refused', m ); }
		const list = says( () => P.pair( a, b, 'nonsense' ) ); if ( /astride|bentover/.test( list ) || ! /embrace/.test( list ) ) fail( 'off: the list of ways names locked ones', list );
		const flag = async () => JSON.parse( ( await buildStandaloneHTML( vp ) ).match( /id="game">([\s\S]*?)<\/script>/ )[ 1 ] ).mature; if ( await flag() !== false ) fail( 'off: the exported game says mature' );
		matureState.on = true;
		for ( const [ k, f ] of Object.entries( locked ) ) { const m = says( f ); if ( /mature mode/.test( m ) ) fail( 'on: still refused: ' + k, m ); }
		if ( await flag() !== true ) fail( 'on: the exported game does not carry the setting' );
		person( 'Eve', 'female', { age: 19 } ); if ( ! P.said().some( ( n ) => /age 25 or more/.test( n ) ) ) fail( 'on: a younger adult is not raised to 25' );
		await P.done(); return { ok: true, locked: Object.keys( locked ).length };

	} finally { matureState.on = was; vp.clear(); }

}
