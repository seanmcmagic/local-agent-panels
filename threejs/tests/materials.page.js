// Page test for make_material and for covering objects. Run with THREEJS_MATERIALS=off (tests/run-all.mjs sets it): no ComfyUI.
import * as THREE from 'three';

export async function testMaterials() {

	const { syncMaterials, coverWith } = await import( '/js/materials.js' ), { toolSchemas } = await import( '/js/tools.js' );
	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, agent, vp } = window.panel;
	const st = await ( await fetch( '/api/materials' ) ).json();
	need( st.available === false, 'the server reports ComfyUI although it is switched off' );
	need( ! agent.byName.make_material && ! /make_material/.test( JSON.stringify( toolSchemas( tools ) ) ), 'the model is told about make_material without ComfyUI' );
	need( document.getElementById( 'materialsOn' ).disabled && /Optional/.test( document.getElementById( 'materialsNote' ).textContent ), 'Settings does not say what is missing' );

	const c = document.createElement( 'canvas' ); c.width = c.height = 4; const pic = c.toDataURL();
	const floor = new THREE.Mesh( new THREE.PlaneGeometry( 4, 4 ), new THREE.MeshStandardMaterial( { color: 0xff0000, roughness: 0.2 } ) ); floor.name = 'Floor'; vp.scene.add( floor );
	const other = new THREE.Mesh( floor.geometry, floor.material ); other.name = 'Other'; vp.scene.add( other );
	const real = window.fetch, sent = []; let polls = 0;
	const answer = ( o ) => new Response( JSON.stringify( o ), { headers: { 'Content-Type': 'application/json' } } );
	window.fetch = async ( u, o ) => {

		const p = String( u );
		if ( p === '/api/materials/make' ) { sent.push( JSON.parse( o.body ) ); return answer( { ok: true, id: 'j', state: 'working', materials: [ 'diner-floor' ] } ); }
		if ( p === '/api/materials/job' ) return answer( { id: 'j', state: ++ polls < 2 ? 'working' : 'ready', materials: [ 'diner-floor' ], seconds: 3 } );
		if ( p === '/api/assets/resolve' ) return answer( { ok: true, id: 'material:diner-floor', name: 'Diner Floor', kind: 'texture', url: pic, normal_url: pic, rough_url: pic, ao_url: pic, metalness: 0 } );
		return real( u, o );

	};
	try {

		syncMaterials( true, { tools, agent, vp, words: true, wait: 1, pictures: () => [ pic ], chatModel: () => ( { port: 8080, model: 'm' } ) } );
		const t = agent.byName.make_material, fails = async ( a ) => { try { await t.run( a ); return ''; } catch ( e ) { return e.message; } };
		need( /No object named/.test( await fails( { materials: [ { name: 'a', describe: 'b', on: [ 'Nope' ] } ] } ) ) && ! sent.length, 'a wrong object name is found only after minutes of work' );
		need( /1 attached/.test( await fails( { materials: [ { name: 'a', picture: 2 } ] } ) ), 'a picture that is not there is not refused' );
		const r = JSON.parse( ( await t.run( { materials: [ { name: 'Diner Floor', describe: 'checker tiles', on: [ 'Floor' ], repeat: 3 } ] } ) ).text );
		need( r.ok && r.materials[ 0 ].covers[ 0 ] === 'Floor' && r.materials[ 0 ].id === 'material:diner-floor', 'the answer does not name the material' );
		need( sent[ 0 ].model.port === 8080, 'the chat model to unload was not sent' );
		const m = floor.material;
		need( m.map && m.normalMap && m.roughnessMap && m.aoMap && m.map.repeat.x === 3 && m.map.wrapS === THREE.RepeatWrapping, 'maps are missing on the object' );
		need( m.map.colorSpace === THREE.SRGBColorSpace && m.normalMap.colorSpace !== THREE.SRGBColorSpace && m.roughness === 1 && m.color.getHex() === 0xffffff, 'colour, colour space or roughness is wrong' );
		need( ! other.material.map, 'an object that shares the material was covered too' );
		await coverWith( floor, { url: pic, metalness: 1 }, [ 2, 5 ] );
		need( floor.material.map.repeat.y === 5 && ! floor.material.aoMap && floor.material.metalness === 1, 'a second material keeps parts of the first' );
		await coverWith( floor, { url: pic, rough_url: pic, metal_url: pic, metalness: 1, roughness: 0.4 } );
		need( floor.material.metalnessMap && floor.material.roughness === 0.4, 'the finish or the metal map is not used' );
		await coverWith( floor, { url: pic } );
		// real size: each side of a box has its own number of tiles, a post closes with whole tiles, repeat gives the old way back
		const uvMax = ( g, from, to ) => { let u = 0, v = 0; for ( let i = from; i < to; i ++ ) { u = Math.max( u, g.attributes.uv.getX( i ) ); v = Math.max( v, g.attributes.uv.getY( i ) ); } return [ u, v ].map( ( x ) => + x.toFixed( 2 ) ).join(); };
		const wall = new THREE.Mesh( new THREE.BoxGeometry( 5, 4, 0.5 ), new THREE.MeshStandardMaterial() ), box = wall.geometry; wall.scale.x = 2;
		await coverWith( wall, { url: pic, metres: 2 } ); await coverWith( wall, { url: pic, metres: 1 } );
		need( uvMax( wall.geometry, 16, 20 ) === '10,4' && uvMax( wall.geometry, 0, 4 ) === '0.5,4', 'a wall is not tiled in metres: ' + uvMax( wall.geometry, 16, 20 ) + ' ' + uvMax( wall.geometry, 0, 4 ) );
		need( wall.toJSON().geometries[ 0 ].data?.attributes?.uv, 'the tiling is lost when the scene is saved' );
		await coverWith( wall, { url: pic }, 3 ); need( wall.geometry === box && wall.material.map.repeat.x === 3, 'repeat does not give the plain tiling back' );
		const post = new THREE.Mesh( new THREE.CylinderGeometry( 0.4, 0.4, 3, 24, 1, true ), new THREE.MeshStandardMaterial() );
		await coverWith( post, { url: pic, metres: 1 } ); need( uvMax( post.geometry, 0, post.geometry.attributes.uv.count ) === '3,3', 'a round post does not close: ' + uvMax( post.geometry, 0, post.geometry.attributes.uv.count ) );
		need( ! floor.material.metalnessMap, 'the metal map of the last material stays' );
		syncMaterials( true, { tools, agent, vp, words: false } );
		need( ! /describe/.test( JSON.stringify( agent.byName.make_material.parameters.properties.materials.items.properties ) ), 'words are offered without the drawing model' );

	} finally { window.fetch = real; syncMaterials( false, { tools, agent, vp } ); vp.scene.remove( floor, other ); }
	need( ! agent.byName.make_material, 'the tool stays after switching off' );
	return { ok: ! bad.length, problems: bad };

}
