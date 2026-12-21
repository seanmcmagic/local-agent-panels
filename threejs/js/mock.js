// ?mock=1: a scripted transcript that runs the real tools without a model, for
// screenshots of the panel and a quick check that the tools work.

export async function runMock( { tools, addBubble, toolStart, toolEnd, setStatus, setContext, $ } ) {

	const T = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );
	setStatus( 'connected', 'connected' );
	$( 'chipName' ).textContent = 'Qwen4 35B-A3B';
	$( 'chipDim' ).textContent = 'fast';
	setContext( 9300, 65536 );

	const step = async ( name, args ) => {

		const h = toolStart( T[ name ], args, name );
		try { const o = await T[ name ].run( args ); toolEnd( h, { ok: true, text: o.text } ); } catch ( e ) { toolEnd( h, { ok: false, text: e.message } ); }

	};

	addBubble( 'user', 'Build a wooden table with four legs and a red mug on top, lit like late afternoon.' );
	const plan = ( done ) => step( 'progress', { text: '# Goal: wooden table with a red mug, late-afternoon light\n' + [ 'floor and table', 'mug with a handle', 'warm light and a look' ].map( ( t, i ) => `- [${ i < done ? 'x' : ' ' }] ${ t }` ).join( '\n' ) } );
	await step( 'get_scene', {} );
	await plan( 0 );
	await step( 'add_object', { type: 'plane', name: 'floor', size: [ 12, 12 ], color: '#3a3a40', roughness: 0.9 } );
	await step( 'add_object', { type: 'box', name: 'table_top', size: [ 2, 0.08, 1 ], position: [ 0, 0.76, 0 ], color: '#8b5a2b', roughness: 0.55 } );
	await step( 'run_js', { code: "for (const [x,z] of [[-0.9,-0.4],[0.9,-0.4],[-0.9,0.4],[0.9,0.4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08,0.72,0.08), byName('table_top').material); m.name = `leg_${x>0?'r':'l'}${z>0?'f':'b'}`; m.position.set(x,0.36,z); m.castShadow = true; scene.add(m); } print('4 legs')" } );
	await plan( 1 );
	await step( 'add_object', { type: 'cylinder', name: 'mug', size: [ 0.05, 0.11 ], position: [ 0.35, 0, 0.1 ], color: '#c0392b', roughness: 0.35, on_ground: false } );
	await step( 'modify_object', { name: 'mug', position: [ 0.35, 0.855, 0.1 ] } );
	await step( 'add_object', { type: 'torus', name: 'mug_handle', size: [ 0.032, 0.009 ], position: [ 0.4, 0.86, 0.1 ], color: '#c0392b' } );
	await plan( 2 );
	await step( 'add_object', { type: 'directional_light', name: 'sun', position: [ - 4, 3.5, 3 ], intensity: 3, color: '#ffd6a0' } );
	await step( 'look', {} );
	await plan( 3 );
	addBubble( 'agent', 'Built a 2 × 1 m wooden table on four legs with a red mug and handle on top, lit by a low warm sun from the left.' );

}
