// Realistic light for WebGLRenderer, in plain passes: working lamps, the soft light of a room, and one composer pass with contact
// shading, light bounced off nearby surfaces, haze with sun shafts and lamp glow, and wet ground that mirrors the picture.
// No imports: the panel and an exported game both hand in THREE and the add-ons (like js/starter.js).
//
// Contact shading and bounced light are measured from the depth picture (horizon search in eight directions, two sizes).
// three.js r188 has these only for WebGPU (GTAONode, SSRNode); this is the panel's own, for the renderer it uses.

/** A working light in every lamp whose name starts with `words`: a cone under a street lamp, a warm bulb in a small one. */
/** Lamps by the start of their name in the scene or of their model ("streetlight" finds "lamp_L1" made from town/streetlight). */
export function findLamps( scene, words ) {

	const names = [].concat( words ).map( ( w ) => String( w ).toLowerCase().split( '/' ).pop() ).filter( Boolean ), found = [];
	const is = ( o ) => [ o.name, String( o.userData.source || '' ).split( '/' ).pop() ].some( ( t ) => t && names.some( ( n ) => t.toLowerCase().startsWith( n ) ) );
	scene.traverseVisible( ( o ) => { if ( ! o.isLight && o !== scene && ! o.userData.runtime && is( o ) && ! found.some( ( f ) => { for ( let q = o.parent; q; q = q.parent ) if ( q === f ) return true; return false; } ) ) found.push( o ); } );
	if ( ! found.length && names.length ) scene.traverseVisible( ( o ) => { if ( o.parent === scene && ! o.isLight && ! o.userData.runtime && /street.?l(amp|ight)|lamp.?post|lantern/i.test( o.name + ' ' + ( o.userData.source || '' ) ) ) found.push( o ); } ); // no lamp has that name: the street lamps that are there
	return found;

}
export const lampKey = ( found ) => found.map( ( o ) => o.id + ':' + Array.from( o.matrixWorld.elements, ( v ) => v.toFixed( 2 ) ).join() ).join( ' ' );

/** Every lamp glows; `count` lights stand at the lamps nearest to `at` and move along with the player ( near() ). The number of lights never changes: making or hiding one would stop the game for a moment. */
export function lightLamps( THREE, scene, words, { color = '#ffbe82', power = 1, count = 12, casters = 4, at = null } = {} ) {

	const V3 = THREE.Vector3, p = new V3(), found = findLamps( scene, words ), here = at ? at.clone() : null, own = ( x ) => { x.name = 'look_lamp'; x.userData.runtime = x.userData.helper = true; scene.add( x ); return x; };
	const far = ( o ) => here ? o.getWorldPosition( p ).distanceToSquared( here ) : 0, list = ( here ? found.map( ( o ) => [ far( o ), o ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] ).map( ( x ) => x[ 1 ] ) : found ).slice( 0, 240 ), spots = [];
	const points = ( o, f ) => o.traverse( ( m ) => { const P = m.isMesh && m.geometry.attributes.position; if ( ! P ) return; for ( let i = 0, s = Math.max( 1, Math.floor( P.count / 3000 ) ); i < P.count; i += s ) f( p.fromBufferAttribute( P, i ).applyMatrix4( m.matrixWorld ) ); } );
	for ( const o of list ) {

		const box = new THREE.Box3().setFromObject( o, true ); if ( box.isEmpty() ) continue;
		const h = box.max.y - box.min.y, tall = h > 1.8, from = box.max.y - h * ( tall ? 0.09 : 0.35 ), head = new THREE.Box3(), post = new THREE.Box3();
		points( o, ( q ) => { if ( q.y >= from ) head.expandByPoint( q ); if ( q.y < box.min.y + h * 0.3 ) post.expandByPoint( q ); } );
		if ( head.isEmpty() ) head.copy( box ); const c = head.getCenter( new V3() ), foot = box.getCenter( new V3() );
		if ( tall && ! post.isEmpty() ) { // an arm: the head hangs away from the post
			post.getCenter( foot ); const x = Math.abs( head.max.x - foot.x ) > Math.abs( head.min.x - foot.x ) ? head.max.x : head.min.x, z = Math.abs( head.max.z - foot.z ) > Math.abs( head.min.z - foot.z ) ? head.max.z : head.min.z, arm = Math.hypot( x - foot.x, z - foot.z ) >= 0.5 ? 0.8 : 0;
			c.x = foot.x + ( x - foot.x ) * arm; c.z = foot.z + ( z - foot.z ) * arm; }
		if ( tall ) c.y = head.min.y - 0.02; spots.push( { at: c, tall, h, ground: box.min.y } );

	}
	const tall = spots.filter( ( s ) => s.tall ), low = spots.filter( ( s ) => ! s.tall ), nLow = Math.min( low.length, Math.max( count - tall.length, Math.floor( count / 3 ) ) ), nTall = Math.min( tall.length, count - nLow ), lights = [], bulbs = [], C = new THREE.Color( color );
	const place = ( l, s ) => { l.userData.spot = s; l.position.copy( s.at ); if ( l.isSpotLight ) { l.distance = s.h * 4; l.userData.full = 46 * power * ( s.h / 7 ) ** 2; l.target.position.set( s.at.x, s.ground, s.at.z ); l.target.updateMatrixWorld(); } };
	for ( let i = 0; i < nTall; i ++ ) { const l = own( new THREE.SpotLight( color, 0, 28, 1.12, 0.8, 2 ) ); l.castShadow = i < casters; l.shadow.mapSize.set( 1024, 1024 ); l.shadow.bias = - 0.0006; l.shadow.normalBias = 0.03; l.shadow.camera.near = 0.3; own( l.target ); place( l, tall[ i ] ); lights.push( l ); }
	for ( let i = 0; i < nLow; i ++ ) { const l = own( new THREE.PointLight( color, 0, 9, 2 ) ); l.userData.full = 2.6 * power; place( l, low[ i ] ); lights.push( l ); }
	for ( const [ group, r ] of [ [ tall, 0.09 ], [ low, 0.045 ] ] ) if ( group.length ) { const b = own( new THREE.InstancedMesh( new THREE.SphereGeometry( r, 12, 8 ), new THREE.MeshBasicMaterial( { color: 0, fog: false } ), group.length ) ); group.forEach( ( s, i ) => b.setMatrixAt( i, new THREE.Matrix4().setPosition( s.at ) ) ); b.computeBoundingSphere(); bulbs.push( b ); }
	let on = 0, wait = 0;
	const shine = ( l ) => { l.intensity = l.userData.full * on * ( l.userData.fade ?? 1 ); if ( l.castShadow ) l.shadow.autoUpdate = on > 0; };
	/** The lights walk with the player: one that is far away goes out within half a second and comes on again at a nearer lamp. */
	const near = ( eye, dt ) => {

		for ( const l of lights ) { const u = l.userData; if ( u.next ) { u.fade = Math.max( 0, ( u.fade ?? 1 ) - dt * 2.5 ); if ( u.fade === 0 ) { place( l, u.next ); u.next = null; } shine( l ); } else if ( ( u.fade ?? 1 ) < 1 ) { u.fade = Math.min( 1, u.fade + dt * 2.5 ); shine( l ); } }
		if ( ( wait -= dt ) > 0 ) return; wait = 0.4;
		for ( const [ group, kind ] of [ [ tall, 'isSpotLight' ], [ low, 'isPointLight' ] ] ) {

			const mine = lights.filter( ( l ) => l[ kind ] ); if ( mine.length >= group.length ) continue;
			const d = ( s ) => s.at.distanceTo( eye ), taken = new Set( mine.map( ( l ) => l.userData.next || l.userData.spot ) ), free = group.filter( ( s ) => ! taken.has( s ) ).sort( ( a, b ) => d( a ) - d( b ) ), idle = mine.filter( ( l ) => ! l.userData.next ).sort( ( a, b ) => d( b.userData.spot ) - d( a.userData.spot ) );
			for ( let i = 0; i < Math.min( free.length, idle.length ) && d( free[ i ] ) + 4 < d( idle[ i ].userData.spot ); i ++ ) idle[ i ].userData.next = free[ i ];

		}

	};
	/** set( k ): 0 = off, 1 = full. */
	return { count: found.length, key: lampKey( found ), lights, near, remove() { for ( const x of [ ...lights, ...bulbs ] ) { x.target?.removeFromParent(); x.removeFromParent(); x.shadow?.dispose(); x.geometry?.dispose(); x.material?.dispose(); x.isInstancedMesh && x.dispose(); } }, set( k ) { on = k; for ( const l of lights ) shine( l ); for ( const b of bulbs ) b.material.color.copy( C ).multiplyScalar( 5 * ( 0.02 + 0.98 * k ) ); } };

}

/** The soft light inside a room, measured where the player stands: the room is drawn all round and that picture lights it. The light is
 *  on while the next picture is taken, so the window brightens the walls and the walls brighten each other. One side per frame.
 *  step( at ) -> true when a new picture is ready; env: the light, mean: its middle brightness, level: the same as the eye sees it (dark parts count more). */
export function makeRoomLight( THREE, { renderer, scene, hide = () => [], plain = () => {} } ) { // plain( true ) before a picture: the light as it is, without the help for the eye; plain( false ) after it

	const N = 64, rt = new THREE.WebGLCubeRenderTarget( N, { type: THREE.HalfFloatType } ), eye = new THREE.CubeCamera( 0.05, 400, rt ), pm = new THREE.PMREMGenerator( renderer ), f = THREE.DataUtils.fromHalfFloat, px = new Uint16Array( N * N * 4 );
	const R = { env: null, mean: 0, level: 0, tone: [ 1, 1, 1 ], at: new THREE.Vector3( 1e9, 0, 0 ), side: 0, step, now, dispose() { R.env?.dispose(); rt.dispose(); pm.dispose(); } }; let sum = 0, logs = 0, ready = false; const hue = [ 0, 0, 0 ];
	function draw( at, i, fresh ) {

		const gone = hide().filter( ( o ) => o.visible ), was = [ renderer.getRenderTarget(), renderer.shadowMap.autoUpdate, scene.fog, renderer.getActiveCubeFace() ]; for ( const o of gone ) o.visible = false; scene.fog = null; plain( true );
		if ( ! ready ) { eye.position.copy( at ); eye.updateMatrixWorld( true ); eye.update( renderer, scene ); ready = true; } if ( ! fresh ) renderer.shadowMap.autoUpdate = false; // the sun has moved at once: its shadows must follow before the picture is taken
		if ( i === 0 ) { R.at.copy( at ); eye.position.copy( at ); eye.updateMatrixWorld( true ); sum = logs = 0; hue.fill( 0 ); } renderer.setRenderTarget( rt, i ); renderer.clear(); renderer.render( scene, eye.children[ i ] ); renderer.readRenderTargetPixels( rt, 0, 0, N, N, px, i );
		for ( let k = 0; k < px.length; k += 4 * 5 ) { const l = 0.2126 * f( px[ k ] ) + 0.7152 * f( px[ k + 1 ] ) + 0.0722 * f( px[ k + 2 ] ); sum += Math.min( l, 50 ); logs += Math.log( 1e-4 + l ); for ( let q = 0; q < 3; q ++ ) hue[ q ] += f( px[ k + q ] ) / ( l + 1e-5 ); }
		renderer.setRenderTarget( was[ 0 ], was[ 3 ] ); renderer.shadowMap.autoUpdate = was[ 1 ]; scene.fog = was[ 2 ]; for ( const o of gone ) o.visible = true; plain( false );

	}
	function step( at, fresh = false ) { draw( R.side ? R.at : at, R.side, fresh && ! R.side ); if ( ++ R.side < 6 ) return false; R.side = 0; const n = 6 * Math.ceil( px.length / 20 ), next = pm.fromCubemap( rt.texture ); R.env?.dispose(); R.env = next; R.mean = sum / n; R.level = Math.exp( logs / n ); R.tone = hue.map( ( v ) => v / n ); return true; }
	function now( at ) { R.side = 0; while ( ! step( at, true ) ); }
	return R;

}

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const COMMON = `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 invProj; uniform vec2 res;
float raw( vec2 uv ) { return textureLod( tDepth, uv, 0.0 ).x; }
vec3 at( vec2 uv, float d ) { vec4 p = invProj * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
vec3 at( vec2 uv ) { return at( uv, raw( uv ) ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }`;

// rgb: light bounced from what is near, a: how open the point is
const SHADE = COMMON + `
uniform sampler2D tColor; uniform float scale, small, wide;
void main() {
	float d = raw( vUv ); gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); if ( d >= 1.0 ) return;
	vec3 p = at( vUv, d ); vec2 px = 1.0 / res;
	vec3 l = at( vUv - vec2( px.x, 0.0 ) ), r = at( vUv + vec2( px.x, 0.0 ) ), t = at( vUv + vec2( 0.0, px.y ) ), b = at( vUv - vec2( 0.0, px.y ) );
	vec3 dx = abs( l.z - p.z ) < abs( r.z - p.z ) ? p - l : r - p, dy = abs( b.z - p.z ) < abs( t.z - p.z ) ? p - b : t - p;
	vec3 n = normalize( cross( dx, dy ) ); float n1 = ign( gl_FragCoord.xy ), n2 = ign( gl_FragCoord.yx + 37.0 ), open = 0.0; vec3 gi = vec3( 0.0 );
	for ( int i = 0; i < DIRS; i ++ ) {
		float reach = mod( float( i ), 2.0 ) < 0.5 ? small : wide, a = ( float( i ) + n1 ) * 6.2831853 / float( DIRS ); vec2 dir = vec2( cos( a ), sin( a ) );
		float span = min( reach * scale / - p.z, res.y * 0.3 ), top = 0.0; if ( span < 1.5 ) continue;
		for ( int j = 0; j < STEPS; j ++ ) {
			float s = ( float( j ) + n2 ) / float( STEPS ); s = max( s * s * span, 1.5 );
			vec2 uv = vUv + dir * s * px; if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) break;
			vec3 q = at( uv ) - p; float len = length( q ), fall = clamp( 1.0 - len * len / ( reach * reach ), 0.0, 1.0 ), up = dot( n, q ) / max( len, 1e-4 ) - 0.06 - 0.004 * - p.z / max( len, 0.05 );
			if ( up <= 0.0 ) continue;
			float h = up * fall; if ( h > top ) { gi += min( textureLod( tColor, uv, 0.0 ).rgb, vec3( 4.0 ) ) * ( h - top ); top = h; }
		}
		open += top;
	}
	gl_FragColor = vec4( gi / float( DIRS ), clamp( 1.0 - open / float( DIRS ) * 1.35, 0.0, 1.0 ) );
}`;

const BLUR = COMMON + `
uniform sampler2D tShade; uniform vec2 way;
void main() {
	float d = raw( vUv ); if ( d >= 1.0 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }
	float z = at( vUv, d ).z, w = 0.0; vec4 s = vec4( 0.0 );
	for ( int i = - 3; i <= 3; i ++ ) { vec2 uv = vUv + way * float( i ) / res; float dz = abs( at( uv ).z - z ) / ( 0.03 * - z + 0.02 ), k = exp( - dz * dz - float( i * i ) * 0.09 ); s += texture2D( tShade, uv ) * k; w += k; }
	gl_FragColor = s / w;
}`;

// Haze: every step from the eye to the surface asks the sun's shadow map whether the sun reaches it. Sun shafts come out of that.
const HAZE = ( chunk ) => COMMON + `
precision highp sampler2DShadow; ${ chunk }
uniform sampler2DShadow tShadow; uniform mat4 toWorld, toShadow; uniform vec3 eye, sunDir, sunColor, hazeColor; uniform float thick, low, far, shaft, clear, veil; uniform int hasShadow, hasSky, lamps; uniform sampler2D tSky; uniform vec4 lampAt[ 8 ]; uniform vec3 lampColor[ 8 ]; uniform float lampHaze;
// the haze in front of a hill has the colour of the sky behind it
vec3 air( vec3 d ) { if ( hasSky == 0 ) return hazeColor; d = normalize( vec3( d.x, clamp( d.y, 0.03, 0.4 ), d.z ) ); return textureLod( tSky, vec2( atan( d.z, d.x ) * 0.15915494 + 0.5, sqrt( asin( d.y ) / 1.5707963 ) ), 0.0 ).rgb * clear + hazeColor; }
float seen( vec3 w ) { vec4 c = toShadow * vec4( w, 1.0 ); vec3 s = c.xyz / c.w; if ( hasShadow == 0 || any( lessThan( s, vec3( 0.0 ) ) ) || any( greaterThan( s, vec3( 1.0 ) ) ) ) return 1.0; return texture( tShadow, vec3( s.xy, s.z - 0.0006 ) ); }
void main() {
	float d = raw( vUv ); vec3 w = ( toWorld * vec4( at( vUv, min( d, 0.99999 ) ), 1.0 ) ).xyz, ray = w - eye; float len = min( length( ray ), far ); ray = normalize( ray );
	float mu = dot( ray, sunDir ), glow = 0.35 + 1.9 * pow( max( mu, 0.0 ), 6.0 ), dt = len / float( MARCH ), T = 1.0, at0 = ign( gl_FragCoord.xy ); vec3 lit = vec3( 0.0 ), sky = air( ray );
	for ( int i = 0; i < MARCH; i ++ ) {
		vec3 q = eye + ray * dt * ( float( i ) + at0 ); float out1 = step( wxTop( q.xz ), q.y + 0.05 ), dens = mix( min( thick, 0.003 ), thick * exp( - max( q.y, 0.0 ) * low ), out1 ), k = exp( - dens * dt ), sun = shaft * glow * seen( q ); // fog and dust stay outside
		lit += T * ( 1.0 - k ) * ( sky * mix( 0.1, 1.0, out1 ) + sunColor * sun ); T *= k;
	}
	if ( d >= 1.0 ) { lit *= veil; T = mix( 1.0, T, veil ); } // a clear sky already has its own haze; fog and dust hide it
	// the glow round every lamp: light sent our way by the air on the whole line of sight (closed form, 1 / distance squared)
	for ( int i = 0; i < 8; i ++ ) { if ( i >= lamps ) break; vec3 q = eye - lampAt[ i ].xyz; float b = dot( ray, q ), s = 1.0 / sqrt( max( dot( q, q ) - b * b, 0.0025 ) ); lit += lampColor[ i ] * lampHaze * s * ( atan( ( len + b ) * s ) - atan( b * s ) ); }
	gl_FragColor = vec4( lit, T );
}`;

// Puddles and wet streets mirror what is on the screen: for every wet, level spot a ray goes on from the ground until it meets something.
const MIRROR = ( chunk ) => COMMON + `
uniform sampler2D tColor; uniform mat4 toWorld, toView; uniform vec3 eye; ${ chunk }
void main() {
	float d = raw( vUv ); gl_FragColor = vec4( 0.0 ); if ( d >= 1.0 || wxState.x < 0.02 ) return;
	vec3 v = at( vUv, d ), e = vec3( 1.0 / res, 0.0 ), a = at( vUv + e.xz ) - v, b = v - at( vUv - e.xz ), c = at( vUv + e.zy ) - v, f = v - at( vUv - e.zy ); vec3 n = normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( f.z ) ? c : f ) ), up = ( toWorld * vec4( n, 0.0 ) ).xyz; if ( up.y < 0.93 ) return;
	vec3 w = ( toWorld * vec4( v, 1.0 ) ).xyz, ray = normalize( w - eye ); float open = wxOpen( w ), pool = wxPool( texture2D( wxSpots, w.xz / 32.0 ).r, wxState.x ) * open, film = wxState.x * open; if ( film < 0.02 ) return;
	vec2 r = wxRings( w.xz ) * wxState.w * 0.1 * pool; float rough = mix( 0.11, 0.004, pool ), cosine = clamp( - ray.y, 0.0, 1.0 ), F = 0.02 + 0.98 * pow( 1.0 - cosine, 5.0 );
	for ( int ray4 = 0; ray4 < RAYS; ray4 ++ ) { float k = fract( ign( gl_FragCoord.xy ) + float( ray4 ) * 0.618034 ), k2 = fract( ign( gl_FragCoord.yx + 31.7 ) + float( ray4 ) * 0.754878 ); vec3 along = normalize( vec3( ray.x, 0.0, ray.z ) ), m = normalize( vec3( r.x, 1.0, r.y ) + along * ( k - 0.5 ) * rough * 1.6 + vec3( - along.z, 0.0, along.x ) * ( k2 - 0.5 ) * rough * 0.35 ), go = reflect( ray, m ); go.y = max( go.y, 0.01 ); go = normalize( ( toView * vec4( go, 0.0 ) ).xyz ); // rough water smears a light towards the eye
	float t = 0.06 + 0.1 * k2, was = 0.0, hit = 0.0; vec2 uv = vUv;
	for ( int i = 0; i < 32; i ++ ) { vec3 q = v + go * t; if ( q.z > - 0.05 ) break; vec2 u = q.xy * vec2( 1.0 / ( invProj[ 0 ][ 0 ] ), 1.0 / ( invProj[ 1 ][ 1 ] ) ) / - q.z * 0.5 + 0.5; if ( any( lessThan( u, vec2( 0.0 ) ) ) || any( greaterThan( u, vec2( 1.0 ) ) ) ) break;
		float z = at( u ).z, gap = z - q.z; if ( gap > 0.0 ) { if ( gap < ( t - was ) * 1.6 + 0.12 ) { float lo = was, hi = t; for ( int j = 0; j < 5; j ++ ) { float mid = ( lo + hi ) * 0.5; vec3 p = v + go * mid; vec2 s = p.xy * vec2( 1.0 / invProj[ 0 ][ 0 ], 1.0 / invProj[ 1 ][ 1 ] ) / - p.z * 0.5 + 0.5; if ( at( s ).z > p.z ) { hi = mid; uv = s; } else lo = mid; } if ( uv != vUv ) hit = 1.0; } break; }
		was = t; t *= 1.2; t += 0.04; }
	if ( hit > 0.5 ) { vec2 g = smoothstep( vec2( 0.0 ), vec2( 0.08 ), uv ) * smoothstep( vec2( 0.0 ), vec2( 0.08 ), 1.0 - uv );
	float strong = F * mix( 0.5, 1.0, pool ) * film * g.x * g.y; gl_FragColor += vec4( min( textureLod( tColor, uv, 0.0 ).rgb, vec3( 3.0 ) ) * strong, strong ) / float( RAYS ); } }
}`;

const JOIN = COMMON + `
uniform sampler2D tColor, tShade, tHaze, tMirror; uniform float shade, bounce, wet; uniform int only; uniform vec3 white;
void main() {
	vec4 c = texture2D( tColor, vUv ), s = texture2D( tShade, vUv ), h = vec4( 0.0 ); float d = raw( vUv );
	for ( int x = - 1; x <= 1; x ++ ) for ( int y = - 1; y <= 1; y ++ ) h += texture2D( tHaze, vUv + vec2( float( x ), float( y ) ) * 1.5 / res ) / 9.0;
	if ( only == 1 ) { gl_FragColor = vec4( vec3( s.a ), 1.0 ); return; } if ( only == 2 ) { gl_FragColor = vec4( s.rgb * 3.0, 1.0 ); return; } if ( only == 3 ) { gl_FragColor = vec4( h.rgb, 1.0 ); return; }
	if ( d < 1.0 ) {
		float l = dot( c.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), o = pow( s.a, shade ); vec3 body = c.rgb / ( l + 0.12 ) ; // a guess at the paint: the picture without its brightness
		body = clamp( body, 0.0, 1.6 );
		vec3 tint = o + ( 1.0 - o ) * o * 0.35 * body; // light that finds its way into a corner takes the colour of the corner
		c.rgb = c.rgb * min( tint, vec3( 1.0 ) ) + s.rgb * body * bounce;
	}
	if ( wet > 0.02 && d < 1.0 ) { vec4 m = vec4( 0.0 ); float w = 0.0; for ( int x = - 2; x <= 2; x ++ ) for ( int y = - 4; y <= 4; y ++ ) { vec4 q = texture2D( tMirror, vUv + vec2( float( x ) * 1.7, float( y ) * 2.6 ) / res ); float k = exp( - float( x * x ) * 0.35 - float( y * y ) * 0.1 ) / ( 1.0 + 2.0 * max( q.r, max( q.g, q.b ) ) ); m += q * k; w += k; } m /= w; c.rgb = c.rgb * ( 1.0 - m.a ) + m.rgb; }
	gl_FragColor = vec4( ( c.rgb * h.a + h.rgb ) * white, c.a ); // white: the eye takes warm lamps for white after a while
}`;

/** The composer pass. o: { scene, camera, sun, small, wide, shade, bounce, haze: { thick, low, far, shaft, color }, wx, chunk (js/real-weather.js), quality } */
export function makeRealPass( THREE, Pass, FullScreenQuad, o ) {

	const D = o.detail || ( ( o.quality ?? 1 ) > 0.7 ? { dirs: 8, steps: 6, march: 24, rays: 5 } : { dirs: 6, steps: 4, march: 12, rays: 2 } ), V2 = THREE.Vector2, M4 = THREE.Matrix4, target = ( k ) => new THREE.WebGLRenderTarget( 4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...k } );
	const mat = ( fragmentShader, uniforms, defines = {} ) => new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader, defines, depthTest: false, depthWrite: false, uniforms: { tDepth: { value: null }, invProj: { value: new M4() }, res: { value: new V2() }, ...uniforms } } );
	class RealPass extends Pass {

		constructor() {

			super(); this.name = 'RealPass'; this.o = o; this.a = target(); this.b = target(); this.h = target();
			this.shade = mat( SHADE, { tColor: { value: null }, scale: { value: 1 }, small: { value: o.small ?? 0.35 }, wide: { value: o.wide ?? 1.8 } }, { DIRS: D.dirs, STEPS: D.steps } );
			this.blur = mat( BLUR, { tShade: { value: null }, way: { value: new V2( 1, 0 ) } } );
			this.haze = mat( HAZE( o.chunk ), { tShadow: { value: null }, toWorld: { value: new M4() }, toShadow: { value: new M4() }, eye: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3( 0, 1, 0 ) }, sunColor: { value: new THREE.Color() }, hazeColor: { value: new THREE.Color() }, thick: { value: 0 }, low: { value: 0.05 }, far: { value: 400 }, shaft: { value: 0 }, hasShadow: { value: 0 }, tSky: { value: null }, hasSky: { value: 0 }, clear: { value: 1 }, veil: { value: 0.2 }, lamps: { value: 0 }, lampHaze: { value: 0 }, lampAt: { value: Array.from( { length: 8 }, () => new THREE.Vector4() ) }, lampColor: { value: Array.from( { length: 8 }, () => new THREE.Color() ) } }, { MARCH: D.march } );
			this.join = mat( JOIN, { white: { value: new THREE.Vector3( 1, 1, 1 ) }, tColor: { value: null }, tShade: { value: this.a.texture }, tHaze: { value: this.h.texture }, shade: { value: 1 }, bounce: { value: 1 }, only: { value: 0 } } );
			Object.assign( this.haze.uniforms, o.wx ); this.m = target(); this.mirror = mat( MIRROR( o.chunk ), { tColor: { value: null }, toWorld: { value: new M4() }, toView: { value: new M4() }, eye: { value: new THREE.Vector3() } }, { RAYS: D.rays } ); Object.assign( this.mirror.uniforms, o.wx ); this.join.uniforms.tMirror = { value: this.m.texture };
			this.join.uniforms.wet = { value: 0 }; this.quad = new FullScreenQuad();

		}

		setSize( w, h ) { const k = o.half ?? 1; for ( const t of [ this.a, this.b ] ) t.setSize( Math.ceil( w * k ), Math.ceil( h * k ) ); this.h.setSize( Math.ceil( w / 2 ), Math.ceil( h / 2 ) ); this.m.setSize( Math.ceil( w / 2 ), Math.ceil( h / 2 ) ); this.size = [ w, h ]; }

		draw( r, m, to, w, h ) { m.uniforms.res.value.set( w, h ); this.quad.material = m; r.setRenderTarget( to ); this.quad.render( r ); }

		render( r, write, read ) {

			const cam = o.camera, depth = read.depthTexture, U = ( m ) => m.uniforms, H = o.haze || {};
			for ( const m of [ this.shade, this.blur, this.haze, this.join ] ) { U( m ).tDepth.value = depth; U( m ).invProj.value.copy( cam.projectionMatrixInverse ); }
			U( this.shade ).tColor.value = read.texture; U( this.shade ).scale.value = cam.projectionMatrix.elements[ 5 ] * 0.5 * this.a.height;
			this.draw( r, this.shade, this.a, this.a.width, this.a.height );
			U( this.blur ).tShade.value = this.a.texture; U( this.blur ).way.value.set( 1, 0 ); this.draw( r, this.blur, this.b, this.a.width, this.a.height );
			U( this.blur ).tShade.value = this.b.texture; U( this.blur ).way.value.set( 0, 1 ); this.draw( r, this.blur, this.a, this.a.width, this.a.height );
			const s = o.sun, z = U( this.haze ), map = s?.shadow?.map?.depthTexture; z.toWorld.value.copy( cam.matrixWorld ); cam.getWorldPosition( z.eye.value );
			if ( s ) { z.sunDir.value.copy( s.position ).sub( s.target.position ).normalize(); z.sunColor.value.copy( s.color ).multiplyScalar( s.intensity / Math.PI ); z.toShadow.value.copy( s.shadow.matrix ); }
			z.tShadow.value = map || null; z.hasShadow.value = map ? 1 : 0; z.thick.value = H.thick ?? 0; z.low.value = H.low ?? 0.05; z.far.value = H.far ?? 400; z.shaft.value = H.shaft ?? 0.1; if ( H.color ) z.hazeColor.value.copy( H.color ); z.tSky.value = H.sky || null; z.hasSky.value = H.sky ? 1 : 0; z.clear.value = H.clear ?? 1; z.veil.value = H.veil ?? 0.2;
			const near = []; if ( H.lamps ) o.scene.traverseVisible( ( l ) => { if ( ( l.isPointLight || l.isSpotLight ) && l.intensity > 0 ) { const p = l.getWorldPosition( new THREE.Vector3() ); near.push( { l, p, d: p.distanceTo( z.eye.value ) } ); } } );
			near.sort( ( a, b ) => a.d - b.d ).slice( 0, 8 ).forEach( ( n, i ) => { z.lampAt.value[ i ].set( n.p.x, n.p.y, n.p.z, 1 ); z.lampColor.value[ i ].copy( n.l.color ).multiplyScalar( n.l.intensity * ( n.l.isSpotLight ? 0.5 : 1 ) ); } ); z.lamps.value = Math.min( 8, near.length ); z.lampHaze.value = H.lamps || 0;
			this.draw( r, this.haze, this.h, this.h.width, this.h.height );
			const wet = o.wx.wxState.value.x, on = wet > 0.02; if ( on ) { const q = U( this.mirror ); q.tDepth.value = depth; q.invProj.value.copy( cam.projectionMatrixInverse ); q.tColor.value = read.texture; q.toWorld.value.copy( cam.matrixWorld ); q.toView.value.copy( cam.matrixWorldInverse ); q.eye.value.copy( z.eye.value ); this.draw( r, this.mirror, this.m, this.m.width, this.m.height ); }
			U( this.join ).wet.value = on ? wet : 0; const j = U( this.join ); j.tColor.value = read.texture; j.shade.value = o.shade ?? 1; j.bounce.value = o.bounce ?? 1; j.only.value = o.only || 0; if ( H.white ) j.white.value.copy( H.white );
			this.draw( r, this.join, this.renderToScreen ? null : write, write.width, write.height );

		}

		dispose() { for ( const t of [ this.a, this.b, this.h, this.m ] ) t.dispose(); for ( const m of [ this.shade, this.blur, this.haze, this.join, this.mirror ] ) m.dispose(); this.quad.dispose(); }

	}
	const p = new RealPass(); p.needsSwap = true; return p;

}
