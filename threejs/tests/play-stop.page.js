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

	// two numbers are [ x, z ]; a number that is missing must never reach the scene (the whole picture went black)
	const high = rock.position.y; await run( 'modify_object', { name: 'rock', position: [ - 6, 2 ] } ); need( rock.position.x === - 6 && rock.position.y === high && rock.position.z === 2, 'a move with [ x, z ]: ' + rock.position.toArray() );
	let refused = ''; try { const r = await run( 'modify_object', { name: 'rock', position: [ 1, 'x', 2 ] } ); refused = JSON.stringify( r ); } catch ( e ) { refused = e.message; } need( /three numbers/.test( refused ) && rock.position.x === - 6, 'a wrong position is taken: ' + refused );
	vp.play( true ); for ( let i = 0; i < 100 && ! ( hero.position.x > 1 ); i ++ ) await wait( 60 ); // as long as it needs: a busy computer draws few frames
	need( hero.position.x > 1 && ! coin.visible, 'the game does not run' );
	await run( 'modify_object', { name: 'rock', position: [ - 7, 0.5, 0 ] } );
	const during = inExport( await buildStandaloneHTML( vp, { title: 't' } ) );
	need( Math.abs( during.x ) < 0.01 && Math.abs( during.scale - 1 ) < 0.01 && during.coin && during.rock === - 7, 'an export made while playing: ' + JSON.stringify( during ) );
	need( vp.game.playing && hero.position.x > 1, 'the export disturbed the running game' );
	// code that moves something while the game runs is told that Stop undoes it; code that only looks is not
	const told = JSON.parse( ( await run( 'run_js', { code: "byName( 'rock' ).rotation.y = 1; byName( 'rock' ).position.z = 4;" } ) ).text ); need( /rock/.test( told.stop_undoes_this || '' ), 'nothing says that Stop undoes the change' );
	need( ! JSON.parse( ( await run( 'run_js', { code: "print( byName( 'rock' ).position.x );" } ) ).text ).stop_undoes_this, 'code that only looks is warned' );
	vp.play( false );
	need( hero.position.x === 0 && hero.rotation.y === 0 && hero.scale.x === 1 && coin.visible, `after Stop the hero is at ${ hero.position.x }, coin visible: ${ coin.visible }` );
	need( rock.position.x === - 7, 'an edit made during play was undone' );
	const after = inExport( await buildStandaloneHTML( vp, { title: 't' } ) ); need( Math.abs( after.x ) < 0.01 && after.coin, 'an export after Stop: ' + JSON.stringify( after ) );
	need( ! JSON.parse( ( await run( 'run_js', { code: "byName( 'rock' ).rotation.y = 0;" } ) ).text ).stop_undoes_this, 'warned although the game is stopped' );

	// a first-person game that starts with its back to the town is told so, with the turn that helps; facing it is fine
	vp.clear(); vp.game.scripts.clear(); vp.game.mode = 'first-person';
	await run( 'run_js', { script: 'town', code: "const M = new THREE.MeshStandardMaterial(), box = ( n, w, h, d, x, z ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), M ); m.name = n; m.position.set( x, h / 2, z ); scene.add( m ); }; if ( ! byName( 'player' ) ) { box( 'ground', 90, 0.1, 90, 0, 0 ); box( 'player', 0.4, 1.7, 0.4, 0, 30 ); for ( let i = 0; i < 8; i ++ ) box( 'house_' + i, 6, 5, 6, i % 2 ? 9 : - 9, 15 - i * 7 ); }" } );
	await run( 'run_js', { script: 'camera', code: "onFrame( () => { if ( ! game.playing ) return; const p = byName( 'player' ); camera.position.set( p.position.x, 1.6, p.position.z ); camera.rotation.set( 0, p.rotation.y + Math.PI, 0, 'YXZ' ); } );" } );
	const first = async () => { const r = JSON.parse( ( await run( 'game', { action: 'playtest', steps: [ { wait: 0.1 } ] } ) ).text ); vp.play( false ); return r.start_view || ''; };
	const away = await first(), turn = + ( /rotation\.y = (-?[\d.]+)/.exec( away ) || [] )[ 1 ]; need( /8 of 8/.test( away ) && Math.abs( Math.abs( turn ) - Math.PI ) < 0.3, 'starting with the back to the town is not said: ' + away );
	// a wall in front of the nose is nothing to look at
	await run( 'run_js', { script: 'wall', code: "if ( ! byName( 'wall_1' ) ) { const m = new THREE.Mesh( new THREE.BoxGeometry( 8, 3, 0.2 ), new THREE.MeshStandardMaterial() ); m.name = 'wall_1'; m.position.set( 0, 1.5, 33 ); scene.add( m ); }" } ); need( /8 of 8/.test( await first() ), 'a wall counts as something to look at' );
	o( 'player' ).rotation.y = turn; const facing = await first(); need( ! facing, 'facing the town is complained about: ' + facing ); vp.game.mode = 'auto'; vp.clear(); vp.game.scripts.clear();
	// half a turn stays half a turn: Stop, undo and an export once handed it back as x 180, y 0, z 180, so a game started facing the other way every second time
	await run( 'run_js', { code: "const p = new THREE.Mesh( new THREE.BoxGeometry( 1, 2, 1 ), new THREE.MeshStandardMaterial() ); p.name = 'player'; p.position.y = 1; p.rotation.y = 2.8; scene.add( p );" } );
	await run( 'run_js', { script: 'turner', code: "window.__turns = []; game.onPlay( () => { window.__turns.push( + byName( 'player' ).rotation.y.toFixed( 3 ) ); } ); onFrame( () => { if ( game.playing ) byName( 'player' ).rotation.y += 0.01; } );" } );
	for ( let i = 0; i < 3; i ++ ) { vp.play( true ); await new Promise( ( r ) => setTimeout( r, 60 ) ); vp.play( false ); }
	need( window.__turns.join() === '2.8,2.8,2.8', 'the start turn changes from one Play to the next: ' + window.__turns.join() );
	const kept = await vp.snapshot(); await vp.restore( kept ); need( Math.abs( o( 'player' ).rotation.y - 2.8 ) < 0.01, 'after undo the turn reads ' + o( 'player' ).rotation.y );
	const html = await buildStandaloneHTML( vp, { title: 't' } ); need( /wholeTurn/.test( html ), 'an exported game does not mend its turns' ); vp.clear(); vp.game.scripts.clear();
	return { ok: ! bad.length, problems: bad };

}
