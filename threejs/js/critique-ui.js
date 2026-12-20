// critique-ui.js — the Critique step and the Proposed lessons list (shared/agent-core/critique.mjs does the asking
// and the parsing; the words are prompts.json critique_* / lessons_*).
//
// A reviewer is the panel's own local model by default, or a cloud model only when its API key is saved. Its request
// goes through the server's /llm proxy like any chat, so the key rules there apply (the key never reaches this page).

import { buildMessages, parseCritique, critiqueRecord, canProve } from '/shared/agent-core/critique.mjs';

const el = ( tag, cls, text ) => { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; };
const icon = ( name ) => el( 'i', 'pi ' + name );
const json = ( u, o ) => fetch( u, o ).then( ( r ) => r.json() );
const post = ( u, body ) => json( u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } );

/** An image URL as a JPEG data URL no wider or taller than max (the reviewer gets small pictures). */
export async function smallPicture( url, max = 768 ) {

	if ( ! url ) return null;
	const img = new Image();
	img.src = url;
	try { await img.decode(); } catch { return null; }
	const k = Math.min( 1, max / Math.max( img.naturalWidth, img.naturalHeight ) );
	const c = document.createElement( 'canvas' );
	c.width = Math.round( img.naturalWidth * k ); c.height = Math.round( img.naturalHeight * k );
	c.getContext( '2d' ).drawImage( img, 0, 0, c.width, c.height );
	return c.toDataURL( 'image/jpeg', 0.85 );

}

export function createCritique( { settings } ) {

	let P = null, saved = null, lessons = null;
	const words = async () => P ??= await json( '/shared/agent-core/prompts.json' ).catch( () => ( {} ) );
	const say = ( k, v = {} ) => String( P?.[ k ] || k ).replace( /\{(\w+)\}/g, ( m, x ) => v[ x ] ?? m );

	async function load() {

		await words();
		saved ??= new Map( ( await json( '/api/critiques' ).catch( () => ( {} ) ) ).critiques?.map( ( c ) => [ c.key, c.critique ] ) || [] );
		lessons ??= ( await json( '/api/lessons' ).catch( () => ( {} ) ) ).lessons || [];

	}

	/** Who can review: the local server the panel uses, then each cloud model whose key is saved. */
	async function reviewers() {

		const fr = await json( '/api/firstrun' ).catch( () => ( {} ) );
		const keys = ( await json( '/api/keys' ).catch( () => ( {} ) ) ).keys || {};
		const list = [];
		if ( settings.base && ! /\/demo\/v1\/?$/.test( settings.base ) ) list.push( { id: 'local', label: `${ settings.label || settings.model || 'Local model' } (this PC)`, base: settings.base, model: settings.model || '', where: 'local' } );
		for ( const c of fr.cloud_presets || [] ) if ( keys[ c.id ]?.set ) for ( const m of c.models || [] ) list.push( { id: c.id + ':' + m, label: `${ m } (${ c.name }, your key)`, base: c.base, model: m, where: 'cloud' } );
		return list;

	}

	/** Ask the reviewer about one run: { prompt, numbers, steps, images (URLs), model, engine, reply }. */
	async function ask( run, reviewer ) {

		await words();
		const images = ( await Promise.all( ( run.images || [] ).map( ( u ) => smallPicture( u ) ) ) ).filter( Boolean );
		const messages = buildMessages( { ...run, images }, P );
		const body = { model: reviewer.model, messages, temperature: 0.4, max_tokens: 900, stream: false, chat_template_kwargs: { enable_thinking: false } };
		const r = await fetch( '/llm/chat/completions?base=' + encodeURIComponent( reviewer.base ), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } );
		const out = await r.json().catch( () => ( {} ) );
		if ( ! r.ok ) throw new Error( out.error?.message || out.error || `the reviewer answered ${ r.status }` );
		const text = out.choices?.[ 0 ]?.message?.content || '';
		const model = out.model || reviewer.model || reviewer.label;
		return critiqueRecord( parseCritique( text ), { reviewer: model, where: reviewer.where, sent: { pictures: images.length, steps: run.steps?.length || 0, prompt: !! run.prompt } } );

	}

	/** The critique as it reads on screen. */
	function view( c, { onLesson } = {} ) {

		const box = el( 'div', 'crit' );
		const by = el( 'div', 'crit-by' );
		by.append( icon( 'pi-sparkles' ), ` ${ say( 'critique_reviewer' ) }: ${ c.reviewer?.model || '?' } (${ c.reviewer?.where || '?' }) · ${ c.sent?.pictures ?? 0 } picture${ c.sent?.pictures === 1 ? '' : 's' }, ${ c.sent?.steps ?? 0 } steps sent` );
		box.append( by );
		if ( ! c.ok ) { box.append( el( 'div', 'crit-note', say( 'critique_unshaped' ) ), el( 'pre', 'crit-raw', c.raw || '' ) ); return box; }
		const sec = ( k, items ) => { const s = el( 'div', 'crit-sec' ); s.append( el( 'b', null, say( k ) ) ); const ul = el( 'ul' ); for ( const t of items ) ul.append( el( 'li', null, t ) ); s.append( ul ); box.append( s ); };
		sec( 'critique_worked', c.worked );
		sec( 'critique_next', c.next );
		const g = el( 'div', 'crit-sec crit-guide' );
		g.append( el( 'b', null, say( 'critique_guide' ) ), el( 'p', null, c.guide ) );
		if ( onLesson ) {

			const add = el( 'button', 'tp-btn crit-add' ); add.append( icon( 'pi-plus' ), say( 'critique_add_lesson' ) );
			add.onclick = async () => { add.disabled = true; await onLesson( c.guide, c ); add.lastChild.textContent = 'Added to proposed lessons'; };
			g.append( add );

		}
		box.append( g, el( 'div', 'crit-note', say( 'critique_note' ) ) );
		return box;

	}

	/** The Critique row for one run in Compare runs: reviewer picker + button, or the saved critique. */
	function panel( run, key, { card = null, pic = null } = {} ) {

		const wrap = el( 'div', 'crit-panel' );
		wrap.dataset.key = key;
		( async () => {

			await load();
			const draw = async () => {

				wrap.replaceChildren();
				const have = saved.get( key );
				const bar = el( 'div', 'crit-bar' );
				const list = await reviewers();
				const pickR = el( 'select', 'crit-reviewer' );
				for ( const r of list ) { const o = el( 'option', null, r.label ); o.value = r.id; pickR.append( o ); }
				const go = el( 'button', 'tp-btn crit-go' ); go.append( icon( 'pi-sparkles' ), have ? 'Critique again' : say( 'critique_button' ) );
				go.disabled = ! list.length;
				if ( ! list.length ) bar.append( el( 'span', 'dim', 'Connect a model (or save a cloud key) to ask for a critique.' ) );
				go.onclick = async () => {

					const r = list.find( ( x ) => x.id === pickR.value ) || list[ 0 ];
					go.disabled = true;
					const st = el( 'div', 'crit-note', say( 'critique_working', { model: r.model || r.label } ) );
					wrap.append( st );
					try {

						const c = await ask( await run(), r );
						saved.set( key, c );
						await post( '/api/critiques', { key, critique: c } );
						await draw();

					} catch ( e ) { st.textContent = 'The critique failed: ' + ( e.message || e ); go.disabled = false; }

				};
				bar.append( pickR, go );
				wrap.append( bar );
				if ( have ) wrap.append( view( have, { onLesson: async ( text ) => { lessons = ( await post( '/api/lessons', { action: 'add', text, source: `critique by ${ have.reviewer?.model || 'a reviewer' }, ${ new Date( have.at ).toLocaleDateString() }` } ) ).lessons || lessons; } } ) );
				if ( have && card ) {

					// put the critique on a copy of the build card (Share this build's folder, still waiting for approval)
					const keep = el( 'button', 'tp-btn crit-card' ); keep.append( icon( 'pi-share-alt' ), 'Save a copy of the card with this critique' );
					const note = el( 'div', 'crit-note' );
					keep.onclick = async () => {

						keep.disabled = true;
						const r = await post( '/api/share/with-critique', { card, critique: have, picture: await smallPicture( pic, 1600 ) } ).catch( ( e ) => ( { error: String( e ) } ) );
						note.textContent = r.ok ? `Saved as ${ r.name } in the shares folder (not approved yet).` : `Not saved: ${ r.leaks ? 'it would share ' + r.leaks.join( ', ' ) : r.error }`;

					};
					wrap.append( keep, note );

				}

			};
			await draw();

		} )();
		return wrap;

	}

	/** "Mark proven" when two runs are the same prompt without and with one lesson (before = without). */
	function proveRow( A, B, refresh ) {

		const id = A.lesson_id || B.lesson_id;
		const [ before, after ] = A.lesson_id === id ? [ B, A ] : [ A, B ];
		if ( ! canProve( id, before, after ) ) return null;
		const row = el( 'div', 'crit-prove' );
		( async () => {

			await load();
			const l = lessons.find( ( x ) => x.id === id );
			if ( ! l ) return;
			row.append( icon( 'pi-flag' ), el( 'span', null, ' ' + say( 'lessons_prove_hint', { text: l.text, side: after === A ? 'left' : 'right' } ) + ' ' ) );
			if ( l.status === 'proven' ) { row.append( el( 'b', null, 'Proven.' ) ); return; }
			const b = el( 'button', 'tp-btn' ); b.append( icon( 'pi-check' ), say( 'lessons_prove' ) );
			b.onclick = async () => { const r = await post( '/api/lessons', { action: 'prove', id, before: before.rid, after: after.rid } ); if ( r.lessons ) lessons = r.lessons; b.replaceWith( el( 'b', null, r.lesson ? 'Proven.' : r.error ) ); refresh?.(); };
			row.append( b );

		} )();
		return row;

	}

	/** The Proposed lessons page: each lesson, where it came from, and "Rerun with this lesson" on a prompt. */
	async function lessonsPage( main, { prompts, rerun } ) {

		await load();
		lessons = ( await json( '/api/lessons' ).catch( () => ( {} ) ) ).lessons || lessons;
		const bar = el( 'div', 'tp-bar' );
		bar.append( el( 'span', 'title', say( 'lessons_title' ) ), el( 'span', 'meta', say( 'lessons_intro' ) ) );
		const body = el( 'div', 'tp-list lessons' );
		for ( const l of lessons ) {

			const card = el( 'div', 'lesson ' + ( l.status === 'proven' ? 'proven' : 'proposed' ) );
			card.dataset.id = l.id;
			card.append( el( 'div', 'lesson-text', l.text ), el( 'div', 'lesson-src dim', l.source || '' ),
				el( 'div', 'lesson-state', l.status === 'proven' ? say( 'lessons_proven', { prompt: l.proven?.prompt_id || '?' } ) : say( 'lessons_proposed' ) ) );
			const row = el( 'div', 'lesson-run' );
			const sel = el( 'select', 'lesson-prompt' );
			for ( const p of prompts() ) { const o = el( 'option', null, p.title ); o.value = p.id; sel.append( o ); }
			const go = el( 'button', 'tp-btn' ); go.append( icon( 'pi-play' ), say( 'lessons_try' ) );
			go.disabled = ! sel.options.length;
			go.onclick = () => rerun( sel.value, l );
			row.append( sel, go );
			card.append( row );
			body.append( card );

		}
		main.append( bar, body );

	}

	return { panel, proveRow, lessonsPage, ask, view, lessonById: async ( id ) => { await load(); return lessons.find( ( l ) => l.id === id ); } };

}
