// three.js add-ons for game scripts, the same way in the panel and in exported games.
//
// Scripts run inside `new AsyncFunction(...)`, where `import ... from` is a syntax error. rewriteImports() turns the
// usual forms into `await game.addon(...)`, so a model can paste the import lines of an official example as they are:
//   import { Sky } from 'three/addons/objects/Sky.js';     ->  const { Sky } = await game.addon( 'three/addons/objects/Sky.js' );
//   import * as X from 'three/addons/...';                  ->  const X = await game.addon( ... );
//   import Stats from 'three/addons/libs/stats.module.js';  ->  const { default: Stats } = await game.addon( ... );
//   await import( 'three/addons/...' )                       ->  await game.addon( ... )
// In the panel game.addon() is a dynamic import through the page's import map (vendor/three/addons/, every WebGL
// add-on of r188). The exporter reads the same specifiers to embed only the add-ons a game uses (addonSpecs()).

export const RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs'; // what three's RapierPhysics.js imports; the import map points it at vendor/rapier/
export const FONTS = [ 'helvetiker_regular', 'helvetiker_bold', 'optimer_regular', 'optimer_bold', 'gentilis_regular', 'gentilis_bold',
	'droid/droid_sans_regular', 'droid/droid_sans_bold', 'droid/droid_sans_mono_regular', 'droid/droid_serif_regular', 'droid/droid_serif_bold',
	'MPLUSRounded1c/MPLUSRounded1c-Regular' ];

const bindings = ( b ) => b.trim().replace( /\s+as\s+/g, ': ' ); // "{ A, B as C }" -> "{ A, B: C }"

/** Source rewrite: import statements and import() of three / three/addons / rapier become game.addon(). */
export function rewriteImports( src ) {

	const esc = RAPIER_URL.replace( /[.*+?^${}()|[\]\\/]/g, '\\$&' );
	const SPEC = `(?<q>['"])(?<s>(?:three|rapier|@dimforge/rapier3d-compat|${ esc })(?:/[^'"]*)?|(?:\\.{1,2}/)?(?:addons|jsm)/[^'"]+)\\k<q>`;
	const call = ( g ) => `game.addon( ${ g.q }${ g.s }${ g.q } )`;
	const rules = [
		[ `^(?<sp>[ \\t]*)import\\s+\\*\\s+as\\s+(?<ns>[\\w$]+)\\s+from\\s*${ SPEC }[ \\t]*;?`, ( g ) => g.ns === 'THREE' && g.s === 'three' ? `${ g.sp }/* THREE is already in scope */` : `${ g.sp }const ${ g.ns } = await ${ call( g ) };` ],
		[ `^(?<sp>[ \\t]*)import\\s+(?<def>[\\w$]+)\\s*,\\s*(?<b>\\{[^}]*\\})\\s+from\\s*${ SPEC }[ \\t]*;?`, ( g ) => `${ g.sp }const { default: ${ g.def }, ${ bindings( g.b ).slice( 1, - 1 ).trim() } } = await ${ call( g ) };` ],
		[ `^(?<sp>[ \\t]*)import\\s+(?<b>\\{[^}]*\\})\\s+from\\s*${ SPEC }[ \\t]*;?`, ( g ) => `${ g.sp }const ${ bindings( g.b ) } = await ${ call( g ) };` ],
		[ `^(?<sp>[ \\t]*)import\\s+(?<def>[\\w$]+)\\s+from\\s*${ SPEC }[ \\t]*;?`, ( g ) => `${ g.sp }const { default: ${ g.def } } = await ${ call( g ) };` ],
		[ `^(?<sp>[ \\t]*)import\\s*${ SPEC }[ \\t]*;?`, ( g ) => `${ g.sp }await ${ call( g ) };` ],
		[ `\\bimport\\s*\\(\\s*${ SPEC }\\s*\\)`, call ],
	];
	let out = String( src );
	for ( const [ re, f ] of rules ) out = out.replace( new RegExp( re, 'gm' ), ( ...a ) => f( a[ a.length - 1 ] ) );
	return out;

}

/**
 * Normalise what a script asked for: 'three', 'rapier', or an add-on path under vendor/three/addons/
 * ('objects/Sky.js'). Accepts 'three/addons/objects/Sky.js', 'three/examples/jsm/objects/Sky.js', 'addons/objects/Sky.js',
 * 'objects/Sky.js' and 'objects/Sky' (adds .js).
 */
export function normalizeSpec( spec ) {

	let s = String( spec || '' ).trim();
	if ( s === 'three' || s === 'three/webgl' ) return { kind: 'three' };
	if ( s === 'rapier' || s.startsWith( '@dimforge/rapier3d' ) || s === RAPIER_URL ) return { kind: 'rapier' };
	if ( /^three\/(webgpu|tsl)/.test( s ) ) throw new Error( `"${ s }" needs three.js's WebGPU build, which this panel does not ship (it uses WebGLRenderer). Use the WebGL add-ons under three/addons/ instead.` );
	s = s.replace( /^three\/(examples\/jsm|addons)\//, '' ).replace( /^(\.{1,2}\/)*(addons|jsm)\//, '' ).replace( /^\/+/, '' );
	if ( ! /\.js$/.test( s ) ) s += '.js';
	if ( s.includes( '..' ) ) throw new Error( `bad add-on path "${ spec }"` );
	const gone = REMOVED_R188[ s.split( '/' ).pop().replace( /\.js$/, '' ) ];
	if ( gone ) throw new Error( `"${ s }" was removed from three.js in r188. ${ gone }` );
	return { kind: 'addon', path: s };

}

/** Every add-on path, font and engine a block of (already rewritten) script code asks for. */
// Add-ons three.js r188 removed, and what to use now (older tutorials and model habits still ask for them).
const AO_GONE = 'Screen-space ambient occlusion now needs the WebGPU renderer, which this panel does not use. Use real shadows (castShadow / receiveShadow) or a dark radial-gradient plane under the object.';
export const REMOVED_R188 = {
	GTAOPass: AO_GONE, SSAOPass: AO_GONE, SAOPass: AO_GONE,
	SSRPass: 'For reflections use three/addons/objects/Reflector.js (a mirror plane) or Water.js.',
	ReflectorForSSRPass: 'Use three/addons/objects/Reflector.js.',
	TAARenderPass: 'Use three/addons/postprocessing/SSAARenderPass.js or SMAAPass.js.',
	GammaCorrectionShader: 'End the composer with three/addons/postprocessing/OutputPass.js instead.',
	ACESFilmicToneMappingShader: 'Set renderer.toneMapping = THREE.ACESFilmicToneMapping and end the composer with OutputPass.',
	SavePass: 'Render to a THREE.WebGLRenderTarget yourself, or use AfterimagePass for trails.',
	Water2: 'Use three/addons/objects/Water.js.',
	Refractor: 'Use a MeshPhysicalMaterial with transmission for glass and water you can see through.',
	ProgressiveLightMap: 'Use ordinary lights and shadows.',
	SubsurfaceScatteringShader: 'Use MeshPhysicalMaterial (sheen, transmission, thickness) for skin and wax looks.',
};

export function addonSpecs( code ) {

	const out = { addons: new Set(), fonts: new Set(), rapier: false, physics: false };
	const src = String( code || '' );
	for ( const m of src.matchAll( /game\.addon\(\s*(['"`])([^'"`]+)\1/g ) ) {

		try { const n = normalizeSpec( m[ 2 ] ); if ( n.kind === 'addon' ) out.addons.add( n.path ); else if ( n.kind === 'rapier' ) out.rapier = true; } catch {}

	}

	if ( /game\.physics\s*\(/.test( src ) ) out.physics = true;
	if ( /game\.font\s*\(/.test( src ) ) {

		out.addons.add( 'loaders/FontLoader.js' );
		for ( const f of FONTS ) if ( src.includes( f.split( '/' ).pop() ) ) out.fonts.add( f );
		if ( ! out.fonts.size || /game\.font\s*\(\s*\)/.test( src ) ) out.fonts.add( 'helvetiker_regular' );

	}

	if ( /game\s*\.\s*(waterNormals|ocean)\s*\(/.test( src ) ) out.water = true;
	return out;

}

/** Relative imports inside an add-on file (for the exporter's dependency walk). */
export function relativeImports( text ) {

	const out = new Set();
	for ( const m of String( text ).matchAll( /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*(['"])(\.{1,2}\/[^'"]+)\1|(?:^|[\s;}])import\s*(['"])(\.{1,2}\/[^'"]+)\3|\bimport\s*\(\s*(['"])(\.{1,2}\/[^'"]+)\5\s*\)/g ) ) out.add( m[ 2 ] || m[ 4 ] || m[ 6 ] );
	return [ ...out ];

}

export function joinPath( base, rel ) {

	const parts = base.split( '/' ).slice( 0, - 1 );
	for ( const p of rel.split( '/' ) ) { if ( p === '..' ) parts.pop(); else if ( p !== '.' ) parts.push( p ); }
	return parts.join( '/' );

}

// A tiling water normal map made in code (sum of sine waves), so Water.js needs no image file and exports stay small.
// Source text, so the export runs the same function.
export const WATER_NORMALS_SRC = `( THREE, size = 256 ) => {
	const data = new Uint8Array( size * size * 4 );
	const waves = [ [ 3, 1, 0.9 ], [ - 2, 4, 0.6 ], [ 5, - 3, 0.4 ], [ 1, 7, 0.3 ], [ - 7, - 2, 0.25 ], [ 9, 5, 0.15 ] ];
	for ( let y = 0; y < size; y ++ ) for ( let x = 0; x < size; x ++ ) {
		let dx = 0, dy = 0;
		for ( const [ kx, ky, a ] of waves ) { const p = 2 * Math.PI * ( kx * x + ky * y ) / size; const c = Math.cos( p ) * a; dx += c * kx; dy += c * ky; }
		const n = new THREE.Vector3( - dx * 0.08, - dy * 0.08, 1 ).normalize();
		const i = ( y * size + x ) * 4;
		data[ i ] = ( n.x * 0.5 + 0.5 ) * 255; data[ i + 1 ] = ( n.y * 0.5 + 0.5 ) * 255; data[ i + 2 ] = ( n.z * 0.5 + 0.5 ) * 255; data[ i + 3 ] = 255;
	}
	const t = new THREE.DataTexture( data, size, size );
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	t.needsUpdate = true;
	return t;
}`;

/** Objects whose state does not survive scene.toJSON(): render targets, onBeforeRender mirrors, flares. Scripts rebuild them. */
export function isRuntimeObject( o ) {

	return !! ( o.userData?.runtime || o.isWater || o.isSky || o.isReflector || o.isLensflare );

}

/**
 * Give a script's `game` object the add-on helpers. The panel and exported games pass their own loaders:
 *   importAddon( 'objects/Sky.js' ) -> module,  importRapier() -> RAPIER (not yet initialised),
 *   fontJSON( 'helvetiker_bold' ) -> parsed typeface JSON,  state: an object holding { composer, phys }.
 * game.addon( spec )       any r188 WebGL add-on ('three/addons/objects/Sky.js'), 'three', or 'rapier'
 * game.font( name )        a Font for TextGeometry (helvetiker, optimer, gentilis, droid_sans, ... ; regular or bold)
 * game.physics()           the Rapier world helper (js/physics.js), one per scene
 * game.composer = c        draw through an EffectComposer (post-processing) instead of renderer.render
 * game.waterNormals()      a tiling normal map for Water.js, made in code
 */
export function attachAddonApi( game, { THREE, renderer, importAddon, importRapier, fontJSON, createPhysics, state } ) {

	let physP = null;
	const fonts = new Map();
	const water = new Function( 'return ' + WATER_NORMALS_SRC )();
	Object.defineProperties( game, {
		addon: { configurable: true, value: async ( spec ) => {

			const n = normalizeSpec( spec );
			if ( n.kind === 'three' ) return THREE;
			if ( n.kind === 'rapier' ) { const R = await importRapier(); await R.init?.(); return R; }
			try { return await importAddon( n.path ); } catch ( e ) {

				throw new Error( `add-on "${ n.path }" could not be loaded (${ e.message || e }). Add-ons live under three/addons/ as in the official examples, e.g. "three/addons/objects/Sky.js"; search the docs tool for the right path.` );

			}

		} },
		font: { configurable: true, value: async ( name = 'helvetiker_regular' ) => {

			let key = String( name ).replace( /\.typeface\.json$/, '' );
			if ( ! FONTS.includes( key ) ) key = FONTS.find( ( f ) => f.endsWith( '/' + key ) ) || FONTS.find( ( f ) => f.split( '/' ).pop().startsWith( key ) ) || key;
			if ( ! FONTS.includes( key ) ) throw new Error( `No font "${ name }". Fonts: ${ FONTS.map( ( f ) => f.split( '/' ).pop() ).join( ', ' ) }` );
			if ( ! fonts.has( key ) ) fonts.set( key, ( async () => {

				const { FontLoader } = await importAddon( 'loaders/FontLoader.js' );
				return new FontLoader().parse( await fontJSON( key ) );

			} )() );
			return fonts.get( key );

		} },
		physicsNow: { configurable: true, value: () => state.phys || null }, // the world if there is one already
		physics: { configurable: true, value: async () => {

			if ( state.phys ) return state.phys;
			physP ??= ( async () => { const R = await importRapier(); await R.init(); state.phys = createPhysics( THREE, R ); if ( game.playing ) state.phys.play( true ); return state.phys; } )();
			return physP;

		} },
		composer: { configurable: true, enumerable: true, get: () => state.composer, set: ( c ) => {

			if ( c && typeof c.render !== 'function' ) throw new Error( 'game.composer must be an EffectComposer (or null to turn post-processing off)' );
			if ( state.composer && state.composer !== c ) state.composer.dispose?.();
			if ( c && ! c.freesPasses ) { const own = c.dispose; c.freesPasses = true; c.dispose = () => { for ( const p of c.passes || [] ) p.dispose?.(); own?.call( c ); }; } // three's own dispose leaves the passes' screen-sized pictures on the graphics card
			state.composer = c || null;
			if ( c ) { const s = renderer.getSize( new THREE.Vector2() ); c.setPixelRatio?.( renderer.getPixelRatio() ); c.setSize?.( s.x, s.y ); }

		} },
		waterNormals: { configurable: true, value: ( size = 256 ) => water( THREE, size ) },
	} );
	return game;

}
