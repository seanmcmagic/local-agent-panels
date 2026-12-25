// Page test: an exported game does what the characters did in the panel - walk, speak, answer with a wave - in the same
// order, from the start. A stick figure, a made-up sound and made-up clips; nothing of Epic's.
//   (await import('/tests/cast.page.js')).testCast()
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildStandaloneHTML } from '/js/export.js';
import { relax, faceOf, syncMetaHumans, personOf } from '/js/metahuman.js';
import { atRest, castWords } from '/js/cast.js';
import { figure, person } from './metahuman.page.js';
import { retarget, bakeWalk } from '/js/character-walk.js';

const must = ( ok, what ) => { if ( ! ok ) throw new Error( what ); };
const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const arm = ( root ) => { let q = null; root.traverse( ( o ) => { if ( o.name === 'upperarm_l' ) q = o.quaternion.clone(); } ); return q; };

function wav( seconds, rate = 8000 ) {

	const n = seconds * rate, b = new DataView( new ArrayBuffer( 44 + n * 2 ) ), s = ( at, t ) => [ ...t ].forEach( ( c, i ) => b.setUint8( at + i, c.charCodeAt( 0 ) ) );
	s( 0, 'RIFF' ); b.setUint32( 4, 36 + n * 2, true ); s( 8, 'WAVEfmt ' ); b.setUint32( 16, 16, true ); b.setUint16( 20, 1, true ); b.setUint16( 22, 1, true ); b.setUint32( 24, rate, true ); b.setUint32( 28, rate * 2, true ); b.setUint16( 32, 2, true ); b.setUint16( 34, 16, true ); s( 36, 'data' ); b.setUint32( 40, n * 2, true );
	for ( let i = 0; i < n; i ++ ) b.setInt16( 44 + i * 2, Math.sin( i * 0.3 ) * 3000, true );
	return new Blob( [ b.buffer ], { type: 'audio/wav' } );

}

// A clip in a file of its own, on the same skeleton: the left arm goes up and comes back; the walk also travels.
async function clipFile( name, travels ) {

	const f = figure( 'A', true ), g = new THREE.Group(), T = [ 0, 0.2, 0.6, 0.8 ], up = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 0, 1 ), travels ? 0.4 : 1.5 );
	g.add( f.root ); const q0 = f.at.upperarm_l.quaternion, q1 = q0.clone().multiply( up ), p = f.at.pelvis.position;
	const tracks = [ new THREE.QuaternionKeyframeTrack( 'upperarm_l.quaternion', T, [ q0, q1, q1, q0 ].flatMap( ( q ) => q.toArray() ) ) ];
	if ( travels ) tracks.push( new THREE.VectorKeyframeTrack( 'pelvis.position', T, T.flatMap( ( t ) => [ p.x, p.y, p.z + t ] ) ) );
	return new Blob( [ await new GLTFExporter().parseAsync( g, { binary: true, animations: [ new THREE.AnimationClip( name, 0.8, tracks ) ] } ) ] );

}

export async function testCast() {

	const { vp, tools, agent } = window.panel, real = window.fetch, out = {}, had = tools.some( ( t ) => t.name === 'metahuman' );
	const url = async ( b ) => URL.createObjectURL( await b ), json = ( x ) => Promise.resolve( new Response( JSON.stringify( x ) ) );
	const files = { 'm:walk': await url( clipFile( 'walk', true ) ), 'm:wave': await url( clipFile( 'wave', false ) ), 'voice:hello': await url( wav( 0.9 ) ) };
	window.fetch = ( u, o ) => {

		if ( String( u ).endsWith( '/api/assets' ) ) return json( { voices: [ 'hello' ], metahumans: 1 } );
		if ( ! String( u ).endsWith( '/api/assets/resolve' ) ) return real( u, o );
		const id = JSON.parse( o.body ).id; if ( ! files[ id ] ) return json( { ok: false, error: 'no ' + id } );
		return json( id.startsWith( 'voice' ) ? { ok: true, id, kind: 'voice', url: files[ id ], face: { fps: 10, seconds: 0.9, curves: { jawOpen: [ 0, 0.2, 0.9, 0.9, 0.9, 0.9, 0.9, 0.2, 0, 0 ] } } } : { ok: true, id, kind: 'motion', has_clip: true, family: 'metahuman', name: id.slice( 2 ), url: files[ id ], ext: '.glb' } );

	};
	const people = {}; let f = null;
	try {

		vp.cast.clear(); syncMetaHumans( true, { tools, agent, vp } );
		for ( const [ n, x ] of [ [ 'Ann', 0 ], [ 'Ben', 2 ] ] ) { const p = people[ n ] = person(); p.holder.name = n; p.holder.position.x = x; relax( p.node ); vp.scene.add( p.holder ); faceOf( vp, p.node ); }
		const { Ann, Ben } = people, run = async ( n, a ) => JSON.parse( ( await agent.byName[ n ].run( a ) ).text ), tick = ( s ) => { for ( let i = 0; i < s * 30; i ++ ) for ( const m of [ ...vp.mixers ] ) m.update( 1 / 30 ); };
		const over = async () => { for ( let i = 0; i < 80 && vp.cast.cues.some( ( c ) => ! c.repeat && ! c.done ); i ++ ) { tick( 0.1 ); await wait( 50 ); } must( vp.cast.cues.every( ( c ) => c.repeat || c.done ), 'something never ended: ' + castWords( vp ) + ' ' + JSON.stringify( vp.cast.cues.map( ( c ) => c.done ) ) + ' sound ' + new AudioContext().state ); };

		// the scene, given as a model gives it: one call after another, with a replay to look at it again
		await run( 'play_animation', { character: 'Ann', steps: [ { clip: 'm:walk', move_to: [ 0, 1 ], seconds: 0.6 } ], loop: false } ); const rest = arm( Ben.holder ); await over();
		must( Math.abs( Ann.holder.position.z - 1 ) < 0.01, 'she walked in the panel' );
		await run( 'metahuman', { character: 'Ann', face: 'Ben' } ); const facing = Ann.holder.quaternion.clone();
		await run( 'metahuman', { character: 'Ann', say: 'hello' } ); await run( 'play_animation', { character: 'Ben', clip: 'm:wave', loop: false, after: 'Ann' } ); await over();
		await run( 'play_animation', { character: 'Ben', clip: 'm:wave', loop: false } ); await run( 'metahuman', { character: 'Ann', say: 'hello' } ); await over();
		out.does = castWords( vp );
		must( out.does.length === 3 && /^Ann: walk to \[0, 1\]$/.test( out.does[ 0 ] ) && /^Ann: says "hello" \(after Ann: walk/.test( out.does[ 1 ] ) && /^Ben: wave, once \(after Ann: says/.test( out.does[ 2 ] ), 'the scene in order, replays counted once: ' + JSON.stringify( out.does ) );

		// exported with everything over; the panel's own scene is not touched
		const before = [ Ann.holder.position.z, ...arm( Ben.holder ).toArray() ].join();
		let html = await buildStandaloneHTML( vp, { title: 'cast' } );
		must( before === [ Ann.holder.position.z, ...arm( Ben.holder ).toArray() ].join(), 'exporting moved somebody in the panel' );
		// the browser holds the sound back until the first click
		html = html.replace( '<script type="module">', `<script>window.__hold = true; { const d = Object.getOwnPropertyDescriptor( BaseAudioContext.prototype, 'state' ); Object.defineProperty( BaseAudioContext.prototype, 'state', { get() { return window.__hold ? 'suspended' : d.get.call( this ); } } ); }</script><script type="module">` );
		f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.allow = 'autoplay'; f.style.cssText = 'position:fixed;width:300px;height:200px'; f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
		for ( let i = 0; i < 200 && ! f.contentWindow?.__game?.cast; i ++ ) await wait( 100 );
		const w = f.contentWindow, G = w.__game; must( G?.cast, 'the exported game has no characters\' part' ); G.renderer.setAnimationLoop( null );
		const A = G.scene.getObjectByName( 'Ann' ), B = G.scene.getObjectByName( 'Ben' ); let mouth = null; A.traverse( ( o ) => { if ( o.morphTargetDictionary ) mouth = o; } );
		const jaw = () => mouth.morphTargetInfluences[ mouth.morphTargetDictionary.jawOpen ], raised = () => arm( B ).angleTo( rest );
		must( Math.abs( A.position.z ) < 0.01 && A.quaternion.angleTo( new THREE.Quaternion() ) < 0.01, 'she starts where the walk began: ' + A.position.z );
		for ( let i = 0; i < 20; i ++ ) { G.cast.update( 0.033 ); await wait( 20 ); }
		must( Math.abs( A.position.z ) < 0.01 && w.document.getElementById( 'cast-hint' ), 'nothing starts, and a hint is shown, while the browser holds the sound' );
		w.__hold = false; const t0 = performance.now(), log = { walked: 0, spoke: 0, quiet: 0, wave: 0 }; let shut = 0, last = t0, sound = null;
		while ( performance.now() - t0 < 9000 && ! ( log.wave && G.cast.cues.every( ( c ) => c.done ) ) ) {

			await wait( 25 ); const t = performance.now(); G.cast.update( ( t - last ) / 1000 ); last = t; A.traverse( ( o ) => { if ( o.buffer && o.isPlaying ) sound = { s: o.buffer.duration, at: o.parent.name }; } );
			if ( ! log.walked && A.position.z > 0.99 ) log.walked = t - t0; if ( ! log.spoke && jaw() > 0.6 ) log.spoke = t - t0; if ( log.spoke && ! log.quiet && jaw() < 0.05 ) log.quiet = t - t0;
			if ( ! log.wave && raised() > 0.2 ) log.wave = t - t0; shut = Math.max( shut, mouth.morphTargetInfluences[ 1 ] );

		}
		for ( const k in log ) log[ k ] = Math.round( log[ k ] ); out.order_ms = log;
		must( ! w.document.getElementById( 'cast-hint' ), 'the hint goes away' );
		must( log.walked && log.walked < log.spoke && log.spoke < log.quiet && log.quiet <= log.wave + 60, 'walk, then the line, then the wave: ' + JSON.stringify( log ) );
		must( A.quaternion.angleTo( facing ) < 0.02, 'after the walk she turns to him' );
		must( sound?.s > 0.8 && sound.at === 'head', 'the sound comes from her head: ' + JSON.stringify( sound ) );
		for ( let i = 0; i < 30; i ++ ) G.cast.update( 0.033 ); must( raised() < 0.02, 'he stands as before after the wave: ' + raised() );
		for ( let i = 0; i < 300; i ++ ) { G.cast.update( 0.033 ); shut = Math.max( shut, mouth.morphTargetInfluences[ 1 ] ); } must( shut > 0.4, 'she blinks' );

		// exported in the middle of a loop: standing is still standing
		await run( 'play_animation', { character: 'Ben', clip: 'm:wave' } ); tick( 0.45 ); const mid = arm( Ben.holder ); must( mid.angleTo( rest ) > 0.3, 'the arm is up' );
		must( atRest( vp, () => arm( Ben.holder ) ).angleTo( rest ) < 0.01 && arm( Ben.holder ).angleTo( mid ) < 0.01, 'the file gets the standing pose, the panel keeps the moving one' );
		must( castWords( vp ).filter( ( d ) => /^Ben/.test( d ) ).join() === 'Ben: wave, looping', 'the newest direction replaces the wave: ' + castWords( vp ) );
		// moved by hand after the walk: that is the new start. Taken away: nothing left of it
		Ann.holder.position.set( 3, 0, 3 ); Ann.holder.updateMatrix(); html = await buildStandaloneHTML( vp, { title: 'cast' } ); const at = JSON.parse( html.match( /id="scene">([\s\S]*?)<\/script>/ )[ 1 ] ).object.children.find( ( o ) => o.name === 'Ann' ).matrix; must( at[ 12 ] === 3 && at[ 14 ] === 3, 'the place given by hand counts' );
		await run( 'metahuman', { character: 'Ann', say: 'none' } ); must( ! castWords( vp ).some( ( d ) => /says/.test( d ) ), 'say none takes the line away' );
		await run( 'play_animation', { character: 'Ben', stop: true } ); must( ! castWords( vp ).some( ( d ) => /^Ben/.test( d ) ), 'stop takes the clip away' );
		vp.scene.remove( Ann.holder ); must( ! castWords( vp ).length, 'nothing for people who are gone' );

	} finally { window.fetch = real; f?.remove(); for ( const p of Object.values( people ) ) vp.scene.remove( p.holder ); vp.cast.clear(); syncMetaHumans( had, { tools, agent, vp } ); }
	return { ok: true, ...out };

}

/** With a title screen nobody starts before Play; a loop runs behind it. */
export async function testCastMenu() {

	const { vp, tools, agent } = window.panel, real = window.fetch, file = URL.createObjectURL( await clipFile( 'wave', false ) ), had = tools.some( ( t ) => t.name === 'metahuman' ), all = []; let f = null;
	window.fetch = ( u, o ) => String( u ).endsWith( '/api/assets/resolve' ) ? Promise.resolve( new Response( JSON.stringify( { ok: true, id: 'm:wave', kind: 'motion', has_clip: true, family: 'metahuman', name: 'wave', url: file, ext: '.glb' } ) ) ) : real( u, o );
	try {

		vp.cast.clear(); syncMetaHumans( true, { tools, agent, vp } );
		for ( const n of [ 'Ann', 'Ben' ] ) { const p = person(); p.holder.name = n; relax( p.node ); vp.scene.add( p.holder ); faceOf( vp, p.node ); all.push( p ); }
		const rest = arm( all[ 0 ].holder ); await agent.byName.play_animation.run( { character: 'Ann', clip: 'm:wave', loop: false } ); await agent.byName.play_animation.run( { character: 'Ben', clip: 'm:wave' } );
		const r = await agent.byName.run_js.run( { script: 'menu', code: 'game.shell( { title: "Wave", start: () => {} } );' } ); must( ! /"ok":false/.test( r.text ), r.text );
		f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.style.cssText = 'position:fixed;width:600px;height:400px'; f.src = URL.createObjectURL( new Blob( [ await buildStandaloneHTML( vp, { title: 'menu' } ) ], { type: 'text/html' } ) ); document.documentElement.append( f );
		for ( let i = 0; i < 200 && ! f.contentWindow?.__game?.cast; i ++ ) await wait( 100 );
		const w = f.contentWindow, G = w.__game; G.renderer.setAnimationLoop( null ); const most = ( n ) => { const o = G.scene.getObjectByName( n ); let a = 0; for ( let i = 0; i < 45; i ++ ) { G.cast.update( 0.033 ); a = Math.max( a, arm( o ).angleTo( rest ) ); } return a; };
		must( G.api.shell.state === 'title', 'the title screen is up: ' + G.api.shell.state ); must( most( 'Ann' ) < 0.02, 'she waits for Play' ); must( most( 'Ben' ) > 1, 'his loop runs behind the title' );
		w.document.querySelector( '#gshell button.main' ).click(); must( G.api.shell.state === 'play', 'playing' ); must( most( 'Ann' ) > 1, 'she waves after Play' ); must( ! w.document.getElementById( 'cast-hint' ), 'no hint about sound in a game without speech' );

	} finally { window.fetch = real; f?.remove(); for ( const p of all ) vp.scene.remove( p.holder ); vp.cast.clear(); vp.game.scripts.clear(); vp.resetCallbacks(); syncMetaHumans( had, { tools, agent, vp } ); }
	return { ok: true };

}

/** Scripts: somebody speaks when the player comes near, then the other one waves. In play mode and in the exported game; not while building. */
export async function testCastScript() {

	const { vp, tools, agent } = window.panel, real = window.fetch, had = tools.some( ( t ) => t.name === 'metahuman' ), all = [], json = ( x ) => Promise.resolve( new Response( JSON.stringify( x ) ) ), out = {}; let f = null;
	const files = { 'm:walk': URL.createObjectURL( await clipFile( 'walk', true ) ), 'm:wave': URL.createObjectURL( await clipFile( 'wave', false ) ), 'voice:hello': URL.createObjectURL( wav( 0.5 ) ) };
	window.fetch = ( u, o ) => {

		if ( String( u ).endsWith( '/api/assets' ) ) return json( { voices: [ 'hello' ], metahumans: 1 } ); if ( ! String( u ).endsWith( '/api/assets/resolve' ) ) return real( u, o );
		const id = JSON.parse( o.body ).id; if ( ! files[ id ] ) return json( { ok: false, error: 'no asset ' + id } );
		return json( id.startsWith( 'voice' ) ? { ok: true, id, kind: 'voice', url: files[ id ], face: { fps: 10, seconds: 0.5, curves: { jawOpen: [ 0, 0.9, 0.9, 0.9, 0.2, 0 ] } } } : { ok: true, id, kind: 'motion', has_clip: true, family: 'metahuman', name: id.slice( 2 ), url: files[ id ], ext: '.glb' } );

	};
	const code = ( say ) => `const hero = byName( 'Hero' ), log = game.log = [];
		onFrame( () => {
			game.animate( 'Cat', game.moving ? 'm:walk' : null );
			if ( ! game.running || hero.position.distanceTo( byName( 'Ann' ).position ) > 1.5 ) return;
			game.say( 'Ann', '${ say }', { once: true } ).then( ( ok ) => { if ( ! ok ) return; log.push( 'said' ); game.animate( 'Ben', "m:wave" ).then( ( d ) => log.push( d ? 'waved' : 'cut off' ) ); } );
		} );`;
	try {

		vp.cast.clear(); syncMetaHumans( true, { tools, agent, vp } );
		for ( const [ n, x ] of [ [ 'Ann', 0 ], [ 'Ben', 2 ], [ 'Cat', 4 ] ] ) { const p = person(); p.holder.name = n; p.holder.position.x = x; relax( p.node ); vp.scene.add( p.holder ); faceOf( vp, p.node ); all.push( p ); }
		const hero = new THREE.Mesh( new THREE.BoxGeometry( 0.2, 0.2, 0.2 ), new THREE.MeshStandardMaterial() ); hero.name = 'Hero'; hero.position.set( 0, 0.1, 6 ); vp.scene.add( hero ); all.push( { holder: hero } );
		const rest = arm( all[ 0 ].holder ), run = async ( n, a ) => JSON.parse( ( await agent.byName[ n ].run( a ) ).text );
		await run( 'play_animation', { character: 'Ben', clip: 'm:walk' } ); // what he does while nobody is near
		const wrong = await run( 'run_js', { script: 'talk', code: code( 'helo' ) } ); must( /no recorded line called "helo".*hello/.test( String( wrong.check_characters ) ), 'a wrong line is named when the script is saved: ' + JSON.stringify( wrong ) );
		const right = await run( 'run_js', { script: 'talk', code: code( 'hello' ) } ); must( right.ok && ! right.check_characters, 'nothing to fix: ' + JSON.stringify( right.check_characters ) );
		const until = async ( step, done, ms = 6000 ) => { const t0 = performance.now(); let last = t0; while ( ! done() && performance.now() - t0 < ms ) { await wait( 25 ); const t = performance.now(); step?.( ( t - last ) / 1000 ); last = t; } };

		// the same story in the panel and in the game file
		const story = async ( g, scene, step, where ) => {

			const h = scene.getObjectByName( 'Hero' ), B = scene.getObjectByName( 'Ben' ), C = scene.getObjectByName( 'Cat' ); let up = 0, jaw = 0, m = null; scene.getObjectByName( 'Ann' ).traverse( ( o ) => { if ( o.morphTargetDictionary ) m = o; } );
			await until( step, () => false, 500 ); must( ! g().log.length && jaw === 0, where + ': nothing while the player is far away' ); must( arm( C ).angleTo( rest ) < 0.02, where + ': she stands' );
			g().moving = true; let c = 0; await until( ( d ) => { step?.( d ); c = Math.max( c, arm( C ).angleTo( rest ) ); }, () => c > 0.25 ); must( c > 0.25, where + ': a clip picked by a condition plays: ' + c ); g().moving = false;
			h.position.z = 1; await until( ( d ) => { step?.( d ); jaw = Math.max( jaw, m.morphTargetInfluences[ 0 ] ); if ( g().log.length ) up = Math.max( up, arm( B ).angleTo( rest ) ); }, () => g().log.length > 1 );
			must( g().log.join() === 'said,waved' && jaw > 0.7 && up > 1, `${ where }: she speaks once, then he waves: ${ g().log } ${ jaw } ${ up }` );
			await until( step, () => false, 700 ); must( g().log.length === 2, where + ': only once: ' + g().log );

		};
		hero.position.z = 1; await until( null, () => false, 400 ); must( ! vp.gameApi.log.length, 'nothing happens while building' ); hero.position.z = 6;
		vp.play( true ); await story( () => vp.gameApi, vp.scene, null, 'panel' ); vp.play( false );
		must( hero.position.z === 6, 'Stop puts the player back' ); let b = 0; await until( () => { b = Math.max( b, arm( all[ 1 ].holder ).angleTo( rest ) ); }, () => b > 0.25, 2500 ); must( b > 0.25 && b < 0.6, 'after Stop he walks again, as told before: ' + b );

		f = document.createElement( 'iframe' ); f.dataset.panel = '1'; f.allow = 'autoplay'; f.style.cssText = 'position:fixed;width:300px;height:200px'; const html = await buildStandaloneHTML( vp, { title: 'talk' } ); must( ! vp.castProblems.length, String( vp.castProblems ) );
		f.src = URL.createObjectURL( new Blob( [ html ], { type: 'text/html' } ) ); document.documentElement.append( f );
		for ( let i = 0; i < 200 && ! f.contentWindow?.__game?.api?.log; i ++ ) await wait( 100 );
		await story( () => f.contentWindow.__game.api, f.contentWindow.__game.scene, null, 'exported' ); must( ! f.contentDocument.getElementById( 'cast-hint' ), 'no start hint when only scripts speak' ); out.story = 'ok';

		// Humanoit's walk: the fitted walk as a clip is the same movement, and it is exported
		const names = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', neck_01: 'Neck', head: 'Head', thigh: 'UpLeg', calf: 'Leg', foot: 'Foot', ball: 'ToeBase', upperarm: 'Arm', lowerarm: 'ForeArm', hand: 'Hand', clavicle: 'Shoulder' };
		const mixamo = ( arms, odd ) => { const g = figure( arms, odd ); for ( const [ n, o ] of Object.entries( g.at ) ) { const m = n.match( /^(.*?)(_([lr]))?$/ ), k = names[ m[ 1 ] ]; if ( k ) o.name = 'mixamorig' + ( m[ 3 ] ? { l: 'Left', r: 'Right' }[ m[ 3 ] ] : '' ) + k; } const holder = new THREE.Group(); holder.add( g.root ); holder.updateMatrixWorld( true ); return { ...g, holder }; };
		const you = mixamo( 'A', true ), src = mixamo( 'T', false ), T = [ 0, 0.5, 1 ], bend = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 1, 0, 0 ), 0.6 ).toArray(), still = [ 0, 0, 0, 1 ];
		you.holder.name = 'Hum'; vp.scene.add( you.holder ); all.push( you ); vp.cast.rest( you.holder ); const before = you.at.thigh_l.quaternion.clone();
		const rt = retarget( you.holder, src.holder, new THREE.AnimationClip( 'w', 1, [ new THREE.QuaternionKeyframeTrack( 'mixamorigLeftUpLeg.quaternion', T, [ ...still, ...bend, ...still ] ) ] ) ), clip = bakeWalk( rt );
		rt.update( 0.5 ); const want = you.at.calf_l.getWorldPosition( new THREE.Vector3() ), mx = new THREE.AnimationMixer( you.holder ); rt.update( 0 ); mx.clipAction( clip ).play(); mx.setTime( 0.5 ); you.holder.updateMatrixWorld( true );
		out.walk_mm = + ( you.at.calf_l.getWorldPosition( new THREE.Vector3() ).distanceTo( want ) * 1000 ).toFixed( 2 ); must( out.walk_mm < 3, 'the clip matches the fitted walk: ' + out.walk_mm + ' mm' ); mx.stopAllAction(); mx.uncacheRoot( you.holder );
		vp.playOwn( you.holder, clip ); must( castWords( vp ).includes( 'Hum: walk, looping' ), 'it goes into the export: ' + castWords( vp ) ); must( atRest( vp, () => you.at.thigh_l.quaternion.angleTo( before ) ) < 0.01, 'and stands as it came' );

	} finally { vp.play( false ); window.fetch = real; f?.remove(); for ( const p of all ) vp.scene.remove( p.holder ); vp.cast.clear(); vp.game.scripts.clear(); vp.resetCallbacks(); syncMetaHumans( had, { tools, agent, vp } ); }
	return { ok: true, ...out };

}
