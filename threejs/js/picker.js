// Model and provider picker, drawn like the ComfyUI MCP panel's (.cmcp-model-pop):
// Model / Provider tabs, a search over every connected provider's models, "Recently used"
// with a check on the active model and × to forget it, then each provider's model list.
// Providers are OpenAI-compatible /v1 endpoints; their models come from GET /models
// through the page's own server (/llm/models?base=...).

// The servers every panel knows (shared/agent-core/providers.json: LM Studio, Ollama, llama.cpp :8080), plus
// any in providers.local.json beside it (your own, never shipped). app.js fills this from /api/firstrun.
const BUILTIN = [];
let showAllProfiles = false; // true when a providers.local.json exists (the machine the profiles were measured on)
export function setBuiltin( presets, { hasLocal = false, cloud = [] } = {} ) { BUILTIN.splice( 0, BUILTIN.length, ...presets, ...cloud ); showAllProfiles = hasLocal; }
// Cloud providers (providers.json cloud_presets) need the user's own API key. The key is typed here once and sent to
// the panel's server (POST /api/keys), which keeps it on this PC; the page only ever sees "set" and the last four.
let keys = {};
async function loadKeys() { try { keys = ( await ( await fetch( '/api/keys' ) ).json() ).keys || {}; } catch { keys = {}; } return keys; }

function el( tag, cls, text ) { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; }
function icon( n ) { return el( 'i', 'pi ' + n ); }

export function createPicker( { host, anchor, settings, persist, onSelect, profiles = () => null } ) {

	settings.providers ??= [];  // custom endpoints the user added
	settings.recents ??= [];    // [{ model, provider }]
	const providers = () => [ ...BUILTIN, ...settings.providers ];
	const status = new Map();   // provider id -> { state: 'ok'|'off'|'wait', models: [], error }
	let tab = 'model', query = '';
	// Start button (server: model-start.mjs). The page only ever sends a model id; what runs is set on the server.
	let startInfo = { models: [], gpu: {} }, startJob = null; // startJob: { id, state: 'confirm'|'stopping'|'starting'|'loading'|'ready'|'failed', plan, error }
	const START_LABEL = { stopping: 'Stopping…', starting: 'Starting…', loading: 'Loading…', ready: 'Ready' };
	const post = ( url, body ) => fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } ).then( ( r ) => r.json() ).catch( ( e ) => ( { ok: false, error: String( e.message || e ) } ) );
	const loadStart = () => fetch( '/api/model-start' ).then( ( r ) => r.json() ).then( ( d ) => { if ( Array.isArray( d.models ) ) { startInfo = d; if ( ! pop.hidden ) render(); } } ).catch( () => {} );
	const working = () => !! startJob && [ 'stopping', 'starting', 'loading' ].includes( startJob.state );
	async function askStart( m ) {

		const plan = await post( '/api/model-start/plan', { id: m.id } );
		if ( ! plan.ok ) { startJob = { id: m.id, state: 'failed', error: plan.error || 'It could not be started.' }; return render(); }
		if ( plan.will_stop?.length || plan.stays_on?.length ) { startJob = { id: m.id, state: 'confirm', plan }; return render(); } // warn before stopping anything
		return runStart( m );

	}
	async function runStart( m, prof ) {

		const r = await post( '/api/model-start', { id: m.id, confirm: true } );
		if ( ! r.ok ) { startJob = { id: m.id, state: 'failed', error: r.error || 'It could not be started.' }; return render(); }
		startJob = { id: m.id, state: r.state };
		render();
		while ( working() && startJob.id === m.id ) {

			await new Promise( ( z ) => setTimeout( z, 800 ) );
			const s = await fetch( '/api/model-start/status?id=' + encodeURIComponent( m.id ) ).then( ( x ) => x.json() ).catch( () => null );
			if ( ! s || s.state === startJob.state ) continue;
			startJob = { id: m.id, state: s.state === 'idle' ? 'failed' : s.state, error: s.error };
			if ( startJob.state === 'ready' ) { await refreshAll(); chooseProfile( m, prof || profiles(), { keepOpen: true } ); }
			render();

		}

	}
	function chooseProfile( m, prof, { keepOpen = false } = {} ) {

		const base = `http://127.0.0.1:${ m.port }/v1`;
		settings.profile = m.id;
		settings.base = base;
		settings.model = '';
		settings.contextPreset = m.default_preset || prof?.default_preset || settings.contextPreset;
		persist();
		if ( ! keepOpen ) close();
		onSelect?.( { model: m.label, provider: { id: 'profile', name: m.engine, base }, profile: m } );

	}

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

		if ( p.cloud && ! keys[ p.id ]?.set ) { status.set( p.id, { state: 'nokey', models: [] } ); if ( ! pop.hidden ) render(); return; }
		status.set( p.id, { ...( status.get( p.id ) || { models: [] } ), state: 'wait' } );
		render();
		try {

			const r = await fetch( '/llm/models?base=' + encodeURIComponent( p.base ) );
			const d = await r.json();
			if ( ! r.ok ) throw new Error( d.error || r.status );
			const listed = ( d.data || [] ).map( ( m ) => m.id ).filter( Boolean );
			status.set( p.id, { state: 'ok', models: p.cloud && p.models?.length ? [ ...p.models, ...listed.filter( ( m ) => ! p.models.includes( m ) ) ] : listed } );

		} catch ( e ) {

			// a cloud provider with a saved key whose model list we can't read: offer the models we know it has
			status.set( p.id, p.cloud && p.models?.length ? { state: 'ok', models: [ ...p.models ], error: String( e.message || e ) } : { state: 'off', models: [], error: String( e.message || e ) } );

		}

		if ( ! pop.hidden ) render();

	}

	const refreshAll = () => loadKeys().then( () => Promise.all( providers().map( refresh ) ) );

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
		b.onclick = () => chooseProfile( m, prof );
		row.append( b );
		const info = startInfo.models.find( ( x ) => x.id === m.id ), mine = startJob?.id === m.id ? startJob : null;
		if ( ! info?.can_start ) return row;
		// Start: stops the other local models (after a warning) and starts this one.
		const go = el( 'button', 'modelstart' + ( mine && START_LABEL[ mine.state ] ? ' busy' : '' ), ( mine && START_LABEL[ mine.state ] ) || ( live ? 'Restart' : 'Start' ) );
		go.disabled = working() || !! startInfo.gpu?.held;
		go.title = startInfo.gpu?.held ? `The GPU is in use by ${ startInfo.gpu.holder || 'another job' }.` : live ? 'Stop this model and start it again' : 'Stop the other local models and start this one';
		go.onclick = ( e ) => { e.stopPropagation(); go.disabled = true; askStart( m ); };
		row.append( go );
		if ( ! mine || ( mine.state !== 'confirm' && mine.state !== 'failed' ) ) return row;
		const wrap = el( 'div', 'modelstart-wrap' ), note = el( 'div', 'modelstart-note' + ( mine.state === 'failed' ? ' err' : '' ) );
		if ( mine.state === 'failed' ) note.append( el( 'span', null, mine.error ) );
		else {

			const names = ( l ) => l.map( ( x ) => `${ x.name } (${ x.where })` ).join( ', ' );
			const p = mine.plan, text = [ p.will_stop?.length ? `This stops ${ names( p.will_stop ) }. Anything it is doing is lost.` : '', p.stays_on?.length ? `${ names( p.stays_on ) } keeps running: no stop command is set for it.` : '' ].filter( Boolean ).join( ' ' );
			const yes = el( 'button', 'modelstart yes', p.will_stop?.length ? 'Stop and start' : 'Start anyway' ), no = el( 'button', 'modelstart', 'Cancel' );
			yes.onclick = ( e ) => { e.stopPropagation(); runStart( m, prof ); };
			no.onclick = ( e ) => { e.stopPropagation(); startJob = null; render(); };
			note.append( el( 'span', null, text ), yes, no );

		}
		wrap.append( row, note );
		return wrap;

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
			// Elsewhere these rows were measured on the test PC, so only the ones running here are shown.
			const running = ( m ) => providers().some( ( p ) => p.base === `http://127.0.0.1:${ m.port }/v1` && status.get( p.id )?.state === 'ok' );
			const pm = ( prof?.models || [] ).filter( ( m ) => ( showAllProfiles || running( m ) ) && ( ! q || ( m.label + ' ' + m.engine ).toLowerCase().includes( q ) ) );
			if ( pm.length ) {

				list.append( el( 'div', 'pop-section', showAllProfiles ? 'Tuned for this PC' : 'Measured on the test PC' ) );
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
				list.append( el( 'div', 'modelempty', waiting ? 'Looking for models…' : q ? `No model matches "${ query }".` : 'No provider is connected. Start LM Studio, Ollama or llama.cpp, or add an endpoint under Provider.' ) );

			}

		}

		renderList();
		setTimeout( () => input.focus(), 0 );

	}

	function renderProviders() {

		const list = el( 'div', 'modelresults' );
		list.append( el( 'div', 'pop-section', 'OpenAI-compatible endpoints' ) );
		let cloudHeader = false;
		for ( const p of providers() ) {

			if ( p.cloud && ! cloudHeader ) { cloudHeader = true; list.append( el( 'div', 'pop-section', 'Cloud, with your own API key' ) ); }

			const st = status.get( p.id ) || {};
			const row = el( 'div', 'model-option-row' );
			const b = el( 'button', 'modelrow prov' + ( p.base === settings.base ? ' active' : '' ) );
			const dot = el( 'span', 'dot ' + ( st.state === 'ok' ? 'connected' : st.state === 'wait' ? 'connecting' : '' ) );
			const text = el( 'span', 'provtext' );
			const where = p.cloud ? p.base.replace( /^https?:\/\//, '' ) : p.note || p.base;
			text.append( el( 'span', 'lbl', p.name ), el( 'span', 'sub', st.state === 'ok' ? `${ where } · ${ st.models.length } model${ st.models.length === 1 ? '' : 's' }` : st.state === 'wait' ? 'connecting…' : st.state === 'nokey' || ( p.cloud && ! keys[ p.id ]?.set ) ? `${ where } · needs an API key` : `${ where } · offline` ) );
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
			if ( p.cloud ) list.append( keyBox( p ) );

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

	/** The API key line under a cloud provider: masked when saved, a password box when not. */
	function keyBox( p ) {

		const box = el( 'div', 'keybox' );
		box.dataset.provider = p.id;
		const k = keys[ p.id ];
		const line = el( 'div', 'keyline' );
		const save = async ( body ) => {

			const r = await fetch( '/api/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { provider: p.id, ...body } ) } ).then( ( x ) => x.json() ).catch( ( e ) => ( { error: e.message } ) );
			if ( r.error ) { msg.textContent = r.error; return; }
			keys = r.keys || {};
			await refresh( p );
			render();

		};
		const msg = el( 'span', 'keymsg' );
		if ( k?.set ) {

			line.append( icon( 'pi-key' ), el( 'span', 'keyset', `Key saved ····${ k.last4 }` ) );
			const ch = el( 'button', 'keybtn', 'Change' ), rm = el( 'button', 'keybtn', 'Remove' );
			ch.onclick = () => { keys = { ...keys, [ p.id ]: null }; render(); };
			rm.onclick = () => save( { remove: true } );
			line.append( ch, rm );

		} else {

			const form = el( 'form', 'keyform' );
			const input = el( 'input' );
			input.type = 'password'; input.autocomplete = 'off'; input.spellcheck = false; input.name = 'k-' + p.id;
			input.placeholder = p.key_hint || 'API key';
			const go = el( 'button', 'keybtn', 'Save' ); go.type = 'submit';
			form.append( icon( 'pi-key' ), input, go );
			form.onsubmit = ( e ) => { e.preventDefault(); const v = input.value; input.value = ''; if ( v.trim() ) save( { key: v } ); };
			line.append( form );
			if ( p.key_url ) { const a = el( 'a', 'keylink', 'Get a key' ); a.href = p.key_url; a.target = '_blank'; a.rel = 'noopener'; line.append( a ); }

		}

		box.append( line );
		const info = el( 'div', 'keynote' );
		info.append( el( 'span', p.tested ? 'tested' : 'untested', p.tested ? 'Tested by us' : 'Not tested by us yet' ),
			el( 'span', null, ` · Your prompts and scene go to ${ p.name }, billed to your key. The key stays on this PC.` ) );
		box.append( info, msg );
		return box;

	}

	function render() {

		if ( pop.hidden ) return;
		tabModel.setAttribute( 'aria-pressed', tab === 'model' );
		tabProv.setAttribute( 'aria-pressed', tab === 'provider' );
		body.replaceChildren();
		if ( tab === 'model' ) renderModels(); else renderProviders();

	}

	function open() { pop.hidden = false; anchor.setAttribute( 'aria-expanded', 'true' ); render(); refreshAll(); loadStart(); }
	function close() { pop.hidden = true; anchor.setAttribute( 'aria-expanded', 'false' ); }
	function toggle() { pop.hidden ? open() : close(); }

	anchor.onclick = toggle;
	document.addEventListener( 'pointerdown', ( e ) => { if ( ! pop.hidden && ! pop.contains( e.target ) && ! anchor.contains( e.target ) ) close(); } );
	document.addEventListener( 'keydown', ( e ) => { if ( e.key === 'Escape' && ! pop.hidden ) close(); } );

	return { open, close, toggle, refreshAll, providers };

}
