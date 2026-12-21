// Repeated findings -> proposed lessons (shared/agent-core/findings.mjs).
//   node tests/findings.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createFindingLog, proposeLessons } from '../../shared/agent-core/findings.mjs';
import { createLessonStore } from '../../shared/agent-core/critique.mjs';

const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'findings-test-' ) ), lessonsFile = path.join( dir, 'lessons.local.json' );
const log = createFindingLog( path.join( dir, 'runs', 'findings.jsonl' ) );
const lessons = createLessonStore( lessonsFile, path.join( dir, 'no-seed.json' ), { fs, path } );
const propose = () => proposeLessons( log, lessons, { panel: 'threejs', lessonsFile } );

log.add( { id: 'run-1', kinds: { floating: 2, roof_shape: 6 }, model: 'C:\\models\\m.gguf' } );
log.add( { id: 'run-2', kinds: { floating: 1 } } );
assert.deepEqual( propose(), [], 'two runs are not enough' );
log.add( { id: 'run-2', kinds: { floating: 4, 'bad kind!': 3, scale: 0 } } );      // the same run again: replaces, does not count twice
assert.deepEqual( log.runsPerKind(), { floating: 2, roof_shape: 1 } );
assert.equal( log.rows()[ 0 ].model, 'm.gguf' );
log.add( { id: 'run-3', kinds: { floating: 1, sunk: 1 } } );
const first = propose();
assert.equal( first.length, 1 );
assert.equal( first[ 0 ].kind, 'floating' ); assert.equal( first[ 0 ].status, 'proposed' ); assert.equal( first[ 0 ].runs, 3 );
assert.match( first[ 0 ].source, /^findings:floating \(the checks reported it in 3 runs\)/ );
assert.match( first[ 0 ].text, /placement helper/ );
log.add( { id: 'run-4', kinds: { floating: 1, sunk: 1 } } ); log.add( { id: 'run-5', kinds: { sunk: 2 } } );
assert.deepEqual( propose(), [], 'not proposed twice; "sunk" has the same words as "floating", so no second copy' );
lessons.remove( first[ 0 ].id );
assert.deepEqual( propose(), [], 'a lesson the user removed is not proposed again' );
for ( const id of [ 'a', 'b', 'c' ] ) log.add( { id, kinds: { roof_shape: 1 } } );
const second = propose();
assert.equal( second.length, 1 ); assert.equal( second[ 0 ].kind, 'roof_shape' ); assert.match( second[ 0 ].text, /ridge/ );
assert.equal( lessons.list( 'threejs' ).length, 1 );
assert.equal( log.add( { id: '../..', kinds: { floating: 1 } } ), null );
fs.rmSync( dir, { recursive: true, force: true } );
console.log( 'findings: 16 checks passed' );
