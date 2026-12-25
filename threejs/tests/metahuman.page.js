// MetaHuman support, tested with a stick figure made here (nothing of Epic's is in this repository).
//   (await import('/tests/metahuman.page.js')).testMetaHuman()
import * as THREE from 'three';
import { fitMocap, upperBody, faceOf, wear, pickOutfit, personOf, relax, syncMetaHumans, speech, EXPRESSIONS } from '/js/metahuman.js';
import { fitClip } from '/js/assets.js';

const must = ( ok, what ) => { if ( ! ok ) throw new Error( what ); };

// bone: [ parent, x, y, z ] in metres, in the figure's own frame. `arms` 'A' or 'T' is how the arms rest.
export function figure( arms, turned ) {

	const J = { pelvis: [ null, 0, 1, 0 ], spine_01: [ 'pelvis', 0, 1.08, 0 ], spine_02: [ 'spine_01', 0, 1.2, 0 ], spine_03: [ 'spine_02', 0, 1.32, 0 ], spine_04: [ 'spine_03', 0, 1.38, 0 ], spine_05: [ 'spine_04', 0, 1.42, 0 ], neck_01: [ 'spine_05', 0, 1.5, 0 ], neck_02: [ 'neck_01', 0, 1.55, 0 ], head: [ 'neck_02', 0, 1.6, 0 ], FACIAL_L_Eye: [ 'head', 0.03, 1.66, 0.08 ], FACIAL_R_Eye: [ 'head', - 0.03, 1.66, 0.08 ] };
	for ( const [ s, x ] of [ [ '_l', 1 ], [ '_r', - 1 ] ] ) {

		const arm = ( d ) => arms === 'T' ? [ x * ( 0.18 + d ), 1.45, 0 ] : [ x * ( 0.18 + d * 0.7 ), 1.45 - d * 0.71, 0 ];
		Object.assign( J, { [ 'clavicle' + s ]: [ 'spine_05', x * 0.04, 1.45, 0 ], [ 'upperarm' + s ]: [ 'clavicle' + s, ...arm( 0 ) ], [ 'lowerarm' + s ]: [ 'upperarm' + s, ...arm( 0.28 ) ], [ 'hand' + s ]: [ 'lowerarm' + s, ...arm( 0.53 ) ], [ 'middle_01' + s ]: [ 'hand' + s, ...arm( 0.62 ) ], [ 'index_01' + s ]: [ 'hand' + s, ...arm( 0.62 ) ], [ 'pinky_01' + s ]: [ 'hand' + s, ...arm( 0.6 ) ],
			[ 'thigh' + s ]: [ 'pelvis', x * 0.1, 0.95, 0 ], [ 'calf' + s ]: [ 'thigh' + s, x * 0.1, 0.52, 0 ], [ 'foot' + s ]: [ 'calf' + s, x * 0.1, 0.09, 0 ], [ 'ball' + s ]: [ 'foot' + s, x * 0.1, 0.02, 0.13 ] } );
		J[ 'index_01' + s ][ 3 ] += 0.03; J[ 'pinky_01' + s ][ 3 ] -= 0.03;

	}
	const root = new THREE.Group(), at = {}, world = {};
	Object.entries( J ).forEach( ( [ n, [ up, x, y, z ] ], i ) => { // `turned`: every bone gets its own odd axes, as real exports have

		const b = at[ n ] = new THREE.Bone(); b.name = n;
		const q = turned ? new THREE.Quaternion().setFromEuler( new THREE.Euler( i * 0.7, i * 1.1, i * 0.4 ) ) : new THREE.Quaternion(), p = new THREE.Vector3( x, y, z ), u = up && world[ up ];
		world[ n ] = { p, q }; b.position.copy( p ); b.quaternion.copy( q );
		if ( u ) { const inv = u.q.clone().invert(); b.position.sub( u.p ).applyQuaternion( inv ); b.quaternion.premultiply( inv ); }
		( up ? at[ up ] : root ).add( b );

	} );
	root.updateMatrixWorld( true );
	return { root, at };

}

// A tube of skin round the trunk and legs, bound to the nearest bone.
function skin( f, name, part, r, y0, y1, skeleton ) {

	const g = new THREE.CylinderGeometry( r, r, y1 - y0, 16, 24 ); g.translate( 0, ( y0 + y1 ) / 2, 0 );
	const p = g.attributes.position, idx = [], w = [], order = skeleton.bones.map( ( b ) => b.name );
	for ( let i = 0; i < p.count; i ++ ) { const y = p.getY( i ), n = y > 1.35 ? 'spine_05' : y > 1.02 ? 'spine_01' : y > 0.9 ? 'pelvis' : p.getX( i ) > 0 ? 'thigh_l' : 'thigh_r'; idx.push( order.indexOf( n ), 0, 0, 0 ); w.push( 1, 0, 0, 0 ); }
	g.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( idx, 4 ) ); g.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( w, 4 ) );
	const m = new THREE.SkinnedMesh( g, new THREE.MeshStandardMaterial() ); m.name = name; m.userData.part = part; m.bind( skeleton, new THREE.Matrix4() ); return m;

}

export function person() {

	const f = figure( 'A', true ); f.root.userData.metahuman = true;
	const sk = new THREE.Skeleton( Object.values( f.at ) );
	const face = new THREE.Mesh( new THREE.SphereGeometry( 0.1, 8, 6 ), new THREE.MeshStandardMaterial() ); face.userData.part = 'face';
	face.geometry.morphAttributes.position = [ 0, 1, 2, 3, 4 ].map( () => face.geometry.attributes.position.clone() ); face.updateMorphTargets();
	face.morphTargetDictionary = { jawOpen: 0, eyeBlinkLeft: 1, eyeBlinkRight: 2, mouthSmileLeft: 3, mouthSmileRight: 4 };
	f.root.add( skin( f, 'body', 'body', 0.15, 0.02, 1.5, sk ), face );
	const holder = new THREE.Group(); holder.name = 'Someone'; holder.add( f.root );
	return { ...f, holder, node: f.root, face };

}

// The mannequin raises its left arm straight up while walking forward along +X on a floor that rises 5 cm.
function clipFor( man ) {

	const T = [ 0, 0.5, 1, 1.5, 2 ], up = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), Math.PI / 2 ).toArray(), turn = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), Math.PI / 2 ).toArray();
	return new THREE.AnimationClip( 'raise', 2, [ new THREE.QuaternionKeyframeTrack( 'upperarm_l.quaternion', T, T.flatMap( ( t ) => t < 1 ? [ 0, 0, 0, 1 ] : up ) ), new THREE.QuaternionKeyframeTrack( 'pelvis.quaternion', T, T.flatMap( () => turn ) ),
		new THREE.VectorKeyframeTrack( 'pelvis.position', T, T.flatMap( ( t ) => [ t * 1.2 + 0.06 * Math.sin( t * Math.PI * 2 + 0.6 ), 1 + t * 0.025, 0 ] ) ) ] );

}

export async function testMetaHuman() {

	const { vp, tools, agent } = window.panel, out = {};
	const v = ( b ) => b.getWorldPosition( new THREE.Vector3() );

	// clips: another rest pose, other bone axes, another facing, a sloping floor
	const man = figure( 'T', false ), p = person(), clip = fitMocap( clipFor( man ), man.root, p.node );
	vp.scene.add( p.holder );
	const mx = new THREE.AnimationMixer( p.node ); mx.clipAction( clip ).play(); const pose = ( t ) => { mx.setTime( t ); p.holder.updateMatrixWorld( true ); };
	pose( 0 ); const y0 = v( p.at.ball_l ).y; const flat = v( p.at.hand_l ).sub( v( p.at.upperarm_l ) ).normalize();
	must( Math.abs( flat.y ) < 0.02 && flat.x > 0.99, 'at the clip\'s rest the arm should be straight out, it points ' + flat.toArray().map( ( x ) => x.toFixed( 2 ) ) );
	pose( 1.99 ); const arm = v( p.at.hand_l ).sub( v( p.at.upperarm_l ) ).normalize(), y1 = v( p.at.ball_l ).y, went = v( p.at.pelvis );
	must( arm.y > 0.99, 'the raised arm should point up, it points ' + arm.toArray().map( ( x ) => x.toFixed( 2 ) ) );
	must( went.z > 2 && Math.abs( went.x ) < 0.1, 'the walk should go forward (+Z), it went to ' + went.toArray().map( ( x ) => x.toFixed( 2 ) ) );
	must( Math.abs( y0 - 0.02 ) < 0.012 && Math.abs( y1 - 0.02 ) < 0.012, `the feet should stay on the floor: ${ y0.toFixed( 3 ) } and ${ y1.toFixed( 3 ) }` );
	const chest = p.at.spine_01.getWorldQuaternion( new THREE.Quaternion() ); mx.stopAllAction();
	// a gesture: same chest and arm, legs left standing
	relax( p.node ); p.holder.updateMatrixWorld( true ); const foot0 = v( p.at.ball_l ), up = upperBody( clip, p.node );
	must( up.tracks.length && ! up.tracks.some( ( t ) => /pelvis|thigh|calf|foot|ball|root/.test( t.name ) ), 'a gesture has no tracks below the spine' );
	mx.clipAction( up ).play(); pose( 1.99 ); const arm2 = v( p.at.hand_l ).sub( v( p.at.upperarm_l ) ).normalize();
	must( arm2.y > 0.99 && v( p.at.ball_l ).distanceTo( foot0 ) < 1e-4, 'the arm goes up and the foot stays: ' + arm2.y ); must( chest.angleTo( p.at.spine_01.getWorldQuaternion( new THREE.Quaternion() ) ) < 0.02, 'the chest leans as in the clip' );
	mx.stopAllAction(); out.clip = 'ok';

	// on the spot: the even travel goes, the rhythm of the steps stays (MetaHumans only)
	const bones = new Map( Object.entries( p.at ) ), span = ( family ) => { const c = fitClip( clip, { root: p.holder, bones, family }, { inPlace: true } ); const t = c.clip.tracks.find( ( x ) => x.name === 'pelvis.position' ).values, z = [], x = []; for ( let i = 0; i < t.length; i += 3 ) { x.push( t[ i ] ); z.push( t[ i + 2 ] ); } return Math.max( ...z ) - Math.min( ...z ); };
	const mh = span( 'metahuman' ), other = span( 'mannequin' );
	must( mh > 0.03 && mh < 0.4, 'the step rhythm should stay in, range ' + mh ); must( other < 1e-6, 'other characters keep the old way, range ' + other ); out.rhythm = + mh.toFixed( 3 );

	// clothes: the garment moves with the body's own bones, skin well under it is not drawn, and comes back
	relax( p.node ); p.holder.updateMatrixWorld( true );
	const body = p.node.children.find( ( o ) => o.name === 'body' ), all = body.geometry.index.count;
	const load = async ( id ) => { const f = figure( 'A', true ), sk = new THREE.Skeleton( Object.values( f.at ) ), g = new THREE.Group(); g.add( f.root ); f.root.add( id === 'Jeans' ? skin( f, 'jeans', '', 0.17, 0.1, 1.05, sk ) : skin( f, 'top', '', 0.17, 0.95, 1.45, sk ) ); return g; };
	const list = [ { id: 'Crewneckt', slot: 'top', label: 'T-shirt' }, { id: 'Jeans', slot: 'bottom', label: 'jeans' } ];
	await wear( p.node, list, load );
	const worn = []; p.node.traverse( ( o ) => { if ( o.userData.garment ) worn.push( o ); } ); must( worn.length === 2, 'two garments worn, got ' + worn.length );
	const own = new Set( Object.values( p.at ) ); for ( const g of worn ) must( g.skeleton.bones.every( ( b ) => own.has( b ) ), 'a garment must use the body\'s own bones' );
	const dressed = body.geometry.index.count; must( dressed < all * 0.8, `covered skin should not be drawn: ${ dressed } of ${ all }` );
	await wear( p.node, [], load ); must( body.geometry.index.count === all, 'without clothes every triangle is back' ); out.skin = [ all, dressed ];
	const pick = pickOutfit( [ ...list, { id: 'Suit', slot: 'full', label: 'suit' } ], [ 'suit', 'crown' ], [ 'Crewneckt', 'Jeans' ] );
	must( pick.list.map( ( g ) => g.id ).join() === 'Suit' && pick.unknown.join() === 'crown', 'a full outfit replaces the parts; unknown words are named: ' + JSON.stringify( pick ) );

	// face: eases to a smile, blinks by itself, eyes turn to the target
	const f = faceOf( vp, p.node ); f.target = { ...EXPRESSIONS.smile }; f.next = 100; for ( let i = 0; i < 60; i ++ ) f.driver.update( 1 / 60 );
	must( p.face.morphTargetInfluences[ 3 ] > 0.95, 'smile reached ' + p.face.morphTargetInfluences[ 3 ] );
	f.next = 0; let shut = 0; for ( let i = 0; i < 20; i ++ ) { f.driver.update( 1 / 60 ); shut = Math.max( shut, p.face.morphTargetInfluences[ 1 ] ); } must( shut > 0.7 && p.face.morphTargetInfluences[ 1 ] < 0.05, 'a blink closes and opens: ' + shut );
	const eye = () => { p.holder.updateMatrixWorld( true ); return p.at.FACIAL_L_Eye.getWorldQuaternion( new THREE.Quaternion() ); }, e0 = eye(); const spot = new THREE.Object3D(); spot.position.set( 1, 1.66, 2 ); vp.scene.add( spot ); spot.updateMatrixWorld( true ); f.look = spot; f.next = 100; for ( let i = 0; i < 60; i ++ ) f.driver.update( 1 / 60 );
	const looks = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( eye().multiply( e0.invert() ) ); must( looks.x > 0.35 && Math.abs( looks.y ) < 0.1, 'the eyes should turn to the left of the figure: ' + looks.toArray().map( ( x ) => x.toFixed( 2 ) ) );
	// a recorded line: read at the sound's clock, between frames too; silent before it starts and after it ends
	let clock = null, ended = 0; f.target = {}; for ( let i = 0; i < 90; i ++ ) f.driver.update( 1 / 60 );
	f.speech = speech( { fps: 10, curves: { jawOpen: [ 0, 0.8, 0.2, 0 ] } }, () => clock, () => { ended ++; f.speech = null; } ); const jaw = ( t ) => { clock = t; f.driver.update( 1 / 60 ); return p.face.morphTargetInfluences[ 0 ]; };
	const line = [ jaw( null ), jaw( 0.1 ), jaw( 0.15 ), jaw( 0.2 ), jaw( 0.5 ) ]; must( [ 0, 0.8, 0.5, 0.2, 0 ].every( ( w, i ) => Math.abs( line[ i ] - w ) < 0.01 ) && ended === 1 && ! f.speech, 'the jaw follows the line: ' + line ); out.face = 'ok';

	// undo keeps the same person, and does not write them out as text
	p.holder.position.set( 1, 0, 0 ); const snap = vp.snapshot(); must( ! JSON.stringify( snap.json ).includes( 'upperarm_l' ), 'the undo copy should not hold the person' );
	p.holder.position.set( 5, 0, 0 ); vp.scene.remove( p.holder ); await vp.restore( snap );
	must( personOf( vp.scene ) === p.node && p.holder.position.x === 1, 'undo brings the same person back to where they stood' ); out.undo = 'ok';

	// the tool: only while there are MetaHumans; clear errors
	const had = tools.some( ( t ) => t.name === 'metahuman' );
	syncMetaHumans( true, { tools, agent, vp } ); syncMetaHumans( true, { tools, agent, vp } ); must( tools.filter( ( t ) => t.name === 'metahuman' ).length === 1 && agent.byName.metahuman, 'one tool, known to the agent' );
	const run = ( a ) => agent.byName.metahuman.run( a ).then( ( r ) => JSON.parse( r.text ), ( e ) => e.message );
	must( ( await run( { character: 'Someone', expression: 'smile' } ) ).expression === 'smile', 'set an expression' );
	must( /not a MetaHuman.*Someone/.test( await run( { character: 'Nobody', expression: 'smile' } ) ), 'names who is there' );
	must( /no recorded lines/.test( await run( { character: 'Someone', say: 'hello' } ) ), 'says plainly that there are no lines' );
	// taking turns: a line given `after` waits for the one before it, and a newer line replaces one that waits
	const realSay = vp.say, spoke = []; let finish; vp.say = async ( r, l ) => { spoke.push( l ); vp.lines.set( r, Promise.resolve() ); }; const settle = () => new Promise( ( ok ) => setTimeout( ok, 20 ) );
	try {

		vp.lines.set( p.holder, new Promise( ( ok ) => { finish = ok; } ) ); const wait = vp.afterLine( 'Someone' ), guest = new THREE.Group(); vp.scene.add( guest );
		vp.sayAfter( guest, 'old', wait ); vp.sayAfter( guest, 'answer', wait ); await settle(); must( ! spoke.length, 'the answer waits for the line before it' );
		finish(); await settle(); must( spoke.join() === 'answer', 'then only the newest answer is said: ' + spoke ); vp.scene.remove( guest ); vp.lines.delete( p.holder );
		must( vp.afterLine( 'Someone' ) === null, 'nothing to wait for when nobody speaks' ); let e = ''; try { vp.afterLine( 'Nobody' ); } catch ( x ) { e = x.message; } must( /no MetaHuman named "Nobody"/.test( e ), 'names a missing speaker' ); out.turns = 'ok';

	} finally { vp.say = realSay; }
	// facing: the body turns to the other one, wherever they stand; code that sets degrees is pointed out
	const other2 = new THREE.Group(); other2.name = 'Guest'; vp.scene.add( other2 ); other2.position.set( p.holder.position.x - 2, 0, 0 ); other2.updateMatrixWorld( true );
	const fr = await run( { character: 'Someone', face: 'Guest' } ), ahead = new THREE.Vector3( 0, 0, 1 ).applyQuaternion( p.holder.quaternion ); must( fr.facing === 'Guest' && ahead.x < - 0.999, 'faces the guest: ' + JSON.stringify( fr ) );
	must( /object named "Nobody" to face/.test( await run( { character: 'Someone', face: 'Nobody' } ) ), 'names a missing target' );
	const js = async ( code ) => JSON.parse( ( await agent.byName.run_js.run( { code } ) ).text );
	must( /Guest/.test( ( await js( 'byName("Guest").rotation.y = 90' ) ).check_rotation || '' ), 'degrees in code are pointed out' ); must( ! ( await js( 'byName("Guest").rotation.y = Math.PI / 2' ) ).check_rotation, 'radians are fine' );
	vp.scene.remove( other2 ); p.holder.rotation.set( 0, 0, 0 ); out.facing = 'ok';
	must( agent.runTags().metahuman === true, 'a run with a MetaHuman is tagged, so it cannot be shared' );
	const share = await fetch( '/api/share', { method: 'POST', body: JSON.stringify( { runs: [ { metahuman: true } ] } ) } ); must( share.status === 403, 'the server refuses to share it: ' + share.status );
	// the run that brings a person in is tagged while it runs, and the server also refuses an untagged run that names one
	const rec = { rounds: [] }; agent.log.push( rec ); vp.onPerson(); agent.log.pop(); must( rec.metahuman === true, 'the run that adds a person is tagged' );
	const sly = await fetch( '/api/share', { method: 'POST', body: JSON.stringify( { runs: [ { rounds: [ { args: 'metahuman:Someone' } ] } ] } ) } ); must( sly.status === 403, 'refused by its content too: ' + sly.status );
	// model tests: no people, no tool
	vp.testing = true; const real = window.fetch; let asked = null; window.fetch = ( u, o ) => { if ( String( u ).endsWith( '/api/assets' ) ) return Promise.resolve( new Response( JSON.stringify( { metahumans: 3 } ) ) ); if ( String( u ).endsWith( '/search' ) ) asked = JSON.parse( o.body ); return real( u, o ); };
	try {

		await window.panel.refreshMetaHumans(); must( ! agent.byName.metahuman, 'no tool in a model test' );
		await agent.byName.search_assets.run( { kind: 'model', query: 'person' } ); must( asked?.people === false, 'the search leaves people out in a model test' );
		must( /not available in model tests/.test( await agent.byName.add_asset.run( { id: 'metahuman:Someone' } ).then( () => '', ( e ) => e.message ) ), 'adding one is refused in a model test' );
		vp.testing = false; await window.panel.refreshMetaHumans(); must( agent.byName.metahuman, 'the tool is back after the test' );

	} finally { window.fetch = real; vp.testing = false; }
	syncMetaHumans( had, { tools, agent, vp } ); must( tools.some( ( t ) => t.name === 'metahuman' ) === had, 'the tool goes away again' );
	vp.scene.remove( p.holder, spot ); must( ! agent.runTags().metahuman, 'no tag without one' );
	return { ok: true, ...out };

}
