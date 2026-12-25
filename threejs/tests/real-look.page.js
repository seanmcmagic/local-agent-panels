// Page tests for the realistic look (js/real-look.js, real-sky.js, real-light.js, real-weather.js): clock, weather, roofs, snow, rooms,
// leaving no traces, and an exported game.   node harness/run.mjs --eval "(await import('/tests/real-look.page.js')).testRealLook()"

const BUILD = `
const mat = ( c ) => new THREE.MeshStandardMaterial( { color: c, roughness: 0.9 } ), box = ( name, w, h, d, x, y, z, c ) => { if ( byName( name ) ) return; const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), mat( c ) ); m.name = name; m.position.set( x, y, z ); m.castShadow = m.receiveShadow = true; scene.add( m ); };
box( 'ground', 80, 0.2, 80, 0, - 0.1, 0, '#4a4a4a' ); box( 'player', 0.5, 1.7, 0.5, 0, 0.85, 8, '#cc6633' );
box( 'roof', 6, 0.2, 6, 0, 3, - 6, '#884422' ); box( 'wall_w', 0.2, 3, 6, - 3, 1.5, - 6, '#ddd6c8' ); box( 'wall_n', 6, 3, 0.2, 0, 1.5, - 9, '#ddd6c8' ); box( 'wall_e', 0.2, 3, 6, 3, 1.5, - 6, '#ddd6c8' );
box( 'streetlight_1', 0.15, 5, 0.15, 5, 2.5, 5, '#222222' );`;
// a closed room with walls and a ceiling as thin as paper, as models like to build them
const CLOSED = BUILD.split( "box( 'roof'" )[ 0 ] + "box( 'ceiling', 6, 0.01, 6, 0, 2.8, - 6, '#ddd6c8' ); box( 'wall_w', 0.01, 2.8, 6, - 3, 1.4, - 6, '#ddd6c8' ); box( 'wall_e', 0.01, 2.8, 6, 3, 1.4, - 6, '#ddd6c8' ); box( 'wall_n', 6, 2.8, 0.01, 0, 1.4, - 9, '#ddd6c8' ); box( 'wall_s', 6, 2.8, 0.01, 0, 1.4, - 3, '#ddd6c8' );";
const frames = ( n, w = window ) => new Promise( ( r ) => { const f = () => n -- > 0 ? w.requestAnimationFrame( f ) : r(); f(); } );
const until = async ( f, ms = 8000 ) => { const t = performance.now(); while ( ! f() ) { if ( performance.now() - t > ms ) return false; await new Promise( ( r ) => setTimeout( r, 50 ) ); } return true; };

/** Middle brightness (0 to 1, linear) of a small patch of the scene seen from `from` towards `to`. */
function patch( THREE, renderer, scene, from, to ) {

	const rt = new THREE.WebGLRenderTarget( 8, 8, { type: THREE.FloatType } ), c = new THREE.PerspectiveCamera( 6, 1, 0.05, 200 ), px = new Float32Array( 8 * 8 * 4 ), was = renderer.getRenderTarget();
	const fly = scene.children.filter( ( o ) => o.name === 'look_fly' && o.visible ); fly.forEach( ( o ) => { o.visible = false; } ); // the surface, not a flake in front of it
	c.position.set( ...from ); c.lookAt( ...to ); c.updateMatrixWorld( true ); renderer.setRenderTarget( rt ); renderer.clear(); renderer.render( scene, c ); renderer.readRenderTargetPixels( rt, 0, 0, 8, 8, px ); renderer.setRenderTarget( was ); rt.dispose(); fly.forEach( ( o ) => { o.visible = true; } );
	let s = 0; for ( let i = 0; i < px.length; i += 4 ) s += ( px[ i ] + px[ i + 1 ] + px[ i + 2 ] ) / 3; return s / 64;

}

export async function testRealLook() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, T = vp.THREE, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a ), at = ( n ) => vp.scene.getObjectByName( n );
	const X = await import( '/js/real-weather.js' ), errors = [], ce = console.error; console.error = ( ...a ) => { errors.push( a.join( ' ' ).slice( 0, 300 ) ); ce( ...a ); };
	try {

		await run( 'run_js', { script: 'build', code: BUILD } ); await frames( 3 ); const g = vp.gameApi, before = JSON.stringify( vp.toJSON() );
		await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 12, weather: 'clear', lamps: 'streetlight', quality: 'low' } );" } );
		const R = () => g.look.real(), sun = () => at( 'look_sun' ), lamp = () => vp.scene.children.find( ( o ) => o.name === 'look_lamp' && o.isLight );
		need( R() && at( 'look_sky' ) && g.composer, 'the look is not on' );
		need( ! JSON.stringify( vp.toJSON() ).includes( 'look_' ), 'the look is saved with the build' );

		// 1. the hour: sun, brightness and lamps follow it
		const noon = sun().intensity, light = patch( T, vp.renderer, vp.scene, [ 10, 3, 10 ], [ 10, 0, 9 ] ); need( noon > 2, 'no sun at noon: ' + noon ); need( lamp() && lamp().intensity === 0, 'the lamp burns at noon' );
		g.hour( 23 ); await frames( 4 ); need( sun().intensity < noon / 8, 'midnight is as bright as noon: ' + sun().intensity ); need( lamp().intensity > 1, 'the lamp stays dark at night' );
		const dark = patch( T, vp.renderer, vp.scene, [ 10, 3, 10 ], [ 10, 0, 9 ] ); need( dark < light / 6, `the ground at night is ${ dark.toFixed( 4 ) }, at noon ${ light.toFixed( 4 ) }` );
		let e = ''; try { g.weather( 'hail' ); } catch ( x ) { e = x.message; } need( /sandstorm/.test( e ), 'a wrong weather name does not list the names' );
		e = ''; try { await g.look( 'real', { climate: 'moon' } ); } catch ( x ) { e = x.message; } need( /desert/.test( e ), 'a wrong climate does not list the climates' ); need( R(), 'a wrong option switched the look off' );

		// 2. snow lands outside and not under the roof; also after the look was called a second time
		for ( const time of [ 'first', 'second' ] ) {

			await g.look( 'real', { hour: 12, weather: 'clear', quality: 'low' } ); await frames( 3 ); const out0 = patch( T, vp.renderer, vp.scene, [ 10, 3, 10 ], [ 10, 0, 9 ] ), in0 = patch( T, vp.renderer, vp.scene, [ 0, 1.6, - 4 ], [ 0, 0, - 7 ] );
			g.weather( 'snow', 0 ); await frames( 4 ); const out1 = patch( T, vp.renderer, vp.scene, [ 10, 3, 10 ], [ 10, 0, 9 ] ), in1 = patch( T, vp.renderer, vp.scene, [ 0, 1.6, - 4 ], [ 0, 0, - 7 ] );
			const sky = R().S.down[ 1 ] / Math.PI; need( out1 / sky > 0.45, `${ time } look: no snow on the ground (${ ( out1 / sky ).toFixed( 2 ) } of the light comes back, bare ${ out0.toFixed( 3 ) })` ); need( in1 < out1 * 0.35, `${ time } look: snow under the roof (${ in1.toFixed( 3 ) }, outside ${ out1.toFixed( 3 ) }, bare ${ in0.toFixed( 3 ) })` );

		}
		const v = ( x, y, z ) => new T.Vector3( x, y, z ); need( R().wx.roof( v( 0, 1.5, - 6 ) ) && ! R().wx.roof( v( 0, 1.5, 8 ) ), 'the roof test is wrong' );

		// 3. the clock runs only while playing, and Stop puts it back
		await g.look( 'real', { hour: 15, day_minutes: 1, weather: 'clear', quality: 'low' } ); await frames( 10 ); need( g.hour() === 15, 'the clock runs in the editor' );
		vp.play( true ); await until( () => g.hour() > 15.05, 12000 ); need( g.hour() > 15.05, 'the clock stands still in play: ' + g.hour() ); g.weather( 'rain', 0 ); await frames( 5 ); need( R().S.wet > 0.5 && R().now.rain > 0.4, 'rain does not make the ground wet' );
		const programs = vp.renderer.info.programs.length; g.weather( 'storm', 0 ); await frames( 5 ); g.hour( 21 ); await frames( 5 ); need( vp.renderer.info.programs.length - programs <= 1, `${ vp.renderer.info.programs.length - programs } new graphics programs while playing: the game would stop for a moment` );
		vp.play( false ); await frames( 4 ); need( g.hour() === 15 && g.weather() === 'clear' && R().S.wet === 0, `Stop does not put the clock and the weather back (${ g.hour() }, ${ g.weather() }, ${ R().S.wet })` );

		// 4. a room gets its own light, measured where the player stands
		const p = at( 'player' ), home = p.position.toArray(); p.position.set( 0, 0.85, - 6.5 ); p.updateMatrixWorld( true ); await g.look( 'real', { hour: 12, weather: 'clear', quality: 'low' } ); need( R().inside(), 'standing in the room is not noticed' ); need( R().room.mean > 0 && Number.isFinite( R().room.level ), 'the room light was not measured' );
		p.position.set( ...home ); p.updateMatrixWorld( true ); await until( () => ! R().inside(), 4000 ); need( ! R().inside(), 'outside again is not noticed' );

		// 5. weather by itself: the same again for the same seed, sandstorms seldom, snow only where it is cold
		const count = ( c ) => { const n = {}; for ( let h = 0; h < 24 * 200; h += 0.5 ) { const w = X.weatherAt( h, c, 3 ); n[ w ] = ( n[ w ] || 0 ) + 1 / ( 48 * 200 ); } return n; }, city = count( 'city' ), cold = count( 'cold' );
		need( X.weatherAt( 77.3, 'city', 5 ) === X.weatherAt( 77.3, 'city', 5 ) && city.sandstorm > 0.002 && city.sandstorm < 0.03 && ! city.snow && city.rain > 0.03 && cold.snow > 0.05 && ! cold.sandstorm, 'the weather by itself is off: ' + JSON.stringify( { city, cold } ) );

		// 6. without the script nothing is left
		need( vp.renderer.getContext().getError() === 0, 'a graphics error' );
		await run( 'run_js', { script: 'look', code: '1;' } ); await frames( 3 ); const left = vp.scene.children.filter( ( o ) => /^look_/.test( o.name ) ).length, hooks = [ 'ground', 'roof' ].filter( ( n ) => Object.hasOwn( at( n ).material, 'onBeforeCompile' ) || Object.hasOwn( at( n ).material, 'customProgramCacheKey' ) );
		need( ! left && ! hooks.length && ! g.composer, `the look leaves things behind: ${ left } objects, materials of ${ hooks }` ); need( JSON.stringify( vp.toJSON() ) === before, 'the build is not the same as before the look' );
		need( ! errors.length, 'console errors: ' + errors.slice( 0, 2 ).join( ' | ' ) );

	} finally { console.error = ce; }
	return { ok: ! bad.length, problems: bad };

}

/** What a model's scripts do to a look: kept without a name, still there when other scripts are saved, gone with its clock. */
/** Lit rooms after dark: warm lamps look nearly white, a coloured club keeps its colour, the window is dark. */
export async function testRoomLamps() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, T = vp.THREE, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a ), at = ( n ) => vp.scene.getObjectByName( n );
	try {

		await run( 'run_js', { script: 'build', code: BUILD } ); await frames( 3 ); const g = vp.gameApi, R = () => g.look.real(), p = at( 'player' ), home = p.position.toArray(); p.position.set( 0, 0.85, - 6.5 ); p.updateMatrixWorld( true ); await g.look( 'real', { hour: 12, weather: 'clear', quality: 'low' } ); await frames( 3 );
		// after dark with a warm lamp on: the lamp is taken for nearly white and the sky behind the window is dark; outside both are gone
		const pass = () => vp.game.composer.passes.find( ( q ) => q.name === 'RealPass' ), white = () => pass().join.uniforms.white.value, dim = () => at( 'look_sky' ).material.uniforms.dim.value;
		need( Math.abs( white().x - white().z ) < 0.02 && dim() > 0.99, 'a room by day is tinted' );
		const warm = new T.PointLight( '#ffb46b', 4 ); warm.name = 'warm'; warm.position.set( 1.5, 1.6, - 7 ); vp.scene.add( warm ); await g.look( 'real', { hour: 23, weather: 'clear', quality: 'low' } ); await frames( 3 );
		need( R().inside() && white().z > white().x * 1.3 && white().z < white().x * 2.6, `warm lamps stay orange, or turn blue (${ white().toArray().map( ( q ) => q.toFixed( 2 ) ) })` ); need( dim() < 0.6, 'the night sky is bright behind the window of a lit room: ' + dim() );
		for ( const club of [ '#3a5cff', '#ff2bd6', '#ff2010' ] ) { warm.color.set( club ); await g.look( 'real', { hour: 23, weather: 'clear', quality: 'low' } ); await frames( 2 ); need( R().inside() && white().toArray().every( ( q ) => Math.abs( q - 1 ) < 0.06 ), `a room lit in ${ club } loses its colour (${ white().toArray().map( ( q ) => q.toFixed( 2 ) ) })` ); }
		warm.color.set( '#ffb46b' ); await g.look( 'real', { hour: 23, weather: 'clear', quality: 'low' } ); await frames( 2 );
		p.position.set( ...home ); p.updateMatrixWorld( true ); await until( () => ! R().inside(), 4000 ); need( ! R().inside(), 'outside again is not noticed' );
		for ( let i = 0; i < 120; i ++ ) R().tick( 0.1 ); await frames( 3 ); need( Math.abs( white().x - white().z ) < 0.02 && dim() > 0.98, `the room's colours stay on outside (${ white().toArray().map( ( q ) => q.toFixed( 2 ) ) }, ${ dim().toFixed( 2 ) })` ); vp.scene.remove( warm );

	} catch ( e ) { bad.push( String( e.stack || e ).slice( 0, 400 ) ); }
	return { ok: ! bad.length, problems: bad };

}

export async function testRainRoof() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, T = vp.THREE, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	try {

		await run( 'run_js', { script: 'build', code: CLOSED } ); await frames( 3 );
		const g = vp.gameApi, r = vp.renderer, N = 256, rt = new T.WebGLRenderTarget( N, N, { type: T.FloatType } ), shot = ( c ) => { const px = new Float32Array( N * N * 4 ), was = r.getRenderTarget(); r.setRenderTarget( rt ); r.clear(); r.render( vp.scene, c ); r.readRenderTargetPixels( rt, 0, 0, N, N, px ); r.setRenderTarget( was ); return px; };
		await g.look( 'real', { hour: 15, weather: 'rain', quality: 'low' } ); await frames( 5 );
		// how many points of the picture change when the falling things are switched off
		const drops = ( from, to, fov, wide = 1 ) => { const c = new T.PerspectiveCamera( fov, wide, 0.05, 60 ); c.position.set( ...from ); c.up.set( 0, to[ 1 ] - from[ 1 ] > 1 ? 0 : 1, to[ 1 ] - from[ 1 ] > 1 ? 1 : 0 ); c.lookAt( ...to ); c.updateMatrixWorld( true ); const fly = vp.scene.children.filter( ( o ) => o.name === 'look_fly' && o.visible ), a = shot( c ); fly.forEach( ( o ) => { o.visible = false; } ); const b = shot( c ); fly.forEach( ( o ) => { o.visible = true; } ); let n = 0; for ( let i = 0; i < a.length; i += 4 ) if ( Math.abs( a[ i + 1 ] - b[ i + 1 ] ) > 1e-4 ) n ++; return n; };
		let roof = 0, road = 0, sky = 0; for ( let i = 0; i < 90; i ++ ) { g.look.real().tick( 0.13 ); const turn = i * 0.7; roof += drops( [ 0, 1.6, - 6 ], [ 3 * Math.sin( turn ), 3, - 6 + 3 * Math.cos( turn ) ], 75 ); if ( i % 9 ) continue; road += drops( [ 12, 0.13, 14 ], [ 12, 0.13, 2 ], 1.2, 40 ); sky += drops( [ 12, 1.6, 14 ], [ 12, 2.6, 2 ], 50 ); }
		need( sky > 500, 'no rain in the open: ' + sky ); need( roof === 0, `rain comes through a thin ceiling or wall (${ roof } points)` ); window.__rain = { sky, roof, road }; need( road > 50, `the rain stops above the ground (${ road } points)` ); // the rain behind window glass is seen, plain glass or the kind that bends light; without the look the glass is as it was
		const open = drops( [ 12, 1.6, 14 ], [ 12, 1.6, 2 ], 40 );
		// the crown of a palm (cut-out leaves on flat cards) is no roof: it rains under it, and the ground there does not turn black
		const crown = new T.Mesh( new T.PlaneGeometry( 24, 24 ).rotateX( - Math.PI / 2 ), new T.MeshStandardMaterial( { alphaTest: 0.5, side: T.DoubleSide } ) ); crown.name = 'palm_leaves'; crown.position.set( 12, 5, 8 ); vp.scene.add( crown ); await g.look( 'real', { hour: 15, weather: 'rain', quality: 'low' } ); await frames( 3 ); g.look.real().tick( 0.13 );
		const under = drops( [ 12, 1.6, 14 ], [ 12, 1.6, 2 ], 40 ); need( under > open * 0.4, `leaves keep the rain off like a roof (${ under } points, without them ${ open })` ); vp.scene.remove( crown ); await g.look( 'real', { hour: 15, weather: 'rain', quality: 'low' } ); await frames( 3 );
		for ( const [ kind, m ] of [ [ 'plain', new T.MeshStandardMaterial( { transparent: true, opacity: 0.15 } ) ], [ 'bending', new T.MeshPhysicalMaterial( { transmission: 1, roughness: 0 } ) ] ] ) {

			const pane = new T.Mesh( new T.PlaneGeometry( 8, 5 ), m ); pane.name = 'pane'; pane.position.set( 12, 1.6, 12.8 ); vp.scene.add( pane ); await g.look( 'real', { hour: 15, weather: 'rain', quality: 'low' } ); await frames( 3 ); let seen = 0; for ( let i = 0; i < 4; i ++ ) { g.look.real().tick( 0.13 ); seen += drops( [ 12, 1.6, 14 ], [ 12, 1.6, 2 ], 40 ) / 4; }
			need( seen > open * 0.4, `${ kind } glass hides the rain behind it (${ seen } points, without glass ${ open })` ); await g.look( 'golden' ); need( m.depthWrite === true, `${ kind } glass stays changed when the look is gone` ); vp.scene.remove( pane );

		}
		rt.dispose();

	} catch ( e ) { bad.push( String( e.stack || e ).slice( 0, 400 ) ); }
	return { ok: ! bad.length, problems: bad };

}

export async function testRealLookKept() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a ), at = ( n ) => vp.scene.getObjectByName( n );
	await run( 'run_js', { script: 'build', code: BUILD } ); const g = vp.gameApi;
		// a look switched on without a script name is kept, a script saved while playing starts the game again, and a gone look takes its clock along
		const kept = JSON.parse( ( await run( 'run_js', { code: "await game.look( 'real', { hour: 18, weather: 'clear', quality: 'low' } ); print( game.hour() );" } ) ).text ); need( kept.saved_as === 'look' && vp.game.scripts.has( 'look' ), 'a look without a script name is not kept' );
		const DOT = "let d = game.ui.querySelector( '#crosshair' ); if ( ! d ) { d = document.createElement( 'div' ); d.id = 'crosshair'; game.ui.append( d ); } d.style.cssText = 'position:absolute;left:50%;top:50%;width:6px;height:6px;transform:translate(-50%,-50%);display:none'; game.onPlay( () => { d.style.display = 'block'; } );";
		await run( 'run_js', { script: 'dot', code: DOT } ); vp.play( true ); await run( 'run_js', { script: 'dot', code: DOT + ' //2' } ); need( vp.game.playing && document.getElementById( 'crosshair' )?.style.display === 'block', 'a script saved while playing did not get its onPlay' );
		// rain wets the street also when the clock is slowed down or stopped
		for ( const day of [ 2880, 0 ] ) { vp.play( false ); await g.look( 'real', { hour: 18.4, weather: 'clear', day_minutes: day, quality: 'low' } ); vp.play( true ); g.weather( 'rain', 0.1 ); for ( let i = 0; i < 150; i ++ ) g.look.real().tick( 0.1 ); need( g.look.real().S.wet > 0.15, `15 s of rain with a day of ${ day } minutes leave the street dry (${ g.look.real().S.wet.toFixed( 3 ) })` ); }

		// a lamp is known by its model too, and one added after the look lights up as well; it is moved along and counted once
		vp.play( false ); const lights = () => vp.scene.children.filter( ( o ) => o.name === 'look_lamp' && o.isLight );
		await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 22, weather: 'clear', quality: 'low', lamps: 'town/glowpost' } );" } ); need( lights().length === 1 && Math.abs( lights()[ 0 ].position.x - 5 ) < 0.5, 'with a lamp name nobody has, the street lamp that is there stays dark' );
		await run( 'run_js', { script: 'post', code: "if ( ! byName( 'lamp_L1' ) ) { const m = new THREE.Mesh( new THREE.BoxGeometry( 0.15, 5, 0.15 ), new THREE.MeshStandardMaterial() ); m.name = 'lamp_L1'; m.userData.source = 'town/glowpost_2'; m.position.set( 9, 2.5, 5 ); scene.add( m ); }" } );
		need( await until( () => lights().length === 1 && lights()[ 0 ].intensity > 1, 4000 ), 'a lamp added after the look stays dark' ); at( 'lamp_L1' ).position.x = 12; need( await until( () => lights().length === 1 && Math.abs( lights()[ 0 ].position.x - 12 ) < 0.3, 4000 ), 'a moved lamp leaves its light behind' );
		await run( 'run_js', { script: 'dot', code: DOT + ' //3' } ); vp.play( true ); document.getElementById( 'crosshair' ).style.display = 'block';
		// a hidden aim dot is called hidden, not off-centre (a model spent ten rounds centring one)
		const { modeFraming } = await import( '/js/framing-check.js' ), dot = document.getElementById( 'crosshair' ), said = () => modeFraming( vp.THREE, vp.scene, vp.camera, at( 'player' ), 'first-person', document ).problems.filter( ( x ) => /crosshair/i.test( x ) ).join();
		need( said() === '', 'a centred aim dot is complained about: ' + said() ); dot.style.display = 'none'; need( /hidden/.test( said() ) && ! /centre/.test( said() ), 'a hidden aim dot is called: ' + said() );
		need( at( 'look_sky' ) && typeof g.weather === 'function', 'the look is gone after another script was saved' ); vp.play( false ); document.getElementById( 'crosshair' )?.remove();
		const half = JSON.parse( ( await run( 'run_js', { code: "await game.look( 'golden' ); scene.add( new THREE.Group() );" } ) ).text ); need( half.look_not_saved && ! half.saved_as, 'a look inside building code is not mentioned' ); need( g.weather === undefined && g.hour === undefined, 'the clock of a look that is gone still answers' );
		let gone = ''; try { await run( 'run_js', { code: "await game.look( 'nonsense' );" } ); } catch ( x ) { gone = x.message; } need( gone && /real/.test( vp.game.scripts.get( 'look' ) ), 'a wrong look name replaced the good look' );
	return { ok: ! bad.length, problems: bad };

}

export async function testRealLookExport() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	const { buildStandaloneHTML } = await import( '/js/export.js' );
	await run( 'run_js', { script: 'build', code: BUILD } ); await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 20, weather: 'rain', lamps: 'streetlight', quality: 'low' } );" } );
	const html = await buildStandaloneHTML( vp, { title: 'Weather' } ); await run( 'run_js', { script: 'look', code: "await game.look( 'golden' );" } ); need( ! ( await buildStandaloneHTML( vp, { title: 'Plain' } ) ).includes( 'export async function realLook' ), 'a game without the realistic look carries its files' );
	const f = document.createElement( 'iframe' ); f.style.cssText = 'position:fixed;inset:0;width:320px;height:200px;z-index:9999'; f.dataset.panel = '1'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
	try {

		await until( () => f.contentWindow.__game?.state?.composer && f.contentWindow.__game.scene.getObjectByName( 'look_sky' ), 20000 ); const w = f.contentWindow, G = w.__game; need( G?.state?.composer && G.scene.getObjectByName( 'look_sky' ), 'the realistic look is not in the export' );
		if ( G?.api?.weather ) { await frames( 20, w ); need( G.api.weather() === 'rain' && G.scene.children.some( ( o ) => o.name === 'look_fly' && o.visible ), 'no rain in the export' ); const h = G.api.hour(); await frames( 30, w ); need( G.api.hour() > h, 'the clock stands still in the export' ); G.api.weather( 'snow', 0 ); await frames( 5, w ); need( G.api.look.real().S.white > 0.5, 'game.weather does nothing in the export' ); need( G.renderer ? G.renderer.getContext().getError() === 0 : true, 'a graphics error in the export' );
			try { await G.api.quality( 'medium' ); await frames( 5, w ); need( G.api.quality() === 'medium' && G.api.hour() > h && G.api.weather() === 'snow' && localStorage.getItem( 'graphics:Weather' ) === 'medium', 'the player cannot change the graphics in an exported game, or it is not remembered' ); } finally { localStorage.removeItem( 'graphics:Weather' ); } }

	} finally { f.remove(); }
	return { ok: ! bad.length, problems: bad, mb: + ( html.length / 1e6 ).toFixed( 2 ) };

}

/** A small scene, the numbers of the look that is on, and no errors left behind: for the tests of the levels below. */
async function levelTest( steps ) {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a ), at = ( n ) => vp.scene.getObjectByName( n ), errors = [], ce = console.error;
	console.error = ( ...a ) => { errors.push( a.join( ' ' ).slice( 0, 300 ) ); ce( ...a ); };
	try {

		await run( 'run_js', { script: 'build', code: BUILD } ); await frames( 3 ); const g = vp.gameApi, r = vp.renderer, R = () => g.look.real(), pass = ( n ) => vp.game.composer.passes.find( ( p ) => p.name === n ), grade = () => vp.game.composer.passes.at( - 1 ).uniforms;
		const read = () => { const d = pass( 'RealPass' ), s = at( 'look_sun' ).shadow; return { px: s.mapSize.x, area: s.camera.right * 2, dirs: d.shade.defines.DIRS, steps: d.shade.defines.STEPS, march: d.haze.defines.MARCH, rays: d.mirror.defines.RAYS, shade: d.o.shade, bounce: d.o.bounce, scale: vp.game.composer.renderTarget1.width / r.domElement.width, grain: grade().grain.value, bloom: vp.game.composer.passes[ 2 ].strength, vignette: grade().vignette.value }; };
		const look = async ( o ) => { await g.look( 'real', { hour: 17, weather: 'clear', ...o } ); await frames( 3 ); return read(); }, same = ( a, b ) => JSON.stringify( a ) === JSON.stringify( b ), near = ( a, b ) => Math.abs( a - b ) < 0.01;

		await steps( { need, vp, run, at, g, r, R, read, look, same, near } );
		need( r.getContext().getError() === 0, 'a graphics error' ); need( ! errors.length, 'console errors: ' + errors.slice( 0, 2 ).join( ' | ' ) );

	} catch ( e ) { bad.push( String( e.stack || e ).slice( 0, 500 ) ); } finally { console.error = ce; if ( vp.game.playing ) vp.play( false ); }
	return { ok: ! bad.length, problems: bad };

}

/** Low to Ultra: each does more than the one before, high is the look as it always was, and the picture size is kept. */
export const testLevels = () => levelTest( async ( { need, vp, read, look, same, near } ) => {

		// 1. nothing asked for is high, and high is the look as it was before there were levels
		const plain = await look( {} ), high = await look( { quality: 'high' } ); need( same( plain, high ), 'without a quality it is not high' );
		need( high.px === 4096 && high.area === 60 && high.dirs === 8 && high.steps === 6 && high.march === 24 && high.rays === 5 && near( high.shade, 1.7 ) && high.bounce === 1 && near( high.scale, 1 ) && near( high.grain, 0.014 ) && near( high.bloom, 0.16 ) && near( high.vignette, 0.24 ), 'high is not the look as it was: ' + JSON.stringify( high ) );
		const low = await look( { quality: 'low' } ), medium = await look( { quality: 'medium' } ), ultra = await look( { quality: 'ultra' } );
		need( near( low.scale, 0.75 ) && near( ultra.scale, 1.25 ), `the picture size does not follow the level (${ low.scale }, ${ ultra.scale })` );
		for ( const q of [ 'march', 'rays', 'steps' ] ) need( low[ q ] < medium[ q ] && medium[ q ] < high[ q ] && high[ q ] < ultra[ q ], `${ q } is not less on lower levels` );

		// 3. a picture taken by the agent and a new window size keep the level's picture size
		await look( { quality: 'low' } ); vp.capture( { width: 640, height: 400 } ); await frames( 2 ); need( near( read().scale, 0.75 ), 'after a picture the size is ' + read().scale ); window.dispatchEvent( new Event( 'resize' ) ); await frames( 2 ); need( near( read().scale, 0.75 ), 'after a resize the size is ' + read().scale );

} );

/** The kinds of game are different, and a wrong name changes nothing. */
export const testGenres = () => levelTest( async ( { need, vp, g, R, look, same, near } ) => {

		// 2. a kind of game changes the taste, not the hour or the weather; what the script asks for itself wins; names are forgiving, wrong ones change nothing
		const plain = await look( {} ), seen = {}; for ( const n of [ 'shooter', 'open_city', 'adventure', 'horror', 'racing', 'cozy' ] ) { seen[ n ] = await look( { genre: n } ); need( g.hour() === 17 && g.weather() === 'clear', n + ' changes the hour or the weather' ); need( ! same( seen[ n ], plain ), n + ' changes nothing' ); }
		need( new Set( Object.values( seen ).map( ( v ) => JSON.stringify( v ) ) ).size === 6, 'two kinds of game are the same' );
		const mine = await look( { genre: 'Open City', bloom: 0.9, shade: 1 } ); need( near( mine.bloom, 0.9 ) && R().genre === 'open_city', 'the script\'s own number does not win' );
		for ( const [ o, word ] of [ [ { genre: 'soup' }, /horror/ ], [ { quality: 'best' }, /ultra/ ] ] ) { let e = ''; try { await g.look( 'real', o ); } catch ( x ) { e = x.message; } need( word.test( e ), 'a wrong name does not list the names: ' + e ); need( R()?.genre === 'open_city' && vp.game.composer?.passes, 'a wrong name switched the look off' ); }

} );

/** Switched while playing: the clock, the weather and the wet ground go on, and nothing is left on the graphics card. */
export const testLevelSwitch = () => levelTest( async ( { need, vp, run, g, r, R, read, look, near } ) => {

		// 4. switched while playing: the clock, the weather and the wet ground go on, scripts can ask at any moment, Stop puts everything back
		await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 15, weather: 'clear', day_minutes: 4, lamps: 'streetlight' } ); let gone = 0; onFrame( () => { try { game.hour(); game.weather(); } catch { window.__gone = ++ gone; } } );" } ); window.__gone = 0;
		vp.play( true ); await frames( 5 ); g.weather( 'rain', 0 ); await until( () => g.hour() > 15.02 ); const hour = g.hour(), wet = R().S.wet; let e = ''; try { g.quality( 'best' ); } catch ( x ) { e = x.message; } need( /medium/.test( e ), 'game.quality takes any word' );
		await g.quality( 'low' ); await frames( 4 ); need( g.quality() === 'low' && near( read().scale, 0.75 ), 'game.quality did not change the level' ); need( g.hour() >= hour && g.hour() < hour + 0.3 && g.weather() === 'rain' && R().S.wet >= wet - 0.05 && R().S.auto === false, `the clock or the weather started again (${ g.hour() }, ${ g.weather() }, ${ R().S.wet })` );
		need( ! window.__gone, `the clock was missing for ${ window.__gone } frames` ); vp.play( false ); await frames( 4 ); need( g.hour() === 15 && g.weather() === 'clear', `Stop does not put the clock back after a switch (${ g.hour() }, ${ g.weather() })` );

		// 5. ten switches leave no pictures behind on the graphics card
		// A model with every kind of picture among lamps that throw shadows: more pictures than a graphics card reads, if wet streets add theirs
		{ const THREE = vp.THREE, c = document.createElement( 'canvas' ); c.width = c.height = 4; const pic = () => new THREE.CanvasTexture( c ), full = new THREE.Mesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardMaterial( { map: pic(), aoMap: pic(), emissiveMap: pic(), normalMap: pic(), roughnessMap: pic(), metalnessMap: pic(), emissive: 0x111111 } ) ); full.position.set( 1, 0.5, 1 ); full.frustumCulled = false; let drawn = 0; full.onAfterRender = () => { drawn ++; }; vp.scene.add( full );
			const posts = [ 0, 1, 2, 3 ].map( ( i ) => { const m = new THREE.Mesh( new THREE.CylinderGeometry( 0.06, 0.06, 5 ), new THREE.MeshStandardMaterial() ); m.name = 'fullpost_' + i; m.position.set( i * 3 - 4, 2.5, 3 ); vp.scene.add( m ); return m; } );
			const gl = r.getContext(), most = r.capabilities.maxTextures, reads = () => { const p = r.properties.get( full.material ).currentProgram.program; let n = 0; for ( let i = 0; i < gl.getProgramParameter( p, gl.ACTIVE_UNIFORMS ); i ++ ) { const u = gl.getActiveUniform( p, i ); if ( [ gl.SAMPLER_2D, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_CUBE_SHADOW ].includes( u.type ) ) n += u.size; } return n; }; r.capabilities.maxTextures = 16; /* Chrome on Windows; the test's own browser may allow 32 */ await look( { quality: 'high', hour: 22, weather: 'rain', lamps: 'fullpost' } ); await frames( 6 ); await until( () => drawn > 3 && r.properties.get( full.material ).currentProgram ); r.capabilities.maxTextures = most;
			let casters = 0; vp.scene.traverse( ( o ) => { if ( o.isLight && o.castShadow ) casters ++; } ); need( drawn && casters === 5 && reads() <= 16, `a model with six pictures reads ${ reads() } on a card that allows 16 (drawn ${ drawn } times, ${ casters } shadow lights)` ); for ( const m of [ full, ...posts ] ) m.removeFromParent(); }
		await look( { quality: 'high' } ); await frames( 4 ); const before = r.info.memory.textures; for ( let i = 0; i < 5; i ++ ) { await g.quality( 'medium' ); await frames( 3 ); await g.quality( 'high' ); await frames( 3 ); } need( r.info.memory.textures <= before + 2, `ten switches leave ${ r.info.memory.textures - before } pictures on the graphics card` );

} );

/** Lights walk along with the player, and the pause menu has the button. */
export const testLampsAndMenu = () => levelTest( async ( { need, vp, run, at, g, R, look } ) => {

		// 6. more lamps than lights: the lights are at the lamps near the player, go along, and their number stays
		await run( 'run_js', { script: 'row', code: "for ( let i = 0; i < 30; i ++ ) if ( ! byName( 'streetlight_r' + i ) ) { const m = new THREE.Mesh( new THREE.BoxGeometry( 0.15, 5, 0.15 ), new THREE.MeshStandardMaterial() ); m.name = 'streetlight_r' + i; m.position.set( - 8, 2.5, i * 12 ); scene.add( m ); }" } );
		await look( { hour: 22, lamps: 'streetlight', quality: 'low' } ); const lights = () => vp.scene.children.filter( ( o ) => o.name === 'look_lamp' && o.isLight ), p = at( 'player' ), n = lights().length, closest = () => Math.min( ...lights().map( ( l ) => Math.hypot( l.position.x - p.position.x, l.position.z - p.position.z ) ) ); need( n === 6 && closest() < 9, `${ n } lights, the nearest ${ closest() } m away` );
		p.position.z = 300; p.updateMatrixWorld( true ); for ( let i = 0; i < 40; i ++ ) R().tick( 0.1 ); need( lights().length === n && closest() < 10 && lights().every( ( l ) => l.intensity > 1 ), `the lights stay behind: ${ lights().length }, nearest ${ closest() } m` );

		// 7. the pause menu has the button, and it goes round
		await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 15, weather: 'clear' } ); game.shell( { title: 'T', start() {} } ); onFrame( () => { game.actions(); } );" } ); vp.play( true ); await frames( 3 ); const box = () => document.getElementById( 'gshell' ), btn = ( t ) => [ ...( box()?.querySelectorAll( 'button' ) || [] ) ].find( ( b ) => b.textContent.startsWith( t ) );
		btn( 'Play' )?.click(); await frames( 3 ); document.body.dispatchEvent( new KeyboardEvent( 'keydown', { key: 'Escape', bubbles: true } ) ); await until( () => btn( 'Resume' ), 3000 ); need( btn( 'Graphics: High' ), 'no Graphics button in the pause menu' ); btn( 'Graphics' )?.click(); await until( () => btn( 'Graphics: Ultra' ), 25000 ); need( btn( 'Graphics: Ultra' ) && g.quality() === 'ultra', 'the button does not change the level' ); document.body.dispatchEvent( new KeyboardEvent( 'keyup', { key: 'Escape', bubbles: true } ) ); vp.play( false );

} );
