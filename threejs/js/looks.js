// Looks: the user's models sorted by look (a folder with a styles.json, see assets.mjs). The model sees the looks side by
// side, picks one for the build, and its model searches stay inside it. One tool, asset_looks, and one rule, both only
// while an asset folder holds such a library. The choice is kept in vp.looks and forgotten with "New chat".

export const LOOKS_RULE = 'The user\'s models are sorted by look. If the user names a site (Sketchfab, Poly Haven, Quaternius), skip the looks and pass `from` in every search. Otherwise, before the first model search of a build, call asset_looks and compare its picture and list with the request; then choose with asset_looks({ use: [ ... ] }): one look, or two or three with the same kind of look (people are often in a look of their own). Model searches then stay inside. A look the user names wins. If something is missing, see which other look of the same kind has it and add that one, or build it from shapes; do not mix kinds. Light a realistic look with game.look( \'real\' ) (guide day-night-weather).';

/** Said where a build picks realistic models, and again when its code starts on a sun or rain of its own (tools.js). */
export const REAL_LIGHT = 'Realistic models need realistic light, and one call does all of it: run_js with script "look" and the code: await game.look( "real", { hour: 19, weather: "clear", genre: "open_city", lamps: "streetlight" } ); (genre: shooter, open_city, adventure, horror, racing or cozy, for a game; lamps: the start of your lamp models\' names or ids). That is the sky, sun, moon, clouds, haze, shadows, lamps at dusk, wet streets, rain and snow, outdoors and in rooms. Do not write your own sun, ambient light, fog, sky colour or rain. Rain later: game.weather( "rain", 20 ) in a script. Guide: day-night-weather.';
export const lightHint = ( vp ) => ( vp.renderer?.isWebGPURenderer || vp.gameApi?.look?.real?.() ? {} : { light_and_weather: REAL_LIGHT } );
const REALISTIC = ( look ) => /realistic/.test( look ) && ! /mixed|half/.test( look );

const post = ( url, body ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );
const LONG = 1568; // longest side of a sheet, in pixels: the names under the pictures stay readable
const FOLDER_WORDS = ( s ) => String( s || '' ).trim().replace( /^.*[\\/](?=[^\\/]+$)/, '' );

/** One picture (a data URL) from one or more sheets, under each other. */
async function stack( urls ) {

	const pics = [];
	for ( const u of urls ) { try { const im = new Image(); im.src = u; await im.decode(); pics.push( im ); } catch { /* a missing sheet is no reason to fail */ } }
	if ( ! pics.length ) return null;
	const w = Math.max( ...pics.map( ( p ) => p.naturalWidth ) ), h = pics.reduce( ( n, p ) => n + p.naturalHeight, 0 ), k = Math.min( 1, LONG / w, LONG * 1.5 / h );
	const c = document.createElement( 'canvas' ); c.width = Math.round( w * k ); c.height = Math.round( h * k );
	const g = c.getContext( '2d' ); g.fillStyle = '#fff'; g.fillRect( 0, 0, c.width, c.height );
	let y = 0; for ( const p of pics ) { g.drawImage( p, 0, y * k, p.naturalWidth * k, p.naturalHeight * k ); y += p.naturalHeight; }
	return c.toDataURL( 'image/jpeg', 0.85 );

}

const line = ( l ) => `${ l.name }: ${ l.look }. ${ l.about } (${ l.models } models${ l.people ? `; people: ${ l.people }` : '' })`;

/** Every look in one answer: the list and the picture. Used by the tool and by the first model search of a chat. */
export async function allLooks( vp ) {

	const r = await post( '/api/assets/looks', { people: ! vp.testing } );
	if ( r.error ) throw new Error( r.error );
	return { list: r.looks.map( line ), names: r.looks.map( ( l ) => l.name ), kinds: Object.fromEntries( r.looks.map( ( l ) => [ l.name, l.look ] ) ), image: await stack( r.pictures ) };

}

export const CAPTION = 'Picture sheet of the user\'s models (not your scene):';

export function looksTool( vp ) {

	return {
		name: 'asset_looks',
		icon: 'pi-palette',
		label: ( a ) => ( a.use ? `Choosing the look: ${ [].concat( a.use ).join( ', ' ) }` : a.show ? `Looking at ${ a.show }` : 'Looking at all the looks' ),
		description: 'The user\'s models, sorted by look (realistic, hand-painted, low-poly ...). No arguments: every look, with a picture of them side by side. use: choose the looks of this build; model searches then stay inside them. show: "look/group" gives every model of that group with its size, and the picture sheet.',
		parameters: {
			type: 'object',
			properties: {
				use: { type: 'array', items: { type: 'string' }, description: 'One to four look names for this build. Replaces the earlier choice; an empty list lifts it.' },
				show: { type: 'string', description: 'A look ("real_home") or one of its groups ("real_home/furniture").' },
			},
		},
		async run( a ) {

			if ( a.use !== undefined ) {

				const want = [ ...new Set( [].concat( a.use ).flatMap( ( x ) => String( x ).split( ',' ) ).map( FOLDER_WORDS ).filter( Boolean ) ) ];
				if ( ! want.length ) { vp.looks = null; return { text: JSON.stringify( { ok: true, looks: [], note: 'No look is chosen: searches cover everything again.' } ) }; }
				if ( want.length > 4 ) throw new Error( 'Choose at most four looks; a build should have one kind of look.' );
				const got = [];
				for ( const w of want ) { const r = await post( '/api/assets/looks', { show: w, people: ! vp.testing } ); if ( r.error ) throw new Error( r.error ); got.push( r ); }
				vp.looks = got.map( ( r ) => r.name ); vp.looksShown = true;
				const kinds = [ ...new Set( got.map( ( r ) => r.look ) ) ]; vp.looksReal = got.some( ( r ) => REALISTIC( r.look ) ) && ! vp.renderer?.isWebGPURenderer;
				const image = await stack( got.flatMap( ( r ) => r.pictures ).slice( 0, 3 ) );
				return { image, caption: CAPTION, text: JSON.stringify( { ok: true, looks: vp.looks, groups: Object.fromEntries( got.map( ( r ) => [ r.name, r.groups ] ) ), ...( got.some( ( r ) => r.people ) ? { people: Object.fromEntries( got.filter( ( r ) => r.people ).map( ( r ) => [ r.name, r.people ] ) ) } : {} ), ...( kinds.length > 1 ? { note: `These are different kinds of look (${ kinds.join( ' / ' ) }). Keep them together only when that is what the user wants or one of them is only for people.` } : {} ),
					...( vp.looksReal && ! vp.gameApi?.look?.real?.() ? { light_and_weather: REAL_LIGHT } : {} ),
					next: `Search with one or two words, or see a whole group with sizes: asset_looks({ show: "${ got[ 0 ].name }/${ Object.keys( got[ 0 ].groups )[ 0 ] }" }).` } ) };

			}

			if ( a.show ) {

				const parts = String( a.show ).split( /[\\/]/ ).filter( Boolean ).slice( - 2 );
				const r = await post( '/api/assets/looks', { show: parts.join( '/' ), people: ! vp.testing } );
				if ( r.error ) throw new Error( r.error );
				const image = await stack( r.pictures ); delete r.pictures;
				if ( r.models?.length && r.look && r.group ) { r.sizes = 'width x height x depth in metres'; r.next = `Place one: add_asset({ id: "${ r.look }/${ String( r.models[ 0 ] ).split( ' (' )[ 0 ] }" }).`; if ( ! vp.looks?.includes( r.look ) ) r.note = `${ r.look } is not chosen for this build yet: asset_looks({ use: [ ... ] }).`; }
				return { image, caption: CAPTION, text: JSON.stringify( r ) };

			}

			const all = await allLooks( vp ); vp.looksShown = true;
			return { image: all.image, caption: CAPTION, text: JSON.stringify( { looks: all.list, ...( vp.looks?.length ? { chosen: vp.looks } : {} ), next: 'Choose with asset_looks({ use: [ "name" ] }).' } ) };

		},
	};

}

/** The tool exists only while there is a library. Returns true when it is there. */
export function syncLooks( on, { tools, agent, vp } ) {

	const i = tools.findIndex( ( t ) => t.name === 'asset_looks' );
	if ( on && i < 0 ) tools.push( looksTool( vp ) );
	if ( ! on && i >= 0 ) { tools.splice( i, 1 ); vp.looks = null; }
	vp.hasLooks = !! on;
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}
