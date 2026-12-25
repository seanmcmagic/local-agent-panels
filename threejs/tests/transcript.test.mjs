// The saved-chat transcript (shared/agent-core/transcript.mjs): what goes in, what is scrubbed, where it is written.
//   node tests/transcript.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buildTranscript, transcriptMarkdown, writeTranscript, runId } from '../../shared/agent-core/transcript.mjs';

const run = { request: 'Build a dock. Notes are in C:\\' + 'Users\\somebody\\Desktop\\brief.txt, key sk-ant-abcdefghijklmnopqrstuv', started: '2026-12-21T00:01:12.844Z', ok: true, total_s: 12.5,
	attachments: [ { name: 'brief.md', kind: 'text' } ],
	rounds: [
		{ model_s: 1.2, content: 'Planning first.', tools: [ { name: 'progress', args: { text: '# Goal: dock\n- [ ] dock' }, s: 0.001, result: '{"ok":true}' } ] },
		{ model_s: 2, content: '', tools: [ { name: 'look', args: {}, s: 0.2, result: '{"camera":{}}', image: true, findings: { placement: [ '"Boat_3" is under "Dock_1": move it beside "Dock_1" (game.beside)' ] } } ] },
		{ model_s: 0.5, content: 'Done. Saved by PrivateWord.', tools: [] },
	] };
const t = buildTranscript( { run, plan: '# Goal: dock\n- [x] dock', model: 'D:\\models\\qwen-test.gguf', engine: 'three.js r187', panel: 'threejs panel 0.2.1' }, { secrets: [], words: [ 'PrivateWord' ] } );
const text = JSON.stringify( t );
assert.equal( t.format, 'local-agent-panels/run-transcript@1' );
assert.ok( ! /somebody|sk-ant-abc|PrivateWord|D:\\\\models/.test( text ), 'private text left in the transcript: ' + text );
assert.ok( text.includes( '<path>' ) && text.includes( '<key>' ) && text.includes( '<name>' ), 'scrub markers missing' );
assert.equal( t.model, 'qwen-test.gguf' );
assert.equal( t.rounds.length, 3 );
assert.equal( t.rounds[ 1 ].tools[ 0 ].findings.placement.length, 1 );
assert.equal( t.rounds[ 0 ].reply, 'Planning first.' );
assert.ok( t.plan.includes( '[x] dock' ) && t.finished && t.ok );
assert.deepEqual( t.attachments, [ 'brief.md' ] );
const md = transcriptMarkdown( t );
for ( const want of [ '## Prompt', '## Plan', '### Round 2', '**look**', 'placement: "Boat_3" is under "Dock_1"', 'Planning first.' ] ) assert.ok( md.includes( want ), 'markdown lacks ' + want );
// long results are cut, a run still going says so
const long = buildTranscript( { run: { request: 'x', rounds: [ { tools: [ { name: 'run_js', args: { code: 'a'.repeat( 9000 ) }, result: 'b'.repeat( 5000 ) } ] } ] } } );
assert.ok( long.rounds[ 0 ].tools[ 0 ].args.length < 6100 && long.rounds[ 0 ].tools[ 0 ].result.length < 1300 && long.finished === false );
assert.ok( transcriptMarkdown( long ).includes( 'still running' ) );
// written inside the parent only, whatever the id says
const parent = fs.mkdtempSync( path.join( os.tmpdir(), 'runs-test-' ) );
const out = writeTranscript( parent, '../../escape/..\\evil', t );
assert.ok( path.resolve( out.dir ).startsWith( path.resolve( parent ) + path.sep ) && ! out.id.includes( '.' ) && ! /[\\/]/.test( out.id ), 'id not made safe: ' + out.id );
assert.ok( fs.existsSync( path.join( out.dir, 'transcript.json' ) ) && fs.existsSync( path.join( out.dir, 'transcript.md' ) ) );
assert.throws( () => writeTranscript( parent, '', t ) );
assert.match( runId( run.started, run.request ), /^2026-12-21T00-01-12-build-a-dock/ );
fs.rmSync( parent, { recursive: true, force: true } );
// Code comes back as it was written ("//" after a line break once turned into "<path>"), a path in a tool's answer does not stop the
// save, and a path, a key or a name stays out wherever it hides.
{
	const file = 'C:\\' + 'Users\\some.body\\Desktop\\brief.txt', code = '// Stage 1\n// Create the ground\nconst CAM = {\n\teye: 1.6,\n\tb: 2\n};\nreturn;\nlet a;';
	const c = buildTranscript( { run: { request: 'notes in ' + file, rounds: [ { content: 'see ' + file, tools: [ { name: 'run_js', args: JSON.stringify( { code } ), result: JSON.stringify( { ok: true, file, share: '\\\\nas01\\films\\x.mp4', api_key: 'abcdefgh123456' } ) },
		{ name: 'x', args: '{broken ' + file, result: 'plain ' + file + ' sk-ant-abcdefghijklmnopqrstuv' }, { name: 'y', args: { path: file, who: 'some.body' }, result: 'ok', findings: { scale: [ 'in ' + file ] } } ] } ] } }, { words: [ 'some.body' ] } );
	assert.equal( JSON.parse( c.rounds[ 0 ].tools[ 0 ].args ).code, code, 'the code in a saved chat is not what the model wrote' );
	assert.ok( ! /some\.?body|Desktop|nas01|films|sk-ant|abcdefgh123456/i.test( JSON.stringify( c ) ), 'private text left: ' + JSON.stringify( c ) );
}

console.log( 'transcript: 16 checks passed' );
