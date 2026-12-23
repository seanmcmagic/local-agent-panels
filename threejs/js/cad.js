// Real-size parts for a 3D printer: ready-made recipes (the model fills in the sizes), checks measured on the finished
// shape, and an STL file in millimetres. No three.js and no page in here, so tests/cad.test.mjs runs it in Node.
// Sizes are millimetres, Z is up, and every recipe is drawn the way it should lie on the print bed.

const n = ( v ) => String( Math.round( v * 1000 ) / 1000 );
const pts = ( list ) => '[' + list.map( ( [ x, y ] ) => `(${ n( x ) }, ${ n( y ) })` ).join( ', ' ) + ']';
const need = ( ok, message ) => { if ( ! ok ) throw new Error( message ); };
/** A straight bar of thickness t from a to b, as an outline. */
const bar = ( [ ax, ay ], [ bx, by ], t ) => { const l = Math.hypot( bx - ax, by - ay ), u = - ( by - ay ) / l * t / 2, v = ( bx - ax ) / l * t / 2; return [ [ ax - u, ay - v ], [ bx - u, by - v ], [ bx + u, by + v ], [ ax + u, ay + v ] ]; };

// name: [ default, smallest, largest, what it is ]
export const RECIPES = {

	box: {
		about: 'Box with a push-on lid, with or without compartments: for batteries, screws, cards, electronics',
		sizes: { width: [ 80, 15, 400, 'outside, left to right' ], depth: [ 50, 15, 400, 'outside, front to back' ], height: [ 40, 8, 400, 'outside, without the lid' ], wall: [ 2, 1.2, 8, 'wall and floor' ], corner: [ 4, 0, 30, 'corner radius' ], lid: [ 1, 0, 2, '1 = with lid, 0 = no lid, 2 = the lid alone' ], columns: [ 1, 1, 24, 'compartments across' ], rows: [ 1, 1, 24, 'compartments deep' ], cell_width: [ 0, 0, 390, 'inside of one compartment; when given, the outside is worked out from it' ], cell_depth: [ 0, 0, 390, 'inside of one compartment, front to back' ], cell_height: [ 0, 0, 390, 'room under the lid' ], fit: [ 0.3, 0.1, 0.8, 'gap round the lid\'s rim' ] },
		program( s ) {

			const nx = Math.round( s.columns ), ny = Math.round( s.rows );
			if ( s.cell_width ) s.width = nx * s.cell_width + ( nx - 1 ) * 1.2 + 2 * s.wall;
			if ( s.cell_depth ) s.depth = ny * s.cell_depth + ( ny - 1 ) * 1.2 + 2 * s.wall;
			if ( s.cell_height ) s.height = s.cell_height + s.wall + ( s.lid ? Math.max( 3, Math.min( 5, s.cell_height / 3 ) ) : 0 );
			need( Math.min( s.width, s.depth ) > 2 * s.wall + 6, 'The walls leave no room inside: make the box wider or the wall thinner.' );
			need( s.corner < Math.min( s.width, s.depth ) / 2 - 1, 'corner is too big for this box.' );
			const round = ( r ) => r > 0.4 ? ` | bevel(vertical, ${ n( r ) }, segs=8)` : '', rim = Math.min( 5, s.height / 3 ), gap = s.wall + s.fit;
			const c = Math.round( s.columns ), r = Math.round( s.rows ), w = ( s.width - 2 * s.wall - ( c - 1 ) * 1.2 ) / c, d = ( s.depth - 2 * s.wall - ( r - 1 ) * 1.2 ) / r;
			need( Math.min( w, d ) >= 2, `Each compartment would be only ${ n( Math.min( w, d ) ) } mm: use fewer or a bigger box.` );
			// dividers stop below the lid's rim, and run into the walls and floor so all is one piece
			const tall = s.height - s.wall - ( s.lid ? rim : 0 ) - 0.5, wallAt = ( i, size ) => ( i + 1 ) * ( size + 1.2 ) - 0.6;
			const bars = [ ...Array.from( { length: c - 1 }, ( _, i ) => `box(1.2, ${ n( s.depth - s.wall ) }, ${ n( tall + 0.5 ) }, z0=${ n( s.wall - 0.5 ) }) | move(${ n( - s.width / 2 + s.wall + wallAt( i, w ) ) }, 0, 0)` ), ...Array.from( { length: r - 1 }, ( _, i ) => `box(${ n( s.width - s.wall ) }, 1.2, ${ n( tall + 0.5 ) }, z0=${ n( s.wall - 0.5 ) }) | move(0, ${ n( - s.depth / 2 + s.wall + wallAt( i, d ) ) }, 0)` ) ];
			const away = s.width > s.depth ? [ 0, s.depth + 8 ] : [ s.width + 8, 0 ]; // the lid lies along the long side: the pair stays compact
			const lid = ( at ) => `
_plate = box(${ n( s.width ) }, ${ n( s.depth ) }, ${ n( s.wall ) }, z0=0)${ round( s.corner ) }
_rim = box(${ n( s.width - 2 * gap ) }, ${ n( s.depth - 2 * gap ) }, ${ n( rim + s.wall / 2 ) }, z0=${ n( s.wall / 2 ) })${ round( s.corner - gap ) }
lid = _plate | add(_rim) | move(${ n( at[ 0 ] ) }, ${ n( at[ 1 ] ) }, 0) | MAT`;
			if ( Math.round( s.lid ) === 2 ) return lid( [ 0, 0 ] ).trim();
			return `_out = box(${ n( s.width ) }, ${ n( s.depth ) }, ${ n( s.height ) }, z0=0)${ round( s.corner ) }
_in = box(${ n( s.width - 2 * s.wall ) }, ${ n( s.depth - 2 * s.wall ) }, ${ n( s.height + 10 ) }, z0=${ n( s.wall ) })${ round( s.corner - s.wall ) }
${ bars.map( ( b, i ) => `_bar${ i } = ${ b }\n` ).join( '' ) }body = _out | cut(_in)${ bars.map( ( _, i ) => ` | add(_bar${ i })` ).join( '' ) } | MAT` + ( s.lid ? lid( away ) : '' );

		},
	},

	tray: {
		about: 'Open tray with compartments, for a drawer or desk',
		sizes: { width: [ 150, 30, 400, 'outside' ], depth: [ 90, 30, 400, 'outside' ], height: [ 30, 8, 150, 'outside' ], columns: [ 3, 1, 10, 'compartments across' ], rows: [ 2, 1, 10, 'compartments deep' ], wall: [ 1.6, 1.2, 6, 'walls and floor' ] },
		program( s ) {

			const c = Math.round( s.columns ), r = Math.round( s.rows ), w = ( s.width - s.wall * ( c + 1 ) ) / c, d = ( s.depth - s.wall * ( r + 1 ) ) / r;
			need( Math.min( w, d ) >= 8, `Each compartment would be only ${ n( Math.min( w, d ) ) } mm: use fewer compartments or a bigger tray.` );
			const x0 = - s.width / 2 + s.wall + w / 2, y0 = - s.depth / 2 + s.wall + d / 2;
			return `_cell = box(${ n( w ) }, ${ n( d ) }, ${ n( s.height + 10 ) }, z0=${ n( s.wall ) })
_cells = [_cell | move(${ n( x0 ) } + i*${ n( w + s.wall ) }, ${ n( y0 ) } + j*${ n( d + s.wall ) }, 0) for (i, j) in [${ Array.from( { length: c * r }, ( _, k ) => `(${ k % c }, ${ Math.floor( k / c ) })` ).join( ', ' ) }]] | move(0, 0, 0)
tray = box(${ n( s.width ) }, ${ n( s.depth ) }, ${ n( s.height ) }, z0=0) | cut(_cells) | MAT`;

		},
	},

	holder: {
		about: 'Block with upright round holes, and a slot behind them if wanted: toothbrushes, pens, brushes, drill bits, tools',
		sizes: { holes: [ 4, 1, 12, 'in one row' ], hole: [ 14, 2, 60, 'hole diameter, with its clearance' ], space: [ 10, 2, 60, 'between holes' ], height: [ 60, 10, 200, '' ], deep: [ 54, 5, 198, 'depth of the holes and the slot' ], slot_width: [ 0, 0, 200, '0 = no slot' ], slot_depth: [ 30, 5, 100, 'front to back' ], edge: [ 5, 2, 30, 'solid material round the outside' ], drain: [ 0, 0, 1, '1 = small drain holes, for wet things' ] },
		program( s ) {

			need( s.deep <= s.height - 1.6, 'deep must leave at least 1.6 mm of floor: make height larger or deep smaller.' );
			const k = Math.round( s.holes ), slot = s.slot_width > 0, pitch = s.hole + s.space, row = k * s.hole + ( k - 1 ) * s.space, W = Math.max( row, slot ? s.slot_width : 0 ) + 2 * s.edge, D = s.hole + ( slot ? s.edge + s.slot_depth : 0 ) + 2 * s.edge;
			const y = - D / 2 + s.edge + s.hole / 2, z = s.height - s.deep, x = ( i ) => n( - ( k - 1 ) * pitch / 2 + i * pitch ), out = [], cuts = [];
			for ( let i = 0; i < k; i ++ ) { out.push( `_h${ i } = cyl(${ n( s.hole / 2 ) }, ${ n( s.deep + 5 ) }, segs=48, z0=${ n( z ) }) | move(${ x( i ) }, ${ n( y ) }, 0)` ); cuts.push( `_h${ i }` ); }
			if ( slot ) { out.push( `_slot = box(${ n( s.slot_width ) }, ${ n( s.slot_depth ) }, ${ n( s.deep + 5 ) }, z0=${ n( z ) }) | move(0, ${ n( D / 2 - s.edge - s.slot_depth / 2 ) }, 0)` ); cuts.push( '_slot' ); }
			if ( s.drain ) [ ...Array.from( { length: k }, ( _, i ) => [ x( i ), y ] ), ...( slot ? [ [ 0, D / 2 - s.edge - s.slot_depth / 2 ] ] : [] ) ].forEach( ( [ a, b ], i ) => { out.push( `_d${ i } = cyl(${ n( Math.min( 2, s.hole / 4 ) ) }, ${ n( s.height * 3 ) }, segs=20) | move(${ a }, ${ n( b ) }, 0)` ); cuts.push( `_d${ i }` ); } );
			return `${ out.join( '\n' ) }
holder = box(${ n( W ) }, ${ n( D ) }, ${ n( s.height ) }, z0=0) | bevel(vertical, ${ n( Math.min( 4, s.edge * 0.8 ) ) }, segs=6)${ cuts.map( ( c ) => ` | cut(${ c })` ).join( '' ) } | MAT`;

		},
	},

	pot: {
		about: 'Round pot or cup, wider at the top, with optional drain holes',
		sizes: { top: [ 90, 20, 300, 'outside diameter at the top' ], base: [ 65, 20, 300, 'outside diameter at the bottom' ], height: [ 80, 15, 300, '' ], wall: [ 2.4, 1.2, 8, 'wall and floor' ], holes: [ 4, 0, 8, 'drain holes' ] },
		program( s ) {

			const slope = ( s.top - s.base ) / 2 / s.height, inner = s.base / 2 - s.wall + slope * s.wall, over = s.height + 5;
			need( inner > 4, 'The base is too narrow for this wall.' );
			return `_profile = ${ pts( [ [ 0, 0 ], [ s.base / 2, 0 ], [ s.top / 2, s.height ], [ 0, s.height ] ] ) }
_hollow = ${ pts( [ [ 0, s.wall ], [ inner, s.wall ], [ s.base / 2 - s.wall + slope * over, over ], [ 0, over ] ] ) }
pot = revolve(_profile, segs=96) | cut(revolve(_hollow, segs=96))` + ( s.holes ? ` | cut(cyl(2.5, ${ n( s.wall * 4 ) }, segs=24) | radial(${ Math.round( s.holes ) }, r=${ n( inner * 0.55 ) }))` : '' ) + ' | MAT';

		},
	},

	hook: {
		about: 'Wall hook with two screw holes, for coats, keys, headphones; light loads',
		sizes: { height: [ 80, 40, 200, 'of the wall plate' ], width: [ 20, 12, 80, '' ], reach: [ 35, 12, 100, 'how far it comes off the wall' ], thick: [ 6, 4, 15, '' ], tip: [ 18, 8, 60, 'height of the upturned tip' ], screw: [ 4.5, 2.5, 7, 'screw hole diameter' ] },
		program( s ) {

			const t = s.thick, f = Math.min( 10, s.reach / 3 ), top = s.height - 9, low = Math.max( t + f + s.screw, s.height * 0.45 );
			need( top - low > s.screw * 2, 'The plate is too short for two screws: make height larger.' );
			need( s.width > s.screw + 6, 'width must be at least the screw hole plus 6 mm.' );
			return `_side = ${ pts( [ [ 0, 0 ], [ s.reach + t, 0 ], [ s.reach + t, s.tip ], [ s.reach, s.tip ], [ s.reach, t ], [ t + f, t ], [ t, t + f ], [ t, s.height ], [ 0, s.height ] ] ) }
_screw = cyl(${ n( s.screw / 2 ) }, ${ n( t * 4 ) }, axis=x, segs=24)
hook = extrude2d(_side, 0, ${ n( s.width ) }) | cut(_screw, at=(0, ${ n( top ) }, ${ n( s.width / 2 ) })) | cut(_screw, at=(0, ${ n( low ) }, ${ n( s.width / 2 ) })) | MAT`;

		},
	},

	bracket: {
		about: 'Right-angle bracket with a brace in the corner and two holes in each arm',
		sizes: { arm_a: [ 60, 25, 250, 'length of the first arm' ], arm_b: [ 60, 25, 250, 'length of the second arm' ], width: [ 25, 12, 100, '' ], thick: [ 5, 3, 15, '' ], brace: [ 12, 0, 80, 'size of the corner brace' ], screw: [ 4.5, 2.5, 8, 'screw hole diameter' ] },
		program( s ) {

			const t = s.thick, b = Math.max( 0, s.brace ), first = t + b + s.screw, z = n( s.width / 2 );
			need( Math.min( s.arm_a, s.arm_b ) - first > s.screw * 3, 'The arms are too short for two holes beside the brace: make the arms longer or the brace smaller.' );
			need( s.width > s.screw + 6, 'width must be at least the screw hole plus 6 mm.' );
			const holes = ( len, axis, at ) => [ first, len - s.screw - 3 ].map( ( p ) => ` | cut(cyl(${ n( s.screw / 2 ) }, ${ n( t * 4 ) }, axis=${ axis }, segs=24), at=${ at( n( p ) ) })` ).join( '' );
			return `_side = ${ pts( [ [ 0, 0 ], [ s.arm_a, 0 ], [ s.arm_a, t ], ...( b > 0.5 ? [ [ t + b, t ], [ t, t + b ] ] : [ [ t, t ] ] ), [ t, s.arm_b ], [ 0, s.arm_b ] ] ) }
bracket = extrude2d(_side, 0, ${ n( s.width ) })${ holes( s.arm_a, 'y', ( p ) => `(${ p }, 0, ${ z })` ) }${ holes( s.arm_b, 'x', ( p ) => `(0, ${ p }, ${ z })` ) } | MAT`;

		},
	},

	stand: {
		about: 'Desk stand that leans a phone, tablet or card back',
		sizes: { width: [ 70, 20, 250, 'along the device' ], height: [ 95, 40, 220, 'length of the back rest' ], device: [ 12, 3, 40, 'thickness of the device with its case' ], lean: [ 68, 50, 80, 'degrees; 90 would be upright' ], thick: [ 5, 3, 12, '' ] },
		program( s ) {

			const t = s.thick, a = s.lean * Math.PI / 180, foot = [ t + s.device + t / 2, t / 2 ], top = [ foot[ 0 ] + Math.cos( a ) * s.height, foot[ 1 ] + Math.sin( a ) * s.height ];
			const base = Math.max( top[ 0 ] + t * 2, s.height * 0.75 ), mid = [ foot[ 0 ] + Math.cos( a ) * s.height * 0.62, foot[ 1 ] + Math.sin( a ) * s.height * 0.62 ];
			return `_base = extrude2d(${ pts( [ [ 0, 0 ], [ base, 0 ], [ base, t ], [ 0, t ] ] ) }, 0, ${ n( s.width ) })
_lip = extrude2d(${ pts( [ [ 0, 0 ], [ t, 0 ], [ t, t + 10 ], [ 0, t + 10 ] ] ) }, 0, ${ n( s.width ) })
_back = extrude2d(${ pts( bar( foot, top, t ) ) }, 0, ${ n( s.width ) })
_strut = extrude2d(${ pts( bar( [ base - t * 0.7, t * 0.6 ], mid, t ) ) }, 0, ${ n( s.width ) })
stand = _base | add(_lip) | add(_back) | add(_strut) | MAT`;

		},
	},

	clip: {
		about: 'Cable clip with a screw tab',
		sizes: { cable: [ 7, 2, 40, 'cable diameter' ], width: [ 12, 10, 50, '' ], thick: [ 2.4, 1.6, 6, '' ], opening: [ 0.7, 0.4, 0.8, 'mouth, as a share of the cable' ], screw: [ 3.5, 2.5, 6, 'screw hole diameter' ] },
		program( s ) {

			const r = s.cable / 2 + 0.2, o = r + s.thick, tab = s.screw * 2 + 7;
			need( s.width > s.screw + 5, 'width must be at least the screw hole plus 5 mm.' );
			return `_ring = cyl(${ n( o ) }, ${ n( s.width ) }, segs=64, z0=0) | move(0, ${ n( o ) }, 0)
_foot = box(${ n( o + tab ) }, ${ n( s.thick ) }, ${ n( s.width ) }, z0=0) | move(${ n( ( o + tab ) / 2 ) }, ${ n( s.thick / 2 ) }, 0)
clip = _ring | add(_foot) | cut(cyl(${ n( r ) }, ${ n( s.width * 3 ) }, segs=64) | move(0, ${ n( o ) }, 0)) | cut(box(${ n( s.cable * s.opening ) }, ${ n( o * 2 ) }, ${ n( s.width * 3 ) }) | move(0, ${ n( o * 2 ) }, 0)) | cut(cyl(${ n( s.screw / 2 ) }, ${ n( s.thick * 6 ) }, axis=y, segs=24), at=(${ n( o + tab / 2 ) }, 0, ${ n( s.width / 2 ) })) | MAT`;

		},
	},

	knob: {
		about: 'Knob with finger grooves and a hole for a shaft or bolt; printed face down',
		sizes: { across: [ 36, 12, 120, 'diameter' ], height: [ 18, 6, 60, '' ], shaft: [ 6.3, 2, 30, 'hole diameter, with its clearance' ], deep: [ 12, 3, 50, 'depth of the hole' ], grooves: [ 10, 0, 30, '' ] },
		program( s ) {

			need( s.deep <= s.height - 2, 'deep must leave at least 2 mm of the knob.' );
			need( s.across > s.shaft + 6, 'The hole is too big for this knob.' );
			const g = Math.round( s.grooves ), r = s.across / 2, gr = Math.min( r * 0.16, ( r - s.shaft / 2 ) * 0.4 );
			return `_hole = cyl(${ n( s.shaft / 2 ) }, ${ n( s.deep + 5 ) }, segs=48, z0=${ n( s.height - s.deep ) })
knob = cyl(${ n( r ) }, ${ n( s.height ) }, segs=96, z0=0)` + ( g ? ` | cut(cyl(${ n( gr ) }, ${ n( s.height * 3 ) }, segs=20) | radial(${ g }, r=${ n( r + gr * 0.4 ) }))` : '' ) + ' | cut(_hole) | MAT';

		},
	},

	spacer: {
		about: 'Ring, washer, bushing or spacer',
		sizes: { outside: [ 20, 4, 200, 'diameter' ], inside: [ 8.3, 1.5, 190, 'diameter, with its clearance' ], height: [ 10, 0.8, 150, '' ] },
		program( s ) {

			need( s.outside - s.inside >= 2.4, 'The ring would be thinner than 1.2 mm.' );
			return `spacer = pipe(${ n( s.outside / 2 ) }, ${ n( s.inside / 2 ) }, ${ n( s.height ) }, segs=96) | align_z0(0) | MAT`;

		},
	},

	sign: {
		about: 'Name plate or label with raised letters',
		sizes: { width: [ 100, 20, 300, '' ], height: [ 30, 10, 200, '' ], thick: [ 3, 1.2, 10, 'of the plate' ], letters: [ 14, 5, 100, 'letter height' ], raised: [ 1.2, 0.4, 5, 'how far the letters stand up' ] },
		text: true,
		program( s, text ) {

			const t = String( text || '' ).trim();
			need( /^[A-Za-z0-9 .,!?&+#'-]{1,30}$/.test( t ), 'Pass `text`: 1 to 30 plain letters, digits or simple marks.' );
			need( s.letters < s.height - 3, 'The letters are too tall for the plate.' );
			return `_letters = text3d("${ t }", height=${ n( s.letters ) }, depth=${ n( s.raised + 0.5 ) }) | align(x, center, 0) | align(y, center, 0) | align_z0(${ n( s.thick - 0.5 ) })
sign = box(${ n( s.width ) }, ${ n( s.height ) }, ${ n( s.thick ) }, z0=0) | add(_letters) | MAT`;

		},
	},

};

/** The recipe's program with these sizes. Unknown names and sizes out of range are errors that say what is allowed. */
export function recipeProgram( name, given = {}, { text, color = '#d97757' } = {} ) {

	const r = Object.hasOwn( RECIPES, name ) ? RECIPES[ name ] : null;
	need( r, `No recipe "${ name }". Recipes: ${ Object.keys( RECIPES ).join( ', ' ) }.` );
	const sizes = {};
	for ( const k of Object.keys( given || {} ) ) need( Object.hasOwn( r.sizes, k ), `${ name } has no size "${ k }". It has: ${ Object.keys( r.sizes ).join( ', ' ) }.` );
	for ( const [ k, [ def, lo, hi ] ] of Object.entries( r.sizes ) ) {

		const v = given?.[ k ] === undefined || given[ k ] === null ? def : Number( given[ k ] );
		need( Number.isFinite( v ) && v >= lo && v <= hi, `${ k } must be ${ lo } to ${ hi } (mm); got ${ given[ k ] }.` );
		sizes[ k ] = v;

	}

	const c = parseInt( ( /^#?([0-9a-f]{6})$/i.exec( color ) || [ 0, 'd97757' ] )[ 1 ], 16 ), rgb = [ c >> 16, c >> 8 & 255, c & 255 ].map( ( v ) => ( ( v / 255 ) ** 2.2 ).toFixed( 3 ) );
	const program = r.program( sizes, text ); // may work out sizes from others (a box from its compartments)
	return { sizes, program: program.replaceAll( '| MAT', `| mat("plastic", color=(${ rgb.join( ', ' ) }), roughness=0.55)` ) };

}

/** What the model reads before it picks: one line a recipe. */
export function recipeList() {

	return Object.entries( RECIPES ).map( ( [ k, r ] ) => `${ k }: ${ r.about }. ${ Object.entries( r.sizes ).map( ( [ s, [ d, lo, hi, what ] ] ) => `${ s }=${ d } (${ lo }-${ hi }${ what ? ', ' + what : '' })` ).join( '; ' ) }${ r.text ? '; plus text' : '' }` ).join( '\n' );

}

// ------------------------------------------------------------------------------------------------ measuring

/** Printers for the settings list. The size in the text is what counts, so any other printer can be typed in. */
export const PRINTERS = [ 'Bambu Lab A1 mini (180 x 180 x 180)', 'Bambu Lab A1, P1, X1 (256 x 256 x 256)', 'Creality Ender-3 (220 x 220 x 250)', 'Prusa MINI (180 x 180 x 180)', 'Prusa MK4 (250 x 210 x 220)' ];
/** "Bambu Lab A1 mini (180 x 180 x 180)" or "220 220 250" -> [ x, y, z ]. Not set: a small printer, so the part fits most. */
export function printerSize( text ) {

	const s = String( text || '' ), m = /(\d+(?:\.\d+)?)\s*[x×*,]\s*(\d+(?:\.\d+)?)\s*[x×*,]\s*(\d+(?:\.\d+)?)/i.exec( s ) || /^\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/.exec( s ), b = m ? m.slice( 1, 4 ).map( Number ) : [];
	return b.length === 3 && b.every( ( v ) => v >= 20 ) ? b : [ 180, 180, 180 ];

}

/**
 * Measure a solid for printing. t: triangle corners, 9 numbers each, in mm with Z up. bed: [ x, y, z ] of the printer.
 * Returns { size, volume_cm3, pieces, checks: [ { check, ok, says } ] }. It measures shape only: nothing about strength.
 */
export function printCheck( t, { bed = [ 220, 220, 250 ], thin = 0.8 } = {} ) {

	const count = t.length / 9, lo = [ 1e9, 1e9, 1e9 ], hi = [ - 1e9, - 1e9, - 1e9 ];
	for ( let i = 0; i < t.length; i ++ ) { const k = i % 3; if ( t[ i ] < lo[ k ] ) lo[ k ] = t[ i ]; if ( t[ i ] > hi[ k ] ) hi[ k ] = t[ i ]; }
	const size = hi.map( ( v, k ) => v - lo[ k ] );

	// corners that lie together are one corner; pieces are what hangs together through them
	const ids = new Map(), corner = new Int32Array( count * 3 ), parent = [];
	for ( let i = 0; i < count * 3; i ++ ) { const key = [ 0, 1, 2 ].map( ( k ) => Math.round( t[ i * 3 + k ] * 500 ) ).join(); let id = ids.get( key ); if ( id === undefined ) { id = ids.size; ids.set( key, id ); parent.push( id ); } corner[ i ] = id; }
	const find = ( a ) => { while ( parent[ a ] !== a ) a = parent[ a ] = parent[ parent[ a ] ]; return a; };
	const edges = new Map(), normal = new Float64Array( count * 3 ), area = new Float64Array( count );
	let volume = 0, base = 0, over = 0, open = 0;
	const hanging = [];
	for ( let f = 0; f < count; f ++ ) {

		const [ a, b, c ] = [ corner[ f * 3 ], corner[ f * 3 + 1 ], corner[ f * 3 + 2 ] ], o = f * 9;
		parent[ find( a ) ] = find( b ); parent[ find( b ) ] = find( c );
		if ( a !== b && b !== c && c !== a ) for ( const [ p, q ] of [ [ a, b ], [ b, c ], [ c, a ] ] ) { const k = p < q ? p + '_' + q : q + '_' + p; edges.set( k, ( edges.get( k ) || 0 ) + ( p < q ? 1 : - 1 ) ); }
		const ux = t[ o + 3 ] - t[ o ], uy = t[ o + 4 ] - t[ o + 1 ], uz = t[ o + 5 ] - t[ o + 2 ], vx = t[ o + 6 ] - t[ o ], vy = t[ o + 7 ] - t[ o + 1 ], vz = t[ o + 8 ] - t[ o + 2 ];
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot( nx, ny, nz ) || 1;
		area[ f ] = l / 2; normal.set( [ nx / l, ny / l, nz / l ], f * 3 );
		volume += ( t[ o ] * nx + t[ o + 1 ] * ny + t[ o + 2 ] * nz ) / 6;
		const top = Math.max( t[ o + 2 ], t[ o + 5 ], t[ o + 8 ] ) - lo[ 2 ];
		if ( nz / l < - 0.99 && top < 0.05 ) base += l / 2; else if ( nz / l < - 0.72 ) hanging.push( f );

	}

	for ( const v of edges.values() ) if ( v !== 0 ) open ++; // every edge is walked once each way on a closed surface
	const roots = new Set(); for ( let i = 0; i < parent.length; i ++ ) roots.add( find( i ) );

	// Overhangs are judged one patch at a time: a row of small screw holes prints, one wide ceiling does not.
	const patch = parent.map( ( _, i ) => i ), top = ( a ) => { while ( patch[ a ] !== a ) a = patch[ a ] = patch[ patch[ a ] ]; return a; }, sums = new Map();
	for ( const f of hanging ) { patch[ top( corner[ f * 3 ] ) ] = top( corner[ f * 3 + 1 ] ); patch[ top( corner[ f * 3 + 1 ] ) ] = top( corner[ f * 3 + 2 ] ); }
	for ( const f of hanging ) { const k = top( corner[ f * 3 ] ); sums.set( k, ( sums.get( k ) || 0 ) + area[ f ] ); }
	for ( const v of sums.values() ) over = Math.max( over, v );

	// Thinnest wall: from points on the surface, straight in, to the opposite face.
	let wall = Infinity;
	const order = Array.from( area.keys() ).filter( ( f ) => area[ f ] > 0.2 ).sort( ( a, b ) => area[ b ] - area[ a ] ).slice( 0, 700 );
	for ( const f of order ) for ( const [ wa, wb, wc ] of area[ f ] > 30 ? [ [ 1 / 3, 1 / 3, 1 / 3 ], [ 0.7, 0.15, 0.15 ], [ 0.15, 0.7, 0.15 ], [ 0.15, 0.15, 0.7 ] ] : [ [ 1 / 3, 1 / 3, 1 / 3 ] ] ) {

		const o = f * 9, d = [ - normal[ f * 3 ], - normal[ f * 3 + 1 ], - normal[ f * 3 + 2 ] ];
		const p = [ 0, 1, 2 ].map( ( k ) => t[ o + k ] * wa + t[ o + 3 + k ] * wb + t[ o + 6 + k ] * wc );
		let hit = Infinity, facing = 0;
		for ( let g = 0; g < count; g ++ ) {

			const dn = d[ 0 ] * normal[ g * 3 ] + d[ 1 ] * normal[ g * 3 + 1 ] + d[ 2 ] * normal[ g * 3 + 2 ];
			if ( dn < 0.05 ) continue; // only faces that look away can be the far side
			const q = g * 9, s = ( ( t[ q ] - p[ 0 ] ) * normal[ g * 3 ] + ( t[ q + 1 ] - p[ 1 ] ) * normal[ g * 3 + 1 ] + ( t[ q + 2 ] - p[ 2 ] ) * normal[ g * 3 + 2 ] ) / dn;
			if ( s < 1e-3 || s >= hit ) continue;
			const x = [ p[ 0 ] + d[ 0 ] * s, p[ 1 ] + d[ 1 ] * s, p[ 2 ] + d[ 2 ] * s ];
			let inside = true;
			for ( let e = 0; e < 3 && inside; e ++ ) {

				const i = q + e * 3, j = q + ( e + 1 ) % 3 * 3, ex = t[ j ] - t[ i ], ey = t[ j + 1 ] - t[ i + 1 ], ez = t[ j + 2 ] - t[ i + 2 ], hx = x[ 0 ] - t[ i ], hy = x[ 1 ] - t[ i + 1 ], hz = x[ 2 ] - t[ i + 2 ];
				inside = ( ey * hz - ez * hy ) * normal[ g * 3 ] + ( ez * hx - ex * hz ) * normal[ g * 3 + 1 ] + ( ex * hy - ey * hx ) * normal[ g * 3 + 2 ] >= - 1e-6;

			}

			if ( inside ) { hit = s; facing = dn; }

		}

		if ( facing > 0.85 && hit < wall ) // nearly parallel faces make a wall; the sharp rim of a slope is not one
			 wall = hit;

	}

	const mm = ( v ) => Math.round( v * 10 ) / 10, fits = ( size[ 0 ] <= bed[ 0 ] && size[ 1 ] <= bed[ 1 ] || size[ 1 ] <= bed[ 0 ] && size[ 0 ] <= bed[ 1 ] ) && size[ 2 ] <= bed[ 2 ];
	const steady = size[ 2 ] < ( base >= 60 ? 6 : 2 ) * Math.sqrt( base );
	const checks = [
		{ check: 'closed', ok: open === 0 && volume > 0, says: open ? `${ open } open or doubled edges: a slicer may fill it wrongly.` : volume > 0 ? 'One closed surface, no gaps.' : 'It is inside out.' },
		{ check: 'fits the printer', ok: fits, says: `${ size.map( mm ).join( ' x ' ) } mm on a ${ bed.join( ' x ' ) } mm printer.` + ( fits ? '' : ' Make it smaller or split it.' ) },
		{ check: 'flat on the bed', ok: steady, says: `${ Math.round( base ) } mm2 touches the bed.` + ( steady ? '' : ' Too little for its height: turn it onto a larger flat side, or widen its foot.' ) },
		{ check: 'thinnest wall', ok: wall >= thin, says: wall === Infinity ? 'Could not be measured.' : `About ${ mm( wall ) } mm at the points sampled.` + ( wall >= thin ? '' : ` Under ${ thin } mm may not print with a 0.4 mm nozzle: thicken it.` ) },
		{ check: 'supports', ok: over < 60, says: over < 1 ? 'Nothing hangs in the air.' : `${ Math.round( over ) } mm2 in one place faces down at more than 45 degrees` + ( over < 60 ? ': small enough to bridge.' : ': turn the part, slope it, or switch supports on in the slicer.' ) },
	];
	if ( wall === Infinity ) checks[ 3 ].ok = false;
	return { size: size.map( mm ), volume_cm3: Math.round( volume / 100 ) / 10, pieces: roots.size, checks };

}

/**
 * What a look straight down finds: every opening (a hole, pocket or compartment) with its size, depth and place in mm.
 * The checks above pass a holder whose holes were forgotten; this list does not have them.
 */
export function openingsFromAbove( t ) {

	const lo = [ 1e9, 1e9, 1e9 ], hi = [ - 1e9, - 1e9, - 1e9 ];
	for ( let i = 0; i < t.length; i ++ ) { const k = i % 3; if ( t[ i ] < lo[ k ] ) lo[ k ] = t[ i ]; if ( t[ i ] > hi[ k ] ) hi[ k ] = t[ i ]; }
	const step = Math.max( 0.5, Math.max( hi[ 0 ] - lo[ 0 ], hi[ 1 ] - lo[ 1 ] ) / 300 ), W = Math.ceil( ( hi[ 0 ] - lo[ 0 ] ) / step ) + 2, H = Math.ceil( ( hi[ 1 ] - lo[ 1 ] ) / step ) + 2, z = new Float32Array( W * H );
	const X = ( i ) => lo[ 0 ] + ( i - 0.5037 ) * step, Y = ( j ) => lo[ 1 ] + ( j - 0.5071 ) * step; // a hair off the middle, so rays miss shared edges
	for ( let f = 0; f < t.length; f += 9 ) {

		const [ ax, ay, az, bx, by, bz, cx, cy, cz ] = t.slice( f, f + 9 ), area = ( bx - ax ) * ( cy - ay ) - ( by - ay ) * ( cx - ax );
		if ( area < 1e-9 ) continue; // faces that look up
		const i0 = Math.max( 0, Math.floor( ( Math.min( ax, bx, cx ) - lo[ 0 ] ) / step ) ), i1 = Math.min( W - 1, Math.ceil( ( Math.max( ax, bx, cx ) - lo[ 0 ] ) / step ) + 1 ), j0 = Math.max( 0, Math.floor( ( Math.min( ay, by, cy ) - lo[ 1 ] ) / step ) ), j1 = Math.min( H - 1, Math.ceil( ( Math.max( ay, by, cy ) - lo[ 1 ] ) / step ) + 1 );
		for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) {

			const x = X( i ), y = Y( j ), u = ( ( cx - bx ) * ( y - by ) - ( cy - by ) * ( x - bx ) ) / area, v = ( ( ax - cx ) * ( y - cy ) - ( ay - cy ) * ( x - cx ) ) / area;
			if ( u >= 0 && v >= 0 && u + v <= 1 ) z[ j * W + i ] = Math.max( z[ j * W + i ], u * az + v * bz + ( 1 - u - v ) * cz - lo[ 2 ] );

		}

	}

	// Pour water over it: what holds water, or would if the hole had a floor, is an opening.
	const water = new Float32Array( W * H ).fill( Infinity ), levels = [], q = ( k, w ) => { water[ k ] = w; ( levels[ Math.round( w * 10 ) ] ??= [] ).push( k ); };
	const next = ( k ) => { const i = k % W, j = ( k - i ) / W; return [ i > 0 ? k - 1 : - 1, i < W - 1 ? k + 1 : - 1, j > 0 ? k - W : - 1, j < H - 1 ? k + W : - 1 ].filter( ( m ) => m >= 0 ); };
	for ( let k = 0; k < W * H; k ++ ) if ( next( k ).length < 4 ) q( k, z[ k ] );
	for ( let L = 0; L < levels.length; L ++ ) for ( const k of levels[ L ] || [] ) for ( const m of next( k ) ) if ( water[ m ] === Infinity ) q( m, Math.max( z[ m ], water[ k ] ) );
	const flood = ( start, seen, inside ) => { const list = [ start ]; seen[ start ] = 1; for ( const c of list ) for ( const m of next( c ) ) if ( ! seen[ m ] && inside( m ) ) { seen[ m ] = 1; list.push( m ); } return list; };
	const big = ( list ) => list.length * step * step > 2, depth = ( k ) => water[ k ] - z[ k ], seen = new Uint8Array( W * H ), seen2 = new Uint8Array( W * H ), out = [];
	for ( let k = 0; k < W * H; k ++ ) {

		if ( seen[ k ] || depth( k ) < 1 ) continue;
		const all = flood( k, seen, ( m ) => depth( m ) >= 1 ), deepest = all.reduce( ( a, c ) => Math.max( a, depth( c ) ), 0 );
		if ( ! big( all ) ) continue;
		// compartments whose dividers stop below the rim are one pool: count its deep parts
		const cells = all.filter( ( c ) => ! seen2[ c ] && depth( c ) > deepest / 2 ).reduce( ( a, c ) => { if ( ! seen2[ c ] ) a.push( flood( c, seen2, ( m ) => depth( m ) > deepest / 2 ) ); return a; }, [] ).filter( big );
		for ( const list of cells.length > 1 ? cells : [ all ] ) {

			let i0 = W, i1 = 0, j0 = H, j1 = 0, deep = 0, through = false;
			for ( const c of list ) { const i = c % W, j = ( c - i ) / W; i0 = Math.min( i0, i ); i1 = Math.max( i1, i ); j0 = Math.min( j0, j ); j1 = Math.max( j1, j ); deep = Math.max( deep, depth( c ) ); if ( z[ c ] === 0 ) through = true; }
			out.push( { x: Math.round( ( i1 - i0 + 1 ) * step ), y: Math.round( ( j1 - j0 + 1 ) * step ), deep: Math.round( deep ), through, at: [ Math.round( X( ( i0 + i1 ) / 2 ) - ( lo[ 0 ] + hi[ 0 ] ) / 2 ), Math.round( Y( ( j0 + j1 ) / 2 ) - ( lo[ 1 ] + hi[ 1 ] ) / 2 ) ] } );

		}

	}

	return out.sort( ( a, b ) => b.x * b.y - a.x * a.y );

}

/** Binary STL in millimetres, Z up, standing on the bed, centred on 0,0. */
export function toSTL( t, name = 'part' ) {

	const count = t.length / 9, out = new ArrayBuffer( 84 + count * 50 ), v = new DataView( out ), lo = [ 1e9, 1e9, 1e9 ], hi = [ - 1e9, - 1e9, - 1e9 ];
	for ( let i = 0; i < t.length; i ++ ) { lo[ i % 3 ] = Math.min( lo[ i % 3 ], t[ i ] ); hi[ i % 3 ] = Math.max( hi[ i % 3 ], t[ i ] ); }
	const off = [ ( lo[ 0 ] + hi[ 0 ] ) / 2, ( lo[ 1 ] + hi[ 1 ] ) / 2, lo[ 2 ] ];
	[ ...`three.js panel, mm: ${ name }`.replace( /[^\x20-\x7e]/g, '?' ).slice( 0, 79 ) ].forEach( ( c, i ) => v.setUint8( i, c.charCodeAt( 0 ) ) );
	v.setUint32( 80, count, true );
	for ( let f = 0; f < count; f ++ ) {

		const p = Array.from( { length: 9 }, ( _, k ) => t[ f * 9 + k ] - off[ k % 3 ] ), u = [ 3, 4, 5 ].map( ( k ) => p[ k ] - p[ k - 3 ] ), w = [ 6, 7, 8 ].map( ( k ) => p[ k ] - p[ k - 6 ] );
		const m = [ u[ 1 ] * w[ 2 ] - u[ 2 ] * w[ 1 ], u[ 2 ] * w[ 0 ] - u[ 0 ] * w[ 2 ], u[ 0 ] * w[ 1 ] - u[ 1 ] * w[ 0 ] ], l = Math.hypot( ...m ) || 1;
		[ ...m.map( ( x ) => x / l ), ...p ].forEach( ( x, k ) => v.setFloat32( 84 + f * 50 + k * 4, x, true ) );

	}

	return out;

}
