// Flicker (z-fighting) check: finds what makes surfaces shimmer, and can fix it. No model needed.
// Self-contained on purpose (no imports), like framing-check.js, so the harness can inject it into any page.
//
//   findFlicker( THREE, { roots, cameras, renderer } ) -> { ok, findings: [ { kind, objects, problem, fix } ], lines: [ short sentences ] }
//   fixFlicker( THREE, { roots, cameras, renderer } )  -> { fixed: [ short sentences ], left: findings still there }
//
// Three causes are checked:
//   coplanar     two meshes with faces in the same plane (within EPS) that overlap and look different: a path lying
//                exactly on the ground, a decal flush with a wall. Fix: lift the smaller one a few millimetres along
//                the face normal, and for a flat sheet also set polygonOffset on its material.
//   camera_range far / near so wide that the depth buffer runs out of precision. Fix: far and near from the scene size.
//   shadow_bias  a shadow-casting light with bias and normalBias both 0 (shadow acne). Fix: a small bias for its type.

export const FLICKER = {
	EPS: 0.002,          // planes closer than this (metres) fight
	MIN_AREA: 0.0004,    // a face smaller than this (m2) is ignored
	MIN_SHARE: 0.01,     // ...and so is a plane holding under 1% of its mesh's area (round shapes)
	MIN_OVERLAP: 0.05,   // overlap, as a share of the smaller face's box
	MAX_TRIS: 4000,      // triangles sampled per mesh
	MAX_RATIO: 1e6,      // camera far / near above this is flagged
	LIFT_MIN: 0.005, LIFT_MAX: 0.05, // metres an overlay is lifted (grows with the scene)
	MAX_FINDINGS: 12,
};

const round = ( n, p = 3 ) => + Number( n ).toFixed( p );
const nameOf = ( o ) => o.name || o.type;

function visible( o ) { for ( let p = o; p; p = p.parent ) if ( p.visible === false ) return false; return true; }

/** The directions a face can be seen from: its normal, the opposite, or both (material.side). */
function seenFrom( THREE, mats, sign ) {

	let front = false, back = false;
	for ( const m of mats ) { if ( m.side === THREE.DoubleSide ) front = back = true; else if ( m.side === THREE.BackSide ) back = true; else front = true; }
	return { pos: ( front && sign > 0 ) || ( back && sign < 0 ), neg: ( front && sign < 0 ) || ( back && sign > 0 ) };

}

/** The flat faces of one mesh, as planes in world space: { key, n (canonical normal), d, area, box (in-plane), pos, neg }. */
function meshPlanes( THREE, mesh, L = FLICKER ) {

	const g = mesh.geometry, pos = g?.attributes?.position;
	if ( ! pos || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh ) return null;
	const mats = [].concat( mesh.material ).filter( Boolean );
	if ( ! mats.length || mats.every( ( m ) => m.depthTest === false || m.visible === false ) ) return null;
	const idx = g.index, tris = ( idx ? idx.count : pos.count ) / 3 | 0;
	if ( tris < 1 ) return null;
	const step = Math.max( 1, Math.ceil( tris / L.MAX_TRIS ) );
	const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
	const u = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3( 0, 1, 0 ), right = new THREE.Vector3( 1, 0, 0 );
	const planes = new Map();
	let total = 0;
	for ( let t = 0; t < tris; t += step ) {

		const i0 = idx ? idx.getX( t * 3 ) : t * 3, i1 = idx ? idx.getX( t * 3 + 1 ) : t * 3 + 1, i2 = idx ? idx.getX( t * 3 + 2 ) : t * 3 + 2;
		a.fromBufferAttribute( pos, i0 ).applyMatrix4( mesh.matrixWorld );
		b.fromBufferAttribute( pos, i1 ).applyMatrix4( mesh.matrixWorld );
		c.fromBufferAttribute( pos, i2 ).applyMatrix4( mesh.matrixWorld );
		n.crossVectors( e1.subVectors( b, a ), e2.subVectors( c, a ) );
		const area = n.length() / 2 * step;
		if ( ! ( area > 0 ) ) continue;
		total += area;
		n.normalize();
		// canonical normal: rounded, and flipped so both sides of one plane share a key
		let nx = Math.round( n.x * 100 ) / 100, ny = Math.round( n.y * 100 ) / 100, nz = Math.round( n.z * 100 ) / 100, sign = 1;
		if ( ny < 0 || ( ny === 0 && ( nx < 0 || ( nx === 0 && nz < 0 ) ) ) ) { nx = - nx; ny = - ny; nz = - nz; sign = - 1; }
		const d = ( n.x * a.x + n.y * a.y + n.z * a.z ) * sign;
		const key = `${ nx + 0 },${ ny + 0 },${ nz + 0 }|${ Math.round( d / L.EPS ) }`;
		let p = planes.get( key );
		if ( ! p ) {

			const cn = new THREE.Vector3( nx, ny, nz ).normalize();
			planes.set( key, p = { nkey: `${ nx + 0 },${ ny + 0 },${ nz + 0 }`, slot: Math.round( d / L.EPS ), n: cn, d: 0, area: 0, areaPos: 0, areaNeg: 0, box: [ Infinity, Infinity, - Infinity, - Infinity ] } );

		}
		p.d += d * area; p.area += area;
		if ( sign > 0 ) p.areaPos += area; else p.areaNeg += area;
		u.crossVectors( p.n, Math.abs( p.n.y ) < 0.9 ? up : right ).normalize(); v.crossVectors( p.n, u );
		for ( const q of [ a, b, c ] ) { const x = q.dot( u ), y = q.dot( v ); if ( x < p.box[ 0 ] ) p.box[ 0 ] = x; if ( y < p.box[ 1 ] ) p.box[ 1 ] = y; if ( x > p.box[ 2 ] ) p.box[ 2 ] = x; if ( y > p.box[ 3 ] ) p.box[ 3 ] = y; }

	}
	const out = [];
	for ( const p of planes.values() ) {

		if ( p.area < L.MIN_AREA || p.area < total * L.MIN_SHARE ) continue;
		p.d /= p.area;
		const sp = p.areaPos > 0 ? seenFrom( THREE, mats, 1 ) : { pos: false, neg: false }, sn = p.areaNeg > 0 ? seenFrom( THREE, mats, - 1 ) : { pos: false, neg: false };
		p.pos = sp.pos || sn.pos; p.neg = sp.neg || sn.neg;
		out.push( p );

	}
	out.sort( ( x, y ) => y.area - x.area );
	const flat = out.length > 0 && out[ 0 ].area > total * 0.95; // a sheet: (nearly) everything in one plane
	return { planes: out.slice( 0, 12 ), flat };

}

/** Two surfaces that look the same do not visibly flicker (walls sharing a material, same plain colour). */
function lookSame( a, b ) {

	const ma = [].concat( a.material )[ 0 ], mb = [].concat( b.material )[ 0 ];
	if ( ma === mb ) return true;
	if ( ! ma || ! mb || ma.type !== mb.type || ma.map || mb.map || ma.opacity !== mb.opacity ) return false;
	return !! ma.color && !! mb.color && ma.color.getHex() === mb.color.getHex() && ( ma.emissive?.getHex() ?? 0 ) === ( mb.emissive?.getHex() ?? 0 );

}

/** The depth offset a mesh draws with (0 = none). Two surfaces with different offsets do not fight. */
const offsetOf = ( o ) => { const m = [].concat( o.material ).find( ( x ) => x && x.polygonOffset ); return m ? ( m.polygonOffsetFactor || 0 ) * 1000 + ( m.polygonOffsetUnits || 0 ) : 0; };

function sceneSize( THREE, roots ) {

	const box = new THREE.Box3();
	for ( const r of roots ) if ( visible( r ) ) box.expandByObject( r );
	if ( box.isEmpty() ) return { box, radius: 0, centre: new THREE.Vector3() };
	const s = box.getBoundingSphere( new THREE.Sphere() );
	return { box, radius: s.radius, centre: s.center };

}

function coplanarPairs( THREE, roots, L ) {

	const groups = new Map(); // normal key -> [ { mesh, plane, flat } ]
	for ( const r of roots ) r.traverse( ( o ) => {

		if ( ! o.isMesh || ! visible( o ) || o.parent?.userData?.place ) return; // a real place sorts its own layers (js/place.js)
		const mp = meshPlanes( THREE, o, L );
		if ( ! mp ) return;
		for ( const p of mp.planes ) { let list = groups.get( p.nkey ); if ( ! list ) groups.set( p.nkey, list = [] ); list.push( { mesh: o, plane: p, flat: mp.flat } ); }

	} );
	const pairs = [], seen = new Set();
	for ( const list of groups.values() ) {

		list.sort( ( x, y ) => x.plane.slot - y.plane.slot );
		for ( let i = 0; i < list.length; i ++ ) for ( let j = i + 1; j < list.length && list[ j ].plane.slot - list[ i ].plane.slot <= 1; j ++ ) {

			const A = list[ i ], B = list[ j ];
			if ( A.mesh === B.mesh || Math.abs( A.plane.d - B.plane.d ) >= L.EPS ) continue;
			// seen from the same side? (a crate's underside on the ground is not: nobody looks from below the floor)
			const pos = A.plane.pos && B.plane.pos, neg = A.plane.neg && B.plane.neg;
			const down = A.plane.n.y > 0.7; // canonical normal points up, so "neg" is the view from underneath
			if ( ! pos && ! ( neg && ! down ) ) continue;
			const a = A.plane.box, b = B.plane.box;
			const w = Math.min( a[ 2 ], b[ 2 ] ) - Math.max( a[ 0 ], b[ 0 ] ), h = Math.min( a[ 3 ], b[ 3 ] ) - Math.max( a[ 1 ], b[ 1 ] );
			if ( w < 0.01 || h < 0.01 ) continue;
			const areaA = ( a[ 2 ] - a[ 0 ] ) * ( a[ 3 ] - a[ 1 ] ), areaB = ( b[ 2 ] - b[ 0 ] ) * ( b[ 3 ] - b[ 1 ] );
			if ( w * h < Math.min( areaA, areaB ) * L.MIN_OVERLAP ) continue;
			if ( lookSame( A.mesh, B.mesh ) || offsetOf( A.mesh ) !== offsetOf( B.mesh ) ) continue;
			const [ over, under ] = areaA <= areaB ? [ A, B ] : [ B, A ];
			const id = over.mesh.uuid + '|' + under.mesh.uuid + '|' + over.plane.nkey;
			if ( seen.has( id ) ) continue;
			seen.add( id );
			pairs.push( { over, under, dir: over.plane.n.clone().multiplyScalar( pos ? 1 : - 1 ) } );

		}

	}
	return pairs;

}

const BIAS = { DirectionalLight: [ - 0.0004, 0.02 ], SpotLight: [ - 0.0004, 0.02 ], PointLight: [ - 0.003, 0.02 ] };

function sceneCameras( roots, cameras ) {

	const list = [ ...( cameras || [] ) ].filter( Boolean );
	for ( const r of roots ) r.traverse( ( o ) => { if ( o.isPerspectiveCamera && ! list.includes( o ) ) list.push( o ); } );
	return list.filter( ( c ) => c.isPerspectiveCamera );

}

/** The near and far a camera needs for this scene. */
function rangeFor( THREE, cam, size ) {

	const dist = cam.getWorldPosition( new THREE.Vector3() ).distanceTo( size.centre );
	const reach = Math.max( dist + size.radius, size.radius * 2, 10 );
	const far = Math.max( 200, Math.ceil( reach * 4 / 100 ) * 100 );
	return { near: Math.max( cam.near, Math.min( 0.1, far / 20000 ), far / FLICKER.MAX_RATIO * 2 ), far };

}

export function findFlicker( THREE, { roots = [], cameras = [], renderer = null } = {}, L = FLICKER ) {

	for ( const r of roots ) r.updateMatrixWorld?.( true );
	const findings = [], size = sceneSize( THREE, roots );
	const lift = Math.min( L.LIFT_MAX, Math.max( L.LIFT_MIN, round( size.radius * 5e-4 ) ) );

	for ( const p of coplanarPairs( THREE, roots, L ) ) {

		const o = p.over.mesh, sheet = p.over.flat;
		findings.push( { kind: 'coplanar', objects: [ nameOf( o ), nameOf( p.under.mesh ) ], lift, sheet, _o: o, _dir: p.dir,
			problem: `"${ nameOf( o ) }" lies in the same plane as "${ nameOf( p.under.mesh ) }"`,
			fix: `lift "${ nameOf( o ) }" ${ lift * 1000 } mm off the surface` + ( sheet ? ' and set polygonOffset on its material' : '' ) } );

	}

	if ( size.radius > 0 ) for ( const cam of sceneCameras( roots, cameras ) ) {

		const ratio = cam.far / cam.near;
		if ( ! ( ratio > L.MAX_RATIO ) ) continue;
		const want = rangeFor( THREE, cam, size );
		findings.push( { kind: 'camera_range', objects: [ nameOf( cam ) ], near: cam.near, far: cam.far, _cam: cam, _want: want,
			problem: `camera "${ nameOf( cam ) }" has near ${ cam.near } and far ${ cam.far } (ratio ${ ratio.toExponential( 0 ) }); the scene is about ${ round( size.radius * 2, 0 ) } m across`,
			fix: `set near ${ round( want.near ) } and far ${ want.far }, then camera.updateProjectionMatrix()` } );

	}

	if ( ! renderer || renderer.shadowMap?.enabled !== false ) for ( const r of roots ) r.traverse( ( o ) => {

		if ( ! o.isLight || ! o.castShadow || ! o.shadow || ! visible( o ) ) return;
		if ( o.shadow.bias !== 0 || o.shadow.normalBias !== 0 ) return;
		const [ bias, normalBias ] = BIAS[ o.type ] || BIAS.DirectionalLight;
		findings.push( { kind: 'shadow_bias', objects: [ nameOf( o ) ], _light: o, _bias: [ bias, normalBias ],
			problem: `light "${ nameOf( o ) }" casts shadows with bias 0 and normalBias 0 (striped shadows)`,
			fix: `set shadow.bias ${ bias } and shadow.normalBias ${ normalBias }` } );

	} );

	const shown = findings.slice( 0, L.MAX_FINDINGS );
	const lines = shown.map( ( f ) => `${ f.problem }: ${ f.fix }` );
	if ( findings.length > shown.length ) lines.push( `and ${ findings.length - shown.length } more` );
	return { ok: findings.length === 0, findings, lines };

}

function applyOne( THREE, f ) {

	if ( f.kind === 'coplanar' ) {

		const o = f._o, p = o.getWorldPosition( new THREE.Vector3() ).addScaledVector( f._dir, f.lift );
		o.position.copy( o.parent ? o.parent.worldToLocal( p ) : p );
		o.updateMatrixWorld( true );
		if ( f.sheet ) for ( const m of [].concat( o.material ) ) if ( m ) { m.polygonOffset = true; m.polygonOffsetFactor = - 1; m.polygonOffsetUnits = - 1; m.needsUpdate = true; }
		return `lifted "${ nameOf( o ) }" ${ f.lift * 1000 } mm` + ( f.sheet ? ' and set polygonOffset' : '' );

	}
	if ( f.kind === 'camera_range' ) {

		f._cam.near = round( f._want.near ); f._cam.far = f._want.far; f._cam.updateProjectionMatrix();
		return `camera "${ nameOf( f._cam ) }": near ${ f._cam.near }, far ${ f._cam.far }`;

	}
	if ( f.kind === 'shadow_bias' ) {

		f._light.shadow.bias = f._bias[ 0 ]; f._light.shadow.normalBias = f._bias[ 1 ];
		return `light "${ nameOf( f._light ) }": shadow bias ${ f._bias[ 0 ] }, normalBias ${ f._bias[ 1 ] }`;

	}
	return null;

}

/** Apply every fix. Stacked overlays (ground, road, road markings) need a pass per layer, so it repeats a few times. */
export function fixFlicker( THREE, ctx = {}, L = FLICKER ) {

	const fixed = [];
	let left = findFlicker( THREE, ctx, L );
	for ( let pass = 0; pass < 6 && ! left.ok; pass ++ ) {

		const moved = new Set();
		for ( const f of left.findings ) {

			if ( f.kind === 'coplanar' ) { if ( moved.has( f._o ) ) continue; moved.add( f._o ); }
			const s = applyOne( THREE, f );
			if ( s ) fixed.push( s );

		}
		left = findFlicker( THREE, ctx, L );

	}
	return { fixed, left: left.lines };

}
