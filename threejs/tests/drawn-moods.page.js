// Moods on a drawn (anime) face: the picture of the face changes with p.mood(), a mood asked for before the head is there counts too, and calm brings the first face back.
//   node harness/run.mjs --gpu --eval "(await import('/tests/drawn-moods.page.js')).testDrawnMoods()"
import { runCode } from '/js/tools.js';

const fail = ( m, x ) => { throw new Error( m + ( x === undefined ? '' : ': ' + JSON.stringify( x ) ) ); };

export async function testDrawnMoods() {

	const vp = window.__vp, P = vp.realPeople; vp.clear();
	await runCode( vp, `game.realPerson( { name: 'Aki', sex: 'female', age: 27, style: 'anime', clothes: 'casual' } ); game.realPerson( { name: 'Rin', sex: 'female', age: 27, style: 'anime', clothes: 'casual', mood: 'happy', at: [ 1, 0 ] } );` ); await P.done();
	const face = ( who ) => { let f = null; vp.scene.getObjectByName( who ).traverse( ( o ) => { if ( /_drawn_face$/.test( o.name ) ) f = o; } ); return f || fail( 'no drawn face on ' + who ); };
	const ink = ( who ) => { const c = face( who ).material.map.image, d = c.getContext( '2d' ).getImageData( 0, 0, c.width, c.height ).data; let h = 0; for ( let i = 0; i < d.length; i ++ ) h = ( h * 31 + d[ i ] ) | 0; return h; };
	const aki = P.get( 'Aki' ), seen = new Map(), calm = ink( 'Aki' );
	for ( const m of [ 'happy', 'smile', 'sad', 'angry', 'surprised', 'tired', 'worried' ] ) { aki.mood( m ); const h = ink( 'Aki' ); if ( h === calm ) fail( `the drawn face does not change for "${ m }"` ); if ( seen.has( h ) ) fail( 'two moods look the same', [ m, seen.get( h ) ] ); seen.set( h, m ); }
	aki.mood( 'calm' ); if ( ink( 'Aki' ) !== calm ) fail( 'calm must bring the first face back' );
	const rin = P.get( 'Rin' ), first = ink( 'Rin' ); rin.mood( 'calm' ); if ( ink( 'Rin' ) === first ) fail( 'a mood in the settings must show from the start' );
	return { ok: true, moods: seen.size };

}
