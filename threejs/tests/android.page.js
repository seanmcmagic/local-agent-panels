// Page test for the optional android tool: absent unless the user switched it on; what it sends when it is on.
// Run with THREEJS_ANDROID=off (tests/run-all.mjs sets it), so no Android SDK is needed.

export async function testAndroid() {

	const { syncAndroid, toolSchemas } = await import( '/js/tools.js' ), { buildSystem } = await import( '/js/agent.js' );
	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, agent, vp } = window.panel, post = ( u, b = {} ) => fetch( u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( b ) } ).then( ( r ) => r.json() );
	const st = await ( await fetch( '/api/android' ) ).json();
	need( st.available === false && st.on === false, 'the server reports Android tools although they are switched off' );
	const skills = ( await ( await fetch( '/api/skills' ) ).json() ).skills;
	need( ! skills.some( ( s ) => s.name === 'android-apps' ), 'the guide is listed without the tool' );
	need( ! tools.some( ( t ) => t.name === 'android' ) && ! /android/i.test( buildSystem( skills ) + JSON.stringify( toolSchemas( tools ) ) ), 'the model is told about Android without it' );
	need( document.getElementById( 'androidOn' ).disabled && /Optional/.test( document.getElementById( 'androidNote' ).textContent ), 'Settings does not say what is missing' );
	need( /switched off/.test( ( await post( '/api/android/install', { name: 'x', device: 'all' } ) ).error ), 'install is not refused while switched off' );

	const real = window.fetch, sent = [];
	window.fetch = async ( u, o ) => { const p = String( u ); if ( ! /^\/api\/(android|export)/.test( p ) ) return real( u, o ); sent.push( [ p, p.startsWith( '/api/export' ) ? o.body : JSON.parse( o.body ) ] ); return new Response( JSON.stringify( p.endsWith( 'devices' ) ? { ok: true, devices: [] } : p.endsWith( 'install' ) ? { ok: false, error: 'No tablet is connected.' } : { ok: true, name: 'my-game' } ) ); };
	try {

		syncAndroid( true, { tools, agent, vp } );
		const t = agent.byName.android, fails = async ( a ) => { try { await t.run( a ); return ''; } catch ( e ) { return e.message; } };
		need( /no game yet/.test( await fails( { action: 'build', title: 'My Game' } ) ), 'a build without a game is not refused' );
		need( /title/.test( await fails( { action: 'build' } ) ), 'a build without a title is not refused' );
		await tools.find( ( x ) => x.name === 'run_js' ).run( { script: 'g', code: 'onFrame( () => {} );' } );
		const r = JSON.parse( ( await t.run( { action: 'build', title: 'My Game' } ) ).text );
		need( r.ok && /not installed/.test( r.next ), 'build does not say that it is not installed yet' );
		need( sent[ 0 ][ 0 ] === '/api/export?name=My%20Game' && /<title>My Game/.test( sent[ 0 ][ 1 ] ), 'the game was not exported first' );
		need( sent[ 1 ][ 1 ].name === 'My Game' && /^data:image\/png;base64,/.test( sent[ 1 ][ 1 ].icon ), 'build was sent wrong' );
		need( /plug/.test( ( await t.run( { action: 'devices' } ) ).text ), 'no device: the model is not told what to say' );
		need( /No tablet/.test( await fails( { action: 'install', title: 'My Game', device: 'tablet' } ) ), 'a failed install does not fail' );

	} finally { window.fetch = real; syncAndroid( false, { tools, agent, vp } ); }
	need( ! agent.byName.android, 'the tool stays after switching off' );
	return { ok: ! bad.length, problems: bad };

}
