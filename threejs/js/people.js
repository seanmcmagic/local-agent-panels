// People who live in the scene: they walk, stand and chat, notice the player, greet, remember, step aside and run for shelter.
// A game script says WHO does WHAT, this file does HOW. One code for the panel and for exported games.
//
//   await game.people( {
//     Anna: { walk: [ [ -12, 4.5 ], [ 14, 4.5 ] ], says: [ 'Evening!', 'You again!' ] },
//     Ben: { chat: 'corner' }, Cleo: { chat: 'corner' },     same word = one group
//     Dan: {},                                               stands where he is, or keeps the loop he plays (sitting)
//   }, { talk: { corner: [ 'Did you hear?', 'No, what?' ] } } )
//   game.people.report()   what each of them really did since Play, measured
import * as THREE from 'three';
import { start, settle } from './cast.js';
import { makeGround } from './walkable.js';

// Clips by skeleton: the free Rocketbox movements and the CMU captures (js/assets.js, assets.mjs MOTION_SETS).
const CMU = { walk: 'cmu:08_01-walk', run: 'cmu:09_01-run' };
const CLIPS = {
	biped: {
		f: { ...CMU, idle: 'moves:f-idle-breathe-02', look: 'moves:f-idle-look-around-01', talk: 'moves:f-gestic-talk-neutral-01', listen: 'moves:f-gestic-listen-neutral-03', wave: 'moves:f-wave-01', nod: 'moves:f-gestic-listen-accept-02', sit: 'moves:f-sit-chair-idle-neutral-01' },
		m: { ...CMU, idle: 'moves:m-idle-breathe-02', look: 'moves:m-idle-look-around-01', talk: 'moves:m-gestic-talk-relaxed-02', listen: 'moves:m-gestic-listen-neutral-02', wave: 'moves:m-wave-01', nod: 'moves:m-gestic-listen-accept-02', sit: 'moves:m-sit-chair-idle-neutral-01' },
	},
	mannequin: { ...CMU, idle: 'cmu:137_28-normal-wait', wave: 'cmu:141_16-wave-hello', talk: 'cmu:18_08-conversation-explain-with-hand-gestures-2-subjec' },
	metahuman: { ...CMU, wave: 'cmu:141_16-wave-hello', talk: 'cmu:18_08-conversation-explain-with-hand-gestures-2-subjec' },
};
const OWN = { walk: /walk/i, run: /run|jog|sprint/i, idle: /idle|stand|breath|wait/i, talk: /talk|speak|explain/i, listen: /listen/i, wave: /wav(e|ing)|greet|hello/i, nod: /nod|accept/i, look: /look/i, sit: /sit/i };
const ONCE = { wave: 1, nod: 1, look: 1 }, NOT_OWN = /back|turn|start|stop|jump|sneak|crouch/i;
const HEADS = { biped: [ /^Bip0?1[ _]Spine2$/i, /^Bip0?1[ _]Neck$/i, /^Bip0?1[ _]Head$/i ], mixamo: [ /Spine2$/, /Neck$/, /Head$/ ], mannequin: [ /^spine_03$/, /^neck_01$/, /^head$/ ], metahuman: [ /^spine_04$/, /^neck_01$/, /^head$/ ], other: [ /chest|spine_?0?2/i, /neck/i, /head$/i ] };
const SHARE = [ 0.16, 0.34, 0.5 ], WET = { rain: 1, storm: 1, sandstorm: 1 }, SAYS = { bump: [ 'Oh, sorry!', 'Careful!', 'Hey, watch out.' ], rain: [ 'Rain! Quick!', 'Oh no, my hair.', 'Here it comes.' ] };
const PLANS = [ 'walk', 'chat', 'sit', 'stand', 'says', 'clips' ];

const wrap = ( a ) => { a = ( a + Math.PI ) % ( Math.PI * 2 ); return ( a < 0 ? a + Math.PI * 2 : a ) - Math.PI; }, clamp = THREE.MathUtils.clamp, rnd = ( a, b ) => a + Math.random() * ( b - a ), r1 = ( v ) => Math.round( v * 10 ) / 10;

/** Which clip a person uses for what: a clip named by the script, one the character came with, or one of the free sets. */
export function rolesOf( rig, own = {} ) {

	const t = CLIPS[ rig.family ] || {}, text = `${ rig.root.userData?.source || '' } ${ rig.root.name }`, set = t.f ? ( /female|woman|girl|lady|\bf-/i.test( text ) ? t.f : t.m ) : t, out = { ...set };
	for ( const role in OWN ) { const c = [ ...( rig.clips?.values() || [] ) ].find( ( x ) => ! x.id && OWN[ role ].test( x.name ) && ! NOT_OWN.test( x.name ) ); if ( c ) out[ role ] = c.name; }
	return { ...out, ...own };

}

/**
 * env: { vp, playing(), rig( root ), clip( rig, ref, mode ), say( root, line ), face( root ), took( root ), touched, weather(), ui(), roles( root ) }
 */
export function makePeople( env ) {

	const { vp } = env, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3( 0, 1, 0 );
	let all = [], groups = [], opts = {}, ground = null, made = 0, on = false, clock = 0, told = new Set(), rainFor = 0, dryFor = 0;
	let pending = Promise.resolve(), said = '', failed = false; // a script that forgets the await is still waited for before a check or an export
	const me = { at: V(), eye: V(), was: V(), v: V(), speed: 0, known: false }; // the player
	const bad = ( who, e ) => { const k = who + e.message; if ( told.has( k ) ) return; told.add( k ); console.error( `game.people, ${ who }: ${ e.message || e }` ); };

	// ---- setting up
	/** The bones that turn towards somebody, and which way the face looks in the head's own axes. */
	function headOf( rig ) {

		const list = HEADS[ rig.family ] || HEADS.other, bones = list.map( ( re ) => { let b = null; rig.root.traverse( ( o ) => { if ( ! b && o.isBone && re.test( o.name ) ) b = o; } ); return b; } ), head = bones[ 2 ]; if ( ! head ) return null;
		const q = Q(); for ( let o = head; o && o !== rig.root; o = o.parent ) q.premultiply( rig.pose?.get( o )?.q || o.quaternion ); // (an exported game asks before anybody has moved)
		return { bones: bones.map( ( b, i ) => b && { b, share: SHARE[ i ] + ( i === 2 ? bones.slice( 0, 2 ).reduce( ( s, x, k ) => s + ( x ? 0 : SHARE[ k ] ), 0 ) : 0 ), clip: Q(), wrote: null } ).filter( Boolean ), head, face: new THREE.Vector3( 0, 0, 1 ).applyQuaternion( q.invert() ), yaw: 0, pitch: 0, w: 0 };

	}

	async function people( who, o = {} ) {

		if ( Array.isArray( who ) ) who = Object.fromEntries( who.map( ( n ) => [ n, {} ] ) );
		if ( ! who || typeof who !== 'object' || ! Object.keys( who ).length ) throw new Error( 'game.people needs who does what: game.people( { Anna: { walk: [ [ x, z ], [ x, z ] ], says: [ "Hello!" ] }, Ben: { chat: "corner" }, Cleo: { chat: "corner" } } ).' );
		const next = [], missing = [], say = [];
		await Promise.all( Object.entries( who ).map( async ( [ name, def ] ) => {

			def = def === true || ! def ? {} : def; if ( typeof def !== 'object' || Array.isArray( def ) ) throw new Error( `game.people, ${ name }: say what they do, e.g. { walk: [ [ -10, 4.5 ], [ 12, 4.5 ] ] }, { chat: "corner" }, { sit: true } or {}.` ); const root = vp.scene.getObjectByName( name ); if ( ! root ) throw new Error( `game.people: there is no character named "${ name }".` );
			// "yes" instead of a place or a word: greeting and noticing come by themselves; a walk is the pavement next to them, a chat the common one
			def = Object.fromEntries( Object.entries( def ).filter( ( [ k, v ] ) => v !== false && ! /^(greets?|notices?|react\w*|wave|shelter)$/.test( k ) ) );
			if ( def.chat === true ) { if ( def.walk ) delete def.chat; else def.chat = 'chat'; }
			if ( def.walk === true ) { const q = root.position, off = ( [ a, b ] ) => { const u = [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ], t = Math.max( 0, Math.min( 1, ( ( q.x - a[ 0 ] ) * u[ 0 ] + ( q.z - a[ 1 ] ) * u[ 1 ] ) / ( u[ 0 ] ** 2 + u[ 1 ] ** 2 || 1 ) ) ); return Math.hypot( a[ 0 ] + u[ 0 ] * t - q.x, a[ 1 ] + u[ 1 ] * t - q.z ); }, ways = [ ...( vp.scene.children.find( ( x ) => x.userData.place )?.userData.walks || [] ) ].sort( ( a, b ) => off( a ) - off( b ) ); def.walk = ways.length ? ways[ 0 ].map( ( w ) => [ ...w ] ) : [ [ q.x - 6, q.z ], [ q.x + 6, q.z ] ]; }
			const odd = Object.keys( def ).filter( ( k ) => ! PLANS.includes( k ) ); if ( odd.length ) throw new Error( `game.people, ${ name }: "${ odd[ 0 ] }" is not known. Use ${ PLANS.join( ', ' ) }.` );
			const rig = env.rig( root ); if ( ! rig ) throw new Error( `game.people: "${ name }" has no skeleton, so it cannot move.` );
			const p = { name, root, rig, def, plan: def.walk ? 'walk' : def.chat ? 'chat' : def.sit ? 'sit' : 'stand', clips: {}, roles: env.roles?.( root ) || rolesOf( rig, def.clips ), says: [].concat( def.says || [] ), tempo: rnd( 0.93, 1.07 ) };
			if ( def.walk && ! ( Array.isArray( def.walk ) && def.walk.length && [].concat( def.walk ).every( ( w ) => Array.isArray( w ) && w.length >= 2 && w.every( Number.isFinite ) ) ) ) throw new Error( `game.people, ${ name }: walk is a list of places, e.g. walk: [ [ -10, 4.5 ], [ 12, 4.5 ] ].` );
			const want = [ 'idle', 'walk', 'run', 'look', 'wave', 'nod', ...( def.chat ? [ 'talk', 'listen' ] : [] ), ...( def.sit ? [ 'sit' ] : [] ) ];
			for ( const role of Object.keys( p.roles ) ) if ( ! want.includes( role ) ) delete p.roles[ role ];
			await Promise.all( Object.entries( p.roles ).map( async ( [ role, ref ] ) => { try { p.clips[ role ] = await env.clip( rig, ref, ONCE[ role ] ? 'once' : 'loop' ); } catch ( e ) { delete p.roles[ role ]; if ( role === 'walk' || def.clips?.[ role ] ) missing.push( `${ name } has no ${ role } clip (${ e.message })` ); } } ) );
			if ( ! p.clips.walk && ! missing.some( ( m ) => m.startsWith( name + ' has no walk' ) ) ) missing.push( `${ name } has no walk clip, so they stay where they are` );
			p.head = headOf( rig ); next.push( p );

		} ) );
		quiet(); opts = { ...opts, ...o, talk: { ...opts.talk, ...o.talk }, lines: { ...opts.lines, ...o.lines } }; // another call adds people; the same name again replaces
		all = [ ...all.filter( ( p ) => ! who[ p.name ] && p.root.parent ), ...Object.keys( who ).map( ( n ) => next.find( ( p ) => p.name === n ) ) ];
		survey();
		for ( const p of all ) {

			if ( p.plan === 'sit' && ! p.clips.sit && ! p.rig.base ) { p.plan = 'stand'; missing.push( `${ p.name } has no sitting movement and stands. Use somebody whose id starts with rocketbox: for a seat` ); }
			const at = p.root.position; if ( p.plan !== 'walk' ) { say.push( `${ p.name } ${ { chat: 'chats in "' + p.def.chat + '"', sit: 'sits', stand: 'stands' }[ p.plan ] }` ); continue; }
			let from = [ at.x, at.y, at.z ]; const far = p.def.walk.map( ( w ) => { const way = ground.path( from, [ w[ 0 ], w.at( - 1 ) ] ); if ( way ) from = way.at( - 1 ); return way; } ), no = p.def.walk.filter( ( w, i ) => ! far[ i ] );
			say.push( `${ p.name } walks between ${ p.def.walk.length } places` ); if ( no.length ) missing.push( `${ p.name } cannot get to ${ no.map( ( w ) => `[${ w }]` ).join( ' or ' ) }: something is in the way or there is no ground` );

		}
		for ( const [ g, n ] of Object.entries( Object.groupBy ? Object.groupBy( all.filter( ( p ) => p.def.chat ), ( p ) => p.def.chat ) : {} ) ) if ( n.length < 2 ) missing.push( `"${ g }" has only ${ n[ 0 ].name }: a chat needs two or more people with the same word` );
		for ( const g of new Set( all.map( ( p ) => p.def.chat ).filter( Boolean ) ) ) { const n = all.filter( ( p ) => p.def.chat === g ), m = middle( n ); if ( m.apart > 6 ) missing.push( `"${ g }": ${ n.map( ( p ) => p.name ).join( ' and ' ) } stand ${ Math.round( m.apart ) } m apart, so they meet where ${ n[ 0 ].name } is. Put them within 2 m of each other` ); }
		const first = all[ 0 ]?.root.position, roofs = first ? ground.shelters( [ first.x, first.y, first.z ], { most: 60 } ).length : 0, rest = []; vp.scene.traverse( ( s ) => { if ( s.isSkinnedMesh ) { let r = s; while ( r.parent && r.parent !== vp.scene ) r = r.parent; if ( r !== playerNode() && ! all.some( ( p ) => p.root === r || inside( s, p.root ) ) && ! rest.includes( r.name ) ) rest.push( r.name ); } } );
		return said = [ `${ all.length } ${ all.length === 1 ? 'person lives' : 'people live' } here from Play on: ${ say.join( ', ' ) }.`, 'They notice the player, greet once and remember, step aside, and run for shelter when it rains.', roofs ? `Places to shelter: ${ roofs } spots under roofs.` : 'No roof to shelter under was found, so they will stand against a wall when it rains.', rest.length ? `Not in the list, so they do not react: ${ rest.join( ', ' ) }.` : '', missing.length ? `Check: ${ missing.join( '; ' ) }.` : '' ].filter( Boolean ).join( ' ' );

	}
	/** Where a chat group stands: in the middle of its people, or at the first one's place when they were put far apart (the middle would be out in the road). */
	const middle = ( who ) => {

		const P = who.map( ( p ) => p.root.position ), x = P.reduce( ( s, q ) => s + q.x, 0 ) / P.length, z = P.reduce( ( s, q ) => s + q.z, 0 ) / P.length, apart = Math.max( ...P.map( ( q ) => Math.max( ...P.map( ( r ) => Math.hypot( q.x - r.x, q.z - r.z ) ) ) ) );
		return apart > 6 ? { x: P[ 0 ].x, z: P[ 0 ].z + 0.55, apart } : { x, z, apart };

	};
	const inside = ( o, root ) => { for ( ; o; o = o.parent ) if ( o === root ) return true; return false; };

	/** The walking map: round everybody, the places they go to and what is near. */
	function survey() {

		const pts = [ ...all.map( ( p ) => [ p.root.position.x, p.root.position.z ] ), ...all.flatMap( ( p ) => ( p.def.walk || [] ).map( ( w ) => [ w[ 0 ], w.at( - 1 ) ] ) ), ...( opts.shelter || [] ).map( ( w ) => [ w[ 0 ], w.at( - 1 ) ] ) ], xs = pts.map( ( p ) => p[ 0 ] ), zs = pts.map( ( p ) => p[ 1 ] ), m = 22;
		const roots = new Set( [ ...all.map( ( p ) => p.root ), playerNode() ].filter( Boolean ) ), hs = all.map( ( p ) => p.root.position.y ).sort( ( a, b ) => a - b );
		ground = makeGround( { scene: vp.scene, area: [ Math.min( ...xs ) - m, Math.min( ...zs ) - m, Math.max( ...xs ) + m, Math.max( ...zs ) + m ], y: hs[ hs.length >> 1 ] || 0, skip: ( o ) => roots.has( o ) } ); made = performance.now();

	}

	// ---- the player
	const playerNode = () => ( opts.player?.isObject3D ? opts.player : opts.player ? vp.scene.getObjectByName( opts.player ) : vp.scene.getObjectByName( 'player' ) || vp.scene.getObjectByName( 'hero' ) ) || null;
	const tmp = V();
	function seePlayer( dt ) {

		const n = playerNode(), cam = vp.camera.getWorldPosition( tmp ); me.was.copy( me.at );
		if ( n ) { n.getWorldPosition( me.at ); if ( Math.hypot( cam.x - me.at.x, cam.z - me.at.z ) < 0.9 && cam.y > me.at.y - 0.3 ) me.eye.copy( cam ); else me.eye.copy( me.at ).setY( me.at.y + 1.6 ); } else { me.at.copy( cam ); me.eye.copy( cam ); }
		if ( ! me.known ) { me.was.copy( me.at ); me.known = true; }
		const k = 1 - Math.exp( - dt * 14 ); me.v.x += ( ( me.at.x - me.was.x ) / dt - me.v.x ) * k; me.v.z += ( ( me.at.z - me.was.z ) / dt - me.v.z ) * k; me.speed = Math.hypot( me.v.x, me.v.z );

	}

	// ---- one person
	function play( p, role, { fade = 0.3, pace = 1 } = {} ) {

		const c = p.clips[ role ] || ( role === 'listen' || role === 'look' ? p.clips.idle : null ) || ( role === 'talk' ? p.clips.idle : null ) || ( role === 'run' ? p.clips.walk : null );
		if ( p.role === role && ( ONCE[ role ] || p.rig.current ) ) { if ( p.rig.current ) p.rig.current.timeScale = pace * p.tempo; return c; }
		p.role = role;
		if ( role === 'idle' && p.keep && ! p.up_from ) { p.rig.base = p.keep; const a = start( p.rig, p.keep, { fade } ); a.timeScale = 1; return p.keep; }
		if ( ! c ) { p.rig.base = null; if ( p.rig.current ) { p.rig.current.fadeOut( fade ); p.rig.current = null; } return null; } // no such clip: simply stand
		const loop = ! ONCE[ role ], a = start( p.rig, c, { loop, fade } ); a.timeScale = pace * p.tempo;
		if ( loop ) { p.rig.base = c; a.time = Math.random() * c.clip.duration * ( role === 'walk' || role === 'run' ? 0 : 1 ); } else { p.rig.base = ( ! p.up_from && p.keep ) || p.clips.idle || null; settle( p.rig, a ); }
		return c;

	}

	const at = ( p ) => p.root.position, far = ( p, o ) => Math.hypot( at( p ).x - o.x, at( p ).z - o.z ), headAt = ( p, v ) => ( p.head ? p.head.head.getWorldPosition( v ) : v.copy( at( p ) ).setY( at( p ).y + 1.6 ) );
	const turnTo = ( p, yaw, dt, rate = 5 ) => { const d = wrap( yaw - p.yaw ); p.yaw = wrap( p.yaw + clamp( d, - rate * dt, rate * dt ) ); p.root.rotation.set( 0, p.yaw, 0 ); return Math.abs( d ); };
	const again = ( p, role ) => { p.role = ''; return play( p, role ); };
	const go = ( p, to, gait = 'walk' ) => { const from = at( p ); p.way = ground.path( [ from.x, from.y, from.z ], to ); p.k = 1; p.gait = gait; p.stuck = 0; p.goal = to; return !! p.way; };

	/** One step along the way, round other people and the player. true: arrived. */
	function walk( p, dt, pace = 1 ) {

		const o = at( p ); while ( p.way && p.k < p.way.length && Math.hypot( p.way[ p.k ][ 0 ] - o.x, p.way[ p.k ][ 2 ] - o.z ) < ( p.k === p.way.length - 1 ? 0.12 : 0.3 ) ) p.k ++;
		if ( ! p.way || p.k >= p.way.length ) return true;
		const c = play( p, p.gait, { pace } ), speed = ( c?.speed > 0.4 ? c.speed : 1.3 ) * pace * p.tempo, g = p.way[ p.k ];
		let dx = g[ 0 ] - o.x, dz = g[ 2 ] - o.z; const d = Math.hypot( dx, dz ); dx /= d; dz /= d;
		let px = 0, pz = 0, slow = 1;
		for ( const b of [ ...all.filter( ( q ) => q !== p ).map( at ), ...( me.known ? [ me.at ] : [] ) ] ) {

			const ox = o.x - b.x, oz = o.z - b.z, q = Math.hypot( ox, oz ) || 0.01; if ( q > 1.5 || Math.abs( o.y - b.y ) > 2 ) continue;
			const push = ( 1.5 - q ) / 1.5, ahead = - ( ox * dx + oz * dz ) / q; if ( ahead < - 0.2 ) continue;
			const cross = dx * oz - dz * ox, side = Math.abs( cross ) / q < 0.35 ? 1 : Math.sign( cross ); // nearly head on: both keep to their right
			px += ox / q * push * 0.7 - dz * push * 1.6 * side; pz += oz / q * push * 0.7 + dx * push * 1.6 * side; if ( q < 0.6 && ahead > 0.6 ) slow = 0.35;

		}
		const near = d < 0.5 && p.k === p.way.length - 1; if ( near ) px = pz = 0;
		const off = turnTo( p, Math.atan2( dx + px, dz + pz ), dt, 6 ), s = Math.min( d, speed * dt * slow * Math.max( 0.15, Math.cos( Math.min( off, 1.5 ) ) ) );
		let nx = o.x + Math.sin( p.yaw ) * s, nz = o.z + Math.cos( p.yaw ) * s, h = ground.floor( nx, nz, o.y );
		if ( h === null ) { nx = o.x + dx * s; nz = o.z + dz * s; h = ground.floor( nx, nz, o.y ); }
		if ( h === null || slow < 1 ) { p.stuck += dt; if ( p.stuck > 1.2 ) { p.stuck = 0; if ( ! go( p, p.goal, p.gait ) ) return true; } } else p.stuck = Math.max( 0, p.stuck - dt );
		if ( h === null ) { const n = ground.stand( o.x, o.z, o.y, 1 ); if ( n >= 0 ) { const q = ground.at( n ); o.x += ( q[ 0 ] - o.x ) * Math.min( 1, dt * 4 ); o.z += ( q[ 2 ] - o.z ) * Math.min( 1, dt * 4 ); } return false; } // pushed into something: out again
		p.did.metres += Math.hypot( nx - o.x, nz - o.z ); o.set( nx, o.y + ( h - o.y ) * Math.min( 1, dt * 12 ), nz );
		return false;

	}

	const say = ( p, text, seconds ) => { if ( ! text ) return; p.did.said ++; p.words = { text: String( text ), left: seconds || 1.6 + String( text ).length * 0.06 }; };
	const pick = ( list, n ) => { const l = [].concat( list || [] ); return l.length ? l[ n % l.length ] : ''; };

	const DO = {

		// ---- their own business
		plan( p, dt ) {

			if ( p.back ) { if ( walk( p, dt, 0.84 ) ) { p.back = false; at( p ).set( ...p.home ); if ( p.up_from ) { p.up_from = false; p.role = ''; p.yaw = p.turn; p.root.rotation.set( 0, p.yaw, 0 ); } } return; }
			if ( p.plan === 'walk' && p.clips.walk ) {

				if ( p.pause > 0 ) { p.pause -= dt; play( p, p.role === 'look' ? 'look' : 'idle' ); if ( p.pause > 0 ) return; p.i += p.dir; const n = p.def.walk.length; if ( n === 1 ) p.i = p.i ? 0 : - 1; else if ( p.i >= n ) { p.dir = - 1; p.i = Math.max( 0, n - 2 ); } else if ( p.i < 0 ) { p.dir = 1; p.i = Math.min( 1, n - 1 ); } p.way = null; }
				if ( ! p.way ) { const w = p.i < 0 ? [ p.home[ 0 ], p.home[ 2 ] ] : p.def.walk[ p.i ]; if ( ! go( p, [ w[ 0 ], w.at( - 1 ) ] ) ) { p.pause = 2; return; } }
				if ( walk( p, dt, 0.84 ) ) { p.way = null; p.pause = rnd( 2, 6 ); if ( Math.random() < 0.5 ) again( p, 'look' ); }
				return;

			}
			if ( p.plan === 'chat' && p.group ) return; // chat() leads them
			if ( p.sits && ! p.up_from ) { play( p, p.keep ? 'idle' : 'sit' ); return; }
			play( p, p.role === 'look' ? 'look' : 'idle' ); if ( ! p.keep && ( p.fidget -= dt ) < 0 ) { p.fidget = rnd( 9, 22 ); again( p, 'look' ); }
			if ( Math.abs( wrap( p.turn - p.yaw ) ) > 0.02 && ! p.looking ) turnTo( p, p.turn, dt, 1.5 );

		},

		// ---- hello
		greet( p, dt ) {

			p.t -= dt; const want = Math.atan2( me.at.x - at( p ).x, me.at.z - at( p ).z ); if ( ! p.sits || p.up_from ) turnTo( p, want, dt, 3.5 );
			if ( p.t < 0 || far( p, me.at ) > 7 ) { p.mode = 'plan'; if ( p.plan === 'chat' ) p.role = ''; }

		},

		// ---- the player walks into them
		aside( p, dt ) {

			p.t -= dt; const o = at( p ), dx = p.to[ 0 ] - o.x, dz = p.to[ 1 ] - o.z, d = Math.hypot( dx, dz );
			turnTo( p, Math.atan2( me.at.x - o.x, me.at.z - o.z ), dt, 4 );
			if ( d > 0.06 && p.t > 1 ) { play( p, 'walk', { pace: - 1.1, fade: 0.12 } ); const s = Math.min( d, 1.5 * dt ), nx = o.x + dx / d * s, nz = o.z + dz / d * s, h = ground.floor( nx, nz, o.y ); if ( h === null ) p.to = [ o.x, o.z ]; else { o.set( nx, o.y + ( h - o.y ) * Math.min( 1, dt * 12 ), nz ); p.did.metres += s; } return; }
			play( p, 'idle' ); if ( p.t < 0 ) { p.mode = p.then || 'plan'; p.then = p.way = null; if ( p.mode === 'shelter' ) takeCover( p ); else if ( p.plan !== 'walk' ) comeBack( p ); }

		},

		// ---- rain
		shelter( p, dt ) {

			if ( p.wait > 0 ) { p.wait -= dt; if ( p.wait < 0.9 ) p.up = 1; if ( p.wait <= 0 ) { p.up = 0; takeCover( p ); } else DO.plan( p, dt ); return; }
			p.up = 0;
			if ( p.spot && ! p.dry ) { if ( walk( p, dt, p.gait === 'walk' ? 1.3 : 1 ) ) { const o = at( p ); p.dry = true; p.did.sheltered = Math.hypot( o.x - p.spot.at[ 0 ], o.z - p.spot.at[ 2 ] ) > 0.8 ? 'tried, but did not get there' : ground.covered( o.x, o.z, o.y ) ? 'under a roof' : p.spot.roof ? 'under a tree' : 'against a wall'; } return; }
			play( p, p.role === 'look' ? 'look' : 'idle' ); if ( p.spot ) turnTo( p, Math.atan2( p.spot.out[ 0 ], p.spot.out[ 1 ] ), dt, 3 );
			if ( ( p.fidget -= dt ) < 0 ) { p.fidget = rnd( 6, 14 ); again( p, 'look' ); }
			if ( dryFor > p.leave ) { p.mode = 'plan'; p.spot = null; p.dry = false; p.way = null; if ( p.plan !== 'walk' ) comeBack( p ); }

		},

	};
	const comeBack = ( p ) => { if ( Math.hypot( at( p ).x - p.home[ 0 ], at( p ).z - p.home[ 2 ] ) > 0.15 && p.clips.walk ) p.back = go( p, p.home ); p.role = ''; };

	function takeCover( p ) {

		p.dry = false; p.spot = null; const o = at( p ), from = [ o.x, o.y, o.z ], taken = [ ...all.filter( ( q ) => q !== p && q.spot ).map( ( q ) => q.spot.at ), me.at.toArray() ], open = ( s ) => taken.every( ( t ) => Math.hypot( t[ 0 ] - s.at[ 0 ], t[ 2 ] - s.at[ 2 ] ) > 0.75 );
		if ( ground.covered( o.x, o.z, o.y ) ) { p.spot = { at: from, out: [ Math.sin( p.yaw ), Math.cos( p.yaw ) ], roof: true }; p.dry = true; p.did.sheltered = 'already under a roof'; return; }
		if ( ! p.clips.walk && ! p.clips.run ) return;
		const own = ( opts.shelter || [] ).map( ( w ) => ( { at: [ w[ 0 ], o.y, w.at( - 1 ) ], out: [ o.x - w[ 0 ], o.z - w.at( - 1 ) ], metres: Math.hypot( w[ 0 ] - o.x, w.at( - 1 ) - o.z ) } ) ).sort( ( a, b ) => a.metres - b.metres );
		let s = own.find( open ) || ground.shelters( from ).find( open ) || ground.shelters( from, { leaves: true } ).find( open ), roof = !! s; if ( ! s ) s = ground.walls( from ).find( open ); if ( ! s ) return;
		p.spot = { ...s, roof }; if ( p.sits ) p.up_from = true; // up from the bench
		if ( ! go( p, s.at, ( s.metres ?? 9 ) > 4 && p.clips.run ? 'run' : 'walk' ) ) p.spot = null; else if ( Math.random() < 0.5 && far( p, me.at ) < 14 ) say( p, pick( opts.lines?.rain || SAYS.rain, p.n ) );

	}

	function stepAside( p ) {

		const o = at( p ), d = far( p, me.at ) || 0.01, ax = ( o.x - me.at.x ) / d, az = ( o.z - me.at.z ) / d, s = me.speed || 1, ux = me.speed > 0.2 ? me.v.x / s : - ax, uz = me.speed > 0.2 ? me.v.z / s : - az, k = Math.sign( ux * az - uz * ax ) || 1;
		p.to = null; for ( const [ side, back ] of [ [ k, 0.25 ], [ - k, 0.25 ], [ 0, 0.8 ], [ k, - 0.2 ] ] ) { const x = o.x - uz * side * 0.95 + ax * back, z = o.z + ux * side * 0.95 + az * back; if ( ground.straight( [ o.x, o.y, o.z ], [ x, o.y, z ] ) ) { p.to = [ x, z ]; break; } }
		p.did.aside ++; if ( clock - p.lastBump > 5 ) { say( p, pick( opts.lines?.bump || SAYS.bump, p.did.aside + p.n ) ); p.lastBump = clock; }
		p.to ||= [ o.x, o.z ]; p.then = p.mode === 'shelter' && ! ( p.wait > 0 ) ? 'shelter' : null; // the countdown ends just below nought
		 p.mode = 'aside'; p.back = false; p.t = 2.4;

	}

	/** What this person sees right now, and whether that changes what they do. */
	function react( p, dt ) {

		const d = far( p, me.at ), sits = p.sits && ! p.up_from; if ( ! me.known ) return;
		if ( ( p.check -= dt ) < 0 ) { p.check = 0.2 + Math.random() * 0.1; const e = headAt( p, tmp ); p.sees = d < ( opts.notice ?? 7 ) && ground.sees( [ e.x, e.y, e.z ], [ me.eye.x, me.eye.y, me.eye.z ] ); }
		// bumped into: standing in the player's way
		const coming = ( ( at( p ).x - me.at.x ) * me.v.x + ( at( p ).z - me.at.z ) * me.v.z ) / ( d || 1 ), level = Math.abs( at( p ).y - me.at.y ) < 2.2;
		if ( level && p.mode !== 'aside' && ( d < 0.95 && coming > 0.5 || d < 0.45 ) ) { if ( ! sits ) return stepAside( p ); if ( clock - p.lastBump > 6 ) { p.lastBump = clock; p.did.aside ++; say( p, pick( opts.lines?.bump || SAYS.bump, p.n ) ); } }
		// a look: a while for somebody passing, longer for somebody close, and then back to their own business
		const side = Math.abs( wrap( Math.atan2( me.at.x - at( p ).x, me.at.z - at( p ).z ) - p.yaw ) ), close = d < ( opts.greet ?? 2.8 );
		if ( p.looking > 0 ) { p.looking -= dt; if ( ! p.sees || side > 2.1 && p.mode === 'plan' ) p.looking = 0; if ( p.looking <= 0 ) p.rest = close ? 1 : rnd( 3, 7 ); } else if ( ( p.rest -= dt ) < 0 && p.sees && ( side < 1.7 || close ) ) { p.looking = close ? rnd( 4, 7 ) : rnd( 1.8, 3.6 ); p.did.noticed ++; }
		if ( p.mode === 'plan' && ! p.back && p.sees && close && side < 2.2 && clock - p.lastMet > 40 && ( ! p.group || clock - p.group.lastMet > 9 ) && me.speed < 5 ) {

			p.lastMet = clock; if ( p.group ) p.group.lastMet = clock; p.mode = 'greet'; p.did.greeted ++;
			const line = pick( p.says, Math.min( p.met, p.met < p.says.length ? p.met : p.says.length > 1 ? 1 + ( p.met - 1 ) % ( p.says.length - 1 ) : 0 ) ); p.met ++; p.looking = 5;
			say( p, line ); if ( ! sits ) { p.role = ''; play( p, p.met === 1 && p.clips.wave && d > 1.4 ? 'wave' : p.clips.nod ? 'nod' : 'idle' ); } p.t = Math.max( 2.4, line ? 1.8 + line.length * 0.05 : 0 );

		}

	}

	/** A group: one talks with their hands, the others listen and look at whoever talks. */
	function chat( g, dt ) {

		const here = g.who.filter( ( p ) => p.mode === 'plan' && ! p.back ); for ( const p of here ) turnTo( p, Math.atan2( g.x - at( p ).x, g.z - at( p ).z ), dt, 2.5 );
		if ( here.length < 2 ) { for ( const p of here ) play( p, 'idle' ); g.left = 0; return; }
		if ( ( g.left -= dt ) < 0 || ! here.includes( g.talks ) ) { const others = here.filter( ( p ) => p !== g.talks ); g.talks = others[ Math.floor( Math.random() * others.length ) ]; g.left = rnd( 4.5, 9 ); g.talks.did.talked ++; const l = opts.talk?.[ g.name ]; if ( l?.length && far( g.talks, me.at ) < 10 ) { say( g.talks, pick( l, g.line ++ ) ); g.left = Math.max( 3, g.talks.words.left + 0.8 ); } }
		for ( const p of here ) play( p, p === g.talks ? 'talk' : 'listen', { fade: 0.5 } );

	}

	// ---- heads
	const q = Q(), pq = Q(), turn = Q(), side = V(), fwd = V(), to = V(), eye = V();
	/** Turn chest, neck and head towards a point, about the world's own up axis, on top of whatever the clip does. */
	function look( p, dt ) {

		const h = p.head; if ( ! h ) return;
		// A mixer writes a bone only when the clip's value changes: put the clip's own value back first, or the turns add up.
		for ( const x of h.bones ) { if ( x.wrote && x.b.quaternion.equals( x.wrote ) ) x.b.quaternion.copy( x.clip ); x.clip.copy( x.b.quaternion ); x.wrote = null; }
		let goal = null; if ( p.up ) goal = eye.copy( headAt( p, fwd ) ).add( to.set( Math.sin( p.yaw ) * 2, 1.7, Math.cos( p.yaw ) * 2 ) ); else if ( p.looking > 0 || p.mode === 'aside' || p.mode === 'greet' ) goal = eye.copy( me.eye ); else if ( p.group?.talks && p.group.talks !== p && p.mode === 'plan' && ! p.back ) goal = headAt( p.group.talks, eye );
		const face = env.face?.( p.root ); const eyes = p.looking > 0 && ( ! goal || goal === eye ) ? 'camera' : null; if ( face && eyes !== p.eyes ) face.look = p.eyes = eyes; // only when it changes: a script may point their eyes too
		h.w += ( ( goal ? 1 : 0 ) - h.w ) * ( 1 - Math.exp( - dt * 5 ) );
		if ( goal ) {

			h.head.getWorldQuaternion( q ); fwd.copy( h.face ).applyQuaternion( q ).normalize(); headAt( p, to ); to.subVectors( goal, to ).normalize();
			const yaw = clamp( wrap( Math.atan2( to.x, to.z ) - p.yaw ), - 1.25, 1.25 ) - wrap( Math.atan2( fwd.x, fwd.z ) - p.yaw ), pitch = clamp( Math.asin( clamp( to.y, - 1, 1 ) ), - 0.55, 0.6 ) - Math.asin( clamp( fwd.y, - 1, 1 ) ), k = 1 - Math.exp( - dt * 8 );
			h.yaw += ( clamp( yaw, - 1.4, 1.4 ) - h.yaw ) * k; h.pitch += ( clamp( pitch, - 0.8, 0.8 ) - h.pitch ) * k;

		}
		if ( h.w < 0.01 ) { h.yaw = h.pitch = 0; return; }
		const a = p.yaw + h.yaw * 0.5; side.set( Math.cos( a ), 0, - Math.sin( a ) );
		for ( const x of h.bones ) {

			turn.setFromAxisAngle( UP, h.yaw * h.w * x.share ).multiply( q.setFromAxisAngle( side, - h.pitch * h.w * x.share ) );
			x.b.parent.getWorldQuaternion( pq ); x.b.quaternion.premultiply( pq ).premultiply( turn ).premultiply( pq.invert() ); x.wrote = x.b.quaternion.clone();

		}

	}

	// ---- words over their heads
	const shown = new Map();
	function bubbles( dt ) {

		const canvas = vp.renderer?.domElement || env.canvas?.(), box = env.ui(); if ( ! canvas || ! box ) return;
		const c = canvas.getBoundingClientRect(), b = box.getBoundingClientRect?.() || { left: 0, top: 0 };
		for ( const p of all ) {

			let e = shown.get( p ); if ( p.words && ( p.words.left -= dt ) <= 0 ) p.words = null;
			if ( ! p.words ) { if ( e ) { e.remove(); shown.delete( p ); } continue; }
			if ( ! e ) { e = document.createElement( 'div' ); e.className = 'people-words'; e.style.cssText = 'position:absolute;left:0;top:0;z-index:6;max-width:230px;padding:.45em .8em;border-radius:14px;background:rgba(18,18,22,.82);color:#fff;font:600 15px/1.3 system-ui,sans-serif;pointer-events:none;text-align:center;white-space:pre-wrap;transition:opacity .2s;opacity:0'; box.append( e ); shown.set( p, e ); }
			if ( e.textContent !== p.words.text ) e.textContent = p.words.text;
			headAt( p, to ); to.y += 0.36; const d = to.distanceTo( vp.camera.getWorldPosition( eye ) ), s = to.project( vp.camera ), ok = s.z < 1 && Math.abs( s.x ) < 1.1 && Math.abs( s.y ) < 1.2 && d < 16;
			e.style.opacity = ok ? 1 : 0; if ( ! ok ) continue;
			const w = e.offsetWidth / 2, x = clamp( c.left - b.left + ( s.x * 0.5 + 0.5 ) * c.width, w + 6, Math.max( w + 6, c.width - w - 6 ) ), y = Math.max( 40, c.top - b.top + ( 0.5 - s.y * 0.5 ) * c.height );
			e.style.transform = `translate(-50%,-100%) translate(${ x.toFixed( 1 ) }px,${ y.toFixed( 1 ) }px) scale(${ clamp( 1.25 - d * 0.05, 0.7, 1.1 ).toFixed( 2 ) })`; e.style.transformOrigin = '50% 100%';

		}

	}

	// ---- running
	function begin() {

		on = true; clock = 0; rainFor = dryFor = 0; me.known = false; me.v.set( 0, 0, 0 ); if ( performance.now() - made > 3000 ) survey();
		all.forEach( ( p, n ) => {

			const o = p.root.position, e = new THREE.Euler().setFromQuaternion( p.root.quaternion, 'YXZ' );
			p.start ||= { at: o.clone(), turn: p.root.quaternion.clone(), base: p.rig.base || null }; env.touched?.add( p.rig ); if ( p.rig.seq ) p.rig.seq.dead = true; env.took?.( p.root );
			Object.assign( p, { n, yaw: e.y, turn: e.y, home: [ o.x, o.y, o.z ], mode: 'plan', role: '', i: 0, dir: 1, pause: 0, way: null, up_from: false, t: 0, met: 0, lastMet: - 99, lastBump: - 99, looking: 0, rest: rnd( 0, 1 ), check: 0, sees: false, wait: 0, spot: null, dry: false, back: false, up: 0, eyes: null, fidget: rnd( 4, 16 ), words: null, group: null, then: null, leave: 4 + rnd( 0, 5 ) } );
			p.did = { metres: 0, noticed: 0, greeted: 0, said: 0, aside: 0, talked: 0, sheltered: '' }; if ( p.head ) { p.head.w = p.head.yaw = p.head.pitch = 0; for ( const x of p.head.bones ) x.wrote = null; }
			p.keep = p.plan === 'sit' || p.plan === 'stand' ? p.rig.base || null : null; p.sits = p.plan === 'sit' || /sit/i.test( p.keep?.raw?.name || '' ); if ( p.keep ) p.role = 'idle'; else p.rig.base = null;
			const h = ground.stand( o.x, o.z, o.y, 0.8 ); if ( h >= 0 && ! p.keep ) o.y = ground.at( h )[ 1 ];

		} );
		groups = [ ...new Set( all.filter( ( p ) => p.def.chat ).map( ( p ) => p.def.chat ) ) ].map( ( name ) => {

			const who = all.filter( ( p ) => p.def.chat === name ), { x, z } = middle( who ), g = { name, who, x, z, talks: null, left: 0, line: 0, lastMet: - 99 };
			const r = who.length < 3 ? 0.55 : who.length === 3 ? 0.68 : 0.85, first = Math.atan2( at( who[ 0 ] ).x - x, at( who[ 0 ] ).z - z ), order = [ ...who ].sort( ( a, b ) => wrap( Math.atan2( at( a ).x - x, at( a ).z - z ) - first - 0.001 ) - wrap( Math.atan2( at( b ).x - x, at( b ).z - z ) - first - 0.001 ) );
			order.forEach( ( p, i ) => { // a ring, so everybody sees everybody

				const w = first + ( i - order.indexOf( who[ 0 ] ) ) / order.length * Math.PI * 2, X = x + Math.sin( w ) * r, Z = z + Math.cos( w ) * r, h = ground.floor( X, Z, p.home[ 1 ] ); p.group = g; if ( h === null ) return;
				const near = Math.hypot( X - p.home[ 0 ], Z - p.home[ 2 ] ) < 2; p.home = [ X, h, Z ]; if ( near ) at( p ).set( X, h, Z ); else p.back = go( p, p.home );
				if ( near ) { p.yaw = Math.atan2( x - X, z - Z ); p.root.rotation.set( 0, p.yaw, 0 ); }

			} );
			return g;

		} );

	}

	let held = false;
	/** Paused, or a screen is up: everybody holds still and nobody speaks. Then they go on from there. */
	function hold( yes ) { if ( yes === held ) return; held = yes; for ( const p of all ) p.rig.mixer.timeScale = yes ? 0 : 1; if ( yes ) for ( const e of shown.values() ) e.style.opacity = 0; }

	function quiet() {

		hold( false ); on = false; for ( const e of shown.values() ) e.remove(); shown.clear();
		for ( const p of all ) { p.words = null; if ( p.head ) for ( const x of p.head.bones ) if ( x.wrote ) { x.b.quaternion.copy( x.clip ); x.wrote = null; } }

	}

	/** The Stop button: the panel puts everything back itself. */
	function stop() { quiet(); for ( const p of all ) p.start = null; }

	/** Restart, Try again: everybody is back where they were when the game began, and has met nobody yet. */
	function afresh() {

		if ( ! on ) return; quiet();
		for ( const p of all ) if ( p.start ) { at( p ).copy( p.start.at ); p.root.quaternion.copy( p.start.turn ); p.rig.base = p.start.base; if ( p.start.base ) start( p.rig, p.start.base, { fade: 0 } ).timeScale = 1; }

	}

	return {
		people( who, o ) { const job = pending.then( () => people( who, o ) ); pending = job.then( () => { failed = false; }, ( e ) => { said = e.message; failed = true; } ); return job; },
		ready: () => pending, said: () => said, failed: () => failed,
		owns: ( root ) => all.some( ( p ) => p.root === root ),
		stop, again: afresh, clear() { stop(); all = []; groups = []; opts = {}; said = ''; failed = false; },
		/** What the exported game has to bring along: root -> { role: ref }. */
		roles: () => new Map( all.map( ( p ) => [ p.root, { ...p.roles } ] ) ),
		once: ( role ) => !! ONCE[ role ],
		report: () => all.map( ( p ) => ( { name: p.name, now: ! on ? 'game stopped' : p.mode === 'shelter' ? p.dry ? 'sheltering' : p.wait > 0 ? 'feels the rain' : p.spot ? 'running for shelter' : 'in the rain' : p.mode === 'plan' ? p.plan : p.mode, ...( p.did ? { walked_m: r1( p.did.metres ), noticed_player: p.did.noticed, greeted: p.did.greeted, words_said: p.did.said, stepped_aside: p.did.aside, ...( p.plan === 'chat' ? { talked: p.did.talked } : {} ), ...( p.did.sheltered ? { sheltered: p.did.sheltered } : {} ) } : {} ) } ) ),
		get running() { return on; }, get ground() { return ground; }, get all() { return all; }, me,

		/** After the clips of this frame. */
		tick( dt ) {

			if ( ! all.length ) return; if ( ! env.playing() ) { if ( on ) hold( true ); return; } hold( false );
			if ( ! ( dt > 0 ) ) return; dt = Math.min( dt, 0.1 );
			if ( ! on ) begin(); clock += dt; seePlayer( dt );
			const wet = WET[ env.weather?.() ]; if ( wet ) { rainFor += dt; dryFor = 0; } else { dryFor += dt; rainFor = 0; }
			for ( const p of all ) try {

				if ( ! p.root.parent ) continue;
				if ( wet && p.mode === 'plan' ) { p.mode = 'shelter'; p.wait = rnd( 0.9, 4.5 ); p.leave = 4 + rnd( 0, 5 ); }
				react( p, dt ); DO[ p.mode ]( p, dt );

			} catch ( e ) { bad( p.name, e ); }
			for ( const g of groups ) try { chat( g, dt ); } catch ( e ) { bad( g.name, e ); }
			for ( const p of all ) try { look( p, dt ); } catch ( e ) { bad( p.name, e ); }
			try { bubbles( dt ); } catch ( e ) { bad( 'words', e ); }

		},
	};

}
