// Opens "Model vs reference" for a dataset scene that has a run, and reports what the modal shows.
const sleep = ( ms ) => new Promise( ( r ) => setTimeout( r, ms ) );
export async function testReference( id ) {
	document.querySelectorAll( '.view-tabs button' )[ 1 ].click(); await sleep( 800 );
	[ ...document.querySelectorAll( '.tp-rail button' ) ].find( ( b ) => b.textContent.startsWith( 'Dataset' ) ).click(); await sleep( 800 );
	const s = document.querySelector( '.tp-in' ); s.value = id.slice( 3 ); // search by title is not by id: use the API to get the title
	const it = await ( await fetch( '/api/tests/item?id=' + encodeURIComponent( id ) ) ).json();
	s.value = it.title; s.dispatchEvent( new Event( 'input' ) ); await sleep( 1200 );
	const rowEl = [ ...document.querySelectorAll( '.tp-row' ) ].find( ( r ) => r.querySelector( '.tp-name b' )?.textContent === it.title );
	rowEl.querySelector( '.tp-btn' ).click(); await sleep( 400 );
	const cmp = document.querySelector( '.tp-compare' );
	const cards = cmp ? [ ...cmp.querySelectorAll( '.tp-card .body b' ) ].map( ( b ) => b.textContent ) : [];
	[ ...cmp.querySelectorAll( '.tp-btn' ) ].find( ( b ) => /reference/.test( b.textContent ) ).click(); await sleep( 600 );
	[ ...document.querySelectorAll( '.tp-btn' ) ].find( ( b ) => /reference live/.test( b.textContent ) ).click(); await sleep( 300 );
	const f = document.querySelector( '.tp iframe' );
	return { title: it.title, row_found: !! rowEl, compare_cards: cards, iframe: f ? { sandbox: f.getAttribute( 'sandbox' ), src: f.getAttribute( 'src' ) } : null,
		ref_status: ( await fetch( f.src ) ).status };
}

// Do the dataset's reference scenes run on the panel's own three.js (offline)? Loads each one in a same-origin srcdoc
// frame (test only; the panel itself uses a sandboxed frame) with an error catcher, and reports errors and the canvas.
export async function testRefsRender( n = 12, seed = 7 ) {
	const q = await ( await fetch( `/api/dataset?sample=domain&n=${ n }&seed=${ seed }` ) ).json();
	const rows = ( q.rows || [] ).filter( ( r ) => r.ref ).slice( 0, n );
	const out = [];
	for ( const r of rows ) {
		const res = await fetch( `/dataset/ref/${ r.sid }.html` );
		const html = await res.text();
		const catcher = '<script>window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message||e.target?.src||"error")),true);addEventListener("unhandledrejection",e=>__errs.push(String(e.reason)));</script>';
		const f = document.createElement( 'iframe' );
		f.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:400px;z-index:99';
		f.srcdoc = html.replace( /<head[^>]*>/i, ( m ) => m + catcher );
		document.body.append( f );
		await new Promise( ( ok ) => setTimeout( ok, 5000 ) );
		const w = f.contentWindow, c = w?.document.querySelector( 'canvas' );
		out.push( { id: r.sid, domain: r.domain, status: res.status, cdn_left: /cdnjs/.test( html ), local_three: html.includes( '/vendor/three/three.module.js' ), errors: ( w?.__errs || [] ).slice( 0, 2 ), canvas: c ? `${ c.width }x${ c.height }` : null } );
		f.remove();
	}
	return { tried: out.length, ok: out.filter( ( x ) => ! x.errors.length && x.canvas ).length, out };
}
