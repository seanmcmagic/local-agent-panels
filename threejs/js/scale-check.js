// Scale and shape: objects whose size does not fit what their name says, and roofs that open upward.
// Self-contained (no imports). The size sheet is data: shared/agent-core/sizes.json, passed in.
//
//   findScale( THREE, { roots, sizes, intended } ) -> { ok, findings: [ { kind, objects, problem, fix } ], lines }
//   fixScale( THREE, ctx )                          -> { fixed: [ sentences ] }   (resizes about the object's base)
//   sizeOf( sizes, word )                           -> the sheet's row for a word ('door'), or null

const PART = /post|pile|leaf|leaves|trunk|branch|crown|foliage|roof|chimney|plank|deck|rail|step|stair|lamp|light|glow|sign|frame|handle|knob|wheel|leg|seat|mast|hull|sail|oar|panel|glass|pane|sill|beam|rope|chain|stripe|line|mark|shadow|edge|kerb|curb|top|base|cap|rim|ring|stone|log|flame|smoke|hinge|shutter|awning|gutter|side|end|part|piece|dash|paint|ground|floor|verge|puddle|crossing|tile|cone|barrier/i;
const r2 = ( n ) => + Number( n ).toFixed( 2 );
const rows = ( sizes ) => ( sizes?.sizes || [] ).map( ( s ) => ( s._re ? s : Object.assign( s, { _re: new RegExp( s.words, 'i' ) } ) ) );

/** The sheet row a name stands for: the first known word in it. A part is named after its parent ("House_1_door" is a door). */
function rowFor( sizes, o ) {

	let name = o.name || '';
	const parent = o.parent && ! o.parent.isScene ? o.parent.name || '' : '';
	const part = !! parent && name.toLowerCase().startsWith( parent.toLowerCase() ) && name.length > parent.length;
	if ( part ) name = name.slice( parent.length );
	const hits = [];
	for ( const s of rows( sizes ) ) { const m = s._re.exec( name ); if ( m ) hits.push( { at: m.index, end: m.index + m[ 0 ].length, row: s } ); }
	if ( ! hits.length ) return null;
	hits.sort( ( a, b ) => a.at - b.at );
	// "dock_post_3" is a post and "palm_leaf_2" a leaf: a part word after the match means the name is about the part.
	// Two different kinds in one name ("Tree_road") is anyone's guess: leave it alone.
	if ( new Set( hits.map( ( h ) => h.row.id ) ).size > 1 || PART.test( name.slice( 0, hits[ 0 ].at ) + ' ' + name.slice( hits[ 0 ].end ) ) ) return null;
	// a part of something that is itself on the sheet takes its size from that: a boat's "cabin" is not a house
	for ( let p = o.parent; p && ! p.isScene; p = p.parent ) { const up = rows( sizes ).find( ( s ) => s._re.test( p.name || '' ) ); if ( up && up.id !== hits[ 0 ].row.id && ! part ) return null; }
	return hits[ 0 ].row;

}
export const sizeOf = ( sizes, word ) => rows( sizes ).find( ( s ) => s.id === word || s._re.test( String( word ) ) ) || null;

function measure( THREE, o, row ) {

	const b = new THREE.Box3().setFromObject( o );
	if ( b.isEmpty() ) return null;
	const s = b.getSize( new THREE.Vector3() );
	// A part's height is how high its top stands over the base of the object it belongs to: a stall's table is its
	// top board (8 cm thick, 0.75 m up), a house's door reaches 2 m above the floor.
	const part = o.parent && ! o.parent.isScene && ( o.name || '' ).toLowerCase().startsWith( ( o.parent.name || '\u0000' ).toLowerCase() );
	const base = part && row.measure === 'height' ? new THREE.Box3().setFromObject( o.parent ).min.y : b.min.y;
	const v = row.measure === 'height' ? b.max.y - base : row.measure === 'width' ? Math.min( s.x, s.z ) : Math.max( s.x, s.z );
	return { v, box: b, word: row.measure === 'height' ? 'tall' : row.measure === 'width' ? 'wide' : 'long' };

}

/** A roof must not be highest at its edges: the top of a gable or hip roof is a ridge or a point over the middle. */
function roofShape( THREE, house, roofs ) {

	const pts = [], v = new THREE.Vector3();
	for ( const m of roofs ) { const p = m.geometry?.attributes?.position; if ( ! p ) continue; m.updateWorldMatrix( true, false ); const step = Math.max( 1, Math.floor( p.count / 600 ) ); for ( let i = 0; i < p.count; i += step ) pts.push( v.fromBufferAttribute( p, i ).applyMatrix4( m.matrixWorld ).clone() ); }
	if ( pts.length < 4 ) return null;
	const b = new THREE.Box3().setFromPoints( pts ), s = b.getSize( new THREE.Vector3() ), c = b.getCenter( new THREE.Vector3() );
	if ( s.y < 0.15 || s.y < 0.05 * Math.max( s.x, s.z ) ) return null; // a flat roof
	let ridge = false, valley = false;
	for ( const a of [ 'x', 'z' ] ) {

		const half = s[ a ] / 2; if ( half < 0.2 ) continue;
		const mid = Math.max( - Infinity, ...pts.filter( ( p ) => Math.abs( p[ a ] - c[ a ] ) < half * 0.25 ).map( ( p ) => p.y ) );
		const edge = Math.max( - Infinity, ...pts.filter( ( p ) => Math.abs( p[ a ] - c[ a ] ) > half * 0.8 ).map( ( p ) => p.y ) );
		if ( ! isFinite( mid ) || ! isFinite( edge ) ) continue; // nothing over the middle to compare (a slab)
		if ( mid > edge + s.y * 0.2 ) ridge = true;
		if ( edge > mid + s.y * 0.3 ) valley = true;

	}
	return valley && ! ridge ? { height: s.y } : null;

}

export function findScale( THREE, { roots = [], sizes = null, intended = '' } = {} ) {

	const findings = [], slack = sizes?.slack || 1.6;
	const meant = ( n ) => !! n && new RegExp( '(^|[^\\w])' + String( n ).replace( /[.*+?^${}()|[\]\\]/g, '\\$&' ) + '([^\\w]|$)' ).test( intended );
	const visit = ( o, depth ) => {

		if ( o.visible === false || o.isLight || o.isCamera || o.userData?.helper || o.userData?.place || o.userData?.realPerson || o.isInstancedMesh ) return; // game.realPerson makes people their true size: one who sits or lies is not a short person, // a real place (js/place.js) has its true size already
		const row = o.name && sizes ? rowFor( sizes, o ) : null;
		if ( row && ! meant( o.name ) ) {

			const m = measure( THREE, o, row );
			const paint = m && row.id === 'road' && m.v < 0.6; // "lane_3", 25 cm wide: a painted line, not a road
			if ( m && ! paint && ( m.v > row.max * slack || m.v < row.min / slack ) ) {

				const k = r2( row.typical / m.v );
				findings.push( { kind: 'scale', objects: [ o.name ], _o: o, _k: row.typical / m.v, problem: `"${ o.name }" is ${ r2( m.v ) } m ${ m.word }; a ${ row.id.replace( '_', ' ' ) } is ${ row.min } to ${ row.max } m`, fix: `scale it by ${ k }` } );
				return; // its parts are off by the same factor

			}

		}
		if ( o.userData?.source ) return; // a finished model: its parts fit each other (the flap of a bin called "door" was made nine times bigger)
		// roofs: all meshes named roof under this object, when it is a building or holds a roof directly
		if ( ! o.isMesh && o.children.length && ! meant( o.name ) ) {

			const roofs = o.children.filter( ( c ) => /roof/i.test( c.name || '' ) ).flatMap( ( c ) => { const l = []; c.traverse( ( m ) => { if ( m.isMesh ) l.push( m ); } ); return l; } );
			const bad = roofs.length ? roofShape( THREE, o, roofs ) : null;
			if ( bad ) findings.push( { kind: 'roof_shape', objects: [ o.name || 'roof' ], problem: `the roof of "${ o.name }" is highest at its edges and lowest in the middle (an open book)`, fix: 'turn each slope the other way so they meet at a ridge over the middle of the house (game.kit.house builds one)' } );

		}
		if ( depth < 3 ) for ( const c of o.children ) visit( c, depth + 1 );

	};
	for ( const r of roots ) { r.updateWorldMatrix?.( true, true ); visit( r, 0 ); }
	const lines = findings.slice( 0, 8 ).map( ( f ) => `${ f.problem }: ${ f.fix }` );
	if ( findings.length > 8 ) lines.push( `and ${ findings.length - 8 } more` );
	return { ok: ! findings.length, findings, lines };

}

/** Resize what is the wrong size, keeping its base where it stands. */
export function fixScale( THREE, ctx ) {

	const fixed = [];
	for ( const f of findScale( THREE, ctx ).findings ) {

		if ( f.kind !== 'scale' ) continue;
		const o = f._o, before = new THREE.Box3().setFromObject( o ), c = before.getCenter( new THREE.Vector3() );
		o.scale.multiplyScalar( f._k ); o.updateWorldMatrix( true, true );
		const after = new THREE.Box3().setFromObject( o ), ac = after.getCenter( new THREE.Vector3() );
		const p = o.getWorldPosition( new THREE.Vector3() ).add( new THREE.Vector3( c.x - ac.x, before.min.y - after.min.y, c.z - ac.z ) );
		o.position.copy( o.parent ? o.parent.worldToLocal( p ) : p ); o.updateWorldMatrix( true, true );
		fixed.push( `scaled "${ f.objects[ 0 ] }" by ${ r2( f._k ) }` );

	}
	return { fixed };

}
