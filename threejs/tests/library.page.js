// Page test for the Assets tab (js/library.js) and what the free libraries need from the page: real sizes, the
// "real models first" hint, credits inside the exported game, and mocap walks on the Rocketbox people.
// No network: the server's answers are stood in for and the models are made here.
//   node harness/run.mjs --eval "(await import('/tests/library.page.js')).testLibraryTab()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const glbUrl = ( root, animations = [] ) => new Promise( ( ok, no ) => new GLTFExporter().parse( root, ( b ) => ok( URL.createObjectURL( new Blob( [ b ] ) ) ), no, { binary: true, animations } ) );
const block = ( w, h, d ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ).translate( 0, h / 2, 0 ), new THREE.MeshStandardMaterial( { color: 0x887766 } ) ); m.name = 'block'; return m; };
const json = ( v, status = 200 ) => new Response( JSON.stringify( v ), { status, headers: { 'Content-Type': 'application/json' } } );
const item = ( id, name, more = {} ) => ( { id, name, source: 'Sketchfab mix', lib: 'sketchfab', group: 'Buildings', author: 'Some <b>Maker</b>', page: 'https://sketchfab.com/3d-models/x', licence: 'CC BY 4.0', use: 'Credit, and check', use_about: 'Free with credit.', look: 'mixed', size_m: [ 8, 10, 9 ], unit: false, mb: 0.4, triangles: 20000, moves: false, person: false, sex: '', saved: false, thumb: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', ...more } );
const HOUSE = item( 'sketchfab:house-1', 'Old house' ), CRATE = item( 'sketchfab:thing-1', 'Strange thing', { size_m: null, unit: true, group: 'Other' } ), SOFA = item( 'home:SOFA1', 'sofa: Blue Sofa', { lib: 'home', source: 'Home and furniture', use: 'Credit needed', size_m: [ 2, 0.8, 0.9 ] } );
const CREDIT = '"Old house" by Some Maker (https://sketchfab.com/3d-models/x), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: resized.';

/** Stand in for the panel's server while fn runs. */
async function served( { files = {}, search = null, browse = null }, fn ) {

	const real = window.fetch, asked = [], pop = window.panel.vp.effects.popIn; window.panel.vp.effects.popIn = false;
	window.fetch = async ( url, o ) => {

		const u = String( url ), body = o?.body ? ( () => { try { return JSON.parse( o.body ); } catch { return {}; } } )() : {};
		if ( u.startsWith( '/api/assets/' ) ) asked.push( [ u.slice( 12 ), body ] );
		if ( u === '/api/assets/resolve' ) return json( files[ body.id ] ? { ok: true, id: body.id, kind: 'model', ext: '.glb', family: 'none', has_body: true, source: 'Sketchfab mix', licence: 'CC BY 4.0', ...files[ body.id ] } : { ok: false, error: 'No asset with that id' } );
		if ( u === '/api/assets/browse' ) return json( browse( body ) );
		if ( u === '/api/assets/save' ) return json( { ok: true, folder: 'saved/sketchfab', file: 'old-house.glb', mb: 1.2, url: '/models/saved/sketchfab/old-house.glb' } );
		if ( u === '/api/assets/search' ) return json( search );
		if ( u === '/api/assets/credits' ) return json( { ok: true } );
		return real( url, o );

	};
	try { return await fn( asked ); } finally { window.fetch = real; window.panel.vp.effects.popIn = pop; }

}
const tool = async ( n, a ) => JSON.parse( ( await window.panel.tools.find( ( t ) => t.name === n ).run( a ) ).text );

export async function testLibraryTab() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp, agent } = window.panel, $ = ( s ) => document.querySelector( s );
	const until = async ( f ) => { for ( let i = 0; i < 80 && ! f(); i ++ ) await wait( 50 ); return !! f(); };
	const url = await glbUrl( block( 0.8, 1, 0.9 ) );
	const sources = [ { id: 'polyhaven', title: 'Poly Haven', about: 'Props' }, { id: 'home', title: 'Home and furniture', about: 'Sofas', count: 7953 }, { id: 'sketchfab', title: 'Sketchfab mix', about: 'Mixed', count: 5000 } ];
	const browse = ( b ) => { if ( b.query === 'broken' ) return { error: 'Online sources are switched off on this computer.', sources: [], items: [], total: 0, groups: [], saved: 0 }; const all = b.source === 'saved' ? [] : [ HOUSE, CRATE, SOFA ].filter( ( x ) => ( b.source === 'all' || x.lib === b.source ) && ( ! b.query || x.name.toLowerCase().includes( b.query ) ) ); return { source: b.source, items: b.offset ? [] : all, total: b.query || b.source !== 'all' ? all.length : 9, groups: b.source === 'all' ? [] : [ { name: 'Buildings', count: 1 }, { name: 'Other', count: 1 } ], sources, saved: 0 }; };
	await served( { files: { [ HOUSE.id ]: { url, name: 'Old house', credit: CREDIT, height: 10, group: 'Buildings' }, [ CRATE.id ]: { url, name: 'Strange thing', unit: true, group: 'Other', credit: CREDIT } }, browse }, async ( asked ) => {

		// 1. the tab opens, shows cards with a label for each licence, and the left column does not scroll sideways
		$( '#assetsTab' ).click(); need( await until( () => document.querySelectorAll( '.lib-card' ).length === 3 ), 'no cards' );
		need( [ ...document.querySelectorAll( '.lib-card .lib-use' ) ].map( ( e ) => e.textContent ).join() === 'Credit, and check,Credit, and check,Credit needed', 'licence labels' );
		const rail = $( '.lib .tp-rail' ); need( rail.scrollWidth <= rail.clientWidth, `the left column scrolls sideways: ${ rail.scrollWidth } > ${ rail.clientWidth }` );
		need( [ ...document.querySelectorAll( '.lib .pi' ) ].every( ( i ) => ! /^(none|normal|"")$/.test( getComputedStyle( i, '::before' ).content ) ), 'an icon is missing from the icon font: ' + [ ...document.querySelectorAll( '.lib .pi, #assetsTab .pi' ) ].filter( ( i ) => /^(none|normal|"")$/.test( getComputedStyle( i, '::before' ).content ) ).map( ( i ) => i.className ).join() );
		need( ! $( '.lib-more' ).hidden, 'there are more, but no button for them' );

		// 2. search, a library, nothing found, online switched off
		const q = $( '#libSearch' ), type = ( t ) => { q.value = t; q.dispatchEvent( new Event( 'input' ) ); };
		type( 'sofa' ); need( await until( () => document.querySelectorAll( '.lib-card' ).length === 1 ), 'the search' );
		type( 'zebra' ); need( await until( () => /Nothing found for "zebra"/.test( $( '.lib-note' ).textContent ) ), 'nothing found is not said' );
		type( 'broken' ); need( await until( () => /switched off/.test( $( '.lib-note' ).textContent ) ), 'online off is not said' );
		type( '' ); await until( () => document.querySelectorAll( '.lib-card' ).length === 3 );
		$( '.lib [data-source=sketchfab]' ).click(); need( await until( () => document.querySelectorAll( '.lib-card' ).length === 2 ) && ! $( '.lib .tp-sel' ).hidden, 'one library with its kinds' );

		// 3. details: the maker's name is text, never markup; add puts it in the scene at its real size, with an undo and a word to the model
		$( `.lib-card[data-id="${ HOUSE.id }"]` ).click(); need( ! $( '.lib-detail b b' ) && /Some <b>Maker<\/b>/.test( $( '.lib-detail' ).textContent ), 'the maker is written as markup' );
		need( $( '.lib-detail a' ).rel.includes( 'noopener' ) && ! $( '#libHeight' ), 'link or height field' );
		$( '#libAdd' ).click(); need( await until( () => /Added/.test( $( '.lib-out' ).textContent ) ), 'not added: ' + $( '.lib-out' ).textContent );
		const o = vp.scene.getObjectByName( 'Old house' ); need( o, 'no house in the scene' );
		if ( o ) { const s = new THREE.Box3().setFromObject( o ).getSize( new THREE.Vector3() ); need( Math.abs( s.y - 10 ) < 0.05, `the house is ${ s.y } m tall, not 10` ); }
		need( ( agent.pendingNotes || [] ).some( ( n ) => /Old house/.test( n ) ), 'the model is not told' );
		$( '#libAdd' ).click(); await until( () => /Added/.test( $( '.lib-out' ).textContent ) ); const two = vp.contentRoots().slice( - 2 ).map( ( r ) => new THREE.Box3().setFromObject( r ) ); need( two.length === 2 && ! two[ 0 ].intersectsBox( two[ 1 ] ), 'the second one stands inside the first' );

		// 4. a thing of unknown size asks for its height
		$( `.lib-card[data-id="${ CRATE.id }"]` ).click(); need( $( '#libHeight' ), 'no height field' ); $( '#libHeight' ).value = '3'; $( '#libAdd' ).click(); await until( () => vp.scene.getObjectByName( 'Strange thing' ) );
		const c = vp.scene.getObjectByName( 'Strange thing' ); need( c && Math.abs( new THREE.Box3().setFromObject( c ).getSize( new THREE.Vector3() ).y - 3 ) < 0.05, 'the height typed in is not used' );

		// 5. save, ask, busy
		$( '#libSave' ).click(); need( await until( () => /Saved \(1\.2 MB\)/.test( $( '.lib-out' ).textContent ) ) && $( '#libSave' ).disabled && $( `.lib-card[data-id="${ CRATE.id }"] .lib-saved` ), 'saving' );
		const chips = () => [ ...document.querySelectorAll( '.attach-chip .attach-name' ) ].map( ( e ) => e.textContent );
		$( '#libAsk' ).click(); need( await until( () => $( '#input' ).value.includes( CRATE.id ) && chips().length === 1 ), 'the request does not name the model, or its picture is missing: ' + $( '#input' ).value + chips() + ' ' + document.querySelector( '.attach-note' )?.textContent );
		$( `.lib-card[data-id="${ SOFA.id }"]` ) || ( $( '.lib [data-source=all]' ).click(), await until( () => $( `.lib-card[data-id="${ SOFA.id }"]` ) ) ); $( `.lib-card[data-id="${ SOFA.id }"]` ).click(); $( '#libAsk' ).click();
		need( await until( () => $( '#input' ).value.includes( SOFA.id ) && chips().length === 2 ) && $( '#input' ).value.includes( CRATE.id ) && ! agent.busy, 'a second one does not join the first: ' + $( '#input' ).value ); need( /no search needed/.test( $( '#input' ).value ), 'the model is not told that the id is enough' ); window.panel.attachments.take(); $( '#input' ).value = '';
		const was = agent.busy; agent.busy = true; $( '#libAdd' ).click(); need( /building right now/.test( $( '.lib-out' ).textContent ), 'adding while the model builds' ); agent.busy = was;
		need( asked.filter( ( a ) => a[ 0 ] === 'save' ).length === 1, 'saved more than once' );

	} );
	vp.clear(); if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

/** The front page with rows from the live sites, a card that only leads to its page, and connecting an account. */
export async function testLiveShops() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, $ = ( s ) => document.querySelector( s ), until = async ( f ) => { for ( let i = 0; i < 80 && ! f(); i ++ ) await wait( 50 ); return !! f(); };
	const LAMP = item( 'sketchfab-live:1', 'Live lamp', { lib: 'sketchfab-live', live: true, source: 'Sketchfab', size_m: null, unit: true } ), HOBBY = item( 'sketchfab-live:2', 'Hobby 6" lamp for games', { lib: 'sketchfab-live', live: true, source: 'Sketchfab', use: 'Not in games you sell', size_m: null, unit: true } ), PACK = item( 'itch:a.city', 'City pack', { lib: 'itch', live: true, link: true, price: '$4.99', source: 'itch.io', use: 'See its page', page: 'https://a.itch.io/city', size_m: null } );
	const sources = [ { id: 'home', title: 'Home and furniture', count: 3 }, { id: 'scans', title: 'Scanned things' }, { id: 'quaternius', title: 'Quaternius' }, { id: 'sketchfab-live', live: true, title: 'Sketchfab' }, { id: 'itch', live: true, title: 'itch.io' } ]; let connected = false; const keys = [];
	const browse = ( b ) => { const base = { source: b.source, sources, saved: 0, connected, total: 0, groups: [] }; if ( b.source === 'sketchfab-live' ) return { ...base, live: true, first: 'Staff picks', groups: [ { name: 'Game-ready' }, { name: 'Newest' } ], items: b.cursor ? [ HOBBY ] : [ LAMP ], next: b.cursor ? '' : 'c2' }; return { ...base, total: 1, items: b.query ? [] : [ SOFA ], strips: [ { source: 'sketchfab-live', title: 'Picked by Sketchfab', items: [ LAMP, HOBBY ] }, { source: 'itch', title: 'Popular free packs on itch.io', items: [ PACK ] } ] }; };
	await served( { browse }, async ( asked ) => {

		const real = window.fetch; window.fetch = async ( u, o ) => { if ( u === '/api/assets/connect' ) { const k = JSON.parse( o.body ).key; keys.push( k ); connected = k === 'good-key'; return json( connected ? { ok: true, connected: true, name: 'Sam' } : { ok: false, error: 'Sketchfab did not accept your key.' } ); } return real( u, o ); };
		try {

			window.panel.library.load(); $( '#assetsTab' ).click(); need( await until( () => document.querySelectorAll( '.lib-strip' ).length === 2 && document.querySelectorAll( '.lib-card' ).length === 4 ), 'the front page: ' + document.querySelectorAll( '.lib-card' ).length );
			need( $( '.lib-more' ).hidden, 'the cards of the rows count as pages' ); const blank = [ ...document.querySelectorAll( '.lib .pi' ) ].filter( ( i ) => /^(none|normal|"")$/.test( getComputedStyle( i, '::before' ).content ) ).map( ( i ) => i.className ).join(); need( ! blank, 'icons the font does not have: ' + blank ); need( [ ...document.querySelectorAll( '.lib-away' ) ].length >= 5 && [ ...document.querySelectorAll( '.lib-away' ) ].every( ( a ) => a.rel.includes( 'noopener' ) && a.href.startsWith( 'https://' ) ), 'more places' );
			// a search that only the live sites answer is not "nothing found"
			$( '#libSearch' ).value = 'lamp'; $( '#libSearch' ).dispatchEvent( new Event( 'input' ) ); await until( () => document.querySelectorAll( '.lib-card' ).length === 3 ); need( ! /Nothing found/.test( $( '.lib-note' ).textContent ), 'nothing found is said above what was found' );
			// a pack leads to its page and nothing else
			$( `.lib-card[data-id="${ PACK.id }"]` ).click(); need( $( '.lib-acts a' )?.href === PACK.page && ! $( '#libAdd' ) && ! $( '#libAsk' ) && ! $( '#libSave' ) && /\$4\.99/.test( $( '.lib-detail' ).textContent ), 'a pack can be added or shared' );
			// Sketchfab: the kinds, the next page, the account
			$( '#libSearch' ).value = ''; $( '.lib [data-source=sketchfab-live]' ).click(); await until( () => /Game-ready/.test( $( '.lib .tp-sel' ).textContent ) ); need( /^Staff picks/.test( $( '.lib .tp-sel' ).textContent ) && ! /undefined/.test( $( '.lib .tp-sel' ).textContent ), 'the kinds: ' + $( '.lib .tp-sel' ).textContent );
			$( '.lib-more' ).click(); need( await until( () => document.querySelectorAll( '.lib-card' ).length === 2 ) && $( '.lib-more' ).hidden && asked.some( ( a ) => a[ 1 ].cursor === 'c2' ), 'the next page' );
			$( `.lib-card[data-id="${ LAMP.id }"]` ).click(); need( $( '#libKey' )?.type === 'password' && ! $( '#libAdd' ) && ! $( '#libAsk' ), 'no way to connect' );
			$( '#libKey' ).value = 'bad-key'; $( '#libConnect' ).click(); need( await until( () => /did not accept/.test( $( '.lib-connect .lib-out' ).textContent ) ) && ! $( '#libConnect' ).disabled, 'a wrong key' );
			$( '#libKey' ).value = 'good-key'; $( '#libConnect' ).click(); need( await until( () => $( '#libAdd' ) && $( '#libAsk' ) ) && ! $( '#libKey' ), 'connected, and still no Add' );
			$( `.lib-card[data-id="${ HOBBY.id }"]` ).click(); $( '#libAsk' ).click(); await until( () => $( '#input' ).value ); need( /not for anything you sell/.test( $( '#input' ).value ), 'the model is not told: ' + $( '#input' ).value );
			// sharing keeps the tab open (more can be shared); sending shows the scene, and so does Build it later on
			const agent = window.panel.agent, was = { run: agent.run, server: agent.server }, sent = []; agent.run = async ( t ) => { sent.push( t ); }; agent.server = { online: true, model: 'test', vision: true };
			try { need( $( '#assetsTab' ).classList.contains( 'on' ), 'sharing closed the tab' ); $( '#input' ).value += ' put it on the table'; $( '#send' ).click(); need( await until( () => sent.length === 1 ) && ! $( '#assetsTab' ).classList.contains( 'on' ) && $( '#assetsPage' ).hidden, 'the scene is not shown after Send' ); } finally { agent.run = was.run; agent.server = was.server; }
			need( keys.join() === 'bad-key,good-key' && ! JSON.stringify( [ window.panel.settings, window.panel.library.state, window.panel.agent.messages, { ...localStorage } ] ).includes( 'good-key' ), 'the key is kept in the page' );

		} finally { window.fetch = real; window.panel.attachments.take(); $( '#input' ).value = ''; }

	} );
	if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

/** A real house longer than its plot must not stand in the road of the layout (seen in 11 of 22 houses of three test streets). */
export async function testHousesOffTheRoad() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp } = window.panel, { offTheRoad } = await import( '/js/layout.js' );
	const zones = [ { name: 'ground', kind: 'grass', x: 0, z: 0, w: 80, d: 120, y: 0 }, { name: 'street', kind: 'road', x: 0, z: 0, w: 7, d: 120, y: 0 }, { name: 'pavement_w', kind: 'plaza', x: - 4.75, z: 0, w: 2.5, d: 120, y: 0 }, { name: 'pavement_e', kind: 'plaza', x: 4.75, z: 0, w: 2.5, d: 120, y: 0 }, { name: 'house_1_plot', kind: 'building', x: - 11, z: 0, w: 9, d: 10, y: 0 } ];
	const box = ( x, z, w, d ) => ( { min: { x: x - w / 2, z: z - d / 2 }, max: { x: x + w / 2, z: z + d / 2 } } );
	need( String( offTheRoad( box( - 10.5, 0, 17.2, 10 ), zones ) ) === '-4.6,0' && String( offTheRoad( box( 10.5, 0, 17.2, 10 ), zones ) ) === '4.6,0', 'a long house is not set back: ' + offTheRoad( box( - 10.5, 0, 17.2, 10 ), zones ) );
	need( offTheRoad( box( - 12, 0, 9, 10 ), zones ) === null && offTheRoad( box( - 10.5, 0, 17.2, 10 ), [] ) === null, 'a house that stands clear is moved' );
	const url = await glbUrl( block( 17.2, 8, 10 ) );
	await served( { files: { 'sketchfab:h': { url, name: 'Farm House' }, 'sketchfab:v': { url, name: 'Long truck' } } }, async () => {

		vp.layout = { zones };
		const h = await tool( 'add_asset', { id: 'sketchfab:h', name: 'house_w1', position: [ - 10.5, 0 ] } ), at = ( n ) => vp.scene.getObjectByName( n ).position;
		need( Math.abs( at( 'house_w1' ).x + 15.1 ) < 0.05 && /house_w1 to \[-15.1, 0\]/.test( h.moved_off_the_road || '' ), 'the house stands in the road: ' + at( 'house_w1' ).x + JSON.stringify( h ) );
		const many = await tool( 'add_asset', { id: 'sketchfab:h', name: 'house_e', places: [ [ 10.5, 20 ], [ 20, 40 ], [ - 10.5, 40 ] ] } );
		need( Math.abs( at( 'house_e' ).x - 15.1 ) < 0.05 && at( 'house_e_2' ).x === 20 && Math.abs( at( 'house_e_3' ).x + 15.1 ) < 0.05, 'several at once: ' + JSON.stringify( many ) );
		const t = await tool( 'add_asset', { id: 'sketchfab:v', name: 'truck', position: [ 1, - 30 ] } ); need( at( 'truck' ).x === 1 && ! t.moved_off_the_road, 'a truck belongs on the road' );

	} );
	vp.layout = null; vp.clear(); if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

export async function testRealSizes() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp } = window.panel, { usualSize } = await import( '/js/assets.js' );
	const sheet = await ( await fetch( '/shared/agent-core/sizes.json' ) ).json(), id = ( n, g ) => usualSize( sheet, n, g )?.id || null;
	for ( const [ n, g, want ] of [ [ 'Street Lamp', 'Other', /lamp/ ], [ 'Pine tree', 'Nature', /tree/ ], [ 'Park Bench', 'Other', /bench/ ], [ 'Subway car', 'Vehicles', null ], [ 'Car wheel', 'Vehicles', null ], [ 'Old Street', 'Buildings', null ] ] ) { const got = id( n, g ); need( want ? want.test( got || '' ) : ! got, `${ n } is sized as ${ got }` ); }
	const url = await glbUrl( block( 0.5, 1, 0.5 ) );
	await served( { files: { 'sketchfab:lamp': { url, name: 'Street Lamp', unit: true, group: 'Other' }, 'sketchfab:odd': { url, name: 'Qwxz', unit: true, group: 'Other' }, 'sketchfab:pick': { url, name: 'Tower thing', height: 12 } },
		search: { kind: 'model', query: 'lamp', more: 0, results: [ { id: 'sketchfab:lamp', name: 'Street Lamp', size_unknown: true, shape: [ 0.5, 1, 0.5 ] }, { id: 'sketchfab:odd', name: 'Qwxz', size_unknown: true, shape: [ 0.5, 1, 0.5 ] } ] } }, async () => {

		const l = await tool( 'add_asset', { id: 'sketchfab:lamp', name: 'L', position: [ 0, 0 ] } ); need( l.size_m.height_y > 2.5 && l.size_m.height_y < 9 && l.sized_as, 'the lamp: ' + JSON.stringify( l ) );
		let e = ''; try { await tool( 'add_asset', { id: 'sketchfab:odd', name: 'O', position: [ 5, 0 ] } ); } catch ( x ) { e = x.message; } need( /height/.test( e ) && ! vp.scene.getObjectByName( 'O' ), 'a thing of unknown size is guessed: ' + e );
		const p = await tool( 'add_asset', { id: 'sketchfab:pick', name: 'P', position: [ 10, 0 ] } ); need( Math.abs( p.size_m.height_y - 12 ) < 0.05, 'the height on our list: ' + p.size_m.height_y );
		const p2 = await tool( 'add_asset', { id: 'sketchfab:pick', name: 'P2', position: [ 20, 0 ], height: 6 } ); need( Math.abs( p2.size_m.height_y - 6 ) < 0.05, 'a height that was asked for: ' + p2.size_m.height_y );
		const s = await tool( 'search_assets', { kind: 'model', query: 'lamp' } ); need( s.results[ 0 ].placed_at && s.results[ 1 ].needs_height && s.results[ 1 ].if_1m_tall?.[ 0 ] === 0.5, 'search does not tell sizes: ' + JSON.stringify( s.results ) );

	} );
	vp.clear(); if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

/** Mature mode: a result that may show a person is blank on the picture sheet, the others stay; a scene with an 18+ model counts as mature. */
export async function testMatureSheet() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp, agent } = window.panel, run = async () => agent.byName.search_assets.run( { kind: 'model', query: 'sofa' } );
	const c = document.createElement( 'canvas' ); c.width = c.height = 40; const g = c.getContext( '2d' ); g.fillStyle = '#ff0000'; g.fillRect( 0, 0, 40, 40 ); const red = c.toDataURL();
	const reds = async ( src ) => { const im = new Image(); im.src = src; await im.decode(); const k = document.createElement( 'canvas' ); k.width = im.naturalWidth; k.height = im.naturalHeight; const q = k.getContext( '2d' ); q.drawImage( im, 0, 0 ); return [ 100, 300 ].map( ( x ) => { const d = q.getImageData( x, 100, 1, 1 ).data; return d[ 0 ] > 200 && d[ 1 ] < 60; } ); };
	const search = () => ( { kind: 'model', query: 'sofa', more: 0, results: [ { id: 'a:1', name: 'Sofa', thumb: red, thing: true }, { id: 'a:2', name: 'Anna', thumb: red } ] } ), url = await glbUrl( block( 1, 1, 1 ) ), THINGS = 'Pictures of the things found (not your scene):';
	const real = window.fetch; let on = false; window.fetch = async ( u, o ) => ( String( u ) === '/humanoit/mature' ? json( { on } ) : String( u ) === '/api/assets/search' ? json( search() ) : real( u, o ) );
	try {

		let r = await run(); need( r.caption !== THINGS && JSON.stringify( await reds( r.image ) ) === '[true,true]', 'mature off: ' + r.caption );
		on = true; r = await run(); need( r.caption === THINGS && JSON.stringify( await reds( r.image ) ) === '[true,false]', 'mature on: ' + r.caption + JSON.stringify( await reds( r.image ) ) ); need( ! /"thing"/.test( r.text ), 'the mark reaches the model' );

	} finally { window.fetch = real; }
	await served( { files: { 'sketchfab-live:x': { url, name: 'Night lamp', height: 1, age_restricted: true }, 'a:plain': { url, name: 'Lamp', height: 1 } } }, async () => {

		await tool( 'add_asset', { id: 'a:plain', name: 'Plain', position: [ 0, 0 ] } ); need( ! agent.runTags().mature, 'an ordinary scene counts as mature' );
		await tool( 'add_asset', { id: 'sketchfab-live:x', name: 'X', position: [ 5, 0 ] } ); need( agent.runTags().mature === true, 'a scene with an 18+ model can be shared' );

		// the model adds it halfway through a build that began clean, and takes it away again: still never shared
		vp.clear(); const api = agent.api, call = ( name, args ) => ( { role: 'assistant', content: '', tool_calls: [ { id: 'c' + Math.random(), type: 'function', function: { name, arguments: JSON.stringify( args ) } } ] } ), add = () => call( 'add_asset', { id: 'sketchfab-live:x', name: 'Y', position: [ 0, 0 ] } ), says = [ add(), add(), /* the first one only brings up the plan question */ call( 'run_js', { code: 'byName( "Y" ).removeFromParent();' } ), { role: 'assistant', content: 'Done.' } ];
		agent.api = async () => ( { choices: [ { message: says.shift() || { role: 'assistant', content: 'Done.' } } ], usage: {} } );
		try { await agent.run( 'Add the night lamp' ); } finally { agent.api = api; }
		const last = agent.log.at( - 1 ); need( last.rounds.some( ( r ) => r.tools.some( ( t ) => t.name === 'add_asset' && ! /failed/.test( t.result ) ) ) && ! vp.scene.getObjectByName( 'Y' ), 'the stand-in build did not run: ' + last.rounds.length + ' ' + JSON.stringify( last ).slice( 0, 300 ) ); need( last.mature === true, 'a build that added an 18+ model on the way can be shared' );

	} );
	vp.clear(); if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

export async function testModelsFirst() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { realModels } = await import( '/js/tools.js' ), vp = ( more ) => ( { libraries: true, request: 'a small realistic town street', ...more } );
	const code = 'const h = game.kit.house( { width: 8 } ); game.kit.lampPost( {} );';
	need( /search_assets/.test( realModels( vp() ).models_first || '' ), 'nothing is said with the layout' );
	const v = vp(), first = realModels( v, code ).models_first || ''; need( /house, street lamp/.test( first ), 'what was made by hand: ' + first );
	realModels( v, code ); realModels( v, code ); need( ! realModels( v, code ).models_first, 'it is said more than three times' );
	const found = [ { q: 'town house', items: [ { id: 'sketchfab:h1', name: 'Old House', size: [ 8, 9, 7 ] } ] }, { q: 'street lamp', items: [ { id: 'sketchfab:l1', name: 'Street Light', size: [ 1, 4, 1 ] } ] } ];
	const again = realModels( vp( { foundModels: found } ), code ).models_first || ''; need( /sketchfab:h1 \(8 x 9 x 7 m\)/.test( again ) && /sketchfab:l1/.test( again ) && ! /Not searched/.test( again ), 'found models are not named: ' + again );
	const scene = { traverse: ( f ) => [ 'sketchfab:h1', 'sketchfab:l1' ].forEach( ( source ) => f( { userData: { source } } ) ) }; need( ! realModels( vp( { foundModels: found, scene } ), code ).models_first, 'said although real ones stand there' );
	need( ! realModels( vp( { foundModels: [ { q: 'house', items: [] }, { q: 'lamp', items: [] } ] } ), code ).models_first, 'said although the search found nothing' );
	// houses the code makes itself count as well; ground, road paint or moving a house do not
	const own = ( c ) => realModels( vp( { foundModels: found } ), c ).models_first || '';
	need( /sketchfab:h1/.test( own( "function house( name, x, z ) { const g = new THREE.Group(); g.name = name; g.add( new THREE.Mesh( new THREE.BoxGeometry( 6, 5, 6 ), wall ) ); }" ) ), 'houses made by hand are not noticed' );
	need( ! own( "const g = new THREE.Mesh( new THREE.PlaneGeometry( 60, 60 ), m ); g.name = 'house_plot'; byName( 'house_L1' ).position.x = 3;" ) && ! own( "const k = new THREE.Mesh( new THREE.BoxGeometry( 60, 0.1, 1 ), m ); k.name = 'kerb_left';" ), 'ground or a moved house counts as a house made by hand' );
	// road paint and the ground are not roads of the wrong width
	const { findScale } = await import( '/js/scale-check.js' ), THREE = window.panel.vp.THREE, sizes = await ( await fetch( '/shared/agent-core/sizes.json' ) ).json(), flat = ( name, w, d ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, 0.05, d ) ); m.name = name; return m; };
	const said = findScale( THREE, { roots: [ flat( 'road_dash_3', 0.15, 2 ), flat( 'street_ground', 60, 120 ), flat( 'road_main', 7, 90 ), flat( 'road_wrong', 60, 90 ) ], sizes } ), list = ( said.findings || said ).map( ( f ) => f.objects[ 0 ] ).join();
	need( list === 'road_wrong', 'road sizes: ' + list );
	for ( const [ why, x ] of Object.entries( { 'a low-poly game': { request: 'a realistic looking low poly town' }, 'no wish for realism': { request: 'a small town' }, 'no internet': { libraries: false }, 'a test prompt': { testing: true }, 'a chosen look': { looks: [ 'town' ] } } ) ) need( ! realModels( vp( x ) ).models_first && ! realModels( vp( x ), code ).models_first, 'said for ' + why );
	if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

export async function testCreditsInExport() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { vp } = window.panel, { buildStandaloneHTML } = await import( '/js/export.js' );
	vp.scene.add( block( 1, 1, 1 ) ); const plain = await buildStandaloneHTML( vp, { title: 'Plain' } ); need( ! /id="credits"/.test( plain ), 'credits without anybody to credit' );
	const url = await glbUrl( block( 1, 1, 1 ) );
	await served( { files: { 'sketchfab:h': { url, name: 'Old house', height: 5, credit: CREDIT.replace( 'Some Maker', 'Some </script><img src=x onerror=window.hacked=1> Maker' ), notice: 'MIT License. Permission is hereby granted' } } }, () => tool( 'add_asset', { id: 'sketchfab:h', name: 'H', position: [ 4, 0 ] } ) );
	const html = await buildStandaloneHTML( vp, { title: 'Credits' } ), f = document.createElement( 'iframe' );
	f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:400px;height:300px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	try {

		for ( let i = 0; i < 200 && ! f.contentWindow?.__game; i ++ ) await wait( 100 ); await wait( 500 );
		const d = f.contentDocument, b = d.getElementById( 'creditsBtn' ), box = d.getElementById( 'creditsBox' ); need( b && box?.style.display === 'none', 'no Credits button in the game' );
		if ( b ) { b.click(); need( box.style.display === 'block' && /Old house/.test( box.textContent ) && /MIT License/.test( box.textContent ) && box.querySelector( 'a[href="https://sketchfab.com/3d-models/x"]' ), 'the list: ' + box.textContent.slice( 0, 200 ) ); need( ! f.contentWindow.hacked && ! box.querySelector( 'img' ), 'a name in a credit runs as code' ); }

	} finally { f.remove(); vp.clear(); }
	if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}

/** A walk recorded on the mocap sets' mannequin, on a body with the Rocketbox (3ds Max Biped) bone names, whose bones point along their own x. */
export async function testRocketboxWalks() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { fitMocap, bipedSkeleton } = await import( '/js/metahuman.js' ), V = ( ...a ) => new THREE.Vector3( ...a );
	// where every joint is (metres), one plan for both bodies; the Biped one is taller, in centimetres, and every bone is turned differently
	const plan = { pelvis: [ null, 0, 0.95, 0 ], spine_01: [ 'pelvis', 0, 1.05, 0 ], spine_02: [ 'spine_01', 0, 1.2, 0 ], spine_03: [ 'spine_02', 0, 1.35, 0 ], neck_01: [ 'spine_03', 0, 1.5, 0 ], head: [ 'neck_01', 0, 1.6, 0 ] };
	for ( const [ s, k ] of [ [ 'l', 1 ], [ 'r', - 1 ] ] ) Object.assign( plan, { [ 'thigh_' + s ]: [ 'pelvis', k * 0.1, 0.9, 0 ], [ 'calf_' + s ]: [ 'thigh_' + s, k * 0.1, 0.5, 0 ], [ 'foot_' + s ]: [ 'calf_' + s, k * 0.1, 0.1, 0 ], [ 'ball_' + s ]: [ 'foot_' + s, k * 0.1, 0.03, 0.13 ], [ 'clavicle_' + s ]: [ 'spine_03', k * 0.05, 1.42, 0 ], [ 'upperarm_' + s ]: [ 'clavicle_' + s, k * 0.18, 1.42, 0 ], [ 'lowerarm_' + s ]: [ 'upperarm_' + s, k * 0.45, 1.42, 0 ], [ 'hand_' + s ]: [ 'lowerarm_' + s, k * 0.7, 1.42, 0 ] } );
	const BIP = { pelvis: 'Pelvis', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', head: 'Head', thigh: 'Thigh', calf: 'Calf', foot: 'Foot', ball: 'Toe0', clavicle: 'Clavicle', upperarm: 'UpperArm', lowerarm: 'Forearm', hand: 'Hand' };
	const bip = ( n ) => { const m = /^(\w+)_([lr])$/.exec( n ); return 'Bip01_' + ( m && BIP[ m[ 1 ] ] ? m[ 2 ].toUpperCase() + '_' + BIP[ m[ 1 ] ] : BIP[ n ] ); };
	const build = ( name, scale, turn ) => { const root = new THREE.Group(), at = {}; for ( const [ n, [ up, x, y, z ] ] of Object.entries( plan ) ) { const b = new THREE.Bone(); b.name = name( n ); const q = turn( n ), pq = up ? at[ up ].q : new THREE.Quaternion(), pp = up ? at[ up ].p : V(), p = V( x, y, z ).multiplyScalar( scale ); b.position.copy( p.clone().sub( pp ).applyQuaternion( pq.clone().invert() ) ); b.quaternion.copy( pq.clone().invert().multiply( q ) ); ( up ? at[ up ].b : root ).add( b ); at[ n ] = { b, p, q }; } root.updateMatrixWorld( true ); return { root, at }; };
	const src = build( ( n ) => n, 1, () => new THREE.Quaternion() ), dst = build( bip, 1.1, ( n ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( n.length * 0.7, n.charCodeAt( 0 ), 1.2 ) ) );
	const X = ( deg ) => new THREE.Quaternion().setFromAxisAngle( V( 1, 0, 0 ), deg * Math.PI / 180 ).toArray(), T = [ 0, 0.5, 1 ], hip = src.at.pelvis.b.position;
	const clip = new THREE.AnimationClip( 'walk', 1, [ new THREE.VectorKeyframeTrack( 'pelvis.position', T, [ hip.x, hip.y, 0, hip.x, hip.y, 0.7, hip.x, hip.y, 1.4 ] ), new THREE.QuaternionKeyframeTrack( 'thigh_l.quaternion', T, [ ...X( - 25 ), ...X( 25 ), ...X( - 25 ) ] ), new THREE.QuaternionKeyframeTrack( 'thigh_r.quaternion', T, [ ...X( 25 ), ...X( - 25 ), ...X( 25 ) ] ) ] );
	const pose = new Map(); dst.root.traverse( ( o ) => { if ( o.isBone ) pose.set( o, { p: o.position.clone(), q: o.quaternion.clone() } ); } );
	dst.at.head.b.rotation.x += 1; // an idle pose at the moment of loading must not leak into the walk
	const out = fitMocap( clip, src.root, bipedSkeleton( dst.root, pose ) ); need( out.tracks.length > 10 && out.tracks.every( ( t ) => /^Bip01_/.test( t.name ) ), 'tracks for other bones: ' + out.tracks.map( ( t ) => t.name ).slice( 0, 4 ).join() );
	const mixer = new THREE.AnimationMixer( dst.root ), smix = new THREE.AnimationMixer( src.root ); mixer.clipAction( out ).play(); smix.clipAction( clip ).play();
	const w = ( s, n ) => s.at[ n ].b.getWorldPosition( V() ), dir = ( s, a, b ) => w( s, b ).sub( w( s, a ) ).normalize();
	for ( const t of [ 0, 0.25, 0.5, 0.75 ] ) { mixer.setTime( t ); smix.setTime( t ); dst.root.updateMatrixWorld( true ); src.root.updateMatrixWorld( true ); for ( const [ a, b ] of [ [ 'thigh_l', 'calf_l' ], [ 'calf_l', 'foot_l' ], [ 'thigh_r', 'calf_r' ], [ 'upperarm_l', 'lowerarm_l' ], [ 'neck_01', 'head' ] ] ) { const deg = dir( src, a, b ).angleTo( dir( dst, a, b ) ) * 180 / Math.PI; need( deg < 3, `${ a } at ${ t } s points ${ deg.toFixed( 0 ) }° away from the recording` ); } }
	mixer.setTime( 0 ); dst.root.updateMatrixWorld( true ); const z0 = w( dst, 'pelvis' ).z; mixer.setTime( 0.5 ); dst.root.updateMatrixWorld( true ); const went = w( dst, 'pelvis' ).z - z0; need( went > 0.7 && went < 0.85, `the hips go ${ went.toFixed( 2 ) } m, not 0.7 times the longer legs` );
	// The same people with Unreal bone names: the names match the recording, the bones are turned another way. Played as it is, the clip lays them on the ground.
	const { vp } = window.panel, man = build( ( n ) => n, 1.1, ( n ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( n.length * 0.7, n.charCodeAt( 0 ), 1.2 ) ) ), real = window.fetch, url = await glbUrl( src.root, [ clip ] );
	man.root.name = 'Man'; vp.scene.add( man.root );
	window.fetch = ( u, o ) => ( String( u ).endsWith( '/api/assets/resolve' ) ? Promise.resolve( new Response( JSON.stringify( { ok: true, id: 'cmu:t', kind: 'motion', has_clip: true, family: 'mannequin', name: 'walk', url, ext: '.glb' } ) ) ) : real( u, o ) );
	try {

		await tool( 'play_animation', { character: 'Man', clip: 'cmu:t' } );
		for ( let i = 0; i < 12; i ++ ) { for ( const m of vp.mixers ) m.update( 0.05 ); man.root.updateMatrixWorld( true ); const down = - dir( man, 'thigh_l', 'calf_l' ).y; if ( down < 0.85 ) { need( false, `a body with Unreal names and other bone directions is twisted: its thigh points down ${ down.toFixed( 2 ) }` ); break; } }

	} finally { window.fetch = real; vp.scene.remove( man.root ); vp.clear(); }
	if ( bad.length ) throw new Error( bad.join( ' | ' ) ); return { ok: true };

}
