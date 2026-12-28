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
	const framing = ( r ) => ( r.warnings || [] ).filter( ( x ) => ! x.startsWith( 'Flicker' ) ); // the fixture's sun has no shadow bias: testFlicker covers that
	const out = {
		far: { share: far.subject_share, warned: has( far, 'fills only' ) },
		hero: { share: hero.subject_share, warnings: framing( hero ) },
		foggy: { warned: has( foggy, 'fog hides' ) },
	};
	return { ...out, ok: out.far.warned && ! out.hero.warnings.length && out.foggy.warned };

}

/**
 * Flicker (z-fighting) check and fix, on a fixture scene: a path lying exactly on the ground, a crate standing on it
 * (must NOT be reported), a camera far plane of 1e7 and a shadow light with zero bias.
 *   node harness/run.mjs --eval "(await import('/tests/framing.page.js')).testFlicker()"
 */
export async function testFlicker() {

	const vp = window.__vp, T = vp.THREE;
	const { findFlicker } = await import( '/js/flicker-check.js' );
	vp.clear();
	const mesh = ( name, geo, color, at, side ) => { const m = new T.Mesh( geo, new T.MeshStandardMaterial( { color, side: side ?? T.FrontSide } ) ); m.name = name; m.position.set( ...at ); vp.scene.add( m ); return m; };
	const ground = mesh( 'ground', new T.BoxGeometry( 40, 1, 40 ), '#4c8a3a', [ 0, - 0.5, 0 ] ); // top face at y = 0
	const path = mesh( 'path', new T.PlaneGeometry( 3, 30 ), '#c9b48a', [ 0, 0, 0 ], T.DoubleSide ); path.rotation.x = - Math.PI / 2; // exactly on the ground
	const marks = mesh( 'path_marks', new T.PlaneGeometry( 0.3, 20 ), '#ffffff', [ 0, 0, 0 ], T.DoubleSide ); marks.rotation.x = - Math.PI / 2; // and a stripe on the path
	mesh( 'crate', new T.BoxGeometry( 1, 1, 1 ), '#8a5a2b', [ 5, 0.5, 0 ] ); // underside on the ground: not visible, not a finding
	mesh( 'wall_a', new T.BoxGeometry( 6, 3, 0.3 ), '#999999', [ 10, 1.5, 10 ] ); mesh( 'wall_b', new T.BoxGeometry( 0.3, 3, 6 ), '#999999', [ 12.85, 1.5, 12.85 ] ); // same colour, overlapping tops: no visible flicker
	const sun = new T.DirectionalLight( '#ffffff', 2 ); sun.name = 'sun'; sun.position.set( 5, 12, 4 ); sun.castShadow = true; vp.scene.add( sun ); // bias 0, normalBias 0
	vp.camera.position.set( 14, 6, 18 ); vp.controls.target.set( 0, 0, 0 ); vp.controls.update();
	vp.camera.near = 0.05; vp.camera.far = 1e7; vp.camera.updateProjectionMatrix();

	const tools = buildTools( vp, {} ), look = tools.find( ( t ) => t.name === 'look' );
	const read = async ( a ) => JSON.parse( ( await look.run( a ) ).text );
	const before = await read( { frame: false } );
	const kinds = ( r ) => findFlicker( T, { roots: vp.contentRoots(), cameras: [ vp.camera ], renderer: vp.renderer } ).findings.map( ( f ) => `${ f.kind }:${ f.objects.join( '+' ) }` ).sort();
	const found = kinds();
	const fixed = await read( { frame: false, fix_flicker: true } );
	const after = await read( { frame: false } );
	const added = buildTools( vp, {} ).find( ( t ) => t.name === 'add_object' );
	const lightMade = added ? JSON.parse( ( await added.run( { type: 'directional_light', name: 'tool_sun', position: [ 3, 9, 2 ] } ) ).text ) : null;
	const toolSun = vp.scene.getObjectByName( 'tool_sun' );
	const out = {
		found,
		look_lists: before.flicker || [], look_warns: ( before.warnings || [] ).some( ( w ) => w.includes( 'Flicker' ) ),
		fixed: fixed.flicker_fixed || [],
		after: { flicker: after.flicker || [], path_y: + path.position.y.toFixed( 4 ), marks_y: + marks.position.y.toFixed( 4 ), ground_y: ground.position.y, path_offset: path.material.polygonOffset,
			near: vp.camera.near, far: vp.camera.far, bias: sun.shadow.bias, normalBias: sun.shadow.normalBias },
		tool_light: toolSun ? { bias: toolSun.shadow.bias, normalBias: toolSun.shadow.normalBias, error: lightMade?.error } : null,
	};
	const want = [ 'camera_range:__camera', 'coplanar:path+ground', 'coplanar:path_marks+ground', 'coplanar:path_marks+path', 'shadow_bias:sun' ];
	const a = out.after;
	const ok = JSON.stringify( found ) === JSON.stringify( want ) && out.look_lists.length === 5 && out.look_warns
		&& out.look_lists.some( ( l ) => /"path" lies in the same plane as "ground": lift "path"/.test( l ) )
		&& a.flicker.length === 0 && a.path_y >= 0.003 && a.path_y <= 0.05 && a.marks_y > a.path_y + 0.002 && a.ground_y === - 0.5 && a.path_offset === true
		&& a.far <= 2000 && a.far / a.near <= 1e5 && a.bias < 0 && a.normalBias > 0
		&& ( ! out.tool_light || out.tool_light.bias < 0 );
	if ( ! ok ) throw new Error( 'flicker: ' + JSON.stringify( out ) );
	return { ...out, ok };

}

/**
 * The viewport's own grid must not show through a ground plane at y = 0 (it used to sit at y = 0 and flicker with it).
 *   node harness/run.mjs --eval "(await import('/tests/framing.page.js')).testGridUnderGround()"
 */
export async function testGridUnderGround() {

	const vp = window.__vp, T = vp.THREE;
	vp.clear();
	const g = new T.Mesh( new T.PlaneGeometry( 16, 16 ), new T.MeshBasicMaterial( { color: '#4f8a3d' } ) ); g.name = 'ground'; g.rotation.x = - Math.PI / 2; vp.scene.add( g );
	const grid = vp.scene.getObjectByName( '__grid' );
	vp.camera.position.set( 17, 12.5, 21.8 ); vp.controls.target.set( 0, 1.6, 0 ); vp.controls.update(); vp.frame();
	const offColour = async () => { // green pixels that are not the ground's own green: grid lines showing through

		const im = new Image(); im.src = vp.capture( { width: 800, height: 500, type: 'image/png' } ); await im.decode();
		const c = document.createElement( 'canvas' ); c.width = 800; c.height = 500;
		const x = c.getContext( '2d' ); x.drawImage( im, 0, 0 );
		const d = x.getImageData( 0, 0, 800, 500 ).data;
		let off = 0;
		for ( let i = 0; i < d.length; i += 4 ) if ( d[ i + 1 ] > d[ i ] + 25 && d[ i + 1 ] > d[ i + 2 ] + 25 && ( Math.abs( d[ i ] - 79 ) > 12 || Math.abs( d[ i + 1 ] - 138 ) > 12 || Math.abs( d[ i + 2 ] - 61 ) > 12 ) ) off ++;
		return off;

	};
	const withGrid = await offColour();
	grid.visible = false; const without = await offColour(); grid.visible = true;
	const out = { grid_y: grid.position.y, off_colour_with_grid: withGrid, off_colour_without: without, ok: withGrid <= without + 150 };
	if ( ! out.ok ) throw new Error( 'grid shows through the ground: ' + JSON.stringify( out ) );
	return out;

}

/**
 * More copies than an InstancedMesh has room for, or a mesh with a missing number, once put the camera at NaN and
 * blanked the view for good (a Qwen 4 run, 2026-12-26: 194 floor seams in a mesh made for 96).
 */
export async function testTooManyCopies() {

	const vp = window.__vp, run = buildTools( vp, {} ).find( ( t ) => t.name === 'run_js' ), why = [];
	const fine = () => [ ...vp.camera.position.toArray(), ...vp.controls.target.toArray(), vp.camera.near, vp.camera.far ].every( Number.isFinite );
	vp.clear();
	const code = "const a = new THREE.Mesh( new THREE.BoxGeometry( 1, 2, 1 ), new THREE.MeshStandardMaterial( { color: '#c43' } ) ); a.name = 'Box'; a.position.y = 1; scene.add( a );";
	const r = await run.run( { code: code + "const s = new THREE.InstancedMesh( new THREE.BoxGeometry( 1, 0.02, 0.05 ), new THREE.MeshStandardMaterial(), 96 ), m = new THREE.Matrix4(); s.name = 'seams'; for ( let i = 0; i < 194; i ++ ) s.setMatrixAt( i, m.makeTranslation( i % 12 - 6, 0, i / 20 - 5 ) ); s.count = 194; scene.add( s );" } );
	const said = JSON.parse( r.text ).copies_missing || [];
	vp.frame(); if ( ! fine() ) why.push( 'the camera is not a number after 194 copies in a mesh for 96' );
	if ( ! /seams.*194.*96/.test( said[ 0 ] || '' ) ) why.push( 'the model was not told' );
	vp.clear(); vp.camera.position.set( 4, 3, 5 ); vp.controls.target.set( 0, 1, 0 );
	await run.run( { code: code + "const b = new THREE.Mesh( new THREE.BoxGeometry(), new THREE.MeshStandardMaterial() ); b.name = 'Lost'; b.position.x = NaN; scene.add( b );" } );
	vp.frame(); if ( ! fine() ) why.push( 'the camera is not a number beside an object at NaN' );
	if ( vp.camera.position.length() > 30 ) why.push( 'the healthy box was not framed' );
	return { ok: ! why.length, why, said };

}
