// node tests/run-all.mjs [filter] — every no-GPU test of the panel, one after another: the page tests (each in a
// fresh headless panel through harness/run.mjs --eval), the Node tests and the first-run check. No model, no window.
// Prints one line per test and exits non-zero when any failed. A page test fails by throwing or returning ok: false.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const PAGE = [
	[ 'addons', 'testAddonsLoad()' ], [ 'addons', 'testSunset()' ], [ 'addons', 'testText()' ], [ 'addons', 'testPhysics()' ], [ 'addons', 'testPhysicsGuardAfterUndo()' ],
	[ 'addons', 'testExport("sunset")' ], [ 'addons', 'testGuides()' ],
	[ 'agent-tools', 'testControlsInLoop()' ], [ 'attachments', 'testAttachments()' ],
	[ 'character-entry', 'testCharacterEntry()' ], [ 'character-entry', 'testHumanoitGuides()' ], [ 'composer', 'testComposerRow()' ], [ 'counts', 'testCounts()' ],
	[ 'framing', 'testSkyDomeFraming()' ], [ 'framing', 'testLookWarnings()' ], [ 'framing', 'testFlicker()' ], [ 'framing', 'testGridUnderGround()' ], [ 'framing', 'testTooManyCopies()' ],
	[ 'mature', 'testMature()' ], [ 'modes', 'testModeCard()' ], [ 'real-place', 'testRealPlace()' ], [ 'questions', 'testReadQuestions()' ], [ 'questions', 'testPlanMode()' ], [ 'hidden-window', 'testHiddenWindow()' ], [ 'picker-start', 'testPickerStart()' ], [ 'placement', 'testPlacement()' ], [ 'placement', 'testPostThroughBench()' ], [ 'placement', 'testPersonOnGround()' ], [ 'placement', 'testTilted()' ], [ 'placement', 'testStageGate()' ], [ 'placement', 'testLookViews()' ], [ 'plan', 'testPlanCard()' ], [ 'rounds', 'testRoundsAndContext()' ], [ 'rounds', 'testLookLoop()' ], [ 'reference', 'testRefsRender()' ], // testReference( id ) needs a dataset scene that has a run on this computer
	[ 'save-chat', 'testSaveChat()' ], [ 'save-chat', 'testRepeatedFindings()' ], [ 'scale', 'testScale()' ], [ 'kit', 'testKit()' ], [ 'sculpt', 'testSculpt()' ], [ 'sculpt-params', 'testSculptParams()' ], [ 'real-people', 'testRealWords()' ], [ 'real-people', 'testRealPerson()' ], [ 'real-people-looks', 'testRealLooks()' ], [ 'drawn-moods', 'testDrawnMoods()' ], [ 'mature-people', 'testMaturePeople()' ], [ 'deck', 'testDeck()' ], [ 'sea', 'testSea()' ], [ 'sea', 'testBreakApart()' ], [ 'sea', 'testSeaExport()' ], [ 'lighten', 'testLighten()' ], [ 'people', 'testMeet()' ], [ 'people', 'testWalkable()' ], [ 'people', 'testPeople()' ], [ 'people', 'testPeopleShell()' ], [ 'people', 'testPeopleAside()' ], [ 'people', 'testPeopleExport()' ], [ 'people', 'testPeopleHelpers()' ], [ 'vfx', 'testVfx()' ], [ 'starter', 'testStarter()' ], [ 'real-look', 'testRealLook()' ], [ 'real-look', 'testRealLookKept()' ], [ 'real-look', 'testLevels()' ], [ 'real-look', 'testGenres()' ], [ 'real-look', 'testLevelSwitch()' ], [ 'real-look', 'testLampsAndMenu()' ], [ 'real-look', 'testRainRoof()' ], [ 'real-look', 'testRoomLamps()' ], [ 'real-look', 'testRealLookExport()' ], [ 'play-stop', 'testPlayStop()' ], [ 'export-size', 'testBigExport()' ], [ 'r188', 'testR188()' ], [ 'examples', 'testExamples()' ], [ 'layout', 'testLayout()' ], [ 'rigs', 'testRigs()' ], [ 'rigs', 'testWalking()' ], [ 'sculta', 'testSculta()' ], [ 'cad', 'testPrintMode()' ], [ 'gamepad', 'testGamepad()' ], [ 'gamepad', 'testControlsThroughMenus()' ], [ 'android', 'testAndroid()' ], [ 'materials', 'testMaterials()' ], [ 'assets', 'testAssets()' ], [ 'assets', 'testEaseArms()' ], [ 'library', 'testLibraryTab()' ], [ 'library', 'testRealSizes()' ], [ 'library', 'testMatureSheet()' ], [ 'library', 'testHousesOffTheRoad()' ], [ 'library', 'testModelsFirst()' ], [ 'library', 'testCreditsInExport()' ], [ 'library', 'testRocketboxWalks()' ], [ 'looks', 'testLooks()' ], [ 'metahuman', 'testMetaHuman()' ], [ 'cast', 'testCast()' ], [ 'cast', 'testCastMenu()' ], [ 'cast', 'testCastScript()' ], [ 'rigs', 'testWrongRigs()' ], [ 'rigs', 'testControls()' ], [ 'rigs', 'testControlsTool()' ], [ 'export-size', 'testExportPictures()' ],
	[ 'testprompts', 'testTestPrompts()' ],
];
const NODE = [ 'tests/character-rules.test.mjs', 'tests/humanoit-guides.test.mjs', 'tests/humanoit-pairing.test.mjs', 'tests/sculta.test.mjs', 'tests/cad.test.mjs', 'tests/android.test.mjs', 'tests/materials.test.mjs', 'tests/loose.test.mjs', 'tests/assets.test.mjs', 'tests/libraries.test.mjs', 'tests/shops.test.mjs', 'tests/places.test.mjs', 'tests/model-start.test.mjs', 'tests/transcript.test.mjs', 'tests/findings.test.mjs', 'tests/profiles-local.test.mjs', 'harness/tests/modes.test.mjs', 'harness/firstrun.mjs' ];

const filter = process.argv[ 2 ] || '';
let failed = 0;
const line = ( ok, name, s, why ) => { if ( ! ok ) failed ++; console.log( `${ ok ? 'PASS' : 'FAIL' }  ${ name }  ${ s }s${ why ? '  ' + String( why ).replace( /\s+/g, ' ' ).slice( 0, 300 ) : '' }` ); };

for ( const [ file, call ] of PAGE ) {

	const name = `${ file }.page.js ${ call }`;
	if ( ! name.includes( filter ) ) continue;
	const t0 = Date.now();
	const r = spawnSync( process.execPath, [ 'harness/run.mjs', ...( file === 'cast' ? [ '--sound' ] : [] ), '--eval', `(await import('/tests/${ file }.page.js')).${ call }` ], { cwd: root, encoding: 'utf8', timeout: 300000, env: { ...process.env, ...( file === 'sculta' || file === 'cad' ? { SCULTA_PATH: 'off' } : {} ), ...( file === 'android' ? { THREEJS_ANDROID: 'off' } : {} ), ...( file === 'materials' ? { THREEJS_MATERIALS: 'off' } : {} ), THREEJS_PANEL_ASSETS_ONLINE: process.env.THREEJS_PANEL_ASSETS_ONLINE || 'off', ...( file === 'save-chat' ? { THREEJS_PANEL_RUNS: path.join( root, 'out', '_runs-test', call.slice( 0, 12 ) + Date.now() ), THREEJS_PANEL_DATA: path.join( root, 'out', '_data-test', call.slice( 0, 12 ) + Date.now() ) } : {} ) } } );
	let res = null;
	try { res = JSON.parse( r.stdout.trim().split( '\n' ).at( - 1 ) ); } catch { /* no result line */ }
	const ok = !! res?.ok && res.eval?.ok !== false;
	line( ok, name, ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 ), ok ? '' : res?.error || ( res ? JSON.stringify( res.eval ) : r.stderr || 'no result' ) );

}

for ( const f of NODE ) {

	if ( ! f.includes( filter ) ) continue;
	const t0 = Date.now();
	const r = spawnSync( process.execPath, [ f ], { cwd: root, encoding: 'utf8', timeout: 300000 } );
	line( r.status === 0, f, ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 ), r.status === 0 ? '' : ( r.stderr || r.stdout ).trim().split( '\n' ).slice( - 3 ).join( ' | ' ) );

}

console.log( failed ? `${ failed } failed` : 'all passed' );
process.exit( failed ? 1 : 0 );
