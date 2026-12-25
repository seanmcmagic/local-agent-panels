// A character made light when it is loaded, so a crowd fits on the graphics card next to a local model.
// MEASURED 2026-12-24 (RTX 5080, 16 GB, 13 Rocketbox people): 175 face shapes each took over 1.5 GB although their data is 13 MB
// (three.js keeps them in a texture one pixel high, and the card pads every layer), and their 2048 px pictures 1.4 GB. With
// Qwen on the same card that was too much: it fell from 260 tokens a second to 2.
const KEEP = /viseme|_VI_\d|vrc\.v_|blink|jaw_?open|mouth_?smile|mouth_?(close|funnel|pucker)$/i; // talking, blinking, smiling
const OTHER_SETS = /^(AU|HB|SR)_\d/; // the same faces again in three more naming systems
export const MANY_SHAPES = 40, CROWD_PX = 1024;

const isEmpty = ( attr ) => { const A = attr.array ?? attr.data.array; for ( let i = 0; i < A.length; i ++ ) if ( A[ i ] ) return false; return true; };

/** Face shapes nobody can see (empty) or that no tool uses are left out. Clips that move them keep them all. */
export function dropFaceShapes( root, animations = [] ) {

	if ( animations.some( ( c ) => c.tracks.some( ( t ) => /morphTargetInfluences/.test( t.name ) ) ) ) return 0;
	const known = ( n = '' ) => KEEP.test( n ) && ! OTHER_SETS.test( n ), done = new Map(); let gone = 0, named = false;
	root.traverse( ( o ) => { named ||= Object.keys( o.morphTargetDictionary || {} ).some( known ); } ); // names we do not know: only the empty ones go
	root.traverse( ( o ) => {

		const g = o.geometry, all = g?.morphAttributes?.position, dict = o.morphTargetDictionary; if ( ! o.isMesh || ( ! all?.length && ! done.has( g ) ) ) return;
		if ( ! done.has( g ) ) {

			if ( all.length <= MANY_SHAPES ) return;
			const names = []; for ( const [ n, i ] of Object.entries( dict || {} ) ) names[ i ] = n;
			const keep = all.map( ( _, i ) => i ).filter( ( i ) => ( ! named || known( names[ i ] ) ) && ! isEmpty( all[ i ] ) );
			for ( const k of Object.keys( g.morphAttributes ) ) if ( keep.length ) g.morphAttributes[ k ] = keep.map( ( i ) => g.morphAttributes[ k ][ i ] ); else delete g.morphAttributes[ k ];
			gone += all.length - keep.length; done.set( g, keep.map( ( i ) => names[ i ] ) );

		}
		const left = done.get( g );
		if ( left.length ) { o.morphTargetInfluences = left.map( () => 0 ); o.morphTargetDictionary = Object.fromEntries( left.map( ( n, i ) => [ n, i ] ) ); }
		else { o.morphTargetInfluences = undefined; o.morphTargetDictionary = undefined; }

	} );
	return gone;

}

/** Pictures no larger than `px`. createImageBitmap does it, not a canvas: a canvas loses the colour under see-through hair. */
export async function shrinkPictures( root, px = CROWD_PX ) {

	const bySource = new Map();
	root.traverse( ( o ) => { for ( const m of [].concat( o.material || [] ) ) for ( const k in m ) { const t = m[ k ]; if ( t?.isTexture && ! t.isCompressedTexture && Math.max( t.image?.width || 0, t.image?.height || 0 ) > px ) { if ( ! bySource.has( t.source ) ) bySource.set( t.source, new Set() ); bySource.get( t.source ).add( t ); } } } );
	await Promise.all( [ ...bySource ].map( async ( [ source, textures ] ) => {

		const im = source.data, f = px / Math.max( im.width, im.height );
		try {

			source.data = await createImageBitmap( im, { resizeWidth: Math.round( im.width * f ), resizeHeight: Math.round( im.height * f ), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' } );
			im.close?.(); source.needsUpdate = true; for ( const t of textures ) t.needsUpdate = true;

		} catch { /* a picture that cannot be read keeps its size */ }

	} ) );
	return bySource.size;

}
