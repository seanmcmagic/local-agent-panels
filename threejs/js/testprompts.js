// The Test prompts page: ready-made prompts (examples/test-prompts.json, the private test-prompts.local.json and the
// ccore dataset), one-click runs with the current model, the last result of each, and Compare views.
// The server side is testlib.mjs; harness/suite.mjs fills the same results headless.
import { runMetrics } from './run-metrics.js';
import { modeById } from './modes.js';

import { createCritique } from './critique-ui.js';
import { withLesson } from '/shared/agent-core/critique.mjs';

const el = ( tag, cls, text ) => { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; };
const icon = ( name ) => el( 'i', 'pi ' + name );
const getJSON = ( u ) => fetch( u ).then( ( r ) => r.json() );
const fmtTime = ( s ) => s == null ? '' : s < 60 ? `${ Math.round( s ) } s` : `${ Math.floor( s / 60 ) } min ${ Math.round( s % 60 ) } s`;
const modelName = ( r ) => r.label || ( r.model || 'model' ).replace( /\.gguf$/i, '' ).replace( /^.*[\\/]/, '' ).slice( 0, 28 );

/** A count for the page: "1,234", or blank for a missing or non-numeric value (never "NaN"). */
const count = ( n ) => ( n == null || n === '' || ! Number.isFinite( Number( n ) ) ? '' : Number( n ).toLocaleString() );

export function createTestPrompts( { view, agent, vp, settings, setMode, newChat, getMode, sceneCount, onRunStart, onTesting } ) {

	const critique = createCritique( { settings } );

	const page = el( 'div', 'tp' ); page.hidden = true;
	const rail = el( 'nav', 'tp-rail' ), main = el( 'div', 'tp-main' );
	page.append( rail, main );
	view.append( page );

	// View tabs over the viewport
	const tabs = el( 'div', 'view-tabs' );
	const tabView = el( 'button', 'on' ), tabTests = el( 'button' );
	tabView.append( icon( 'pi-box' ), 'Viewport' ); tabTests.append( icon( 'pi-list-check' ), 'Test prompts' );
	// Character: not a page but a switch for Character mode, which opens the Humanoit pane beside the viewport.
	const tabChar = el( 'button' ); tabChar.id = 'charTab'; tabChar.title = 'Create a character in Humanoit';
	tabChar.append( icon( 'pi-user-edit' ), 'Character' );
	// 3D print: the same kind of switch. Shown only when Sculta was found (app.js refreshSculta).
	const tabPrint = el( 'button' ); tabPrint.id = 'printTab'; tabPrint.title = 'Design a part for your 3D printer'; tabPrint.hidden = true;
	tabPrint.append( icon( 'pi-box' ), '3D print' );
	tabPrint.onclick = () => { show( false ); setMode( getMode() === 'print' ? null : 'print' ); };
	tabs.append( tabView, tabTests, tabChar, tabPrint );
	view.append( tabs );
	// Pages that fill the view: Test prompts (true), or one added with addPage (its id). false is the viewport.
	const pages = new Map(); // id -> { page, tab, onShow }
	const show = ( which ) => {

		const tests = which === true; page.hidden = ! tests;
		tabView.classList.toggle( 'on', ! which ); tabTests.classList.toggle( 'on', tests );
		for ( const [ id, p ] of pages ) { p.page.hidden = id !== which; p.tab.classList.toggle( 'on', id === which ); }
		if ( tests ) refresh(); else pages.get( which )?.onShow?.();

	};
	function addPage( { id, label, icon: name, title, onShow } ) {

		const p = el( 'div', 'tp' ), tab = el( 'button' ); p.hidden = true; p.id = id + 'Page'; tab.id = id + 'Tab'; tab.title = title || ''; tab.append( icon( name ), label );
		tab.onclick = () => show( id ); view.insertBefore( p, tabs ); tabs.insertBefore( tab, tabTests );
		pages.set( id, { page: p, tab, onShow } ); return { page: p, show };

	}
	tabView.onclick = () => show( false );
	tabTests.onclick = () => show( true );
	tabChar.onclick = () => { show( false ); setMode( getMode() === 'character' ? null : 'character' ); };

	let data = null, results = [], current = 'scenes', compareId = null;
	const dsState = { q: '', domain: '', level: '', voxel: '', sample: '', seed: 1, rows: [], total: 0, offset: 0 };

	async function refresh() {

		[ data, { results } ] = await Promise.all( [ getJSON( '/api/tests' ), getJSON( '/api/results' ) ] );
		drawRail();
		await drawMain();

	}

	const lastResult = ( id ) => results.filter( ( r ) => r.prompt_id === id ).at( - 1 ) || null;

	function drawRail() {

		rail.replaceChildren( el( 'h5', null, 'PROMPTS' ) );
		const btn = ( id, ic, name, n ) => { const b = el( 'button', id === current ? 'on' : '' ); b.append( icon( ic ), el( 'span', null, name ), el( 'span', 'n', count( n ) ) ); b.onclick = () => { current = id; drawRail(); drawMain(); }; rail.append( b ); };
		for ( const g of data.groups ) btn( g.id, g.icon || 'pi-list', g.name, data.prompts.filter( ( p ) => p.group === g.id ).length );
		btn( 'dataset', 'pi-database', 'Dataset', data.dataset ? data.dataset.count : null ); // blank when the dataset is not set up
		rail.append( el( 'h5', null, 'RESULTS' ) );
		btn( 'compare', 'pi-chart-bar', 'Compare models', new Set( results.map( ( r ) => r.prompt_id ) ).size );
		btn( 'runs', 'pi-list', 'All runs', results.length );
		btn( 'pair', 'pi-arrow-right-arrow-left', 'Compare two runs', results.length + cards.length );
		btn( 'lessons', 'pi-book', 'Proposed lessons', null );

	}

	function resultCell( r ) {

		const a = el( 'div', 'tp-res' ), b = el( 'div', 'tp-res' );
		if ( ! r ) { a.append( el( 'span', 'dim', 'Not run yet' ) ); return [ a, b ]; }
		const state = r.finished ? el( 'span', 'ok', 'Finished' ) : el( 'span', r.error ? 'bad' : 'warn', r.error ? 'Failed' : 'Stopped' );
		a.append( state, ` · ${ modelName( r ) }`, el( 'br' ), el( 'span', 'dim', `${ r.rounds ?? '?' } rounds${ r.round_cap && r.rounds >= r.round_cap ? ' (cap)' : '' } · ${ fmtTime( r.wall_s ) }` ) );
		b.append( `${ r.decode_tok_s ? r.decode_tok_s + ' tok/s' : '–' } · ${ r.stages ? r.stages + ' stages' : 'no stages' }`, el( 'br' ),
			el( 'span', r.tool_errors ? 'bad' : 'dim', `${ r.tool_errors ?? 0 } tool error${ r.tool_errors === 1 ? '' : 's' }` ), el( 'span', 'dim', r.objects != null ? ` · ${ r.objects } objects` : '' ) );
		return [ a, b ];

	}

	function thumbFor( p, r ) {

		if ( r?.thumb ) { const i = el( 'img', 'tp-thumb' ); i.src = '/results/thumb/' + encodeURIComponent( r.thumb ); i.alt = ''; return i; }
		if ( p.thumbUrl ) { const i = el( 'img', 'tp-thumb' ); i.src = p.thumbUrl; i.alt = ''; return i; }
		const d = el( 'div', 'tp-thumb none' ); d.append( icon( p.local ? 'pi-lock' : modeById( p.mode )?.icon || 'pi-image' ) ); return d;

	}

	function row( p ) {

		const r = lastResult( p.id );
		const line = el( 'div', 'tp-row' );
		const name = el( 'div', 'tp-name' );
		name.append( el( 'b', null, p.title ), el( 'span', null, p.note || p.preview || ( p.file ? 'examples/prompts/' + p.file : p.text || '' ) ) );
		const tags = el( 'div', 'tp-tags' );
		if ( p.local ) tags.append( el( 'span', 'tp-tag lock', 'local' ) );
		if ( p.domain ) tags.append( el( 'span', 'tp-tag', p.domain ) );
		if ( p.level ) tags.append( el( 'span', 'tp-tag', 'L' + p.level ) );
		if ( p.voxel ) tags.append( el( 'span', 'tp-tag', 'voxel' ) );
		const m = modeById( p.mode );
		if ( m && p.mode !== 'scene' ) tags.append( el( 'span', 'tp-tag mode', m.name ) );
		else if ( ! p.domain ) tags.append( el( 'span', 'tp-tag', 'scene' ) );
		const acts = el( 'div', 'tp-acts' );
		const cmp = el( 'button', 'tp-btn' ); cmp.title = 'Compare runs of this prompt'; cmp.append( icon( 'pi-chart-bar' ) );
		cmp.onclick = () => { compareId = p.id; drawCompare(); };
		const run = el( 'button', 'tp-btn primary' ); run.title = 'Run with the current model'; run.append( icon( 'pi-play' ) );
		run.onclick = () => runPrompts( [ p.id ] );
		acts.append( cmp, run );
		line.append( thumbFor( p, r ), name, tags, ...resultCell( r ), acts );
		return line;

	}

	const head = () => { const h = el( 'div', 'tp-head' ); for ( const t of [ '', 'Prompt', 'Tags', 'Last result', 'Speed and checks', '' ] ) h.append( el( 'span', null, t ) ); return h; };
	const runInfo = () => el( 'span', 'meta', `Run uses ${ agent.server?.model ? ( settings.label || agent.server.model ).replace( /^.*[\\/]/, '' ).slice( 0, 30 ) : 'the current model' } · ${ settings.contextPreset || 'medium' } budget` );
	let compareBox = null;

	async function drawMain() {

		main.replaceChildren();
		compareBox = el( 'div', 'tp-compare' ); compareBox.hidden = true;
		if ( current === 'dataset' ) return drawDataset();
		if ( current === 'compare' ) return drawCompareAll();
		if ( current === 'runs' ) return drawRuns();
		if ( current === 'pair' ) return drawPair();
		if ( current === 'lessons' ) return critique.lessonsPage( main, { prompts: () => data.prompts.map( ( p ) => ( { id: p.id, title: p.title } ) ), rerun: ( id, lesson ) => runPrompts( [ { id, lesson } ] ) } );
		const g = data.groups.find( ( x ) => x.id === current );
		const list = data.prompts.filter( ( p ) => p.group === current );
		const bar = el( 'div', 'tp-bar' );
		bar.append( el( 'span', 'title', g?.name || current ), el( 'span', 'meta', g?.local ? 'From test-prompts.local.json: only on this PC, never shipped.' : `${ list.length } prompts` ), el( 'span', 'spacer' ), runInfo() );
		const all = el( 'button', 'tp-btn primary' ); all.append( icon( 'pi-play' ), `Run all ${ list.length }` ); all.onclick = () => runPrompts( list.map( ( p ) => p.id ) );
		bar.append( all );
		const body = el( 'div', 'tp-list' );
		body.append( head(), ...list.map( row ) );
		main.append( bar, body, compareBox );
		if ( compareId && list.some( ( p ) => p.id === compareId ) ) drawCompare();

	}

	async function loadDataset( more = false ) {

		const qs = new URLSearchParams( { q: dsState.q, domain: dsState.domain, level: dsState.level, voxel: dsState.voxel, sample: dsState.sample, seed: dsState.seed, n: dsState.sample === 'random' ? 10 : 50, offset: more ? dsState.offset : 0 } );
		const r = await getJSON( '/api/dataset?' + qs );
		dsState.total = r.total;
		dsState.rows = more ? [ ...dsState.rows, ...r.rows ] : r.rows;
		dsState.offset = dsState.rows.length;

	}

	const dsPrompt = ( s ) => ( { ...s, title: s.title, mode: 'scene', preview: s.prompt, thumbUrl: s.thumb ? `/dataset/thumb/${ s.sid }.webp` : null } );

	async function drawDataset() {

		const d = data.dataset;
		if ( ! d ) {

			main.append( el( 'div', 'tp-bar' ) );
			main.lastChild.append( el( 'span', 'title', 'Dataset' ), el( 'span', 'meta', 'Not set up. Convert ccore/ThreeJS-3D-Scenes with harness/dataset/convert_ccore.py (see the README).' ) );
			return;

		}
		const bar1 = el( 'div', 'tp-bar' ), bar2 = el( 'div', 'tp-bar' );
		bar1.append( el( 'span', 'title', 'Dataset' ), el( 'span', 'meta', `${ d.name } · ${ count( d.count ) || 0 } scenes · ${ ( d.domains || [] ).length } domains · levels 1-10` ), el( 'span', 'spacer' ) );
		const rnd = el( 'button', 'tp-btn' ); rnd.append( icon( 'pi-refresh' ), 'Random 10' );
		rnd.onclick = async () => { dsState.sample = 'random'; dsState.seed = Math.floor( Math.random() * 1e6 ); await loadDataset(); drawMain(); };
		const per = el( 'button', 'tp-btn' ); per.append( icon( 'pi-th-large' ), 'One per domain' );
		per.onclick = async () => { dsState.sample = 'domain'; dsState.seed = Math.floor( Math.random() * 1e6 ); await loadDataset(); drawMain(); };
		const runShown = el( 'button', 'tp-btn primary' ); runShown.append( icon( 'pi-play' ), `Run ${ Math.min( dsState.rows.length || 0, 50 ) } shown` );
		runShown.onclick = () => runPrompts( dsState.rows.slice( 0, 50 ).map( ( r ) => r.id ) );
		bar1.append( rnd, per, runShown );

		const search = el( 'input', 'tp-in' ); search.placeholder = 'Search titles and prompts'; search.value = dsState.q; search.style.width = '220px';
		let timer = 0;
		search.oninput = () => { clearTimeout( timer ); timer = setTimeout( async () => { dsState.q = search.value.trim(); dsState.sample = ''; await loadDataset(); drawMain(); }, 300 ); };
		const dom = el( 'select', 'tp-sel' );
		dom.append( new Option( 'All domains', '' ), ...d.domains.map( ( x ) => new Option( `${ x.name.replace( /_/g, ' ' ) } (${ x.n })`, x.name ) ) );
		dom.value = dsState.domain;
		dom.onchange = async () => { dsState.domain = dom.value; dsState.sample = ''; await loadDataset(); drawMain(); };
		const lev = el( 'select', 'tp-sel' );
		lev.append( new Option( 'Level 1-10', '' ), new Option( 'Easy (1-3)', '1-3' ), new Option( 'Medium (4-6)', '4-6' ), new Option( 'Hard (7-10)', '7-10' ), ...Array.from( { length: 10 }, ( _, i ) => new Option( 'Level ' + ( i + 1 ), String( i + 1 ) ) ) );
		lev.value = dsState.level;
		lev.onchange = async () => { dsState.level = lev.value; dsState.sample = ''; await loadDataset(); drawMain(); };
		bar2.append( search, dom, lev );
		for ( const [ v, label ] of [ [ '', 'All' ], [ 'false', 'Not voxel' ], [ 'true', 'Voxel' ] ] ) {

			const b = el( 'button', 'tp-btn' + ( dsState.voxel === v ? ' on' : '' ), label );
			b.onclick = async () => { dsState.voxel = v; dsState.sample = ''; await loadDataset(); drawMain(); };
			bar2.append( b );

		}
		bar2.append( el( 'span', 'spacer' ), runInfo() );
		if ( ! dsState.rows.length && ! dsState.total ) await loadDataset();
		const body = el( 'div', 'tp-list' );
		body.append( head(), ...dsState.rows.map( ( s ) => row( dsPrompt( s ) ) ) );
		if ( ! dsState.sample && dsState.rows.length < dsState.total ) {

			const more = el( 'button', 'tp-btn' ); more.append( icon( 'pi-angle-down' ), `Show more (${ ( dsState.total - dsState.rows.length ).toLocaleString() } left)` );
			more.style.margin = '10px 8px';
			more.onclick = async () => { await loadDataset( true ); drawMain(); };
			body.append( more );

		}
		const about = el( 'div', 'tp-about' );
		const a = el( 'a', null, d.name ); a.href = d.url; a.target = '_blank'; a.rel = 'noopener';
		about.append( 'Dataset: ', a, ` (${ d.copyright }, ${ d.license } licence). Prompts are reworded for the panel's tools; the reference scenes are the dataset's own answers, run with the panel's three.js (r188; they were written for 0.160).` );
		main.append( bar1, bar2, body, compareBox, about );
		if ( compareId?.startsWith( 'ds:' ) ) drawCompare();

	}

	function card( r ) {

		const c = el( 'div', 'tp-card' );
		const img = el( 'img' ); img.alt = ''; if ( r.thumb ) img.src = '/results/thumb/' + encodeURIComponent( r.thumb );
		const body = el( 'div', 'body' );
		body.append( el( 'b', null, modelName( r ) ), `${ r.rounds ?? '?' } rounds · ${ fmtTime( r.wall_s ) } · ${ r.decode_tok_s ?? '–' } tok/s`, el( 'br' ) );
		const s = el( 'span', r.finished && ! r.tool_errors ? 'ok' : r.finished ? 'warn' : 'bad', `${ r.stages || 'no' } stages · ${ r.tool_errors ?? 0 } errors · ${ r.finished ? 'finished' : 'not finished' }` );
		body.append( s, el( 'br' ), el( 'span', 'dim', new Date( r.at ).toLocaleString( [], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } ) + ( r.mode && r.mode !== 'scene' ? ' · ' + ( modeById( r.mode )?.name || r.mode ) : '' ) ) );
		c.append( img, body );
		c.onclick = () => openRun( r );
		return c;

	}

	function drawCompare() {

		if ( ! compareBox ) return;
		const id = compareId, rs = results.filter( ( r ) => r.prompt_id === id );
		const latest = new Map(); for ( const r of rs ) latest.set( modelName( r ) + '|' + ( r.mode || '' ), r );
		const list = [ ...latest.values() ];
		const best = list.filter( ( r ) => r.finished ).sort( ( a, b ) => ( a.wall_s || 1e9 ) - ( b.wall_s || 1e9 ) )[ 0 ];
		const title = data.prompts.find( ( p ) => p.id === id )?.title || dsState.rows.find( ( r ) => r.id === id )?.title || rs[ 0 ]?.title || id;
		compareBox.hidden = false;
		const h = el( 'div', 'tp-compare-head' );
		h.append( icon( 'pi-chart-bar' ), el( 'b', null, 'Compare: ' + title ), el( 'span', 'meta', list.length ? 'latest run per model · click a card to open the run and its clip' : 'no runs yet: press Run' ), el( 'span', 'spacer' ) );
		h.firstChild.style.color = 'var(--accent)';
		if ( id.startsWith( 'ds:' ) ) { const b = el( 'button', 'tp-btn' ); b.append( icon( 'pi-arrow-right-arrow-left' ), 'Model vs reference' ); b.onclick = async () => openReference( id.slice( 3 ), list.at( - 1 ), dsState.rows.find( ( r ) => r.id === id ) || await getJSON( '/api/tests/item?id=' + encodeURIComponent( id ) ) ); h.append( b ); }
		const close = el( 'button', 'tp-btn' ); close.append( icon( 'pi-times' ) ); close.onclick = () => { compareId = null; compareBox.hidden = true; }; h.append( close );
		const cards = el( 'div', 'tp-cards' );
		for ( const r of list ) { const c = card( r ); if ( r === best && list.length > 1 ) c.classList.add( 'best' ); cards.append( c ); }
		compareBox.replaceChildren( h, cards );

	}

	function drawCompareAll() {

		const bar = el( 'div', 'tp-bar' );
		bar.append( el( 'span', 'title', 'Compare models' ), el( 'span', 'meta', 'Every prompt that has runs, with the latest run per model' ) );
		const body = el( 'div', 'tp-list' );
		const ids = [ ...new Set( results.map( ( r ) => r.prompt_id ) ) ];
		if ( ! ids.length ) body.append( el( 'div', 'tp-group', 'No runs yet.' ) );
		for ( const id of ids ) {

			compareId = id;
			compareBox = el( 'div', 'tp-compare' );
			drawCompare();
			body.append( compareBox );

		}
		compareId = null;
		main.append( bar, body );

	}

	// ------------------------------------------------ Compare two runs
	// Any two runs side by side: Test prompts results, or build cards (card.json + picture.jpg [+ run-log.json],
	// gallery/FORMAT.md) opened from disk. The numbers are the ones each run recorded; a dash means it wasn't recorded.
	const cards = [];   // { key, card, pic (object URL), log }
	const pick = [ null, null ];

	const fromResult = ( r ) => ( { key: 'r:' + ( r.rid || r.at ), label: `${ r.title || r.prompt_id } · ${ modelName( r ) } · ${ new Date( r.at ).toLocaleString( [], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } ) }`,
		rid: r.rid, prompt_id: r.prompt_id, lesson_id: r.lesson_id || null, title: r.title || r.prompt_id, model: modelName( r ), where: 'local', rounds: r.rounds, seconds: r.wall_s, tool_calls: r.tool_calls, guides_read: r.guides_read, errors: r.tool_errors, fixes: r.fixes,
		finished: r.finished, objects: r.objects, pic: r.thumb ? '/results/thumb/' + encodeURIComponent( r.thumb ) : null, prompt: null, steps: r.steps || null, lesson_text: r.lesson_text || null, reference: r.reference || null } );
	const fromCard = ( x ) => { const c = x.card, n = c.numbers || {}; return { key: x.key, card: c, critKey: [ 'card', c.date, c.title, c.model?.name, n.rounds, n.seconds ].join( ':' ), label: `card: ${ c.title } · ${ c.model?.name } · ${ c.date }`, title: c.title, model: c.model?.name,
		where: `${ c.model?.where || '?' }${ c.model?.provider ? ' (' + c.model.provider + ')' : '' }`, rounds: n.rounds, seconds: n.seconds, tool_calls: n.tool_calls, guides_read: n.guides_read, errors: n.errors, fixes: n.fixes,
		finished: null, objects: n.objects, pic: x.pic, prompt: c.prompt, engine: [ c.engine?.name, c.engine?.version ].filter( Boolean ).join( ' ' ),
		hardware: c.hardware ? [ c.hardware.gpu, c.hardware.vram_gb && c.hardware.vram_gb + ' GB' ].filter( Boolean ).join( ', ' ) : null,
		// three.js run logs: [{ rounds: [{ tools }] }]; Blender's: { calls: [{ name, ok }] }
		steps: ! x.log ? null : x.log.calls ? x.log.calls.map( ( t ) => ( { name: t.name, bad: t.ok === false } ) )
			: ( x.log[ 0 ]?.rounds || [] ).flatMap( ( rd ) => rd.tools || [] ).map( ( t ) => ( { name: t.name, bad: /^Tool failed|error/i.test( String( t.result || '' ).slice( 0, 80 ) ) } ) ) }; };

	async function openCards( files ) {

		// group the picked files by folder: card.json, picture.jpg and run-log.json from the same build go together
		// (a folder pick gives each file its folder; a plain pick doesn't, so files go with the card.json before them)
		const byDir = new Map();
		let seq = 0;
		for ( const f of files ) {

			const rel = f.webkitRelativePath || '';
			const d = rel ? rel.split( '/' ).slice( 0, - 1 ).join( '/' ) : 'pick' + ( f.name === 'card.json' ? ++ seq : seq );
			if ( ! byDir.has( d ) ) byDir.set( d, [] );
			byDir.get( d ).push( f );

		}
		for ( const [ d, fs ] of byDir ) {

			const cj = fs.find( ( f ) => f.name === 'card.json' );
			if ( ! cj ) continue;
			try {

				const card = JSON.parse( await cj.text() );
				const picF = fs.find( ( f ) => f.name === ( card.files?.picture || 'picture.jpg' ) ) || fs.find( ( f ) => /\.(jpe?g|png)$/i.test( f.name ) );
				const logF = fs.find( ( f ) => f.name === ( card.files?.run_log || 'run-log.json' ) );
				cards.push( { key: 'c:' + d + ':' + cards.length, card, pic: picF ? URL.createObjectURL( picF ) : null, log: logF ? JSON.parse( await logF.text() ) : null } );

			} catch { /* not a card */ }

		}

	}

	function drawPair() {

		const all = [ ...cards.map( fromCard ), ...[ ...results ].reverse().map( fromResult ) ];
		if ( ! pick[ 0 ] && all[ 0 ] ) pick[ 0 ] = all[ 0 ].key;
		if ( ! pick[ 1 ] && all[ 1 ] ) pick[ 1 ] = all[ 1 ].key;
		const bar = el( 'div', 'tp-bar' );
		bar.append( el( 'span', 'title', 'Compare two runs' ), el( 'span', 'meta', 'Test prompts results, or build cards opened from disk (Share this build, or the gallery)' ), el( 'span', 'spacer' ) );
		const open = el( 'label', 'tp-btn' ); open.append( icon( 'pi-folder-open' ), 'Open build cards…' );
		const input = el( 'input' ); input.type = 'file'; input.multiple = true; input.accept = '.json,.jpg,.jpeg,.png'; input.hidden = true; input.id = 'pairFiles';
		input.onchange = async function () { const before = cards.length; await openCards( [ ...( this?.files || input.files ) ] ); const added = cards.slice( before ).map( fromCard ); if ( added[ 0 ] ) pick[ 0 ] = added[ 0 ].key; if ( added[ 1 ] ) pick[ 1 ] = added[ 1 ].key; drawRail(); main.replaceChildren(); drawPair(); };
		open.append( input );
		const openDir = el( 'label', 'tp-btn' ); openDir.append( icon( 'pi-folder-open' ), 'Open a folder of cards…' );
		const dirIn = el( 'input' ); dirIn.type = 'file'; dirIn.webkitdirectory = true; dirIn.hidden = true; dirIn.onchange = () => { input.onchange.call( dirIn ); };
		openDir.append( dirIn );
		bar.append( open, openDir );
		const body = el( 'div', 'tp-list pair' );
		if ( all.length < 2 ) { body.append( el( 'div', 'tp-group', 'Two runs are needed: run a test prompt, or open build cards.' ) ); main.append( bar, body ); return; }
		const sel = ( i ) => { const s = el( 'select', 'pair-pick' ); s.dataset.side = i; for ( const o of all ) { const op = el( 'option', null, o.label ); op.value = o.key; op.selected = o.key === pick[ i ]; s.append( op ); } s.onchange = () => { pick[ i ] = s.value; main.replaceChildren(); drawPair(); }; return s; };
		const A = all.find( ( o ) => o.key === pick[ 0 ] ) || all[ 0 ], B = all.find( ( o ) => o.key === pick[ 1 ] ) || all[ 1 ];
		const t = el( 'table', 'pair-table' );
		const tr = ( label, a, b, better ) => {

			const r = el( 'tr' ); r.append( el( 'th', null, label ) );
			const fmt = ( v ) => v == null || v === '' ? '–' : v;
			const ca = el( 'td', null ), cb = el( 'td', null );
			if ( a instanceof Node ) ca.append( a ); else ca.textContent = fmt( a );
			if ( b instanceof Node ) cb.append( b ); else cb.textContent = fmt( b );
			if ( better && a != null && b != null && a !== b ) ( better( a, b ) ? ca : cb ).classList.add( 'better' );
			r.append( ca, cb ); t.append( r );

		};
		const lower = ( a, b ) => a < b;
		const img = ( o ) => { if ( ! o.pic ) return el( 'span', 'dim', 'no picture' ); const i = el( 'img' ); i.src = o.pic; i.alt = o.title; return i; };
		const head = el( 'tr' ); head.append( el( 'th' ) ); for ( const i of [ 0, 1 ] ) { const h = el( 'th' ); h.append( sel( i ) ); head.append( h ); } t.append( head );
		tr( '', img( A ), img( B ) );
		// Character mode "Build from my picture": the user's reference picture, beside the result above.
		if ( A.reference || B.reference ) { const ref = ( o ) => { if ( ! o.reference ) return el( 'span', 'dim', 'no reference' ); const i = el( 'img' ); i.src = o.reference; i.alt = 'reference picture'; return i; }; tr( 'Reference picture', ref( A ), ref( B ) ); }
		tr( 'Model', A.model, B.model );
		tr( 'Where', A.where, B.where );
		if ( A.engine || B.engine ) tr( 'Engine', A.engine, B.engine );
		if ( A.hardware || B.hardware ) tr( 'Hardware', A.hardware, B.hardware );
		tr( 'Rounds', A.rounds, B.rounds, lower );
		tr( 'Time', fmtTime( A.seconds ) || null, fmtTime( B.seconds ) || null );
		t.lastChild.children[ A.seconds < B.seconds ? 1 : 2 ]?.classList.toggle( 'better', A.seconds != null && B.seconds != null && A.seconds !== B.seconds );
		tr( 'Tool calls', A.tool_calls, B.tool_calls );
		tr( 'Guides read', A.guides_read, B.guides_read );
		tr( 'Errors', A.errors, B.errors, lower );
		tr( 'Fixed', A.fixes, B.fixes );
		tr( 'Objects', A.objects, B.objects );
		if ( A.finished != null || B.finished != null ) tr( 'Finished', A.finished == null ? null : A.finished ? 'yes' : 'no', B.finished == null ? null : B.finished ? 'yes' : 'no' );
		if ( A.steps || B.steps ) {

			const steps = ( o ) => { const d = el( 'div', 'pair-steps' ); if ( ! o.steps ) { d.append( el( 'span', 'dim', 'no run log' ) ); return d; } o.steps.forEach( ( s, i ) => d.append( el( 'span', s.bad ? 'bad' : '', `${ i + 1 }. ${ s.name }` ) ) ); return d; };
			tr( 'Steps', steps( A ), steps( B ) );

		}

		if ( A.prompt || B.prompt ) tr( 'Prompt', A.prompt, B.prompt );
		if ( A.lesson_text || B.lesson_text ) tr( 'Lesson used', A.lesson_text, B.lesson_text );
		// Critique: a friendly review of each run by a reviewer model (critique-ui.js)
		const runFor = ( o ) => async () => ( { prompt: o.prompt || ( o.prompt_id ? ( await getJSON( '/api/tests/item?id=' + encodeURIComponent( o.prompt_id ) ).catch( () => null ) )?.text : null ),
			numbers: { rounds: o.rounds, seconds: o.seconds, tool_calls: o.tool_calls, errors: o.errors, fixes: o.fixes, guides_read: o.guides_read, objects: o.objects },
			finished: o.finished, steps: o.steps, images: o.pic ? [ o.pic ] : [], model: o.model, engine: o.engine || 'three.js' } );
		tr( 'Critique', critique.panel( runFor( A ), A.critKey || A.key, { card: A.card, pic: A.pic } ), critique.panel( runFor( B ), B.critKey || B.key, { card: B.card, pic: B.pic } ) );
		body.append( t );
		const prove = critique.proveRow( A, B );
		if ( prove ) body.append( prove );
		main.append( bar, body );

	}

	function drawRuns() {

		const bar = el( 'div', 'tp-bar' );
		bar.append( el( 'span', 'title', 'All runs' ), el( 'span', 'meta', `${ results.length } runs, newest first` ) );
		const body = el( 'div', 'tp-list' ); body.append( head() );
		for ( const r of [ ...results ].reverse() ) {

			const p = { id: r.prompt_id, title: r.title || r.prompt_id, mode: r.mode, note: `${ new Date( r.at ).toLocaleString() } · ${ r.source || 'panel' }` };
			const line = row( p );
			line.replaceChild( resultCell( r )[ 0 ], line.children[ 3 ] );
			line.replaceChild( resultCell( r )[ 1 ], line.children[ 4 ] );
			line.replaceChild( thumbFor( p, r ), line.children[ 0 ] );
			line.children[ 0 ].onclick = () => openRun( r );
			body.append( line );

		}
		main.append( bar, body );

	}

	function modal( title, content ) {

		const back = el( 'div' );
		back.style.cssText = 'position:absolute;inset:0;z-index:9;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:30px';
		const box = el( 'div', 'tp-card' ); box.style.cssText = 'cursor:default;max-width:min(1100px,100%);width:100%;max-height:100%;overflow:auto';
		const h = el( 'div', 'tp-compare-head' ); h.style.padding = '8px 10px';
		const x = el( 'button', 'tp-btn' ); x.append( icon( 'pi-times' ) ); x.onclick = () => back.remove();
		h.append( el( 'b', null, title ), el( 'span', 'spacer' ), x );
		box.append( h, content );
		back.append( box );
		back.onclick = ( e ) => { if ( e.target === back ) back.remove(); };
		page.append( back );

	}

	function openRun( r ) {

		const wrap = el( 'div' );
		if ( r.files?.clip ) { const v = el( 'video' ); v.src = `/api/results/file?rid=${ encodeURIComponent( r.rid ) }&name=clip`; v.controls = true; v.autoplay = true; v.muted = true; v.style.cssText = 'width:100%;display:block;background:#000'; wrap.append( v ); }
		else if ( r.files?.panel || r.thumb ) { const i = el( 'img' ); i.src = r.files?.panel ? `/api/results/file?rid=${ encodeURIComponent( r.rid ) }&name=panel` : '/results/thumb/' + encodeURIComponent( r.thumb ); i.style.cssText = 'width:100%;display:block'; wrap.append( i ); }
		const info = el( 'div', 'body' );
		info.textContent = JSON.stringify( { model: r.model, mode: r.mode, rounds: r.rounds, wall_s: r.wall_s, decode_tok_s: r.decode_tok_s, prefill_tok_s: r.prefill_tok_s, stages: r.stages, tool_errors: r.tool_errors, objects: r.objects, finished: r.finished, error: r.error, run: r.run_dir || r.source }, null, 1 );
		info.style.cssText += ';white-space:pre-wrap;font-family:ui-monospace,Consolas,monospace';
		wrap.append( info );
		modal( `${ r.title || r.prompt_id } · ${ modelName( r ) }`, wrap );

	}

	function openReference( sid, r, it = {} ) {

		const wrap = el( 'div' ); wrap.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px';
		const left = el( 'div' ), right = el( 'div' );
		left.append( el( 'div', 'tp-group', r ? 'Model: ' + modelName( r ) : 'Model: no run yet' ) );
		if ( r?.thumb ) { const i = el( 'img' ); i.src = '/results/thumb/' + encodeURIComponent( r.thumb ); i.style.cssText = 'width:100%;aspect-ratio:16/10;object-fit:contain;background:#111;border-radius:8px'; left.append( i ); }
		right.append( el( 'div', 'tp-group', 'Reference (the dataset\'s answer)' ) );
		const prev = el( 'img' ); prev.src = `/dataset/thumb/${ sid }.webp`; prev.style.cssText = 'width:100%;aspect-ratio:16/10;object-fit:contain;background:#111;border-radius:8px';
		const live = el( 'button', 'tp-btn' ); live.append( icon( 'pi-play' ), 'Run the reference live' ); live.style.marginTop = '6px';
		live.onclick = () => {

			const f = el( 'iframe' );
			f.setAttribute( 'sandbox', 'allow-scripts' ); // no same-origin: the reference cannot touch the panel
			f.src = `/dataset/ref/${ sid }.html`;
			f.style.cssText = 'width:100%;aspect-ratio:16/10;border:0;border-radius:8px;background:#111';
			prev.replaceWith( f ); live.remove();

		};
		if ( it.ref === false ) {

			// The reference scenes are not shipped (about 160 MB): they come from the full dataset and the converter.
			live.replaceChildren( icon( 'pi-info-circle' ), 'No reference scene for this one' ); live.disabled = true;

		}
		right.append( prev, live );
		wrap.append( left, right );
		modal( 'Model vs reference · ' + sid, wrap );

	}

	// ---- running

	let queue = [], running = false;
	async function runPrompts( ids ) {

		queue.push( ...ids );
		if ( running ) return;
		running = true;
		try {

			while ( queue.length ) {

				const job = queue.shift();
				const id = job?.id || job, lesson = job?.lesson || null;   // { id, lesson }: a rerun with one lesson added
				const it = await getJSON( '/api/tests/item?id=' + encodeURIComponent( id ) );
				if ( ! it?.text ) continue;
				if ( agent.busy ) { queue.unshift( job ); await new Promise( ( r ) => setTimeout( r, 1000 ) ); continue; }
				newChat();
				setMode( it.mode || 'auto' );
				onRunStart?.( it ); await onTesting?.( true );
				const n0 = agent.log.length, t0 = performance.now();
				let error = null, run = null;
				try { run = await agent.run( lesson ? withLesson( it.text, lesson ) : it.text ); } catch ( e ) { error = String( e.message || e ); }
				const runs = agent.log.slice( n0 );
				const m = runMetrics( { runs, progress: vp.progress || '', server: agent.server, settings, wall_s: + ( ( performance.now() - t0 ) / 1000 ).toFixed( 1 ), objects: sceneCount(), ok: !! run?.ok, error: error || agent.lastError || null } );
				const thumb = vp.capture( { width: 640, height: 400, type: 'image/jpeg', quality: 0.82 } );
				await fetch( '/api/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { prompt_id: it.id, title: it.title, mode: getMode(), budget: settings.contextPreset, label: settings.label || null, source: 'panel', ...m, thumb,
					lesson_id: lesson?.id || null, lesson_text: lesson?.text || null, steps: stepsOf( runs ) } ) } );
				if ( ! page.hidden ) await refresh();

			}

		} finally { running = false; await onTesting?.( false ); }

	}

	// tool calls in order, for Compare runs and the reviewer (the run log's rounds -> tools)
	const stepsOf = ( runs ) => runs.flatMap( ( r ) => r.rounds || [] ).flatMap( ( rd ) => rd.tools || [] ).slice( 0, 200 )
		.map( ( t ) => ( { name: t.name, bad: /^Tool failed|error/i.test( String( t.result || '' ).slice( 0, 80 ) ) } ) );

	return { show, refresh, runPrompts, addPage };

}
