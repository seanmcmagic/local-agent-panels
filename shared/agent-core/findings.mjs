// Repeated findings become proposed lessons. Each run reports how many findings of each kind the scripted checks
// made (placement, scale, flicker). When one kind has shown up in several runs, a lesson for it is proposed in the
// lesson store (critique.mjs), once. It stays "proposed" until the user proves it; a lesson the user removed is not
// proposed again. Engine-neutral: the panel says which kinds it saw, the words come from finding-lessons.json.
import fs from 'node:fs';
import path from 'node:path';

const readJSON = ( f, d ) => { try { return JSON.parse( fs.readFileSync( f, 'utf8' ) ); } catch { return d; } };
const HERE = path.dirname( new URL( import.meta.url ).pathname.replace( /^\/([A-Za-z]:)/, '$1' ) );

/** file: a .jsonl log, one line per run: { id, at, model, kinds: { floating: 2, ... } } */
export function createFindingLog( file ) {

	const rows = () => { try { return fs.readFileSync( file, 'utf8' ).split( '\n' ).filter( Boolean ).map( ( l ) => JSON.parse( l ) ); } catch { return []; } };
	return {
		rows,
		/** Record one run (a second report for the same run replaces the first). */
		add( { id, kinds = {}, model = '' } ) {

			const clean = {};
			for ( const [ k, n ] of Object.entries( kinds || {} ).slice( 0, 30 ) ) if ( /^[a-z_]{2,30}$/.test( k ) && + n > 0 ) clean[ k ] = Math.min( 999, Math.round( + n ) );
			const rid = String( id || '' ).replace( /[^A-Za-z0-9_-]/g, '' ).slice( 0, 80 );
			if ( ! rid ) return null;
			const all = rows().filter( ( r ) => r.id !== rid );
			const row = { id: rid, at: new Date().toISOString(), model: String( model || '' ).split( /[\\/]/ ).pop().slice( 0, 80 ), kinds: clean };
			all.push( row );
			fs.mkdirSync( path.dirname( file ), { recursive: true } );
			fs.writeFileSync( file, all.slice( - 500 ).map( ( r ) => JSON.stringify( r ) ).join( '\n' ) + '\n' );
			return row;

		},
		/** { kind: number of runs it was seen in } */
		runsPerKind() { const n = {}; for ( const r of rows() ) for ( const k of Object.keys( r.kinds || {} ) ) n[ k ] = ( n[ k ] || 0 ) + 1; return n; },
	};

}

/**
 * Propose a lesson for every kind seen in enough runs that has none yet. lessons: the store from createLessonStore;
 * lessonsFile: its file, read to see lessons the user removed. Returns the lessons added now.
 */
export function proposeLessons( log, lessons, { panel, lessonsFile, table = readJSON( path.join( HERE, 'finding-lessons.json' ), { lessons: {} } ) } = {} ) {

	const min = table.min_runs || 3, seen = log.runsPerKind(), added = [];
	const have = [ ...( readJSON( lessonsFile, { lessons: [] } ).lessons || [] ), ...lessons.list( panel ) ];
	for ( const [ kind, runs ] of Object.entries( seen ) ) {

		const text = table.lessons?.[ kind ];
		if ( ! text || runs < min ) continue;
		if ( have.some( ( l ) => String( l.source || '' ).startsWith( `findings:${ kind } ` ) || l.text === text ) ) continue; // proposed before (even if removed since), or the same words for another kind
		const l = lessons.add( { text, panel, source: `findings:${ kind } (the checks reported it in ${ runs } runs)` } );
		if ( l ) { added.push( { ...l, kind, runs } ); have.push( l ); }

	}
	return added;

}
