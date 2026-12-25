// game.breakApart: any object falls into pieces, where it was hit. No imports: the panel and an exported game hand in what is needed.
// The pieces are Voronoi cells: points are strewn through the object, more of them near the hit, and every piece is the part of the model that is
// nearest to its point. The model is really cut (triangles are split, the cuts are closed), so the pieces fit together exactly before they fly.
//
//   makeBreaking( THREE, { scene, game, onFrame } ) -> { breakApart, restoreBroken }

const STYLES = { wood: { stretch: 3.2, loose: 1 }, stone: { stretch: 1, loose: 0.7 }, glass: { stretch: 1, loose: 1.2, flat: true } };
const styleOf = ( t ) => /glass|window|bottle|vase|mirror|jar/i.test( t ) ? 'glass' : /wood|crate|barrel|ship|boat|fence|table|chair|door|plank|box|pallet|cart|wagon|bench|shelf|tree/i.test( t ) ? 'wood' : 'stone';
const W = 11; // numbers per corner: place 3, normal 3, picture 2, colour 3

/** Cut a list of triangles ( Float32Array of W numbers a corner ) into cells. seeds: [ [ x, y, z ] ]; S: how the space is squeezed; close: fill the cuts. -> [ { parts: Map material -> numbers, caps: numbers } ] */
export function cutCells( THREE, tris, seeds, S = [ 1, 1, 1 ], close = true ) {

	const out = [], size = Math.max( 1e-6, ...seeds.flat().map( Math.abs ) ), lerp = ( a, b, t ) => { const c = new Array( W ); for ( let i = 0; i < W; i ++ ) c[ i ] = a[ i ] + ( b[ i ] - a[ i ] ) * t; return c; };
	seeds.forEach( ( A, me ) => {

		const planes = seeds.map( ( B, i ) => { if ( i === me ) return null; const d = B.map( ( v, q ) => ( v - A[ q ] ) * S[ q ] ), n = d.map( ( v, q ) => v * S[ q ] ), len = Math.hypot( ...n ) || 1; let w = 0; for ( let q = 0; q < 3; q ++ ) w += d[ q ] * ( A[ q ] + B[ q ] ) / 2 * S[ q ]; return { n: n.map( ( v ) => v / len ), w: w / len, far: Math.hypot( ...d ) }; } ).filter( Boolean ).sort( ( a, b ) => a.far - b.far );
		let polys = tris;
		for ( const { n, w } of planes ) {

			const keep = [], cuts = [];
			for ( const t of polys ) {

				const p = t.p, d = p.map( ( c ) => c[ 0 ] * n[ 0 ] + c[ 1 ] * n[ 1 ] + c[ 2 ] * n[ 2 ] - w ); let inside = 0; for ( const v of d ) if ( v <= 0 ) inside ++;
				if ( inside === p.length ) { keep.push( t ); continue; } if ( ! inside ) continue;
				const q = []; let from = null, to = null; for ( let i = 0; i < p.length; i ++ ) { const j = ( i + 1 ) % p.length; if ( d[ i ] <= 0 ) q.push( p[ i ] ); if ( ( d[ i ] <= 0 ) !== ( d[ j ] <= 0 ) ) { const c = lerp( p[ i ], p[ j ], d[ i ] / ( d[ i ] - d[ j ] ) ); q.push( c ); if ( d[ i ] <= 0 ) from = c; else to = c; } }
				if ( q.length > 2 ) keep.push( { p: q, m: t.m } ); if ( from && to ) cuts.push( [ to, from ] );

			}
			if ( close && cuts.length > 2 ) for ( const c of lid( THREE, cuts, n, size ) ) keep.push( c );
			polys = keep; if ( ! polys.length ) break;

		}
		if ( polys.length ) out.push( polys );

	} );
	return out;

}

/** The face that closes a cut: the ends of the cut lines are joined to rings, rings inside rings are holes. A model with gaps gives no ring there and stays open. */
function lid( THREE, cuts, n, size ) {

	const grid = 1e4 / size, id = ( c ) => Math.round( c[ 0 ] * grid ) + ',' + Math.round( c[ 1 ] * grid ) + ',' + Math.round( c[ 2 ] * grid ), next = new Map();
	for ( const [ a, b ] of cuts ) { const k = id( a ), e = id( b ); if ( k === e ) continue; if ( ! next.has( k ) ) next.set( k, [] ); next.get( k ).push( { b, e } ); }
	const u = Math.abs( n[ 1 ] ) < 0.9 ? [ - n[ 2 ], 0, n[ 0 ] ] : [ 0, n[ 2 ], - n[ 1 ] ], ul = Math.hypot( ...u ); for ( let i = 0; i < 3; i ++ ) u[ i ] /= ul; const v = [ n[ 1 ] * u[ 2 ] - n[ 2 ] * u[ 1 ], n[ 2 ] * u[ 0 ] - n[ 0 ] * u[ 2 ], n[ 0 ] * u[ 1 ] - n[ 1 ] * u[ 0 ] ];
	const rings = []; for ( const start of [ ...next.keys() ] ) while ( next.get( start )?.length ) { const ring = []; let k = start, ok = false; for ( let guard = 0; guard < 5000; guard ++ ) { const l = next.get( k ); if ( ! l?.length ) break; const s = l.pop(); ring.push( s.b ); k = s.e; if ( k === start ) { ok = true; break; } } if ( ok && ring.length > 2 ) rings.push( ring ); }
	const flat = rings.map( ( r ) => { const p = r.map( ( c ) => new THREE.Vector2( c[ 0 ] * u[ 0 ] + c[ 1 ] * u[ 1 ] + c[ 2 ] * u[ 2 ], c[ 0 ] * v[ 0 ] + c[ 1 ] * v[ 1 ] + c[ 2 ] * v[ 2 ] ) ); return { r, p, a: Math.abs( THREE.ShapeUtils.area( p ) ) }; } ).filter( ( f ) => f.a > size * size * 1e-7 ).sort( ( a, b ) => b.a - a.a );
	const within = ( q, p ) => { let c = false; for ( let i = 0, j = p.length - 1; i < p.length; j = i ++ ) if ( ( p[ i ].y > q.y ) !== ( p[ j ].y > q.y ) && q.x < ( p[ j ].x - p[ i ].x ) * ( q.y - p[ i ].y ) / ( p[ j ].y - p[ i ].y ) + p[ i ].x ) c = ! c; return c; };
	flat.forEach( ( f, i ) => { const over = flat.slice( 0, i ).filter( ( g ) => within( f.p[ 0 ], g.p ) ); f.hole = over.length % 2 === 1; f.of = over.at( - 1 ); } );
	const out = []; for ( const f of flat ) if ( ! f.hole ) {

		const holes = flat.filter( ( h ) => h.hole && h.of === f ), all = [ f, ...holes ].flatMap( ( h ) => h.r ), pts = [ f, ...holes ].flatMap( ( h ) => h.p ); let faces = []; try { faces = THREE.ShapeUtils.triangulateShape( f.p, holes.map( ( h ) => h.p ) ); } catch { /* stays open */ }
		for ( const [ a, b, c ] of faces ) { if ( ! all[ a ] || ! all[ b ] || ! all[ c ] ) continue; const turn = ( pts[ b ].x - pts[ a ].x ) * ( pts[ c ].y - pts[ a ].y ) - ( pts[ b ].y - pts[ a ].y ) * ( pts[ c ].x - pts[ a ].x ), at = ( i ) => [ all[ i ][ 0 ], all[ i ][ 1 ], all[ i ][ 2 ], ...n, pts[ i ].x, pts[ i ].y, 1, 1, 1 ]; out.push( { p: turn > 0 ? [ at( a ), at( b ), at( c ) ] : [ at( a ), at( c ), at( b ) ], m: - 1 } ); }

	}
	return out;

}

export function makeBreaking( THREE, { scene, game, onFrame } ) {

	const V3 = THREE.Vector3, broken = new Map(), flying = new Set(), down = new V3( 0, - 1, 0 ); let hooked = false;

	/** All triangles of an object, around its own middle in the world: a moving character is taken as it stands. */
	function triangles( o ) {

		const tris = [], mats = [], p = new V3(), q = new V3(), nm = new THREE.Matrix3(), c = new THREE.Color(), im = new THREE.Matrix4(), wm = new THREE.Matrix4(); o.updateWorldMatrix( true, true );
		o.traverseVisible( ( m ) => {

			if ( ! m.isMesh || ! m.geometry?.attributes.position ) return; const g = m.geometry, P = g.attributes.position, Q = g.attributes.normal, T = g.attributes.uv, K = g.attributes.color, I = g.index, list = [].concat( m.material ), groups = Array.isArray( m.material ) && g.groups.length ? g.groups : [ { start: 0, count: I ? I.count : P.count, materialIndex: 0 } ];
			for ( let inst = 0; inst < ( m.isInstancedMesh ? m.count : 1 ); inst ++ ) {

				wm.copy( m.matrixWorld ); if ( m.isInstancedMesh ) { m.getMatrixAt( inst, im ); wm.multiply( im ); } nm.getNormalMatrix( wm ); const mirrored = wm.determinant() < 0;
				for ( const gr of groups ) { const mat = list[ gr.materialIndex ] || list[ 0 ]; let k = mats.indexOf( mat ); if ( k < 0 ) k = mats.push( mat ) - 1; const end = Math.min( gr.start + gr.count, I ? I.count : P.count );
					for ( let i = gr.start; i + 2 < end; i += 3 ) { const t = []; for ( let j = 0; j < 3; j ++ ) { const v = I ? I.getX( i + j ) : i + j; m.getVertexPosition ? m.getVertexPosition( v, p ) : p.fromBufferAttribute( P, v ); p.applyMatrix4( wm ); if ( Q ) q.fromBufferAttribute( Q, v ).applyMatrix3( nm ).normalize(); else q.set( 0, 1, 0 ); if ( K && mat.vertexColors ) c.fromBufferAttribute( K, v ); else c.setRGB( 1, 1, 1 ); t.push( [ p.x, p.y, p.z, q.x, q.y, q.z, T ? T.getX( v ) : 0, T ? T.getY( v ) : 0, c.r, c.g, c.b ] ); } if ( mirrored ) t.reverse(); tris.push( { p: t, m: k } ); } }

			}

		} );
		return { tris, mats };

	}
	/** The colour of the inside: the middle colour of the outside, a little lighter for wood. */
	function inside( mats, style, color ) {

		const m = mats[ 0 ] || {}, c = new THREE.Color( color || m.color || '#888888' ); if ( ! color && m.map?.image ) try { const k = document.createElement( 'canvas' ); k.width = k.height = 1; const x = k.getContext( '2d', { willReadFrequently: true } ); x.drawImage( m.map.image, 0, 0, 1, 1 ); const d = x.getImageData( 0, 0, 1, 1 ).data; c.multiply( new THREE.Color().setRGB( d[ 0 ] / 255, d[ 1 ] / 255, d[ 2 ] / 255, THREE.SRGBColorSpace ) ); } catch { /* a packed picture: the plain colour */ }
		if ( ! color && style === 'wood' ) c.lerp( new THREE.Color( '#b98d5a' ), 0.45 ); return new THREE.MeshStandardMaterial( { color: c, roughness: 0.95, side: THREE.DoubleSide } );

	}

	/** Break it now. { pieces: 18, at: [ x, y, z ] where it was hit, force: 4 (metres a second), style: 'wood' | 'stone' | 'glass', seconds: 12 until the pieces are gone (0 = they stay), inside: colour, sound: true } -> { pieces, restore() } */
	function breakApart( what, opt = {} ) {

		const o = typeof what === 'string' ? scene.getObjectByName( what ) : what; if ( ! o?.isObject3D ) throw new Error( `game.breakApart: there is no object ${ JSON.stringify( typeof what === 'string' ? what : String( what ) ) }.` );
		if ( broken.has( o ) ) return broken.get( o ).handle; const name = o.name + ' ' + ( o.userData.source || '' ), style = opt.style || styleOf( name ), st = STYLES[ style ]; if ( ! st ) throw new Error( `game.breakApart: style is ${ Object.keys( STYLES ).join( ', ' ) }; got "${ opt.style }".` );
		const { tris, mats } = triangles( o ); if ( ! tris.length ) throw new Error( `game.breakApart: "${ o.name }" has nothing to break; load the model first.` );
		const box = new THREE.Box3(); for ( const t of tris ) for ( const c of t.p ) box.expandByPoint( new V3( c[ 0 ], c[ 1 ], c[ 2 ] ) ); const mid = box.getCenter( new V3() ), size = box.getSize( new V3() ), big = size.length(), hit = opt.at ? new V3( ...( opt.at.toArray ? opt.at.toArray() : opt.at ) ) : new V3( mid.x, box.min.y + size.y * 0.3, mid.z );
		for ( const t of tris ) for ( const c of t.p ) { c[ 0 ] -= mid.x; c[ 1 ] -= mid.y; c[ 2 ] -= mid.z; } // small numbers cut cleaner
		const n = Math.min( 80, Math.max( 2, Math.round( opt.pieces ?? 18 ) ) ), dims = size.toArray(), S = [ 1, 1, 1 ]; if ( st.stretch > 1 ) S[ dims.indexOf( Math.max( ...dims ) ) ] = 1 / st.stretch; if ( st.flat ) S[ dims.indexOf( Math.min( ...dims ) ) ] = 0.02;
		let r = 11 + o.id * 31; const rnd = () => ( r = ( r * 16807 ) % 2147483647 ) / 2147483647, h = hit.clone().sub( mid ).toArray(), seeds = []; for ( let i = 0; i < n; i ++ ) { const t = tris[ Math.floor( rnd() * tris.length ) ].p[ 0 ], anywhere = dims.map( ( d ) => ( rnd() - 0.5 ) * d ), onIt = rnd() < 0.4, pull = i < n * 0.45 ? 0.55 * rnd() : 0; seeds.push( anywhere.map( ( v, q ) => { const a = onIt ? t[ q ] * 0.9 + v * 0.1 : v; return a + ( Math.max( - dims[ q ] / 2, Math.min( dims[ q ] / 2, h[ q ] ) ) - a ) * pull; } ) ); }
		let cells; if ( tris.length <= 60000 ) cells = cutCells( THREE, tris, seeds, S, tris.length < 20000 ); else { const l = seeds.map( () => [] ); for ( const t of tris ) { let best = 0, d = Infinity; for ( let i = 0; i < n; i ++ ) { let e = 0; for ( let q = 0; q < 3; q ++ ) e += ( ( t.p[ 0 ][ q ] - seeds[ i ][ q ] ) * S[ q ] ) ** 2; if ( e < d ) { d = e; best = i; } } l[ best ].push( t ); } cells = l.filter( ( q ) => q.length ); } // a very heavy model is shared out, not cut
		const core = inside( mats, style, opt.inside ), skins = mats.map( ( m ) => { if ( m.side === THREE.DoubleSide ) return m; const c = m.clone(); c.side = THREE.DoubleSide; return c; } ), own = [ core, ...skins.filter( ( m, i ) => m !== mats[ i ] ) ], floor = floors( o, mid, size ), list = [], force = opt.force ?? 4, push = opt.velocity ? new V3( ...( opt.velocity.toArray ? opt.velocity.toArray() : opt.velocity ) ) : new V3(), v = new V3();
		for ( const cell of cells ) {

			const by = new Map(); for ( const t of cell ) { if ( ! by.has( t.m ) ) by.set( t.m, [] ); const a = by.get( t.m ); for ( let i = 2; i < t.p.length; i ++ ) a.push( t.p[ 0 ], t.p[ i - 1 ], t.p[ i ] ); }
			const count = [ ...by.values() ].reduce( ( s, a ) => s + a.length, 0 ), P = new Float32Array( count * 3 ), Q = new Float32Array( count * 3 ), T = new Float32Array( count * 2 ), K = new Float32Array( count * 3 ), g = new THREE.BufferGeometry(), used = []; let k = 0;
			for ( const [ m, a ] of by ) { g.addGroup( k, a.length, used.length ); used.push( m < 0 ? core : skins[ m ] ); for ( const c of a ) { P.set( c.slice( 0, 3 ), k * 3 ); Q.set( c.slice( 3, 6 ), k * 3 ); T.set( c.slice( 6, 8 ), k * 2 ); K.set( c.slice( 8, 11 ), k * 3 ); k ++; } }
			for ( const [ q, a, s ] of [ [ 'position', P, 3 ], [ 'normal', Q, 3 ], [ 'uv', T, 2 ], ...( mats.some( ( m ) => m.vertexColors ) ? [ [ 'color', K, 3 ] ] : [] ) ] ) g.setAttribute( q, new THREE.BufferAttribute( a, s ) );
			g.computeBoundingBox(); const c = g.boundingBox.getCenter( new V3() ), s = g.boundingBox.getSize( new V3() ); g.translate( - c.x, - c.y, - c.z ); g.computeBoundingSphere();
			const m = new THREE.Mesh( g, used ); m.name = 'broken_piece'; m.userData.runtime = true; m.castShadow = m.receiveShadow = true; m.position.copy( c ).add( mid ); scene.add( m );
			v.copy( m.position ).sub( hit ); const far = v.length(), kick = force * st.loose * ( 0.35 + 0.9 * rnd() ) / ( 0.6 + far / big * 2 ); v.normalize().multiplyScalar( kick ); v.y += force * 0.25 * rnd(); const thin = s.toArray().indexOf( Math.min( ...s.toArray() ) );
			list.push( { m, v: v.clone().add( push ), w: new V3( rnd() - 0.5, rnd() - 0.5, rnd() - 0.5 ).multiplyScalar( force * 1.6 / ( 0.5 + s.length() ) ), half: s.multiplyScalar( 0.5 ), thin, age: 0, still: 0, light: style === 'wood', floor: floor( m.position ) } );

		}
		const seen = o.visible, ph = game.physicsNow?.(), had = ph?.has( o ), was = o.position.clone(); o.visible = false; if ( had ) { ph.teleport( o, [ was.x, was.y - 5000, was.z ] ); }
		const group = { o, list, life: opt.seconds ?? 12, own, done: false };
		const clear = () => { for ( const q of list ) { q.m.removeFromParent(); q.m.geometry.dispose(); } if ( ! group.done ) for ( const m of own ) m.dispose(); group.done = true; flying.delete( group ); };
		const handle = { pieces: list.map( ( q ) => q.m ), restore() { clear(); if ( broken.delete( o ) ) { o.visible = seen; if ( had ) { o.position.copy( was ); ph.teleport( o, was.toArray() ); } } } }; group.clear = clear; broken.set( o, { handle } ); flying.add( group );
		if ( opt.sound !== false && game.playing ) { game.sfx?.play?.( style === 'glass' ? 'coin' : 'hit' ); game.burst?.( 'smoke', hit.toArray(), { count: 10, color: style === 'wood' ? 0xb09a7a : 0xa8a49c } ); }
		if ( ! game.playing ) for ( const q of list ) q.w.multiplyScalar( 0.6 );
		if ( ! hooked ) { hooked = true; onFrame( step ); game.onStop?.( restoreAll ); } return handle;

	}
	/** What is under the pieces: a look straight down at five places. */
	function floors( o, mid, size ) {

		const ray = new THREE.Raycaster(), spots = [ [ 0, 0 ], [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ] ].map( ( [ a, b ] ) => new V3( mid.x + a * ( size.x * 0.7 + 1 ), mid.y + size.y / 2, mid.z + b * ( size.z * 0.7 + 1 ) ) ), things = scene.children.filter( ( c ) => c !== o && c.visible && ! c.isLight && ! c.userData.runtime && ! c.userData.helper && ! /sky|cloud|player|hero/i.test( c.name ) );
		const ys = spots.map( ( s ) => { ray.set( s, down ); ray.far = 400; const hitting = ray.intersectObjects( things, true ).find( ( q ) => { for ( let p = q.object; p; p = p.parent ) if ( p === o ) return false; return q.object.visible; } ); return hitting ? hitting.point.y : null; } ), base = mid.y - size.y / 2, sea = game.sea;
		return ( p ) => { let best = null, d = Infinity; spots.forEach( ( s, i ) => { const e = Math.hypot( s.x - p.x, s.z - p.z ); if ( ys[ i ] !== null && e < d ) { d = e; best = ys[ i ]; } } ); return best ?? ( sea ? sea.level - 60 : base ); };

	}
	const q = new THREE.Quaternion(), e = new V3(), flatUp = new V3(), Y = new V3( 0, 1, 0 );
	function step( _, dt = 0 ) {

		if ( ! flying.size || game.playing && game.running === false ) return; dt = Math.min( dt, 0.05 );
		for ( const g of flying ) { let alive = false; for ( const p of g.list ) {

			p.age += dt; const m = p.m, x = m.position; if ( g.life > 0 && p.age > g.life ) { const k = 1 - ( p.age - g.life ) / 0.8; if ( k <= 0 ) { m.visible = false; continue; } m.scale.setScalar( k ); } alive = true;
			const lie = p.half.getComponent( p.thin ), wet = game.sea ? game.sea.height( x.x, x.z ) : - 1e9, deep = wet - x.y; // resting on its flattest side
			if ( p.still > 0.6 && deep < - lie ) continue;
			p.v.y -= 9.81 * dt; if ( deep > - lie ) { const k = Math.min( 1, ( deep + lie ) / ( 2 * lie + 0.01 ) ); p.v.y += 9.81 * k * ( p.light ? 1.9 : 0.45 ) * dt; p.v.multiplyScalar( Math.exp( - 2.2 * k * dt ) ); p.w.multiplyScalar( Math.exp( - 1.8 * k * dt ) ); }
			x.addScaledVector( p.v, dt ); const spin = p.w.length(); if ( spin > 1e-3 ) m.quaternion.premultiply( q.setFromAxisAngle( e.copy( p.w ).divideScalar( spin ), spin * dt ) );
			// how far this piece reaches down as it is turned now
			const R = m.matrix.makeRotationFromQuaternion( m.quaternion ).elements, reach = Math.abs( R[ 1 ] ) * p.half.x + Math.abs( R[ 5 ] ) * p.half.y + Math.abs( R[ 9 ] ) * p.half.z, low = p.floor + reach * 0.92;
			if ( x.y < low ) { x.y = low; if ( p.v.y < 0 ) p.v.y *= - 0.28; if ( p.v.y < 0.6 ) p.v.y = 0; const rub = Math.exp( - 5 * dt ); p.v.x *= rub; p.v.z *= rub; p.w.multiplyScalar( Math.exp( - 6 * dt ) );
				flatUp.set( 0, 0, 0 ).setComponent( p.thin, 1 ).applyQuaternion( m.quaternion ); if ( flatUp.y < 0 ) flatUp.negate(); q.setFromUnitVectors( flatUp, Y ); m.quaternion.premultiply( new THREE.Quaternion().slerp( q, 1 - Math.exp( - 7 * dt ) ) ); // it tips over onto its flat side
				if ( p.v.lengthSq() < 0.02 && flatUp.y > 0.999 ) p.still += dt; else p.still = 0; }

		} if ( ! alive ) g.clear(); }

	}
	/** Everything is whole again: at Stop and at every new run. */
	function restoreAll() { for ( const { handle } of [ ...broken.values() ] ) handle.restore(); }
	return { breakApart, restoreBroken: restoreAll };

}
