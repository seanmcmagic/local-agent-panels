// Auto-framing against real scenes: replays the tool calls of Claude's lighthouse runs (2026-12-20, tests/fixtures)
// and checks that the final framed picture stays inside the sky dome and shows the island, not a coloured disc.
//   node harness/run.mjs --eval "(await import('/tests/framing.page.js')).testSkyDomeFraming()"
import { buildTools } from '/js/tools.js';

async function replay( vp, file ) {

	const tools = buildTools( vp, {} ), byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	const calls = await ( await fetch( file, { cache: 'no-store' } ) ).json();
	vp.clear();
	for ( const c of calls ) if ( c.name === 'run_js' ) await byName.run_js.run( c.args );
	vp.effects.follow = false;

}

export async function testSkyDomeFraming( runs = [ 1, 2, 3, 4 ] ) {

	const vp = window.__vp, out = {};
	let ok = true;
	for ( const r of runs ) {

		await replay( vp, `/tests/fixtures/opus-lighthouse-${ r }.calls.json` );
		vp.camera.position.set( 30, 12, 35 ); vp.controls.target.set( 0, 4, 0 ); vp.controls.update();
		vp.frame(); vp.finishPops?.();
		const dome = vp.scene.children.find( ( o ) => o.isMesh && [].concat( o.material ).every( ( m ) => m.side === vp.THREE.BackSide ) );
		const domeR = dome ? new vp.THREE.Box3().setFromObject( dome ).getSize( new vp.THREE.Vector3() ).x / 2 : null;
		const dist = + vp.camera.position.length().toFixed( 1 );
		const inside = domeR == null || dist < domeR * 0.9;
		// the island (everything within 40 m of the origin) must take a fair share of the picture
		const near = vp.scene.children.filter( ( o ) => o.isMesh && o !== dome && new vp.THREE.Box3().setFromObject( o ).distanceToPoint( new vp.THREE.Vector3() ) < 40 );
		const box = new vp.THREE.Box3(); near.forEach( ( o ) => box.expandByObject( o ) );
		const pts = []; for ( let i = 0; i < 8; i ++ ) pts.push( new vp.THREE.Vector3( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).project( vp.camera ) );
		const cl = ( v ) => Math.max( - 1, Math.min( 1, v ) );
		const xs = pts.map( ( p ) => cl( p.x ) ), ys = pts.map( ( p ) => cl( p.y ) );
		const w = ( Math.max( ...xs ) - Math.min( ...xs ) ) / 2, h = ( Math.max( ...ys ) - Math.min( ...ys ) ) / 2;
		const share = + ( w * h ).toFixed( 3 );
		// and not so far that the fog swallows it (run 3: Fog 50-170 m, framed from 150 m, one orange haze)
		const fog = vp.scene.fog, toIsland = vp.camera.position.distanceTo( box.getCenter( new vp.THREE.Vector3() ) );
		const clear = ! fog || ! fog.isFog || toIsland <= fog.near + ( fog.far - fog.near ) * 0.5;
		out[ 'run' + r ] = { camera_distance: dist, dome_radius: domeR, inside, island_share: share, fog_clear: clear, backdrops: vp.backdrops() };
		ok = ok && inside && clear && share >= 0.2;

	}

	return { ...out, ok };

}

/** look warns when the subject is tiny in the picture or lost in fog, and stays quiet for a good hero shot. */
export async function testLookWarnings() {

	const vp = window.__vp;
	await replay( vp, '/tests/fixtures/opus-lighthouse-1.calls.json' );
	const tools = buildTools( vp, {} ), look = tools.find( ( t ) => t.name === 'look' );
	const read = async ( a ) => JSON.parse( ( await look.run( a ) ).text );
	const far = await read( { camera_position: [ 160, 40, 160 ], camera_target: [ 0, 5, 0 ] } ); // like Qwen run 1: island tiny
	const hero = await read( { camera_position: [ 14, 3, 38 ], camera_target: [ 0, 5, 0 ] } ); // the guides' hero shot
	const fogSaved = vp.scene.fog;
	vp.scene.fog = new vp.THREE.Fog( '#f0a070', 5, 40 ); // like Qwen run 3: orange fog over everything
	const foggy = await read( { camera_position: [ 30, 10, 40 ], camera_target: [ 0, 5, 0 ] } );
	vp.scene.fog = fogSaved;
	const has = ( r, w ) => ( r.warnings || [] ).some( ( x ) => x.includes( w ) );
	const out = {
		far: { share: far.subject_share, warned: has( far, 'fills only' ) },
		hero: { share: hero.subject_share, warnings: hero.warnings || [] },
		foggy: { warned: has( foggy, 'fog hides' ) },
	};
	return { ...out, ok: out.far.warned && ! hero.warnings && out.foggy.warned };

}
