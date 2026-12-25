// game.look( 'real', ... ): the realistic look. One clock and one weather decide everything else: sky, sun, moon, lamps, haze, brightness.
// Loaded only when used. js/real-sky.js = the sky, js/real-light.js = shade, bounced light and haze, js/real-weather.js = what the weather does.

// cover: how much of the sky is cloud; heavy, thick: how dark and tall the clouds; haze: how thick the air; fog: 0 = its colour comes from the clear sky, 1 = grey
export const WEATHER = {
	clear: { cover: 0.24, heavy: 0.2, thick: 1.8, cirrus: 0.4, mie: 1, haze: 0.0009, fog: 0, wind: 0.2 },
	cloudy: { cover: 0.52, heavy: 0.35, thick: 2.4, cirrus: 0.5, mie: 1.3, haze: 0.0014, fog: 0.1, wind: 0.35 },
	overcast: { cover: 0.94, heavy: 0.6, thick: 2.6, cirrus: 0, mie: 2, haze: 0.0032, fog: 0.8, wind: 0.4 },
	rain: { cover: 1, heavy: 0.85, thick: 3.2, cirrus: 0, mie: 2.5, haze: 0.0065, fog: 1, wind: 0.5, rain: 0.6 },
	storm: { cover: 1, heavy: 1, thick: 4.2, cirrus: 0, mie: 3, haze: 0.0095, fog: 1, wind: 1, rain: 1, bolts: 1 },
	fog: { cover: 0.7, heavy: 0.4, thick: 2, cirrus: 0, mie: 3, haze: 0.04, fog: 1, wind: 0.05 },
	snow: { cover: 0.97, heavy: 0.5, thick: 2.6, cirrus: 0, mie: 2, haze: 0.011, fog: 1, wind: 0.3, snow: 0.8 },
	sandstorm: { cover: 0.35, heavy: 0.4, thick: 2, cirrus: 0.2, mie: 6, haze: 0.05, fog: 1, wind: 1, sand: 1 },
};
// How much the graphics card has to do. high is the look as it always was. scale: size of the picture before it is stretched to the screen; px, area: the sun's shadow map and how many metres it covers;
// dirs, steps: contact shade; march: haze; rays: wet reflections; half: size of the shade picture; lamps, casters: how many lamps near the player give light, and how many of those throw shadows
export const LEVELS = {
	low: { scale: 0.75, px: 2048, area: 60, sky: 0.5, few: true, dirs: 6, steps: 4, march: 12, rays: 2, half: 0.5, samples: 2, lamps: 6, casters: 1 },
	medium: { scale: 1, px: 2048, area: 60, sky: 0.5, few: false, dirs: 6, steps: 5, march: 16, rays: 3, half: 0.7, samples: 4, lamps: 8, casters: 2 },
	high: { scale: 1, px: 4096, area: 60, sky: 1, few: false, dirs: 8, steps: 6, march: 24, rays: 5, half: 1, samples: 4, lamps: 12, casters: 4 },
	ultra: { scale: 1.25, px: 8192, area: 110, sky: 1, few: false, dirs: 12, steps: 8, march: 40, rays: 8, half: 1, samples: 4, lamps: 16, casters: 4 },
};
// What suits a kind of game. Only taste: never the hour or the weather, and whatever the script asks for itself wins. contrast, saturation, vignette, tint and curve are the colour grade; rays: sun shafts; tone: how warm or cool; soft: edge of the sun's shadows
export const GENRES = {
	shooter: { say: 'bright clear view, little haze, no grain', shade: 0.55, haze: 0.3, rays: 0.4, bloom: 0.05, grain: 0, exposure: 1.45, tone: [ 1, 1, 1 ], grade: [ 1.0, 1.1, 0, '#0a0c10', 0.22 ] },
	open_city: { say: 'cool shadows, glowing lamps and signs, haze', haze: 1.5, bloom: 0.36, grain: 0.02, exposure: 1.05, tone: [ 0.93, 0.98, 1.13 ], grade: [ 1.06, 1.5, 0.3, '#0a0420', 0.5 ] },
	adventure: { say: 'golden light, far shadows, sun shafts', haze: 1.7, rays: 2.2, bloom: 0.24, area: 110, exposure: 1.15, tone: [ 1.13, 1.0, 0.8 ], grade: [ 1.0, 1.42, 0.22, '#0c0802', 0.42 ] },
	horror: { say: 'dark, pale, cold, grainy, thick air', shade: 1.6, bounce: 0.6, haze: 2.6, bloom: 0.12, grain: 0.06, exposure: 0.62, tone: [ 0.9, 1.04, 0.98 ], grade: [ 1.06, 0.62, 0.55, '#02070a', 0.5 ] },
	racing: { say: 'far shadows, crisp, strong colours', shade: 0.9, haze: 0.5, bloom: 0.26, grain: 0, area: 120, exposure: 1.25, tone: [ 1.03, 1, 0.97 ], grade: [ 1.12, 1.62, 0.12, '#03050b', 0.55 ] },
	cozy: { say: 'soft shadows, bright, warm, gentle', shade: 0.7, bounce: 1.6, haze: 0.9, bloom: 0.34, grain: 0, exposure: 1.5, soft: 5, tone: [ 1.12, 1.01, 0.86 ], grade: [ 0.88, 1.32, 0.06, '#1c1008', 0.08 ] },
};
const pick = ( list, name, what ) => { const n = String( name ).trim().toLowerCase().replace( /[\s-]+/g, '_' ); if ( ! Object.hasOwn( list, n ) ) throw new Error( `game.look: no ${ what } called "${ name }". ${ what[ 0 ].toUpperCase() + what.slice( 1 ) }: ${ Object.entries( list ).map( ( [ k, v ] ) => v.say ? `${ k } (${ v.say })` : k ).join( ', ' ) }.` ); return n; };
const KEYS = [ 'cover', 'heavy', 'thick', 'cirrus', 'mie', 'haze', 'fog', 'wind', 'rain', 'snow', 'sand', 'bolts' ];
const lum = ( c ) => 0.2126 * c[ 0 ] + 0.7152 * c[ 1 ] + 0.0722 * c[ 2 ];

/** carry: the clock and the weather of the look before, when only the quality changes. */
export async function realLook( k, opt, carry = null ) {

	const { THREE, scene, camera, renderer, game, part, hero, runtime } = k, M = THREE.MathUtils, V3 = THREE.Vector3, C = THREE.Color;
	const [ G, Y, X ] = await Promise.all( [ 'real-light.js', 'real-sky.js', 'real-weather.js' ].map( part ) );
	if ( opt.weather && opt.weather !== 'auto' && ! WEATHER[ opt.weather ] ) throw new Error( `game.look: no weather called "${ opt.weather }". Weather: auto, ${ Object.keys( WEATHER ).join( ', ' ) }.` );
	if ( opt.climate && ! X.CLIMATES[ opt.climate ] ) throw new Error( `game.look: no climate called "${ opt.climate }". Climates: ${ Object.keys( X.CLIMATES ).join( ', ' ) }.` );
	const level = pick( LEVELS, opt.quality ?? ( /Android|iPhone|iPad/i.test( globalThis.navigator?.userAgent || '' ) ? 'low' : 'high' ), 'quality' ), genre = opt.genre ? pick( GENRES, opt.genre, 'genre' ) : null, Q = LEVELS[ level ], L = GENRES[ genre ] || {};
	opt = { ...L, ...Object.fromEntries( Object.entries( opt ).filter( ( [ , v ] ) => v !== undefined ) ) };
	k.drop(); k.hold(); scene.updateMatrixWorld( true );
	const off = []; scene.traverse( ( o ) => { if ( ( o.isDirectionalLight || o.isHemisphereLight || o.isAmbientLight ) && o.visible ) { o.visible = false; o.userData.lookOff = true; off.push( o.name || o.type ); } } );
	k.keep(); scene.fog = null; scene.background = null;

	const area = opt.shadow_area || ( Q.px > 2048 ? Math.max( Q.area, L.area || 0 ) : Q.area ), px = Math.min( renderer.capabilities.maxTextureSize, Q.px * ( Q.px === 4096 && area > 90 ? 2 : 1 ) ), sun = runtime( new THREE.DirectionalLight( 0xffffff, 1 ), 'look_sun' ), dir = new V3( 0, 1, 0 );
	sun.castShadow = true; sun.shadow.mapSize.set( px, px ); sun.shadow.bias = - 0.00005; sun.shadow.normalBias = 0.03; sun.shadow.radius = L.soft || 2; Object.assign( sun.shadow.camera, { left: - area / 2, right: area / 2, top: area / 2, bottom: - area / 2, near: 1, far: 260 } );
	runtime( sun.target, sun.target.name ); scene.add( sun, sun.target );
	// sunlight that comes back from the house fronts across the street: soft, without a shadow or a shine, from the side opposite the sun
	const back = runtime( new THREE.HemisphereLight( 0xffffff, 0x000000, 0 ), 'look_bounce' ); scene.add( back );
	const sky = Y.makeSky( THREE, renderer, { quality: Q.sky } ); scene.add( sky.mesh ); sky.mesh.userData.free = () => { sky.dispose(); wx.dispose(); room.dispose(); };
	const h = hero(), eye = new V3(), lift = h ? 1.5 - M.clamp( h.getWorldPosition( eye ).y - new THREE.Box3().setFromObject( h ).min.y, 0, 3 ) : 0; // some players have their origin in their middle, some at their feet
	const look = () => { if ( ! h ) return camera.getWorldPosition( eye ); h.getWorldPosition( eye ); eye.y += lift; return eye; };
	const light = () => G.lightLamps( THREE, scene, opt.lamps, { color: opt.lamp_color, power: opt.lamp_power, count: Q.lamps, casters: Q.casters, at: look() } ); let lamps = opt.lamps ? light() : null, asked = 0;
	// lamps placed or moved after the look was chosen get their light too; not while playing, new lights would stop the game for a moment
	const lampsAgain = ( dt ) => { if ( ! lamps || game.playing || ( asked += dt ) < 0.7 ) return false; asked = 0; if ( G.lampKey( G.findLamps( scene, opt.lamps ) ) === lamps.key ) return false; lamps.remove(); lamps = light(); return true; };
	const follow = k.following( sun, dir, area, px );

	// ---- the clock and the weather
	const now = Object.fromEntries( KEYS.map( ( q ) => [ q, 0 ] ) ), S = { hour: ( ( opt.hour ?? 10 ) % 24 + 24 ) % 24, day: 0, minutes: opt.day_minutes ?? 48, weather: 'clear', auto: ! opt.weather || opt.weather === 'auto', climate: opt.climate || 'temperate', seed: opt.seed ?? 1, wet: 0, white: 0, dusty: 0, fade: 1, from: null, drift: [ 0, 0 ], seconds: 0, exposure: 0 }; if ( carry ) Object.assign( S, Object.fromEntries( [ 'hour', 'day', 'weather', 'auto', 'seconds', 'exposure' ].map( ( q ) => [ q, carry.S[ q ] ] ) ), { drift: carry.S.drift.slice() } );
	const due = () => X.weatherAt( S.day * 24 + S.hour, S.climate, S.seed ); if ( ! carry ) S.weather = S.auto ? due() : opt.weather;
	const want = () => WEATHER[ S.weather ]; for ( const q of KEYS ) now[ q ] = want()[ q ] || 0;
	// at once: the ground looks as it does after an hour of this weather
	const settle = () => { S.wet = Math.min( 1, now.rain * 1.4 ); S.white = now.snow ? 0.85 : 0; S.dusty = now.sand ? 0.6 : 0; }; settle();
	if ( carry ) { Object.assign( now, carry.now ); for ( const q of [ 'wet', 'white', 'dusty', 'fade', 'fadeTime' ] ) S[ q ] = carry.S[ q ]; S.from = carry.S.from && { ...carry.S.from }; }
	const wx = X.makeWeather( THREE, { scene, renderer, game, low: Q.few } );
	const haze = { thick: 0, low: 0.02, far: 900, shaft: 0, lamps: 0, sky: sky.air, clear: 1, veil: 0.2, white: new V3( 1, 1, 1 ), color: new C( 0 ) }, amount = opt.haze ?? 1;
	// inside a room the light is measured there; the rest of the world is then dimmed or brightened by the difference
	const room = G.makeRoomLight( THREE, { renderer, scene, hide: () => [ h, ...scene.children.filter( ( o ) => o.name === 'look_fly' ) ].filter( Boolean ), plain: ( on ) => { const w = wx.uniforms.wxRoom.value; if ( on ) { plain = [ scene.environment, scene.environmentIntensity, w.x, w.y ]; if ( ready ) { scene.environment = room.env.texture; scene.environmentIntensity = w.x = 1; w.y = Math.min( 60, outside / room.mean ); } else { scene.environment = sky.env; w.x = 0; w.y = 1; } } else [ scene.environment, scene.environmentIntensity, w.x, w.y ] = plain; } } ); let plain = null, night = 1, outside = 1, help = 1, inside = false, ready = false, wait = 0, seen = null, share = 0.15;

	const adapted = new V3( 1, 1, 1 ), tone = new V3( ...( opt.tone || [ 1, 1, 1 ] ) );
	const apply = ( all, dt = 0 ) => {

		const l = sky.update( { hour: S.hour, tilt: opt.sun_tilt ?? 0.5, side: ( opt.sun_side ?? 90 ) - 90, mie: now.mie, cover: now.cover, thick: now.thick, heavy: now.heavy, cirrus: now.cirrus, seed: opt.seed ?? 0, drift: S.drift, glow: opt.town_glow ?? ( scene.children.some( ( o ) => o.userData.place ) ? '#6b5344' : undefined ), time: S.seconds }, all );
		const dust = Math.exp( - 3.2 * now.sand ), day = lum( l.sunLight ) >= lum( l.moonLight ) && l.sun.y > - 0.02, beam = day ? l.sunLight : l.moonLight, top = Math.max( ...beam, 1e-5 );
		dir.copy( day ? l.sun : l.moon ); dir.y = Math.max( dir.y, 0.05 ); dir.normalize(); sun.color.setRGB( beam[ 0 ] / top, beam[ 1 ] / top, beam[ 2 ] / top ); sun.intensity = top * l.open * dust; follow();
		const straight = lum( l.sunLight ) * Math.max( l.sun.y, 0 ) + lum( l.moonLight ) * Math.max( l.moon.y, 0 ), down = l.down.map( ( v ) => v ), sand = [ 0.62, 0.36, 0.17 ];
		// grey fog and sand are lit by everything that comes down on them
		const soft = down.map( ( v, i ) => v / Math.PI * ( 1 - now.sand ) + sand[ i ] * now.sand * ( straight * 0.75 + lum( down ) ) / Math.PI * 1.1 ); haze.color.setRGB( ...soft.map( ( v ) => v * now.fog * 0.92 ) );
		haze.clear = 1 - now.fog; haze.thick = now.haze * amount * ( game.sea ? 0.4 : 1 ); haze.low = M.lerp( 0.02, 0.006, now.fog ); haze.shaft = ( 0.1 + 0.25 * M.smoothstep( 0.35 - dir.y, 0, 0.35 ) ) * ( 1 - now.fog * 0.5 ) * ( opt.rays ?? 1 ); haze.lamps = 0.00006 + 0.04 * now.haze; haze.veil = M.lerp( 0.15, 1, M.smoothstep( now.haze * amount, 0.004, 0.02 ) );
		const dim = M.lerp( 1, 0.55, now.sand ), out = lum( down ) / Math.PI * dim + 1e-5, ours = inside && ready; outside = out;
		if ( ours ) { help = M.clamp( 0.4 * out / room.mean, 1, 14 ); share = M.clamp( room.mean * help / out, 0.01, 1 ); } // a screen shows less contrast than an eye: rooms by day get more light than they have
		scene.environment = ours ? room.env.texture : sky.env; const town = scene.children.some( ( o ) => o.userData.place ) ? M.smoothstep( - l.sun.y, 0, 0.2 ) : 0; scene.environmentIntensity = ours ? help : dim * ( 1 + town * ( 1.5 + 3 * now.cover ) ); /* over a town clouds are never black: they throw its light back down */ wx.uniforms.wxRoom.value.x = ours ? 1 : share; wx.uniforms.wxRoom.value.y = ours ? Math.min( 30, 1 / share ) : 1;
		const dark = M.smoothstep( - l.sun.y, - 0.1, 0.02 ), murk = Math.max( now.sand * 0.8, 0.8 * M.smoothstep( now.heavy, 0.8, 1 ) * M.smoothstep( 0.5 - l.sun.y, 0, 0.4 ) ); S.lamps = Math.max( dark, murk ); lamps?.set( S.lamps ); lamps?.near( eye, all ? 1 : dt ); for ( const g of scene.children ) if ( g.userData.place ) for ( const m of g.children ) if ( m.material?.userData?.night ) m.material.emissiveIntensity = m.material.userData.night * S.lamps; // a real place: windows light up with the street lamps
		// the eye adapts, but only part of the way: night stays darker than noon
		const E = Math.max( 0.13, lum( down ) + lum( beam ) * Math.max( dir.y, 0.35 ) * l.open * dust + now.sand * straight * 0.12 ), aim = ( opt.exposure ?? 1 ) * ( ours ? M.clamp( 0.5 / ( room.level * help ), 0.6, 14 ) : M.lerp( 1.02, 1.5, now.fog * M.smoothstep( l.sun.y, 0, 0.25 ) ) * Math.PI / Math.pow( E, 0.64 ) / Math.pow( 3.6, 0.36 ) * M.lerp( 1, 0.6, M.smoothstep( - l.sun.y, 0.05, 0.3 ) ) );
		haze.flash = wx.state.flash; sky.mesh.material.uniforms.flash.value = wx.state.flash; if ( wx.state.flash > 0 ) { scene.environmentIntensity *= 1 + wx.state.flash * 7; sky.mesh.material.uniforms.flashDir.value.copy( wx.state.at ).sub( camera.position ).setY( 260 ).normalize(); }
		// lit rooms after dark: the eye takes lamplight for nearly white, and what is behind the window is dark. Only lamplight: a red, pink or blue club keeps its colour
		const step = all || ! S.exposure ? 1 : 1 - Math.exp( - dt / 1.2 ), [ tr, tg, tb ] = room.tone, bulb = M.smoothstep( tg / Math.max( tr, 1e-3 ), 0.12, 0.28 ) * M.smoothstep( tr - tg, 0, 0.1 ) * M.smoothstep( tg - tb, 0, 0.1 ), t = ours ? room.tone.map( ( v ) => Math.min( 1.7, Math.pow( Math.max( v, 0.05 ), - 0.4 * dark * bulb ) ) ) : [ 1, 1, 1 ], even = ours ? lum( room.tone ) / Math.max( 1e-3, lum( t.map( ( v, i ) => v * room.tone[ i ] ) ) ) : 1;
		adapted.lerp( new V3( ...t.map( ( v ) => v * even ) ), step ); haze.white.copy( adapted ).multiply( tone ); night = M.lerp( night, ours ? M.lerp( 1, Math.min( 1, 1.6 / aim ), dark ) : 1, step ); sky.mesh.material.uniforms.dim.value = night; wx.uniforms.wxRoom.value.y *= night;
		S.down = down; S.beam = beam.map( ( v ) => v * l.open * dust );
		{ const flat = Math.hypot( dir.x, dir.z ), k = ! ours && scene.children.some( ( o ) => o.userData.place ) && eye.y > - 5 ? ( opt.street_bounce ?? 1 ) * ( 0.2 * flat + 0.1 * dir.y ) : 0; back.color.setRGB( S.beam[ 0 ], S.beam[ 1 ] * 0.93, S.beam[ 2 ] * 0.84 ); back.groundColor.copy( back.color ).multiplyScalar( 0.3 ); back.intensity = k; back.position.set( - dir.x / ( flat || 1 ), 0.45, - dir.z / ( flat || 1 ) ); }
		S.exposure = all || ! S.exposure ? aim : S.exposure + ( aim - S.exposure ) * ( 1 - Math.exp( - dt / 1.2 ) ); renderer.toneMappingExposure = S.exposure; S.light = l;

	};
	const air = ( dt, all ) => { look(); wx.tick( { dt, all, seconds: S.seconds, eye, rain: now.rain, snow: now.snow, sand: now.sand, bolts: now.bolts, wind: now.wind, wet: S.wet, white: S.white, dusty: S.dusty, down: S.down, beam: S.beam, haze: haze.color, lights: lamps?.lights, roof: inside, playing: !! game.running } ); };
	// under a roof: measure the light again when the player, the hour, the lamps or the weather have moved on
	const rooms = ( dt, all ) => {

		const was = inside; inside = opt.indoors ?? wx.roof( eye ); if ( ! inside ) { ready = false; room.side = 0; seen = null; return; }
		if ( all ) { ready = false; for ( let i = 0; i < 3; i ++ ) { room.now( eye ); ready = true; apply( true ); } seen = [ S.hour, S.lamps, now.cover, 0 ]; return; }
		wait -= dt; const old = ! seen || ! was || room.at.distanceTo( eye ) > 2 || Math.abs( seen[ 0 ] - S.hour ) > 0.12 || Math.abs( seen[ 1 ] - S.lamps ) > 0.08 || Math.abs( seen[ 2 ] - now.cover ) > 0.1 || seen[ 3 ] > 0;
		if ( room.side || old && wait <= 0 ) if ( room.step( eye ) ) { ready = true; const again = seen && seen[ 3 ] > 0 ? seen[ 3 ] - 1 : 2; seen = [ S.hour, S.lamps, now.cover, again ]; wait = again ? 0 : 1; }

	};
	renderer.toneMapping = THREE.AgXToneMapping; look(); apply( true ); air( 0, true ); rooms( 0, true );

	let start = carry?.start || null; // Stop puts the clock and the weather back to where Play found them
	const tick = ( dt ) => {

		if ( game.playing && ! start ) start = { hour: S.hour, day: S.day, weather: S.weather, auto: S.auto, wet: S.wet, white: S.white, dusty: S.dusty, seconds: S.seconds, drift: S.drift.slice() };
		else if ( ! game.playing && start ) { turn( start.weather, 0 ); Object.assign( S, start ); start = null; }

		if ( lampsAgain( dt || 0 ) ) S.dirty = 'all';
		dt = Math.min( dt || 0, 0.1 ); const run = game.running; if ( run ) S.seconds += dt;
		if ( run && S.minutes > 0 ) { S.hour += dt / ( S.minutes * 60 ) * 24; if ( S.hour >= 24 ) { S.hour -= 24; S.day ++; } }
		if ( run ) { S.drift[ 0 ] += dt * 0.012 * ( 0.5 + now.wind ); S.drift[ 1 ] += dt * 0.005 * ( 0.5 + now.wind ); }
		if ( run && S.auto ) { const d = due(); if ( d !== S.weather ) turn( d, 40 ); }
		if ( run ) { // the ground takes its time: wet in minutes, dry again in a few more, snow stays for hours of the clock (a slow or stopped clock counts as a 48 minute day, or rain would leave the street dry)
			const hr = dt / Math.min( 120, S.minutes > 0 ? S.minutes * 2.5 : 120 ), sunny = S.beam ? Math.min( 1, lum( S.beam ) / 2.5 ) : 0, to = ( v, rate ) => M.clamp( v + rate * hr, 0, 1 );
			S.wet = to( S.wet, now.rain > 0.02 ? now.rain * 3.5 : now.snow > 0.02 ? 0.1 : S.white > 0.05 && sunny > 0.2 ? 0.3 : - ( 0.3 + 0.5 * sunny + 0.2 * now.wind ) );
			S.white = to( S.white, now.snow > 0.02 ? now.snow * 0.55 : now.rain > 0.02 ? - 0.6 : - ( 0.03 + 0.1 * sunny ) ); S.dusty = to( S.dusty, now.sand > 0.02 ? now.sand * 1.2 : now.rain > 0.02 ? - 3 : - 0.12 ); }
		if ( S.fade < 1 ) { S.fade = Math.min( 1, S.fade + dt / S.fadeTime ); const t = S.fade * S.fade * ( 3 - 2 * S.fade ); for ( const q of KEYS ) now[ q ] = M.lerp( S.from[ q ], want()[ q ] || 0, t ); }
		const all = S.dirty === 'all'; S.dirty = null; apply( all, dt ); air( run ? dt : 0, all ); rooms( dt, all );

	};
	function turn( name, seconds ) { S.weather = name; if ( seconds > 0 && game.playing ) { S.from = { ...now }; S.fade = 0; S.fadeTime = seconds; } else { for ( const q of KEYS ) now[ q ] = want()[ q ] || 0; S.fade = 1; S.dirty = 'all'; settle(); } }
	/** game.hour(): the time now; game.hour( 21.5 ): make it half past nine in the evening. */
	const hour = ( v ) => { if ( v === undefined ) return S.hour; if ( ! Number.isFinite( + v ) ) throw new Error( 'game.hour( 21.5 ) wants a number from 0 to 24.' ); S.hour = ( + v % 24 + 24 ) % 24; if ( S.auto ) turn( due(), 0 ); S.dirty = 'all'; return S.hour; };
	/** game.weather(): its name now; game.weather( 'rain', 20 ): change to rain within 20 seconds and stay; game.weather( 'auto' ): let it change by itself again. */
	const weather = ( name, seconds = 20 ) => {

		if ( name === undefined ) return S.weather; if ( name !== 'auto' && ! WEATHER[ name ] ) throw new Error( `game.weather: no weather called "${ name }". Weather: auto, ${ Object.keys( WEATHER ).join( ', ' ) }.` );
		S.auto = false; if ( name === 'auto' ) { S.auto = true; name = due(); }
		turn( name, seconds ); return name;

	};

	const grade = opt.grade || [ 1.0, 1.28, 0.24, '#03050b', 0.42 ];
	await k.compose( 'real', { bloom: opt.bloom ?? 0.16, grade, glow: 1.1, grain: opt.grain, scale: Q.scale, samples: Q.samples }, sun, () => {}, ( { Pass, FullScreenQuad } ) => G.makeRealPass( THREE, Pass, FullScreenQuad, { scene, camera, sun, small: 0.35, wide: 2.2, shade: 1.7 * ( opt.shade ?? 1 ), bounce: opt.bounce ?? 1, detail: Q, half: Q.half, haze, wx: wx.uniforms, chunk: X.WX_GLSL + X.WX_PLACES } ), tick );
	return { S, now, level, genre, carry: () => ( { S, now, start } ), room, inside: () => inside && ready, hour, weather, tick, apply, wx, sky, said: `look "real" is on: a computed sky at ${ clock( S.hour ) } with ${ S.weather } weather${ S.auto ? ` (changes by itself, ${ S.climate } climate)` : '' }, moving sun and moon, shadows, contact shade, bounced light and haze. Quality ${ level }${ genre ? `, genre ${ genre }: ${ L.say }` : '' }.${ S.minutes ? ` A day takes ${ S.minutes } minutes while the game is played.` : '' }${ lamps ? lamps.count ? ` ${ lamps.count } lamps switch on at dusk.` : ` No object or model name starts with ${ JSON.stringify( opt.lamps ) } yet; lamps you add later light up too.` : '' }${ off.length ? ` Turned off your own lights: ${ off.slice( 0, 4 ).join( ', ' ) }. Lamps and point lights stay.` : '' }` };

}
const clock = ( h ) => `${ String( Math.floor( h ) ).padStart( 2, '0' ) }:${ String( Math.floor( h % 1 * 60 ) ).padStart( 2, '0' ) }`;
