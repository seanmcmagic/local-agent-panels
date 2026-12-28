// Panel UI: chat column on the left, live three.js viewport on the right.
// URL parameters (all optional): base, model, thinking=1, rounds, vision=auto|on|off,
// job=<id> (headless harness run, see harness/run.mjs), mock=1 (static demo transcript).

import { PRINTERS } from './cad.js';
import { createViewport, wantsWebGPU } from './viewport.js';
import { buildTools, sceneSummary, runScripts, syncSculta, syncPrint, syncAndroid, grammarApplied, attachDeck } from './tools.js';
import { syncMaterials } from './materials.js';
import { syncMetaHumans, personOf } from './metahuman.js';
import { syncLooks, LOOKS_RULE } from './looks.js';
import { Agent, buildSystem } from './agent.js';
import { ALL_MODES, modeById, decideMode, isGameRequest, modeInstructions, isPrintRequest } from './modes.js';
import { createAttachments, withCopy } from './attachments.js';
import { parsePlan } from './plan.js';
import { ASK, PLAN_ONLY, GO, readQuestions, answersText, isBroad, questionCard } from './questions.js';
import { assetTools, ASSET_RULE } from './assets.js';
import { placeTool, placeRule } from './place.js';
import { syncCharacter, characterInstructions, isCharacterRequest, characterRunTags, takePendingPicture, recordPictureBuild, useReference, shrinkPicture } from './character.js';
import { matureState, refreshMature, setMature, matureConsent, matureNote, matureInstructions, onMature } from './mature.js';
import { createPicker, setBuiltin } from './picker.js';
import { createTestPrompts } from './testprompts.js';
import { createLibrary } from './library.js';
import { boxOf } from './placement.js';
import { PRESETS as CTX_PRESETS, DEFAULT_PRESET, contextBudget } from '/shared/agent-core/compact.mjs';

const $ = ( id ) => document.getElementById( id );
const params = new URLSearchParams( location.search );

const DEFAULT_BASE = 'http://127.0.0.1:8080/v1';

const EXAMPLES = [
	{ icon: 'pi-sun', text: 'Make a small island with a lighthouse at sunset' },
	{ icon: 'pi-home', text: 'Build a tiny village: five houses, a well and some trees' },
	{ icon: 'pi-box', text: 'Build a wooden table with four legs and a red mug on top' },
	{ icon: 'pi-sparkles', text: 'Make a campfire with logs, stones and a flickering flame' },
	{ icon: 'pi-user-edit', text: 'Create a character in Humanoit', mode: 'character' }, // also opens the Humanoit pane
];

// Commands the composer offers after "/", besides the skills.
const COMMANDS = [
	{ name: 'undo', description: 'Undo the agent\'s last change', source: 'command' },
	{ name: 'new', description: 'New chat and an empty scene', source: 'command' },
	{ name: 'plan', description: 'Plan first: a few questions and the plan, before anything is built', source: 'command' },
	{ name: 'look', description: 'Take a picture of the scene', source: 'command' },
	{ name: 'save', description: 'Download the scene as JSON', source: 'command' },
	{ name: 'continue', description: 'Continue in a new session from the progress note', source: 'command' },
];

// ----------------------------------------------------------------- settings

const STORE = 'threejs-panel-settings';
const saved = ( () => { try { return JSON.parse( localStorage.getItem( STORE ) ) || {}; } catch { return {}; } } )();
const settings = {
	preset: 'local8080', base: DEFAULT_BASE, model: '', thinking: false, rounds: 30, vision: 'auto', temperature: 0.6,
	effects: true, stepDelay: 250, label: '', credit: '', contextPreset: 'auto', // the server's own window (compact.mjs); the named sizes are overrides
	...saved,
};
// 0.2.0 saved "medium" (64K) as the default for everyone: unless the size was picked by hand, follow the server now.
if ( saved.contextPreset === 'medium' && ! saved.contextChosen ) settings.contextPreset = 'auto';
if ( params.has( 'base' ) ) { settings.base = params.get( 'base' ); settings.preset = ''; }
if ( params.has( 'model' ) ) settings.model = params.get( 'model' );
if ( params.has( 'thinking' ) ) settings.thinking = params.get( 'thinking' ) === '1';
if ( params.has( 'rounds' ) ) settings.rounds = + params.get( 'rounds' ) || 30;
if ( params.has( 'vision' ) ) settings.vision = params.get( 'vision' );
if ( params.has( 'label' ) ) settings.label = params.get( 'label' );
if ( params.has( 'context' ) ) settings.contextPreset = params.get( 'context' );
// In the demo the scripted model's address is never saved, so the next launch looks for a real model again.
let demo = null; // { base, preset, model, label } saved from before the demo, while the demo is on
const persist = () => { if ( ! params.has( 'job' ) ) localStorage.setItem( STORE, JSON.stringify( demo ? { ...settings, ...demo } : settings ) ); };

// ------------------------------------------------------------------ viewport

// Errors and warnings, for the read_console tool.
const consoleLines = [];
for ( const level of [ 'error', 'warn' ] ) {

	const orig = console[ level ].bind( console );
	console[ level ] = ( ...a ) => {

		consoleLines.push( `[${ level }] ` + a.map( ( x ) => x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify( x ) ).join( ' ' ).slice( 0, 500 ) );
		if ( consoleLines.length > 200 ) consoleLines.shift();
		orig( ...a );

	};

}

window.addEventListener( 'error', ( e ) => consoleLines.push( '[error] ' + ( e.message || e ) ) );
window.addEventListener( 'unhandledrejection', ( e ) => consoleLines.push( '[error] ' + ( e.reason?.message || e.reason ) ) );

// ?renderer=webgpu (spike): three.js's WebGPU renderer from the same vendored r188. Everything else is unchanged.
let gpu = null, gpuRenderer = null;
if ( wantsWebGPU( saved.webgpu === true && ! params.has( 'job' ) && ! params.has( 'mock' ) ) ) { // harness and demo runs stay on WebGL unless the URL asks

	try { gpu = await import( 'three/webgpu' ); gpuRenderer = new gpu.WebGPURenderer( { antialias: true } ); await gpuRenderer.init(); }
	catch ( e ) { console.error( 'WebGPU renderer could not start, using WebGL: ' + ( e.message || e ) ); gpu = gpuRenderer = null; }

}

const vp = createViewport( $( 'view' ), { gpu, gpuRenderer } );
vp.gpu = gpu; // null in WebGL mode
const toolOpts = { consoleLines }; // lookWidth / lookHeight are set when the model server reads slowly (ui.readSpeed below)
const tools = buildTools( vp, toolOpts );
tools.push( placeTool( vp ) ); // real_place: a real city block from OpenStreetMap
tools.push( ...assetTools( vp, { game: () => attachDeck( vp ) } ) ); // search_assets, add_asset, play_animation, play_sound (js/assets.js)
let skillList = [];
let coreText = null;
const coreReady = fetch( '/shared/agent-core/prompts.json' ).then( ( r ) => r.json() ).then( ( t ) => { coreText = t; } ).catch( () => {} );
vp.progress = '';
const skillsReady = fetch( '/api/skills' ).then( ( r ) => r.json() ).then( ( d ) => { skillList = d.skills || []; } ).catch( () => {} );
function applyEffects() { vp.effects.popIn = vp.effects.follow = !! settings.effects; }
applyEffects();
window.__vp = vp; // handy in devtools

// ---------------------------------------------------------------- transcript

const log = $( 'log' );
let actGroup = null;

function scrollDown() { log.scrollTop = log.scrollHeight; }
function el( tag, cls, text ) { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; }
function icon( name ) { return el( 'i', 'pi ' + name ); }

function showEmpty() {

	if ( needsSetup && ! demo ) return showSetup();
	log.replaceChildren();
	if ( checking && ! demo ) {

		const box = el( 'div', 'empty setup-looking' );
		box.append( icon( 'pi-search' ), el( 'div', null, say( 'firstrun_looking' ) || 'Looking for a model…' ) );
		log.append( box );
		return;

	}

	const box = el( 'div', 'empty' );
	box.append( icon( 'pi-sparkles' ), el( 'div', 'empty-title', `${ shortModel() } is at your scene` ),
		el( 'div', null, 'Describe what to build. It adds shapes, lights and models with tools, then looks at the result to check its work.' ) );
	if ( foundNote ) box.append( el( 'div', 'setup-found', foundNote ) );
	const ex = el( 'div', 'examples' );
	for ( const e of EXAMPLES ) {

		const b = el( 'button', 'example' );
		b.append( icon( e.icon ), el( 'span', null, e.text ), icon( 'pi-arrow-up-right' ) );
		b.onclick = () => { if ( e.mode ) setMode( e.mode ); $( 'input' ).value = e.text; $( 'input' ).focus(); autosize(); };
		ex.append( b );

	}

	box.append( ex );
	log.append( box );

}

function clearEmpty() { log.querySelector( '.empty' )?.remove(); }

function addBubble( cls, text ) {

	clearEmpty();
	actGroup = null;
	const b = el( 'div', 'bubble ' + cls, text );
	log.append( b );
	scrollDown();
	return b;

}

function toolStart( tool, args, name ) {

	clearEmpty();
	// Rows sit under the stage of the plan they belong to (the first open one); before there is a plan, in a plain group.
	const plan = parsePlan( vp.progress ), at = plan.current < plan.stages.length ? plan.current : - 1;
	if ( ! actGroup || actGroup.dataset.stage !== String( at ) ) {

		actGroup = el( 'div', 'acts' ); actGroup.dataset.stage = String( at );
		if ( at < 0 ) log.append( actGroup );
		else {

			const g = el( 'details', 'stage' ); g.open = true; g.dataset.idx = String( at );
			const sum = el( 'summary' );
			sum.append( el( 'span', 'stage-n', `Stage ${ at + 1 } of ${ plan.stages.length }` ), el( 'span', 'stage-t', plan.stages[ at ].text ), el( 'span', 'stage-state' ) );
			g.append( sum, actGroup );
			log.append( g );

		}

	}
	const d = el( 'details', 'act' );
	const s = el( 'summary' );
	let label = name;
	try { label = tool?.label ? tool.label( args ) : name; } catch { /* keep name */ }
	s.append( icon( tool?.icon || 'pi-code' ), el( 'span', 'txt', label ), el( 'span', 'state run' ) );
	const detail = el( 'div', 'detail', JSON.stringify( args, null, 1 ).slice( 0, 3000 ) );
	d.append( s, detail );
	actGroup.append( d );
	scrollDown();
	return d;

}

function toolEnd( d, { ok, text, image } ) {

	const st = d.querySelector( '.state' );
	st.className = 'state ' + ( ok ? 'ok' : 'err' );
	st.replaceChildren( icon( ok ? 'pi-check' : 'pi-exclamation-triangle' ) );
	if ( ! ok ) d.classList.add( 'error' );
	const detail = d.querySelector( '.detail' );
	detail.textContent += '\n→ ' + String( text ).slice( 0, 2000 );
	if ( image ) { const img = new Image(); img.src = image; detail.append( img ); }
	renderPlan();
	scrollDown();

}

// ------------------------------------------------------------------ plan card
// The model's progress note as a card that stays in view right above the chat box: the goal, then the stages as a checklist
// (done ticked, the current one highlighted). Same shape as the ComfyUI panel's plan tray.
let planText = null, planMap = '', planFolded = false;
function renderPlan( force = false ) {

	const text = vp.progress || '', box = $( 'plan' );
	const map = vp.layout?.map || '';
	if ( ! force && text === planText && map === planMap && box.dataset.busy === String( !! agent?.busy ) ) return;
	planText = text; planMap = map; box.dataset.busy = String( !! agent?.busy );
	const p = parsePlan( text );
	box.hidden = ! p.stages.length;
	box.replaceChildren();
	if ( ! p.stages.length ) return;
	box.classList.toggle( 'folded', planFolded );
	const head = el( 'button', 'plan-head' );
	head.append( icon( 'pi-list-check' ), el( 'span', 'plan-title', 'Plan' ), el( 'span', 'plan-count', `${ p.done } of ${ p.stages.length }` ), el( 'span', 'spacer' ), icon( 'pi-angle-down' ) );
	head.title = planFolded ? 'Show the stages' : 'Hide the stages';
	head.onclick = () => { planFolded = ! planFolded; renderPlan( true ); };
	box.append( head );
	if ( p.goal ) box.append( el( 'div', 'plan-goal', p.goal ) );
	const body = el( 'div', 'plan-body' );
	const list = el( 'div', 'plan-list' );
	p.stages.forEach( ( s, i ) => {

		const row = el( 'div', 'plan-item' + ( s.done ? ' done' : i === p.current ? ' active' : '' ) );
		row.title = s.full || s.text;
		row.append( s.done ? icon( 'pi-check' ) : el( 'i', 'plan-dot' + ( i === p.current && agent?.busy ? ' spin' : '' ) ), el( 'span', null, s.text ) );
		list.append( row );

	} );
	body.append( list );
	if ( map ) { // the layout map beside the stages; a click shows it larger

		const im = el( 'img', 'plan-map' ); im.src = map; im.alt = 'Layout map of the scene, seen from above'; im.title = 'Layout: ' + vp.layout.zones.map( ( z ) => z.name ).join( ', ' );
		im.onclick = () => im.classList.toggle( 'big' );
		body.append( im );

	}
	box.append( body );
	if ( p.finish ) box.append( el( 'div', 'plan-finish', 'Finished when: ' + p.finish ) );
	list.querySelector( '.active' )?.scrollIntoView?.( { block: 'nearest' } );
	// stage groups in the chat: finished ones fold away, the current one stays open
	for ( const g of log.querySelectorAll( 'details.stage' ) ) {

		const done = !! p.stages[ + g.dataset.idx ]?.done;
		if ( done && ! g.classList.contains( 'done' ) ) { g.classList.add( 'done' ); g.open = false; g.querySelector( '.stage-state' ).replaceChildren( icon( 'pi-check' ) ); }

	}

}

// --------------------------------------------------------------- status bits

function shortModel() {

	if ( settings.label ) return settings.label;
	const m = ( agent?.server?.model || settings.model || 'Local model' ).split( /[\\/]/ ).pop().replace( /\.gguf$/i, '' );
	return m.length > 24 ? m.slice( 0, 23 ) + '…' : m;

}

function setStatus( state, text ) {

	$( 'dot' ).className = 'dot ' + state;
	$( 'statusText' ).textContent = text;

}

function setContext( used, total ) {

	const C = 43.98;
	if ( total ) {

		const f = Math.min( 1, used / total );
		$( 'ringFg' ).setAttribute( 'stroke-dashoffset', String( C * ( 1 - f ) ) );
		$( 'ctx' ).textContent = Math.round( f * 100 ) + '%';

	} else {

		$( 'ringFg' ).setAttribute( 'stroke-dashoffset', String( C * 0.9 ) );
		$( 'ctx' ).textContent = used >= 1000 ? ( used / 1000 ).toFixed( 1 ) + 'k' : String( used );

	}

}

function setBusy( on ) {

	$( 'working' ).hidden = ! on;
	const b = $( 'send' );
	b.classList.toggle( 'stop', on );
	b.title = on ? 'Stop' : 'Send';
	b.replaceChildren( icon( on ? 'pi-stop-circle' : 'pi-send' ) );

}

function refreshChip() {

	$( 'credit' ).textContent = settings.credit || '';
	$( 'chipName' ).textContent = shortModel();
	$( 'chipDim' ).textContent = settings.thinking ? 'thinking' : 'fast';

}

// ------------------------------------------------------------------- agent

// The three.js names for the helpers the shared placement rule speaks of (js/placement.js, guide "placement").
const DECK_RULE = 'Sounds and particles in run_js are ready, never write your own: game.sfx.play("coin"), game.burst("sparks", position), game.trail(object), and bigger ready-made effects with game.vfx("thunder-strike", enemy); guides sfx, vfx-bursts, vfx-effects. A game\'s look and its title, pause, HUD, win and lose screens are ready too: await game.look("golden"), game.shell({title, start}), game.hud({Score}), game.win(), game.lose(), game.running; read the guide finished-game before you write any of them. A person is one call, never capsules and spheres. Realistic (the normal case): game.realPerson({ name, sex, age, build, clothes, hair, mood, at }), a dressed grown person who breathes, blinks and walks by themselves (p.walk, p.speed, p.attach); read the guide real-person first. Cartoon or anime style: game.sculpt.person({ hair, face, wear, coat, shoes }); read the guide sculpt first.';
const PLACE_HELPERS = 'Placement helpers in run_js: game.placeOn(obj, [x, z] or surface), game.stack(top, bottom), game.beside(obj, target, { side, gap, on }), game.scatter(make, { count, area, only, avoid }), game.tagSurface(obj, type). Ready-made blocks at real sizes, to use before building your own: game.kit.house / tree / terrace / road / dock / boat / fence / lampPost / bench / well ({ at: [x, z] }), guide: kit; worked examples: guides example-harbour-village, example-campsite, example-market-square. look returns a "placement" list; look with fix_placement: true fixes floating and sunk objects. Guide: placement.';

const undoStack = [];
let chatMode = null; // game mode of this chat: null = not decided yet; 'scene', 'auto' or a mode id (js/modes.js)

const agent = new Agent( {
	tools,
	settings: () => settings,
	system: () => buildSystem( chatMode === 'character' ? skillList : skillList.filter( ( k ) => ! /^(character-|humanoit)/.test( k.name ) ), [ coreText?.progress_rule, coreText?.plan_rule, coreText?.place_rule, coreText?.place_rule && PLACE_HELPERS, coreText?.layout_rule, coreText?.split_rule, ASSET_RULE, vp.hasLooks && LOOKS_RULE, DECK_RULE, modeInstructions( chatMode ), matureInstructions( chatMode ), characterInstructions( chatMode ), ! [ 'print', 'character' ].includes( chatMode ) && placeRule( vp.request ) ].filter( Boolean ).join( '\n' ) ),
	vp,
	ui: {
		user: ( t ) => ( t ? addBubble( 'user', t ) : null ), // empty: the bubble is already there (mode card)
		agent: ( t ) => addBubble( 'agent', t ),
		info: ( t ) => addBubble( 'info', t ),
		error: ( t ) => addBubble( 'err', t ),
		toolStart, toolEnd,
		planAsked: () => addBubble( 'info', 'Asked the model for its plan first.' ),
		context: setContext,
		busy: ( on ) => { setBusy( on ); $( 'qaUndo' ).disabled = on || ! undoStack.length; },
		turnStart: () => { vp.request = agent.requests.join( ' ' ); vp.findingKinds = {}; undoStack.push( vp.snapshot() ); if ( undoStack.length > 20 ) undoStack.shift(); clearFollowups(); },
		roundEnd: ( run ) => saveRun( run ),
		// A server that reads under 400 tokens a second (big models partly in RAM) gets smaller look pictures: about half the tokens.
		readSpeed: ( v ) => { const slow = v < 400; toolOpts.lookWidth = slow ? 640 : undefined; toolOpts.lookHeight = slow ? 400 : undefined; },
		turnEnd: ( run ) => { saveRun( run, true ).then( ( saved ) => { showFollowups( run, saved ); reportFindings( run, saved ); } ); },
	},
} );
// Sculta (optional, sculta.mjs): make_prop and its guide exist only when the server found the program. When the model
// server applies grammars, make_prop also takes a plain brief (checked once per server address and model).
let scultaOn = false, grammarFor = null, grammarOk = false;
async function refreshSculta( { probeGrammar = false } = {} ) {

	const st = await fetch( '/api/sculta' ).then( ( r ) => r.json() ).catch( () => ( { available: false } ) );
	if ( st.available && settings.sculta !== false && probeGrammar && grammarFor !== settings.base + '|' + settings.model ) { grammarFor = settings.base + '|' + settings.model; grammarOk = await grammarApplied( settings.base, settings.model ); }
	scultaOn = syncSculta( st.available && settings.sculta !== false, { tools, agent, vp, settings: () => settings, grammar: grammarOk } );
	await fetch( '/api/skills' ).then( ( r ) => r.json() ).then( ( d ) => { skillList = ( d.skills || [] ).filter( ( k ) => scultaOn || ( k.name !== 'sculta-props' && k.name !== 'print-parts' ) ); } ).catch( () => {} ); // its guide goes with the tool
	syncPrint( scultaOn && chatMode === 'print', { tools, agent, vp, settings: () => settings } );
	if ( $( 'printTab' ) ) $( 'printTab' ).hidden = ! scultaOn;
	$( 'scultaOn' ).checked = settings.sculta !== false; $( 'scultaOn' ).disabled = ! st.available;
	const note = $( 'scultaNote' );
	if ( note ) note.textContent = st.available ? `Found: Sculta ${ st.version }. ${ scultaOn ? 'The model can use it for props.' : 'Switched off: the model builds with three.js only.' }` : ( st.error || 'Not found. Optional: without it nothing changes.' );
	if ( $( 'scultaPath' ) && document.activeElement !== $( 'scultaPath' ) ) $( 'scultaPath' ).value = st.saved || '';
	return st;

}

// Android apps (optional, android.mjs): the tool and its guide exist only when the Android tools were found and the user switched it on.
let androidOn = false;
async function refreshAndroid() {

	const st = await fetch( '/api/android' ).then( ( r ) => r.json() ).catch( () => ( { available: false, missing: [] } ) );
	androidOn = syncAndroid( st.available && st.on, { tools, agent, vp } );
	skillList = skillList.filter( ( k ) => androidOn || k.name !== 'android-apps' );
	$( 'androidOn' ).checked = !! st.on; $( 'androidOn' ).disabled = ! st.available;
	$( 'androidNote' ).textContent = ! st.available ? `Optional: needs ${ ( st.missing || [] ).join( ', ' ) || 'the Android SDK and a JDK' }. Without them nothing changes.` : st.on ? `On. Apps are kept in ${ st.folder }. Your phone or tablet needs USB debugging.` : 'Android tools found. Off: the model cannot build or install apps.';
	return st;

}

// Materials (optional, materials.mjs): make_material exists only while the user's ComfyUI is running with the models and the
// switch is on. Asked again before each request, so ComfyUI can be started or closed at any time.
let materialsOn = false;
const chatOnThisPc = () => { try { const u = new URL( settings.base ); return /^(127\.0\.0\.1|localhost|\[::1\])$/.test( u.hostname ) ? { port: Number( u.port ), model: settings.model || agent.server?.model || '' } : null; } catch { return null; } };
async function refreshMaterials() {

	const st = await fetch( '/api/materials' ).then( ( r ) => r.json() ).catch( () => ( { available: false, missing: [] } ) );
	const on = st.available && settings.materials !== false;
	if ( on !== materialsOn || on ) materialsOn = syncMaterials( on, { tools, agent, vp, words: st.words, pictures: () => agent.lastPictures || [], chatModel: chatOnThisPc, stopped: () => agent.stopFlag } );
	$( 'materialsOn' ).checked = settings.materials !== false; $( 'materialsOn' ).disabled = ! st.available;
	$( 'materialsNote' ).textContent = st.available ? `ComfyUI found. ${ materialsOn ? `The model can make materials from ${ st.words ? 'words or pictures' : 'attached pictures' }.` : 'Switched off.' }` : `Optional: needs ${ ( st.missing || [] ).join( ', ' ) }. The sample materials work without it.`;
	return st;

}

// MetaHumans (optional, metahuman.js): the tool and its guide exist only when an asset folder holds the user's own packed MetaHumans.
let metahumanGuide = null;
vp.testing = params.has( 'job' ); // Test prompts and harness runs measure models: Epic's licence does not allow MetaHumans there
vp.onPerson = () => { const r = agent.log.at( - 1 ); if ( r ) r.metahuman = true; }; // the run that brings one in; later runs are tagged at their start
async function refreshMetaHumans( st = null ) {

	st ??= await fetch( '/api/assets' ).then( ( r ) => r.json() ).catch( () => ( {} ) );
	const on = syncMetaHumans( st.metahumans > 0 && ! vp.testing, { tools, agent, vp } );
	vp.libraries = !! st.online; // free models from the internet (assets.mjs)
	if ( st.looks !== undefined ) syncLooks( st.looks > 0, { tools, agent, vp } ); // models sorted by look: the same check, the same moments
	metahumanGuide ??= skillList.find( ( k ) => k.name === 'metahumans' ) || null;
	skillList = skillList.filter( ( k ) => k.name !== 'metahumans' ).concat( on && metahumanGuide ? [ metahumanGuide ] : [] );
	return on;

}

skillsReady.then( () => refreshSculta() ).then( () => refreshAndroid() ).then( () => refreshMaterials() ).then( () => refreshMetaHumans() );
const inScene = ( mark ) => { let yes = false; vp.scene.traverse( ( o ) => { if ( o.userData[ mark ] ) yes = true; } ); return yes; };
agent.sceneCaption = () => ( chatMode === 'character' && inScene( 'web_person' ) ? 'Current view of the scene, with a person from a website:' : '' ); // no model for a mature character
agent.runTags = () => ( { ...( chatMode === 'character' ? characterRunTags() : {} ), ...( personOf( vp.scene ) ? { metahuman: true } : {} ), ...( matureState.on || inScene( 'age_restricted' ) ? { mature: true } : {} ) } ); // mature runs are not shareable; picture builds keep their reference
coreReady.then( () => { agent.coreText = coreText; } );

async function probe() {

	setStatus( 'connecting', 'connecting…' );
	try {

		const s = await agent.probe();
		online = true;
		setStatus( 'connected', 'connected' );
		refreshSculta( { probeGrammar: true } );
		$( 'serverNote' ).textContent = `${ s.model } · context ${ s.ctx || '?' } · images ${ s.vision === null ? 'unknown' : s.vision ? 'yes' : 'no' }`;

	} catch ( e ) {

		online = false;
		setStatus( '', 'offline' );
		$( 'serverNote' ).textContent = 'Not reachable: ' + String( e.message || e ).slice( 0, 160 );

	}

	refreshChip();
	if ( online && ! demo ) needsSetup = false;
	if ( log.querySelector( '.empty, .setup' ) ) showEmpty();
	return online;

}

// ------------------------------------------------------------ first-run setup
// Same flow in every panel (shared/agent-core/providers.json + prompts.json firstrun_*): if the saved server
// doesn't answer, try LM Studio, Ollama and llama.cpp and connect to the first that lists a model; if none does,
// show "Connect a model" with a scripted demo so the first minute always works.

let online = false, needsSetup = false, firstRun = null, foundNote = '', checking = false;
const say = ( key, vars = {} ) => String( coreText?.[ key ] || '' ).replace( /\{(\w+)\}/g, ( m, k ) => vars[ k ] ?? m );

async function loadFirstRun() {

	try { firstRun = await ( await fetch( '/api/firstrun' ) ).json(); } catch { firstRun = { presets: [], detect: [], tiers: [], apps: [] }; }
	setBuiltin( firstRun.presets || [], { hasLocal: !! firstRun.has_local, cloud: firstRun.cloud_presets || [] } );
	return firstRun;

}

/** Ask each detect address for its models, in order; the first that lists one wins. */
async function detectServer() {

	for ( const base of firstRun?.detect || [] ) {

		if ( base === settings.base ) continue;
		try {

			const r = await fetch( '/llm/models?base=' + encodeURIComponent( base ) );
			const d = r.ok ? await r.json() : null;
			const id = ( d?.data || [] ).map( ( m ) => m.id ).find( Boolean );
			if ( id ) return { base, model: id, preset: ( firstRun.presets || [] ).find( ( p ) => p.base === base ) };

		} catch { /* not running */ }

	}

	return null;

}

async function connectOrSetup() {

	checking = true;
	try { return await connectOrSetupInner(); } finally { checking = false; if ( log.querySelector( '.setup-looking' ) ) showEmpty(); }

}

async function connectOrSetupInner() {

	await coreReady;
	await loadFirstRun();
	if ( log.querySelector( '.empty' ) ) showEmpty();
	if ( await probe() ) return true;
	setStatus( 'connecting', 'looking…' );
	$( 'serverNote' ).textContent = say( 'firstrun_looking' );
	const found = await detectServer();
	if ( found ) {

		settings.base = found.base;
		settings.preset = found.preset?.id || '';
		settings.model = '';
		settings.profile = '';
		persist();
		agent.server = null;
		if ( await probe() ) {

			foundNote = say( 'firstrun_found', { name: found.preset?.name || found.base, model: found.model } );
			showEmpty();
			return true;

		}

	}

	needsSetup = true;
	setStatus( '', 'offline' );
	$( 'serverNote' ).textContent = say( 'firstrun_still_none' );
	showEmpty();
	return false;

}

/** The honesty line under a model card (providers.json tiers[].tested). */
function testedText( t, fr ) {

	if ( t.tested === 'measured' || t.tested === 'family' ) return say( 'firstrun_tested_measured', { test_pc: fr.test_pc || '' } );
	if ( t.tested === 'same_model' ) return say( 'firstrun_tested_same_model' );
	return say( 'firstrun_untested' );

}

function showSetup() {

	closePlanMode(); log.replaceChildren();
	const fr = firstRun || {};
	const box = el( 'div', 'empty setup' );
	box.append( icon( 'pi-link' ), el( 'div', 'empty-title', say( 'firstrun_title' ) ), el( 'div', null, say( 'firstrun_intro' ) ) );
	const tier = fr.tier;
	const steps = el( 'ol', 'setup-steps' );
	const s1 = el( 'li', null, say( 'firstrun_step1' ) );
	const links = el( 'div', 'setup-links' );
	for ( const a of fr.apps || [] ) {

		const link = el( 'a', 'setup-btn setup-link' );
		link.append( icon( 'pi-external-link' ), el( 'span', null, say( 'firstrun_install', { app: a.name } ) ) );
		link.href = a.url; link.target = '_blank'; link.rel = 'noopener';
		links.append( link );

	}

	s1.append( links );

	steps.append( s1,
		el( 'li', null, tier ? say( 'firstrun_step2', { model: tier.model } ) : say( 'firstrun_step2_unknown' ) ),
		el( 'li', null, say( 'firstrun_step3' ) ) );
	box.append( steps );
	box.append( el( 'div', 'setup-gpu', fr.gpu ? say( 'firstrun_gpu', { gpu: fr.gpu.name, vram: fr.gpu.vram_gb } ) : say( 'firstrun_gpu_unknown' ) ) );
	const table = el( 'div', 'setup-tiers' );
	for ( const t of fr.tiers || [] ) {

		const row = el( 'div', 'setup-tier' + ( t === tier || ( tier && t.label === tier.label ) ? ' mine' : '' ) );
		const head = el( 'div', 'setup-tier-head' );
		head.append( el( 'span', 'setup-tier-vram', t.label ), el( 'span', 'setup-tier-model', t.model ) );
		row.append( head, el( 'div', 'setup-tier-where', say( 'firstrun_lmstudio', { name: t.lmstudio } ) ), el( 'div', 'setup-tier-where', say( 'firstrun_ollama', { name: t.ollama } ) ) );
		if ( t.why ) row.append( el( 'div', 'setup-tier-why', t.why ) );
		if ( t.also ) row.append( el( 'div', 'setup-tier-also', t.also ) );
		row.append( el( 'div', 'setup-tier-tested ' + ( t.tested === 'measured' || t.tested === 'family' ? 'measured' : 'untested' ), testedText( t, fr ) ) );
		table.append( row );

	}

	box.append( table );
	const tips = el( 'details', 'setup-tips' );
	tips.append( el( 'summary', null, say( 'firstrun_tips' ) ) );
	for ( const a of fr.apps || [] ) tips.append( el( 'div', 'setup-note', `${ a.name }: ${ a.context }` ) );
	box.append( tips );
	const btns = el( 'div', 'setup-buttons' );
	const check = el( 'button', 'setup-btn primary' );
	check.append( icon( 'pi-refresh' ), el( 'span', null, say( 'firstrun_check' ) ) );
	check.onclick = async () => {

		check.disabled = true;
		check.lastChild.textContent = say( 'firstrun_checking' );
		const ok = await connectOrSetupInner();
		if ( ! ok ) {

			const n = log.querySelector( '.setup-status' );
			if ( n ) n.textContent = say( 'firstrun_still_none' );

		}

	};
	const demoBtn = el( 'button', 'setup-btn setup-demo' );
	demoBtn.append( icon( 'pi-play' ), el( 'span', null, say( 'firstrun_demo' ) ) );
	demoBtn.onclick = startDemo;
	btns.append( check, demoBtn );
	box.append( btns, el( 'div', 'setup-status' ), el( 'div', 'setup-note', say( 'firstrun_demo_note' ) ), el( 'div', 'setup-note', say( 'firstrun_other' ) ) );
	log.append( box );

}

async function startDemo() {

	if ( agent.busy ) return;
	demo ??= { base: settings.base, preset: settings.preset, model: settings.model, label: settings.label };
	settings.base = location.origin + '/demo/v1';
	settings.preset = '';
	settings.model = '';
	settings.label = say( 'demo_label' );
	agent.server = null;
	await probe();
	setMode( 'scene' );
	closePlanMode(); log.replaceChildren();
	addBubble( 'info', say( 'demo_banner' ) );
	const req = ( await fetch( '/shared/agent-core/demo-scripts.json' ).then( ( r ) => r.json() ).catch( () => ( {} ) ) ).request || 'Build a table with a mug on it.';
	const t = $( 'input' );
	for ( const ch of req ) { t.value += ch; autosize(); await new Promise( ( r ) => setTimeout( r, 18 ) ); }
	t.value = '';
	autosize();
	await agent.run( req );
	addBubble( 'info', say( 'demo_done' ) );

}

function endDemo() {

	if ( ! demo ) return;
	Object.assign( settings, demo );
	demo = null;
	needsSetup = true; // until the probe that follows finds the saved server answering

}

// ------------------------------------------------------------------ controls

function autosize() { const t = $( 'input' ); t.style.height = 'auto'; t.style.height = Math.min( t.scrollHeight, 120 ) + 'px'; }

async function undo() {

	if ( agent.busy || ! undoStack.length ) return;
	vp.play( false );
	await vp.restore( undoStack.pop() );
	await runScripts( vp );
	agent.pendingNotes.push( 'The user pressed Undo: the scene is back to how it was before your last turn.' );
	addBubble( 'info', 'Undid the last change.' );
	$( 'qaUndo' ).disabled = ! undoStack.length;

}

function newChat() { if ( agent.busy ) return; closePlanMode(); if ( demo ) { endDemo(); agent.server = null; probe(); } setMode( null ); agent.reset(); vp.clear(); vp.progress = ''; vp.layout = null; vp.looks = null; vp.looksShown = vp.looksAsked = vp.looksReal = vp.lightTold = false; vp.searched = vp.foundModels = null; vp.modelNotes = 0; vp.credits?.clear(); vp.notices?.clear(); undoStack.length = 0; $( 'qaUndo' ).disabled = true; setContext( 0, agent.server?.ctx || 0 ); showEmpty(); }

function saveScene() {

	const blob = new Blob( [ JSON.stringify( vp.toJSON() ) ], { type: 'application/json' } );
	const a = el( 'a' ); a.href = URL.createObjectURL( blob ); a.download = 'scene.json'; a.click();

}

// ------------------------------------------------------------- follow-ups

// One-tap next steps under each finished reply. Fixed ones are free; unfinished stages come from the
// progress note; the model's own three arrive a moment later (cheap: it reuses the prompt cache).
const FIXED_FOLLOWUPS = [
	{ label: 'Refine the environment', text: 'Continue to refine the environment: more detail, props and variety (see the modeling guide for clean props), and keep what already works.' },
	{ label: 'Better characters', text: 'Rebuild the characters with better geometry, following the modeling guide: real proportions, lathe and bevelled shapes, joints at the right pivots. Check from three sides with look.', when: () => sceneHasGroups() },
	{ label: 'Better lighting', text: 'Improve the lighting and mood: stronger key light, softer fill, fog or sky that suits the scene. Check it with look.' },
	{ label: 'Fix placement', text: 'Fix placement. Call look and read its "placement" list, then call look with fix_placement: true for the floating and sunk ones. Move what is under or inside another object beside it with game.beside, and what stands on the wrong surface with game.placeOn or game.scatter (only: "grass"). Make the same change in the script that builds them, then look again from two angles.' },
	{ label: 'Fix flicker', text: 'Fix flicker (z-fighting). Call look and read its "flicker" list, then call look with fix_flicker: true and look again from two angles. Where a script builds those objects or sets the camera, make the same change in the script: overlays 1 cm above the surface under them, camera far no bigger than the scene needs, a small shadow bias.' },
	{ label: 'Playtest and fix', text: 'Playtest it: press play, try the controls with the game tool, then fix every bug you find.', when: () => vp.game.scripts.size > 0 },
	{ label: 'Make it a game', text: 'Turn this into a small playable game: a player to control, a goal, and a score. Use the make-a-game guide.', when: () => vp.game.scripts.size === 0 },
	{ label: 'Add sound', text: 'Add sound with the Web Audio API: short effects for the main actions and a quiet background loop.', when: () => vp.game.scripts.size > 0 },
	{ label: 'Export it', text: 'Export the game as one HTML file.', when: () => vp.game.scripts.size > 0 },
];

function sceneHasGroups() { return vp.contentRoots().some( ( o ) => o.isGroup && o.children.length > 2 ); }

let followupsEl = null;
function clearFollowups() { followupsEl?.remove(); followupsEl = null; }

function followupChip( label, text, kind ) {

	const b = el( 'button', 'followup ' + kind );
	b.append( el( 'i', 'pi ' + ( kind === 'model' ? 'pi-sparkles' : kind === 'stage' ? 'pi-list-check' : 'pi-arrow-up-right' ) ), el( 'span', '', label ) );
	b.title = text;
	// tap: put it in the box to tweak; long press (or ctrl/cmd-click): send it now
	let timer = null, sent = false;
	const fire = () => { $( 'input' ).value = text; autosize(); send(); };
	b.onpointerdown = () => { sent = false; timer = setTimeout( () => { sent = true; fire(); }, 550 ); };
	b.onpointerup = b.onpointerleave = () => clearTimeout( timer );
	b.onclick = ( e ) => { if ( sent ) return; if ( e.ctrlKey || e.metaKey ) return fire(); $( 'input' ).value = text; $( 'input' ).focus(); autosize(); };
	return b;

}

// Save the chat: each run is written to the runs folder as it goes (server: /api/runs/save, scrubbed like a share
// card), at most every 3 seconds and once more when the turn ends. Off with Settings > Save each chat.
const savedRuns = new WeakMap(); // run -> { id, at, folder }
async function saveRun( run, last = false ) {

	if ( settings.saveRuns === false || demo || ! run?.rounds?.length ) return null;
	let s = savedRuns.get( run );
	if ( ! s ) savedRuns.set( run, s = { id: runFolderId( run ), at: 0, folder: null } );
	if ( ! last && performance.now() - s.at < 3000 ) return s;
	s.at = performance.now();
	try {

		const r = await ( await fetch( '/api/runs/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { id: s.id, run, plan: vp.progress || '', model: settings.model || agent.server?.model || '', three: vp.THREE.REVISION } ) } ) ).json();
		if ( r.ok ) s.folder = r.folder; else if ( r.off ) s.off = true;

	} catch { /* saving the chat never gets in the way of the run */ }
	return s;

}
const runFolderId = ( run ) => new Date( run.started || Date.now() ).toISOString().replace( /[:.]/g, '-' ).slice( 0, 19 ) + '-' + String( run.request || 'run' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ).slice( 0, 40 );

/** Tell the server which kinds of findings the checks made in this run; a kind seen in three runs comes back as a proposed lesson. */
async function reportFindings( run, saved ) {

	const kinds = vp.findingKinds || {};
	if ( ! saved?.folder || ! Object.keys( kinds ).length ) return;
	try {

		const r = await ( await fetch( '/api/findings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { id: saved.id, kinds, model: settings.model || agent.server?.model || '' } ) } ) ).json();
		for ( const l of r.proposed || [] ) addBubble( 'info', `Proposed lesson, because the checks reported the same problem in ${ l.runs } runs: "${ l.text }" It is under Lessons and is not used until you prove it there.` ).classList.add( 'lesson-proposed' );

	} catch { /* never in the way of the run */ }

}

/** "Chat saved · Open run folder" under a finished turn. */
function savedRow( saved ) {

	const row = el( 'div', 'followup-row saved-run' );
	const b = el( 'button', 'linkbtn' );
	b.type = 'button'; b.title = saved.folder;
	b.append( el( 'i', 'pi pi-folder-open' ), el( 'span', '', 'Open run folder' ) );
	b.onclick = async () => { try { const r = await ( await fetch( '/api/runs/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { id: saved.id } ) } ) ).json(); if ( ! r.ok ) addBubble( 'err', r.error || 'Could not open the run folder.' ); } catch ( e ) { addBubble( 'err', String( e.message || e ) ); } };
	row.append( el( 'span', 'muted', 'Chat saved.' ), b );
	return row;

}

// "Share this build": a card folder (card.json + picture.jpg [+ run-log.json]) the server builds from an
// allow-list and leak-checks (shared/agent-core/share-card.mjs, gallery/FORMAT.md). Only the viewport is pictured.
function shareRow( run ) {

	const row = el( 'div', 'share-row' );
	const b = el( 'button', 'share-btn' );
	b.append( el( 'i', 'pi pi-share-alt' ), el( 'span', '', 'Share this build' ) );
	if ( run.mature || inScene( 'age_restricted' ) ) { // Character mode, mature mode on: never shareable (the server refuses too)
		b.disabled = true; b.title = 'Mature builds are never shared to the gallery.';
		row.append( b, el( 'div', 'share-note', 'Mature build: not shareable.' ) );
		return row;
	}
	if ( run.metahuman || personOf( vp.scene ) ) { // the gallery compares AI models, and Epic's licence does not allow MetaHumans in AI tests
		b.disabled = true; b.title = 'Builds with MetaHumans are not shared to the gallery.';
		row.append( b, el( 'div', 'share-note', 'Has a MetaHuman: not shareable (Epic licence).' ) );
		return row;
	}
	const lab = el( 'label', 'share-log' );
	const box = el( 'input' ); box.type = 'checkbox'; box.id = 'shareLog';
	lab.append( box, el( 'span', '', 'include the full run log' ) );
	const note = el( 'div', 'share-note' );
	b.onclick = async () => {

		if ( inScene( 'age_restricted' ) ) { note.textContent = 'There is an 18+ model in the scene: not shareable.'; return; } // added by hand since
		b.disabled = true; note.textContent = 'Saving…';
		try {

			vp.frame();
			const r = await fetch( '/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( {
				title: String( run.request || '' ).split( /(?<=[.!?])\s/ )[ 0 ].slice( 0, 80 ), prompt: run.request,
				picture: vp.capture( { width: 1280, height: 800, type: 'image/jpeg', quality: 0.86 } ),
				runs: [ run ], include_log: box.checked, objects: sceneSummary( vp, 0 ).count, three: vp.THREE.REVISION,
				model: agent.server?.model || settings.model, provider: settings.preset, base: settings.base,
				settings: { context: agent.server?.ctx || null, thinking: !! settings.thinking, temperature: settings.temperature, preset: settings.contextPreset },
			} ) } ).then( ( x ) => x.json() );
			note.textContent = r.ok ? `Saved a build card: shares/${ r.name } (card.json and picture.jpg${ box.checked ? ', run-log.json' : '' }). To add it to the gallery, see gallery/README.md.`
				: 'Not saved: ' + ( r.leaks || [ r.error ] ).join( '; ' );
			note.className = 'share-note ' + ( r.ok ? 'ok' : 'bad' );

		} catch ( e ) { note.textContent = 'Not saved: ' + e.message; note.className = 'share-note bad'; }
		b.disabled = false;

	};
	row.append( b, lab, note );
	return row;

}

function showFollowups( run, saved = null ) {

	clearFollowups();
	if ( run?.planned ) return showPlanReady();
	if ( settings.followups === false || ! run || ( ! run.ok && ! run.rounds?.length ) ) return;
	followupsEl = el( 'div', 'followups' );
	const modelRow = el( 'div', 'followup-row' );
	followupsEl.append( modelRow );
	const row = el( 'div', 'followup-row' );
	const open = ( vp.progress || '' ).split( '\n' ).map( ( l ) => l.match( /^\s*[-*\d.)]*\s*\[ \]\s*(?:\d+[.)]\s*)?(.+)/ ) ).filter( Boolean ).slice( 0, 2 );
	if ( ! run.ok && open.length ) { const go = followupChip( 'Keep going', 'Keep going and finish the remaining stages.', 'stage' ); go.onclick = () => { $( 'input' ).value = go.title; autosize(); send(); }; go.onpointerdown = go.onpointerup = go.onpointerleave = null; row.append( go ); } // one tap: a stopped build is half a build
	for ( const m of open ) row.append( followupChip( 'Next: ' + m[ 1 ].slice( 0, 40 ), `Continue with the next stage: ${ m[ 1 ] }. Update the progress note when it is done.`, 'stage' ) );
	for ( const f of FIXED_FOLLOWUPS ) if ( ! f.when || f.when() ) row.append( followupChip( f.label, f.text, 'fixed' ) );
	followupsEl.append( row );
	if ( run.ok && run.rounds?.length && ! demo ) followupsEl.append( shareRow( run ) );
	if ( saved?.folder ) followupsEl.append( savedRow( saved ) );
	log.append( followupsEl );
	scrollDown();
	// The model's own suggestions: skipped in harness runs (keeps timings comparable) and when switched off.
	if ( settings.modelFollowups === false || params.has( 'job' ) || ! run.ok ) return;
	const mine = followupsEl;
	modelRow.append( el( 'span', 'followup-wait', 'Thinking of next steps…' ) );
	agent.suggestNext().then( ( list ) => {

		if ( followupsEl !== mine ) return;
		modelRow.replaceChildren( ...list.map( ( t ) => followupChip( t, t, 'model' ) ) );
		scrollDown();

	} ).catch( () => modelRow.replaceChildren() );

}

// ------------------------------------------------------------------ plan mode
// Before a big build: the model's questions in one card, then its plan, then "Build it" (js/questions.js). The button beside Send
// switches it; /plan asks for it for any request. Harness runs call agent.run themselves and are never asked.
let asking = null, planReady = null;
const planOn = () => settings.planFirst !== false;
function closePlanMode() { if ( asking?.open ) agent.nextAttachments = null; // the build they were for does not come
	asking?.close(); asking = null; planReady?.remove(); planReady = null; }
const planWanted = ( text ) => planOn() && ! demo && ! [ 'character', 'print' ].includes( chatMode ) && ! vp.contentRoots().length && ! parsePlan( vp.progress || '' ).stages.length && isBroad( text, isGameRequest( text ) );
const findModels = async ( words ) => { const r = await fetch( '/api/assets/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { kind: 'model', query: words, limit: 8 } ) } ).then( ( x ) => x.json() ); return r.results || []; };

/** Every build the user starts comes through here. */
/** What the user typed, without the names of shared models: "Park bench (Game ready)" is not a wish for a game. */
const ownWords = ( t ) => t.replace( /\b(Use|and) ".*?" \(asset id [^)]*\)/g, '$1 it' );
/** From the Assets tab back to the scene, to watch what the model does. At Send, not at Share: several models can be shared first. */
const showScene = () => { if ( $( 'assetsTab' )?.classList.contains( 'on' ) ) library.show( false ); };
async function startBuild( text, { about = ownWords( text ), ...opts } = {}, force = false ) { // about: the user's own words, without a guide that goes with them

	showScene();
	if ( ! force && ! planWanted( about ) ) return agent.run( text, opts );
	if ( opts.display !== '' ) addBubble( 'user', opts.display ?? text );
	const mine = asking = questionCard( { host: log, el, icon, search: findModels } ); scrollDown();
	const late = setTimeout( () => mine.fill( null ), 90000 ); // no answer from the model: go on without questions
	agent.askFirst( text, ASK ).then( readQuestions, () => null ).then( mine.fill );
	const r = await mine.result; clearTimeout( late ); if ( r.gone ) return; if ( asking === mine ) asking = null;
	if ( ! r.questions.length ) agent.abort?.abort(); // still thinking of questions nobody waits for
	if ( r.none || r.failed ) mine.card.remove();
	if ( r.skip ) return agent.run( text, { ...opts, display: '' } );
	agent.pendingNotes.push( PLAN_ONLY );
	return agent.run( text + answersText( r.questions, r.picks, r.note, r.found ), { ...opts, display: r.note || '', planOnly: true } );

}

/** The plan is written: nothing is built until the user says so. */
function showPlanReady() {

	planReady?.remove(); const box = planReady = el( 'div', 'planready' ), go = el( 'button', 'askgo', 'Build it' ), change = el( 'button', 'ghost', 'Change something' ); go.type = change.type = 'button';
	go.onclick = () => { if ( agent.busy ) return; closePlanMode(); planFolded = false; showScene(); agent.run( GO, { display: 'Build it' } ); };
	change.onclick = () => { $( 'input' ).placeholder = 'What should be different in the plan?'; $( 'input' ).focus(); };
	const p = parsePlan( vp.progress || '' ); box.append( el( 'div', 'planready-text', p.stages.length ? 'This is the plan. Nothing is built yet.' : 'Nothing is built yet.' ) );
	if ( p.goal ) box.append( el( 'div', 'planready-goal', p.goal ) );
	if ( p.stages.length ) { const ol = el( 'ol' ); for ( const s of p.stages ) { const li = el( 'li', null, s.text ); li.title = s.full; ol.append( li ); } box.append( ol ); }
	if ( p.finish ) box.append( el( 'div', 'planready-done', 'Finished when: ' + p.finish ) );
	const row = el( 'div', 'modecard-foot' ); row.append( go, change ); box.append( row ); log.append( box ); planFolded = true; renderPlan( true ); scrollDown(); // all of it is in the box; the card opens again with the build

}
const PLACEHOLDER = $( 'input' ).placeholder;
function showPlanButton() { const b = $( 'planBtn' ); b.classList.toggle( 'on', planOn() ); b.setAttribute( 'aria-pressed', String( planOn() ) ); b.title = planOn() ? 'Plan first is on: before a big build the model asks you a few questions and shows its plan' : 'Plan first is off: the model starts building right away'; }
$( 'planBtn' ).onclick = () => { settings.planFirst = ! planOn(); persist(); showPlanButton(); addBubble( 'info', planOn() ? 'Plan first is on: before a big build you get a few questions and see the plan.' : 'Plan first is off: the model starts building right away. For one plan, type /plan and your request.' ); };

async function send() {

	if ( agent.busy ) { agent.stop(); return; }
	hideSlash();
	let text = $( 'input' ).value.trim();
	if ( ! text && ! attachments.count ) return;
	if ( ! text ) text = 'Build from the attached reference.';
	$( 'input' ).value = '';
	await takeAttachments( /^\//.test( text ) );
	autosize();
	await refreshMetaHumans();
	await refreshMaterials(); // ComfyUI may have been started or closed since the last message
	const m = text.match( /^\/([\w.-]+)\s*([\s\S]*)$/ );
	$( 'input' ).placeholder = PLACEHOLDER;
	if ( asking?.open && ! m ) return asking.say( text ); // typed instead of tapped
	if ( planReady && ! m ) { closePlanMode(); agent.pendingNotes.push( PLAN_ONLY ); return agent.run( `Change the plan: ${ text }`, { display: text, planOnly: true } ); }
	if ( m ) {

		if ( m[ 1 ] === 'plan' ) { if ( ! m[ 2 ].trim() ) { addBubble( 'info', 'Type what you want after /plan, for example: /plan a small town I can walk through in the evening.' ); return; } if ( ! agent.server?.online ) await probe(); closePlanMode(); return startBuild( m[ 2 ].trim(), {}, true ); }

		const [ , name, rest ] = m;
		if ( name === 'undo' ) return undo();
		if ( name === 'new' ) return newChat();
		if ( name === 'look' ) return quick( 'look' );
		if ( name === 'save' ) return saveScene();
		if ( name === 'continue' ) { if ( ! agent.server?.online ) await probe(); await coreReady; return agent.continueFresh(); }
		await skillsReady;
		const k = skillList.find( ( x ) => x.name === name );
		if ( ! k ) { addBubble( 'err', `No command or guide called /${ name }. Type / to see the list.` ); return; }
		const r = await fetch( '/api/skills/' + encodeURIComponent( name ) ).then( ( x ) => x.json() );
		const guide = `Guide "${ name }" (the user loaded it for you):\n${ r.text }`;
		if ( ! rest.trim() ) {

			agent.pendingNotes.push( guide );
			const b = addBubble( 'skill', '' );
			b.append( icon( 'pi-book' ), el( 'span', null, `Loaded the ${ name } guide. It goes with your next message.` ) );
			return;

		}

		if ( ! agent.server?.online ) await probe();
		await startBuild( `${ guide }\n\nRequest: ${ rest }`, { display: text, about: rest } );
		return;

	}

	if ( ! agent.server?.online ) await probe();
	const own = ownWords( text );
	if ( chatMode === null && isCharacterRequest( own ) ) setMode( 'character' );
	if ( chatMode === null && scultaOn && isPrintRequest( own ) ) setMode( 'print' );
	if ( chatMode === null ) {

		const d = decideMode( own );
		if ( d.action === 'card' ) return showModeCard( text );
		if ( d.action === 'detected' ) { setMode( d.mode ); const going = startBuild( text ); modeNote( `your prompt said "${ d.matched }"` ); await going; return; } // run() shows the user bubble before its first await

	}
	const n0 = agent.log.length, t0 = performance.now();
	await startBuild( text, chatMode === 'character' ? { image: takePendingPicture() || undefined } : {} );
	if ( chatMode === 'character' ) recordPictureBuild( { runs: agent.log.slice( n0 ), server: agent.server, settings, wall_s: + ( ( performance.now() - t0 ) / 1000 ).toFixed( 1 ) } );

}

// ------------------------------------------------------------ attachments
// Documents and pictures for the next message (js/attachments.js): button, drop on the panel, or Ctrl+V.
const pictureRule = async () => ( ( await fetch( '/humanoit/mature' ).then( ( r ) => r.json() ).catch( () => ( {} ) ) ).on ? 'Your own pictures are off while mature mode is on. Objects from the Assets tab still go along.' : '' );
const attachments = createAttachments( { host: document.querySelector( '.composer' ), input: $( 'input' ), button: $( 'attachBtn' ), drop: $( 'panel' ), shrink: shrinkPicture, picturesOff: pictureRule } );

/** Hand the attached files to the next agent.run. In Character mode a picture takes that mode's own picture path. */
async function takeAttachments( keep = false ) {

	if ( keep || ! attachments.count ) return; // a /command keeps them for the message after it
	const list = attachments.take();
	if ( chatMode === 'character' ) {

		const pic = list.find( ( a ) => a.kind === 'image' );
		if ( pic ) await useReference( pic.url ).catch( ( e ) => addBubble( 'err', e.message || 'The picture could not be used.' ) ); // the pane's rules apply (mature mode, picture lock)
		agent.nextAttachments = list.filter( ( a ) => a.kind !== 'image' );

	} else {

		if ( agent.server?.vision === false && list.some( ( a ) => a.kind === 'image' ) ) addBubble( 'info', 'This model does not take pictures, so only the text and documents are sent.' );
		agent.nextAttachments = list.filter( ( a ) => a.kind !== 'image' || agent.server?.vision !== false );

	}
	const b = el( 'div', 'bubble attached' );
	b.append( icon( 'pi-file-import' ), el( 'span', null, 'Attached: ' + list.map( ( a ) => a.name ).join( ', ' ) ) );
	// the pictures that went along, each with a Copy button (as chat pictures have in the ComfyUI panel)
	for ( const a of list ) if ( a.kind === 'image' && ( agent.nextAttachments || [] ).includes( a ) ) { const im = el( 'img', 'attached-pic' ); im.src = a.url; im.alt = a.name; im.title = a.name; b.append( withCopy( im ) ); }
	clearEmpty(); log.append( b );

}

// ------------------------------------------------------------ game modes
// A game build whose prompt names no camera gets a card first (no model call until the pick); a prompt that names
// one gets the mode as a chip. The mode goes into the system prompt (modes.js modeInstructions) and the camera check.

function setMode( id ) {

	chatMode = id;
	vp.game.mode = id && id !== 'scene' && id !== 'character' && id !== 'print' ? id : null;
	syncCharacter( id === 'character', { tools, agent, vp, settings: () => settings } );
	syncPrint( scultaOn && id === 'print', { tools, agent, vp, settings: () => settings } );
	const m = id ? modeById( id ) : null;
	$( 'modeChip' ).hidden = ! m || id === 'scene';
	if ( m ) { $( 'modeName' ).textContent = m.name; $( 'modeIcon' ).className = 'pi ' + m.icon; }
	$( 'modeMenu' ).hidden = true;
	$( 'printTab' )?.classList.toggle( 'on', id === 'print' );
	$( 'charTab' )?.classList.toggle( 'on', id === 'character' ); // the Character button beside the view tabs

}

function modeNote( why ) {

	const m = modeById( chatMode );
	if ( ! m || chatMode === 'scene' ) return;
	const b = el( 'div', 'bubble info' );
	b.append( icon( m.icon ), ' Mode: ', el( 'b', null, m.name ), ` (${ why }). Change it with the chip below.` );
	b.querySelector( '.pi' ).style.color = 'var(--accent)';
	b.querySelector( 'b' ).style.color = 'var(--ink2)';
	// Put it right after the user's message, above the work.
	const users = log.querySelectorAll( '.bubble.user' ), last = users[ users.length - 1 ];
	if ( last ) last.after( b ); else log.append( b );

}

function showModeCard( text ) {

	addBubble( 'user', text );
	const card = el( 'div', 'modecard' );
	const head = el( 'div', 'modecard-head' ), words = el( 'div' );
	words.append( el( 'div', 'modecard-title', 'What kind of game is it?' ),
		el( 'div', 'modecard-sub', 'Your prompt doesn\'t say where the camera goes. Pick one and the model gets that mode\'s guide, a tested camera and controls, and gamepad support.' ) );
	head.append( icon( 'pi-camera' ), words );
	const grid = el( 'div', 'modegrid' ), foot = el( 'div', 'modecard-foot' );
	const pick = async ( id, btn ) => {

		if ( card.classList.contains( 'done' ) ) return;
		card.classList.add( 'done' ); btn.classList.add( 'on' );
		for ( const b of card.querySelectorAll( 'button' ) ) b.disabled = true;
		setMode( id );
		await startBuild( text, { display: '' } );

	};
	for ( const m of ALL_MODES.filter( ( x ) => x.guide ) ) {

		const b = el( 'button', 'mode' ), t = el( 'div' );
		b.dataset.mode = m.id;
		t.append( el( 'b', null, m.name ), el( 'span', null, m.line ) );
		b.append( icon( m.icon ), t );
		b.onclick = () => pick( m.id, b );
		grid.append( b );

	}
	for ( const id of [ 'auto', 'scene' ] ) {

		const m = modeById( id ), b = el( 'button', 'ghost' );
		b.dataset.mode = id;
		b.append( icon( m.icon ), id === 'scene' ? 'Scene only (not a game)' : m.name );
		b.onclick = () => pick( id, b );
		foot.append( b );

	}
	foot.append( el( 'span', 'note', 'Nothing is sent until you pick' ) );
	card.append( head, grid, foot );
	log.append( card );
	scrollDown();
	return card;

}

function buildModeMenu() {

	const menu = $( 'modeMenu' );
	menu.replaceChildren( ...ALL_MODES.filter( ( m ) => m.id !== 'print' || scultaOn ).map( ( m ) => {

		const b = el( 'button', m.id === chatMode ? 'on' : '' );
		b.append( icon( m.icon ), el( 'span', null, m.name ) );
		if ( m.id === chatMode ) b.append( el( 'span', 'spacer' ), icon( 'pi-check' ) );
		b.onclick = () => { const was = chatMode; setMode( m.id ); if ( was !== m.id ) addBubble( 'info', `Mode changed to ${ m.name }. The model gets it with your next message.` ); };
		return b;

	} ) );

}
$( 'modeChip' ).onclick = ( e ) => { e.stopPropagation(); buildModeMenu(); $( 'modeMenu' ).hidden = ! $( 'modeMenu' ).hidden; };
document.addEventListener( 'click', ( e ) => { if ( ! $( 'modeMenu' ).contains( e.target ) ) $( 'modeMenu' ).hidden = true; } );

// ------------------------------------------------------- "/" autocomplete

let slashItems = [], slashSel = 0;
function hideSlash() { $( 'slash' ).hidden = true; slashItems = []; }
function updateSlash() {

	const v = $( 'input' ).value;
	const m = v.match( /^\/([\w.-]*)$/ );
	if ( ! m ) return hideSlash();
	const q = m[ 1 ].toLowerCase();
	// Match the start of the name first, then the start of any word in it (threejs-lighting matches "li").
	const all = [ ...COMMANDS, ...skillList ];
	const starts = all.filter( ( k ) => k.name.toLowerCase().startsWith( q ) );
	const words = all.filter( ( k ) => ! starts.includes( k ) && k.name.toLowerCase().split( /[-_.]/ ).some( ( w ) => w.startsWith( q ) ) );
	slashItems = [ ...starts, ...words ];
	if ( ! slashItems.length ) return hideSlash();
	slashSel = Math.min( slashSel, slashItems.length - 1 );
	const box = $( 'slash' );
	box.replaceChildren( ...slashItems.map( ( k, i ) => {

		const b = el( 'button', i === slashSel ? 'sel' : '' );
		b.append( el( 'b', null, '/' + k.name ), el( 'span', null, k.description ), el( 'span', 'src', k.source === 'command' ? '' : k.source === 'local' ? 'local' : k.source === 'cloudai-x' ? 'reference' : 'guide' ) );
		b.onmousedown = ( e ) => { e.preventDefault(); pickSlash( i ); };
		return b;

	} ) );
	box.hidden = false;
	box.children[ slashSel ]?.scrollIntoView( { block: 'nearest' } );

}

function pickSlash( i ) {

	const k = slashItems[ i ];
	if ( ! k ) return;
	$( 'input' ).value = '/' + k.name + ' ';
	hideSlash();
	$( 'input' ).focus();
	if ( k.source === 'command' ) send();

}

// Model profiles measured on this machine (shared/agent-core/model-profiles.json via /api/profiles).
// Fetched at start-up and again whenever the picker opens, because the file changes after each tune.
let profileData = null;
async function loadProfiles() {

	try { profileData = await ( await fetch( '/api/profiles' ) ).json(); } catch { profileData = null; }
	for ( const p of CTX_PRESETS ) if ( p.id !== 'max' && profileData?.presets_tokens?.[ p.id ] ) p.tokens = profileData.presets_tokens[ p.id ];
	buildSettings( true );
	return profileData;

}

function activeProfile() {

	return ( profileData?.models || [] ).find( ( m ) => m.id === settings.profile && settings.base === `http://127.0.0.1:${ m.port }/v1` ) || null;

}

function buildSettings( rebuildPresets = false ) {

	$( 'thinking' ).checked = settings.thinking;
	$( 'rounds' ).value = settings.rounds;
	$( 'vision' ).checked = settings.vision !== 'off';
	$( 'effects' ).checked = !! settings.effects;
	$( 'printBed' ).value = settings.bed || ''; $( 'printers' ).replaceChildren( ...PRINTERS.map( ( p ) => new Option( p, p ) ) );
	$( 'modelFollowups' ).checked = settings.modelFollowups !== false;
	$( 'saveRuns' ).checked = settings.saveRuns !== false;
	$( 'webgpu' ).checked = settings.webgpu === true;
	$( 'label' ).value = settings.label || '';
	const sel = $( 'ctxPreset' );
	if ( rebuildPresets || ! sel.options.length ) {

		// With a measured profile active, each preset shows its tok/s and the VRAM left for the viewport.
		const prof = activeProfile();
		sel.replaceChildren();
		for ( const p of CTX_PRESETS ) {

			const c = prof?.context?.[ p.id ];
			const extra = c ? ` · ${ c.tok_s } tok/s · ${ c.viewport_free_gb } GB for the viewport` : prof ? ' · not measured' : '';
			sel.append( new Option( p.label + ( p.id === 'auto' ? ' (the server\'s window)' : Number.isFinite( p.tokens ) ? ` (${ Math.round( p.tokens / 1024 ) }K)` : ' (server, no cap)' ) + ( p.id === 'auto' ? '' : extra ), p.id ) );

		}

	}

	sel.value = CTX_PRESETS.some( ( p ) => p.id === settings.contextPreset ) ? settings.contextPreset : 'auto';
	const b = contextBudget( settings.contextPreset, agent?.server?.ctx || 0 ), k = ( n ) => Math.round( n / 1024 ) + 'K', ctx = agent?.server?.ctx || 0;
	$( 'ctxNote' ).textContent = [ ctx ? `server window ${ k( ctx ) }` : 'server window not reported', b ? `using ${ k( b ) }, compacts at ${ k( b * 0.75 ) }` : '' ].filter( Boolean ).join( ' · ' );

}

// Mature mode (18+): one switch for the whole panel, behind the consent card (js/mature.js). The server keeps it.
onMature( ( m ) => {

	$( 'maturePill' ).textContent = m.on ? 'on' : 'off'; $( 'maturePill' ).classList.toggle( 'on', m.on );
	$( 'matureBtn' ).textContent = m.on ? 'Turn off' : 'Turn on…';
	$( 'matureNote' ).textContent = matureNote( m );
	$( 'matureBadge' ).hidden = ! m.on;

} );
$( 'matureBtn' ).onclick = async () => { if ( matureState.on ) await setMature( false ); else await matureConsent(); };
refreshMature().then( ( m ) => { if ( m.ask ) matureConsent( true ); } ); // agreed to for Character mode only, before 0.5.0: ask once more
$( 'thinking' ).onchange = () => { settings.thinking = $( 'thinking' ).checked; persist(); refreshChip(); };
$( 'rounds' ).onchange = () => { settings.rounds = Math.max( 1, + $( 'rounds' ).value || 30 ); persist(); };
$( 'vision' ).onchange = () => { settings.vision = $( 'vision' ).checked ? 'auto' : 'off'; persist(); };
$( 'modelFollowups' ).onchange = () => { settings.modelFollowups = $( 'modelFollowups' ).checked; persist(); };
// Asset folders (assets.mjs): the user's own models, animation downloads and sound libraries, one folder per line.
const showAssetFolders = () => fetch( '/api/assets' ).then( ( r ) => r.json() ).then( ( s ) => { if ( document.activeElement !== $( 'assetFolders' ) ) $( 'assetFolders' ).value = ( s.saved || [] ).join( '\n' ); $( 'assetNote' ).textContent = `${ s.folders } folder${ s.folders === 1 ? '' : 's' } searched${ s.online ? ', plus free online libraries' : '' }.${ s.metahumans ? ` ${ s.metahumans } MetaHumans found.` : '' }${ s.looks ? ` ${ s.looks } looks found (${ s.look_models.toLocaleString( 'en-US' ) } models): the model picks one before it searches.` : '' }`; refreshMetaHumans( s ); } ).catch( () => {} );
showAssetFolders();
$( 'assetFolders' ).onchange = () => fetch( '/api/assets/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { folders: $( 'assetFolders' ).value.split( /\r?\n/ ) } ) } ).then( ( r ) => r.json() ).then( ( r ) => showAssetFolders().then( () => { if ( r.not_found ) $( 'assetNote' ).textContent += ` ${ r.not_found } not found.`; } ) ).catch( () => {} );
$( 'scultaOn' ).onchange = () => { settings.sculta = $( 'scultaOn' ).checked; persist(); refreshSculta(); };
$( 'printBed' ).onchange = () => { settings.bed = $( 'printBed' ).value.trim(); persist(); };
$( 'scultaPath' ).onchange = async () => { await fetch( '/api/sculta/path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { path: $( 'scultaPath' ).value.trim() } ) } ).then( ( r ) => r.json() ).then( ( r ) => { if ( r.error ) $( 'scultaNote' ).textContent = r.error; else refreshSculta(); } ).catch( () => {} ); };
$( 'materialsOn' ).onchange = () => { settings.materials = $( 'materialsOn' ).checked; persist(); refreshMaterials(); };
$( 'androidOn' ).onchange = () => fetch( '/api/android/allow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { on: $( 'androidOn' ).checked } ) } ).then( () => refreshSculta() ).then( () => refreshAndroid() ).catch( () => {} );
$( 'saveRuns' ).onchange = () => { settings.saveRuns = $( 'saveRuns' ).checked; persist(); };
$( 'webgpu' ).onchange = () => { settings.webgpu = $( 'webgpu' ).checked; persist(); };
$( 'effects' ).onchange = () => { settings.effects = $( 'effects' ).checked; settings.stepDelay = settings.effects ? 250 : 0; applyEffects(); persist(); };
$( 'ctxPreset' ).onchange = () => { settings.contextPreset = $( 'ctxPreset' ).value; settings.contextChosen = true; persist(); buildSettings(); };
$( 'label' ).onchange = () => { settings.label = $( 'label' ).value.trim(); persist(); refreshChip(); if ( log.querySelector( '.empty' ) ) showEmpty(); };
const picker = createPicker( {
	host: document.querySelector( '.composer' ), anchor: $( 'modelChip' ), settings, persist, profiles: () => profileData,
	onSelect: () => { demo = null; settings.label = ''; buildSettings( true ); agent.server = null; probe(); },
} );

loadProfiles();
$( 'modelChip' ).addEventListener( 'click', () => loadProfiles() );
const toggleSettings = () => { $( 'settings' ).hidden = ! $( 'settings' ).hidden; $( 'about' ).hidden = true; if ( ! $( 'settings' ).hidden ) buildSettings(); }; // fresh numbers: the server's window is known only after the probe
$( 'aboutBtn' ).onclick = () => { $( 'about' ).hidden = ! $( 'about' ).hidden; $( 'settings' ).hidden = true; };
$( 'status' ).onclick = toggleSettings;
document.addEventListener( 'pointerdown', ( e ) => {

	if ( ! $( 'settings' ).hidden && ! e.target.closest( '#settings, #status' ) ) $( 'settings' ).hidden = true;
	if ( ! $( 'about' ).hidden && ! e.target.closest( '#about, #aboutBtn' ) ) $( 'about' ).hidden = true;

} );

$( 'send' ).onclick = send;
$( 'input' ).addEventListener( 'input', () => { autosize(); slashSel = 0; skillsReady.then( updateSlash ); } );
$( 'input' ).addEventListener( 'keydown', ( e ) => {

	if ( slashItems.length && ! $( 'slash' ).hidden ) {

		if ( e.key === 'ArrowDown' || e.key === 'ArrowUp' ) { e.preventDefault(); slashSel = ( slashSel + ( e.key === 'ArrowDown' ? 1 : slashItems.length - 1 ) ) % slashItems.length; updateSlash(); return; }
		if ( e.key === 'Tab' || ( e.key === 'Enter' && ! e.shiftKey ) ) { e.preventDefault(); pickSlash( slashSel ); return; }
		if ( e.key === 'Escape' ) { hideSlash(); return; }

	}

	if ( e.key === 'Enter' && ! e.shiftKey ) { e.preventDefault(); send(); }

} );
$( 'input' ).addEventListener( 'blur', () => setTimeout( hideSlash, 100 ) );
$( 'newChat' ).onclick = newChat;

async function quick( name, args = {} ) {

	const t = tools.find( ( x ) => x.name === name );
	const h = toolStart( t, args, name );
	try { const out = await t.run( args ); toolEnd( h, { ok: true, text: out.text, image: out.image } ); } catch ( e ) { toolEnd( h, { ok: false, text: e.message } ); }

}

$( 'qaScene' ).onclick = () => quick( 'get_scene' );
$( 'qaLook' ).onclick = () => quick( 'look' );
$( 'qaUndo' ).onclick = undo;
function syncPlay() {

	const b = $( 'playBtn' ), on = vp.game.playing;
	b.classList.toggle( 'playing', on );
	b.replaceChildren( icon( on ? 'pi-stop' : 'pi-play' ), el( 'span', null, on ? 'Stop' : 'Play' ) );

}

$( 'playBtn' ).onclick = () => { vp.play( ! vp.game.playing ); syncPlay(); if ( vp.game.playing ) vp.renderer.domElement.focus?.(); };
setInterval( syncPlay, 400 );
$( 'exportBtn' ).onclick = () => quick( 'game', { action: 'export', title: 'my three.js scene' } );

// HUD: object count, three.js and panel version (from the server, so an old build says so on screen).
let panelVersion = '';
fetch( '/api/health' ).then( ( r ) => r.json() ).then( ( h ) => { panelVersion = h.version || ''; } ).catch( () => {} );
setInterval( () => {

	renderPlan(); // also after undo, /continue or a new chat
	const n = sceneSummary( vp, 0 ).count;
	$( 'hud' ).textContent = `${ n } object${ n === 1 ? '' : 's' } · three.js r${ vp.THREE.REVISION }${ vp.gpu ? ' · WebGPU (experimental)' : '' }${ panelVersion ? ' · panel ' + panelVersion : '' }`;

}, 500 );

// "Waiting for the GPU": shown while another job holds this PC's shared GPU lock (shared/agent-core gpuLock).
async function checkGpuLock() {

	let g = {};
	try { g = await ( await fetch( '/api/gpulock' ) ).json(); } catch {}
	const box = $( 'gpuWait' );
	box.hidden = ! g.held;
	if ( g.held ) box.textContent = say( 'gpu_wait', { holder: g.holder || '?', since: g.since || '?' } );

}

coreReady.then( checkGpuLock );
setInterval( checkGpuLock, 5000 );

// ----------------------------------------------------------- page API / modes

/** Everything a test needs from a finished run. */
function exportRun() {

	vp.frame();
	return {
		screenshot: vp.capture( { width: 1280, height: 800, type: 'image/png' } ),
		scene: vp.toJSON(),
		summary: sceneSummary( vp, 1000 ),
		log: agent.log,
		messages: agent.messages.map( ( m ) => Array.isArray( m.content ) ? { ...m, content: '(image)' } : m ),
		server: agent.server,
		progress: vp.progress || '',
		context: { preset: settings.contextPreset, budget: contextBudget( settings.contextPreset, agent.server?.ctx || 0 ) },
		settings: { ...settings },
		three: vp.THREE.REVISION,
	};

}

const testPrompts = createTestPrompts( { view: $( 'view' ), agent, vp, settings, setMode, newChat, getMode: () => chatMode, sceneCount: () => sceneSummary( vp, 0 ).count,
	onTesting: ( on ) => { vp.testing = on || params.has( 'job' ); return refreshMetaHumans(); }, onRunStart: () => testPrompts.show( false ) } ); // watch the build in the viewport; come back to Test prompts for the numbers

// The Assets tab. What the user adds there goes through the same add_asset as the model's, into free ground near where
// they look, can be undone, and the model hears about it with the next message.
async function placeAsset( item, { height } = {} ) {

	const run = async ( name, args ) => JSON.parse( ( await tools.find( ( t ) => t.name === name ).run( args ) ).text );
	undoStack.push( vp.snapshot() ); if ( undoStack.length > 20 ) undoStack.shift(); $( 'qaUndo' ).disabled = false;
	const c = vp.controls.target, others = vp.contentRoots().map( ( o ) => boxOf( vp.THREE, o ) ).filter( ( b ) => b && ! b.isEmpty() && b.max.y - b.min.y > 0.25 );
	const base = item.name.replace( /^[^:]{2,30}: (?=\S)/, '' ).slice( 0, 48 ).trim() || 'Model'; let name = base; for ( let i = 2; vp.scene.getObjectByName( name ); i ++ ) name = `${ base } ${ i }`; // the same model again is welcome
	let r; try { r = await run( 'add_asset', { id: item.id, name, position: [ c.x, 0, c.z ], ...( height ? { height } : {} ) } ); } catch ( e ) { undoStack.pop(); $( 'qaUndo' ).disabled = ! undoStack.length; throw e; }
	const o = vp.scene.getObjectByName( r.added );
	if ( o && others.length ) { // the nearest free spot, ring by ring

		const b = boxOf( vp.THREE, o ), w = Math.max( b.max.x - b.min.x, b.max.z - b.min.z ), step = Math.max( 0.5, w * 0.6 ), at = o.position.clone();
		const free = ( dx, dz ) => { const t = b.clone().translate( at.clone().set( dx, 0, dz ) ).expandByScalar( 0.1 ); return ! others.some( ( x ) => x.intersectsBox( t ) && ! x.containsBox( t ) ); };
		search: for ( let ring = 0; ring < 14; ring ++ ) for ( let i = 0; i < Math.max( 1, ring * 6 ); i ++ ) { const a = i / Math.max( 1, ring * 6 ) * Math.PI * 2, dx = Math.sin( a ) * ring * step, dz = Math.cos( a ) * ring * step; if ( free( dx, dz ) ) { o.position.set( at.x + dx, at.y, at.z + dz ); break search; } }

	}
	if ( item.sex ) await run( 'play_animation', { character: r.added, clip: `moves:${ item.sex === 'woman' ? 'f' : 'm' }-idle-breathe-02` } ).catch( () => {} ); // not standing there with the arms out
	agent.pendingNotes.push( `The user added "${ r.added }" to the scene from the Assets tab. Keep it.` );
	return r;

}
const library = createLibrary( { pages: testPrompts, place: placeAsset, busy: () => agent.busy, share: async ( text, picture, asset = '' ) => { // several can be shared, one after the other, into one message

	const t = $( 'input' ), old = t.value.trimEnd(); t.value = ( old.startsWith( 'Use "' ) ? `${ old } and ${ text.slice( 4 ) }` : old ? `${ old }\n${ text }` : text ) + ' '; if ( picture ) await attachments.add( [ picture ], { asset } ); t.focus(); t.setSelectionRange( t.value.length, t.value.length ); autosize();

} } );
window.panel = { library, refreshSculta, refreshMaterials, refreshMetaHumans, testPrompts, attachments, settings, setMode, agent, vp, tools, run: ( t ) => agent.run( t ), probe, export: exportRun, undo, skills: () => skillList, system: () => buildSystem( skillList ) };

buildSettings();
showPlanButton();
refreshChip();
showEmpty();
if ( params.get( 'mode' ) && modeById( params.get( 'mode' ) ) && ! params.has( 'job' ) ) setMode( params.get( 'mode' ) ); // e.g. ?mode=character from a launcher

if ( params.get( 'mock' ) === 'picker' ) {

	setStatus( 'connected', 'connected' );
	settings.recents = [ { model: settings.model || 'qwen4-35b-a3b-custom-qwen4-sc117-abl', provider: 'local8080' } ];
	probe().then( () => picker.open() );

} else if ( params.get( 'mock' ) === 'empty' ) {

	setStatus( 'connected', 'connected' );
	agent.server = { online: true, model: 'Qwen4 35B-A3B', ctx: 65536, vision: true };
	refreshChip(); showEmpty();

} else if ( params.get( 'mock' ) === '1' ) {

	import( './mock.js' ).then( ( m ) => m.runMock( { vp, tools, addBubble, toolStart, toolEnd, setStatus, setContext, refreshChip, $ } ) );

} else if ( params.has( 'job' ) ) {

	// Headless harness: fetch the job, build, post the results back to the server.
	( async () => {

		const id = params.get( 'job' );
		const job = await fetch( '/api/job/' + encodeURIComponent( id ) ).then( ( r ) => r.json() );
		const demo = job.settings?.demo;
		Object.assign( settings, { effects: !! demo, stepDelay: demo ? 300 : 0 }, job.settings || {} );
		setMode( job.settings?.mode || 'auto' ); // headless: never wait on the mode card
		applyEffects();
		buildSettings();
		await skillsReady;
		await coreReady;
		agent.reset();
		await probe();
		let run = null, error = null;
		const wait = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
		if ( ! agent.server?.online ) error = 'backend offline: ' + settings.base;
		else {

			try {

				if ( demo ) {

					// For recordings: show the empty panel, type the prompt, send it like a user would.
					await wait( demo.introMs ?? 2500 );
					const t = $( 'input' );
					t.focus();
					for ( const ch of job.descriptor ) { t.value += ch; autosize(); await wait( demo.typeMs ?? 28 ); }
					await wait( 600 );
					t.value = '';
					autosize();
					run = await agent.run( job.descriptor );
					vp.frame( undefined, { smooth: true } );
					vp.controls.autoRotate = true;
					vp.controls.autoRotateSpeed = 1.2;
					await wait( demo.outroMs ?? 6000 );

				} else if ( job.settings?.image ) {

					await useReference( job.settings.image ); // refused (throws) in mature mode
					const t0 = performance.now(), n0 = agent.log.length;
					run = await agent.run( job.descriptor, { image: takePendingPicture() } );
					await recordPictureBuild( { runs: agent.log.slice( n0 ), server: agent.server, settings, wall_s: + ( ( performance.now() - t0 ) / 1000 ).toFixed( 1 ) } );

				} else run = await agent.run( job.descriptor );

			} catch ( e ) { error = String( e.stack || e ); }

		}

		const out = { id, ok: !! run?.ok && ! error, error, ...exportRun() };
		await fetch( '/api/result/' + encodeURIComponent( id ), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( out ) } );
		document.title = 'DONE ' + id;

	} )();

} else {

	checking = true;
	showEmpty();
	connectOrSetup();

}
