// Page test for real_place (js/place.js) on a small made-up map: no request leaves the page.
//   node harness/run.mjs --eval "(await import('/tests/real-place.page.js')).testRealPlace()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const box = ( x, z, w, d ) => [ [ x, z ], [ x + w, z ], [ x + w, z + d ], [ x, z + d ] ];
// A crossing with a house on each corner, and a kiosk of 9 square metres on the pavement.
export const MAP = { ok: true, lat: 34, lon: - 118, radius: 120, credit: 'Map data: OpenFreeMap © OpenMapTiles, data from OpenStreetMap contributors (ODbL).', near: [ 'Testville' ], names: [ 'First Street', 'Main Street' ],
	named: [ { n: 'Main Street', p: [ [ - 120, 0 ], [ 120, 0 ] ] }, { n: 'First Street', p: [ [ 0, - 120 ], [ 0, 120 ] ] } ], water: [], green: [], sand: [], paths: [], shops: [ { n: "Rosa's Bakery", x: 40, z: 18, k: 'bakery' }, { n: 'Low Records', x: - 40, z: 20, k: 'shop' }, { n: 'Far From Any Wall', x: 100, z: 100, k: 'shop' } ], name: 'testville',
	roads: [ { k: 'primary', p: [ [ - 120, 0 ], [ 0, 0 ] ] }, { k: 'primary', p: [ [ 0, 0 ], [ 120, 0 ] ] }, { k: 'secondary', p: [ [ 0, - 120 ], [ 0, 0 ] ] }, { k: 'secondary', p: [ [ 0, 0 ], [ 0, 120 ] ] } ],
	buildings: [ [ 16, 16, 60, 40, 20 ], [ - 76, 16, 60, 40, 9 ], [ 16, - 56, 60, 40, 60 ], [ - 76, - 56, 60, 40, 12 ], [ 12, 12, 3, 3, 4 ] ].map( ( [ x, z, w, d, h ] ) => ( { h, y: 0, p: [ box( x, z, w, d ) ], open: [ [] ] } ) ) };

export async function testRealPlace() {

	const problems = [], need = ( ok, what ) => { if ( ! ok ) problems.push( what ); }, { tools, vp } = window.panel, by = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) ), run = async ( n, a ) => JSON.parse( ( await by[ n ].run( a ) ).text );
	const body = new THREE.Group(); body.add( new THREE.Mesh( new THREE.BoxGeometry( 0.5, 1.8, 0.3 ), new THREE.MeshStandardMaterial( { color: 0xcccccc } ) ) ); const glb = URL.createObjectURL( new Blob( [ await new GLTFExporter().parseAsync( body, { binary: true } ) ] ) );
	const real = window.fetch, asked = []; window.fetch = async ( u, o ) => { if ( u === '/api/place' ) { asked.push( JSON.parse( o.body ) ); return new Response( JSON.stringify( structuredClone( MAP ) ) ); } if ( u === '/api/assets/resolve' ) return new Response( JSON.stringify( { ok: true, id: JSON.parse( o.body ).id, kind: 'model', ext: '.glb', url: glb, name: 'Man', source: 'models folder', licence: 'your own file' } ) ); if ( u === '/api/assets/credits' ) return new Response( '{"ok":true}' ); return real( u, o ); };
	try {

		const r = await run( 'real_place', { where: 'Testville' } ), place = vp.scene.getObjectByName( 'place' ), inside = ( p, m = 0 ) => MAP.buildings.slice( 0, 4 ).some( ( b ) => { const [ a, , c ] = b.p[ 0 ]; return p[ 0 ] > a[ 0 ] - m && p[ 0 ] < c[ 0 ] + m && p[ 1 ] > a[ 1 ] - m && p[ 1 ] < c[ 1 ] + m; } );
		need( r.ok && asked[ 0 ].where === 'Testville' && place?.userData.place && r.buildings === 4 && r.tallest_m === 60, 'the answer: ' + JSON.stringify( r ).slice( 0, 300 ) );
		// real shops: a sign on the wall that looks at the street, readable from there, and none for a shop that is in no house
		{ const m = place.getObjectByName( 'place_shop_signs' ), P = m?.geometry.attributes.position, N = m?.geometry.attributes.normal, U = m?.geometry.attributes.uv, signs = []; for ( let i = 0; i < ( P?.count || 0 ); i += 6 ) signs.push( { x: ( P.getX( i ) + P.getX( i + 2 ) ) / 2, z: P.getZ( i ), n: N.getZ( i ), left: ( P.getX( i + 2 ) - P.getX( i ) ) * ( U.getX( i + 2 ) - U.getX( i ) ), y: P.getY( i + 1 ) } );
			const a = signs.find( ( s ) => s.x > 0 ), b = signs.find( ( s ) => s.x < 0 ); need( signs.length === 2 && Math.abs( a.x - 40 ) < 3 && a.z < 16 && a.z > 15.8 && a.n < - 0.9 && a.y < 4.2 && Math.abs( b.x + 40 ) < 3, 'the shop signs: ' + JSON.stringify( signs ) ); need( signs.every( ( s ) => s.left < 0 ), 'the shop signs are in mirror writing' );
			need( JSON.stringify( r.shops_near_player?.map( ( s ) => s[ 0 ] ).sort() ) === JSON.stringify( [ 'Low Records', "Rosa's Bakery" ] ) && m.material.userData.night > 0, 'the answer about shops: ' + JSON.stringify( r.shops_near_player ) ); }
		const size = new THREE.Box3().setFromObject( place ); need( size.max.y > 59 && size.max.y < 75, 'the tower is ' + size.max.y + ' m high' );
		for ( const [ x, z, t ] of r.parking_places ) for ( const p of [ ...r.tree_places, ...r.lamp_places, ...r.bench_places, ...r.bin_places ] ) { const a = t * Math.PI / 180, dx = p[ 0 ] - x, dz = p[ 1 ] - z; need( Math.abs( dx * Math.sin( a ) + dz * Math.cos( a ) ) > 2.9 || Math.abs( dx * Math.cos( a ) - dz * Math.sin( a ) ) > 1.5, `a place at ${ p } is in the parked car at ${ [ x, z ] }` ); }
		need( r.parking_places.length > 3 && r.lamp_places.length > 2 && r.tree_places.length > 2 && r.walks.length > 1, 'too few places: ' + [ r.parking_places, r.lamp_places, r.tree_places, r.walks ].map( ( l ) => l.length ) );
		for ( const [ n, l ] of Object.entries( { start: [ r.player_start.position ], chat: r.chat_here, walks: r.walks.flat(), parking: r.parking_places, trees: r.tree_places, lamps: r.lamp_places, benches: r.bench_places, bins: r.bin_places } ) ) need( ! l.some( ( p ) => inside( p ) ), n + ' has a place inside a house: ' + JSON.stringify( l ) );
		need( ! [ r.player_start.position, ...r.walks.flat(), ...r.tree_places, ...r.lamp_places ].some( ( p ) => Math.abs( p[ 0 ] ) < 3 || Math.abs( p[ 1 ] ) < 3 ), 'somebody stands in the middle of the road' );
		need( r.bench_places.length > 1 && r.bin_places.length > 1 && [ ...r.bench_places, ...r.bin_places ].every( ( p ) => Math.abs( p[ 1 ] ) > 8 && Math.abs( p[ 0 ] ) > 7 ), 'a bench or a bin in the road: ' + JSON.stringify( [ r.bench_places, r.bin_places ] ) );
		// a player without a turn looks down the street, not at a wall
		const [ x, z ] = r.player_start.position, a = await run( 'add_asset', { id: 'models:Man.glb', name: 'player', position: [ x + 1, z ] } ), man = vp.scene.getObjectByName( 'player' ), way = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( man.quaternion ), ray = new THREE.Raycaster( new THREE.Vector3( x, 1.5, z ), way, 0.5, 25 );
		need( /down the street/.test( a.faces || '' ) && Math.hypot( man.position.x - x, man.position.z - z ) < 0.01 && ! ray.intersectObject( place, true ).length, 'the player looks at a wall: ' + JSON.stringify( a ).slice( 0, 200 ) );
		await run( 'add_asset', { id: 'models:Man.glb', name: 'Bob', position: [ x + 1, z ] } ); need( Math.abs( vp.scene.getObjectByName( 'Bob' ).position.x - x - 1 ) < 0.01, 'other people are moved too' );
		// a figure without its paint is refused; a capsule as the player is called unfinished
		const none = await run( 'add_asset', { id: 'sketchfab-live:white', name: 'dancer', position: [ x, z + 3 ] } ).then( () => '', ( e ) => e.message ); need( /no colours of its own/.test( none ) && ! vp.scene.getObjectByName( 'dancer' ), 'a white figure is taken: ' + none );
		need( ( await run( 'add_asset', { id: 'sketchfab-live:white', name: 'Statue', position: [ x, z + 3 ] } ) ).ok, 'a statue is refused' );
		// a car whose whole paint is marked as glass is made solid; a car with glass windows, and a real glass, stay as they are
		{ const { allGlass } = await import( '/js/assets.js' ), part = ( o ) => new THREE.Mesh( new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial( { map: new THREE.Texture(), ...o } ) ), of = ( ...l ) => new THREE.Group().add( ...l ), G = { transmission: 1, transparent: true, depthWrite: false };
			const bad = of( part( G ), part( G ) ), good = of( part( {} ), part( G ) ); need( allGlass( bad, 'Police car' ) && bad.children.every( ( m ) => ! m.material.transmission && ! m.material.transparent && m.material.depthWrite ), 'a car stays see-through' ); need( ! allGlass( good, 'Car' ) && good.children[ 1 ].material.transmission === 1 && ! allGlass( of( part( G ) ), 'Wine glass' ), 'real glass is made solid' ); }
		await run( 'modify_object', { name: 'player', remove: true } ); await run( 'add_object', { type: 'capsule', name: 'player', size: [ 0.35, 1.8 ], position: [ x, 0.9, z ] } ); const had = vp.game.mode; vp.game.mode = 'third-person';
		const t = await run( 'game', { action: 'playtest', steps: [ { wait: 0.2 } ] } ); vp.play( false ); vp.game.mode = had; need( /plain capsule/.test( t.player_is_a_placeholder || '' ) && /silent/.test( t.silent_street || '' ), 'a capsule or a silent street is not noticed: ' + JSON.stringify( t ).slice( 0, 300 ) );
		// the last look before "done": the same faults, and gone when they are put right
		vp.soundsUsedUp = true; need( vp.stillOpen().length === 3 && ! vp.silentStreet().silent_street, 'a street sound is asked for although the sound site gives none today' ); vp.soundsUsedUp = false;
		const open = vp.stillOpen(); need( open.length === 4 && /capsule/.test( open[ 0 ] ) && /silent/.test( open[ 1 ] ) && /main menu/.test( open[ 2 ] ) && /no car moves/.test( open[ 3 ] ), 'still open: ' + JSON.stringify( open ) );
		const { agent } = window.panel, api = agent.api; let round = 0; agent.api = async () => { round ++; return { choices: [ { message: round <= 2 ? { content: '', tool_calls: [ { id: 'c' + round, type: 'function', function: { name: 'get_scene', arguments: '{}' } } ] } : { content: 'Done.' } } ], usage: {} }; };
		try { agent.messages = []; await agent.run( 'What is here?' ); } finally { agent.api = api; } need( agent.messages.filter( ( m ) => /Check by the panel/.test( m.content || '' ) ).length === 1 && round === 4, `the last look comes ${ agent.messages.filter( ( m ) => /Check by the panel/.test( m.content || '' ) ).length } times in ${ round } rounds` );
		// the screen says where the player is: during play only, and not on the title or pause screen
		{ const wait = ( f, n = 40 ) => new Promise( async ( ok ) => { for ( let i = 0; i < n && ! f(); i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) ); ok( f() ); } ), here = () => document.getElementById( 'gplace' )?.innerText.replace( /\s+/g, ' ' ) || '', { whereIs } = await import( '/js/starter.js' ), W = [ [ 'Main St', - 120, 0, 120, 0 ], [ 'First St', 0, - 120, 0, 120 ] ];
			need( whereIs( W, 5, 9 ) === 'First St & Main St' && whereIs( W, 9, 5 ) === 'First St & Main St' && whereIs( W, 80, 9 ) === 'Main St' && whereIs( W, 80, 80 ) === '', 'the name of the corner: ' + [ whereIs( W, 5, 9 ), whereIs( W, 9, 5 ), whereIs( W, 80, 9 ), whereIs( W, 80, 80 ) ] );
			await by.run_js.run( { code: 'game.shell( { title: "Walk", start() {} } );', name: 'walk' } ); const at = ( x, z ) => { vp.camera.position.set( x, 2, z ); vp.camera.updateMatrixWorld(); }; at( 4, 12 ); vp.play( true ); await new Promise( ( r ) => setTimeout( r, 900 ) ); need( ! here(), 'the street stands on the title screen' );
			document.querySelector( '#gshell button.main' )?.click(); at( 4, 12 ); need( await wait( () => here() === 'First St & Main St Testville' ), 'at the corner: ' + here() ); at( 80, 12 ); need( await wait( () => here() === 'Main St Testville' ), 'down the street: ' + here() );
			vp.gameApi.location( false ); need( await wait( () => ! here() ), 'it can not be switched off' ); vp.gameApi.location(); need( await wait( () => here() ), 'it does not come back' ); vp.play( false ); need( await wait( () => ! here() ), 'the street stays after stop' ); need( ! vp.stillOpen().some( ( t ) => /main menu/.test( t ) ), 'the menu is there and still asked for' ); await by.run_js.run( { code: '// nothing', name: 'walk' } ); }
		// a second place replaces the first; the credit is in the exported game
		await run( 'real_place', { where: 'Testville' } ); need( vp.scene.children.filter( ( o ) => o.userData.place ).length === 1, 'two places at once' );
		const { creditsOf } = await import( '/js/export.js' ); need( creditsOf( vp ).lines.some( ( l ) => /OpenStreetMap/.test( l ) && /OpenMapTiles/.test( l ) ), 'the map is not in the credits' ); { const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( vp, { title: 'Map' } ), f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:300px;height:200px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.body.append( f ); let b = null; for ( let i = 0; i < 150 && ! b; i ++ ) { await new Promise( ( r ) => setTimeout( r, 100 ) ); b = f.contentDocument?.getElementById( 'creditsBtn' ); } need( /Map © OpenStreetMap/.test( b?.textContent ), 'the exported game does not name the map without a click: ' + b?.textContent ); let t = ''; for ( let i = 0; i < 60 && ! t; i ++ ) { await new Promise( ( r ) => setTimeout( r, 100 ) ); t = f.contentDocument?.getElementById( 'gplace' )?.innerText || ''; } need( /Testville/.test( t ), 'the exported game does not say where the player is' ); need( /place_shop_signs/.test( html ), 'the shop signs are not in the exported game' ); f.remove(); }

	} catch ( e ) { problems.push( String( e.stack || e ) ); } finally { window.fetch = real; }
	return { ok: ! problems.length, problems };

}

/** The main menu of a real place, in an exported game as big as a phone held sideways, played with only a controller. */
export async function testPlaceMenu() {

	const problems = [], need = ( ok, what ) => { if ( ! ok ) problems.push( what ); }, { tools, vp } = window.panel, by = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	const real = window.fetch; window.fetch = async ( u, o ) => ( u === '/api/place' ? new Response( JSON.stringify( structuredClone( MAP ) ) ) : real( u, o ) ); let f = null;
	try {

		await by.real_place.run( { where: 'Testville' } ); await by.add_object.run( { type: 'capsule', name: 'player', size: [ 0.35, 1.8 ], position: [ 10, 0.9, 12 ] } );
		await by.run_js.run( { script: 'move', code: "const hero = byName( 'player' ); onFrame( ( t, dt ) => { hero.position.addScaledVector( game.moveVector( camera, game.actions() ), 4 * dt ); } );" } );
		need( /game\.shell/.test( vp.game.scripts.get( 'menu' ) || '' ) && vp.gameApi.shell.made, 'a place with a player gets no menu by itself' );
		await by.run_js.run( { script: 'rules', code: "game.shell( { title: 'Own menu' } );" } ); need( ! vp.game.scripts.has( 'menu' ), 'two menus: the one of the panel stays beside the one of the game' ); vp.game.scripts.delete( 'rules' );
		const said = ( await by.run_js.run( { script: 'menu', code: "game.shell( { title: 'Testville Walk', tagline: 'One short line.' } );" } ) ).text; need( ! /"ok":false/.test( said ), 'the menu needs more than a name: ' + said );
		vp.play( true ); await document.fonts.load( '40px Pacifico' ); need( document.querySelector( '#gshell h1' )?.textContent === 'Testville Walk' && [ ...document.fonts ].some( ( x ) => /Pacifico/.test( x.family ) && x.status === 'loaded' ), 'the panel shows no menu in Pacifico' ); vp.play( false );
		const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( vp, { title: 'Testville Walk' } ); need( /SIL Open Font License/.test( html ), 'the licence of the font is not in the export' );
		f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;left:0;top:0;width:740px;height:340px;z-index:9999;border:0'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
		for ( let i = 0; i < 150 && ! f.contentDocument?.querySelector( '#gshell' ); i ++ ) await new Promise( ( r ) => setTimeout( r, 100 ) );
		const w = f.contentWindow, d = w.document, h1 = () => d.querySelector( '#gshell h1' )?.textContent ?? null; await d.fonts.load( '40px Pacifico' );
		need( [ ...d.fonts ].some( ( x ) => /Pacifico/.test( x.family ) && x.status === 'loaded' ) && [ 'h1', 'button' ].every( ( q ) => /^"?Pacifico/.test( w.getComputedStyle( d.querySelector( '#gshell ' + q ) ).fontFamily ) ), 'the exported menu is not in Pacifico' );
		const pad = { axes: [ 0, 0, 0, 0 ], b: [] }; w.navigator.getGamepads = () => [ { id: 'test pad', index: 0, connected: true, mapping: 'standard', axes: pad.axes, buttons: Array.from( { length: 17 }, ( _, i ) => ( { pressed: pad.b.includes( i ), value: pad.b.includes( i ) ? 1 : 0 } ) ) } ];
		const frames = ( n ) => new Promise( ( r ) => { const g = () => n -- > 0 ? w.requestAnimationFrame( g ) : r(); g(); } ), press = async ( i ) => { pad.b = [ i ]; await frames( 5 ); pad.b = []; await frames( 8 ); };
		{ const a = d.querySelector( '#gshell .hint' ).getBoundingClientRect(), b = d.querySelector( '#creditsBtn' )?.getBoundingClientRect(); need( ! b || a.left >= b.right || a.top >= b.bottom || a.bottom <= b.top, 'the hint lies on the credits' ); }
		const fits = ( where ) => { const box = d.querySelector( '#gshell' ); need( box.scrollHeight <= box.clientHeight + 1, `${ where } does not fit a phone: ${ box.scrollHeight } of ${ box.clientHeight }` ); for ( const b of box.querySelectorAll( 'h1, p, button' ) ) { const r = b.getBoundingClientRect(); need( r.width && r.left >= 0 && r.top >= 0 && r.right <= 741 && r.bottom <= 341, `${ where }: "${ b.textContent }" is off the screen` ); } const bs = [ ...box.querySelectorAll( 'button, .hint' ) ].map( ( b ) => b.getBoundingClientRect() ); need( ! bs.some( ( a, i ) => bs.some( ( b, j ) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 ) ), where + ': two things overlap' ); };
		await frames( 6 ); need( h1() === 'Testville Walk', 'no main menu first: ' + h1() ); fits( 'the main menu' );
		await press( 13 ); await press( 15 ); await press( 0 ); need( h1() === 'How to play', 'the d-pad and A do not open How to play: ' + h1() ); fits( 'How to play' ); await press( 1 ); need( h1() === 'Testville Walk', 'B does not go back: ' + h1() );
		const hero = w.__game.scene.getObjectByName( 'player' ), at = hero.position.clone(); await press( 9 ); need( h1() === null && w.__game.api.running, 'Menu does not start the game: ' + h1() );
		pad.axes = [ 0, - 1, 0, 0 ]; await frames( 30 ); pad.axes = [ 0, 0, 0, 0 ]; await frames( 3 ); need( hero.position.distanceTo( at ) > 0.3, 'the left stick does not walk' );
		await press( 9 ); need( h1() === 'Paused', 'Menu does not pause: ' + h1() ); fits( 'the pause menu' );
		const chosen = () => d.querySelector( '#gshell .pad-sel' )?.textContent; for ( let i = 0; i < 8 && chosen() !== 'Restart'; i ++ ) { pad.b = [ i % 6 < 3 ? 15 : 14 ]; await frames( 1 ); pad.b = []; await frames( 4 ); } need( chosen() === 'Restart', 'the d-pad does not reach Restart: ' + chosen() ); // one frame each: on a slow computer a longer press moves on by itself
		await press( 0 ); need( h1() === null && hero.position.distanceTo( at ) < 0.05, `Restart does not put the player back: ${ h1() } ${ hero.position.distanceTo( at ) }` );

	} catch ( e ) { problems.push( String( e.stack || e ) ); } finally { window.fetch = real; f?.remove(); }
	return { ok: ! problems.length, problems };

}
