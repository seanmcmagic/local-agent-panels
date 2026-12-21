// node tests/humanoit-guides.test.mjs: Humanoit's workflows as Character-mode guides (humanoit-guides.mjs).
// The panel's adapted copies are short and credited; a user's installed Humanoit skill is read when its folder is
// known, with everything Character mode cannot or must not use filtered out. No Humanoit, no GPU: a fake checkout.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HUMANOIT_GUIDES, INSTALLED_CAP, humanoitDir, installedGuide, humanoitGuide } from '../humanoit-guides.mjs';
import { ALLOWED_TOOLS } from '../humanoit.mjs';

const HERE = path.dirname( fileURLToPath( import.meta.url ) ), SKILLS = path.join( HERE, '..', 'skills' );
let n = 0; const ok = ( name, fn ) => { fn(); n ++; console.log( '  ok  ' + name ); };

ok( 'eleven adapted guides ship, short, credited, in the panel\'s tool names; no Tripo guide', () => {

	assert.equal( HUMANOIT_GUIDES.length, 11 );
	for ( const g of HUMANOIT_GUIDES ) {

		const t = fs.readFileSync( path.join( SKILLS, `humanoit-${ g }.md` ), 'utf8' );
		assert.match( t, new RegExp( `^---\\r?\\nname: humanoit-${ g }\\r?\\ndescription: Character mode: ` ) );
		assert.ok( t.length < 3200, `${ g }: ${ t.length } characters` );
		assert.match( t, /Adapted for this panel from Humanoit's own guide `skills\/humanoit-/ );
		assert.doesNotMatch( t, /humanoit_[a-z]/ );

	}
	assert.ok( ! fs.existsSync( path.join( SKILLS, 'humanoit-tripo.md' ) ) );
	const w = fs.readFileSync( path.join( SKILLS, 'humanoit-wizard.md' ), 'utf8' );
	const order = [ 'Brief', 'Body', 'Head', 'Hair', 'Clothing', 'Assemble', 'Result' ].map( ( s ) => w.indexOf( `**${ s }` ) );
	assert.ok( order.every( ( v, i ) => v > 0 && ( i === 0 || v > order[ i - 1 ] ) ), 'the wizard keeps Humanoit\'s order of parts' );
	assert.match( w, /Look\*\*[\s\S]*Compare\*\*[\s\S]*Adjust\*\*/ );

} );

// a fake Humanoit checkout
const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'humanoit-fake-' ) );
const put = ( name, text ) => { const d = path.join( dir, 'skills', 'humanoit-' + name ); fs.mkdirSync( d, { recursive: true } ); fs.writeFileSync( path.join( d, 'SKILL.md' ), text ); };
fs.writeFileSync( path.join( dir, 'package.json' ), JSON.stringify( { version: '9.9.9' } ) );
put( 'body', `---\nname: humanoit-body\ndescription: x\n---\n# Match an editable body\n\nBegin with [reference comparison](../humanoit-fitting/SKILL.md). For a scan, follow the Tripo guide.\n\n## Establish one body\n\n1. Check floor contact and the shoulder line before changing limb lengths.\n2. Run the wizard step with humanoit_wizard_update.\n3. Use humanoit_fit_mesh on the scan.\n\n## Measure the effect\n\nRead \`humanoit_measurements\` and query \`humanoit_list_controls\`. Send one \`humanoit_set_controls\` batch.\n\n| Symptom | Test |\n| --- | --- |\n| Shoulders low | Try shoulder slope |\n| Chest flat | Use Breasts projection |\n\n\`\`\`js\nconsole.log( window.humanoit )\n\`\`\`\n\nFit the photo of the person for a likeness.\n\n## Save with humanoit_save_project\n\nSave the project after each change.\n` );
put( 'wizard', '# Run New Human\n\nCall humanoit_wizard_poll.\n' );
put( 'tripo', '# Tripo\n\nSubmit a paid scan.\n' );
put( 'face', '# Face\n\n' + 'Check the jaw in profile and compare both sides before the next step. '.repeat( 200 ) + '\n\n' + Array.from( { length: 80 }, ( _, i ) => `Paragraph ${ i }: look again at the same view.` ).join( '\n\n' ) );

ok( 'the installed skill is found by folder; no folder, or a folder without skills, means the panel copy', () => {

	assert.equal( humanoitDir( dir ), path.resolve( dir ) );
	assert.equal( humanoitDir( null ), process.env.HUMANOIT_DIR && fs.existsSync( path.join( process.env.HUMANOIT_DIR, 'skills' ) ) ? path.resolve( process.env.HUMANOIT_DIR ) : null );
	assert.equal( humanoitDir( os.tmpdir() + '/no-such-humanoit' ), null );
	assert.deepEqual( humanoitGuide( 'humanoit-body', 'PANEL', null ), { text: 'PANEL', source: 'panel copy' } );

} );
ok( 'installed text: usable steps kept, in the panel\'s tool names, with the version', () => {

	const g = installedGuide( dir, 'body' );
	assert.equal( g.version, '9.9.9' );
	assert.match( g.text, /Check floor contact and the shoulder line/ );
	assert.match( g.text, /character_measure[\s\S]*character_sliders[\s\S]*character_shape/ );
	assert.match( g.text, /Shoulders low \| Try shoulder slope/ );
	assert.match( g.text, /### Establish one body/ );

} );
ok( 'installed text: wizard, Tripo, scans, saves, code, photo likeness and blocked body parts are dropped', () => {

	const g = installedGuide( dir, 'body' ).text;
	for ( const no of [ /humanoit_/, /wizard/i, /tripo/i, /scan/i, /save/i, /photo/i, /likeness/i, /Breasts/i, /window\.humanoit/, /console\.log/, /\]\(/ ] ) assert.doesNotMatch( g, no );
	assert.equal( installedGuide( dir, 'wizard' ), null, 'the wizard is the panel\'s version only' );
	assert.equal( installedGuide( dir, 'tripo' ), null );
	assert.equal( installedGuide( dir, '../../package' ), null );
	assert.equal( installedGuide( dir, 'hair' ), null, 'a skill the checkout does not have' );

} );
ok( 'installed text is capped, and the panel\'s copy comes first and wins', () => {

	const g = installedGuide( dir, 'face' );
	assert.ok( g.text.length <= INSTALLED_CAP + 200 && g.text.length > 500, 'cap: ' + g.text.length );
	const both = humanoitGuide( 'humanoit-body', 'PANEL COPY', dir );
	assert.ok( both.text.startsWith( 'PANEL COPY\n\n## From your installed Humanoit 9.9.9' ) );
	assert.match( both.text, /the text above wins/ );
	assert.equal( both.source, 'panel copy + installed Humanoit 9.9.9' );

} );
ok( 'allowlist: the two read-only measuring tools are in; wizard, fitting, saving, sewing and Tripo tools stay out', () => {

	for ( const t of [ 'humanoit_measure_extremity', 'humanoit_measure_hair_guides', 'humanoit_measurements' ] ) assert.ok( ALLOWED_TOOLS.has( t ), t );
	for ( const t of [ 'humanoit_wizard_update', 'humanoit_wizard_poll', 'humanoit_wizard_image', 'humanoit_wizard_publish', 'humanoit_fit_head', 'humanoit_fit_mesh', 'humanoit_apply_fit', 'humanoit_verify_head',
		'humanoit_save_project', 'humanoit_open_project', 'humanoit_set_pattern', 'humanoit_import_garment', 'humanoit_bake_garment', 'humanoit_design_hair', 'humanoit_pair' ] ) assert.ok( ! ALLOWED_TOOLS.has( t ), t );

} );
fs.rmSync( dir, { recursive: true, force: true } );
console.log( `humanoit-guides: ${ n } checks passed` );
