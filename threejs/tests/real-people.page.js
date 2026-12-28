// game.realPerson: realistic people from plain words. Made, dressed, walking, carrying, saved, undone and exported.
//   node harness/run.mjs --gpu --eval "(await import('/tests/real-people.page.js')).testRealPerson()"
import { runCode } from '/js/tools.js';
import { buildStandaloneHTML } from '/js/export.js';
import { understand, FILES, clothesFiles, CLOTHES } from '/js/real-people.js';
import { loadBodies } from '/js/real-person.js';

const fail = ( m, x ) => { throw new Error( m + ( x === undefined ? '' : ': ' + JSON.stringify( x ) ) ); }, stage = `const ground = new THREE.Mesh( new THREE.CircleGeometry( 9, 48 ), new THREE.MeshStandardMaterial( { color: '#6f7a86', roughness: 1 } ) ); ground.rotation.x = -Math.PI / 2; ground.name = 'Ground'; ground.receiveShadow = true; scene.add( ground ); const sun = new THREE.DirectionalLight( '#fff1dd', 2.6 ); sun.name = 'Sun'; sun.position.set( 3, 5, 4 ); sun.castShadow = true; sun.shadow.mapSize.set( 2048, 2048 ); sun.shadow.bias = -0.0004; scene.add( sun );`;
const frames = ( n ) => new Promise( ( r ) => { const f = () => ( n -- > 0 ? requestAnimationFrame( f ) : r() ); f(); } );

export async function testRealWords() { // the settings, without making anybody

	const T = ( o ) => understand( o, [] ), bad = ( o, ...words ) => { let m = ''; try { T( o ); } catch ( e ) { m = e.message; } for ( const w of words ) if ( ! m.includes( w ) ) fail( `${ JSON.stringify( o ) } must be refused with "${ w }"`, m ); };
	let q = T( { name: 'A', sex: 'man', age: 54, build: 'fat', ancestry: 'Middle Eastern', skin: 'olive', eyes: 'green', hair: 'receding grey', moustache: true, clothes: 'chef', mood: 'tired', at: [ 1, 2 ], rotY: 1 } );
	if ( q.make.sex !== 'male' || q.make.build !== 'heavy' || ! q.make.ancestry.middle_eastern || q.make.hair.style !== 'receding' || ! ( q.make.hair.grey > 0.5 ) || ! q.make.apron || q.make.moustache !== 0.7 || q.mood !== 'tired' || q.at.join() !== '1,,2' ) fail( 'words were not understood', q );
	for ( const [ h, style, grey ] of [ [ 'short grey', 'crop', 0.8 ], [ 'long blonde hair', 'long' ], [ 'curly', 'curly' ], [ 'shaved', 'buzz' ], [ 'swept back, dark brown', 'swept_back' ], [ 'bald', 'bald' ], [ 'white bob', 'bob', 1 ] ] ) { const m = T( { hair: h } ).make.hair; if ( m.style !== style || ( grey && m.grey !== grey ) ) fail( `hair "${ h }"`, m ); }
	{ const m = T( { hair: { style: 'short', color: 'white' }, mood: 'Grumpy' } ); if ( m.make.hair.style !== 'crop' || m.make.hair.grey !== 1 || m.mood !== 'angry' ) fail( 'looser words', m ); if ( T( { hair: { style: 'short grey' } } ).make.hair.grey !== 0.8 ) fail( 'a colour inside hair.style' ); }
	for ( const c of Object.keys( CLOTHES ) ) for ( const sex of [ 'male', 'female' ] ) if ( ! T( { clothes: c, sex } ).make.wear ) fail( 'clothes ' + c );
	if ( JSON.stringify( T( { name: 'Bo' } ) ) !== JSON.stringify( T( { name: 'Bo' } ) ) ) fail( 'the same name must give the same person' ); if ( T( { name: 'Bo' } ).make.seed === T( { name: 'Bob' } ).make.seed ) fail( 'another name must give another face' );
	bad( { age: 12 }, 'age must be a number from 18 to 95' ); bad( { clothes: 'armour', mood: 'hungry' }, 'clothes must be one of', 'mood must be one of' ); bad( { sex: 'x' }, 'sex' ); bad( { hair: 'mohawk' }, 'mohawk', 'Styles' ); bad( { height: 3 }, 'height' ); bad( { at: 4 }, 'at must be' ); bad( { shoes: false }, 'bare feet' ); bad( { skin: 'blurple' }, 'skin' ); bad( { top: 'nocolour' }, 'top' ); bad( { ancestry: { martian: 1 } }, 'ancestry' );
	const styleOf = ( o ) => understand( { name: 'x', ...o } ).make.hair; if ( styleOf( { sex: 'female', hair: 'short grey' } ).style !== 'pixie' || styleOf( { sex: 'male', hair: 'short grey' } ).style !== 'crop' || styleOf( { hair: 'neat dark hair' } ).color !== styleOf( { hair: 'dark brown' } ).color || styleOf( { hair: 'short dark grey' } ).grey !== 0.8 || ! ( styleOf( { hair: 'salt and pepper' } ).grey > 0 ) ) fail( 'hair in plain words' );
	const notes = []; understand( { hat: 1, hair: { colour: '#fff' }, clothes: { outfit: 'suit', tie: 1 } }, notes ); if ( notes.length !== 3 ) fail( 'settings that do nothing must be named', notes );
	const { meta } = await loadBodies(); for ( const [ dir, l ] of [ [ 'gnm', FILES.gnm ], [ 'makehuman', [ ...FILES.makehuman, ...clothesFiles( meta ) ] ] ] ) for ( const f of l ) { const r = await fetch( `/vendor/${ dir }/${ f }`, { method: 'HEAD' } ); if ( ! r.ok ) fail( `an exported game would miss ${ dir }/${ f }` ); }
	for ( const d of [ 'gnm', 'makehuman' ] ) if ( ! ( await fetch( `/vendor/${ d }/NOTICE.md` ) ).ok ) fail( 'licence note missing in ' + d );
	return 'ok';

}

export async function testRealPerson() {

	const vp = window.__vp, THREE = vp.THREE, P = vp.realPeople, scene = vp.scene, v = new THREE.Vector3(); vp.clear(); await runCode( vp, stage );
	const code = `const cook = game.realPerson( { name: 'Cook', sex: 'male', age: 54, clothes: 'cook', mood: 'tired', at: [ -1, 0 ] } ); cook.walk( [ [ -1, 2 ], [ -1, -2 ] ] ); game.cook = cook;
const pan = new THREE.Mesh( new THREE.SphereGeometry( 0.05 ), new THREE.MeshStandardMaterial() ); pan.name = 'Pan'; cook.attach( 'HandR', pan );`;
	vp.game.scripts.set( 'folk', code ); await runCode( vp, code, undefined, 'folk' ); if ( ! scene.getObjectByName( 'Cook' ) ) fail( 'the person must have a place in the scene at once' );
	await runCode( vp, `const ann = await game.realPerson( { name: 'Ann', sex: 'female', age: 31, clothes: 'casual', at: [ 1, 0 ], detail: 0.4 } ); if ( ! ann.body ) throw new Error( 'await must wait for the body' ); if ( ann.then ) throw new Error( 'await gave something to wait for again' ); game.ann = ann; const hat = new THREE.Mesh( new THREE.CylinderGeometry( 0.1, 0.1, 0.1 ), new THREE.MeshStandardMaterial() ); hat.name = 'Hat'; ann.attach( 'Head', hat, [ 0, 0.05, 0 ] );` ); await P.done();
	const { cook, ann } = vp.gameApi, knee = ( p ) => p.bones.LeftLeg.quaternion.toArray().map( ( x ) => x.toFixed( 3 ) ).join(); if ( ! cook.body || ! ann.body ) fail( 'nobody came' );

	// the walk: it goes on by itself, and p.speed alone moves the legs
	const z = cook.object.position.z; for ( let i = 0; i < 12 && Math.abs( cook.object.position.z - z ) < 0.05; i ++ ) await frames( 40 ); if ( Math.abs( cook.object.position.z - z ) < 0.05 ) fail( 'walk() did not move the cook', cook.object.position.z - z );
	if ( cook.speed < 1 || ! cook.walking || ann.walking ) fail( 'a walking person must say so', [ cook.speed, cook.walking, ann.walking ] );
	const k0 = knee( ann ); await frames( 5 ); ann.speed = 1.4; if ( ann.speed !== 1.4 ) fail( 'speed is not kept' ); for ( let i = 0; i < 20; i ++ ) ann.update( 1 / 60 ); if ( knee( ann ) === k0 ) fail( 'p.speed does not move the legs' ); if ( Math.abs( ann.object.position.z ) > 1e-6 ) fail( 'update without forward must leave the place alone' ); ann.update( 0.1, { forward: true } ); if ( ann.object.position.z < 0.05 ) fail( 'forward' ); ann.speed = 0;
	// carried things
	const hat = scene.getObjectByName( 'Hat' ), pan = scene.getObjectByName( 'Pan' ); hat.getWorldPosition( v ); if ( Math.abs( v.y - ann.height - 0.05 ) > 0.04 ) fail( 'the hat is not on the head', [ v.y, ann.height ] ); pan.getWorldPosition( v ); const hand = cook.bones.RightHand.getWorldPosition( new THREE.Vector3() ); if ( v.distanceTo( hand ) > 0.13 ) fail( 'the pan is not in the hand', v.distanceTo( hand ) );
	if ( Math.abs( hat.position.y - 0.05 ) > 1e-6 ) fail( 'thing.position must stay the numbers of attach', hat.position.toArray() ); hat.position.y = 0.15; hat.getWorldPosition( v ); if ( Math.abs( v.y - ann.height - 0.15 ) > 0.04 ) fail( 'moving a hat afterwards', v.y - ann.height ); hat.position.y = 0.05;
	// arms: the torch in the hand points ahead, the tray lies level, also after loading again
	const palm = ( n, s ) => vp.realPeople.get( n ).bones[ s + 'Hand' ].getWorldPosition( new THREE.Vector3() ), low = palm( 'Ann', 'Right' ).y; let nono = null; try { ann.arms( 'juggle' ); } catch ( e ) { nono = e.message; } if ( ! /hold/.test( nono ?? '' ) ) fail( 'a wrong arm pose must name the right ones', nono );
	const rod = new THREE.Group(); ann.object.rotation.y = 0.7; ann.attach( 'HandR', rod ); ann.arms( 'upright' ); for ( let i = 0; i < 40; i ++ ) ann.update( 1 / 60 ); if ( palm( 'Ann', 'Right' ).y < low + 0.12 || Math.abs( palm( 'Ann', 'Left' ).y - low ) > 0.05 ) fail( 'arms( upright ) lifts the right hand only', [ low, palm( 'Ann', 'Right' ).y, palm( 'Ann', 'Left' ).y ] );
	const tilt = new THREE.Vector3( 0, 1, 0 ).applyQuaternion( rod.getWorldQuaternion( new THREE.Quaternion() ) ).y; if ( tilt < 0.985 ) fail( 'what the hand holds must stand upright', tilt ); if ( ann.object.userData.realPerson.arms.R !== 'upright' ) fail( 'the arm pose is not saved' ); rod.removeFromParent(); ann.arms( 'down' ); ann.object.rotation.y = 0; for ( let i = 0; i < 40; i ++ ) ann.update( 1 / 60 );
	// measuring, as the tools do
	const box = new THREE.Box3().setFromObject( ann.object ).getSize( new THREE.Vector3() ); if ( box.y < 1.5 || box.y > 2 || box.x > 1.1 ) fail( 'measured size', box.toArray() );

	// saving: settings only, then the same people again
	const t0 = performance.now(), snap = vp.snapshot(), took = performance.now() - t0, size = JSON.stringify( snap.json ).length; if ( size > 60000 ) fail( 'a saved scene must hold settings, not meshes', size ); if ( ! ann.body.parts.face.parent || ! scene.getObjectByName( 'Hat' ) ) fail( 'saving took somebody apart' );
	const body = ann.body; await vp.restore( snap ); const g = scene.getObjectByName( 'Ann' ); if ( ! g || g.children.length < 3 ) fail( 'Ann did not come back' ); if ( P.get( 'Ann' ).body !== body ) fail( 'undo must not make the same body again' ); { const h = scene.getObjectByName( 'Hat' ); if ( ! h || h.parent?.name !== 'Ann_Head' || h.parent.parent?.name !== 'mixamorigHead' ) fail( 'the hat did not come back', [ h?.parent?.name, h?.parent?.parent?.name ] ); } // a thing hangs in its own holder on the bone, so its position stays the numbers of attach
	await runCode( vp, code, undefined, 'folk' ); await P.done(); let pans = 0, cooks = 0; scene.traverse( ( o ) => { if ( o.name === 'Pan' ) pans ++; if ( o.name === 'Cook' ) cooks ++; } ); if ( pans !== 1 || cooks !== 1 ) fail( 'running the script again doubled something', [ pans, cooks ] );
	// a model that takes somebody apart and asks for them again gets them back; the checks see one thing, not 60 bones
	await runCode( vp, `const o = byName( 'Cook' ); o.traverse( ( c ) => c.scale.set( 1.3, 1.3, 1.3 ) ); for ( const c of [ ...o.children ] ) o.remove( c ); scene.remove( o );` ); await runCode( vp, code, undefined, 'folk' ); await P.done(); const again = scene.getObjectByName( 'Cook' ); if ( ! again || ! P.get( 'Cook' ).body.parts.face.parent || again.getObjectByName( 'mixamorigHead' ).scale.x !== 1 ) fail( 'the cook did not come back whole' );
	{ const { sceneSummary } = await import( '/js/tools.js' ), n = sceneSummary( vp ).objects.map( ( o ) => o.name ); if ( n.some( ( x ) => /mixamorig|_face/.test( x ) ) || ! n.includes( 'Cook' ) ) fail( 'the list of the scene shows the inside of people', n ); const { familyOf } = await import( '/js/assets.js' ); if ( familyOf( scene.getObjectByName( 'Cook' ) ) !== 'real' ) fail( 'library clips must not be tried on them' ); }
	// a change of the same person, and a wrong setting
	await runCode( vp, `game.realPerson( { name: 'Ann', age: 70, clothes: 'suit' } )` ); await P.done(); if ( P.get( 'Ann' ).body === body || body.parts.face.parent ) fail( 'the old body stayed' );
	let m = ''; try { await runCode( vp, `game.realPerson( { name: 'X', age: 9 } )` ); } catch ( e ) { m = e.message; } if ( ! /18 to 95/.test( m ) ) fail( 'a wrong age must be refused', m );

	// the exported game: one from a script, one from the scene
	const html = await buildStandaloneHTML( vp, { title: 'folk' } ), mb = html.length / 1e6; for ( const w of [ 'GNM Head', 'Apache License', 'MakeHuman', 'id="credits"' ] ) if ( ! html.includes( w ) ) fail( 'the game does not name ' + w );
	const f = document.createElement( 'iframe' ); f.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:360px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.body.append( f ); const t1 = performance.now(); let G; const errors = [];
	while ( performance.now() - t1 < 60000 ) { await new Promise( ( r ) => setTimeout( r, 200 ) ); G = f.contentWindow.__game; if ( G?.api?.realPerson?.get( 'Cook' )?.body && G.api.realPerson.get( 'Ann' )?.body && ! f.contentDocument.getElementById( 'peopleWait' ) ) break; }
	const c = G?.api?.realPerson?.get( 'Cook' ); if ( ! c?.body || ! G.api.realPerson.get( 'Ann' )?.body ) fail( 'nobody in the exported game', errors ); const start = ( performance.now() - t1 ) / 1000, c0 = c.object.position.z; await new Promise( ( r ) => setTimeout( r, 700 ) ); if ( Math.abs( c.object.position.z - c0 ) < 0.05 ) fail( 'the cook stands still in the exported game' ); f.remove();
	return { ok: true, saved_kb: Math.round( size / 1000 ), save_ms: Math.round( took ), game_mb: + mb.toFixed( 1 ), game_start_s: + start.toFixed( 1 ) };

}

/** For looking at: people from a few words, as a game shows them. */
export async function cast( list = CAST, { near = false } = {} ) {

	const vp = window.__vp; vp.clear(); await runCode( vp, stage ); const n = list.length; for ( const [ i, o ] of list.entries() ) await runCode( vp, `game.realPerson( { ...${ JSON.stringify( o ) }, name: 'P${ i }', at: [ ${ ( i - ( n - 1 ) / 2 ) * 1.0 }, 0 ] } )` ); await vp.realPeople.done(); await frames( 3 );
	if ( ! near ) return vp.captureViews( [ { x: 0, y: 0, w: 1800, h: 700, position: [ 0, 1.3, n * 0.95 ], target: [ 0, 0.9, 0 ] } ], { width: 1800, height: 700, quality: 0.92 } );
	return vp.captureViews( list.map( ( o, i ) => { const x = ( i - ( n - 1 ) / 2 ) * 1.0, y = vp.realPeople.get( 'P' + i ).height - 0.13; return { x: i * Math.floor( 1800 / n ), y: 0, w: Math.floor( 1800 / n ), h: 420, position: [ x + 0.25, y + 0.03, 0.85 ], target: [ x, y - 0.02, 0 ] }; } ), { width: 1800, height: 420, quality: 0.92 } );

}
export const CAST = [ { sex: 'male', age: 54, clothes: 'cook', mood: 'tired', build: 'heavy' }, { sex: 'female', age: 29, clothes: 'nurse', mood: 'smile' }, { sex: 'male', age: 71, clothes: 'farmer', hair: 'white', beard: true }, { sex: 'female', age: 45, clothes: 'suit' }, { sex: 'male', age: 24, clothes: 'sport', build: 'athletic', ancestry: 'black' }, { sex: 'female', age: 66, clothes: 'skirt', hair: 'grey bob', ancestry: 'asian' }, { sex: 'male', age: 38, clothes: 'mechanic', ancestry: 'middle eastern', beard: 0.4 } ];

/** How long a picture takes with n people walking in it, how much is drawn, and how long they take to make. */
export async function speed( n = 5, { dist = 5, seconds = 2 } = {} ) {

	const vp = window.__vp, R = vp.renderer; vp.clear(); await runCode( vp, stage ); const gl = R.getContext(), px = new Uint8Array( 4 ), measure = async () => { const t = []; for ( let i = 0; i < 40; i ++ ) { const t0 = performance.now(); vp.realPeople.tick( 1 / 60 ); vp.realPeople.near( R.domElement.height ); const t1 = performance.now(); R.render( vp.scene, vp.camera ); gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px ); t.push( [ performance.now() - t0, t1 - t0 ] ); await new Promise( ( r ) => setTimeout( r ) ); } t.sort( ( a, b ) => a[ 0 ] - b[ 0 ] ); return [ + t[ 20 ][ 0 ].toFixed( 2 ), + t[ 36 ][ 0 ].toFixed( 2 ), + t[ 20 ][ 1 ].toFixed( 2 ) ]; };
	vp.camera.position.set( 0, 1.6, dist ); vp.controls.target.set( 0, 1.2, 0 ); vp.controls.update(); await frames( 2 ); const none = await measure(), t0 = performance.now(); void seconds;
	for ( let i = 0; i < n; i ++ ) await runCode( vp, `game.realPerson( { name: 'S${ i }', at: [ ${ ( i % 5 - 2 ) * 0.8 }, ${ - Math.floor( i / 5 ) * 1.2 } ], clothes: ${ JSON.stringify( Object.keys( CLOTHES )[ i % 16 ] ) } } ).walk( [ [ ${ ( i % 5 - 2 ) * 0.8 }, ${ 1 - Math.floor( i / 5 ) * 1.2 } ], [ ${ ( i % 5 - 2 ) * 0.8 }, ${ - 1 - Math.floor( i / 5 ) * 1.2 } ] ] )` ); await vp.realPeople.done(); const made = performance.now() - t0; await frames( 3 );
	const t1 = performance.now(); vp.snapshot(); const snap = performance.now() - t1, all = await measure(); return { people: n, size: [ R.domElement.width, R.domElement.height ], empty_ms: none, with_ms: all, note: 'middle, slow, own work', triangles: R.info.render.triangles, calls: R.info.render.calls, make_s: + ( made / 1000 / n ).toFixed( 2 ), save_ms: Math.round( snap ), memory: R.info.memory };

}

/** A small game file with n people in it, for trying on a tablet. */
export async function game( n = 3 ) {

	const vp = window.__vp; vp.clear(); await runCode( vp, stage ); const code = Array.from( { length: n }, ( _, i ) => `game.realPerson( { ...${ JSON.stringify( CAST[ i % CAST.length ] ) }, name: 'P${ i }', at: [ ${ ( i % 5 - ( Math.min( n, 5 ) - 1 ) / 2 ) * 0.8 }, ${ - Math.floor( i / 5 ) } ] } ).walk( [ [ ${ ( i % 5 - ( Math.min( n, 5 ) - 1 ) / 2 ) * 0.8 }, ${ 1 - Math.floor( i / 5 ) } ], [ ${ ( i % 5 - ( Math.min( n, 5 ) - 1 ) / 2 ) * 0.8 }, ${ - 1 - Math.floor( i / 5 ) } ] ] );` ).join( '\n' ) + `\ncamera.position.set( 0, 1.6, 4.2 ); camera.lookAt( 0, 1, 0 );`;
	vp.game.scripts.set( 'folk', code ); await runCode( vp, code, undefined, 'folk' ); await vp.realPeople.done(); return buildStandaloneHTML( vp, { title: 'people' } );

}

/** A picture to show: the cast under the realistic look. */
export async function poster() {

	const vp = window.__vp; vp.clear(); await runCode( vp, `const ground = new THREE.Mesh( new THREE.CircleGeometry( 60, 64 ), new THREE.MeshStandardMaterial( { color: '#77756c', roughness: 0.95 } ) ); ground.rotation.x = -Math.PI / 2; ground.name = 'Ground'; ground.receiveShadow = true; scene.add( ground ); await game.look( 'real', { hour: 16 } );` );
	for ( const [ i, o ] of CAST.entries() ) await runCode( vp, `game.realPerson( { ...${ JSON.stringify( o ) }, name: 'P${ i }', arms: '${ [ 'hips', 'wave', 'down', 'talk', 'point', 'down', 'hips' ][ i ] }', at: [ ${ ( i - 3 ) * 0.88 }, ${ i % 2 ? - 0.5 : 0 } ], rotY: ${ ( 3 - i ) * 0.08 } } )` ); await vp.realPeople.done(); await frames( 90 ); const h = ( i ) => vp.realPeople.get( 'P' + i ).height;
	const T = [ { x: 0, y: 0, w: 1800, h: 760, position: [ 0.3, 1.35, 3.6 ], target: [ 0, 0.95, 0 ] }, ...[ 0, 1, 2, 5 ].map( ( i, k ) => { const x = ( i - 3 ) * 0.88, z = i % 2 ? - 0.5 : 0, y = h( i ) - 0.13; return { x: k * 450, y: 760, w: 450, h: 440, position: [ x + 0.2, y + 0.02, z + 0.68 ], target: [ x, y - 0.01, z ] }; } ) ]; return vp.captureViews( T, { width: 1800, height: 1200, quality: 0.92 } );

}

/** Every arm pose, with a torch in the hand or a tray on the hands. side: seen from there, in degrees. */
export async function armSheet( side = 25, more = {}, still = 1.2 ) {

	const vp = window.__vp, W = [ 'hold', 'carry', 'upright', 'raise', 'wave', 'point', 'hips', 'down' ], n = W.length; vp.clear(); await runCode( vp, stage );
	for ( const [ i, w ] of W.entries() ) await runCode( vp, `const p = game.realPerson( { name: 'A${ i }', clothes: ${ JSON.stringify( [ 'guard', 'waiter', 'suit', 'casual', 'sweater', 'office', 'overalls', 'sport' ][ i ] ) }, sex: ${ i % 2 ? "'female'" : "'male'" }, ...${ JSON.stringify( more ) }, arms: '${ w }', at: [ ${ ( i - ( n - 1 ) / 2 ) * 2 }, 0 ] } );
		if ( [ 'hold', 'upright', 'down' ].includes( '${ w }' ) ) { const t = new THREE.Group(); const b = new THREE.Mesh( new THREE.CylinderGeometry( 0.016, 0.016, 0.2 ), new THREE.MeshStandardMaterial( { color: '#c33' } ) ); if ( '${ w }' !== 'upright' ) { b.rotation.x = Math.PI / 2; b.position.z = 0.05; } t.add( b ); p.attach( 'HandR', t ); }
		if ( '${ w }' === 'carry' ) { const t = new THREE.Mesh( new THREE.BoxGeometry( 0.45, 0.02, 0.3 ), new THREE.MeshStandardMaterial( { color: '#a63' } ) ); p.attach( 'HandR', t, [ 0.2, 0.012, 0.02 ] ); }` );
	await vp.realPeople.done(); vp.realPeople.tick( 0.1 ); for ( let t = 0; t < still; t += 0.1 ) vp.realPeople.tick( 0.1 ); const a = side * Math.PI / 180;
	return vp.captureViews( W.map( ( w, i ) => { const x = ( i - ( n - 1 ) / 2 ) * 2; return { x: ( i % 4 ) * 450, y: Math.floor( i / 4 ) * 520, w: 450, h: 520, position: [ x + Math.sin( a ) * 2.6, 1.35, Math.cos( a ) * 2.6 ], target: [ x, 1.12, 0 ] }; } ), { width: 1800, height: 1040, quality: 0.92 } );

}

/** Close-ups after armSheet( ... ): the right hand that holds a torch and the one that points, and the straps of the apron from three sides. */
export async function armClose( more = {} ) {

	const THREE = await import( 'three' ); await armSheet( 25, more ); const vp = window.__vp, v = new THREE.Vector3(), views = [], add = ( n, bone, dx, dy, dz ) => { vp.realPeople.get( n ).bones[ bone ].getWorldPosition( v ); const i = views.length; views.push( { x: i % 4 * 450, y: Math.floor( i / 4 ) * 450, w: 450, h: 450, position: [ v.x + dx, v.y + dy, v.z + dz ], target: v.toArray() } ); };
	add( 'A0', 'RightHand', - 0.35, 0.12, 0.25 ); add( 'A0', 'RightHand', 0.35, 0.15, 0.25 ); add( 'A2', 'RightHand', - 0.35, 0.12, 0.25 ); add( 'A1', 'LeftHand', 0.35, 0.25, 0.3 ); add( 'A1', 'Spine2', 0.1, 0.1, 0.7 ); add( 'A1', 'Spine2', 0.65, 0.2, 0.3 ); add( 'A1', 'Spine2', - 0.3, 0.3, - 0.65 ); add( 'A3', 'RightArm', - 0.3, 0.1, 0.6 );
	return vp.captureViews( views, { width: 1800, height: 900, quality: 0.92 } );

}

/** Hats made as the guide says, on every hair style: they must sit, not float and not sink. */
export async function hats() {

	const vp = window.__vp, S = [ [ 'male', 'crop' ], [ 'male', 'bald' ], [ 'female', 'pixie' ], [ 'female', 'bob' ], [ 'male', 'swept_back' ], [ 'female', 'curly' ], [ 'male', 'side_part' ], [ 'male', 'buzz' ] ], n = S.length; vp.clear(); await runCode( vp, stage );
	for ( const [ i, [ sex, hair ] ] of S.entries() ) await runCode( vp, `const p = game.realPerson( { name: 'H${ i }', sex: '${ sex }', hair: '${ hair }', at: [ ${ i }, 0 ] } ), hat = new THREE.Group(), m = new THREE.MeshStandardMaterial( { color: '#24407a', side: THREE.DoubleSide } ); const c = new THREE.Mesh( new THREE.CylinderGeometry( 0.1, 0.105, 0.1, 32 ), m ); c.position.y = 0.05; const b = new THREE.Mesh( new THREE.RingGeometry( 0.1, 0.15, 32 ), m ); b.rotation.x = -Math.PI / 2; hat.add( c, b ); p.attach( 'Head', hat, [ 0, -0.07, 0 ] );` );
	await vp.realPeople.done(); await frames( 3 ); return vp.captureViews( S.map( ( s, i ) => { const y = vp.realPeople.get( 'H' + i ).height - 0.08; return { x: i % 4 * 450, y: Math.floor( i / 4 ) * 420, w: 450, h: 420, position: [ i + 0.45, y + 0.12, 0.6 ], target: [ i, y, 0 ] }; } ), { width: 1800, height: 840, quality: 0.92 } );

}
