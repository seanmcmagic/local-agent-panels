// Page test for models sorted by look (js/looks.js): the tool comes and goes with the library, the first model search
// shows the looks, the choice holds for searches and is forgotten with "New chat", the picture is announced as a sheet,
// one add_asset call places many copies, and code that calls a tool by name is told so. No real assets: the server's
// answers are stood in for.   node harness/run.mjs --eval "(await import('/tests/looks.page.js')).testLooks()"
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const sheet = ( w, h, colour ) => { const c = document.createElement( 'canvas' ); c.width = w; c.height = h; const g = c.getContext( '2d' ); g.fillStyle = colour; g.fillRect( 0, 0, w, h ); return c.toDataURL( 'image/png' ); };
const sizeOf = async ( uri ) => { const im = new Image(); im.src = uri; await im.decode(); return [ im.naturalWidth, im.naturalHeight ]; };

export async function testLooks() {

	const { LOOKS_RULE, CAPTION } = await import( '/js/looks.js' );
	const { tools, vp, agent, refreshMetaHumans } = window.panel, bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const tool = ( n ) => tools.find( ( t ) => t.name === n ), wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
	const run = async ( n, a ) => { const r = await tool( n ).run( a ); return { ...JSON.parse( r.text ), image: r.image, caption: r.caption }; };
	const fails = async ( n, a ) => { try { await tool( n ).run( a ); return ''; } catch ( e ) { return e.message; } };
	const popIn = vp.effects.popIn; vp.effects.popIn = false;
	const realFetch = window.fetch, realApi = agent.api, server = agent.server, asked = [];

	const lampFile = await ( async () => { const s = new THREE.Scene(), m = new THREE.Mesh( new THREE.BoxGeometry( 1, 3, 0.5 ), new THREE.MeshStandardMaterial( { color: 0x88aa88 } ) ); m.position.y = 1.5; s.add( m ); return URL.createObjectURL( new Blob( [ await new GLTFExporter().parseAsync( s, { binary: true } ) ] ) ); } )();
	const LOOKS = { town: { look: 'low-poly', about: 'A town', people: '', groups: { cars: 2, lamps: 1 } }, home: { look: 'realistic', about: 'Homes', people: 'persons', groups: { chairs: 3 } }, persons: { look: 'realistic', about: 'People', people: '', groups: { people: 2 } } };
	const answer = ( url, b ) => {

		if ( url.endsWith( '/looks' ) ) {

			if ( ! b.show ) return { looks: Object.entries( LOOKS ).map( ( [ name, l ] ) => ( { name, look: l.look, about: l.about, people: l.people, models: 3 } ) ), pictures: [ sheet( 1600, 800, '#abc' ) ] };
			const [ n, g ] = b.show.split( '/' ), l = LOOKS[ n ]; if ( ! l ) return { error: `No look "${ n }". Looks: ${ Object.keys( LOOKS ).join( ', ' ) }` };
			return g ? { look: n, group: g, models: [ 'lamp_1 (1 x 3 x 0.5)' ], pictures: [ sheet( 800, 400, '#cba' ), 'blob:nothing' ] } : { name: n, look: l.look, people: l.people, groups: l.groups, pictures: [ sheet( 800, 400, '#cab' ) ] };

		}

		if ( url.endsWith( '/search' ) ) return b.looks && ! b.looks.length ? { kind: b.kind, results: [ { id: 'models:Mine.glb', name: 'Mine' } ], looks: [] } : b.query === 'nothing' ? { kind: b.kind, results: [], looks: b.looks, in_other_looks: { home: 2 } } : { kind: b.kind, results: [ { id: 'town/lamp_1', name: 'lamp_1', look: 'town' } ], ...( b.looks ? { looks: b.looks } : {} ) };
		if ( url.endsWith( '/resolve' ) ) return { ok: true, id: 'town/lamp_1', kind: 'model', name: 'lamp_1', look: 'town', url: lampFile, ext: 'glb', source: 'your folder', licence: 'CC0' };
		return null;

	};
	// the page's own check after loading or "New chat" may come late: it must not take the tool away in the middle of the test
	window.fetch = async ( url, o ) => { if ( String( url ) === '/api/assets' ) return new Response( JSON.stringify( { metahumans: 0, looks: 3, online: true } ), { headers: { 'Content-Type': 'application/json' } } ); const u = String( url ), b = o?.body && /\/api\/assets\/(looks|search|resolve)$/.test( u ) ? JSON.parse( o.body ) : null, r = b && answer( u, b ); if ( ! r ) return realFetch( url, o ); asked.push( { u: u.split( '/' ).pop(), ...b } ); return new Response( JSON.stringify( r ) ); };

	try {

		// 1. no library: no tool, no rule; with one: both, and a failed check does not take them away in the middle of a build
		vp.clear(); await refreshMetaHumans( { metahumans: 0, looks: 0 } );
		need( ! tool( 'asset_looks' ) && ! agent.system().includes( LOOKS_RULE ), 'the tool or the rule is there without a library' );
		await refreshMetaHumans( { metahumans: 0, looks: 3 } );
		need( tool( 'asset_looks' ) && agent.byName.asset_looks && agent.system().includes( LOOKS_RULE ), 'the tool or the rule is missing with a library' );
		need( LOOKS_RULE.length < 700, 'the rule is long: ' + LOOKS_RULE.length );
		vp.looks = [ 'town' ]; await refreshMetaHumans( {} ); need( tool( 'asset_looks' ) && vp.looks?.[ 0 ] === 'town', 'a failed check dropped the chosen look' );
		document.getElementById( 'newChat' ).click(); await wait( 60 ); need( ! vp.looks && ! vp.looksShown, 'New chat keeps the look' );

		// the finished models are named with the layout, and once when houses are about to be made of blocks; not once a look is chosen
		const plan = { zones: [ { name: 'Lawn', kind: 'grass', x: 0, z: 0, w: 30, d: 30 } ] }, blocks = { code: "game.kit.house( { name: 'Hut', at: [ 0, 0 ] } );" };
		need( ( await run( 'layout', plan ) ).models_first && ( await run( 'run_js', blocks ) ).models_first && ! ( await run( 'run_js', blocks ) ).models_first, 'the finished models are not named before houses are built from blocks' );
		vp.looks = [ 'town' ]; need( ! ( await run( 'layout', plan ) ).models_first, 'told again although a look is chosen' ); vp.looks = null; vp.clear(); vp.layout = null;

		// 2. the first model search shows the looks, once; other kinds and `anywhere` are not held up
		await run( 'search_assets', { kind: 'motion', query: 'walk' } ); need( ! vp.looksShown, 'a motion search was held up' );
		const any = await run( 'search_assets', { kind: 'model', query: 'lamp', anywhere: true } ); need( any.results?.length === 1 && ! asked.at( - 1 ).looks, 'anywhere is still held to a look' );
		await run( 'search_assets', { kind: 'model', query: 'lamp', from: 'sketchfab' } ); need( ! vp.looksShown && ! asked.at( - 1 ).looks && ( asked.at( - 1 ).from ?? asked.at( - 1 ).b?.from ) === 'sketchfab', 'a named site is held to a look: ' + JSON.stringify( asked.at( - 1 ) ) );
		const first = await run( 'search_assets', { kind: 'model', query: 'lamp' } );
		need( first.choose_a_look_first && first.looks.length === 3 && first.image?.startsWith( 'data:image/jpeg' ) && first.caption === CAPTION, 'the first search did not show the looks' );
		need( first.also_there?.[ 0 ]?.id === 'models:Mine.glb', 'the user\'s own unsorted model is not mentioned' );
		const second = await run( 'search_assets', { kind: 'model', query: 'lamp' } ); need( second.results?.length === 1 && /different looks/.test( second.tip_looks || '' ), 'the second search is held up too, or says nothing about looks' );

		// 3. choosing: names are checked, lists and folder ids are understood, searches carry the choice
		need( /No look "castle"/.test( await fails( 'asset_looks', { use: [ 'castle' ] } ) ) && ! vp.looks, 'an unknown look was taken' );
		need( /at most four/.test( await fails( 'asset_looks', { use: [ 'a', 'b', 'c', 'd', 'e' ] } ) ), 'five looks were taken' );
		const two = await run( 'asset_looks', { use: 'home, persons' } ); need( vp.looks.join() === 'home,persons' && ! two.note && two.image, 'two looks of one kind: ' + JSON.stringify( vp.looks ) ); need( /game\.look\( "real"/.test( two.light_and_weather || '' ), 'realistic models are chosen without a word about the realistic light' );
		// a sun or rain written by hand among realistic models is pointed at the realistic look; low-poly builds are left alone, and so is a build that has the look
		const SUN = "const l = new THREE.DirectionalLight( 0xffffff, 1 ); l.name = 'own_sun'; scene.add( l );", RAIN = "const rain = new THREE.InstancedMesh( new THREE.BoxGeometry( 0.01, 0.3, 0.01 ), new THREE.MeshBasicMaterial(), 5 ); rain.name = 'own_rain'; scene.add( rain );";
		vp.game.realNotes = 0; need( /light and fog out/.test( ( await run( 'run_js', { code: SUN } ) ).light_and_weather || '' ), 'an own sun is not pointed out' ); need( /this rain out/.test( ( await run( 'run_js', { code: RAIN } ) ).light_and_weather || '' ), 'own rain is not pointed out' );
		need( ! ( await run( 'run_js', { code: 'print( 1 );' } ) ).light_and_weather, 'the light is mentioned for any code' );
		await run( 'run_js', { script: 'look', code: "await game.look( 'real', { hour: 12, weather: 'clear', quality: 'low' } );" } ); need( ! ( await run( 'run_js', { code: SUN.replace( 'own_sun', 'torch' ) } ) ).light_and_weather && /already has rain/.test( ( await run( 'run_js', { code: RAIN } ) ).light_and_weather || '' ), 'with the look on: the wrong word about sun or rain' );
		await run( 'asset_looks', { use: [ 'town' ] } ); vp.clear(); vp.game.realNotes = 0; need( ! ( await run( 'run_js', { code: SUN + RAIN } ) ).light_and_weather, 'a low-poly build is told to use the realistic light' ); vp.clear(); await run( 'asset_looks', { use: 'home, persons' } );
		const mixed = await run( 'asset_looks', { use: [ 'town', 'home' ] } ); need( /low-poly \/ realistic/.test( mixed.note || '' ) && mixed.people?.home === 'persons', 'no word about mixing kinds' );
		const picture = await sizeOf( mixed.image ); need( picture[ 0 ] === 800 && picture[ 1 ] === 800, 'the two sheets are not under each other: ' + picture );
		await run( 'asset_looks', { use: [ 'town' ] } ); await run( 'search_assets', { kind: 'model', query: 'lamp' } ); need( asked.at( - 1 ).looks?.join() === 'town', 'the search does not carry the look' );
		const none = await run( 'search_assets', { kind: 'model', query: 'nothing' } ); need( /asset_looks/.test( none.tip || '' ) && /same kind/.test( none.tip_looks || '' ), 'an empty search gives no way on' );
		const all = await run( 'asset_looks', {} ), wide = await sizeOf( all.image ); need( wide[ 0 ] === 1568 && all.chosen?.join() === 'town', 'the picture of all looks: ' + wide );
		const group = await run( 'asset_looks', { show: 'town/lamps' } ); need( group.image && ! group.pictures && /town\/lamp_1"/.test( group.next ), 'a group: ' + JSON.stringify( group ).slice( 0, 200 ) );

		// 4. one call, many places; the copies share their shapes
		const put = await run( 'add_asset', { id: 'town/lamp_1', name: 'lamp', places: [ [ 0, 0 ], [ 4, 1, 90 ], [ 8, 2, 180 ] ] } );
		const l = [ 'lamp', 'lamp_2', 'lamp_3' ].map( ( n ) => vp.scene.getObjectByName( n ) ), geo = l.map( ( o ) => { let g; o?.traverse( ( x ) => { g ??= x.geometry; } ); return g; } );
		need( put.placed === 3 && put.look === 'town' && l.every( Boolean ), 'three places: ' + JSON.stringify( put ) );
		need( l[ 1 ] && Math.abs( l[ 1 ].position.x - 4 ) < 1e-6 && Math.abs( l[ 1 ].rotation.y - Math.PI / 2 ) < 1e-6 && geo[ 0 ] && geo[ 0 ] === geo[ 2 ], 'the copies stand wrong or are not shared' );
		need( put.size_m.width_x === 1 && put.size_m.depth_z === 0.5, 'the size is not the model\'s own: ' + JSON.stringify( put.size_m ) );
		const one = await run( 'add_asset', { id: 'town/lamp_1', name: 'side', position: [ 0, 6 ], turn: 90 } ); need( one.size_m.width_x === 0.5 && one.size_m.depth_z === 1, 'a turned model: ' + JSON.stringify( one.size_m ) );
		need( /places is a list/.test( await fails( 'add_asset', { id: 'town/lamp_1', name: 'x', places: [ 5 ] } ) ), 'a wrong list of places was taken' );
		vp.looks = [ 'home' ]; need( /not one of the looks/.test( ( await run( 'add_asset', { id: 'town/lamp_1', name: 'other', position: [ 9, 9 ] } ) ).careful || '' ), 'a model of another look goes unmentioned' );

		// 5. a tool called as a function in code: told so before anything runs; a helper of that name is left alone
		const said = await fails( 'run_js', { code: 'scene.add( new THREE.Group() ); await game.addAsset( "town/lamp_1" );' } ); need( /call the tool itself/.test( said ) && /places/.test( said ), 'run_js: ' + said );
		need( ! await fails( 'run_js', { code: '// add_asset( later )\nfunction addAsset( x ) { return x; }\nprint( addAsset( 1 ) );' } ), 'a helper of the same name is refused' );

		// 6. in a run: the picture is announced as a sheet, and the look is in the state the model gets after compacting
		const script = [ [ 'progress', { text: '# Goal: a street\n- [ ] look\n- [ ] lamps\n- [ ] check' } ], [ 'asset_looks', { use: [ 'town' ] } ], [ 'look', {} ] ]; let k = 0;
		document.getElementById( 'newChat' ).click(); await wait( 60 );
		agent.server = { online: true, model: 'm', ctx: 262144, vision: true };
		const heard = [];
		agent.api = async ( p, body ) => { if ( body?.messages ) heard.push( ...body.messages.flatMap( ( m ) => ( Array.isArray( m.content ) ? m.content.filter( ( c ) => c.type === 'text' ).map( ( c ) => c.text ) : [] ) ) ); const s = script[ k ++ ]; return { choices: [ { message: { role: 'assistant', content: s ? '' : 'Done.', ...( s ? { tool_calls: [ { id: 'c' + k, type: 'function', function: { name: s[ 0 ], arguments: JSON.stringify( s[ 1 ] ) } } ] } : {} ) } } ], usage: {} }; };
		await agent.run( 'a street' );
		const captions = agent.messages.flatMap( ( m ) => ( Array.isArray( m.content ) ? m.content.filter( ( c ) => c.type === 'text' ).map( ( c ) => c.text ) : [] ) );
		need( heard.concat( captions ).includes( CAPTION ) && heard.concat( captions ).some( ( t ) => /^Current view/.test( t ) ), 'captions: ' + JSON.stringify( [ ...new Set( heard.concat( captions ) ) ].slice( 0, 6 ) ) + JSON.stringify( agent.messages.filter( ( m ) => m.role === 'tool' ).map( ( m ) => String( m.content ).slice( 0, 160 ) ) ) );
		need( JSON.stringify( agent.compacted( 'compact' ) ).includes( 'asset_looks_in_use' ), 'the look is lost when the chat is compacted' );

		// 7. the library goes: so do the tool and the choice
		await refreshMetaHumans( { metahumans: 0, looks: 0 } ); need( ! tool( 'asset_looks' ) && ! vp.looks, 'the tool stays without a library' );

	} finally { window.fetch = realFetch; agent.api = realApi; agent.server = server; vp.effects.popIn = popIn; vp.clear(); await refreshMetaHumans(); }

	if ( bad.length ) throw new Error( bad.join( ' | ' ) );
	return { ok: true };

}
