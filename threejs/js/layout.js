// Layout first: a scene planned as zones on a map before anything is built. The model names each zone (what it is,
// where its middle is, how big, how high); the check finds what cannot work (a house on the water, two houses on one
// spot, a dock that reaches no water); the map is drawn for the Plan card; scripts read zones with game.zone(name).
// Self-contained (no imports).
//
//   checkLayout( zones )            -> { zones (cleaned), problems: [ sentences ] }
//   drawLayout( zones, { size } )   -> a PNG data URL of the map, seen from above (browser only)
//   offTheRoad( box, zones )       -> [ dx, dz ]: how far a building must move back to stand clear of the roads and pavements, or null
//   zoneApi( getZones )             -> { zone( name ), zones() } for scripts

const GROUND = new Set( [ 'grass', 'water', 'sand', 'plaza', 'ground', 'terrace', 'field', 'beach' ] );
const COLORS = { grass: '#6a9a4e', terrace: '#6a9a4e', field: '#86ad5a', ground: '#8a8f6a', water: '#3f7fae', sand: '#d9c58f', beach: '#d9c58f', plaza: '#b9b3a6', road: '#55555a', path: '#a08f73', building: '#c96f5a', house: '#c96f5a',
	dock: '#9a7648', trees: '#2f6b34', forest: '#2f6b34', boat: '#e0d6c2', boats: '#e0d6c2' };
const kindOf = ( k ) => { const s = String( k || '' ).toLowerCase(); return s === 'house' || s === 'houses' || s === 'buildings' ? 'building' : s === 'forest' ? 'trees' : s === 'boats' ? 'boat' : s === 'path' ? 'road' : s === 'terrace' || s === 'field' ? 'grass' : s === 'beach' ? 'sand' : s === 'sea' || s === 'lake' || s === 'river' ? 'water' : s; };
const num = ( v, d = 0 ) => ( Number.isFinite( + v ) ? + v : d );
const rect = ( z ) => ( { x0: z.x - z.w / 2, x1: z.x + z.w / 2, z0: z.z - z.d / 2, z1: z.z + z.d / 2 } );
const overlap = ( a, b ) => { const A = rect( a ), B = rect( b ); return Math.max( 0, Math.min( A.x1, B.x1 ) - Math.max( A.x0, B.x0 ) ) * Math.max( 0, Math.min( A.z1, B.z1 ) - Math.max( A.z0, B.z0 ) ); };
const touches = ( a, b, pad = 0.5 ) => { const A = rect( a ), B = rect( b ); return A.x0 <= B.x1 + pad && B.x0 <= A.x1 + pad && A.z0 <= B.z1 + pad && B.z0 <= A.z1 + pad; };
const r1 = ( n ) => + Number( n ).toFixed( 1 );

export function checkLayout( input ) {

	const problems = [], zones = [], seen = new Set();
	for ( const z of Array.isArray( input ) ? input.slice( 0, 60 ) : [] ) {

		const name = String( z?.name || '' ).trim().slice( 0, 60 );
		if ( ! name ) { problems.push( 'a zone has no name' ); continue; }
		if ( seen.has( name ) ) { problems.push( `two zones are called "${ name }"` ); continue; }
		seen.add( name );
		const c = { name, kind: kindOf( z.kind || z.surface || z.type ), x: num( z.x ), z: num( z.z ), w: Math.abs( num( z.w ?? z.width, 0 ) ), d: Math.abs( num( z.d ?? z.depth, 0 ) ), y: num( z.y ) };
		if ( ! c.kind ) problems.push( `"${ name }" has no kind (grass, water, road, building, dock, trees, boat...)` );
		if ( c.w <= 0 || c.d <= 0 ) { problems.push( `"${ name }" needs a size: w and d in metres` ); continue; }
		zones.push( c );

	}
	const ground = zones.filter( ( z ) => GROUND.has( z.kind ) ), water = zones.filter( ( z ) => z.kind === 'water' ), land = ground.filter( ( z ) => z.kind !== 'water' );
	const share = ( z, list ) => list.reduce( ( s, g ) => s + overlap( z, g ), 0 ) / ( z.w * z.d );
	// how much of a zone has water as the top ground under it (the sea usually runs under the land too)
	const wet = ( z ) => { let n = 0; for ( let i = 0; i < 5; i ++ ) for ( let j = 0; j < 5; j ++ ) { const g = under( { x: z.x - z.w / 2 + z.w * ( i + 0.5 ) / 5, z: z.z - z.d / 2 + z.d * ( j + 0.5 ) / 5 } ); if ( g?.kind === 'water' ) n ++; } return n / 25; };
	// the land a zone stands on: the highest ground zone under its middle
	const under = ( z ) => ground.filter( ( g ) => { const R = rect( g ); return z.x >= R.x0 && z.x <= R.x1 && z.z >= R.z0 && z.z <= R.z1; } ).sort( ( a, b ) => b.y - a.y )[ 0 ] || null;
	for ( const z of zones ) {

		if ( GROUND.has( z.kind ) ) continue;
		const on = under( z );
		if ( z.kind === 'building' ) {

			if ( ! on || on.kind === 'water' ) problems.push( `"${ z.name }" (building) is ${ on ? `on "${ on.name }" (water)` : 'not on any ground zone' }: move it onto land` );
			else if ( land.length && share( z, land.filter( ( g ) => g === on ) ) < 0.95 ) problems.push( `"${ z.name }" (building) hangs over the edge of "${ on.name }": move it ${ r1( Math.max( z.w, z.d ) / 2 ) } m in from the edge or make it smaller` );
			for ( const o of zones ) if ( o !== z && ( o.kind === 'building' && o.name > z.name || o.kind === 'road' ) && overlap( z, o ) > 0.01 ) problems.push( `"${ z.name }" (building) overlaps "${ o.name }" (${ o.kind }): keep ${ o.kind === 'road' ? '1' : '2' } m between them` );

		}
		if ( z.kind === 'trees' && ( ! on || on.kind === 'water' ) ) problems.push( `"${ z.name }" (trees) is ${ on ? 'on water' : 'not on any ground zone' }: put it on grass` );
		if ( z.kind === 'boat' && water.length && wet( z ) < 0.9 ) problems.push( `"${ z.name }" (boat) is not on a water zone: move it onto the water beside the dock` );
		if ( z.kind === 'dock' ) {

			if ( water.length && wet( z ) < 0.3 ) problems.push( `"${ z.name }" (dock) does not reach over the water: at least half of it belongs over a water zone` );
			if ( land.length && ! land.some( ( g ) => touches( z, g ) ) ) problems.push( `"${ z.name }" (dock) does not touch the land: start it at the shore` );

		}
		if ( z.kind === 'road' && water.length && ! under( z ) ) problems.push( `"${ z.name }" (road) is not on any ground zone` );
		if ( on && Math.abs( z.y - on.y ) > 0.01 && z.kind !== 'dock' && z.kind !== 'boat' && on.kind !== 'water' ) z.y = on.y; // things stand at the height of the land under them

	}
	if ( zones.length && ! ground.length ) problems.push( 'no ground zone: add the land and the water first (kind grass, sand, water...), with y = the height of its top' );
	return { zones, problems };

}

const PAVED = /road|street|pavement|sidewalk|footpath|walkway/i, NOT_PAVED = /lamp|light|plot|house|building|bench|tree|sign|verge/i;

/** box: { min, max } of a building. Real models are often longer than the plot they were planned for; then they reach over the pavement into the road. */
export function offTheRoad( box, zones, gap = 0.5 ) {

	const roads = ( zones || [] ).filter( ( z ) => z.kind === 'road' || z.kind !== 'building' && z.kind !== 'trees' && PAVED.test( z.name ) && ! NOT_PAVED.test( z.name ) && Math.min( z.w, z.d ) <= 14 ).map( rect ); // "sidewalks" over the whole town is the ground the houses stand on
	let dx = 0, dz = 0;
	for ( let turn = 0; turn < 4; turn ++ ) { // moved off one road it may touch the pavement beside it

		const A = { x0: box.min.x + dx, x1: box.max.x + dx, z0: box.min.z + dz, z1: box.max.z + dz };
		const hit = roads.find( ( B ) => Math.min( A.x1, B.x1 ) - Math.max( A.x0, B.x0 ) > 0.1 && Math.min( A.z1, B.z1 ) - Math.max( A.z0, B.z0 ) > 0.1 );
		if ( ! hit ) break;
		if ( turn === 3 ) return null; // roads all round: nowhere to go
		if ( hit.x1 - hit.x0 <= hit.z1 - hit.z0 ) dx += A.x0 + A.x1 >= hit.x0 + hit.x1 ? hit.x1 + gap - A.x0 : hit.x0 - gap - A.x1; // across the road, never along it
		else dz += A.z0 + A.z1 >= hit.z0 + hit.z1 ? hit.z1 + gap - A.z0 : hit.z0 - gap - A.z1;

	}
	return dx || dz ? [ r1( dx ), r1( dz ) ] : null;

}

/** The map from above: x to the right, z toward the viewer at the bottom, ground first, then what stands on it. */
export function drawLayout( zones, { size = 360 } = {} ) {

	if ( typeof document === 'undefined' || ! zones?.length ) return null;
	// framed on everything but the water (a sea is usually far bigger than what stands in it), with a margin of water around
	const dry = zones.filter( ( z ) => z.kind !== 'water' ), R = ( dry.length ? dry : zones ).map( rect );
	let x0 = Math.min( ...R.map( ( r ) => r.x0 ) ), x1 = Math.max( ...R.map( ( r ) => r.x1 ) ), z0 = Math.min( ...R.map( ( r ) => r.z0 ) ), z1 = Math.max( ...R.map( ( r ) => r.z1 ) );
	if ( dry.length && dry.length < zones.length ) { const m = Math.max( x1 - x0, z1 - z0 ) * 0.12; x0 -= m; x1 += m; z0 -= m; z1 += m; }
	const span = Math.max( x1 - x0, z1 - z0, 1 ), k = ( size - 16 ) / span, W = Math.round( ( x1 - x0 ) * k + 16 ), H = Math.round( ( z1 - z0 ) * k + 16 );
	const c = document.createElement( 'canvas' ); c.width = W; c.height = H;
	const g = c.getContext( '2d' ); g.fillStyle = '#16171b'; g.fillRect( 0, 0, W, H );
	const order = [ ...zones ].sort( ( a, b ) => ( GROUND.has( b.kind ) - GROUND.has( a.kind ) ) || ( a.kind === 'water' ? - 1 : b.kind === 'water' ? 1 : a.y - b.y ) || b.w * b.d - a.w * a.d );
	g.font = '600 10px system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
	for ( const z of order ) {

		const r = rect( z ), x = 8 + ( r.x0 - x0 ) * k, y = 8 + ( r.z0 - z0 ) * k, w = z.w * k, h = z.d * k;
		g.fillStyle = COLORS[ z.kind ] || '#8d8d92'; g.fillRect( x, y, w, h );
		g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1; g.strokeRect( x + 0.5, y + 0.5, w - 1, h - 1 );
		if ( w > 26 && h > 11 ) { const t = z.name.length * 5.6 > w ? z.name.slice( 0, Math.max( 3, Math.floor( w / 5.6 ) ) ) : z.name; g.fillStyle = z.kind === 'boat' || z.kind === 'sand' || z.kind === 'plaza' ? '#222' : '#fff'; g.fillText( t, x + w / 2, y + h / 2 ); }

	}
	return c.toDataURL( 'image/png' );

}

export function zoneApi( getZones ) {

	const out = ( z ) => ( { name: z.name, kind: z.kind, x: z.x, z: z.z, w: z.w, d: z.d, y: z.y, center: [ z.x, z.z ], area: [ z.x - z.w / 2, z.z - z.d / 2, z.x + z.w / 2, z.z + z.d / 2 ] } );
	return {
		zone( name ) { const z = ( getZones() || [] ).find( ( q ) => q.name === name ); if ( ! z ) throw new Error( `no zone named "${ name }" in the layout: ${ ( getZones() || [] ).map( ( q ) => q.name ).join( ', ' ) || '(no layout yet: call the layout tool)' }` ); return out( z ); },
		zones: () => ( getZones() || [] ).map( out ),
	};

}
