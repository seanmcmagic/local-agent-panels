// A covered or minimised window draws no frames. A speed check must still end, say so, and give no made-up number.
export async function testHiddenWindow() {

	const tool = window.panel.tools.find( ( t ) => t.name === 'perf_check' ), raf = window.requestAnimationFrame;
	const ask = ( a ) => Promise.race( [ tool.run( a ), new Promise( ( r ) => setTimeout( () => r( null ), 6000 ) ) ] );
	const seen = JSON.parse( ( await ask( { seconds: 2 } ) ).text );
	if ( ! ( seen.fps > 0 ) ) throw new Error( 'visible window: no fps ' + JSON.stringify( seen ) );
	let r; window.requestAnimationFrame = () => 0;
	try { r = await ask( { seconds: 0.3 } ); } finally { window.requestAnimationFrame = raf; }
	if ( ! r ) throw new Error( 'perf_check never ended while no frames were drawn' );
	const out = JSON.parse( r.text );
	if ( 'fps' in out || ! /covered|minimised/.test( out.not_measured || '' ) || ! ( 'draw_calls' in out ) ) throw new Error( JSON.stringify( out ) );
	return { ok: true };

}
