// Slim a character GLB for games, in the browser: fewer triangles and smaller textures.
// Triangles: meshoptimizer's simplifier (MIT, vendor/meshoptimizer) picks a smaller index buffer over the SAME
// vertices, so skin weights and face shapes (morph targets) stay valid; unused vertices are then dropped.
// Textures: drawn smaller on a canvas and written as WebP (or JPEG) by three.js' GLTFExporter.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptSimplifier } from '../vendor/meshoptimizer/meshopt_simplifier.module.js';

const MAPS = [ 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'specularColorMap', 'sheenColorMap', 'clearcoatNormalMap' ];

export function countTris( root ) {

	let n = 0;
	root.traverse( ( o ) => { if ( o.isMesh ) n += ( o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count ) / 3; } );
	return Math.round( n );

}

function plainArray( attr ) {

	// Interleaved or normalised attributes: copy into a flat typed array of the same kind.
	if ( ! attr.isInterleavedBufferAttribute ) return attr.array;
	const out = new attr.array.constructor( attr.count * attr.itemSize );
	for ( let i = 0; i < attr.count; i ++ ) for ( let k = 0; k < attr.itemSize; k ++ ) out[ i * attr.itemSize + k ] = attr.getComponent( i, k );
	return out;

}

// Humanoit's own editor channels (cloth strain, occlusion, layer contact) and tangents: three.js does not need them.
const DROP = /^(_|tangent$)/i;

function compact( geo, index, faceShapes ) {

	// Keep only the vertices the new index uses, in first-use order.
	const remap = new Int32Array( geo.attributes.position.count ).fill( - 1 );
	let next = 0;
	for ( let i = 0; i < index.length; i ++ ) { const v = index[ i ]; if ( remap[ v ] < 0 ) remap[ v ] = next ++; index[ i ] = remap[ v ]; }
	const pick = ( attr ) => {

		const src = plainArray( attr ), s = attr.itemSize, out = new src.constructor( next * s );
		for ( let v = 0; v < remap.length; v ++ ) { const r = remap[ v ]; if ( r >= 0 ) for ( let k = 0; k < s; k ++ ) out[ r * s + k ] = src[ v * s + k ]; }
		return new THREE.BufferAttribute( out, s, attr.normalized );

	};
	const g = new THREE.BufferGeometry();
	for ( const [ name, attr ] of Object.entries( geo.attributes ) ) if ( ! DROP.test( name ) ) g.setAttribute( name, pick( attr ) );
	// Face shapes: glTF stores them sparse, three.js' exporter writes them in full (40 MB for 51 shapes, MEASURED),
	// so they are off unless asked for, and then positions only.
	if ( faceShapes && geo.morphAttributes.position ) g.morphAttributes.position = geo.morphAttributes.position.map( pick );
	g.morphTargetsRelative = geo.morphTargetsRelative;
	g.setIndex( new THREE.BufferAttribute( next > 65535 ? index : new Uint16Array( index ), 1 ) );
	for ( const gr of geo.groups ) g.addGroup( gr.start, gr.count, gr.materialIndex ); // single-material meshes in practice
	g.boundingBox = null; g.boundingSphere = null;
	return g;

}

function fixMorphs( mesh ) {

	// No morph targets left: drop the mesh's weights too, or the exporter writes empty targets.
	if ( ! mesh.geometry.morphAttributes.position ) { mesh.morphTargetInfluences = undefined; mesh.morphTargetDictionary = undefined; }
	else mesh.updateMorphTargets();

}

function hasAlpha( mat, key ) {

	return key === 'map' && ( mat.transparent || mat.alphaTest > 0 || mat.alphaMap );

}

function shrinkTexture( tex, max, mime ) {

	const img = tex.image;
	const w = img?.width, h = img?.height;
	if ( ! w || ! h ) return false;
	const s = Math.min( 1, max / Math.max( w, h ) );
	const canvas = document.createElement( 'canvas' );
	canvas.width = Math.max( 1, Math.round( w * s ) ); canvas.height = Math.max( 1, Math.round( h * s ) );
	canvas.getContext( '2d' ).drawImage( img, 0, 0, canvas.width, canvas.height );
	tex.image = canvas;
	tex.userData.mimeType = mime;
	tex.needsUpdate = true;
	return s < 1;

}

/**
 * Slim one GLB (ArrayBuffer). opts: { ratio (0.05..1, share of triangles to keep), maxTexture (px), error }.
 * Returns { glb: ArrayBuffer, before: {tris, bytes}, after: {tris, bytes}, meshes: [...] }.
 */
export async function slimGLB( buffer, { ratio = 0.25, maxTexture = 1024, error = 0.01, minTris = 3000, faceShapes = false } = {} ) {

	await MeshoptSimplifier.ready;
	const gltf = await new GLTFLoader().parseAsync( buffer, '' );
	const root = gltf.scene;
	const before = { tris: countTris( root ), bytes: buffer.byteLength };
	const meshes = [];
	const seenGeo = new Map(), seenTex = new Set();
	root.traverse( ( o ) => {

		if ( ! o.isMesh || ! o.geometry.index ) return;
		if ( seenGeo.has( o.geometry ) ) { o.geometry = seenGeo.get( o.geometry ); return; }
		const geo = o.geometry, tris = geo.index.count / 3;
		if ( tris < minTris ) { const g = compact( geo, Uint32Array.from( geo.index.array ), faceShapes ); seenGeo.set( geo, g ); o.geometry = g; fixMorphs( o ); meshes.push( { name: o.name, tris, kept: tris } ); return; }
		const pos = plainArray( geo.attributes.position );
		const posF = pos instanceof Float32Array ? pos : Float32Array.from( pos );
		const idx = Uint32Array.from( geo.index.array );
		const target = Math.max( 3, Math.floor( idx.length * ratio / 3 ) * 3 );
		const [ out ] = MeshoptSimplifier.simplify( idx, posF, 3, target, error, [ 'LockBorder' ] );
		const g = compact( geo, out, faceShapes );
		seenGeo.set( geo, g );
		o.geometry = g;
		fixMorphs( o );
		meshes.push( { name: o.name, tris, kept: g.index.count / 3 } );

	} );
	let textures = 0;
	root.traverse( ( o ) => {

		if ( ! o.isMesh ) return;
		for ( const mat of [ o.material ].flat() ) for ( const key of MAPS ) {

			const t = mat?.[ key ];
			if ( ! t || seenTex.has( t ) ) continue;
			seenTex.add( t );
			if ( shrinkTexture( t, maxTexture, hasAlpha( mat, key ) ? 'image/webp' : 'image/jpeg' ) ) textures ++;

		}

	} );
	const glb = await new GLTFExporter().parseAsync( root, { binary: true, animations: gltf.animations, onlyVisible: false } );
	return { glb, before, after: { tris: countTris( root ), bytes: glb.byteLength }, textures_shrunk: textures, meshes };

}
