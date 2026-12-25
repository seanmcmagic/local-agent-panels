// Mode card test, run in the empty panel (harness/run.mjs --eval). The model is replaced by a recorder, so this
// checks the panel's side only: card or chip, no model call before the pick, and the mode in the system prompt.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
const $ = ( id ) => document.getElementById( id );

export async function testModeCard() {

	const agent = window.panel.agent, calls = [];
	agent.server = { ...( agent.server || {} ), online: true };
	const realRun = agent.run.bind( agent );
	agent.run = async ( text, opts = {} ) => { calls.push( { text, system: agent.system(), display: opts.display } ); agent.ui.user( opts.display ?? text ); return { ok: true }; };
	const say = async ( text ) => { $( 'input' ).value = text; $( 'send' ).click(); await sleep( 150 ); };
	const out = {}; window.panel.settings.planFirst = false; // the questions have their own test (questions.page.js)

	// 1. A game with no camera named: a card, and no model call yet.
	document.getElementById( 'newChat' ).click(); await sleep( 50 );
	await say( 'Make a game where you collect glowing coins in a haunted mansion before the ghosts catch you' );
	const card = document.querySelector( '.modecard' );
	out.card_shown = !! card;
	out.card_buttons = card ? [ ...card.querySelectorAll( 'button' ) ].map( ( b ) => b.dataset.mode ) : [];
	out.model_calls_before_pick = calls.length;
	card?.querySelector( '[data-mode="third-person"]' )?.click(); await sleep( 150 );
	out.model_calls_after_pick = calls.length;
	out.system_has_mode = /Game mode: Third person/.test( calls[ 0 ]?.system || '' );
	out.prompt_sent = calls[ 0 ]?.text?.slice( 0, 40 );
	out.chip_after_pick = $( 'modeChip' ).hidden ? null : $( 'modeName' ).textContent;
	out.card_locked = card?.classList.contains( 'done' );
	out.user_bubbles = document.querySelectorAll( '.bubble.user' ).length;

	// 2. A prompt that names the camera: no card, a chip and a note.
	document.getElementById( 'newChat' ).click(); await sleep( 50 );
	calls.length = 0;
	await say( 'Make an FPS in a neon warehouse with three enemy drones and a health bar' );
	out.named = { card: !! document.querySelector( '.modecard' ), calls: calls.length, chip: $( 'modeChip' ).hidden ? null : $( 'modeName' ).textContent,
		note: document.querySelector( '.bubble.info' )?.textContent || null, system_has_mode: /Game mode: First person/.test( calls[ 0 ]?.system || '' ) };

	// 3. The chip menu changes the mode for the next message.
	$( 'modeChip' ).click(); await sleep( 50 );
	out.menu_items = [ ...$( 'modeMenu' ).querySelectorAll( 'button' ) ].map( ( b ) => b.textContent );
	[ ...$( 'modeMenu' ).querySelectorAll( 'button' ) ].find( ( b ) => /Top-down/.test( b.textContent ) )?.click(); await sleep( 50 );
	calls.length = 0;
	await say( 'Add a second level' );
	out.after_change = { chip: $( 'modeName' ).textContent, system_has_mode: /Game mode: Top-down/.test( calls[ 0 ]?.system || '' ), vp_mode: window.__vp.game.mode };

	// 4. A scene (not a game): no card, no chip, no mode text.
	document.getElementById( 'newChat' ).click(); await sleep( 50 );
	calls.length = 0;
	await say( 'Make a small island with a lighthouse at sunset' );
	out.scene = { card: !! document.querySelector( '.modecard' ), calls: calls.length, chip_hidden: $( 'modeChip' ).hidden, system_has_mode: /Game mode/.test( calls[ 0 ]?.system || '' ) };

	// Leave a card on screen for the screenshot.
	document.getElementById( 'newChat' ).click(); await sleep( 50 );
	await say( 'Build a game where you play as a knight and fight a dragon' );
	agent.run = realRun;
	return out;

}
