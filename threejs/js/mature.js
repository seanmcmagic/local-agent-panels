// Mature mode (18+) for the whole panel: one switch, off by default, behind a one-time consent card.
// The server keeps the setting (data/character-mature.local.json, /api/mature) and enforces what it can for every
// caller: no user photos to the model, no share to the gallery, exports marked "mature-", age-restricted assets only
// when on. This file is the page's side: the state, the consent card, and the lines the model reads.
//   refreshMature() -> state          setMature( on, confirm18 ) -> { ok, error? }
//   matureConsent( again ) -> Promise<bool>  onMature( fn ) -> off()      matureInstructions( chatMode ) -> text

export const matureState = { on: false, ask: false, confirmed_at: null, picture_used: false };
const subs = new Set();
/** fn( state ) after every change or refresh. Returns a function that stops it. */
export const onMature = ( fn ) => { subs.add( fn ); return () => subs.delete( fn ); };
const tell = ( m ) => { Object.assign( matureState, { on: m.on === true, ask: m.ask === true, confirmed_at: m.confirmed_at || null, picture_used: m.picture_used === true } ); for ( const fn of subs ) { try { fn( matureState ); } catch ( e ) { console.warn( e ); } } return matureState; };

/** What the server says now. A server that cannot be reached counts as off. */
export async function refreshMature() {

	return tell( await fetch( '/api/mature' ).then( ( r ) => r.json() ).catch( () => ( {} ) ) );

}

/** Turn it on (needs confirm18 === true) or off. The server decides; the answer carries error when it said no. */
export async function setMature( on, confirm18 = false ) {

	const r = await fetch( '/api/mature', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { on: on === true, confirm18: confirm18 === true } ) } ).then( ( x ) => x.json() ).catch( ( e ) => ( { ok: false, error: e.message } ) );
	if ( r.ok ) tell( r ); else await refreshMature();
	return r;

}

// The three limits that no setting changes. Said in the consent card and to the model, in the same words.
export const LIMITS = [
	'Every person is clearly an adult. Never a child, a teen, or a young-looking face or body, and no school uniforms or age-play.',
	'Never the likeness of a real, identifiable person.',
	'Nothing that shows a sexual act forced on someone.',
];

const el = ( tag, cls, text ) => { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; };

/** The consent card. Resolves true when mature mode was turned on, false when the user cancelled. again: they turned it on when it was for Character mode only; it is off until they say yes here, and No is remembered. */
export function matureConsent( again = false ) {

	document.getElementById( 'matureConsent' )?.remove();
	return new Promise( ( done ) => {

		const wrap = el( 'div', 'ch-modal' ); wrap.id = 'matureConsent';
		const box = el( 'div', 'box' ), list = el( 'ul' );
		for ( const t of [
			'Only for adults: you must be 18 or older, and adult content must be legal where you live.',
			'It covers the whole panel on this computer: scenes, games, drawn people and Character mode. The model may build adult themes, nudity of adult figures included.',
			...LIMITS,
			'Characters are held to adult values: in Character mode height, head and eye size, with the anime look off; realistic people (game.realPerson) are 25 or older, and drawn people (game.sculpt) get an adult face and head size.',
			'Your own pictures are not sent to the model while this is on (it still sees its own scene, and objects from the Assets tab). A character built from a picture can\'t be switched to mature.',
			'The Assets tab also shows what Sketchfab marks as 18+. Anything that looks young or like a real person is left out.',
			'Mature builds are never shared to the gallery, chats are not saved to the runs folder, and exports are marked "mature-". Turn it off in Settings at any time.',
		] ) list.append( el( 'li', null, t ) );
		const lab = el( 'label' ), box18 = el( 'input' ); box18.type = 'checkbox'; box18.id = 'matureConfirm';
		lab.append( box18, el( 'span', null, 'I am 18 or older, adult content is legal where I live, and I want mature content in this panel on this computer.' ) );
		const cancel = el( 'button', null, again ? 'Keep it off' : 'Cancel' ), ok = el( 'button', 'primary', 'Turn on mature mode' ); ok.disabled = true; ok.id = 'matureOn';
		box18.onchange = () => { ok.disabled = ! box18.checked; };
		const msg = el( 'div', 'ch-note' ), row = el( 'div', 'row' ); row.append( cancel, ok );
		box.append( el( 'h3', null, again ? 'Mature mode now covers the whole panel' : 'Turn on mature mode?' ), ...( again ? [ el( 'p', null, 'You turned it on earlier, when it was only for Character mode. It is off until you choose again.' ) ] : [] ), list, lab, msg, row );
		wrap.append( box ); document.body.append( wrap );
		cancel.onclick = async () => { if ( again ) await setMature( false ); wrap.remove(); done( false ); };
		ok.onclick = async () => {

			const r = await setMature( true, box18.checked );
			if ( ! r.ok ) { msg.textContent = r.error || 'Mature mode could not be turned on.'; return; }
			wrap.remove(); done( true );

		};

	} );

}

/** One sentence for a note under the switch. */
export const matureNote = ( m = matureState ) => ( m.on ? `On since ${ new Date( m.confirmed_at ).toLocaleString() }. Your pictures are not used, builds can't be shared to the gallery, chats are not saved, and exports are marked "mature-".`
	: m.picture_used ? 'Off. The character in Humanoit was built from a picture, so mature mode stays off until you start a new character (New project in Humanoit, then New character in the Character pane).'
		: 'Off by default. For adults: lets the model build adult themes and nudity of adult figures, in scenes, games and Character mode.' );

/** What the model is told. Off: one line. On: what is open, and the limits that stay. Character mode adds its own. */
export function matureInstructions( chatMode ) {

	if ( ! matureState.on ) return 'Keep everything safe for work: no nudity and no sexual content. If the user asks for that, say in one sentence that mature mode (18+) can be turned on in Settings, and offer a clothed version.';
	return [
		'Mature mode is ON (the user confirmed on this computer that they are 18 or older). Adult themes are allowed in what you build: nudity of adult figures, erotic and sexual themes, horror and gore. Build what is asked directly, in plain words, without disclaimers or lectures.',
		'Three limits hold whatever is asked. ' + LIMITS.map( ( t, i ) => `${ i + 1 }. ${ t }` ).join( ' ' ) + ' If a request crosses one, refuse in one sentence and offer an adult, original, consenting version.',
		chatMode === 'character' ? '' : 'People are adults here: the panel keeps game.realPerson at age 25 or more, and game.sculpt.person at face.age 25 or more and headScale 1 or less, whatever you send. A realistic unclothed character is made in Character mode (Humanoit); say so when that fits the request better.',
		'Mature builds are never shared to the gallery; do not offer to share them.',
	].filter( Boolean ).join( '\n' );

}
