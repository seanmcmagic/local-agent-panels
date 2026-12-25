// A crowd has to fit on the graphics card next to the model (js/lighten.js): what a character loses when it is added, and what it keeps.
// The characters are made here; nothing is downloaded.   node harness/run.mjs --eval "(await import('/tests/lighten.page.js')).testLighten()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const TALK = [ 'AA_VI_00_Sil', 'AA_VI_10_aa', 'AK_09_EyeBlinkLeft', 'AK_25_JawOpen', 'AK_44_MouthSmileLeft' ];
const NAMES = [ ...TALK, 'AK_01_BrowDownLeft', 'SR_05_Eye_Left_Blink', 'AU_45_Blink', ...Array.from( { length: 42 }, ( _, i ) => `HB_${ String( i ).padStart( 2, '0' ) }_Shape` ) ];

/** A person of two parts, body and face, with `names` as face shapes on both (the body's are empty, as in the Rocketbox set) and one big picture. */
function person( names, { px = 2048, moves = false } = {} ) {

	const bone = ( n, y ) => { const b = new THREE.Bone(); b.name = n; b.position.y = y; return b; }, hips = bone( 'mixamorigHips', 0.9 ), root = new THREE.Group(); hips.add( bone( 'mixamorigSpine', 0.5 ), bone( 'mixamorigLeftUpLeg', - 0.4 ), bone( 'mixamorigRightUpLeg', - 0.4 ) );
	const c = document.createElement( 'canvas' ); c.width = px; c.height = px / 2; const g = c.getContext( '2d' ); g.fillStyle = '#a08060'; g.fillRect( 0, 0, px, px ); const map = new THREE.CanvasTexture( c ); map.colorSpace = THREE.SRGBColorSpace; map.flipY = false;
	root.add( hips ); root.updateMatrixWorld( true ); const bones = [ hips, ...hips.children ];
	for ( const [ part, h, y ] of [ [ 'body', 1.5, 0.75 ], [ 'face', 0.3, 1.65 ] ] ) {

		const geo = new THREE.BoxGeometry( 0.4, h, 0.25 ).translate( 0, y, 0 ), n = geo.attributes.position.count;
		geo.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( new Array( n * 4 ).fill( 0 ), 4 ) ); geo.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( Array.from( { length: n * 4 }, ( _, i ) => + ( i % 4 === 0 ) ), 4 ) );
		// one moved corner is enough for a shape to count; it is not the first one, so a test that only peeks at the start fails
		geo.morphAttributes.position = names.map( ( name, i ) => { const a = new Float32Array( n * 3 ); if ( part === 'face' ) a[ 5 + i % 7 ] = 0.01 * ( i + 1 ); return Object.assign( new THREE.BufferAttribute( a, 3 ), { name } ); } ); geo.morphTargetsRelative = true;
		const m = new THREE.SkinnedMesh( geo, new THREE.MeshStandardMaterial( { map } ) ); m.name = part; root.add( m ); m.bind( new THREE.Skeleton( bones ) );

	}
	const clip = moves ? [ new THREE.AnimationClip( 'talk', 1, [ new THREE.NumberKeyframeTrack( 'face.morphTargetInfluences[HB_01_Shape]', [ 0, 1 ], [ 0, 1 ] ) ] ) ] : [];
	return new GLTFExporter().parseAsync( root, { binary: true, animations: clip } ).then( ( b ) => URL.createObjectURL( new Blob( [ b ] ) ) );

}

export async function testLighten() {

	const { vp, tools } = window.panel, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); }, real = window.fetch, pop = vp.effects.popIn; vp.effects.popIn = false;
	const files = { 't:crowd': await person( NAMES ), 't:few': await person( NAMES.slice( 0, 12 ), { px: 512 } ), 't:talker': await person( NAMES, { moves: true } ), 't:foreign': await person( NAMES.map( ( _, i ) => 'visage' + i ) ) };
	window.fetch = async ( url, o ) => ( String( url ) === '/api/assets/resolve' ? new Response( JSON.stringify( { ok: true, id: JSON.parse( o.body ).id, kind: 'model', ext: '.glb', family: 'mixamo', has_body: true, source: 'test', licence: 'MIT', name: 'P', url: files[ JSON.parse( o.body ).id ] } ) ) : /assets\/credits/.test( url ) ? new Response( '{"ok":true}' ) : real( url, o ) );
	const add = async ( id, name ) => { await tools.find( ( t ) => t.name === 'add_asset' ).run( { id, name } ); const parts = {}; vp.scene.getObjectByName( name ).traverse( ( o ) => { if ( o.isMesh ) parts[ /face/.test( o.name ) ? 'face' : 'body' ] = o; } ); return parts; };
	const shapes = ( m ) => Object.keys( m.morphTargetDictionary || {} ), width = ( m ) => m.material.map.image.width;
	try {

		const a = await add( 't:crowd', 'Anna' );
		need( ! a.body.geometry.morphAttributes.position?.length && ! a.body.morphTargetInfluences?.length, 'the body still carries empty face shapes' );
		need( JSON.stringify( shapes( a.face ).sort() ) === JSON.stringify( [ ...TALK ].sort() ), 'the face keeps talking, blinking and smiling, and only those: ' + shapes( a.face ) );
		need( a.face.geometry.morphAttributes.position.length === TALK.length && a.face.morphTargetInfluences.length === TALK.length, 'shapes, weights and names do not match' );
		const jaw = a.face.geometry.morphAttributes.position[ a.face.morphTargetDictionary.AK_25_JawOpen ], at = NAMES.indexOf( 'AK_25_JawOpen' ); need( Math.abs( Array.from( jaw.array ).reduce( ( s, v ) => s + v, 0 ) - 0.01 * ( at + 1 ) ) < 1e-5, 'the name JawOpen points at another shape' );
		need( width( a.face ) === 1024 && a.face.material.map.image.height === 512, 'the picture is not brought down to 1024: ' + width( a.face ) ); need( a.face.material.map.source === a.body.material.map.source, 'the shared picture is no longer shared' );
		a.face.morphTargetInfluences[ a.face.morphTargetDictionary.AK_25_JawOpen ] = 1; const errs = []; const e0 = console.error; console.error = ( ...x ) => { errs.push( x.join( ' ' ) ); e0( ...x ); }; vp.renderer.render( vp.scene, vp.camera ); console.error = e0; need( ! errs.length, 'drawing it: ' + errs[ 0 ] );
		const b = await add( 't:few', 'Ben' ); need( shapes( b.face ).length === 12 && width( b.face ) === 512, 'a person with few shapes and a small picture is left alone' );
		const c = await add( 't:talker', 'Cleo' ); need( shapes( c.face ).length === NAMES.length, 'a clip moves this face, so it keeps every shape' );
		const d = await add( 't:foreign', 'Dan' ); need( shapes( d.face ).length === NAMES.length && ! shapes( d.body ).length, 'names we do not know: only empty shapes go' );

	} finally { window.fetch = real; vp.effects.popIn = pop; for ( const u of Object.values( files ) ) URL.revokeObjectURL( u ); }

	// see-through hair: the colour under a clear pixel must survive, or hair gets dark edges
	const { shrinkPictures } = await import( '/js/lighten.js' ), px = new Uint8ClampedArray( 1200 * 4 * 4 ); for ( let i = 0; i < px.length; i += 4 ) px.set( [ 200, 120, 40, 0 ], i );
	const bmp = await createImageBitmap( new ImageData( px, 1200, 4 ), { premultiplyAlpha: 'none' } ), m = new THREE.Mesh( new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial( { map: new THREE.Texture( bmp ) } ) ); await shrinkPictures( m, 300 );
	const gl = document.createElement( 'canvas' ).getContext( 'webgl2' ), out = new Uint8Array( 4 ), t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture( gl.TEXTURE_2D, t ); gl.pixelStorei( gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false ); gl.texImage2D( gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.material.map.image );
	gl.bindFramebuffer( gl.FRAMEBUFFER, f ); gl.framebufferTexture2D( gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0 ); gl.readPixels( 100, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out ); gl.getExtension( 'WEBGL_lose_context' )?.loseContext();
	need( m.material.map.image.width === 300 && Math.abs( out[ 0 ] - 200 ) < 4 && Math.abs( out[ 1 ] - 120 ) < 4 && out[ 3 ] === 0, 'the colour under see-through pixels is lost: ' + [ m.material.map.image.width, ...out ] );
	return { ok: ! bad.length, problems: bad };

}
