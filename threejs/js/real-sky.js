// The sky of the real looks: no photo, all computed. Air (blue day, red sunset, blue dusk), solid clouds that drift, sun, moon, stars.
// The clouds are marched into a map of the sky, a small piece per frame, so they cost next to nothing. The same map lights the scene.
//   const sky = makeSky( THREE, renderer, { quality } );  scene.add( sky.mesh );  sky.update( state, dt )
// Units: kilometres for the air; light as three.js counts it (a DirectionalLight of 1 = 1 on a surface that faces it).

const AIR = /* glsl */`
	const float RG = 6360.0, RT = 6460.0, PI = 3.14159265;
	const vec3 BR = vec3( 5.802, 13.558, 33.1 ) * 1e-3, BO = vec3( 0.650, 1.881, 0.085 ) * 1e-3;
	vec2 skyUv( vec3 d ) { return vec2( atan( d.z, d.x ) * 0.15915494 + 0.5, sqrt( clamp( asin( clamp( d.y, 0.0, 1.0 ) ) / 1.5707963, 0.0, 1.0 ) ) ); }
	vec3 skyDir( vec2 uv ) { float a = ( uv.x - 0.5 ) * 6.2831853, e = uv.y * uv.y * 1.5707963; return vec3( cos( a ) * cos( e ), sin( e ), sin( a ) * cos( e ) ); }`;

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

// the clear air for every direction, sun and moon together
const AIR_F = /* glsl */`
	varying vec2 vUv; uniform vec3 sunDir, moonDir, glow; uniform float sunI, moonI, mie; ${ AIR }
	vec3 dens( float h ) { return vec3( exp( - h / 8.0 ), exp( - h / 1.2 ) * mie, max( 0.0, 1.0 - abs( h - 25.0 ) / 15.0 ) ); }
	vec3 through( vec3 p, vec3 l ) { // how much sunlight still gets here through the air
		float b = dot( p, l ), r2 = dot( p, p ), t = - b + sqrt( b * b - r2 + RT * RT ), miss = b < 0.0 ? sqrt( max( r2 - b * b, 0.0 ) ) - RG : 1.0;
		float open = smoothstep( - 3.0, 3.0, miss ); if ( open <= 0.0 ) return vec3( 0.0 );
		vec3 o = vec3( 0.0 ); float was = 0.0; for ( int i = 1; i <= 12; i ++ ) { float s = float( i ) / 12.0, now = t * s * s; o += dens( max( length( p + l * ( now + was ) * 0.5 ) - RG, 0.0 ) ) * ( now - was ); was = now; }
		return exp( - ( BR * o.x + 4.44e-3 * o.y + BO * o.z ) ) * open;
	}
	void main() {
		vec3 d = skyDir( vUv ), eye = vec3( 0.0, RG + 0.05, 0.0 ), sum = vec3( 0.0 ), T = vec3( 1.0 ); float b = dot( eye, d ), t = - b + sqrt( b * b - dot( eye, eye ) + RT * RT ), was = 0.0;
		vec2 mu = vec2( dot( d, sunDir ), dot( d, moonDir ) ), pr = 0.0596831 * ( 1.0 + mu * mu ), pm = 0.0795775 * ( 1.0 - 0.64 ) / pow( 1.64 - 1.6 * mu, vec2( 1.5 ) );
		for ( int i = 1; i <= 36; i ++ ) { float s = float( i ) / 36.0, now = t * s * s, dt = now - was; vec3 p = eye + d * ( now + was ) * 0.5, n = dens( max( length( p ) - RG, 0.0 ) ), ext = BR * n.x + 4.44e-3 * n.y + BO * n.z, step = exp( - ext * dt );
			vec3 sR = BR * n.x, sM = vec3( 3.996e-3 * n.y ), a = through( p, sunDir ) * sunI, c = through( p, moonDir ) * moonI;
			vec3 S = a * ( sR * pr.x + sM * pm.x ) + c * ( sR * pr.y + sM * pm.y ) + ( a + c ) * ( sR + sM ) * 0.0795775 * vec3( 0.42, 0.55, 0.8 ); // the last part: light that bounced more than once
			sum += T * ( S - S * step ) / max( ext, vec3( 1e-7 ) ); T *= step; was = now; }
		gl_FragColor = vec4( sum + glow * exp( - d.y * 5.0 ), 1.0 );
	}`;

// a block of cloud noise that repeats: billows in red, three sizes of small cells in the rest
const NOISE_F = /* glsl */`
	varying vec2 vUv; uniform float z;
	vec3 h3( vec3 p, float n ) { p = mod( p, n ); p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.xxy + p.yxx ) * p.zyx ); }
	float cells( vec3 p, float n ) { p *= n; vec3 i = floor( p ), f = fract( p ); float m = 1.0; for ( int x = - 1; x <= 1; x ++ ) for ( int y = - 1; y <= 1; y ++ ) for ( int k = - 1; k <= 1; k ++ ) { vec3 g = vec3( x, y, k ), r = g + h3( i + g, n ) - f; m = min( m, dot( r, r ) ); } return 1.0 - sqrt( m ); }
	float grad( vec3 p, float n ) { p *= n; vec3 i = floor( p ), f = fract( p ), u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); float r = 0.0;
		for ( int k = 0; k < 8; k ++ ) { vec3 o = vec3( k & 1, ( k >> 1 ) & 1, ( k >> 2 ) & 1 ), g = h3( i + o, n ) * 2.0 - 1.0, w = mix( 1.0 - u, u, o ); r += w.x * w.y * w.z * dot( g, f - o ); } return r; }
	void main() { vec3 p = vec3( vUv, z ); float a = 0.0, s = 1.0, n = 4.0; for ( int i = 0; i < 5; i ++ ) { a += s * grad( p, n ); s *= 0.55; n *= 2.0; } a = clamp( a * 0.9 + 0.5, 0.0, 1.0 );
		float w = cells( p, 4.0 ) * 0.625 + cells( p, 8.0 ) * 0.25 + cells( p, 16.0 ) * 0.125, w2 = cells( p, 8.0 ) * 0.625 + cells( p, 16.0 ) * 0.25 + cells( p, 32.0 ) * 0.125;
		gl_FragColor = vec4( clamp( ( a - ( w - 1.0 ) ) / ( 2.0 - w ), 0.0, 1.0 ), a, w, w2 ); }`;

// air + high thin clouds + solid clouds. Alpha: how much of what is behind (sun, moon, stars) shines through.
const CLOUD_F = /* glsl */`
	precision highp sampler3D; varying vec2 vUv; ${ AIR }
	uniform sampler3D tNoise; uniform sampler2D tAir; uniform vec3 keyDir, keyColor, above, below; uniform vec2 drift; uniform float cover, thick, heavy, base, cirrus, seed, steps, flash; uniform vec2 flashAt;
	float remap( float v, float a, float b ) { return clamp( ( v - a ) / ( b - a ), 0.0, 1.0 ); }
	float reach( float h, float y ) { float q = 2.0 * RG * h + h * h; return q / ( RG * y + sqrt( RG * RG * y * y + q ) ); }
	float field( vec3 p, float h, float fine ) { // fine: 0 rough shape, 1 with billows, up to 2 with wisps
		vec3 q = vec3( p.x + drift.x, p.y, p.z + drift.y );
		float where = texture( tNoise, vec3( q.xz * 0.021, seed ) ).g * 0.62 + texture( tNoise, vec3( q.zx * 0.0083, seed + 0.37 ) ).g * 0.38; // where on the map clouds may be
		float c = cover * 1.02 + ( where - 0.5 ) * 1.5 * ( 1.0 - cover * cover * 0.9 ); c = clamp( c, 0.0, 1.0 ); if ( c <= 0.02 ) return 0.0;
		float up = smoothstep( 0.0, 0.1, h ) * smoothstep( 1.0, mix( 0.25, 0.75, heavy ), h * mix( 1.35, 0.95, c ) ); // flat below, round above
		float n = texture( tNoise, q * vec3( 0.085, 0.11, 0.085 ) + vec3( 0.0, seed, 0.0 ) ).r * up, v = remap( n, 1.0 - c * 0.92, 1.0 );
		if ( v <= 0.0 ) return 0.0; if ( fine > 0.0 ) { vec2 e = texture( tNoise, q * 0.41 + vec3( seed ) ).ba; float cells = e.x * 0.45 + e.y * 0.55; if ( fine > 1.0 ) cells = mix( cells, texture( tNoise, q * 1.73 + vec3( 0.3, seed, 0.6 ) ).a, 0.36 * ( fine - 1.0 ) );
			float bite = mix( cells, 1.0 - cells, clamp( h * 5.0, 0.0, 1.0 ) ); v = remap( v, bite * mix( 0.62, 0.4, heavy ), 1.0 ) ; v = min( 1.0, v * 1.7 ); }
		return v * mix( 0.6, 1.0, h ) * smoothstep( 0.0, 0.08, c );
	}
	float hg( float m, float g ) { return 0.0795775 * ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * m, 1.5 ); }
	void main() {
		vec3 d = skyDir( vUv ), sky = texture2D( tAir, skyUv( d ) ).rgb; float mu = dot( d, keyDir ), y = max( d.y, 0.0 ), through = 1.0;
		if ( cirrus > 0.0 ) { // ice clouds 9 km up, drawn out by the wind
			float r = reach( 9.0, y ); vec2 q = d.xz * r + drift * 2.0; float s = texture( tNoise, vec3( q * vec2( 0.012, 0.035 ), 0.7 ) ).g, f = texture( tNoise, vec3( q * vec2( 0.05, 0.16 ) + s * 0.4, 0.2 ) ).g, w = texture( tNoise, vec3( q * 0.006, 0.45 ) ).g;
			float k = remap( s * 0.55 + f * 0.45, 0.62 - 0.3 * cirrus * smoothstep( 0.35, 0.65, w ), 0.95 ) * cirrus * exp( - r * 0.012 ) * 0.7; sky = mix( sky, keyColor * ( hg( mu, 0.6 ) * 0.9 + 0.06 ) + above * 0.7, k ); through *= 1.0 - k * 0.6;
		}
		vec3 lit = vec3( 0.0 ); float T = 1.0, t0 = reach( base, y ), t1 = min( reach( base + thick, y ), 130.0 ), mean = 0.0, sumw = 0.0;
		if ( cover > 0.01 && t0 < 130.0 ) {
			float n = steps * mix( 1.6, 1.0, smoothstep( 0.0, 0.3, y ) ), dt = ( t1 - t0 ) / n, t = t0 + dt * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), ext = mix( 16.0, 30.0, heavy );
			for ( float i = 0.0; i < 120.0; i ++ ) { if ( i >= n || T < 0.01 ) break;
				vec3 p = d * t; float alt = t * y + t * t * ( 1.0 - y * y ) / ( 2.0 * RG ), h = ( alt - base ) / thick; p.y = alt; float v = field( p, h, 2.0 - smoothstep( 8.0, 40.0, t ) );
				if ( v > 0.002 ) {
					float deep = 0.0, was = 0.0; for ( int j = 1; j <= 6; j ++ ) { float s = float( j ) / 6.0, now = s * s * 1.9; vec3 q = p + keyDir * ( now + was ) * 0.5; float k = ( q.y - base ) / thick; if ( k > 1.0 ) break; deep += field( q, max( k, 0.0 ), j < 4 ? 1.0 : 0.0 ) * ( now - was ); was = now; } deep *= ext;
					vec3 L = vec3( 0.0 ); float a = 1.0, b = 1.0, g = 1.0; for ( int j = 0; j < 4; j ++ ) { L += a * exp( - deep * b ) * mix( hg( mu, 0.78 * g ), hg( mu, - 0.22 * g ), 0.35 ); a *= 0.62; b *= 0.3; g *= 0.55; } // light that has bounced around in the cloud
					vec3 S = keyColor * L * 1.6 + mix( below, above, sqrt( clamp( h, 0.0, 1.0 ) ) ) * mix( 0.95, 0.34, heavy ) * ( 0.35 + 0.65 * h );
					if ( flash > 0.0 ) S += vec3( 0.75, 0.8, 1.0 ) * flash * exp( - length( p.xz - flashAt ) * 0.45 ) * ( 0.4 + 0.6 * v );
					float st = exp( - v * ext * dt ), w = T * ( 1.0 - st ); lit += w * S; mean += w * t; sumw += w; T *= st;
				}
				t += dt; }
		}
		if ( sumw > 0.0 ) { float air = exp( - mean / sumw * 0.022 ); lit = lit * air + sky * ( 1.0 - T ) * ( 1.0 - air ); }
		gl_FragColor = vec4( sky * T + lit, through * max( 0.0, T - 0.02 ) / 0.98 );
	}`;

// the sky map as a round picture for soft light on things; the lower half is ground lit by that sky
const ROUND_F = /* glsl */`varying vec2 vUv; uniform sampler2D tMap; uniform vec3 ground; ${ AIR } void main() { float a = ( vUv.x - 0.5 ) * 6.2831853, e = ( vUv.y - 0.5 ) * PI; vec3 d = vec3( cos( a ) * cos( e ), sin( e ), sin( a ) * cos( e ) ); gl_FragColor = vec4( mix( ground, texture2D( tMap, skyUv( d ) ).rgb, smoothstep( - 0.05, 0.02, d.y ) ), 1.0 ); }`;

// light on flat ground from the finished sky, clouds and all: 144 looks up, more of them overhead
const SUM_F = /* glsl */`uniform sampler2D tMap; ${ AIR } void main() { vec3 s = vec3( 0.0 ); for ( int i = 0; i < 144; i ++ ) { float u = ( float( i ) + 0.5 ) / 144.0, a = float( i ) * 2.39996323; s += textureLod( tMap, skyUv( vec3( cos( a ) * sqrt( u ), sqrt( 1.0 - u ), sin( a ) * sqrt( u ) ) ), 0.0 ).rgb; } gl_FragColor = vec4( s / 144.0 * PI, 1.0 ); }`;

const DOME_V = 'varying vec3 vDir; void main() { vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz; gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * vDir, 1.0 ) ).xyww; }';
const DOME_F = /* glsl */`
	varying vec3 vDir; uniform sampler2D tA, tB; uniform float mixAB, stars, time, turn, flash, dim; uniform vec3 sunDir, moonDir, sunDisc, moonDisc, flashDir; ${ AIR }
	float h1( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
	float soft( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h1( vec3( i, 1.0 ) ), h1( vec3( i + vec2( 1, 0 ), 1.0 ) ), f.x ), mix( h1( vec3( i + vec2( 0, 1 ), 1.0 ) ), h1( vec3( i + 1.0, 1.0 ) ), f.x ), f.y ); }
	void main() {
		vec3 d = normalize( vDir ); vec2 uv = skyUv( d ); vec4 c = mix( textureLod( tA, uv, 0.0 ), textureLod( tB, uv, 0.0 ), mixAB ); float up = smoothstep( - 0.004, 0.004, d.y );
		if ( flash > 0.0 ) c.rgb += vec3( 0.62, 0.7, 1.0 ) * flash * ( 1.0 - c.a ) * ( 0.1 + 1.6 * pow( max( dot( d, flashDir ), 0.0 ), 5.0 ) ) * ( 0.35 + 0.65 * soft( d.xz / ( d.y + 0.25 ) * 3.0 ) ); // lightning lights the clouds from inside
		if ( stars > 0.001 && d.y > 0.0 ) { float s = sin( turn ), k = cos( turn ); vec3 q = vec3( d.x * k - d.y * s, d.x * s + d.y * k, d.z ), p = q * 170.0, i = floor( p ), f = fract( p ) - 0.5; float r = h1( i );
			if ( r > 0.955 ) { vec3 j = vec3( h1( i + 3.1 ), h1( i + 7.7 ), h1( i + 1.3 ) ) - 0.5; float b = ( r - 0.955 ) / 0.045; c.rgb += mix( vec3( 1.0, 0.82, 0.62 ), vec3( 0.7, 0.82, 1.0 ), h1( i + 5.0 ) ) * smoothstep( 0.17, 0.0, length( f - j * 0.6 ) ) * ( 0.1 + 1.6 * pow( b, 9.0 ) ) * ( 0.8 + 0.2 * sin( time * ( 2.0 + r * 5.0 ) + r * 91.0 ) ) * stars * c.a * smoothstep( 0.0, 0.25, d.y ); }
			float band = exp( - pow( dot( q, normalize( vec3( 0.3, 0.5, 0.8 ) ) ) * 3.6, 2.0 ) ); c.rgb += vec3( 0.55, 0.6, 0.8 ) * band * ( 0.3 + 0.7 * soft( q.xy * 9.0 + q.z * 5.0 ) * soft( q.yz * 23.0 ) * 2.0 ) * 0.016 * stars * c.a * smoothstep( 0.0, 0.4, d.y ); }
		float m = length( cross( d, sunDir ) ); if ( dot( d, sunDir ) > 0.0 && m < 0.012 ) { float e = clamp( m / 0.0068, 0.0, 1.0 ); c.rgb += sunDisc * smoothstep( 1.0, 0.9, e ) * ( 0.45 + 0.55 * sqrt( 1.0 - e * e ) ) * c.a * up; }
		m = length( cross( d, moonDir ) ); if ( dot( d, moonDir ) > 0.0 && m < 0.02 ) { vec3 a = normalize( cross( moonDir, vec3( 0.0, 1.0, 0.0 ) ) ), b = cross( a, moonDir ); vec2 q = vec2( dot( d, a ), dot( d, b ) ) / 0.0125; float e = length( q ), sea = soft( q * 1.7 + 4.0 ) * 0.6 + soft( q * 4.1 + 9.0 ) * 0.3 + soft( q * 11.0 ) * 0.1; c.rgb = mix( c.rgb, c.rgb * 0.3 + moonDisc * ( 0.42 + 0.58 * smoothstep( 0.3, 0.62, sea ) ) * ( 0.75 + 0.25 * sqrt( max( 1.0 - e * e, 0.0 ) ) ), smoothstep( 1.0, 0.93, e ) * c.a * up ); }
		gl_FragColor = vec4( c.rgb * dim * mix( 0.45, 1.0, smoothstep( - 0.12, 0.0, d.y ) ), 1.0 ); // dim: the night sky seen from a lit room
	}`;

/** The GLSL that turns a direction into a place on the sky maps (for the haze in real-light.js). */
export const SKY_GLSL = AIR;

// The same air on the processor: colour of the sunlight after its way through, and the light of the whole clear sky.
const RG = 6360, RT = 6460, BR = [ 5.802e-3, 13.558e-3, 33.1e-3 ], BO = [ 0.65e-3, 1.881e-3, 0.085e-3 ];
function dens( h, mie ) { return [ Math.exp( - h / 8 ), Math.exp( - h / 1.2 ) * mie, Math.max( 0, 1 - Math.abs( h - 25 ) / 15 ) ]; }
function through( h, y, mie ) { // from height h, light coming from sine y above the horizon

	const r = RG + h, b = r * y, t = - b + Math.sqrt( b * b - r * r + RT * RT ), miss = b < 0 ? Math.sqrt( Math.max( r * r - b * b, 0 ) ) - RG : 1, k = Math.min( 1, Math.max( 0, ( miss + 3 ) / 6 ) ), open = k * k * ( 3 - 2 * k );
	if ( open <= 0 ) return [ 0, 0, 0 ]; const o = [ 0, 0, 0 ]; let was = 0;
	for ( let i = 1; i <= 12; i ++ ) { const now = t * ( i / 12 ) ** 2, m = ( now + was ) / 2, n = dens( Math.max( Math.sqrt( r * r + m * m + 2 * m * b ) - RG, 0 ), mie ); for ( let j = 0; j < 3; j ++ ) o[ j ] += n[ j ] * ( now - was ); was = now; }
	return BR.map( ( v, j ) => Math.exp( - ( v * o[ 0 ] + 4.44e-3 * o[ 1 ] + BO[ j ] * o[ 2 ] ) ) * open );

}
const lum = ( c ) => 0.2126 * c[ 0 ] + 0.7152 * c[ 1 ] + 0.0722 * c[ 2 ];
const DIRS = []; for ( const e of [ 6, 20, 40, 65 ] ) for ( let a = 0; a < 6; a ++ ) { const E = e * Math.PI / 180, A = ( a + 0.5 ) * Math.PI / 3; DIRS.push( [ Math.cos( A ) * Math.cos( E ), Math.sin( E ), Math.sin( A ) * Math.cos( E ), e ] ); }
function skyLight( l, mie ) { // light on flat ground from the clear sky, for a sun of strength 1

	const out = [ 0, 0, 0 ], share = { 6: 0.16, 20: 0.27, 40: 0.33, 65: 0.24 };
	for ( const d of DIRS ) {

		const mu = d[ 0 ] * l.x + d[ 1 ] * l.y + d[ 2 ] * l.z, pr = 0.0596831 * ( 1 + mu * mu ), pm = 0.0795775 * 0.36 / Math.pow( 1.64 - 1.6 * mu, 1.5 ), r = RG + 0.05, b = r * d[ 1 ], t = - b + Math.sqrt( b * b - r * r + RT * RT ), T = [ 1, 1, 1 ]; let was = 0;
		for ( let i = 1; i <= 14; i ++ ) {

			const now = t * ( i / 14 ) ** 2, m = ( now + was ) / 2, dt = now - was, R = Math.sqrt( r * r + m * m + 2 * m * b ), n = dens( Math.max( R - RG, 0 ), mie ), a = through( Math.max( R - RG, 0 ), ( d[ 0 ] * m * l.x + ( r + d[ 1 ] * m ) * l.y + d[ 2 ] * m * l.z ) / R, mie );
			for ( let j = 0; j < 3; j ++ ) { const sR = BR[ j ] * n[ 0 ], sM = 3.996e-3 * n[ 1 ], ext = sR + 4.44e-3 * n[ 1 ] + BO[ j ] * n[ 2 ], st = Math.exp( - ext * dt ), S = a[ j ] * ( sR * pr + sM * pm + ( sR + sM ) * 0.0795775 * [ 0.42, 0.55, 0.8 ][ j ] ); out[ j ] += T[ j ] * S * ( 1 - st ) / Math.max( ext, 1e-7 ) * Math.PI * share[ d[ 3 ] ] / 6; T[ j ] *= st; } was = now;

		}

	}
	return out;

}

/** Where sun and moon stand at this hour, and what light they give at the ground and up at the clouds.
 *  s: { hour, tilt (0 = the noon sun straight overhead), side (degrees: where it rises), mie (1 = clean air) } */
export function lightAt( THREE, { hour, tilt = 0.5, side = 0, mie = 1 } ) {

	const a = ( hour / 24 - 0.25 ) * Math.PI * 2, w = side * Math.PI / 180, turn = ( x, y, z ) => new THREE.Vector3( x * Math.cos( w ) - z * Math.sin( w ), y, x * Math.sin( w ) + z * Math.cos( w ) ).normalize();
	const sun = turn( Math.cos( a ), Math.sin( a ), tilt * Math.abs( Math.sin( a ) ) + 0.18 ), moon = turn( - Math.cos( a ) * 0.9, - Math.sin( a ) + 0.02, 0.45 );
	const low = THREE.MathUtils.smoothstep( - sun.y, - 0.1, 0.2 ), sunI = 4.6 * ( 1 + 5 * THREE.MathUtils.smoothstep( - sun.y, - 0.06, 0.1 ) ), moonI = 0.34 * low; // the eye gets used to dusk: a real one is a hundred times darker
	const S = through( 0.05, sun.y, mie ).map( ( v ) => v * 4.6 ), cool = ( c ) => { const l = lum( c ); return c.map( ( v, i ) => ( v * 0.35 + l * 0.65 ) * [ 0.66, 0.9, 1.3 ][ i ] * moonI ); }, M = cool( through( 0.05, moon.y, mie ) ), up = through( 2.5, sun.y, mie ).map( ( v ) => v * sunI ), mu = cool( through( 2.5, moon.y, mie ) );
	const E = skyLight( sun, mie ).map( ( v ) => v * sunI ), F = moonI > 0 ? skyLight( moon, mie ).map( ( v ) => v * moonI ) : [ 0, 0, 0 ];
	return { sun, moon, sunI, moonI, sunLight: S, moonLight: M, cloudSun: up, cloudMoon: mu, sky: E.map( ( v, i ) => v + F[ i ] ), night: low };

}

export function makeSky( THREE, renderer, { quality = 1 } = {} ) {

	const V3 = THREE.Vector3, C = THREE.Color, W = quality >= 1 ? 3072 : 1536, H = W / 4, PIECES = 32, half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping };
	const air = new THREE.WebGLRenderTarget( 256, 128, half ), round = new THREE.WebGLRenderTarget( 512, 256, { ...half } ); round.texture.mapping = THREE.EquirectangularReflectionMapping; let maps = [ 0, 1, 2 ].map( () => new THREE.WebGLRenderTarget( W, H, half ) );
	const mat = ( f, uniforms, more ) => new THREE.ShaderMaterial( { vertexShader: QUAD, fragmentShader: f, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more } ), v = ( value ) => ( { value } );
	const N = 96, noise = new THREE.WebGL3DRenderTarget( N, N, N, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } ); for ( const k of [ 'wrapS', 'wrapT', 'wrapR' ] ) noise.texture[ k ] = THREE.RepeatWrapping;
	const mNoise = mat( NOISE_F, { z: v( 0 ) } ), mAir = mat( AIR_F, { sunDir: v( new V3() ), moonDir: v( new V3() ), sunI: v( 0 ), moonI: v( 0 ), mie: v( 1 ), glow: v( new C( 0 ) ) } ), sum = new THREE.WebGLRenderTarget( 1, 1, half ), mSum = mat( SUM_F, { tMap: v( null ) } ), mRound = mat( ROUND_F, { tMap: v( null ), ground: v( new C() ) } );
	const mCloud = mat( CLOUD_F, { tNoise: v( noise.texture ), tAir: v( air.texture ), keyDir: v( new V3() ), keyColor: v( new C() ), above: v( new C() ), below: v( new C() ), drift: v( new THREE.Vector2() ), cover: v( 0 ), thick: v( 2 ), heavy: v( 0 ), base: v( 1.5 ), cirrus: v( 0 ), seed: v( 0 ), steps: v( quality >= 1 ? 56 : 32 ), flash: v( 0 ), flashAt: v( new THREE.Vector2() ) } );
	const mesh = new THREE.Mesh( new THREE.BoxGeometry( 2, 2, 2 ), new THREE.ShaderMaterial( { vertexShader: DOME_V, fragmentShader: DOME_F, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false, uniforms: { tA: v( null ), tB: v( null ), mixAB: v( 1 ), stars: v( 0 ), time: v( 0 ), turn: v( 0 ), flash: v( 0 ), dim: v( 1 ), flashDir: v( new V3( 0, 1, 0 ) ), sunDir: v( new V3() ), moonDir: v( new V3() ), sunDisc: v( new C() ), moonDisc: v( new C() ) } } ) );
	mesh.name = 'look_sky'; mesh.frustumCulled = false; mesh.renderOrder = - 1000; mesh.raycast = () => {}; mesh.userData.runtime = mesh.userData.helper = true;
	const quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ), mAir ), cam = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 ), pmrem = new THREE.PMREMGenerator( renderer ); quad.frustumCulled = false;
	const draw = ( m, rt, layer = 0 ) => { const was = [ renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel(), renderer.xr.enabled, renderer.shadowMap.autoUpdate, renderer.autoClear ]; renderer.xr.enabled = renderer.shadowMap.autoUpdate = renderer.autoClear = false; quad.material = m; renderer.setRenderTarget( rt, layer ); renderer.render( quad, cam ); renderer.setRenderTarget( was[ 0 ], was[ 1 ], was[ 2 ] ); renderer.xr.enabled = was[ 3 ]; renderer.shadowMap.autoUpdate = was[ 4 ]; renderer.autoClear = was[ 5 ]; };
	for ( let i = 0; i < N; i ++ ) { mNoise.uniforms.z.value = ( i + 0.5 ) / N; draw( mNoise, noise, i ); }

	let env = null, piece = - 1, last = '', wait = 0, L = null; const sky = { mesh, air: air.texture, env: null, light: null };
	const set = ( s ) => { // everything one full picture of the sky needs, fixed for all its pieces

		L = lightAt( THREE, s ); const a = mAir.uniforms, c = mCloud.uniforms; a.sunDir.value.copy( L.sun ); a.moonDir.value.copy( L.moon ); a.sunI.value = L.sunI; a.moonI.value = L.moonI; a.mie.value = s.mie ?? 1; a.glow.value.set( s.glow || 0x000000 ).multiplyScalar( 0.12 * L.night ).add( new C( 0.0012, 0.0018, 0.0034 ).multiplyScalar( L.night ) );
		const day = lum( L.cloudSun ) > lum( L.cloudMoon ), key = day ? L.cloudSun : L.cloudMoon; c.keyDir.value.copy( day ? L.sun : L.moon ); c.keyColor.value.setRGB( ...key ); c.above.value.setRGB( ...L.sky.map( ( q ) => q / Math.PI * 1.1 ) );
		const E = L.sky.map( ( q, i ) => q + L.sunLight[ i ] * Math.max( L.sun.y, 0 ) + L.moonLight[ i ] * Math.max( L.moon.y, 0 ) ); c.below.value.setRGB( ...E.map( ( q, i ) => q / Math.PI * [ 0.3, 0.28, 0.25 ][ i ] ) );
		Object.assign( c.cover, { value: s.cover ?? 0.4 } ); c.thick.value = s.thick ?? 2.2; c.heavy.value = s.heavy ?? 0.3; c.base.value = s.base ?? 1.4; c.cirrus.value = s.cirrus ?? 0.4; c.seed.value = s.seed ?? 0; c.drift.value.set( ...( s.drift || [ 0, 0 ] ) );
		const shut = shade( s ); mRound.uniforms.ground.value.setRGB( ...E.map( ( q ) => q / Math.PI * 0.16 * ( 1 - 0.7 * shut ) ) ); draw( mAir, air );

	};
	// how much of the sun the clouds keep back altogether
	const shade = ( s ) => { const c = s.cover ?? 0.4; return THREE.MathUtils.smoothstep( c, 0.5, 0.92 ); };
	const part = ( i ) => { const rt = maps[ 2 ], w = W / PIECES; rt.scissorTest = i !== null; if ( i !== null ) rt.scissor.set( i * w, 0, w, H ); draw( mCloud, rt ); };
	const done = () => { maps = [ maps[ 1 ], maps[ 2 ], maps[ 0 ] ]; mRound.uniforms.tMap.value = maps[ 1 ].texture; draw( mRound, round ); env = pmrem.fromEquirectangular( round.texture, env ); sky.env = env.texture; mSum.uniforms.tMap.value = maps[ 1 ].texture; draw( mSum, sum ); };
	const box = new Uint16Array( 4 ), read = () => { sky.down = [ 0, 1, 2 ].map( ( i ) => THREE.DataUtils.fromHalfFloat( box[ i ] ) ); };
	/** s: see lightAt, plus { cover 0..1, thick km, heavy 0..1, base km, cirrus 0..1, seed, drift [km, km], glow colour of a town at night, time s }. now: draw all of it at once. */
	sky.update = ( s, now = false ) => {

		const key = JSON.stringify( [ s.hour, s.tilt, s.side, s.mie, s.cover, s.thick, s.heavy, s.base, s.cirrus, s.seed, s.drift, s.glow ] ), u = mesh.material.uniforms;
		if ( now || ! sky.env ) { set( s ); part( null ); done(); renderer.readRenderTargetPixels( sum, 0, 0, 1, 1, box ); read(); maps[ 0 ] !== maps[ 1 ] && ( u.tA.value = maps[ 1 ].texture ); u.tB.value = maps[ 1 ].texture; u.mixAB.value = 1; piece = - 1; last = key; }
		else {

			if ( piece < 0 && key !== last ) { set( s ); last = key; piece = 0; }
			if ( piece >= 0 ) { part( piece ++ ); u.mixAB.value = piece / PIECES; if ( piece === PIECES ) { done(); renderer.readRenderTargetPixelsAsync( sum, 0, 0, 1, 1, box ).then( read, () => {} ); u.tA.value = maps[ 0 ].texture; u.tB.value = maps[ 1 ].texture; u.mixAB.value = 0; piece = - 1; wait = 1; } }
			else if ( wait ) { u.mixAB.value = Math.min( 1, u.mixAB.value + 1 / PIECES ); if ( u.mixAB.value >= 1 ) wait = 0; }

		}
		const l = sky.light = lightAt( THREE, s ), k = 1 - shade( s ), top = Math.max( ...l.sunLight, 1e-4 );
		u.sunDir.value.copy( l.sun ); u.moonDir.value.copy( l.moon ); u.sunDisc.value.setRGB( ...l.sunLight.map( ( q ) => q / top * Math.min( 60, 14 * top ) ) ); u.moonDisc.value.setRGB( 1.05, 1.0, 0.9 ).multiplyScalar( 0.3 + 1.0 * l.night ); u.stars.value = THREE.MathUtils.smoothstep( - l.sun.y, 0.06, 0.24 ); u.turn.value = s.hour / 24 * Math.PI * 2; u.time.value = ( s.time || 0 ) % 1000;
		return Object.assign( l, { open: k, down: sky.down } ); // down: light from the sky with its clouds

	};
	sky.maps = () => maps; sky.dispose = () => { for ( const r of [ air, round, sum, noise, env, ...maps ] ) r?.dispose(); for ( const m of [ mNoise, mAir, mRound, mSum, mCloud, mesh.material ] ) m.dispose(); mesh.geometry.dispose(); quad.geometry.dispose(); pmrem.dispose(); };
	return sky;

}
