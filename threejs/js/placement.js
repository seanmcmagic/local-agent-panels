// Placement: a scripted check for things in the wrong place, and helpers that put them in the right place first time.
// Self-contained on purpose (no imports), like flicker-check.js: the panel, the harness and exported games all load it.
//
//   findPlacement( THREE, { roots, intended } ) -> { ok, findings: [ { kind, objects, problem, fix } ], lines, counts }
//   fixPlacement( THREE, { roots } )            -> { fixed: [ sentences ], left: lines }   (floating, sunk, detached parts)
//   placementHelpers( THREE, scene )            -> { placeOn, stack, beside, scatter, surfaceAt, tagSurface }   (game.* in scripts)
//
// What is checked, per object name:
//   floating      its bottom has no surface within a small gap under it (a tree hovering over a terrace, a roof over its walls)
//   sunk          it is buried deep in the ground it stands on
//   detached      a part of one object does not touch any other part (a church roof above the nave)
//   loose         a part of one prop nearly reaches the rest but does not touch it (a mug handle a millimetre off the wall)
//   under         it sits under another object when it belongs beside it (a boat under a dock)
//   inside        it stands inside another object (a tree through a house)
//   wrong_surface it stands on a surface it does not belong on (a tree on a road, a boat on grass)
// Surfaces are told apart by userData.surface ('grass' | 'road' | 'water' | 'dock' | 'stairs' | 'building' | ...),
// or else by the object's name.

export const PLACE = {
	GAP: 0.05, GAP_REL: 0.03,   // a bottom this far over its surface floats: 5 cm, or 3% of the object's height if more
	FLY: 3,                     // ...but one more than 3 m (and 1.5x its height) up is taken as meant to fly
	SUNK: 0.3, SUNK_REL: 0.5,   // buried more than 30 cm and half its height (rocks, posts and roots are meant to be)
	DETACH_MAX: 3,              // parts further apart than this are separate things, not a broken object
	ROOM: 25,                   // an object 25x bigger in plan that encloses another is a room or yard, not a collision
	LIFT: 0.002,                // stack() gap: enough that the two faces do not flicker
	MAX: 12,                    // findings listed (the rest are counted)
};

const ROOTED = /rock|stone|boulder|pebble|root|post|pile|pillar|pylon|stump|anchor|foundation|reed|grass|cliff|buoy|wreck|wall|fence|stair|step|ramp|curb|kerb/i;
const AIR = /cloud|bird|gull|(^|[^a-z])sun([^a-z]|$)|moon|star|sky|balloon|plane|smoke|steam|spark|particle|rain|snow|drone|kite|ufo|glow|flame|fire|light|beam|flag|banner|sign|lantern|bulb|bubble|firefly|butterfly|rope|wire|cable/i;
const SURFACES = [
	[ 'water', /water|sea\b|ocean|lake|pond|river|canal|harbou?r_?water|bay\b/i ],
	[ 'road', /road|street|path|track|lane|pavement|sidewalk|plaza|square|quay/i ],
	[ 'dock', /dock|pier|jetty|bridge|boardwalk|wharf/i ],
	[ 'stairs', /stair|steps\b/i ],
	[ 'building', /house|building|church|chapel|shop|barn|hut|shed|cabin|cottage|tower|castle|roof|wall\b|garage|warehouse/i ],
	[ 'grass', /grass|lawn|ground|terrain|terrace|field|meadow|hill|island|land\b|beach|sand|soil|floor|garden|park\b/i ],
];
const KINDS = [ [ 'tree', /tree|pine|palm|oak|birch|fir\b|bush|shrub|hedge/i ], [ 'boat', /boat|ship|canoe|raft|yacht|dinghy|kayak/i ], [ 'vehicle', /\bcar\b|car_|truck|bus\b|van\b|cart|wagon/i ] ];
// Where a kind of thing belongs, and where it never does.
const BELONGS = { tree: { never: [ 'road', 'water', 'dock', 'stairs', 'building' ] }, boat: { only: [ 'water' ] }, vehicle: { never: [ 'water', 'building', 'stairs' ] } };
const THING = /lamp|light|lantern|bench|chair|table|sign|\bbin\b|trash|hydrant|mailbox|statue|fountain/i; // "Park Bench" is no park, "Street Lamp" no street
const BASE = new Set( [ 'grass', 'water', 'road', 'stairs' ] ); // what other things stand on

const nameOf = ( o ) => o.name || o.type;
const r2 = ( n ) => + Number( n ).toFixed( 2 );
function shown( o ) { for ( let p = o; p; p = p.parent ) if ( p.visible === false ) return false; return true; }
/**
 * A turn past a quarter circle comes back from a saved matrix (Stop, undo, an exported file) as x 180, 180 - y, z 180:
 * the same pose, but rotation.y no longer says where the thing faces, and scripts read it. Write it as one plain turn.
 */
export function wholeTurn( o ) {

	const r = o.rotation, half = ( a ) => Math.abs( Math.PI - Math.abs( a ) ) < 1e-4;
	if ( r && half( r.x ) && half( r.z ) ) r.set( 0, ( r.y >= 0 ? 1 : - 1 ) * Math.PI - r.y, 0 );

}

/** The surface type of an object: its own or a parent's userData.surface, else read from the names. */
export function surfaceOf( o ) {

	for ( let p = o; p; p = p.parent ) if ( p.userData?.surface ) return String( p.userData.surface );
	for ( let p = o; p && ! p.isScene; p = p.parent ) { const w = wordOf( p.name ); if ( w ) return w.surface || null; }
	return null;

}
/** The first known word in a name decides: "Tree_road" is a tree, "House_tree" a building. */
function wordOf( name ) {

	let best = null;
	const tryAll = ( list, key ) => { for ( const [ type, re ] of list ) { const m = re.exec( name || '' ); if ( m && ( ! best || m.index < best.at ) ) best = { at: m.index, [ key ]: type }; } };
	tryAll( KINDS, 'kind' ); tryAll( SURFACES, 'surface' );
	if ( best?.surface && THING.test( String( name ).slice( best.at ) ) ) return null;
	return best;

}
const kindOf = ( o ) => o.userData?.placeAs || wordOf( o.name )?.kind || null;
const kin = ( a, b ) => { const x = nameOf( a ), y = nameOf( b ); return x.length > 2 && y.length > 2 && ( x.startsWith( y ) || y.startsWith( x ) ); };

/** The outer box of an object. A tilted mesh is measured point by point: the box of its tilted box reaches far below its feet, and a house stood on
 *  that floats 10 m up. Measured once per mesh and place. */
const measured = new WeakMap(), tilted = ( m ) => { const e = m.matrixWorld.elements, y = [ e[ 1 ], e[ 5 ], e[ 9 ] ].map( Math.abs ).sort( ( a, b ) => a - b ); return y[ 1 ] > y[ 2 ] * 1e-3; };
export function boxOf( THREE, o ) {

	const leaning = []; o.traverse( ( m ) => { if ( m.isMesh && ! m.isSkinnedMesh && ! m.isInstancedMesh && m.geometry?.attributes.position && tilted( m ) ) leaning.push( m ); } );
	if ( ! leaning.length ) { const b = new THREE.Box3().setFromObject( o ); return b.isEmpty() ? null : b; }
	const b = new THREE.Box3(), one = new THREE.Box3(), odd = new Set( leaning );
	o.traverse( ( m ) => {

		const g = m.geometry; if ( ! g ) return;
		if ( odd.has( m ) ) {

			const key = m.matrixWorld.elements.join(), was = measured.get( m );
			if ( was?.key === key && was.g === g ) { b.union( was.box ); return; }
			const P = g.attributes.position, v = new THREE.Vector3(), box = new THREE.Box3(); for ( let i = 0; i < P.count; i ++ ) box.expandByPoint( v.fromBufferAttribute( P, i ).applyMatrix4( m.matrixWorld ) );
			measured.set( m, { key, g, box } ); b.union( box ); return;

		}
		if ( m.boundingBox !== undefined ) { if ( m.boundingBox === null ) m.computeBoundingBox(); one.copy( m.boundingBox ); } else { if ( ! g.boundingBox ) g.computeBoundingBox(); one.copy( g.boundingBox ); }
		if ( ! one.isEmpty() ) b.union( one.applyMatrix4( m.matrixWorld ) );

	} );
	return b.isEmpty() ? null : b;

}
function boxGap( a, b ) { // distance between two boxes and the axis they are apart on (0 = touching or overlapping)

	const d = [ Math.max( a.min.x - b.max.x, b.min.x - a.max.x, 0 ), Math.max( a.min.y - b.max.y, b.min.y - a.max.y, 0 ), Math.max( a.min.z - b.max.z, b.min.z - a.max.z, 0 ) ];
	const axis = d[ 1 ] >= d[ 0 ] && d[ 1 ] >= d[ 2 ] ? 1 : d[ 0 ] >= d[ 2 ] ? 0 : 2;
	return { gap: Math.hypot( d[ 0 ], d[ 1 ], d[ 2 ] ), axis, d };

}
const meshesOf = ( o ) => { const l = []; o.traverse( ( m ) => { if ( m.isMesh && ! m.isInstancedMesh && m.visible !== false ) l.push( m ); } ); return l; };
const partsOf = ( THREE, g ) => g.children.filter( ( c ) => shown( c ) && ! c.isLight && ! c.isCamera ).map( ( c ) => ( { o: c, box: boxOf( THREE, c ) } ) ).filter( ( p ) => p.box );

/** A group that only holds separate things (a village of houses) is opened up; a group whose parts touch is one object. */
function expand( THREE, o, depth = 0 ) {

	if ( ! shown( o ) || o.isLight || o.isCamera || o.userData?.helper ) return [];
	if ( ! o.isMesh && o.children.length >= 3 && depth < 3 ) {

		const parts = partsOf( THREE, o );
		const tol = 0.05, alone = parts.filter( ( p ) => ! parts.some( ( q ) => q !== p && boxGap( p.box, q.box ).gap <= tol ) ).length;
		if ( parts.length >= 3 && alone >= parts.length / 2 ) return parts.flatMap( ( p ) => expand( THREE, p.o, depth + 1 ) );

	}
	return [ o ];

}

function collect( THREE, roots ) {

	for ( const r of roots ) r.updateMatrixWorld?.( true );
	const units = [];
	for ( const r of roots ) for ( const o of expand( THREE, r ) ) {

		if ( o.isInstancedMesh || o.isPoints || o.isLine || o.isSprite ) continue;
		const box = boxOf( THREE, o );
		if ( ! box ) continue;
		const size = box.getSize( new THREE.Vector3() );
		units.push( { o, box, size, area: Math.max( size.x * size.z, 1e-6 ), surface: surfaceOf( o ), kind: kindOf( o ), meshes: meshesOf( o ) } );

	}
	const all = new THREE.Box3(); units.forEach( ( u ) => all.union( u.box ) );
	const span = all.isEmpty() ? new THREE.Vector3() : all.getSize( new THREE.Vector3() ), total = Math.max( span.x * span.z, 1e-6 );
	for ( const u of units ) {

		const flat = u.size.y < 0.25 * Math.min( u.size.x, u.size.z );
		u.flat = flat;
		u.base = ( BASE.has( u.surface ) && ( flat || u.area >= total * 0.02 || !! u.o.userData?.surface ) ) || ( flat && u.area >= total * 0.05 ) || u.area >= total * 0.3 || !! u.o.parent?.userData?.place; // streets and houses from the map stay where they are
		u.air = AIR.test( nameOf( u.o ) );

	}
	// a grid over the plan, so each object only meets its neighbours (an 800-object town stays cheap)
	const dims = units.filter( ( u ) => ! u.base ).map( ( u ) => Math.max( u.size.x, u.size.z ) ).sort( ( a, b ) => a - b );
	const cell = Math.min( 50, Math.max( 1, ( dims[ dims.length >> 1 ] || 2 ) * 2 ) ), grid = new Map(), big = [];
	for ( const u of units ) {

		const x0 = Math.floor( u.box.min.x / cell ), x1 = Math.floor( u.box.max.x / cell ), z0 = Math.floor( u.box.min.z / cell ), z1 = Math.floor( u.box.max.z / cell );
		if ( u.base || ( x1 - x0 + 1 ) * ( z1 - z0 + 1 ) > 64 ) { big.push( u ); continue; }
		u.cells = [];
		for ( let x = x0; x <= x1; x ++ ) for ( let z = z0; z <= z1; z ++ ) { const k = x + ',' + z; u.cells.push( k ); let l = grid.get( k ); if ( ! l ) grid.set( k, l = [] ); l.push( u ); }

	}
	const near = ( u ) => { const s = new Set( big ); for ( const k of u.cells || [] ) for ( const v of grid.get( k ) ) s.add( v ); s.delete( u ); return [ ...s ]; };
	return { units, near };

}

/** The first thing under (x, z) from height y, among the given units: { y, unit }. */
function below( THREE, ray, x, y, z, others, { from = null, top = y } = {} ) {

	// the ray starts above the object (top) so a surface it is sunk into is still hit from its front side;
	// hits above y (a roof over its head) do not count
	ray.set( new THREE.Vector3( x, top, z ), new THREE.Vector3( 0, - 1, 0 ) );
	ray.far = Infinity;
	let best = null;
	for ( const v of from ? [ from ] : others ) {

		if ( v.box.min.x > x || v.box.max.x < x || v.box.min.z > z || v.box.max.z < z || v.box.min.y > y ) continue;
		const hit = ray.intersectObjects( v.meshes, false ).find( ( h ) => h.point.y <= y );
		if ( hit && ( ! best || hit.point.y > best.y ) ) best = { y: hit.point.y, unit: v };

	}
	return best;

}

// --- loose parts: the real surfaces of one prop, not its boxes. A mug handle a millimetre off the wall, or a spout whose
// box overlaps the pot while the spout itself does not reach it.
const LOOSE = { SIZE: 4, TOL: 0.005, MIN: 0.0005, FAR: 0.2, REACH: 0.15, PIECES: 60, TRIS: 40000, MANY: 6, BUDGET_MS: 250 };
const CONTENTS = /(^|[^a-z])(coffee|tea|water|liquid|soup|drink|juice|glass|contents)([^a-z]|$)/i; // meant to sit a hair inside
const looseSeen = new WeakMap(); // object -> { sig, list }: an unchanged prop is measured once

/** The connected pieces of a prop in world space. A mesh is one piece, except a make_prop model, where one mesh can hold several. */
function piecesOf( THREE, meshes, split ) {

	const out = [], v = new THREE.Vector3(); let count = 0;
	for ( const m of meshes ) {

		const P = m.geometry?.attributes?.position; if ( ! P || m.isSkinnedMesh ) continue;
		const ix = m.geometry.index, n = ix ? ix.count : P.count; if ( ( count += n / 3 ) > LOOSE.TRIS ) return null;
		const pts = [], id = new Int32Array( P.count ), at = new Map();
		for ( let i = 0; i < P.count; i ++ ) { v.fromBufferAttribute( P, i ).applyMatrix4( m.matrixWorld ); const k = `${ Math.round( v.x * 1e5 ) },${ Math.round( v.y * 1e5 ) },${ Math.round( v.z * 1e5 ) }`; let j = at.get( k ); if ( j === undefined ) { j = pts.length; at.set( k, j ); pts.push( v.clone() ); } id[ i ] = j; }
		const up = pts.map( ( _, i ) => i ), root = ( a ) => { while ( up[ a ] !== a ) a = up[ a ] = up[ up[ a ] ]; return a; }, tris = [];
		for ( let i = 0; i + 2 < n; i += 3 ) {

			const a = id[ ix ? ix.getX( i ) : i ], b = id[ ix ? ix.getX( i + 1 ) : i + 1 ], c = id[ ix ? ix.getX( i + 2 ) : i + 2 ];
			if ( a === b || b === c || a === c ) continue;
			tris.push( [ a, b, c ] ); if ( split ) { up[ root( b ) ] = root( a ); up[ root( c ) ] = root( a ); }

		}
		const by = new Map();
		for ( const t of tris ) { const k = split ? root( t[ 0 ] ) : 0; if ( ! by.has( k ) ) by.set( k, [] ); const p = t.map( ( i ) => pts[ i ] ); by.get( k ).push( { p, box: new THREE.Box3().setFromPoints( p ) } ); }
		for ( const t of by.values() ) { const box = new THREE.Box3(); for ( const x of t ) box.union( x.box ); out.push( { m, t, box, whole: by.size === 1 } ); }

	}
	return out;

}

/** Do two pieces come within tol of each other? Crossing surfaces count, wherever their corners are. */
function touching( THREE, A, B, tol, w ) {

	const a = A.box.clone().expandByScalar( tol ), b = B.box.clone().expandByScalar( tol );
	if ( ! a.intersectsBox( B.box ) ) return false;
	const X = A.t.filter( ( t ) => t.box.intersectsBox( b ) ), Y = B.t.filter( ( t ) => t.box.intersectsBox( a ) );
	if ( X.length * Y.length > 2e7 ) return true; // too much to measure: give it the benefit of the doubt
	const one = ( S, T ) => S.some( ( s ) => { const sb = w.box.copy( s.box ).expandByScalar( tol ); return T.some( ( t ) => {

		if ( ! sb.intersectsBox( t.box ) ) return false;
		w.tri.set( ...t.p );
		for ( const p of s.p ) if ( w.tri.closestPointToPoint( p, w.v ).distanceToSquared( p ) <= tol * tol ) return true;
		for ( let e = 0; e < 3; e ++ ) { const p = s.p[ e ], q = s.p[ ( e + 1 ) % 3 ], len = p.distanceTo( q ); w.ray.origin.copy( p ); w.ray.direction.copy( q ).sub( p ).normalize(); if ( w.ray.intersectTriangle( ...t.p, false, w.v ) && w.v.distanceTo( p ) <= len ) return true;
			w.a.set( p, q ); for ( let k = 0; k < 3; k ++ ) if ( w.a.distanceSqToLine3( w.b.set( t.p[ k ], t.p[ ( k + 1 ) % 3 ] ), w.v, w.u ) <= tol * tol ) return true; }
		return false;

	} ); } );
	return one( X, Y ) || one( Y, X );

}

/** The shortest way from piece A to piece B: { gap, move (Vector3, A towards B) }, or null when it is further than far. */
function wayTo( THREE, A, B, far, w ) {

	let best = far * far, move = null;
	const go = ( S, T, sign ) => { const pts = new Set( S.t.flatMap( ( s ) => s.p ) ); for ( const p of pts ) { if ( T.box.distanceToPoint( p ) ** 2 >= best ) continue; for ( const t of T.t ) {

		const dx = Math.max( t.box.min.x - p.x, p.x - t.box.max.x, 0 ), dy = Math.max( t.box.min.y - p.y, p.y - t.box.max.y, 0 ), dz = Math.max( t.box.min.z - p.z, p.z - t.box.max.z, 0 );
		if ( dx * dx + dy * dy + dz * dz >= best ) continue;
		const d = w.tri.set( ...t.p ).closestPointToPoint( p, w.v ).distanceToSquared( p );
		if ( d < best ) { best = d; move = w.v.clone().sub( p ).multiplyScalar( sign ); }

	} } };
	go( A, B, 1 ); go( B, A, - 1 );
	// Edge against edge: long faces can come closest where neither has a corner.
	const r = Math.sqrt( best ), near = ( S, T ) => { const b = T.box.clone().expandByScalar( r ); return S.t.filter( ( t ) => t.box.intersectsBox( b ) ); }, X = near( A, B ), Y = near( B, A );
	if ( X.length * Y.length < 2e6 ) for ( const s of X ) { w.box.copy( s.box ).expandByScalar( Math.sqrt( best ) ); for ( const t of Y ) { if ( ! w.box.intersectsBox( t.box ) ) continue; for ( let e = 0; e < 9; e ++ ) {

		const i = e % 3, k = ( e / 3 ) | 0, d = w.a.set( s.p[ i ], s.p[ ( i + 1 ) % 3 ] ).distanceSqToLine3( w.b.set( t.p[ k ], t.p[ ( k + 1 ) % 3 ] ), w.v, w.u );
		if ( d < best ) { best = d; move = w.u.clone().sub( w.v ); }

	} } }
	return move && { gap: Math.sqrt( best ), move };

}

/** Parts of one prop that nearly reach the rest of it but do not: [ { name, to, gap, move, objects } ]. objects is empty when the part is not an object of its own. */
export function looseParts( THREE, o ) {

	const box = new THREE.Box3().setFromObject( o ), size = Math.max( ...box.getSize( new THREE.Vector3() ).toArray() );
	if ( box.isEmpty() || size > LOOSE.SIZE || o.userData?.source && o.userData.source !== 'sculta' ) return [];
	const made = o.userData?.source === 'sculta', meshes = meshesOf( o ).filter( ( m ) => shown( m ) && ! AIR.test( nameOf( m ) ) && ! CONTENTS.test( nameOf( m ) ) );
	if ( ! made && meshes.length < 2 || meshes.length > LOOSE.PIECES ) return [];
	const sig = meshes.map( ( m ) => m.geometry?.uuid + ( m.geometry?.attributes?.position?.version ?? 0 ) + m.matrixWorld.elements.map( ( e ) => e.toFixed( 5 ) ).join() ).join( ';' ), known = looseSeen.get( o );
	if ( known?.sig === sig ) return known.list;
	const done = ( list ) => { looseSeen.set( o, { sig, list } ); return list; };
	const P = piecesOf( THREE, meshes, made );
	if ( ! P || P.length < 2 || P.length > LOOSE.PIECES ) return done( [] );
	const tol = Math.max( LOOSE.MIN, size * LOOSE.TOL ), w = { box: new THREE.Box3(), tri: new THREE.Triangle(), v: new THREE.Vector3(), u: new THREE.Vector3(), a: new THREE.Line3(), b: new THREE.Line3(), ray: new THREE.Ray() };
	const up = P.map( ( _, i ) => i ), root = ( a ) => { while ( up[ a ] !== a ) a = up[ a ]; return a; };
	for ( let i = 0; i < P.length; i ++ ) for ( let j = i + 1; j < P.length; j ++ ) if ( root( i ) !== root( j ) && touching( THREE, P[ i ], P[ j ], tol, w ) ) up[ root( j ) ] = root( i );
	const by = new Map(); P.forEach( ( p, i ) => { const k = root( i ); if ( ! by.has( k ) ) by.set( k, [] ); by.get( k ).push( p ); } );
	const big = ( g ) => g.reduce( ( s, p ) => s + p.box.getSize( new THREE.Vector3() ).length(), 0 );
	const [ main, ...rest ] = [ ...by.values() ].sort( ( a, b ) => big( b ) - big( a ) );
	if ( ! rest.length || rest.length > LOOSE.MANY || rest.length > Math.max( 2, main.length ) ) return done( [] ); // many separate things: a collection
	const list = [];
	for ( const g of rest ) {

		const b = new THREE.Box3(); g.forEach( ( p ) => b.union( p.box ) );
		if ( P.some( ( p ) => ! g.includes( p ) && p.box.containsBox( b ) ) ) continue; // inside another part (what a bowl holds)
		let near = null;
		for ( const p of g ) for ( const q of P ) { if ( g.includes( q ) ) continue; const r = wayTo( THREE, p, q, near ? near.gap : Math.min( size * LOOSE.FAR, LOOSE.REACH ), w ); if ( r ) near = { ...r, p, q }; }
		if ( ! near ) continue; // far from everything: a thing of its own
		if ( b.min.y - box.min.y < size * 0.02 && Math.abs( near.move.y ) < near.gap * 0.7 ) continue; // stands on the ground beside the rest
		const objs = [ ...new Set( g.map( ( p ) => p.m ) ) ], own = g.every( ( p ) => p.whole );
		const label = ( p ) => own || nameOf( p.m ) !== nameOf( g[ 0 ].m ) || near.p.m !== near.q.m ? nameOf( p.m ) : 'a piece';
		list.push( { name: label( near.p ), to: near.p.m === near.q.m ? 'the rest' : nameOf( near.q.m ), gap: near.gap, move: near.move, at: b.getCenter( new THREE.Vector3() ), objects: own ? objs.filter( ( m ) => ! objs.some( ( x ) => { for ( let q = m.parent; q; q = q.parent ) if ( q === x ) return true; return false; } ) ) : [] } );

	}
	return done( list );

}

const mm = ( m ) => m < 0.0995 ? `${ + ( m * 1000 ).toFixed( 1 ) } mm` : `${ r2( m ) } m`;
/** One loose part in words, with the way to close it: used by the placement list and by make_prop. */
export function looseLine( f, of ) {

	const s = f.move.clone().multiplyScalar( 1 + 0.002 / Math.max( f.gap, 1e-6 ) ), n3 = ( x ) => + x.toFixed( 4 );
	return { problem: `"${ f.name }" of "${ of }" is not attached: ${ mm( f.gap ) } from ${ f.to === 'the rest' ? f.to : `"${ f.to }"` }`,
		fix: f.objects.length ? `move it by [${ n3( s.x ) }, ${ n3( s.y ) }, ${ n3( s.z ) }] so it goes a little into it` : `the loose piece is around [${ n3( f.at.x ) }, ${ n3( f.at.y ) }, ${ n3( f.at.z ) }]: rebuild it reaching a few millimetres into the part it belongs to` };

}

export function findPlacement( THREE, { roots = [], intended = '' } = {}, L = PLACE ) {

	const { units, near } = collect( THREE, roots );
	const ray = new THREE.Raycaster(), findings = [], t0 = performance.now();
	const meant = ( ...names ) => names.some( ( n ) => n && new RegExp( '(^|[^\\w])' + String( n ).replace( /[.*+?^${}()|[\]\\]/g, '\\$&' ) + '([^\\w]|$)' ).test( intended ) );
	const add = ( f ) => { if ( ! meant( ...f.objects.slice( 0, 1 ) ) ) findings.push( f ); };

	for ( const u of units ) {

		// --- parts that look attached by their boxes but whose surfaces do not meet (also for a prop alone in the scene, which counts as its own ground)
		if ( ! u.air && performance.now() - t0 < LOOSE.BUDGET_MS ) for ( const p of looseParts( THREE, u.o ) ) {

			const n = nameOf( u.o );
			if ( meant( p.name, n ) ) continue;
			add( { kind: 'loose', objects: [ p.name, n, p.to ], gap: p.gap, _os: p.objects, _move: p.move, ...looseLine( p, n ) } );

		}
		if ( u.base ) continue;
		const n = nameOf( u.o ), others = near( u ), c = u.box.getCenter( new THREE.Vector3() ), h = u.size.y;

		// --- what is it standing on?
		if ( ! u.air && ! ( u.surface === 'dock' && u.flat ) ) {

			const y0 = u.box.min.y + h * 0.9, tol = Math.max( L.GAP, h * L.GAP_REL );
			const pts = [ [ c.x, c.z ], [ c.x - u.size.x * 0.25, c.z - u.size.z * 0.25 ], [ c.x + u.size.x * 0.25, c.z - u.size.z * 0.25 ], [ c.x - u.size.x * 0.25, c.z + u.size.z * 0.25 ], [ c.x + u.size.x * 0.25, c.z + u.size.z * 0.25 ] ];
			let best = null, lowest = Infinity; // lowest: sunk only when every sample point is buried (a wall or dock across a terrace edge is not)
			for ( const [ x, z ] of pts ) {

				const hit = below( THREE, ray, x, y0, z, others, { top: u.box.max.y + 0.01 } );
				lowest = Math.min( lowest, hit ? hit.y : - Infinity );
				if ( hit && ( ! best || hit.y > best.y ) ) best = hit;
				if ( best && Math.abs( u.box.min.y - best.y ) <= tol ) break; // resting: no need to try the corners

			}
			if ( best ) {

				const gap = u.box.min.y - best.y, on = best.unit;
				u.on = on;
				if ( gap > tol && gap <= Math.max( L.FLY, h * 1.5 ) ) add( { kind: 'floating', objects: [ n, nameOf( on.o ) ], gap: r2( gap ), _o: u.o, _dy: - gap,
					problem: `"${ n }" floats ${ r2( gap ) } m above "${ nameOf( on.o ) }"`, fix: `lower it ${ r2( gap ) } m (game.placeOn)` } );
				else if ( on.base && on.surface !== 'water' && ! ROOTED.test( n ) && - gap > Math.max( L.SUNK, h * L.SUNK_REL ) && lowest - u.box.min.y > L.SUNK ) add( { kind: 'sunk', objects: [ n, nameOf( on.o ) ], gap: r2( gap ), _o: u.o, _dy: - gap,
					problem: `"${ n }" is sunk ${ r2( - gap ) } m into "${ nameOf( on.o ) }"`, fix: `raise it ${ r2( - gap ) } m (game.placeOn)` } );
				// --- the wrong kind of surface for this kind of thing
				const rule = BELONGS[ u.kind ], st = on.surface;
				if ( rule && st && gap <= Math.max( L.FLY, h ) && gap > - Math.max( 0.5, h * 0.25 ) && ( rule.never?.includes( st ) || ( rule.only && ! rule.only.includes( st ) ) ) )
					add( { kind: 'wrong_surface', objects: [ n, nameOf( on.o ) ], surface: st, problem: `"${ n }" (${ u.kind }) stands on "${ nameOf( on.o ) }" (${ st })`,
						fix: rule.only ? `move it onto ${ rule.only.join( ' or ' ) }` : `move it off the ${ st }` } );

			}

		}

		// --- under or inside another object
		const pole = h >= 2 && h >= 4 * Math.max( u.size.x, u.size.z ) && /lamp|light|pole/i.test( n ), low = pole ? 0.3 : h * 0.25; // a lamp post goes through a low seat as well
		if ( pole || ! u.air && ! ROOTED.test( n ) ) for ( const v of others ) {

			if ( v.base || v.air || ROOTED.test( nameOf( v.o ) ) || v === u.on && v.surface === 'dock' || kin( u.o, v.o ) || v.area < u.area ) continue;
			if ( c.x < v.box.min.x || c.x > v.box.max.x || c.z < v.box.min.z || c.z > v.box.max.z || v.box.max.y < u.box.min.y + low ) continue;
			if ( ! u.kind && v.area >= u.area * L.ROOM && v.box.containsBox( u.box ) ) continue; // a room, a yard, a fenced field
			const top = below( THREE, ray, c.x, Math.max( u.box.max.y, v.box.max.y ) + 1, c.z, null, { from: v } );
			if ( ! top || top.y <= u.box.min.y + low ) continue;
			if ( top.y < u.box.min.y + h * 0.45 && u.meshes.some( ( m ) => m.isSkinnedMesh ) ) continue; // somebody sits on it
			const under = top.y >= u.box.max.y - h * 0.05;
			if ( under && ! ( u.kind && ( v.surface === 'dock' || v.surface === 'building' ) ) ) continue; // under: only things that belong beside (boat, car, tree)
			const word = under && v.surface !== 'building' ? 'under' : 'inside';
			add( { kind: word, objects: [ n, nameOf( v.o ) ], problem: `"${ n }" is ${ word } "${ nameOf( v.o ) }"`,
				fix: `move it beside "${ nameOf( v.o ) }" (game.beside)` } );
			break;

		}

		// --- parts of one object that do not touch any other part
		if ( ! u.o.isMesh && u.o.children.length >= 2 ) {

			const parts = partsOf( THREE, u.o ), tol = Math.max( 0.03, Math.max( u.size.x, u.size.y, u.size.z ) * 0.01 );
			const pairs = new Set();
			if ( parts.length <= 40 ) for ( const p of parts ) {

				if ( AIR.test( nameOf( p.o ) ) ) continue;
				let nearest = null;
				for ( const q of parts ) { if ( q === p ) continue; const g = boxGap( p.box, q.box ); if ( ! nearest || g.gap < nearest.gap ) nearest = { ...g, q }; }
				if ( ! nearest || nearest.gap <= tol || nearest.gap > L.DETACH_MAX ) continue;
				if ( findings.some( ( f ) => f.kind === 'loose' && f.objects[ 1 ] === n && f.objects[ 0 ] === nameOf( p.o ) ) ) continue; // said once, with the exact gap
				if ( nearest.axis === 1 && p.box.min.y < nearest.q.box.min.y ) continue; // report the upper one of a pair, once
				const pair = [ p.o.id, nearest.q.o.id ].sort().join( '-' ); if ( pairs.has( pair ) ) continue; pairs.add( pair );
				const dir = [ 0, 0, 0 ]; dir[ nearest.axis ] = ( [ p.box.min.x, p.box.min.y, p.box.min.z ][ nearest.axis ] > [ nearest.q.box.min.x, nearest.q.box.min.y, nearest.q.box.min.z ][ nearest.axis ] ? - 1 : 1 ) * nearest.d[ nearest.axis ];
				add( { kind: 'detached', objects: [ nameOf( p.o ), n, nameOf( nearest.q.o ) ], gap: r2( nearest.gap ), _o: p.o, _move: dir,
					problem: `"${ nameOf( p.o ) }" of "${ n }" is ${ r2( nearest.gap ) } m away from "${ nameOf( nearest.q.o ) }"`, fix: nearest.axis === 1 ? `set it on top (game.stack)` : `move it ${ r2( nearest.gap ) } m to touch` } );

			}

		}


	}

	const order = { inside: 0, under: 1, floating: 2, detached: 3, loose: 3, wrong_surface: 4, sunk: 5 };
	findings.sort( ( a, b ) => order[ a.kind ] - order[ b.kind ] || ( b.gap || 0 ) - ( a.gap || 0 ) );
	const counts = {}; for ( const f of findings ) counts[ f.kind ] = ( counts[ f.kind ] || 0 ) + 1;
	// the worst few of each kind first, so one kind cannot crowd out the others
	const kinds = Object.keys( counts ), per = Math.max( 2, Math.ceil( L.MAX / Math.max( 1, kinds.length ) ) ), took = {}, shown_ = [];
	for ( const f of findings ) { if ( ( took[ f.kind ] = ( took[ f.kind ] || 0 ) + 1 ) <= per && shown_.length < L.MAX ) shown_.push( f ); }
	const lines = shown_.map( ( f ) => `${ f.problem }: ${ f.fix }` );
	if ( findings.length > shown_.length ) lines.push( `and ${ findings.length - shown_.length } more (${ kinds.map( ( k ) => `${ counts[ k ] } ${ k.replace( '_', ' ' ) }` ).join( ', ' ) } in all)` );
	return { ok: findings.length === 0, findings, lines, counts, objects: units.length };

}

function shift( THREE, o, dx, dy, dz ) {

	const p = o.getWorldPosition( new THREE.Vector3() ).add( new THREE.Vector3( dx, dy, dz ) );
	o.position.copy( o.parent ? o.parent.worldToLocal( p ) : p );
	o.updateMatrixWorld( true );

}

/** Apply what can be fixed without a decision: floating and sunk objects go onto their surface, loose parts back onto their object. */
export function fixPlacement( THREE, ctx = {}, L = PLACE ) {

	const fixed = [];
	let left = findPlacement( THREE, ctx, L );
	for ( let pass = 0; pass < 3; pass ++ ) {

		let moved = 0;
		for ( const f of left.findings ) {

			if ( f.kind === 'floating' || f.kind === 'sunk' ) { shift( THREE, f._o, 0, f._dy, 0 ); fixed.push( `${ f.kind === 'sunk' ? 'raised' : 'lowered' } "${ f.objects[ 0 ] }" ${ Math.abs( r2( f._dy ) ) } m onto "${ f.objects[ 1 ] }"` ); moved ++; }
			else if ( f.kind === 'detached' ) { const m = f._move, lift = m[ 1 ] < 0 ? L.LIFT : 0; shift( THREE, f._o, m[ 0 ], m[ 1 ] + lift, m[ 2 ] ); fixed.push( `moved "${ f.objects[ 0 ] }" ${ f.gap } m onto "${ f.objects[ 2 ] }"` ); moved ++; }
			else if ( f.kind === 'loose' && f._os.length ) { const k = 1 + 0.002 / Math.max( f.gap, 1e-6 ); for ( const o of f._os ) shift( THREE, o, f._move.x * k, f._move.y * k, f._move.z * k ); fixed.push( `moved "${ f.objects[ 0 ] }" ${ mm( f.gap ) } to join "${ f.objects[ 2 ] }"` ); moved ++; }

		}
		if ( ! moved ) break;
		left = findPlacement( THREE, ctx, L );

	}
	return { fixed, left: left.lines, counts: left.counts };

}

/**
 * Helpers for scripts (game.placeOn and friends). Objects can be given as an object or by name.
 *   surfaceAt( x, z, { ignore, only } )            -> { y, object, surface } of what is under that point, or null
 *   placeOn( obj, target?, { sink, only } )        -> rest obj's bottom on what is under it. target: nothing (stay at its x, z),
 *                                                     [ x, z ] (go there first), an object (land on that object), or a kind of surface ('water')
 *   stack( top, bottom, gap = 0.002, { center } )  -> top's bottom on bottom's top (a roof on its walls), with a hair of a gap
 *   beside( obj, target, { side, gap, along, on } )-> next to target's footprint ('x+' | 'x-' | 'z+' | 'z-'), then onto the surface `on`
 *   scatter( make, { count, area, avoid, margin, spacing, only, seed } ) -> objects placed at random spots that are free
 *   tagSurface( obj, type )                         -> mark what kind of surface an object is
 */
export function placementHelpers( THREE, scene ) {

	const ray = new THREE.Raycaster();
	const get = ( x ) => ( typeof x === 'string' ? scene.getObjectByName( x ) : x ) || null;
	const need = ( x, what ) => { const o = get( x ); if ( ! o || ! o.isObject3D ) throw new Error( `${ what }: no object ${ typeof x === 'string' ? `named "${ x }"` : 'given' }` ); return o; };
	const box = ( o ) => { o.updateWorldMatrix( true, true ); return boxOf( THREE, o ) || new THREE.Box3(); };
	const within = ( o, root ) => { for ( let p = o; p; p = p.parent ) if ( p === root ) return true; return false; };
	const types = ( only ) => ( only == null ? null : [].concat( only ) );

	function surfaceAt( x, z, { ignore = null, only = null, onto = null } = {} ) {

		scene.updateMatrixWorld( true );
		ray.set( new THREE.Vector3( x, 1e5, z ), new THREE.Vector3( 0, - 1, 0 ) ); ray.far = Infinity;
		const skip = [].concat( ignore || [] ).map( get ).filter( Boolean ), want = types( only ), target = onto ? get( onto ) : null;
		for ( const hit of ray.intersectObjects( target ? [ target ] : scene.children, true ) ) {

			const o = hit.object;
			if ( ! o.isMesh || o.userData?.helper || o.parent?.userData?.helper || skip.some( ( s ) => within( o, s ) ) ) continue;
			let seen = true; for ( let p = o; p; p = p.parent ) if ( p.visible === false ) seen = false;
			if ( ! seen ) continue;
			const surface = surfaceOf( o );
			if ( want && ! want.includes( surface ) ) return null; // the top surface here is the wrong kind
			let top = o; while ( top.parent && ! top.parent.isScene ) top = top.parent;
			return { y: hit.point.y, object: top, surface, point: hit.point.clone() };

		}
		return null;

	}

	function placeOn( obj, target = null, { sink = null, only = null } = {} ) {

		const o = need( obj, 'placeOn' );
		sink ??= + o.userData?.sink || 0; // a boat sits a little in the water (userData.sink, set by game.kit.boat)
		let onto = null;
		if ( Array.isArray( target ) || ( target && target.isVector3 ) || ( target && typeof target === 'object' && ! target.isObject3D && 'x' in target ) ) {

			const [ x, z ] = Array.isArray( target ) ? [ target[ 0 ], target[ target.length - 1 ] ] : [ target.x, target.z ];
			const c = box( o ).getCenter( new THREE.Vector3() );
			shift( THREE, o, x - c.x, 0, z - c.z );

		} else if ( typeof target === 'string' && ! get( target ) && SURFACES.some( ( [ t ] ) => t === target.toLowerCase() ) ) only = target.toLowerCase(); // a kind of surface: 'water'
		else if ( target != null ) onto = need( target, 'placeOn' );
		let b = box( o ), c = b.getCenter( new THREE.Vector3() );
		let hit = surfaceAt( c.x, c.z, { ignore: o, only, onto } );
		if ( ! hit && onto ) { const t = box( onto ).getCenter( new THREE.Vector3() ); shift( THREE, o, t.x - c.x, 0, t.z - c.z ); b = box( o ); c = b.getCenter( new THREE.Vector3() ); hit = surfaceAt( c.x, c.z, { ignore: o, only, onto } ); }
		// Somebody put at a spot stands on the ground there, not in the palm or on the roof of the car above it.
		let person = false; o.traverse( ( m ) => { if ( m.isSkinnedMesh ) person = true; } );
		if ( person && ! onto && ! only ) { const skip = [ o ], under = target == null ? [ 'tree' ] : [ 'tree', 'vehicle' ]; while ( hit && under.includes( kindOf( hit.object ) ) && skip.length < 20 ) { skip.push( hit.object ); hit = surfaceAt( c.x, c.z, { ignore: skip } ); } }
		if ( ! hit ) return null;
		// a tree or a car asked onto a spot inside a house belongs next to it, not on its roof
		let out = null; const never = BELONGS[ kindOf( o ) ]?.never;
		if ( ! onto && ! only && hit.surface === 'building' && never?.includes( 'building' ) ) {

			const w = box( hit.object ), half = kindOf( o ) === 'tree' ? 0 : Math.max( b.max.x - b.min.x, b.max.z - b.min.z ) / 2, gap = 0.6 + half; // a crown may reach over the roof, a car may not
			const ways = [ [ w.min.x - gap - c.x, 0 ], [ w.max.x + gap - c.x, 0 ], [ 0, w.min.z - gap - c.z ], [ 0, w.max.z + gap - c.z ] ].map( ( [ x, z ] ) => ( { x, z, far: Math.abs( x + z ), hit: surfaceAt( c.x + x, c.z + z, { ignore: o } ) } ) ).filter( ( q ) => q.hit && q.hit.surface !== 'building' ).sort( ( p, q ) => p.far - q.far );
			const way = ways.find( ( q ) => ! never.includes( q.hit.surface ) ) || ways[ 0 ];
			if ( way ) { out = nameOf( hit.object ); shift( THREE, o, way.x, 0, way.z ); hit = way.hit; }

		}
		shift( THREE, o, 0, hit.y - sink - b.min.y, 0 );
		return { y: r2( hit.y ), on: nameOf( hit.object ), surface: hit.surface, ...( out ? { moved_out_of: out, position: [ r2( o.position.x ), r2( o.position.z ) ] } : {} ) };

	}

	function stack( top, bottom, gap = PLACE.LIFT, { center = false } = {} ) {

		const t = need( top, 'stack' ), u = need( bottom, 'stack' ), tb = box( t ), ub = box( u );
		const tc = tb.getCenter( new THREE.Vector3() ), uc = ub.getCenter( new THREE.Vector3() );
		shift( THREE, t, center ? uc.x - tc.x : 0, ub.max.y + gap - tb.min.y, center ? uc.z - tc.z : 0 );
		return { y: r2( ub.max.y + gap ), on: nameOf( u ) };

	}

	function beside( obj, target, { side = 'x+', gap = 0.5, along = 0, on = null, only = null, sink = null } = {} ) {

		const o = need( obj, 'beside' ), t = need( target, 'beside' ), ob = box( o ), tb = box( t );
		const os = ob.getSize( new THREE.Vector3() ), oc = ob.getCenter( new THREE.Vector3() ), ts = tb.getSize( new THREE.Vector3() ), tc = tb.getCenter( new THREE.Vector3() );
		const s = String( side ).toLowerCase(), sign = /-|left|back|west|north/.test( s ) ? - 1 : 1, onX = /x|left|right|east|west/.test( s );
		const x = onX ? tc.x + sign * ( ts.x / 2 + gap + os.x / 2 ) : tc.x + along * ts.x;
		const z = onX ? tc.z + along * ts.z : tc.z + sign * ( ts.z / 2 + gap + os.z / 2 );
		shift( THREE, o, x - oc.x, 0, z - oc.z );
		return placeOn( o, on, { only, sink } ) || { y: null, on: null, surface: null };

	}

	function scatter( make, { count = 10, area = null, avoid = [], margin = 0.5, spacing = 1, only = null, on = null, seed = 1, tries = 40, sink = 0 } = {} ) {

		if ( typeof make !== 'function' ) throw new Error( 'scatter: the first argument makes one object: ( i ) => object' );
		let s = ( seed >>> 0 ) || 1; const rnd = () => ( s = ( s * 16807 ) % 2147483647 ) / 2147483647;
		const a = area || ( () => { const b = on ? box( need( on, 'scatter' ) ) : box( scene ); return [ b.min.x, b.min.z, b.max.x, b.max.z ]; } )();
		const all = ( x ) => ( typeof x === 'string' && x.endsWith( '*' ) ? scene.children.filter( ( c ) => ( c.name || '' ).startsWith( x.slice( 0, - 1 ) ) ) : [ x ] ); // 'House_*': every object whose name starts so
		const keepOut = [].concat( avoid || [] ).flatMap( all ).map( ( x ) => ( Array.isArray( x ) ? { min: { x: x[ 0 ], z: x[ 1 ] }, max: { x: x[ 2 ], z: x[ 3 ] } } : box( need( x, 'scatter avoid' ) ) ) );
		const placed = [], spots = [];
		let skipped = 0;
		for ( let i = 0; i < count; i ++ ) {

			let spot = null;
			for ( let t = 0; t < tries && ! spot; t ++ ) {

				const x = a[ 0 ] + rnd() * ( a[ 2 ] - a[ 0 ] ), z = a[ 1 ] + rnd() * ( a[ 3 ] - a[ 1 ] );
				if ( keepOut.some( ( b ) => x > b.min.x - margin && x < b.max.x + margin && z > b.min.z - margin && z < b.max.z + margin ) ) continue;
				if ( spots.some( ( p ) => Math.hypot( p[ 0 ] - x, p[ 1 ] - z ) < spacing ) ) continue;
				const hit = surfaceAt( x, z, { ignore: placed, only, onto: on } );
				if ( hit ) spot = [ x, z ];

			}
			if ( ! spot ) { skipped ++; continue; }
			const o = make( placed.length, spot[ 0 ], spot[ 1 ] );
			if ( ! o || ! o.isObject3D ) throw new Error( 'scatter: make( i ) must return an object' );
			if ( ! o.parent ) scene.add( o );
			spots.push( spot );
			placeOn( o, spot, { sink, only } );
			placed.push( o );

		}
		return { placed, skipped };

	}

	const tagSurface = ( obj, type ) => { const o = need( obj, 'tagSurface' ); o.userData.surface = String( type ); return o; };
	return { surfaceAt, placeOn, stack, beside, scatter, tagSurface };

}
