// The Assets tab: what the free online libraries (libraries.mjs) have to offer, with pictures. Search, look at who made
// it and under which licence, then put it in the scene, save it on this computer, or tell the model to use it.
// The page only ever passes ids to the panel's own server; pictures and models come from there too.

const el = ( tag, cls, text ) => { const e = document.createElement( tag ); if ( cls ) e.className = cls; if ( text != null ) e.textContent = text; return e; };
const icon = ( n ) => el( 'i', 'pi ' + n );
const post = async ( url, body ) => { const r = await fetch( url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body || {} ) } ), j = await r.json().catch( () => ( {} ) ); if ( ! r.ok || j.ok === false ) throw new Error( j.error || `the panel's server answered ${ r.status }` ); return j; };
const metres = ( s ) => `${ s[ 0 ] } m wide, ${ s[ 1 ] } m tall, ${ s[ 2 ] } m deep`;
const ICONS = { all: 'pi-search', 'sketchfab-live': 'pi-share-alt', itch: 'pi-folder-open', scans: 'pi-camera', quaternius: 'pi-flag', polyhaven: 'pi-sun', home: 'pi-home', simready: 'pi-box', rocketbox: 'pi-user', sketchfab: 'pi-palette', saved: 'pi-download' };

// Good places without a door for programs: the user looks and downloads there.
const ELSEWHERE = [
	[ 'Fab', ( q ) => 'https://www.fab.com/search?is_free=1' + ( q ? '&q=' + encodeURIComponent( q ) : '' ), 'Epic\'s shop: scans, buildings, whole places, free and paid' ],
	[ 'GameDev Market', () => 'https://www.gamedevmarket.net/category/3d?orderby=recent&pricing=free', 'Free and paid packs made for games' ],
	[ 'Mixamo', () => 'https://www.mixamo.com', 'Adobe\'s people and movements, free with an Adobe account' ],
	[ 'Meshy', () => 'https://www.meshy.ai/category/characters', 'Models made with AI, many of them characters' ],
	[ 'Tripo', () => 'https://studio.tripo3d.ai/3d-model-gallery/', 'Models made with AI' ],
];
const KEY_PAGE = 'https://sketchfab.com/settings/password';

/**
 * @param {object} o
 * @param {object} o.pages    createTestPrompts(): owns the tabs over the viewport ( addPage )
 * @param {function} o.place  ( item, { height } ) -> what add_asset answered; puts it in the scene
 * @param {function} o.share  ( text, picture | null ) puts a request and its picture in the message box
 * @param {function} o.busy   () -> true while the model is building
 */
export function createLibrary( { pages, place, share, busy } ) {

	const st = { source: 'all', group: '', query: '', items: [], total: 0, seq: 0, open: null, sources: [], saved: 0, next: '', connected: false };
	const { page, show } = pages.addPage( { id: 'assets', label: 'Assets', icon: 'pi-th-large', title: 'Free models you can put in your scene', onShow: () => { if ( ! st.items.length ) load(); else side(); } } );
	page.classList.add( 'lib' );
	const rail = el( 'nav', 'tp-rail' ), main = el( 'div', 'tp-main' ), detail = el( 'aside', 'lib-detail' ); detail.hidden = true;
	page.append( rail, main, detail );

	const bar = el( 'div', 'tp-bar' ), q = el( 'input', 'tp-in lib-q' ), group = el( 'select', 'tp-sel' ), meta = el( 'span', 'meta' ), list = el( 'div', 'lib-grid' ), more = el( 'button', 'tp-btn lib-more', 'Show more' ), note = el( 'div', 'lib-note' );
	q.placeholder = 'Search: sofa, street lamp, woman, tree…'; q.type = 'search'; q.id = 'libSearch'; q.setAttribute( 'aria-label', 'Search the free models' ); group.setAttribute( 'aria-label', 'Kind of thing' );
	bar.append( q, group, meta ); note.setAttribute( 'role', 'status' );
	const scroll = el( 'div', 'lib-scroll' ); const strips = el( 'div' ); scroll.append( note, strips, list, more ); main.append( bar, scroll );

	let timer = 0;
	q.oninput = () => { clearTimeout( timer ); timer = setTimeout( () => { st.query = q.value.trim(); st.group = ''; load(); }, 300 ); };
	group.onchange = () => { st.group = group.value; load(); };
	more.onclick = () => load( true );
	const choose = ( source ) => { st.source = source; st.group = ''; load(); };

	async function load( next = false ) {

		const seq = ++ st.seq; more.disabled = true;
		if ( ! next ) { list.replaceChildren(); strips.replaceChildren(); more.hidden = true; note.textContent = st.sources.length ? 'Looking…' : 'Getting the lists. The first time takes a moment…'; meta.textContent = ''; }
		let r; try { r = await post( '/api/assets/browse', { source: st.source, group: st.group, query: st.query, offset: next ? st.items.filter( ( x ) => ! x.strip ).length : 0, cursor: next ? st.next : '' } ); } catch ( e ) { r = { error: e.message }; }
		if ( seq !== st.seq ) return; // a newer search is under way
		if ( r.sources?.length ) st.sources = r.sources;
		if ( r.error ) { note.textContent = r.error; more.disabled = false; side(); return; }
		st.items = next ? st.items.concat( r.items ) : [ ...r.items ]; st.total = r.total; st.saved = r.saved; st.next = r.next || ''; st.connected = !! r.connected;
		const shown = ( r.strips || [] ).some( ( s ) => s.items.length );
		note.textContent = r.items.length || next || shown ? ( r.notes || [] ).join( ' ' ) : st.source === 'saved' ? 'Nothing saved yet. Open a model and choose "Save to my computer".' : [ st.query ? `Nothing found for "${ st.query }". Try one plain English word.` : 'Nothing here.', ...( r.notes || [] ) ].join( ' ' );
		meta.textContent = r.total ? `${ r.total.toLocaleString() } model${ r.total === 1 ? '' : 's' }` : '';
		if ( ! st.group ) { group.replaceChildren( new Option( r.first || 'All kinds', '' ), ...( r.groups || [] ).map( ( g ) => new Option( g.count ? `${ g.name } (${ g.count })` : g.name, g.name ) ) ); }
		group.hidden = ! ( r.groups?.length > 1 ) && ! st.group;
		for ( const s of r.strips || [] ) { // the front page: a row from each site that is asked live

			const head = el( 'div', 'lib-striphead' ), all = el( 'button', 'tp-btn', 'See all' ), row = el( 'div', 'lib-strip' ); all.onclick = () => choose( s.source );
			head.append( el( 'h4', null, s.title ), all ); row.append( ...s.items.map( card ) ); st.items.push( ...s.items.map( ( x ) => ( { ...x, strip: true } ) ) ); strips.append( head, row );

		}
		if ( shown && r.items.length ) { const head = el( 'div', 'lib-striphead' ); head.append( el( 'h4', null, 'Ready to use, no account needed' ) ); strips.append( head ); }
		for ( const x of r.items ) list.append( card( x ) );
		more.hidden = r.live ? ! st.next : st.items.filter( ( x ) => ! x.strip ).length >= st.total; more.disabled = false;
		side();

	}

	function side() {

		const rows = [ { id: 'all', title: 'Everything' }, ...st.sources ];
		const btn = ( s, n ) => { const b = el( 'button', st.source === s.id ? 'on' : '' ); b.dataset.source = s.id; b.title = s.about || ''; b.append( icon( ICONS[ s.id ] || 'pi-box' ), el( 'span', null, s.title ) ); if ( n ) b.append( el( 'span', 'n', n.toLocaleString() ) ); b.onclick = () => choose( s.id ); return b; };
		const key = ( cls, name, about ) => { const p = el( 'p', 'lib-key' ); p.append( el( 'span', 'lib-use ' + cls, name ), about ); return p; };
		const away = ( [ name, url, about ] ) => { const a = el( 'a', 'lib-away' ); a.href = url( st.query ); a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = about + '. Opens in your browser.'; a.append( icon( 'pi-external-link' ), el( 'span', null, name ) ); return a; };
		rail.replaceChildren( el( 'h5', null, 'Ready to use' ), ...rows.filter( ( s ) => ! s.live ).map( ( s ) => btn( s, s.count ) ), el( 'h5', null, 'Live from the web' ), ...rows.filter( ( s ) => s.live ).map( ( s ) => btn( s ) ), el( 'h5', null, 'Yours' ), btn( { id: 'saved', title: 'Saved on this PC' }, st.saved ),
			el( 'h5', null, 'What the labels mean' ), key( 'free', 'Free to use', 'For anything, no credit needed.' ), key( 'credit', 'Credit needed', 'Also in games you sell. The panel writes the credit into your game.' ), key( 'check', 'Credit, and check', 'By many makers. Look at the maker\'s page before you sell something with it.' ), key( 'stop', 'Not in games you sell', 'Fine for your own fun, with credit.' ),
			el( 'h5', null, 'More places' ), ...ELSEWHERE.map( away ), el( 'p', 'lib-key', 'Download there and put the file in one of your asset folders (Settings). Then the model finds it too.' ) );

	}

	const badge = ( x ) => el( 'span', 'lib-use ' + ( { 'Free to use': 'free', 'Credit needed': 'credit', 'Not in games you sell': 'stop', 'Only to look at': 'stop' }[ x.use ] || 'check' ), x.price ? `${ x.price } · ${ x.use.toLowerCase() }` : x.use );
	function picture( x ) { const im = el( 'img' ); im.loading = 'lazy'; im.decoding = 'async'; im.alt = ''; im.src = x.thumb; im.onerror = () => { const n = el( 'div', 'lib-nopic' ); n.append( icon( 'pi-image' ) ); im.replaceWith( n ); }; return im; }
	const cardName = ( x ) => { const s = x.name.replace( /^[^:]{2,30}: (?=\S)/, '' ); return s.charAt( 0 ).toUpperCase() + s.slice( 1 ); };

	function card( x ) {

		const b = el( 'button', 'lib-card' ); b.dataset.id = x.id; b.title = x.name; if ( x.live ) b.classList.add( 'wide' );
		b.append( picture( x ), el( 'b', null, cardName( x ) ), badge( x ) ); if ( x.saved || x.restricted ) b.append( el( 'span', 'lib-saved', [ x.restricted ? '18+' : '', x.saved ? 'Saved' : '' ].filter( Boolean ).join( ' · ' ) ) );
		b.onclick = () => { for ( const o of scroll.querySelectorAll( '.lib-card.on' ) ) o.classList.remove( 'on' ); b.classList.add( 'on' ); openItem( x ); };
		return b;

	}

	function openItem( x ) {

		st.open = x.id; detail.hidden = false;
		const row = ( k, v ) => { const d = el( 'div', 'lib-row' ); d.append( el( 'span', null, k ), v?.nodeType ? v : el( 'span', null, v ) ); return d; };
		const head = el( 'div', 'lib-head' ), close = el( 'button', 'tp-btn' ); close.append( icon( 'pi-times' ) ); close.setAttribute( 'aria-label', 'Close' ); close.onclick = () => { detail.hidden = true; st.open = null; for ( const o of scroll.querySelectorAll( '.lib-card.on' ) ) o.classList.remove( 'on' ); };
		head.append( el( 'b', null, cardName( x ) ), close );
		const licence = el( 'div', 'lib-licence' ); licence.append( badge( x ), el( 'p', null, x.use_about ) );
		const link = el( 'a', null, 'Open the page' ); link.href = x.page; link.target = '_blank'; link.rel = 'noopener noreferrer';
		const out = el( 'div', 'lib-out' ); out.setAttribute( 'role', 'status' );
		const height = el( 'input', 'tp-in' ); height.type = 'number'; height.min = '0.01'; height.step = '0.1'; height.placeholder = 'usual size'; height.id = 'libHeight';
		const hl = el( 'label', 'lib-row' ); hl.append( el( 'span', null, 'Height in metres' ), height );
		const add = el( 'button', 'tp-btn' ), save = el( 'button', 'tp-btn' ), tell = el( 'button', 'tp-btn primary' ), locked = x.lib === 'sketchfab-live' && ! x.link && ! x.saved && ! st.connected;
		add.id = 'libAdd'; save.id = 'libSave'; tell.id = 'libAsk';
		add.append( icon( 'pi-plus' ), 'Add to scene' ); save.append( icon( 'pi-download' ), x.saved ? 'Saved on this PC' : 'Save to my computer' ); tell.append( icon( 'pi-sparkles' ), 'Share with your agent' ); tell.title = 'Puts this model and its picture in your next message. Say what you want with it and press Send.'; save.disabled = x.saved;
		const work = async ( btn, doing, fn ) => { const kids = [ ...btn.childNodes ]; btn.disabled = true; btn.replaceChildren( icon( 'pi-refresh' ), doing ); out.className = 'lib-out'; out.replaceChildren(); try { await fn(); } catch ( e ) { out.classList.add( 'bad' ); out.textContent = e.message; } btn.replaceChildren( ...kids ); if ( ! x.saved || btn !== save ) btn.disabled = false; };

		add.onclick = () => {

			if ( busy() ) { out.className = 'lib-out bad'; out.textContent = 'The model is building right now. Try again when it is done.'; return; }
			return work( add, 'Getting it…', async () => { const r = await place( x, { height: + height.value > 0 ? + height.value : undefined } ), go = el( 'button', 'tp-btn', 'Show the scene' ); go.onclick = () => show( false ); out.append( `Added${ r.size_m ? `, ${ metres( Object.values( r.size_m ) ) }` : '' }. `, go ); } );

		};
		save.onclick = () => work( save, 'Saving…', async () => {

			const r = await post( '/api/assets/save', { id: x.id } ); x.saved = true; st.saved ++; side();
			save.lastChild.textContent = 'Saved on this PC'; out.append( `Saved (${ r.mb } MB) in the panel's models folder, under ${ r.folder }. Its credit is in the file CREDITS.txt there. ` );
			if ( r.url ) { const a = el( 'a', null, 'Download a copy' ); a.href = r.url; a.download = r.file; out.append( a ); }
			for ( const c of scroll.querySelectorAll( '.lib-card' ) ) if ( c.dataset.id === x.id && ! c.querySelector( '.lib-saved' ) ) c.append( el( 'span', 'lib-saved', 'Saved' ) );

		} );
		tell.onclick = async () => {

			// The name and the id go along, never what the maker wrote about it; the picture, so that the model sees what the user means.
			const facts = [ `asset id ${ x.id }`, x.source, x.licence, ...( x.size_m ? [ metres( x.size_m ) ] : [] ), ...( x.triangles > 200000 ? [ 'heavy, use it once' ] : [] ), ...( x.use === 'Not in games you sell' ? [ 'not for anything you sell' ] : [] ) ];
			let pic = null; try { const b = await ( await fetch( x.thumb, { cache: 'reload' } ) ).blob(); if ( /^image\//.test( b.type ) ) pic = new File( [ b ], cardName( x ).replace( /[^\w -]+/g, '' ).trim().slice( 0, 40 ) + ( { 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[ b.type ] || '.jpg' ), { type: b.type } ); } catch { /* the words are enough */ }
			await share( `Use "${ cardName( x ) }" (${ facts.join( ', ' ) }; add_asset takes this id, no search needed)`, pic, x.thing ? x.picture_of : '' ); out.className = 'lib-out'; out.textContent = 'It is in your message. Say what you want with it, then press Send.';

		};

		const acts = el( 'div', 'lib-acts' ); if ( x.link ) { const go = el( 'a', 'tp-btn primary' ); go.href = x.page; go.target = '_blank'; go.rel = 'noopener noreferrer'; go.append( icon( 'pi-external-link' ), `Open on ${ x.source }` ); acts.append( go ); } else if ( locked ) acts.append( connectBox( x ) ); else acts.append( tell, add, save );
		const big = picture( x ); if ( x.live ) big.classList.add( 'wide' );
		detail.replaceChildren( head, big, licence, ...( x.author ? [ row( 'Made by', x.author ) ] : [] ), row( 'From', x.source ), row( 'Licence', x.licence ), ...( x.restricted ? [ row( 'For adults', 'Marked 18+ on Sketchfab. Builds with it are not shared to the gallery.' ) ] : [] ), ...( x.size_m ? [ row( 'Real size', metres( x.size_m ) ) ] : [] ),
			...( x.triangles ? [ row( 'Weight', `${ x.triangles > 1000000 ? 'far too heavy for most games' : x.triangles > 200000 ? 'heavy: use only one or two' : x.triangles > 60000 ? 'medium' : x.mb > 40 ? 'a big download' : 'light' }${ x.mb ? `, ${ x.mb } MB` : '' }` ) ] : [] ), ...( x.person ? [ row( 'Can move', 'yes: stand, talk, sit, phone, drink' ) ] : [] ), ...( x.link && x.mb > 80 ? [ row( 'Why not here', 'Too big for the panel to fetch (80 MB is the most).' ) ] : [] ), ...( x.page ? [ row( 'More', link ) ] : [] ), ...( x.unit && ! locked ? [ hl ] : [] ), acts, out );
		detail.scrollTop = 0;

	}

	/** Sketchfab gives files only to its own members, so the user connects their account once. */
	function connectBox( x ) {

		const box = el( 'form', 'lib-connect' ), key = el( 'input', 'tp-in' ), go = el( 'button', 'tp-btn primary', 'Connect' ), bad = el( 'div', 'lib-out' ), get = el( 'a', null, 'Get your key' );
		get.href = KEY_PAGE; get.target = '_blank'; get.rel = 'noopener noreferrer'; key.type = 'password'; key.autocomplete = 'off'; key.id = 'libKey'; key.placeholder = 'Your Sketchfab API key'; key.setAttribute( 'aria-label', 'Your Sketchfab API key' ); go.type = 'submit'; go.id = 'libConnect'; bad.setAttribute( 'role', 'status' );
		const steps = el( 'ol' ); for ( const t of [ 'Make a free account on Sketchfab, or log in.', 'Copy the API token on your password page there.', 'Paste it here. Once is enough.' ] ) steps.append( el( 'li', null, t ) );
		box.append( el( 'b', null, 'Connect Sketchfab to use this model' ), el( 'p', null, 'Sketchfab gives its models only to its own members. It is free.' ), steps, get, key, go, bad, el( 'p', 'lib-small', 'The key stays on this computer and is only sent to Sketchfab. The model never sees it.' ) );
		box.onsubmit = async ( ev ) => {

			ev.preventDefault(); if ( ! key.value.trim() ) return key.focus(); go.disabled = true; bad.className = 'lib-out'; bad.textContent = 'Asking Sketchfab…';
			try { await post( '/api/assets/connect', { key: key.value } ); st.connected = true; key.value = ''; if ( st.open === x.id ) openItem( x ); } catch ( e ) { bad.className = 'lib-out bad'; bad.textContent = e.message; go.disabled = false; }

		};
		return box;

	}

	return { show: ( on = true ) => show( on ? 'assets' : false ), load, choose, open: ( id ) => { const x = st.items.find( ( i ) => i.id === id ); if ( x ) openItem( x ); return !! x; }, state: st };

}
