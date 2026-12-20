// character-describe.js — "Describe my picture": a picture becomes a short, coarse, editable text description of a
// character TYPE (hair, skin tone, build, outfit...), never of a specific person. The server asks the model with the
// fixed prompt below and keeps only the listed traits (coarse()), so face geometry, measurements other than an
// approximate height, names, identifying marks and "looks like" never reach the user's prompt. Pure functions: the
// server (humanoit.mjs) and the tests import this file.

export const TRAITS = [
	[ 'hair', 'hair colour, length and style, e.g. "dark brown, long, high ponytail"' ],
	[ 'skin', 'skin tone, e.g. "light olive"' ],
	[ 'descent', 'apparent ethnicity or descent in one or two words, or "unclear"' ],
	[ 'height', 'approximate height as one number in cm, e.g. "about 165 cm"' ],
	[ 'build', 'build in plain words: slim, average, athletic, muscular, curvy, heavy-set' ],
	[ 'body_shape', 'body shape in a few plain words, e.g. "broad shoulders, narrow hips"' ],
	[ 'eyes', 'eye colour only' ],
	[ 'outfit', 'clothes and style in a few words' ],
	[ 'age_band', 'one of: 20s, 30s, 40s, 50s, 60s, 70s or older' ],
	[ 'art_style', 'realistic or anime' ],
];

export const DESCRIBE_PROMPT = [
	'You describe the main figure in a picture as a character TYPE for a character editor. Answer with JSON only.',
	'First decide whether the figure is clearly an adult (20 or older). If the figure could be under 18, or the age is unclear, answer exactly {"adult":"no"} or {"adult":"unclear"} and nothing else.',
	'Otherwise answer {"adult":"yes", ' + TRAITS.map( ( [ k ] ) => `"${ k }":"..."` ).join( ', ' ) + '} with these fields:',
	...TRAITS.map( ( [ k, d ] ) => `- ${ k }: ${ d }` ),
	'Each value is a few plain words. Never describe face shape or features (nose, jaw, chin, cheeks, lips, eye shape, brows), never give ratios, distances or measurements other than the approximate height, never name or guess who the person is, never say who they look like, and never mention tattoos, scars, moles, birthmarks or other identifying marks.',
].join( '\n' );

const AGES = [ '20s', '30s', '40s', '50s', '60s', '70s or older' ];
// Words that mean the value went past a coarse trait: face geometry, measurements, identity, marks.
const FORBIDDEN = /\b(nose|nasal|jaw|chin|cheek|cheekbones?|lips?|mouth|brows?|eyebrows?|eyelids?|eye[- ]?shape|almond|hooded|monolid|forehead|temples?|philtrum|dimples?|ratio|proportion|symmetr\w*|distance|spacing|mm|millimet\w*|inch\w*|tattoo\w*|scars?|moles?|birthmarks?|freckle pattern|piercing\w*|looks? like|resembl\w*|lookalike|celebrity|famous|actor|actress|singer|model named|named|name is|identity|person called)\b/i;
const TWO_CAPS = /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/; // "Jennifer Lopez"-style names

/** Parse the model's reply (JSON, maybe fenced or with text around it). */
export function parseReply( text ) {

	const s = String( text || '' );
	const m = s.match( /\{[\s\S]*\}/ );
	if ( ! m ) return null;
	try { return JSON.parse( m[ 0 ] ); } catch { return null; }

}

/**
 * Keep only coarse traits. Returns { ok, refused, text, traits, dropped }. ok=false + refused when the figure is not
 * clearly adult (or the reply could not be read). dropped lists the field names that were removed and why.
 */
export function coarse( reply ) {

	const r = typeof reply === 'string' ? parseReply( reply ) : reply;
	if ( ! r || typeof r !== 'object' ) return { ok: false, refused: 'The picture could not be described. Try another picture.' };
	const adult = String( r.adult || '' ).toLowerCase();
	if ( adult !== 'yes' ) return { ok: false, refused: adult === 'no' ? 'The figure in this picture may be under 18, so it was not described.' : 'The age in this picture is unclear, so it was not described. Character mode only makes adults.' };
	const traits = {}, dropped = [];
	for ( const [ k ] of TRAITS ) {

		let v = r[ k ];
		if ( v == null || v === '' ) continue;
		v = String( v ).replace( /\s+/g, ' ' ).trim();
		if ( v.length > 70 ) { dropped.push( `${ k } (too long)` ); continue; }
		if ( FORBIDDEN.test( v ) || ( k !== 'descent' && TWO_CAPS.test( v ) ) ) { dropped.push( `${ k } (not a coarse trait)` ); continue; }
		if ( k === 'descent' && ( v.length > 30 || v.split( ' ' ).length > 3 ) ) { dropped.push( 'descent (more than a few words)' ); continue; }
		if ( k === 'age_band' ) {

			const a = AGES.find( ( x ) => v.toLowerCase().startsWith( x.slice( 0, 3 ).toLowerCase() ) );
			if ( ! a ) { dropped.push( 'age_band (not an adult band)' ); continue; }
			v = a;

		}
		if ( k === 'height' ) {

			const n = + ( v.match( /\d{3}/ ) || [] )[ 0 ];
			if ( ! ( n >= 140 && n <= 215 ) ) { dropped.push( 'height (not a plausible adult height)' ); continue; }
			v = `about ${ Math.round( n / 5 ) * 5 } cm`; // coarse: nearest 5 cm

		}
		if ( k === 'art_style' ) v = /anime|manga|cartoon|illustrat|drawn/i.test( v ) ? 'anime' : 'realistic';
		if ( /\d/.test( v ) && k !== 'height' && k !== 'age_band' ) { dropped.push( `${ k } (numbers)` ); continue; }
		traits[ k ] = v;

	}
	for ( const k of Object.keys( r ) ) if ( k !== 'adult' && ! TRAITS.some( ( [ t ] ) => t === k ) ) dropped.push( `${ k } (not on the trait list)` );
	if ( ! traits.age_band ) return { ok: false, refused: 'No adult age band came back, so the picture was not described.' };
	return { ok: true, text: toText( traits ), traits, dropped };

}

/** One editable sentence for the chat box. */
export function toText( t ) {

	const parts = [];
	parts.push( `An adult in their ${ t.age_band }${ t.descent && t.descent !== 'unclear' ? `, ${ t.descent }` : '' }` );
	if ( t.skin ) parts.push( `${ t.skin } skin` );
	if ( t.hair ) parts.push( `${ t.hair } hair` );
	if ( t.eyes ) parts.push( `${ t.eyes } eyes` );
	if ( t.height ) parts.push( t.height );
	if ( t.build ) parts.push( `${ t.build } build` );
	if ( t.body_shape ) parts.push( t.body_shape );
	if ( t.outfit ) parts.push( `wearing ${ t.outfit }` );
	return `Make a character: ${ parts.join( ', ' ) }. Style: ${ t.art_style || 'realistic' }.`;

}
