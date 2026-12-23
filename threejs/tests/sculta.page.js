// Page test for the optional Sculta tool (make_prop). Run with SCULTA_PATH=off (tests/run-all.mjs sets it), so no
// Sculta is needed: the server's answers are stood in for, and the model file is made in the page.
//   node harness/run.mjs --eval "(await import('/tests/sculta.page.js')).testSculta()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export async function testSculta() {

	const { syncSculta, grammarApplied, toolSchemas } = await import( '/js/tools.js' );
	const { buildSystem } = await import( '/js/agent.js' );
	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, agent, vp } = window.panel;

	// 1. Sculta absent: no tool, no guide, nothing about it in what the model is told; Settings says so.
	const st = await window.panel.refreshSculta();
	need( st.available === false, 'the server reports Sculta although it is switched off' );
	need( ! tools.some( ( t ) => t.name === 'make_prop' ), 'make_prop is offered without Sculta' );
	const skills = ( await ( await fetch( '/api/skills' ) ).json() ).skills;
	need( ! skills.some( ( s ) => s.name === 'sculta-props' ), 'the guide is listed without Sculta' );
	need( ( await fetch( '/api/skills/sculta-props' ) ).status === 404, 'the guide can be read without Sculta' );
	need( ! /sculta|make_prop/i.test( buildSystem( skills ) + JSON.stringify( toolSchemas( tools ) ) ), 'the model is told about Sculta without it' );
	need( !! document.getElementById( 'scultaPath' ) && /Not found/.test( document.getElementById( 'scultaNote' ).textContent ), 'Settings has no Sculta row saying it was not found' );
	const refused = await ( await fetch( '/api/sculta/make', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { program: 'a = box(1,1,1)' } ) } ) ).json();
	need( refused.ok === false, 'the server ran a program without Sculta' );

	// 2. Sculta present (stand-in answers): the tool appears, the model arrives upright, in metres, standing on its base.
	const mesh = new THREE.Mesh( new THREE.BoxGeometry( 1, 3, 2 ), new THREE.MeshStandardMaterial( { color: 0x884422 } ) );
	mesh.position.set( 5, 4, - 7 ); // built away from the origin, floating
	const holder = new THREE.Scene(); holder.add( mesh );
	const glb = await new GLTFExporter().parseAsync( holder, { binary: true } );
	let s = ''; for ( const b of new Uint8Array( glb ) ) s += String.fromCharCode( b );
	const realFetch = window.fetch;
	let answer = { ok: true, glb: btoa( s ), parts: [ { name: 'hull', tris: 12 } ], warnings: [], notes: 'NOTE: --scene includes 1 consumed helper part(s) [cutter]; prefix helpers with \'_\'' };
	let llm = 'hello', sent = null;
	window.fetch = async ( url, o ) => {

		if ( String( url ).startsWith( '/api/sculta/make' ) ) { sent = JSON.parse( o.body ); return new Response( JSON.stringify( answer ) ); }
		if ( String( url ).startsWith( '/llm/chat/completions' ) ) return new Response( JSON.stringify( { choices: [ { message: { content: llm } } ] } ) );
		return realFetch( url, o );

	};
	try {

		syncSculta( true, { tools, agent, vp, settings: () => ( {} ) } );
		const tool = tools.find( ( t ) => t.name === 'make_prop' );
		need( !! tool && agent.byName.make_prop === tool, 'make_prop does not appear when Sculta is found' );
		need( ! tool?.parameters.properties.brief, 'brief is offered though the server ignores grammars' );
		const out = JSON.parse( ( await tool.run( { name: 'Boat_1', program: 'hull = box(1, 2, 3)' } ) ).text );
		const g = vp.scene.getObjectByName( 'Boat_1' );
		need( sent?.program === 'hull = box(1, 2, 3)', 'the program was not sent as written' );
		need( !! g && g.parent === vp.scene && g.position.lengthSq() === 0, 'the prop is not one named group at the scene origin' );
		need( out.size_m.height_y === 3 && out.size_m.width_x === 1 && out.size_m.depth_z === 2, 'size is wrong: ' + JSON.stringify( out.size_m ) );
		need( out.world_box.min[ 1 ] === 0 && out.world_box.min[ 0 ] === - 0.5 && out.world_box.max[ 2 ] === 1, 'not standing on its base, centred: ' + JSON.stringify( out.world_box ) );
		need( /helper part/.test( out.sculta_notes || '' ), 'Sculta\'s note about helper parts is not passed on' );
		// the placement helpers move it by its foot
		g.position.set( 2, 0, 3 ); g.updateMatrixWorld( true );
		const b = new THREE.Box3().setFromObject( g );
		need( Math.abs( b.min.y ) < 1e-6 && Math.abs( ( b.min.x + b.max.x ) / 2 - 2 ) < 1e-6, 'moving the group does not move the prop by its base' );
		let again = ''; try { await tool.run( { name: 'Boat_1', program: 'x = box(1,1,1)' } ); } catch ( e ) { again = e.message; }
		need( /already exists/.test( again ), 'a second prop with the same name is not refused' );

		// 3. An error comes back in Sculta's words, then the hint, then its notes.
		answer = { ok: false, error: 'line 3: mat(): expected mesh', hint: 'HINT-TEXT', notes: 'NOTE-TEXT' };
		let err = ''; try { await tool.run( { name: 'Lamp_1', program: 'x = mat("a")' } ); } catch ( e ) { err = e.message; }
		need( err === 'Sculta: line 3: mat(): expected mesh\nHINT-TEXT\nNOTE-TEXT', 'error text changed on the way back: ' + err );
		need( ! vp.scene.getObjectByName( 'Lamp_1' ), 'a failed prop was added' );

		// 4. Grammar: used only when the server really applies one.
		need( await grammarApplied( 'http://127.0.0.1:1/v1', 'm' ) === false, 'a server that ignores the grammar is taken as applying it' );
		llm = 'QZX7';
		need( await grammarApplied( 'http://127.0.0.1:1/v1', 'm' ) === true, 'a server that applies the grammar is not detected' );
		syncSculta( true, { tools, agent, vp, settings: () => ( {} ), grammar: true } );
		need( !! tools.find( ( t ) => t.name === 'make_prop' ).parameters.properties.brief && tools.filter( ( t ) => t.name === 'make_prop' ).length === 1, 'brief is not offered when grammars work' );

		// 5. A loose piece of the finished model is reported with the answer, so the model can fix its program at once.
		const pot = new THREE.Mesh( new THREE.BoxGeometry( 0.1, 0.1, 0.1 ) ), knob = new THREE.Mesh( new THREE.BoxGeometry( 0.02, 0.02, 0.02 ) ); pot.name = 'pot'; knob.name = 'knob'; knob.position.y = 0.065;
		const two = new THREE.Scene(); two.add( pot, knob );
		let s2 = ''; for ( const c of new Uint8Array( await new GLTFExporter().parseAsync( two, { binary: true } ) ) ) s2 += String.fromCharCode( c );
		answer = { ok: true, glb: btoa( s2 ), parts: [], warnings: [] };
		const potOut = JSON.parse( ( await tools.find( ( t ) => t.name === 'make_prop' ).run( { name: 'Pot_1', program: 'p' } ) ).text );
		need( /knob.*not attached: 5 mm/.test( potOut.not_attached?.[ 0 ] || '' ) && /not_attached/.test( potOut.next ), 'a loose knob is not reported: ' + JSON.stringify( potOut ) );

		// 6. The switch in Settings: off takes the tool and its guide away although Sculta is there; on brings them back.
		const stub = window.fetch;
		window.fetch = async ( url, o ) => String( url ) === '/api/sculta' ? new Response( JSON.stringify( { available: true, version: '9.9', saved: '' } ) ) : String( url ) === '/api/skills' ? new Response( JSON.stringify( { skills: [ { name: 'kit', description: 'k' }, { name: 'sculta-props', description: 's' } ] } ) ) : stub( url, o );
		const box = document.getElementById( 'scultaOn' ), has = () => [ tools.some( ( t ) => t.name === 'make_prop' ), window.panel.skills().some( ( k ) => k.name === 'sculta-props' ) ].join();
		await window.panel.refreshSculta(); need( box.checked && ! box.disabled && has() === 'true,true', 'on by default: ' + has() );
		box.checked = false; box.onchange(); await new Promise( ( r ) => setTimeout( r, 200 ) );
		need( has() === 'false,false' && /Switched off/.test( document.getElementById( 'scultaNote' ).textContent ), 'switching off leaves the tool or guide: ' + has() );
		need( JSON.parse( localStorage.getItem( 'threejs-panel-settings' ) || '{}' ).sculta === false || new URLSearchParams( location.search ).has( 'job' ), 'the choice is not saved' );
		box.checked = true; box.onchange(); await new Promise( ( r ) => setTimeout( r, 200 ) ); need( has() === 'true,true', 'switching on again does not bring it back: ' + has() );

	} finally { window.fetch = realFetch; syncSculta( false, { tools, agent, vp } ); }

	need( ! tools.some( ( t ) => t.name === 'make_prop' ), 'make_prop stays after Sculta is gone' );
	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true };

}
