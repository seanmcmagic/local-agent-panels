// make_material (optional, materials.mjs): words or an attached picture -> a tiling material, made by the user's own
// ComfyUI. In the tool list only while that ComfyUI is running with the models. Finished materials, and the sample pack
// that comes with the panel, are found with search_assets (kind "texture") whether or not ComfyUI is there.
import * as THREE from 'three';

const plain = new WeakMap(); // real-size geometry -> the geometry it was made from

/** A copy of the mesh's geometry whose UVs count in tiles of `metres`, so the surface has its real size on every face.
 *  Works per UV island (each side of a box, the wall and the caps of a cylinder): how many metres does one unit of u and v cover? */
export function realSize( mesh, metres ) {

	const from = plain.get( mesh.geometry ) || mesh.geometry, P = from.attributes.position, U = from.attributes.uv;
	if ( ! P || ! U || mesh.isSkinnedMesh || mesh.isInstancedMesh ) return null;
	const n = P.count, idx = from.index, tris = ( idx ? idx.count : n ) / 3, at = ( i ) => ( idx ? idx.getX( i ) : i ), up = Int32Array.from( { length: n }, ( _, i ) => i );
	const root = ( i ) => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; };
	mesh.updateWorldMatrix( true, false );
	const s = new THREE.Vector3().setFromMatrixScale( mesh.matrixWorld ), pos = ( i ) => new THREE.Vector3().fromBufferAttribute( P, i ).multiply( s );
	if ( ! idx ) { // no shared corners to follow: join corners with the same place and the same uv
		const seen = new Map();
		for ( let i = 0; i < n; i ++ ) { const k = [ P.getX( i ), P.getY( i ), P.getZ( i ), U.getX( i ), U.getY( i ) ].map( ( x ) => x.toFixed( 4 ) ).join(); if ( seen.has( k ) ) up[ root( i ) ] = root( seen.get( k ) ); else seen.set( k, i ); }
	}
	for ( let t = 0; t < tris; t ++ ) { up[ root( at( 3 * t + 1 ) ) ] = root( at( 3 * t ) ); up[ root( at( 3 * t + 2 ) ) ] = root( at( 3 * t ) ); }
	const isles = new Map();
	for ( let t = 0; t < tris; t ++ ) {

		const [ a, b, c ] = [ 0, 1, 2 ].map( ( k ) => at( 3 * t + k ) ), A = pos( a ), e1 = pos( b ).sub( A ), e2 = pos( c ).sub( A );
		const u1 = U.getX( b ) - U.getX( a ), v1 = U.getY( b ) - U.getY( a ), u2 = U.getX( c ) - U.getX( a ), v2 = U.getY( c ) - U.getY( a ), det = u1 * v2 - u2 * v1;
		if ( Math.abs( det ) < 1e-10 ) continue;
		const area = e1.clone().cross( e2 ).length(), du = e1.clone().multiplyScalar( v2 ).addScaledVector( e2, - v1 ).length() / Math.abs( det ), dv = e2.clone().multiplyScalar( u1 ).addScaledVector( e1, - u2 ).length() / Math.abs( det );
		const r = root( a ), q = isles.get( r ) || { w: 0, u: 0, v: 0 }; q.w += area; q.u += du * area; q.v += dv * area; isles.set( r, q );

	}
	if ( ! isles.size ) return null;
	for ( const [ r, q ] of isles ) { q.u /= q.w * metres; q.v /= q.w * metres; q.r = r; q.left = new Map(); }
	// a surface that closes on itself (round a post) needs a whole number of tiles, or the joint shows
	const key = ( i ) => [ P.getX( i ), P.getY( i ), P.getZ( i ) ].map( ( x ) => + x.toFixed( 4 ) + 0 ).join();
	for ( let i = 0; i < n; i ++ ) if ( Math.abs( U.getX( i ) ) < 1e-5 ) isles.get( root( i ) )?.left.set( key( i ), i );
	for ( let i = 0; i < n; i ++ ) if ( Math.abs( U.getX( i ) - 1 ) < 1e-5 ) { const q = isles.get( root( i ) ); if ( q && ! q.round && q.left.has( key( i ) ) ) { q.round = true; q.u = Math.max( 1, Math.round( q.u ) ); } }
	const g = new THREE.BufferGeometry().copy( from ), uv = U.clone();
	for ( let i = 0; i < n; i ++ ) { const q = isles.get( root( i ) ); if ( q ) uv.setXY( i, U.getX( i ) * q.u, U.getY( i ) * q.v ); }
	g.setAttribute( 'uv', uv ); g.name = from.name; plain.set( g, from );
	return g;

}

/** Cover every standard-material mesh under `target` with one texture set. r: { url, normal_url, rough_url, ao_url, metal_url, metalness, roughness, metres }.
 *  Without `repeat` one tile gets its real size (`metres`, else 1.5 m); with it, that many tiles go across each face. */
export async function coverWith( target, r, repeat = null ) {

	if ( repeat === 0 || repeat === '' ) repeat = null;
	const [ rx, ry ] = Array.isArray( repeat ) ? [ + repeat[ 0 ] || 1, + repeat[ 1 ] || + repeat[ 0 ] || 1 ] : [ + repeat || 1, + repeat || 1 ];
	const load = async ( u, srgb ) => { if ( ! u ) return null; const t = await new THREE.TextureLoader().loadAsync( u ); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set( rx, ry ); t.anisotropy = 8; if ( srgb ) t.colorSpace = THREE.SRGBColorSpace; return t; };
	const [ map, normalMap, roughnessMap, aoMap, metalnessMap ] = await Promise.all( [ load( r.url, true ), load( r.normal_url ), load( r.rough_url ), load( r.ao_url ), load( r.metal_url ) ] );
	let n = 0;
	target.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		if ( [].concat( o.material ).some( ( m ) => m?.isMeshStandardMaterial ) ) { const g = repeat == null ? realSize( o, r.metres > 0 ? r.metres : 1.5 ) : plain.get( o.geometry ); if ( g ) o.geometry = g; }
		const one = ( m ) => {

			if ( ! m?.isMeshStandardMaterial ) return m;
			m = m.clone(); n ++;
			m.map = map; m.color.set( 0xffffff ); m.normalMap = normalMap; m.aoMap = aoMap; m.roughnessMap = roughnessMap; m.metalnessMap = metalnessMap;
			if ( roughnessMap ) m.roughness = r.roughness ?? 1; // the map holds the value; the object's old number would darken it
			if ( r.metalness != null ) m.metalness = r.metalness;
			m.needsUpdate = true;
			return m;

		};
		o.material = Array.isArray( o.material ) ? o.material.map( one ) : one( o.material );

	} );
	if ( ! n ) throw new Error( `"${ target.name }" has no standard material to cover.` );
	return n;

}

const post = ( url, body = {} ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() );

export function materialTool( vp, { words = true, pictures = () => [], chatModel = () => null, stopped = () => false, wait = 1500, progress = () => {} } = {} ) {

	return {
		name: 'make_material',
		icon: 'pi-palette',
		label: ( a ) => `Making ${ ( a.materials || [] ).map( ( m ) => m?.name ).filter( Boolean ).join( ', ' ) || 'a material' } with ComfyUI`,
		description: 'Make new tiling PBR materials (colour, bumps, roughness, crevice shadow) on this PC. ' + ( words ? 'From a description, or from a picture the user attached. ' : 'From a picture of a surface the user attached. ' ) + 'For common surfaces (wood, brick, grass, concrete) try search_assets kind "texture" first: it is instant. Use this for a look the user asked for that is not there. It takes a few minutes and unloads the chat model meanwhile, so ask for ALL the materials of a scene in ONE call (up to 8). They stay in the library.',
		parameters: {
			type: 'object',
			properties: {
				materials: { type: 'array', items: { type: 'object', properties: {
					name: { type: 'string', description: 'Short name, e.g. "Diner Floor".' },
					...( words ? { describe: { type: 'string', description: 'The surface only, seen from straight above: material, colours, pattern, wear. No objects, no room, no light.' } } : {} ),
					picture: { type: 'number', description: 'Instead of a description: which attached picture to use, 1 = the first.' },
					metal: { type: 'boolean', description: 'true only for bare metal. Painted or rusted-through metal is false.' },
					finish: { type: 'string', enum: [ 'matte', 'satin', 'glossy', 'polished' ], description: 'How shiny: glazed tile, vinyl and varnish are glossy, chrome is polished, dusty concrete is matte. Default satin.' },
					on: { type: 'array', items: { type: 'string' }, description: 'Names of objects to cover with it when it is ready.' },
					repeat: { type: 'number', description: 'Leave out for real size. Only to force a number of repeats.' },
				}, required: [ 'name' ] } },
			},
			required: [ 'materials' ],
		},
		async run( a ) {

			const items = ( Array.isArray( a.materials ) ? a.materials : [] ).filter( ( m ) => m && typeof m === 'object' ), pics = pictures();
			if ( ! items.length ) throw new Error( 'Pass `materials`: a list of { name, describe }.' );
			const targets = items.map( ( m ) => [].concat( m.on || [] ).map( ( n ) => { const o = vp.scene.getObjectByName( String( n ) ); if ( ! o ) throw new Error( `No object named "${ n }". Add the objects first, or leave out \`on\` and use add_asset later.` ); return o; } ) );
			const body = items.map( ( m ) => {

				if ( m.picture == null ) return { name: m.name, describe: m.describe, metal: m.metal, finish: m.finish };
				const pic = pics[ m.picture - 1 ];
				if ( ! pic ) throw new Error( pics.length ? `There are ${ pics.length } attached pictures.` : 'The user has not attached a picture. Ask for one, or describe the surface.' );
				return { name: m.name, describe: m.describe, metal: m.metal, finish: m.finish, picture: pic };

			} );
			let j = await post( '/api/materials/make', { materials: body, model: chatModel() } );
			if ( ! j.ok ) throw new Error( j.error || 'ComfyUI did not start the job.' );
			const id = j.id;
			while ( j.state === 'working' ) {

				await new Promise( ( r ) => setTimeout( r, wait ) );
				if ( stopped() ) await post( '/api/materials/cancel' );
				j = await fetch( '/api/materials/job' ).then( ( r ) => r.json() );
				if ( j.id !== id ) throw new Error( 'Another material job replaced this one.' );
				progress( j );

			}
			if ( j.state !== 'ready' ) throw new Error( j.error || 'The materials could not be made.' );
			const out = [];
			for ( const [ i, slug ] of j.materials.entries() ) {

				const r = await post( '/api/assets/resolve', { id: 'material:' + slug } ), covered = [];
				if ( ! r.ok ) throw new Error( r.error );
				for ( const t of targets[ i ] ) { await coverWith( t, r, items[ i ].repeat ); covered.push( t.name ); }
				out.push( { id: r.id, name: r.name, ...( covered.length ? { covers: covered } : {} ) } );

			}
			return { text: JSON.stringify( { ok: true, seconds: j.seconds, materials: out, ...( j.note ? { note: j.note } : {} ), next: 'Look at the result. To put one on another object: add_asset with its id and `on`.' } ) };

		},
	};

}

/** Put the tool in the list, or take it out. */
export function syncMaterials( on, { tools, agent, vp, ...opts } ) {

	for ( let i = tools.length - 1; i >= 0; i -- ) if ( tools[ i ].name === 'make_material' ) tools.splice( i, 1 );
	if ( on ) tools.push( materialTool( vp, opts ) );
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	return !! on;

}
