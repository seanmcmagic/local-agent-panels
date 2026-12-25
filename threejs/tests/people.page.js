// game.people (js/people.js, js/walkable.js): walking round things, noticing, greeting, stepping aside, chatting, sheltering;
// in the panel and in the exported game. The figure is made here, with bones like the free characters: the head's own x points up.
//   node harness/run.mjs --eval "(await import('/tests/people.page.js')).testPeople()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildStandaloneHTML } from '/js/export.js';
import { makeGround } from '/js/walkable.js';

const must = ( ok, what ) => { if ( ! ok ) throw new Error( what ); }, wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const box = ( name, w, h, d, x, y, z, color = 0x888888 ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), new THREE.MeshStandardMaterial( { color } ) ); m.name = name; m.position.set( x, y, z ); return m; };
const NAMES = [ 'Bip01', 'Bip01_Pelvis', 'Bip01_Spine', 'Bip01_Spine2', 'Bip01_Neck', 'Bip01_Head' ];

/** A person of 1.7 m who looks along +Z. Nose and Crown sit on the head bone, so a test sees where the head really points. */
function person( name, x, z, turn = 0 ) {

	const root = new THREE.Group(), geo = new THREE.BoxGeometry( 0.4, 1.7, 0.25 ).translate( 0, 0.85, 0 ), n = geo.attributes.position.count; root.name = name;
	geo.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( new Uint16Array( n * 4 ), 4 ) ); geo.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( Array.from( { length: n * 4 }, ( _, i ) => i % 4 ? 0 : 1 ), 4 ) );
	const bones = NAMES.map( ( b ) => { const o = new THREE.Bone(); o.name = b; return o; } ); bones.reduce( ( a, b ) => ( a.add( b ), b ) );
	bones[ 0 ].quaternion.setFromRotationMatrix( new THREE.Matrix4().makeBasis( new THREE.Vector3( 0, 1, 0 ), new THREE.Vector3( 0, 0, 1 ), new THREE.Vector3( 1, 0, 0 ) ) ); // x up, y forward
	[ 0, 0.9, 0.15, 0.3, 0.15, 0.12 ].forEach( ( h, i ) => bones[ i ].position.set( h, 0, 0 ) );
	const skin = new THREE.SkinnedMesh( geo, new THREE.MeshStandardMaterial( { color: 0x4477aa } ) ); skin.name = name + '_body'; root.add( bones[ 0 ], skin ); root.updateMatrixWorld( true ); skin.bind( new THREE.Skeleton( bones ) );
	const nose = new THREE.Object3D(), crown = new THREE.Object3D(); nose.name = 'Nose'; nose.position.set( 0, 0.2, 0 ); crown.name = 'Crown'; crown.position.set( 0.2, 0, 0 ); bones[ 5 ].add( nose, crown );
	root.position.set( x, 0, z ); root.rotation.y = turn; return root;

}
/** A movement: it sways the spine, and turns the head, which a turn of the head must not add up on. */
async function clipFile() {

	const g = person( 'x', 0, 0 ); g.children[ 1 ].removeFromParent(); const s = g.getObjectByName( 'Bip01_Spine' ).quaternion, h = g.getObjectByName( 'Bip01_Head' ).quaternion, q = ( a, y, z ) => new THREE.Quaternion().setFromEuler( new THREE.Euler( a, y, z ) );
	const T = [ 0, 0.4, 0.8 ], tracks = [ new THREE.QuaternionKeyframeTrack( 'Bip01_Spine.quaternion', T, [ s, s.clone().multiply( q( 0.1, 0, 0 ) ), s ].flatMap( ( v ) => v.toArray() ) ), new THREE.QuaternionKeyframeTrack( 'Bip01_Head.quaternion', T, [ h, h.clone().multiply( q( 0.05, 0, 0 ) ), h ].flatMap( ( v ) => v.toArray() ) ) ];
	return new Blob( [ await new GLTFExporter().parseAsync( g, { binary: true, animations: [ new THREE.AnimationClip( 'move', 0.8, tracks ) ] } ) ] );

}

async function stage( f ) {

	const { vp, agent } = window.panel, real = window.fetch, url = URL.createObjectURL( await clipFile() ), json = ( x ) => Promise.resolve( new Response( JSON.stringify( x ) ) ), mine = [], errors = [], ce = console.error, asked = [];
	window.fetch = ( u, o ) => { if ( ! String( u ).endsWith( '/api/assets/resolve' ) ) return real( u, o ); const id = JSON.parse( o.body ).id; asked.push( id ); return json( /^(moves|cmu):/.test( id ) ? { ok: true, id, kind: 'motion', has_clip: true, family: 'biped', name: id, url, ext: '.glb' } : { ok: false, error: 'no asset ' + id } ); };
	console.error = ( ...a ) => { errors.push( a.map( ( x ) => x?.message || String( x ) ).join( ' ' ) ); ce( ...a ); };
	const add = ( ...o ) => { for ( const x of o ) { vp.scene.add( x ); mine.push( x ); } return o[ 0 ]; };
	add( box( 'Ground', 60, 0.2, 60, 0, - 0.1, 0 ) ); add( Object.assign( new THREE.Group(), { name: 'player' } ) ).position.set( 25, 0, 25 );
	const run = async ( code, script = 'people' ) => JSON.parse( ( await agent.byName.run_js.run( { script, code } ) ).text );
	const step = ( s, g = vp ) => { for ( let i = 0; i < s * 30; i ++ ) { for ( const m of [ ...g.mixers ] ) m.update( 1 / 30 ); g.people.tick( 1 / 30 ); } };
	try { return await f( { vp, add, run, step, errors, asked, agent, P: ( n ) => vp.people.all.find( ( p ) => p.name === n ), O: ( n ) => vp.scene.getObjectByName( n ) } ); } finally {

		console.error = ce; window.fetch = real; vp.play( false ); vp.people.clear(); for ( const s of [ 'people', 'move' ] ) vp.game.scripts.delete( s ); vp.resetCallbacks(); for ( const o of mine ) o.removeFromParent(); URL.revokeObjectURL( url );

	}

}
const v = ( o ) => o.getWorldPosition( new THREE.Vector3() );
/** Degrees between where the nose points and a place, and how upright the head is (1 = straight up). */
const head = ( root, to ) => { root.updateMatrixWorld( true ); const h = v( root.getObjectByName( 'Bip01_Head' ) ), n = v( root.getObjectByName( 'Nose' ) ).sub( h ).normalize(), c = v( root.getObjectByName( 'Crown' ) ).sub( h ).normalize(); return { off: n.angleTo( to.clone().sub( h ) ) * 180 / Math.PI, up: c.y, roll: Math.abs( c.x * n.z - c.z * n.x ) }; };

/** The map: round a house, up a kerb, under a roof, not through a car. */
export async function testWalkable() {

	const s = new THREE.Scene(); s.add( box( 'Ground', 40, 0.2, 40, 0, - 0.1, 0 ), box( 'House', 8, 5, 4, 0, 2.5, 0 ), box( 'Pavement', 40, 0.15, 3, 0, 0.075, 8 ), box( 'Roof', 4, 0.2, 3, 12, 2.8, 0 ), box( 'Table', 2, 0.1, 2, - 12, 0.8, 0 ) );
	const lamps = new THREE.InstancedMesh( new THREE.BoxGeometry( 0.2, 4, 0.2 ), new THREE.MeshStandardMaterial(), 2 ); lamps.setMatrixAt( 0, new THREE.Matrix4().makeTranslation( 3, 2, 8 ) ); lamps.setMatrixAt( 1, new THREE.Matrix4().makeTranslation( - 3, 2, 8 ) ); s.add( lamps );
	const glow = box( 'Glow', 1, 3, 1, 8, 1.5, 8 ); glow.material.transparent = true; glow.material.opacity = 0.1; s.add( glow );
	const g = makeGround( { scene: s, area: [ - 18, - 18, 18, 18 ] } ), near = ( a, b ) => a !== null && Math.abs( a - b ) < 0.02;
	must( near( g.floor( 0, 5 ), 0 ) && near( g.floor( 0, 8, 0 ), 0.15 ), 'the ground and the kerb' ); must( g.path( [ 0, 0, 5 ], [ 0, 0 ] ) === null, 'nobody walks into a closed house' ); must( g.floor( 3, 8 ) === null, 'a lamp made of many is in the way' ); must( g.floor( 8, 8 ) !== null, 'a glow is not' ); must( g.floor( - 12, 0 ) === null, 'nobody walks through a table' );
	const way = g.path( [ 0, 0, - 5 ], [ 0, 5 ] ); must( way && way.length > 2, 'there is a way round the house' );
	for ( let i = 1; i < way.length; i ++ ) for ( let k = 0; k <= 20; k ++ ) { const x = way[ i - 1 ][ 0 ] + ( way[ i ][ 0 ] - way[ i - 1 ][ 0 ] ) * k / 20, z = way[ i - 1 ][ 2 ] + ( way[ i ][ 2 ] - way[ i - 1 ][ 2 ] ) * k / 20; must( Math.abs( x ) > 4.05 || Math.abs( z ) > 2.05, `the way goes through the house at ${ x.toFixed( 2 ) }, ${ z.toFixed( 2 ) }` ); }
	const roofs = g.shelters( [ 6, 0, 5 ] ); must( roofs.length && roofs.every( ( r ) => Math.abs( r.at[ 0 ] - 12 ) < 2 && Math.abs( r.at[ 2 ] ) < 1.5 ), 'shelter is under the roof only: ' + JSON.stringify( roofs.slice( 0, 3 ) ) ); must( ! g.sees( [ 0, 1.6, - 5 ], [ 0, 1.6, 5 ] ) && g.sees( [ 6, 1.6, - 5 ], [ 6, 1.6, 5 ] ), 'a house hides, open air does not' );
	must( g.walls( [ 0, 0, 5 ] ).length > 0, 'without a roof there is the wall of the house' );
	return { ok: true, way: way.length, roofs: roofs.length };

}

export async function testPeople() {

	return stage( async ( { vp, add, run, step, errors, asked, P, O, agent } ) => {

		add( box( 'Wall', 8, 3, 0.4, 0, 1.5, 0 ), box( 'Porch', 5, 0.2, 4, - 14, 2.7, 10 ), person( 'Anna', 0, - 4 ), person( 'Ben', 10, 9 ), person( 'Cleo', 11, 9 ), person( 'Dora', 10.5, 10 ), person( 'Eve', - 8, 14, Math.PI ), person( 'Fred', 18, - 12 ) );
		const wrong = await run( `game.people( { Nobody: {} } )` ).catch( ( e ) => ( { people: e.message } ) ); must( /no character named "Nobody"/.test( wrong.people ), 'a wrong name is said, even without await: ' + JSON.stringify( wrong ) );
		const yes = await run( `await game.people( { Anna: { walk: true, chat: true, greet: true } } )` ).catch( ( e ) => ( { people: e.message } ) ); must( /Anna walks between 2 places/.test( yes.people ) && ! /not known/.test( yes.people ), 'plain yes is not understood: ' + yes.people );
		const odd = await run( `await game.people( { Anna: { stroll: 1 } } )` ).catch( ( e ) => ( { people: e.message } ) ); must( ! odd.ok && /"stroll" is not known.*walk, chat/.test( odd.people ), 'a wrong word is said: ' + JSON.stringify( odd ) );
		const r = await run( `game.people( { Anna: { walk: [ [ 0, 4 ], [ 0, -4 ] ], says: [ 'Evening!', 'You again.' ] }, Ben: { chat: 'corner', says: 'Hi.' }, Cleo: { chat: 'corner' }, Dora: { chat: 'corner' }, Eve: {} }, { talk: { corner: [ 'One.', 'Two.', 'Three.' ] } } )` );
		must( /5 people live here/.test( r.people ) && /do not react: Fred/.test( r.people ) && /spots under roofs/.test( r.people ) && ! r.check_characters, 'the answer says who lives here and who does not: ' + JSON.stringify( r ) );
		let sky = 'clear'; vp.gameApi.weather = () => sky; const me = O( 'player' ).position, out = {};
		vp.play( true ); await wait( 60 );

		// round the wall to the other side and back, never through it
		const A = O( 'Anna' ), seen = []; for ( let i = 0; i < 24 * 5; i ++ ) { step( 0.2 ); const p = A.position; must( Math.abs( p.x ) > 4.1 || Math.abs( p.z ) > 0.3, `Anna walks through the wall at ${ p.x.toFixed( 2 ) }, ${ p.z.toFixed( 2 ) }` ); seen.push( p.z ); }
		must( Math.max( ...seen ) > 3.7 && Math.min( ...seen.slice( seen.findIndex( ( z ) => z > 3.7 ) ) ) < 1, 'Anna walks to the other side and turns back: ' + Math.max( ...seen ) ); out.walked = vp.people.report()[ 0 ].walked_m; must( out.walked > 10, 'the report counts metres: ' + out.walked );

		// the group: a ring, taking turns, the others look at whoever talks
		const three = [ 'Ben', 'Cleo', 'Dora' ].map( P ), g = three[ 0 ].group; must( three.every( ( p ) => Math.abs( Math.hypot( p.root.position.x - g.x, p.root.position.z - g.z ) - 0.68 ) < 0.15 ), 'they stand in a ring' );
		must( three.filter( ( p ) => p.did.talked > 0 ).length >= 2, 'they take turns' ); const l = three.find( ( p ) => p !== g.talks ), lt = head( l.root, v( g.talks.root.getObjectByName( 'Bip01_Head' ) ) ); step( 1.5 ); if ( g.talks !== l ) must( head( l.root, v( g.talks.root.getObjectByName( 'Bip01_Head' ) ) ).off < 25, 'a listener looks at the one who talks: ' + JSON.stringify( lt ) );

		// noticing, from in front and from the side; the head turns, stays upright, and nothing adds up
		const E = O( 'Eve' ), eye = () => new THREE.Vector3( me.x, me.y + 1.6, me.z ), still = E.rotation.y; must( head( E, new THREE.Vector3( - 8, 1.6, 0 ) ).off < 12, 'she looks ahead while nobody is near' );
		me.set( - 8 + 3.4, 0, 14 - 3.4 ); P( 'Eve' ).rest = 0; step( 1.2 ); let h = head( E, eye() ); must( h.off < 12 && h.up > 0.93 && P( 'Eve' ).did.noticed === 1, `she looks at the player: ${ JSON.stringify( h ) }` ); must( Math.abs( E.rotation.y - still ) < 0.01, 'only her head turns' );
		for ( let i = 0; i < 40; i ++ ) { P( 'Eve' ).looking = 5; step( 0.1 ); } h = head( E, eye() ); must( h.off < 12 && h.up > 0.93, 'and it does not add up: ' + JSON.stringify( h ) ); me.set( - 8, 0, 30 ); step( 2 ); must( head( E, new THREE.Vector3( - 8, 1.6, 0 ) ).off < 14, 'then she looks ahead again' );

		// hello, once, and another line the next time
		const W = P( 'Anna' ), meet = () => { me.set( A.position.x + Math.sin( W.yaw ) * 2.2, 0, A.position.z + Math.cos( W.yaw ) * 2.2 ); W.rest = 0; }; meet(); step( 0.6 );
		must( W.mode === 'greet' && W.words?.text === 'Evening!' && W.role === 'wave', 'she waves and says hello: ' + [ W.mode, W.role, W.words?.text ] ); const b = document.querySelector( '.people-words' ); must( b?.textContent === 'Evening!', 'the words are on the screen' );
		step( 0.8 ); h = head( A, eye() ); must( h.off < 12 && h.up > 0.93, 'looking at the player: ' + JSON.stringify( h ) ); const a0 = A.position.clone(); me.set( 25, 0, 25 ); step( 8 ); must( W.mode === 'plan' && A.position.distanceTo( a0 ) > 1 && ! W.words && ! document.querySelector( '.people-words' ), 'then she walks on and the words are gone' );
		meet(); step( 1 ); must( W.did.greeted === 1, 'not again right away' ); me.set( 25, 0, 25 ); step( 42 ); meet(); step( 0.6 ); must( W.words?.text === 'You again.', 'she remembers: ' + W.words?.text ); me.set( 25, 0, 25 ); step( 4 );

		// rain: up, to the roof, and back afterwards
		sky = 'rain'; step( 0.2 ); must( P( 'Eve' ).mode === 'shelter', 'she feels the rain' ); step( 30 ); for ( const n of [ 'Anna', 'Ben', 'Cleo', 'Dora', 'Eve' ] ) { const p = O( n ).position; must( Math.abs( p.x + 14 ) < 2.5 && Math.abs( p.z - 10 ) < 2 && P( n ).did.sheltered === 'under a roof', `${ n } is under the roof: ${ p.x.toFixed( 1 ) }, ${ p.z.toFixed( 1 ) } ${ P( n ).did.sheltered }` ); }
		const at = [ 'Anna', 'Ben', 'Cleo', 'Dora', 'Eve' ].map( ( n ) => O( n ).position ); must( at.every( ( p, i ) => at.every( ( q, k ) => k === i || p.distanceTo( q ) > 0.5 ) ), 'nobody stands in somebody else' );
		sky = 'clear'; step( 45 ); must( Math.hypot( E.position.x + 8, E.position.z - 14 ) < 0.3 && P( 'Eve' ).mode === 'plan', 'back to her place' ); must( three.every( ( p ) => Math.hypot( p.root.position.x - g.x, p.root.position.z - g.z ) < 1 && p.mode === 'plan' ), 'and the group chats again' );

		// Stop puts everybody back, and the next Play begins fresh
		vp.play( false ); must( Math.hypot( A.position.x, A.position.z + 4 ) < 0.01 && ! document.querySelector( '.people-words' ), 'Stop puts her back' ); must( vp.people.report()[ 0 ].now === 'game stopped', 'and the report says so' );
		vp.play( true ); await wait( 60 ); step( 1 ); must( vp.people.report()[ 0 ].greeted === 0 && P( 'Anna' ).met === 0, 'a new game: she has not met the player' );
		const pt = JSON.parse( ( await agent.byName.game.run( { action: 'playtest', steps: [ { wait: 0.3 } ] } ) ).text ); must( pt.people?.length === 5 && 'walked_m' in pt.people[ 0 ], 'a playtest tells what each of them did: ' + JSON.stringify( pt.people ) );
		vp.play( false ); must( ! errors.length, 'no errors: ' + errors.join( ' | ' ) ); must( asked.some( ( a ) => a.startsWith( 'moves:' ) ), 'the free movements are used' );
		return { ok: true, ...out };

	} );

}

/** The player walks into somebody, with a real key held down; somebody who sits stays; no roof: a wall. */
export async function testPeopleAside() {

	return stage( async ( { vp, add, run, errors, step, P, O } ) => {

		add( box( 'House', 6, 4, 6, 12, 2, 0 ), person( 'Ann', 0, 0, Math.PI ), person( 'Bob', - 6, 0, Math.PI ) ); O( 'player' ).position.set( 0, 0, - 5 );
		await run( `onFrame( ( t, dt ) => { if ( game.playing && game.key( 'w' ) ) byName( 'player' ).position.z += dt * 2.2; } );`, 'move' ); await run( `await game.people( { Ann: { says: [ 'Hello.' ] }, Bob: { sit: true } } );` );
		let sky = 'clear'; vp.gameApi.weather = () => sky; vp.play( true ); await wait( 100 ); const me = O( 'player' ).position, A = O( 'Ann' ).position; let least = 9;
		document.body.dispatchEvent( new KeyboardEvent( 'keydown', { key: 'w', code: 'KeyW', bubbles: true } ) ); for ( let i = 0; i < 400 && me.z < 3; i ++ ) { await wait( 25 ); least = Math.min( least, me.distanceTo( A ) ); } document.body.dispatchEvent( new KeyboardEvent( 'keyup', { key: 'w', code: 'KeyW', bubbles: true } ) );
		must( me.z >= 3, 'the player walked: ' + me.z ); must( P( 'Ann' ).did.aside >= 1 && least > 0.35, `Ann steps out of the way: ${ P( 'Ann' ).did.aside } times, nearest ${ least.toFixed( 2 ) } m` );
		me.set( - 6, 0, - 0.3 ); step( 1 ); must( Math.hypot( O( 'Bob' ).position.x + 6, O( 'Bob' ).position.z ) < 0.05, 'somebody who sits stays seated' ); me.set( 25, 0, 25 );
		sky = 'storm'; step( 25 ); must( P( 'Ann' ).did.sheltered === 'against a wall' && Math.abs( Math.max( Math.abs( A.x - 12 ), Math.abs( A.z ) ) - 3 ) < 0.9, `without a roof: against the wall of the house: ${ P( 'Ann' ).did.sheltered } ${ A.x.toFixed( 1 ) }, ${ A.z.toFixed( 1 ) }` );
		must( ! errors.length, 'no errors: ' + errors.join( ' | ' ) ); return { ok: true, nearest_m: + least.toFixed( 2 ) };

	} );

}

/** With title, pause and restart (game.shell): a pause changes nothing, Restart puts everybody back; and somebody bumped into on the porch does not stay out in the rain. */
export async function testPeopleShell() {

	return stage( async ( { vp, add, run, errors, step, P, O } ) => {

		add( box( 'Porch', 5, 0.2, 4, 0, 2.7, 6 ), person( 'Ann', 0, 0 ), person( 'Sue', 3, 0 ) ); await run( `game.shell( { title: 'T', start() {} } ); await game.people( { Ann: { says: [ 'Hello.', 'You again.' ] }, Sue: { sit: true } } );` ); await run( `onFrame( () => game.actions() );`, 'move' );
		const press = ( word ) => { const b = [ ...document.querySelectorAll( '#gshell button' ) ].find( ( x ) => x.textContent === word ); must( b, `a "${ word }" button` ); b.click(); }, off = ( n, x, z ) => Math.hypot( O( n ).position.x - x, O( n ).position.z - z ), dry = ( n ) => { const p = O( n ).position; return p.x > - 2.5 && p.x < 2.5 && p.z > 4 && p.z < 8; };
		const esc = async () => { const key = ( t ) => document.body.dispatchEvent( new KeyboardEvent( t, { key: 'Escape', code: 'Escape', bubbles: true } ) ); await wait( 250 ); const from = O( 'Ann' ).position.clone(); key( 'keydown' ); for ( let i = 0; i < 40 && ! document.querySelector( '#gshell.pause' ); i ++ ) await wait( 50 ); key( 'keyup' ); return from; };
		const g = vp.gameApi; let sky = 'clear'; g.weather = () => sky;
		try {

			vp.play( true ); step( 1 ); must( ! vp.people.running, 'nobody starts while the title is up' ); press( 'Play' ); step( 0.2 ); must( vp.people.running, 'Play starts them' );
			O( 'player' ).position.set( 0, 0, 2 ); step( 1.5 ); must( P( 'Ann' ).met === 1 && document.querySelector( '.people-words' ), 'Ann greets' ); O( 'player' ).position.set( 25, 0, 25 ); sky = 'rain'; step( 25 ); must( dry( 'Ann' ) && dry( 'Sue' ), 'both under the porch' );
			// bumped into on the porch, twice: under the roof again each time
			for ( let i = 0; i < 2; i ++ ) { const a = O( 'Ann' ).position; O( 'player' ).position.set( a.x, 0, a.z + 0.3 ); step( 1 ); must( P( 'Ann' ).did.aside === i + 1, 'she makes room' ); O( 'player' ).position.set( 25, 0, 25 ); step( 14 ); must( dry( 'Ann' ) && P( 'Ann' ).dry, `under the roof again after a bump: ${ O( 'Ann' ).position.toArray().map( ( n ) => n.toFixed( 1 ) ) } ${ JSON.stringify( vp.people.report()[ 0 ] ) }` ); }
			// a pause in the middle of the rain
			const walked = P( 'Ann' ).did.metres; await esc(); const where = O( 'Ann' ).position.clone();
			must( document.querySelector( '#gshell.pause' ), 'the pause screen is up' ); step( 5 ); must( O( 'Ann' ).position.equals( where ), 'nobody moves in a pause' ); must( vp.people.running, 'and they are still in the middle of their day' ); press( 'Resume' ); step( 0.5 );
			must( P( 'Ann' ).met === 1 && P( 'Ann' ).did.metres >= walked, 'she remembers the player after a pause' ); sky = 'clear'; step( 40 ); must( off( 'Ann', 0, 0 ) < 0.3 && off( 'Sue', 3, 0 ) < 0.3, `after the rain both go back to their own place, not to where the pause found them: Ann ${ off( 'Ann', 0, 0 ).toFixed( 1 ) } m, Sue ${ off( 'Sue', 3, 0 ).toFixed( 1 ) } m off` );
			// restart in the middle of the rain
			sky = 'rain'; step( 20 ); must( off( 'Ann', 0, 0 ) > 3, 'away from her place again' ); await esc();
			sky = 'clear'; press( 'Restart' ); step( 0.1 ); must( off( 'Ann', 0, 0 ) < 0.1 && off( 'Sue', 3, 0 ) < 0.1 && P( 'Ann' ).met === 0, `Restart: everybody back at the start, and a stranger again: Ann ${ off( 'Ann', 0, 0 ).toFixed( 1 ) } m off` );
			vp.play( false ); must( vp.mixers && P( 'Ann' ).rig.mixer.timeScale === 1, 'nothing stays frozen after Stop' );

		} finally { document.getElementById( 'gshell' )?.remove(); }
		must( ! errors.length, 'no errors: ' + errors.join( ' | ' ) ); return { ok: true };

	} );

}

/** The exported game: the same people, driven by the game's own frames. */
export async function testPeopleExport() {

	return stage( async ( { vp, add, run, errors, O } ) => {

		let f = null; add( box( 'Porch', 5, 0.2, 4, 0, 2.7, 6 ), person( 'Ann', 0, 0 ), person( 'Bea', 4, 0 ), person( 'Cat', 5, 0 ) ); O( 'Ann' ).add( O( 'Bip01' ) ); await run( `game.tall = new THREE.Box3().setFromObject( byName( 'Ann' ) ).max.y;`, 'measure' ); await run( `await game.people( { Ann: { walk: [ [ 0, 3 ], [ -6, 0 ] ], says: 'Morning!' }, Bea: { chat: 'x' }, Cat: { chat: 'x' } } ); game.sky = 'clear'; game.weather = () => game.sky; game.after( 0.5, () => { game.late = true; } );` );
		try {

			const html = await buildStandaloneHTML( vp, { title: 'people' } ), data = JSON.parse( html.match( /id="cast">([\s\S]*?)<\/script>/ )[ 1 ] ), used = data.clips.flatMap( ( c ) => ( c.tracks || c.t ).map( ( t ) => t.v ) ); must( data.roles.length === 3 && used.length > data.values.length * 2, `three people share their movements: ${ used.length } tracks, ${ data.values.length } written` );
			f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:300px;height:200px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.body.append( f );
			const until = async ( done, what, ms = 25000 ) => { const t0 = performance.now(); while ( ! done() ) { if ( performance.now() - t0 > ms ) throw new Error( 'export: ' + what() ); await wait( 40 ); } }, G = () => f.contentWindow.__game, api = () => G()?.api, who = ( n ) => G().scene.getObjectByName( n ), rep = ( n ) => api().people.report().find( ( p ) => p.name === n );
			await until( () => api()?.people && rep( 'Ann' )?.walked_m > 1, () => 'Ann walks: ' + JSON.stringify( api()?.people?.report() ) ); await until( () => api().late, () => 'game.after' ); must( Math.abs( api().tall - 1.7 ) < 0.1, 'export: the first script measures her before her bones are in place: ' + api().tall );
			const me = who( 'player' ).position, A = who( 'Ann' ), y = A.rotation.y; me.set( A.position.x + Math.sin( y ) * 2, 0, A.position.z + Math.cos( y ) * 2 ); let said = ''; await until( () => ( said = f.contentDocument.querySelector( '.people-words' )?.textContent || said ) && rep( 'Ann' ).greeted, () => 'Ann greets, with words: ' + JSON.stringify( [ said, rep( 'Ann' ) ] ) ); must( said === 'Morning!', 'export: her words: ' + said );
			await wait( 700 ); const h = head( A, new THREE.Vector3( me.x, 1.6, me.z ) ); must( h.off < 15 && h.up > 0.93, 'export: she looks at the player: ' + JSON.stringify( h ) ); must( rep( 'Bea' ).talked + rep( 'Cat' ).talked > 0, 'export: the others chat' );
			me.set( 25, 0, 25 ); api().sky = 'rain'; await until( () => [ 'Ann', 'Bea', 'Cat' ].every( ( n ) => rep( n ).sheltered === 'under a roof' ), () => 'everybody finds the roof: ' + JSON.stringify( api().people.report() ), 40000 );
			must( ! errors.length, 'no errors: ' + errors.join( ' | ' ) ); return { ok: true, kb: Math.round( html.length / 1024 ) };

		} finally { if ( f ) { URL.revokeObjectURL( f.src ); f.remove(); } }

	} );

}

/** game.after, game.hud without a shell, and the walk that never was one. */
export async function testPeopleHelpers() {

	return stage( async ( { vp, add, run, errors, O } ) => {

		add( person( 'Ann', 0, 0 ) ); await run( `game.fired = 0; game.after( 1.5, () => { game.fired ++; game.after( 0.3, () => { game.second = ( game.second || 0 ) + 1; } ); } ); onFrame( () => { if ( game.playing ) game.hud( { Coins: 3 } ); } );` ); const g = vp.gameApi;
		await wait( 1800 ); must( g.fired === 0, 'nothing happens while building' ); must( ! document.getElementById( 'ghud' ), 'no bar while building' ); vp.play( true ); await wait( 200 ); must( g.fired === 0, 'not at once' ); const t0 = performance.now(); while ( ! g.second && performance.now() - t0 < 8000 ) await wait( 30 ); await wait( 500 ); must( g.fired === 1 && g.second === 1, `once each: ${ g.fired } ${ g.second }` );
		const bar = document.getElementById( 'ghud' ); must( bar && getComputedStyle( bar ).display !== 'none' && /Coins\s*3/.test( bar.textContent ), 'the numbers show without a shell: ' + bar?.outerHTML ); vp.play( false ); must( getComputedStyle( bar ).display === 'none', 'and go away on Stop' );
		vp.play( true ); const t1 = performance.now(); while ( g.fired < 2 && performance.now() - t1 < 8000 ) await wait( 30 ); must( g.fired === 2, 'again in the next game: ' + g.fired ); must( getComputedStyle( bar ).display !== 'none', 'the numbers are back' );
		const was = errors.length; await g.animate( 'Ann', null, { to: [ 3, 0 ] } ); await g.animate( 'Ann', null, { to: [ 3, 0 ] } ); const said = errors.slice( was ); must( said.length === 1 && /null means stand still.*game\.people/.test( said[ 0 ] ), 'a walk without a clip is said once: ' + JSON.stringify( said ) );
		vp.play( false ); document.getElementById( 'ghud' )?.remove(); return { ok: true };

	} );

}

/** The playtest move { meet: "Ann" }, the mode seen from the camera, a chat group put far apart, painted lanes and a pavement over the whole town. */
export async function testMeet() {

	return stage( async ( { vp, add, run, errors, agent, O } ) => {

		const was = { mode: vp.game.mode, note: vp.progress }; vp.game.mode = 'auto'; vp.progress = '# Goal: a street';
		try {

			add( person( 'Ann', 0, 0, 1 ), person( 'Ben', - 14, - 10 ), person( 'Cleo', 14, - 10 ) );
			await run( `let yaw = 0; const dot = document.createElement( 'div' ); dot.id = 'crosshair'; dot.style.cssText = 'position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px'; game.ui.append( dot );
				window.__meetTurn && removeEventListener( 'mousemove', window.__meetTurn ); addEventListener( 'mousemove', window.__meetTurn = ( e ) => { yaw -= ( e.movementX || 0 ) * 0.0022; } );
				onFrame( () => { if ( ! game.playing ) return; const p = byName( 'player' ).position; camera.position.set( p.x, p.y + 1.6, p.z ); camera.rotation.set( 0, yaw, 0 ); } );`, 'move' );
			const made = await run( `await game.people( { Ann: { says: [ 'Hello.' ] }, Ben: { chat: 'corner' }, Cleo: { chat: 'corner' } } );` );
			must( /Ben and Cleo stand 28 m apart/.test( made.people ), 'a group put far apart is not named: ' + made.people );
			const play = async ( steps ) => JSON.parse( ( await agent.byName.game.run( { action: 'playtest', steps } ) ).text );
			let r = await play( [ { wait: 0.5 } ] ); must( r.camera_check?.ok, 'first person is not seen from the camera: ' + JSON.stringify( [ r.camera_check, r.moves.at( - 1 ).camera_problems ] ) ); must( /"meet": "Ann"/.test( r.people_note || '' ), 'nobody met: no word about meet: ' + r.people_note );
			r = await play( [ { meet: 'Ann' } ] ); const met = r.moves.at( - 1 ).met; must( /^Ann greeted the player/.test( met || '' ), 'meet: ' + met );
			const d = vp.camera.getWorldDirection( new THREE.Vector3() ), to = O( 'Ann' ).position.clone().sub( vp.camera.position ).setY( 0 ).normalize(); must( d.dot( to ) > 0.95, 'the player does not look at Ann: ' + d.dot( to ).toFixed( 2 ) );
			let said = ''; try { await play( [ { meet: 'Zoe' } ] ); } catch ( e ) { said = e.message; } must( /nobody named "Zoe".*Ann/.test( said ), 'meet with nobody: ' + said );
			await play( [ { wait: 1 } ] ); must( Math.abs( O( 'Ben' ).position.x + 14 ) < 2 && ! vp.people.all.find( ( p ) => p.name === 'Cleo' ).home.some( ( n, i ) => i === 0 && n > - 11 ), 'the group meets in the middle of the road' );
			vp.play( false ); must( O( 'player' ).position.x === 25, 'Stop does not put the player back' );
			const { findScale } = await import( '/js/scale-check.js' ), { offTheRoad } = await import( '/js/layout.js' ), sizes = await ( await fetch( '/shared/agent-core/sizes.json' ) ).json();
			must( findScale( THREE, { roots: [ box( 'lane_ns_3', 0.25, 0.01, 4, 0, 0, 0 ) ], sizes } ).findings.length === 0, 'a painted lane line is called a road' ); must( findScale( THREE, { roots: [ box( 'road_ns', 1, 0.01, 90, 0, 0, 0 ) ], sizes } ).findings.length === 1, 'a road of 1 m passes' );
			const b = new THREE.Box3( new THREE.Vector3( - 59, 0, - 59 ), new THREE.Vector3( - 25, 90, - 25 ) ); must( offTheRoad( b, [ { name: 'sidewalks', kind: 'plaza', x: 0, z: 0, w: 200, d: 200 }, { name: 'road', kind: 'road', x: 0, z: 0, w: 14, d: 200 } ] ) === null, 'a tower is pushed off a pavement that is the whole town' );
			must( ! errors.length, 'no errors: ' + errors.join( ' | ' ) ); return { ok: true, met };

		} finally { vp.game.mode = was.mode; vp.progress = was.note; removeEventListener( 'mousemove', window.__meetTurn ); }

	} );

}
