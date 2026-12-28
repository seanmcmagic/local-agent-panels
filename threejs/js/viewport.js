// The live viewport: renderer, camera, orbit controls and the scene the agent builds in.
// Helpers (grid, axes) carry userData.helper = true: they are skipped by get_scene and
// left out of the saved scene JSON, but they stay in `look` images so the model can judge scale.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isRuntimeObject } from './addons.js';
import { wholeTurn } from './placement.js';
import { emptyPlace, fillPlace } from './place.js';
import { makeRealPeople } from './real-people.js';
import { matureState } from './mature.js';

// Opt-in WebGPU spike: open the panel with ?renderer=webgpu. WebGL is the default and is not touched by it.
// The Settings switch (saved) or ?renderer=webgpu turns it on; ?renderer=webgl always turns it off.
export const wantsWebGPU = ( saved = false ) => { if ( typeof location === 'undefined' ) return false; const r = new URLSearchParams( location.search ).get( 'renderer' ); return r === 'webgpu' || ( r !== 'webgl' && saved === true ); };

export function createViewport( host, { gpu = null, gpuRenderer = null } = {} ) {

	// preserveDrawingBuffer lets `look` read pixels back without a second renderer.
	const renderer = gpuRenderer || new THREE.WebGLRenderer( { antialias: true, preserveDrawingBuffer: true } );
	renderer.setPixelRatio( Math.min( window.devicePixelRatio || 1, 2 ) );
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	host.prepend( renderer.domElement );

	const scene = new THREE.Scene();
	scene.name = 'Scene';
	scene.background = new THREE.Color( 0x202024 );

	// Soft image-based light so an unlit scene is still readable; the agent can add real lights.
	const pmrem = new ( gpu ? gpu.PMREMGenerator : THREE.PMREMGenerator )( renderer );
	const roomEnv = pmrem.fromScene( new RoomEnvironment(), 0.04 ).texture;
	scene.environment = roomEnv;
	scene.environmentIntensity = 0.6;

	const grid = new THREE.GridHelper( 20, 20, 0x56565c, 0x38383a );
	grid.name = '__grid';
	grid.position.y = - 0.06; // under y = 0, so a ground at y = 0 covers the grid instead of flickering with it (lines need more room than faces: 1 cm still showed through at 30 m, tests/framing.page.js testGridUnderGround)
	grid.userData.helper = true;
	scene.add( grid );

	const camera = new THREE.PerspectiveCamera( 50, 1, 0.05, 2000 );
	camera.name = '__camera';
	camera.position.set( 7, 5, 9 );

	// Game state for play mode: scripts saved as source (run_js script: "name"), and callbacks. composer: post-processing
	// set by a script (game.composer); phys: the Rapier world (game.physics()), stepped only while playing.
	const game = { playing: false, frozen: false, frameNo: 0, mode: null, scripts: new Map(), playFns: new Set(), stopFns: new Set(), keys: new Set(), composer: null, phys: null };

	const controls = new OrbitControls( camera, renderer.domElement );
	controls.target.set( 0, 0.5, 0 );
	controls.enableDamping = true;
	controls.update();

	function resize() {

		const w = host.clientWidth || 800, h = host.clientHeight || 600;
		renderer.setSize( w, h, false );
		game.composer?.setSize?.( w, h );
		camera.aspect = w / h;
		camera.updateProjectionMatrix();

	}

	new ResizeObserver( resize ).observe( host );
	resize();

	const mixers = new Set();
	const hooks = new Set();      // onFrame callbacks from run_js
	const pops = [];              // objects growing in after being added
	const effects = { popIn: false, follow: false };
	let tween = null;             // camera move in progress
	let lastUser = - Infinity;    // when the user last dragged the view
	let followTimer = 0;
	controls.addEventListener( 'start', () => { lastUser = performance.now(); tween = null; } );

	const timer = new THREE.Timer();
	let gameTime = 0;
	renderer.setAnimationLoop( ( t ) => {

		timer.update( t );
		// Live play freezes game time while the model thinks: callbacks and animations only advance
		// during its moves, and `now` is game time, so nothing jumps when time runs again.
		const raw = timer.getDelta();
		game.frameNo ++;
		const dt = game.frozen ? 0 : raw;
		game.dt = dt;
		gameTime += dt;
		const now = gameTime;
		for ( const m of mixers ) m.update( dt );
		if ( ! game.frozen ) api.people?.tick( dt ); // after the clips of this frame (js/people.js)
		if ( game.playing && ! game.frozen && game.phys ) try { game.phys.step( dt ); } catch ( e ) { console.error( 'physics step failed: ' + ( e.message || e ) ); }
		if ( game.playing && ! game.frozen ) try { game.padTick?.(); } catch ( e ) { console.error( 'gamepad: ' + ( e.message || e ) ); } // the pad drives the game's menus
		if ( ! game.frozen ) for ( const h of hooks ) {

			try { h( now, dt ); } catch ( e ) { hooks.delete( h ); console.error( 'onFrame callback removed after an error: ' + ( e.message || e ) ); }

		}

		if ( ! game.frozen ) try { api.realPeople.tick( dt ); } catch ( e ) { console.error( 'realistic people stopped: ' + ( e.message || e ) ); } // after the scripts of this frame (js/real-people.js)
		const ms = performance.now();
		for ( let i = pops.length - 1; i >= 0; i -- ) {

			const p = pops[ i ], k = Math.min( 1, ( ms - p.t0 ) / 350 );
			const e = 1 + 2.2 * Math.pow( k - 1, 3 ) + 1.2 * Math.pow( k - 1, 2 ); // ease-out with a small overshoot
			p.obj.scale.copy( p.scale ).multiplyScalar( Math.max( 0.001, e ) );
			if ( k >= 1 ) { p.obj.scale.copy( p.scale ); pops.splice( i, 1 ); }

		}

		if ( tween && game.playing ) tween = null; // in play mode the game's camera script owns the camera
		if ( tween ) {

			const k = Math.min( 1, ( ms - tween.t0 ) / tween.ms ), e = k * k * ( 3 - 2 * k );
			camera.position.lerpVectors( tween.fromPos, tween.toPos, e );
			controls.target.lerpVectors( tween.fromTarget, tween.toTarget, e );
			if ( k >= 1 ) tween = null;

		}

		// Only while orbiting: update() re-aims the camera at controls.target, which would undo a game's own camera script.
		if ( controls.enabled ) controls.update();
		draw( dt );

	} );

	// Post-processing: a script sets game.composer = an EffectComposer and it draws every frame, in `look` and in exports.
	function draw( dt = 0 ) {

		api.realPeople.near( renderer.domElement.height );
		if ( game.composer ) {

			try { game.composer.render( dt ); return; } catch ( e ) { console.error( 'post-processing turned off after an error: ' + ( e.message || e ) ); game.composer = null; }

		}

		renderer.render( scene, camera );

	}

	// Keys held, for game.key() and play mode.
	window.addEventListener( 'keydown', ( e ) => game.keys.add( e.key.toLowerCase() ) );
	window.addEventListener( 'keyup', ( e ) => game.keys.delete( e.key.toLowerCase() ) );
	window.addEventListener( 'blur', () => game.keys.clear() );

	// Where every object stood when Play started. Stop puts them back, and an export always uses these places: a test run
	// must not change the game (a hero that a playtest walked off the map stayed there, and shipped that way).
	const pose = ( o ) => [ o.position.clone(), o.rotation.clone(), o.scale.clone(), o.visible ];
	const poses = () => { const m = new Map(); for ( const r of scene.children ) if ( ! r.userData.helper && ! isRuntimeObject( r ) ) r.traverse( ( o ) => m.set( o, pose( o ) ) ); return m; };
	const setPoses = ( m ) => { for ( const [ o, [ p, q, s, v ] ] of m || [] ) { o.position.copy( p ); o.rotation.copy( q ); o.scale.copy( s ); o.visible = v; if ( o.matrixAutoUpdate ) o.updateMatrix(); } };
	let startPoses = null;
	/** An edit made with a tool while the game runs is meant to stay. */
	function keepPose( o, a ) { if ( startPoses?.has( o ) ) { if ( a.position || a.rotation || a.scale != null || a.on_ground || a.parent ) startPoses.set( o, pose( o ) ); if ( a.visible != null ) startPoses.get( o )[ 3 ] = o.visible; } }
	/** Run f with everything where it was before Play. */
	function atStart( f ) { if ( ! startPoses ) return f(); const now = poses(); setPoses( startPoses ); try { return f(); } finally { setPoses( now ); } }

	function play( on ) {

		if ( game.playing === on ) return;
		if ( on ) { finishPops(); scene.traverse( wholeTurn ); startPoses = poses(); }
		game.playing = on;
		controls.enabled = ! on;
		game.phys?.play( on );
		for ( const f of [ ...( on ? game.playFns : game.stopFns ) ] ) {

			try { f(); } catch ( e ) { console.error( ( on ? 'onPlay' : 'onStop' ) + ' callback failed: ' + ( e.message || e ) ); }

		}

		if ( ! on ) { setPoses( startPoses ); startPoses = null; api.people?.stop(); api.stopActors?.(); game.keys.clear(); game.frozen = false; document.querySelectorAll( '.pad-sel' ).forEach( ( e ) => e.classList.remove( 'pad-sel' ) ); }

	}

	/** Drop every onFrame / onPlay / onStop callback (objects stay). */
	function resetCallbacks() { hooks.clear(); game.playFns.clear(); game.stopFns.clear(); dropRuntime(); }

	/** Scripts rebuild post-processing and physics bodies when they run again. */
	function dropRuntime() {

		game.composer?.dispose?.();
		game.composer = null;
		game.phys?.reset();
		game.resetStarter?.(); // game.look and game.shell (js/starter.js)
		api.people?.clear();

	}

	function onFrame( fn ) {

		if ( typeof fn !== 'function' ) throw new Error( 'onFrame needs a function (t, dt) => { ... }' );
		hooks.add( fn );
		return () => hooks.delete( fn );

	}

	function finishPops() {

		for ( const p of pops ) p.obj.scale.copy( p.scale );
		pops.length = 0;

	}

	/** Called by the tools for every new top-level object: grow it in and keep it in view. */
	function added( o ) {

		if ( effects.popIn && ! o.isLight && o.parent ) {

			// A part of a group that is itself still growing would double up: skip it.
			if ( ! pops.some( ( p ) => p.obj === o ) ) { pops.push( { obj: o, scale: o.scale.clone(), t0: performance.now() } ); o.scale.multiplyScalar( 0.001 ); }

		}

		if ( effects.follow ) {

			clearTimeout( followTimer );
			followTimer = setTimeout( () => { if ( performance.now() - lastUser > 5000 ) frame( undefined, { smooth: true } ); }, 120 );

		}

	}

	/** Objects the agent made (everything except helpers and the scene itself). */
	function contentRoots() {

		return scene.children.filter( ( o ) => ! o.userData.helper );

	}

	/**
	 * Split framing candidates into the scene and its backdrops. A backdrop is drawn from the inside (BackSide), or
	 * is far bigger than everything else (8x the diagonal) and wraps around it, or is a flat sea or ground 2x wider than the rest.
	 */
	let lastBackdrops = [];
	/** The box of the solid parts: light beams, glows and other faint see-through unlit meshes would make it far too big. */
	function solidBox( objects ) {

		const faint = ( m ) => [].concat( m.material || [] ).every( ( x ) => x && ( x.isMeshBasicMaterial || x.isShaderMaterial || x.isSpriteMaterial ) && x.transparent && x.opacity < 0.6 );
		const box = new THREE.Box3(), all = new THREE.Box3();
		for ( const o of objects ) {

			all.expandByObject( o );
			o.updateWorldMatrix( true, true );
			o.traverse( ( m ) => { if ( ( m.isMesh || m.isSprite || m.isPoints || m.isLine ) && m.visible && ! faint( m ) ) box.expandByObject( m, false ); } );

		}
		return box.isEmpty() ? all : box;

	}

	function splitBackdrops( list ) {

		if ( list.length < 2 ) return { keep: list, backdrops: [] };
		const boxes = new Map( list.map( ( o ) => [ o, new THREE.Box3().setFromObject( o ) ] ) );
		const inside = ( o ) => { let b = false; o.traverse( ( m ) => { const mats = [].concat( m.material || [] ); if ( m.isMesh && mats.length && mats.every( ( x ) => x.side === THREE.BackSide ) ) b = true; } ); return b; };
		const backdrops = [];
		let keep = list;
		// The size of everything else, leaving out flat seas and grounds (those are judged on their own below).
		const isFlat = ( b ) => { const s = b.getSize( new THREE.Vector3() ); return s.y <= 0.02 * Math.max( s.x, s.z ); };
		const solidRest = ( o, among ) => { const r = new THREE.Box3(); for ( const p of among ) if ( p !== o && ! backdrops.includes( p ) && ! boxes.get( p ).isEmpty() && ! isFlat( boxes.get( p ) ) ) r.union( boxes.get( p ) ); return r; };
		// Both passes again until nothing changes: a far sun disc hides how big the sea is, a sky sphere hides the sun.
		for ( let changed = true; changed; ) {

		changed = false;
		for ( let found = true; found; ) { // again after each find: a sky sphere hides how big the sea is

		found = false;
		for ( const o of list ) {

			if ( backdrops.includes( o ) ) continue;
			const ob = boxes.get( o );
			if ( ob.isEmpty() ) continue;
			const rest = new THREE.Box3();
			for ( const p of list ) if ( p !== o && ! backdrops.includes( p ) && ! boxes.get( p ).isEmpty() ) rest.union( boxes.get( p ) );
			if ( rest.isEmpty() ) continue;
			const size = ob.getSize( new THREE.Vector3() ), restSize = rest.getSize( new THREE.Vector3() ).length();
			const wraps = ob.containsBox( rest );
			const big = size.length() >= 8 * Math.max( restSize, 0.01 );
			// a sea or ground made in code (no "plane" tag): flat and far wider than the rest
			const flat = size.y <= 0.02 * Math.max( size.x, size.z ) && Math.max( size.x, size.z ) >= 2 * Math.max( restSize, 0.01 );
			// a sky sphere seen from inside: wrapping the rest, or (half-domes, a sea poking out) at least as big as it
			const solid = solidRest( o, list ), solidSize = solid.isEmpty() ? restSize : solid.getSize( new THREE.Vector3() ).length();
			const sky = inside( o ) && size.length() >= solidSize;
			if ( ( wraps && ( big || inside( o ) ) ) || sky || flat ) { backdrops.push( o ); found = true; changed = true; }

		}

		}
		keep = list.filter( ( o ) => ! backdrops.includes( o ) );
		// Sky decoration far from the scene (a sun or moon disc, a glow sprite 200 m out, unlit or fog-free) would pull
		// the camera out past the sky dome, which then shows as one coloured disc. Leave it out too.
		const unlit = ( o ) => { let n = 0, u = 0; o.traverse( ( m ) => { for ( const x of [].concat( m.material || [] ) ) { n ++; if ( x.isMeshBasicMaterial || x.isShaderMaterial || x.isSpriteMaterial || x.fog === false ) u ++; } } ); return n > 0 && u === n; };
		for ( let found = keep.length > 1; found; ) {

			found = false;
			for ( const o of keep ) {

				const ob = boxes.get( o );
				if ( ob.isEmpty() || ! unlit( o ) ) continue;
				// measured from the lit, solid scene: a sun disc and its glow sprite must not vouch for each other
				const rest = solidRest( o, keep.filter( ( p ) => ! unlit( p ) ) );
				if ( rest.isEmpty() ) continue;
				const restSize = rest.getSize( new THREE.Vector3() ).length();
				const own = ob.getSize( new THREE.Vector3() ).length();
				if ( rest.distanceToPoint( ob.getCenter( new THREE.Vector3() ) ) > Math.max( 1.5 * restSize, 3 * own ) ) {

					backdrops.push( o ); keep = keep.filter( ( k ) => k !== o ); found = keep.length > 1; changed = true; break;

				}

			}

		}

		}
		return keep.length ? { keep, backdrops } : { keep: list, backdrops: [] };

	}

	/**
	 * An InstancedMesh that draws more copies than it has room for reads places that do not exist: its box turns into
	 * NaN, and framing it then blanks the whole view (measured: 194 floor seams in a mesh made for 96). Draw only the
	 * copies there is room for. Returns what was wrong, for the model.
	 */
	function fixInstances() {

		const said = [];
		scene.traverse( ( o ) => {

			if ( ! o.isInstancedMesh || o.count <= o.instanceMatrix.count ) return;
			said.push( `${ o.name || 'an InstancedMesh' } asks for ${ o.count } copies but was made for ${ o.instanceMatrix.count }, so the last ${ o.count - o.instanceMatrix.count } are missing. Make it again with new THREE.InstancedMesh( geometry, material, ${ o.count } ).` );
			o.count = o.instanceMatrix.count; o.boundingBox = null; o.boundingSphere = null;

		} );
		return said;

	}

	/** Point the camera at everything (or at `objects`), keeping the current view direction. */
	function frame( objects = contentRoots(), { smooth = false } = {} ) {

		fixInstances();
		// One object whose size or place is not a number would put the camera at NaN, and then nothing is drawn at all.
		objects = objects.filter( ( o ) => { const b = new THREE.Box3().setFromObject( o ); return ! [ ...b.min.toArray(), ...b.max.toArray() ].some( Number.isNaN ); } );

		// Ground planes would dominate the box: leave them out when anything else exists.
		let pick = objects.filter( ( o ) => ! o.isLight && o.userData.shape !== 'plane' );
		if ( ! pick.length ) pick = objects.filter( ( o ) => ! o.isLight );
		// A sky sphere or dome around the scene would put the camera outside it, looking at one flat colour
		// (shared/agent-core LESSONS #11). Leave such backdrops out of the framing.
		// Sky and Water add-ons are backdrops by definition: frame what stands in front of them, or keep the camera.
		const runtime = pick.filter( isRuntimeObject );
		const { keep, backdrops } = splitBackdrops( pick.filter( ( o ) => ! isRuntimeObject( o ) ) );
		backdrops.push( ...runtime );
		pick = keep;
		if ( ! pick.length && runtime.length ) { lastBackdrops = runtime.map( ( o ) => o.name || o.type ); return false; }
		// A sea or ground far wider than everything standing on it would leave the subject a speck in the middle:
		// frame what stands on it (measured: an 80 m sea box under a 40 m village).
		for ( let i = 0; i < 2 && pick.length > 3; i ++ ) {

			const span = ( l ) => { const s = solidBox( l ).getSize( new THREE.Vector3() ); return Math.max( s.x, s.z ); };
			const widest = pick.reduce( ( a, b ) => ( span( [ b ] ) > span( [ a ] ) ? b : a ) ), rest = pick.filter( ( o ) => o !== widest );
			if ( span( rest ) < span( pick ) * 0.7 ) pick = rest; else break;

		}
		const box = solidBox( pick );
		if ( box.isEmpty() ) return false;
		lastBackdrops = backdrops.map( ( o ) => o.name || o.type );
		const center = box.getCenter( new THREE.Vector3() );
		const radius = Math.max( box.getSize( new THREE.Vector3() ).length() / 2, 0.5 );
		const dir = camera.position.clone().sub( controls.target ).normalize();
		if ( dir.lengthSq() === 0 ) dir.set( 0.6, 0.45, 0.66 ).normalize();
		// after a low hero shot the view points slightly up: framing along it would put the camera under the ground or sea
		if ( dir.y < 0.15 ) { dir.y = 0.15; dir.normalize(); }
		const fit = Math.min( camera.fov, camera.fov * camera.aspect ); // fit the narrower side
		const dist = radius / Math.sin( THREE.MathUtils.degToRad( fit / 2 ) ) * 1.1;
		let toPos = center.clone().addScaledVector( dir, dist );
		// Fog: stay close enough that the subject is not lost in it (an orange haze over everything).
		const fog = scene.fog, fogMax = fog && fog.isFog ? fog.near + ( fog.far - fog.near ) * 0.35 : fog && fog.isFogExp2 && fog.density > 0 ? 0.5 / fog.density : Infinity;
		if ( dist > fogMax ) toPos = center.clone().addScaledVector( dir, Math.max( fogMax, radius * 0.6 ) );
		// Never frame from outside a sky sphere: move in until the camera is well inside it.
		for ( const o of backdrops ) {

			let inner = false; o.traverse( ( m ) => { if ( m.isMesh && [].concat( m.material || [] ).every( ( x ) => x && x.side === THREE.BackSide ) ) inner = true; } );
			if ( ! inner || ! o.isMesh || ! o.geometry ) continue;
			const g = o.geometry, ws = o.getWorldScale( new THREE.Vector3() );
			const r = ( g.parameters && g.parameters.radius ) || ( g.boundingSphere || ( g.computeBoundingSphere(), g.boundingSphere ) ).radius;
			const c = o.getWorldPosition( new THREE.Vector3() ), R = r * Math.min( ws.x, ws.y, ws.z ) * 0.85;
			let d = toPos.distanceTo( center );
			while ( d > 0.5 && toPos.distanceTo( c ) > R ) { d *= 0.9; toPos = center.clone().addScaledVector( dir, d ); }

		}
		camera.near = Math.max( dist / 1000, 0.01 );
		camera.far = Math.max( dist * 100, 500 );
		for ( const o of objects ) if ( lastBackdrops.includes( o.name || o.type ) ) camera.far = Math.max( camera.far, new THREE.Box3().setFromObject( o ).getSize( new THREE.Vector3() ).length() * 2 );
		if ( scene.children.some( ( o ) => o.userData.map ) ) { camera.near = 0.1; camera.far = 14000; } // a real place with hills to the horizon has a range of its own
		camera.updateProjectionMatrix();
		if ( smooth ) {

			tween = { t0: performance.now(), ms: 900, fromPos: camera.position.clone(), toPos, fromTarget: controls.target.clone(), toTarget: center };
			return true;

		}

		tween = null;
		controls.target.copy( center );
		camera.position.copy( toPos );
		controls.update();
		return true;

	}

	/**
	 * How the subject (everything but lights, ground planes and backdrops) sits in the current picture:
	 * share = the part of the picture its bounding box covers (0 to 1); fog_hides = the camera is so far away
	 * that the scene's fog swallows it. look turns these into warnings.
	 */
	function subjectView() {

		const roots = contentRoots().filter( ( o ) => ! o.isLight && o.userData.shape !== 'plane' && ! isRuntimeObject( o ) );
		const { keep } = splitBackdrops( roots );
		const box = solidBox( keep );
		if ( box.isEmpty() ) return null;
		camera.updateMatrixWorld();
		const xs = [], ys = [];
		let front = 0;
		for ( let i = 0; i < 8; i ++ ) {

			const p = new THREE.Vector3( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).project( camera );
			if ( p.z < 1 ) front ++;
			xs.push( Math.max( - 1, Math.min( 1, p.x ) ) ); ys.push( Math.max( - 1, Math.min( 1, p.y ) ) );

		}
		const share = front ? ( Math.max( ...xs ) - Math.min( ...xs ) ) / 2 * ( Math.max( ...ys ) - Math.min( ...ys ) ) / 2 : 0;
		const distance = camera.position.distanceTo( box.getCenter( new THREE.Vector3() ) );
		const fog = scene.fog;
		const fog_hides = !! fog && ( fog.isFog ? distance > fog.near + ( fog.far - fog.near ) * 0.5 : fog.isFogExp2 ? fog.density * distance > 0.7 : false );
		return { share: + share.toFixed( 3 ), distance: + distance.toFixed( 1 ), fog_hides };

	}

	/** Render at a fixed size and return a JPEG/PNG data URL. */
	function capture( { width = 1024, height = 640, type = 'image/jpeg', quality = 0.85 } = {} ) {

		finishPops();
		if ( tween ) { camera.position.copy( tween.toPos ); controls.target.copy( tween.toTarget ); tween = null; controls.update(); }

		const size = renderer.getSize( new THREE.Vector2() );
		const pr = renderer.getPixelRatio();
		const aspect = camera.aspect;
		renderer.setPixelRatio( 1 );
		renderer.setSize( width, height, false );
		game.composer?.setPixelRatio?.( 1 );
		game.composer?.setSize?.( width, height );
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		draw();
		const url = renderer.domElement.toDataURL( type, quality );
		renderer.setPixelRatio( pr );
		renderer.setSize( size.x, size.y, false );
		game.composer?.setPixelRatio?.( pr );
		game.composer?.setSize?.( size.x, size.y );
		camera.aspect = aspect;
		camera.updateProjectionMatrix();
		draw();
		return url;

	}

	/**
	 * Several views in one picture (a contact sheet), so a model with one image slot sees more than one angle.
	 * tiles: [ { x, y, w, h, label?, position?, target? } ] in pixels of the sheet; a tile without position uses the camera as it is.
	 * The camera, the controls and the canvas size are put back afterwards.
	 */
	function captureViews( tiles, { width = 896, height = 746, type = 'image/jpeg', quality = 0.85 } = {} ) {

		finishPops();
		if ( tween ) { camera.position.copy( tween.toPos ); controls.target.copy( tween.toTarget ); tween = null; controls.update(); }
		const sheet = document.createElement( 'canvas' ); sheet.width = width; sheet.height = height;
		const ctx = sheet.getContext( '2d' ); ctx.fillStyle = '#111'; ctx.fillRect( 0, 0, width, height );
		const size = renderer.getSize( new THREE.Vector2() ), pr = renderer.getPixelRatio(), aspect = camera.aspect;
		const pos = camera.position.clone(), quat = camera.quaternion.clone();
		renderer.setPixelRatio( 1 ); game.composer?.setPixelRatio?.( 1 );
		for ( const t of tiles ) {

			camera.position.copy( pos ); camera.quaternion.copy( quat );
			if ( t.position ) { camera.position.fromArray( t.position ); camera.lookAt( new THREE.Vector3().fromArray( t.target || [ 0, 0, 0 ] ) ); }
			renderer.setSize( t.w, t.h, false ); game.composer?.setSize?.( t.w, t.h );
			camera.aspect = t.w / t.h; camera.updateProjectionMatrix(); camera.updateMatrixWorld( true );
			draw();
			ctx.drawImage( renderer.domElement, t.x, t.y, t.w, t.h ); // straight after the render, while the frame is still in the canvas
			if ( t.label ) {

				ctx.font = '600 13px system-ui, sans-serif'; const tw = ctx.measureText( t.label ).width;
				ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect( t.x, t.y, tw + 12, 20 );
				ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText( t.label, t.x + 6, t.y + 10 );

			}

		}
		camera.position.copy( pos ); camera.quaternion.copy( quat );
		renderer.setPixelRatio( pr ); renderer.setSize( size.x, size.y, false );
		game.composer?.setPixelRatio?.( pr ); game.composer?.setSize?.( size.x, size.y );
		camera.aspect = aspect; camera.updateProjectionMatrix(); camera.updateMatrixWorld( true );
		controls.update();
		draw();
		return sheet.toDataURL( type, quality );

	}

	/** Remove everything the agent made, disposing GPU memory. */
	function clear() {

		for ( const o of contentRoots() ) {

			o.traverse( ( c ) => {

				c.geometry?.dispose?.();
				for ( const m of [ c.material ].flat() ) m?.dispose?.();

			} );
			scene.remove( o );

		}

		mixers.clear();
		api.actors?.clear(); api.cast?.clear();
		hooks.clear();
		document.getElementById( 'gameUI' )?.replaceChildren();
		play( false );
		game.scripts = new Map(); game.drafts = null;
		game.playFns.clear(); game.stopFns.clear();
		pops.length = 0;
		scene.background = new THREE.Color( 0x202024 );
		scene.fog = null;
		scene.environmentIntensity = 0.6;
		scene.environment = roomEnv;
		renderer.toneMapping = THREE.NoToneMapping;
		renderer.toneMappingExposure = 1;
		dropRuntime();

	}

	/** Everything needed to put the scene back (for undo). Animations (onFrame) are not kept. */
	function snapshot() {

		finishPops();
		// MetaHumans are kept as they are, not copied: one is tens of MB as text, and a copy is made before every message.
		const kept = scene.children.filter( ( o ) => { let m = false; o.traverse( ( c ) => { if ( c.userData.metahuman ) m = true; } ); return m; } );
		const people = kept.map( ( o ) => ( { o, name: o.name, visible: o.visible, position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone(), look: api.personState?.( o ) } ) );
		for ( const o of kept ) scene.remove( o );
		try { return { json: toJSON(), people, envIntensity: scene.environmentIntensity, scripts: [ ...game.scripts ] }; } finally { for ( const o of kept ) scene.add( o ); }

	}

	async function restore( snap ) {

		clear();
		game.drafts = null; game.scripts = new Map( snap.scripts || [] ); // the caller re-runs them (tools.runScripts)
		const loaded = await new THREE.ObjectLoader().parseAsync( snap.json ); fillPlace( THREE, loaded ); loaded.traverse( wholeTurn );
		for ( const c of [ ...loaded.children ] ) scene.add( c );
		api.realPeople.refill(); await api.realPeople.done().catch( ( e ) => console.error( e.message ) ); // realistic people are saved as settings and made again
		for ( const { o, name, visible, position, quaternion, scale, look } of snap.people || [] ) { Object.assign( o, { name, visible } ); o.position.copy( position ); o.quaternion.copy( quaternion ); wholeTurn( o ); o.scale.copy( scale ); scene.add( o ); await api.setPersonState?.( o, look ); }
		scene.background = loaded.background || new THREE.Color( 0x202024 );
		scene.fog = loaded.fog || null;
		scene.environmentIntensity = snap.envIntensity ?? 0.6;

	}

	/** scene.toJSON() without the helpers. */
	function toJSON() {

		// Helpers and runtime objects (Sky, Water, Reflector, Lensflare: render targets and shaders that do not
		// serialize) stay out; the game scripts that made them build them again.
		const helpers = scene.children.filter( ( o ) => o.userData.helper || isRuntimeObject( o ) );
		for ( const h of helpers ) scene.remove( h );
		const bodies = api.realPeople.empty(), putBack = emptyPlace( scene ); // a real place is saved as map data and built again
		const env = scene.environment, bg = scene.background;
		scene.environment = null; // a PMREM render target does not serialize
		if ( bg && bg.isRenderTargetTexture ) scene.background = null; // a render-target background (from a Sky) neither
		// Add-on geometries (TextGeometry, RoundedBoxGeometry, ...) are not known to ObjectLoader: save their triangles.
		const swapped = [];
		scene.traverse( ( o ) => {

			if ( o.geometry && o.geometry.parameters && typeof THREE[ o.geometry.type ] !== 'function' ) {

				swapped.push( [ o, o.geometry ] );
				o.geometry = new THREE.BufferGeometry().copy( o.geometry );

			}

		} );
		// userData that cannot be saved (RapierPhysics keeps its body and collider there): save only the plain values.
		// userData.physics is left out too: bodies are made again by the scripts, and a saved mark would make a script's
		// "if (!obj.userData.physics) physics.dynamic(obj)" skip them after undo or in the export.
		const datas = [];
		scene.traverse( ( o ) => {

			if ( o.userData && 'physics' in o.userData ) { datas.push( [ o, o.userData ] ); const { physics, ...rest } = o.userData; o.userData = rest; return; }
			try { JSON.stringify( o.userData ); } catch {

				datas.push( [ o, o.userData ] );
				const plain = {};
				for ( const [ k, v ] of Object.entries( o.userData ) ) { try { JSON.stringify( v ); plain[ k ] = v; } catch {} }
				o.userData = plain;

			}

		} );
		try {

			return scene.toJSON();

		} finally {

			putBack(); bodies();
			for ( const [ o, d ] of datas ) o.userData = d;
			for ( const [ o, g ] of swapped ) { o.geometry.dispose(); o.geometry = g; }
			scene.environment = env;
			scene.background = bg;
			for ( const h of helpers ) scene.add( h );

		}

	}

	const api = { THREE, renderer, scene, camera, controls, mixers, effects, frame, backdrops: () => lastBackdrops, subjectView, capture, captureViews, clear, toJSON, contentRoots, fixInstances, onFrame, added, finishPops, snapshot, restore, game, play, atStart, keepPose, resetCallbacks };
	api.realPeople = makeRealPeople( scene, { camera, adultOnly: () => matureState.on } );
	return api;

}
