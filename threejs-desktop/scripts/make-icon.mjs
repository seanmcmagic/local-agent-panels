// Draws the app icon (build/icon.png, 512 px, and build/icon.ico) in a hidden window.
//   npx electron scripts/make-icon.mjs
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join( path.dirname( fileURLToPath( import.meta.url ) ), '..', 'build' );

const draw = ( S ) => `(() => {
	const c = document.createElement('canvas'); c.width = c.height = ${ S }; const g = c.getContext('2d'); const s = ${ S } / 512;
	g.scale(s, s);
	const r = 104; g.beginPath(); g.roundRect(16, 16, 480, 480, r);
	const bg = g.createLinearGradient(0, 16, 0, 496); bg.addColorStop(0, '#262b36'); bg.addColorStop(1, '#101217');
	g.fillStyle = bg; g.fill();
	// A wireframe tetrahedron seen from slightly above: the three.js triangle, made solid.
	const A = [256, 92], B = [100, 380], C = [412, 380], D = [256, 300];
	const face = (p, q, w, col) => { g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(...w); g.closePath(); g.fillStyle = col; g.fill(); };
	face(A, B, D, 'rgba(57,133,238,0.55)'); face(A, D, C, 'rgba(57,133,238,0.30)'); face(B, D, C, 'rgba(57,133,238,0.18)');
	g.strokeStyle = '#ffffff'; g.lineWidth = 18; g.lineJoin = 'round'; g.lineCap = 'round';
	g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.lineTo(...C); g.closePath(); g.stroke();
	g.lineWidth = 12; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(...A); g.lineTo(...D); g.moveTo(...B); g.lineTo(...D); g.moveTo(...C); g.lineTo(...D); g.stroke(); g.globalAlpha = 1;
	// The local agent: a green status dot.
	g.beginPath(); g.arc(404, 124, 44, 0, Math.PI * 2); g.fillStyle = '#4ade80'; g.fill();
	g.lineWidth = 14; g.strokeStyle = '#101217'; g.stroke();
	return c.toDataURL('image/png');
})()`;

app.whenReady().then( async () => {

	const w = new BrowserWindow( { show: false } );
	await w.loadURL( 'data:text/html,<body></body>' );
	fs.mkdirSync( OUT, { recursive: true } );
	const sizes = [ 256, 48, 32, 16 ];
	const pngs = [];
	for ( const S of [ 512, ...sizes ] ) {

		const url = await w.webContents.executeJavaScript( draw( S ) );
		const buf = Buffer.from( url.split( ',' )[ 1 ], 'base64' );
		if ( S === 512 ) fs.writeFileSync( path.join( OUT, 'icon.png' ), buf );
		else pngs.push( [ S, buf ] );

	}

	// ICO with PNG payloads (Windows Vista and later read these directly).
	const head = Buffer.alloc( 6 + 16 * pngs.length );
	head.writeUInt16LE( 0, 0 ); head.writeUInt16LE( 1, 2 ); head.writeUInt16LE( pngs.length, 4 );
	let off = head.length;
	pngs.forEach( ( [ S, buf ], i ) => {

		const e = 6 + 16 * i;
		head.writeUInt8( S >= 256 ? 0 : S, e ); head.writeUInt8( S >= 256 ? 0 : S, e + 1 );
		head.writeUInt16LE( 1, e + 4 ); head.writeUInt16LE( 32, e + 6 );
		head.writeUInt32LE( buf.length, e + 8 ); head.writeUInt32LE( off, e + 12 );
		off += buf.length;

	} );
	fs.writeFileSync( path.join( OUT, 'icon.ico' ), Buffer.concat( [ head, ...pngs.map( ( p ) => p[ 1 ] ) ] ) );
	console.log( 'wrote', path.join( OUT, 'icon.png' ), path.join( OUT, 'icon.ico' ) );
	app.quit();

} );
