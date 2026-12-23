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
const GRADE = { name: 'GameGrade', uniforms: { tDiffuse: { value: null }, contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 }, tint: { value: null }, time: { value: 0 } },
	vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
	fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float contrast, saturation, vignette, time; uniform vec3 tint;
void main() { vec3 c = texture2D( tDiffuse, vUv ).rgb; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, saturation ); c = ( c - 0.45 ) * contrast + 0.45; c += tint * ( 1.0 - smoothstep( 0.0, 0.5, l ) );
	vec2 q = vUv - 0.5; c *= 1.0 - vignette * smoothstep( 0.12, 0.62, dot( q, q ) * 1.7 );
	c += ( fract( sin( dot( vUv + fract( time ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * 0.014; gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 ); }` };

const CSS = `
#gshell,#ghud{position:absolute;inset:0;z-index:20;color:#fff;font-family:var(--gf);-webkit-user-select:none;user-select:none}
#ghud{pointer-events:none;z-index:15;font-weight:700;font-size:clamp(20px,2.6vmin,30px);text-shadow:0 2px 10px #000a}
#ghud>div{position:absolute;top:4%;display:flex;gap:.6em}#ghud .l{left:4%}#ghud .r{right:4%}
#ghud span{background:#0b1020a8;border-radius:.5em;padding:.3em .7em;border-left:.18em solid var(--ga)}#ghud small{opacity:.75;font-weight:500;font-size:.72em;margin-right:.5em}
#gshell{pointer-events:auto;display:flex;flex-direction:column;justify-content:center;gap:1.1em;padding:0 7%;font-size:clamp(17px,2.5vmin,28px);background:linear-gradient(90deg,#070b18e0 0%,#070b1890 38%,#070b1800 75%);animation:gin .35s ease-out}
#gshell.end,#gshell.pause{align-items:center;text-align:center;background:#070b18b8}
@keyframes gin{from{opacity:0;transform:translateY(10px)}}
#gshell h1{margin:0;font-size:clamp(44px,11vmin,120px);line-height:.95;font-weight:800;letter-spacing:-.01em;text-shadow:0 4px 30px #000a}#gshell.end h1,#gshell.pause h1{font-size:clamp(38px,8vmin,84px)}
#gshell p{margin:0;max-width:26em;line-height:1.4;opacity:.92;text-shadow:0 1px 8px #000}#gshell .how{opacity:.75;font-size:.85em}
#gshell nav{display:flex;flex-wrap:wrap;gap:.6em}#gshell.end nav,#gshell.pause nav{justify-content:center}#gshell nav.col{flex-direction:column;align-items:flex-start}
#gshell button{font:700 1.05em var(--gf);color:#fff;background:#ffffff1f;border:2px solid #ffffff30;border-radius:.6em;padding:.55em 1.3em;min-height:48px;cursor:pointer}
#gshell button.main{background:var(--ga);border-color:var(--ga);color:var(--gi)}#gshell button:hover,#gshell button.pad-sel,#gshell button:focus-visible{outline:3px solid #fff;outline-offset:3px}`;
const FONTS = { rounded: '"Trebuchet MS","Nunito",system-ui,sans-serif', serif: 'Georgia,"Noto Serif",serif', clean: 'system-ui,"Segoe UI",Roboto,sans-serif', bold: 'Impact,"Roboto Condensed","Arial Narrow",sans-serif' };

export function makeStarter( THREE, { scene, camera, renderer, game } ) {

	// ---- look: one mood for the whole picture
	let rig = null, before = null;
	const hero = () => scene.getObjectByName( 'player' ) || scene.getObjectByName( 'hero' );
	const runtime = ( o, name ) => { o.name = name; o.userData.runtime = o.userData.helper = true; return o; }; // made again by the script, never saved
	const drop = () => { for ( const n of [ 'look_sun', 'look_fill', 'look_sky' ] ) { const o = scene.getObjectByName( n ); if ( ! o ) continue; o.parent.remove( o ); o.target?.parent?.remove( o.target ); o.shadow?.dispose?.(); o.geometry?.dispose(); o.material?.dispose(); o.userData.env?.dispose(); }
		if ( before ) { scene.environment = before.env; scene.environmentIntensity = before.power; renderer.toneMapping = before.tone; renderer.toneMappingExposure = before.exposure; before = null; }
		scene.traverse( ( o ) => { if ( o.userData.lookOff ) { o.visible = true; delete o.userData.lookOff; } } ); };

	/** await game.look( 'dusk', { exposure, bloom, fog: [near, far], sun_height, shadow_area } ). Returns a sentence about what it did. */
	async function look( name = 'noon', opt = {} ) {

		const base = LOOKS[ name ];
		if ( ! base ) throw new Error( `game.look: no look called "${ name }". Looks: ${ Object.entries( LOOKS ).map( ( [ k, v ] ) => `${ k } (${ v.say })` ).join( ', ' ) }` );
		const L = { ...base, ...opt }, rad = Math.PI / 180, el = ( opt.sun_height ?? L.sun[ 2 ] ) * rad, az = L.sun[ 3 ] * rad;
		const dir = new THREE.Vector3( Math.cos( el ) * Math.sin( az ), Math.sin( el ), Math.cos( el ) * Math.cos( az ) );
		drop();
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
		if ( ! before ) before = { env: scene.environment, power: scene.environmentIntensity, tone: renderer.toneMapping, exposure: renderer.toneMappingExposure };
		if ( ! renderer.isWebGPURenderer ) { const pm = new THREE.PMREMGenerator( renderer ); sky.userData.env = pm.fromScene( box, 0.02 ); pm.dispose(); scene.environment = sky.userData.env.texture; }
		plain.material.dispose(); scene.environmentIntensity = opt.environment ?? 0.4;

		renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = L.exposure;

		// The shadow box follows the hero in whole shadow pixels, so shadows stay sharp in a big world and do not shimmer.
		const right = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(), texel = area / 2048;
		const zAxis = dir.clone(), xAxis = new THREE.Vector3( 0, 1, 0 ).cross( zAxis ).normalize(), yAxis = zAxis.clone().cross( xAxis );
		const follow = () => {

			const h = hero(); if ( h ) h.getWorldPosition( at ); else { camera.getWorldDirection( at ); at.multiplyScalar( 12 ).add( camera.position ); at.y = 0; }
			const x = Math.round( at.dot( xAxis ) / texel ) * texel, y = Math.round( at.dot( yAxis ) / texel ) * texel;
			right.copy( xAxis ).multiplyScalar( x ); up.copy( yAxis ).multiplyScalar( y );
			sun.target.position.copy( right ).add( up ).addScaledVector( zAxis, at.dot( zAxis ) ); sun.position.copy( sun.target.position ).addScaledVector( zAxis, 100 );
			sun.target.updateMatrixWorld();

		};
		follow();
		if ( renderer.isWebGPURenderer ) return `look "${ name }" is on (lights, sky and fog; glow and colour grade need the WebGL renderer)`;

		const load = ( p ) => game.addon( 'three/addons/postprocessing/' + p + '.js' );
		const [ { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass } ] = await Promise.all( [ 'EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass' ].map( load ) );
		const size = renderer.getDrawingBufferSize( new THREE.Vector2() );
		const composer = new EffectComposer( renderer, new THREE.WebGLRenderTarget( size.x, size.y, { type: THREE.HalfFloatType, samples: 4 } ) );
		composer.addPass( new RenderPass( scene, camera ) );
		const bloom = new UnrealBloomPass( new THREE.Vector2( size.x / 2, size.y / 2 ), L.bloom, 0.6, 1.4 ); composer.addPass( bloom );
		const hp = bloom.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace( 'luminance( texel.xyz )', 'max( texel.r, max( texel.g, texel.b ) )' ); // a red or blue lamp glows as easily as a white one
		composer.addPass( new OutputPass() );
		const grade = new ShaderPass( GRADE ), u = grade.uniforms; u.contrast.value = L.grade[ 0 ]; u.saturation.value = L.grade[ 1 ]; u.vignette.value = L.grade[ 2 ]; u.tint.value = new THREE.Color( L.grade[ 3 ] );
		composer.addPass( grade );
		const draw = composer.render.bind( composer );
		composer.render = ( dt ) => { follow(); u.time.value = ( u.time.value + 0.017 ) % 1; draw( dt ); };
		game.composer = composer; rig = { name, sun, bloom, grade };
		return `look "${ name }" is on: sun and shadows that follow the player, sky, fog, glow and colour grade.${ off.length ? ` Turned off your own lights: ${ off.slice( 0, 4 ).join( ', ' ) }. Lamps and point lights stay.` : '' }`;

	}
	look.list = () => Object.fromEntries( Object.entries( LOOKS ).map( ( [ k, v ] ) => [ k, v.say ] ) );
	look.now = () => rig?.name || null;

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

		const c = new THREE.Color( S.cfg.color ), lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
		box.style.setProperty( '--ga', S.cfg.color ); box.style.setProperty( '--gi', lum > 0.25 ? '#141414' : '#fff' ); box.style.setProperty( '--gf', FONTS[ S.cfg.font ] || FONTS.clean );

	}
	const button = ( text, fn, { main, back, first } = {} ) => { const b = el( 'button', main ? 'main' : '', text ); b.type = 'button'; if ( first ) b.dataset.first = ''; if ( back ) b.dataset.back = ''; b.onclick = () => { game.sfx?.play?.( 'click' ); fn(); }; return b; };
	const row = ( list, col ) => { const n = el( 'nav', col ? 'col' : '' ); n.append( ...list ); return n; };

	function title() {

		S.state = 'title'; const c = S.cfg;
		screen( 'title', [ el( 'h1', '', c.title ), c.tagline && el( 'p', '', c.tagline ), row( [ button( 'Play', () => c.levels.length ? levels() : begin( null ), { main: true, first: true } ), ...( c.how.length ? [ button( 'How to play', how ) ] : [] ) ] ) ] );
		if ( $( 'ghud' ) ) $( 'ghud' ).style.display = 'none';

	}
	function how() { screen( 'title', [ el( 'h1', '', 'How to play' ), ...S.cfg.how.map( ( t ) => el( 'p', '', t ) ), row( [ button( 'Back', title, { back: true, first: true } ) ] ) ] ); }
	function levels() {

		const L = S.cfg.levels, mid = Math.min( S.cfg.first, L.length - 1 );
		screen( 'title', [ el( 'h1', '', 'How hard?' ), row( [ ...L.map( ( n, i ) => button( n, () => begin( n ), { main: i === mid, first: i === mid } ) ), button( 'Back', title, { back: true } ) ], true ) ] );

	}
	function begin( level = S.level ) { S.level = level; screen(); S.state = 'play'; S.held = true; if ( $( 'ghud' ) ) $( 'ghud' ).style.display = ''; S.cfg.start( level ); }
	function pause() { if ( S.state !== 'play' ) return; S.state = 'pause'; screen( 'pause', [ el( 'h1', '', 'Paused' ), row( [ button( 'Resume', resume, { main: true, first: true, back: true } ), button( 'Restart', () => begin() ), button( 'Title', title ) ] ) ] ); }
	function resume() { if ( S.state !== 'pause' ) return; screen(); S.state = 'play'; S.held = true; }
	const end = ( kind, sound ) => ( text = '', head = null ) => {

		if ( S.state !== 'play' ) return; // once, however often the game says it
		S.state = kind; game.sfx?.play?.( sound );
		screen( 'end', [ el( 'h1', '', head || ( kind === 'win' ? 'You did it!' : 'Try again?' ) ), text && el( 'p', '', text ), row( [ button( kind === 'win' ? 'Play again' : 'Try again', () => begin(), { main: true, first: true } ), button( 'Title', title, { back: true } ) ] ) ] );

	};

	/** game.shell( { title, tagline, how: [...], levels: ['Easy','Normal','Hard'], color, font, start( level ) } ). */
	function shell( cfg = {} ) {

		if ( typeof cfg.start !== 'function' ) throw new Error( 'game.shell needs start: ( level ) => { put the player, score, timer and pickups back to the beginning }. It runs on Play, Restart and Try again.' );
		S.cfg = { title: 'My Game', tagline: '', color: '#ffb347', font: 'clean', first: 0, ...cfg, how: [].concat( cfg.how || [] ), levels: [].concat( cfg.levels || [] ) };
		if ( ! $( 'gshell-css' ) ) { const s = el( 'style', '', CSS ); s.id = 'gshell-css'; document.head.append( s ); }
		wrapInput();
		$( 'ghud' )?.remove(); const h = el( 'div' ); h.id = 'ghud'; h.append( el( 'div', 'l' ), el( 'div', 'r' ) ); paint( h ); h.style.display = 'none'; game.ui.append( h );
		game.onPlay( title ); game.onStop( () => { S.state = 'off'; screen(); if ( $( 'ghud' ) ) $( 'ghud' ).style.display = 'none'; } );
		if ( game.playing ) title();
		return `shell for "${ S.cfg.title }" is ready: Play opens the title screen. Use game.running in onFrame, game.hud(), game.win(), game.lose().`;

	}

	/** game.hud( { Berries: '3 / 10', Time: 42 } ): the first half goes top left, the rest top right. */
	function hud( values = {} ) {

		const h = $( 'ghud' ); if ( ! h ) return;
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
	Object.defineProperties( shell, { state: { get: () => S.state }, level: { get: () => S.level }, words: { get: words } } );

	/** Before the saved scripts run again: what they set up is taken away, so a script without shell() is a game without one. */
	function reset() { drop(); rig = null; S.cfg = null; S.state = 'off'; S.level = null; screen(); $( 'ghud' )?.remove(); }

	return { look, shell, hud, win: end( 'win', 'win' ), lose: end( 'lose', 'lose' ), reset, hasShell: () => !! S.cfg, runningNow: () => ! S.cfg ? !! game.playing : !! game.playing && S.state === 'play' };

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
