// Sculta (optional): a small command-line 3D modelling tool the user installs themselves. The panel only runs its
// executable; none of its code, reference text or grammar is in this repository (it is GPL-3.0-or-later, the panel is
// MIT). Without it the make_prop tool and the sculta-props guide do not exist and nothing else changes.
//
// Safety: the program text never reaches a shell. It is written to a fresh temp folder and the executable is started
// with an argument array (no shell), --no-fs (the program cannot read files), a timeout and a size cap on the result.
// The path can only be a file called sculta / sculta.exe that answers `version` as Sculta does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const PROGRAM_CAP = 64 * 1024; // characters of program text
export const GLB_CAP = 20 * 1024 * 1024; // bytes of model sent to the page
export const RUN_TIMEOUT_MS = 60000;
const EXE_NAME = /^sculta(\.exe)?$/i;

// What went wrong in plain words, next to the tool's own message (which is always passed back unchanged).
const HINTS = [
	[ /\(\): expected mesh/, 'An operation needs a shape piped into it. Write `part = box(1, 1, 1) | mat("wood", color=(0.5, 0.3, 0.2))`, never `part = mat(...)` or `part = bevel(...)` on its own line.' ],
	[ /unexpected character '\\'/, 'No backslash at the end of a line. To continue a pipeline, start the next line with `|`.' ],
	[ /unexpected character ':'/, 'This is not Python. A helper function is one line: `def ring(w) = [(w, 0), (0, w)]`, with no colon, no return and no indented body.' ],
	[ /missing argument|too many arguments|unexpected argument/, 'Look this shape up in the language reference at the end of the sculta-props guide and give its arguments in that order, e.g. cone(r_bottom, r_top, h).' ],
	[ /unknown pipeline op|unknown function|unknown identifier|undefined/, 'Use only names from the language reference at the end of the sculta-props guide.' ],
	[ /watertight|manifold|perturbed/i, 'A boolean left an open or doubled surface. Make the cutting shape poke clearly through (a few millimetres past each face) and avoid faces that lie exactly on each other.' ],
];

export function hintFor( message ) {

	return HINTS.filter( ( [ re ] ) => re.test( message ) ).map( ( [ , h ] ) => h ).join( ' ' );

}

/** Run a program with an argument array: no shell, no window, output capped, killed at the timeout. */
export function runFile( exe, args, { input, cwd, timeout = RUN_TIMEOUT_MS, cap = 4 * 1024 * 1024 } = {} ) {

	return new Promise( ( resolve ) => {

		let child, out = '', err = '', done = false;
		const finish = ( v ) => { if ( done ) return; done = true; clearTimeout( timer ); resolve( { stdout: out, stderr: err, ...v } ); };
		try { child = spawn( exe, args, { shell: false, windowsHide: true, cwd, stdio: [ 'pipe', 'pipe', 'pipe' ] } ); } catch ( e ) { return resolve( { code: - 1, stdout: '', stderr: '', error: e.message } ); }
		const timer = setTimeout( () => { try { child.kill(); } catch { /* gone */ } finish( { code: - 1, error: `stopped after ${ Math.round( timeout / 1000 ) } s` } ); }, timeout );
		child.stdout.on( 'data', ( d ) => { if ( out.length < cap ) out += d; } );
		child.stderr.on( 'data', ( d ) => { if ( err.length < cap ) err += d; } );
		child.on( 'error', ( e ) => finish( { code: - 1, error: e.message } ) );
		child.on( 'close', ( code ) => finish( { code } ) );
		child.stdin.on( 'error', () => {} );
		child.stdin.end( input ?? '' );

	} );

}

/** The first `sculta` on PATH, looked up by hand (no shell, no `where`). */
export function findOnPath( env = process.env, platform = process.platform ) {

	const names = platform === 'win32' ? [ 'sculta.exe' ] : [ 'sculta' ];
	for ( const dir of String( env.PATH || env.Path || '' ).split( path.delimiter ).filter( Boolean ) ) for ( const n of names ) {

		const f = path.join( dir, n );
		try { if ( fs.statSync( f ).isFile() ) return f; } catch { /* not here */ }

	}

	return null;

}

/** A path is usable only when it is a file named sculta / sculta.exe. Returns the absolute path or null. */
export function checkPath( p ) {

	if ( typeof p !== 'string' || ! p.trim() || /[\r\n\0]/.test( p ) ) return null;
	const f = path.resolve( p.trim().replace( /^"(.*)"$/, '$1' ) );
	if ( ! EXE_NAME.test( path.basename( f ) ) ) return null;
	try { return fs.statSync( f ).isFile() ? f : null; } catch { return null; }

}

export function createSculta( { file, env = process.env, log = () => {} } = {} ) {

	const read = () => { try { return JSON.parse( fs.readFileSync( file, 'utf8' ) ); } catch { return {}; } };
	let cache = null; // { exe, version, spec, gbnf }

	// Order: SCULTA_PATH, then the path saved in Settings, then PATH. SCULTA_PATH=off switches it off (tests use this).
	function locate() {

		if ( env.SCULTA_PATH === 'off' ) return null;
		return checkPath( env.SCULTA_PATH ) || checkPath( read().path ) || findOnPath( env );

	}

	async function status() {

		const exe = locate();
		if ( ! exe ) { cache = null; return { available: false, saved: read().path || '' }; }
		if ( cache?.exe !== exe ) {

			const v = await runFile( exe, [ 'version' ], { timeout: 8000 } );
			const m = /^sculta (\d[\w.-]*)/.exec( v.stdout.trim() );
			if ( v.code !== 0 || ! m ) { cache = null; return { available: false, saved: read().path || '', error: 'That file did not answer as Sculta.' }; }
			cache = { exe, version: m[ 1 ] };
			log( `[sculta] found version ${ m[ 1 ] }` );

		}

		return { available: true, version: cache.version, saved: read().path || '', from: checkPath( env.SCULTA_PATH ) ? 'env' : checkPath( read().path ) ? 'settings' : 'path' };

	}

	async function setPath( p ) {

		if ( ! p || ! String( p ).trim() ) { fs.mkdirSync( path.dirname( file ), { recursive: true } ); fs.writeFileSync( file, JSON.stringify( {}, null, 1 ) ); cache = null; return status(); }
		const f = checkPath( p );
		if ( ! f ) return { available: false, error: 'Give the full path of the sculta program (a file called sculta or sculta.exe).' };
		const v = await runFile( f, [ 'version' ], { timeout: 8000 } );
		if ( v.code !== 0 || ! /^sculta \d/.test( v.stdout.trim() ) ) return { available: false, error: 'That file did not answer as Sculta.' };
		fs.mkdirSync( path.dirname( file ), { recursive: true } );
		fs.writeFileSync( file, JSON.stringify( { path: f }, null, 1 ) );
		cache = null;
		return status();

	}

	// The tool's own language reference and grammar, asked for at run time and kept for this server's life.
	async function text( kind ) {

		if ( ! ( await status() ).available ) return '';
		if ( cache[ kind ] == null ) {

			const r = await runFile( cache.exe, kind === 'gbnf' ? [ 'spec', '--gbnf' ] : [ 'spec' ], { timeout: 8000 } );
			cache[ kind ] = r.code === 0 ? r.stdout.trim() : '';

		}

		return cache[ kind ];

	}

	/** Run one program (sizes in metres, or millimetres with unit 'mm'; the GLB is in metres either way). { ok, glb (Buffer), parts, log, notes } or { ok: false, error, hint }. The message is Sculta's own. */
	async function make( program, { unit } = {} ) {

		if ( ! ( await status() ).available ) return { ok: false, error: 'Sculta is not installed.' };
		if ( typeof program !== 'string' || ! program.trim() ) return { ok: false, error: 'No program given.' };
		if ( program.length > PROGRAM_CAP ) return { ok: false, error: `The program is too long (${ program.length } characters, limit ${ PROGRAM_CAP }).` };
		const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'panel-sculta-' ) );
		try {

			fs.writeFileSync( path.join( dir, 'prog.sculta' ), program.replace( /\r\n/g, '\n' ) );
			const r = await runFile( cache.exe, [ 'eval', ...( unit === 'mm' ? [ '-u', 'mm' ] : [] ), '--strict', '--scene', '--json', '--no-fs', '--out', 'out.glb', 'prog.sculta' ], { cwd: dir } );
			let j = null;
			try { j = JSON.parse( r.stdout ); } catch { /* not JSON: report what there is */ }
			const notes = r.stderr.split( /\r?\n/ ).map( ( l ) => l.trim() ).filter( Boolean ).join( '\n' ).split( dir ).join( '' );
			if ( r.error || r.code !== 0 || ! j?.ok ) {

				const error = String( j?.error || r.error || r.stderr.trim() || r.stdout.trim() || `exit code ${ r.code }` ).split( dir ).join( '' ).slice( 0, 4000 );
				return { ok: false, error, hint: hintFor( error ), notes: j?.error ? notes : '' };

			}

			const out = path.join( dir, 'out.glb' );
			if ( ! fs.existsSync( out ) ) return { ok: false, error: 'Sculta finished without writing a model.', notes };
			const size = fs.statSync( out ).size;
			if ( size > GLB_CAP ) return { ok: false, error: `The model is too big (${ ( size / 1048576 ).toFixed( 1 ) } MB, limit ${ GLB_CAP / 1048576 } MB). Use fewer segments or fewer parts.` };
			const parts = Object.entries( j.parts || {} ).map( ( [ name, p ] ) => ( { name, tris: p.tris, watertight: p.watertight } ) );
			return { ok: true, glb: fs.readFileSync( out ), parts, warnings: j.warnings || [], notes, ms: j.elapsed_ms };

		} finally { fs.rmSync( dir, { recursive: true, force: true } ); }

	}

	return { status, setPath, make, spec: () => text( 'spec' ), gbnf: () => text( 'gbnf' ), available: () => !! locate() };

}

/** /api/sculta routes. Only the panel's own page on this PC may run the tool or change its path. */
export async function handleSculta( sculta, req, res, url, { send, readBody, local } ) {

	const p = url.pathname;
	if ( ! local( req ) ) return send( res, 403, { error: 'only the panel on this PC' } );
	if ( p === '/api/sculta' && req.method === 'GET' ) return send( res, 200, await sculta.status() );
	if ( p === '/api/sculta/grammar' && req.method === 'GET' ) return send( res, 200, { grammar: await sculta.gbnf() } );
	if ( req.method !== 'POST' ) return send( res, 405, { error: 'POST only' } );
	if ( req.headers.origin !== `http://${ req.headers.host }` ) return send( res, 403, { error: 'only the panel on this PC' } );
	const b = JSON.parse( String( await readBody( req, 256 * 1024 ) ) || '{}' );
	if ( p === '/api/sculta/path' ) return send( res, 200, await sculta.setPath( b.path ) );
	if ( p === '/api/sculta/make' ) {

		const r = await sculta.make( b.program, { unit: b.unit } );
		if ( ! r.ok ) return send( res, 200, r );
		const { glb, ...rest } = r;
		return send( res, 200, { ...rest, glb: glb.toString( 'base64' ) } );

	}

	return send( res, 404, { error: 'not found' } );

}
