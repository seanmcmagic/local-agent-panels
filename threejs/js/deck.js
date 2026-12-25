// Ready-made game helpers for run_js scripts: game.sfx (instant sounds), game.burst and game.trail (particles).
// No imports: the panel and an exported game both hand in THREE, the scene and the game object, so the same file
// runs in both. Sounds are made by ZzFX (vendor/zzfx, MIT, Frank Force); the presets below are this panel's own.
//
//   makeDeck( THREE, scene, game, { zzfx } ) -> { sfx, burst, trail }

// ZzFX parameters: volume, randomness, frequency, attack, sustain, release, shape, shapeCurve, slide, deltaSlide,
// pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume, decay, tremolo.
export const SFX = {
	coin: [ 1, 0, 1320, 0, 0.03, 0.18, 0, 1.4, 0, 0, 560, 0.05 ],
	pickup: [ 1, 0, 720, 0.01, 0.04, 0.14, 1, 1.8, 0, 0, 300, 0.06 ],
	jump: [ 1, 0.05, 240, 0.01, 0.05, 0.14, 0, 1.6, 9 ],
	land: [ 0.8, 0.1, 110, 0, 0.02, 0.09, 4, 1.2, - 3 ],
	step: [ 0.4, 0.2, 140, 0, 0.01, 0.04, 4, 1, - 2, 0, 0, 0, 0, 1.2 ],
	hit: [ 1, 0.1, 190, 0, 0.02, 0.1, 4, 2, - 6, 0, 0, 0, 0, 1.4 ],
	hurt: [ 1, 0.05, 300, 0.01, 0.06, 0.2, 2, 1.6, - 8 ],
	explode: [ 1.2, 0.1, 70, 0.01, 0.12, 0.5, 4, 2.4, - 1, 0, 0, 0, 0, 2.2, 0, 0.4 ],
	laser: [ 0.8, 0.05, 880, 0, 0.03, 0.14, 2, 1.4, - 22 ],
	powerup: [ 1, 0, 330, 0.02, 0.16, 0.3, 1, 1.8, 4, 0, 220, 0.09, 0.09 ],
	click: [ 0.6, 0, 1100, 0, 0.005, 0.02, 1, 1.2 ],
	door: [ 0.8, 0.05, 150, 0.03, 0.14, 0.2, 3, 0.9, - 1.5 ],
	splash: [ 0.8, 0.2, 520, 0.01, 0.06, 0.3, 4, 1.4, - 4, 0, 0, 0, 0, 1.8 ],
	win: [ 1, 0, 523, 0.02, 0.22, 0.4, 1, 1.6, 0, 0, 262, 0.11, 0.11 ],
	lose: [ 1, 0, 300, 0.03, 0.22, 0.5, 2, 1.4, - 2.5, 0, - 110, 0.16 ],
};

// kind -> how a burst looks. speed m/s, life seconds, gravity m/s2 (negative rises), drag per second.
export const BURSTS = {
	sparks: { count: 28, color: 0xffc24a, size: 0.09, speed: 5, up: 1.2, life: 0.55, gravity: 9, drag: 1.2, glow: true },
	smoke: { count: 18, color: 0x9a9a9a, size: 0.5, speed: 0.8, up: 1.4, life: 1.6, gravity: - 0.8, drag: 1.5, grow: 2.2 },
	dust: { count: 14, color: 0xcbb994, size: 0.28, speed: 1.6, up: 0.4, life: 0.7, gravity: - 0.2, drag: 3, grow: 1.6, flat: true },
	pickup: { count: 20, color: 0x7dffb0, size: 0.12, speed: 2.2, up: 2.4, life: 0.6, gravity: - 1.5, drag: 2, glow: true },
	explosion: { count: 60, color: 0xff7a2a, size: 0.3, speed: 7, up: 1.5, life: 0.8, gravity: 3, drag: 2.4, glow: true, grow: 1.4 },
	confetti: { count: 60, color: null, size: 0.1, speed: 4.5, up: 4, life: 1.8, gravity: 5, drag: 1.6 },
	splash: { count: 26, color: 0xa9dcff, size: 0.11, speed: 3, up: 3.4, life: 0.7, gravity: 11, drag: 0.6 },
	magic: { count: 36, color: 0xb98cff, size: 0.12, speed: 1.4, up: 1.6, life: 1.1, gravity: - 1.2, drag: 1, glow: true },
};

export function makeDeck( THREE, scene, game, { zzfx = null, ZZFX = null, recorded = null } = {} ) {

	// ---- sounds
	let unlocked = false;
	const unlock = () => { unlocked = true; try { ZZFX?.audioContext?.resume?.(); } catch { /* no audio here */ } };
	if ( typeof window !== 'undefined' ) for ( const ev of [ 'pointerdown', 'keydown', 'touchstart' ] ) window.addEventListener( ev, unlock, { once: true, passive: true } );
	const sfx = {
		list: () => Object.keys( SFX ),
		volume: 1,
		last: null, // name of the last sound asked for (tests and the model can read it)
		/** game.sfx.play('coin') or game.sfx.play('jump', { volume: 0.5, pitch: 1.2 }). Unknown names throw with the list. */
		play( name, { volume = 1, pitch = 1, loop = false } = {} ) {

			if ( recorded && typeof name === 'string' && name.includes( ':' ) ) { sfx.last = name; return recorded( name, { loop, volume: volume * sfx.volume } ); } // an id from search_assets
			const p = Array.isArray( name ) ? name : SFX[ name ];
			if ( ! p ) throw new Error( `game.sfx.play: no sound called "${ name }". Sounds: ${ Object.keys( SFX ).join( ', ' ) }` );
			sfx.last = Array.isArray( name ) ? 'custom' : name;
			if ( ! zzfx ) return null;
			const q = p.slice(); q[ 0 ] = ( q[ 0 ] ?? 1 ) * volume * sfx.volume; q[ 2 ] = ( q[ 2 ] ?? 220 ) * pitch;
			try { if ( ZZFX?.audioContext?.state === 'suspended' && unlocked ) ZZFX.audioContext.resume(); return zzfx( ...q ); } catch { return null; }

		},
	};

	// ---- particles: one Points object per burst, stepped by its own animation frame while it lives
	const live = new Set();
	let raf = 0, lastT = 0;
	const now = () => ( typeof performance !== 'undefined' ? performance.now() : Date.now() ) / 1000;
	function tick() {

		const t = now(), dt = Math.min( 0.05, t - lastT ); lastT = t;
		for ( const b of [ ...live ] ) if ( b.step( dt ) === false ) { live.delete( b ); b.dispose(); }
		raf = live.size && typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame( tick ) : 0;

	}

	function run( b ) { live.add( b ); if ( ! raf && typeof requestAnimationFrame !== 'undefined' ) { lastT = now(); raf = requestAnimationFrame( tick ); } return b; }
	const vec = ( p ) => ( p?.isVector3 ? p.clone() : p?.isObject3D ? p.getWorldPosition( new THREE.Vector3() ) : Array.isArray( p ) ? new THREE.Vector3( + p[ 0 ] || 0, + p[ 1 ] || 0, + p[ 2 ] || 0 ) : new THREE.Vector3() );
	const PARTY = [ 0xff5a5a, 0xffc24a, 0x6fe37a, 0x5ab0ff, 0xc58cff, 0xffffff ];

	function points( count, o ) {

		const geo = new THREE.BufferGeometry(), pos = new Float32Array( count * 3 ), col = new Float32Array( count * 3 );
		geo.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
		geo.setAttribute( 'color', new THREE.BufferAttribute( col, 3 ) );
		const mat = new THREE.PointsMaterial( { size: o.size, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, sizeAttenuation: true, blending: o.glow ? THREE.AdditiveBlending : THREE.NormalBlending } );
		const obj = new THREE.Points( geo, mat );
		obj.frustumCulled = false; obj.userData.helper = true; obj.userData.effect = true; // not part of the build: checks and exports skip it
		return { obj, geo, mat, pos, col };

	}

	/** game.burst('sparks', [x, y, z] or an object, { color, count, size, scale }). Returns the Points object. */
	function burst( kind = 'sparks', at = [ 0, 0, 0 ], opt = {} ) {

		const base = BURSTS[ kind ];
		if ( ! base ) throw new Error( `game.burst: no burst called "${ kind }". Bursts: ${ Object.keys( BURSTS ).join( ', ' ) }` );
		const o = { ...base, ...opt }, k = o.scale || 1, n = Math.max( 1, Math.min( 400, Math.round( o.count ) ) );
		const p = points( n, { ...o, size: o.size * k } ), vel = new Float32Array( n * 3 ), c = new THREE.Color(), origin = vec( at );
		for ( let i = 0; i < n; i ++ ) {

			const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt( 1 - u * u ), s = o.speed * k * ( 0.4 + Math.random() * 0.6 );
			vel[ i * 3 ] = Math.cos( a ) * r * s; vel[ i * 3 + 1 ] = ( o.flat ? Math.abs( u ) * 0.3 : u ) * s + o.up * k * Math.random(); vel[ i * 3 + 2 ] = Math.sin( a ) * r * s;
			c.set( o.color ?? PARTY[ i % PARTY.length ] ); if ( o.color != null ) c.offsetHSL( 0, 0, ( Math.random() - 0.5 ) * 0.15 );
			p.col[ i * 3 ] = c.r; p.col[ i * 3 + 1 ] = c.g; p.col[ i * 3 + 2 ] = c.b;

		}

		p.obj.position.copy( origin ); p.obj.name = 'burst_' + kind;
		scene.add( p.obj );
		let t = 0;
		run( {
			step( dt ) {

				t += dt; if ( t >= o.life || ! p.obj.parent ) return false;
				const d = Math.max( 0, 1 - o.drag * dt );
				for ( let i = 0; i < n; i ++ ) {

					vel[ i * 3 ] *= d; vel[ i * 3 + 2 ] *= d; vel[ i * 3 + 1 ] = vel[ i * 3 + 1 ] * d - o.gravity * k * dt;
					p.pos[ i * 3 ] += vel[ i * 3 ] * dt; p.pos[ i * 3 + 1 ] += vel[ i * 3 + 1 ] * dt; p.pos[ i * 3 + 2 ] += vel[ i * 3 + 2 ] * dt;

				}

				p.geo.attributes.position.needsUpdate = true;
				const f = t / o.life;
				p.mat.opacity = 1 - f * f;
				if ( o.grow ) p.mat.size = o.size * k * ( 1 + ( o.grow - 1 ) * f );

			},
			dispose() { p.obj.removeFromParent(); p.geo.dispose(); p.mat.dispose(); },
		} );
		return p.obj;

	}

	/** game.trail(object, { color, life, size, rate }): a fading trail behind a moving object. Returns { stop() }. */
	function trail( target, { color = 0xffffff, life = 0.6, size = 0.12, rate = 40, glow = true } = {} ) {

		if ( ! target?.isObject3D ) throw new Error( 'game.trail needs an object: game.trail(byName("Ball"), { color: "#ffcc44" })' );
		const n = Math.max( 4, Math.min( 400, Math.ceil( life * rate ) ) ), p = points( n, { size, glow } ), born = new Float32Array( n ).fill( - 1e9 ), c = new THREE.Color( color ), w = new THREE.Vector3();
		for ( let i = 0; i < n; i ++ ) { p.col[ i * 3 ] = c.r; p.col[ i * 3 + 1 ] = c.g; p.col[ i * 3 + 2 ] = c.b; p.pos[ i * 3 + 1 ] = - 1e6; }
		p.obj.name = 'trail_' + ( target.name || 'object' );
		scene.add( p.obj );
		let head = 0, acc = 0, t = 0, stopped = false, stopAt = 0;
		run( {
			step( dt ) {

				t += dt;
				if ( ! p.obj.parent || ( stopped && t - stopAt > life ) ) return false;
				if ( ! stopped && target.parent ) {

					acc += dt * rate; target.getWorldPosition( w );
					while ( acc >= 1 ) { acc -= 1; p.pos[ head * 3 ] = w.x; p.pos[ head * 3 + 1 ] = w.y; p.pos[ head * 3 + 2 ] = w.z; born[ head ] = t; head = ( head + 1 ) % n; }

				} else if ( ! stopped ) { stopped = true; stopAt = t; }
				// points older than `life` are parked far below the scene (one material, so no per-point fade)
				for ( let i = 0; i < n; i ++ ) if ( t - born[ i ] > life ) p.pos[ i * 3 + 1 ] = - 1e6;
				p.geo.attributes.position.needsUpdate = true;

			},
			dispose() { p.obj.removeFromParent(); p.geo.dispose(); p.mat.dispose(); },
		} );
		return { object: p.obj, stop() { if ( ! stopped ) { stopped = true; stopAt = t; } } };

	}

	burst.list = () => Object.keys( BURSTS );
	return { sfx, burst, trail };

}
