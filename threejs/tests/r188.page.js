// three.js version checks: the vendored revision, the lighting change r188 brought (metals lit by a hemisphere light
// without an environment map), a plain message for add-ons r188 removed, and an exported game that runs on it.
//   node harness/run.mjs --eval "(await import('/tests/r188.page.js')).testR188()"
import * as THREE from 'three';
import { runCode } from '/js/tools.js';
import { buildStandaloneHTML } from '/js/export.js';

export async function testR188() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { vp } = window.panel;
	need( THREE.REVISION === '188', 'three.js revision is ' + THREE.REVISION );
	need( ( await ( await fetch( '/api/health' ) ).json() ).three === 'r188', 'the server reports another revision' );
	const idx = await ( await fetch( '/vendor/three/addons/index.json' ) ).json();
	need( idx.revision === 'r188' && ! idx.files.includes( 'postprocessing/SSAOPass.js' ) && idx.files.includes( 'postprocessing/SSAARenderPass.js' ), 'the add-on list is not r188' );

	// removed add-ons: the message names the replacement
	const msg = async ( code ) => { try { await runCode( vp, code ); return ''; } catch ( e ) { return String( e.message ); } };
	need( /removed from three\.js in r188/.test( await msg( "import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';" ) ), 'SSAOPass does not get the removed message' );
	need( /OutputPass/.test( await msg( "await game.addon( 'three/addons/shaders/GammaCorrectionShader.js' );" ) ), 'GammaCorrectionShader does not name OutputPass' );
	need( ( await msg( "const { SSAARenderPass } = await game.addon( 'three/addons/postprocessing/SSAARenderPass.js' ); if ( ! SSAARenderPass ) throw new Error( 'missing' );" ) ) === '', 'SSAARenderPass does not load' );

	// r188 lighting: a metal ball under a hemisphere light only, no environment map, is not black
	vp.clear(); vp.effects.popIn = false; vp.scene.environment = null; vp.scene.background = new THREE.Color( '#000000' );
	const ball = new THREE.Mesh( new THREE.SphereGeometry( 1, 32, 24 ), new THREE.MeshStandardMaterial( { color: '#d4a537', metalness: 1, roughness: 0.3 } ) ); ball.name = 'Gold'; vp.scene.add( ball );
	vp.scene.add( new THREE.HemisphereLight( '#ffffff', '#666666', 1.5 ) );
	vp.camera.position.set( 0, 0, 3 ); vp.controls.target.set( 0, 0, 0 ); vp.controls.update();
	const img = new Image(); img.src = vp.capture( { width: 200, height: 200, type: 'image/png' } ); await img.decode();
	const c = document.createElement( 'canvas' ); c.width = c.height = 200; const g = c.getContext( '2d' ); g.drawImage( img, 0, 0 );
	const px = g.getImageData( 80, 80, 40, 40 ).data; let lum = 0; for ( let i = 0; i < px.length; i += 4 ) lum += ( px[ i ] + px[ i + 1 ] + px[ i + 2 ] ) / 3; lum /= px.length / 4;
	need( lum > 40, 'a metal ball under a hemisphere light is black (brightness ' + lum.toFixed( 1 ) + ' of 255)' );

	// an exported game carries r188 and starts
	const html = await buildStandaloneHTML( vp, { title: 'r188 test' } );
	need( /REVISION = '188'/.test( html ), 'the export does not embed r188' );
	const frame = document.createElement( 'iframe' ); frame.style.cssText = 'position:fixed;left:-2000px;width:400px;height:300px'; frame.srcdoc = html; document.body.appendChild( frame );
	let ok = false; for ( let i = 0; i < 60 && ! ok; i ++ ) { await new Promise( ( r ) => setTimeout( r, 250 ) ); ok = !! frame.contentDocument?.querySelector( 'canvas' ); }
	need( ok, 'the exported game did not start (no canvas after 15 s)' );
	frame.remove(); vp.clear(); vp.scene.background = null;
	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true, metal_brightness: Math.round( lum ) };

}
