// Export the scene and its game scripts as ONE standalone HTML file that runs offline
// (double-click it, no server). three.js is embedded as text and loaded from blob URLs.

const ADDONS = [ 'controls/OrbitControls.js' ];

async function text( url ) {

	const r = await fetch( url );
	if ( ! r.ok ) throw new Error( `cannot read ${ url }: ${ r.status }` );
	return r.text();

}

// Inside a <script type="text/plain"> block only "</script" needs escaping.
const embed = ( s ) => s.replace( /<\/script/gi, '<\\/script' );

import { PAD_SRC, INPUT_SRC } from './gamepad.js';

export async function buildStandaloneHTML( vp, { title = 'three.js game' } = {} ) {

	vp.finishPops();
	const core = await text( 'vendor/three/three.core.js' );
	const mod = await text( 'vendor/three/three.module.js' );
	const addons = await Promise.all( ADDONS.map( ( a ) => text( 'vendor/three/addons/' + a ) ) );
	const scene = vp.toJSON();
	const cam = { position: vp.camera.position.toArray(), target: vp.controls.target.toArray(), fov: vp.camera.fov };
	const scripts = [ ...vp.game.scripts ].map( ( [ name, code ] ) => ( { name, code } ) );
	const env = vp.scene.environmentIntensity;
	const safeTitle = String( title ).replace( /[<>&"]/g, '' );

	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${ safeTitle }</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style>
</head><body>
<!-- Made with the three.js Local Agent Panel. three.js r${ vp.THREE.REVISION } (MIT, three.js authors) is embedded below. -->
<script type="text/plain" id="three-core">${ embed( core ) }</script>
<script type="text/plain" id="three-module">${ embed( mod ) }</script>
${ addons.map( ( a, i ) => `<script type="text/plain" id="addon-${ i }">${ embed( a ) }</script>` ).join( '\n' ) }
<script type="application/json" id="scene">${ embed( JSON.stringify( scene ) ) }</script>
<script type="application/json" id="game">${ embed( JSON.stringify( { cam, scripts, env, mode: vp.game.mode || null } ) ) }</script>
<script type="module">
const src = ( id ) => document.getElementById( id ).textContent;
const blob = ( s ) => URL.createObjectURL( new Blob( [ s ], { type: 'text/javascript' } ) );
const coreUrl = blob( src( 'three-core' ) );
const modUrl = blob( src( 'three-module' ).replace( /(['"])\\.\\/three\\.core\\.js\\1/g, JSON.stringify( coreUrl ) ) );
const THREE = await import( modUrl );
const addon = ( i ) => import( blob( src( 'addon-' + i ).replace( /from\\s*(['"])three\\1/g, 'from ' + JSON.stringify( modUrl ) ) ) );
const { OrbitControls } = await addon( 0 );
const { RoomEnvironment } = await import( blob( ${ JSON.stringify( await text( 'vendor/three/addons/environments/RoomEnvironment.js' ) ) }.replace( /from\\s*(['"])three\\1/g, 'from ' + JSON.stringify( modUrl ) ) ) );

const data = JSON.parse( src( 'game' ) );
const renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setPixelRatio( Math.min( devicePixelRatio, 2 ) );
renderer.shadowMap.enabled = true;
document.body.append( renderer.domElement );
const scene = await new THREE.ObjectLoader().parseAsync( JSON.parse( src( 'scene' ) ) );
scene.environment = new THREE.PMREMGenerator( renderer ).fromScene( new RoomEnvironment(), 0.04 ).texture;
scene.environmentIntensity = data.env ?? 0.6;
const camera = new THREE.PerspectiveCamera( data.cam.fov, innerWidth / innerHeight, 0.05, 5000 );
camera.position.fromArray( data.cam.position );
const controls = new OrbitControls( camera, renderer.domElement );
window.__game = { THREE, scene, camera, renderer, mode: data.mode || null }; // for automated playtests (harness/run.mjs --page)
controls.target.fromArray( data.cam.target );
controls.update();
const resize = () => { renderer.setSize( innerWidth, innerHeight, false ); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener( 'resize', resize ); resize();

const hooks = new Set(), keys = new Set(), playFns = new Set();
addEventListener( 'keydown', ( e ) => keys.add( e.key.toLowerCase() ) );
addEventListener( 'keyup', ( e ) => keys.delete( e.key.toLowerCase() ) );
addEventListener( 'blur', () => keys.clear() );
const byName = ( n ) => scene.getObjectByName( n );
let frameNo = 0;
let frameDt = 1 / 60;
const padFn = ${ PAD_SRC };
const input = ${ INPUT_SRC }( THREE, keys, padFn );
const game = { playing: true, mode: data.mode || null, pad: () => padFn( frameNo ), actions: () => input.actions( frameNo, frameDt ),
	cameraBasis: ( cam = camera ) => input.cameraBasis( cam ), moveVector: ( cam = camera, a = null ) => input.moveVector( cam, a || input.actions( frameNo, frameDt ) ), input: input.settings, key: ( k ) => keys.has( String( k ).toLowerCase() ), onPlay: ( f ) => { playFns.add( f ); }, onStop: () => {}, scripts: () => [], source: () => null, saveScript: async () => '', ui: document.body };
const AsyncFunction = Object.getPrototypeOf( async function () {} ).constructor;
for ( const s of data.scripts ) {
	try { await new AsyncFunction( 'scene', 'THREE', 'camera', 'renderer', 'controls', 'byName', 'print', 'onFrame', 'game', s.code )(
		scene, THREE, camera, renderer, controls, byName, ( ...a ) => console.log( ...a ), ( f ) => hooks.add( f ), game ); }
	catch ( e ) { console.error( 'script ' + s.name + ': ' + e.message ); }
}
controls.enabled = ! data.scripts.length; // a game with scripts drives its own camera
for ( const f of playFns ) { try { f(); } catch ( e ) { console.error( e ); } }
const timer = new THREE.Timer();
renderer.setAnimationLoop( ( t ) => {
	timer.update( t ); frameNo ++; const dt = timer.getDelta(), now = timer.getElapsed(); frameDt = dt;
	for ( const h of hooks ) { try { h( now, dt ); } catch ( e ) { hooks.delete( h ); console.error( e ); } }
	if ( controls.enabled ) controls.update(); // update() re-aims at controls.target and would undo the game's camera script
	renderer.render( scene, camera );
} );
</script>
</body></html>
`;

}
