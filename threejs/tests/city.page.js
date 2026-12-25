// Traffic (js/traffic.js) and rides (js/rides.js) in a real place on a made-up map, in the panel and in an exported game with only a controller.
//   node harness/run.mjs --eval "(await import('/tests/city.page.js')).testTraffic()"
import { MAP } from './real-place.page.js';
import { tripSaid } from '../js/tools.js';

// The test browser draws few frames a second, and a frame counts as 0.05 s at most: wait for the thing itself, not for the clock.
const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) ), until = async ( ok, ms = 20000 ) => { const end = performance.now() + ms; while ( performance.now() < end ) { if ( ok() ) return true; await wait( 100 ); } return !! ok(); },
	rate = async ( w, ms = 1500 ) => { let n = 0, on = true; const g = () => { if ( on ) { n ++; w.requestAnimationFrame( g ); } }; w.requestAnimationFrame( g ); await wait( ms ); on = false; return n / ms * 1000; };
const WALK = "const hero = byName( 'player' ); onFrame( ( t, dt ) => { const v = game.moveVector( camera, game.actions() ); hero.position.addScaledVector( v, 4 * dt ); camera.position.set( hero.position.x, 4, hero.position.z + 7 ); camera.lookAt( hero.position ); } );";
async function town( at = [ 10, 0.9, 12 ] ) {

	const { tools, vp } = window.panel, by = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) ), run = async ( n, a ) => ( await by[ n ].run( a ) ).text, real = window.fetch; window.fetch = async ( u, o ) => ( u === '/api/place' ? new Response( JSON.stringify( structuredClone( MAP ) ) ) : real( u, o ) );
	await run( 'real_place', { where: 'Testville' } ); await run( 'add_object', { type: 'capsule', name: 'player', size: [ 0.35, 1.8 ], position: at } ); await run( 'run_js', { script: 'move', code: WALK } ); return { vp, run, back: () => { window.fetch = real; } };

}
async function open( vp ) {

	const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( vp, { title: 'Testville' } ), f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;left:0;top:0;width:740px;height:340px;z-index:9999;border:0'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	for ( let i = 0; i < 200 && ! f.contentWindow?.__game?.api?.cars; i ++ ) await wait( 100 ); return f;

}

export async function testTraffic() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = await town(); let f = null;
	try {

		const said = await T.run( 'run_js', { script: 'traffic', code: 'const t = await game.traffic( { cars: 14 } ); print( t.said );' } ), g = T.vp.gameApi.cars; need( /1 crossings|14 vehicles/.test( said ), said ); need( g?.lights === 1, 'no traffic lights at the crossing: ' + g?.lights );
		const G = T.vp.scene.getObjectByName( 'traffic' ), P = T.vp.scene.getObjectByName( 'place' ).userData.traffic; need( G.children.every( ( o ) => o.isInstancedMesh ) && G.children.length < 45, 'too many draw calls' ); need( P.roads.length === 4, 'the roads are not kept with the place' );
		const was = g.cars.map( ( c ) => [ c, c.x, c.z ] ); T.vp.play( true ); const moved = ( l, d ) => l.filter( ( [ c, x, z ] ) => Math.hypot( c.x - x, c.z - z ) > d ).length; need( await until( () => moved( was, 3 ) > 5 ), `the cars do not drive: ${ moved( was, 3 ) } of ${ was.length } moved, ${ ( await rate( window ) ).toFixed( 1 ) } frames a second` );
		// nobody walks through a car
		const hero = T.vp.scene.getObjectByName( 'player' ), c = g.cars[ 0 ]; hero.position.set( c.x, 0.9, c.z ); await wait( 400 ); { const dx = hero.position.x - c.x, dz = hero.position.z - c.z, s = Math.sin( c.a ), k = Math.cos( c.a ); need( Math.abs( dx * s + dz * k ) > c.len / 2 || Math.abs( dx * k - dz * s ) > c.w / 2, 'the player stands in a car' ); }
		T.vp.play( false ); await T.run( 'run_js', { script: 'traffic', code: 'await game.traffic( { cars: 14 } );' } ); need( T.vp.scene.children.filter( ( o ) => o.name === 'traffic' ).length === 1, 'a second traffic on top of the first' );
		let no = ''; try { no = await T.run( 'run_js', { script: 'x', code: 'await game.traffic( { trucks: 3 } );' } ); } catch ( e ) { no = e.message; } need( /there is no "trucks"/.test( no ), 'a wrong word is not said: ' + no ); await T.run( 'run_js', { script: 'x', code: '' } );
		f = await open( T.vp ); const w = f.contentWindow; need( w.__game?.api?.cars, 'no traffic in the exported game' ); if ( w.__game?.api?.cars ) { const l = w.__game.api.cars.cars.map( ( c ) => [ c, c.x, c.z ] ); need( await until( () => moved( l, 2 ) > 4 ), `the cars stand still in the exported game: ${ moved( l, 2 ) } of ${ l.length } moved, ${ ( await rate( w ) ).toFixed( 1 ) } frames a second, state ${ w.__game.api.shell?.state }` ); }

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { f?.remove(); T.back(); T.vp.play( false ); }
	return { ok: ! bad.length, problems: bad };

}

/** A real place is saved as map data: undo, a saved scene and an exported game build the same streets from it. */
/** The hills and the sea around a place, and a landmark, are there, come back from the saved map, and nobody walks into them. */
export async function testHorizon() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, THREE = window.panel.vp.THREE, { buildPlace, compact } = await import( '/js/place.js' ), { heightAt } = await import( '/js/horizon.js' );
	try {

		const rings = 24, turns = 80, h = []; for ( let r = 0; r < rings; r ++ ) for ( let t = 0; t < turns; t ++ ) h.push( t > 30 && t < 50 ? - 9999 : t > 50 && t < 70 ? 300 : 0 ); // the sea in the west, a ridge in the north
		const map = compact( { ...MAP, lat: 34.1016, lon: - 118.3371, hills: { from: 172, to: 12000, rings, turns, base: 100, h }, hills_credit: 'Hills: test' } ), g = buildPlace( THREE, JSON.parse( JSON.stringify( map ) ) ), hill = g.getObjectByName( 'place_hills' ), sea = g.getObjectByName( 'place_sea' );
		need( hill && sea && g.getObjectByName( 'place_sea_near' ), 'no hills or no sea' ); need( Math.round( heightAt( map.hills, 0, - 6000 ) ) === 300, 'no ridge in the north: ' + heightAt( map.hills, 0, - 6000 ) ); need( heightAt( map.hills, 0, - 100 ) === 0, 'the city is not flat' );
		const up = ( m ) => { const p = m.geometry.attributes.position, i = m.geometry.index.array, v = ( k ) => new THREE.Vector3().fromBufferAttribute( p, i[ k ] ); return v( 1 ).sub( v( 0 ) ).cross( v( 2 ).sub( v( 0 ) ) ).y > 0; }; need( up( hill ) && up( sea ), 'the land shows its back' );
		need( g.userData.landmarks.includes( 'Hollywood Sign' ), 'no Hollywood Sign: ' + g.userData.landmarks ); const s = new THREE.Box3(); g.traverse( ( o ) => { if ( /hollywood_sign/.test( o.name ) ) s.expandByObject( o ); } ); need( s.min.y > 150 && s.max.z < - 3000, 'the sign is not on the hill: ' + JSON.stringify( s ) );
		need( g.userData.hills_credit === 'Hills: test', 'no credit for the hills' ); const r = new THREE.Raycaster( new THREE.Vector3( 0, 500, - 6000 ), new THREE.Vector3( 0, - 1, 0 ) ); need( ! r.intersectObject( hill ).length, 'every step would search the hills' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); }
	return { ok: ! bad.length, problems: bad };

}

/** Down to the platform, into the train, out at the next real station and up again, and back. Time is given by hand, so it takes no minute. */
export async function testMetro() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, THREE = window.panel.vp.THREE, { makeMetro, lineOf } = await import( '/js/metro.js' ), scene = new THREE.Scene(), hero = new THREE.Object3D(), game = { ui: document.body }; let M = null;
	try {

		const S = [ { n: 'East', x: 900, z: 0 }, { n: 'West', x: - 800, z: 10 }, { n: 'Middle', x: 20, z: 0 } ]; need( lineOf( S ).map( ( s ) => s.n ).join() === 'East,Middle,West' || lineOf( S ).map( ( s ) => s.n ).join() === 'West,Middle,East', 'the line jumps about: ' + lineOf( S ).map( ( s ) => s.n ) );
		const make = ( stations ) => makeMetro( THREE, { scene, game, hero: () => hero, data: { stations }, free: () => true, onStreet: ( x, z, m ) => Math.abs( z ) < 5 + m } ); need( make( [ S[ 0 ] ] ) === null && ! scene.children.length, 'one station is no Metro' );
		M = make( S ); const at = ( s ) => M.stops.find( ( e ) => e.n === s ), line = M.stops.map( ( s ) => s.n ), go = async ( ok, what, press = false, n = 900 ) => { for ( let i = 0; i < n; i ++ ) { const w = M.frame( 0.05, press && i === 0, 'E' ); if ( ok( w ) ) return w; if ( i % 60 === 59 || press ) await wait( 20 ); } bad.push( what + ', it says: ' + M.frame( 0, false, 'E' ) ); return ''; };
		need( M.frame( 0.05, false, 'E' ) === null, 'the Metro talks on the open street' ); const e = at( line[ 0 ] ); hero.position.set( e.door[ 0 ], 0.1, e.door[ 1 ] ); need( Math.abs( e.at[ 1 ] ) > 6.7, 'the entrance stands on the road' );
		await go( () => M.under && ! M.riding, 'not down on the platform', true ); need( hero.position.y < - 20 && game.jumped, 'the player is not on the platform' ); await wait( 600 ); const hall = scene.getObjectByName( 'metro_hall' ); need( hall.visible, 'no platform' );
		for ( const k of [ 1, 2 ] ) { hero.position.x = hall.position.x; hero.position.z = hall.position.z + 2.9; await go( ( w ) => w === 'E: ride to ' + line[ k ], 'no train to ' + line[ k ] ); await go( () => M.riding, 'not in the train', true ); await wait( 600 ); await go( ( w ) => w === 'E: get off at ' + line[ k ], 'the train does not arrive at ' + line[ k ] ); await go( () => ! M.riding, 'not off the train', true ); await wait( 600 ); need( Math.hypot( hall.position.x - at( line[ k ] ).x, hall.position.z - at( line[ k ] ).z ) < 0.1, 'it is another station' ); }
		hero.position.z = hall.position.z + 2.9; for ( let i = 0; i < 400; i ++ ) if ( /ride/.test( M.frame( 0.05, false, 'E' ) ) ) { bad.push( 'a train goes past the end of the line' ); break; }
		hero.position.x = hall.position.x + 28; hero.position.z = hall.position.z; await go( () => ! M.under, 'not up again', true ); need( Math.abs( hero.position.y - 0.1 ) < 1e-6 && Math.hypot( hero.position.x - at( line[ 2 ] ).door[ 0 ], hero.position.z - at( line[ 2 ] ).door[ 1 ] ) < 0.1, 'not in front of the entrance: ' + hero.position.toArray() ); need( ! hall.visible, 'the platform stays' );
		M.remove(); M = null; need( ! scene.children.length, 'it leaves things behind: ' + scene.children.map( ( o ) => o.name ) );

	} catch ( e ) { bad.push( e.stack.slice( 0, 500 ) ); } finally { M?.remove(); }
	return { ok: ! bad.length, problems: bad };

}

/** What a model needs to hear in time: driving comes with the traffic, a plane needs no code, the open menu is not a broken game, a place chosen by coordinates has a name. */
export async function testReadyMade() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, name = MAP.name; let T = null;
	try {

		MAP.name = null; T = await town(); const { vp, run } = T, place = vp.scene.getObjectByName( 'place' ); need( place.userData.place.name === 'Testville', 'no name: ' + place.userData.place.name );
		const again = await window.panel.tools.find( ( t ) => t.name === 'real_place' ).run( { where: 'Hollywood Boulevard, Los Angeles' } ); need( /game\.rides/.test( again.text ), 'the answer of real_place does not name the rides' ); need( vp.scene.getObjectByName( 'place' ).userData.place.name === 'Hollywood Boulevard', 'the name is not the wished place' );
		const said = await run( 'run_js', { script: 'traffic', code: 'const t = await game.traffic( { cars: 6 } ); print( t.said );' } ), G = vp.gameApi; need( G.riding && /X or E gets in/.test( said ), 'nobody can drive a car of the traffic: ' + said ); await run( 'run_js', { script: 'traffic', code: 'await game.traffic( { cars: 6, rides: false } );' } ); need( ! vp.gameApi.riding, 'rides: false does not turn it off' );
		const { readyRide } = await import( '/js/assets.js' ); for ( const [ q, w ] of [ [ 'small airplane plane', 'plane: true' ], [ 'helicopter', 'helicopter: true' ], [ 'bicycle', 'bikes: 1' ] ] ) need( readyRide( q ).ready_made?.includes( w ), 'no hint for ' + q ); for ( const q of [ 'bike rack', 'planet', 'palm tree', 'toy airplane', 'boathouse' ] ) need( ! readyRide( q ).ready_made, 'a hint for ' + q );
		await run( 'run_js', { script: 'menu', code: 'game.shell( { title: "Test" } );' } ); vp.play( true ); need( vp.gameApi.shell.state === 'title', 'no menu' ); const wait1 = JSON.parse( await run( 'game', { action: 'act', move: { wait: 0.1 } } ) ); need( ! wait1.menu && vp.gameApi.shell.state === 'title', 'waiting closes the menu' ); const r = JSON.parse( await run( 'game', { action: 'act', move: { keys: [ 'w' ], seconds: 0.3 } } ) ); need( /menu was open/.test( r.menu || '' ) && vp.gameApi.running !== undefined && vp.gameApi.shell.state === 'play', 'the moves go into the menu: ' + JSON.stringify( r.menu ) );
		// a script of many lines is not thrown away for two lines; a car with patchy paint gets one colour
		const { losesScript } = await import( '/js/tools.js' ), long = 'onFrame( () => { game.actions(); } );\n' + '{ const a = 1; } '.repeat( 90 ); need( losesScript( 'camera', long, 'camera.near = 0.2;' ) && ! losesScript( 'camera', long, long + 'x();' ) && ! losesScript( 'camera', long, '// removed' ) && ! losesScript( 'camera', 'onFrame( f );', 'camera.near = 1;' ) && ! losesScript( 'look', long, 'game.actions(); onFrame( f );' ), 'the guard for long scripts is wrong' );
		vp.play( false ); await run( 'run_js', { script: 'big', code: long } ); let no = ''; try { await run( 'run_js', { script: 'big', code: 'camera.near = 0.2;' } ); } catch ( e ) { no = e.message; } need( /Nothing was changed/.test( no ) && vp.game.scripts.get( 'big' ) === long, 'the long script is gone' ); try { await run( 'run_js', { code: 'await game.saveScript( "big", "camera.near = 0.2;" );' } ); } catch { /* that is right */ } need( vp.game.scripts.get( 'big' ) === long, 'saveScript throws it away' );
		{ const THREE = vp.THREE, g = new THREE.BoxGeometry( 1.8, 1.4, 4 ), col = new Float32Array( g.attributes.position.count * 3 ).map( ( _, i ) => ( ( i / 3 | 0 ) % 4 ) / 4 ); g.setAttribute( 'color', new THREE.BufferAttribute( col, 3 ) ); const m = new THREE.Mesh( g, new THREE.MeshStandardMaterial( { name: 'car paint', vertexColors: true } ) ); m.name = 'Car_9'; m.position.set( 60, 0.7, 60 ); vp.scene.add( m ); await run( 'run_js', { script: 'traffic', code: 'await game.traffic( { cars: 3 } );' } ); need( m.geometry !== g && m.geometry.attributes.color.array.every( ( v ) => v === 1 ), 'the patchy car stays patchy' ); m.removeFromParent(); }
		// a script that fails is not kept, so it cannot fail the ones after it; its text can still be read
		{ const tryIt = async ( n, a ) => { try { return await run( n, a ); } catch ( e ) { return 'FAILED ' + e.message; } }; const one = await tryIt( 'run_js', { script: 'folk', code: 'await game.people( { count: 25 } );' } ), two = await tryIt( 'run_js', { script: 'late', code: 'print( "fine" );' } ); need( /^FAILED.*not saved/.test( one ) && ! vp.game.scripts.has( 'folk' ), 'the failed script stays: ' + one.slice( 0, 200 ) ); need( /fine/.test( two ) && ! two.startsWith( 'FAILED' ), 'a good script fails after it: ' + two.slice( 0, 200 ) ); need( /count: 25/.test( await run( 'run_js', { code: 'print( game.source( "folk" ) );' } ) ), 'the failed text is gone' );
			await run( 'run_js', { script: 'late', code: 'game.lateRan = ( game.lateRan || 0 ) + 1;' } ); const n = vp.gameApi.lateRan, bad3 = await tryIt( 'run_js', { script: 'late', code: 'nothing.here();' } ); need( /^FAILED.*the version before it is back/.test( bad3 ) && /lateRan/.test( vp.game.scripts.get( 'late' ) ) && vp.gameApi.lateRan > n, 'the version before does not come back: ' + bad3.slice( 0, 200 ) ); }
		// a wrong game.look without await is said, and the look before it stays
		{ await run( 'run_js', { code: 'await game.look( "real", { hour: 15, weather: "overcast" } );' } ); const good = vp.game.scripts.get( 'look' ); let said = ''; try { said = await run( 'run_js', { code: 'game.look( { hour: 16 } ); print( "done" );' } ); } catch ( e ) { said = 'FAILED ' + e.message; }
			need( /^FAILED.*"weather":"overcast","hour":16|^FAILED.*"hour":16,"weather":"overcast"/.test( said ), 'the wrong look is not said: ' + said.slice( 0, 300 ) ); need( vp.game.scripts.get( 'look' ) === good && vp.gameApi.look.real?.(), 'the look before it is gone' ); }
		// the move { ride: "car" } gets into a car with the real key
		{ await run( 'add_object', { type: 'box', name: 'Car_8', size: [ 1.8, 1.4, 4.2 ], position: [ 14, 0.7, 20 ] } ); await run( 'run_js', { script: 'rides', code: 'await game.rides( {} );' } ); const p = JSON.parse( await run( 'game', { action: 'playtest', steps: [ { ride: 'car', keys: [ 'w' ], seconds: 2 } ] } ) ); need( /got in: car/.test( p.moves?.[ 1 ]?.rode || '' ), 'the ride move does not get in: ' + JSON.stringify( p.moves ).slice( 0, 400 ) ); await run( 'game', { action: 'stop' } ); }
		// it says how far the car went and what it hit, not only that it stands still at the end
		{ await run( 'add_object', { type: 'box', name: 'Block', size: [ 8, 1.5, 1 ], position: [ 14, 0.75, 27 ] } ); await run( 'add_object', { type: 'box', name: 'Block_2', size: [ 8, 1.5, 1 ], position: [ 14, 0.75, 13 ] } ); await run( 'run_js', { script: 'rides', code: 'await game.rides( {} );' } ); await run( 'game', { action: 'playtest', steps: [ { ride: 'car', keys: [ 'w' ], seconds: 0.5 } ] } );
			const r = vp.gameApi.riding.now, f0 = vp.game.frameNo, key = ( t ) => document.body.dispatchEvent( new KeyboardEvent( t, { key: 'w', code: 'KeyW', bubbles: true } ) ); key( 'keydown' ); await until( () => r?.trip.hit || vp.game.frameNo > f0 + 200, 40000 ); key( 'keyup' ); const t = tripSaid( r, 1 ); need( /It drove [2-6] m, top speed \d+ km\/h\. On the way it ran into a tree, a post/.test( t ), 'the trip is not told: ' + t + ' ' + r?.obj.name ); await run( 'game', { action: 'stop' } ); }
		// a real place comes from the map, never from a layout by hand
		const { namedPlace, placeRule } = await import( '/js/place.js' ); for ( const [ t, n ] of [ [ 'walk around London near Piccadilly Circus', 'London' ], [ 'a rainy night in Shibuya, Tokyo', 'Shibuya' ], [ 'a harbour village', null ], [ 'a nice bath house', null ], [ 'a fictional city like Paris', null ] ] ) need( namedPlace( t ) === n, `"${ t }" names ${ namedPlace( t ) }` ); need( /real_place first/.test( placeRule( 'a game in Rome' ) ) && ! placeRule( 'a forest' ), 'the rule for real places is wrong' );
		{ const kept = vp.request, away = vp.scene.children.filter( ( o ) => o.userData.place ), zones = [ { name: 'road', kind: 'road', x: 0, z: 0, w: 10, d: 60 } ]; vp.request = 'a game in London'; away.forEach( ( o ) => vp.scene.remove( o ) ); need( /real_place/.test( await run( 'layout', { zones } ) ), 'a layout of London by hand is taken' ); vp.request = 'a village'; need( ! /real_place/.test( await run( 'layout', { zones } ) ), 'a village gets no layout' ); away.forEach( ( o ) => vp.scene.add( o ) ); vp.request = kept; }
		// walking and driving is a third-person game; hidden things block neither the camera nor the framing check
		const { detectMode } = await import( '/js/modes.js' ), { heroFraming } = await import( '/js/framing-check.js' ); for ( const [ t, m ] of [ [ 'a game where I can walk and drive around London', 'third-person' ], [ 'make a GTA style game', 'third-person' ], [ 'drive around Tokyo at night', 'racing' ], [ 'a racing game with walking spectators', 'racing' ], [ 'a driving game', 'racing' ] ] ) need( detectMode( t )?.mode === m, `"${ t }" becomes ${ detectMode( t )?.mode }` );
		{ const THREE = vp.THREE, G = new THREE.Group(), w = new THREE.Mesh( new THREE.BoxGeometry( 8, 8, 0.2 ), new THREE.MeshStandardMaterial() ), man = new THREE.Mesh( new THREE.BoxGeometry( 0.5, 1.8, 0.5 ), new THREE.MeshStandardMaterial() ), s = new THREE.Scene(), c = new THREE.PerspectiveCamera( 60, 1.6 ); G.add( w ); w.position.z = 2; s.add( G, man ); c.position.set( 0, 1, 5 ); c.lookAt( 0, 0, 0 ); s.updateMatrixWorld( true ); c.updateMatrixWorld( true ); const hid = () => heroFraming( THREE, s, c, man ).hidden_points; need( hid() === '5/5', 'a wall is not seen: ' + hid() ); G.visible = false; need( hid() === '0/5', 'a hidden wall blocks the view: ' + hid() ); }
		{ const said = JSON.parse( await run( 'run_js', { script: 'drive', code: '// drive mode\nonFrame( () => {} );' } ) ); need( /fight/.test( said.rides_ready || '' ), 'own driving is not noticed' ); vp.game.scripts.delete( 'drive' ); }
		await run( 'add_object', { type: 'box', name: 'tall', size: [ 1, 2, 1 ], position: [ 70, 1, 70 ] } ); need( /tall 2\.00/.test( await run( 'run_js', { code: 'print( "tall " + new THREE.Box3().setFromObject( byName( "tall" ) ).getSize( new THREE.Vector3() ).y.toFixed( 2 ) );' } ) ), 'measured while it grows in' );
		vp.focus?.( 'player' ); need( vp.camera.far <= 14000 && vp.camera.near >= 0.05, `the view ends at ${ vp.camera.far }, starts at ${ vp.camera.near }` );
		const p = JSON.parse( await run( 'game', { action: 'press', keys: [ 'w' ], seconds: 0.2 } ) ); need( /menu was open/.test( p.menu || '' ), 'press goes into the menu' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 500 ) ); } finally { MAP.name = name; T?.back(); T?.vp.play( false ); }
	return { ok: ! bad.length, problems: bad };

}

/** The plane rolls, lifts off, turns, does not let anybody out in the air, lands, and a wall puts it back. */
export async function testPlane() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = await town(); let f = null;
	try {

		const said = await T.run( 'run_js', { script: 'rides', code: 'const r = await game.rides( { plane: true, cars: false, metro: false, at: { plane: [ 0, 0 ] } } ); print( r.said );' } ); need( /1 plane at \(0, 0\)/.test( said ), said ); f = await open( T.vp ); const w = f.contentWindow, G = w.__game.api, scene = w.__game.scene, pad = { axes: [ 0, 0, 0, 0 ], b: [] }; w.navigator.getGamepads = () => [ { id: 'test pad', index: 0, connected: true, mapping: 'standard', axes: pad.axes, buttons: Array.from( { length: 17 }, ( _, i ) => ( { pressed: pad.b.includes( i ), value: pad.b.includes( i ) ? 1 : 0 } ) ) } ];
		const frames = ( n ) => new Promise( ( r ) => { const g = () => n -- > 0 ? w.requestAnimationFrame( g ) : r(); g(); } ), press = async ( i ) => { pad.b = [ i ]; await frames( 3 ); pad.b = []; await frames( 4 ); }; for ( let i = 0; i < 100 && ! G.riding; i ++ ) await wait( 100 ); await frames( 6 ); if ( w.document.querySelector( '#gshell h1' ) ) await press( 9 );
		const r = G.riding.all.find( ( e ) => e.kind === 'plane' ), hero = scene.getObjectByName( 'player' ), y0 = r.obj.getObjectByName( 'propeller' ).quaternion.clone(); need( Math.abs( r.turn ) < 0.01, 'it looks the wrong way: ' + r.turn ); need( G.riding.enter( r ) && ! hero.visible, 'nobody gets in' ); pad.b = [ 0 ]; await frames( 12 ); need( r.y === 0, 'it goes up without speed' );
		pad.b = [ 7 ]; need( await until( () => r.v > 6, 15000 ), 'it does not roll: ' + r.v ); need( r.y === 0, 'it takes off by itself' ); need( r.obj.getObjectByName( 'propeller' ).quaternion.angleTo( y0 ) > 0.01, 'the propeller stands still' ); r.v = 18; pad.b = [ 7, 0 ]; need( await until( () => r.y > 4, 15000 ), 'it does not take off: ' + r.y ); G.riding.leave(); need( G.riding.now === r, 'the player gets out in the air' );
		const a = r.a; r.x = r.z = 0; pad.b = []; pad.axes = [ 1, 0, 0, 0 ]; r.y = 60; need( await until( () => Math.abs( r.a - a ) > 0.3 && Math.abs( r.lean ) > 0.2, 15000 ), 'it does not bank and turn' ); pad.axes = [ 0, 0, 0, 0 ]; r.x = r.z = 0; r.v = 14.5; r.y = 1; pad.b = [ 1, 6 ]; need( await until( () => r.y === 0 && r.v < 1, 20000 ), `it does not land and stop: ${ r.y } ${ r.v }` ); pad.b = []; await frames( 3 ); await press( 2 ); need( ! G.riding.now && hero.visible, 'nobody gets out after landing' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { f?.remove(); T.back(); T.vp.play( false ); }
	return { ok: ! bad.length, problems: bad };

}

/** The detail on the houses is near the camera, on the walls and nowhere else, always the same, goes away behind the player, and is not saved. */
export async function testDetail() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = await town(), { vp } = T, THREE = vp.THREE, { sleepPlace } = await import( '/js/place.js' );
	try {

		const cam = { position: new THREE.Vector3( 0, 1.7, 0 ) }, all = () => vp.scene.children.find( ( o ) => o.name === 'place_detail' ), look = () => { for ( let i = 0; i < 40; i ++ ) sleepPlace( vp.scene, cam ); return all().children.filter( ( o ) => o.children.length ); }, near = look(); need( near.length > 1, 'no detail: ' + near.length );
		const sum = ( l ) => JSON.stringify( l.map( ( G ) => [ G.name, ...G.children.map( ( m ) => [ m.name, m.count || 0, Math.round( ( m.instanceMatrix?.array || m.geometry.attributes.position.array ).reduce( ( s, v ) => s + v, 0 ) ) ] ) ] ).sort() ), was = sum( near );
		const M = new THREE.Matrix4(), P = new THREE.Vector3(), rings = vp.scene.getObjectByName( 'place' ).userData.map.buildings.map( ( b ) => b.p[ 0 ] ), gap = ( x, z ) => Math.min( ...rings.flatMap( ( r ) => r.map( ( a, i ) => { const b = r[ ( i + 1 ) % r.length ], dx = b[ 0 ] - a[ 0 ], dz = b[ 1 ] - a[ 1 ], t = Math.max( 0, Math.min( 1, ( ( x - a[ 0 ] ) * dx + ( z - a[ 1 ] ) * dz ) / ( dx * dx + dz * dz || 1 ) ) ); return Math.hypot( x - a[ 0 ] - dx * t, z - a[ 1 ] - dz * t ); } ) ) ); let off = 0, n = 0;
		for ( const G of near ) for ( const m of G.children ) if ( /stone|cloth/.test( m.name ) ) for ( let i = 0; i < m.count; i += 7 ) { m.getMatrixAt( i, M ); P.setFromMatrixPosition( M ); if ( P.y < 0.2 ) continue; n ++; if ( gap( P.x, P.z ) > 1.4 ) off ++; } need( n > 20 && ! off, `${ off } of ${ n } pieces hang in the air` );
		cam.position.set( 5000, 2, 0 ); need( ! look().length, 'it stays when the player is far away' ); cam.position.set( 0, 1.7, 0 ); need( sum( look() ) === was, 'it comes back different' ); need( ! /detail_stone/.test( JSON.stringify( vp.snapshot().json ) ), 'the detail is saved' );
		const r = new THREE.Raycaster( new THREE.Vector3( 0, 3, 0 ), new THREE.Vector3( 1, 0, 0 ) ); need( ! r.intersectObject( all(), true ).length, 'every step would search the detail' ); const p = vp.scene.getObjectByName( 'place' ); p.removeFromParent(); sleepPlace( vp.scene, cam ); need( ! all(), 'the detail stays without its city' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 500 ) ); } finally { T.back(); }
	return { ok: ! bad.length, problems: bad };

}

export async function testStored() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = await town(); let f = null;
	const sum = ( scene ) => { const g = scene.getObjectByName( 'place' ), l = {}; for ( const m of g.children ) { let s = 0; const a = m.geometry?.attributes.position?.array || []; for ( let i = 0; i < a.length; i ++ ) s = ( s * 31 + Math.round( a[ i ] * 50 ) ) % 1000003; const k = m.name || m.type; l[ k ] = [ ...( l[ k ] || [] ), a.length, s, m.renderOrder, m.castShadow, m.material?.name, m.material?.userData.night ?? null, m.material?.color?.getHex(), m.visible ]; } return JSON.stringify( [ l, g.userData.spots, g.userData.traffic, g.userData.start, g.userData.ways, g.userData.credit ] ); };
	try {

		const { scene } = T.vp, g = scene.getObjectByName( 'place' ), parts = g.children.length; g.children.find( ( m ) => m.material?.name === 'place_road' ).material.color.set( '#334455' ); const was = sum( scene ); need( parts > 10, 'only ' + parts + ' parts' );
		const snap = T.vp.snapshot(), text = JSON.stringify( snap.json ); need( ! /place_road/.test( text.replace( /"paint":\{[^}]*\}/, '' ) ) && text.length < 200000, `the walls are still saved: ${ text.length } characters` ); need( g.children.length === parts && g.children.every( ( m ) => m.parent === g ), 'saving takes the scene apart' );
		await T.vp.restore( structuredClone( snap ) ); need( scene.getObjectByName( 'place' ) !== g && sum( scene ) === was, 'after undo it is another place' );
		f = document.createElement( 'iframe' ); const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( T.vp, { title: 'Testville' } ); f.dataset.panel = '1'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
		await until( () => f.contentWindow?.__game?.api ); need( f.contentWindow.__game && sum( f.contentWindow.__game.scene ) === was, 'the exported game has another place' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { f?.remove(); T.back(); }
	return { ok: ! bad.length, problems: bad };

}

/** A value that holds models goes back to the model as a few words. `watch: [ "game.riding" ]` once sent 220 MB, a whole car, and ended the run. */
export async function testShortAnswers() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = async ( n, a ) => ( await tools.find( ( t ) => t.name === n ).run( a ) ).text;
	try {

		vp.clear(); await run( 'run_js', { code: "const g = new THREE.Group(); g.name = 'Big'; g.add( new THREE.Mesh( new THREE.SphereGeometry( 1, 200, 200 ), new THREE.MeshStandardMaterial() ) ); scene.add( g ); game.held = { all: [ { kind: 'car', obj: g, x: 1.5 } ], now: null }; game.names = Array.from( { length: 60 }, ( _, i ) => 'n' + i );" } );
		const w = await run( 'game', { action: 'playtest', watch: [ 'game.held', 'byName( "Big" )', 'byName( "Big" ).position', 'game.names.length' ], steps: [ { wait: 0.2 } ] } ); await run( 'game', { action: 'stop' } );
		need( w.length < 20000 && /"kind":"car"/.test( w ) && /Group [^B]{0,8}Big/.test( w ) && /"x":1.5/.test( w ) && /\[0,0,0\]/.test( w ), `watch: ${ w.length } characters: ${ w.slice( 0, 300 ) }` );
		const p = await run( 'run_js', { code: "game.held.self = game.held; print( game.held ); print( byName( 'Big' ) ); print( game.names, 5, null, new THREE.Vector3( 1, 2, 3 ) ); return byName( 'Big' );" } );
		need( p.length < 6000 && /Group [^B]{0,8}Big/.test( p ) && /n59/.test( p ) && /\\"x\\":1,\\"y\\":2/.test( p ), `print: ${ p.length } characters: ${ p.slice( 0, 400 ) }` );
		const long = await run( 'run_js', { code: "print( 'a'.repeat( 5e5 ) );" } ); need( long.length < 70000, 'a long text: ' + long.length );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { vp.clear(); }
	return { ok: ! bad.length, problems: bad };

}

/** A saved script that makes things without asking whether they are there: they are not made again each time the scripts run, nor in the exported game (12 cash bundles became 48). */
export async function testMadeOnce() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = async ( n, a ) => ( await tools.find( ( t ) => t.name === n ).run( a ) ).text; let f = null;
	const count = ( scene, n ) => { let c = 0; scene.traverse( ( o ) => { if ( o.name === n ) c ++; } ); return c; };
	try {

		vp.clear(); await run( 'add_object', { type: 'box', name: 'Table', size: [ 1, 1, 1 ], position: [ 0, 0.5, 0 ] } ); await run( 'add_object', { type: 'box', name: 'Coin', size: [ 0.2, 0.2, 0.2 ], position: [ 5, 0.5, 0 ] } );
		await run( 'run_js', { script: 'coins', code: "const M = () => new THREE.Mesh( new THREE.BoxGeometry( 0.2, 0.2, 0.2 ), new THREE.MeshStandardMaterial() ); game.coins = []; for ( let i = 0; i < 3; i ++ ) { const c = M(); c.name = 'Coin'; c.position.set( i, 1, 2 ); scene.add( c ); game.coins.push( c ); } const cup = M(); cup.name = 'Cup'; byName( 'Table' ).add( cup ); if ( ! byName( 'Lamp' ) ) { const l = M(); l.name = 'Lamp'; scene.add( l ); }" } );
		vp.scene.getObjectByName( 'Lamp' ).position.x = 7;
		await run( 'run_js', { script: 'other', code: 'print( 1 );' } ); await run( 'run_js', { script: 'other', code: 'print( 2 );' } ); await run( 'run_js', { script: 'other', code: 'print( 3 );' } );
		const now = [ 'Coin', 'Cup', 'Lamp' ].map( ( n ) => count( vp.scene, n ) ).join(); need( now === '4,1,1', 'after three more saves (coins and the own one, cup, lamp): ' + now );
		need( vp.gameApi.coins.every( ( c ) => c.parent === vp.scene ), 'the script holds coins that are gone' ); need( vp.scene.getObjectByName( 'Lamp' )?.position.x === 7, 'a thing the script did not make again lost its new place' );
		// other scripts keep hold of what a script makes (a camera script and its player), saved before it or after it
		const early = "onFrame( () => { game.early = byName( 'Marker' ); if ( game.early ) game.early.position.y += 0.01; } );", maker = ( c ) => `const m = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial( { color: ${ c } } ) ); m.name = 'Marker'; m.position.set( 3, 1, 3 ); scene.add( m );`, late = "game.late = byName( 'Marker' ); onFrame( () => { game.late.position.y += 0.01; } );";
		await run( 'run_js', { script: 'early', code: early } ); await run( 'run_js', { script: 'maker', code: maker( 1 ) } ); await run( 'run_js', { script: 'late', code: late } );
		const holds = async ( api, scene, when ) => { const m = scene.getObjectByName( 'Marker' ); need( count( scene, 'Marker' ) === 1, when + ': markers ' + count( scene, 'Marker' ) ); await until( () => api.early === m ); for ( const who of [ 'early', 'late' ] ) need( api[ who ] === m, `${ when }: the script "${ who }" holds a marker that is gone` ); const y = m.position.y; need( await until( () => m.position.y > y ), when + ': the marker does not move' ); };
		const said = await run( 'run_js', { script: 'maker', code: maker( 2 ) } ); need( /"early\\" uses/.test( said ) && ! /"late\\" uses/.test( said ), 'an earlier script that names it is not told: ' + said.slice( 0, 300 ) ); await holds( vp.gameApi, vp.scene, 'maker saved again' );
		await run( 'run_js', { script: 'other', code: 'print( 4 );' } ); await holds( vp.gameApi, vp.scene, 'another script saved' );
		const { buildStandaloneHTML } = await import( '/js/export.js' ), html = await buildStandaloneHTML( vp, { title: 'once' } ); f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:200px'; f.srcdoc = html; document.body.append( f );
		need( await until( () => f.contentWindow.__game?.api?.coins?.length === 3 ), 'the export does not start' ); await wait( 300 ); const out = [ 'Coin', 'Cup', 'Lamp' ].map( ( n ) => count( f.contentWindow.__game.scene, n ) ).join(); need( out === '4,1,1', 'in the exported game: ' + out ); await holds( f.contentWindow.__game.api, f.contentWindow.__game.scene, 'export' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { f?.remove(); vp.clear(); }
	return { ok: ! bad.length, problems: bad };

}

/** One move at a time (live play): the same key twice in a row counts twice. Time froze before the game saw the key go up, and every second E was lost. */
export async function testSameKeyTwice() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { run, vp, back } = await town();
	try {

		await run( 'add_object', { type: 'box', name: 'Car_8', size: [ 1.8, 1.4, 4.2 ], position: [ 14, 0.7, 20 ] } ); await run( 'run_js', { script: 'rides', code: 'await game.rides( {} );' } );
		await run( 'game', { action: 'playtest', steps: [ { ride: 'car' } ] } ); need( vp.gameApi.riding.now, 'not in the car' ); 
		// a ride takes no E in its first 0.4 s and a frame counts at most 0.05 s, so the key is held long; no move in between, or the game sees the key go up there and the fault hides
		await run( 'game', { action: 'act', move: { wait: 3 } } );
		const got = []; for ( let i = 0; i < 4; i ++ ) { await run( 'game', { action: 'act', move: { keys: [ 'e' ], seconds: 3 } } ); got.push( vp.gameApi.riding.now ? 'in' : 'out' ); } need( got.join() === 'out,in,out,in', 'E four times, one move each: ' + got );

	} finally { await run( 'game', { action: 'stop' } ); back(); }
	return { ok: ! bad.length, problems: bad };

}

export async function testRides() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, T = await town(); let f = null;
	try {

		await T.run( 'run_js', { script: 'traffic', code: 'await game.traffic( { cars: 8 } );' } ); const said = await T.run( 'run_js', { script: 'rides', code: 'const r = await game.rides( { bikes: 1, skateboards: 1, helicopter: true } ); print( r.said );' } ); need( /1 bike, 1 skateboard, 1 helicopter/.test( said ), said );
		f = await open( T.vp ); const w = f.contentWindow, d = w.document, G = w.__game.api, scene = w.__game.scene, pad = { axes: [ 0, 0, 0, 0 ], b: [] }; w.navigator.getGamepads = () => [ { id: 'test pad', index: 0, connected: true, mapping: 'standard', axes: pad.axes, buttons: Array.from( { length: 17 }, ( _, i ) => ( { pressed: pad.b.includes( i ), value: pad.b.includes( i ) ? 1 : 0 } ) ) } ];
		const frames = ( n ) => new Promise( ( r ) => { const g = () => n -- > 0 ? w.requestAnimationFrame( g ) : r(); g(); } ), press = async ( i ) => { pad.b = [ i ]; await frames( 3 ); pad.b = []; await frames( 4 ); }, h1 = () => d.querySelector( '#gshell h1' )?.textContent ?? null; for ( let i = 0; i < 100 && ! G.riding; i ++ ) await wait( 100 );
		const hero = scene.getObjectByName( 'player' ); await frames( 6 ); if ( h1() !== null ) await press( 9 ); need( h1() === null && G.running, 'the game does not start: ' + h1() );
		for ( const kind of [ 'bike', 'skateboard' ] ) {

			const r = G.riding.all.find( ( e ) => e.kind === kind ), x = r.x, z = r.z, beside = () => hero.position.set( r.x + Math.cos( r.a ) * 0.8, 0.9, r.z - Math.sin( r.a ) * 0.8 ); beside(); await frames( 4 ); need( /X: /.test( d.querySelector( '#gride' )?.textContent || '' ), kind + ': the screen does not say which button' );
			await press( 2 ); need( G.riding.now === r, kind + ': X does not get on' ); pad.b = [ 7 ]; need( await until( () => Math.hypot( r.x - x, r.z - z ) > 1, 12000 ), `${ kind }: RT does not drive: ${ Math.hypot( r.x - x, r.z - z ).toFixed( 2 ) } m, speed ${ r.v.toFixed( 2 ) }, ${ ( await rate( w ) ).toFixed( 1 ) } frames a second` ); need( Math.hypot( hero.position.x - r.x, hero.position.z - r.z ) < 1, kind + ': the rider stays behind' ); pad.b = []; await frames( 3 ); await press( 2 ); need( ! G.riding.now, kind + ': X does not get off' ); need( Math.hypot( hero.position.x - r.x, hero.position.z - r.z ) > 0.4 && hero.visible, kind + ': the rider stands in it' );

		}
		{ const at = hero.position.clone(); pad.axes = [ 0, - 1, 0, 0 ]; const ok = await until( () => hero.position.distanceTo( at ) > 0.3, 8000 ); pad.axes = [ 0, 0, 0, 0 ]; need( ok, 'after getting off nobody can walk' ); }
		// a car of the traffic; then Main menu takes the player out of it
		const c = G.cars.cars[ 0 ]; c.v = 0; G.riding.enter( { car: c } ); await frames( 3 ); const r = G.riding.now; need( r?.kind === 'car' || r?.kind === 'bus', 'nobody gets into a car of the traffic' ); need( ! hero.visible && c.taken, 'the driver stands on the roof, or the car drives on without him' ); pad.b = [ 7 ]; need( await until( () => r.v > 0.5, 8000 ), 'the car does not drive' ); pad.b = [];
		await press( 9 ); need( h1() === 'Paused', 'no pause while driving: ' + h1() ); const x = r.x, z = r.z; await wait( 500 ); need( Math.hypot( r.x - x, r.z - z ) < 0.3, 'the car drives on in the pause menu' ); [ ...d.querySelectorAll( '#gshell button' ) ].find( ( b ) => /^restart/i.test( b.textContent ) )?.click(); await frames( 5 ); need( h1() === null && ! G.riding.now && hero.visible, 'Restart leaves the player in the car' );
		c.v = 0; c.off = c.taken = false; G.riding.enter( { car: c } ); await frames( 3 ); need( G.riding.now, 'no second ride' ); await press( 9 ); [ ...d.querySelectorAll( '#gshell button' ) ].find( ( b ) => /main menu/i.test( b.textContent ) )?.click(); await frames( 5 ); need( ! G.riding.now && hero.visible, 'the main menu leaves the player in the car' );

	} catch ( e ) { bad.push( e.stack.slice( 0, 400 ) ); } finally { f?.remove(); T.back(); T.vp.play( false ); }
	return { ok: ! bad.length, problems: bad };

}
