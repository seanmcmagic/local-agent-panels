#!/usr/bin/env node
// Paste each tested rig (skills/rigs/<mode>.js) into its guide, after the line <!-- rig: <file> -->, replacing the
// code block there. Run after editing a rig:  node harness/build-guides.mjs   (--check: exit 1 if a guide is stale)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', 'skills' );
const check = process.argv.includes( '--check' );
let stale = 0;
for ( const f of fs.readdirSync( SKILLS ).filter( ( n ) => n.endsWith( '.md' ) ) ) {

	const file = path.join( SKILLS, f ), text = fs.readFileSync( file, 'utf8' ).replace( /\r\n/g, '\n' );
	const next = text.replace( /<!-- rig: ([\w.-]+) -->\n```js\n[\s\S]*?\n?```/g, ( _, rig ) => {

		const code = fs.readFileSync( path.join( SKILLS, 'rigs', rig ), 'utf8' ).replace( /\r\n/g, '\n' ).trimEnd();
		return `<!-- rig: ${ rig } -->\n\`\`\`js\n${ code }\n\`\`\``;

	} );
	if ( next !== text ) { stale ++; if ( ! check ) { fs.writeFileSync( file, next ); console.log( 'updated ' + f ); } else console.log( 'stale ' + f ); }

}
if ( check && stale ) process.exit( 1 );
console.log( check ? 'guides match the rigs' : 'done' );
