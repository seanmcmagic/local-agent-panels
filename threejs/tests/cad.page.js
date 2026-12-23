// Page test for 3D print mode (make_part). Run with SCULTA_PATH=off (tests/run-all.mjs sets it): Sculta's answers are
// stood in for; tests/cad.test.mjs builds the recipes for real.
//   node harness/run.mjs --eval "(await import('/tests/cad.page.js')).testPrintMode()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const glbOf = async ( ...boxes ) => { // [ x, y, z, w, h, d ] in mm, Y up, as Sculta's file has it (metres)

	const s = new THREE.Scene();
	for ( const [ x, y, z, w, h, d ] of boxes ) { const m = new THREE.Mesh( new THREE.BoxGeometry( w / 1000, h / 1000, d / 1000 ), new THREE.MeshStandardMaterial() ); m.position.set( x / 1000, y / 1000, z / 1000 ); s.add( m ); }
	let t = ''; for ( const b of new Uint8Array( await new GLTFExporter().parseAsync( s, { binary: true } ) ) ) t += String.fromCharCode( b );
	return btoa( t );

};

export async function testPrintMode() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, agent, vp, settings } = window.panel, tool = () => tools.find( ( t ) => t.name === 'make_part' );
	const realFetch = window.fetch, bed = settings.bed;
	let sculta = false, answer = null, sent = null, stl = null;
	window.fetch = async ( url, o ) => {

		const u = String( url );
		if ( u === '/api/sculta' && sculta ) return new Response( JSON.stringify( { available: true, version: '0', saved: '' } ) );
		if ( u === '/api/skills' && sculta ) return new Response( JSON.stringify( { skills: [ { name: 'print-parts', description: 'x', source: 'panel' } ] } ) );
		if ( u.startsWith( '/api/sculta/make' ) ) { sent = JSON.parse( o.body ); return new Response( JSON.stringify( answer ) ); }
		if ( u.startsWith( '/api/export-stl' ) ) { stl = o.body; return new Response( JSON.stringify( { ok: true, file: 'exports/x.stl', url: '/exports/x.stl' } ) ); }
		return realFetch( url, o );

	};
	const fails = async ( a ) => { try { await tool().run( a ); return ''; } catch ( e ) { return e.message; } };
	const run = async ( a ) => JSON.parse( ( await tool().run( a ) ).text );
	try {

		// 1. Without Sculta: no button, no tool even in the mode, no guide
		await window.panel.refreshSculta();
		window.panel.setMode( 'print' );
		need( getComputedStyle( document.getElementById( 'printTab' ) ).display === 'none' && ! tool(), '3D print is offered without Sculta' );
		need( ( await realFetch( '/api/skills/print-parts' ) ).status === 404, 'the guide can be read without Sculta' );
		window.panel.setMode( null );

		// 2. With it: the button, and the tool only in this mode
		sculta = true;
		await window.panel.refreshSculta();
		const tab = document.getElementById( 'printTab' );
		need( ! tab.hidden && ! tool(), 'the button is missing, or the tool shows outside the mode' );
		tab.click();
		need( !! tool() && agent.byName.make_part === tool() && tab.classList.contains( 'on' ), 'the button does not switch the mode on' );
		need( vp.game.mode === null, 'print mode counts as a game camera' );
		need( /millimetres/.test( agent.system() ) && ! /Game mode/.test( agent.system() ), 'the mode is not in the system prompt' );

		// 3. A part arrives at its real size, upright, on the ground, and is measured in mm
		settings.bed = '100 x 100 x 100';
		answer = { ok: true, glb: await glbOf( [ 5, 40, - 9, 60, 10, 30 ] ), parts: [ { name: 'tray' } ], warnings: [], notes: '' };
		let r = await run( { name: 'Tray', recipe: 'tray', sizes: { width: 60 } } ), g = vp.scene.getObjectByName( 'Tray' );
		vp.finishPops?.();
		need( sent.unit === 'mm' && /box\(60, 90, 30/.test( sent.program ), 'the recipe was not sent in mm: ' + sent.program );
		need( r.size_mm.x === 60 && r.size_mm.y === 30 && r.size_mm.z_up === 10 && r.plastic_cm3 === 18, 'wrong size: ' + JSON.stringify( r ) );
		need( r.checks.length === 5 && r.checks.every( ( c ) => c.ok ), 'a plain block fails a check: ' + JSON.stringify( r.checks ) );
		const b = new THREE.Box3().setFromObject( g );
		need( Math.abs( b.min.y ) < 1e-6 && Math.abs( b.max.x - b.min.x - 0.6 ) < 1e-6, 'not standing on the ground at ten times its size: ' + JSON.stringify( b ) );

		need( r.openings_from_above === 'none', 'a solid block has openings: ' + JSON.stringify( r.openings_from_above ) );

		// 4. The same name replaces it, too big for the printer is reported, loose pieces are reported
		answer = { ...answer, glb: await glbOf( [ 0, 5, 0, 130, 10, 30 ], [ 0, 40, 0, 20, 5, 20 ] ) };
		r = await run( { name: 'Tray', program: 'tray = box(130, 30, 10)' } );
		need( vp.scene.children.filter( ( o ) => o.name === 'Tray' ).length === 1, 'the old part is still there' );
		need( r.checks.some( ( c ) => c.check === 'fits the printer' && ! c.ok ) && /fits the printer/.test( r.next ), 'a part bigger than the printer passes' );
		need( /2 separate pieces/.test( r.loose_pieces || '' ), 'loose pieces are not reported' );

		// 5. Saving: an STL of the right length, also after the part was moved and turned in the scene
		const p = vp.scene.getObjectByName( 'Tray' ); p.position.set( 3, 1, 2 ); p.rotation.y = 0.7;
		r = await run( { name: 'Tray', save: true } );
		need( stl?.byteLength === 84 + 24 * 50 && r.stl === '/exports/x.stl' && r.size_mm.x === 130, 'the STL is wrong: ' + stl?.byteLength + ' ' + JSON.stringify( r.size_mm ) );
		const ok = await ( await realFetch( '/api/export-stl?name=print%20test', { method: 'POST', body: stl } ) ).json();
		const back = ok.ok ? await ( await realFetch( ok.url ) ).arrayBuffer() : null;
		need( back?.byteLength === stl.byteLength, 'the server did not save the STL: ' + JSON.stringify( ok ) );
		need( ( await realFetch( '/api/export-stl?name=x', { method: 'POST', body: '<html>' } ) ).status === 400, 'the server saves something that is not an STL' );

		// 6. Wrong calls say what to do
		need( /has no size/.test( await fails( { name: 'A', recipe: 'box', sizes: { size: 3 } } ) ), 'an unknown size is accepted' );
		need( /not both/.test( await fails( { name: 'A', recipe: 'box', program: 'x' } ) ), 'recipe and program together are accepted' );
		need( /no such part/.test( await fails( { name: 'Nothing', save: true } ) ), 'saving a part that is not there' );
		const rock = new THREE.Object3D(); rock.name = 'Rock'; vp.scene.add( rock );
		need( /not a part/.test( await fails( { name: 'Rock', recipe: 'box' } ) ) && rock.parent === vp.scene, 'it replaced a scene object' );
		answer = { ok: false, error: 'line 2: no shape', hint: 'Start from a shape.' };
		need( /line 2.*\n.*Start from/.test( await fails( { name: 'A', program: 'x' } ) ), 'Sculta\'s message is lost' );

		// 7. Asking for a print switches the mode; a game does not
		const { isPrintRequest } = await import( '/js/modes.js' );
		need( [ 'a hook I can 3D print', 'make an STL of a box', '3d-printed cable clip' ].every( isPrintRequest ) && ! [ 'a racing game', 'a printing press in a museum', 'an island at sunset' ].some( isPrintRequest ), 'print requests are recognised wrongly' );
		tab.click();
		need( ! tool() && ! tab.classList.contains( 'on' ), 'the button does not switch it off' );

	} finally { window.fetch = realFetch; settings.bed = bed; window.panel.setMode( null ); await window.panel.refreshSculta(); vp.clear(); }
	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true };

}
