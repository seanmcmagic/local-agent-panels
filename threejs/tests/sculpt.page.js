// game.sculpt: a person from numbers is closed, stands on the ground, walks without sliding, and works in an export.
//   node harness/run.mjs --eval "(await import('/tests/sculpt.page.js')).testSculpt()"
import { runCode } from '/js/tools.js';
import { buildStandaloneHTML } from '/js/export.js';

const src = ( f ) => fetch( '/examples/' + f ).then( ( r ) => { if ( ! r.ok ) throw new Error( 'no example ' + f ); return r.text(); } );

/** Contact sheet for looking at: standing from four sides, face, back, and the walk. Returns data URLs. */
export async function shots( file = 'sculpt-courier.js', key = 'courier', phases = [ 0.02, 0.18, 0.36, 0.55, 0.72, 0.88 ] ) {

	const vp = window.__vp, THREE = vp.THREE; vp.clear();
	await runCode( vp, `const ground = new THREE.Mesh( new THREE.CircleGeometry( 6, 48 ), new THREE.MeshStandardMaterial( { color: '#6f7a86', roughness: 1 } ) ); ground.rotation.x = -Math.PI / 2; ground.name = 'Ground'; ground.receiveShadow = true; scene.add( ground );` );
	await runCode( vp, await src( file ) );
	const p = vp.gameApi[ key ], view = ( tiles, W, H ) => vp.captureViews( tiles, { width: W, height: H, quality: 0.9 } ), u = [];
	const turn = ( d, r, y, ty = y ) => ( { position: [ Math.sin( d * Math.PI / 180 ) * r, y, Math.cos( d * Math.PI / 180 ) * r ], target: [ 0, ty, 0 ] } );
	p.poseAt( 0, 0 );
	u.push( view( [ 0, 40, 90, 180 ].map( ( d, i ) => ( { x: i * 450, y: 0, w: 450, h: 900, ...turn( d, 3.0, 1.0, 0.88 ) } ) ), 1800, 900 ) );
	u.push( view( [ [ 0, 0.62 ], [ 35, 0.62 ], [ 88, 0.72 ] ].map( ( [ d, r ], i ) => ( { x: i * 600, y: 0, w: 600, h: 700, ...turn( d, r, 1.62, 1.61 ) } ) ), 1800, 700 ) );
	const walk = []; phases.forEach( ( ph, i ) => walk.push( [ ph, i ] ) );
	for ( const sp of [ 1.4, 3.8 ] ) for ( const [ ph ] of walk ) { p.poseAt( ph, sp ); u.push( view( [ { x: 0, y: 0, w: 300, h: 600, ...turn( 75, 3.2, 0.95, 0.85 ) } ], 300, 600 ) ); }
	return u;

}

const volume = ( g ) => { const p = g.attributes.position, i = g.index, a = [ 0, 0, 0 ].map( () => [ 0, 0, 0 ] ); let v = 0; for ( let k = 0; k < i.count; k += 3 ) { for ( let q = 0; q < 3; q ++ ) { const n = i.getX( k + q ); a[ q ] = [ p.getX( n ), p.getY( n ), p.getZ( n ) ]; } const [ A, B, C ] = a; v += ( A[ 0 ] * ( B[ 1 ] * C[ 2 ] - B[ 2 ] * C[ 1 ] ) - A[ 1 ] * ( B[ 0 ] * C[ 2 ] - B[ 2 ] * C[ 0 ] ) + A[ 2 ] * ( B[ 0 ] * C[ 1 ] - B[ 1 ] * C[ 0 ] ) ) / 6; } return v; };

export async function testSculpt() {

	const vp = window.__vp, THREE = vp.THREE, fail = ( m, x ) => { throw new Error( m + ( x === undefined ? '' : ': ' + JSON.stringify( x ) ) ); };
	vp.clear(); await runCode( vp, await src( 'sculpt-courier.js' ) );
	const p = vp.gameApi.courier, name = p.object.name;
	// 1. every part is closed, faces outward and holds only real numbers; every vertex hangs on a bone
	for ( const [ n, m ] of Object.entries( p.parts ) ) {

		if ( m.geometry.attributes.position.array.some( ( v ) => ! Number.isFinite( v ) ) ) fail( n + ' has a broken number' );
		if ( ! n.endsWith( '_face' ) && volume( m.geometry ) <= 0 ) fail( n + ' is inside out', volume( m.geometry ) );
		const w = m.geometry.attributes.skinWeight; for ( let i = 0; i < w.count; i ++ ) if ( Math.abs( w.getX( i ) + w.getY( i ) + w.getZ( i ) + w.getW( i ) - 1 ) > 1e-3 ) fail( n + ' has a loose vertex' );

	}
	// 2. the asked height, standing on the ground
	p.poseAt( 0, 0 ); const box = new THREE.Box3().setFromObject( p.object, true ), h = box.max.y - box.min.y;
	if ( Math.abs( h - 1.76 ) > 0.06 || Math.abs( box.min.y ) > 0.01 ) fail( 'height or ground', [ h, box.min.y ] );
	// 3. a planted foot stays where it is while the body moves over it, and never sinks
	const slide = {}, v = new THREE.Vector3(), k = p.object.scale.x;
	for ( const speed of [ 1.0, 1.4, 3.8 ] ) {

		p.poseAt( 0, speed * k ); p.update( 1e-6 ); const duty = speed > 3 ? p.gait.run.duty : p.gait.walk.duty, cyc = ( speed > 3 ? p.gait.run.cycle : p.gait.walk.cycle ) * ( speed > 1.39 ? 1 : 1.25 - 0.25 * ( ( t ) => t * t * ( 3 - 2 * t ) )( ( speed - 0.3 ) / 1.1 ) );
		const ball = [], low = [];
		for ( let i = 0; i <= 40; i ++ ) { const ph = i / 40; p.poseAt( ph * 0.9999, speed * k ); const sole = p.parts[ name + '_soleL' ]; let y = 9; for ( let j = 0; j < sole.geometry.attributes.position.count; j += 5 ) { sole.getVertexPosition( j, v ); v.applyMatrix4( sole.matrixWorld ); y = Math.min( y, v.y ); } low.push( y ); if ( ph > 0.25 * duty && ph < 0.95 * duty ) { v.set( 0.003, - 0.085, 0.112 ).applyMatrix4( p.bones.FootL.matrixWorld ); ball.push( v.z / k + speed * cyc * ph ); } }
		slide[ speed ] = +( Math.max( ...ball ) - Math.min( ...ball ) ).toFixed( 4 );
		if ( slide[ speed ] > 0.02 ) fail( `the foot slides at ${ speed } m/s`, slide[ speed ] );
		if ( Math.min( ...low ) < - 0.02 ) fail( `the foot sinks at ${ speed } m/s`, Math.min( ...low ) );

	}
	// 4. wrong input says what is wrong
	for ( const [ code, word ] of [ [ 'game.sculpt.person({ wear: [ { on: "head" } ] })', 'torso' ], [ 'game.sculpt.skin([[0,1]])', 'rings' ], [ 'game.sculpt.skin([[0,1,-1,1],[1,1,-1,1]])', 'behind' ], [ 'game.sculpt.tube([[0,0,0]])', 'path' ] ] ) { let m = ''; try { await runCode( vp, code ); } catch ( e ) { m = e.message; } if ( ! m.includes( word ) ) fail( 'no clear message for ' + code, m ); }
	// 5. it travels with an exported game, and only when it is used
	vp.game.scripts.set( 'courier', await src( 'sculpt-courier.js' ) );
	const html = await buildStandaloneHTML( vp, { title: 't' } ); vp.game.scripts.delete( 'courier' );
	if ( ! html.includes( '"sculpt":true' ) || ! html.includes( 'makeSculpt' ) ) fail( 'not in the export' );
	if ( ! html.includes( 'game.sculpt?.lamps()' ) ) fail( 'the export keeps the lamp of its own beside the lamps of the scene' );
	// nothing under an apron comes through it, standing or walking
	{ const a = vp.gameApi.sculpt.person( { name: 'apron', hair: false, apron: true, wear: [ { on: 'torso', name: 'top', from: 0.835, to: 1.44, out: 0.008 }, { on: 'legs', name: 'trouser', from: 0, to: 0.96, out: 0.008 } ] } ), ray = new THREE.Raycaster(), all = Object.values( a.parts ).filter( ( m ) => /_(top|trouser[LR]|apron)$/.test( m.name ) ), through = [];
		for ( const [ ph, sp ] of [ [ 0, 0 ], [ 0.05, 1.4 ], [ 0.36, 1.4 ], [ 0.7, 1.4 ] ] ) { a.poseAt( ph, sp ); a.object.updateMatrixWorld( true ); for ( const m of all ) { m.computeBoundingSphere(); m.computeBoundingBox(); } for ( let y = 0.71; y < 1.25; y += 0.03 ) for ( let x = - 0.12; x <= 0.121; x += 0.03 ) { if ( y > 0.98 && Math.abs( x ) > 0.07 ) continue; ray.set( new THREE.Vector3( x, y, 2 ), new THREE.Vector3( 0, 0, - 1 ) ); const hit = ray.intersectObjects( all, false )[ 0 ]; if ( hit && ! hit.object.name.endsWith( '_apron' ) ) through.push( [ ph, +x.toFixed( 2 ), +y.toFixed( 2 ) ] ); } }
		if ( through.length ) fail( `${ through.length } places come through the apron`, through.slice( 0, 12 ) ); }
	const tris = Object.values( p.parts ).reduce( ( s, m ) => s + m.geometry.index.count / 3, 0 );
	// trousers go into the boot, never over it (they hid the top of the boots in Qwen's builds, 2026-12-26)
	const q = vp.gameApi.sculpt.person( { name: 'boots', wear: [ { on: 'legs', name: 'trouser', from: 0, to: 0.8, out: 0.012 } ], shoes: { high: 0.42 }, coat: { closed: true } } ), wide = ( n ) => { const g = q.parts[ n ].geometry.attributes.position; let m = 0; for ( let i = 0; i < g.count; i ++ ) if ( g.getY( i ) > 0.33 && g.getY( i ) < 0.36 ) m = Math.max( m, g.getX( i ) ); return m; };
	if ( ! ( wide( 'boots_shaftL' ) > wide( 'boots_trouserL' ) + 0.001 ) ) fail( 'the trousers cover the boot', [ wide( 'boots_shaftL' ), wide( 'boots_trouserL' ) ] );
	return { ok: true, parts: Object.keys( p.parts ).length, triangles: tris, height: +h.toFixed( 3 ), slide_m: slide, export_kB: Math.round( html.length / 1000 ) };

}

export async function exportCourier() { const vp = window.__vp; vp.clear(); await runCode( vp, `const g = new THREE.Mesh( new THREE.CircleGeometry( 6, 48 ), new THREE.MeshStandardMaterial( { color: '#6f7a86' } ) ); g.rotation.x = -Math.PI / 2; g.name = 'Ground'; g.receiveShadow = true; scene.add( g );` ); await runCode( vp, `await game.saveScript( 'courier', ${ JSON.stringify( await src( 'sculpt-courier.js' ) ) } )` ); vp.camera.position.set( 1.6, 1.5, 3 ); vp.controls.target.set( 0, 0.9, 0 ); return buildStandaloneHTML( vp, { title: 'Night Courier' } ); }
