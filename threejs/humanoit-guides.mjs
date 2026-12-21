// Humanoit's own agent workflows as Character-mode guides.
// The panel ships short adapted copies (skills/humanoit-*.md, MIT text credited in NOTICE). When the user's own
// Humanoit folder is known (HUMANOIT_DIR, or the folder of the mcp/server.mjs they paired with), the matching skill
// installed there is read too and its usable parts are added under the panel's copy, so the guide follows the
// version of Humanoit the user actually runs. Users of the hosted editor have no folder and get the panel's copies.
import fs from 'node:fs';
import path from 'node:path';

export const HUMANOIT_GUIDES = [ 'wizard', 'fitting', 'body', 'face', 'hair', 'clothing', 'hands', 'feet', 'smoothing', 'stylization', 'anime' ];
// Never added from an installed copy: the wizard drives the editor's own New Human screen (approvals, generated
// pictures, saves) and Tripo is a paid scan service; neither can be run from Character mode.
const PANEL_ONLY = new Set( [ 'wizard' ] );
export const INSTALLED_CAP = 3500; // characters of installed text added to one guide (local models read slowly)

// Paragraphs that only make sense with tools, files or services Character mode does not use.
const NOT_HERE = /humanoit_(wizard|fit_|apply_|verify_head|head_overview|save_project|open_project|pair|set_pattern|read_pattern|import_garment|bake_garment|cancel_garment|garment_bake|inspect_sewing|inspect_garment|garment_fit_map|check_garment_motion|capture_garment_detail|design_hair|fit_hair)|humanoit:\/\/|wizard|tripo|\bscan|\.mjs\b|\.py\b|\.json\b|scripts\/|references\/|npm |checkout|library|package|provider|preset card|New Human|photo|portrait|likeness|identity\.|Regional identity|Blend\b|editable copy|\bsav(e|ed|es|ing)\b|reopen|baseCoverage|breast|glute|nipple|genital|undress|naked|underwear|rig\b|export HUMANOIT|window\.humanoit|```|~~~/i;
// Humanoit's tool names -> the panel's.
const TOOL_NAMES = [ [ /humanoit_list_controls/g, 'character_sliders' ], [ /humanoit_set_controls/g, 'character_shape' ], [ /humanoit_capture/g, 'character_look' ],
	[ /humanoit_measurements|humanoit_measure_extremity|humanoit_measure_hair_guides/g, 'character_measure' ], [ /humanoit_(get|set)_preview/g, 'character_render_style' ],
	[ /humanoit_inspect/g, 'character_status' ], [ /humanoit_(list_outfit|wear_garment|adjust_garment|remove_garment)/g, 'character_outfit' ],
	[ /humanoit_(list_hairstyles|apply_hairstyle|groom_hair|curl_hair)/g, 'character_hair' ], [ /humanoit_set_(hair|garment)_color/g, 'character_colors' ] ];

/** The folder of a Humanoit checkout that holds skills/, or null. */
export function humanoitDir( paired = null ) {

	for ( const d of [ process.env.HUMANOIT_DIR, paired ] ) {

		if ( ! d ) continue;
		try { if ( fs.statSync( path.join( d, 'skills' ) ).isDirectory() ) return path.resolve( d ); } catch { /* not a checkout */ }

	}
	return null;

}

/** The usable part of an installed Humanoit skill, in the panel's tool names, or null. */
export function installedGuide( dir, name, cap = INSTALLED_CAP ) {

	if ( ! dir || ! HUMANOIT_GUIDES.includes( name ) || PANEL_ONLY.has( name ) ) return null;
	const file = path.join( dir, 'skills', 'humanoit-' + name, 'SKILL.md' );
	let text; try { if ( fs.statSync( file ).size > 400000 ) return null; text = fs.readFileSync( file, 'utf8' ); } catch { return null; }
	text = text.replace( /^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, '' ).replace( /\r\n/g, '\n' );
	const keep = [];
	let size = 0, heading = null, fence = false, skip = false; // skip: inside a section whose heading is about something not used here
	for ( const block of text.split( /\n{2,}/ ) ) {

		const b = block.trim();
		if ( /^(```|~~~)/.test( b ) ) { fence = ! /(```|~~~)\s*$/.test( b.slice( 3 ) ); continue; }
		if ( fence ) { if ( /(```|~~~)\s*$/.test( b ) ) fence = false; continue; }
		if ( ! b ) continue;
		if ( /^#{1,6} /.test( b ) ) { skip = NOT_HERE.test( b ); heading = skip ? null : b.replace( /^#+ /, '### ' ); continue; }
		if ( skip ) continue;
		// a table keeps its header and the rows that pass; a list keeps the items that pass; prose is all or nothing
		const lines = b.split( '\n' ), table = lines[ 0 ].startsWith( '|' ), list = lines.every( ( l ) => /^\s*([-*]|\d+\.) |^\s{2,}\S/.test( l ) );
		let out = table ? lines.filter( ( l, i ) => i < 2 || ! NOT_HERE.test( l ) ) : list ? lines.filter( ( l ) => ! NOT_HERE.test( l ) ) : NOT_HERE.test( b ) ? [] : lines;
		if ( table && out.length < 3 ) out = [];
		if ( ! out.length ) continue;
		let piece = out.join( '\n' ).replace( /\[([^\]]+)\]\([^)]*\)/g, '$1' );
		for ( const [ re, to ] of TOOL_NAMES ) piece = piece.replace( re, to );
		const add = ( heading ? heading + '\n' : '' ) + piece;
		if ( add.length > cap / 2 ) continue; // one huge block would crowd out everything else
		if ( size + add.length > cap ) break;
		keep.push( add ); size += add.length + 2; heading = null;

	}
	if ( ! keep.length ) return null;
	let version = ''; try { version = JSON.parse( fs.readFileSync( path.join( dir, 'package.json' ), 'utf8' ) ).version || ''; } catch { /* unknown */ }
	return { text: keep.join( '\n\n' ), version: /^[\w.+-]{1,20}$/.test( version ) ? version : '' };

}

/** The guide the model reads: the panel's adapted copy, then what the user's installed Humanoit adds. */
export function humanoitGuide( name, panelText, dir ) {

	const short = String( name ).replace( /^humanoit-/, '' ), inst = installedGuide( dir, short );
	if ( ! inst ) return { text: panelText, source: 'panel copy' };
	return {
		text: `${ panelText }\n\n## From your installed Humanoit${ inst.version ? ' ' + inst.version : '' } (its own ${ short } guide, the parts Character mode can use)\nWhere this and the text above disagree about a tool or a limit, the text above wins.\n\n${ inst.text }`,
		source: 'panel copy + installed Humanoit' + ( inst.version ? ' ' + inst.version : '' ),
	};

}
