// Stop puts the scene back to where it was at Play, and an export starts from there too. Run: run-all.mjs play-stop
export async function testPlayStop() {

	const bad = [], need = ( ok, what ) => { if ( ! ok ) bad.push( what ); };
	const { tools, vp } = window.panel, run = ( name, a ) => tools.find( ( t ) => t.name === name ).run( a );
	const { buildStandaloneHTML } = await import( '/js/export.js' ), wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
	await run( 'add_object', { type: 'box', name: 'hero', size: [ 1, 1, 1 ], position: [ 0, 0.5, 0 ] } );
	await run( 'add_object', { type: 'box', name: 'coin', size: [ 1, 1, 1 ], position: [ 3, 0.5, 0 ] } );
	await run( 'add_object', { type: 'box', name: 'rock', size: [ 1, 1, 1 ], position: [ - 3, 0.5, 0 ] } );
	const o = ( n ) => vp.scene.getObjectByName( n ), hero = o( 'hero' ), coin = o( 'coin' ), rock = o( 'rock' );
	await run( 'run_js', { script: 'move', code: "onFrame( () => { if ( ! game.playing ) return; const h = byName( 'hero' ); h.position.x += 0.5; h.rotation.y += 0.1; h.scale.setScalar( 2 ); byName( 'coin' ).visible = false; } );" } );
	const inExport = ( html ) => { const j = JSON.parse( new DOMParser().parseFromString( html, 'text/html' ).getElementById( 'scene' ).textContent ), f = ( n ) => j.object.children.find( ( c ) => c.name === n ); return { x: f( 'hero' ).matrix[ 12 ], scale: Math.hypot( ...f( 'hero' ).matrix.slice( 0, 3 ) ), coin: f( 'coin' ).visible !== false, rock: f( 'rock' ).matrix[ 12 ] }; };

	vp.play( true ); await wait( 300 );
	need( hero.position.x > 1 && ! coin.visible, 'the game does not run' );
	await run( 'modify_object', { name: 'rock', position: [ - 7, 0.5, 0 ] } );
	const during = inExport( await buildStandaloneHTML( vp, { title: 't' } ) );
	need( Math.abs( during.x ) < 0.01 && Math.abs( during.scale - 1 ) < 0.01 && during.coin && during.rock === - 7, 'an export made while playing: ' + JSON.stringify( during ) );
	need( vp.game.playing && hero.position.x > 1, 'the export disturbed the running game' );
	vp.play( false );
	need( hero.position.x === 0 && hero.rotation.y === 0 && hero.scale.x === 1 && coin.visible, `after Stop the hero is at ${ hero.position.x }, coin visible: ${ coin.visible }` );
	need( rock.position.x === - 7, 'an edit made during play was undone' );
	const after = inExport( await buildStandaloneHTML( vp, { title: 't' } ) ); need( Math.abs( after.x ) < 0.01 && after.coin, 'an export after Stop: ' + JSON.stringify( after ) );
	return { ok: ! bad.length, problems: bad };

}
