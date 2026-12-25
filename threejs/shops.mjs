// Asset sites that answer live, beside the list files of libraries.mjs: Sketchfab (its own API) and itch.io (its public
// feeds). assets.mjs asks them, the Assets tab shows what they have.
//
// Sketchfab: looking around needs no account; downloading needs the user's own one (API agreement 4.6), so the user puts
// their own API key in once. It is kept in one file in the data folder, goes to api.sketchfab.com and nowhere else, and
// no answer of this server ever holds it. Licence, maker and link are always shown and travel with the model (4.7).
// itch.io: the feed of a tag page. Its pages say the terms and hold the download, so its cards only lead there.
//
// Never shown, whatever they are asked for: models tagged NoAI (Sketchfab's terms forbid them as input for AI programs,
// and this panel is one), adult ones, weapons and military ones, and licences we do not know.

import fs from 'node:fs';
import path from 'node:path';
import { ARMS, clean } from './libraries.mjs';

const API = 'https://api.sketchfab.com/v3', PER_PAGE = 24, FRESH = 5 * 60e3; // they let answers be kept for five minutes
// A character out of somebody's film, show or game: the 3D file may be free, the character is not. Shown in the tab with a note, never offered to the model.
const KNOWN = /\bfan ?-?art\b|\bfan ?-?made\b|disney|pixar|dreamworks|marvel\b|\bdc ?comics|star ?wars|nintendo|pok[eé]mon|pikachu|super ?mario|\bzelda|sonic the|hedgehog.*sega|mickey|minnie|sponge ?bob|simpsons?\b|family ?guy|shrek|minions?\b|popee|hatsune|\bmiku\b|naruto|dragon ?ball|\bgoku\b|one ?piece|genshin|fortnite|minecraft|roblox|among ?us|\bfnaf|five nights|undertale|spider-? ?man|batman|superman|iron ?man|deadpool|joker\b|harry potter|\bbarbie\b|hello kitty|my little pony|resident evil|overwatch|valorant|league of legends|\bmixamo\b.*\bexo\b|\belvis\b|presley|michael ?jackson|\bmarilyn\b|celebrit|lookalike|look-alike|\btrump\b|\bobama\b|\bbiden\b|\bputin\b|elon ?musk|\bronaldo\b|\bmessi\b|\bbeyonc|taylor ?swift|freddie ?mercury|bruce ?lee|\beminem\b|\bshakira\b|charlie ?chaplin/i;
const NOAI = /^(no-?ai\b.*|no-?to-?ai.*|not-?for-?ai.*)$/i;
const CC = ( id ) => ( { licence: `CC ${ id.toUpperCase() } 4.0`, url: `https://creativecommons.org/licenses/${ id }/4.0/` } );
// use: a key of USE in libraries.mjs. Changing a model is part of putting it in a game (size, format), so NoDerivs ones are only for looking.
const LICENCES = {
	'CC0 Public Domain': { licence: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', use: 'free' },
	'CC Attribution': { ...CC( 'by' ), use: 'check' },
	'CC Attribution-ShareAlike': { ...CC( 'by-sa' ), use: 'alike' },
	'CC Attribution-NonCommercial': { ...CC( 'by-nc' ), use: 'hobby' },
	'CC Attribution-NonCommercial-ShareAlike': { ...CC( 'by-nc-sa' ), use: 'hobby' },
	'CC Attribution-NoDerivs': { ...CC( 'by-nd' ), use: 'look' },
	'CC Attribution-NonCommercial-NoDerivs': { ...CC( 'by-nc-nd' ), use: 'look' },
};
const CATEGORIES = { 'Animals': 'animals-pets', 'Buildings': 'architecture', 'Characters': 'characters-creatures', 'Clothes': 'fashion-style', 'Electronics': 'electronics-gadgets', 'Food and drink': 'food-drink', 'Furniture and home': 'furniture-home', 'History': 'cultural-heritage-history', 'Nature': 'nature-plants', 'People': 'people', 'Places': 'places-travel', 'Science': 'science-technology', 'Vehicles': 'cars-vehicles' };
const VIEWS = { 'Game-ready': 'tags=game-ready&sort_by=-likeCount', 'Most liked': 'sort_by=-likeCount', 'Newest': 'sort_by=-publishedAt', 'Can move': 'rigged=true&animated=true&sort_by=-likeCount', 'Free to use, no credit': 'license=cc0&sort_by=-likeCount' };
export const SKETCHFAB_GROUPS = [ ...Object.keys( VIEWS ), ...Object.keys( CATEGORIES ) ];
const https = ( u, hosts ) => { try { const x = new URL( u ); return x.protocol === 'https:' && ( ! hosts || hosts.includes( x.host ) ) ? x.href : ''; } catch { return ''; } };

// Someone, not something: such pictures stay away from the model while mature mode is on (humanoit.mjs filterLlmBody).
export const PERSON = /\b(persons?|people|humans?|m[ae]n|wom[ae]n|girls?|boys?|lad(y|ies)|guys?|males?|females?|child(ren)?|kids?|bab(y|ies)|characters?|portraits?|busts?|faces?|heads?|bod(y|ies)|figures?|figurines?|statues?|sculptures?|actors?|actress(es)?|celebrit(y|ies)|heroes|hero|heroine|avatars?|mannequins?|selfie|metahumans?)\b/i;
// Age-restricted models are shown only in mature mode, and never when anything about them points to someone young or to
// a real person. When in doubt, it is left out: whole parts of words, in a few languages.
const YOUNG = /child|kid(?!ney)|teen|girl|boy|loli|shota|school|student|baby|toddler|infant|minor|under-?age|young|youth|little|petite|daughter|\bson\b|chibi|ni[nñ][ao]|menin[ao]|少女|少年|ロリ|幼|\b(1[0-7]|[1-9])\s*-?\s*(yo|y\/o|years?[ -]?old)\b/i;
const REAL = /celebrit|actor|actress|likeness|portrait|scan|photogrammetr|real[ -]?(person|people|life|wom[ae]n|m[ae]n)|famous|influencer|\bidol|singer|instagram|tiktok|onlyfans|deep-?fake|look-?alike|based on/i;

/** One model of Sketchfab's answer as a row, or null when it must not be shown. mature: the user's 18+ switch is on. */
export function sketchfabRow( m, maxFile = Infinity, mature = false ) {

	const lic = LICENCES[ m?.license?.label ], tags = ( m?.tags || [] ).map( ( t ) => String( t.slug || t.name || '' ) ), kinds = ( m?.categories || [] ).map( ( c ) => String( c.slug || c.name || '' ) );
	if ( ! lic || ! /^[0-9a-f]{32}$/.test( m.uid || '' ) || m.isDownloadable === false ) return null;
	const said = [ m.name, ...tags, ...kinds ].join( ' , ' ).replace( /[_-]/g, ' ' ), restricted = m.isAgeRestricted === true;
	if ( restricted && ( ! mature || [ YOUNG, REAL ].some( ( r ) => r.test( `${ said } , ${ m.description || '' }` ) ) ) ) return null;
	if ( tags.some( ( t ) => NOAI.test( t ) ) || kinds.some( ( k ) => /weapon|military/i.test( k ) ) || ARMS.test( `${ m.name } , ${ tags.join( ' , ' ) }`.replace( /[_-]/g, ' ' ) ) ) return null;
	const pics = ( m.thumbnails?.images || [] ).filter( ( p ) => https( p.url, [ 'media.sketchfab.com' ] ) ).sort( ( a, b ) => a.width - b.width ), bytes = m.archives?.glb?.size || 0;
	return { key: m.uid, ...( restricted ? { restricted } : {} ), ...( kinds.some( ( k ) => /people|character/i.test( k ) ) || PERSON.test( said ) ? { person: true } : {} ), ...( KNOWN.test( said ) ? { known: true } : {} ), name: clean( m.name ) || 'Model', author: clean( m.user?.displayName || m.user?.username, 60 ) || 'its maker', page: https( m.viewerUrl, [ 'sketchfab.com' ] ) || `https://sketchfab.com/3d-models/${ m.uid }`, licence: lic.licence, licenceUrl: lic.url,
		use: lic.use, link: lic.use === 'look' || ! bytes || bytes > maxFile, more: tags.slice( 0, 20 ).join( ' ' ).replace( /-/g, ' ' ), group: Object.keys( CATEGORIES ).find( ( k ) => kinds.includes( CATEGORIES[ k ] ) ) || 'Other',
		mb: bytes ? + ( bytes / 1048576 ).toFixed( 1 ) : null, triangles: m.faceCount || null, has_clip: m.animationCount > 0, thumb: ( pics.find( ( p ) => p.width >= 400 ) || pics.at( - 1 ) )?.url || null };

}

export const sketchfabCredit = ( e ) => `"${ e.name }" by ${ e.author } (${ e.page }), from Sketchfab, ${ e.licence } (${ e.row.licenceUrl }). Changed: resized.`;

/** o: { dataDir, get( url, { json, headers, redirect } ), maxFile, mature() } */
export function createSketchfab( { dataDir, get, maxFile, mature = () => false } ) {

	const keyFile = path.join( dataDir, 'sketchfab.local.json' ), kept = new Map();
	const key = () => { try { return JSON.parse( fs.readFileSync( keyFile, 'utf8' ) ).key || ''; } catch { return ''; } };
	const auth = ( k ) => ( { json: true, headers: { Authorization: `Token ${ k }` }, redirect: 'error' } ); // the key must not follow a redirect to another site
	const why = ( e ) => ( /answered 40[13]/.test( e.message ) ? new Error( 'Sketchfab did not accept your key. Copy it again from your Sketchfab settings and connect once more.' ) : /answered 429/.test( e.message ) ? new Error( 'Sketchfab asks for a pause: too many downloads in a short time. Try again in a while.' ) : e );

	async function ask( url ) {

		const have = kept.get( url ); if ( have && Date.now() - have.at < FRESH ) return have.data;
		const data = await get( url, { json: true, wait: 15000 } ); if ( kept.size > 200 ) kept.clear(); kept.set( url, { at: Date.now(), data } ); return data;

	}

	/** A page of models: staff picks without a query or group. `cursor` is the `next` of the page before. */
	async function list( { query = '', group = '', cursor = '', want = 16 } = {} ) {

		const adult = mature(), p = `type=models&downloadable=true&count=${ PER_PAGE }` + ( adult ? '&restricted=true' : '' ) + ( query ? '&q=' + encodeURIComponent( query ) : '' ) + ( VIEWS[ group ] ? '&' + VIEWS[ group ] : CATEGORIES[ group ] ? `&categories=${ CATEGORIES[ group ] }${ query ? '' : '&sort_by=-likeCount' }` : query ? '' : '&staffpicked=true&sort_by=-publishedAt' );
		const rows = []; let next = /^[\w=%+/-]{0,200}$/.test( cursor ) ? cursor : '';
		for ( let i = 0; i < 3 && rows.length < want; i ++ ) { // some of a page is left out: go on until there is enough to see

			const d = await ask( `${ API }/search?${ p }${ next ? '&cursor=' + encodeURIComponent( next ) : '' }` );
			for ( const m of d.results || [] ) { const r = sketchfabRow( m, maxFile, adult ); if ( r && ! rows.some( ( x ) => x.key === r.key ) ) rows.push( r ); }
			next = String( d.cursors?.next || '' ); if ( ! next ) break;

		}
		return { rows, next };

	}

	return {
		list, connected: () => !! key(),
		one: async ( uid ) => ( /^[0-9a-f]{32}$/.test( uid ) ? sketchfabRow( await ask( `${ API }/models/${ uid }` ), maxFile, mature() ) : null ),
		/** Where the file is right now (the address works for a few minutes). It is another site: fetch it without the key. */
		async file( uid ) {

			const k = key(); if ( ! k ) throw new Error( 'Sketchfab gives its files only to people with an account there (free). The user connects it once: Assets tab, Sketchfab, open any model, Connect.' );
			let d; try { d = await get( `${ API }/models/${ uid }/download`, auth( k ) ); } catch ( e ) { throw why( e ); }
			const u = https( d.glb?.url ); if ( ! u ) throw new Error( 'Sketchfab has no ready-made file for this model.' ); if ( d.glb.size > maxFile ) throw new Error( `That model is too big (${ ( d.glb.size / 1048576 ).toFixed( 0 ) } MB).` );
			return u;

		},
		/** Tries the key before keeping it. An empty one forgets the account. */
		async connect( k ) {

			k = String( k || '' ).trim(); if ( ! k ) { fs.rmSync( keyFile, { force: true } ); return { ok: true, connected: false }; }
			if ( ! /^[\w-]{16,128}$/.test( k ) ) return { ok: false, error: 'That does not look like a Sketchfab API key: it is one long word of letters and numbers.' };
			let me; try { me = await get( `${ API }/me`, auth( k ) ); } catch ( e ) { return { ok: false, error: why( e ).message }; }
			fs.mkdirSync( dataDir, { recursive: true } ); fs.writeFileSync( keyFile, JSON.stringify( { key: k } ), { mode: 0o600 } );
			return { ok: true, connected: true, name: clean( me.displayName || me.username, 40 ) };

		},
	};

}

// ---- itch.io
export const ITCH_GROUPS = [ 'Free', 'Newest', 'Free and paid' ];
const text = ( s ) => clean( String( s || '' ).replace( /<!\[CDATA\[|\]\]>/g, '' ).replace( /&#(\d+);/g, ( m, n ) => String.fromCodePoint( Math.min( + n, 0x10ffff ) ) ).replace( /&quot;/g, '"' ).replace( /&#?39;|&apos;/g, '\'' ).replace( /&lt;|&gt;/g, ' ' ).replace( /&amp;/g, '&' ) );

/** One feed page as rows. A feed is read as text; nothing in it is ever used as markup. */
export function itchRows( xml ) {

	const rows = [];
	for ( const [ , it ] of String( xml ).matchAll( /<item>([\s\S]*?)<\/item>/g ) ) {

		const of = ( t ) => new RegExp( `<${ t }>([\\s\\S]*?)</${ t }>` ).exec( it )?.[ 1 ] || '', page = https( of( 'link' ) ), host = page && new URL( page ).host, name = text( of( 'plainTitle' ) ), about = text( of( 'description' ).replace( /<img[^>]*>/g, ' ' ) );
		if ( ! name || ! /^[\w-]+\.itch\.io$/.test( host || '' ) || ARMS.test( `${ name } , ${ about }` ) ) continue;
		const free = /^\D*0+([.,]0+)?\D*$/.test( of( 'price' ) );
		rows.push( { key: host.slice( 0, - 8 ) + '.' + new URL( page ).pathname.slice( 1 ).replace( /[^\w-]+/g, '-' ), name, author: host.slice( 0, - 8 ), page, licence: 'on its page', use: 'page', link: true, price: free ? 'Free' : text( of( 'price' ) ), group: free ? 'Free' : 'Paid', more: about, thumb: https( of( 'imageurl' ), [ 'img.itch.zone' ] ) || null } );

	}
	return rows;

}

/** itch.io asks programs to leave its search alone (robots.txt), so a search goes to the page of that tag. */
export function itchFeed( { query = '', group = '', page = 1 } = {} ) {

	const tag = String( query ).toLowerCase().split( /[^a-z0-9]+/ ).filter( Boolean ).join( '-' ).slice( 0, 40 );
	return `https://itch.io/game-assets/${ { 'Newest': 'newest/', 'Free and paid': '' }[ group ] ?? 'free/' }tag-3d${ tag && tag !== '3d' ? '/tag-' + tag : '' }.xml?page=${ Math.max( 1, Math.min( 50, + page || 1 ) ) }`;

}
