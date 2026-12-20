// Cloud API keys for the model picker, one per provider, kept by the panel's server on this PC only.
// The page never holds a key: it sends one once to POST /api/keys, and from then on sees only "set" and the
// last four characters. Stored in THREEJS_PANEL_KEYS (the desktop app points it into its user-data folder), else
// threejs/keys.local.json (ignored by git, left out of releases). The proxy attaches a key only to its own
// provider's base URL (shared/agent-core/providers.json cloud_presets), so a key can never be sent elsewhere.
import fs from 'node:fs';
import path from 'node:path';

export function createKeyStore( file ) {

	let keys = {};
	try { keys = JSON.parse( fs.readFileSync( file, 'utf8' ) ).keys || {}; } catch { /* none yet */ }
	const save = () => {

		fs.mkdirSync( path.dirname( file ), { recursive: true } );
		fs.writeFileSync( file, JSON.stringify( { _about: 'Cloud API keys typed in the panel. Never commit or share this file.', keys }, null, 1 ), { mode: 0o600 } );

	};
	return {
		get: ( id ) => keys[ id ] || null,
		set( id, key ) { key = String( key || '' ).trim(); if ( ! /^[\x21-\x7e]{8,400}$/.test( key ) ) return false; keys[ id ] = key; save(); return true; },
		remove( id ) { delete keys[ id ]; save(); },
		/** What the page may see: set or not, and the last four characters. */
		masked: () => Object.fromEntries( Object.entries( keys ).map( ( [ id, k ] ) => [ id, { set: true, last4: k.slice( - 4 ) } ] ) ),
		all: () => Object.values( keys ),
	};

}

/** The cloud preset whose base the request is for: same origin and same path, nothing looser. */
export function cloudPresetFor( presets, base ) {

	const norm = ( u ) => { try { const x = new URL( u ); return x.origin + x.pathname.replace( /\/+$/, '' ); } catch { return null; } };
	const b = norm( base );
	return b ? ( presets || [] ).find( ( p ) => p.cloud && norm( p.base ) === b ) || null : null;

}

/** The body a provider accepts: drop the fields it refuses (Anthropic: temperature, top_p, n) and soften forced tools. */
export function adaptBody( preset, body ) {

	if ( ! preset || ! body ) return body;
	let j;
	try { j = JSON.parse( String( body ) ); } catch { return body; }
	for ( const k of preset.omit || [] ) delete j[ k ];
	if ( preset.tool_choice_auto && j.tool_choice && typeof j.tool_choice === 'object' ) j.tool_choice = 'auto';
	return JSON.stringify( j );

}
