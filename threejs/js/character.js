// Character mode: the model shapes one adult character in Humanoit (https://github.com/azakhary/humanoit, MIT
// code), a separate browser editor on this computer, through Humanoit's own MCP server (see humanoit.mjs).
// The user watches each step in the Humanoit pane beside the scene: a picture Humanoit renders after every
// change (Humanoit's page cannot be put in a frame; the desktop app shows the editor itself in its own view). At the end the character is
// exported, slimmed for games and dropped into the three.js scene, optionally walking.
//
// Nothing of Humanoit is shipped here. Its character assets come from Epic Games: the user installs Humanoit,
// accepts those terms in the editor, and the exports stay on their computer.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { slimGLB, countTris } from './character-slim.js';
import { drawnFrames } from './frames.js';
import { loadClip, retarget, bakeWalk } from './character-walk.js';

export const CHARACTER_MODE = { id: 'character', name: 'Character (Humanoit)', icon: 'pi-user-edit', line: 'Shape a realistic adult character in the Humanoit editor, then bring it into the scene.' };
const WORDS = /\b(humanoit|metahuman|character (creator|editor|builder)|(create|make|build|design|sculpt) (me )?(a|an|one|my) ([\w-]+ ){0,3}(character|person|human|woman|man|hero|heroine|npc)\b)/i;
export const isCharacterRequest = ( t ) => WORDS.test( String( t || '' ) );
// The desktop app shows the editor itself (threejs-desktop/humanoit-view.mjs); in a plain browser this is undefined.
const desk = () => window.panelDesktop?.humanoit;
export const EDITOR_URL = 'https://humanoit.dev/editor'; // Humanoit 1.2: the hosted editor; a local checkout needs the creator's private preview files

// Build from my picture / mature mode, as the server reports them (the server enforces both; this only shows them).
export const charState = { mature: false, reference: null, referenceUrl: null, pending: null };
/** Tags for the run record: mature runs are never shareable; a picture build keeps its reference for Compare. */
export const characterRunTags = () => charState.mature ? { mature: true } : charState.referenceUrl ? { reference: charState.referenceUrl } : {};
/** Register a reference picture with the server (refused in mature mode) and queue it for the next request. */
export async function useReference( dataUrl ) {

	const pic = await shrinkPicture( dataUrl );
	const r = await post( '/humanoit/reference', { image: pic } );
	if ( ! r.ok ) throw new Error( r.error );
	Object.assign( charState, { reference: pic, referenceUrl: r.url, pending: pic } );
	return r;

}
/** The picture to send with the next request (once). */
export function takePendingPicture() { const p = charState.pending; charState.pending = null; pane?.setPending( null ); return p; }

export function characterInstructions( mode ) {

	if ( mode !== 'character' ) return '';
	const extra = [];
	if ( charState.reference ) extra.push(
		'Build from the user\'s picture: the request comes with a reference picture. Build the character BY EYE from it: build, height, body shape, face shape in broad strokes, hair (cut and colour), outfit pieces and colours, realistic or anime look. Name in your progress note what you take from the picture.',
		'Order for a picture build (biggest visible wins first): 1) body height, build and masculine/feminine in ONE character_shape call; 2) hair style and colour (character_hair, character_colors); 3) outfit pieces and their colours (character_outfit, character_colors), choosing the closest Humanoit pieces; 4) skin tone; 5) the face LAST, at most two character_shape calls. Humanoit\'s face sliders change the picture only a little (even -100 to +100 cheek fullness is subtle), so never spend rounds re-pushing the same face slider.',
		'After each stage call character_look once: it returns the reference picture on the left and Humanoit\'s capture on the right. Name the biggest difference and fix it. Stop after about 8 comparisons, or when they match well enough, and say what still differs (for example armour or a cloak Humanoit does not have).',
		'This is for the user\'s own characters and art. It is never to copy a real person from a photo: if the picture looks like a photo of a real person, make an original character only loosely inspired by it (hair, build, outfit) and say so.' );
	if ( charState.mature ) extra.push(
		'Mature mode is ON (the user confirmed they are 18 or older). Read the "character-mature" guide first and follow it. Clothes may be removed and the breast and glute shape sliders are open. Mature characters are built from the text description only: there is no reference picture.' );
	return [
		'Character mode: you build ONE adult human character in the Humanoit editor, a separate app on this computer, with the character_* tools. The user watches each step as a picture in the Humanoit pane.',
		'Start with character_status. If it is not connected, tell the user in one sentence to pair Humanoit in the pane on the right, and stop.',
		'Guides (load with the skill tool, one at a time, only the ones this character needs): for a NEW character read "humanoit-wizard" first: it gives Humanoit\'s own order of work (brief, body, head, hair, clothing, assemble, result) and the review loop after every part (look, compare with the brief, adjust). Then the part guide when you reach that part or when something looks wrong: humanoit-body, humanoit-face, humanoit-hair, humanoit-clothing, humanoit-hands, humanoit-feet, humanoit-smoothing; humanoit-fitting to match a description or a drawing and to judge the result; humanoit-stylization and humanoit-anime for a drawn look. If the user names a ready-made style (everyday, athletic, rugged outdoors, elderly, stylised), "character-styles" has its slider values and clothes; if they describe their own character, write the brief yourself and do not fall back to a ready-made style.',
		'Work in small batches, one body area at a time, in the wizard guide\'s order, with the body shaped before anything is worn. Each character_shape call returns a picture: check it against your brief before the next batch, and use character_measure for sizes.',
		'Adults only: never a child or teen look, never the likeness of a real, identifiable person (no celebrities, no one from a photo). If asked, refuse in one sentence and offer an original character.',
		'Dress the character with character_outfit and pick a cut with character_hair, using the pieces the guide names for the style; then colour them with character_colors. Characters stay clothed: only accessories are ever removed.',
		...extra,
		'Never save or open projects on your own. Export only when the user asks to bring the character into the scene: then call character_export (walk: true if they want to see it move) and say in one or two sentences what you made, with the file size and frame rate it reports. Otherwise end by describing the character and offering to bring it into the scene.',
	].join( ' ' );

}

// ------------------------------------------------------------------ the link to Humanoit (via the panel server)

async function post( path, body ) {

	return fetch( path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body || {} ) } ).then( ( r ) => r.json() );

}

let linkSeen = false;

async function hcall( name, args ) {

	const r = await post( '/humanoit/call', { name, args } );
	if ( r.ok && ! linkSeen ) { linkSeen = true; pane?.setStatus(); } // the server may have paired on its own (HUMANOIT_PAIR_FILE)
	if ( ! r.ok ) {
		linkSeen = false;

		const msg = typeof r.data === 'string' ? r.data : JSON.stringify( r.data );
		if ( /pair|disconnect|Enable MCP|Companion/i.test( msg ) ) pane?.setStatus();
		throw new Error( `Humanoit: ${ msg }${ /pair|Enable MCP|disconnect/i.test( msg ) ? ' Ask the user to pair again in the Humanoit pane (Settings > AI assistant (MCP) > Enable MCP > Copy instructions, then paste).' : '' }` );

	}
	return r;

}

// Sliders the style guide uses, shown when the model asks for sliders without a search.
const CURATED = [
	'body.28', 'body.29', 'body.27', 'body.0', 'body.21', 'body.4', 'body.7', 'body.17', 'body.11', 'sculpt.posture', 'sculpt.taper', 'sculpt.deltoid', 'head.scale',
	'face.faceWidth', 'face.jawWidth', 'face.chinLength', 'face.chinDepth', 'face.cheekbone', 'face.cheekVolume', 'face.browHeight', 'face.browDepth', 'face.eyeSize', 'face.eyeTilt',
	'face.noseWidth', 'face.noseLength', 'face.bridge', 'face.mouthWidth', 'face.upperLip', 'face.lowerLip', 'face.earSize',
	'skin.skinMelanin', 'skin.skinPheo', 'skin.skinWarmth', 'skin.skinOlive', 'skin.skinSaturation', 'skin.skinFreckles', 'skin.skinLines', 'skin.skinDry', 'skin.skinSun', 'skin.skinSpots', 'skin.skinRoughness', 'skin.skinSweat',
	'appearance.browDensity', 'appearance.lipTint', 'expression.smile',
];

// Adults only, enforced here and not just in the guide: these sliders can push a face or body towards a child.
const ADULT = {
	'body.0': { min: 155, why: 'height stays adult (155 cm or more)' },
	'head.scale': { max: 1.05, why: 'head size stays adult' },
	'sculpt.head': { max: 15, why: 'head size stays adult' },
	'face.eyeSize': { max: 30, why: 'eye size stays adult' },
};
const BLOCKED_NORMAL = /^(digits|foot|activation|breasts|glutes|offset|identity|anatomy)\./; // reachable through Humanoit itself, not offered here
const MATURE_ADULT = {
	'body.0': { min: 160, why: 'mature mode: height stays 160 cm or more' },
	'head.scale': { max: 1.0, why: 'mature mode: head size stays adult' },
	'sculpt.head': { max: 0, why: 'mature mode: head size stays adult' },
	'face.eyeSize': { max: 10, why: 'mature mode: eye size stays adult' },
};
// Same lists as the server (humanoit.mjs), which enforces them; these only give friendly messages.
const BLOCKED = { test: ( id ) => ( charState.mature ? /^(digits|foot|activation|offset|identity|anatomy)\./ : BLOCKED_NORMAL ).test( id ) };

const known = new Map(); // id -> { label, value, min, max, unit, readOnly }, from the last read

function remember( list ) {

	for ( const c of list ) known.set( c.id, c );

}

async function readControls( ids ) {

	const out = [];
	for ( let i = 0; i < ids.length; i += 100 ) {

		const r = await hcall( 'humanoit_list_controls', { ids: ids.slice( i, i + 100 ), limit: 128 } );
		out.push( ...r.data.controls );

	}
	remember( out );
	return out;

}

const short = ( c ) => ( { id: c.id, label: c.label, value: + c.value.toFixed( 2 ), min: + c.min.toFixed( 2 ), max: + c.max.toFixed( 2 ), ...( c.unit ? { unit: c.unit } : {} ), ...( c.readOnly ? { locked: true } : {} ) } );

/** Turn the model's labels ("Muscularity") into ids, using the last read or a search. */
async function resolveId( key ) {

	if ( known.has( key ) || /^[a-z]+\.[\w.]+$/.test( key ) ) return key;
	const want = String( key ).toLowerCase();
	for ( const c of known.values() ) if ( c.label.toLowerCase() === want ) return c.id;
	const r = await hcall( 'humanoit_list_controls', { query: key, limit: 5 } );
	remember( r.data.controls );
	const hit = r.data.controls.find( ( c ) => c.label.toLowerCase() === want ) || r.data.controls[ 0 ];
	if ( ! hit ) throw new Error( `No slider called "${ key }". Use character_sliders to search.` );
	return hit.id;

}

// ------------------------------------------------------------------ the pane

let pane = null;

const CSS = `
.charpane { width: 34%; min-width: 300px; max-width: 520px; flex: none; display: flex; flex-direction: column; border-left: 1px solid var(--line); background: var(--base); color: var(--ink2); font-size: 13px; }
.charpane[hidden], .charpane [hidden] { display: none !important; } /* inline display:flex would beat the hidden attribute */
.charpane .ch-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--line); }
.charpane .ch-head b { color: var(--ink); font-weight: 600; }
.charpane .ch-dot { width: 8px; height: 8px; border-radius: 50%; background: #e5a50a; }
.charpane .ch-dot.on { background: #3fb950; }
.charpane .ch-body { flex: 1; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.charpane .ch-shot { width: 100%; border-radius: 10px; background: #202024; aspect-ratio: 4 / 5; object-fit: contain; }
.charpane .ch-cap { color: var(--muted); }
.charpane textarea, .charpane input { width: 100%; box-sizing: border-box; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; padding: 8px; font: inherit; }
.charpane textarea { min-height: 70px; resize: vertical; }
.charpane button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 8px; padding: 6px 12px; cursor: pointer; font: inherit; }
.charpane button.primary { border-color: var(--accent); color: var(--accent); background: var(--tint); }
.charpane .ch-note { color: var(--muted); font-size: 12px; line-height: 1.45; }
.charpane .ch-row { display: flex; gap: 8px; align-items: center; }
.charpane a { color: var(--accent); }
.charpane .ch-sec { border-top: 1px solid var(--line); padding-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.charpane .ch-sec b { color: var(--ink); }
.charpane .ch-setup { color: var(--ink2); line-height: 1.5; }
.charpane .ch-setup-title { color: var(--ink); font-weight: 600; font-size: 15px; margin-bottom: 4px; }
.charpane .ch-setup .setup-steps { margin: 10px 0 2px; }
.charpane .ch-thumb { max-width: 120px; max-height: 150px; border-radius: 6px; }
.charpane .ch-pill { font-size: 11px; padding: 1px 8px; border-radius: 10px; border: 1px solid var(--line); }
.charpane .ch-pill.on { border-color: #d29922; color: #d29922; }
/* Desktop app: the editor covers the viewport under the view tabs; .ch-stage marks where the app places it. */
.charpane.embed { position: absolute; inset: 0; width: auto; max-width: none; border-left: 0; z-index: 2; }
.charpane.embed .ch-head { margin-top: 50px; border-top: 1px solid var(--line); padding: 8px 12px; min-width: 0; }
.charpane.embed .ch-state { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.charpane.embed .ch-head button { white-space: nowrap; flex: none; }
.charpane.embed .ch-head button.on { border-color: var(--accent); color: var(--accent); }
.charpane.embed button:disabled { opacity: .45; cursor: default; }
.charpane .ch-main { flex: 1; min-height: 0; display: flex; }
.charpane.embed .ch-body { flex: none; width: 300px; box-sizing: border-box; border-left: 1px solid var(--line); }
.charpane .ch-stage { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 24px; box-sizing: border-box; line-height: 1.5; }
.charpane .ch-stage > div { max-width: 420px; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.charpane.embed .ch-body { scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
.charpane.embed.peek { bottom: auto; }
.charpane.embed.peek .ch-main { display: none; }
.ch-modal { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; z-index: 50; }
.ch-modal .box { width: min(520px, 92vw); background: var(--base); color: var(--ink2); border: 1px solid var(--line); border-radius: 12px; padding: 20px; display: flex; flex-direction: column; gap: 12px; font-size: 13px; line-height: 1.5; }
.ch-modal h3 { margin: 0; color: var(--ink); font-size: 16px; }
.ch-modal ul { margin: 0; padding-left: 18px; }
.ch-modal label { display: flex; gap: 8px; align-items: flex-start; color: var(--ink); }
.ch-modal .row { display: flex; gap: 8px; justify-content: flex-end; }
.ch-modal button { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 8px; padding: 6px 14px; cursor: pointer; font: inherit; }
.ch-modal button.primary { border-color: #d29922; color: #d29922; }
.ch-modal button:disabled { opacity: .45; cursor: default; }
`;

function el( tag, cls, text ) {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( text != null ) e.textContent = text;
	return e;

}

function makePane( settings = () => ( {} ) ) {

	const style = el( 'style' ); style.textContent = CSS; document.head.append( style );
	const root = el( 'aside', 'charpane' ); root.id = 'charPane'; root.hidden = true;
	const dot = el( 'span', 'ch-dot' ), title = el( 'b', null, 'Humanoit' ), state = el( 'span', 'ch-note', 'not connected' );
	const open = el( 'a', null, 'Open the editor' ); open.href = EDITOR_URL; open.target = '_blank'; open.rel = 'noopener';
	const head = el( 'div', 'ch-head' ); head.append( dot, title, state, el( 'span', 'spacer' ), open );
	head.querySelector( '.spacer' ).style.flex = '1';
	const img = el( 'img', 'ch-shot' ); img.alt = 'The latest picture from Humanoit'; img.hidden = true;
	const cap = el( 'div', 'ch-cap', '' );
	// Pairing
	const pair = el( 'div' ); pair.style.cssText = 'display:flex;flex-direction:column;gap:8px';
	// Not set up yet: what to install and where, in the first-run screen's style (panel.css .setup-*).
	const setup = el( 'div', 'ch-setup' );
	const steps = el( 'ol', 'setup-steps' );
	const s1 = el( 'li', null, 'Open the Humanoit editor and install its Companion on this PC. In the editor: Settings > Integrations > Companion.' );
	const links = el( 'div', 'setup-links' ), get = el( 'a', 'setup-btn setup-link' );
	get.append( el( 'i', 'pi pi-external-link' ), el( 'span', null, 'Open humanoit.dev/editor' ) ); get.href = EDITOR_URL; get.target = '_blank'; get.rel = 'noopener';
	links.append( get ); s1.append( links );
	steps.append( s1,
		el( 'li', null, 'In Humanoit, start a New Project. Then open Settings > AI assistant (MCP), turn on the three Allow switches, click Enable MCP, then Copy instructions.' ),
		el( 'li', null, 'Paste the line below and click Pair with Humanoit.' ) );
	setup.append( el( 'div', 'ch-setup-title', 'Set up Humanoit' ), el( 'div', null, 'Humanoit is a separate, free character editor. It is not part of this panel: you install it yourself.' ), steps );
	const line = el( 'textarea' ); line.placeholder = 'Paste the line from Humanoit here';
	const go = el( 'button', 'primary', 'Pair with Humanoit' );
	const err = el( 'div', 'ch-note' );
	pair.append( setup, line, go, err );
	if ( ! desk() ) pair.append( el( 'div', 'ch-note', 'Humanoit runs in its own browser tab. Keep it open beside this panel: this pane shows a picture of the character after every change the model makes.' ) );
	// Projects folder (where Humanoit writes exports)
	const proj = el( 'div' ); proj.style.cssText = 'display:flex;flex-direction:column;gap:6px';
	const dir = el( 'input' ); dir.placeholder = 'Your Humanoit Projects folder, e.g. Documents\\Humanoit Projects in your user folder';
	const setDir = el( 'button', null, 'Use this folder for exports' );
	const dirNote = el( 'div', 'ch-note', desk() ? 'Humanoit saves exports into the Projects folder you choose with its Open button. The panel picks that folder up by itself; you can also type it here.' :
		'Humanoit saves exports into the Projects folder you chose in its Open dialog. Tell the panel the same folder so it can bring the character into the scene.' );
	const dirRow = el( 'div', 'ch-row' ); dirRow.append( setDir );
	proj.append( dirNote, dir, dirRow );
	const legal = el( 'div', 'ch-note' );
	legal.innerHTML = 'Use Humanoit yourself: the hosted editor at <a href="https://humanoit.dev/editor" target="_blank" rel="noopener">humanoit.dev/editor</a> with its Companion, or a checkout from <a href="https://github.com/azakhary/humanoit" target="_blank" rel="noopener">github.com/azakhary/humanoit</a>. Its code is MIT, but its character models, rig and textures come from Epic Games: every export asks you to accept Epic\'s terms in the editor (the panel never accepts them for you). Exports are yours to keep on your computer; this panel does not ship or upload them. Keep the SAFE-Hair photo hair add-on off for anything you share (non-commercial only). Adults only, and never the likeness of a real person.';
	// Build from / describe my picture, and mature mode (the server enforces the rules; this shows them)
	const picSec = el( 'div', 'ch-sec' );
	const buildPic = el( 'button', null, 'Build from my picture…' ), describePic = el( 'button', null, 'Describe my picture…' ), newChar = el( 'button', null, 'New character' );
	const picRow = el( 'div', 'ch-row' ); picRow.append( buildPic, describePic );
	const thumb = el( 'img', 'ch-thumb' ); thumb.hidden = true; thumb.alt = 'Your reference picture';
	const picNote = el( 'div', 'ch-note', 'Build from my picture: the model looks at your picture and builds by eye, comparing every round. For your own characters and art, never a photo of a real person. Describe my picture: the model writes a short, editable description (hair, skin tone, build, outfit...) into the chat box; only that text is used.' );
	picSec.append( el( 'b', null, 'Your picture' ), picRow, thumb, picNote );
	const matSec = el( 'div', 'ch-sec' );
	const matPill = el( 'span', 'ch-pill', 'off' ), matBtn = el( 'button', null, 'Turn on…' );
	const matHead = el( 'div', 'ch-row' ); matHead.append( el( 'b', null, 'Mature mode (18+)' ), matPill, el( 'span', 'spacer' ), matBtn ); matHead.querySelector( '.spacer' ).style.flex = '1';
	const matNote = el( 'div', 'ch-note', 'Off by default. Lets the model shape adult bodies and take clothes off, from a text description only.' );
	const newRow = el( 'div', 'ch-row' ); newRow.append( newChar, el( 'span', 'ch-note', 'after starting a new project in Humanoit' ) );
	matSec.append( matHead, matNote, newRow );
	const body = el( 'div', 'ch-body' ); body.append( img, cap, pair, proj, picSec, matSec, legal );
	root.append( head, body );
	const embed = desk() ? embedEditor( { root, head, body, open, state, setup, line, go, err, pair, proj, img } ) : null;
	if ( ! embed ) document.querySelector( '.app' ).append( root );

	async function setStatus() {

		const s = await fetch( '/humanoit/status' ).then( ( r ) => r.json() ).catch( () => ( {} ) );
		dot.classList.toggle( 'on', !! s.connected );
		if ( s.origin ) open.href = s.origin + '/editor'; // the editor that is actually paired (local 1.1 or humanoit.dev)
		state.textContent = s.connected ? 'connected' : ( s.error ? 'not connected' : 'not connected' );
		pair.hidden = !! s.connected;
		embed?.status( s );
		if ( ! s.connected && s.error ) err.textContent = s.error;
		if ( s.projects && ! dir.value ) dir.value = s.projects;
		return s;

	}
	async function pairWith( text, auto = false ) {

		go.disabled = true; err.textContent = 'Pairing…';
		const r = await post( '/humanoit/pair', { line: text, auto } ).catch( ( e ) => ( { error: e.message } ) );
		go.disabled = false; line.value = '';
		if ( r.confirm ) {

			// Picked up by the app, and not Humanoit's usual place on this computer: the user decides, once.
			const yes = el( 'button', 'primary', 'Connect' ); yes.id = 'charConfirm';
			yes.onclick = () => pairWith( text );
			err.replaceChildren( el( 'div', null, 'Humanoit asks the panel to start this program: ' + r.confirm.script + '. Connect only if that is your own Humanoit folder.' ), yes );
			pair.hidden = false; embed?.openSide();
			return;

		}
		err.textContent = r.connected ? '' : ( r.error || 'Pairing failed.' );
		await setStatus();
		if ( r.connected ) show( await hcall( 'humanoit_capture', { angle: 'threeQuarter', focus: 'full', width: 640, height: 800 } ).then( ( x ) => x.image ).catch( () => null ), 'Connected. This is the character as it is now.' );

	}
	go.onclick = () => pairWith( line.value );
	embed?.wire( { pairWith, setStatus, setFolder: async ( d ) => { dir.value = d; await setDir.onclick(); await setStatus(); } } );
	setDir.onclick = async () => {

		const r = await post( '/humanoit/projects', { dir: dir.value.trim() } );
		dirNote.textContent = r.ok ? `Exports will be read from ${ r.projects }.` : r.error;

	};
	async function refreshMature() {

		const m = await fetch( '/humanoit/mature' ).then( ( r ) => r.json() ).catch( () => ( {} ) );
		charState.mature = !! m.on;
		matPill.textContent = m.on ? 'on' : 'off'; matPill.classList.toggle( 'on', !! m.on );
		matBtn.textContent = m.on ? 'Turn off' : 'Turn on…';
		buildPic.disabled = !! m.on;
		matNote.textContent = m.on ? `On since ${ new Date( m.confirmed_at ).toLocaleString() }. Pictures are not used, builds can't be shared to the gallery, and exports are marked "mature-".`
			: m.picture_used ? 'Off. This character was built from a picture, so mature mode stays off until you start a new character (New project in Humanoit, then New character here).'
				: 'Off by default. Lets the model shape adult bodies and take clothes off, from a text description only.';
		return m;

	}
	function consent() {

		const wrap = el( 'div', 'ch-modal' ); wrap.id = 'matureConsent';
		const box = el( 'div', 'box' );
		const list = el( 'ul' );
		for ( const t of [
			'Only for adults: you must be 18 or older, and every character stays an adult. Height, head and eye size are held to adult values, and the anime look is off.',
			'Mature characters come from your text description only. Your own pictures are refused while this is on (the model still sees its own scene, and objects from the Assets tab), and a character built from a picture can\'t be switched to mature.',
			'Never the likeness of a real, identifiable person.',
			'The model may shape breasts and glutes and take clothes off. Humanoit\'s body has no explicit anatomy: undressed, it shows Humanoit\'s base layer.',
			'The Assets tab also shows what Sketchfab marks as 18+. Anything that looks young or like a real person is left out.',
			'Mature builds are never shared to the gallery, and exports are marked "mature-". Turn it off here at any time.',
		] ) list.append( el( 'li', null, t ) );
		const lab = el( 'label' ); const box18 = el( 'input' ); box18.type = 'checkbox'; box18.id = 'matureConfirm';
		lab.append( box18, el( 'span', null, 'I am 18 or older, and I want mature content in Character mode on this computer.' ) );
		const cancel = el( 'button', null, 'Cancel' ), ok = el( 'button', 'primary', 'Turn on mature mode' ); ok.disabled = true; ok.id = 'matureOn';
		box18.onchange = () => { ok.disabled = ! box18.checked; };
		const msg = el( 'div', 'ch-note' );
		const row = el( 'div', 'row' ); row.append( cancel, ok );
		box.append( el( 'h3', null, 'Turn on mature mode?' ), list, lab, msg, row );
		wrap.append( box ); document.body.append( wrap );
		cancel.onclick = () => wrap.remove();
		ok.onclick = async () => {

			const r = await post( '/humanoit/mature', { on: true, confirm18: box18.checked } );
			if ( ! r.ok ) { msg.textContent = r.error; return; }
			wrap.remove(); await refreshMature();

		};

	}
	matBtn.onclick = async () => { if ( charState.mature ) { await post( '/humanoit/mature', { on: false } ); await refreshMature(); } else consent(); };
	newChar.onclick = async () => { await post( '/humanoit/new-character', {} ); charState.reference = charState.referenceUrl = charState.pending = null; thumb.hidden = true; await refreshMature(); };
	buildPic.onclick = async () => {

		const raw = await pickFile(); if ( ! raw ) return;
		const pic = await shrinkPicture( raw );
		const r = await post( '/humanoit/reference', { image: pic } );
		if ( ! r.ok ) { picNote.textContent = r.error; return; }
		Object.assign( charState, { reference: pic, referenceUrl: r.url, pending: pic } );
		thumb.src = pic; thumb.hidden = false;
		picNote.textContent = 'Picture ready: it goes with your next message. Say what to build from it (e.g. "build this character").';
		await refreshMature();

	};
	describePic.onclick = async () => {

		const raw = await pickFile(); if ( ! raw ) return;
		describePic.disabled = true; picNote.textContent = 'Describing… (the picture is not kept)';
		const st = settings();
		const r = await post( '/humanoit/describe', { image: await shrinkPicture( raw, 768 ), base: st.base, model: st.model } ).catch( ( e ) => ( { ok: false, error: e.message } ) );
		describePic.disabled = false;
		if ( ! r.ok ) { picNote.textContent = r.error; return; }
		const box = document.getElementById( 'input' ); if ( box ) { box.value = r.text; box.focus(); box.dispatchEvent( new Event( 'input' ) ); }
		picNote.textContent = 'Description is in the chat box: edit it, then send.' + ( r.dropped?.length ? ` Left out: ${ r.dropped.join( ', ' ) }.` : '' );

	};
	function setPending( p ) { if ( ! p ) picNote.textContent = charState.reference ? 'Reference picture in use for this character.' : picNote.textContent; }
	function show( src, text ) {

		if ( embed ) { if ( text ) embed.note( text ); return; } // the editor itself is on screen
		if ( src ) { img.src = src; img.hidden = false; }
		if ( text != null ) cap.textContent = text;

	}
	return { root, show, setStatus, setPending, refreshMature, peek: ( on ) => embed?.peek( on ), wireExport: ( fn ) => embed?.wireExport( fn ),
		visible: ( on ) => { root.hidden = ! on; embed?.visible( on ); if ( on ) { setStatus(); refreshMature(); } } };

}

/**
 * Desktop app only: the real Humanoit editor over the viewport, in the panel's colours. The page draws the bar around
 * it and an empty box (.ch-stage); the app places the editor's own view on that box. That view always paints above
 * the page, so it is taken away whenever a menu, a dialog or another page of the panel covers the box.
 */
function embedEditor( { root, head, body, open, state, setup, line, go, err, pair, proj, img } ) {

	const api = desk(), OPENED = 'threejs-panel-humanoit-embed';
	root.classList.add( 'embed' ); state.classList.add( 'ch-state' );
	open.textContent = 'Open in browser'; img.remove();
	const into = el( 'button', 'primary', 'Bring into scene' ), peekBtn = el( 'button', null, 'Show scene' ), side = el( 'button', null, 'Connect' );
	into.id = 'charInto'; peekBtn.id = 'charPeek'; side.id = 'charSide';
	into.disabled = true; into.title = 'Export this character from Humanoit and put it in the scene';
	head.insertBefore( into, open ); head.insertBefore( peekBtn, open ); head.insertBefore( side, open );
	const main = el( 'div', 'ch-main' ), stage = el( 'div', 'ch-stage' ), box = el( 'div' ); stage.id = 'charStage';
	stage.append( box ); main.append( stage, body ); root.append( main );
	document.getElementById( 'view' ).append( root );

	// The setup steps, with the pasting done by the app
	setup.replaceChildren( el( 'div', 'ch-setup-title', 'Let the model help' ),
		el( 'div', null, 'You can edit by hand right away. To let the model edit too, and to bring characters into the scene, connect once:' ) );
	const steps = el( 'ol', 'setup-steps' );
	for ( const t of [ 'In Humanoit: Settings > Integrations > Companion. Install it if you have not, then click Connect.',
		'Choose Open and pick your Humanoit Projects folder.',
		'Settings > AI assistant (MCP): turn on the three Allow switches, click Enable MCP, then Copy instructions. The panel connects by itself.' ] ) steps.append( el( 'li', null, t ) );
	setup.append( steps );
	line.placeholder = 'Not connecting? Paste the copied line here';

	let on = false, ready = false, started = false, wired = null, exporter = null, connected = false, projects = false, sideOpen = true, last = '', noteT = 0, trying = false;
	const theme = () => { const cs = getComputedStyle( document.documentElement ); return Object.fromEntries( [ 'base', 'surface', 'hover', 'line', 'border', 'blue', 'ink', 'ink2', 'muted', 'accent', 'tint', 'ok', 'error', 'warn' ].map( ( k ) => [ k, cs.getPropertyValue( '--' + k ).trim() ] ) ); };
	const layout = () => { body.hidden = ! sideOpen; side.classList.toggle( 'on', sideOpen ); side.textContent = connected ? 'Options' : 'Connect'; into.disabled = ! ( connected && projects && exporter ) || into.dataset.busy === '1'; };
	function message( ...nodes ) { box.replaceChildren( ...nodes ); }

	function intro() {

		const b = el( 'button', 'primary', 'Open the editor here' ); b.id = 'charOpen';
		b.onclick = () => { localStorage.setItem( OPENED, '1' ); start(); };
		message( el( 'div', 'ch-setup-title', 'Humanoit character editor' ),
			el( 'div', null, 'Humanoit is a separate, free editor by Avetis Zakharyan. The panel opens your own local copy if it is running, otherwise the web page humanoit.dev. Its character files come from Epic Games under their terms.' ), b );

	}
	async function start() {

		started = true;
		message( el( 'div', null, 'Opening Humanoit…' ) );
		const r = await api.open( theme() ).catch( ( e ) => ( { ok: false, error: e.message } ) );
		if ( ! r.ok ) { started = false; failed( r.error ); }
		else if ( r.state !== 'loading' ) loaded( r ); // already open: this page was reloaded around it

	}
	function loaded( d ) {

		if ( d.state !== 'ready' ) return failed( d.error );
		ready = true; open.href = d.origin + '/editor'; message(); place(); resume();

	}
	function failed( why ) {

		ready = false; place();
		const b = el( 'button', null, 'Try again' ); b.id = 'charRetry'; b.onclick = () => { message( el( 'div', null, 'Opening Humanoit…' ) ); if ( started ) api.reload(); else start(); };
		message( el( 'div', null, 'Humanoit did not open' + ( why ? ': ' + why : '.' ) + ' Check your internet connection, or start your local copy.' ), b );

	}
	async function resume() {

		// The editor needs a moment after loading before it answers its assistant again.
		if ( trying || connected ) return;
		const s = await fetch( '/humanoit/status' ).then( ( r ) => r.json() ).catch( () => ( {} ) );
		if ( s.connected || ! s.saved ) return;
		trying = true;
		for ( let i = 0; i < 3 && ! connected; i ++ ) {

			state.textContent = 'reconnecting…';
			const r = await post( '/humanoit/reconnect' ).catch( () => ( {} ) );
			if ( r.connected ) break;
			await new Promise( ( z ) => setTimeout( z, 4000 ) );

		}
		trying = false;
		await wired?.setStatus();

	}
	api.onEvent( ( d ) => {

		if ( d.type === 'state' ) loaded( d );
		else if ( d.type === 'line' ) { if ( ! ( d.again && connected ) ) wired?.pairWith( d.line, true ); }
		else if ( d.type === 'folder' ) wired?.setFolder( d.dir );

	} );

	/** Is anything of the panel drawn over the box? Checked at a grid of points, so every menu and dialog counts. */
	function covered( r ) {

		for ( let i = 0; i <= 4; i ++ ) for ( let j = 0; j <= 4; j ++ ) {

			const hit = document.elementFromPoint( r.left + 3 + ( r.width - 6 ) * i / 4, r.top + 3 + ( r.height - 6 ) * j / 4 );
			if ( hit && ! stage.contains( hit ) ) return true;

		}
		return !! document.querySelector( '.ch-modal, dialog[open]' );

	}
	function place() {

		let rect = null;
		if ( on && ready && ! root.classList.contains( 'peek' ) ) {

			const r = stage.getBoundingClientRect();
			if ( r.width > 40 && r.height > 40 && ! covered( r ) ) rect = { x: r.left, y: r.top, width: r.width, height: r.height };

		}
		const key = JSON.stringify( rect );
		if ( key !== last ) { last = key; api.place( rect ); }

	}
	setInterval( place, 100 );
	new ResizeObserver( place ).observe( stage );

	function peek( v ) { root.classList.toggle( 'peek', v ); peekBtn.textContent = v ? 'Show editor' : 'Show scene'; place(); }
	peekBtn.onclick = () => peek( ! root.classList.contains( 'peek' ) );
	side.onclick = () => { sideOpen = ! sideOpen; layout(); place(); };
	document.getElementById( 'playBtn' )?.addEventListener( 'click', () => { if ( on ) peek( true ); } ); // the game runs in the scene
	into.onclick = async () => {

		into.dataset.busy = '1'; layout(); into.textContent = 'Exporting…';
		try { await exporter( { name: 'character' } ); note( 'The character is in the scene.' ); }
		catch ( e ) { note( e.message, 15000 ); }
		into.textContent = 'Bring into scene'; delete into.dataset.busy; layout();

	};
	function note( t, ms = 6000 ) { state.textContent = t; state.title = t; clearTimeout( noteT ); noteT = setTimeout( () => { state.textContent = connected ? 'connected' : 'not connected'; }, ms ); }
	layout(); intro();
	return {
		note, peek, openSide() { sideOpen = true; layout(); place(); },
		wire: ( w ) => { wired = w; },
		wireExport: ( fn ) => { exporter = fn; layout(); },
		status( s ) { const was = connected; connected = !! s.connected; projects = !! s.projects; proj.hidden = projects; if ( connected && ! was ) sideOpen = false; layout(); },
		visible( v ) { on = v; if ( v && ! started && localStorage.getItem( OPENED ) ) start(); if ( ! v ) peek( false ); place(); },
	};

}

// ------------------------------------------------------------------ pictures

/**
 * A finished picture build goes into the panel's results (Test prompts > Compare) with its reference picture, so
 * the reference and the result can be looked at side by side. Mature runs never have a reference, so never land here.
 */
export async function recordPictureBuild( { runs, server, settings, wall_s } ) {

	if ( ! charState.referenceUrl || charState.mature || ! runs.length ) return;
	const { runMetrics } = await import( './run-metrics.js' );
	const m = runMetrics( { runs, server, settings, wall_s, ok: runs.every( ( r ) => r.ok ) } );
	const thumb = await hcall( 'humanoit_capture', { angle: 'threeQuarter', focus: 'full', width: 640, height: 800 } ).then( ( r ) => r.image ).catch( () => null );
	const steps = runs.flatMap( ( r ) => r.rounds || [] ).flatMap( ( rd ) => rd.tools || [] ).slice( 0, 200 ).map( ( t ) => ( { name: t.name, bad: /^\s*\{?"?error/i.test( t.result || '' ) } ) );
	await fetch( '/api/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( {
		prompt_id: 'character-picture', title: 'Build from my picture: ' + String( runs[ 0 ].request || '' ).slice( 0, 60 ), mode: 'character', source: 'character', label: settings.label || null,
		...m, reference: charState.referenceUrl, steps, thumb } ) } ).catch( () => {} );

}

async function loadImg( src ) { const i = new Image(); i.src = src; await i.decode(); return i; }

/** A picture (data URL) scaled to fit max px, as JPEG. */
export async function shrinkPicture( src, max = 1024 ) {

	const i = await loadImg( src ), k = Math.min( 1, max / Math.max( i.naturalWidth, i.naturalHeight ) );
	const c = document.createElement( 'canvas' ); c.width = Math.round( i.naturalWidth * k ); c.height = Math.round( i.naturalHeight * k );
	c.getContext( '2d' ).drawImage( i, 0, 0, c.width, c.height );
	return c.toDataURL( 'image/jpeg', 0.88 );

}

/** Reference (left) and capture (right) at the same height, for the model and for the user. */
export async function sideBySide( a, b, h = 640 ) {

	const [ A, B ] = await Promise.all( [ loadImg( a ), loadImg( b ) ] );
	const wa = Math.round( A.naturalWidth * h / A.naturalHeight ), wb = Math.round( B.naturalWidth * h / B.naturalHeight );
	const c = document.createElement( 'canvas' ); c.width = wa + wb + 8; c.height = h;
	const g = c.getContext( '2d' ); g.fillStyle = '#16181e'; g.fillRect( 0, 0, c.width, h );
	g.drawImage( A, 0, 0, wa, h ); g.drawImage( B, wa + 8, 0, wb, h );
	return c.toDataURL( 'image/jpeg', 0.86 );

}

const pickFile = () => new Promise( ( ok ) => {

	const f = document.createElement( 'input' ); f.type = 'file'; f.accept = 'image/png,image/jpeg,image/webp';
	f.onchange = () => { const x = f.files?.[ 0 ]; if ( ! x ) return ok( null ); const rd = new FileReader(); rd.onload = () => ok( rd.result ); rd.readAsDataURL( x ); };
	f.click();

} );

// ------------------------------------------------------------------ tools

const SHOT = { width: 640, height: 800 };
const SKIN = /fitted_body|body_mesh|eye|teeth|lash|brow|hair/i; // Humanoit's skin, eyes and hair meshes

async function capture( angle = 'threeQuarter', focus = 'full', label = '' ) {

	const r = await hcall( 'humanoit_capture', { angle, focus, ...SHOT } );
	pane?.show( r.image, label );
	return r.image;

}

export function characterTools( vp, opts = {} ) {

	const settings = opts.settings || ( () => ( {} ) );
	let placed = null;

	return [
		{
			name: 'character_status',
			icon: 'pi-user-edit',
			label: () => 'Checking the Humanoit editor',
			description: 'Is the Humanoit editor connected, what may you do, is it busy, the hair colour and the garments (numbered, with colours). Call first. Not connected = ask the user to pair in the Humanoit pane and stop.',
			parameters: { type: 'object', properties: {} },
			async run() {

				const s = await fetch( '/humanoit/status' ).then( ( r ) => r.json() );
				if ( ! s.connected ) return { text: JSON.stringify( { connected: false, tell_user: 'Pair Humanoit in the pane on the right: in Humanoit open Settings > AI assistant (MCP), turn on the three Allow switches, click Enable MCP, then Copy instructions and paste the line into the pane.', error: s.error || undefined } ) };
				const r = await hcall( 'humanoit_inspect', {} );
				const d = r.data;
				const h = await readControls( [ 'body.0', 'body.28' ] ).catch( () => [] );
				return { text: JSON.stringify( {
					connected: true, access: d.access, busy: d.busy, ...( d.busyReason ? { busy_reason: d.busyReason } : {} ), can_capture: !! d.capture, can_export: !! d.files,
					height_cm: h[ 0 ] ? + h[ 0 ].value.toFixed( 1 ) : undefined, masculine_feminine: h[ 1 ] ? + h[ 1 ].value.toFixed( 2 ) : undefined,
					hair: d.hairColor ? { color: d.hairColor } : 'no hairstyle applied (pick one with character_hair)',
					garments: d.garments.map( ( g, i ) => ( { n: i + 1, color: g.color } ) ),
					projects_folder_set: !! s.projects,
				} ) };

			},
		},
		{
			name: 'character_sliders',
			icon: 'pi-sliders-h',
			label: ( a ) => a.search ? `Looking up the ${ a.search } sliders` : 'Reading the main sliders',
			description: 'Read character sliders: id, label, current value, range, unit. No arguments = the ~45 sliders the style guide uses. search = words to find others (e.g. "nose", "freckle"). ids = exact ids.',
			parameters: { type: 'object', properties: { search: { type: 'string' }, ids: { type: 'array', items: { type: 'string' } } } },
			async run( a ) {

				let list;
				if ( a.ids?.length ) list = await readControls( a.ids );
				else if ( a.search ) { const r = await hcall( 'humanoit_list_controls', { query: a.search, limit: 30 } ); list = r.data.controls; remember( list ); }
				else list = await readControls( CURATED );
				list = list.filter( ( c ) => ! BLOCKED.test( c.id ) );
				return { text: JSON.stringify( { sliders: list.map( short ) } ) };

			},
		},
		{
			name: 'character_shape',
			icon: 'pi-user-edit',
			label: ( a ) => a.note ? `Shaping: ${ a.note }` : 'Shaping the character',
			description: 'Change several sliders at once (one undoable step in Humanoit), then get a picture of the result. changes = [{id, value}] with ids (or exact labels) from the style guide or character_sliders; values outside a slider\'s range are clamped and reported. note = 3-6 plain words for the user ("broader shoulders and a strong jaw"). Keep each call to one body area.',
			parameters: { type: 'object', properties: {
				changes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, value: { type: 'number' } }, required: [ 'id', 'value' ] } },
				note: { type: 'string' },
				view: { type: 'string', enum: [ 'full', 'head' ], description: 'Picture framing after the change (default full; head for face work).' },
			}, required: [ 'changes' ] },
			async run( a ) {

				const changes = [], clamped = [], skipped = [];
				for ( const ch of a.changes || [] ) {

					const id = await resolveId( String( ch.id ) );
					if ( BLOCKED.test( id ) ) { skipped.push( `${ id } (not offered in Character mode)` ); continue; }
					if ( ! known.has( id ) ) await readControls( [ id ] ).catch( () => {} );
					const c = known.get( id );
					if ( ! c ) { skipped.push( `${ id } (no such slider)` ); continue; }
					if ( c.readOnly ) { skipped.push( `${ id } (locked)` ); continue; }
					let v = + ch.value;
					if ( ! Number.isFinite( v ) ) { skipped.push( `${ id } (not a number)` ); continue; }
					const lim = ( charState.mature ? MATURE_ADULT : ADULT )[ id ];
					let lo = c.min, hi = c.max;
					if ( lim?.min != null ) lo = Math.max( lo, lim.min );
					if ( lim?.max != null ) hi = Math.min( hi, lim.max );
					const nv = Math.min( hi, Math.max( lo, v ) );
					if ( nv !== v ) clamped.push( `${ c.label } ${ v } -> ${ + nv.toFixed( 2 ) }${ lim && ( nv === lim.min || nv === lim.max ) ? ` (${ lim.why })` : '' }` );
					v = c.step === 1 ? Math.round( nv ) : nv;
					changes.push( { id, value: v } );

				}
				if ( ! changes.length ) throw new Error( `Nothing to change. ${ skipped.join( '; ' ) }` );
				await hcall( 'humanoit_set_controls', { changes } );
				const after = await readControls( changes.map( ( c ) => c.id ) );
				let image = null;
				try { image = await capture( a.view === 'head' ? 'threeQuarter' : 'threeQuarter', a.view === 'head' ? 'head' : 'full', a.note || 'Shaping' ); } catch ( e ) { skipped.push( 'no picture: ' + e.message ); }
				return { text: JSON.stringify( { applied: after.map( ( c ) => ( { id: c.id, label: c.label, value: + c.value.toFixed( 2 ) } ) ), ...( clamped.length ? { clamped } : {} ), ...( skipped.length ? { skipped } : {} ), picture: image ? 'attached (three-quarter view)' : 'none' } ), image: settings().vision === false ? null : image };

			},
		},
		{
			name: 'character_colors',
			icon: 'pi-palette',
			label: ( a ) => a.note ? `Colouring: ${ a.note }` : 'Colouring hair and clothes',
			description: 'Recolour the applied hairstyle and/or garments with #RRGGBB colours, then get a picture. garments = [{type, color}] with a worn type from character_outfit (e.g. "hoodie", "cargo", "boots"), or [{n, color}] with n from character_status (1 = first garment). Colours dye the whole garment.',
			parameters: { type: 'object', properties: {
				hair: { type: 'string', description: '#RRGGBB' },
				garments: { type: 'array', items: { type: 'object', properties: { type: { type: 'string' }, n: { type: 'integer' }, color: { type: 'string' } }, required: [ 'color' ] } },
				note: { type: 'string' },
			} },
			async run( a ) {

				const hex = ( c ) => { const m = String( c || '' ).trim().match( /^#?([0-9a-f]{6})$/i ); if ( ! m ) throw new Error( `Colour "${ c }" must be #RRGGBB.` ); return '#' + m[ 1 ].toLowerCase(); };
				const d = ( await hcall( 'humanoit_inspect', {} ) ).data;
				const done = [];
				if ( a.hair ) {

					if ( ! d.hairColor ) done.push( 'hair skipped: no hairstyle applied (pick one with character_hair)' );
					else { await hcall( 'humanoit_set_hair_color', { color: hex( a.hair ) } ); done.push( 'hair ' + hex( a.hair ) ); }

				}
				let layers = null;
				for ( const g of a.garments || [] ) {

					let item = null, name = g.n;
					if ( g.type ) {

						layers ??= ( await hcall( 'humanoit_list_outfit', {} ) ).data.layers;
						const l = layers.find( ( x ) => x.type === g.type || x.preset === g.type );
						item = l && d.garments.find( ( x ) => x.id === l.id );
						name = g.type;

					} else item = d.garments[ ( g.n | 0 ) - 1 ];
					if ( ! item ) { done.push( `garment ${ name } skipped: not worn` ); continue; }
					await hcall( 'humanoit_set_garment_color', { garment: item.id, color: hex( g.color ) } );
					done.push( `garment ${ name } ${ hex( g.color ) }` );

				}
				const image = await capture( 'threeQuarter', 'full', a.note || 'Colours' ).catch( () => null );
				return { text: JSON.stringify( { done } ), image: settings().vision === false ? null : image };

			},
		},
		{
			name: 'character_outfit',
			icon: 'pi-shopping-bag',
			label: ( a ) => a.wear?.length ? `Dressing: ${ a.wear.join( ', ' ) }` : a.remove?.length ? 'Taking off accessories' : 'Reading the outfit',
			description: 'Humanoit 1.2+ clothing. No arguments = what is worn (outermost first: id, type, colour) and the included pieces you can wear (id, type, name). wear = preset ids to add (a piece replaces a conflicting one, e.g. a new top swaps the old top). remove = worn ids of ACCESSORIES only (glasses, hat, chokers, necklaces, belts); clothes are changed by wearing a replacement (in mature mode, any piece may be removed). Returns a picture.',
			parameters: { type: 'object', properties: {
				wear: { type: 'array', items: { type: 'string' } },
				remove: { type: 'array', items: { type: 'string' } },
				note: { type: 'string' },
			} },
			async run( a ) {

				const list = async () => ( await hcall( 'humanoit_list_outfit', {} ) ).data;
				let o = await list();
				const done = [];
				for ( const id of a.remove || [] ) {

					const layer = o.layers.find( ( l ) => l.id === id || l.preset === id || l.type === id );
					if ( ! layer ) { done.push( `${ id }: not worn` ); continue; }
					await hcall( 'humanoit_remove_garment', { version: o.version, id: layer.id } );
					done.push( `removed ${ layer.type }` ); o = await list();

				}
				for ( const id of a.wear || [] ) {

					const p = o.presets.find( ( x ) => x.id === id || x.name.toLowerCase() === String( id ).toLowerCase() );
					if ( ! p ) { done.push( `${ id }: no such piece` ); continue; }
					await hcall( 'humanoit_wear_garment', { version: o.version, preset: p.id } );
					done.push( `wearing ${ p.name }` ); o = await list();

				}
				const worn = o.layers.map( ( l, i ) => ( { n: i + 1, id: l.id, type: l.type, color: l.color, ...( l.visible ? {} : { hidden: true } ) } ) );
				if ( ! done.length ) return { text: JSON.stringify( { worn, can_wear: o.presets.map( ( p ) => ( { id: p.id, type: p.type, name: p.name } ) ) } ) };
				const image = await capture( 'threeQuarter', 'full', a.note || 'Outfit' ).catch( () => null );
				return { text: JSON.stringify( { done, worn } ), image: settings().vision === false ? null : image };

			},
		},
		{
			name: 'character_hair',
			icon: 'pi-star',
			label: ( a ) => a.style ? `Hairstyle: ${ a.style }` : 'Reading the hairstyles',
			description: 'Humanoit 1.2+ hair. No arguments = the current cut and the hairstyles you can apply (id, name). style = an id or name from that list, or "none" for no hair. Colour it afterwards with character_colors. Returns a picture.',
			parameters: { type: 'object', properties: { style: { type: 'string' } } },
			async run( a ) {

				const h = ( await hcall( 'humanoit_list_hairstyles', {} ) ).data;
				const styles = h.styles.filter( ( s ) => s.source !== 'workspace' );
				if ( ! a.style ) return { text: JSON.stringify( { current: h.current.cut || 'none', styles: styles.map( ( s ) => ( { id: s.id, name: s.name } ) ) } ) };
				const s = a.style === 'none' ? { id: 'none', name: 'none' } : styles.find( ( x ) => x.id === a.style || x.name.toLowerCase() === a.style.toLowerCase() );
				if ( ! s ) throw new Error( `No hairstyle "${ a.style }". Call character_hair with no arguments for the list.` );
				await hcall( 'humanoit_apply_hairstyle', { id: s.id, expected: h.current.revision } );
				const image = await capture( 'threeQuarter', 'head', 'Hair: ' + s.name ).catch( () => null );
				return { text: JSON.stringify( { applied: s.name } ), image: settings().vision === false ? null : image };

			},
		},
		{
			name: 'character_render_style',
			icon: 'pi-eye',
			label: ( a ) => `Render style: ${ a.style }`,
			description: 'Switch Humanoit\'s viewport between "realistic" and "anime" (cel-shaded, optional illustrated face). Shape and outfit are kept. Note: exports always use the realistic mesh and materials; anime is a viewport look.',
			parameters: { type: 'object', properties: { style: { type: 'string', enum: [ 'realistic', 'anime' ] }, anime_face: { type: 'boolean', description: 'With anime: use the illustrated face (default: keep the current choice).' } }, required: [ 'style' ] },
			async run( a ) {

				const cur = ( await hcall( 'humanoit_get_preview', {} ) ).data;
				const r = await hcall( 'humanoit_set_preview', { renderStyle: a.style, ...( a.anime_face != null ? { animeFace: !! a.anime_face } : {} ), expected: cur } );
				const image = await capture( 'threeQuarter', 'full', 'Render: ' + a.style ).catch( () => null );
				return { text: JSON.stringify( { render_style: a.style, anime_face_active: r.data?.animeFaceActive } ), image: settings().vision === false ? null : image };

			},
		},
		{
			name: 'character_measure',
			icon: 'pi-arrows-h',
			label: ( a ) => `Measuring the ${ [ 'hands', 'feet', 'hair' ].includes( a.area ) ? a.area : 'body' }`,
			description: 'Sizes from Humanoit, instead of guessing from a picture. Read-only. area: "body" (height, chest, waist, hips and more), "hands" or "feet" (side: left or right; lengths and widths in mm), "hair" (the hair guides, Humanoit 1.2+).',
			parameters: { type: 'object', properties: { area: { type: 'string', enum: [ 'body', 'hands', 'feet', 'hair' ] }, side: { type: 'string', enum: [ 'left', 'right' ] } } },
			async run( a ) {

				const area = [ 'hands', 'feet', 'hair' ].includes( a.area ) ? a.area : 'body';
				const r = area === 'body' ? await hcall( 'humanoit_measurements', {} )
					: area === 'hair' ? await hcall( 'humanoit_measure_hair_guides', {} ).catch( ( e ) => ( { data: { not_measured: 'This hairstyle has no named locks to measure (or this Humanoit is older than 1.2). Judge the hair from character_look front and left instead.', humanoit_said: String( e.message ).slice( 0, 160 ) } } ) )
						: await hcall( 'humanoit_measure_extremity', { area, side: a.side === 'right' ? 'right' : 'left' } );
				const text = typeof r.data === 'string' ? r.data : JSON.stringify( r.data );
				return { text: text.length > 3000 ? text.slice( 0, 3000 ) + ' …(cut)' : text };

			},
		},
		{
			name: 'character_look',
			icon: 'pi-camera',
			label: ( a ) => `Looking at the character (${ a.angle || 'front' })`,
			description: 'A picture of the character from Humanoit. angle: front, threeQuarter, left, right, back, triptych (front + three-quarter + side in one image). focus: full, head, torso, legs, feet, hands.',
			parameters: { type: 'object', properties: { angle: { type: 'string', enum: [ 'front', 'threeQuarter', 'left', 'right', 'back', 'triptych' ] }, focus: { type: 'string', enum: [ 'full', 'head', 'torso', 'legs', 'feet', 'hands' ] } } },
			async run( a ) {

				const angle = a.angle || 'front', focus = a.focus === 'hands' ? 'handPair' : ( a.focus || 'full' );
				const size = angle === 'triptych' ? { width: 1536, height: 512 } : SHOT;
				const r = await hcall( 'humanoit_capture', { angle, focus, ...size } );
				pane?.show( r.image, `Looking: ${ angle }, ${ focus }` );
				// Building from a picture: the model sees the reference (left) beside the capture (right), every round.
				const img = charState.reference && ! charState.mature ? await sideBySide( charState.reference, r.image ).catch( () => r.image ) : r.image;
				return { text: JSON.stringify( { angle, focus, ...( img !== r.image ? { picture: 'left: the user\'s reference, right: the character now' } : {} ) } ), image: settings().vision === false ? null : img };

			},
		},
		{
			name: 'character_export',
			icon: 'pi-download',
			label: () => 'Exporting the character into the scene',
			description: 'Finish: Humanoit exports a game-ready GLB (52 bones, face shapes), the panel slims it for games (fewer triangles, smaller textures) and puts it in the three.js scene. walk: true plays a walk clip on it if one is in models/walks/. The user may have to accept Epic\'s export terms in Humanoit: if the result says so, tell them.',
			parameters: { type: 'object', properties: {
				name: { type: 'string', description: 'File name without extension, letters/digits/dashes.' },
				walk: { type: 'boolean' },
				keep: { type: 'number', description: 'Share of triangles to keep, 0.05-1 (default 0.2).' },
				texture: { type: 'integer', enum: [ 512, 1024, 2048 ], description: 'Largest texture side after slimming (default 1024).' },
				face_shapes: { type: 'boolean', description: 'Keep the 51 face shapes (for lip sync). Adds tens of MB; default false.' },
			} },
			async run( a ) {

				const name = String( a.name || 'character' ).replace( /[^\w-]+/g, '-' ).slice( 0, 60 ) + '-' + Date.now().toString( 36 ).slice( - 4 );
				const st = await fetch( '/humanoit/status' ).then( ( r ) => r.json() );
				if ( ! st.projects ) throw new Error( 'The panel does not know the Humanoit Projects folder yet. Ask the user to type it in the Humanoit pane (the folder they chose in Humanoit\'s Open dialog) and click "Use this folder for exports".' );
				pane?.show( null, 'Exporting from Humanoit… if Humanoit shows Epic\'s terms, review and accept them there.' );
				const t0 = performance.now();
				const tex = a.texture || 1024;
				let ex;
				try { ex = await hcall( 'humanoit_export', { preset: 'game', name, textureSize: tex >= 2048 ? 2048 : 1024 } ); }
				catch ( e ) {

					// The link can drop while Humanoit is busy exporting; the file may still have been written.
					const r = await fetch( '/humanoit/file/' + encodeURIComponent( name + '.glb' ) );
					if ( ! r.ok ) throw e;
					ex = { data: { file: name + '.glb', bytes: + r.headers.get( 'content-length' ) || 0 } };

				}
				const exportS = ( performance.now() - t0 ) / 1000;
				// The file lands in the Projects folder; wait for it to be readable.
				let buf = null;
				for ( let i = 0; i < 120 && ! buf; i ++ ) {

					const r = await fetch( '/humanoit/file/' + encodeURIComponent( ex.data.file ) );
					const b = r.ok ? await r.arrayBuffer() : null;
					if ( b && b.byteLength > 1024 ) buf = b; else await new Promise( ( z ) => setTimeout( z, 1000 ) );

				}
				if ( ! buf ) throw new Error( `Humanoit exported ${ ex.data.file }, but it is not in ${ st.projects }. Is that the same Projects folder Humanoit uses?` );
				const t1 = performance.now();
				const slim = await slimGLB( buf, { ratio: Math.min( 1, Math.max( 0.05, a.keep ?? 0.2 ) ), maxTexture: tex, faceShapes: !! a.face_shapes } );
				const saved = await fetch( '/humanoit/slim?name=' + encodeURIComponent( name ), { method: 'POST', body: slim.glb } ).then( ( r ) => r.json() );
				const slimS = ( performance.now() - t1 ) / 1000;
				const gltf = await new GLTFLoader().loadAsync( saved.url );
				const root = gltf.scene;
				root.name = a.name ? String( a.name ) : 'character';
				root.userData.source = saved.url;
				root.traverse( ( o ) => {

					if ( ! o.isMesh ) return;
					o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
					// Body and skin-tight clothes are slimmed separately, so skin can poke through tights (seen on the
					// first export). Draw clothes a little in front of the skin in depth; other engines need the same fix.
					if ( ! SKIN.test( o.name ) ) for ( const m of [ o.material ].flat() ) { m.polygonOffset = true; m.polygonOffsetFactor = - 2; m.polygonOffsetUnits = - 8; }

				} );
				if ( placed ) { vp.scene.remove( placed ); }
				vp.scene.add( root ); placed = root;
				pane?.peek( true ); // the desktop app's editor covers the scene: step aside so the character is seen
				root.updateMatrixWorld( true );
				const box = new THREE.Box3().setFromObject( root );
				root.position.y -= box.min.y;
				let walk = null;
				if ( a.walk ) {

					const w = await fetch( '/humanoit/walks' ).then( ( r ) => r.json() );
					if ( ! w.files.length ) walk = { note: 'no walk clip: put a walk .fbx or .glb (Mixamo or Rocketbox) in the panel\'s models/walks/ folder' };
					else {

						const { root: src, clip } = await loadClip( w.files[ 0 ] );
						vp.cast.rest( root ); const rt = retarget( root, src, clip, { inPlace: true } );
						vp.playOwn( root, bakeWalk( rt ) );
						walk = { clip: w.files[ 0 ].split( '/' ).pop(), bones_mapped: rt.mapped, seconds: + rt.duration.toFixed( 2 ) };

					}

				}
				vp.added?.( root );
				vp.frame?.( [ root ] );
				// Frames per second over two seconds, with the character in view.
				const drawn = await drawnFrames( 2000 ), fps = drawn.length > 1 ? 1000 * drawn.length / drawn.reduce( ( n, t ) => n + t, 0 ) : null;
				const mb = ( b ) => + ( b / 1048576 ).toFixed( 1 );
				const report = {
					exported: { file: ex.data.file, mb: mb( ex.data.bytes ), triangles: slim.before.tris, seconds: + exportS.toFixed( 1 ) },
					slimmed: { file: saved.url, mb: mb( slim.after.bytes ), triangles: slim.after.tris, textures_shrunk: slim.textures_shrunk, seconds: + slimS.toFixed( 1 ) },
					in_scene: { name: root.name, height_m: + ( box.max.y - box.min.y ).toFixed( 2 ), fps: fps === null ? 'not measured: the window is covered or minimised' : Math.round( fps ) },
					...( walk ? { walk } : {} ),
				};
				pane?.show( null, `In the scene: ${ report.slimmed.mb } MB, ${ report.slimmed.triangles.toLocaleString() } triangles (from ${ report.exported.mb } MB, ${ report.exported.triangles.toLocaleString() }).` );
				return { text: JSON.stringify( report ), image: vp.capture( { width: 896, height: 560 } ) };

			},
		},
	];

}

/** Turn Character mode on or off: add or remove the character tools and show the pane. */
export function syncCharacter( on, { tools, agent, vp, settings } ) {

	pane ??= makePane( settings );
	pane.visible( on );
	const names = new Set( [ 'character_status', 'character_sliders', 'character_shape', 'character_colors', 'character_outfit', 'character_hair', 'character_render_style', 'character_look', 'character_export' ] );
	for ( let i = tools.length - 1; i >= 0; i -- ) if ( names.has( tools[ i ].name ) ) tools.splice( i, 1 );
	if ( on ) {

		const list = characterTools( vp, { settings } );
		tools.push( ...list );
		pane.wireExport( ( a ) => list.find( ( t ) => t.name === 'character_export' ).run( a ) );

	}
	if ( agent ) agent.byName = Object.fromEntries( tools.map( ( t ) => [ t.name, t ] ) );

}

export { countTris };
