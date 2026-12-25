// What the weather does to a scene of the realistic look: rain, splashes, snow, blowing sand, wet and white surfaces, lightning, sound.
// A picture of the scene from straight above tells everything where a roof is, so it stays dry indoors without anyone saying so.
//   const w = makeWeather( THREE, { scene, renderer, low } );   w.tick( state )   w.dispose()

// Shared by the surfaces, the falling things and the puddle mirrors (js/real-light.js)
export const WX_GLSL = /* glsl */`
	uniform sampler2D wxMap, wxSoft; uniform vec4 wxBox, wxState; uniform vec3 wxRoom; uniform float wxDeep, wxTime; // wxBox: middle x, middle z, half size, top; wxState: wet, snow, sand, rain now
	float wxH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
	float wxTop( vec2 p ) { vec2 u = ( p - wxBox.xy ) / wxBox.z; return max( abs( u.x ), abs( u.y ) ) > 0.99 ? - 1e4 : wxBox.w - textureLod( wxMap, vec2( u.x, - u.y ) * 0.5 + 0.5, 0.0 ).r * wxDeep; } // highest thing at this place
	float wxOpen( vec3 p ) { vec4 t = vec4( wxTop( p.xz + vec2( - 0.17, - 0.1 ) ), wxTop( p.xz + vec2( 0.1, - 0.17 ) ), wxTop( p.xz + vec2( 0.17, 0.1 ) ), wxTop( p.xz + vec2( - 0.1, 0.17 ) ) ); return dot( 1.0 - smoothstep( 0.12, 0.4, t - p.y ), vec4( 0.25 ) ); } // 1 = under the open sky
	// how much of the sky's soft light gets here: wxSoft holds the share of roof around a place at four heights over the player's feet (wxRoom.z)
	float wxLight( vec3 p, vec3 n ) { vec2 u = ( p.xz + n.xz * 0.9 - wxBox.xy ) / wxBox.z; if ( max( abs( u.x ), abs( u.y ) ) > 0.97 ) return wxRoom.y; vec4 c = texture2D( wxSoft, vec2( u.x, - u.y ) * 0.5 + 0.5 ); float h = p.y - wxRoom.z;
		return mix( wxRoom.y, wxRoom.x, smoothstep( 0.08, 0.42, h < 1.5 ? mix( c.x, c.y, clamp( ( h - 0.3 ) / 1.2, 0.0, 1.0 ) ) : h < 2.4 ? mix( c.y, c.z, ( h - 1.5 ) / 0.9 ) : mix( c.z, c.w, clamp( ( h - 2.4 ) / 2.6, 0.0, 1.0 ) ) ) ); }`;

// Two small pictures that repeat every so many metres: where puddles, snow and sand gather; and the rings of the drops, redrawn while it rains.
const PLACE = /* glsl */`
	uniform sampler2D wxSpots, wxRing;
	float wxPool( float n, float wet ) { return smoothstep( 0.0, 0.07, n - mix( 0.86, 0.53, wet ) ); }
	vec2 wxRings( vec2 p ) { return texture2D( wxRing, p / 3.0 ).xy + texture2D( wxRing, p.yx / 4.7 + 0.37 ).xy; }`;
export const WX_PLACES = PLACE;

const SPOTS_F = /* glsl */`varying vec2 vUv; float h( vec2 p, float n ) { p = mod( p, n ); vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
	float v( vec2 u, float n ) { vec2 p = u * n, i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i, n ), h( i + vec2( 1, 0 ), n ), f.x ), mix( h( i + vec2( 0, 1 ), n ), h( i + 1.0, n ), f.x ), f.y ); }
	void main() { float e = 0.004; gl_FragColor = vec4( v( vUv, 10.0 ) * 0.55 + v( vUv, 31.0 ) * 0.3 + v( vUv, 99.0 ) * 0.15, v( vUv, 74.0 ) * 0.6 + v( vUv, 180.0 ) * 0.4, v( vUv + vec2( e, 0.0 ), 51.0 ) - v( vUv - vec2( e, 0.0 ), 51.0 ), v( vUv + vec2( 0.0, e ), 51.0 ) - v( vUv - vec2( 0.0, e ), 51.0 ) ); }`;
const RING_F = /* glsl */`varying vec2 vUv; uniform float wxTime; float h( vec2 p ) { p = mod( p, 97.0 ); vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
	void main() { vec2 r = vec2( 0.0 ); for ( int i = 0; i < 3; i ++ ) { float n = 7.0 + float( i ) * 3.0; vec2 q = vUv * n + vec2( float( i ) * 0.37 ), c = floor( q ), f = q - c - 0.5; c = mod( c, n ) + float( i ) * 13.0; float a = h( c ), t = wxTime * ( 1.3 + a ) + a * 7.0, k = fract( t ), s = mod( floor( t ), 89.0 ); vec2 o = f - ( vec2( h( c + s ), h( c.yx + s + 9.0 ) ) - 0.5 ) * 0.5; float d = length( o ), e = ( d - k * 0.42 ) * 34.0 * 7.0 / n; r += o / ( d + 1e-3 ) * sin( e ) * exp( - e * e * 0.12 ) * ( 1.0 - k ) * smoothstep( 0.5, 0.4, d ); } gl_FragColor = vec4( r, 0.0, 1.0 ); }`;

const SURFACE = /* glsl */`
	if ( wxState.x + wxState.y + wxState.z > 0.001 ) {
		vec3 wxUp = inverseTransformDirection( nonPerturbedNormal, viewMatrix ) * faceDirection; float up = wxUp.y, open = wxOpen( vWxAt + wxUp * vec3( 0.3, 0.05, 0.3 ) ); vec4 spot = texture2D( wxSpots, vWxAt.xz / 32.0 );
		float wet = wxState.x * open * mix( 0.55, 1.0, smoothstep( 0.1, 0.8, up ) ) * step( - 0.4, up ), thirsty = smoothstep( 0.35, 0.8, roughnessFactor ) * ( 1.0 - metalnessFactor ), level = smoothstep( 0.94, 0.985, up ), pool = level * wxPool( spot.r, wxState.x ) * open * step( 0.01, wxState.x );
		diffuseColor.rgb *= mix( 1.0, 0.5, wet * thirsty ) * mix( 1.0, 0.72, pool ); roughnessFactor = mix( mix( roughnessFactor, min( roughnessFactor, mix( 0.34, 0.2, level ) ), wet * 0.9 ), 0.045, pool );
		vec2 ring = wxRings( vWxAt.xz ) * wxState.w * 0.16; normal = normalize( mix( normal, ( viewMatrix * vec4( ring.x, 1.0, ring.y, 0.0 ) ).xyz, pool ) );
		float s = open * clamp( wxState.z * 1.5 * smoothstep( 0.2, 0.95, up ) - spot.g * 0.75 + wxState.z * 0.25, 0.0, 1.0 ) * 0.85 * step( 0.001, wxState.z ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.55, 0.36, 0.2 ) * ( 0.8 + 0.3 * spot.g ), s ); roughnessFactor = mix( roughnessFactor, 0.95, s ); metalnessFactor *= 1.0 - s;
		s = open * smoothstep( 0.0, 0.22, wxState.y * 1.35 - 0.12 - ( 1.0 - smoothstep( 0.25, 0.85, up ) ) * 1.3 - spot.g * 0.45 * ( 1.0 - wxState.y * 0.5 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.83, 0.86, 0.91 ) * ( 0.94 + 0.06 * spot.g ), s ); roughnessFactor = mix( roughnessFactor, 0.72, s ); metalnessFactor *= 1.0 - s; normal = normalize( mix( normal, nonPerturbedNormal + ( viewMatrix * vec4( - spot.b, 0.0, - spot.a, 0.0 ) ).xyz * 0.7, s ) );
	}`;

const LIGHT = /* glsl */`
	{ float k = wxLight( vWxAt, inverseTransformDirection( nonPerturbedNormal, viewMatrix ) ); reflectedLight.indirectDiffuse *= k; reflectedLight.indirectSpecular *= k; }`;
const SOFT_F = /* glsl */`varying vec2 vUv; uniform sampler2D from; uniform vec2 way; uniform vec4 at; uniform float deep; // first the share of things above four heights, then two soft passes
	void main() { vec4 s = vec4( 0.0 ); if ( way.x + way.y == 0.0 ) { for ( int x = 0; x < 4; x ++ ) for ( int y = 0; y < 4; y ++ ) s += step( at, vec4( - textureLod( from, vUv + ( vec2( float( x ), float( y ) ) - 1.5 ) / 1024.0, 0.0 ).r * deep ) ); gl_FragColor = s / 16.0; return; }
		float w = 0.0; for ( int i = - 4; i <= 4; i ++ ) { float k = exp( - float( i * i ) * 0.22 ); s += texture2D( from, vUv + way * float( i ) ) * k; w += k; } gl_FragColor = s / w; }`;

// falling and flying things: small cards that always stay around the camera; moved by the graphics card
const FLY_V = /* glsl */`
	attribute vec4 seed; varying vec2 vC; varying vec4 vL; ${ WX_GLSL }
	uniform vec3 wxDir, box, move, ambient; uniform vec4 lampAt[ 4 ]; uniform vec3 lampColor[ 4 ]; uniform float amount, kind, size, len;
	vec3 lamps( vec3 p ) { vec3 s = vec3( 0.0 ); for ( int i = 0; i < 4; i ++ ) { vec3 d = lampAt[ i ].xyz - p; float q = dot( d, d ); s += lampColor[ i ] / ( q + 0.15 ) * mix( 1.0, smoothstep( 0.35, 0.75, d.y / sqrt( q ) ), lampAt[ i ].w ); } return s * 0.08; }
	float roof( vec2 q ) { vec2 h = vec2( 1.0, - 1.0 ) * wxBox.z / float( textureSize( wxMap, 0 ).x ); return max( max( wxTop( q + h.xx ), wxTop( q + h.yy ) ), max( wxTop( q + h.xy ), wxTop( q + h.yx ) ) ); } // with the half cell around it
	void main() {
		vC = uv * 2.0 - 1.0; vL = vec4( 0.0 ); gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); if ( seed.w > amount ) return;
		vec3 p; float fade = 1.0, k = 1.0;
		if ( kind > 2.5 ) { // a splash where a drop hits the highest thing below it
			float t = wxTime * ( 2.6 + seed.y ) + seed.w * 40.0; vec2 q = ( vec2( wxH( seed.xz * 91.0 + floor( t ) ), wxH( seed.zx * 57.0 - floor( t ) ) ) ) * box.xz; q = cameraPosition.xz + mod( q - cameraPosition.xz, box.xz ) - 0.5 * box.xz;
			float top = wxTop( q ); if ( top < - 9e3 || top > cameraPosition.y + 1.2 ) return; k = fract( t ); p = vec3( q.x, top + 0.012, q.y ); fade = 1.0 - k; float r = size * ( 0.35 + k );
			vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += vec2( vC.x * r, ( vC.y * 0.5 + 0.5 ) * r * 1.1 ); gl_Position = projectionMatrix * v; fade *= 1.0 - smoothstep( 0.3, 0.5, length( q - cameraPosition.xz ) / box.x );
		} else {
			p = seed.xyz * box + move * ( kind < 0.5 ? 0.85 + 0.3 * seed.w : 0.7 + 0.6 * fract( seed.w * 13.0 ) ); if ( kind > 0.5 ) p += vec3( sin( wxTime * 0.9 + seed.w * 400.0 ), sin( wxTime * 0.5 + seed.x * 60.0 ) * ( kind - 1.0 ), cos( wxTime * 0.7 + seed.w * 570.0 ) ) * 0.3;
			p = cameraPosition + mod( p - cameraPosition, box ) - 0.5 * box; vec3 e = abs( p - cameraPosition ) / ( 0.5 * box ); fade = ( 1.0 - smoothstep( 0.7, 1.0, max( e.x, max( e.y, e.z ) ) ) ) * smoothstep( 0.25, 1.1, length( p - cameraPosition ) );
			vec3 tail = wxDir * len * 0.5, low = p + tail, high = p - tail; if ( low.y < roof( low.xz ) || high.y < roof( high.xz ) ) return; // both ends, or a streak pokes through a thin ceiling or wall
			vec3 axis = kind > 0.5 && kind < 1.5 ? vec3( 0.0, 1.0, 0.0 ) : wxDir, to = normalize( p - cameraPosition ), side = normalize( cross( axis, to ) );
			if ( kind > 0.5 && kind < 1.5 ) { vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += vC * size * ( 0.55 + 0.9 * fract( seed.w * 77.0 ) ); gl_Position = projectionMatrix * v; }
			else gl_Position = projectionMatrix * viewMatrix * vec4( p + side * vC.x * size + axis * vC.y * len * 0.5, 1.0 );
		}
		vL = vec4( ambient + lamps( p ), fade );
	}`;
const FLY_F = /* glsl */`varying vec2 vC; varying vec4 vL; uniform float kind, alpha; uniform vec3 tint;
	void main() { float a; if ( kind < 0.5 || kind > 1.5 && kind < 2.5 ) a = ( 1.0 - vC.x * vC.x ) * smoothstep( 1.0, 0.3, abs( vC.y ) ); else if ( kind < 1.5 ) a = smoothstep( 1.0, 0.25, length( vC ) ); else { vec2 q = vec2( vC.x, vC.y * 0.5 + 0.5 ); a = smoothstep( 0.9, 0.0, length( vec2( q.x, q.y * 1.7 ) ) ) * 0.5 + smoothstep( 0.16, 0.0, abs( abs( q.x ) - 0.22 - q.y * 0.75 ) ) * smoothstep( 1.0, 0.4, q.y ); } // a small crown of water
		a *= alpha * vL.a; if ( a < 0.003 ) discard; gl_FragColor = vec4( vL.rgb * tint * a, a ); }`;

// big soft clouds of sand that roll past
const PUFF_V = /* glsl */`attribute vec4 seed; varying vec2 vC; varying float vF, vS; uniform vec3 box, move; uniform float amount, wxTime;
	void main() { vC = uv * 2.0 - 1.0; vS = seed.w; vec3 p = seed.xyz * box + move * ( 0.6 + 0.5 * seed.w ); p = cameraPosition + mod( p - cameraPosition, box ) - 0.5 * box; p.y = seed.y * 5.0; vec3 e = abs( p - cameraPosition ) / ( 0.5 * box );
		vF = amount * ( 1.0 - smoothstep( 0.6, 1.0, max( e.x, e.z ) ) ) * smoothstep( 3.0, 9.0, length( p.xz - cameraPosition.xz ) ); vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += vC * vec2( 9.0, 4.2 ) * ( 0.7 + 0.7 * seed.w ); gl_Position = projectionMatrix * v; }`;
const PUFF_F = /* glsl */`varying vec2 vC; varying float vF, vS; uniform vec3 tint; uniform float wxTime; float h( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + 1.0 ), f.x ), f.y ); }
	void main() { vec2 q = vC * vec2( 2.4, 1.6 ) + vS * 40.0; float s = n( q + wxTime * 0.35 ) * 0.55 + n( q * 2.3 - wxTime * 0.5 ) * 0.3 + n( q * 5.1 ) * 0.15, a = smoothstep( 1.0, 0.1, length( vC ) ) * smoothstep( 0.3, 0.75, s ) * vF * 0.5; if ( a < 0.004 ) discard; gl_FragColor = vec4( tint * ( 0.75 + 0.5 * s ) * a, a ); }`;

const PATCHED = 'wx3', MAPS = [ 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularColorMap', 'specularIntensityMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap', 'transmissionMap', 'thicknessMap' ];

export function makeWeather( THREE, { scene, renderer, game = {}, low = false } ) {

	const V = THREE.Vector3, v = ( value ) => ( { value } ), N = low ? 512 : 1024, half = 40, k = low ? 0.45 : 1;
	const map = new THREE.WebGLRenderTarget( N, N, { depthTexture: new THREE.DepthTexture( N, N, THREE.FloatType ), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } );
	const U = { wxMap: v( map.depthTexture ), wxBox: v( new THREE.Vector4( 0, 0, half, 50 ) ), wxDeep: v( 100 ), wxState: v( new THREE.Vector4() ), wxTime: v( 0 ), wxRoom: v( new V( 0.15, 1, 0 ) ) };
	const tile = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }, spots = new THREE.WebGLRenderTarget( 1024, 1024, tile ), ring = new THREE.WebGLRenderTarget( 256, 256, tile ); U.wxSpots = v( spots.texture ); U.wxRing = v( ring.texture ); spots.texture.anisotropy = ring.texture.anisotropy = 8;
	const quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ) ), plain = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 ), paint = ( f, u ) => new THREE.ShaderMaterial( { vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false } ), mSpots = paint( SPOTS_F, {} ), mRing = paint( RING_F, { wxTime: U.wxTime } ), mSoft = paint( SOFT_F, { from: v( null ), way: v( new THREE.Vector2() ), at: v( new THREE.Vector4() ), deep: v( 1 ) } ); const soft = [ 0, 1 ].map( () => new THREE.WebGLRenderTarget( 256, 256, { depthBuffer: false } ) ), cover = new Uint8Array( 256 * 256 * 4 ); let read = null; U.wxSoft = v( soft[ 0 ].texture ); quad.frustumCulled = false;
	const draw = ( m, rt ) => { const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; quad.material = m; renderer.setRenderTarget( rt ); renderer.render( quad, plain ); renderer.setRenderTarget( was ); renderer.shadowMap.autoUpdate = auto; }; draw( mSpots, spots ); draw( mRing, ring );
	const room = renderer.capabilities.maxTextures; let shadows = 0;
	const cam = new THREE.OrthographicCamera( - half, half, half, - half, 0, 100 ), flat = new THREE.MeshBasicMaterial( { side: THREE.DoubleSide, colorWrite: false } ); cam.up.set( 0, 0, - 1 );

	// ---- the picture from above
	let top = 0, bottom = 0, sized = - 1e9, looked = - 1e9; const last = new V( 1e9, 0, 0 );
	const ours = ( o ) => /^look_/.test( o.name ) || o.userData.sea || o.isSprite || o.isPoints || o.isLine || o.isGridHelper || ( o.userData.helper && o.isMesh );
	// Leaves are pictures cut out of flat cards. Seen from above without their picture each card is a solid lid, and a palm became a roof with a black patch under it.
	const leafy = ( o ) => o.isMesh && [].concat( o.material ).every( ( m ) => m && ( m.alphaTest > 0 || m.alphaHash || ( m.transparent && ( m.map || m.alphaMap ) ) ) );
	function above( at, frame, force ) {

		if ( ! force && at.distanceTo( last ) < half * 0.2 && frame - looked < 120 ) return; looked = frame; last.copy( at );
		if ( force || frame - sized > 1200 ) { sized = frame; const b = new THREE.Box3(), one = new THREE.Box3(); scene.traverseVisible( ( o ) => { if ( o.isMesh && ! ours( o ) && o.geometry ) { if ( o.boundingBox === null ) o.computeBoundingBox?.(); const g = o.boundingBox || ( o.geometry.boundingBox ?? ( o.geometry.computeBoundingBox(), o.geometry.boundingBox ) ); if ( g ) { one.copy( g ).applyMatrix4( o.matrixWorld ); if ( one.max.y < 1e4 && one.min.y > - 1e4 ) b.union( one ); } } } ); top = ( b.isEmpty() ? 10 : b.max.y ) + 1; bottom = Math.max( b.isEmpty() ? 0 : b.min.y, at.y - 200 ) - 1; }
		const px = 2 * half / N, x = Math.round( at.x / px ) * px, z = Math.round( at.z / px ) * px; cam.position.set( x, top, z ); cam.lookAt( x, top - 1, z ); cam.near = 0; cam.far = top - bottom; cam.updateProjectionMatrix(); cam.updateMatrixWorld( true );
		const hid = []; scene.traverse( ( o ) => { if ( o.visible && ( ours( o ) || leafy( o ) ) ) { o.visible = false; hid.push( o ); } } );
		const was = [ renderer.getRenderTarget(), renderer.shadowMap.autoUpdate, scene.overrideMaterial, scene.background, scene.environment ]; renderer.shadowMap.autoUpdate = false; scene.overrideMaterial = flat; scene.background = null; renderer.setRenderTarget( map ); renderer.clear(); renderer.render( scene, cam );
		renderer.setRenderTarget( was[ 0 ] ); renderer.shadowMap.autoUpdate = was[ 1 ]; scene.overrideMaterial = was[ 2 ]; scene.background = was[ 3 ]; for ( const o of hid ) o.visible = true;
		U.wxBox.value.set( x, z, half, top ); U.wxDeep.value = top - bottom;
		const feet = U.wxRoom.value.z = at.y - 1.5, u = mSoft.uniforms; u.from.value = map.depthTexture; u.way.value.set( 0, 0 ); u.at.value.set( 0.3, 1.5, 2.4, 5 ).addScalar( feet - top ); u.deep.value = top - bottom; draw( mSoft, soft[ 0 ] );
		u.from.value = soft[ 0 ].texture; u.way.value.set( 1 / 256, 0 ); draw( mSoft, soft[ 1 ] ); u.from.value = soft[ 1 ].texture; u.way.value.set( 0, 1 / 256 ); draw( mSoft, soft[ 0 ] );
		if ( force ) { renderer.readRenderTargetPixels( soft[ 0 ], 0, 0, 256, 256, cover ); read = [ x, z ]; } else renderer.readRenderTargetPixelsAsync( soft[ 0 ], 0, 0, 256, 256, cover ).then( () => { read = [ x, z ]; } ).catch( () => {} );

	}

	/** Is there a roof (or a thick tree) over this place? */
	const roof = ( p ) => { if ( ! read ) return false; const i = Math.floor( ( ( p.x - read[ 0 ] ) / half * 0.5 + 0.5 ) * 256 ), j = Math.floor( ( ( read[ 1 ] - p.z ) / half * 0.5 + 0.5 ) * 256 ); return i >= 0 && j >= 0 && i < 256 && j < 256 && cover[ ( j * 256 + i ) * 4 + 2 ] > 165; };

	// ---- wet, snowy and sandy surfaces: a few lines added to every solid material, taken out again by dispose()
	const mats = new Map(), panes = []; let count = - 1;
	function dress() {

		shadows = 0; scene.traverse( ( o ) => { if ( o.isLight && o.castShadow ) shadows ++; } );
		let n = 0; scene.traverse( ( o ) => { if ( ! o.isMesh || ours( o ) ) return; n ++; for ( const m of [].concat( o.material ) ) {

			if ( m?.depthWrite && ( m.transparent && m.opacity < 0.6 || m.transmission > 0 ) ) { m.depthWrite = false; panes.push( m ); } // window glass, or it hides the rain behind it
			if ( ! m?.isMeshStandardMaterial || mats.has( m ) || m.transparent && m.opacity < 0.9 || m.transmission > 0 || MAPS.reduce( ( n, q ) => n + ( m[ q ] ? 1 : 0 ), 6 ) + shadows > room ) continue; const body = o.isSkinnedMesh; // people only get the light under a roof: no snow on a face
			 // a graphics card reads only so many pictures per material
			const before = m.onBeforeCompile, key = m.customProgramCacheKey; mats.set( m, { before, key, side: m.shadowSide, own: Object.hasOwn( m, 'customProgramCacheKey' ), ownB: Object.hasOwn( m, 'onBeforeCompile' ) } );
			m.shadowSide ??= THREE.DoubleSide; // both sides throw a shadow, or the sun shines in where a wall meets the ceiling
			m.customProgramCacheKey = function () { return key.call( this ) + PATCHED + ( body ? 'b' : '' ); };
			m.onBeforeCompile = function ( s, r ) { before.call( this, s, r ); Object.assign( s.uniforms, U );
				s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nvarying vec3 vWxAt;' ).replace( '#include <project_vertex>', '#include <project_vertex>\n{ vec4 q = vec4( transformed, 1.0 );\n#ifdef USE_BATCHING\nq = batchingMatrix * q;\n#endif\n#ifdef USE_INSTANCING\nq = instanceMatrix * q;\n#endif\nvWxAt = ( modelMatrix * q ).xyz; }' );
				s.fragmentShader = s.fragmentShader.replace( '#include <common>', '#include <common>\nvarying vec3 vWxAt;\n' + WX_GLSL + PLACE ).replace( '#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ( body ? '' : SURFACE ) ).replace( '#include <aomap_fragment>', '#include <aomap_fragment>\n' + LIGHT ); };
			m.needsUpdate = true; const p = renderer.properties.get( m ); if ( p.uniforms ) Object.assign( p.uniforms, U ); // three.js keeps finished programs and then skips the line above, so a second look would go on reading the first one's pictures

		} } ); count = n;

	}

	// ---- things in the air
	const card = ( n ) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry( 2, 2 ); g.index = q.index; g.setAttribute( 'position', q.attributes.position ); g.setAttribute( 'uv', q.attributes.uv ); const a = new Float32Array( n * 4 ); let s = 7; for ( let i = 0; i < a.length; i ++ ) { s = ( s * 16807 ) % 2147483647; a[ i ] = s / 2147483647; } for ( let i = 0; i < n; i ++ ) a[ i * 4 + 3 ] = ( i + 0.5 ) / n; g.setAttribute( 'seed', new THREE.InstancedBufferAttribute( a, 4 ) ); g.instanceCount = n; return g; };
	const mix = { transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
	const L = { lampAt: v( Array.from( { length: 4 }, () => new THREE.Vector4() ) ), lampColor: v( Array.from( { length: 4 }, () => new THREE.Color( 0 ) ) ), ambient: v( new THREE.Color() ) };
	const fly = ( n, kind, o ) => { const m = new THREE.Mesh( card( Math.round( n * k ) ), new THREE.ShaderMaterial( { ...mix, vertexShader: FLY_V, fragmentShader: FLY_F, uniforms: { ...U, ...L, kind: v( kind ), amount: v( 0 ), move: v( new V() ), wxDir: v( new V( 0, 1, 0 ) ), box: v( new V( ...o.box ) ), size: v( o.size ), len: v( o.len || 0 ), alpha: v( o.alpha ), tint: v( new THREE.Color( ...( o.tint || [ 1, 1, 1 ] ) ) ) } } ) ); return add( m ); };
	const add = ( m ) => { m.name = 'look_fly'; m.frustumCulled = false; m.renderOrder = 900; m.raycast = () => {}; m.castShadow = m.receiveShadow = false; m.userData.runtime = m.userData.helper = true; scene.add( m ); return m; };
	const rain = fly( 9000, 0, { box: [ 26, 16, 26 ], size: 0.0055, len: 0.55, alpha: 0.42 } ), splash = fly( 2600, 3, { box: [ 22, 1, 22 ], size: 0.022, alpha: 0.4 } );
	const snow = fly( 12000, 1, { box: [ 22, 13, 22 ], size: 0.0115, alpha: 0.9 } ), sand = fly( 7000, 2, { box: [ 20, 9, 20 ], size: 0.0045, len: 0.3, alpha: 0.55, tint: [ 1.0, 0.72, 0.45 ] } );
	const puffs = add( new THREE.Mesh( card( Math.round( 90 * k ) ), new THREE.ShaderMaterial( { ...mix, vertexShader: PUFF_V, fragmentShader: PUFF_F, uniforms: { wxTime: U.wxTime, box: v( new V( 90, 5, 90 ) ), move: v( new V() ), amount: v( 0 ), tint: v( new THREE.Color() ) } } ) ) ); puffs.renderOrder = 899;

	// ---- lightning: a jagged line far away, there for a blink
	const bolt = add( new THREE.LineSegments( new THREE.BufferGeometry(), new THREE.LineBasicMaterial( { color: new THREE.Color( 14, 16, 22 ), fog: false, toneMapped: false, transparent: true } ) ) ); bolt.visible = false;
	const S = { flash: 0, next: 3, left: 0, at: new V(), frame: 0, sound: makeSound( game ) };
	function strike( eye, far ) {

		const a = Math.random() * 6.283, d = 160 + far * 900; S.at.set( eye.x + Math.cos( a ) * d, 0, eye.z + Math.sin( a ) * d ); const p = []; const run = ( from, to, bend, n ) => { let q = from.clone(); for ( let i = 1; i <= n; i ++ ) { const r = from.clone().lerp( to, i / n ); r.x += ( Math.random() - 0.5 ) * bend; r.z += ( Math.random() - 0.5 ) * bend; p.push( q.x, q.y, q.z, r.x, r.y, r.z ); if ( bend > 9 && Math.random() < 0.22 ) run( r, r.clone().add( new V( ( Math.random() - 0.5 ) * 120, - 60 - Math.random() * 60, ( Math.random() - 0.5 ) * 120 ) ), 8, 6 ); q = r; } };
		run( new V( S.at.x + 60, 420, S.at.z ), S.at.clone(), 34, 22 ); bolt.geometry.dispose(); bolt.geometry = new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( p, 3 ) ); S.left = 0.35; S.sound.thunder( d / 340, 1 - far );

	}

	/** One frame. s: { dt, seconds, eye, rain, snow, sand, bolts, wind, wet, white, dusty, down [r,g,b], beam [r,g,b], lights, playing } */
	function tick( s ) {

		const f = S.frame ++; above( s.eye, f, f === 0 || s.all ); if ( f % 60 === 0 || s.all ) dress();
		U.wxTime.value = s.seconds % 3600; U.wxState.value.set( s.wet, s.white, s.dusty, s.rain ); if ( s.rain > 0.01 && ( s.dt > 0 || s.all ) ) draw( mRing, ring ); const w = s.wind, W = new V( 0.9, 0, 0.42 );
		const mod = ( x, q ) => ( ( x % q ) + q ) % q; const go = ( m, vel, amount ) => { const u = m.material.uniforms, b = u.box.value; m.visible = amount > 0.004; u.amount.value = amount; ( m.at ??= new V() ).addScaledVector( vel, s.dt ); m.at.set( mod( m.at.x, b.x * 1000 ), mod( m.at.y, b.y * 1000 ), mod( m.at.z, b.z * 1000 ) ); u.move.value.copy( m.at ); if ( u.wxDir ) u.wxDir.value.copy( vel ).normalize(); };
		go( rain, W.clone().multiplyScalar( 0.6 + 4.2 * w ).setY( - 9.5 ), s.rain ); go( splash, new V( 0, - 1, 0 ), s.rain ); go( snow, W.clone().multiplyScalar( 0.3 + 3.2 * w ).setY( - 1.15 ), s.snow ); go( sand, W.clone().multiplyScalar( 15 ).setY( - 0.6 ), s.sand ); go( puffs, W.clone().multiplyScalar( 9 ), s.sand );
		L.ambient.value.setRGB( ...s.down.map( ( q, i ) => q / Math.PI * 1.15 + s.beam[ i ] * 0.05 ) ); puffs.material.uniforms.tint.value.copy( s.haze );
		const near = ( s.lights || [] ).filter( ( l ) => l.intensity > 0 ).sort( ( a, b ) => a.position.distanceToSquared( s.eye ) - b.position.distanceToSquared( s.eye ) ); for ( let i = 0; i < 4; i ++ ) { const l = near[ i ]; if ( l ) { L.lampAt.value[ i ].set( l.position.x, l.position.y, l.position.z, l.isSpotLight ? 1 : 0 ); L.lampColor.value[ i ].copy( l.color ).multiplyScalar( l.intensity ); } else L.lampColor.value[ i ].setRGB( 0, 0, 0 ); }
		if ( s.bolts > 0.5 && s.playing ) { S.next -= s.dt; if ( S.next <= 0 ) { S.next = 4 + Math.random() * 14; strike( s.eye, Math.random() ); } }
		if ( s.playing ) S.sound.tick( s, s.seconds ); else S.sound.quiet();
		if ( S.left > 0 ) { S.left -= s.dt; const t = 0.35 - S.left; S.flash = Math.max( 0, t < 0.06 ? 1 : t < 0.1 ? 0.25 : t < 0.17 ? 0.85 : 0.85 * ( S.left / 0.18 ) ); bolt.visible = S.left > 0.12; } else { S.flash = 0; bolt.visible = false; }

	}
	const dispose = () => {

		for ( const m of panes ) m.depthWrite = true;
		for ( const [ m, o ] of mats ) { m.shadowSide = o.side; if ( o.ownB ) m.onBeforeCompile = o.before; else delete m.onBeforeCompile; if ( o.own ) m.customProgramCacheKey = o.key; else delete m.customProgramCacheKey; m.needsUpdate = true; } mats.clear();
		for ( const m of [ rain, splash, snow, sand, puffs, bolt ] ) { scene.remove( m ); m.geometry.dispose(); m.material.dispose(); } map.depthTexture.dispose(); for ( const t of [ map, flat, spots, ring, ...soft, mSpots, mRing, mSoft, quad.geometry ] ) t.dispose(); S.sound.stop();

	};
	return { tick, dispose, strike, uniforms: U, state: S, above, roof, patched: () => mats.size };

}

// Rain, wind and thunder made from noise, no recordings. Nothing is created before the first click or key press (browsers forbid it);
// loudness follows game.sfx.volume and what the camera is under: a roof makes the rain dull.
function makeSound( game ) {

	let ctx = null, out = null, rain = null, wind = null, thud = null, dead = false, at = 0; const said = { rain: 0, wind: 0, thunder: 0 };
	const noise = ( seconds, soft ) => { const b = ctx.createBuffer( 1, ctx.sampleRate * seconds, ctx.sampleRate ), d = b.getChannelData( 0 ); let q = 0; for ( let i = 0; i < d.length; i ++ ) { const w = Math.random() * 2 - 1; q += ( w - q ) * soft; d[ i ] = soft < 1 ? q * 3.5 : w; } const n = Math.min( 4000, d.length >> 2 ); for ( let i = 0; i < n; i ++ ) { const t = i / n; d[ i ] = d[ i ] * Math.sqrt( t ) + d[ d.length - n + i ] * Math.sqrt( 1 - t ); } const c = ctx.createBuffer( 1, d.length - n, ctx.sampleRate ); c.copyToChannel( d.subarray( 0, d.length - n ), 0 ); return c; };
	const loop = ( buffer, type, f, q ) => { const s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect( l ).connect( g ).connect( out ); s.start(); return { s, l, g }; };
	const start = () => { if ( ctx || dead ) return; try { ctx = new ( window.AudioContext || window.webkitAudioContext )(); out = ctx.createGain(); out.connect( ctx.destination ); rain = loop( noise( 5, 1 ), 'lowpass', 6500, 0.2 ); wind = loop( noise( 7, 0.06 ), 'bandpass', 380, 0.7 ); thud = noise( 4, 0.025 ); } catch { dead = true; } };
	const events = [ 'pointerdown', 'keydown', 'touchstart' ]; if ( typeof window !== 'undefined' ) for ( const e of events ) window.addEventListener( e, start, { passive: true } );
	return { said,
		tick( s, seconds ) { said.rain = s.playing ? s.rain : 0; said.wind = s.playing ? Math.max( s.sand, Math.max( 0, s.wind - 0.25 ) * 0.7 ) : 0; if ( ! ctx || seconds - at < 0.1 && seconds >= at ) return; at = seconds; if ( ctx.state === 'suspended' && s.playing ) ctx.resume().catch( () => {} );
			const t = ctx.currentTime, gust = 0.65 + 0.35 * Math.sin( seconds * 0.7 ) * Math.sin( seconds * 0.23 + 1 ); out.gain.setTargetAtTime( Math.min( 1, game.sfx?.volume ?? 1 ), t, 0.1 ); rain.g.gain.setTargetAtTime( said.rain * ( s.roof ? 0.05 : 0.11 ), t, 0.4 ); rain.l.frequency.setTargetAtTime( s.roof ? 700 : 6500, t, 0.3 ); wind.g.gain.setTargetAtTime( said.wind * gust * ( s.roof ? 0.12 : 0.4 ), t, 0.4 ); wind.l.frequency.setTargetAtTime( 260 + 420 * said.wind * gust, t, 0.5 ); },
		quiet() { said.rain = said.wind = 0; if ( ctx ) for ( const x of [ rain, wind ] ) x.g.gain.setTargetAtTime( 0, ctx.currentTime, 0.15 ); },
		thunder( wait, near ) { said.thunder ++; if ( ! ctx ) return; const t = ctx.currentTime + wait, s = ctx.createBufferSource(), l = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = thud; s.playbackRate.value = 0.7 + 0.5 * near; l.type = 'lowpass'; l.frequency.setValueAtTime( 200 + 2600 * near * near, t ); l.frequency.exponentialRampToValueAtTime( 90, t + 2.5 ); g.gain.setValueAtTime( 0, t ); g.gain.linearRampToValueAtTime( 0.35 + 0.75 * near, t + 0.04 + 0.4 * ( 1 - near ) ); g.gain.exponentialRampToValueAtTime( 0.25, t + 0.9 ); g.gain.exponentialRampToValueAtTime( 0.001, t + 3.8 ); s.connect( l ).connect( g ).connect( out ); s.start( t ); s.stop( t + 3.9 ); },
		stop() { dead = true; if ( typeof window !== 'undefined' ) for ( const e of events ) window.removeEventListener( e, start ); ctx?.close().catch( () => {} ); ctx = null; } };

}

// ---- which weather when: worked out from the seed and the hour alone, so a saved game has the same weather again

// kind: [ how often, hours it lasts at least, at most ]
export const CLIMATES = {
	temperate: { spells: [ 0.15, 0.5, 0.35 ], cloudy: 0.45, kinds: { rain: [ 6, 1, 4 ], storm: [ 1.6, 0.8, 2 ], fog: [ 1.4, 1.5, 3 ], overcast: [ 3, 2, 6 ] } },
	city: { spells: [ 0.15, 0.5, 0.35 ], cloudy: 0.5, kinds: { rain: [ 6, 1, 4 ], storm: [ 1.5, 0.8, 2 ], fog: [ 1.5, 1.5, 3 ], overcast: [ 3, 2, 5 ], sandstorm: [ 1.7, 0.7, 1.6 ] } },
	cold: { spells: [ 0.2, 0.5, 0.3 ], cloudy: 0.6, kinds: { snow: [ 7, 1.5, 5 ], fog: [ 1.2, 1.5, 3 ], overcast: [ 3, 2, 6 ] } },
	desert: { spells: [ 0.6, 0.35, 0.05 ], cloudy: 0.15, kinds: { sandstorm: [ 3, 0.8, 2.5 ], overcast: [ 1, 2, 4 ], rain: [ 0.5, 0.4, 1 ] } },
	tropical: { spells: [ 0.1, 0.4, 0.5 ], cloudy: 0.5, kinds: { rain: [ 6, 0.5, 2 ], storm: [ 3, 0.6, 1.8 ], overcast: [ 1, 1, 3 ] } },
};
function dice( seed ) { let a = ( Math.imul( seed ^ 0x9e3779b9, 0x85ebca6b ) ) >>> 0; return () => { a = ( a + 0x6d2b79f5 ) >>> 0; let t = Math.imul( a ^ ( a >>> 15 ), 1 | a ); t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t; return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; }; }

/** The weather at `hours` since the first midnight. */
export function weatherAt( hours, climate = 'temperate', seed = 1 ) {

	const day = Math.floor( hours / 24 ), h = hours - day * 24, R = dice( seed * 7919 + day * 104729 ), c = CLIMATES[ climate ], base = R() < c.cloudy ? 'cloudy' : 'clear';
	const n = ( ( r ) => { let i = 0; for ( const p of c.spells ) { if ( ( r -= p ) < 0 ) return i; i ++; } return c.spells.length - 1; } )( R() ), kinds = Object.entries( c.kinds ), all = kinds.reduce( ( s, [ , k ] ) => s + k[ 0 ], 0 );
	for ( let i = 0; i < n; i ++ ) { // each spell has its own part of the day, with time before it to cloud over and after it to clear up

		let r = R() * all, kind = kinds[ 0 ]; for ( const k of kinds ) { r -= k[ 1 ][ 0 ]; if ( r < 0 ) { kind = k; break; } }
		const room = 24 / n, long = Math.min( kind[ 1 ][ 1 ] + R() * ( kind[ 1 ][ 2 ] - kind[ 1 ][ 1 ] ), room - 2.5 ), from = i * room + 1.2 + R() * ( room - 2.4 - long ), to = from + long;
		if ( h >= from && h < to ) return kind[ 0 ]; if ( h >= from - 1.1 && h < from ) return kind[ 0 ] === 'sandstorm' || kind[ 0 ] === 'fog' ? 'cloudy' : 'overcast'; if ( h >= to && h < to + 0.9 ) return 'cloudy';

	}
	return base;

}
