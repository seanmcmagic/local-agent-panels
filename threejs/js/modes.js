// Game modes: which camera and controls a game uses. Shared by the panel (card, chip, system prompt) and the
// headless harness (--mode). No imports, so Node can load it too.

export const MODES = [
	{ id: 'first-person', name: 'First person', icon: 'pi-eye', guide: 'mode-first-person',
		line: 'Through the hero\'s eyes. Mouse look + WASD.',
		words: /\b(first[- ]?person|fps\b|1st[- ]person|pov\b|through (the|their|his|her) eyes|mouse[- ]?look|doom[- ]?like|boomer shooter)/i },
	{ id: 'third-person', name: 'Third person', icon: 'pi-user', guide: 'third-person-camera',
		line: 'Camera behind and above the hero. Turns with the mouse.',
		words: /\b(third[- ]?person|3rd[- ]person|over[- ]the[- ]shoulder|behind the (player|hero|character)|tps\b|action[- ]adventure|3d platformer)/i },
	{ id: 'top-down', name: 'Top-down', icon: 'pi-map', guide: 'mode-top-down',
		line: 'Looking straight down. Twin-stick or click to move.',
		words: /\b(top[- ]?down|overhead|bird'?s[- ]eye|twin[- ]stick|from above|arena shooter|zelda[- ]like)/i },
	{ id: 'side-scroller', name: 'Side-scroller', icon: 'pi-arrows-h', guide: 'mode-side-scroller',
		line: '2.5D: run and jump left and right.',
		words: /\b(side[- ]?scroll\w*|2\.5d|2d platformer|platformer side|metroidvania|endless runner|runner game|side view|sideview)/i },
	{ id: 'isometric', name: 'Isometric', icon: 'pi-th-large', guide: 'mode-isometric',
		line: 'Fixed angled view for strategy, builders, puzzles.',
		words: /\b(isometric|iso\b|strategy|rts\b|tower defen[cs]e|city[- ]?builder|base[- ]?builder|tactics|diorama view|board game|puzzle grid)/i },
	{ id: 'racing', name: 'Racing / vehicle', icon: 'pi-car', guide: 'mode-racing',
		line: 'Chase camera that pulls back with speed.',
		words: /\b(rac(e|ing)\b|racer|kart|drift\w*|driving|drive (?:an?|around|through)\b|chase cam\w*|vehicle|flight sim|flying game|plane game|spaceship game|jet ?ski|boat race)/i },
];
export const SCENE_ONLY = { id: 'scene', name: 'Scene only', icon: 'pi-image', line: 'Not a game: just build the scene.' };
export const AUTO = { id: 'auto', name: 'Let the model choose', icon: 'pi-sparkles', line: 'The model picks the camera that fits.' };
// Character mode (js/character.js): not a game camera; the model shapes a character in the Humanoit editor.
export const CHARACTER = { id: 'character', name: 'Character (Humanoit)', icon: 'pi-user-edit', line: 'Shape a realistic adult character in Humanoit, then bring it into the scene.' };
// 3D print mode (js/cad.js): not a game camera; one real-size part, checked, saved as an STL. Needs Sculta (sculta.mjs).
export const PRINT = { id: 'print', name: '3D print', icon: 'pi-box', line: 'Design a part in millimetres, check it, save the STL file.' };
export const ALL_MODES = [ ...MODES, SCENE_ONLY, AUTO, CHARACTER, PRINT ];
const PRINT_WORDS = /\b(3d[- ]?print\w*|print(able|ing)? (part|file|model)|\.?stl\b|slicer|filament|cad (part|model|design))/i;
/** Does this ask for something to make on a 3D printer? */
export const isPrintRequest = ( t ) => PRINT_WORDS.test( String( t || '' ) );
export const modeById = ( id ) => ALL_MODES.find( ( m ) => m.id === id ) || null;

const GAME_WORDS = /\b(game|playable|play as|player|you (control|play|steer|drive|fly|run|jump)|level\b|levels\b|score|enemies|enemy|boss|lives\b|win\b|lose\b|collect\w*|shoot\w*|platformer|shooter|racer|puzzle|arcade|controls?\b|wasd|gamepad|joystick|respawn|checkpoint|power-?ups?|high ?score|game over)/i;
const NOT_GAME = /\b(not a game|no game|just (a|the) scene|only the scene|static scene|diorama|render of)\b/i;

/** Is this request for a game (as opposed to a scene to look at)? */
export function isGameRequest( text ) {

	const t = String( text || '' );
	return ! NOT_GAME.test( t ) && GAME_WORDS.test( t );

}

/** On foot as well as at the wheel: a third-person game in which cars can be taken, not a race (the racing camera check failed a walking player again and again). */
const ON_FOOT = /\b(walk\w*|on foot|pedestrian|get (?:in|into|out of) (?:a |the |my |any )?(?:cars?|vehicles?)|gta\b|grand theft|open[- ]world)/i, RACE = /\b(rac(?:e|es|ing)\b|racer|kart|drift\w*|flight sim|jet ?ski)/i;

/** The mode a prompt names, or null when it names none. { mode, matched } with the words that matched. */
export function detectMode( text ) {

	const t = String( text || '' );
	let best = null;
	for ( const m of MODES ) {

		const hit = t.match( m.words );
		if ( hit && ( ! best || hit.index < best.index ) ) best = { mode: m.id, matched: hit[ 0 ], index: hit.index };

	}
	const foot = t.match( ON_FOOT ); if ( foot && ! RACE.test( t ) && ( best?.mode === 'racing' || ! best && /gta|theft/i.test( foot[ 0 ] ) ) ) return { mode: 'third-person', matched: foot[ 0 ] };
	return best ? { mode: best.mode, matched: best.matched } : null;

}

/** What a build should do about its mode: 'card' (ask), 'detected' (use it, show the chip) or 'none' (a scene). */
export function decideMode( text ) {

	if ( ! isGameRequest( text ) ) { const d = detectMode( text ); return d ? { action: 'detected', ...d } : { action: 'none' }; }
	const d = detectMode( text );
	return d ? { action: 'detected', ...d } : { action: 'card' };

}

/** The lines added to the system prompt for a chosen mode. */
export function modeInstructions( id ) {

	if ( id === 'print' ) return 'Mode: 3D print. The user wants a real object from their 3D printer, not a scene or a game. First read the print-parts guide and call progress with a short plan. Then say in one short sentence what the part is and its main sizes in millimetres, and make it with make_part: use a recipe when one fits, else write a program. If a size the part has to fit is missing (a phone, a shelf, a screw), use a common one and say which. Read the checks in the result and fix what is not ok. Compare openings_from_above and the picture with the request: every hole, slot, compartment and lid must be there, because the checks pass a part that lacks them. Look once, and save the STL with save: true. No ground, sky, lights or scripts. Finish with the sizes, the file, how to lay it on the bed, and anything the checks could not settle: they measure shape, not strength.';
	if ( ! id || id === 'scene' || id === 'character' ) return ''; // character: js/character.js characterInstructions
	if ( id === 'auto' ) return 'Game mode: you choose. Pick the camera mode that fits the request (first-person, third-person, top-down, side-scroller, isometric or racing), write it in the progress note ("Mode: ..."), read that mode\'s guide (mode-first-person, third-person-camera, mode-top-down, mode-side-scroller, mode-isometric, mode-racing) and save its rig as your camera script before building gameplay. Controls: every input comes from game.actions() and movement from game.moveVector(camera); never write your own axis or sign math (controls guide). After the camera stage and after any movement change, run game {action:"controls"} and fix what it reports until it passes.';
	const m = modeById( id );
	return `Game mode: ${ m.name }. Before building gameplay, read the ${ m.guide } guide and save its rig (camera, controls and gamepad) as your "camera" script; change only its numbers. Name the hero "player". Your progress note starts with "Mode: ${ m.name }" and has a stage "Camera and controls (${ m.name.toLowerCase() } rig)" first. When a game playtest returns camera_check problems, fix the camera before anything else. Controls: every input comes from game.actions() and movement from game.moveVector(camera); never write your own axis or sign math (controls guide). After the camera stage and after any movement change, run game {action:"controls"} and fix what it reports until it passes.`;

}

/** The mode a progress note names ("Mode: Third person"), for "Let the model choose". */
export function modeFromNote( note ) {

	const m = String( note || '' ).match( /mode\s*:\s*\**\s*([a-z0-9 ./-]+)/i );
	return m ? detectMode( m[ 1 ] )?.mode || null : null;

}
