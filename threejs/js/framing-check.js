// Camera checks for games: is the hero framed the way the game's mode needs (js/modes.js)?
// Third person: skills/third-person-camera.md. Other modes: skills/mode-*.md.
// Self-contained on purpose: no imports, so the harness can also inject it into an exported game page.
//
//   heroFraming( THREE, scene, camera, hero ) -> { ok, problems: [...plain sentences], height_frac, center, visible_frac, ... }
//   modeFraming( THREE, scene, camera, hero, mode, doc ) -> the same, with the rules of that mode
//
// Fails when the hero fills less than MIN_HEIGHT of the frame height (too far away), more than MAX_HEIGHT
// (the camera is in their face), sits outside the central area, is mostly off-screen, or is hidden behind geometry.

export const FRAMING = {
	MIN_HEIGHT: 0.08,      // hero box height / frame height
	MAX_HEIGHT: 0.6,
	MAX_X: 0.25,           // hero centre: at most 25% of the frame width from the middle
	MIN_Y: 0.3, MAX_Y: 0.8, // hero centre: between 30% and 80% down from the top (the lower-middle area)
	MIN_VISIBLE: 0.8,      // share of the hero's screen box that is inside the frame
};

/** The player object: userData.player, else a name like player / hero / character / avatar. */
export function findHero( scene ) {

	let byFlag = null, byName = null;
	scene.traverse( ( o ) => {

		if ( ! byFlag && o.userData?.player ) byFlag = o;
		if ( ! byName && /^(player|hero|character|avatar)(_?root|_?group)?$/i.test( o.name || '' ) ) byName = o;

	} );
	return byFlag || byName;

}

export function heroFraming( THREE, scene, camera, hero, limits = FRAMING ) {

	if ( ! hero ) return { ok: false, hero: null, problems: [ 'No hero found: name the player object "player" (or set userData.player = true) so the camera check can find it.' ] };
	scene.updateMatrixWorld( true );
	camera.updateMatrixWorld( true );
	const box = new THREE.Box3().setFromObject( hero );
	if ( box.isEmpty() ) return { ok: false, hero: hero.name, problems: [ `The hero "${ hero.name }" has no visible meshes.` ] };

	const problems = [];
	const toCam = new THREE.Vector3(), corners = [];
	for ( const x of [ box.min.x, box.max.x ] ) for ( const y of [ box.min.y, box.max.y ] ) for ( const z of [ box.min.z, box.max.z ] ) corners.push( new THREE.Vector3( x, y, z ) );
	const camSpace = corners.map( ( c ) => c.clone().applyMatrix4( camera.matrixWorldInverse ) );
	const behind = camSpace.filter( ( c ) => c.z > - camera.near ).length;
	const inside = box.containsPoint( camera.getWorldPosition( toCam ) );
	const centre = box.getCenter( new THREE.Vector3() );
	const dist = +camera.getWorldPosition( new THREE.Vector3() ).distanceTo( centre ).toFixed( 2 );
	if ( inside ) problems.push( `The camera is inside the hero "${ hero.name }".` );
	else if ( behind === 8 ) problems.push( `The hero "${ hero.name }" is behind the camera.` );
	else if ( behind > 0 ) problems.push( `The camera is so close that part of the hero "${ hero.name }" is behind it (${ dist } m away).` );

	// Screen box from the corners in front of the camera (NDC -1..1), then as fractions of the frame.
	const ndc = corners.map( ( c ) => c.clone().project( camera ) ).filter( ( _, i ) => camSpace[ i ].z < - camera.near );
	const r1 = ( p ) => p.toArray().map( ( n ) => + n.toFixed( 1 ) );
	let result = { ok: false, hero: hero.name, distance_m: dist, camera_at: r1( camera.getWorldPosition( new THREE.Vector3() ) ), hero_at: r1( centre ), looking: r1( camera.getWorldDirection( new THREE.Vector3() ) ) };
	if ( ndc.length && ! inside ) {

		const xs = ndc.map( ( p ) => p.x ), ys = ndc.map( ( p ) => p.y );
		const x0 = Math.min( ...xs ), x1 = Math.max( ...xs ), y0 = Math.min( ...ys ), y1 = Math.max( ...ys );
		const height = limits.MAX_DIM ? Math.max( ( y1 - y0 ) / 2, ( x1 - x0 ) / 2 ) : ( y1 - y0 ) / 2;
		const c = centre.clone().project( camera );
		const cx = ( c.x + 1 ) / 2, cy = ( 1 - c.y ) / 2; // 0..1, from the left and from the top
		const clip = ( v ) => Math.max( - 1, Math.min( 1, v ) );
		const area = ( x1 - x0 ) * ( y1 - y0 );
		const visible = area > 0 ? ( ( clip( x1 ) - clip( x0 ) ) * ( clip( y1 ) - clip( y0 ) ) ) / area : 0;
		Object.assign( result, { height_frac: + height.toFixed( 3 ), center: [ + cx.toFixed( 2 ), + cy.toFixed( 2 ) ], visible_frac: + Math.max( 0, visible ).toFixed( 2 ) } );
		const pct = ( v ) => Math.round( v * 100 ) + '%';
		const what = limits.MAX_DIM ? 'size' : 'height';
		if ( height < limits.MIN_HEIGHT ) problems.push( `The hero fills only ${ pct( height ) } of the frame ${ what } (needs at least ${ pct( limits.MIN_HEIGHT ) }): bring the camera closer or narrow the field of view.` );
		if ( height > limits.MAX_HEIGHT ) problems.push( `The hero fills ${ pct( height ) } of the frame ${ what } (at most ${ pct( limits.MAX_HEIGHT ) }): the camera is too close.` );
		if ( Math.abs( cx - 0.5 ) > limits.MAX_X ) problems.push( `The hero's centre is ${ pct( cx ) } across the frame: keep it within ${ pct( 0.5 - limits.MAX_X ) }-${ pct( 0.5 + limits.MAX_X ) }.` );
		if ( cy < limits.MIN_Y || cy > limits.MAX_Y ) problems.push( `The hero's centre is ${ pct( cy ) } down the frame: keep it between ${ pct( limits.MIN_Y ) } and ${ pct( limits.MAX_Y ) } (aim the camera at a point above and ahead of the hero).` );
		if ( visible < limits.MIN_VISIBLE ) problems.push( `Only ${ pct( Math.max( 0, visible ) ) } of the hero is on screen.` );

	}

	// Occlusion: rays from the camera to five points on the hero; hidden if most hit something else first.
	const heroMeshes = new Set(); hero.traverse( ( o ) => heroMeshes.add( o ) );
	const size = box.getSize( new THREE.Vector3() ), heroDiag = size.length();
	// Only scenery bigger than the hero counts (walls, buildings): an enemy walking past is not a camera fault.
	const shown = ( o ) => { for ( ; o; o = o.parent ) if ( ! o.visible ) return false; return true; }; // in a hidden group is hidden too
	const leafy = ( o ) => { for ( ; o && o !== scene; o = o.parent ) if ( /tree|palm|bush|hedge|leaf|leaves|foliage/i.test( o.name ) ) return true; return false; }; // walking past a tree is no camera fault
	const blockers = []; scene.traverse( ( o ) => { if ( o.isMesh && shown( o ) && ! leafy( o ) && ! heroMeshes.has( o ) && ! o.material?.transparent && new THREE.Box3().setFromObject( o ).getSize( new THREE.Vector3() ).length() > 1.5 * heroDiag ) blockers.push( o ); } );
	const points = [ centre, centre.clone().setY( box.min.y + size.y * 0.85 ), centre.clone().setY( box.min.y + size.y * 0.15 ), centre.clone().setX( box.min.x + size.x * 0.2 ), centre.clone().setX( box.max.x - size.x * 0.2 ) ];
	const ray = new THREE.Raycaster(), from = camera.getWorldPosition( new THREE.Vector3() );
	let hidden = 0, by = null;
	for ( const p of points ) {

		const d = from.distanceTo( p );
		ray.set( from, p.clone().sub( from ).normalize() ); ray.far = d;
		const hit = ray.intersectObjects( blockers, false ).find( ( h ) => h.distance < d - 0.05 && ! /sky|backdrop|dome/i.test( h.object.name ) && h.object.material?.side !== THREE.BackSide );
		if ( hit ) { hidden ++; by ??= hit.object.name || hit.object.type; }

	}
	result.hidden_points = `${ hidden }/5`;
	if ( limits.OCCLUSION !== false && hidden >= 3 && ! inside ) problems.push( `The hero is hidden behind "${ by }" (${ hidden } of 5 sight lines blocked): pull the camera in front of walls.` );

	result.problems = problems;
	result.ok = problems.length === 0;
	return result;

}

// Limits per mode. Centre: cx is 0..1 from the left, cy 0..1 from the top.
export const MODE_LIMITS = {
	'third-person': FRAMING,
	'top-down': { MIN_HEIGHT: 0.03, MAX_HEIGHT: 0.3, MAX_X: 0.3, MIN_Y: 0.2, MAX_Y: 0.8, MIN_VISIBLE: 0.8, MAX_DIM: true, OCCLUSION: false },
	'side-scroller': { MIN_HEIGHT: 0.06, MAX_HEIGHT: 0.45, MAX_X: 0.35, MIN_Y: 0.2, MAX_Y: 0.85, MIN_VISIBLE: 0.8 },
	'isometric': { MIN_HEIGHT: 0.03, MAX_HEIGHT: 0.35, MAX_X: 0.3, MIN_Y: 0.2, MAX_Y: 0.8, MIN_VISIBLE: 0.8, MAX_DIM: true },
	'racing': { MIN_HEIGHT: 0.05, MAX_HEIGHT: 0.4, MAX_X: 0.2, MIN_Y: 0.4, MAX_Y: 0.88, MIN_VISIBLE: 0.8 },
};

export const VIEWMODEL = /hand|arm|gun|weapon|viewmodel|sword|tool|torch|flashlight/i;
const deg = ( r ) => Math.round( r * 180 / Math.PI );

/** The camera check for a game mode ("first-person", "third-person", "top-down", "side-scroller", "isometric", "racing"). */
export function modeFraming( THREE, scene, camera, hero, mode, doc = null ) {

	if ( ! mode || mode === 'scene' || mode === 'auto' ) mode = 'third-person';
	if ( mode === 'first-person' ) return firstPerson( THREE, scene, camera, hero, doc );
	const r = heroFraming( THREE, scene, camera, hero, MODE_LIMITS[ mode ] || FRAMING );
	r.mode = mode;
	if ( ! hero || ! r.looking ) return r;
	const dir = camera.getWorldDirection( new THREE.Vector3() );
	const down = deg( Math.asin( Math.max( - 1, Math.min( 1, - dir.y ) ) ) ); // degrees below the horizon
	r.pitch_down = down;
	if ( mode === 'top-down' && down < 55 ) r.problems.push( `A top-down camera looks down at least 55 degrees; this one looks ${ down } degrees down. Raise it above the hero and point it down.` );
	if ( mode === 'isometric' && ( down < 25 || down > 70 ) ) r.problems.push( `An isometric camera looks 25-70 degrees down (about 35 is classic); this one looks ${ down } degrees down.` );
	if ( mode === 'side-scroller' ) {

		if ( Math.abs( down ) > 25 ) r.problems.push( `A side-scroller camera looks across the level (within 25 degrees of level); this one looks ${ down } degrees down.` );
		if ( Math.abs( dir.z ) < 0.85 ) r.problems.push( 'A side-scroller camera looks along the z axis while the hero runs along x; this one is turned. Keep the camera\'s z distance fixed and follow only x and y.' );

	}
	if ( mode === 'racing' ) {

		const fwd = new THREE.Vector3( ...( hero.userData?.forward || [ 0, 0, 1 ] ) ).applyQuaternion( hero.getWorldQuaternion( new THREE.Quaternion() ) ).setY( 0 ).normalize();
		const toCar = hero.getWorldPosition( new THREE.Vector3() ).sub( camera.getWorldPosition( new THREE.Vector3() ) ).setY( 0 ).normalize();
		r.behind_dot = + fwd.dot( toCar ).toFixed( 2 );
		if ( r.behind_dot < 0.5 ) r.problems.push( 'The chase camera is not behind the vehicle: put it behind and above, along the direction the vehicle faces (its +z, or userData.forward).' );

	}
	r.ok = r.problems.length === 0;
	return r;

}

/** A first-person game that starts with the player's back to everything: what to say, or null. Asked at the start only; later a player may look away. */
export function startsAway( THREE, scene, camera, hero ) {

	scene.updateMatrixWorld( true ); camera.updateMatrixWorld( true );
	const eye = camera.getWorldPosition( new THREE.Vector3() ), dir = camera.getWorldDirection( new THREE.Vector3() ), box = new THREE.Box3(), c = new THREE.Vector3(), mean = new THREE.Vector3(); let ahead = 0, behind = 0, all = 0;
	const things = ( list, depth ) => list.flatMap( ( o ) => o === hero || ! o.visible || o.isLight || o.isCamera || o.userData?.helper || o.userData?.runtime ? [] : ! o.isMesh && ! o.userData?.source && o.children.length >= 3 && depth < 2 ? things( o.children, depth + 1 ) : [ o ] );
	for ( const o of things( scene.children, 0 ) ) {

		if ( box.setFromObject( o ).isEmpty() || box.max.y - box.min.y < 0.4 || box.containsPoint( eye ) ) continue; // ground, road marks, the room itself, the sky
		const wide = Math.max( box.max.x - box.min.x, box.max.z - box.min.z ); if ( wide > 1.8 && Math.min( box.max.x - box.min.x, box.max.z - box.min.z ) < 0.35 ) continue; // a wall is nothing to look at
		box.getCenter( c ).sub( eye ).setY( 0 ); const far = c.length(); if ( far < 0.5 || far > 120 ) continue;
		all ++; mean.add( c ); const cos = ( c.x * dir.x + c.z * dir.z ) / far / ( Math.hypot( dir.x, dir.z ) || 1 ); if ( cos > 0.5 ) ahead ++; else if ( cos < 0 ) behind ++;

	}
	if ( all < 4 || ahead > all * 0.1 || behind < all * 0.6 ) return null;
	return `The player starts looking away from the game: ${ behind } of ${ all } things are behind. Stop the game, then turn "${ hero?.name || 'player' }" to rotation.y = ${ Math.atan2( mean.x, mean.z ).toFixed( 2 ) } (radians; the player looks along its own +z) and play again.`;

}

function firstPerson( THREE, scene, camera, hero, doc ) {

	const problems = [], r = { ok: false, mode: 'first-person', hero: hero?.name || null };
	scene.updateMatrixWorld( true ); camera.updateMatrixWorld( true );
	const cam = camera.getWorldPosition( new THREE.Vector3() );
	if ( hero ) {

		// The camera sits at the hero's eyes: inside the top of its box, or just above it.
		const box = new THREE.Box3().setFromObject( hero );
		if ( ! box.isEmpty() ) {

			const near = box.clone().expandByScalar( 0.4 );
			r.eye_offset_m = + box.distanceToPoint( cam ).toFixed( 2 );
			if ( ! near.containsPoint( cam ) ) problems.push( `A first-person camera sits at the player's eyes; this one is ${ r.eye_offset_m } m away from "${ hero.name }". Copy the player's position plus eye height to the camera every frame.` );
			const h = box.max.y - box.min.y;
			if ( near.containsPoint( cam ) && cam.y < box.min.y + h * 0.6 ) problems.push( `The camera is at ${ Math.round( ( cam.y - box.min.y ) / h * 100 ) }% of the player's height: put it at the eyes (about 90%).` );

		}
		// The player's own body must not fill the view (hands and a held weapon are fine).
		let worst = 0, part = null;
		hero.traverse( ( o ) => {

			if ( ! o.isMesh || ! o.visible || o.userData?.viewmodel || VIEWMODEL.test( o.name || '' ) ) return;
			let hidden = false; for ( let p = o; p; p = p.parent ) if ( p.visible === false ) hidden = true;
			if ( hidden ) return;
			const b = new THREE.Box3().setFromObject( o );
			const pts = []; for ( const x of [ b.min.x, b.max.x ] ) for ( const y of [ b.min.y, b.max.y ] ) for ( const z of [ b.min.z, b.max.z ] ) pts.push( new THREE.Vector3( x, y, z ) );
			const front = pts.filter( ( p ) => p.clone().applyMatrix4( camera.matrixWorldInverse ).z < - camera.near );
			if ( ! front.length ) return;
			const nd = front.map( ( p ) => p.project( camera ) );
			const cl = ( v ) => Math.max( - 1, Math.min( 1, v ) );
			const area = ( cl( Math.max( ...nd.map( ( p ) => p.x ) ) ) - cl( Math.min( ...nd.map( ( p ) => p.x ) ) ) ) * ( cl( Math.max( ...nd.map( ( p ) => p.y ) ) ) - cl( Math.min( ...nd.map( ( p ) => p.y ) ) ) ) / 4;
			if ( area > worst ) { worst = area; part = o.name || o.type; }

		} );
		r.body_in_view = + worst.toFixed( 2 );
		if ( worst > 0.12 ) problems.push( `The player's own body ("${ part }") covers ${ Math.round( worst * 100 ) }% of the view. Hide the body meshes in first person (visible = false), keep only hands or a weapon (name them "hands" / "weapon").` );

	}
	// A crosshair or aim dot, centred.
	if ( doc ) {

		const x = doc.querySelector( '#crosshair, .crosshair, [id*="crosshair" i], [class*="crosshair" i], [data-crosshair]' );
		if ( ! x ) problems.push( 'No crosshair: add a small centred aim dot (an element with id "crosshair" in game.ui), so the player knows where they look.' );
		else {

			const b = x.getBoundingClientRect(), W = doc.documentElement.clientWidth || innerWidth, H = doc.documentElement.clientHeight || innerHeight;
			const host = x.offsetParent?.getBoundingClientRect?.() || { left: 0, top: 0, width: W, height: H };
			const off = [ ( b.left + b.width / 2 - host.left ) / host.width - 0.5, ( b.top + b.height / 2 - host.top ) / host.height - 0.5 ];
			if ( ! b.width && ! b.height ) problems.push( 'The crosshair is hidden while the game runs: show it (style.display = "block") in game.onPlay.' ); // no place to measure
			else r.crosshair_offset = off.map( ( v ) => + v.toFixed( 3 ) );
			if ( ( b.width || b.height ) && ( Math.abs( off[ 0 ] ) > 0.03 || Math.abs( off[ 1 ] ) > 0.03 ) ) problems.push( `The crosshair is off-centre by ${ Math.round( off[ 0 ] * 100 ) }%, ${ Math.round( off[ 1 ] * 100 ) }% of the view: centre it (left: 50%; top: 50%; transform: translate(-50%, -50%)).` );

		}

	}
	r.problems = problems;
	r.ok = ! problems.length;
	return r;

}
