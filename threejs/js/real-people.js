// game.realPerson( { name: 'Cook', sex: 'male', age: 54, clothes: 'cook', mood: 'tired' } ): one realistic, dressed grown person that
// breathes, blinks, looks about, walks and runs. The settings are plain words; everything left out is chosen from the name.
// The panel and exported games both load this file. A saved scene holds only the settings, and the person is made again from them.
import * as THREE from 'three';
import { loadPack, seeded, MOODS, HAIR, SCREEN } from './real-face.js';
import { loadBodies, makePerson, BUILDS, ARMS, fadeSkin } from './real-person.js';

export const CREDIT = 'Realistic people: face shapes and expressions from GNM Head by Google (Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0), changed and packed for this panel; bodies, skins and clothes from MakeHuman (CC0, http://www.makehumancommunity.org).';
const BANDS = [ 'young', 'middleage', 'old' ], KINDS = [ 'african', 'asian', 'caucasian' ], SUITS = [ 'male_casualsuit01', 'male_casualsuit02', 'male_casualsuit03', 'male_casualsuit04', 'male_casualsuit05', 'male_casualsuit06', 'male_elegantsuit01', 'male_worksuit01', 'female_casualsuit01', 'female_casualsuit02', 'female_elegantsuit01', 'female_sportsuit01' ];
/** The files an exported game carries, by folder. */
export const FILES = { gnm: [ 'face.bin.gz', 'skins.json', 'shade.jpg', 'hairmap.jpg', ...BANDS.map( ( b ) => `bumps_${ b }.jpg` ), ...BANDS.flatMap( ( b ) => KINDS.flatMap( ( k ) => [ 'female', 'male' ].map( ( s ) => `skin_${ b }_${ k }_${ s }.jpg` ) ) ) ], makehuman: [ 'body.bin.gz', 'body_light.jpg', 'body_dark.jpg', 'body_light_m.jpg', 'body_dark_f.jpg' ] }; // clothes: read from the body file (clothesFiles)
export const clothesFiles = ( meta ) => Object.entries( meta.clothes ).flatMap( ( [ n, c ] ) => [ n + '.jpg', ...( c.normal ? [ n + '_n.jpg' ] : [] ) ] );

// What the words mean. Colours: top, bottom, shirt (the one under a jacket).
export const CLOTHES = {
	casual: { male: 'male_casualsuit04', female: 'female_casualsuit01', tops: [ '#2f4a63', '#7d2f2b', '#4c5b3f', '#d9d4c8', '#2b2d33', '#8a6d3b' ] },
	't-shirt': { male: 'male_casualsuit06', female: 'female_casualsuit01', tops: [ '#e6e2d8', '#2b2d33', '#34506b', '#6f7f5c' ] },
	sweater: { male: 'male_casualsuit02', female: 'male_casualsuit02', tops: [ '#4a5a48', '#6b3434', '#37455c', '#b9ab90' ] },
	shirt: { male: 'male_casualsuit01', female: 'male_casualsuit01', tops: [ '#5d7899', '#dfe3e6', '#7f8f79', '#8c5a4a' ] },
	'striped shirt': { male: 'male_casualsuit03', female: 'male_casualsuit03' },
	jacket: { male: 'male_casualsuit05', female: 'male_casualsuit05' },
	shorts: { male: 'male_casualsuit06', female: 'female_casualsuit02', short: true, tops: [ '#d8cfae', '#3d6a78', '#a4483c' ] },
	suit: { male: 'male_elegantsuit01', female: 'male_elegantsuit01', shoes: 'black' },
	skirt: { male: 'female_elegantsuit01', female: 'female_elegantsuit01', shoes: 'black' },
	sport: { male: 'male_casualsuit06', female: 'female_sportsuit01', shoes: 'trainers', short: true, tops: [ '#2c6e8f', '#b5452f', '#e3e0d6', '#4c7a3f' ], shorts: '#24272f' },
	overalls: { male: 'male_worksuit01', female: 'male_worksuit01', shoes: 'boots' },
	office: { male: 'male_casualsuit01', female: 'female_elegantsuit01', top: '#cfdbe6', bottom: '#2b2f3a', shoes: 'black' },
	cook: { male: 'male_casualsuit01', female: 'male_casualsuit01', top: '#f0eee8', bottom: '#23262e', apron: { color: '#f3f1ea' }, shoes: 'black' },
	waiter: { male: 'male_casualsuit01', female: 'male_casualsuit01', top: '#f0eee8', bottom: '#1d1f25', apron: { color: '#1f2126' }, shoes: 'black' },
	nurse: { male: 'male_casualsuit06', female: 'female_casualsuit01', top: '#3f8f94', bottom: '#3f8f94', shoes: 'trainers' },
	mechanic: { male: 'male_worksuit01', female: 'male_worksuit01', bottom: '#33465e', top: '#9a9a94', shoes: 'boots' },
	farmer: { male: 'male_worksuit01', female: 'male_worksuit01', bottom: '#4d6076', top: '#a6483a', shoes: 'boots' },
	guard: { male: 'male_casualsuit01', female: 'male_casualsuit01', top: '#26324a', bottom: '#1f2735', shoes: 'black' },
	swimsuit: { male: 'none', female: 'none', shoes: 'none', bare: true, paint: { male: [ 2, 5 ], female: [ 2, 3, 4 ] }, top: '#1d3557' }, // painted on the body: trunks for a man, one piece for a woman
	bikini: { male: 'none', female: 'none', shoes: 'none', bare: true, paint: { male: [ 2, 5 ], female: [ 2, 3 ] }, top: '#c2203a' },
	underwear: { male: 'none', female: 'none', shoes: 'none', bare: true, mature: true, paint: { male: [ 2 ], female: [ 2, 3 ] }, top: '#f2f0ec' },
	lingerie: { male: 'none', female: 'none', shoes: 'none', bare: true, mature: true, paint: { male: [ 2 ], female: [ 2, 3 ] }, top: '#15121a', stockings: '#0c0a10', trim: true }, // a woman also gets stockings to the thigh
	nude: { male: 'none', female: 'none', shoes: 'none', bare: true, mature: true }, // only with mature mode (18+) on: makeRealPeople refuses it otherwise
};
const SHOES = { brown: 'shoes01', trainers: 'shoes02', black: 'shoes03', boots: 'shoes04' }, OUTFIT = Object.fromEntries( SUITS.map( ( s ) => [ s, s ] ) );
const HAIR_COLOURS = { black: '#120d0b', 'dark brown': '#24160e', brown: '#3f2616', 'light brown': '#6a4526', blonde: '#b08a50', blond: '#b08a50', red: '#7c2f14', ginger: '#8a3d17', auburn: '#5a2415', grey: '#4a4542', gray: '#4a4542', white: '#8d8a86', silver: '#77736f', chestnut: '#4a2a17', sandy: '#8f6f45', fair: '#a5814c', 'salt and pepper': '#3a3532', dark: '#24160e', pink: '#f06aa8', blue: '#3b6fd6', purple: '#8a3fd0', violet: '#8a3fd0', lavender: '#b79be8', green: '#3fae6a', teal: '#2aa6a0', mint: '#8fdcc0', orange: '#f08a2c', crimson: '#c2203a' }, WORDS = { short: 'crop', shaved: 'buzz', 'swept back': 'swept_back', 'side part': 'side_part', 'side parting': 'side_part', parted: 'side_part', cropped: 'crop', 'shoulder length': 'shoulder', 'shoulder-length': 'shoulder', 'medium': 'shoulder', 'very long': 'long', flowing: 'long', curls: 'curly', afro: 'curly', 'no hair': 'none', balding: 'receding', thinning: 'receding' };
const EYES = { brown: '#3b2213', 'dark brown': '#24140c', blue: '#4a6d86', green: '#5d6b45', hazel: '#5b4a26', grey: '#66727a', gray: '#66727a' }, SKINS = { pale: '#d9b19a', fair: '#d3a78d', light: '#c99b80', medium: '#b98c6b', olive: '#a98260', tan: '#a87850', brown: '#85573c', 'dark brown': '#5f3d2b', dark: '#523526', black: '#432b20' };
const PEOPLES = { white: 'white', european: 'white', caucasian: 'white', black: 'black', african: 'black', asian: 'asian', 'east asian': 'asian', 'middle eastern': 'middle_eastern', middle_eastern: 'middle_eastern', arab: 'middle_eastern', 'north african': 'middle_eastern' };
const FEEL = [ ...new Set( Object.values( MOODS ).flatMap( ( m ) => Object.keys( m ) ).concat( 'eyes_closed', 'jaw_drop', 'lip_corner_puller', 'lip_pucker', 'lip_funneler' ) ) ];
const FEELS = { neutral: 'calm', serious: 'calm', relaxed: 'calm', grumpy: 'angry', stern: 'angry', annoyed: 'angry', friendly: 'smile', smiling: 'smile', cheerful: 'happy', joyful: 'happy', laughing: 'happy', exhausted: 'tired', sleepy: 'tired', bored: 'tired', scared: 'worried', afraid: 'worried', nervous: 'worried', shocked: 'surprised', unhappy: 'sad' };
const list = ( o ) => ( Array.isArray( o ) ? o : Object.keys( o ) ).map( ( k ) => `"${ k }"` ).join( ', ' ), show = ( v ) => typeof v === 'function' ? 'a function' : JSON.stringify( v )?.slice( 0, 60 ) ?? String( v ), hash = ( t ) => { let h = 7; for ( const c of String( t ) ) h = Math.imul( h, 31 ) + c.charCodeAt( 0 ) | 0; return Math.abs( h ) % 100000 + 1; };
const isColour = ( v ) => v?.isColor || ( Number.isInteger( v ) && v >= 0 && v <= 0xffffff ) || ( typeof v === 'string' && ( /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test( v ) || /^(rgb|hsl)a?\([^()]+\)$/i.test( v ) || Object.hasOwn( THREE.Color.NAMES, v.toLowerCase() ) ) ), hex = ( v ) => '#' + new THREE.Color( v ).getHexString();
const SETTINGS = [ 'name', 'sex', 'age', 'height', 'build', 'weight', 'muscle', 'ancestry', 'skin', 'eyes', 'hair', 'beard', 'moustache', 'stubble', 'clothes', 'top', 'bottom', 'stockings', 'shirt', 'apron', 'shoes', 'mood', 'arms', 'face', 'at', 'rotY', 'speed', 'detail', 'style' ];

const ARM_WORDS = { hang: 'down', rest: 'down', relaxed: 'down', idle: 'down', none: 'down', hold: 'hold', holding: 'hold', forward: 'hold', aim: 'hold', torch: 'hold', cup: 'upright', mug: 'upright', drink: 'upright', drinking: 'upright', umbrella: 'upright', sword: 'upright', pointing: 'point', touch: 'reach', touching: 'reach', hug: 'embrace', hugging: 'embrace', carrying: 'carry', tray: 'carry', offer: 'carry', up: 'raise', raised: 'raise', lift: 'raise', waving: 'wave', greet: 'wave', hello: 'wave', talking: 'talk', gesture: 'talk', chat: 'talk', explain: 'talk', 'hands on hips': 'hips', akimbo: 'hips' }, PAIRS = [ 'down', 'carry', 'talk', 'hips' ];
/** 'hold' (the right arm), 'carry', 'talk', 'hips' and 'down' (both), or { right: 'hold', left: 'down' }. */
function armsOf( v ) {

	const one = ( w ) => { const n = String( w ).trim().toLowerCase().replace( /_/g, ' ' ), f = Object.hasOwn( ARMS, n ) ? n : Object.hasOwn( ARM_WORDS, n ) ? ARM_WORDS[ n ] : null; if ( typeof w !== 'string' || ! f ) throw new Error( `arms must be one of ${ list( ARMS ) }, or { right: "hold", left: "down" }, not ${ show( w ) }` ); return f; };
	if ( ! v || typeof v !== 'object' ) { const f = one( v ); return PAIRS.includes( f ) ? { L: f, R: f } : { L: 'down', R: f }; }
	const out = {}; for ( const [ k, w ] of Object.entries( v ) ) { const s = { left: 'L', l: 'L', arml: 'L', handl: 'L', right: 'R', r: 'R', armr: 'R', handr: 'R' }[ k.toLowerCase() ]; if ( ! s ) throw new Error( `arms: "${ k }" must be right or left` ); out[ s ] = one( w ); } return out;

}

/** Plain words to exact settings. All mistakes at once, so that one more try is enough. */
export function understand( o, notes = [] ) {

	const wrong = [], low = ( v ) => String( v ).trim().toLowerCase(), odd = Object.keys( o ).filter( ( k ) => ! SETTINGS.includes( k ) );
	if ( odd.length ) notes.push( `game.realPerson: ${ list( odd ) } is not a setting and does nothing. Settings: ${ SETTINGS.join( ', ' ) }` );
	const number = ( k, a, b, v = o[ k ] ) => { if ( v === undefined || v === null ) return undefined; if ( ! Number.isFinite( v ) || v < a || v > b ) { wrong.push( `${ k } must be a number from ${ a } to ${ b }, not ${ show( v ) }` ); return undefined; } return v; };
	const word = ( k, map, v = o[ k ] ) => { if ( v === undefined || v === null ) return undefined; const w = low( v ).replace( /_/g, ' ' ), f = Object.keys( map ).find( ( q ) => q.replace( /_/g, ' ' ) === w ); if ( typeof v !== 'string' || ! f ) { wrong.push( `${ k } must be one of ${ list( map ) }, not ${ show( v ) }` ); return undefined; } return map[ f ]; };
	const colour = ( k, map = {}, v = o[ k ] ) => { if ( v === undefined || v === null ) return undefined; if ( typeof v === 'string' && Object.hasOwn( map, low( v ) ) ) return map[ low( v ) ]; if ( ! isColour( v ) ) { wrong.push( `${ k } must be ${ Object.keys( map ).length ? `one of ${ list( map ) } or ` : '' }a colour such as "#aa3344", not ${ show( v ) }` ); return undefined; } return hex( v ); };
	const amount = ( k, yes ) => o[ k ] === true ? yes : o[ k ] === false ? 0 : number( k, 0, 1 ) ?? 0;

	const name = o.name === undefined ? 'Person' : typeof o.name === 'string' && o.name ? o.name : ( wrong.push( `name must be a text, not ${ show( o.name ) }` ), 'Person' ), face = number( 'face', 0, 1e9 ) ?? hash( name ), rnd = seeded( face + 500 ), r = Array.from( { length: 8 }, rnd ), pick = ( l, i ) => l[ Math.floor( r[ i ] * l.length ) ];
	const sex = word( 'sex', { male: 'male', female: 'female', man: 'male', woman: 'female' } ) ?? ( o.beard || o.moustache || r[ 0 ] < 0.5 ? 'male' : 'female' ), age = number( 'age', 18, 95 ) ?? Math.round( 22 + r[ 1 ] * 38 );
	let ancestry; if ( o.ancestry && typeof o.ancestry === 'object' ) { ancestry = {}; for ( const [ k, v ] of Object.entries( o.ancestry ) ) { const a = word( 'ancestry', PEOPLES, k ), n = number( `ancestry "${ k }"`, 0, 1000, v ); if ( a && n ) ancestry[ a ] = ( ancestry[ a ] ?? 0 ) + n; } if ( ! Object.keys( ancestry ).length ) ancestry = { white: 1 }; } else { const a = word( 'ancestry', PEOPLES ); ancestry = { [ a ?? ( /^(brown|dark|black|dark brown)$/.test( low( o.skin ) ) ? 'black' : /^(pale|fair)$/.test( low( o.skin ) ) ? 'white' : pick( [ 'white', 'white', 'black', 'asian', 'middle_eastern' ], 2 ) ) ]: 1 }; }
	const build = o.build === undefined ? pick( [ 'slim', 'average', 'average', 'athletic', 'stocky' ], 3 ) : word( 'build', { ...Object.fromEntries( Object.keys( BUILDS ).map( ( b ) => [ b, b ] ) ), thin: 'slim', skinny: 'slim', normal: 'average', muscular: 'athletic', strong: 'athletic', fat: 'heavy', overweight: 'heavy', chubby: 'heavy', broad: 'stocky' } );

	// hair: 'short grey', 'bob', or { style, color, length, grey }
	const hair = {}, styles = { ...Object.fromEntries( HAIR.map( ( h ) => [ h.replace( '_', ' ' ), h ] ) ), ...WORDS }, H = o.hair, dark = ancestry.white ? [ 'brown', 'dark brown', 'light brown', 'blonde', 'black', 'auburn' ] : [ 'black', 'black', 'dark brown' ];
	const spoken = ( t ) => { let s = ' ' + low( t ).replace( /[_,-]+/g, ' ' ).replace( /salt (and|n) pepper/, 'saltandpepper' ).replace( /\b(hair|with|and|cut|a|an|the|very|in)\b/g, ' ' ).replace( 'saltandpepper', 'salt and pepper' ).replace( /\s+/g, ' ' ) + ' '; const take = ( map ) => { for ( const k of Object.keys( map ).sort( ( a, b ) => b.length - a.length ) ) if ( s.includes( ` ${ k } ` ) ) { s = s.replace( ` ${ k } `, ' ' ); return k; } }; const c = take( HAIR_COLOURS ); let st = take( styles ); if ( st === 'short' || st === 'long' || st === 'cropped' ) { const more = take( styles ); if ( more ) st = more; } if ( c ) { hair.color = HAIR_COLOURS[ c ]; if ( /gr[ae]y|silver|white|salt/.test( c ) ) hair.grey = c === 'white' ? 1 : 0.8; else hair.grey ??= 0; } if ( st ) hair.style = styles[ st ]; s = s.replace( / (dark|light|medium|neat|tidy|messy|thick|thin|straight|fine|natural|cropped|short|length|combed|haired)(?= )/g, '' ); if ( s.trim() ) wrong.push( `hair: ${ show( s.trim() ) } is not known. Styles: ${ list( HAIR ) }. Colours: ${ list( HAIR_COLOURS ) } or { style, color: '#...' }` ); };
	if ( H === false ) hair.style = 'none'; else if ( typeof H === 'string' ) isColour( H ) && ! HAIR_COLOURS[ low( H ) ] ? hair.color = hex( H ) : spoken( H ); else if ( H && typeof H === 'object' ) { for ( const k of Object.keys( H ) ) if ( ! [ 'style', 'color', 'length', 'grey' ].includes( k ) ) notes.push( `game.realPerson hair: "${ k }" is not a setting and does nothing. Settings here: style, color, length, grey` ); if ( H.style === false ) hair.style = 'none'; else if ( typeof H.style === 'string' ) spoken( H.style ); else if ( H.style ) wrong.push( `hair.style must be one of ${ list( HAIR ) }, not ${ show( H.style ) }` ); if ( H.color ) { hair.color = colour( 'hair.color', HAIR_COLOURS, H.color ); if ( /^(gr[ae]y|silver|white)$/.test( low( H.color ) ) ) hair.grey = low( H.color ) === 'white' ? 1 : 0.8; } for ( const [ k, a, b ] of [ [ 'length', 0.4, 1.8 ], [ 'grey', 0, 1 ] ] ) { const v = number( 'hair.' + k, a, b, H[ k ] ); if ( v !== undefined ) hair[ k ] = v; } } else if ( H !== undefined && H !== null && H !== true ) wrong.push( `hair must be words such as "short grey" or { style, color }, not ${ show( H ) }` );
	if ( sex === 'female' && hair.style === 'crop' && /\bshort\b/i.test( typeof H === 'string' ? H : H?.style ?? '' ) ) hair.style = 'pixie'; // short hair on a woman is not a soldier's
	hair.color ??= HAIR_COLOURS[ pick( dark, 4 ) ]; hair.style ??= sex === 'female' ? pick( ancestry.black ? [ 'curly', 'curly', 'pixie', 'crop' ] : [ 'bob', 'bob', 'pixie', 'bob' ], 5 ) : pick( ancestry.black ? [ 'crop', 'buzz', 'crop', 'curly' ] : age > 48 ? [ 'receding', 'crop', 'side_part', 'swept_back' ] : [ 'crop', 'side_part', 'swept_back', 'crop' ], 5 );

	const C = o.clothes && typeof o.clothes === 'object' ? o.clothes : { outfit: o.clothes }, kinds = Object.keys( CLOTHES ), every = { ...Object.fromEntries( kinds.map( ( k ) => [ k, k ] ) ), ...OUTFIT, tshirt: 't-shirt', 'tee': 't-shirt', jeans: 'casual', chef: 'cook', worker: 'overalls', workman: 'overalls', business: 'suit', formal: 'suit', sports: 'sport', athletic: 'sport', police: 'guard', doctor: 'nurse', scrubs: 'nurse', pullover: 'sweater', 'long sleeves': 'sweater', coat: 'jacket', dress: 'skirt', blouse: 'shirt', polo: 't-shirt', hoodie: 'sweater', jumper: 'sweater', blazer: 'suit', tracksuit: 'sport', sportswear: 'sport', runner: 'sport', uniform: 'guard', security: 'guard', 'security guard': 'guard', grandmother: 'skirt', barista: 'waiter', baker: 'cook', naked: 'nude', undressed: 'nude', unclothed: 'nude', 'no clothes': 'nude', bra: 'underwear', panties: 'underwear', briefs: 'underwear', boxers: 'underwear', undies: 'underwear', swimwear: 'swimsuit', 'bathing suit': 'swimsuit', 'swim trunks': 'swimsuit', trunks: 'swimsuit', 'one piece': 'swimsuit', 'one-piece': 'swimsuit', 'two piece': 'bikini' };
	for ( const k of Object.keys( C ) ) if ( ! [ 'outfit', 'top', 'bottom', 'stockings', 'shirt', 'apron', 'shoes' ].includes( k ) ) notes.push( `game.realPerson clothes: "${ k }" is not a setting and does nothing. Settings here: outfit, top, bottom, shirt, apron, shoes` );
	let outfit = C.outfit ?? 'casual'; if ( typeof outfit !== 'string' || ! Object.keys( every ).some( ( k ) => k.replace( /_/g, ' ' ) === low( outfit ).replace( /_/g, ' ' ) ) ) { wrong.push( `clothes must be one of ${ list( CLOTHES ) } (their colours: top, bottom, shirt, apron, shoes), not ${ show( outfit ) }` ); outfit = 'casual'; } else outfit = word( 'clothes', every, outfit );
	const K = CLOTHES[ outfit ] ?? { male: outfit, female: outfit }, say = ( k ) => colour( k, {}, C[ k ] ?? o[ k ] ), A = C.apron ?? o.apron, shoe = C.shoes ?? o.shoes ?? K.shoes ?? pick( [ 'brown', 'black', 'trainers' ], 6 );
	const apron = A === undefined || A === null ? K.apron : A === false ? undefined : A === true ? { color: '#f3f1ea' } : typeof A === 'object' && ! A.isColor ? { color: colour( 'apron.color', {}, A.color ) ?? '#f3f1ea', length: number( 'apron.length', 0.2, 0.95, A.length ) } : { color: colour( 'apron', {}, A ) ?? '#f3f1ea' };
	let shoes = 'shoes01', shoeColor; if ( ( shoe === false || shoe === 'none' || shoe === 'barefoot' ) && K.bare ) shoes = 'none'; else if ( shoe === false || shoe === 'none' ) wrong.push( 'shoes cannot be left out: there are no bare feet. Use "brown", "black", "trainers", "boots" or a colour' ); else if ( typeof shoe === 'string' && Object.hasOwn( SHOES, low( shoe ) ) ) shoes = SHOES[ low( shoe ) ]; else shoeColor = colour( 'shoes', SHOES, shoe );
	const mood = o.mood === undefined ? 'calm' : typeof o.mood === 'object' && o.mood ? o.mood : word( 'mood', { ...Object.fromEntries( Object.keys( MOODS ).map( ( m ) => [ m, m ] ) ), ...FEELS } ) ?? 'calm';
	let arms = { L: 'down', R: 'down' }; if ( o.arms !== undefined && o.arms !== null ) try { arms = { ...arms, ...armsOf( o.arms ) }; } catch ( e ) { wrong.push( e.message ); }
	const at = o.at === undefined || o.at === null ? null : o.at.isVector3 ? o.at.toArray() : Array.isArray( o.at ) && ( o.at.length === 2 || o.at.length === 3 ) && o.at.every( Number.isFinite ) ? ( o.at.length === 2 ? [ o.at[ 0 ], null, o.at[ 1 ] ] : [ ...o.at ] ) : ( wrong.push( `at must be [ x, z ] or [ x, y, z ], not ${ show( o.at ) }` ), null );
	const make = { seed: Math.round( face ), sex, age, ancestry, skin: colour( 'skin', SKINS ), eyes: colour( 'eyes', EYES ), hair, beard: amount( 'beard', 0.6 ), moustache: Math.max( amount( 'moustache', 0.7 ), o.moustache === undefined && o.beard ? amount( 'beard', 0.6 ) * 0.8 : 0 ), height: number( 'height', 1.4, 2.1 ), build, wear: K[ sex ], style: o.style === undefined ? undefined : /^(anime|drawn|toon|cartoon|manga)$/i.test( String( o.style ) ) ? 'anime' : /^(real|realistic)$/i.test( String( o.style ) ) ? undefined : ( wrong.push( `style must be "real" or "anime", not ${ show( o.style ) }` ), undefined ), mature: K.mature ? outfit : undefined, anatomy: outfit === 'nude' || undefined, paint: K.paint ? { zones: K.paint[ sex ], top: say( 'top' ) ?? K.top, bottom: say( 'bottom' ) ?? say( 'top' ) ?? K.top, stockings: K.stockings && sex === 'female' ? colour( 'stockings', {}, C.stockings ?? o.stockings ) ?? K.stockings : undefined, trim: K.trim } : undefined, shoes, shoeColor, top: say( 'top' ) ?? K.top ?? ( K.tops ? pick( K.tops, 7 ) : undefined ), bottom: say( 'bottom' ) ?? K.bottom ?? ( sex === 'male' ? K.shorts : undefined ), shirt: say( 'shirt' ), apron, short: ( K.short && sex === 'male' ) || undefined };
	for ( const k of [ 'weight', 'muscle' ] ) { const v = number( k, - 1, 1 ); if ( v !== undefined ) make[ k ] = v; } if ( o.stubble !== undefined ) make.stubble = amount( 'stubble', 0.35 ) * 0.5;
	const speed = number( 'speed', 0, 8 ) ?? 0, rotY = number( 'rotY', - 1e6, 1e6 ), detail = number( 'detail', 0.1, 1 );
	if ( wrong.length ) throw new Error( 'game.realPerson: ' + wrong.join( '; also ' ) );
	return { name, arms, make: JSON.parse( JSON.stringify( make ) ), mood, at, rotY, speed, detail };

}

const PLACES = { head: [ 'Head', 0, 0.1, 0 ], face: [ 'Head', 0, 0.05, 0.1 ], neck: [ 'Neck', 0, 0.02, - 0.06 ], shoulder: [ '*Arm', 0, 0.04, 0 ], chest: [ 'Spine2', 0, 0, 0.12 ], back: [ 'Spine2', 0, 0, - 0.11 ], waist: [ 'Spine', 0.14, 0, 0 ], hip: [ 'Hips', 0.17, 0, 0 ], bottom: [ 'Hips', 0.09, - 0.06, - 0.12 ], thigh: [ '*UpLeg', 0, - 0.2, 0.06 ], knee: [ '*Leg', 0, 0, 0.05 ], hand: [ '*Hand', 0, 0, 0 ] }; // where a hand can go on someone: bone, then metres to their side, up and ahead
const DRAWN_MOODS = { calm: {}, happy: { smile: 1.3, open: 0, closed: 'happy', flush: 1.6 }, smile: { smile: 1.1 }, sad: { smile: - 1.2, browTilt: 14, open: 0.8 }, angry: { smile: - 0.8, browTilt: - 16, open: 0.85 }, surprised: { open: 1.3, mouth: 0.55, browUp: 0.8 }, tired: { open: 0.5, smile: - 0.2 }, worried: { browTilt: 12, smile: - 0.5, browUp: 0.3 },
	sultry: { open: 0.5, smile: 0.6, flush: 2 }, bliss: { open: 0, closed: 'calm', mouth: 0.45, browTilt: 10, flush: 2.4 }, gasp: { open: 1.2, mouth: 0.8, browUp: 0.6, flush: 1.6 }, strain: { open: 0, closed: 'calm', mouth: 0.3, browTilt: - 8, flush: 2 } }; // the same moods on a drawn (anime) face: eyes, brows, mouth and blush
const MOTIONS = { bounce: { bob: 0.05, rock: 4, period: 0.8 }, rock: { rock: 10, bob: 0.015, period: 1.6 }, sway: { sway: 0.03, period: 2.4 }, grind: { sway: 0.025, rock: 6, bob: 0.01, period: 1.2 }, thrust: { push: 0.055, rock: 4, period: 0.75 }, ride: { bob: 0.06, push: 0.03, rock: 5, period: 0.8 }, breathe: { bob: 0.006, rock: 1.5, period: 3.5 } };
const INTIMATE = { pair: [ 'lap', 'recline', 'astride', 'kneel', 'standkneel', 'behind', 'bentover', 'edge', 'allfours', 'over' ], motion: [ 'grind', 'thrust', 'ride' ], mood: [ 'sultry', 'bliss' ], touch: [ 'bottom' ] }; // only with mature mode (18+) on
const BONES = { Head: 'Head', Neck: 'Neck', Chest: 'Spine2', Back: 'Spine2', Hips: 'Hips', HandL: 'LeftHand', HandR: 'RightHand', FootL: 'LeftFoot', FootR: 'RightFoot' }, plain = ( o ) => JSON.parse( JSON.stringify( o ) );

/** files: { faces, bodies }: functions name -> bytes, for exported games. camera: hair gets thinner with the distance to it. */
export function makeRealPeople( scene, { camera, files = {}, quality = () => 1, adultOnly = () => false } = {} ) { // adultOnly: mature mode (js/mature.js) keeps everybody 25 or older

	const open = ( kind, all ) => adultOnly() === true ? all : all.filter( ( k ) => ! INTIMATE[ kind ].includes( k ) );
	const gate = ( kind, v, what, all ) => { if ( INTIMATE[ kind ].includes( v ) && adultOnly() !== true ) throw new Error( `${ what } "${ v }" needs mature mode (18+), which the user turns on in Settings. Without it: ${ open( kind, all ).join( ', ' ) }. Choose one of those, and tell the user in one sentence.` ); };
	const people = new Map(), notes = [], waiting = new Set(); let queue = Promise.resolve(), problem = null;
	const packs = () => Promise.all( [ loadPack( 'vendor/gnm/', files.faces ), loadBodies( 'vendor/makehuman/', files.bodies ) ] );
	const drop = ( body ) => { if ( ! body ) return; for ( const o of body.own ) { o.removeFromParent(); o.traverse( ( m ) => { m.geometry?.dispose(); m.skeleton?.dispose?.(); for ( const x of [ m.material ?? [] ].flat() ) x.dispose(); } ); } };

	function entry( group ) { // everything one person can do; asked before the body is there, it happens when it is

		const st = { speed: 0, path: null, mood: 'calm', arms: { L: 'down', R: 'down' }, look: null, held: [], body: null, group, key: '', used: false }, on = () => st.body;
		const api = {
			get object() { return st.group; }, get name() { return st.group.name; }, get ready() { return st.job; }, get height() { return on()?.height ?? st.make?.height ?? 1.7; }, get bones() { return on()?.bones ?? {}; }, get body() { return on(); },
			get speed() { return st.path && ( ! on() || on().path ) ? st.path[ 1 ]?.speed ?? 1.35 : st.speed; },
			get walking() { return !! ( on() ? on().path : st.path ) || st.speed > 0; }, set speed( v ) { st.speed = Math.max( 0, + v || 0 ); st.path = null; if ( on() ) { on().stop(); on().speed = st.speed; } },
			walk( points, q = {} ) { if ( ! Array.isArray( points ) || ! points.length || points.some( ( p ) => ! p?.isVector3 && ! ( Array.isArray( p ) && p.length >= 2 && p.every( Number.isFinite ) ) ) ) throw new Error( 'p.walk needs a list of places: p.walk( [ [ 0, 3 ], [ 0, -3 ] ], { speed: 1.4 } )' ); st.path = [ points, q ]; on()?.walk( points, q ); return api; },
			stop() { st.path = null; st.speed = 0; on()?.stop(); return api; },
			mood( m ) { if ( typeof m === 'string' ) m = FEELS[ m.toLowerCase() ] ?? m.toLowerCase(); if ( typeof m === 'string' && ! MOODS[ m ] ) throw new Error( `no mood called "${ m }". There are: ${ open( 'mood', Object.keys( MOODS ) ).join( ', ' ) }` ); gate( 'mood', m, 'p.mood:', Object.keys( MOODS ) ); st.mood = m; on()?.mood( m ); if ( typeof m === 'string' ) st.drawn?.express( DRAWN_MOODS[ m ] ?? {} ); return api; },
			/** What the arms do: 'hold' (a torch: it points ahead), 'upright' (a cup, an umbrella: it stands), 'carry' (both, palms up), 'point', 'raise', 'wave', 'talk', 'hips', 'down', or { right, left }. What the hands hold goes along and stays level. */
			arms( v ) { st.arms = { ...st.arms, ...armsOf( v ) }; keep(); if ( on() ) { on().arms( st.arms ); for ( const h of st.held ) if ( h.bone.startsWith( 'Hand' ) ) hang( h ); } return api; },
			pose( v ) { return api.arms( v ); },
			sit( seat = 0.45, q = {} ) { if ( ! Number.isFinite( seat ) || ( q && typeof q !== 'object' ) ) throw new Error( 'p.sit needs the height of the seat in metres above their feet, then settings: p.sit( 0.45, { spread: 10, lean: 0 } )' ); st.sit = [ seat, q ?? {} ]; st.path = null; st.speed = 0; on()?.sit( seat, q ?? {} ); return api; },
			/** On hands and knees. spread: degrees each knee turns outwards. */
			allFours( q = {} ) { api.kneel( { spread: q.spread ?? 10, lean: 80 } ); st.touch ??= {}; for ( const s of [ 'L', 'R' ] ) { st.touch[ s ] = { floor: true }; on()?.reach( s, aim( s, st.touch[ s ] ) ); } api.head( { nod: - 38 } ); return api; },
			kneel( q = {} ) { st.sit = null; st.kneel = q ?? {}; st.path = null; st.speed = 0; on()?.kneel( st.kneel ); return api; },
			/** Lie down where they stand: 'back' (face up), 'front' or 'side'. The feet stay at their place; on the back and the side the head ends behind it, face down it ends ahead of it. up: metres above the ground (a bed's top). */
			lie( way = 'back', up = 0, more = {} ) { if ( ! [ 'back', 'front', 'side' ].includes( way ) || ! Number.isFinite( up ) ) throw new Error( 'p.lie needs "back", "front" or "side", then the height of what they lie on: p.lie( "back", 0.5 )' ); st.path = null; st.speed = 0; on()?.stop(); st.lie = way; st.lieUp = up; group.rotation.order = 'YXZ'; st.lieTo = { x: way === 'front' ? Math.PI / 2 - ( Math.min( 40, Math.max( 0, + more.raise || 0 ) ) * Math.PI / 180 ) : - Math.PI / 2, z: way === 'side' ? Math.PI / 2 : 0, y: up + ( way === 'side' ? 0.17 : 0.1 ) }; if ( ! on() ) turnTo( 1 ); return api; },
			stand() { st.sit = null; st.kneel = null; if ( st.lie ) { st.lie = null; st.lieTo = { x: 0, z: 0, y: st.lieUp ?? 0 }; if ( ! on() ) turnTo( 1 ); } on()?.stand(); return api; },
			/** The head turns to someone (another realistic person), to a place [ x, y, z ], or straight again with null. It follows them. */
			face( other = null ) { let f = null; if ( other ) { if ( Array.isArray( other ) && other.length === 3 ) { const v = new THREE.Vector3( ...other ); f = () => v; } else { const o = people.get( other.name ?? other.object?.name ); if ( ! o || o === st ) throw new Error( 'p.face: another realistic person, a place [ x, y, z ], or null' ); f = () => o.body && o.group.parent ? o.body.bones.Head.getWorldPosition( new THREE.Vector3() ) : null; } } st.face = f; on()?.face( f ); return api; },
			/** The head by hand, in degrees: turn (to their left), nod (down; minus: back), tilt (to the shoulder). It adds to face. */
			head( q = {} ) { st.headPose = q ?? {}; on()?.headPose( st.headPose ); return api; },
			/** A hand on someone: p.touch( 'right', other, 'shoulder' ). hand: 'left', 'right' or 'both'. other: another realistic person, a place [ x, y, z ] in the world, or null to let go. where: one of PLACES. The hand follows them while they move. */
			touch( hand, other = null, where = 'shoulder' ) { const hs = { left: [ 'L' ], right: [ 'R' ], both: [ 'L', 'R' ], l: [ 'L' ], r: [ 'R' ] }[ String( hand ).toLowerCase() ]; if ( ! hs ) throw new Error( `p.touch: the hand must be "left", "right" or "both", not ${ show( hand ) }` );
				let to = null; if ( other ) { if ( Array.isArray( other ) && other.length === 3 && other.every( Number.isFinite ) ) to = { at: new THREE.Vector3( ...other ) }; else if ( other.isVector3 ) to = { at: other.clone() }; else { const n = other.name ?? other.object?.name, o = people.get( n ); if ( ! o || o === st ) throw new Error( 'p.touch: the second value must be another realistic person (what game.realPerson gave back), a place [ x, y, z ], or null' ); if ( ! Object.hasOwn( PLACES, where ) ) throw new Error( `p.touch: where must be one of ${ Object.keys( PLACES ).join( ', ' ) }, not ${ show( where ) }` ); gate( 'touch', where, 'p.touch:', Object.keys( PLACES ) ); to = { o, where }; } }
				st.touch ??= {}; for ( const s of hs ) { st.touch[ s ] = to; on()?.reach( s, to && aim( s, to ) ); } return api; },
			/** A movement that repeats: 'bounce', 'rock', 'sway', 'grind', 'breathe', or { bob, rock, sway, period, phase }; more: settings that change the named one, as { period: 0.6 }. null or 'still' stops it. */
			motion( m = null, more = {} ) { const v = m === null || m === 'still' ? null : typeof m === 'string' ? MOTIONS[ m ] && { ...MOTIONS[ m ], ...more } : typeof m === 'object' ? { ...m, ...more } : undefined; if ( v === undefined || ( m && ! v ) ) throw new Error( `p.motion: one of ${ open( 'motion', Object.keys( MOTIONS ) ).join( ', ' ) }, "still", or { bob: 0.04, rock: 5, sway: 0, period: 1 }, not ${ show( m ) }` ); gate( 'motion', m, 'p.motion:', Object.keys( MOTIONS ) ); st.motion = v; on()?.motion( v ); return api; },
			lean( deg = 0 ) { st.leans = deg; on()?.lean( deg ); return api; },
			look( yaw, pitch = 0 ) { st.look = [ yaw, pitch ]; on()?.look( yaw, pitch ); return api; },
			/** Hangs a thing on the person: on top of the Head, in HandR or HandL, on Chest, Back or Hips. place: metres from there, in the standing person's own directions (x to its left, y up, z ahead). */
			attach( bone, thing, place = [ 0, 0, 0 ] ) { if ( ! BONES[ bone ] ) throw new Error( `p.attach: no bone called ${ show( bone ) }. There are: ${ Object.keys( BONES ).join( ', ' ) }` ); if ( ! thing?.isObject3D ) throw new Error( 'p.attach( "HandR", object, [ x, y, z ] ) needs an object' ); for ( const h of st.held ) if ( h.thing === thing ) h.holder.removeFromParent(); st.held = st.held.filter( ( h ) => h.thing !== thing ); const holder = new THREE.Group(); holder.name = `${ st.group.name }_${ bone }`; thing.position.set( ...( place.isVector3 ? place.toArray() : place ) ); holder.add( thing ); /* in the holder thing.position stays these three numbers, so it can be moved afterwards */ st.held.push( { bone, thing, holder } ); if ( on() ) hang( st.held.at( - 1 ) ); return api; },
			/** Moves the person on: call it from onFrame( ( t, dt ) => p.update( dt ) ) only when your own code moves the object at p.speed; otherwise it happens by itself. forward: true also moves it ahead. */
			update( dt, q ) { st.used = true; on()?.update( dt, q ); },
		};
		const keep = () => { const d = st.group.userData.realPerson; if ( d ) d.arms = { ...st.arms }; };
		const V1 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), aim = ( s, to ) => () => { // where this hand must be now
			if ( to.at ) return to.at; if ( to.floor ) { const me = st.body; if ( ! me ) return null; const p = me.bones[ ( s === 'L' ? 'Left' : 'Right' ) + 'Arm' ].getWorldPosition( new THREE.Vector3() ), fw = new THREE.Vector3( 0, 0, 0.1 ).applyQuaternion( group.getWorldQuaternion( Q1 ) ); return new THREE.Vector3( p.x + fw.x, group.getWorldPosition( V1 ).y + 0.03, p.z + fw.z ); } /* (a hand on the ground under its own shoulder) */ const b = to.o.body, me = st.body; if ( ! b || ! me || ! to.o.group.parent ) return null; const [ bone, x, y, z ] = PLACES[ to.where ], from = me.bones[ ( s === 'L' ? 'Left' : 'Right' ) + 'Arm' ].getWorldPosition( V1 ).clone(), q = to.o.group.getWorldQuaternion( Q1 ); let best = null, d = 1e9;
			for ( const k of bone[ 0 ] === '*' ? [ 'Left', 'Right' ] : [ '' ] ) for ( const sx of x ? [ 1, - 1 ] : [ 1 ] ) { const p = b.bones[ k + bone.replace( '*', '' ) ].getWorldPosition( new THREE.Vector3() ).add( new THREE.Vector3( x * sx, y, z ).applyQuaternion( q ) ), r = p.distanceTo( from ); if ( r < d ) { d = r; best = p; } } return best; };
		const turnTo = ( e ) => { const t = st.lieTo; if ( ! t ) return; group.rotation.x += ( t.x - group.rotation.x ) * e; group.rotation.z += ( t.z - group.rotation.z ) * e; group.position.y += ( t.y - group.position.y ) * e; if ( e >= 1 || Math.abs( t.x - group.rotation.x ) + Math.abs( t.z - group.rotation.z ) + Math.abs( t.y - group.position.y ) < 0.002 ) { group.rotation.x = t.x; group.rotation.z = t.z; group.position.y = t.y; st.lieTo = null; } }; st.turnTo = turnTo;
		const hang = ( { bone, holder } ) => {

			const b = on(), g = st.group, was = [ g.position.clone(), g.quaternion.clone(), g.scale.clone(), g.parent, b.state.v, b.state.phase ], w = new THREE.Vector3(); g.parent?.remove( g ); g.position.set( 0, 0, 0 ); g.quaternion.identity(); g.scale.set( 1, 1, 1 ); b.state.v = 0; b.state.still = true; const ks = [ 'L', 'R' ].map( ( s ) => { const m = b.state.arms[ s ], k = m.k; m.k = 1; return () => { m.k = k; }; } ), nows = [ 'L', 'R' ].map( ( s ) => b.state.arms[ s ].now ); b.pose(); g.updateMatrixWorld( true );
			const at = ( n ) => b.bones[ n ].getWorldPosition( new THREE.Vector3() ), S = bone.at( - 1 ) === 'L' ? 'Left' : 'Right'; if ( bone === 'Head' ) { const P = b.head.points; let top = - 9, back = 9, front = - 9; for ( let i = 1; i < P.length; i += 3 ) top = Math.max( top, P[ i ] ); for ( let i = 0; i < P.length; i += 3 ) if ( P[ i + 1 ] > top - 0.09 && P[ i + 1 ] < top - 0.05 ) { back = Math.min( back, P[ i + 2 ] ); front = Math.max( front, P[ i + 2 ] ); } w.set( at( 'Head' ).x, b.height, front > back ? ( front + back ) / 2 : at( 'Head' ).z ); } /* over the middle of the skull, not of the neck */ else if ( bone.startsWith( 'Hand' ) ) { const way = ARMS[ b.state.arms[ S[ 0 ] ].way ]?.( 0, 1 ); if ( way?.fist > 0.9 ) w.copy( at( S + 'HandMiddle1' ) ).add( at( S + 'HandMiddle2' ) ).add( at( S + 'HandMiddle3' ) ).divideScalar( 3 ); /* inside the closed hand */ else if ( way && way.fist < 0.1 && way.low[ 0 ] > 60 ) { w.lerpVectors( at( S + 'Hand' ), at( S + 'HandMiddle1' ), 0.75 ); w.y += 0.026; } /* on the palm */ else w.lerpVectors( at( S + 'HandMiddle1' ), at( S + 'HandThumb2' ), 0.35 ); } else if ( bone === 'Chest' ) w.set( 0, at( 'Spine2' ).y + 0.12, b.front( at( 'Spine2' ).y + 0.12 ) ); else if ( bone === 'Back' ) w.set( 0, at( 'Spine2' ).y + 0.1, b.front( at( 'Spine2' ).y + 0.1, - 1 ) ); else if ( bone === 'Hips' ) w.set( 0, at( 'Hips' ).y, b.front( at( 'Hips' ).y ) ); else w.copy( at( BONES[ bone ] ) );
			holder.removeFromParent(); g.add( holder ); holder.quaternion.identity(); holder.scale.set( 1, 1, 1 ); holder.position.copy( w ); g.updateMatrixWorld( true ); b.bones[ BONES[ bone ] ].attach( holder ); holder.userData.on = BONES[ bone ];
			g.position.copy( was[ 0 ] ); g.quaternion.copy( was[ 1 ] ); g.scale.copy( was[ 2 ] ); was[ 3 ]?.add( g ); b.state.v = was[ 4 ]; b.state.phase = was[ 5 ]; b.state.still = false; ks.forEach( ( f ) => f() ); [ 'L', 'R' ].forEach( ( s, i ) => { b.state.arms[ s ].now = nows[ i ]; } ); b.pose();

		};
		st.arrive = ( body ) => { st.body = body; for ( const o of body.own ) if ( o.parent !== st.group ) st.group.add( o ); for ( const b of Object.values( body.bones ) ) b.scale.set( 1, 1, 1 ); /* (somebody may have taken it apart) */ body.mood( st.mood ); body.arms( st.arms, true ); if ( st.group.userData.realPerson?.make?.style === 'anime' ) drawnHead( st, body ); if ( st.look ) body.look( ...st.look ); if ( st.kneel ) body.kneel( st.kneel ); else if ( st.sit ) body.sit( ...st.sit ); else if ( st.leans ) body.lean( st.leans ); if ( st.motion ) body.motion( st.motion ); if ( st.face ) body.face( st.face ); if ( st.headPose ) body.headPose( st.headPose ); for ( const s of [ 'L', 'R' ] ) if ( st.touch?.[ s ] ) body.reach( s, aim( s, st.touch[ s ] ) ); body.settle(); /* (what was asked for before they were there is there at once) */ if ( st.path ) body.walk( ...st.path ); else { body.speed = st.speed; body.state.v = st.speed; } for ( const h of st.held ) hang( h ); for ( const c of [ ...st.group.children ] ) if ( c.userData.on && body.bones[ c.userData.on ] ) body.bones[ c.userData.on ].add( c ); body.pose(); st.share = 0; };
		st.api = api; return st;

	}

	function build( st, make, detail ) { // one after another: each takes about a second, and the picture stays alive in between

		const key = JSON.stringify( [ make, detail ] ); st.make = make; if ( st.key === key && ( st.body || st.job ) ) { if ( st.body ) st.arrive( st.body ); return; } st.key = key;
		const old = st.body; st.body = null; const job = queue = queue.catch( () => {} ).then( async () => {

			if ( st.key !== key || st.gone ) return; const [ F, B ] = await packs(), holder = new THREE.Group(); holder.name = st.group.name;
			const body = await makePerson( F, B, { ...make, detail: detail ?? ( people.size <= 4 ? 1 : people.size <= 10 ? 0.6 : 0.4 ), expressions: FEEL, root: holder } ); body.own = [ ...holder.children ];
			drop( old ); if ( st.key !== key || st.gone ) { drop( body ); return; } body.object = body.group = st.group; st.group.add( ...body.own ); st.arrive( body );

		} );
		st.job = job; waiting.add( job ); job.catch( ( e ) => { problem ??= e; if ( st.job === job ) { st.job = null; st.key = ''; } } ).finally( () => waiting.delete( job ) );

	}

	function person( o = {} ) {

		if ( ! o || typeof o !== 'object' || Array.isArray( o ) ) throw new Error( 'game.realPerson needs settings in { }: game.realPerson( { name: "Cook", sex: "male", age: 54, clothes: "cook", mood: "tired", at: [ 0, 0 ] } )' );
		const q = understand( o, notes ); gate( 'mood', q.mood, 'game.realPerson: mood', Object.keys( MOODS ) ); if ( q.make.mature && adultOnly() !== true ) throw new Error( 'game.realPerson: clothes "' + q.make.mature + '" needs mature mode (18+), which the user turns on in Settings. Choose an outfit, and tell the user in one sentence.' ); if ( adultOnly() === true && q.make.age < 25 ) { q.make.age = 25; notes.push( 'game.realPerson: mature mode keeps people adult: age 25 or more. The age was changed to 25.' ); } let st = people.get( q.name ); if ( ! st ) { const there = scene.getObjectByName( q.name ); if ( there && ! there.userData.realPerson ) throw new Error( `game.realPerson: something else is already called "${ q.name }". Give the person another name.` ); const g = there ?? new THREE.Group(); g.name = q.name; st = entry( g ); people.set( q.name, st ); }
		if ( ! st.group.parent ) scene.add( st.group ); for ( const h of st.held ) { h.thing.removeFromParent(); h.holder.removeFromParent(); } st.held = []; for ( const c of [ ...st.group.children ] ) if ( ! st.body?.own.includes( c ) ) c.removeFromParent(); if ( st.body ) for ( const b of Object.values( st.body.bones ) ) for ( const c of [ ...b.children ] ) if ( c.userData.on ) c.removeFromParent();
		Object.assign( st.group.userData, { realPerson: plain( { make: q.make, detail: q.detail, arms: q.arms } ), credit: CREDIT, source: 'real-person' } /* source: the checks take it as one finished thing and leave its parts alone */ );
		if ( q.at ) st.group.position.set( q.at[ 0 ], q.at[ 1 ] ?? 0, q.at[ 2 ] ); if ( q.rotY !== undefined ) st.group.rotation.set( 0, q.rotY, 0 );
		st.path = null; st.look = null; st.mood = q.mood; st.arms = q.arms; st.speed = q.speed; st.used = false; build( st, q.make, q.detail );
		// Works with and without await: the handle can be used at once, and await gives the same person when it is there.
		const handle = Object.create( st.api, { then: { value: ( yes, no ) => st.job.then( () => yes( st.api ), no ) } } ); return handle;

	}

	/** After loading a scene: makes the people it names again. */
	function refill( root = scene ) {

		const found = []; root.traverse( ( o ) => { if ( o.userData.realPerson ) found.push( o ); } );
		for ( const g of found ) { let st = people.get( g.name ); if ( st?.group === g && ( st.body || st.job ) ) continue; const d = g.userData.realPerson; if ( ! st ) { st = entry( g ); people.set( g.name, st ); } else { if ( st.body ) { const things = []; for ( const b of Object.values( st.body.bones ) ) for ( const c of [ ...b.children ] ) if ( c.userData.on ) things.push( c ); for ( const t of things ) t.removeFromParent(); st.held = []; g.add( ...st.body.own ); st.body.object = st.body.group = g; } st.group = g; } st.gone = false; st.arms = { L: 'down', R: 'down', ...d.arms }; build( st, d.make, d.detail ); }
		return found.length;

	}

	/** Before saving: only the settings stay (and what the person carries). The function that comes back puts the bodies in again. */
	function empty() {

		const back = []; for ( const st of people.values() ) { if ( ! st.body || ! st.group.parent ) continue; const g = st.group, kids = g.children, carried = []; for ( const b of Object.values( st.body.bones ) ) for ( const c of b.children ) if ( c.userData.on ) carried.push( c ); g.children = [ ...kids.filter( ( c ) => ! st.body.own.includes( c ) ), ...carried ]; back.push( () => { g.children = kids; } ); } return () => back.forEach( ( f ) => f() );

	}

	const eye = new THREE.Vector3(), mid = new THREE.Vector3();
	function tick( dt ) {

		for ( const [ n, st ] of people ) {

			if ( st.lieTo ) st.turnTo( Math.min( 1, dt * 3.5 ) ); // lying down and getting up take a moment

			const b = st.body, g = st.group; if ( ! b ) continue; let root = g; while ( root.parent ) root = root.parent; if ( root !== scene ) { st.away = ( st.away ?? 0 ) + 1; if ( st.away > 1800 ) { drop( b ); st.gone = true; people.delete( n ); } continue; } st.away = 0; if ( ! g.visible ) continue;
			if ( ! st.used && dt > 0 ) b.update( dt ); st.used = false;

		}

	}

	/** style: 'anime': the same body, with a drawn head and hair (game.sculpt's) in place of the realistic ones. The drawn head rides on this person's Head bone. */
	function drawnHead( st, body ) {

		const S = person.sculpt, make = st.group.userData.realPerson.make, tmp = st.group.name + '_drawn'; if ( ! S ) { notes.push( 'game.realPerson: style "anime" needs game.sculpt, which is not there. The person keeps a realistic head.' ); return; }
		st.group.getObjectByName( tmp )?.removeFromParent();
		const len = { long: 1.2, shoulder: 1.4, bob: 1.47, curly: 1.47 }[ make.hair?.style ] ?? 1.52, none = [ 'bald', 'none' ].includes( make.hair?.style );
		const d = S.person( { name: tmp, finish: 'real', /* lit as the body is: a toon head turns orange under a warm lamp while the body does not */ skin: '#' + ( ( c ) => { const l = c.r * 0.21 + c.g * 0.72 + c.b * 0.07; return c.lerp( new THREE.Color( l, l * 0.86, l * 0.74 ), l < 0.2 ? 0.55 : 0.15 ).multiplyScalar( l < 0.2 ? 1.15 : 1.3 ); } )( body.head.tone.clone() ).getHexString(), /* a drawn face is flat colour: dark skin would come out red without this */ hair: none ? false : { color: make.hair?.color ?? '#3f2616', length: len }, headScale: 1, face: { age: Math.max( 25, make.age ?? 30 ), ...( make.eyes ? { eyes: make.eyes } : {} ) } } ) /* (their own age: without it the face is drawn at 35, with the first lines of the years) */, g = d.group; st.drawn = d; st.group.add( g ); g.position.set( 0, 0, 0 ); g.rotation.set( 0, 0, 0 ); g.userData.drawnHead = true;
		const sk = d.parts[ tmp + '_head' ].skeleton, hi = sk.bones.findIndex( ( b ) => b.name === 'Head' ), ride = [ 'Head', 'HairA', 'HairB' ].map( ( n ) => sk.bones.findIndex( ( b ) => b.name === n ) ).filter( ( i ) => i >= 0 ), skull = d.parts[ tmp + '_head' ].geometry; skull.computeBoundingBox(); const bb = skull.boundingBox;
		g.traverse( ( m ) => { if ( ! m.isSkinnedMesh ) return; const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; let all = true; for ( let i = 0; i < si.count && all; i += 7 ) if ( ! ride.includes( si.getX( i ) ) ) all = false; if ( ! all ) m.visible = false; } );
		const rb = body.skeleton.bones.indexOf( body.bones.Head ), top = body.height, tall = 0.236, chin = top - tall, s = tall * 1.07 / ( bb.max.y - bb.min.y ), hz = new THREE.Vector3().setFromMatrixPosition( body.skeleton.boneInverses[ rb ].clone().invert() ).z;
		const M = new THREE.Matrix4().makeTranslation( 0, chin + 0.008, hz + 0.012 ).multiply( new THREE.Matrix4().makeScale( s, s, s ) ).multiply( new THREE.Matrix4().makeTranslation( 0, - bb.min.y, - ( bb.min.z + bb.max.z ) / 2 ) );
		for ( const i of ride ) { const anchor = new THREE.Bone(); anchor.name = 'Drawn' + sk.bones[ i ].name; body.bones.Head.add( anchor ); body.skeleton.boneInverses[ rb ].clone().multiply( M ).multiply( sk.boneInverses[ i ].clone().invert() ).decompose( anchor.position, anchor.quaternion, anchor.scale ); sk.bones[ i ] = anchor; } // the head and its hanging hair all ride on this person's Head bone
		st.group.traverse( ( m ) => { if ( m.isMesh && ! g.getObjectById( m.id ) && /_(hair|brows|lashes|leftEye|rightEye|leftCornea|rightCornea|mouth)$/.test( m.name ) ) m.visible = false; } );
		const face = st.group.getObjectByName( st.group.name + '_face' ); if ( face ) { const P = face.geometry.attributes.position, f = new Float32Array( P.count ); for ( let i = 0; i < P.count; i ++ ) { f[ i ] = P.getY( i ) < chin + 0.03 ? 1 : 0; } fadeSkin( face.geometry, face.material, f ); } // (the edge of this cut is speckled and shows faintly along the jaw. Tried 2026-12-27: cutting higher shows the real mouth under the drawn head; alphaTest does nothing, because the fade is applied after the alpha test in the shader)
		if ( typeof st.mood === 'string' ) d.express( DRAWN_MOODS[ st.mood ] ?? {} );

	}

	/** Just before a picture is drawn: as many hairs as this camera can see, on a picture this many dots high. */
	function near( tall ) {

		if ( ! camera ) return; if ( tall ) SCREEN.value = tall; camera.getWorldPosition( eye );
		for ( const st of people.values() ) {

			const b = st.body, g = st.group; if ( ! b || ! g.parent || ! g.visible ) continue;
			g.getWorldPosition( mid ); mid.y += b.height * 0.9; const far = eye.distanceTo( mid ) * Math.tan( camera.fov * Math.PI / 360 ) / 0.4, share = Math.max( 0.1, Math.min( 1, ( 1.3 / Math.max( 0.1, far ) ) ** 1.4 * quality() ) ); if ( ! st.share || Math.abs( share / st.share - 1 ) > 0.12 ) { st.share = share; b.head.thin( share ); }

		}

	}

	/** What somebody would stand or lie on at [ x, z ]: { y: the top of it (null: nothing), name, pool: a game.kit.pool's sizes when the place is inside one }. */
	function surfaceAt( x, z ) {

		scene.updateMatrixWorld( true ); // (furniture made a moment ago has not been drawn yet, and would be looked for where it is not)
		let pool = null, py = 0; scene.traverse( ( g ) => { const p = g.userData?.pool; if ( ! p || pool ) return; const q = g.worldToLocal( new THREE.Vector3( x, 0, z ) ); if ( Math.abs( q.x ) < p.w / 2 && Math.abs( q.z ) < p.d / 2 ) { pool = p; py = g.getWorldPosition( new THREE.Vector3() ).y; } } );
		if ( pool ) return { y: py - pool.depth, name: 'pool', pool };
		const solid = []; scene.traverse( ( m ) => { if ( ! m.isMesh || ! m.visible || m.material?.transparent || m.isSkinnedMesh ) return; let p = m, mine = false; while ( p ) { if ( p.userData?.realPerson || p.userData?.drawnHead || p.userData?.helper ) mine = true; p = p.parent; } if ( ! mine ) solid.push( m ); } );
		const ray = new THREE.Raycaster( new THREE.Vector3( x, 1.6, z ), new THREE.Vector3( 0, - 1, 0 ), 0, 4 ), hit = ray.intersectObjects( solid, false )[ 0 ]; return hit ? { y: + hit.point.y.toFixed( 3 ), name: hit.object.name || 'a surface', pool: null } : { y: null, name: '', pool: null };

	}

	/** Two people together, placed and posed in one call. how: 'embrace' (standing), 'lap' (a sits, b on a's lap face to face), 'side' (sitting side by side), 'astride' (b lies on the back, a sits astride b's hips), 'beside' (lying side by side). o: { at: [ x, z ] the middle of the pair, rotY: the way a faces, up: height of what they are on, seat: height of the seat above that, motion: a name from p.motion }. */
	function pair( a, b, how = 'embrace', o = {} ) {

		const A = people.get( a?.name ?? a?.object?.name ), B = people.get( b?.name ?? b?.object?.name ), HOW = [ 'embrace', 'kiss', 'lap', 'recline', 'side', 'astride', 'beside', 'kneel', 'standkneel', 'behind', 'bentover', 'edge', 'allfours', 'over' ]; if ( ! A || ! B || A === B ) throw new Error( 'game.realPerson.pair( a, b, how, { at, rotY, up } ) needs two different realistic people (what game.realPerson gave back)' ); if ( ! HOW.includes( how ) ) throw new Error( `game.realPerson.pair: how must be one of ${ open( 'pair', HOW ).join( ', ' ) }, not ${ show( how ) }` ); gate( 'pair', how, 'game.realPerson.pair:', HOW ); if ( o?.motion ) gate( 'motion', o.motion, 'game.realPerson.pair: motion', Object.keys( MOTIONS ) );
		for ( const k of Object.keys( o ) ) if ( ! [ 'at', 'rotY', 'up', 'seat', 'motion' ].includes( k ) ) notes.push( `game.realPerson.pair: "${ k }" is not a setting and does nothing. Settings: at, rotY, up, seat, motion` );
		const [ x, z ] = Array.isArray( o.at ) ? [ o.at[ 0 ], o.at.at( - 1 ) ] : [ A.group.position.x, A.group.position.z ], r = o.rotY ?? A.group.rotation.y, under = surfaceAt( x, z ), up = under.pool ? under.y : under.y !== null && ( o.up === undefined || Math.abs( o.up - under.y ) > 0.2 ) ? under.y : o.up ?? 0, seat = o.seat ?? ( under.pool?.bench || ( under.y !== null && under.y > 0.2 ? 0.1 : 0.45 ) ), /* (on a bed they sit on the bed, not on a chair that is not there) */ f = [ Math.sin( r ), Math.cos( r ) ], l = [ Math.cos( r ), - Math.sin( r ) ], tall = ( S ) => S.body?.height ?? S.group.userData.realPerson?.make?.height ?? 1.7, me = ( S ) => ( { name: S.group.name } );
		if ( under.pool && [ 'astride', 'beside', 'over' ].includes( how ) ) throw new Error( `game.realPerson.pair: "${ how }" is lying down, and at [ ${ x }, ${ z } ] there is a pool: they would lie under the water. In a pool use embrace, lap, side, kneel or behind. Lying goes on a bed or on the floor.` );
		if ( o.up !== undefined && Math.abs( o.up - up ) > 0.2 ) notes.push( `game.realPerson.pair: up was ${ o.up }, but what is under [ ${ x }, ${ z } ] (${ under.pool ? 'the floor of the pool' : '"' + under.name + '"' }) has its top at ${ + up.toFixed( 2 ) }: that was used, or they would be inside it or float over it. Leave up out and pair finds it.` );
		for ( const st of people.values() ) if ( st !== A && st !== B ) for ( const s of [ 'L', 'R' ] ) { const t = st.touch?.[ s ]; if ( t?.o === A || t?.o === B ) st.api.touch( s === 'L' ? 'left' : 'right', null ); } // whoever held one of these two lets go: they are with somebody else now
		const put = ( S, dx, dz, y, rot ) => { S.api.stand(); S.turnTo?.( 1 ); S.api.motion( null ); S.api.touch( 'both', null ); S.api.face( null ); S.api.head( {} ); S.group.position.set( x + f[ 0 ] * dz + l[ 0 ] * dx, y, z + f[ 1 ] * dz + l[ 1 ] * dx ); S.group.rotation.y = rot; }, move = o.motion ?? null, each = () => { A.api.face( me( B ) ); B.api.face( me( A ) ); };
		if ( how === 'kiss' ) { put( A, 0, - 0.115, up, r ); put( B, 0, 0.115, up, r + Math.PI ); A.api.lean( 5 ); B.api.lean( 5 ); A.api.touch( 'both', me( B ), 'back' ); B.api.touch( 'left', me( A ), 'neck' ); B.api.touch( 'right', me( A ), 'shoulder' ); if ( move ) { A.api.motion( move ); B.api.motion( move, { phase: 0.5 } ); } } // close, the heads tilted to each other
		else if ( how === 'recline' ) { put( A, 0, - 0.2, up, r ); A.api.sit( seat, { spread: 14, lean: - 8 } ); put( B, 0, 0.06, up + seat - 0.1, r ); B.api.sit( 0.32, { spread: 28, lean: - 16, out: 0.95 } ); A.api.touch( 'both', me( B ), 'waist' ); B.api.touch( 'both', me( A ), 'thigh' ); if ( move ) B.api.motion( move ); } // b on a's lap, the back against a
		else if ( how === 'embrace' ) { put( A, 0, - 0.14, up, r ); put( B, 0, 0.14, up, r + Math.PI ); A.api.touch( 'both', me( B ), 'waist' ); B.api.touch( 'both', me( A ), 'shoulder' ); if ( move ) { A.api.motion( move ); B.api.motion( move, { phase: 0.5 } ); } }
		else if ( how === 'lap' ) { put( A, 0, - 0.18, up, r ); A.api.sit( seat, { spread: 12 } ); put( B, 0, 0.18, up + seat - 0.12, r + Math.PI ); B.api.sit( 0.3, { spread: 55, lean: 8, out: 0.6 } ); A.api.touch( 'both', me( B ), 'waist' ); B.api.touch( 'both', me( A ), 'shoulder' ); if ( move ) B.api.motion( move ); }
		else if ( how === 'side' ) { put( A, 0.24, 0, up, r ); put( B, - 0.24, 0, up, r ); A.api.sit( seat ); B.api.sit( seat ); A.api.touch( 'right', me( B ), 'back' ); B.api.touch( 'left', me( A ), 'thigh' ); if ( move ) { A.api.motion( move ); B.api.motion( move ); } }
		else if ( how === 'astride' ) { put( B, 0, 0.53 * tall( B ), up, r ); B.api.lie( 'back', up ); put( A, 0, 0, up + 0.08, r + Math.PI ); A.api.sit( 0.2, { spread: 65, out: 0.45, lean: 10 } ); A.api.touch( 'both', me( B ), 'chest' ); B.api.touch( 'both', me( A ), 'hip' ); if ( move ) A.api.motion( move ); }
		else if ( how === 'kneel' ) { put( A, 0, - 0.3, up, r ); A.api.sit( seat, { spread: 28 } ); put( B, 0, 0.42, up, r + Math.PI ); B.api.kneel( { spread: 12, lean: 18 } ); B.api.touch( 'both', me( A ), 'thigh' ); A.api.touch( 'right', me( B ), 'head' ); if ( move ) B.api.motion( move ); } // a sits, b kneels in front of a
		else if ( how === 'standkneel' ) { put( A, 0, - 0.2, up, r ); put( B, 0, 0.3, up, r + Math.PI ); B.api.kneel( { spread: 10, lean: 6 } ); B.api.touch( 'both', me( A ), 'thigh' ); A.api.touch( 'right', me( B ), 'head' ); if ( move ) B.api.motion( move ); } // a stands, b kneels in front of a
		else if ( how === 'allfours' ) { put( A, 0, 0.18, up, r ); A.api.allFours(); put( B, 0, - 0.2, up, r ); B.api.kneel( { spread: 16, lean: 6 } ); B.api.touch( 'both', me( A ), 'hip' ); B.api.motion( move ?? 'thrust' ); } // a on hands and knees, b kneels behind a
		else if ( how === 'bentover' ) { const ahead = surfaceAt( x + f[ 0 ] * 0.85, z + f[ 1 ] * 0.85 ), top = ahead.y !== null && ahead.y > up + 0.5 && ahead.y < up + 1.1 ? ahead.y : null; put( A, 0, 0.2, up, r ); A.api.lean( top === null ? 50 : 58 ); // a bends forward with the hands on the table ahead (or on the knees when there is none), b stands behind
			for ( const k of [ - 1, 1 ] ) A.api.touch( k < 0 ? 'right' : 'left', top === null ? [ x + f[ 0 ] * 0.42 + l[ 0 ] * 0.16 * k, up + 0.52, z + f[ 1 ] * 0.42 + l[ 1 ] * 0.16 * k ] : [ x + f[ 0 ] * 0.78 + l[ 0 ] * 0.24 * k, top + 0.02, z + f[ 1 ] * 0.78 + l[ 1 ] * 0.24 * k ] ); put( B, 0, - 0.13, up, r ); B.api.touch( 'both', me( A ), 'hip' ); B.api.motion( move ?? 'thrust' ); }
		else if ( how === 'edge' ) { const ahead = surfaceAt( x + f[ 0 ] * 0.5, z + f[ 1 ] * 0.5 ), sb = 0.42; if ( ahead.y === null || ahead.y < up + 0.35 ) throw new Error( `game.realPerson.pair: "edge" needs a bed, table or counter 0.4 to 1 m high just ahead of [ ${ x }, ${ z } ] (the way rotY faces): a stands there on the floor, b lies on its edge. Nothing that high is there.` ); // b lies back on the edge of something with the legs up, a stands between them
			put( B, 0, 0.3 - ( sb + 0.085 ), ahead.y, r + Math.PI ); B.api.lie( 'back', ahead.y ); B.api.sit( sb, { spread: 36, out: 0.45, feet: 0.3 } ); put( A, 0, - 0.02, up, r ); A.api.lean( 8 ); A.api.touch( 'both', me( B ), 'thigh' ); A.api.motion( move ?? 'thrust' ); B.api.head( { nod: - 12 } ); }
		else if ( how === 'behind' ) { put( A, 0, 0.16, up, r ); A.api.lean( 22 ); put( B, 0, - 0.16, up, r ); B.api.touch( 'both', me( A ), 'hip' ); if ( move ) { A.api.motion( move ); B.api.motion( move, { phase: 0.5 } ); } } // both stand, b behind a
		else if ( how === 'over' ) { const sb = 0.5, hb = tall( B ); put( B, 0, sb + 0.085, up, r ); B.api.lie( 'back', up ); B.api.sit( sb, { spread: 38, out: 0.7 } ); put( A, 0, 0.53 * tall( A ) + 0.02, up, r + Math.PI ); A.api.lie( 'front', up + 0.16, { raise: 15 } ); // b on the back with the knees up, a over b on straight arms
			for ( const [ hand, k ] of [ [ 'left', - 1 ], [ 'right', 1 ] ] ) A.api.touch( hand, [ x - f[ 0 ] * 0.3 * hb + l[ 0 ] * 0.3 * k, up + 0.03, z - f[ 1 ] * 0.3 * hb + l[ 1 ] * 0.3 * k ] ); B.api.touch( 'both', me( A ), 'back' ); A.api.motion( move ?? 'thrust' ); }
		else { for ( const [ S, dx ] of [ [ A, 0.26 ], [ B, - 0.26 ] ] ) { put( S, dx, 0.53 * tall( S ), up, r ); S.api.lie( 'back', up ); } A.api.touch( 'right', me( B ), 'waist' ); B.api.touch( 'left', me( A ), 'thigh' ); }
		each(); if ( how === 'bentover' ) { A.api.face( null ); A.api.head( { nod: - 30 } ); } if ( how === 'allfours' ) { A.api.face( null ); A.api.head( { nod: - 38 } ); } if ( how === 'kiss' ) { A.api.head( { tilt: 14 } ); B.api.head( { tilt: 14 } ); }
		return [ A.api, B.api ];

	}

	/** Three or more people together in a ring, each with an arm round the next. how: 'stand', 'sit' (on a seat or bench), 'kneel'. o: { at: [ x, z ] the middle, radius (0.25 m a person by default), seat, motion, mood }. */
	function circle( list, how = 'stand', o = {} ) {

		const who = ( Array.isArray( list ) ? list : [] ).map( ( p ) => people.get( p?.name ?? p?.object?.name ) ).filter( Boolean ); if ( who.length < 3 || new Set( who ).size !== who.length ) throw new Error( 'game.realPerson.circle( [ a, b, c, ... ], how, { at } ) needs three or more different realistic people. For two use pair.' ); if ( ! [ 'stand', 'sit', 'kneel' ].includes( how ) ) throw new Error( `game.realPerson.circle: how must be stand, sit or kneel, not ${ show( how ) }` );
		const [ x, z ] = Array.isArray( o.at ) ? [ o.at[ 0 ], o.at.at( - 1 ) ] : [ who[ 0 ].group.position.x, who[ 0 ].group.position.z ], under = surfaceAt( x, z ), up = under.y ?? o.up ?? 0, n = who.length, R = o.radius ?? Math.max( 0.42, n * 0.13 ), seat = o.seat ?? ( under.pool?.bench || ( under.y !== null && under.y > 0.2 ? 0.1 : 0.45 ) ), me = ( S ) => ( { name: S.group.name } );
		for ( const st of people.values() ) if ( ! who.includes( st ) ) for ( const s of [ 'L', 'R' ] ) if ( who.includes( st.touch?.[ s ]?.o ) ) st.api.touch( s === 'L' ? 'left' : 'right', null );
		who.forEach( ( S, i ) => { const a = i / n * Math.PI * 2; S.api.stand(); S.turnTo?.( 1 ); S.api.motion( null ); S.api.touch( 'both', null ); S.group.position.set( x + Math.sin( a ) * R, up, z + Math.cos( a ) * R ); S.group.rotation.y = a + Math.PI; if ( how === 'sit' ) S.api.sit( seat, { spread: 14 } ); else if ( how === 'kneel' ) S.api.kneel( { spread: 14 } ); } );
		who.forEach( ( S, i ) => { S.api.touch( 'left', me( who[ ( i + 1 ) % n ] ), 'back' ); S.api.touch( 'right', me( who[ ( i + n - 1 ) % n ] ), 'waist' ); if ( o.motion ) S.api.motion( o.motion, { phase: i / n } ); if ( o.mood ) S.api.mood( o.mood ); } );
		return who.map( ( S ) => S.api );

	}

	/** Three together: a sits, b lies back on a's lap, c kneels in front of b. o as for pair. */
	function trio( a, b, c, o = {} ) {

		if ( adultOnly() !== true ) throw new Error( 'game.realPerson.trio needs mature mode (18+), which the user turns on in Settings. For three people without it use game.realPerson.circle( [ a, b, c ], "stand" ), and tell the user in one sentence.' );
		const C = people.get( c?.name ?? c?.object?.name ); if ( ! C ) throw new Error( 'game.realPerson.trio( a, b, c, { at } ) needs three realistic people' ); const [ pa, pb ] = pair( a, b, 'recline', o ), B = people.get( pb.object.name ), A = people.get( pa.object.name ); if ( C === A || C === B ) throw new Error( 'game.realPerson.trio: three different people' );
		const r = A.group.rotation.y, f = [ Math.sin( r ), Math.cos( r ) ], me = ( S ) => ( { name: S.group.name } ), under = surfaceAt( A.group.position.x + f[ 0 ] * 0.95, A.group.position.z + f[ 1 ] * 0.95 );
		for ( const st of people.values() ) if ( st !== A && st !== B && st !== C ) for ( const s of [ 'L', 'R' ] ) if ( st.touch?.[ s ]?.o === C ) st.api.touch( s === 'L' ? 'left' : 'right', null );
		C.api.stand(); C.turnTo?.( 1 ); C.api.motion( null ); C.api.touch( 'both', null ); C.group.position.set( A.group.position.x + f[ 0 ] * 0.98, under.y ?? A.group.position.y, A.group.position.z + f[ 1 ] * 0.98 ); C.group.rotation.y = r + Math.PI; C.api.kneel( { spread: 12, lean: 22 } ); C.api.touch( 'both', me( B ), 'thigh' ); C.api.face( me( B ) ); B.api.touch( 'right', me( C ), 'head' ); B.api.face( null ); B.api.head( { nod: - 18, tilt: 8 } ); A.api.face( me( B ) ); if ( o.motion ) C.api.motion( o.motion );
		return [ A.api, B.api, C.api ];

	}

	/** Where a camera sees these people well (all of them when none are given): { position: [ x, y, z ], target: [ x, y, z ] }. from: degrees round them (0 in front of the first one's place, 90 from their left); far: 1 is close, 2 further. */
	function view( list = null, { from = 35, far = 1, high = 0.35 } = {} ) {

		const who = ( list ? ( Array.isArray( list ) ? list : [ list ] ).map( ( p ) => people.get( p?.name ?? p?.object?.name ) ) : [ ...people.values() ] ).filter( ( s ) => s?.group.parent ), box = new THREE.Box3(), v = new THREE.Vector3(); if ( ! who.length ) throw new Error( 'game.realPerson.view: nobody to look at yet. Make the people first.' );
		for ( const s of who ) { s.group.updateMatrixWorld( true ); const bs = s.body ? Object.values( s.body.bones ) : []; if ( bs.length ) for ( const b of bs ) box.expandByPoint( b.getWorldPosition( v ) ); else { s.group.getWorldPosition( v ); box.expandByPoint( v ); box.expandByPoint( v.clone().setY( v.y + 1.7 ) ); } }
		const ray = new THREE.Raycaster(), solid = []; scene.traverse( ( m ) => { if ( ! m.isMesh || ! m.visible || m.material?.transparent || m.isSkinnedMesh ) return; let p = m, mine = false; while ( p ) { if ( p.userData?.realPerson || p.userData?.drawnHead ) mine = true; p = p.parent; } if ( ! mine ) solid.push( m ); } );
		for ( const s of who ) { if ( ! s.body ) continue; const h = s.body.bones.Hips.getWorldPosition( new THREE.Vector3() ); ray.set( new THREE.Vector3( h.x, h.y + 4, h.z ), new THREE.Vector3( 0, - 1, 0 ) ); ray.far = 3.9; const hit = ray.intersectObjects( solid, false )[ 0 ]; if ( hit && hit.point.y > h.y + 0.35 && hit.point.y < h.y + 1.2 ) { notes.push( `game.realPerson.view: "${ s.group.name }" is under "${ hit.object.name || 'a surface' }" (solid, at y = ${ hit.point.y.toFixed( 2 ) }), so they cannot be seen. A pool or tub needs a hole in the floor: build it with game.kit.pool, which brings its own floor, and remove the floor that covers it.` ); break; } }
		const c = box.getCenter( new THREE.Vector3() ), size = box.getSize( new THREE.Vector3() ).length(); if ( size > 2.5 + who.length * 0.9 ) notes.push( `game.realPerson.view: these ${ who.length } people are spread over ${ size.toFixed( 1 ) } m, so each is small in the picture. Put couples 1.2 to 1.5 m apart (a pool for three couples is about 4 by 3 m, a room for ten people 8 by 7 m), or show one couple with view( [ a, b ] ).` ); const d = Math.max( 1.6, size * 1.15 + 0.7 ) * far, /* (room to move: a couple that changes how they are together stays in the picture) */ a = from * Math.PI / 180;
		// a wall between the camera and the people shows nothing: turn round them to where the way is clear, or come in front of what is in the way
		let best = null; for ( const turn of [ 0, 180, 90, - 90, 45, - 45, 135, - 135 ] ) { const b = a + turn * Math.PI / 180, p = new THREE.Vector3( c.x + Math.sin( b ) * d, c.y + d * high, c.z + Math.cos( b ) * d ), dir = c.clone().sub( p ), len = dir.length(); ray.set( p, dir.normalize() ); ray.far = len - 0.25; const hits = ray.intersectObjects( solid, false ), free = hits.length ? len - hits.at( - 1 ).distance : len; if ( ! hits.length ) { best = { p, free: len }; break; } if ( ! best || free > best.free ) best = { p: c.clone().addScaledVector( dir, - Math.max( 1.2, free - 0.3 ) ), free }; }
		return { position: best.p.toArray().map( ( n ) => + n.toFixed( 3 ) ), target: [ c.x, c.y, c.z ].map( ( n ) => + n.toFixed( 3 ) ) };

	}

	return Object.assign( person, { pair, trio, circle, view, people, near, get: ( n ) => people.get( n )?.api ?? null, tick, refill, empty, said: () => notes.splice( 0 ),
		/** Waits until everybody asked for is there. What went wrong is thrown once. */
		async done() { while ( waiting.size ) await Promise.allSettled( [ ...waiting ] ); const e = problem; problem = null; if ( e ) throw e; },
		words: () => ( { clothes: Object.keys( CLOTHES ), hair: HAIR, moods: Object.keys( MOODS ), builds: Object.keys( BUILDS ) } ) } );

}
