// The parts that make a small game look and feel finished, in one call each. No imports: the panel and an exported game
// both hand in what is needed, so the same file runs in both (like js/deck.js).
//
//   makeStarter( THREE, { scene, camera, renderer, game } ) -> { look, shell, hud, win, lose, running, level }
//
//   await game.look( 'dusk' )        sun, sky, fog, exposure, glow and colour grade that belong together
//   game.shell( { title, start } )   title screen, difficulty, pause, HUD, win and lose, for keyboard, mouse and gamepad

// sun: [colour, intensity, height in degrees, compass in degrees]; fill: [sky colour, ground colour, intensity];
// sky: [top, horizon]; fog: [near, far]; bloom: strength (only things brighter than white paper in the sun glow);
// grade: [contrast, saturation, vignette, tint of the shadows]. Numbers are this panel's own.
export const LOOKS = {
	noon: { say: 'clear midday', sun: [ '#fff4e0', 2.7, 58, 35 ], fill: [ '#bcdcff', '#7d8a5a', 0.45 ], sky: [ '#3f86d6', '#cfe6f7' ], fog: [ 70, 320 ], exposure: 0.85, bloom: 0.15, grade: [ 1.06, 1.1, 0.18, '#0a1420' ] },
	golden: { say: 'low warm sun, long shadows', sun: [ '#ffb468', 3.6, 16, 60 ], fill: [ '#9fb4e0', '#8a6440', 0.45 ], sky: [ '#5a86c4', '#ffcf94' ], fog: [ 50, 240 ], exposure: 1.05, bloom: 0.35, grade: [ 1.1, 1.14, 0.28, '#1a1026' ] },
	dusk: { say: 'after sunset, lamps matter', sun: [ '#ff8f6a', 1.5, 6, 75 ], fill: [ '#6a78c8', '#3c3048', 0.6 ], sky: [ '#1f2a5c', '#e88a6a' ], fog: [ 35, 180 ], exposure: 1.15, bloom: 0.5, grade: [ 1.1, 1.12, 0.34, '#120c2a' ] },
	night: { say: 'moonlight and stars', sun: [ '#c4d2ff', 0.8, 42, 140 ], fill: [ '#8c9ad0', '#5a5a70', 0.8 ], sky: [ '#050a1c', '#1c2b52' ], fog: [ 30, 170 ], exposure: 1.25, bloom: 0.6, grade: [ 1.12, 1.05, 0.4, '#060a1e' ], stars: 1 },
	snow: { say: 'cold bright winter', sun: [ '#ffe9cf', 2.6, 20, 50 ], fill: [ '#b9d2f5', '#a9bbd6', 0.6 ], sky: [ '#6f9fd0', '#e6edf5' ], fog: [ 35, 200 ], exposure: 0.95, bloom: 0.3, grade: [ 1.12, 1.06, 0.26, '#0c1a34' ] },
	storm: { say: 'grey, heavy, dramatic', sun: [ '#c4d0de', 1.3, 38, 20 ], fill: [ '#7f8c9c', '#3f4238', 0.75 ], sky: [ '#3a444f', '#8d99a2' ], fog: [ 20, 130 ], exposure: 1.0, bloom: 0.2, grade: [ 1.16, 0.85, 0.38, '#0a1216' ] },
	forest: { say: 'green light under trees', sun: [ '#ffe6a8', 2.5, 40, 30 ], fill: [ '#9cc79a', '#3e4a28', 0.45 ], sky: [ '#7fb0c0', '#d5e4b8' ], fog: [ 18, 110 ], exposure: 0.9, bloom: 0.35, grade: [ 1.1, 1.12, 0.32, '#0a1a10' ] },
	neon: { say: 'dark city, glowing signs', sun: [ '#c0a8ff', 0.55, 50, 200 ], fill: [ '#b0a0e0', '#6a5680', 0.8 ], sky: [ '#07061a', '#3a1650' ], fog: [ 22, 130 ], exposure: 1.2, bloom: 0.9, grade: [ 1.15, 1.25, 0.42, '#0a0420' ] },
	real: { say: 'realistic: computed sky, day and night, weather', real: true },
};

const SKY_V = 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }';
const SKY_F = `varying vec3 vDir; uniform vec3 top, horizon, sunColor, sunDir; uniform float stars, sunSize;
float h( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
void main() { vec3 d = normalize( vDir ); float y = max( d.y, 0.0 ); vec3 c = mix( horizon, top, pow( y, 0.55 ) );
	float s = max( dot( d, sunDir ), 0.0 ); c += sunColor * ( pow( s, 8.0 ) * 0.14 + pow( s, 90.0 ) * 0.3 + smoothstep( sunSize, sunSize + 0.0006, s ) * 2.0 );
	vec3 g = floor( d * 190.0 ); c += stars * step( 0.9985, h( g ) ) * smoothstep( 0.02, 0.3, d.y ) * ( 0.4 + h( g + 7.0 ) );
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;
// After OutputPass (display colours): contrast, saturation, a tint in the shadows, vignette, a little grain against banding.
const GRADE = { name: 'GameGrade', uniforms: { tDiffuse: { value: null }, contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 }, tint: { value: null }, time: { value: 0 }, curve: { value: 0 }, grain: { value: 0.014 } },
	vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
	fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float contrast, saturation, vignette, time, curve, grain; uniform vec3 tint;
void main() { vec3 c = texture2D( tDiffuse, vUv ).rgb; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, saturation ); c = ( c - 0.45 ) * contrast + 0.45; c = mix( c, c * c * ( 3.0 - 2.0 * c ), curve ); c += tint * ( 1.0 - smoothstep( 0.0, 0.5, l ) );
	vec2 q = vUv - 0.5; c *= 1.0 - vignette * smoothstep( 0.12, 0.62, dot( q, q ) * 1.7 );
	c += ( fract( sin( dot( vUv + fract( time ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * grain; gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 ); }` };

const CSS = `
#gshell,#ghud{position:absolute;inset:0;z-index:20;color:#fff;font-family:var(--gf);-webkit-user-select:none;user-select:none}
#ghud{pointer-events:none;z-index:15;font-weight:700;font-size:clamp(20px,2.6vmin,30px);text-shadow:0 2px 10px #000a}
#ghud>div{position:absolute;top:4%;display:flex;gap:.6em}#ghud .l{left:4%}#ghud .r{right:4%}
#ghud span{background:#0b1020a8;border-radius:.5em;padding:.3em .7em;border-left:.18em solid var(--ga)}#ghud small{opacity:.75;font-weight:500;font-size:.72em;margin-right:.5em}
#gplace{position:absolute;right:4%;bottom:5%;z-index:14;pointer-events:none;text-align:right;color:#fff;font:600 clamp(16px,2.2vmin,26px)/1.25 system-ui,"Segoe UI",Roboto,sans-serif;text-shadow:0 1px 3px #000,0 2px 12px #000c;-webkit-user-select:none;user-select:none}#gplace small{display:block;font-weight:500;font-size:.7em;opacity:.85}
#gshell{pointer-events:auto;display:flex;flex-direction:column;justify-content:center;gap:1.1em;padding:0 7%;font-size:clamp(17px,2.5vmin,28px);background:linear-gradient(90deg,#070b18e0 0%,#070b1890 38%,#070b1800 75%);animation:gin .35s ease-out}
#gshell.script{--gw:400;font-synthesis:none}#gshell.script h1{line-height:1.25;letter-spacing:0;font-size:clamp(40px,12vmin,124px)}#gshell.script button{padding:.3em 1.3em .45em}
#gshell .hint{position:absolute;left:7%;bottom:5%;font-size:max(14px,.7em);opacity:.8}
#gshell{box-sizing:border-box;overflow:auto;padding:max(12px,env(safe-area-inset-top)) max(7%,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(7%,env(safe-area-inset-left))}
@media(max-height:480px){#gshell{gap:.6em;font-size:16px;padding-bottom:40px}#gshell .hint{bottom:10px;left:auto;right:7%}#gshell.script h1{font-size:clamp(34px,12vmin,52px)}}
#gshell.end,#gshell.pause{align-items:center;text-align:center;background:#070b18b8}
@keyframes gin{from{opacity:0;transform:translateY(10px)}}
#gshell h1{margin:0;font-size:clamp(44px,11vmin,120px);line-height:.95;font-family:var(--gh,var(--gf));font-weight:var(--gw,800);letter-spacing:-.01em;text-shadow:0 4px 30px #000a}#gshell.end h1,#gshell.pause h1{font-size:clamp(38px,8vmin,84px)}
#gshell p{margin:0;max-width:26em;line-height:1.4;opacity:.92;text-shadow:0 1px 8px #000}#gshell .how{opacity:.75;font-size:.85em}
#gshell nav{display:flex;flex-wrap:wrap;gap:.6em}#gshell.end nav,#gshell.pause nav{justify-content:center}#gshell nav.col{flex-direction:column;align-items:flex-start}
#gshell button{font:var(--gw,700) 1.05em var(--gh,var(--gf));color:#fff;background:#ffffff1f;border:2px solid #ffffff30;border-radius:.6em;padding:.55em 1.3em;min-height:48px;cursor:pointer}
#gshell button.main{background:var(--ga);border-color:var(--ga);color:var(--gi)}#gshell button:hover,#gshell button.pad-sel,#gshell button:focus-visible{outline:3px solid #fff;outline-offset:3px}`;
const FONTS = { rounded: '"Trebuchet MS","Nunito",system-ui,sans-serif', serif: 'Georgia,"Noto Serif",serif', clean: 'system-ui,"Segoe UI",Roboto,sans-serif', bold: 'Impact,"Roboto Condensed","Arial Narrow",sans-serif', pacifico: '"Pacifico","Segoe Script",cursive' };
const SCRIPT = new Set( [ 'pacifico' ] ); // handwriting: for the title and the buttons; longer text stays in the clean font

/** ways: [ [ name, x, z, x, z, ... ] ] -> "Broadway & W 7th St" at a crossing, "Broadway" along the street, "" away from every street. */
export function whereIs( ways, x, z ) {

	const near = new Map();
	for ( const [ n, ...p ] of ways ) for ( let i = 0; i + 3 < p.length; i += 2 ) { const dx = p[ i + 2 ] - p[ i ], dz = p[ i + 3 ] - p[ i + 1 ], t = Math.max( 0, Math.min( 1, ( ( x - p[ i ] ) * dx + ( z - p[ i + 1 ] ) * dz ) / ( dx * dx + dz * dz || 1 ) ) ), d = Math.hypot( x - p[ i ] - dx * t, z - p[ i + 1 ] - dz * t ); if ( d < ( near.get( n ) ?? 30 ) ) near.set( n, d ); }
	const l = [ ...near ].sort( ( a, b ) => a[ 1 ] - b[ 1 ] ); return ! l.length ? '' : l[ 1 ]?.[ 1 ] < 22 ? l.slice( 0, 2 ).map( ( e ) => e[ 0 ] ).sort().join( ' & ' ) : l[ 0 ][ 0 ]; // always in the same order

}

export function makeStarter( THREE, { scene, camera, renderer, game, onFrame = null, part } ) { // part( 'real-look.js' ): another file of the panel, loaded only when needed

	// ---- look: one mood for the whole picture
	let rig = null, before = null;
	const hero = () => scene.getObjectByName( 'player' ) || scene.getObjectByName( 'hero' );
	const runtime = ( o, name ) => { o.name = name; o.userData.runtime = o.userData.helper = true; return o; }; // made again by the script, never saved
	const drop = () => { for ( const o of scene.children.filter( ( x ) => x.name === 'look_lamp' ) ) { scene.remove( o ); o.shadow?.dispose?.(); o.geometry?.dispose(); o.material?.dispose(); }
		for ( const n of [ 'look_sun', 'look_fill', 'look_sky', 'look_bounce' ] ) { const o = scene.getObjectByName( n ); if ( ! o ) continue; o.parent.remove( o ); o.target?.parent?.remove( o.target ); o.shadow?.dispose?.(); o.geometry?.dispose(); o.material?.dispose(); o.userData.env?.dispose(); o.userData.free?.(); }
		if ( game.hour ) { delete game.hour; delete game.weather; delete game.quality; } // a clock without a sky would answer and do nothing
		if ( before ) { scene.environment = before.env; scene.environmentIntensity = before.power; renderer.toneMapping = before.tone; renderer.toneMappingExposure = before.exposure; scene.background = before.back; before = null; }
		scene.traverse( ( o ) => { if ( o.userData.lookOff ) { o.visible = true; delete o.userData.lookOff; } } ); };

	/** await game.look( 'dusk', { exposure, bloom, fog: [near, far], sun_height, shadow_area } ). Returns a sentence about what it did.
	 *  await game.look( 'real', { hour: 18, day_minutes: 48, weather: 'clear', lamps: 'streetlight' } ): see js/real-look.js; then game.hour( 21 ), game.weather( 'rain' ). */
	let asked = null, setting = null; // the last look that worked, and the call under way
	function look( name, opt ) { const job = setLook( name, opt ); setting = job; job.catch( () => {} ); return job; }
	look.settled = () => setting; // run_js waits for this: a call without await failed unseen and was saved over the good one
	async function setLook( name = 'noon', opt = {} ) {

		if ( name && typeof name === 'object' ) { const w = name.look || name.name || asked?.[ 0 ] || 'real'; throw new Error( `game.look: the first word is the name of the look, and every call sets the whole look again. Send all of it: await game.look( '${ w }', ${ JSON.stringify( { ...( asked?.[ 0 ] === w ? asked[ 1 ] : {} ), ...name } ) } );` ); }
		const said = await makeLook( name, opt ); asked = [ name, { ...opt } ]; return said;

	}
	async function makeLook( name, opt ) {

		const base = LOOKS[ name ];
		if ( ! base ) throw new Error( `game.look: no look called "${ name }". Looks: ${ Object.entries( LOOKS ).map( ( [ k, v ] ) => `${ k } (${ v.say })` ).join( ', ' ) }` );
		if ( base.real ) return realLook( opt );
		const L = { ...base, ...opt }, rad = Math.PI / 180, el = ( opt.sun_height ?? L.sun[ 2 ] ) * rad, az = L.sun[ 3 ] * rad;
		const dir = new THREE.Vector3( Math.cos( el ) * Math.sin( az ), Math.sin( el ), Math.cos( el ) * Math.cos( az ) );
		drop(); hold();
		// lights the scene already had would light everything twice
		const off = []; scene.traverse( ( o ) => { if ( ( o.isDirectionalLight || o.isHemisphereLight || o.isAmbientLight ) && o.visible ) { o.visible = false; o.userData.lookOff = true; off.push( o.name || o.type ); } } );
		const area = opt.shadow_area || 46, sun = runtime( new THREE.DirectionalLight( L.sun[ 0 ], L.sun[ 1 ] ), 'look_sun' );
		sun.castShadow = true; sun.shadow.mapSize.set( 2048, 2048 ); sun.shadow.bias = - 0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
		Object.assign( sun.shadow.camera, { left: - area / 2, right: area / 2, top: area / 2, bottom: - area / 2, near: 1, far: 220 } );
		sun.target.userData.runtime = sun.target.userData.helper = true; scene.add( sun, sun.target );
		scene.add( runtime( new THREE.HemisphereLight( L.fill[ 0 ], L.fill[ 1 ], L.fill[ 2 ] ), 'look_fill' ) );
		const sky = runtime( new THREE.Mesh( new THREE.SphereGeometry( 1, 32, 16 ), new THREE.ShaderMaterial( { vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthWrite: false, fog: false,
			uniforms: { top: { value: new THREE.Color( L.sky[ 0 ] ) }, horizon: { value: new THREE.Color( L.sky[ 1 ] ) }, sunColor: { value: new THREE.Color( L.sun[ 0 ] ) }, sunDir: { value: dir }, stars: { value: L.stars || 0 }, sunSize: { value: 0.9992 } } } ) ), 'look_sky' );
		sky.frustumCulled = false; sky.renderOrder = - 1000; scene.add( sky );
		scene.background = new THREE.Color( L.sky[ 1 ] ); scene.fog = new THREE.Fog( L.sky[ 1 ], L.fog[ 0 ], L.fog[ 1 ] ); 
		// Reflections and soft light come from this sky, not from a sky photo of another time of day.
		const plain = sky.clone(); plain.material = sky.material.clone(); plain.material.uniforms.sunSize.value = 2; plain.material.uniforms.sunDir.value = dir; // no hard sun disc in the reflections
		const box = new THREE.Scene(); box.add( plain );
		keep();
		if ( ! renderer.isWebGPURenderer ) { const pm = new THREE.PMREMGenerator( renderer ); sky.userData.env = pm.fromScene( box, 0.02 ); pm.dispose(); scene.environment = sky.userData.env.texture; }
		plain.material.dispose(); scene.environmentIntensity = opt.environment ?? 0.4;

		renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = L.exposure;

		const follow = following( sun, dir, area, 2048 );
		if ( renderer.isWebGPURenderer ) return `look "${ name }" is on (lights, sky and fog; glow and colour grade need the WebGL renderer)`;
		await compose( name, L, sun, follow );
		return `look "${ name }" is on: sun and shadows that follow the player, sky, fog, glow and colour grade.${ off.length ? ` Turned off your own lights: ${ off.slice( 0, 4 ).join( ', ' ) }. Lamps and point lights stay.` : '' }`;

	}
	const hold = () => { if ( game.composer ) game.composer = { render() {} }; }; // the last picture stays on the screen while the next look is made; the old one frees its memory now
	const keep = () => { before ??= { env: scene.environment, power: scene.environmentIntensity, back: scene.background, tone: renderer.toneMapping, exposure: renderer.toneMappingExposure }; };

	// The shadow box follows the hero in whole shadow pixels, so shadows stay sharp in a big world and do not shimmer. `dir` may move.
	function following( sun, dir, area, pixels ) {

		const right = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(), texel = area / pixels;
		const zAxis = dir, xAxis = new THREE.Vector3(), yAxis = new THREE.Vector3();
		const follow = () => {

			xAxis.set( 0, 1, 0 ).cross( zAxis ).normalize(); yAxis.copy( zAxis ).cross( xAxis );
			const h = hero(); if ( h ) h.getWorldPosition( at ); else { camera.getWorldDirection( at ); at.multiplyScalar( 12 ).add( camera.position ); at.y = 0; }
			const x = Math.round( at.dot( xAxis ) / texel ) * texel, y = Math.round( at.dot( yAxis ) / texel ) * texel;
			right.copy( xAxis ).multiplyScalar( x ); up.copy( yAxis ).multiplyScalar( y );
			sun.target.position.copy( right ).add( up ).addScaledVector( zAxis, at.dot( zAxis ) ); sun.position.copy( sun.target.position ).addScaledVector( zAxis, 100 );
			sun.target.updateMatrixWorld();

		};
		follow();
		return follow;

	}

	// Everything after the scene is drawn. `between`: ( addons, target ) => passes right after the scene.
	async function compose( name, L, sun, follow, between, tick ) {

		const load = ( p ) => game.addon( 'three/addons/postprocessing/' + p + '.js' );
		const [ { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, pass ] = await Promise.all( [ 'EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass', 'Pass' ].map( load ) );
		const size = renderer.getDrawingBufferSize( new THREE.Vector2() );
		const composer = new EffectComposer( renderer, new THREE.WebGLRenderTarget( size.x, size.y, { type: THREE.HalfFloatType, samples: L.samples ?? 4, ...( between ? { depthTexture: new THREE.DepthTexture( size.x, size.y, THREE.FloatType ) } : {} ) } ) );
		composer.addPass( new RenderPass( scene, camera ) ); if ( between ) composer.addPass( between( pass ) );
		const bloom = new UnrealBloomPass( new THREE.Vector2( size.x / 2, size.y / 2 ), L.bloom, 0.6, L.glow ?? 1.4 ); composer.addPass( bloom );
		const hp = bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace( 'luminance( texel.xyz )', 'max( texel.r, max( texel.g, texel.b ) )' ); // a red or blue lamp glows as easily as a white one
		composer.addPass( new OutputPass() );
		const grade = new ShaderPass( GRADE ), u = grade.uniforms; u.contrast.value = L.grade[ 0 ]; u.saturation.value = L.grade[ 1 ]; u.vignette.value = L.grade[ 2 ]; u.tint.value = new THREE.Color( L.grade[ 3 ] ); u.curve.value = L.grade[ 4 ] || 0; u.grain.value = L.grain ?? 0.014;
		composer.addPass( grade );
		if ( L.scale && L.scale !== 1 ) { // a smaller (or larger) picture, stretched to the screen by the last pass; kept when a picture is taken or the window changes
			const set = composer.setPixelRatio.bind( composer ), css = renderer.getSize( new THREE.Vector2() ); composer.setPixelRatio = ( r ) => set( r * L.scale ); composer.setSize( css.x, css.y ); composer.setPixelRatio( renderer.getPixelRatio() ); }
		const draw = composer.render.bind( composer );
		composer.render = ( dt ) => { tick?.( dt ); follow(); u.time.value = ( u.time.value + 0.017 ) % 1; draw( dt ); };
		game.composer = composer; rig = { name, sun, bloom, grade };

	}

	// ---- the realistic look lives in its own file (js/real-look.js), loaded only when a game asks for it
	const LEVEL_NAMES = [ 'low', 'medium', 'high', 'ultra' ], exported = () => typeof window !== 'undefined' && !! window.__game, slot = () => 'graphics:' + ( document.title || 'game' );
	async function realLook( opt, carry = null, chosen = null ) {

		if ( ! part || renderer.isWebGPURenderer ) throw new Error( `game.look: "real" needs the WebGL renderer. Use one of ${ Object.keys( LOOKS ).filter( ( k ) => ! LOOKS[ k ].real ).join( ', ' ) }.` );
		if ( ! chosen && exported() ) try { const s = localStorage.getItem( slot() ); if ( LEVEL_NAMES.includes( s ) ) chosen = s; } catch { /* no storage: the game's own level */ } // what the player chose last time
		const { realLook: make } = await part( 'real-look.js' ), was = carry && { hour: game.hour, weather: game.weather, quality: game.quality };
		let R; try { R = await make( { THREE, scene, camera, renderer, game, part, hero, runtime, drop: () => { drop(); if ( was ) Object.assign( game, was ); }, hold, keep, following, compose }, chosen ? { ...opt, quality: chosen } : opt, carry ); }
		catch ( e ) { if ( game.composer && ! game.composer.passes ) game.composer = null; throw e; }
		game.hour = R.hour; game.weather = R.weather; rig.real = R; let busy = null;
		/** game.quality(): the level now; await game.quality( 'medium' ): change it, also while playing. The clock and the weather go on. */
		game.quality = ( level ) => {

			if ( level === undefined ) return rig?.real?.level; if ( ! LEVEL_NAMES.includes( level ) ) throw new Error( `game.quality: no quality called "${ level }". Quality: ${ LEVEL_NAMES.join( ', ' ) }.` );
			if ( busy ) return busy; if ( level === rig.real.level ) return Promise.resolve( level );
			if ( exported() ) try { localStorage.setItem( slot(), level ); } catch { /* chosen for this time only */ }
			return busy = realLook( opt, rig.real.carry(), level ).then( () => level ).finally( () => { busy = null; } );

		};
		return R.said;

	}
	look.list = () => Object.fromEntries( Object.entries( LOOKS ).map( ( [ k, v ] ) => [ k, v.say ] ) );
	look.now = () => rig?.name || null; look.real = () => rig?.real || null; // the running clock and weather of the realistic look, for tests

	// ---- shell: the screens around the game
	const S = { cfg: null, state: 'off', level: null, held: false }; // held: the press that closed a menu must not pause again
	const $ = ( id ) => document.getElementById( id );
	const el = ( tag, cls, text ) => { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; };
	const words = () => game.pad?.().active ? { go: 'A', pause: 'Menu' } : { go: 'Enter', pause: 'Esc' };

	function screen( cls, parts ) {

		$( 'gshell' )?.remove();
		if ( ! parts ) return;
		const box = el( 'div', cls ); box.id = 'gshell'; box.append( ...parts.filter( Boolean ) ); paint( box ); game.ui.append( box );

	}
	function paint( box ) {

		const cfg = S.cfg || { color: '#ffb347', font: 'clean' }, c = new THREE.Color( cfg.color ), lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
		box.style.setProperty( '--ga', cfg.color ); box.style.setProperty( '--gi', lum > 0.25 ? '#141414' : '#fff' ); const hand = SCRIPT.has( cfg.font ); box.style.setProperty( '--gf', hand ? FONTS.clean : FONTS[ cfg.font ] || FONTS.clean );
		if ( hand ) { box.classList.add( 'script' ); box.style.setProperty( '--gh', FONTS[ cfg.font ] ); if ( ! exported() && ! $( 'gfont' ) ) { const s = el( 'style', '', '@font-face{font-family:Pacifico;src:url(/vendor/fonts/pacifico.woff2)}' ); s.id = 'gfont'; document.head.append( s ); } } // an exported game carries the font itself (js/export.js)

	}
	const button = ( text, fn, { main, back, first } = {} ) => { const b = el( 'button', main ? 'main' : '', text ); b.type = 'button'; if ( first ) b.dataset.first = ''; if ( back ) b.dataset.back = ''; b.onclick = () => { game.sfx?.play?.( 'click' ); fn(); }; return b; };
	const row = ( list, col ) => { const n = el( 'nav', col ? 'col' : '' ); n.append( ...list ); return n; };

	// what to press, for what the player holds; on a phone or tablet the game needs a controller
	const hintText = () => { const p = game.pad?.(); return p?.connected ? 'A: choose    B: back    Menu: pause' : /Android|iPhone|iPad/i.test( navigator.userAgent ) ? 'Connect a controller and press A' : 'Arrow keys and Enter, or a controller'; };
	const hint = () => el( 'p', 'hint', hintText() );
	const place = () => scene.children.find( ( o ) => o.userData.place ); let home = null; // home: where the player stood when Play was pressed
	const WALK = [ 'Controller: left stick walks, right stick looks around, LB runs, A jumps, Menu pauses.', 'Keyboard: W A S D and the mouse, Shift runs, Space jumps, Esc pauses.' ];
	const backHome = () => { const h = hero(); if ( h && home ) { h.position.copy( home.at ); h.quaternion.copy( home.turn ); } };

	function title() {

		S.state = 'title'; const c = S.cfg;
		screen( 'title', [ el( 'h1', '', c.title ), c.tagline && el( 'p', '', c.tagline ), row( [ button( 'Play', () => c.levels.length ? levels() : begin( null ), { main: true, first: true } ), ...( c.how.length ? [ button( 'How to play', how ) ] : [] ), ...[ graphics() ].filter( Boolean ) ] ), hint() ] );
		if ( $( 'ghud' ) ) $( 'ghud' ).style.display = 'none';

	}
	function how() { screen( 'title', [ el( 'h1', '', 'How to play' ), ...S.cfg.how.map( ( t ) => el( 'p', '', t ) ), row( [ button( 'Back', title, { back: true, first: true } ) ] ), hint() ] ); }
	function levels() {

		const L = S.cfg.levels, mid = Math.min( S.cfg.first, L.length - 1 );
		screen( 'title', [ el( 'h1', '', S.cfg.ask ), row( [ ...L.map( ( n, i ) => button( n, () => begin( n ), { main: i === mid, first: i === mid } ) ), button( 'Back', title, { back: true } ) ], true ) ] );

	}
	function begin( level = S.level ) { S.level = level; screen(); S.state = 'play'; S.held = true; if ( $( 'ghud' ) ) $( 'ghud' ).style.display = ''; breaking?.restoreBroken(); game.newRun?.(); game.riding?.restart?.(); S.cfg.start( level ); }
	function pause() { if ( S.state !== 'play' ) return; S.state = 'pause'; screen( 'pause', [ el( 'h1', '', 'Paused' ), row( [ button( 'Resume', resume, { main: true, first: true, back: true } ), button( 'Restart', () => begin() ), button( 'Main menu', title ), graphics() ].filter( Boolean ) ) ] ); }
	// the realistic look can be made lighter or richer by the player
	function graphics() {

		if ( ! game.quality?.() ) return null; const say = () => { const q = game.quality(); return 'Graphics: ' + q[ 0 ].toUpperCase() + q.slice( 1 ); };
		const b = button( say(), async () => { if ( b.dataset.busy ) return; b.dataset.busy = '1'; try { await game.quality( LEVEL_NAMES[ ( LEVEL_NAMES.indexOf( game.quality() ) + 1 ) % LEVEL_NAMES.length ] ); } catch ( e ) { console.error( 'graphics: ' + e.message ); } delete b.dataset.busy; b.textContent = say(); } ); return b;

	}
	function resume() { if ( S.state !== 'pause' ) return; screen(); S.state = 'play'; S.held = true; }
	const end = ( kind, sound ) => ( text = '', head = null ) => {

		if ( S.state !== 'play' ) return; // once, however often the game says it
		S.state = kind; game.sfx?.play?.( sound );
		screen( 'end', [ el( 'h1', '', head || ( kind === 'win' ? 'You did it!' : 'Try again?' ) ), text && el( 'p', '', text ), row( [ button( kind === 'win' ? 'Play again' : 'Try again', () => begin(), { main: true, first: true } ), button( 'Main menu', title, { back: true } ) ] ) ] );

	};

	/** game.shell( { title, tagline, how: [...], levels: ['Easy','Normal','Hard'], ask: 'How hard?', color, font, start( level ) } ). */
	function shell( cfg = {} ) {

		const at = place(); if ( at ) cfg = { title: at.userData.label || String( at.userData.place.name || 'My Game' ), tagline: 'Take a walk.', how: WALK, font: 'pacifico', start: backHome, ...cfg }; // a real place has a menu of its own
		if ( typeof cfg.start !== 'function' ) throw new Error( 'game.shell needs start: ( level ) => { put the player, score, timer and pickups back to the beginning }. It runs on Play, Restart and Try again.' );
		S.cfg = { title: 'My Game', tagline: '', ask: 'How hard?', color: '#ffb347', font: 'clean', first: 0, ...cfg, how: [].concat( cfg.how || [] ), levels: [].concat( cfg.levels || [] ) };
		wrapInput(); bar().style.display = 'none';
		game.onPlay( () => { const h = hero(); home = h && { at: h.position.clone(), turn: h.quaternion.clone() }; title(); } ); game.onStop( () => { S.state = 'off'; screen(); if ( $( 'ghud' ) ) $( 'ghud' ).style.display = 'none'; } );
		if ( game.playing ) title();
		return `shell for "${ S.cfg.title }" is ready: Play opens the title screen. Use game.running in onFrame, game.hud(), game.win(), game.lose().`;

	}

	function style() { if ( ! $( 'gshell-css' ) ) { const s = el( 'style', '', CSS ); s.id = 'gshell-css'; document.head.append( s ); } }
	/** The bar with the numbers. */
	function bar() {

		style();
		$( 'ghud' )?.remove(); const h = el( 'div' ); h.id = 'ghud'; h.append( el( 'div', 'l' ), el( 'div', 'r' ) ); paint( h ); game.ui.append( h );
		if ( ! S.cfg ) game.onStop( () => { h.style.display = 'none'; } );
		return h;

	}

	/** game.hud( { Berries: '3 / 10', Time: 42 } ): the first half goes top left, the rest top right. */
	function hud( values = {} ) {

		let h = $( 'ghud' ); if ( ! h ) { if ( ! game.playing ) return; h = bar(); } // without a shell the bar shows by itself
		if ( ! S.cfg && h.style.display ) h.style.display = '';
		const keys = Object.keys( values ), cut = Math.ceil( keys.length / 2 ), sig = keys.join( '|' );
		if ( h.dataset.keys !== sig ) { h.dataset.keys = sig; [ keys.slice( 0, cut ), keys.slice( cut ) ].forEach( ( list, i ) => h.children[ i ].replaceChildren( ...list.map( ( k ) => { const s = el( 'span' ); s.dataset.k = k; s.append( el( 'small', '', k ), el( 'b' ) ); return s; } ) ) ); }
		for ( const s of h.querySelectorAll( 'span' ) ) { const v = String( values[ s.dataset.k ] ), b = s.lastChild; if ( b.textContent !== v ) b.textContent = v; }

	}

	// While a screen is open the game gets no input, from any device; Pause opens the pause screen by itself.
	function wrapInput() {

		if ( game.inputWrapped ) return; game.inputWrapped = true;
		const actions = game.actions, key = game.key, move = game.moveVector, none = { x: 0, y: 0 };
		const on = () => ! S.cfg || S.state === 'play' || S.state === 'off';
		game.actions = () => { const a = actions(); if ( ! a.pause ) S.held = false; if ( S.state === 'play' && a.pause && ! S.held ) pause(); return on() ? a : { ...a, move: none, look: none, jump: false, attack: false, interact: false, sprint: false, aim: false, pause: false, back: false, throttle: 0, brake: 0, hit: () => false }; };
		game.key = ( k ) => on() && key( k );
		game.moveVector = ( cam = camera, a = null ) => move( cam, a || game.actions() );
		window.addEventListener( 'keydown', ( e ) => {

			const box = $( 'gshell' ); if ( ! box || e.repeat || e.target?.matches?.( 'input, textarea, select, [contenteditable]' ) ) return; // typing in the chat is not playing
			if ( e.key === 'Escape' && S.state === 'pause' ) return resume();
			const list = [ ...box.querySelectorAll( 'button' ) ], cur = list.indexOf( document.activeElement );
			if ( e.key === 'Enter' ) { e.preventDefault(); ( list[ cur ] || box.querySelector( '.pad-sel' ) || box.querySelector( '[data-first]' ) || list[ 0 ] )?.click(); }
			else if ( /^Arrow/.test( e.key ) && list.length > 1 ) { e.preventDefault(); const from = cur < 0 ? list.findIndex( ( b ) => 'first' in b.dataset ) : cur; list[ ( from + ( /Down|Right/.test( e.key ) ? 1 : - 1 ) + list.length ) % list.length ].focus(); }

		} );

	}
	Object.defineProperties( shell, { made: { get: () => !! S.cfg }, state: { get: () => S.state }, level: { get: () => S.level }, begin: { get: () => () => { if ( S.state !== 'title' ) return false; begin( S.cfg.levels.length ? S.cfg.levels[ Math.min( S.cfg.first, S.cfg.levels.length - 1 ) ] : null ); return true; } }, words: { get: words } } );

	/** In a real place (js/place.js) the screen says where the player is, by itself. game.location( false ) hides it. */
	const runningNow = () => !! game.playing && ( ! S.cfg || S.state === 'play' ); let shown = true, last = '', said = '';
	function here() {

		{ const h = document.querySelector( '#gshell .hint' ), t = h && hintText(); if ( h && h.textContent !== t ) h.textContent = t; }
		const group = shown && runningNow() && scene.children.find( ( o ) => o.userData.ways ), box = $( 'gplace' );
		if ( ! group ) { box?.remove(); last = said = ''; return; }
		const v = camera.getWorldPosition( new THREE.Vector3() ), text = game.riding?.metro?.under ? game.riding.metro.at : whereIs( group.userData.ways, v.x - group.position.x, v.z - group.position.z );
		if ( box && text !== last ) { last = text; return; } last = text; // a new name has to last for two looks: no flicker between two streets
		if ( box && said === text ) return; said = text; style(); const b = box || el( 'div' ), name = group.userData.label || ''; b.id = 'gplace'; b.replaceChildren( text || name, ...( text && name ? [ el( 'small', '', name ) ] : [] ) ); if ( ! box ) game.ui.append( b );

	}
	// a big city draws only what can be seen from here (js/place.js)
	let placeFile = null; const rest = () => { const g = place(); if ( ! g?.userData.map && ! scene.getObjectByName( 'place_detail' ) ) return; if ( ! placeFile ) { placeFile = {}; need( 'place.js' ).then( ( m ) => { placeFile = m; }, () => {} ); } placeFile.sleepPlace?.( scene, camera, game.quality?.() === 'low' ? 420 : Infinity, game.quality?.() ); };
	setInterval( () => { rest(); here(); }, 300 ); const location = ( on = true ) => { shown = !! on; here(); };

	/** Before the saved scripts run again: what they set up is taken away, so a script without shell() is a game without one. */
	function reset() { shown = true; $( 'gplace' )?.remove(); drop(); sea?.remove(); riding?.remove(); cars?.remove(); if ( game.input ) game.input.held = false; breaking?.restoreBroken(); breaking = null; rig = null; S.cfg = null; S.state = 'off'; S.level = null; screen(); $( 'ghud' )?.remove(); }

	// ---- the sea, things that float on it, and things that break: their own files (js/sea.js, js/breaking.js), loaded only when a game asks for them
	let sea = null, breaking = null, cars = null, riding = null; const need = async ( file ) => { if ( ! part || ! onFrame ) throw new Error( 'this game was made without ' + file + '; export it again.' ); return part( file ); };
	/** await game.ocean( { waves: 'rough' } ) -> { height( x, z ), depth( x, z ) }, also as game.sea */
	const ocean = async ( opt ) => { const { makeSea } = await need( 'sea.js' ); sea ??= makeSea( THREE, { scene, camera, renderer, game, onFrame } ); return sea.ocean( opt ); };
	/** await game.float( ship ): it rides on the waves */
	const float = async ( what, opt ) => { if ( ! sea ) throw new Error( 'game.float: make the sea first: await game.ocean( { waves: "breezy" } ).' ); return sea.float( what, opt ); };
	/** await game.breakApart( crate, { at: [ x, y, z ], force: 5 } ) */
	const breakApart = async ( what, opt ) => { const { makeBreaking } = await need( 'breaking.js' ); breaking ??= makeBreaking( THREE, { scene, game, onFrame } ); return breaking.breakApart( what, opt ); };

	/** await game.traffic( { cars: 30 } ): cars, taxis, buses and traffic lights in a real place */
	const traffic = async ( opt ) => { const [ { makeTraffic3D }, sim ] = [ await need( 'traffic.js' ), await need( 'traffic-sim.js' ) ]; cars ??= makeTraffic3D( THREE, sim, { scene, camera, game, onFrame } ); 
		const { rides: ride = true, ...own } = typeof opt === 'object' && opt ? opt : { cars: opt }; if ( own.cars === undefined ) delete own.cars;
		const t = await cars.traffic( own ); if ( ride && ! game.riding && hero() ) t.said += ' ' + ( await rides( {} ) ).said; return t; // a city with cars is one you can drive in; game.rides( {...} ) afterwards adds more
	};

	/** await game.rides( { bikes: 2 } ): get into cars, onto bikes, skateboards, into a helicopter, a plane or a boat, with X or E */
	const rides = async ( opt ) => { const [ { makeRides }, t ] = [ await need( 'rides.js' ), await need( 'traffic.js' ) ]; riding ??= makeRides( THREE, { scene, camera, renderer, game, onFrame, tools: { ...t, CARS_WORDS: t.isCar } } ); return riding.rides( opt ); };

	return { look, ocean, float, breakApart, traffic, rides, shell, hud, location, win: end( 'win', 'win' ), lose: end( 'lose', 'lose' ), reset, hasShell: () => !! S.cfg, runningNow };

}

/**
 * game.after( 40, f ): run f once, 40 seconds into the game. Only time that is really played counts, and it starts again at every
 * Play and every new run. Called while the game runs (a door that closes 3 seconds later) it happens once.
 */
/**
 * Saved scripts run again whenever one of them changes, and once more in the exported game, on a scene that already holds
 * what they made. const done = madeOnce( scene, 'pickups' ); run it; done(): what it made again takes the place of the old one.
 * Things it did not make again (it asked byName first) stay as they are, with every later change to them.
 */
export function madeOnce( scene, name ) {

	const had = new Set(); scene.traverse( ( o ) => had.add( o ) );
	return () => {

		const fresh = []; scene.traverse( ( o ) => { if ( ! had.has( o ) && had.has( o.parent ) && ! o.userData.helper && ! o.userData.runtime ) fresh.push( o ); } );
		const old = new Set(); for ( const o of fresh ) for ( const c of o.parent.children ) if ( had.has( c ) && c.name === o.name && c.type === o.type && c.userData.made_by === name ) old.add( c );
		for ( const o of old ) o.removeFromParent();
		for ( const o of fresh ) o.userData.made_by = name;
		return [ ...new Set( [ ...old ].map( ( o ) => o.name ).filter( Boolean ) ) ];

	};

}

export function makeAfter( game, onFrame, loading = () => ! game.playing ) {

	const all = new Set();
	const after = ( seconds, f ) => {

		if ( ! ( + seconds >= 0 ) || typeof f !== 'function' ) throw new Error( 'game.after needs seconds and a function: game.after( 40, () => game.weather( "rain", 10 ) ).' );
		const one = { left: + seconds, seconds: + seconds, once: ! loading(), done: false }; all.add( one );
		const off = onFrame( ( t, dt ) => {

			if ( ! game.playing || one.done || ! game.running || ( one.left -= dt ) > 0 ) return;
			one.done = true; if ( one.once ) stop(); f();

		} );
		const stop = () => { one.done = true; all.delete( one ); off?.(); };
		if ( one.once ) game.onStop?.( stop ); else game.onPlay?.( () => { one.left = one.seconds; one.done = false; } );
		return stop;

	};
	return { after, again() { for ( const o of all ) if ( ! o.once ) { o.left = o.seconds; o.done = false; } } };

}

/** Put it on a game object, once. A game may still store its own value under any of these names. */
export function attachStarter( game, starter ) {

	if ( game.starter ) return game;
	const { runningNow, hasShell, reset, ...api } = starter;
	let own, said = false; // a game without a shell may keep its own `running`; with one, the shell's screens decide, whatever a script writes
	Object.assign( game, api );
	Object.defineProperty( game, 'starter', { value: { reset() { own = undefined; reset(); } } } );
	Object.defineProperty( game, 'running', { configurable: true, enumerable: true, get: () => hasShell() || own === undefined ? runningNow() : own, set( v ) {

		if ( ! hasShell() ) { own = v; return; }
		if ( ! said && v !== runningNow() ) { said = true; console.warn( 'game.running is read-only: the screens of game.shell set it. To end a run call game.win() or game.lose(); to start fresh, stop and play again.' ); }

	} } );
	return game;

}
