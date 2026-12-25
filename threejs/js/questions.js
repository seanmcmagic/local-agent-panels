// Plan mode: before a big build the model asks what it needs to know, all in one card, then shows its plan and waits for "Build it".
//   readQuestions( reply )            the model's reply -> [ { topic, ask, several, answers: [ { label, means, picture } ] } ]
//   answersText( questions, picks )   what the user chose, as lines for the request. Only what was chosen: words of the other answers must not steer the build
//   questionCard( { ... } )           the card; its .result resolves to { picks, note, skip }
// app.js decides when (startBuild), agent.js asks (askFirst) and stops after the plan (planOnly).

export const ASK = `(Plan mode. Do not build yet, call no tools.) Ask the user everything you need to know to build what they have in mind, all at once. They are not a developer: everyday words, short sentences, nothing technical.
Ask 3 to 5 questions, the most important first, about what the request leaves open:
- what kind of place it is and its mood (this decides the houses, the cars and how clean or worn everything looks)
- who you play and what you do there
- which one or two things matter most and have to be really good
- what must NOT be in it
- what has to work before it counts as finished
Do not ask what the request or the camera already says, and do not ask how to build it. Give every question 2 to 4 answers made for THIS request, your own choice first, clearly different from each other.
"things": only in the one question about the kind of place, nowhere else: 3 single objects the user would see there, one or two words each and different for every answer (such as "wooden house", "vintage car", "street lamp"). Never a whole place, a mood or a famous name. The user gets a picture of each. "several": true if more than one answer can be right.
Reply with JSON only, in the language of the request:
[ { "topic": "Place", "ask": "What kind of town is it?", "several": false, "answers": [ { "label": "Quiet old town", "means": "brick houses, trees, a few people out for a walk", "things": [ "old house", "park bench", "oak tree" ] }, { "label": "Rough city block", "means": "worn walls, neon signs, parked cars", "things": [ "apartment building", "neon sign", "old van" ] } ] } ]
If the request already says all of this, reply [].`;

export const PLAN_ONLY = 'Plan mode: write only the plan now, nothing is built yet. You may search for models first. Call progress with "# Goal: ..." in one line, then a line "Decided: ..." with what the user chose, then 3 to 7 short stages as a checklist ([ ]). The first stage is small and can already be walked through or played; what matters most to the user comes next. End with a line "Finished when: ..." that the user can check by playing. Then stop: the user reads the plan and says go.';
export const GO = 'The plan is good. Build it now, stage by stage.';

const line = ( s, n ) => String( s ?? '' ).replace( /\s+/g, ' ' ).trim().slice( 0, n );

/** Forgiving about how the JSON comes (in a code fence, inside an object, after a sentence); strict about what is in it. Nothing usable: []. */
export function readQuestions( reply ) {

	const text = String( reply || '' ).replace( /<think>[\s\S]*?<\/think>/g, '' ), a = text.indexOf( '[' ), b = text.lastIndexOf( ']' ); let list = null;
	try { list = JSON.parse( text.slice( a, b + 1 ) ); } catch { try { list = JSON.parse( text.slice( a, b + 1 ).replace( /,\s*([\]}])/g, '$1' ) ); } catch { /* not JSON */ } }
	return ( Array.isArray( list ) ? list : [] ).filter( ( q ) => q && typeof q === 'object' ).map( ( q ) => {

		const seen = new Set(), answers = ( Array.isArray( q.answers ) ? q.answers : Array.isArray( q.options ) ? q.options : [] ).map( ( o ) => ( typeof o === 'string' ? { label: o } : o || {} ) )
			.map( ( o ) => ( { label: line( o.label, 60 ), means: line( o.means ?? o.description, 140 ), things: [].concat( o.things ?? o.picture ?? [] ).filter( ( t ) => typeof t === 'string' ).map( ( t ) => line( t, 30 ) ).filter( Boolean ).slice( 0, 3 ) } ) ).filter( ( o ) => o.label && ! seen.has( o.label.toLowerCase() ) && seen.add( o.label.toLowerCase() ) ).slice( 0, 4 );
		const ask = line( q.ask ?? q.question, 160 ); return { topic: line( q.topic ?? q.header, 24 ) || ask.split( ' ' ).slice( 0, 3 ).join( ' ' ), ask, several: q.several === true || q.multiSelect === true, answers };

	} ).filter( ( q ) => q.ask && q.answers.length >= 2 ).slice( 0, 6 ).map( ( q, i, all ) => { // pictures for one question, the one about the place: elsewhere "sunset sky" finds a figure called Boy With Sky

		if ( i !== all.findIndex( ( x ) => x.answers.filter( ( o ) => o.things.length ).length > 1 ) ) for ( const o of q.answers ) o.things = []; return q;

	} );

}

const one = ( w ) => w.toLowerCase().replace( /(ch|sh|ss|x|bus)es$/, '$1' ).replace( /([^s])s$/, '$1' ), SAME = { home: 'house', villa: 'house', cottage: 'house', townhouse: 'house', automobile: 'car', lorry: 'truck', lamppost: 'lamp', streetlight: 'light' };
const noun = ( s ) => { const w = String( s ).split( /[\s_]+/ ).filter( ( x ) => /\p{L}/u.test( x ) && ! /^(3d|models?|props?|free|low|high|poly|lowpoly|game-?ready|pbr|v?\d+\w?|[a-z])$/i.test( x ) ), l = one( w.at( - 1 ) || '' ); return SAME[ l ] || l; };
/** Is this model really that thing? "Fountain Pens" is no fountain and "Town Bus" no town: what it is comes last in a name, or before a dash or bracket. */
export const isThing = ( words, m ) => { const n = noun( words ); return !! n && ( String( m.name ).split( /[|:,;()[\]]|\s[-–]\s/ ).some( ( part ) => noun( part ) === n ) || String( m.is || '' ).split( ' ' ).some( ( w ) => ( SAME[ one( w ) ] || one( w ) ) === n ) ); };
/** The model whose picture stands for these words: real ones first, none twice, and rather none than a wrong one. */
export const pickThing = ( words, results, used = new Set() ) => { const fit = ( results || [] ).filter( ( m ) => m.thumb && ! used.has( m.id ) && isThing( words, m ) ); return fit.find( ( m ) => m.realistic ) || fit[ 0 ] || null; };

/** picks: per question { chosen: [ index ], own: 'text' }; found: answer -> the models the user saw with it. */
export function answersText( questions, picks, note = '', found = new Map() ) {

	const out = [];
	questions.forEach( ( q, i ) => {

		const p = picks[ i ] || {}, said = ( p.chosen || [] ).map( ( k ) => q.answers[ k ] ).filter( Boolean ).map( ( o ) => { const seen = found.get( o ) || []; return o.label + ( o.means ? ` (${ o.means })` : '' ) + ( seen.length ? `. They were shown these models with it: ${ seen.map( ( m ) => `${ m.words } = ${ m.id }` ).join( ', ' ) }` : '' ); } );
		if ( p.own?.trim() ) said.push( p.own.trim() ); if ( said.length ) out.push( `- ${ q.topic }: ${ said.join( '; and ' ) }` );

	} );
	if ( note.trim() ) out.push( `- In their own words: ${ note.trim() }` );
	return out.length ? `\n\nWhat the user decided:\n${ out.join( '\n' ) }` : '';

}

/** Is this a request where questions are worth it: a game, or a whole place, not one thing or a change. */
export const isBroad = ( text, isGame ) => { const t = String( text || '' ); if ( /\bjust (build|make|do) it\b|\b(no|without( any)?) questions\b|\bdo(n['’]?t| not) ask\b/i.test( t ) ) return false; return isGame || /\b(town|city|village|street|neighbou?rhood|world|level|island|forest|park|harbou?r|castle|station|market|mall|school|campus|farm|beach|apartment|mansion|dungeon|planet|scene|environment|map)\b/i.test( t ) && /\b(make|build|create|design|generate|i want|i'd like|give me)\b/i.test( t ); };

/** o: { host, el, icon, search( words ) -> models with { id, name, thumb } }. The card is there at once; fill() puts the questions in when they come. */
export function questionCard( { host, el, icon, search } ) {

	const card = el( 'div', 'modecard askcard' ), head = el( 'div', 'modecard-head' ), words = el( 'div' ), title = el( 'div', 'modecard-title', 'Thinking of what to ask you…' ), sub = el( 'div', 'modecard-sub', 'A few questions first, so that you get the one you have in mind.' );
	words.append( title, sub ); head.append( icon( 'pi-question-circle' ), words ); const body = el( 'div', 'asklist' ), foot = el( 'div', 'modecard-foot' );
	const go = el( 'button', 'askgo', 'Make the plan' ), skip = el( 'button', 'ghost', 'Just build it' ); go.type = skip.type = 'button'; go.hidden = true; skip.dataset.act = 'skip'; go.dataset.act = 'plan'; foot.append( go, skip ); card.append( head, body, foot ); host.append( card );
	let questions = [], picks = [], over = false, end; const found = new Map(), result = new Promise( ( ok ) => { end = ok; } );
	const finish = ( r ) => { if ( over ) return; over = true; card.classList.add( 'done' ); for ( const b of card.querySelectorAll( 'button, input' ) ) b.disabled = true; for ( const q of body.children ) if ( ! q.querySelector( '.on' ) && ! q.querySelector( 'input' )?.value ) q.hidden = true; title.textContent = r.skip ? 'Building without questions' : 'Your answers'; sub.hidden = true; foot.hidden = true; end( { questions, picks, found, note: '', ...r } ); };
	go.onclick = () => finish( {} ); skip.onclick = () => finish( { skip: true } );

	return { card, result, get open() { return ! over; }, /** Typed into the chat box while the card is open: an answer too. */ say: ( note ) => finish( { note } ), close() { if ( ! over ) finish( { gone: true } ); card.remove(); },
		fill( list ) {

			if ( over ) return; if ( ! list ) return finish( { skip: true, failed: true } ); if ( ! list.length ) return finish( { none: true } ); // null: the model could not be asked; []: it has no question
			questions = list; picks = list.map( () => ( { chosen: [], own: '' } ) ); title.textContent = 'Before I start'; sub.textContent = 'Tap what fits. Whatever you leave open, the model decides.'; go.hidden = false; const wanted = [];
			list.forEach( ( q, i ) => {

				const box = el( 'div', 'ask' ), grid = el( 'div', 'modegrid' ), own = el( 'input', 'askown' ); box.append( el( 'div', 'asktopic', `${ i + 1 } of ${ list.length } · ${ q.topic }` ), el( 'div', 'asktext', q.ask + ( q.several ? ' (more than one is fine)' : '' ) ) );
				own.type = 'text'; own.placeholder = 'Something else…'; own.setAttribute( 'aria-label', q.ask ); own.oninput = () => { picks[ i ].own = own.value; }; own.onkeydown = ( e ) => { e.stopPropagation(); if ( e.key === 'Enter' ) { e.preventDefault(); go.focus(); } };
				q.answers.forEach( ( o, k ) => {

					const b = el( 'button', 'mode' ), t = el( 'div' ); b.type = 'button'; b.setAttribute( 'aria-pressed', 'false' ); t.append( el( 'b', null, o.label ) ); if ( o.means ) t.append( el( 'span', null, o.means ) ); b.append( t );
					b.onclick = () => { const c = picks[ i ].chosen, was = c.includes( k ); picks[ i ].chosen = was ? c.filter( ( x ) => x !== k ) : q.several ? [ ...c, k ] : [ k ]; [ ...grid.children ].forEach( ( x, n ) => { const on = picks[ i ].chosen.includes( n ); x.classList.toggle( 'on', on ); x.setAttribute( 'aria-pressed', String( on ) ); } ); box.classList.toggle( 'answered', ! q.several && picks[ i ].chosen.length > 0 ); }; // answered: only the choice stays, the next question moves up; another tap opens it again
					grid.append( b );
					if ( search ) for ( const words of o.things ) wanted.push( { o, b, words, got: Promise.resolve( search( words ) ).catch( () => [] ) } );

				} );
				box.append( grid, own ); body.append( box );

			} );
			card.scrollIntoView?.( { block: 'start' } );
			( async () => { // the searches run side by side; the pictures are given out in order, so no two answers show the same one

				const used = new Set(); for ( const { o, b, words, got } of wanted ) {

					const m = pickThing( words, await got, used ); if ( ! m || over ) continue; used.add( m.id );
					let row = b.querySelector( '.askpics' ); if ( ! row ) { row = el( 'div', 'askpics' ); b.prepend( row ); b.classList.add( 'pic' ); }
					const im = el( 'img' ); im.alt = im.title = words; im.onerror = () => { im.remove(); found.set( o, found.get( o ).filter( ( x ) => x.id !== m.id ) ); if ( ! row.children.length ) { row.remove(); b.classList.remove( 'pic' ); } }; found.set( o, [ ...( found.get( o ) || [] ), { ...m, words } ] ); im.src = m.thumb; row.append( im );

				}

			} )();

		} };

}
