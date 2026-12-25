// game.traffic: cars, taxis and buses that drive through a real place, with working traffic lights. The driving itself is js/traffic-sim.js.
// The cars are copies of the car models that already stand in the scene, so they fit its look; without any, plain ones are made here.
// Everything is drawn in a few instanced meshes: forty cars cost about as many draw calls as three.
//
//   makeTraffic3D( THREE, sim, { scene, camera, game, onFrame } ) -> { traffic, remove }
//   await game.traffic( { cars: 30, buses: true, taxis: true } )   -> { cars, near( x, z, r ), take( car ), lights }

const CARS = /(^|[^a-z])(car|cars|sedan|suv|hatch|hatchback|pickup|minivan|van|compact|coupe|jeep|taxi|cab|wagon|automobile|muscle|bus|truck|golf)([^a-z]|$)/i, NOT = /stop|sign|shelter|rack|park(ing)?.?meter|covered|wreck|toy|wash|seat|ten_every/i;
const PAINTS = [ '#d8dadb', '#1d1f22', '#8d9296', '#f1f0ec', '#7a1f1c', '#23406b', '#4c5a4a', '#5b5f66', '#b9a98a', '#2e2f33' ];

/** Which way a car model looks: 1 = towards + along its long side, -1 = towards -. Names of parts first, then the slope of the windscreen and the height of both ends. */
export function facing( THREE, root ) {

	root.updateWorldMatrix( true, true ); const inv = root.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4(), P = []; let named = 0;
	root.traverse( ( o ) => { if ( ! o.isMesh || ! o.geometry.attributes.position ) return; m.multiplyMatrices( inv, o.matrixWorld ); const p = o.geometry.attributes.position, ix = o.geometry.index, mats = [].concat( o.material ), name = o.name + ' ' + ( o.parent?.name || '' ) + ' ' + mats.map( ( q ) => q.name ).join( ' ' ), n = ix ? ix.count : p.count, w = []; for ( let i = 0; i < n; i ++ ) { v.fromBufferAttribute( p, ix ? ix.getX( i ) : i ).applyMatrix4( m ); w.push( v.x, v.y, v.z ); box.expandByPoint( v ); } P.push( { w, name, glass: /glass|window|windshield|windscreen/i.test( name ) || mats.some( ( q ) => q.transparent && q.opacity < 0.95 ) } ); } );
	const s = box.getSize( new THREE.Vector3() ), c = box.getCenter( new THREE.Vector3() ), z = s.z >= s.x, k = z ? 2 : 0, L = z ? s.z : s.x, mid = z ? c.z : c.x; let slope = 0, ends = [ 0, 0 ], cabin = 0, cn = 0;
	for ( const { w, name, glass } of P ) {

		let sum = 0; for ( let i = 0; i < w.length; i += 3 ) { const d = ( w[ i + k ] - mid ) / L, y = ( w[ i + 1 ] - box.min.y ) / s.y; sum += d; if ( y > 0.72 ) { cabin += d; cn ++; } for ( const e of [ 0, 1 ] ) if ( ( e ? d : - d ) > 0.36 && ( e ? d : - d ) < 0.44 ) ends[ e ] = Math.max( ends[ e ], y ); }
		const at = sum / ( w.length / 3 || 1 ); if ( /head.?l(ight|amp)|front.?l(ight|amp)|windshield|windscreen|hood|bonnet|grill|steer|wheel.?f/i.test( name ) ) named += Math.sign( at ) * ( Math.abs( at ) > 0.12 ? 1 : 0 ); if ( /tail.?l(ight|amp)|rear|brake.?l|trunk|exhaust|number.?plate.?b/i.test( name ) ) named -= Math.sign( at ) * ( Math.abs( at ) > 0.12 ? 1 : 0 );
		if ( glass ) for ( let i = 0; i + 8 < w.length; i += 9 ) { const a = [ w[ i + 3 ] - w[ i ], w[ i + 4 ] - w[ i + 1 ], w[ i + 5 ] - w[ i + 2 ] ], b = [ w[ i + 6 ] - w[ i ], w[ i + 7 ] - w[ i + 1 ], w[ i + 8 ] - w[ i + 2 ] ], n = [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ], d = ( w[ i + k ] - mid ) / L, A = Math.hypot( ...n ); if ( A > 1e-9 && Math.abs( n[ k ] ) > A * 0.3 ) slope += Math.sign( d ) * Math.abs( n[ 1 ] ); }

	}
	const glass = slope / ( s.x * s.z ), low = ends[ 0 ] - ends[ 1 ], back = cn ? - cabin / cn : 0, score = low * 2 + back * 1.5 + glass * 2; // the bonnet is low, the roof sits towards the back, the windscreen leans more than the rear window
	return { dir: named ? Math.sign( named ) : score >= 0 ? 1 : - 1, z, size: [ z ? s.x : s.z, s.y, L ], c: [ c.x, box.min.y, c.z ], named, low, back, glass };

}

export const isCar = ( name ) => CARS.test( plain( name ) ) && ! NOT.test( name );
const plain = ( s ) => s.replace( /([a-z])([A-Z])/g, '$1 $2' ).replace( /[_\/-]/g, ' ' );
/** Degrees to turn a car model so that it looks along +z, like people do. 0 for everything that is no car. */
export function carTurn( THREE, root, name ) {

	if ( ! CARS.test( plain( name ) ) || NOT.test( name ) ) return 0; let bones = false; root.traverse( ( o ) => { if ( o.isSkinnedMesh ) bones = true; } ); if ( bones ) return 0;
	const f = facing( THREE, root ), [ w, , l ] = f.size, ratio = l / w; return ratio < 1.5 || ratio > 6 ? 0 : f.z ? ( f.dir > 0 ? 0 : 180 ) : f.dir > 0 ? - 90 : 90;

}

/** A model as a list of { geometry, material, matrix }, looking along +z, standing on 0, its middle at 0, 0. */
export function partsOf( THREE, root ) {

	const f = facing( THREE, root ), out = [], inv = root.matrixWorld.clone().invert(), S = root.getWorldScale( new THREE.Vector3() ), turn = f.z ? ( f.dir > 0 ? 0 : Math.PI ) : ( f.dir > 0 ? - Math.PI / 2 : Math.PI / 2 ), base = new THREE.Matrix4().makeRotationY( turn ).multiply( new THREE.Matrix4().makeScale( S.x, S.y, S.z ) ).multiply( new THREE.Matrix4().makeTranslation( - f.c[ 0 ], - f.c[ 1 ], - f.c[ 2 ] ) );
	root.traverse( ( o ) => { if ( o.isMesh && o.visible ) out.push( { geometry: o.geometry, material: o.material, matrix: base.clone().multiply( inv ).multiply( o.matrixWorld ) } ); } );
	return { parts: out, len: f.size[ 2 ] * S.z, w: f.size[ 0 ] * S.x, h: f.size[ 1 ] * S.y, facing: f };

}

/** Where the lamps sit: on the body itself, found by looking at it from the front and from the back. */
export function lampPlaces( THREE, k ) {

	const ray = new THREE.Raycaster(), parts = k.parts.map( ( e ) => { const o = new THREE.Mesh( e.geometry, e.material ); o.matrixWorld.copy( e.matrix ); o.material = [].concat( e.material ).map( () => new THREE.MeshBasicMaterial( { side: THREE.DoubleSide } ) ); if ( ! Array.isArray( e.material ) ) o.material = o.material[ 0 ]; return o; } ), out = [];
	for ( const end of [ 1, - 1 ] ) for ( const s of [ - 1, 1 ] ) { let best = null; for ( const X of [ 0.36, 0.33, 0.29 ] ) for ( const Y of k.bus ? [ 0.27 ] : [ 0.5, 0.45, 0.4 ] ) { const x = s * X * k.w, y = Y * k.h; ray.set( new THREE.Vector3( x, y, end * ( k.len / 2 + 1 ) ), new THREE.Vector3( 0, 0, - end ) ); const h = ray.intersectObjects( parts, false )[ 0 ]; if ( h && ( ! best || Math.abs( h.point.z ) > Math.abs( best[ 2 ] ) + 0.12 ) ) best = [ x, y, h.point.z + end * 0.012 ]; } out.push( best || [ s * k.w * 0.33, k.h * 0.45, end * k.len * 0.47 ] ); }
	for ( const o of parts ) for ( const x of [].concat( o.material ) ) x.dispose(); return out;

}
/** Boxes with given corners below and above: enough for a plain car, a bus, a lamp. pts: [ [ z, y ], ... ] outline from the side; w: width. */
function shell( THREE, pts, w, top = 1 ) {

	const maxY = Math.max( ...pts.map( ( p ) => p[ 1 ] ) ), minY = Math.min( ...pts.map( ( p ) => p[ 1 ] ) ), half = ( y ) => w / 2 * ( 1 + ( top - 1 ) * ( y - minY ) / ( maxY - minY || 1 ) ), pos = [], uv = [];
	const quad = ( a, b, c, d ) => { for ( const q of [ a, b, c, a, c, d ] ) { pos.push( ...q ); uv.push( 0, 0 ); } };
	pts.forEach( ( p, i ) => { const q = pts[ ( i + 1 ) % pts.length ]; quad( [ half( p[ 1 ] ), p[ 1 ], p[ 0 ] ], [ - half( p[ 1 ] ), p[ 1 ], p[ 0 ] ], [ - half( q[ 1 ] ), q[ 1 ], q[ 0 ] ], [ half( q[ 1 ] ), q[ 1 ], q[ 0 ] ] ); } );
	const flat = pts.map( ( p ) => new THREE.Vector2( p[ 0 ], p[ 1 ] ) ); for ( const t of THREE.ShapeUtils.triangulateShape( flat, [] ) ) for ( const s of [ 1, - 1 ] ) for ( const i of s > 0 ? [ t[ 2 ], t[ 1 ], t[ 0 ] ] : t ) { pos.push( s * half( pts[ i ][ 1 ] ), pts[ i ][ 1 ], pts[ i ][ 0 ] ); uv.push( 0, 0 ); }
	const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) ); g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) ); g.computeVertexNormals(); return g;

}
const I = ( THREE, x = 0, y = 0, z = 0 ) => new THREE.Matrix4().makeTranslation( x, y, z );
function wheels( THREE, r, w, zs, dark, rim ) { const t = new THREE.CylinderGeometry( r, r, 0.24, 20 ).rotateZ( Math.PI / 2 ), h = new THREE.CylinderGeometry( r * 0.6, r * 0.6, 0.26, 12 ).rotateZ( Math.PI / 2 ), out = []; for ( const z of zs ) for ( const x of [ - 1, 1 ] ) out.push( { geometry: t, material: dark, matrix: I( THREE, x * ( w / 2 - 0.12 ), r, z ) }, { geometry: h, material: rim, matrix: I( THREE, x * ( w / 2 - 0.12 ), r, z ) } ); return out; }
function plainCar( THREE ) {

	const M = ( name, color, roughness, metalness ) => new THREE.MeshStandardMaterial( { name, color, roughness, metalness } ), paint = M( 'paint', '#ffffff', 0.35, 0.35 ), glass = M( 'glass', '#10161b', 0.08, 0.6 ), dark = M( 'tyre', '#141414', 0.9, 0 ), rim = M( 'rim', '#9a9da0', 0.35, 0.8 );
	return { len: 4.5, w: 1.82, h: 1.45, parts: [ { geometry: shell( THREE, [ [ 2.2, 0.28 ], [ 2.25, 0.62 ], [ 2.1, 0.78 ], [ 1, 0.94 ], [ - 1.45, 0.98 ], [ - 2.15, 0.96 ], [ - 2.25, 0.6 ], [ - 2.18, 0.3 ] ], 1.82, 0.96 ), material: paint, matrix: I( THREE ) }, { geometry: shell( THREE, [ [ 1.05, 0.9 ], [ 0.3, 1.4 ], [ - 0.95, 1.42 ], [ - 1.75, 0.95 ] ], 1.66, 0.8 ), material: glass, matrix: I( THREE ) }, { geometry: shell( THREE, [ [ 0.25, 1.39 ], [ 0.18, 1.45 ], [ - 0.85, 1.46 ], [ - 0.95, 1.41 ] ], 1.36, 0.96 ), material: paint, matrix: I( THREE ) }, ...wheels( THREE, 0.32, 1.82, [ 1.38, - 1.36 ], dark, rim ) ] };

}
/** A city bus of 11 m, with real openings for windows and doors drawn on its sides. */
function bus( THREE ) {

	const c = document.createElement( 'canvas' ); c.width = 1024; c.height = 256; const g = c.getContext( '2d' ); g.fillStyle = '#d9dcdd'; g.fillRect( 0, 0, 1024, 256 ); g.fillStyle = '#d9582a'; g.fillRect( 0, 168, 1024, 60 ); g.fillStyle = '#1b1d20'; g.fillRect( 0, 236, 1024, 20 );
	const win = ( x, y, w, h ) => { const s = g.createLinearGradient( 0, y, 0, y + h ); s.addColorStop( 0, '#3b4851' ); s.addColorStop( 0.5, '#1a2127' ); s.addColorStop( 1, '#0e1216' ); g.fillStyle = '#0a0b0c'; g.fillRect( x - 3, y - 3, w + 6, h + 6 ); g.fillStyle = s; g.fillRect( x, y, w, h ); };
	for ( let i = 0; i < 9; i ++ ) if ( i !== 0 && i !== 5 ) win( 22 + i * 110, 40, 98, 96 ); for ( const i of [ 0, 5 ] ) { win( 26 + i * 110, 40, 42, 180 ); win( 74 + i * 110, 40, 42, 180 ); }
	const map = new THREE.CanvasTexture( c ); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const M = ( name, o ) => new THREE.MeshStandardMaterial( { name, ...o } ), side = M( 'bus_side', { map, roughness: 0.45, metalness: 0.1 } ), body = M( 'bus_body', { color: '#d9dcdd', roughness: 0.45, metalness: 0.1 } ), glass = M( 'bus_glass', { color: '#12181d', roughness: 0.08, metalness: 0.5 } ), dark = M( 'tyre', { color: '#141414', roughness: 0.9 } ), rim = M( 'rim', { color: '#8d9093', roughness: 0.4, metalness: 0.7 } ), sign = M( 'bus_sign', { color: '#111', emissive: '#ff9a2e', emissiveIntensity: 0.9 } );
	const box = ( w, h, d, x, y, z, material ) => ( { geometry: new THREE.BoxGeometry( w, h, d ), material, matrix: I( THREE, x, y, z ) } ), P = ( s ) => ( { geometry: new THREE.PlaneGeometry( 10.9, 2.62 ).rotateY( s * Math.PI / 2 ), material: side, matrix: I( THREE, s * 1.262, 1.69, 0 ) } );
	return { len: 11, w: 2.5, h: 3.1, own: true, parts: [ box( 2.5, 2.7, 11, 0, 1.7, 0, body ), P( 1 ), P( - 1 ), box( 2.2, 1.35, 0.06, 0, 1.95, 5.49, glass ), box( 1.9, 0.26, 0.07, 0, 2.82, 5.49, sign ), box( 2, 0.9, 0.06, 0, 2.2, - 5.49, glass ), box( 1.9, 0.22, 3, 0, 3.12, - 2.4, body ), box( 2.52, 0.14, 11.04, 0, 0.42, 0, dark ), ...wheels( THREE, 0.48, 2.56, [ 3.4, - 2.9 ], dark, rim ) ] };

}

export function makeTraffic3D( THREE, sim, { scene, camera, game, onFrame } ) {

	let G = null, T = null, kinds = [], lamps = null, pools = null, signals = null, people = [], home = null, handle = null; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3( 0, 1, 0 ), p = new THREE.Vector3(), one = new THREE.Vector3( 1, 1, 1 ), nil = new THREE.Matrix4().makeScale( 0, 0, 0 ), t4 = new THREE.Matrix4(), col = new THREE.Color();
	const place = () => scene.children.find( ( o ) => o.userData.place && o.userData.traffic ), hero = () => scene.getObjectByName( 'player' ) || scene.getObjectByName( 'hero' ) || scene.children.find( ( o ) => o.userData.player );
	const mine = ( o ) => { o.frustumCulled = false; o.raycast = () => {}; o.userData.runtime = o.userData.helper = true; G.add( o ); return o; };

	/** Parked cars with patchy paint (light and dark baked into the corners of the shape) get one clean colour each. */
	function tidyPaint() {

		let n = 0; const done = new Map(); for ( const o of scene.children ) { if ( ! o.visible || o.userData.helper || o.userData.runtime || o.userData.place || ! CARS.test( plain( o.name + ' ' + ( o.userData.source || '' ).split( '/' ).pop().replace( /_/g, ' ' ) ) ) ) continue; o.traverse( ( m ) => {

			const c = m.isMesh && ! m.isSkinnedMesh && ! Array.isArray( m.material ) && isPaint( m.material ) && ! m.material.map && m.geometry.attributes.color; if ( ! c ) return; let G = done.get( m.geometry );
			if ( G === undefined ) { const l = []; for ( let i = 0; i < c.count; i ++ ) l.push( ( c.getX( i ) + c.getY( i ) + c.getZ( i ) ) / 3 ); const mid = [ ...l ].sort( ( a, b ) => a - b )[ l.length >> 1 ]; done.set( m.geometry, G = mid > 0.05 && l.filter( ( v ) => Math.abs( v - mid ) < 0.08 ).length < l.length / 2 ? repaint( m.geometry ) : null ); }
			if ( ! G ) return; m.geometry = G; m.material = m.material.clone(); m.material.color.set( PAINTS[ ( n ++ * 3 + 1 ) % PAINTS.length ] ); m.material.roughness = Math.min( m.material.roughness, 0.38 );

		} ); }

	}
	/** One of each car model that stands in the scene. */
	function models( names ) {

		const seen = new Set(), out = []; for ( const o of scene.children ) {

			if ( ! o.visible || o.userData.helper || o.userData.runtime || o.userData.place || o.isLight || o.isCamera ) continue; const src = o.userData.source || o.name.replace( /_?\d+$/, '' ), name = o.name + ' ' + src.split( '/' ).pop().replace( /_/g, ' ' );
			if ( names ? ! names.some( ( n ) => o.name === n || src === n ) : ! CARS.test( plain( name ) ) || NOT.test( name ) ) continue; if ( seen.has( src ) ) continue; seen.add( src ); let tris = 0, bones = false; o.traverse( ( x ) => { if ( x.isSkinnedMesh ) bones = true; else if ( x.isMesh ) tris += ( x.geometry.index?.count ?? x.geometry.attributes.position?.count ?? 0 ) / 3; } );
			if ( bones || ! tris || tris > 120000 ) continue; const k = partsOf( THREE, o ); if ( k.len < 2.4 || k.len > 13 || k.w > 3.2 ) continue; out.push( { ...k, tris, name: o.name, bus: /bus/i.test( name ), taxi: /taxi|cab\b/i.test( name ) } );

		}
		return out;

	}

	async function traffic( opt = {} ) {

		if ( typeof opt === 'number' ) opt = { cars: opt }; const at = place(); if ( ! at ) throw new Error( 'game.traffic needs a real place: call the tool real_place first. A place that was made with an older version has no lanes: build it again.' );
		for ( const k of Object.keys( opt ) ) if ( ! [ 'cars', 'models', 'buses', 'taxis', 'lights', 'seed' ].includes( k ) ) throw new Error( `game.traffic: there is no "${ k }". It takes cars (how many, 0 to 80), models (names of car models in the scene), buses, taxis, lights.` );
		tidyPaint(); remove(); const names = opt.models && [].concat( opt.models ), found = models( names ), missing = ( names || [] ).filter( ( n ) => ! found.some( ( f ) => f.name === n ) && ! scene.getObjectByName( n ) ); if ( missing.length ) throw new Error( `game.traffic: there is no car called ${ missing.join( ', ' ) } in the scene.` );
		const D = at.userData.traffic, net = sim.makeNetwork( D.roads, { width: ( k ) => D.width[ k ], left: D.left } ), n = Math.max( 0, Math.min( 80, opt.cars ?? 32 ) );
		const heavy = [ ...found ].sort( ( a, b ) => a.tris - b.tris ); while ( heavy.length > 1 && heavy.at( - 1 ).tris > 30000 ) heavy.pop(); // a show car of 65,000 triangles stays where it is parked
		const cars = heavy.filter( ( f ) => ! f.bus && ! f.taxi ).slice( 0, 7 ); if ( ! cars.length ) cars.push( { ...plainCar( THREE ), own: true, name: 'plain car' } ); kinds = cars.map( ( c ) => ( { ...c, share: 8 / cars.length } ) );
		if ( opt.taxis !== false ) { const c = found.find( ( f ) => f.taxi ) || cars.find( ( f ) => /sedan/i.test( f.name ) ) || cars.find( ( f ) => ! /pickup|truck|suv|jeep/i.test( f.name ) ) || cars[ 0 ]; kinds.push( { ...c, taxi: true, name: 'taxi', share: 1.2, paint: found.some( ( f ) => f.taxi ) ? null : '#f2b21b' } ); }
		if ( opt.buses !== false && net.edges.some( ( e ) => /primary|secondary|trunk/.test( e.k ) ) ) kinds.push( { ...( found.find( ( f ) => f.bus ) || bus( THREE ) ), bus: true, name: 'bus', share: 0.6 } );
		T = sim.makeTraffic( net, { count: n, kinds, seed: opt.seed || 5, near: hero() ? [ hero().position.x, hero().position.z ] : [ 0, 0 ] } );
		G = new THREE.Group(); G.name = 'traffic'; G.userData.runtime = G.userData.helper = true; scene.add( G );
		for ( const [ i, k ] of kinds.entries() ) { k.cars = T.cars.filter( ( c ) => c.kind === i ); k.meshes = k.parts.map( ( part ) => {

			const mats = [].concat( part.material ), painted = mats.some( isPaint ), mat = mats.map( ( x ) => { if ( ! painted || ! isPaint( x ) ) return x; const y = x.clone(); if ( ! y.map ) y.color.set( '#ffffff' ); y.roughness = Math.min( y.roughness, 0.38 ); return y; } ), one = new THREE.InstancedMesh( painted && ! mats.some( ( x ) => x.map ) ? repaint( part.geometry ) : part.geometry, mat.length > 1 ? mat : mat[ 0 ], Math.max( 1, k.cars.length ) ); one.count = k.cars.length; one.name = 'traffic_' + k.name; one.castShadow = one.receiveShadow = true;
			if ( painted && ( k.paint || ! k.taxi ) && ! k.bus ) k.cars.forEach( ( c, j ) => one.setColorAt( j, col.set( k.paint || PAINTS[ ( c.id * 7 + j * 3 ) % PAINTS.length ] ) ) ); one.userData.part = part.matrix; one.userData.painted = painted; return mine( one );

		} ); }
		for ( const k of kinds ) k.lamps = lampPlaces( THREE, k );
		// head and tail lamps, the light they throw on the road at night, and the sign of a taxi
		const lamp = new THREE.MeshBasicMaterial( { name: 'traffic_lamp', toneMapped: false } ); lamps = mine( new THREE.InstancedMesh( new THREE.BoxGeometry( 0.2, 0.085, 0.03 ), lamp, T.cars.length * 5 || 1 ) ); lamps.name = 'traffic_lamps'; for ( let i = 0; i < lamps.count; i ++ ) lamps.setColorAt( i, col.set( '#000' ) );
		const c = document.createElement( 'canvas' ); c.width = 64; c.height = 128; const g = c.getContext( '2d' ); const px = g.createImageData( 64, 128 ); for ( let y = 0; y < 128; y ++ ) for ( let x = 0; x < 64; x ++ ) { const far = 1 - y / 127, spread = 5 + far * 17; let v = 0; for ( const s of [ - 1, 1 ] ) v += Math.exp( - ( ( ( x - 31.5 - s * ( 9 + far * 4 ) ) / spread ) ** 2 ) ); v *= Math.min( 1, far * 7 ) * ( 1 - far ) ** 1.6 * Math.min( 1, Math.min( x, 63 - x ) / 10 ); const i = ( y * 64 + x ) * 4; px.data[ i ] = 255; px.data[ i + 1 ] = 236; px.data[ i + 2 ] = 204; px.data[ i + 3 ] = Math.min( 255, v * 235 ); } g.putImageData( px, 0, 0 ); // two cones that fade out ahead
		const tex = new THREE.CanvasTexture( c ); tex.colorSpace = THREE.SRGBColorSpace; tex.premultiplyAlpha = false; pools = mine( new THREE.InstancedMesh( new THREE.PlaneGeometry( 4.6, 13 ).rotateX( - Math.PI / 2 ).translate( 0, 0.03, 6.2 ), new THREE.MeshBasicMaterial( { name: 'traffic_beam', map: tex, color: new THREE.Color().setScalar( 0.11 ), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } ), T.cars.length || 1 ) ); pools.name = 'traffic_beams'; pools.renderOrder = 2;
		if ( opt.lights !== false ) signals = makeSignals( net );
		const live = () => { people = []; scene.traverse( ( o ) => { if ( ! o.isSkinnedMesh ) return; let top = o; while ( top.parent && top.parent !== scene ) top = top.parent; if ( top !== hero() && ! people.includes( top ) ) people.push( top ); } ); };
		game.onPlay?.( live ); live(); draw(); onFrame( frame ); handle = game.cars = { get cars() { return T.cars.filter( ( x ) => ! x.off ); }, near, take, put, copy, kinds, sim: T, lights: net.junctions.filter( ( j ) => j.lit ).length };
		handle.said = `${ T.cars.length } vehicles drive on ${ net.lanes.length } lanes: ${ kinds.filter( ( k ) => k.cars.length ).map( ( k ) => `${ k.cars.length } ${ k.name }` ).join( ', ' ) }; traffic lights at ${ handle.lights } crossings${ D.left ? '; they drive on the left here' : '' }.${ found.length ? '' : ' There is no car model in the scene, so they are plain ones: add_asset one or two cars at parking_places and save this script again.' }`;
		return handle;

	}
	/** Paint that is baked into the corners of the shape (also blotchy paint) becomes white, so that every car can have its own colour. Lamps stay as they are. */
	function repaint( g ) {

		const c = g.attributes.color; if ( ! c ) return g; const n = c.count, lum = []; for ( let i = 0; i < n; i ++ ) lum.push( ( c.getX( i ) + c.getY( i ) + c.getZ( i ) ) / 3 ); const mid = [ ...lum ].sort( ( a, b ) => a - b )[ n >> 1 ], a = new Float32Array( n * 3 ).fill( 1 ), out = g.clone();
		if ( mid < 0.3 ) for ( let i = 0; i < n; i ++ ) if ( lum[ i ] > 0.6 ) a.fill( 1.6, i * 3, i * 3 + 3 ); out.setAttribute( 'color', new THREE.BufferAttribute( a, 3 ) ); return out;

	}
	const isPaint = ( x ) => /paint|sb_car$|car.?body|^body|bodywork|carrosserie|lack/i.test( x.name || '' ) && ! /glass|interior/i.test( x.name );

	/** Poles with three lamps beside every stop line, in the colours of js/traffic-sim.js. */
	function makeSignals( net ) {

		const at = []; for ( const j of net.junctions ) if ( j.lit ) for ( const e of j.ends ) { if ( ! e.ins.length ) continue; const side = net.left ? 1 : - 1, w = e.w / 2 + 0.55, d = Math.max( 1, e.cut - 0.4 ), r = [ - e.d[ 1 ] * side, e.d[ 0 ] * side ]; at.push( { j, e, x: e.at[ 0 ] + e.d[ 0 ] * d + r[ 0 ] * w, z: e.at[ 1 ] + e.d[ 1 ] * d + r[ 1 ] * w, turn: Math.atan2( e.d[ 0 ], e.d[ 1 ] ), arm: Math.min( 5.5, Math.max( 0, e.w / 2 - 1.5 ) ), r } ); }
		const metal = new THREE.MeshStandardMaterial( { name: 'signal_pole', color: '#3c4043', roughness: 0.5, metalness: 0.6 } ), black = new THREE.MeshStandardMaterial( { name: 'signal_box', color: '#17181a', roughness: 0.6 } ), N = at.length || 1, make = ( g, mat, n, name ) => { const o = mine( new THREE.InstancedMesh( g, mat, n ) ); o.name = name; o.castShadow = true; return o; };
		const pole = make( new THREE.CylinderGeometry( 0.07, 0.1, 5.6, 10 ).translate( 0, 2.8, 0 ), metal, N, 'signal_poles' ), arm = make( new THREE.CylinderGeometry( 0.045, 0.06, 1, 8 ).rotateZ( Math.PI / 2 ), metal, N, 'signal_arms' ), head = make( new THREE.BoxGeometry( 0.36, 1.02, 0.24 ), black, N * 2, 'signal_heads' ), light = make( new THREE.SphereGeometry( 0.115, 12, 8 ).scale( 1, 1, 0.45 ), new THREE.MeshBasicMaterial( { name: 'signal_light', toneMapped: false } ), N * 6, 'signal_lights' ); light.castShadow = false;
		if ( ! at.length ) for ( const o of [ pole, arm, head, light ] ) o.count = 0;
		at.forEach( ( s, i ) => { q.setFromAxisAngle( UP, s.turn ); pole.setMatrixAt( i, m.compose( p.set( s.x, 0, s.z ), q, one ) ); const way = net.left ? 1 : - 1, mid = new THREE.Vector3( way * s.arm / 2, 0, 0 ).applyQuaternion( q ); arm.setMatrixAt( i, m.compose( p.set( s.x + mid.x, 5.45, s.z + mid.z ), q, new THREE.Vector3( s.arm, 1, 1 ) ) );
			[ [ way * s.arm, 5.15 ], [ way * 0.0, 2.9 ] ].forEach( ( [ x, y ], k ) => { const H = new THREE.Vector3( x, y, k ? 0.22 : 0.05 ).applyQuaternion( q ); head.setMatrixAt( i * 2 + k, m.compose( p.set( s.x + H.x, H.y, s.z + H.z ), q, one ) ); for ( let l = 0; l < 3; l ++ ) { const P = new THREE.Vector3( x, y + 0.31 - l * 0.31, k ? 0.35 : 0.18 ).applyQuaternion( q ); light.setMatrixAt( i * 6 + k * 3 + l, m.compose( p.set( s.x + P.x, P.y, s.z + P.z ), q, one ) ); light.setColorAt( i * 6 + k * 3 + l, col.set( '#000' ) ); } } ); } );
		return { at, light, last: [] };

	}
	const ON = { red: [ '#ff2a1c', '#120f02', '#02120a' ], yellow: [ '#1a0302', '#ffb419', '#02120a' ], green: [ '#1a0302', '#120f02', '#25ff8c' ] };
	function colours() { if ( ! signals ) return; signals.at.forEach( ( s, i ) => { const now = sim.lightOf( s.j, s.e ); if ( signals.last[ i ] === now ) return; signals.last[ i ] = now; for ( let k = 0; k < 6; k ++ ) signals.light.setColorAt( i * 6 + k, col.set( ON[ now ][ k % 3 ] ) ); signals.light.instanceColor.needsUpdate = true; } ); }

	const dark = () => { const h = game.hour?.() ?? 12; return h < 6.6 || h > 17.6; };
	function draw() {

		const night = dark(); let L = 0;
		for ( const k of kinds ) k.cars.forEach( ( c, i ) => {

			const gone = c.off || c.taken; q.setFromAxisAngle( UP, c.a ); m.compose( p.set( c.x, 0, c.z ), q, one ); if ( gone ) m.copy( nil ); for ( const o of k.meshes ) o.setMatrixAt( i, t4.multiplyMatrices( m, o.userData.part ) );
			const z = k.len / 2; // a model has lamps of its own: these are only their light; the back is always red, because some models have white lamps there
			for ( let n = 0; n < 4; n ++ ) { const on = night || k.own || n > 1; lamps.setMatrixAt( L, on ? t4.multiplyMatrices( m, I( THREE, ...k.lamps[ n ] ) ) : nil ); lamps.setColorAt( L ++, col.set( n < 2 ? '#fff3da' : '#ff1c10' ).multiplyScalar( n < 2 ? ( night ? 3 : 0.75 ) : c.brake ? 2.2 : night ? 0.7 : 0.18 ) ); }
			if ( k.taxi ) { t4.multiplyMatrices( m, I( THREE, 0, k.h + 0.05, - 0.1 ).multiply( new THREE.Matrix4().makeScale( 2, 1.6, 5 ) ) ); lamps.setColorAt( L, col.set( '#ffd97a' ).multiplyScalar( night ? 1.6 : 0.85 ) ); } else t4.copy( nil ); lamps.setMatrixAt( L ++, t4 );
			pools.setMatrixAt( c.id, night && ! gone ? t4.multiplyMatrices( m, I( THREE, 0, 0, z ) ) : nil );

		} );
		for ( const k of kinds ) for ( const o of k.meshes ) o.instanceMatrix.needsUpdate = true; lamps.instanceMatrix.needsUpdate = pools.instanceMatrix.needsUpdate = true; if ( lamps.instanceColor ) lamps.instanceColor.needsUpdate = true; colours();

	}
	const forward = new THREE.Vector3();
	/** Would the player see a car appear here? Close by, or in front of the camera and not very far. */
	const seen = ( x, z ) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot( dx, dz ); if ( d < 40 ) return true; camera.getWorldDirection( forward ); return d < 170 && ( dx * forward.x + dz * forward.z ) / d > 0.35; };
	let last = null;
	function frame( t, dt ) {

		if ( ! T || ! G?.parent ) return; if ( game.shell?.made && ! game.running && game.shell.state !== 'title' ) return; // stands still in the pause menu
		dt = Math.min( dt || 0, 0.1 ); const things = [], h = hero(); if ( h && h.visible && ! handle.driving ) { const v = last ? Math.hypot( h.position.x - last[ 0 ], h.position.z - last[ 1 ] ) / Math.max( dt, 1e-3 ) : 0; last = [ h.position.x, h.position.z ]; if ( v < 40 && h.position.y < 3 ) things.push( { x: h.position.x, z: h.position.z, r: 0.35 } ); }
		if ( handle.things ) things.push( ...handle.things ); for ( const o of people ) if ( o.visible ) things.push( { x: o.position.x, z: o.position.z, r: 0.3 } );
		for ( let left = dt; left > 1e-4; left -= 0.034 ) T.step( Math.min( left, 0.034 ), { things, seen, at: [ camera.position.x, camera.position.z ] } );
		if ( h && h.visible && ! handle.driving && h.position.y < 2 ) push( h ); draw();

	}
	/** Nobody walks through a car: out of its side by the shortest way. */
	function push( h ) { for ( const c of T.cars ) { if ( c.off || c.taken ) continue; const dx = h.position.x - c.x, dz = h.position.z - c.z; if ( dx * dx + dz * dz > 64 ) continue; const s = Math.sin( c.a ), k = Math.cos( c.a ), f = dx * s + dz * k, r = dx * k - dz * s, F = c.len / 2 + 0.3 - Math.abs( f ), R = c.w / 2 + 0.3 - Math.abs( r ); if ( F <= 0 || R <= 0 ) continue; const [ a, b ] = F < R ? [ Math.sign( f ) * F, 0 ] : [ 0, Math.sign( r || 1 ) * R ]; h.position.x += s * a + k * b; h.position.z += k * a - s * b; } }
	/** The nearest car within r metres, or null. */
	const near = ( x, z, r = 4 ) => T.cars.filter( ( c ) => ! c.off && ! c.taken ).map( ( c ) => [ Math.hypot( c.x - x, c.z - z ), c ] ).filter( ( e ) => e[ 0 ] < r ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] )[ 0 ]?.[ 1 ] || null;
	/** Take a car out of the traffic (somebody gets in); put( car ) gives it back to the traffic somewhere else. */
	const take = ( c ) => { T.leave( c ); c.taken = true; return kinds[ c.kind ]; }, put = ( c ) => { c.taken = false; };
	/** The same car as an object of its own, in the same paint. */
	const copy = ( c ) => { const k = kinds[ c.kind ], j = k.cars.indexOf( c ), out = new THREE.Group(); for ( const e of k.meshes ) { let mat = e.material; if ( e.userData.painted && e.instanceColor ) { e.getColorAt( j, col ); mat = Array.isArray( mat ) ? mat.map( ( x ) => { if ( ! isPaint( x ) ) return x; const y = x.clone(); y.color.multiply( col ); return y; } ) : mat.clone(); if ( ! Array.isArray( mat ) ) mat.color.multiply( col ); } const o = new THREE.Mesh( e.geometry, mat ); o.applyMatrix4( e.userData.part ); o.castShadow = o.receiveShadow = true; o.raycast = () => {}; out.add( o ); } const b = new THREE.Mesh( pools.geometry, pools.material ); b.position.set( 0, 0, k.len / 2 ); b.renderOrder = 2; b.raycast = () => {}; b.onBeforeRender = () => {}; b.visible = dark(); out.add( b ); return out; };
	function remove() { if ( ! G ) return; const keep = new Set(); for ( const k of kinds ) if ( ! k.own ) for ( const e of k.parts ) keep.add( e.geometry ).add( e.material ); G.removeFromParent(); G.traverse( ( o ) => { if ( ! o.isMesh ) return; if ( ! keep.has( o.geometry ) ) o.geometry.dispose(); for ( const x of [].concat( o.material ) ) if ( ! keep.has( x ) && ! [ ...keep ].some( ( e ) => Array.isArray( e ) && e.includes( x ) ) ) { if ( ! [ ...keep ].some( ( e ) => e.map && e.map === x.map ) ) x.map?.dispose(); x.dispose(); } o.dispose?.(); } ); G = T = signals = null; kinds = []; if ( game.cars === handle ) game.cars = null; handle = null; }

	return { traffic, remove };

}
