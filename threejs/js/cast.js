// Who does what in the scene: clips, routines and spoken lines. One player for the panel and for exported games.
//
// - start, settle, runSteps: play clips on a character (moved here from assets.js, so both sides run the same code).
// - makeCast: remembers what play_animation and metahuman were told to do. By the time a game is exported the line has
//   been said and the wave is over, so the export cannot be read off the running animations.
// - castData, atRest: what goes into the game file, and the scene as it was before anybody moved.
// - makeActors: game.say and game.animate for game scripts, here and there.
// - playCast: the exported game does it all again from the start, in the same order.
import * as THREE from 'three';
import { personOf, faceOf, speech } from './metahuman.js';

export const GESTURE = /wav(e|ing)|hello|greet|clap|applau|point|nod|shrug|salut|gestur/i;

// ---- playing. rig: { root, mixer, family, current, base, seq, put }; c: { clip, raw: { name } }
export function start( rig, c, { loop = true, fade = 0.3 } = {} ) {

	const action = rig.mixer.clipAction( c.clip );
	if ( rig.current === action ) return action;
	action.reset();
	action.setLoop( loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity );
	action.clampWhenFinished = ! loop;
	action.enabled = true;
	if ( rig.current && fade > 0 ) action.crossFadeFrom( rig.current, fade, false ); else { if ( rig.current ) rig.current.stop(); if ( fade > 0 ) action.fadeIn( fade ); }
	action.play();
	rig.current = action; rig.playing = c.raw.name;
	return action;

}

export function whenFinished( rig, action, f ) {

	const done = ( e ) => { if ( e.action !== action ) return; rig.mixer.removeEventListener( 'finished', done ); f(); };
	rig.mixer.addEventListener( 'finished', done );

}

/** After a gesture: back to the loop they were in, or to standing. */
export function settle( rig, action ) {

	whenFinished( rig, action, () => {

		if ( rig.current !== action ) return;
		if ( rig.base ) start( rig, rig.base, { loop: true, fade: 0.4 } ); else { action.fadeOut( 0.4 ); rig.current = null; }

	} );

}

/** Steps: play a clip for some seconds, optionally walking to a point (facing the way it goes). over(): the last step of a routine that plays once has ended. */
export function runSteps( vp, rig, steps, repeat, fade, over ) {

	if ( rig.seq ) { rig.seq.dead = true; vp.mixers.delete( rig.seq.driver ); }
	const seq = rig.seq = { i: - 1, t: 0, dead: false, from: null };
	const next = () => {

		seq.i ++;
		if ( seq.i >= steps.length ) {

			if ( ! repeat ) { seq.dead = true; rig.seq = null; if ( rig.family === 'metahuman' && rig.current ) { rig.current.fadeOut( 0.4 ); rig.current = null; rig.base = null; } over?.(); return; } // back to standing
			seq.i = 0;

		}
		const s = steps[ seq.i ];
		seq.t = 0; seq.from = rig.root.position.clone();
		start( rig, s.c, { loop: s.loop, fade } );
		if ( s.to ) { const dx = s.to[ 0 ] - seq.from.x, dz = s.to[ 1 ] - seq.from.z; if ( Math.hypot( dx, dz ) > 0.05 ) rig.root.rotation.y = Math.atan2( dx, dz ); }

	};
	next();
	// Stepped with the mixers, not as an onFrame callback: saving a script in run_js drops those.
	seq.driver = { getRoot: () => null, update( dt ) {

		if ( seq.dead || ! rig.root.parent ) { vp.mixers.delete( seq.driver ); return; }
		const s = steps[ seq.i ];
		seq.t += dt;
		if ( s.to ) { const k = Math.min( 1, seq.t / s.seconds ), p = rig.root.position; p.x = seq.from.x + ( s.to[ 0 ] - seq.from.x ) * k; p.z = seq.from.z + ( s.to[ 1 ] - seq.from.z ) * k; rig.put = [ p.x, p.z ]; }
		if ( seq.t >= s.seconds ) next();

	} };
	vp.mixers.add( seq.driver );

}

// ---- remembering
/**
 * The cues of the scene, in the order they were given. A cue waits for the cue in its `after`; without one it follows
 * what had already finished when it was given, or runs beside what was still going on. A newer direction for the same
 * person replaces the older one (a model often plays something again to look at it), unless something was said in between.
 * cue: { id, who, kind: 'line' | 'clip' | 'steps', after, done, repeat, ... }
 */
export function makeCast( vp ) {

	const cues = [], rests = new WeakMap(); let n = 0, clock = 0;
	const at = ( rig ) => !! rig.put && Math.hypot( rig.root.position.x - rig.put[ 0 ], rig.root.position.z - rig.put[ 1 ] ) < 0.05; // still where the last walk left them
	const get = ( id ) => cues.find( ( c ) => c.id === id );
	const waitsFor = ( c, id ) => { for ( let k = c, i = 0; k && i < 1000; k = get( k.after ), i ++ ) if ( k.id === id ) return true; return false; };
	const drop = ( c ) => { const i = cues.indexOf( c ); if ( i >= 0 ) cues.splice( i, 1 ); for ( const o of cues ) if ( o.after === c.id ) o.after = c.after; };
	const natural = () => {

		const once = cues.filter( ( c ) => ! c.repeat ), busy = once.findLast( ( c ) => ! c.done ); if ( busy ) return busy.after;
		return once.reduce( ( a, c ) => ( ! a || c.done > a.done ? c : a ), null )?.id ?? null;

	};
	const lineOf = ( who ) => cues.findLast( ( c ) => c.kind === 'line' && c.who === who );
	const wanted = ( name ) => { const who = name && vp.scene.getObjectByName( name ); return who && lineOf( who )?.id; };
	const add = ( c, after ) => { c.id = ++ n; c.after = after ?? null; c.done = 0; cues.push( c ); return c; };
	// An older cue takes the new direction and keeps its place, so whoever waits for it still does.
	const change = ( old, c, after ) => { Object.assign( old, c, { done: 0 } ); if ( after != null && ! waitsFor( get( after ), old.id ) ) old.after = after; return old; };

	return {
		cues, rests,
		clear() { cues.length = 0; },
		done( c ) { c.done = ++ clock; },
		/** How the bones are before the first clip: what "standing" is in the exported game. */
		rest( root ) { if ( ! rests.has( root ) ) { const m = []; root.traverse( ( o ) => { if ( o.isBone ) m.push( [ o, o.position.clone(), o.quaternion.clone(), o.scale.clone() ] ); } ); rests.set( root, m ); } },
		forget( who, kind ) { for ( const c of cues.filter( ( x ) => x.who === who && ( kind === 'line' ) === ( x.kind === 'line' ) ) ) drop( c ); },

		line( who, line, afterName ) {

			const told = wanted( afterName ), c = { who, kind: 'line', line }, same = cues.find( ( x ) => x.kind === 'line' && x.who === who && x.line === line );
			if ( same ) return change( same, c, told );
			const last = cues.findLast( ( x ) => ! x.repeat );
			if ( ! told && last?.kind === 'line' && last.who === who ) return change( last, c ); // another line instead of the one just tried
			return add( c, told ?? natural() );

		},

		/** kind 'clip': { c, repeat, upper, fade }; kind 'steps': { steps, repeat, fade } */
		body( rig, cue, afterName ) {

			const who = rig.root, mine = cues.filter( ( x ) => x.who === who && x.kind !== 'line' ), told = wanted( afterName ), after = told ?? ( cue.repeat ? null : natural() ); // a loop is simply how they are: from the start
			const walks = mine.filter( ( x ) => x.kind === 'steps' && ! x.repeat && x.done && x.moves && at( rig ) ); // they walked here: that stays part of the scene
			const c = { ...cue, who }; c.moves = c.kind === 'steps' && c.steps.some( ( s ) => s.to );
			const sign = ( x ) => JSON.stringify( x.steps.map( ( s ) => [ s.c.raw.name, s.to ] ) );
			if ( c.kind === 'steps' && ! c.repeat ) { const twin = walks.find( ( x ) => sign( x ) === sign( c ) ); if ( twin ) return change( twin, {} ); }
			const keep = new Set( walks ); let old = null;
			if ( c.kind === 'clip' && ! c.repeat ) for ( const x of mine ) {

				if ( x.kind !== 'clip' ) continue;
				if ( x.repeat ) { if ( c.upper ) keep.add( x ); } else if ( cues.slice( cues.indexOf( x ) ).some( ( y ) => y.kind === 'line' ) ) keep.add( x ); else { keep.add( x ); old = x; }

			}
			if ( c.moves && ! walks.length ) { who.updateMatrix(); rig.home = { x: who.position.x, z: who.position.z, q: who.quaternion.clone() }; rig.put = [ who.position.x, who.position.z ]; }
			c.rig = rig;
			const now = old ? change( old, c, told ) : add( c, after );
			for ( const x of mine ) if ( ! keep.has( x ) ) drop( x ); // (last, so a cue that waited for one of these waits for what came before it)
			return now;

		},

		/** A file's own clip, looping from the moment it is loaded. */
		own( root, clip ) { add( { who: root, kind: 'clip', c: { clip, raw: { name: clip.name } }, repeat: true, upper: false, fade: 0, rig: { root } } ); },
	};

}

// ---- for game scripts
/** The say and animate calls in the scripts: which lines and clips a game needs. who: null when the script passes a variable. */
export function scanScripts( codes ) {

	const says = [], moves = [], words = new Set(), str = '(?:"([^"\\n]*)"|\'([^\'\\n]*)\'|`([^`$]*)`)', one = ( m, i ) => m[ i ] ?? m[ i + 1 ] ?? m[ i + 2 ] ?? null; let uses = false;
	for ( const raw of codes ) {

		const code = String( raw ).replace( /^\s*\/\/.*$/gm, '' ); if ( ! /\bgame\s*\.\s*(say|animate)\s*\(/.test( code ) ) continue;
		uses = true;
		for ( const m of code.matchAll( new RegExp( `\\bgame\\s*\\.\\s*(say|animate)\\s*\\(\\s*(?:${ str }|[^,()]+(?:\\([^()]*\\))?)\\s*,\\s*(?:${ str })?`, 'g' ) ) ) { const what = one( m, 5 ); if ( what ) ( m[ 1 ] === 'say' ? says : moves ).push( { who: one( m, 2 ), what } ); }
		for ( const m of code.matchAll( new RegExp( str, 'g' ) ) ) { const w = one( m, 1 ); if ( w ) words.add( w ); }

	}
	return { uses, says, moves, words };

}

/**
 * game.say( who, line ), game.animate( who, clip | null ), game.speaking( who ). Safe to call every frame: what is
 * already going on is not started again, and only the call that started it gets `true` when it is over. env: { vp, playing(), rig( root ), clip( rig, ref, mode ), say( root, line ), took( root ) }.
 */
export function makeActors( env ) {

	const once = new Set(), talk = new Map(), moves = new Map(), touched = new Set(), failed = new Set(), no = Promise.resolve( false );
	const find = ( who ) => { const o = who?.isObject3D ? who : env.vp.scene.getObjectByName( String( who ) ); if ( ! o ) throw new Error( `there is no character named "${ who }"` ); return o; };
	const bad = ( key, e ) => { if ( ! failed.has( key ) ) { failed.add( key ); console.error( 'game: ' + ( e.message || e ) ); } return false; }; // said once, not sixty times a second
	const rest = ( rig, fade ) => { if ( rig.seq ) rig.seq.dead = true; rig.base = null; if ( rig.current ) { rig.current.fadeOut( fade ); rig.current = null; } };

	const api = {
		/** Speak a recorded line. Resolves true when it is over. { once: true }: only the first time in a game. */
		say( who, line, opt = {} ) {

			if ( ! env.playing() ) return no;
			const root = find( who ), key = `say ${ root.uuid } ${ line }`, now = talk.get( root ); if ( now?.line === line ) return no;
			if ( failed.has( key ) || opt.once && once.has( key ) ) return no;
			once.add( key ); const t = { line }; talk.set( root, t );
			return t.p = Promise.resolve().then( () => env.say( root, line ) ).then( () => true, ( e ) => bad( key, e ) ).then( ( ok ) => { if ( talk.get( root ) === t ) talk.delete( root ); return ok; } );

		},
		speaking: ( who ) => talk.has( find( who ) ),
		/** Play a clip: { loop, to: [ x, z ], once, hold, fade }. Gestures play once, others loop, unless told. null: stand. Resolves true when it has ended (a loop: when it has begun). */
		animate( who, clip, opt = {} ) {

			if ( ! env.playing() ) return no;
			const root = find( who ), fade = opt.fade ?? 0.3, old = moves.get( root );
			if ( clip == null && opt.to ) return Promise.resolve( bad( `walk ${ root.uuid }`, `game.animate( "${ root.name }", null, { to } ) does not walk: null means stand still. Name a walking clip, or let game.people( { ${ root.name }: { walk: [ [ x, z ], [ x, z ] ] } } ) do it (guide people).` ) );
			if ( clip == null ) { if ( old !== null ) { old?.cancel?.(); moves.set( root, null ); const rig = env.rig( root ); if ( rig ) { touched.add( rig ); env.took?.( root ); rest( rig, fade ); } } return no; }
			const loop = ! opt.to && ( opt.loop ?? ! GESTURE.test( clip ) ), mode = opt.to ? 'to' : loop ? 'loop' : 'once', key = `animate ${ root.uuid } ${ clip } ${ mode } ${ opt.to || '' }`;
			if ( old?.key === key ) return no;
			if ( failed.has( key ) || opt.once && once.has( key ) ) return no;
			once.add( key ); const rig = env.rig( root ), m = { key }; if ( ! rig ) return Promise.resolve( bad( key, `"${ root.name }" has no skeleton, so it cannot play clips` ) );
			old?.cancel?.(); moves.set( root, m ); touched.add( rig );
			m.p = new Promise( ( ok ) => {

				const end = ( v ) => { if ( ! loop && moves.get( root ) === m ) moves.delete( root ); ok( v ); }; m.cancel = () => ok( false );
				const go = ( c ) => {

					if ( moves.get( root ) !== m ) return;
					env.took?.( root ); if ( rig.seq ) rig.seq.dead = true;
					if ( opt.to ) {

						const x = + opt.to[ 0 ], z = + opt.to[ opt.to.length > 2 ? 2 : 1 ], far = Math.hypot( x - root.position.x, z - root.position.z ); if ( far < 0.05 ) return end( true );
						return runSteps( env.vp, rig, [ { c, to: [ x, z ], loop: true, seconds: Math.max( 0.1, far / ( c.speed > 0.2 ? c.speed : 1.3 ) ) } ], false, fade, () => { if ( rig.current ) { if ( rig.base ) start( rig, rig.base, { fade } ); else { rig.current.fadeOut( fade ); rig.current = null; } } end( true ); } );

					}
					const action = start( rig, c, { loop, fade } );
					if ( loop ) { rig.base = c; return end( true ); }
					if ( ! opt.hold ) settle( rig, action );
					whenFinished( rig, action, () => end( true ) );

				};
				const c = env.clip( rig, clip, mode ); if ( c.then ) c.then( go, ( e ) => { bad( key, e ); if ( moves.get( root ) === m ) moves.delete( root ); ok( false ); } ); else go( c );

			} );
			return m.p;

		},
	};
	return { api, touched, again() { once.clear(); }, clear() { for ( const m of moves.values() ) m?.cancel?.(); once.clear(); talk.clear(); moves.clear(); touched.clear(); failed.clear(); } };

}

// ---- into the game file
const inScene = ( vp, o ) => { for ( let p = o; p; p = p.parent ) if ( p === vp.scene ) return true; return false; };
const live = ( vp ) => { // cues of people who are still there; the others are stepped over

	const all = vp.cast?.cues || [], gone = new Map( all.filter( ( c ) => ! inScene( vp, c.who ) ).map( ( c ) => [ c.id, c.after ] ) );
	const past = ( id ) => { while ( gone.has( id ) ) id = gone.get( id ); return id; };
	return all.filter( ( c ) => ! gone.has( c.id ) ).map( ( c ) => ( { ...c, after: past( c.after ) } ) );

};
const walked = ( rig ) => !! rig?.home && !! rig.put && Math.hypot( rig.root.position.x - rig.put[ 0 ], rig.root.position.z - rig.put[ 1 ] ) < 0.05; // false: somebody moved them since, and that is where they start

/** Run f with every character as it was before its first clip, and at the start of its walk. */
export function atRest( vp, f ) {

	const back = [], set = ( o ) => { const p = o.position.clone(), q = o.quaternion.clone(), s = o.scale.clone(); back.push( () => { o.position.copy( p ); o.quaternion.copy( q ); o.scale.copy( s ); o.updateMatrix(); } ); };
	if ( vp.cast ) vp.scene.traverse( ( r ) => { for ( const [ o, p, q, s ] of vp.cast.rests.get( r ) || [] ) { set( o ); o.position.copy( p ); o.quaternion.copy( q ); o.scale.copy( s ); o.updateMatrix(); } } );
	for ( const c of vp.cast?.home || [] ) { set( c.who ); c.who.position.x = c.home.x; c.who.position.z = c.home.z; c.who.quaternion.copy( c.home.q ); c.who.updateMatrix(); }
	try { return f(); } finally { for ( const b of back.reverse() ) b(); }

}

/** Everything playCast needs, as plain values. pack( list, type ) shortens long lists; sound( line ) -> { b64, face }. */
export async function castData( vp, { pack, sound, needs = null } ) {

	const cues = live( vp ), people = []; vp.scene.traverse( ( o ) => { if ( o.userData.metahuman ) people.push( o ); } );
	// decided now, before anything is awaited or put back
	vp.cast && ( vp.cast.home = [ ...new Map( cues.filter( ( c ) => c.moves && walked( c.rig ) ).map( ( c ) => [ c.who, { who: c.who, home: c.rig.home } ] ) ).values() ] );
	if ( ! cues.length && ! people.length && ! needs ) return null;
	const clips = [], times = [], seen = new Map(), lines = [], said = new Map();
	const num = ( a, type = 'Float32Array' ) => pack( Array.from( a ), type );
	// Two people with the same kind of body do the same clip with the same numbers: those are written once.
	const values = [], byHash = new Map(), valuesOf = ( v ) => { let h = 2166136261; for ( let i = 0; i < v.length; i ++ ) h = Math.imul( h ^ Math.round( v[ i ] * 1e6 ), 16777619 ); const k = v.length + '/' + h, list = byHash.get( k ) || byHash.set( k, [] ).get( k ); let i = list.find( ( n ) => values[ n ].every( ( x, j ) => x === v[ j ] ) ); if ( i === undefined ) { i = values.push( v ) - 1; list.push( i ); } return i; };
	const timeOf = ( t ) => { let i = times.findIndex( ( x ) => x.length === t.length && x.every( ( v, k ) => v === t[ k ] ) ); if ( i < 0 ) i = times.push( t ) - 1; return i; };
	const clipOf = ( clip ) => {

		if ( seen.has( clip ) ) return seen.get( clip );
		const tracks = clip.tracks.map( ( t ) => {

			let v = t.values; // glTF's own curves have a reader that is not in the game file: write the values at the keys
			if ( t.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline ) { const r = t.createInterpolant(); v = [ ...t.times ].flatMap( ( x ) => [ ...r.evaluate( x ) ] ); }
			return { n: t.name, k: t.ValueTypeName, s: t.getInterpolation?.() === THREE.InterpolateDiscrete ? 1 : 0, t: timeOf( t.times ), v: valuesOf( v ) };

		} );
		seen.set( clip, clips.push( { name: clip.name, duration: clip.duration, tracks } ) - 1 ); return clips.length - 1;

	};
	const out = [];
	for ( const c of cues ) {

		const o = { id: c.id, who: c.who.uuid, kind: c.kind, after: c.after, repeat: !! c.repeat };
		if ( c.kind === 'clip' ) Object.assign( o, { clip: clipOf( c.c.clip ), upper: !! c.upper, fade: c.fade } );
		if ( c.kind === 'steps' ) {

			Object.assign( o, { fade: c.fade, steps: c.steps.map( ( s ) => ( { clip: clipOf( s.c.clip ), to: s.to, seconds: s.seconds, loop: s.loop } ) ) } );
			// turned to somebody after the walk: they turn there again
			if ( ! c.repeat && c.done && walked( c.rig ) && c.moves && cues.findLast( ( x ) => x.who === c.who && x.moves ) === c ) o.turn = c.who.quaternion.toArray();

		}
		if ( c.kind === 'line' ) { if ( ! said.has( c.line ) ) said.set( c.line, lines.push( c.line ) - 1 ); o.line = said.get( c.line ); }
		out.push( o );

	}
	const looks = {}; for ( const p of people ) { const l = faceOf( vp, p ).look; if ( l ) looks[ p.uuid ] = l === 'camera' ? l : l.uuid; }
	const library = []; // clips the scripts ask for by name
	for ( const [ root, refs ] of needs?.clips || [] ) for ( const [ ref, m ] of refs ) library.push( { who: root.uuid, ref, modes: Object.fromEntries( Object.entries( m ).map( ( [ k, c ] ) => [ k, { clip: clipOf( c.clip ), speed: c.speed || 0 } ] ) ) } );
	for ( const l of needs?.lines || [] ) if ( ! said.has( l ) ) said.set( l, lines.push( l ) - 1 );
	const roles = [ ...( needs?.roles || [] ) ].map( ( [ root, r ] ) => [ root.uuid, r ] );
	return { library, roles, values: values.map( ( v ) => num( v ) ), names: [ ...lines ], people: people.map( ( p ) => p.uuid ), looks, cues: out, clips, times: times.map( ( t ) => num( t ) ), lines: await Promise.all( lines.map( sound ) ) };

}

/** For the answer to an export: who does what, in words. */
export function castWords( vp ) {

	const cues = live( vp ), what = ( c ) => c.kind === 'line' ? `says "${ c.line }"` : c.kind === 'steps' ? c.steps.map( ( s ) => s.c.raw.name + ( s.to ? ` to [${ s.to.join( ', ' ) }]` : '' ) ).join( ', then ' ) + ( c.repeat ? ', over and over' : '' ) : c.c.raw.name + ( c.repeat ? ', looping' : ', once' );
	return cues.map( ( c ) => { const a = cues.find( ( x ) => x.id === c.after ); return `${ c.who.name }: ${ what( c ) }${ a ? ` (after ${ a.who.name }: ${ what( a ) })` : '' }`; } );

}

// ---- in the exported game
/**
 * vp: { scene, camera, mixers }. ready(): false while a title screen is up. Loops, blinking and eyes run from the first
 * frame. Lines and everything that happens once start together when the browser allows sound (first click, tap or key).
 */
export function playCast( vp, data, { unpack = ( x ) => x, ready = () => true, makePeople = null, game = {} } = {} ) {

	const find = ( id ) => vp.scene.getObjectByProperty( 'uuid', id ), F = ( v ) => Float32Array.from( unpack( v ) );
	const times = data.times.map( F ), values = data.values.map( F ), KIND = { quaternion: THREE.QuaternionKeyframeTrack, vector: THREE.VectorKeyframeTrack, number: THREE.NumberKeyframeTrack };
	const clips = data.clips.map( ( c ) => ( { raw: { name: c.name }, clip: new THREE.AnimationClip( c.name, c.duration, c.tracks.filter( ( t ) => KIND[ t.k ] ).map( ( t ) => new KIND[ t.k ]( t.n, times[ t.t ], values[ t.v ], t.s ? THREE.InterpolateDiscrete : undefined ) ) ) } ) );
	const rigs = new Map(), cues = data.cues.map( ( c ) => ( { ...c, on: false, done: false } ) ).filter( ( c ) => find( c.who ) ), talking = new Set();
	const rigFor = ( root ) => { let r = rigs.get( root ); if ( ! r ) { let has = false; root.traverse( ( o ) => { if ( o.isBone ) has = true; } ); if ( ! has && ! data.cues.some( ( c ) => c.who === root.uuid ) ) return null; r = { root, mixer: new THREE.AnimationMixer( root ), family: personOf( root ) ? 'metahuman' : 'other', current: null, base: null, seq: null }; vp.mixers.add( r.mixer ); rigs.set( root, r ); } return r; }, rigOf = ( id ) => rigFor( find( id ) );
	for ( const c of cues ) if ( c.kind !== 'line' ) rigOf( c.who );
	for ( const id of data.people ) { const p = find( id ); if ( p ) { const l = data.looks[ id ]; faceOf( vp, p ).look = l === 'camera' ? l : l ? find( l ) || null : null; } }

	// sound
	let listener = null, ctx = null, open = false, pad = 0, hint = null, loaded = ! data.lines.length;
	const buffers = [], wake = () => { ctx?.resume().catch( () => {} ); };
	if ( data.lines.length ) {

		listener = new THREE.AudioListener(); vp.camera.add( listener );
		ctx = listener.context;
		Promise.all( data.lines.map( async ( l, i ) => { try { buffers[ i ] = await ctx.decodeAudioData( Uint8Array.from( atob( l.b64 ), ( x ) => x.charCodeAt( 0 ) ).buffer ); } catch ( e ) { console.error( 'a spoken line has no sound: ' + e.message ); } } ) ).then( () => { loaded = true; } );
		for ( const e of [ 'pointerdown', 'pointerup', 'keydown' ] ) window.addEventListener( e, wake );

	}
	const speak = ( root, line, over ) => {

		const l = data.lines[ line ], node = personOf( root ); if ( ! l || ! node ) throw new Error( ! l ? 'that line is not in this game' : `${ root.name } cannot speak: only MetaHumans have a face that follows a line` );
		const face = faceOf( vp, node ), s = { t: 0, from: null, node, buffer: buffers[ line ], sound: null }, end = () => { talking.delete( s ); if ( s.sound?.isPlaying && face.cut === end ) s.sound.stop(); s.sound?.removeFromParent(); if ( face.cut === end ) { face.cut = null; face.speech = null; } over(); };
		face.cut?.(); face.cut = end; talking.add( s ); // a new line cuts off the one before
		face.speech = speech( l.face, () => s.from === null ? s.t : ctx.currentTime - s.from, end );

	};
	const voice = ( s, dt ) => { // the face follows the sound; without sound it goes by the game's own time

		if ( s.from !== null ) return;
		if ( ctx.state !== 'running' || ! s.buffer || s.t >= s.buffer.duration ) { s.t += dt; return; }
		let head = s.node; s.node.traverse( ( o ) => { if ( o.isBone && o.name === 'head' ) head = o; } );
		const a = s.sound = new THREE.PositionalAudio( listener ); a.setBuffer( s.buffer ); a.setRefDistance( 3 ); head.add( a ); a.offset = s.t; a.play(); s.from = ctx.currentTime - s.t;

	};
	const begin = ( c ) => {

		c.on = true;
		if ( c.kind === 'line' ) return speak( find( c.who ), c.line, () => { c.done = true; } );
		const rig = rigOf( c.who ), over = () => { c.done = true; };
		if ( c.kind === 'steps' ) { if ( c.repeat ) over(); return runSteps( vp, rig, c.steps.map( ( s ) => ( { ...s, c: clips[ s.clip ] } ) ), c.repeat, c.fade, () => { if ( c.turn ) rig.root.quaternion.fromArray( c.turn ); over(); } ); }
		if ( rig.seq ) rig.seq.dead = true;
		const action = start( rig, clips[ c.clip ], { loop: c.repeat, fade: c.fade } );
		if ( c.repeat ) { rig.base = clips[ c.clip ]; over(); } else { if ( c.upper ) settle( rig, action ); else rig.base = null; whenFinished( rig, action, over ); }

	};
	const gate = ( dt ) => {

		if ( ! ready() ) return;
		if ( ! ctx || ! cues.some( ( c ) => c.kind === 'line' ) ) { open = true; return; }
		// a gamepad button does not count as a click for every browser: then they talk without sound rather than never
		if ( ! pad && [ ...( navigator.getGamepads?.() || [] ) ].some( ( g ) => g?.buttons.some( ( b ) => b.pressed ) ) ) { pad = 1e-6; wake(); }
		if ( pad ) pad += dt;
		if ( loaded && ( ctx.state === 'running' || pad > 0.5 ) ) { open = true; hint?.remove(); return; }
		if ( ! hint && loaded ) { hint = document.createElement( 'div' ); hint.id = 'cast-hint'; hint.textContent = 'Click, tap or press a key to start'; hint.style.cssText = 'position:fixed;left:50%;bottom:6%;transform:translateX(-50%);z-index:5;padding:.5em 1.1em;border-radius:99px;background:#000a;color:#fff;font:600 16px system-ui,sans-serif;pointer-events:none'; document.body.append( hint ); }

	};

	const plain = ( s ) => String( s ).toLowerCase().replace( /^[a-z0-9]+:/, '' ).replace( /[^a-z0-9]+/g, '' );
	const actorsEnv = { vp, playing: () => true, rig: rigFor,
		clip( rig, ref, mode ) {

			const own = data.library.filter( ( e ) => e.who === rig.root.uuid ), e = own.find( ( x ) => x.ref === ref ) || own.find( ( x ) => plain( x.ref ) === plain( ref ) );
			const m = e && ( e.modes[ mode ] || e.modes.loop || e.modes.once ); return m ? { ...clips[ m.clip ], speed: m.speed } : Promise.reject( new Error( `the clip "${ ref }" is not in this game for ${ rig.root.name }` ) );

		},
		say: ( root, line ) => new Promise( ( ok ) => { wake(); speak( root, data.names.indexOf( line ), ok ); } ),
		took( root ) { for ( const c of cues ) if ( c.on && c.kind !== 'line' && c.who === root.uuid ) c.done = true; }, // a script takes over: nobody waits for the clip it cut off
	}, actors = makeActors( actorsEnv );

	const roles = new Map( data.roles || [] ), people = makePeople?.( { vp, playing: ready, rig: rigFor, clip: actorsEnv.clip, roles: ( root ) => roles.get( root.uuid ), weather: () => game.weather?.(), ui: () => document.body, face: ( root ) => ( personOf( root ) ? faceOf( vp, personOf( root ) ) : null ) } ) || null;

	return { cues, actors, people, isOpen: () => open, update( dt ) {

		if ( ! open ) gate( dt );
		cues.forEach( ( c, i ) => {

			// Somebody who lives by game.people keeps the loop they had (sitting on a bench); every other direction is over.
			if ( ! c.on && c.kind !== 'line' && people?.owns( find( c.who ) ) && ( people.running || c.kind !== 'clip' || ! c.repeat ) ) { c.on = c.done = true; return; }
			if ( c.on || ( ! open && ! ( c.repeat && c.after === null ) ) ) return;
			if ( c.after !== null && cues.find( ( x ) => x.id === c.after )?.done === false ) return;
			if ( c.kind !== 'line' && cues.some( ( x, k ) => k < i && x.who === c.who && x.kind !== 'line' && ! x.done ) ) return;
			begin( c );

		} );
		for ( const s of talking ) voice( s, dt );
		for ( const m of [ ...vp.mixers ] ) m.update( dt );
		people?.tick( dt );

	} };

}
