// The live viewport: renderer, camera, orbit controls and the scene the agent builds in.
// Helpers (grid, axes) carry userData.helper = true: they are skipped by get_scene and
// left out of the saved scene JSON, but they stay in `look` images so the model can judge scale.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createViewport( host ) {

	// preserveDrawingBuffer lets `look` read pixels back without a second renderer.
	const renderer = new THREE.WebGLRenderer( { antialias: true, preserveDrawingBuffer: true } );
	renderer.setPixelRatio( Math.min( window.devicePixelRatio || 1, 2 ) );
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	host.prepend( renderer.domElement );

	const scene = new THREE.Scene();
	scene.name = 'Scene';
	scene.background = new THREE.Color( 0x202024 );

	// Soft image-based light so an unlit scene is still readable; the agent can add real lights.
	const pmrem = new THREE.PMREMGenerator( renderer );
	scene.environment = pmrem.fromScene( new RoomEnvironment(), 0.04 ).texture;
	scene.environmentIntensity = 0.6;

	const grid = new THREE.GridHelper( 20, 20, 0x56565c, 0x38383a );
	grid.name = '__grid';
	grid.userData.helper = true;
	scene.add( grid );

	const camera = new THREE.PerspectiveCamera( 50, 1, 0.05, 2000 );
	camera.name = '__camera';
	camera.position.set( 7, 5, 9 );

	const controls = new OrbitControls( camera, renderer.domElement );
	controls.target.set( 0, 0.5, 0 );
	controls.enableDamping = true;
	controls.update();

	function resize() {

		const w = host.clientWidth || 800, h = host.clientHeight || 600;
		renderer.setSize( w, h, false );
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
		if ( ! game.frozen ) for ( const h of hooks ) {

			try { h( now, dt ); } catch ( e ) { hooks.delete( h ); console.error( 'onFrame callback removed after an error: ' + ( e.message || e ) ); }

		}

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
		renderer.render( scene, camera );

	} );

	// Game state for play mode: scripts saved as source (run_js script: "name"), and callbacks.
	const game = { playing: false, frozen: false, frameNo: 0, mode: null, scripts: new Map(), playFns: new Set(), stopFns: new Set(), keys: new Set() };
	window.addEventListener( 'keydown', ( e ) => game.keys.add( e.key.toLowerCase() ) );
	window.addEventListener( 'keyup', ( e ) => game.keys.delete( e.key.toLowerCase() ) );
	window.addEventListener( 'blur', () => game.keys.clear() );

	function play( on ) {

		if ( game.playing === on ) return;
		game.playing = on;
		controls.enabled = ! on;
		for ( const f of [ ...( on ? game.playFns : game.stopFns ) ] ) {

			try { f(); } catch ( e ) { console.error( ( on ? 'onPlay' : 'onStop' ) + ' callback failed: ' + ( e.message || e ) ); }

		}

		if ( ! on ) { game.keys.clear(); game.frozen = false; }

	}

	/** Drop every onFrame / onPlay / onStop callback (objects stay). */
	function resetCallbacks() { hooks.clear(); game.playFns.clear(); game.stopFns.clear(); }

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
	function splitBackdrops( list ) {

		if ( list.length < 2 ) return { keep: list, backdrops: [] };
		const boxes = new Map( list.map( ( o ) => [ o, new THREE.Box3().setFromObject( o ) ] ) );
		const inside = ( o ) => { let b = false; o.traverse( ( m ) => { const mats = [].concat( m.material || [] ); if ( m.isMesh && mats.length && mats.every( ( x ) => x.side === THREE.BackSide ) ) b = true; } ); return b; };
		const backdrops = [];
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
			if ( ( wraps && ( big || inside( o ) ) ) || flat ) { backdrops.push( o ); found = true; }

		}

		}
		const keep = list.filter( ( o ) => ! backdrops.includes( o ) );
		return keep.length ? { keep, backdrops } : { keep: list, backdrops: [] };

	}

	/** Point the camera at everything (or at `objects`), keeping the current view direction. */
	function frame( objects = contentRoots(), { smooth = false } = {} ) {

		// Ground planes would dominate the box: leave them out when anything else exists.
		let pick = objects.filter( ( o ) => ! o.isLight && o.userData.shape !== 'plane' );
		if ( ! pick.length ) pick = objects.filter( ( o ) => ! o.isLight );
		// A sky sphere or dome around the scene would put the camera outside it, looking at one flat colour
		// (shared/agent-core LESSONS #11). Leave such backdrops out of the framing.
		const { keep, backdrops } = splitBackdrops( pick );
		pick = keep;
		const box = new THREE.Box3();
		for ( const o of pick ) box.expandByObject( o );
		if ( box.isEmpty() ) return false;
		lastBackdrops = backdrops.map( ( o ) => o.name || o.type );
		const center = box.getCenter( new THREE.Vector3() );
		const radius = Math.max( box.getSize( new THREE.Vector3() ).length() / 2, 0.5 );
		const dir = camera.position.clone().sub( controls.target ).normalize();
		if ( dir.lengthSq() === 0 ) dir.set( 0.6, 0.45, 0.66 ).normalize();
		const fit = Math.min( camera.fov, camera.fov * camera.aspect ); // fit the narrower side
		const dist = radius / Math.sin( THREE.MathUtils.degToRad( fit / 2 ) ) * 1.1;
		const toPos = center.clone().addScaledVector( dir, dist );
		camera.near = Math.max( dist / 1000, 0.01 );
		camera.far = Math.max( dist * 100, 500 );
		for ( const o of objects ) if ( lastBackdrops.includes( o.name || o.type ) ) camera.far = Math.max( camera.far, new THREE.Box3().setFromObject( o ).getSize( new THREE.Vector3() ).length() * 2 );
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

	/** Render at a fixed size and return a JPEG/PNG data URL. */
	function capture( { width = 1024, height = 640, type = 'image/jpeg', quality = 0.85 } = {} ) {

		finishPops();
		if ( tween ) { camera.position.copy( tween.toPos ); controls.target.copy( tween.toTarget ); tween = null; controls.update(); }

		const size = renderer.getSize( new THREE.Vector2() );
		const pr = renderer.getPixelRatio();
		const aspect = camera.aspect;
		renderer.setPixelRatio( 1 );
		renderer.setSize( width, height, false );
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.render( scene, camera );
		const url = renderer.domElement.toDataURL( type, quality );
		renderer.setPixelRatio( pr );
		renderer.setSize( size.x, size.y, false );
		camera.aspect = aspect;
		camera.updateProjectionMatrix();
		renderer.render( scene, camera );
		return url;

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
		hooks.clear();
		document.getElementById( 'gameUI' )?.replaceChildren();
		play( false );
		game.scripts = new Map();
		game.playFns.clear(); game.stopFns.clear();
		pops.length = 0;
		scene.background = new THREE.Color( 0x202024 );
		scene.fog = null;
		scene.environmentIntensity = 0.6;

	}

	/** Everything needed to put the scene back (for undo). Animations (onFrame) are not kept. */
	function snapshot() {

		finishPops();
		return { json: toJSON(), envIntensity: scene.environmentIntensity, scripts: [ ...game.scripts ] };

	}

	async function restore( snap ) {

		clear();
		game.scripts = new Map( snap.scripts || [] ); // the caller re-runs them (tools.runScripts)
		const loaded = await new THREE.ObjectLoader().parseAsync( snap.json );
		for ( const c of [ ...loaded.children ] ) scene.add( c );
		scene.background = loaded.background || new THREE.Color( 0x202024 );
		scene.fog = loaded.fog || null;
		scene.environmentIntensity = snap.envIntensity ?? 0.6;

	}

	/** scene.toJSON() without the helpers. */
	function toJSON() {

		const helpers = scene.children.filter( ( o ) => o.userData.helper );
		for ( const h of helpers ) scene.remove( h );
		const env = scene.environment;
		scene.environment = null; // a PMREM render target does not serialize
		try {

			return scene.toJSON();

		} finally {

			scene.environment = env;
			for ( const h of helpers ) scene.add( h );

		}

	}

	return { THREE, renderer, scene, camera, controls, mixers, effects, frame, backdrops: () => lastBackdrops, capture, clear, toJSON, contentRoots, onFrame, added, finishPops, snapshot, restore, game, play, resetCallbacks };

}
