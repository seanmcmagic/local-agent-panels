// game.vfx: ready-made 3D effects for run_js scripts (vortices, lightning, frost circles, portals, beams, target markers).
// The effects are 00GameDevs VFX Library modules (MIT, vendor/vfx00, unchanged); this file starts, aims, steps and
// removes them. No imports: the panel and an exported game both hand in THREE, the scene and a loader (see js/deck.js).
// Only effects that draw with a plain renderer.render are listed: the library's others replace the render call.
//
//   makeVfx( THREE, scene, { load } ) -> { vfx }     load( path ) imports a module of vendor/vfx00

// name -> [ file, kind, seconds a looping one lasts by default (0 = it ends by itself), what it is ]
export const VFX = {
	'plasma-bolt': [ 'projectiles', 'fly', 0, 'blue lightning shot' ], 'arcane-missile': [ 'projectiles', 'fly', 0, 'violet magic shot' ],
	'frost-wheel': [ 'projectiles', 'fly', 0, 'spinning ice blade' ], 'shadow-glaive': [ 'projectiles', 'fly', 0, 'dark spinning blade' ],
	'charged-beam': [ 'beams', 'beam', 1.5, 'thick golden beam' ], 'continuous-beam': [ 'beams', 'beam', 1.5, 'thin red beam' ],
	'arc-ray': [ 'beams', 'beam', 1.5, 'crackling blue beam' ], 'venom-stream': [ 'beams', 'beam', 1.5, 'green poison stream' ],
	'fire-explosion': [ 'explosions', 'spot', 0, 'fireball that turns to dark smoke' ], 'flame-surge': [ 'explosions', 'spot', 0, 'low burst of flame' ],
	'energy-burst': [ 'explosions', 'spot', 0, 'blue electric burst' ], 'ice-shatter': [ 'explosions', 'spot', 0, 'ice crystals breaking' ],
	'thunder-strike': [ 'explosions', 'spot', 0, 'lightning bolt from the sky' ], 'frost-lance-rain': [ 'explosions', 'spot', 0, 'ice spears falling' ],
	'magma-fissure': [ 'explosions', 'spot', 0, 'glowing crack in the ground' ], 'revival-bloom': [ 'explosions', 'spot', 0, 'pink flower of light' ],
	'wind-vortex': [ 'vortices', 'spot', 4, 'pale wind tornado' ], 'dust-devil': [ 'vortices', 'spot', 4, 'sand tornado' ],
	'fire-vortex': [ 'vortices', 'spot', 4, 'fire tornado' ], 'energy-vortex': [ 'vortices', 'spot', 4, 'violet magic tornado' ],
	'smoke-column': [ 'smoke', 'spot', 6, 'rising grey smoke' ], 'steam-jet': [ 'smoke', 'spot', 4, 'white steam' ], 'smoke-puff': [ 'smoke', 'spot', 0, 'one soft puff' ],
	'healing-field': [ 'area', 'spot', 5, 'healing circle on the ground' ], 'burning-ground': [ 'area', 'spot', 5, 'circle of flames' ],
	'frost-field': [ 'area', 'spot', 5, 'frost circle on the ground' ], 'magic-barrier': [ 'area', 'spot', 5, 'magic dome' ],
	'thorn-crown': [ 'area', 'spot', 5, 'ring of green thorns' ], 'venom-pool': [ 'area', 'spot', 5, 'bubbling poison' ],
	'spell-indicator-circle': [ 'area', 'spot', 0, 'red danger circle that fills up' ],
	'prism-guard': [ 'shields', 'spot', 5, 'crystal shield in front' ], 'astral-gate': [ 'portals', 'spot', 10, 'violet portal ring' ],
};
export const vfxPath = ( name ) => `vfx00/effects/${ VFX[ name ][ 0 ] }/${ name }.js`;
/** The effects a script may start: any known name written in a script that uses game.vfx (for the exporter). */
export const vfxUsed = ( code ) => ( /\bgame\s*\.\s*vfx\b/.test( code ) ? Object.keys( VFX ).filter( ( n ) => new RegExp( `['"\`]${ n }['"\`]` ).test( code ) ) : [] );
// What a plan or a script may call an effect, and the ready-made ones that fit (used by vfxHint).
const WORDS = [
	[ /lightning|thunder/i, 'lightning', [ 'thunder-strike', 'arc-ray' ] ],
	[ /\bfrost|\bfreez|\bice (circle|field|ring|nova|spell|blast)/i, 'frost', [ 'frost-field', 'ice-shatter' ] ],
	[ /(magic|arcane|energy|plasma|spell)[ _-]?(shot|bolt|missile|orb|ball|projectile)/i, 'magic shot', [ 'plasma-bolt', 'arcane-missile' ] ],
	[ /fire ?ball|explosion|explod/i, 'explosion', [ 'fire-explosion', 'energy-burst' ] ],
	[ /tornado|whirlwind|vortex/i, 'tornado', [ 'wind-vortex', 'fire-vortex' ] ],
	[ /\bportal|teleport/i, 'portal', [ 'astral-gate' ] ],
	[ /healing (circle|field|zone|spell|aura)/i, 'healing', [ 'healing-field' ] ],
	[ /poison|venom|\bacid/i, 'poison', [ 'venom-pool', 'venom-stream' ] ],
	[ /laser|(energy|magic|death) (beam|ray)/i, 'beam', [ 'continuous-beam', 'arc-ray' ] ],
	[ /(magic|energy|force)[ _-]?(shield|barrier|field)/i, 'shield', [ 'prism-guard', 'magic-barrier' ] ],
	[ /burning (ground|floor|area)|fire (circle|ring|patch)/i, 'fire on the ground', [ 'burning-ground' ] ],
	[ /danger (circle|marker|zone)|telegraph/i, 'danger marker', [ 'spell-indicator-circle' ] ],
];
/** The ready-made effects that fit what a plan or a script talks about, as one line for the model; '' when none do. */
export function vfxHint( text ) {

	const hit = WORDS.filter( ( [ re ] ) => re.test( text || '' ) );
	if ( ! hit.length || /\bgame\s*\.\s*vfx\b/.test( text ) ) return '';
	return 'Ready-made effects fit this: ' + hit.map( ( [ , what, names ] ) => `${ what }: ${ names.join( ' or ' ) }` ).join( '; ' )
		+ '. Start each with one line, game.vfx("' + hit[ 0 ][ 2 ][ 0 ] + '", enemy), instead of building it from meshes and lights: it animates and removes itself. Read the guide vfx-effects first.';

}
const MAX_LIVE = 16; // the oldest is removed first: a script that starts one every frame must not stall the game

export function makeVfx( THREE, scene, { load } ) {

	const live = new Set(), mods = new Map();
	let raf = 0, lastT = 0;
	const now = () => performance.now() / 1000;
	const get = ( n ) => { if ( ! mods.has( n ) ) mods.set( n, load( vfxPath( n ) ) ); return mods.get( n ); };
	const vec = ( p ) => ( p?.isVector3 ? p.clone() : p?.isObject3D ? p.getWorldPosition( new THREE.Vector3() ) : Array.isArray( p ) ? new THREE.Vector3( + p[ 0 ] || 0, + p[ 1 ] || 0, + p[ 2 ] || 0 ) : null );
	const known = ( n ) => { if ( ! Object.hasOwn( VFX, n ) ) throw new Error( `game.vfx: no effect called "${ n }". Effects: ${ Object.keys( VFX ).join( ', ' ) }` ); };

	function end( e ) { live.delete( e ); if ( ! e.fx ) { e.over = true; } try { e.fx?.dispose(); } catch { /* already gone */ } e.holder.removeFromParent(); }
	function tick() {

		const t = now(), dt = Math.min( 0.05, t - lastT ); lastT = t;
		for ( const e of [ ...live ] ) { try { if ( e.step( dt ) === false ) end( e ); } catch ( err ) { end( e ); console.error( `game.vfx "${ e.name }": ${ err.message }` ); } }
		raf = live.size ? requestAnimationFrame( tick ) : 0;

	}

	/** game.vfx( name, at, { to, size, color, speed, life, follow, onHit } ) -> { object, stop() }. at / to: [x, y, z], a Vector3 or an object. */
	function vfx( name, at = [ 0, 0, 0 ], opt = {} ) {

		known( name );
		const [ , kind, loop ] = VFX[ name ], from = vec( at ), to = vec( opt.to );
		if ( ! from ) throw new Error( `game.vfx("${ name }"): the second argument is where it happens: [x, y, z], a Vector3 or an object` );
		if ( kind !== 'spot' && ! to ) throw new Error( `game.vfx("${ name }") goes from one place to another: give the end too, game.vfx("${ name }", player, { to: enemy })` );
		if ( opt.follow && ! opt.follow.isObject3D ) throw new Error( 'game.vfx: follow must be an object' );
		const holder = new THREE.Group(); holder.name = 'vfx_' + name; holder.userData.helper = holder.userData.effect = true; // not part of the build
		scene.add( holder );
		const life = Number( opt.life ) > 0 ? Number( opt.life ) : loop, speed = Math.max( 0.5, Number( opt.speed ) || 14 );
		const e = { name, holder, fx: null, t: 0, stopping: 0, step( dt ) {

			if ( ! holder.parent ) return false;
			if ( ! e.fx ) return true; // still loading
			e.t += dt;
			if ( opt.follow ) { if ( ! opt.follow.parent ) stop(); else opt.follow.getWorldPosition( e.fx.group.position ); }
			if ( kind === 'fly' && ! e.stopping && e.t * speed >= from.distanceTo( to ) ) { e.stopping = 0.001; e.fx.hit( to ); try { opt.onHit?.( to.clone() ); } catch ( err ) { console.error( 'game.vfx onHit: ' + err.message ); } }
			if ( kind !== 'fly' && life && e.t >= life ) stop();
			e.fx.update( dt );
			if ( e.stopping ) e.stopping += dt;
			return ! e.fx.finished && e.stopping < 6 && e.t < 120;

		} };
		function stop() { if ( e.stopping ) return; e.stopping = 0.001; if ( e.fx ) e.fx.stop?.(); else end( e ); }
		while ( live.size >= MAX_LIVE ) end( live.values().next().value );
		live.add( e );
		if ( ! raf ) { lastT = now(); raf = requestAnimationFrame( tick ); }
		get( name ).then( ( m ) => {

			if ( e.over || ! holder.parent ) return;
			const o = {}; if ( opt.size != null ) o.size = Number( opt.size ); if ( opt.color != null ) o.color = '#' + new THREE.Color( opt.color ).getHexString();
			const fx = e.fx = m.default( o );
			fx.group.traverse( ( c ) => { c.frustumCulled = false; } );
			holder.add( fx.group );
			if ( kind === 'beam' ) fx.setEndpoints( from, to );
			else { fx.group.position.copy( from ); if ( kind === 'fly' ) fx.setDirection( to.clone().sub( from ), speed ); else if ( opt.turn ) fx.group.rotation.y = Number( opt.turn ) || 0; }

		} ).catch( ( err ) => { end( e ); console.error( `game.vfx "${ name }" could not start: ${ err.message || err }` ); } );
		return { object: holder, stop };

	}

	vfx.list = () => Object.entries( VFX ).map( ( [ n, v ] ) => `${ n }: ${ v[ 3 ] }` );
	/** await game.vfx.ready( "thunder-strike", ... ): load before the game starts, so the first one is not late. */
	vfx.ready = async ( ...names ) => { names = names.flat(); names.forEach( known ); await Promise.all( names.map( get ) ); };
	vfx.live = () => [ ...live ].map( ( e ) => e.name );
	return { vfx };

}
