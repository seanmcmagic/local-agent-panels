// game.ocean and game.float: a sea with real waves, and things that ride on it. No imports: the panel and an exported game hand in what is needed.
// The waves are a sum of Gerstner waves (points move in circles, so crests are sharp and troughs are wide). The same sum is worked out on the
// graphics card for the picture and here for game.sea.height( x, z ), so a ship sits on the water that is drawn. White foam comes where the
// surface folds together (the Jacobian of the waves), along the shore, and behind ships.
//
//   makeSea( THREE, { scene, camera, renderer, game, onFrame } ) -> { ocean, float }

const N = 20, SHIPS = 8;
export const SEAS = { calm: 0.18, breezy: 0.7, rough: 2.2, storm: 4.5 }; // height of the bigger waves, in metres, crest to trough

/** The waves of a sea of this height: [ { kx, kz, k, a, w, p } ]. Long ones run with the wind, short ones spread to the sides. */
export function makeWaves( height, wind = 30, seed = 1 ) {

	let s = seed * 7919 + 17; const rnd = () => ( s = ( s * 16807 ) % 2147483647 ) / 2147483647, peak = 5 + 22 * height, long = peak * 1.45, short = Math.max( 0.7, peak / 28 ), out = [];
	for ( let i = 0; i < N; i ++ ) {

		const u = ( i + 0.7 * ( rnd() - 0.5 ) ) / ( N - 1 ), L = long * Math.pow( short / long, Math.min( 1, Math.max( 0, u ) ) ), f = Math.sqrt( peak / L ), k = 2 * Math.PI / L;
		const side = ( rnd() + rnd() + rnd() - 1.5 ) * ( 0.55 + 0.75 * Math.min( 1, u * 1.4 ) ), dir = wind * Math.PI / 180 + side;
		out.push( { k, kx: Math.sin( dir ) * k, kz: Math.cos( dir ) * k, a: Math.sqrt( Math.pow( f, - 4 ) * Math.exp( - 1.25 * Math.pow( f, - 4 ) ) ), w: Math.sqrt( 9.81 * k ), p: rnd() * 6.283 } );

	}
	const sum = Math.sqrt( out.reduce( ( t, q ) => t + q.a * q.a / 2, 0 ) ); for ( const q of out ) q.a *= height / 4 / sum;
	return out;

}

const HEAD = /* glsl */`
uniform vec4 seaW[ ${ N } ]; uniform vec2 seaP[ ${ N } ]; uniform vec4 seaBox; uniform vec4 seaSet; uniform sampler2D seaFloor; // seaW: kx, kz, height, k; seaP: phase now; seaBox: middle x, z, half size, 1 = there is a picture of the bottom; seaSet: chop, wave height, level, time
varying vec2 vSeaP; varying float vSeaH, vSeaDamp;
float seaBed( vec2 p ) { vec2 u = ( p - seaBox.xy ) / seaBox.z; float e = max( abs( u.x ), abs( u.y ) ); return seaBox.w < 0.5 || e > 1.0 ? - 60.0 : mix( texture2D( seaFloor, u * 0.5 + 0.5 ).r, - 60.0, smoothstep( 0.9, 1.0, e ) ); }
float seaCalm( float bed ) { return clamp( ( seaSet.z - bed ) / ( seaSet.y * 1.5 + 0.7 ), 0.05, 1.0 ); } // waves get lower where it is shallow
`;
const VERT = /* glsl */`
	vSeaP = ( modelMatrix * vec4( position, 1.0 ) ).xz; vSeaDamp = seaCalm( seaBed( vSeaP ) );
	{ float cell = max( 0.35, distance( vSeaP, cameraPosition.xz ) * 0.034 ); vec3 d = vec3( 0.0 );
	for ( int i = 0; i < ${ N }; i ++ ) { vec4 w = seaW[ i ]; float f = clamp( 6.2832 / w.w / cell - 1.6, 0.0, 1.0 ) * vSeaDamp * w.z, ph = dot( w.xy, vSeaP ) + seaP[ i ].x; d.xz -= seaSet.x * f * w.xy / w.w * sin( ph ); d.y += f * cos( ph ); }
	transformed += d; vSeaH = d.y; }`;
const FRAG_HEAD = HEAD + /* glsl */`
uniform sampler2D seaRipple; uniform vec3 seaDeep, seaShallow; uniform vec4 seaShip[ ${ SHIPS } ], seaHull[ ${ SHIPS } ]; uniform float seaFoamy; // seaShip: x, z, way x, way z; seaHull: half length, half width, speed, 1 = here
float seaWhite = 0.0;
vec2 seaRnd( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
// foam is a net of bubbles: strands between round holes
float seaNet( vec2 p ) { vec2 c = floor( p ), f = p - c; float a = 9.0, b = 9.0; for ( int x = - 1; x <= 1; x ++ ) for ( int y = - 1; y <= 1; y ++ ) { vec2 g = vec2( float( x ), float( y ) ), o = seaRnd( c + g ), r = g + 0.5 + 0.42 * sin( seaSet.w * 0.35 + 6.283 * o ) - f; float d = dot( r, r ); if ( d < a ) { b = a; a = d; } else if ( d < b ) b = d; } return 1.0 - clamp( ( sqrt( b ) - sqrt( a ) ) * 1.6, 0.0, 1.0 ); }`;
const FRAG = /* glsl */`
	{ vec2 p = vSeaP; float px = max( length( dFdx( p ) ), length( dFdy( p ) ) ), away = length( vViewPosition ), sx = 0.0, sz = 0.0, jx = 1.0, jz = 1.0, jc = 0.0;
	for ( int i = 0; i < ${ N }; i ++ ) { vec4 w = seaW[ i ]; float f = clamp( 6.2832 / w.w / px * 0.35 - 0.7, 0.0, 1.0 ) * vSeaDamp * w.z, ph = dot( w.xy, p ) + seaP[ i ].x, s = sin( ph ) * f, c = cos( ph ) * f * seaSet.x / w.w; sx -= s * w.x; sz -= s * w.y; jx -= c * w.x * w.x; jz -= c * w.y * w.y; jc -= c * w.x * w.y; }
	vec2 at = p + vec2( 0.0 ); float t = seaSet.w, near = 1.0 / ( 1.0 + away * 0.012 ), rip = ( 0.1 + 0.16 * min( 1.0, seaSet.y / 1.5 ) ) * near;
	vec2 r = ( texture2D( seaRipple, at * 0.23 + vec2( 0.021, 0.034 ) * t ).xy + texture2D( seaRipple, at.yx * 0.071 - vec2( 0.013, 0.009 ) * t ).xy + texture2D( seaRipple, at * 0.61 - vec2( 0.05, 0.03 ) * t ).xy - 1.5 ) * rip * 1.6;
	vec3 up = normalize( cross( vec3( jc, sz + r.y, jz ), vec3( jx, sx + r.x, jc ) ) ); if ( up.y < 0.0 ) up = - up;
	{ vec3 eye = normalize( cameraPosition - vec3( p.x, seaSet.z + vSeaH, p.y ) ), m = reflect( - eye, up ); if ( eye.y > 0.0 && m.y < 0.14 ) { m.y = 0.14 + 0.3 * min( 0.4, 0.14 - m.y ); up = normalize( normalize( m ) + eye ); } } // a wave that would mirror what is under the horizon mirrors the low sky instead
	float bed = seaBed( p ), deep = max( 0.0, seaSet.z + vSeaH - bed ), fold = jx * jz - jc * jc, white = smoothstep( 0.52, 0.02, fold ) * seaFoamy + smoothstep( 0.75, 0.3, fold ) * 0.3 * seaFoamy;
	if ( seaBox.w > 0.5 ) { float edge = smoothstep( 1.5 + seaSet.y * 0.5, 0.0, deep ); white = max( white, edge * ( 0.5 + 0.5 * sin( deep * 5.0 + t * 1.2 + r.x * 14.0 ) ) * 0.9 + smoothstep( 0.22, 0.02, deep ) * 0.7 ); }
	for ( int i = 0; i < ${ SHIPS }; i ++ ) { vec4 s = seaShip[ i ], h = seaHull[ i ]; if ( h.w < 0.5 ) continue; vec2 q = p - s.xy; float along = dot( q, s.zw ), side = abs( q.x * s.w - q.y * s.z ), back = h.x - along, v = clamp( h.z / 5.0, 0.0, 1.0 );
		if ( along * along / ( h.x * h.x * 0.8 ) + side * side / ( h.y * h.y * 0.62 ) < 1.0 ) discard; // no water inside the hull
		float ring = along * along / ( h.x * h.x ) + side * side / ( h.y * h.y ); white = max( white, smoothstep( 1.7, 1.0, ring ) * ( 0.25 + 0.6 * v ) );
		if ( back > 0.0 && v > 0.02 ) { float len = 6.0 + h.z * 7.0, old = max( 0.0, - along - h.x ), wide = h.y * 0.75 + old * 0.09, arm = abs( side - h.y * 0.8 - back * 0.3 ); white = max( white, v * exp( - old / len ) * smoothstep( wide * 1.25, wide * 0.4, side ) * step( along, - h.x * 0.6 ) ); white = max( white, v * 0.75 * exp( - back / len ) * smoothstep( 0.5 + back * 0.07, 0.0, arm ) ); } }
	white = clamp( white, 0.0, 1.0 ); if ( white > 0.01 ) { float net = mix( seaNet( at * 1.5 ), seaNet( at * 3.7 + 9.0 ), 0.4 ); net = mix( net, 0.62, smoothstep( 60.0, 260.0, away ) ); seaWhite = smoothstep( 1.02 - white, 1.3 - white * 0.75, net + white * 0.3 ); }
	float murk = 1.0 - exp( - deep * 0.34 ); diffuseColor.rgb = mix( mix( seaShallow, seaDeep, murk ), vec3( 0.86, 0.9, 0.92 ), seaWhite );
	diffuseColor.a = max( clamp( 1.0 - exp( - deep * 1.15 ), 0.0, 1.0 ), seaWhite * smoothstep( 0.0, 0.05, deep ) ); roughnessFactor = mix( mix( 0.07, 0.3, smoothstep( 40.0, 1200.0, away ) ), 0.95, seaWhite );
	normal = normalize( ( viewMatrix * vec4( mix( up, normalize( up + vec3( 0.0, 0.8, 0.0 ) ), seaWhite ), 0.0 ) ).xyz ); if ( ! gl_FrontFacing ) normal = - normal; }`;
// the sun shines through the top of a wave from behind
const GLOW = /* glsl */`
	#if NUM_DIR_LIGHTS > 0
	{ float high = clamp( vSeaH / ( seaSet.y + 0.05 ) + 0.25, 0.0, 1.0 ), back = pow( max( 0.0, dot( normalize( vViewPosition ), - directionalLights[ 0 ].direction ) ), 3.0 ); reflectedLight.directDiffuse += directionalLights[ 0 ].color * seaShallow * high * ( 0.018 + 0.16 * back ) * ( 1.0 - seaWhite ); }
	#endif`;

export function makeSea( THREE, { scene, camera, renderer, game, onFrame } ) {

	const V3 = THREE.Vector3; let sea = null, waves = [], bed = null, time = 0; const riders = new Map(), grids = [], U = {}, chop = { v: 1 }, now = { height: 0.7, level: 0 };
	const floorAt = ( x, z ) => { if ( ! bed ) return - 60; const n = bed.n, u = ( ( x - bed.x ) / bed.half * 0.5 + 0.5 ) * n - 0.5, v = ( ( z - bed.z ) / bed.half * 0.5 + 0.5 ) * n - 0.5; if ( u < 0 || v < 0 || u >= n - 1 || v >= n - 1 ) return - 60; const i = Math.floor( u ), j = Math.floor( v ), f = u - i, g = v - j, d = bed.d; return ( d[ j * n + i ] * ( 1 - f ) + d[ j * n + i + 1 ] * f ) * ( 1 - g ) + ( d[ ( j + 1 ) * n + i ] * ( 1 - f ) + d[ ( j + 1 ) * n + i + 1 ] * f ) * g; };
	const move = ( x, z, out ) => { const c = Math.min( 1, Math.max( 0.05, ( now.level - floorAt( x, z ) ) / ( now.height * 1.5 + 0.7 ) ) ); let dx = 0, dy = 0, dz = 0; for ( const w of waves ) { const ph = w.kx * x + w.kz * z + w.p - w.w * time, s = Math.sin( ph ) * w.a * chop.v / w.k; dx -= s * w.kx; dz -= s * w.kz; dy += w.a * Math.cos( ph ); } out[ 0 ] = dx * c; out[ 1 ] = dy * c; out[ 2 ] = dz * c; return out; };
	const D = [ 0, 0, 0 ];
	/** The water at this place now, in metres (the drawn wave: the points of a wave also move sideways, so look for the one that ends up here). */
	const height = ( x, z ) => { if ( ! sea ) return now.level; let a = x, b = z; for ( let i = 0; i < 4; i ++ ) { move( a, b, D ); a = x - D[ 0 ]; b = z - D[ 2 ]; } move( a, b, D ); return now.level + D[ 1 ]; };
	const depth = ( x, z ) => height( x, z ) - floorAt( x, z );

	// ---- the bottom: a picture from straight above of everything that stands in the water, so the sea knows where it is shallow
	const stands = () => scene.children.filter( ( o ) => { if ( ! o.visible || o === sea || o.isLight || o.isCamera || o.userData.helper || o.userData.runtime || riders.has( o ) || /boat|ship|raft|buoy|dock|pier|jetty|bridge|player|hero|gull|bird|cloud|sky|sun|water|sea\b|ocean/i.test( o.name + ' ' + ( o.userData.source || '' ) ) || o.userData.float ) return false; const b = new THREE.Box3().setFromObject( o ); return ! b.isEmpty() && b.min.y < now.level - 0.05 && b.max.y > now.level - 25 && b.max.x - b.min.x > 1.5; } );
	const key = ( list ) => list.map( ( o ) => o.id + ':' + o.position.toArray().map( ( v ) => v.toFixed( 1 ) ) + ':' + o.scale.x.toFixed( 2 ) ).join( ' ' );
	function sound( list = stands() ) {

		bed?.tex.dispose(); bed = null; if ( list.length && ! renderer.isWebGPURenderer ) {

			const box = new THREE.Box3(); for ( const o of list ) box.expandByObject( o ); const c = box.getCenter( new V3() ), half = Math.min( 700, Math.max( box.max.x - box.min.x, box.max.z - box.min.z ) / 2 * 1.12 + 4 ), n = 512, top = box.max.y + 1;
			const rt = new THREE.WebGLRenderTarget( n, n, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } ), cam = new THREE.OrthographicCamera( - half, half, half, - half, 0.1, top - now.level + 80 ), was = { rt: renderer.getRenderTarget(), over: scene.overrideMaterial, back: scene.background, clear: renderer.getClearColor( new THREE.Color() ), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.autoUpdate }, hidden = scene.children.filter( ( o ) => o.visible && ! list.includes( o ) );
			cam.position.set( c.x, top, c.z ); cam.up.set( 0, 0, - 1 ); cam.lookAt( c.x, top - 1, c.z ); cam.updateMatrixWorld( true );
			const mat = new THREE.ShaderMaterial( { side: THREE.DoubleSide, vertexShader: 'varying float vY;\nvoid main() { vec4 q = vec4( position, 1.0 );\n#ifdef USE_BATCHING\n#endif\n#ifdef USE_INSTANCING\nq = instanceMatrix * q;\n#endif\nq = modelMatrix * q; vY = q.y; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4( vY, 0.0, 0.0, 1.0 ); }' } );
			const px = new Float32Array( n * n * 4 ); for ( const o of hidden ) o.visible = false;
			try { scene.overrideMaterial = mat; scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.setClearColor( 0x000000, 0 ); renderer.setRenderTarget( rt ); renderer.clear(); renderer.render( scene, cam ); renderer.readRenderTargetPixels( rt, 0, 0, n, n, px ); }
			finally { for ( const o of hidden ) o.visible = true; scene.overrideMaterial = was.over; scene.background = was.back; renderer.shadowMap.autoUpdate = was.shadow; renderer.setClearColor( was.clear, was.alpha ); renderer.setRenderTarget( was.rt ); rt.dispose(); mat.dispose(); }
			// row 0 of the picture is its lower edge = +z; an island that ends straight down at the water still gets a slope of a few metres around it
			const d = new Float32Array( n * n ).fill( - 60 ); for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { const q = ( ( n - 1 - j ) * n + i ) * 4; if ( px[ q + 3 ] > 0.5 ) d[ j * n + i ] = px[ q ]; }
			const step = 2 * half / n, fall = step * 0.34; for ( const [ a, b, s ] of [ [ 0, n, 1 ], [ n - 1, - 1, - 1 ] ] ) for ( let j = a; j !== b; j += s ) for ( let i = a; i !== b; i += s ) { let m = d[ j * n + i ]; for ( const [ x, y, l ] of [ [ - s, 0, 1 ], [ 0, - s, 1 ], [ - s, - s, 1.414 ], [ s, - s, 1.414 ] ] ) { const u = i + x, w = j + y; if ( u >= 0 && w >= 0 && u < n && w < n ) m = Math.max( m, Math.min( d[ w * n + u ], now.level - 0.1 ) - fall * l ); } d[ j * n + i ] = m; }
			const h = new Uint16Array( n * n ); for ( let i = 0; i < d.length; i ++ ) h[ i ] = THREE.DataUtils.toHalfFloat( d[ i ] ); const tex = new THREE.DataTexture( h, n, n, THREE.RedFormat, THREE.HalfFloatType ); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
			bed = { x: c.x, z: c.z, half, n, d, tex };

		}
		if ( U.seaFloor ) { U.seaFloor.value = bed?.tex || null; U.seaBox.value.set( bed?.x || 0, bed?.z || 0, bed?.half || 1, bed ? 1 : 0 ); } sound.key = key( list );

	}

	/** One sea per scene; calling it again changes the one that is there. { waves: 'calm' | 'breezy' | 'rough' | 'storm' or metres, wind: degrees the waves run to (0 = +z, 90 = +x), level, color, shallow, foam: 0 to 2 } */
	function ocean( opt = {} ) {

		if ( renderer.isWebGPURenderer ) throw new Error( 'game.ocean needs the WebGL renderer (Settings).' );
		const named = typeof opt.waves === 'string', h = opt.waves === undefined ? SEAS.breezy : named ? SEAS[ opt.waves.trim().toLowerCase() ] : + opt.waves;
		if ( ! ( h >= 0 && h <= 12 ) ) throw new Error( `game.ocean: waves is ${ Object.keys( SEAS ).join( ', ' ) }, or a height from 0 to 12 metres; got ${ JSON.stringify( opt.waves ) }.` );
		remove(); now.height = Math.max( 0.02, h ); now.level = + opt.level || 0; waves = makeWaves( now.height, opt.wind ?? 30, opt.seed ?? 1 );
		chop.v = Math.min( 1.15, 0.42 / Math.sqrt( waves.reduce( ( t, w ) => t + ( w.a * w.k ) ** 2 / 2, 0 ) ) );
		const v = ( value ) => ( { value } ), ripple = game.waterNormals(); ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping;
		Object.assign( U, { seaW: v( waves.map( ( w ) => new THREE.Vector4( w.kx, w.kz, w.a, w.k ) ) ), seaP: v( waves.map( () => new THREE.Vector2() ) ), seaBox: v( new THREE.Vector4() ), seaSet: v( new THREE.Vector4( chop.v, now.height, now.level, 0 ) ), seaFloor: v( null ), seaRipple: v( ripple ), seaDeep: v( new THREE.Color( opt.color || '#0a3d52' ) ), seaShallow: v( new THREE.Color( opt.shallow || '#2fa79a' ) ), seaFoamy: v( opt.foam ?? 1 ), seaShip: v( Array.from( { length: SHIPS }, () => new THREE.Vector4() ) ), seaHull: v( Array.from( { length: SHIPS }, () => new THREE.Vector4() ) ) } );
		// rings around the camera, close together near it and further apart far away
		const R = [ 0 ]; for ( let r = 0.4; r < 6000; r += Math.max( 0.4, r * 0.03 ) ) R.push( r ); const n = 220, p = new Float32Array( R.length * n * 3 ), ix = [];
		R.forEach( ( r, j ) => { for ( let i = 0; i < n; i ++ ) { const a = ( i + ( j % 2 ) / 2 ) / n * Math.PI * 2; p.set( [ Math.cos( a ) * r, 0, Math.sin( a ) * r ], ( j * n + i ) * 3 ); if ( j ) { const q = ( i + 1 ) % n, A = ( j - 1 ) * n + i, B = ( j - 1 ) * n + q, C = j * n + i, E = j * n + q; ix.push( A, E, C, A, B, E ); } } } );
		const g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.BufferAttribute( p, 3 ) ); g.setAttribute( 'normal', new THREE.BufferAttribute( new Float32Array( p.length ).map( ( _, i ) => i % 3 === 1 ? 1 : 0 ), 3 ) ); g.setIndex( ix ); g.boundingSphere = new THREE.Sphere( new V3(), 6000 );
		const m = new THREE.MeshStandardMaterial( { color: 0xffffff, roughness: 0.1, metalness: 0, transparent: true, side: THREE.DoubleSide } ); m.customProgramCacheKey = () => 'game-sea';
		m.onBeforeCompile = ( s ) => { Object.assign( s.uniforms, U ); s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\n' + HEAD ).replace( '#include <begin_vertex>', '#include <begin_vertex>\n' + VERT );
			s.fragmentShader = s.fragmentShader.replace( '#include <common>', '#include <common>\n' + FRAG_HEAD ).replace( '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG ).replace( '#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLOW ); };
		sea = new THREE.Mesh( g, m ); sea.name = 'sea'; sea.userData.runtime = sea.userData.sea = true; sea.userData.surface = 'water'; sea.frustumCulled = false; sea.receiveShadow = true; sea.castShadow = false; sea.raycast = () => {}; sea.position.y = now.level; scene.add( sea );
		sea.onBeforeRender = ( _, __, cam ) => { if ( cam.isPerspectiveCamera ) { const e = cam.matrixWorld.elements; sea.position.x = e[ 12 ]; sea.position.z = e[ 14 ]; sea.updateMatrixWorld(); sea.modelViewMatrix.multiplyMatrices( cam.matrixWorldInverse, sea.matrixWorld ); } };
		for ( const o of scene.children ) if ( o.isLineSegments && o.userData.helper && o.visible && Math.abs( o.position.y - now.level ) < 3 ) { o.visible = false; grids.push( o ); } // the editor's lines lie at the height of the water
		sound(); phases(); onFrame( tick ); game.sea = handle; for ( const o of scene.children ) if ( o.userData.float ) float( o, o.userData.float.opt || {} );
		return handle;

	}
	const handle = { height, depth, refresh: () => sound(), get waves() { return now.height; }, get level() { return now.level; } };
	function remove() { if ( ! sea ) return; sea.removeFromParent(); sea.geometry.dispose(); sea.material.dispose(); U.seaRipple?.value?.dispose(); bed?.tex.dispose(); bed = null; sea = null; riders.clear(); for ( const g of grids.splice( 0 ) ) g.visible = true; if ( game.sea === handle ) game.sea = null; }
	const phases = () => { waves.forEach( ( w, i ) => { U.seaP.value[ i ].x = ( w.p - w.w * time ) % ( 2 * Math.PI ); } ); U.seaSet.value.w = time % 3600; };

	/** Let something ride on the waves: it keeps its place and its direction (move it as always: position.x, position.z, rotation.y), the water sets its height and how it leans. { depth: metres of it under water, steady: 0 to 1, foam: false } */
	function float( what, opt = {} ) {

		const o = typeof what === 'string' ? scene.getObjectByName( what ) : what; if ( ! o?.isObject3D ) throw new Error( `game.float: there is no object ${ JSON.stringify( typeof what === 'string' ? what : String( what ) ) }.` );
		if ( ! sea ) throw new Error( 'game.float: make the sea first: await game.ocean( { waves: "breezy" } ).' );
		const seen = o.visible; o.visible = true; // something hidden for now (a broken crate) is measured all the same
		o.rotation.reorder( 'YXZ' ); const yaw = o.rotation.y, pos = o.position.clone(); o.rotation.set( 0, 0, 0 ); o.position.set( 0, 0, 0 ); o.updateWorldMatrix( true, true ); const b = new THREE.Box3(), one = new THREE.Box3(); o.traverseVisible( ( c ) => { if ( c.isMesh ) b.union( one.setFromObject( c, true ) ); } );
		const back = () => { o.visible = seen; o.position.copy( pos ); o.rotation.y = yaw; o.updateWorldMatrix( true, true ); }; if ( b.isEmpty() ) back(); if ( b.isEmpty() ) throw new Error( `game.float: "${ o.name }" has nothing to see yet; load the model first.` );
		const w = b.max.x - b.min.x, l = b.max.z - b.min.z, h = b.max.y - b.min.y, z = l >= w, wide = Math.min( w, l ), foot = pos.y + b.min.y, known = o.userData.float?.y;
		const under = opt.depth ?? ( known === undefined ? foot < now.level - 0.03 && foot > now.level - h * 0.7 ? now.level - foot : Math.min( h * 0.3, wide * 0.28 ) : null ), y = under === null ? known : - under - b.min.y;
		// the hull where it meets the water, without the bowsprit and the sails
		const line = new THREE.Box3(), v = new V3(), top = - y + h * 0.02 + 0.05; o.traverseVisible( ( c ) => { const P = c.isMesh && c.geometry.attributes.position; if ( P ) for ( let i = 0, step = Math.max( 1, Math.floor( P.count / 20000 ) ); i < P.count; i += step ) if ( v.fromBufferAttribute( P, i ).applyMatrix4( c.matrixWorld ).y < top ) line.expandByPoint( v ); } ); back();
		const c = line.isEmpty() ? b : line, lw = Math.max( 0.1, c.max.x - c.min.x ), ll = Math.max( 0.1, c.max.z - c.min.z ), long = z ? ll : lw;
		o.userData.float = { y, opt }; const f = { y, z, long, wide: z ? lw : ll, mx: ( c.min.x + c.max.x ) / 2, mz: ( c.min.z + c.max.z ) / 2, steady: Math.min( 1, Math.max( 0, opt.steady ?? 0 ) ), foam: opt.foam !== false && long > 1.2, x: pos.x, zz: pos.z, speed: 0, way: 1, set: false, up: 0, pitch: 0, roll: 0 }; riders.set( o, f ); ride( o, f, 0 );
		return { along: z ? 'z' : 'x', /** Sail: this many metres along the hull (minus = the other way). */ sail( m ) { const s = Math.sin( o.rotation.y ), c = Math.cos( o.rotation.y ); o.position.x += ( z ? s : c ) * m; o.position.z += ( z ? c : - s ) * m; }, get speed() { return f.speed; }, stop() { riders.delete( o ); delete o.userData.float; } };

	}
	function ride( o, f, dt ) {

		const r = o.rotation, s = Math.sin( r.y ), c = Math.cos( r.y ), x0 = o.position.x + f.mx * c + f.mz * s, z0 = o.position.z - f.mx * s + f.mz * c, half = f.long * 0.42, side = f.wide * 0.4; let sum = 0, a = 0, b = 0, aa = 0, bb = 0;
		for ( let i = - 2; i <= 2; i ++ ) for ( let j = - 1; j <= 1; j ++ ) { const u = i / 2 * half, v = j * side, lx = f.z ? v : u, lz = f.z ? u : v, h = height( x0 + lx * c + lz * s, z0 - lx * s + lz * c ) - now.level; sum += h; a += h * lz; b += h * lx; aa += lz * lz; bb += lx * lx; }
		const up = sum / 15, pitch = - Math.atan( a / aa ) * ( 1 - f.steady ), roll = Math.atan( b / bb ) * ( 1 - f.steady ), k = f.set && dt > 0 ? 1 - Math.exp( - dt / ( 0.05 + 0.035 * Math.sqrt( f.long ) ) ) : f.set ? 0 : 1; // a big ship answers slowly
		f.up += ( up - f.up ) * k; f.pitch += ( pitch - f.pitch ) * k; f.roll += ( roll - f.roll ) * k; f.set = true; o.position.y = now.level + f.y + f.up; r.x = f.pitch; r.z = f.roll;
		if ( dt > 0 ) { const dx = o.position.x - f.x, dz = o.position.z - f.zz, fx = f.z ? s : c, fz = f.z ? c : - s, v = Math.hypot( dx, dz ) / dt; if ( v < 80 ) f.speed += ( v - f.speed ) * Math.min( 1, dt * 3 ); if ( v > 0.05 ) f.way = dx * fx + dz * fz >= 0 ? 1 : - 1; f.x = o.position.x; f.zz = o.position.z; }
		f.at = [ x0, z0, ( f.z ? s : c ) * f.way, ( f.z ? c : - s ) * f.way ];

	}
	let wait = 0;
	function tick( _, dt = 0 ) {

		if ( ! sea?.parent ) return; dt = Math.min( dt, 0.1 ); if ( game.playing && game.running === false ) dt = 0; time += dt; phases();
		for ( const [ o, f ] of riders ) if ( ! o.parent ) riders.delete( o ); else ride( o, f, dt );
		const e = camera.position, near = [ ...riders.values() ].filter( ( f ) => f.foam && f.at ).sort( ( a, b ) => Math.hypot( a.at[ 0 ] - e.x, a.at[ 1 ] - e.z ) - Math.hypot( b.at[ 0 ] - e.x, b.at[ 1 ] - e.z ) ); for ( let i = 0; i < SHIPS; i ++ ) { const f = near[ i ]; if ( f ) { U.seaShip.value[ i ].set( ...f.at ); U.seaHull.value[ i ].set( f.long / 2, f.wide / 2, f.speed, 1 ); } else U.seaHull.value[ i ].w = 0; }
		if ( ! game.playing && ( wait += dt ) > 1 ) { wait = 0; const l = stands(); if ( key( l ) !== sound.key ) sound( l ); } // an island was added or moved

	}
	return { ocean, float, remove, height };

}
