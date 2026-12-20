#!/usr/bin/env node
// Live view of headless runs: a phone/tablet page that shows the newest frame of the run being recorded,
// about once a second, plus the finished clips. It only reads files under out/; it never touches the run.
// Usage: node harness/live.mjs [--port 8872] [--out <dir>]   (binds to 127.0.0.1; share it with a tunnel
// such as `tailscale serve` if you want to watch from another device)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const arg = ( k, d ) => { const i = process.argv.indexOf( '--' + k ); return i > 0 ? process.argv[ i + 1 ] : d; };
const PORT = + arg( 'port', 8872 );
const OUT = path.resolve( arg( 'out', path.join( HERE, '..', 'out' ) ) );

function runs() {

	if ( ! fs.existsSync( OUT ) ) return [];
	const list = [];
	for ( const name of fs.readdirSync( OUT ) ) {

		const dir = path.join( OUT, name );
		const frames = path.join( dir, 'frames' );
		const clip = path.join( dir, 'demo.mp4' );
		const hasFrames = fs.existsSync( frames ), hasClip = fs.existsSync( clip );
		if ( ! hasFrames && ! hasClip && ! fs.existsSync( path.join( dir, 'render.png' ) ) ) continue;
		let log = null;
		try { log = JSON.parse( fs.readFileSync( path.join( dir, 'log.json' ), 'utf8' ) ); } catch {}
		const t = fs.statSync( hasFrames ? frames : dir ).mtimeMs;
		const live = hasFrames && ! log && Date.now() - t < 120000;
		list.push( { name, live, done: !! log, clip: hasClip, t, ok: log?.ok, wall_s: log?.wall_s, tool_calls: log?.tool_calls, compactions: log?.compactions?.length || 0 } );

	}

	return list.sort( ( a, b ) => b.t - a.t );

}

function newestFrame( name ) {

	const dir = path.join( OUT, name, 'frames' );
	if ( ! fs.existsSync( dir ) ) return null;
	const files = fs.readdirSync( dir ).filter( ( f ) => /\.(jpe?g|png)$/i.test( f ) ).sort();
	// the very newest file may still be being written: take the one before it
	const f = files.length > 1 ? files[ files.length - 2 ] : files[ 0 ];
	return f ? { file: path.join( dir, f ), count: files.length } : null;

}

const safeName = ( n ) => /^[\w.-]+$/.test( n || '' ) ? n : null;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Live builds</title><link rel="manifest" href="/manifest.json"><meta name="theme-color" content="#18181b"><meta name="mobile-web-app-capable" content="yes"><style>
body{margin:0;background:#18181b;color:#e4e4e7;font:15px system-ui,sans-serif}
header{display:flex;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid #38383a}
h1{font-size:16px;margin:0;font-weight:600} h1 b{color:#3985ee;font-weight:600}
.dot{width:9px;height:9px;border-radius:50%;background:#52525b}.dot.on{background:#dc3c3c;animation:p 1.2s infinite}
@keyframes p{50%{opacity:.35}}
#view{width:100%;display:block;background:#000;aspect-ratio:16/9;object-fit:contain}
#meta{padding:6px 14px;color:#a1a1aa;font-size:13px;min-height:18px}
ul{list-style:none;margin:0;padding:6px 10px} li{display:flex;gap:10px;align-items:center;padding:10px;border:1px solid #38383a;border-radius:10px;margin:6px 0;background:#232326;cursor:pointer}
li.sel{border-color:#3985ee;background:#1c2636} li span{flex:1} li small{color:#a1a1aa}
a{color:#86b4f3} video{width:100%;display:none;background:#000}
#fs{margin-left:auto;background:#232326;color:#e4e4e7;border:1px solid #52525b;border-radius:8px;padding:7px 12px;font:inherit;font-size:14px}
#stage{position:relative;background:#000}
body.full header,body.full #meta,body.full ul{display:none}
body.full #stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center}
body.full #view,body.full video{width:100vw;height:100vh;aspect-ratio:auto;object-fit:contain}
#exit{display:none;position:fixed;top:10px;right:10px;background:rgba(24,24,27,.55);color:#e4e4e7;border:0;border-radius:8px;padding:6px 10px;font:inherit;font-size:13px;z-index:2}
body.full #exit{display:block}
</style></head><body>
<header><div class="dot" id="dot"></div><h1>Live builds <b id="title"></b></h1><button id="fs">Fullscreen</button></header>
<div id="stage"><img id="view" alt=""><video id="vid" controls playsinline></video><button id="exit">Exit fullscreen</button></div><div id="meta"></div><ul id="list"></ul>
<script>
let sel = null, pinned = false, runs = [];
const $ = (id) => document.getElementById(id);
function pick(name, byUser){ sel = name; if (byUser) pinned = true; draw(); }
function draw(){
  const r = runs.find((x) => x.name === sel);
  $('title').textContent = r ? r.name.replace(/^demo-/, '') : '';
  $('dot').className = 'dot' + (r && r.live ? ' on' : '');
  const showClip = r && !r.live && r.clip;
  $('vid').style.display = showClip ? 'block' : 'none'; $('view').style.display = showClip ? 'none' : 'block';
  if (showClip && !$('vid').src.endsWith('/clip/' + r.name)) $('vid').src = '/clip/' + r.name;
  $('meta').textContent = !r ? 'No runs yet.' : r.live ? 'Building now (newest frame, about once a second)'
    : r.done ? ((r.ok ? 'Finished' : 'Stopped') + (r.wall_s ? ' in ' + Math.round(r.wall_s / 60) + ' min' : '') + (r.tool_calls ? ', ' + r.tool_calls + ' steps' : '') + (r.compactions ? ', ' + r.compactions + ' compaction' + (r.compactions > 1 ? 's' : '') : '')) : 'Not running';
  $('list').innerHTML = runs.map((x) => '<li class="' + (x.name === sel ? 'sel' : '') + '" data-n="' + x.name + '"><div class="dot' + (x.live ? ' on' : '') + '"></div><span>' + x.name.replace(/^demo-/, '') + '</span><small>' + (x.live ? 'live' : x.clip ? 'clip' : x.done ? 'done' : '') + '</small></li>').join('');
  for (const li of $('list').children) li.onclick = () => pick(li.dataset.n, true);
}
async function poll(){
  try {
    runs = await (await fetch('/api/runs')).json();
    const live = runs.find((x) => x.live);
    if (!pinned || !runs.some((x) => x.name === sel)) sel = (live || runs[0] || {}).name;
    draw();
    const r = runs.find((x) => x.name === sel);
    if (r && (r.live || !r.clip)) $('view').src = '/frame/' + r.name + '?t=' + Date.now();
  } catch {}
  setTimeout(poll, 1000);
}
async function setFull(on){
  document.body.classList.toggle('full', on);
  try { if (on && !document.fullscreenElement) { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape').catch(() => {}); }
        if (!on && document.fullscreenElement) await document.exitFullscreen(); } catch {}
}
$('fs').onclick = () => setFull(true);
$('exit').onclick = (e) => { e.stopPropagation(); setFull(false); };
$('view').onclick = () => setFull(!document.body.classList.contains('full'));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('full'); });
if (new URLSearchParams(location.search).has('full') || matchMedia('(display-mode: fullscreen)').matches) document.body.classList.add('full');
poll();
</script></body></html>`;

http.createServer( ( req, res ) => {

	const u = new URL( req.url, 'http://x' );
	const p = decodeURIComponent( u.pathname );
	if ( p === '/' ) { res.writeHead( 200, { 'content-type': 'text/html; charset=utf-8' } ); return res.end( PAGE ); }
	if ( p === '/manifest.json' ) { res.writeHead( 200, { 'content-type': 'application/manifest+json' } ); return res.end( JSON.stringify( { name: 'Live builds', short_name: 'Live builds', start_url: '/?full', display: 'fullscreen', orientation: 'landscape', background_color: '#000000', theme_color: '#18181b' } ) ); }
	if ( p === '/api/runs' ) { res.writeHead( 200, { 'content-type': 'application/json', 'cache-control': 'no-store' } ); return res.end( JSON.stringify( runs() ) ); }
	const m = p.match( /^\/(frame|clip)\/([^/]+)$/ );
	const name = m && safeName( m[ 2 ] );
	if ( m && name && m[ 1 ] === 'frame' ) {

		const f = newestFrame( name ) || ( fs.existsSync( path.join( OUT, name, 'panel.png' ) ) ? { file: path.join( OUT, name, 'panel.png' ) } : null );
		if ( ! f ) { res.writeHead( 404 ); return res.end(); }
		res.writeHead( 200, { 'content-type': f.file.endsWith( '.png' ) ? 'image/png' : 'image/jpeg', 'cache-control': 'no-store' } );
		return fs.createReadStream( f.file ).pipe( res );

	}

	if ( m && name && m[ 1 ] === 'clip' ) {

		const f = path.join( OUT, name, 'demo.mp4' );
		if ( ! fs.existsSync( f ) ) { res.writeHead( 404 ); return res.end(); }
		const size = fs.statSync( f ).size, range = req.headers.range?.match( /bytes=(\d*)-(\d*)/ );
		if ( range ) {

			const start = + range[ 1 ] || 0, end = range[ 2 ] ? + range[ 2 ] : size - 1;
			res.writeHead( 206, { 'content-type': 'video/mp4', 'content-range': `bytes ${ start }-${ end }/${ size }`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 } );
			return fs.createReadStream( f, { start, end } ).pipe( res );

		}

		res.writeHead( 200, { 'content-type': 'video/mp4', 'content-length': size, 'accept-ranges': 'bytes' } );
		return fs.createReadStream( f ).pipe( res );

	}

	res.writeHead( 404 ); res.end();

} ).listen( PORT, '127.0.0.1', () => console.log( `live view on http://127.0.0.1:${ PORT }/  (reading ${ OUT })` ) );
