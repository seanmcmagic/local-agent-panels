// model-profiles.local.json reorders and relabels the tuned-model list for one computer.
//   node tests/profiles-local.test.mjs
import assert from 'node:assert/strict';
import { localProfiles } from '../../shared/agent-core/first-run.mjs';
const data = { card: {}, models: [ { id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' } ] };
assert.deepEqual( localProfiles( data, null ).models.map( ( m ) => m.id ), [ 'a', 'b', 'c' ] );
const out = localProfiles( data, { order: [ 'c', 'nope', 'a' ], models: { b: { label: 'B, the fast option', files: { model: 'x' } } } } );
assert.deepEqual( out.models.map( ( m ) => m.id ), [ 'c', 'a', 'b' ] );
assert.equal( out.models[ 2 ].label, 'B, the fast option' );
assert.ok( ! ( 'files' in out.models[ 2 ] ) && data.models[ 1 ].label === 'B' && out.card === data.card );
console.log( 'profiles-local: 5 checks passed' );
