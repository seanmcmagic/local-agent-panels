// Layout first: the layout tool checks a zone map, the Plan card shows it, scripts build from it.
//   node harness/run.mjs --eval "(await import('/tests/layout.page.js')).testLayout()"
import { runCode, sceneChecks } from '/js/tools.js';
import { checkLayout } from '/js/layout.js';
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );
const Z = ( name, kind, x, z, w, d, y = 0 ) => ( { name, kind, x, z, w, d, y } );
export const HARBOUR = [ Z( 'Sea', 'water', 0, 0, 200, 200, 0 ), Z( 'Terrace_1', 'grass', 0, -12, 44, 14, 1.5 ), Z( 'Terrace_2', 'grass', 0, -26, 44, 14, 3.5 ), Z( 'Terrace_3', 'grass', 0, -40, 44, 14, 5.5 ),
	Z( 'Road_1', 'road', 0, -8, 40, 4 ), Z( 'House_1', 'building', -14, -14, 6, 5 ), Z( 'House_2', 'building', 0, -15, 6, 5 ), Z( 'House_3', 'building', 14, -14, 6, 5 ), Z( 'House_4', 'building', -10, -27, 6, 5 ),
	Z( 'House_5', 'building', 8, -27, 6, 5 ), Z( 'House_6', 'building', 0, -40, 6, 5 ), Z( 'Dock_1', 'dock', 0, 1, 2.5, 12 ), Z( 'Boat_1', 'boat', 3, 2, 1.6, 4.5 ), Z( 'Boat_2', 'boat', -3, 3, 1.6, 4.5 ), Z( 'Trees_back', 'trees', 0, -44, 40, 5 ) ];

export async function testLayout() {

	const vp = window.panel.vp, agent = window.panel.agent, tools = Object.fromEntries( window.panel.tools.map( ( t ) => [ t.name, t ] ) ), bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	$( 'newChat' ).click(); await sleep( 50 );
	// 1. a layout that cannot work: each problem is named
	const wrong = JSON.parse( tools.layout.run( { zones: [ ...HARBOUR.slice( 0, 4 ), Z( 'House_sea', 'building', 60, 60, 6, 5 ), Z( 'House_a', 'building', 0, -12, 6, 5 ), Z( 'House_b', 'building', 2, -12, 6, 5 ), Z( 'House_edge', 'house', 21, -26, 6, 5 ),
		Z( 'Boat_land', 'boat', 0, -26, 1.6, 4.5 ), Z( 'Dock_far', 'dock', 80, 80, 2.5, 12 ), Z( 'Dock_dry', 'dock', -15, -26, 2.5, 8 ), Z( 'Trees_sea', 'forest', -70, 70, 10, 10 ), Z( 'Road_x', 'road', 0, -12, 40, 4 ), { name: 'Nothing', kind: 'grass' } ] } ).text );
	const P = wrong.problems || [], said = ( ...w ) => P.some( ( l ) => w.every( ( x ) => l.includes( x ) ) );
	need( wrong.ok === false && said( 'House_sea', 'water' ) && said( 'House_a', 'overlaps', 'House_b' ) && said( 'House_edge', 'edge' ) && said( 'Boat_land', 'not on a water zone' ) && said( 'Dock_far', 'does not touch the land' )
		&& said( 'Dock_dry', 'does not reach over the water' ) && said( 'Trees_sea', 'water' ) && said( 'House_a', 'overlaps', 'Road_x' ) && said( 'Nothing', 'size' ), 'problems: ' + JSON.stringify( P ) );
	// 2. a good one: no problems, a map, zones for scripts
	const good = JSON.parse( tools.layout.run( { zones: HARBOUR } ).text );
	need( good.ok === true && good.zones === HARBOUR.length && ! good.problems, 'good layout refused: ' + JSON.stringify( good ) );
	need( /^data:image\/png/.test( vp.layout?.map || '' ), 'no map picture' );
	need( checkLayout( HARBOUR ).zones.find( ( z ) => z.name === 'House_4' ).y === 3.5, 'a building did not take the height of its terrace' );
	// 3. the Plan card shows the map
	tools.progress.run( { text: '# Goal: harbour village\n- [ ] land and water\n- [ ] houses' } ); await sleep( 600 );
	const im = $( 'plan' ).querySelector( 'img.plan-map' );
	need( !! im && im.naturalWidth > 100 && im.getBoundingClientRect().height > 40, 'map not in the Plan card' );
	// 4. built from the layout with the kit: everything where the layout says, nothing for the checks
	await runCode( vp, `const k = game.kit; const sea = new THREE.Mesh( new THREE.BoxGeometry( 200, 1, 200 ), new THREE.MeshStandardMaterial( { color: '#2a6f97' } ) ); sea.name = 'Sea'; sea.position.y = -0.5; scene.add( sea ); game.tagSurface( sea, 'water' );
		for ( const z of game.zones() ) {
			if ( z.kind === 'grass' ) k.terrace( { name: z.name, w: z.w, d: z.d, h: z.y, x: z.x, z: z.z } );
			if ( z.kind === 'road' ) k.road( { name: z.name, from: [ z.area[ 0 ], z.z ], to: [ z.area[ 2 ], z.z ], width: z.d } );
			if ( z.kind === 'building' ) k.house( { name: z.name, at: z.center } );
			if ( z.kind === 'dock' ) k.dock( { name: z.name, at: [ z.x, z.area[ 1 ] ], length: z.d } );
			if ( z.kind === 'boat' ) k.boat( { name: z.name, at: z.center } );
			if ( z.kind === 'trees' ) game.scatter( ( i ) => k.tree( { h: 5 + i % 3 } ), { count: 8, area: z.area, only: 'grass', spacing: 2.5, seed: 2 } );
		}
		print( JSON.stringify( game.zone( 'Terrace_2' ) ) );` , ( l ) => { need( JSON.stringify( JSON.parse( l ).area ) === '[-22,-33,22,-19]', 'game.zone area ' + l ); } );
	const c = sceneChecks( vp, { remember: false } );
	need( ! c.all.length, 'findings in the layout-built village: ' + c.all.map( ( f ) => f.line ).join( ' | ' ) );
	const h4 = new vp.THREE.Box3().setFromObject( vp.scene.getObjectByName( 'House_4' ) );
	need( Math.abs( h4.min.y - 3.5 ) < 0.01, 'House_4 not on Terrace_2: ' + h4.min.y );
	// 5. kept through a compaction, cleared by a new chat; plan-first does not hold the layout tool back
	agent.coreText ??= await ( await fetch( '/shared/agent-core/prompts.json' ) ).json();
	need( JSON.stringify( agent.compacted( 'compacted' ) ).includes( 'Terrace_2 grass x 0 z -26' ), 'layout lost in compaction' );
	need( /layout tool/.test( window.panel.system() + agent.system() ), 'no layout rule in the system prompt' );
	const { planMissing } = await import( '/js/plan.js' );
	need( planMissing( '', [ 'layout' ] ) === false, 'layout was treated as a build call' );
	let err = ''; try { await runCode( vp, `game.zone( 'Nope' )` ); } catch ( e ) { err = e.message; }
	need( /no zone named "Nope"/.test( err ), 'unknown zone: ' + err );
	if ( bad.length ) throw new Error( bad.join( ' || ' ) );
	return { ok: true, problems_found: P.length, zones: good.zones, map_px: [ im.naturalWidth, im.naturalHeight ] };

}
