// game.sculpt: every setting does something, survives its smallest and largest value, and says what is wrong with nonsense.
//   node harness/run.mjs --gpu --eval "(await import('/tests/sculpt-params.page.js')).testSculptParams()"
import { runCode } from '/js/tools.js';

const hash = ( a, step = 1 ) => { let h = 2166136261; for ( let i = 0; i < a.length; i += step ) h = Math.imul( h ^ Math.round( a[ i ] * 1e5 ), 16777619 ); return h >>> 0; };
const volume = ( g ) => { const p = g.attributes.position.array, x = g.index.array; let v = 0; for ( let k = 0; k < x.length; k += 3 ) { const a = x[ k ] * 3, b = x[ k + 1 ] * 3, c = x[ k + 2 ] * 3; v += p[ a ] * ( p[ b + 1 ] * p[ c + 2 ] - p[ b + 2 ] * p[ c + 1 ] ) + p[ a + 1 ] * ( p[ b + 2 ] * p[ c ] - p[ b ] * p[ c + 2 ] ) + p[ a + 2 ] * ( p[ b ] * p[ c + 1 ] - p[ b + 1 ] * p[ c ] ); } return v / 6; };
/** Edges that belong to one triangle only: a hole. */
const holes = ( g ) => { const x = g.index.array, n = g.attributes.position.count, e = new Map(); for ( let k = 0; k < x.length; k += 3 ) for ( let q = 0; q < 3; q ++ ) { const a = x[ k + q ], b = x[ k + ( q + 1 ) % 3 ], key = Math.min( a, b ) * n + Math.max( a, b ); e.set( key, ( e.get( key ) || 0 ) + 1 ); } let c = 0; for ( const v of e.values() ) if ( v !== 2 ) c ++; return c; };

function wrong( p ) { // what is broken about a finished person

	const bad = [];
	p.object.traverse( ( m ) => {

		if ( ! m.isMesh || m.name.endsWith( '_line' ) ) return; const g = m.geometry, face = m.name.endsWith( '_face' );
		if ( g.attributes.position.array.some( ( v ) => ! Number.isFinite( v ) ) || g.attributes.normal.array.some( ( v ) => ! Number.isFinite( v ) ) ) { bad.push( m.name + ': broken number' ); return; }
		if ( ! face && holes( g ) ) bad.push( m.name + ': open' ); if ( ! face && volume( g ) <= 0 ) bad.push( m.name + ': inside out' );
		const w = g.attributes.skinWeight; if ( w ) for ( let i = 0; i < w.count; i ++ ) if ( ! ( Math.abs( w.getX( i ) + w.getY( i ) + w.getZ( i ) + w.getW( i ) - 1 ) < 1e-3 ) ) { bad.push( m.name + ': loose vertex' ); break; }

	} );
	for ( const [ n, b ] of Object.entries( p.bones ) ) if ( ! b.matrixWorld.elements.every( Number.isFinite ) ) bad.push( n + ': broken bone' );
	return bad;

}

function print( p ) { // everything you could see of a person, as text

	const out = [ p.object.position.toArray(), p.object.rotation.y, p.object.scale.x ].flat().map( ( v ) => v.toFixed( 5 ) );
	p.object.traverse( ( m ) => {

		if ( ! m.isMesh ) return; const M = m.material, g = m.geometry; out.push( m.name.replace( /^[^_]+_/, '' ), M.type, M.color.getHexString(), M.roughness ?? '', M.metalness ?? '', M.side === 1 ? M.customProgramCacheKey() : '', hash( g.attributes.position.array ), g.attributes.color ? hash( g.attributes.color.array ) : '' );
		if ( M.map ) { const c = M.map.image; out.push( hash( c.getContext( '2d', { willReadFrequently: true } ).getImageData( 0, 0, c.width, c.height ).data ) ); }

	} );
	for ( const [ ph, v ] of [ [ 0.05, 1.4 ], [ 0.3, 1.4 ], [ 0.7, 1.4 ], [ 0.05, 3.8 ], [ 0.3, 3.8 ], [ 0.7, 3.8 ] ] ) { p.poseAt( ph, v ); out.push( hash( Object.values( p.bones ).flatMap( ( b ) => [ ...b.quaternion.toArray(), ...b.position.toArray() ] ) ) ); }
	return out.join( ' ' );

}

/** Walk for real and see how far a foot that is on the ground creeps, in metres of a 1.7 m body. */
export function slide( vp, p, speed, seconds = 1.6 ) {

	const v = new vp.THREE.Vector3(), k = p.object.scale.x, on = {}; let worst = 0, low = 0; p.poseAt( 0, speed );
	for ( let i = 0; i < seconds * 120; i ++ ) {

		p.update( 1 / 120, { forward: true } ); p.object.updateMatrixWorld( true );
		for ( const s of [ 'L', 'R' ] ) { v.set( 0, - 0.085, 0.112 ).applyMatrix4( p.bones[ 'Foot' + s ].matrixWorld ); const y = v.y / k; low = Math.min( low, y ); if ( y < 0.004 ) { on[ s ] ??= v.z; worst = Math.max( worst, Math.abs( v.z - on[ s ] ) / k ); } else on[ s ] = null; if ( ! Number.isFinite( v.y ) ) worst = NaN; }

	}

	return { worst, low };

}

const COAT = { coat: { color: '#aa3344' } }, REAL = { finish: 'real', wear: [ { on: 'torso', from: 1, to: 1.4, color: '#445566' } ] };
// [ where, values that must each look different from leaving it out, what else the person has ]
const LOOKS = [
	[ 'height', [ 0.05, 1.2, 2.4, 50 ] ], [ 'at', [ [ 2, - 3 ], [ 1, 0.5, 2 ] ] ], [ 'rotY', [ - 90, 45, 720.5 ] ], [ 'skin', [ '#5a3a2a', 'tan', 0x884422, 'rgb(90, 60, 40)' ] ], [ 'headScale', [ 0.8, 1, 3 ] ], [ 'finish', [ 'real' ] ],
	[ 'line', [ false, '#ff0000', { color: '#00ff00' }, { width: 0.006 } ] ],
	[ 'face', [ false ] ], ...[ 'eyes', 'brow', 'lip', 'blush', 'line' ].map( ( k ) => [ 'face.' + k, [ '#00ff00', 'red', '#f0a', 0x2244ff ] ] ),
	[ 'face.age', [ 40, 60, 100 ] ], ...[ 'eyes', 'brow', 'lip', 'blush', 'line' ].map( ( k ) => [ 'face.' + k, [ false ] ] ), [ 'face.moustache', [ true, '#00ff00' ] ], [ 'face.beard', [ true, '#00ff00' ] ],
	[ 'face.eyeY', [ 1.53, 1.595 ] ], [ 'face.gap', [ 0.02, 0.046 ] ], [ 'face.size', [ 0.3, 2 ] ], [ 'face.tilt', [ - 30, 30 ] ], [ 'face.smile', [ - 2, 0, 2 ] ], [ 'face.draw', [ ( g ) => { g.fillStyle = '#ff0000'; g.fillRect( 0.02, 1.53, 0.01, 0.01 ); } ] ],
	[ 'hair', [ false, '#123456' ] ], [ 'hair.color', [ '#00ff00', 'gold' ] ], [ 'hair.tip', [ '#00ff00', 'white' ] ], [ 'hair.length', [ 0.1, 1.3, 1.5, 1.66 ] ], [ 'hair.bangs', [ 1.48, 1.66, false ] ], [ 'hair.bangCount', [ 0, 1, 2, 40 ] ],
	[ 'hair.volume', [ 0, 0.035 ] ], [ 'hair.locks', [ 0, 1, 2, 40 ] ], [ 'hair.side', [ 0.8, 1.66 ], { hair: { length: 0.6 } } ], [ 'hair.part', [ - 0.05, 0.05 ] ],
	[ 'wear', [ [ { on: 'torso' } ], [ { on: 'legs' } ], [ { on: 'arms' } ], [ { on: 'torso' }, { on: 'torso' } ] ] ],
	...[ 'torso', 'legs', 'arms' ].flatMap( ( on ) => { const b = { wear: [ on === 'torso' ? { on, from: 1, to: 1.3 } : { on, from: 0.2, to: 0.7 } ] }; return [ [ 'wear.0.name', [ 'zzz' ], b ], [ 'wear.0.from', on === 'torso' ? [ 0.835, 1.25 ] : [ 0, 0.65 ], b ], [ 'wear.0.to', on === 'torso' ? [ 1.02, 1.5 ] : [ 0.24, 1 ], b ], [ 'wear.0.out', [ 0, 0.05, 0.3 ], b ], [ 'wear.0.color', [ '#00ff00', 'navy' ], b ], [ 'wear.0.tip', [ '#00ff00' ], b ], ...( on === 'torso' ? [] : [ [ 'wear.0.side', [ 'L', 'R' ], b ] ] ) ]; } ),
	[ 'wear.0.roughness', [ 0, 1 ], REAL ], [ 'wear.0.metalness', [ 0.5, 1 ], REAL ],
	[ 'shoes', [ false, '#00ff00' ] ], [ 'shoes.color', [ '#00ff00' ] ], [ 'shoes.sole', [ '#00ff00' ] ], [ 'shoes.trim', [ '#00ff00' ] ], [ 'shoes.high', [ 0, false, 0.12, 0.5, 0.8 ] ], [ 'gloves', [ true, '#00ff00' ] ],
	[ 'apron', [ true, '#00ff00' ] ], [ 'apron.color', [ '#00ff00' ] ], [ 'apron.length', [ 0.1, 0.95 ] ], [ 'apron.top', [ 1.06, 1.42 ] ],
	[ 'coat', [ true, {} ] ], [ 'coat.color', [ '#00ff00' ], COAT ], [ 'coat.trim', [ '#00ff00' ], COAT ], [ 'coat.length', [ 0.1, 0.7, 1.05 ], COAT ], [ 'coat.open', [ 0, 10, 110, [ [ 0.4, 10 ], [ 1.4, 50 ] ] ], COAT ], [ 'coat.closed', [ true ], COAT ], [ 'coat.folds', [ 0, 0.05 ], COAT ], [ 'coat.collar', [ false ], COAT ],
	[ 'coat.rings', [ [ [ 0.7, 0.2, 0.15, - 0.15 ], [ 1.1, 0.17, 0.13, - 0.12 ], [ 1.42, 0.09, 0.06, - 0.08 ] ] ], COAT ], [ 'coat.sleeves', [ false ], COAT ], [ 'coat.sleeves.to', [ 0.2, 1 ], COAT ], [ 'coat.sleeves.out', [ 0, 0.08 ], COAT ], [ 'coat.sleeves.cuff', [ false ], COAT ],
];
const TABLE = { torso: 1, skull: 1, coat: 1, arm: 3, leg: 3 }; // the column that makes it wider
const GAIT = { cycle: [ 0.3, 2.5 ], duty: [ 0.2, 0.85 ], lift: [ 0, 0.5 ], strike: [ 0, 45 ], push: [ 0, 80 ], lean: [ - 20, 40 ], swing: [ 0, 90 ], bend: [ 0, 130 ], twist: [ 0, 30 ], bob: [ 0, 0.1 ] };
// [ code, a word the message must contain ]
const BAD = [
	[ 'height: -1', 'height' ], [ 'height: 0', 'height' ], [ 'height: "tall"', 'height' ], [ 'height: NaN', 'height' ], [ 'at: 5', 'at' ], [ 'at: [ 1 ]', 'at' ], [ 'at: [ 1, "a" ]', 'at' ], [ 'rotY: "left"', 'rotY' ], [ 'skin: "fleshy"', 'skin' ], [ 'skin: "#12"', 'skin' ], [ 'headScale: 0', 'headScale' ], [ 'finish: "anime"', 'finish' ], [ 'name: 5', 'name' ],
	[ 'line: { width: "thick" }', 'line.width' ], [ 'line: { color: "inky" }', 'line.color' ], [ 'face: 5', 'face' ], [ 'face: { eyes: "sparkly" }', 'face.eyes' ], [ 'face: { brow: "dunno" }', 'face.brow' ], [ 'face: { size: 0 }', 'face.size' ], [ 'face: { eyeY: 0.5 }', 'face.eyeY' ], [ 'face: { tilt: null, smile: "big" }', 'face.smile' ], [ 'face: { draw: "scar" }', 'face.draw' ],
	[ 'face: { age: 5 }', 'face.age' ], [ 'face: { beard: "bushy" }', 'face.beard' ], [ 'skin: "fleshy", hair: { part: 0.3 }, height: 0', 'hair.part' ], [ 'skin: "fleshy", hair: { part: 0.3 }, height: 0', 'skin' ],
	[ 'hair: { length: "long" }', 'hair.length' ], [ 'hair: { length: 30 }', 'hair.length' ], [ 'hair: { locks: 5000 }', 'hair.locks' ], [ 'hair: { bangs: true }', 'hair.bangs' ], [ 'hair: { color: 5e9 }', 'hair.color' ], [ 'hair: "blondish"', 'hair' ],
	[ 'wear: "shirt"', 'wear' ], [ 'wear: [ "shirt" ]', 'wear' ], [ 'wear: [ { on: "head" } ]', 'torso' ], [ 'wear: [ { on: "legs", from: 0.8, to: 0.2 } ]', 'from' ], [ 'wear: [ { on: "torso", from: 1.4, to: 1 } ]', 'from' ], [ 'wear: [ { on: "torso", from: 0, to: 0.5 } ]', '0.835' ], [ 'wear: [ { on: "legs", from: 0.9, to: 1.4 } ]', 'wear[0].to' ], [ 'wear: [ { on: "legs", side: "left" } ]', 'wear[0].side' ], [ 'wear: [ { on: "torso", color: "denim" } ]', 'wear[0].color' ], [ 'wear: [ { on: "torso", out: "1cm" } ]', 'wear[0].out' ],
	[ 'shoes: { high: 3 }', 'shoes.high' ], [ 'shoes: { sole: "gum" }', 'shoes.sole' ], [ 'gloves: "leather"', 'gloves' ], [ 'coat: { length: 9 }', 'coat.length' ], [ 'coat: { color: "camel" }', 'coat.color' ], [ 'coat: { open: "wide" }', 'coat.open' ], [ 'coat: { open: [ 1, 2 ] }', 'coat.open' ], [ 'coat: { rings: [ [ 1, 2 ] ] }', 'coat.rings' ], [ 'coat: { sleeves: { to: 4 } }', 'coat.sleeves.to' ],
	[ 'tables: { torso: [] }', 'tables.torso' ], [ 'tables: { arm: [ [ 1, 2 ] ] }', 'tables.arm' ], [ 'tables: { leg: 7 }', 'tables.leg' ], [ 'gait: { walk: { cycle: 0 } }', 'gait.walk.cycle' ], [ 'gait: { run: { duty: 1.5 } }', 'gait.run.duty' ], [ 'gait: { walk: { lift: "high" } }', 'gait.walk.lift' ],
];
const UNKNOWN = [ [ '{ hieght: 1.8 }', 'height' ], [ '{ hair: { colour: "#112233" } }', 'color' ], [ '{ coat: { hem: 0.4 } }', 'length' ], [ '{ wear: [ { on: "torso", colour: "#112233" } ] }', 'color' ], [ '{ gait: { jog: {} } }', 'walk' ], [ '{ tables: { legs: [] } }', 'leg' ] ];
const HELPERS = [ // [ call that must work, the same with a setting changed: must differ ]
	...[ 'out: 0.05', 'from: 0.2', 'to: 0.6', 'around: 3', 'around: 200', 'up: 2', 'up: 200', 'shape: ( p, a, y ) => [ p[ 0 ] * 1.3, p[ 1 ], p[ 2 ] ]' ].map( ( o ) => [ 'S.skin( R, {} )', `S.skin( R, { ${ o } } )` ] ),
	...[ 'open: 0', 'open: 120', 'open: [ [ 0, 5 ], [ 1, 60 ] ]', 'out: 0.05', 'from: 0.2', 'to: 0.6', 'around: 3', 'around: 200', 'folds: 0.03', 'thick: 0.03' ].map( ( o ) => [ 'S.drape( R, {} )', `S.drape( R, { ${ o } } )` ] ), [ 'S.drape( R, { folds: 0.02 } )', 'S.drape( R, { folds: 0.02, foldCount: 4 } )' ],
	...[ 'ref: [ 1, 0, 1 ]', 'ref: [ 0, 1, 0 ]', 'refAt: ( p ) => [ 1, p[ 1 ], 0 ]', 'around: 3', 'around: 100', 'out: 0.05', 'from: 0.3', 'to: 0.6', 'round: false', "round: 'start'", 'step: 0.05', 'step: 0.001' ].map( ( o ) => [ 'S.tube( P, {} )', `S.tube( P, { ${ o } } )` ] ),
];
const BADHELP = [ [ 'S.skin( R, { around: 2 } )', 'around' ], [ 'S.skin( R, { from: 0.8, to: 0.2 } )', 'from' ], [ 'S.skin( R, { out: "x" } )', 'out' ], [ 'S.skin( R, { shape: 5 } )', 'shape' ], [ 'S.skin( R, { shape: () => 1 } )', 'shape' ], [ 'S.drape( R, { from: 0.8, to: 0.2 } )', 'from' ], [ 'S.drape( R, { open: "x" } )', 'open' ], [ 'S.drape( R, { thick: NaN } )', 'thick' ], [ 'S.tube( P, { around: 1 } )', 'around' ], [ 'S.tube( P, { from: 0.8, to: 0.2 } )', 'from' ], [ 'S.tube( P, { step: 0 } )', 'step' ], [ 'S.tube( P, { ref: [ 0, 0 ] } )', 'ref' ], [ 'S.toon( "bluish" )', 'bluish' ], [ 'S.toon( "#fff", { finish: "x" } )', 'finish' ], [ 'S.ink( {} )', 'mesh' ], [ 'S.ink( new THREE.Mesh( S.skin( R ) ), "#000", "x" )', 'width' ], [ 'S.surface( 5 )', 'rings' ] ];

const put = ( o, path, v ) => { const keys = path.split( '.' ), c = structuredClone( o ); let at = c; keys.slice( 0, - 1 ).forEach( ( k ) => { at = at[ k ] = at[ k ] && typeof at[ k ] === 'object' ? at[ k ] : {}; } ); at[ keys.at( - 1 ) ] = v; return c; };

export async function testSculptParams( only = '' ) {

	const vp = window.__vp, THREE = vp.THREE, S = () => vp.gameApi.sculpt, bad = [], n = { looks: 0, tables: 0, gait: 0, refused: 0, helpers: 0 }; vp.clear(); await runCode( vp, '1' );
	const want = ( k ) => ! only || only.split( ',' ).includes( k ), make = ( o ) => S().person( { name: 'T', ...o } ), bases = new Map(), show = ( v ) => typeof v === 'function' ? 'function' : JSON.stringify( v )?.slice( 0, 60 );
	const tryIt = ( label, o, base ) => { let p; try { p = make( o ); } catch ( e ) { bad.push( `${ label }: ${ e.message.slice( 0, 160 ) }` ); return null; } const w = wrong( p ); if ( w.length ) { bad.push( `${ label }: ${ w.slice( 0, 3 ).join( ', ' ) }${ w.length > 3 ? ` and ${ w.length - 3 } more` : '' }` ); return p; } if ( base !== undefined && print( p ) === base ) bad.push( `${ label }: nothing changed` ); return p; };
	const baseOf = ( b = {} ) => { const k = JSON.stringify( b ); if ( ! bases.has( k ) ) bases.set( k, print( make( b ) ) ); return bases.get( k ); };

	if ( want( 'looks' ) ) for ( const [ path, values, more = {} ] of LOOKS ) { const seen = new Map(), base = baseOf( more ); for ( const v of values ) { n.looks ++; const p = tryIt( `${ path } = ${ show( v ) }`, put( more, path, v ), base ); if ( ! p ) continue; const t = print( p ); if ( seen.has( t ) && ! ( v === false && seen.get( t ) === 0 ) && path !== 'coat' ) bad.push( `${ path }: ${ show( v ) } looks the same as ${ show( seen.get( t ) ) }` ); seen.set( t, v ); } }
	if ( want( 'looks' ) ) { // height is the real height, whatever else is set; feet on the ground; the lamp

		for ( const o of [ { height: 1.2 }, { height: 2.4, headScale: 1.4 }, { height: 1.8, finish: 'real', hair: false }, { height: 1.7, headScale: 0.8, hair: false } ] ) { const p = make( { hair: false, ...o } ); p.poseAt( 0, 0 ); const b = new THREE.Box3(); for ( const m of Object.values( p.parts ) ) b.expandByObject( m, true ); if ( Math.abs( b.max.y - b.min.y - o.height ) > 0.02 * o.height || Math.abs( b.min.y ) > 0.01 ) bad.push( `height ${ JSON.stringify( o ) }: really ${ ( b.max.y - b.min.y ).toFixed( 3 ) }, sole at ${ b.min.y.toFixed( 3 ) }` ); }
		const lamps = () => { let c = 0; vp.scene.traverse( ( l ) => { if ( l.name === 'SculptKey' ) c ++; } ); return c; };
		vp.clear(); make( { light: false } ); const off = lamps(); make( {} ); const one = lamps(); make( {} ); if ( off !== 0 || one !== 1 || lamps() !== 1 ) bad.push( `light: ${ [ off, one, lamps() ] } lamps, not 0, 1, 1` );
		const lamp = () => vp.scene.getObjectByName( 'SculptKey' ).intensity; vp.clear(); make( REAL ); const low = lamp(); make( { name: 'U' } ); if ( ! ( low < 1.5 && lamp() === 2.6 ) ) bad.push( `the lamp for real materials ${ low }, for drawn ${ lamp() }` );
		vp.clear(); await runCode( vp, `game.sculpt.person( { name: 'T' } ); const l = new THREE.PointLight( '#fff', 5 ); l.position.set( 0, 2, 1 ); scene.add( l );` ); S().lamps(); if ( lamps() !== 0 ) bad.push( 'its own lamp stays on beside the lamps of the scene' ); vp.clear();
		{ // under a far too strong lamp the paint keeps its colour

			vp.clear(); make( { hair: false, face: false, skin: '#c07050', light: false } ); const l = new THREE.PointLight( '#ffd9a0', 400 ); l.position.set( 0.3, 1.7, 1.2 ); vp.scene.add( l ); const w = 120, u = vp.captureViews( [ { x: 0, y: 0, w, h: w, position: [ 0, 1.6, 0.5 ], target: [ 0, 1.6, 0 ] } ], { width: w, height: w } ), i = new Image(); i.src = u; await i.decode();
			const c = document.createElement( 'canvas' ); c.width = c.height = w; const g = c.getContext( '2d', { willReadFrequently: true } ); g.drawImage( i, 0, 0 ); const [ r, gr, b ] = g.getImageData( w / 2, w / 2 - 14, 1, 1 ).data; if ( ! ( r > 150 && r - b > 60 && b < 170 ) ) bad.push( `a strong lamp burns the skin out: ${ [ r, gr, b ] }` );
			l.intensity = 0; // as inside a cast shadow
			 i.src = vp.captureViews( [ { x: 0, y: 0, w, h: w, position: [ 0, 1.6, 0.5 ], target: [ 0, 1.6, 0 ] } ], { width: w, height: w } ); await i.decode(); g.drawImage( i, 0, 0 ); const [ r2, , b2 ] = g.getImageData( w / 2, w / 2 - 14, 1, 1 ).data; if ( ! ( r2 > 40 && r2 < 160 && r2 > b2 + 10 ) ) bad.push( `the shaded side is black: ${ [ r2, b2 ] }` ); vp.clear();

		}
		const a = make( { name: undefined } ), b = make( { name: undefined } ); if ( a.object.name === b.object.name ) bad.push( 'two people without a name get the same one' ); a.object.removeFromParent(); b.object.removeFromParent();
		const q = new THREE.Vector3( 1, 0.5, 2 ), p = make( { at: q } ); if ( p.object.position.distanceTo( q ) > 1e-6 ) bad.push( 'at does not take a Vector3' );

	}
	if ( want( 'tables' ) ) for ( const [ k, col ] of Object.entries( TABLE ) ) for ( const f of [ 0.6, 1.5 ] ) { n.tables ++; const T = structuredClone( S().tables ); for ( const r of T[ k ] ) r[ col ] *= f; const more = k === 'coat' ? COAT : {}; tryIt( `tables.${ k } x${ f }`, { ...more, tables: { [ k ]: T[ k ] } }, baseOf( more ) ); }
	if ( want( 'gait' ) ) {

		for ( const [ k, speed ] of [ [ 'walk', 1.4 ], [ 'run', 3.8 ] ] ) for ( const [ g, vals ] of Object.entries( GAIT ) ) for ( const v of vals ) { n.gait ++; const label = `gait.${ k }.${ g } = ${ v }`, p = tryIt( label, { hair: false, gait: { [ k ]: { [ g ]: v } } }, k === 'walk' && g === 'bob' && v === 0 ? undefined : baseOf( { hair: false } ) ); if ( ! p ) continue; const s = slide( vp, p, speed ); if ( ! ( s.worst < 0.02 ) || s.low < - 0.02 ) bad.push( `${ label }: the foot slides ${ s.worst.toFixed( 3 ) } m, lowest ${ s.low.toFixed( 3 ) }` ); }
		for ( const height of [ 1.0, 1.74, 2.5 ] ) { const p = make( { hair: false, height } ); for ( const speed of [ 0, 0.3, 1, 1.4, 2.5, 3.8, 6, 9, 20 ] ) { n.gait ++; p.object.position.set( 0, 0, 0 ); const s = slide( vp, p, speed ), far = p.object.position.z; if ( ! ( s.worst < 0.02 ) || s.low < - 0.02 ) bad.push( `height ${ height } at ${ speed } m/s: the foot slides ${ s.worst.toFixed( 3 ) } m, lowest ${ s.low.toFixed( 3 ) }` ); if ( Math.abs( far - speed * 1.6 ) > 0.02 + speed * 0.02 ) bad.push( `height ${ height } at ${ speed } m/s went ${ far.toFixed( 2 ) } m in 1.6 s` ); if ( wrong( p ).length ) bad.push( `at ${ speed } m/s: ${ wrong( p )[ 0 ] }` ); } }
		{ // a walk between places: it gets there, turns, comes back, faces where it goes, and stops when told

			const p = make( { hair: false } ).walk( [ [ 0, 3 ], [ 0, - 1 ] ] ), z = []; for ( let i = 0; i < 60 * 14; i ++ ) { p.update( 1 / 60 ); z.push( p.object.position.z ); } if ( ! ( Math.max( ...z ) > 2.8 && Math.max( ...z ) < 3.3 && Math.min( ...z.slice( 300 ) ) < - 0.8 && Math.min( ...z ) > - 1.3 ) || Math.abs( p.object.position.x ) > 0.5 ) bad.push( `walk: from ${ Math.min( ...z ).toFixed( 2 ) } to ${ Math.max( ...z ).toFixed( 2 ) }, x ${ p.object.position.x.toFixed( 2 ) }` );
			const q = make( { hair: false } ).walk( [ 2, 1 ], { loop: false, speed: 3 } ); for ( let i = 0; i < 60 * 5; i ++ ) q.update( 1 / 60 ); if ( Math.hypot( q.object.position.x - 2, q.object.position.z - 1 ) > 0.35 || q.speed !== 0 ) bad.push( `walk once: ends at ${ q.object.position.toArray().map( ( v ) => v.toFixed( 2 ) ) } at speed ${ q.speed }` );
			q.walk( [ [ 9, 9 ] ] ).stop(); if ( q.speed !== 0 || S().get( 'T' ) !== q ) bad.push( 'stop or get' );

		}
		const p = make( { hair: false } ); for ( const v of [ - 3, NaN, 'fast', undefined ] ) { p.speed = v; if ( p.speed !== 0 ) bad.push( `speed = ${ v } is kept as ${ p.speed }` ); } for ( const dt of [ 0, NaN, undefined, 5, - 1 ] ) p.update( dt ); p.poseAt( NaN, 1 ); p.poseAt( 0.2, 'x' ); p.poseAt( - 3.3, 1 ); p.speed = 1; p.update( 0.016 ); if ( wrong( p ).length ) bad.push( 'a strange dt or phase breaks the body: ' + wrong( p )[ 0 ] );

	}
	if ( want( 'refused' ) ) {

		const says = async ( code, word ) => { n.refused ++; let m = null; try { await runCode( vp, code ); } catch ( e ) { m = e.message; } if ( m === null ) bad.push( `${ code }: accepted` ); else if ( ! m.includes( 'game.sculpt' ) || ! m.includes( word ) ) bad.push( `${ code }: unclear message "${ m.slice( 0, 110 ) }"` ); };
		for ( const [ o, word ] of BAD ) { await says( `game.sculpt.person( { name: 'T', ${ o } } )`, word ); if ( vp.scene.getObjectByName( 'T' ) && ! vp.scene.getObjectByName( 'T' ).userData.sculpt ) bad.push( o + ': left something behind' ); }
		const pre = `const S = game.sculpt, R = [ [ 0, 0.2, 0.2, -0.2 ], [ 0.5, 0.3, 0.3, -0.3 ], [ 1, 0.1, 0.1, -0.1 ] ], P = [ [ 0, 0, 0, 0.1 ], [ 0, 0.5, 0.1, 0.08 ], [ 0.1, 1, 0, 0.03 ] ]; `;
		for ( const [ c, word ] of BADHELP ) await says( pre + c, word );
		await says( `game.sculpt.person( { name: 'T' } ).attach( 'Hed', new THREE.Group() )`, 'Head' ); await says( `game.sculpt.person( { name: 'T' } ).attach( 'Head', 5 )`, 'attach' ); await says( `game.sculpt.person( { name: 'T' } ).attach( 'Head', new THREE.Group(), [ 1 ] )`, 'attach' ); await says( `game.sculpt.person( 5 )`, 'person' ); await says( `game.sculpt.person( { name: 'T' } ).walk( 'home' )`, 'walk' ); await says( `game.sculpt.get( 'Nobody' )`, 'T' );
		const keep = make( {} ).object; try { make( { height: - 1 } ); } catch { /* expected */ } if ( ! keep.parent ) bad.push( 'a refused person removes the old one of the same name' );
		const real = console.warn, got = []; console.warn = ( ...a ) => got.push( a.join( ' ' ) ); try { for ( const [ o, word ] of UNKNOWN ) { n.refused ++; got.length = 0; await runCode( vp, `game.sculpt.person( { name: 'T', ...${ o } } )` ); if ( ! got.some( ( g ) => g.includes( 'game.sculpt' ) && g.includes( word ) ) ) bad.push( `${ o }: a wrong name is not mentioned` ); } got.length = 0; make( { hair: { length: 1.2 }, coat: true } ); if ( got.length ) bad.push( 'a warning for a good person: ' + got[ 0 ] ); } finally { console.warn = real; }

	}
	if ( want( 'helpers' ) ) {

		const run = ( c ) => new Function( 'S', 'R', 'P', 'THREE', 'return ' + c )( S(), [ [ 0, 0.2, 0.2, - 0.2 ], [ 0.5, 0.3, 0.3, - 0.3 ], [ 1, 0.1, 0.1, - 0.1 ] ], [ [ 0, 0, 0, 0.1, 0.06 ], [ 0, 0.5, 0.1, 0.08 ], [ 0.1, 1, 0, 0.03 ] ], THREE ), key = ( g ) => hash( g.attributes.position.array ) + '/' + g.attributes.position.count;
		for ( const [ a, b ] of HELPERS ) { n.helpers ++; try { const x = run( a ), y = run( b ); if ( key( x ) === key( y ) ) bad.push( b + ': nothing changed' ); if ( y.attributes.position.array.some( ( v ) => ! Number.isFinite( v ) ) ) bad.push( b + ': broken number' ); else { if ( holes( y ) ) bad.push( `${ b }: ${ holes( y ) } open edges` ); if ( volume( y ) <= 0 ) bad.push( b + ': inside out' ); } } catch ( e ) { bad.push( `${ b }: ${ e.message.slice( 0, 120 ) }` ); } }
		const real = S().toon( '#ff0000', { finish: 'real', roughness: 0.2, metalness: 0.9 } ), v = S().toon( '#ff0000', { vertexColors: true } ); if ( real.roughness !== 0.2 || real.metalness !== 0.9 || ! v.vertexColors || v.color.getHexString() !== 'ffffff' ) bad.push( 'toon ignores a setting' );
		const m = new THREE.Mesh( run( 'S.skin( R )' ) ), l = S().ink( m, '#00ff00', 0.01 ); if ( l.material.color.getHexString() !== '00ff00' || ! l.material.customProgramCacheKey().includes( '0.01' ) || l.parent !== m ) bad.push( 'ink ignores a setting' );
		const p = make( {} ), o = new THREE.Mesh( new THREE.BoxGeometry( 0.1, 0.1, 0.1 ) ); for ( const b of Object.keys( p.bones ) ) { p.attach( b, o, [ 0.2, 1, 0.3 ] ); p.object.updateMatrixWorld( true ); } p.attach( 'Head', o, new THREE.Vector3( 0, 1.7, 0 ) ); if ( o.parent !== p.bones.Head || Math.abs( o.position.y - 0.21 ) > 1e-6 ) bad.push( 'attach puts it in the wrong place' );

	}

	vp.clear(); if ( bad.length ) throw new Error( `${ bad.length } of ${ Object.values( n ).reduce( ( a, b ) => a + b ) } settings are wrong:\n${ bad.join( '\n' ) }` );
	return { ok: true, tried: n };

}
