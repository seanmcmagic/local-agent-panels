// Building blocks: ready-made parts at real sizes (shared/agent-core/sizes.json), so a scene starts from things that
// are already right: a house whose roof has a ridge and sits on its walls, a dock with piles, a boat that floats.
// Self-contained (no imports): the panel and exported games both load it.
//
//   makeKit( THREE, scene, place? ) -> { house, tree, bush, rock, terrace, road, dock, boat, fence, lampPost, bench, crate, barrel, well, list }
//
// Every block returns a named Group that is already in the scene, with its origin at the middle of its base (so
// position.y is where it stands), shadows on, and parts named <name>_<part>. Common options:
//   name, at: [ x, z ] (put it there, on whatever surface is under that spot), rotY (degrees), color

const KIT_DOC = {
	house: '{ w: 6, d: 5, h: 2.8, roof: "gable" | "hip" | "flat", roofH, overhang: 0.35, chimney: false, color, roofColor, at, rotY } door on +z',
	tree: '{ kind: "pine" | "round", h: 6, color, at }',
	bush: '{ r: 0.6, at }', rock: '{ r: 0.7, at }',
	terrace: '{ w, d, h: 2, x: 0, z: 0, y: 0, surface: "grass", color } a block whose top is at y + h',
	road: '{ from: [ x, z ], to: [ x, z ], width: 4, color } lies on the surface under it',
	dock: '{ length: 10, width: 2.5, deck: 0.8, at, rotY } runs along +z from at; deck that high over y = 0 water',
	boat: '{ length: 4.5, color, at, rotY } floats: waterline at its origin',
	fence: '{ from: [ x, z ], to: [ x, z ], h: 1.1 }', lampPost: '{ h: 4, light: true, at }', bench: '{ w: 1.6, at, rotY }',
	crate: '{ s: 0.8, at }', barrel: '{ h: 0.9, at }', well: '{ at }',
	pool: '{ w: 4, d: 3, depth: 0.9, bench: 0.45, floor: [ 10, 9 ], at, color, deck, water } a pool or hot tub sunk into the floor, WITH the floor round it (floor: its size; the hole is in it). Do not add another floor over it. Its floor is at y = -depth, the bench top at y = -depth + bench, the water at y = -0.12',
};

export function makeKit( THREE, scene, place = null ) {

	const mat = ( color, rough = 0.85 ) => new THREE.MeshStandardMaterial( { color, roughness: rough, metalness: 0 } );
	const mesh = ( g, name, geo, color, x = 0, y = 0, z = 0 ) => { const m = new THREE.Mesh( geo, mat( color ) ); m.name = name; m.position.set( x, y, z ); m.castShadow = m.receiveShadow = true; g.add( m ); return m; };
	const start = ( kind, o ) => {

		let name = o.name;
		if ( ! name ) { let i = 1; while ( scene.getObjectByName( `${ kind }_${ i }` ) ) i ++; name = `${ kind }_${ i }`; }
		const g = new THREE.Group(); g.name = name; g.userData.kit = kind;
		return g;

	};
	const finish = ( g, o ) => {

		if ( o.rotY ) g.rotation.y = THREE.MathUtils.degToRad( o.rotY );
		scene.add( g );
		if ( o.at ) { g.position.set( o.at[ 0 ], g.position.y, o.at[ o.at.length - 1 ] ); if ( place ) place.placeOn( g, null, o.on ? { only: o.on } : {} ); }
		g.updateMatrixWorld( true );
		return g;

	};
	/** A roof with two slopes meeting at a ridge along x: a prism w wide, d deep, h high, standing on y = 0. */
	const gable = ( w, d, h ) => {

		const x = w / 2, z = d / 2, P = [ [ - x, 0, z ], [ x, 0, z ], [ x, 0, - z ], [ - x, 0, - z ], [ - x, h, 0 ], [ x, h, 0 ] ];
		const F = [ [ 0, 1, 5 ], [ 0, 5, 4 ], [ 2, 3, 4 ], [ 2, 4, 5 ], [ 3, 0, 4 ], [ 1, 2, 5 ], [ 0, 3, 2 ], [ 0, 2, 1 ] ]; // front slope, back slope, two gable ends, underside
		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( F.flatMap( ( f ) => f.flatMap( ( i ) => P[ i ] ) ), 3 ) );
		g.computeVertexNormals();
		return g;

	};

	const kit = {

		house( o = {} ) {

			const { w = 6, d = 5, h = 2.8, roof = 'gable', overhang = 0.35, color = '#e6dcc6', roofColor = '#9a3b2e', chimney = false } = o, rh = o.roofH ?? ( roof === 'flat' ? 0.25 : Math.max( 1.2, d * 0.35 ) );
			const g = start( 'House', o ), n = g.name;
			mesh( g, n + '_walls', new THREE.BoxGeometry( w, h, d ), color, 0, h / 2, 0 );
			const rw = w + overhang * 2, rd = d + overhang * 2, ry = h + 0.002; // a hair over the walls: no flicker
			if ( roof === 'hip' ) { const r = mesh( g, n + '_roof', new THREE.ConeGeometry( Math.hypot( rw, rd ) / 2, rh, 4 ), roofColor, 0, ry + rh / 2, 0 ); r.rotation.y = Math.atan2( rw, rd ); r.scale.set( 1, 1, 1 ); }
			else if ( roof === 'flat' ) mesh( g, n + '_roof', new THREE.BoxGeometry( rw, rh, rd ), roofColor, 0, ry + rh / 2, 0 );
			else mesh( g, n + '_roof', gable( rw, rd, rh ), roofColor, 0, ry, 0 );
			mesh( g, n + '_door', new THREE.BoxGeometry( 0.95, 2, 0.06 ), '#5a3a22', 0, 1, d / 2 + 0.03 );
			const wy = Math.min( h - 0.9, 1.6 );
			for ( const [ i, x ] of [ - w / 4 - 0.3, w / 4 + 0.3 ].entries() ) mesh( g, `${ n }_window_${ i + 1 }`, new THREE.BoxGeometry( 0.9, 1, 0.06 ), '#bfe0f2', x, wy, d / 2 + 0.03 );
			if ( chimney && roof !== 'flat' ) mesh( g, n + '_chimney', new THREE.BoxGeometry( 0.5, rh + 0.6, 0.5 ), '#7d6a5c', w / 4, h + ( rh + 0.6 ) / 2 - 0.1, - d / 6 );
			g.userData.surface = 'building';
			return finish( g, o );

		},
		tree( o = {} ) {

			const { kind = 'pine', h = 6, color = kind === 'pine' ? '#2f6b34' : '#4c8f3a' } = o, g = start( 'Tree', o ), n = g.name, th = h * ( kind === 'pine' ? 0.25 : 0.45 );
			mesh( g, n + '_trunk', new THREE.CylinderGeometry( h * 0.03, h * 0.045, th, 8 ), '#6b4a2b', 0, th / 2, 0 );
			if ( kind === 'pine' ) for ( let i = 0; i < 3; i ++ ) { const ch = ( h - th ) * 0.5, y = th + ( h - th - ch ) * ( i / 2 ); mesh( g, `${ n }_crown_${ i + 1 }`, new THREE.ConeGeometry( h * ( 0.22 - i * 0.05 ), ch, 8 ), color, 0, y + ch / 2, 0 ); }
			else mesh( g, n + '_crown', new THREE.SphereGeometry( ( h - th ) / 2 + 0.2, 12, 8 ), color, 0, th + ( h - th ) / 2 - 0.2, 0 );
			return finish( g, o );

		},
		bush( o = {} ) { const { r = 0.6, color = '#3f7a35' } = o, g = start( 'Bush', o ); mesh( g, g.name + '_leaves', new THREE.SphereGeometry( r, 10, 7 ), color, 0, r * 0.8, 0 ).scale.y = 0.8; return finish( g, o ); },
		rock( o = {} ) { const { r = 0.7, color = '#8a8a86' } = o, g = start( 'Rock', o ); const m = mesh( g, g.name + '_stone', new THREE.DodecahedronGeometry( r ), color, 0, r * 0.45, 0 ); m.scale.set( 1, 0.7, 0.85 ); m.material.flatShading = true; return finish( g, o ); },
		terrace( o = {} ) {

			const { w = 30, d = 12, h = 2, x = 0, z = 0, y = 0, surface = 'grass', color = '#6a9a4e' } = o, g = start( 'Terrace', o );
			mesh( g, g.name + '_block', new THREE.BoxGeometry( w, h, d ), color, 0, h / 2, 0 );
			g.position.set( x, y, z ); g.userData.surface = surface;
			scene.add( g ); g.updateMatrixWorld( true ); return g;

		},
		road( o = {} ) {

			const { from = [ - 10, 0 ], to = [ 10, 0 ], width = 4, color = '#555558' } = o, g = start( 'Road', o );
			const dx = to[ 0 ] - from[ 0 ], dz = to[ to.length - 1 ] - from[ from.length - 1 ], len = Math.hypot( dx, dz ) || 1;
			mesh( g, g.name + '_surface', new THREE.BoxGeometry( width, 0.06, len ), color, 0, 0.03, 0 ).castShadow = false;
			g.rotation.y = Math.atan2( dx, dz ); g.userData.surface = 'road';
			return finish( g, { ...o, rotY: 0, at: [ from[ 0 ] + dx / 2, from[ from.length - 1 ] + dz / 2 ] } );

		},
		dock( o = {} ) {

			const { length = 10, width = 2.5, deck = 0.8, color = '#9a7648' } = o, g = start( 'Dock', o ), n = g.name;
			mesh( g, n + '_deck', new THREE.BoxGeometry( width, 0.15, length ), color, 0, deck - 0.075, length / 2 );
			const rows = Math.max( 2, Math.round( length / 3 ) + 1 );
			for ( let i = 0; i < rows; i ++ ) for ( const s of [ - 1, 1 ] ) mesh( g, `${ n }_pile_${ i + 1 }${ s < 0 ? 'a' : 'b' }`, new THREE.CylinderGeometry( 0.12, 0.12, deck + 1.2, 8 ), '#6b5236', s * ( width / 2 - 0.15 ), ( deck - 1.2 ) / 2 - 0.08, 0.2 + i * ( length - 0.4 ) / ( rows - 1 ) );
			g.userData.surface = 'dock';
			if ( o.rotY ) g.rotation.y = THREE.MathUtils.degToRad( o.rotY );
			if ( o.at ) g.position.set( o.at[ 0 ], o.y ?? 0, o.at[ o.at.length - 1 ] ); // a dock stands in the water: its height comes from the water level, not from what is under it
			scene.add( g ); g.updateMatrixWorld( true ); return g;

		},
		boat( o = {} ) {

			const { length = 4.5, color = '#b04a3a' } = o, g = start( 'Boat', o ), n = g.name, w = length * 0.36;
			// the hull seen from above: square stern, sides, a pointed bow toward +z; 0.6 m deep, 0.2 m of it under the water line
			const s = new THREE.Shape(), L = length / 2;
			s.moveTo( - w / 2, - L ); s.lineTo( w / 2, - L ); s.lineTo( w / 2, L * 0.35 ); s.lineTo( 0, L ); s.lineTo( - w / 2, L * 0.35 ); s.closePath();
			const hull = new THREE.ExtrudeGeometry( s, { depth: 0.6, bevelEnabled: false } ); hull.rotateX( Math.PI / 2 ); hull.scale( 1, 1, - 1 ); hull.translate( 0, 0.4, 0 );
			{ const ix = hull.index ? hull.index.array : null; if ( ix ) for ( let i = 0; i < ix.length; i += 3 ) { const t = ix[ i ]; ix[ i ] = ix[ i + 2 ]; ix[ i + 2 ] = t; } else { const p = hull.attributes.position.array; for ( let i = 0; i < p.length; i += 9 ) for ( let k = 0; k < 3; k ++ ) { const t = p[ i + k ]; p[ i + k ] = p[ i + 6 + k ]; p[ i + 6 + k ] = t; } } hull.computeVertexNormals(); } // the mirror turned the faces: turn them back
			mesh( g, n + '_hull', hull, color );
			mesh( g, n + '_seat', new THREE.BoxGeometry( w * 0.9, 0.06, 0.3 ), '#d8c8a8', 0, 0.43, - length * 0.2 );
			g.userData.placeAs = 'boat'; g.userData.sink = 0.2;
			return finish( g, { ...o, on: o.on ?? ( o.at ? 'water' : undefined ) } );

		},
		fence( o = {} ) {

			const { from = [ 0, 0 ], to = [ 6, 0 ], h = 1.1, color = '#b9a27c' } = o, g = start( 'Fence', o ), n = g.name;
			const dx = to[ 0 ] - from[ 0 ], dz = to[ to.length - 1 ] - from[ from.length - 1 ], len = Math.hypot( dx, dz ) || 1, posts = Math.max( 2, Math.round( len / 2 ) + 1 );
			for ( let i = 0; i < posts; i ++ ) mesh( g, `${ n }_post_${ i + 1 }`, new THREE.BoxGeometry( 0.1, h, 0.1 ), color, 0, h / 2, - len / 2 + i * len / ( posts - 1 ) );
			for ( const [ i, y ] of [ h * 0.45, h * 0.85 ].entries() ) mesh( g, `${ n }_rail_${ i + 1 }`, new THREE.BoxGeometry( 0.05, 0.08, len ), color, 0, y, 0 );
			g.rotation.y = Math.atan2( dx, dz );
			return finish( g, { ...o, rotY: 0, at: [ from[ 0 ] + dx / 2, from[ from.length - 1 ] + dz / 2 ] } );

		},
		lampPost( o = {} ) {

			const { h = 4, light = true } = o, g = start( 'LampPost', o ), n = g.name;
			mesh( g, n + '_pole', new THREE.CylinderGeometry( 0.06, 0.09, h, 8 ), '#2b2b30', 0, h / 2, 0 );
			const head = mesh( g, n + '_lamp', new THREE.SphereGeometry( 0.2, 10, 8 ), '#fff2c0', 0, h + 0.15, 0 ); head.material.emissive = new THREE.Color( '#ffd98a' ); head.material.emissiveIntensity = 1.5; head.castShadow = false;
			if ( light ) { const l = new THREE.PointLight( '#ffd98a', 12, 14, 2 ); l.name = n + '_light'; l.position.set( 0, h + 0.15, 0 ); g.add( l ); }
			return finish( g, o );

		},
		bench( o = {} ) {

			const { w = 1.6, color = '#8a6a45' } = o, g = start( 'Bench', o ), n = g.name;
			mesh( g, n + '_seat', new THREE.BoxGeometry( w, 0.06, 0.42 ), color, 0, 0.45, 0 ); mesh( g, n + '_back', new THREE.BoxGeometry( w, 0.4, 0.05 ), color, 0, 0.68, - 0.2 );
			for ( const s of [ - 1, 1 ] ) mesh( g, `${ n }_leg_${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( 0.06, 0.45, 0.4 ), '#3a3a3e', s * ( w / 2 - 0.1 ), 0.225, 0 );
			return finish( g, o );

		},
		crate( o = {} ) { const { s = 0.8, color = '#a9814f' } = o, g = start( 'Crate', o ); mesh( g, g.name + '_wood', new THREE.BoxGeometry( s, s, s ), color, 0, s / 2, 0 ); return finish( g, o ); },
		barrel( o = {} ) { const { h = 0.9, color = '#7b5a36' } = o, g = start( 'Barrel', o ); mesh( g, g.name + '_wood', new THREE.CylinderGeometry( h * 0.33, h * 0.33, h, 12 ), color, 0, h / 2, 0 ); return finish( g, o ); },
		well( o = {} ) {

			const g = start( 'Well', o ), n = g.name;
			mesh( g, n + '_wall', new THREE.CylinderGeometry( 0.8, 0.8, 0.8, 14, 1, true ), '#8f8a80', 0, 0.4, 0 ).material.side = THREE.DoubleSide;
			for ( const s of [ - 1, 1 ] ) mesh( g, `${ n }_post_${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( 0.1, 1.6, 0.1 ), '#6b4a2b', s * 0.75, 1.5, 0 );
			mesh( g, n + '_roof', gable( 2.1, 1.4, 0.6 ), '#9a3b2e', 0, 2.302, 0 );
			return finish( g, o );

		},
		/** A pool or tub sunk into the floor. It brings the floor round it, because a floor laid over it would hide the pool and everyone in it. */
		pool( o = {} ) {

			const { w = 4, d = 3, depth = 0.9, bench = 0.45, floor = [ Math.max( 10, w + 6 ), Math.max( 9, d + 6 ) ], color = '#8f8a80', deck = '#6f6a62', water = '#7fb7c4' } = o, g = start( 'Pool', o ), n = g.name, [ W, D ] = floor, t = 0.2, sw = ( W - w ) / 2, sd = ( D - d ) / 2;
			if ( sw > 0.01 ) for ( const s of [ - 1, 1 ] ) mesh( g, `${ n }_floor_${ s < 0 ? 'left' : 'right' }`, new THREE.BoxGeometry( sw, t, D ), deck, s * ( w / 2 + sw / 2 ), - t / 2, 0 );
			if ( sd > 0.01 ) for ( const s of [ - 1, 1 ] ) mesh( g, `${ n }_floor_${ s < 0 ? 'back' : 'front' }`, new THREE.BoxGeometry( w, t, sd ), deck, 0, - t / 2, s * ( d / 2 + sd / 2 ) );
			mesh( g, n + '_bottom', new THREE.BoxGeometry( w + 0.3, 0.15, d + 0.3 ), color, 0, - depth - 0.075, 0 );
			for ( const s of [ - 1, 1 ] ) { mesh( g, `${ n }_wall_x${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( 0.15, depth, d + 0.3 ), color, s * ( w / 2 + 0.075 ), - depth / 2, 0 ); mesh( g, `${ n }_wall_z${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( w, depth, 0.15 ), color, 0, - depth / 2, s * ( d / 2 + 0.075 ) ); }
			if ( bench > 0 ) for ( const s of [ - 1, 1 ] ) { mesh( g, `${ n }_bench_x${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( 0.45, bench, d ), color, s * ( w / 2 - 0.225 ), - depth + bench / 2, 0 ); mesh( g, `${ n }_bench_z${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( w - 0.9, bench, 0.45 ), color, 0, - depth + bench / 2, s * ( d / 2 - 0.225 ) ); }
			for ( const s of [ - 1, 1 ] ) { mesh( g, `${ n }_rim_x${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( 0.25, 0.06, d + 0.5 ), color, s * ( w / 2 + 0.125 ), 0.03, 0 ); mesh( g, `${ n }_rim_z${ s < 0 ? 1 : 2 }`, new THREE.BoxGeometry( w, 0.06, 0.25 ), color, 0, 0.03, s * ( d / 2 + 0.125 ) ); }
			const wm = new THREE.Mesh( new THREE.PlaneGeometry( w, d ), new THREE.MeshPhysicalMaterial( { color: water, transparent: true, opacity: 0.5, roughness: 0.08, depthWrite: false } ) ); wm.name = n + '_water'; wm.rotation.x = - Math.PI / 2; wm.position.y = - 0.12; wm.renderOrder = 2; g.add( wm );
			g.userData.pool = { w, d, depth, bench, floorY: - depth, seat: bench };
			if ( o.rotY ) g.rotation.y = THREE.MathUtils.degToRad( o.rotY ); if ( o.at ) g.position.set( o.at[ 0 ], 0, o.at[ o.at.length - 1 ] ); scene.add( g ); g.updateMatrixWorld( true ); return g; // (it stays at y = 0: it is the floor)

		},
		/** What there is and the options each takes. */
		list: () => ( { ...KIT_DOC } ),

	};
	return kit;

}
