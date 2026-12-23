// How long each drawn frame took over `ms` milliseconds. A covered or minimised window draws nothing, so
// requestAnimationFrame may never call back: a timer ends the wait, and the caller sees too few frames.
export function drawnFrames( ms, grace = 1000 ) {

	return new Promise( ( done ) => {

		const times = [], t0 = performance.now();
		let last = null, over = false;
		const end = () => { if ( over ) return; over = true; clearTimeout( timer ); done( times ); };
		const timer = setTimeout( end, ms + grace );
		const tick = () => { if ( over ) return; const t = performance.now(); if ( last !== null ) times.push( t - last ); last = t; if ( t - t0 < ms ) requestAnimationFrame( tick ); else end(); };
		requestAnimationFrame( tick );

	} );

}
