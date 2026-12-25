// Free online model libraries, one row each: where the list is, how a row of it reads, what the licence asks for.
// assets.mjs searches them, the Assets tab (js/library.js) shows them. A library's list is fetched once and kept;
// a model or its picture only when somebody asks for it. All of them live on Hugging Face as web-ready GLB made by
// codepawl; Poly Haven has its own API (assets.mjs) and appears here with its title and licence.
//
// A row becomes { key, name, more, group, file, engine, thumb, mb, triangles, size, author, page, credit, rank, unit }:
//   size  [ width, height, depth ] in metres, or null when only the file knows
//   unit  true when the model was scaled to one unit, so its real size is not known; ext its shape beside a height of 1
//   rank  a nudge for the search: pictures of real things first, cartoon ones last
//   shy   true: shown in the tab, left out of the model's own searches
//   head  the words that say what it is, when the name says more than that (a print of a house is no house)

import fs from 'node:fs';
import { sketchfabCredit } from './shops.mjs';

const PICKS = JSON.parse( fs.readFileSync( new URL( './library-picks.json', import.meta.url ), 'utf8' ) ).picks;
// Weapons and armed vehicles stay out, whatever drawer their maker put them in.
export const ARMS = /\b(turrets?|guns?|pistols?|rifles?|revolvers?|shotguns?|snipers?|smg|ak-?\d+\w*|ar-?15|m4a1|m16|glock|uzi|swords?|katanas?|daggers?|bayonet|knives|combat knife|grenades?|missiles?|bombs?|bomber|land ?mine|cannons?|howitzer|mortar|bofors|warheads?|weapons?|ammo|ammunition|bullets?|armou?red|military|warplane|war plane|fighters?|jet_?fighter|attack helicopter|btr\w*|bmp-?\d|t-?(34|54|55|62|72|80|90)|f-?(4|5|14|15|16|18|22|35)|su-?(27|35|47|57)|mig-?\d+|mi-?(24|28)|a-?10|b-?(1|2|17|52)|ah-?64|uh-?(1|60)|apache|spitfire|messerschmitt|stuka|harrier|mirage|rafale|gripen|raptor|tomcat|u-?boat|submarine|aircraft carrier)\b|(?<!(water|fish|gas|fuel|oil|propane|septic|storage) )\btanks?\b/i;

const MIT = `MIT License. Copyright (c) 2020 Microsoft. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const BY = 'https://creativecommons.org/licenses/by/4.0/';
export const ROCKETBOX_CREDIT = `People and their movements: Microsoft Rocketbox Avatar Library (https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft, MIT License. Changed: converted to GLB and compressed by codepawl.`;
/** Licence texts that must travel with a game that holds the work. */
export const ROCKETBOX_NOTICE = MIT;

export const clean = ( v, n = 90 ) => { const s = String( v || '' ).replace( /[\u0000-\u001f<>]+/g, ' ' ).replace( /\s+/g, ' ' ).trim(); return s.length > n ? s.slice( 0, n ).replace( /[\s,;:|(-]+\S*$/, '' ) : s; };
const mb = ( b ) => + ( ( + b || 0 ) / 1048576 ).toFixed( 1 );
const size = ( v ) => ( Array.isArray( v ) && v.length === 3 && v.every( ( x ) => + x >= 0 ) ? v.map( ( x ) => + ( + x ).toFixed( 2 ) ) : null );
const shape = ( v ) => ( Array.isArray( v ) && v.length === 3 && v.every( ( x ) => + x > 0 ) ? v.map( ( x ) => + ( x / v[ 1 ] ).toFixed( 3 ) ) : undefined ); // beside a height of 1
const spaced = ( s ) => String( s || '' ).replace( /([a-z0-9])([A-Z])/g, '$1 $2' ).replace( /[_-]+/g, ' ' ).toLowerCase().trim();

const ABO_GROUPS = [ [ 'Seating', /sofa|chair|stool|ottoman|bench|bean bag|pillow/ ], [ 'Tables and desks', /table|desk/ ], [ 'Beds', /bed|mattress|headboard/ ], [ 'Lamps', /lamp|light/ ], [ 'Storage', /cabinet|shelf|dresser|storage|rack|bookcase|drawer/ ], [ 'Rugs and curtains', /rug|curtain|mat\b/ ], [ 'Walls and mirrors', /wall art|mirror|clock/ ], [ 'Plants and vases', /planter|vase|plant/ ] ];
const KIT_GROUPS = [ [ 'Food and drink', /^(food|consumable)$/ ], [ 'Kitchen', /kitchen|dish|utensil|appliance|refrigerator|bottle/ ], [ 'Vehicle parts', /body part|engine|suspension|system$|drivetrain|wheel|interior part|vehicle/ ], [ 'Boxes and containers', /box|pallet|container|crate|drum|pail|bucket|pack|storage/ ], [ 'Tools', /tool|ladder|paint|tape|equipment/ ], [ 'Medical', /medicine|syringe|needle|^iv$|ppe/ ], [ 'Office', /station|paper|computer|monitor|screen|device|socket/ ], [ 'Furniture and lamps', /chair|lamp|lighting|furniture|table|cabinet|rack|blinds|decor|trash|fixture/ ], [ 'Signs and safety', /sign|safety|fire/ ] ];
const STYLISED = /\b(low ?-?poly|toon|cartoon|styli[sz]ed|hand ?-?painted|voxel|pixel|chibi|anime|cute|diorama|isometric|smol|retrowave)\b/i;
const GROUPS = { 'cars-vehicles': 'Vehicles', architecture: 'Buildings', 'furniture-home': 'Furniture and home', 'nature-plants': 'Nature', 'electronics-gadgets': 'Electronics', 'food-drink': 'Food and drink', 'animals-pets': 'Animals', 'characters-creatures': 'Characters', people: 'Characters', 'art-abstract': 'Art', 'fashion-style': 'Clothes and accessories', 'science-technology': 'Science', 'cultural-heritage-history': 'History', 'places-travel': 'Places' };

export const LIBRARIES = {
	polyhaven: { title: 'Poly Haven', about: 'Realistic props, furniture, plants and street things', look: 'realistic', use: 'free', licence: 'CC0', page: 'https://polyhaven.com/models' },
	home: {
		repo: 'codepawl/abo-glb', title: 'Home and furniture', about: 'Real products: sofas, tables, beds, lamps, rugs', look: 'realistic', use: 'credit', licence: 'CC BY 4.0', by: 'Amazon Berkeley Objects', page: 'https://amazon-berkeley-objects.s3.amazonaws.com/index.html',
		row: ( r ) => {

			const type = clean( r.product_type, 40 ).toLowerCase().replace( 'building material', 'hardware' ), brand = String( r.brand || '' );
			const name = clean( String( r.name || r.id ).replace( /^\s*(marca|amazon brand)\b[^–-]*[–-]\s*/i, '' ).replace( brand.length > 2 ? brand : '\u0000', '' ), 60 );
			return { key: r.id, name: `${ type || 'object' }: ${ name }`, head: `${ type } ${ ( type.match( /^(table|lamp|desk|cabinet|bed|chair|sofa)$/ ) && /\b(coffee|side|dining|console|floor|night|office|bar|sectional|corner|arm|desk)\b/i.exec( r.name )?.[ 0 ] ) || '' }`, more: [ name, r.color, r.material, r.style ].join( ' ' ), group: ABO_GROUPS.find( ( [ , re ] ) => re.test( type ) )?.[ 0 ] || 'Other', file: r.file, engine: r.file_name, thumb: `thumbs/${ r.id }.webp`, mb: mb( r.pack_bytes ), triangles: r.triangles, size: size( r.size_metres ), author: 'Amazon.com', series: name.split( ' ' ).slice( 0, 2 ).join( ' ' ).toLowerCase(), rank: 1 };

		},
		credit: () => `Furniture and home models: Amazon Berkeley Objects (https://amazon-berkeley-objects.s3.amazonaws.com/index.html) by Amazon.com, CC BY 4.0 (${ BY }). Changed: compressed by codepawl.`,
	},
	simready: {
		repo: 'codepawl/simready-glb', title: 'NVIDIA SimReady', about: 'Food, kitchen, boxes, tools, shops and workshops', look: 'realistic', use: 'credit', licence: 'CC BY 4.0', by: 'NVIDIA', page: 'https://huggingface.co/datasets/nvidia/simready-assets',
		row: ( r ) => { const kind = spaced( r.category ), words = spaced( r.asset ).replace( /\b[a-z]\d\d\b/g, '' ).split( ' ' ).filter( Boolean ), k = kind.split( ' ' ).length; const rest = words.slice( words.slice( 0, k ).join( ' ' ) === kind && words.length > k ? k : 0 ).join( ' ' ); return { key: r.asset, name: clean( rest === kind ? kind : `${ kind }: ${ rest }` ), more: '', group: KIT_GROUPS.find( ( [ , re ] ) => re.test( kind ) )?.[ 0 ] || 'Other', file: r.glb, engine: r.file_name, thumb: r.thumbnail, mb: + r.size_mb || 0, triangles: r.triangles, size: null, author: 'NVIDIA', series: rest.split( ' ' ).slice( 0, 2 ).join( ' ' ), rank: /body part|car frame|engine|suspension|system$|drivetrain|wheel|interior part|vehicle|exhaust/.test( kind ) ? - 1 : 0.8 }; },
		credit: () => `Models: NVIDIA SimReady (https://huggingface.co/datasets/nvidia/simready-assets) by NVIDIA, CC BY 4.0 (${ BY }). Changed: converted to GLB and compressed by codepawl.`,
	},
	rocketbox: {
		repo: 'codepawl/rocketbox-avatars-glb', title: 'People and farm animals', about: 'Realistic everyday people, workers and animals that can move', look: 'realistic', use: 'credit', licence: 'MIT', by: 'Microsoft Rocketbox', page: 'https://github.com/microsoft/Microsoft-Rocketbox',
		row: ( r ) => { const animal = r.kind === 'animal', child = r.kind === 'child', f = /\bfemale\b/i.test( r.title ); return { key: r.id, name: clean( r.title ), more: animal ? 'animal farm' : `person people human character realistic ${ child ? ( f ? 'girl child kid' : 'boy child kid' ) : f ? 'woman women lady' : 'man men guy' }${ r.kind === 'adult' ? ' pedestrian civilian citizen casual everyday passer villager' : '' }`, group: { adult: 'Everyday people', profession: 'People at work', child: 'Children', animal: 'Animals' }[ r.kind ] || 'Other', file: r.files?.web, engine: r.files?.engine, thumb: r.thumbnail, mb: mb( r.web_bytes ), triangles: r.triangles, size: null, author: 'Microsoft', family: 'biped', sex: animal ? '' : f ? 'woman' : 'man', rank: ( r.kind === 'adult' ? 3 : 1.5 ) - ( + /\d+$/.exec( r.id )?.[ 0 ] || 0 ) / 100 }; },
		credit: () => ROCKETBOX_CREDIT, notice: MIT,
	},
	scans: {
		repo: 'codepawl/scanned-objects-glb', title: 'Scanned things', about: 'Real shoes, toys, dishes, boxes and packets, scanned by Google', look: 'realistic', use: 'credit', licence: 'CC BY 4.0', by: 'Google Research', page: 'https://huggingface.co/datasets/codepawl/scanned-objects-glb',
		row: ( r ) => { const kind = clean( r.category, 30 ).toLowerCase() || 'thing'; return { key: r.id, name: clean( `${ kind }: ${ r.name }` ), head: `${ kind } ${ clean( r.name ) }`, more: 'real scanned', group: { shoe: 'Shoes', toy: 'Toys', 'board game': 'Toys' }[ kind ] || kind.charAt( 0 ).toUpperCase() + kind.slice( 1 ), file: r.file, engine: r.file_name, thumb: r.thumb, mb: mb( r.pack_bytes ), triangles: r.triangles, size: size( r.size_metres ), author: 'Google Research', series: clean( r.name ).split( ' ' ).slice( 0, 2 ).join( ' ' ).toLowerCase(), rank: 0 }; },
		credit: () => `Scanned objects: Google Scanned Objects (https://fuel.gazebosim.org/1.0/GoogleResearch) by Google Research, CC BY 4.0 (${ BY }). Changed: compressed by codepawl.`,
	},
	quaternius: {
		repo: 'codepawl/quaternius-glb', title: 'Quaternius', about: 'Simple low-poly sets in one style: people, animals, buildings, plants. Many can move', look: 'low-poly', use: 'free', licence: 'CC0', by: 'Quaternius', page: 'https://quaternius.com',
		row: ( r ) => { if ( /weapon|gun|turret|tank/i.test( r.kit ) || ARMS.test( spaced( r.title ) ) ) return null; const kit = clean( r.kit, 40 ).replace( / Pack$/, '' ); return { key: String( r.files?.web || '' ).split( '/' )[ 1 ], name: clean( spaced( r.title ).replace( /(?<=[a-z])\d+$/, '' ) ) || 'model', more: `${ kit } low poly simple cartoon stylised`, group: kit, file: r.files?.web, engine: r.files?.engine, thumb: r.thumbnail, mb: mb( r.web_bytes ), triangles: r.triangles, size: null, unit: true, ext: shape( r.size_units ), author: 'Quaternius', page: r.source_url, has_clip: !! r.clips?.length, series: spaced( r.title ), rank: - 2 }; },
		credit: () => 'Low-poly models: Quaternius (https://quaternius.com), CC0. Compressed by codepawl.',
	},
	sketchfab: {
		repo: 'codepawl/objaverse-clean-glb', title: 'Sketchfab mix', about: 'All kinds of styles by many makers: vehicles, buildings, nature, characters', look: 'mixed', use: 'check', licence: 'CC BY 4.0', by: 'many makers', page: 'https://huggingface.co/datasets/codepawl/objaverse-clean-glb',
		row: ( r ) => { if ( r.category === 'weapons-military' || ARMS.test( String( r.title ).replace( /_/g, ' ' ) ) ) return null; const pick = PICKS[ r.id ], ext = shape( r.original_extents ); const name = clean( String( r.title || r.id ).replace( /\|?\s*[([]?\b(free download|free)\b[)\]]?/ig, '' ).replace( /^[\s([|:,-]+(?=[^)\]]*$)|^[\s|:,-]+/, '' ) ) || r.id; return { key: r.id, name, ...( pick ? { head: `${ name } ${ pick[ 0 ] }`, is: pick[ 0 ], picked: true } : {} ), more: spaced( r.category ) + ( r.category === 'architecture' ? ' building house' : '' ), group: GROUPS[ r.category ] || 'Other', file: r.files?.web, engine: r.files?.engine, thumb: r.thumbnail, mb: mb( r.web_bytes ), triangles: r.triangles, size: pick && ext ? ext.map( ( v ) => + ( v * pick[ 1 ] ).toFixed( 2 ) ) : null, height: pick?.[ 1 ], unit: ! pick, ext, author: clean( r.authors, 60 ), page: r.source_url, licence: /cc0/i.test( r.license ) ? 'CC0' : 'CC BY 4.0', has_clip: r.animations > 0, shy: /^(characters-creatures|people)$/.test( r.category || '' ), rank: ( pick ? 2.2 : STYLISED.test( r.title ) ? - 2.5 : - 0.5 ) + Math.min( 0.6, ( + r.quality_score || 0 ) / 60 ) }; },
		credit: ( e ) => `"${ e.name }" by ${ e.author || 'its maker' } (${ e.page }), ${ e.licence === 'CC0' ? 'CC0' : `CC BY 4.0 (${ BY })` }. Changed: resized and compressed by codepawl.`,
	},
	// Asked live (shops.mjs): no list file, so they are left out wherever all lists are read.
	'sketchfab-live': { live: true, title: 'Sketchfab', about: 'More than 700,000 models by people all over the world', look: 'mixed', use: 'check', licence: 'differs', by: 'many makers', page: 'https://sketchfab.com', credit: ( e ) => sketchfabCredit( e ) },
	itch: { live: true, title: 'itch.io', about: 'Packs by small makers, free and paid. You download them on their page', look: 'mixed', use: 'page', licence: 'differs', by: 'many makers', page: 'https://itch.io/game-assets/tag-3d' },
};

/** Words for the label on a card and for the model. */
export const USE = {
	free: { label: 'Free to use', about: 'Free for anything, also in games you sell. No credit needed.' },
	credit: { label: 'Credit needed', about: 'Free, also in games you sell, as long as the maker is named. The panel writes the credit into your game for you.' },
	check: { label: 'Credit, and check', about: 'Free with credit, also in games you sell. The files come from many makers: look at the maker\'s page before you sell something with it, above all with characters and brands.' },
	alike: { label: 'Credit, same licence', about: 'Free with credit, also in games you sell. If you change the model and pass it on, it must keep this licence.' },
	hobby: { label: 'Not in games you sell', about: 'Free with credit, but only for things you make no money with.' },
	look: { label: 'Only to look at', about: 'Its maker does not allow changed copies, and a game needs one (size, format). Open its page to see it.' },
	page: { label: 'See its page', about: 'What you may do with it stands on its page. You download it there yourself.' },
};

const safeRel = ( v ) => { const s = String( v || '' ); return /^[\w][\w./ ()+&,'!-]*$/.test( s ) && ! s.includes( '..' ) ? s : null; };

/** Reads a library's list. Rows without a usable file are left out. */
export function readRows( id, text ) {

	const lib = LIBRARIES[ id ], rows = [];
	for ( const line of String( text ).split( '\n' ) ) {

		if ( ! line ) continue;
		let r; try { r = lib.row( JSON.parse( line ) ); } catch { continue; }
		if ( ! r?.key || ! /^[\w.-]+$/.test( r.key ) || ! safeRel( r.file ) || ! /\.glb$/i.test( r.file ) ) continue;
		r.thumb = safeRel( r.thumb ); r.engine = safeRel( r.engine );
		if ( r.page && ! /^https:\/\//.test( r.page ) ) r.page = '';
		rows.push( r );

	}

	return rows;

}
