// Model and provider picker, drawn like the ComfyUI MCP panel's (.cmcp-model-pop):
// Model / Provider tabs, a search over every connected provider's models, "Recently used"
// with a check on the active model and × to forget it, then each provider's model list.
// Providers are OpenAI-compatible /v1 endpoints; their models come from GET /models
// through the page's own server (/llm/models?base=...).

const BUILTIN = [
	{ id: 'local8080', name: 'Strata :8080', base: 'http://127.0.0.1:8080/v1', note: ':8080 · Qwen 4 SC117, the daily pick' },
	{ id: 'local8081', name: 'llama.cpp :8081', base: 'http://127.0.0.1:8081/v1', note: ':8081 · Qwen 27B' },
	// The other 2026-12-19 picks (model-profiles.json), so their "Tuned for this PC" rows can show running.
	{ id: 'local8084', name: 'Inkling :8084', base: 'http://127.0.0.1:8084/v1', note: ':8084 · Inkling 2 Mini (llama.cpp)' },
	{ id: 'local8085', name: 'NemoChonk :8085', base: 'http://127.0.0.1:8085/v1', note: ':8085 · NemoChonk (Strata fork)' },
	{ id: 'local8086', name: 'Muse :8086', base: 'http://127.0.0.1:8086/v1', note: ':8086 · Muse Glimmer 1.5 (llama.cpp)' },
];

function el( tag, cls, text ) { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; }
function icon( n ) { return el( 'i', 'pi ' + n ); }

export function createPicker( { host, anchor, settings, persist, onSelect, profiles = () => null } ) {

	settings.providers ??= [];  // custom endpoints the user added
	settings.recents ??= [];    // [{ model, provider }]
	const providers = () => [ ...BUILTIN, ...settings.providers ];
	const status = new Map();   // provider id -> { state: 'ok'|'off'|'wait', models: [], error }
	let tab = 'model', query = '';

	const pop = el( 'div', 'popover model-pop' );
	pop.hidden = true;
	const nav = el( 'div', 'model-nav' );
	const tabModel = el( 'button', null, 'Model' ), tabProv = el( 'button', null, 'Provider' );
	nav.append( tabModel, tabProv );
	const body = el( 'div', 'model-body' );
	pop.append( nav, body );
	host.append( pop );

	tabModel.onclick = () => { tab = 'model'; render(); };
	tabProv.onclick = () => { tab = 'provider'; render(); };

	async function refresh( p ) {

		status.set( p.id, { ...( status.get( p.id ) || { models: [] } ), state: 'wait' } );
		render();
		try {

			const r = await fetch( '/llm/models?base=' + encodeURIComponent( p.base ) );
			const d = await r.json();
			if ( ! r.ok ) throw new Error( d.error || r.status );
			status.set( p.id, { state: 'ok', models: ( d.data || [] ).map( ( m ) => m.id ).filter( Boolean ) } );

		} catch ( e ) {

			status.set( p.id, { state: 'off', models: [], error: String( e.message || e ) } );

		}

		if ( ! pop.hidden ) render();

	}

	const refreshAll = () => Promise.all( providers().map( refresh ) );

	function isActive( model, pid ) {

		const p = providers().find( ( x ) => x.id === pid );
		return p && p.base === settings.base && ( settings.model || status.get( pid )?.models?.[ 0 ] ) === model;

	}

	function choose( model, pid ) {

		const p = providers().find( ( x ) => x.id === pid );
		if ( ! p ) return;
		settings.preset = p.id;
		settings.base = p.base;
		settings.model = model;
		settings.recents = [ { model, provider: pid }, ...settings.recents.filter( ( r ) => ! ( r.model === model && r.provider === pid ) ) ].slice( 0, 8 );
		persist();
		close();
		onSelect?.( { model, provider: p } );

	}

	function modelRow( model, pid, { removable = false } = {} ) {

		const p = providers().find( ( x ) => x.id === pid );
		const row = el( 'div', 'model-option-row' );
		const b = el( 'button', 'modelrow' + ( isActive( model, pid ) ? ' active' : '' ) );
		b.append( el( 'span', 'lbl', model ), el( 'span', 'provtag', p?.name || pid ), el( 'i', 'pi pi-check check' + ( isActive( model, pid ) ? ' on' : '' ) ) );
		b.title = `${ model } · ${ p?.base || '' }`;
		b.onclick = () => choose( model, pid );
		row.append( b );
		if ( removable ) {

			const x = el( 'button', 'modelrecent-x' );
			x.title = 'Remove from recently used';
			x.append( icon( 'pi-times' ) );
			x.onclick = ( e ) => { e.stopPropagation(); settings.recents = settings.recents.filter( ( r ) => ! ( r.model === model && r.provider === pid ) ); persist(); render(); };
			row.append( x );

		}

		return row;

	}

	function profileRow( m, prof ) {

		const base = `http://127.0.0.1:${ m.port }/v1`;
		const pending = /^pending/i.test( m.status || '' );
		const ctx = m.context?.[ m.default_preset || prof.default_preset ] || Object.values( m.context || {} )[ 0 ];
		const tok = ctx?.tok_s ?? m.tok_s;
		const live = providers().some( ( p ) => p.base === base && status.get( p.id )?.state === 'ok' );
		const active = settings.profile === m.id && settings.base === base;
		const row = el( 'div', 'model-option-row' );
		const b = el( 'button', 'modelrow profile' + ( active ? ' active' : '' ) );
		const main = el( 'span', 'lbl' );
		const meta = pending ? 'being tuned' : [
			tok != null ? `${ tok } tok/s` : null,
			ctx?.viewport_free_gb != null ? `${ ctx.viewport_free_gb } GB room for the viewport` : null,
		].filter( Boolean ).join( ' · ' );
		main.append( el( 'span', 'pname', m.label ), el( 'span', 'pmeta', meta || 'not measured yet' ) );
		b.append( main, el( 'span', 'provtag', ( live ? '● ' : '' ) + ':' + m.port ), el( 'i', 'pi pi-check check' + ( active ? ' on' : '' ) ) );
		b.title = `${ m.label } · ${ m.engine } · port ${ m.port }${ live ? ' (running)' : ' (not running)' }\n${ m.status || '' }${ m.notes ? '\n' + m.notes : '' }`;
		b.onclick = () => {

			settings.profile = m.id;
			settings.base = base;
			settings.model = '';
			settings.contextPreset = m.default_preset || prof.default_preset || settings.contextPreset;
			persist();
			close();
			onSelect?.( { model: m.label, provider: { id: 'profile', name: m.engine, base }, profile: m } );

		};
		row.append( b );
		return row;

	}

	function renderModels() {

		const search = el( 'label', 'search' );
		const input = el( 'input' );
		input.placeholder = 'Search models across connected providers…';
		input.value = query;
		input.oninput = () => { query = input.value; renderList(); };
		search.append( icon( 'pi-search' ), input );
		const list = el( 'div', 'modelresults' );
		body.append( search, list );

		function renderList() {

			list.replaceChildren();
			const q = query.trim().toLowerCase();
			const match = ( m, pid ) => ! q || m.toLowerCase().includes( q ) || ( providers().find( ( p ) => p.id === pid )?.name || '' ).toLowerCase().includes( q );
			const recents = settings.recents.filter( ( r ) => providers().some( ( p ) => p.id === r.provider ) && match( r.model, r.provider ) );
			if ( recents.length && ! q ) {

				list.append( el( 'div', 'pop-section', 'Recently used' ) );
				for ( const r of recents ) list.append( modelRow( r.model, r.provider, { removable: true } ) );

			}

			// Measured launch profiles for this machine (shared/agent-core/model-profiles.json)
			const prof = profiles();
			const pm = ( prof?.models || [] ).filter( ( m ) => ! q || ( m.label + ' ' + m.engine ).toLowerCase().includes( q ) );
			if ( pm.length ) {

				list.append( el( 'div', 'pop-section', 'Tuned for this PC' ) );
				for ( const m of pm ) list.append( profileRow( m, prof ) );

			}

			let any = recents.length > 0 || pm.length > 0;
			for ( const p of providers() ) {

				const st = status.get( p.id );
				if ( st?.state !== 'ok' ) continue;
				const models = st.models.filter( ( m ) => match( m, p.id ) && ( q || ! settings.recents.some( ( r ) => r.model === m && r.provider === p.id ) ) );
				if ( ! models.length ) continue;
				any = true;
				list.append( el( 'div', 'pop-section', p.name ) );
				for ( const m of models ) list.append( modelRow( m, p.id ) );

			}

			if ( ! any ) {

				const waiting = providers().some( ( p ) => status.get( p.id )?.state === 'wait' );
				list.append( el( 'div', 'modelempty', waiting ? 'Looking for models…' : q ? `No model matches "${ query }".` : 'No provider is connected. Start llama.cpp or Strata, or add an endpoint under Provider.' ) );

			}

		}

		renderList();
		setTimeout( () => input.focus(), 0 );

	}

	function renderProviders() {

		const list = el( 'div', 'modelresults' );
		list.append( el( 'div', 'pop-section', 'OpenAI-compatible endpoints' ) );
		for ( const p of providers() ) {

			const st = status.get( p.id ) || {};
			const row = el( 'div', 'model-option-row' );
			const b = el( 'button', 'modelrow prov' + ( p.base === settings.base ? ' active' : '' ) );
			const dot = el( 'span', 'dot ' + ( st.state === 'ok' ? 'connected' : st.state === 'wait' ? 'connecting' : '' ) );
			const text = el( 'span', 'provtext' );
			text.append( el( 'span', 'lbl', p.name ), el( 'span', 'sub', st.state === 'ok' ? `${ p.note || p.base } · ${ st.models.length } model${ st.models.length === 1 ? '' : 's' }` : st.state === 'wait' ? 'connecting…' : `${ p.note || p.base } · offline` ) );
			b.append( dot, text, el( 'i', 'pi pi-check check' + ( p.base === settings.base ? ' on' : '' ) ) );
			b.title = p.base;
			b.onclick = () => { if ( st.state === 'ok' && st.models.length ) choose( settings.base === p.base && settings.model ? settings.model : st.models[ 0 ], p.id ); else refresh( p ); };
			row.append( b );
			if ( ! BUILTIN.includes( p ) ) {

				const x = el( 'button', 'modelrecent-x' );
				x.title = 'Remove this endpoint';
				x.append( icon( 'pi-times' ) );
				x.onclick = ( e ) => { e.stopPropagation(); settings.providers = settings.providers.filter( ( q ) => q !== p ); settings.recents = settings.recents.filter( ( r ) => r.provider !== p.id ); persist(); render(); };
				row.append( x );

			}

			list.append( row );

		}

		const add = el( 'form', 'prov-add' );
		const name = el( 'input' ), url = el( 'input' );
		name.placeholder = 'Name (e.g. LM Studio)';
		url.placeholder = 'http://127.0.0.1:1234/v1';
		url.spellcheck = name.spellcheck = false;
		const go = el( 'button', 'prov-add-btn' );
		go.type = 'submit';
		go.append( icon( 'pi-plus' ), el( 'span', null, 'Add' ) );
		add.append( el( 'div', 'pop-section', 'Add a custom endpoint' ), name, url, go );
		add.onsubmit = ( e ) => {

			e.preventDefault();
			let base = url.value.trim();
			if ( ! base ) return;
			if ( ! /^https?:\/\//.test( base ) ) base = 'http://' + base;
			const p = { id: 'custom-' + Date.now().toString( 36 ), name: name.value.trim() || 'Custom endpoint', base, note: base.replace( /^https?:\/\//, '' ) };
			settings.providers.push( p );
			persist();
			refresh( p );

		};
		body.append( list, add );

	}

	function render() {

		if ( pop.hidden ) return;
		tabModel.setAttribute( 'aria-pressed', tab === 'model' );
		tabProv.setAttribute( 'aria-pressed', tab === 'provider' );
		body.replaceChildren();
		if ( tab === 'model' ) renderModels(); else renderProviders();

	}

	function open() { pop.hidden = false; anchor.setAttribute( 'aria-expanded', 'true' ); render(); refreshAll(); }
	function close() { pop.hidden = true; anchor.setAttribute( 'aria-expanded', 'false' ); }
	function toggle() { pop.hidden ? open() : close(); }

	anchor.onclick = toggle;
	document.addEventListener( 'pointerdown', ( e ) => { if ( ! pop.hidden && ! pop.contains( e.target ) && ! anchor.contains( e.target ) ) close(); } );
	document.addEventListener( 'keydown', ( e ) => { if ( e.key === 'Escape' && ! pop.hidden ) close(); } );

	return { open, close, toggle, refreshAll, providers };

}
