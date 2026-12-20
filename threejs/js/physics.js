// Real physics for game scripts: Rapier (Apache-2.0, vendor/rapier/rapier.js, the build three.js's own
// RapierPhysics add-on loads) behind a few plain calls. `const physics = await game.physics()` in a script.
//
//   physics.ground()                         an endless flat floor at y = 0
//   physics.fixed( wall )                    a static collider shaped like the object (walls, ramps, level meshes)
//   physics.dynamic( crate, { mass: 1 } )    a body that falls, tumbles and is pushed; the mesh follows it
//   physics.impulse( ball, [ 0, 5, -10 ] )   a kick (kg·m/s);  physics.velocity( ball ) reads / sets velocity
//   physics.character( player )              walk with collisions, slopes, steps and jumping: ctl.move( dx, dz ), ctl.jump( 6 )
//   physics.onHit( ball, ( other ) => ... )  called when it starts touching something
//   physics.raycast( from, dir, 50 )         first thing hit: { object, point, distance }
//
//   physics.has( obj )                       true once it has a body (nothing is written to obj.userData, so saving and
//                                            reloading the scene never leaves a stale "has physics" mark)
//
// The world only steps in play mode (and always in an exported game). Press Stop and every body goes back to where
// it was when Play was pressed, so the scene you edit never drifts. No imports: the panel and the exporter inject
// THREE and RAPIER, so this same file runs in both.

export function createPhysics( THREE, RAPIER ) {

	const world = new RAPIER.World( { x: 0, y: - 9.81, z: 0 } );
	const events = new RAPIER.EventQueue( true );
	const entries = new Map();      // object -> { body, colliders, type }
	const byCollider = new Map();   // collider handle -> object
	const hitFns = new Map();       // object -> Set of fns
	const chars = new Set();
	let running = false, acc = 0, saved = null, lastDt = 1 / 60;
	const STEP = 1 / 60;
	const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
	const v3 = ( a ) => Array.isArray( a ) ? { x: + a[ 0 ] || 0, y: + a[ 1 ] || 0, z: + a[ 2 ] || 0 } : { x: + a?.x || 0, y: + a?.y || 0, z: + a?.z || 0 };
	const need = ( o, what ) => {

		if ( ! o || ! o.isObject3D ) throw new Error( `physics.${ what } needs a three.js object (use byName("name")), got ${ o === undefined ? 'undefined' : JSON.stringify( o ) }` );
		return o;

	};
	const entryOf = ( o, what ) => {

		const e = entries.get( need( o, what ) );
		if ( ! e ) throw new Error( `"${ o.name || o.type }" has no physics body yet: call physics.dynamic(obj) or physics.fixed(obj) first.` );
		return e;

	};

	const bodyOf = ( o, what ) => {

		const e = entryOf( o, what );
		if ( ! e.body ) throw new Error( `"${ o.name }" is a character: move it with its controller (ctl.move / ctl.jump), not physics.${ what }.` );
		return e.body;

	};

	// One collider per mesh in the object, placed relative to the object's origin. Primitive shapes where the geometry
	// is a box, sphere, cylinder, cone or capsule; otherwise a convex hull (moving bodies) or the exact triangles (fixed).
	function colliderDescs( root, opts, dynamic ) {

		root.updateWorldMatrix( true, true );
		const inv = new THREE.Matrix4().copy( root.matrixWorld ).invert();
		const descs = [];
		const forced = opts.shape;
		if ( forced === 'box' || forced === 'ball' || forced === 'capsule' ) {

			const box = new THREE.Box3();
			root.traverse( ( c ) => { if ( c.isMesh && c.geometry ) { c.geometry.computeBoundingBox(); box.union( c.geometry.boundingBox.clone().applyMatrix4( _m.multiplyMatrices( inv, c.matrixWorld ) ) ); } } );
			if ( box.isEmpty() ) box.set( new THREE.Vector3( - 0.5, - 0.5, - 0.5 ), new THREE.Vector3( 0.5, 0.5, 0.5 ) );
			root.matrixWorld.decompose( _p, _q, _s );
			const size = box.getSize( new THREE.Vector3() ).multiply( _s.set( Math.abs( _s.x ), Math.abs( _s.y ), Math.abs( _s.z ) ) );
			const c = box.getCenter( new THREE.Vector3() ).multiply( _s );
			const d = forced === 'ball' ? RAPIER.ColliderDesc.ball( Math.max( size.x, size.y, size.z ) / 2 )
				: forced === 'capsule' ? RAPIER.ColliderDesc.capsule( Math.max( 0.01, size.y / 2 - Math.max( size.x, size.z ) / 2 ), Math.max( size.x, size.z ) / 2 )
					: RAPIER.ColliderDesc.cuboid( Math.max( size.x / 2, 0.005 ), Math.max( size.y / 2, 0.005 ), Math.max( size.z / 2, 0.005 ) );
			d.setTranslation( c.x, c.y, c.z );
			return [ d ];

		}

		root.matrixWorld.decompose( _p, _q, _s );
		const rootScale = _s.clone();
		root.traverse( ( c ) => {

			if ( ! c.isMesh || ! c.geometry || c.userData.noCollide ) return;
			// transform of the mesh relative to the object's origin, with the object's own scale baked in
			_m.multiplyMatrices( inv, c.matrixWorld );
			const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
			_m.decompose( p, q, s );
			p.multiply( rootScale ); s.multiply( rootScale );
			const ax = Math.abs( s.x ), ay = Math.abs( s.y ), az = Math.abs( s.z );
			const g = c.geometry, pr = g.parameters || {};
			let d = null;
			switch ( g.type ) {

				case 'BoxGeometry': d = RAPIER.ColliderDesc.cuboid( ( pr.width ?? 1 ) * ax / 2, ( pr.height ?? 1 ) * ay / 2, ( pr.depth ?? 1 ) * az / 2 ); break;
				case 'RoundedBoxGeometry': d = RAPIER.ColliderDesc.cuboid( ( pr.width ?? 1 ) * ax / 2, ( pr.height ?? 1 ) * ay / 2, ( pr.depth ?? 1 ) * az / 2 ); break;
				case 'SphereGeometry': case 'IcosahedronGeometry': if ( Math.abs( ax - ay ) < 1e-3 && Math.abs( ax - az ) < 1e-3 ) d = RAPIER.ColliderDesc.ball( ( pr.radius ?? 1 ) * ax ); break;
				case 'CylinderGeometry': if ( pr.radiusTop === pr.radiusBottom && Math.abs( ax - az ) < 1e-3 ) d = RAPIER.ColliderDesc.cylinder( ( pr.height ?? 1 ) * ay / 2, ( pr.radiusTop ?? 1 ) * ax );
					else if ( ! pr.radiusTop && Math.abs( ax - az ) < 1e-3 ) d = RAPIER.ColliderDesc.cone( ( pr.height ?? 1 ) * ay / 2, ( pr.radiusBottom ?? 1 ) * ax ); break;
				case 'ConeGeometry': if ( Math.abs( ax - az ) < 1e-3 ) d = RAPIER.ColliderDesc.cone( ( pr.height ?? 1 ) * ay / 2, ( pr.radius ?? 1 ) * ax ); break;
				case 'CapsuleGeometry': if ( Math.abs( ax - az ) < 1e-3 ) d = RAPIER.ColliderDesc.capsule( ( pr.height ?? pr.length ?? 1 ) * ay / 2, ( pr.radius ?? 0.5 ) * ax ); break;
				case 'PlaneGeometry': d = RAPIER.ColliderDesc.cuboid( ( pr.width ?? 1 ) * ax / 2, ( pr.height ?? 1 ) * ay / 2, 0.01 ); break;

			}

			if ( ! d ) {

				const pos = g.getAttribute( 'position' );
				if ( ! pos ) return;
				const verts = new Float32Array( pos.count * 3 );
				for ( let i = 0; i < pos.count; i ++ ) { verts[ i * 3 ] = pos.getX( i ) * s.x; verts[ i * 3 + 1 ] = pos.getY( i ) * s.y; verts[ i * 3 + 2 ] = pos.getZ( i ) * s.z; }
				if ( dynamic || opts.shape === 'hull' ) d = RAPIER.ColliderDesc.convexHull( verts );
				else {

					const idx = g.getIndex() ? new Uint32Array( g.getIndex().array ) : Uint32Array.from( { length: pos.count }, ( _, i ) => i );
					d = RAPIER.ColliderDesc.trimesh( verts, idx );

				}

				if ( ! d ) return;

			}

			d.setTranslation( p.x, p.y, p.z );
			d.setRotation( { x: q.x, y: q.y, z: q.z, w: q.w } );
			descs.push( d );

		} );
		return descs;

	}

	function readPose( o ) {

		o.updateWorldMatrix( true, false );
		o.matrixWorld.decompose( _p, _q, _s );
		return { t: { x: _p.x, y: _p.y, z: _p.z }, r: { x: _q.x, y: _q.y, z: _q.z, w: _q.w } };

	}

	function writePose( o, t, r ) {

		_p.set( t.x, t.y, t.z ); _q.set( r.x, r.y, r.z, r.w );
		if ( o.parent && ! o.parent.isScene ) {

			o.parent.updateWorldMatrix( true, false );
			const inv = new THREE.Matrix4().copy( o.parent.matrixWorld ).invert();
			_m.compose( _p, _q, o.getWorldScale( _s ) ).premultiply( inv ).decompose( _p, _q, _s );

		}

		o.position.copy( _p ); o.quaternion.copy( _q );

	}

	/** Add a body for `o`. type: 'dynamic' (default), 'fixed' or 'kinematic' (moved by your script, pushes others). */
	function add( o, opts = {} ) {

		need( o, 'add' );
		if ( entries.has( o ) ) remove( o );
		const type = opts.type === 'static' ? 'fixed' : opts.type || 'dynamic';
		const descs = colliderDescs( o, opts, type === 'dynamic' );
		if ( ! descs.length ) throw new Error( `"${ o.name || o.type }" has no mesh to make a collider from: give it a mesh or pass shape: "box".` );
		const { t, r } = readPose( o );
		const bd = type === 'fixed' ? RAPIER.RigidBodyDesc.fixed() : type === 'kinematic' ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic();
		bd.setTranslation( t.x, t.y, t.z ).setRotation( r );
		if ( opts.damping != null ) bd.setLinearDamping( + opts.damping );
		if ( opts.angularDamping != null ) bd.setAngularDamping( + opts.angularDamping );
		if ( opts.ccd ) bd.setCcdEnabled( true );
		if ( opts.lockRotation ) bd.lockRotations();
		if ( opts.gravityScale != null ) bd.setGravityScale( + opts.gravityScale );
		const body = world.createRigidBody( bd );
		const colliders = descs.map( ( d ) => {

			if ( opts.mass != null && type === 'dynamic' ) d.setMass( + opts.mass / descs.length );
			d.setRestitution( + ( opts.bounce ?? opts.restitution ?? 0.1 ) );
			d.setFriction( + ( opts.friction ?? 0.6 ) );
			if ( opts.sensor ) d.setSensor( true );
			d.setActiveEvents( RAPIER.ActiveEvents.COLLISION_EVENTS );
			const c = world.createCollider( d, body );
			byCollider.set( c.handle, o );
			return c;

		} );
		entries.set( o, { body, colliders, type } );
		if ( running ) saved?.set( o, { p: o.position.clone(), q: o.quaternion.clone() } );
		return body;

	}

	function remove( o ) {

		const e = entries.get( o );
		if ( ! e ) return false;
		for ( const c of e.colliders ) byCollider.delete( c.handle );
		if ( e.body ) world.removeRigidBody( e.body ); else for ( const c of e.colliders ) world.removeCollider( c, false );
		entries.delete( o );
		hitFns.delete( o );
		return true;

	}

	/** A character that walks with collisions: kinematic capsule sized to the object, slopes, steps, gravity, jump. */
	function character( o, opts = {} ) {

		need( o, 'character' );
		if ( entries.has( o ) ) remove( o );
		const box = new THREE.Box3();
		o.updateWorldMatrix( true, true );
		const inv = new THREE.Matrix4().copy( o.matrixWorld ).invert();
		o.traverse( ( c ) => { if ( c.isMesh && c.geometry ) { c.geometry.computeBoundingBox(); box.union( c.geometry.boundingBox.clone().applyMatrix4( _m.multiplyMatrices( inv, c.matrixWorld ) ) ); } } );
		if ( box.isEmpty() ) box.set( new THREE.Vector3( - 0.3, 0, - 0.3 ), new THREE.Vector3( 0.3, 1.8, 0.3 ) );
		const ws = o.getWorldScale( new THREE.Vector3() );
		const size = box.getSize( new THREE.Vector3() ).multiply( ws ), center = box.getCenter( new THREE.Vector3() ).multiply( ws );
		const radius = opts.radius ?? Math.max( 0.1, Math.min( size.x, size.z ) / 2 );
		const height = opts.height ?? Math.max( size.y, radius * 2 + 0.01 );
		// A collider with no body, moved directly each frame, as in three.js's physics_rapier_character_controller example.
		const { t } = readPose( o );
		const off = { x: center.x, y: center.y, z: center.z };
		const collider = world.createCollider( RAPIER.ColliderDesc.capsule( Math.max( 0.01, height / 2 - radius ), radius ).setTranslation( t.x + off.x, t.y + off.y, t.z + off.z ) );
		byCollider.set( collider.handle, o );
		entries.set( o, { body: null, colliders: [ collider ], type: 'character' } );
		const kcc = world.createCharacterController( 0.05 );
		if ( ( opts.step ?? 0.35 ) > 0 ) kcc.enableAutostep( opts.step ?? 0.35, 0.2, true );
		if ( ( opts.snap ?? 0.3 ) > 0 ) kcc.enableSnapToGround( opts.snap ?? 0.3 );
		kcc.setMaxSlopeClimbAngle( ( opts.maxSlope ?? 50 ) * Math.PI / 180 );
		kcc.setApplyImpulsesToDynamicBodies( true );
		kcc.setCharacterMass( opts.mass ?? 70 );
		const place = ( c ) => { writePose( o, { x: c.x - off.x, y: c.y - off.y, z: c.z - off.z }, readPose( o ).r ); };
		const ctl = {
			object: o, collider, _kcc: kcc, grounded: false, vy: 0, gravity: opts.gravity ?? - 20,
			/** Move by (dx, dz) metres this frame (already times dt), plus gravity and jumps. Returns { grounded }. */
			move( dx = 0, dz = 0, dy = 0 ) {

				if ( ! running ) return { grounded: ctl.grounded, note: 'physics runs in play mode only' };
				const dt = lastDt;
				ctl.vy = Math.max( ctl.vy + ctl.gravity * dt, - 50 );
				kcc.computeColliderMovement( collider, { x: + dx || 0, y: ( + dy || 0 ) + ctl.vy * dt, z: + dz || 0 } );
				const m = kcc.computedMovement(), c = collider.translation();
				c.x += m.x; c.y += m.y; c.z += m.z;
				collider.setTranslation( c );
				ctl.grounded = kcc.computedGrounded();
				if ( ctl.grounded && ctl.vy < 0 ) ctl.vy = 0;
				place( c );
				return { grounded: ctl.grounded };

			},
			jump( speed = 6 ) { if ( ctl.grounded ) { ctl.vy = + speed; ctl.grounded = false; return true; } return false; },
			teleport( p ) { const v = v3( p ); collider.setTranslation( { x: v.x + off.x, y: v.y + off.y, z: v.z + off.z } ); ctl.vy = 0; place( collider.translation() ); },
			/** Put the collider back where the object is (after a script moved the object itself). */
			sync() { const { t } = readPose( o ); collider.setTranslation( { x: t.x + off.x, y: t.y + off.y, z: t.z + off.z } ); },
		};
		chars.add( ctl );
		return ctl;

	}

	function step( dt ) {

		if ( ! running ) return;
		lastDt = Math.min( Math.max( dt, 0 ), 0.1 );
		// kinematic bodies follow their objects (moved by scripts)
		for ( const [ o, e ] of entries ) if ( e.type === 'kinematic' ) { const { t, r } = readPose( o ); e.body.setNextKinematicTranslation( t ); e.body.setNextKinematicRotation( r ); }
		acc = Math.min( acc + lastDt, STEP * 4 );
		while ( acc >= STEP ) {

			world.timestep = STEP;
			world.step( events );
			acc -= STEP;
			events.drainCollisionEvents( ( h1, h2, started ) => {

				if ( ! started ) return;
				const a = byCollider.get( h1 ), b = byCollider.get( h2 );
				for ( const [ x, y ] of [ [ a, b ], [ b, a ] ] ) if ( x && hitFns.has( x ) ) for ( const f of hitFns.get( x ) ) { try { f( y || null ); } catch ( err ) { console.error( 'physics.onHit callback: ' + ( err.message || err ) ); } }

			} );

		}

		for ( const [ o, e ] of entries ) if ( e.type === 'dynamic' ) writePose( o, e.body.translation(), e.body.rotation() );

	}

	/** Play pressed: bodies start from where the objects are now. Stop: everything goes back. */
	function play( on ) {

		if ( on === running ) return;
		if ( on ) {

			saved = new Map();
			for ( const [ o, e ] of entries ) {

				saved.set( o, { p: o.position.clone(), q: o.quaternion.clone() } );
				if ( ! e.body ) continue;
				const { t, r } = readPose( o );
				e.body.setTranslation( t, true ); e.body.setRotation( r, true );
				if ( e.type === 'dynamic' ) { e.body.setLinvel( { x: 0, y: 0, z: 0 }, true ); e.body.setAngvel( { x: 0, y: 0, z: 0 }, true ); }

			}

			for ( const c of chars ) { c.vy = 0; c.grounded = false; c.sync(); }
			acc = 0;

		} else if ( saved ) {

			for ( const [ o, s ] of saved ) {

				o.position.copy( s.p ); o.quaternion.copy( s.q );
				const e = entries.get( o );
				if ( e && ! e.body ) [ ...chars ].find( ( c ) => c.object === o )?.sync();
				if ( e?.body ) { const { t, r } = readPose( o ); e.body.setTranslation( t, true ); e.body.setRotation( r, true ); if ( e.type === 'dynamic' ) { e.body.setLinvel( { x: 0, y: 0, z: 0 }, true ); e.body.setAngvel( { x: 0, y: 0, z: 0 }, true ); } }

			}

			saved = null;

		}

		running = on;

	}

	function raycast( from, dir, max = 100, opts = {} ) {

		const d = v3( dir ), len = Math.hypot( d.x, d.y, d.z ) || 1;
		const ray = new RAPIER.Ray( v3( from ), { x: d.x / len, y: d.y / len, z: d.z / len } );
		const skip = opts.ignore ? entries.get( opts.ignore )?.body : undefined;
		const hit = world.castRay( ray, max, true, undefined, undefined, undefined, skip );
		if ( ! hit ) return null;
		const toi = hit.timeOfImpact ?? hit.toi;
		const pt = ray.pointAt( toi );
		return { object: byCollider.get( hit.collider.handle ) || null, point: [ pt.x, pt.y, pt.z ], distance: toi };

	}

	const api = {
		RAPIER, world,
		get running() { return running; },
		get count() { return entries.size; },
		/** An endless flat floor (a thin static box) at height y. */
		ground( opts = {} ) {

			const y = + ( opts.y ?? 0 ), half = Math.min( + ( opts.size ?? 400 ), 400 ) / 2; // Rapier's character controller sinks through boxes much wider than this (measured: 1000 m sinks, 400 m holds)
			const body = world.createRigidBody( RAPIER.RigidBodyDesc.fixed().setTranslation( 0, y - 0.5, 0 ) );
			world.createCollider( RAPIER.ColliderDesc.cuboid( half, 0.5, half ).setFriction( + ( opts.friction ?? 0.8 ) ).setRestitution( + ( opts.bounce ?? 0 ) ), body );
			return body;

		},
		add,
		dynamic: ( o, opts = {} ) => add( o, { ...opts, type: 'dynamic' } ),
		fixed: ( o, opts = {} ) => add( o, { ...opts, type: 'fixed' } ),
		kinematic: ( o, opts = {} ) => add( o, { ...opts, type: 'kinematic' } ),
		remove,
		character,
		body: ( o ) => entries.get( o )?.body || null,
		has: ( o ) => entries.has( o ),
		impulse( o, v ) { bodyOf( o, 'impulse' ).applyImpulse( v3( v ), true ); },
		torque( o, v ) { bodyOf( o, 'torque' ).applyTorqueImpulse( v3( v ), true ); },
		velocity( o, v ) {

			const b = bodyOf( o, 'velocity' );
			if ( v != null ) b.setLinvel( v3( v ), true );
			const l = b.linvel();
			return [ l.x, l.y, l.z ];

		},
		teleport( o, p ) {

			const e = entryOf( o, 'teleport' ), t = v3( p );
			if ( ! e.body ) throw new Error( 'use ctl.teleport(pos) for a character' );
			e.body.setTranslation( t, true );
			if ( e.type === 'dynamic' ) { e.body.setLinvel( { x: 0, y: 0, z: 0 }, true ); e.body.setAngvel( { x: 0, y: 0, z: 0 }, true ); }
			writePose( o, t, e.body.rotation() );

		},
		gravity( y = - 9.81 ) { world.gravity = { x: 0, y: + y, z: 0 }; },
		onHit( o, fn ) {

			need( o, 'onHit' );
			if ( typeof fn !== 'function' ) throw new Error( 'physics.onHit(obj, (other) => { ... }) needs a function' );
			if ( ! hitFns.has( o ) ) hitFns.set( o, new Set() );
			hitFns.get( o ).add( fn );
			return () => hitFns.get( o )?.delete( fn );

		},
		raycast,
		step, play,
		/** Drop every body (scripts re-run and add them again). */
		reset() {

			for ( const o of [ ...entries.keys() ] ) remove( o );
			const left = []; world.forEachRigidBody( ( b ) => left.push( b ) ); // ground() bodies
			for ( const b of left ) world.removeRigidBody( b );
			const loose = []; world.forEachCollider( ( c ) => loose.push( c ) );
			for ( const c of loose ) world.removeCollider( c, false );
			for ( const c of chars ) world.removeCharacterController( c._kcc );
			chars.clear(); hitFns.clear(); byCollider.clear();
			saved = running ? new Map() : null;
			acc = 0;

		},
	};
	return api;

}
