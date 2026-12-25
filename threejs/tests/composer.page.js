// The composer's bottom row at several panel widths, with the longest mode names and a long model name:
//   node harness/run.mjs --size 1920x1080 --eval "(await import('/tests/composer.page.js')).testComposerRow()"
// Send and the other buttons must stay inside the composer; the two chips shrink with an ellipsis instead.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );

export async function testComposerRow( widths = [ 330, 440, 600, 850 ] ) {

	const panel = $( 'panel' ), row = document.querySelector( '.crow' ), out = {}, bad = [];
	const saved = { width: panel.style.width, flex: panel.style.flex, name: $( 'chipName' ).textContent, mode: $( 'modeName' ).textContent, hidden: $( 'modeChip' ).hidden };
	$( 'chipName' ).textContent = 'qwen4-35b-a3b-custom-qwen4-sc117-abliterated-iq3-xxs';
	$( 'modeChip' ).hidden = false;
	try {

		for ( const mode of [ 'Racing / vehicle', 'Let the model choose', 'Character (Humanoit)' ] ) for ( const w of widths ) {

			$( 'modeName' ).textContent = mode;
			panel.style.flex = 'none'; panel.style.width = w + 'px';
			await sleep( 60 );
			const box = row.getBoundingClientRect(), comp = document.querySelector( '.composer' ).getBoundingClientRect();
			const r = { row_overflow: row.scrollWidth - row.clientWidth, clipped: [] };
			for ( const id of [ ...( w > 400 ? [ 'planBtn' ] : [] ), 'attachBtn', 'qaScene', 'qaLook', 'qaUndo', 'send' ] ) { const b = $( id ).getBoundingClientRect(); if ( b.width < 20 || b.right > Math.min( box.right, comp.right ) + 0.5 || b.left < box.left ) r.clipped.push( id ); }
			r.model_chip_w = Math.round( $( 'modelChip' ).getBoundingClientRect().width ); r.mode_chip_w = Math.round( $( 'modeChip' ).getBoundingClientRect().width );
			out[ `${ mode } @ ${ w }` ] = r;
			if ( r.clipped.length || r.row_overflow > 1 ) bad.push( `${ mode } @ ${ w }px: clipped ${ r.clipped.join( ',' ) || '-' }, overflow ${ r.row_overflow }` );
			if ( r.model_chip_w < 50 || r.mode_chip_w < 50 ) bad.push( `${ mode } @ ${ w }px: a chip shrank to nothing (${ r.model_chip_w }, ${ r.mode_chip_w })` );

		}

	} finally { if ( ! window.__keepComposer ) { panel.style.width = saved.width; panel.style.flex = saved.flex; $( 'chipName' ).textContent = saved.name; $( 'modeName' ).textContent = saved.mode; $( 'modeChip' ).hidden = saved.hidden; } }
	if ( bad.length ) throw new Error( 'composer row: ' + bad.join( '; ' ) );
	return out;

}
