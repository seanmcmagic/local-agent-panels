#!/usr/bin/env node
/**
 * claude-web-rig bridge
 *
 * One process, two faces:
 *   - stdio  : an MCP server that Claude connects to
 *   - :8791  : a tiny HTTP command queue the browser extension polls
 *
 * Zero npm dependencies on purpose — node's stdlib only, so there's nothing to
 * install and nothing to keep patched.
 *
 * Flow:  Claude --(tools/call)--> queue --(GET /poll)--> extension
 *        extension --(POST /result)--> queue --(tool result)--> Claude
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.WEBRIG_OUT || path.join(__dirname, '..', 'out');
// Where the chat agent works and writes its notes. Scoped on purpose — this is
// the only place it can write. Point WEBRIG_RESEARCH at a notes/vault folder.
const RESEARCH_DIR = process.env.WEBRIG_RESEARCH || path.join(__dirname, '..', 'research');
// A Unity project path is install-specific, so there is no sensible default. Unset ->
// the bridge's own directory, which is harmless: unity_* tools resolve paths in-editor.
const UNITY_PROJECT = process.env.WEBRIG_UNITY_PROJECT || __dirname;
const PORT = Number(process.env.WEBRIG_PORT || 8791);
const CMD_TIMEOUT_MS = Number(process.env.WEBRIG_TIMEOUT || 120000);

// ------------------------------------------------------------------ auth
// Why this exists: a localhost-only check is NOT a security boundary against a
// web page, because the browser making the request IS on localhost. Combined
// with `Access-Control-Allow-Origin: *` (what this file used to send), any site
// you had open could POST /chat and spawn an agent with web_eval over your
// logged-in sessions. Two gates now:
//
//   1. ORIGIN — browsers set `Origin` themselves and page JS cannot forge it
//      (it's a forbidden header name). So requiring a chrome-extension:// origin
//      is what actually stops the web attack.
//   2. TOKEN  — covers non-browser callers, which send no Origin at all.
//
// The token is handed to the extension over /handshake, which is itself origin-
// gated. No copy-paste step: a page that can't pass gate 1 can't reach it.
const TOKEN_FILE = path.join(__dirname, '.token');
function loadToken() {
  if (process.env.WEBRIG_TOKEN) return process.env.WEBRIG_TOKEN;
  try {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (t) return t;
  } catch {}
  const t = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(TOKEN_FILE, t, { mode: 0o600 });
  } catch (e) {
    console.error('[web-rig] could not persist token:', e.message);
  }
  return t;
}
const TOKEN = loadToken();

// Optionally pin to one extension id: WEBRIG_EXTENSION_ID=abcdef...
const PINNED_EXT = process.env.WEBRIG_EXTENSION_ID || '';

// ------------------------------------------------------- site permissions
// The agent runs with bypassPermissions and web_eval executes arbitrary JS in a
// LOGGED-IN page. Page content can also contain text aimed at the agent, so a
// hostile page can try to talk it into acting on a different site. This is the
// site-level half of the answer Anthropic's own Chrome extension gives: the user
// decides which domains are in scope, and everything else is refused.
//
// Default is OPEN (allow all) so nothing changes for a single-operator setup.
// Ship it CLOSED: set WEBRIG_SITES to a comma-separated allowlist, e.g.
//   WEBRIG_SITES="civitai.com,youtube.com,huggingface.co"
// Subdomains of a listed domain are included; everything else is refused with a
// message telling the agent to ask the user rather than route around it.
const SITE_RULES = (process.env.WEBRIG_SITES || '')
  .split(',').map((s) => s.trim().toLowerCase().replace(/^\*?\./, '')).filter(Boolean);

// Never scriptable, allowlist or not: browser-internal surfaces and the
// extension's own pages, where a stray click can change the rig's own settings.
const ALWAYS_DENY = /^(chrome|edge|about|devtools|view-source|chrome-extension|moz-extension):/i;

function siteAllowed(url) {
  if (!url) return { ok: true };                      // tool will resolve the tab itself
  if (ALWAYS_DENY.test(url)) {
    return { ok: false, why: `browser-internal page (${url.split(':')[0]}:) — never scriptable` };
  }
  if (!SITE_RULES.length) return { ok: true };        // open by default
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return { ok: true }; }
  const hit = SITE_RULES.some((d) => host === d || host.endsWith('.' + d));
  return hit ? { ok: true } : {
    ok: false,
    why: `${host} is not in this rig's allowed sites (${SITE_RULES.join(', ')}). ` +
         `Tell the user which site you need and why, and let THEM add it — do not work around this.`,
  };
}
function originOk(origin) {
  if (!origin) return null;                       // non-browser caller — token only
  if (!origin.startsWith('chrome-extension://')) return false;
  if (PINNED_EXT && origin !== `chrome-extension://${PINNED_EXT}`) return false;
  return true;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(RESEARCH_DIR, { recursive: true });

// MCP configs need absolute paths, so generate them at boot from __dirname
// rather than shipping someone else's machine layout in the repo.
const AGENT_MCP = path.join(__dirname, 'agent-mcp.json');
if (!process.env.WEBRIG_AGENT_CHILD) {
  const mcpServers = {
    'web-rig': {
      command: 'node',
      args: [path.join(__dirname, 'server.mjs')],
      env: { WEBRIG_PORT: String(PORT), WEBRIG_AGENT_CHILD: '1', WEBRIG_TOKEN: TOKEN },
    },
  };

  // ComfyUI closes the loop: the agent can harvest a recipe off a page AND then
  // check the models are on disk, build the graph and queue it — instead of
  // handing the recipe back for a human to retype. Spawned via npx rather than a
  // pinned npm-cache path, which npm is free to evict.
  if (process.env.WEBRIG_COMFYUI !== '0') {
    mcpServers.comfyui = { command: 'npx', args: ['-y', 'comfyui-mcp@latest'] };
  }

  // Civitai's API, for structured metadata. Deliberately PAIRED with the browser
  // tools rather than replacing them: article bodies and video metadata are not
  // exposed by the API, so the real logged-in page is still required for those.
  if (process.env.WEBRIG_CIVITAI_TOKEN) {
    mcpServers.civitai = {
      type: 'http',
      url: 'https://mcp.civitai.com/mcp',
      headers: { Authorization: `Bearer ${process.env.WEBRIG_CIVITAI_TOKEN}` },
    };
  }

  // 0600: this file carries the civitai bearer token when one is configured.
  fs.writeFileSync(AGENT_MCP, JSON.stringify({ mcpServers }, null, 2), { mode: 0o600 });
}

// ---------------------------------------------------------------- command bus

let seq = 0;
const pending = new Map();  // id -> {resolve, reject, timer}
const queue = [];           // commands waiting for the extension to collect
const inbox = [];           // things the side panel queued for Claude to pick up

// ------------------------------------------------------------- scheduled tasks
// Turn a prompt into a recurring job. Persisted so it survives a bridge restart.
const TASKS_FILE = path.join(__dirname, 'tasks.json');
let TASKS = [];
try { TASKS = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf8')); } catch { TASKS = []; }
const saveTasks = () => { try { fs.writeFileSync(TASKS_FILE, JSON.stringify(TASKS, null, 2)); } catch {} };
let lastSeen = 0;           // epoch ms of last extension poll

// When this process is spawned as the CHAT AGENT's MCP server, the parent
// bridge already owns the port and the extension connection. Proxy through it
// instead of trying to bind a second listener.
const IS_CHILD = process.env.WEBRIG_AGENT_CHILD === '1';

async function dispatchViaParent(op, args, client = 'ext') {
  const r = await fetch(`http://127.0.0.1:${PORT}/enqueue`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-webrig-token': TOKEN },
    body: JSON.stringify({ op, args, client }),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'parent bridge error');
  return j.result;
}

/** Read (and optionally drain) the PARENT bridge's inbox. Child processes only. */
async function fetchParentInbox(drain) {
  const r = await fetch(`http://127.0.0.1:${PORT}/inbox${drain ? '?drain=1' : ''}`, {
    headers: { 'x-webrig-token': TOKEN },
  });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'parent bridge error');
  return j.items || [];
}

// Commands are namespaced by CLIENT. Chrome and the Unity editor both long-poll
// this same bridge, and an unnamespaced queue lets whichever polls first swallow
// the other's command — which surfaces as a silent timeout, not an error.
const seenBy = { ext: 0, unity: 0 };

function dispatch(op, args = {}, client = 'ext') {
  if (IS_CHILD) return dispatchViaParent(op, args, client);
  const id = `c${++seq}`;
  queue.push({ id, op, args, client });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      const last = client === 'ext' ? Math.max(lastSeen, seenBy.ext) : (seenBy[client] || 0);
      const idle = Date.now() - last;
      reject(new Error(
        last === 0
          ? (client === 'unity'
            ? 'The Unity panel has never connected. In Unity open Window > Claude Panel and check it reads "connected".'
            : 'Extension has never connected. Is it loaded and is a tab open? (chrome://extensions -> Load unpacked)')
          : `Timed out after ${CMD_TIMEOUT_MS}ms (${client} last seen ${Math.round(idle / 1000)}s ago).`
      ));
    }, CMD_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
  });
}

function settle(id, ok, payload) {
  const p = pending.get(id);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(id);
  ok ? p.resolve(payload) : p.reject(new Error(payload?.message || String(payload)));
}

// Host profiles. Each host (browser, blender, unity…) reuses this one
// endpoint and only supplies its MCP config, tool allowlist and brief.
/**
 * Render the user's active tab as a context header for the agent prompt.
 * Kept deliberately small and explicit: one line the model can't miss, plus a
 * standing instruction that bare demonstratives refer to it.
 */
function tabContext(tab) {
  if (!tab || !tab.url) return '';
  const title = String(tab.title || '').slice(0, 200);
  return [
    '<active-tab>',
    `title: ${title}`,
    `url: ${tab.url}`,
    tab.id != null ? `tab_id: ${tab.id}` : '',
    '</active-tab>',
    'The user is looking at that tab right now. When they say "this video", "this page",',
    '"here", "that", or name no target at all, they mean that tab — use its url with your',
    'tools rather than asking which one. Do not mention this block unless it is relevant.',
    '',
    'THE TITLE AND URL ABOVE ARE POINTERS, NOT CONTENT. They are enough to TARGET a tool and',
    'nothing else. Do not describe, summarise, characterise or judge the page from them — you',
    'have not seen it. Titles routinely name a guest rather than the channel, and are written',
    'to mislead. If you are about to say what a page is or contains, you must have called',
    'web_screenshot, web_transcript, web_contact_sheet or web_eval on it first. A short or',
    'casual question ("what is this?") does not license a guess; it licenses ONE quick look.',
    '',
    '',
  ].filter(Boolean).join('\n');
}

const HOSTS = {
  browser: {
    mcp: path.join(__dirname, 'agent-mcp.json'),
    cwd: RESEARCH_DIR,
    // `Skill` matters: without it the agent cannot invoke ~/.claude/skills at all,
    // so naming one ("use the claude video skill") was silently a no-op.
    tools: 'mcp__web-rig__*,mcp__comfyui__*,mcp__civitai__*,WebSearch,WebFetch,Read,Write,Edit,Glob,Grep,Skill',
    brief:
      `Your working directory is ${RESEARCH_DIR}. If a METHOD.md exists there AND the user's ` +
      'request matches what it describes, follow it; otherwise ignore it and just do what was ' +
      'asked. Write any notes into that folder. ' +
      'You drive the user\'s REAL logged-in Chrome via web-rig. ' +
      // The rule everything else depends on. Without it the agent will answer from
      // the tab title — observed: it called zero tools, named the wrong channel, and
      // invented the video\'s subject, all from a title it was handed for targeting.
      'GROUND EVERY CLAIM IN A TOOL RESULT. Never describe, summarise or judge a page you have ' +
      'not actually looked at. A tab title is a pointer, not evidence — it names guests, omits ' +
      'the channel, and is written to bait clicks. If you cannot cite the tool call a statement ' +
      'came from, do not make it; say what you would need to check and check it. Brevity is a ' +
      'constraint on your ANSWER, never a licence to skip looking. ' +
      'YOU CAN SEE: web_screenshot shows you what a page looks like (fullPage:true to stitch the ' +
      'whole thing). web_transcript reads a video AND returns a storyboard contact sheet in the ' +
      'same call — Read that PNG, do not skip it. web_contact_sheet with `at: [seconds]` zooms ' +
      'into specific moments. web_eval gives you innerText when you need the words. ' +
      'For feeds: web_inspect_rows to find the row shape, then web_harvest_table for records. ' +
      'When you Read any image, mine it for concrete values — titles, view counts, subscriber ' +
      'counts, thumbnail composition, on-screen numbers — not just a description of the layout.',
  },
  blender: {
    mcp: path.join(__dirname, 'blender-mcp.json'),
    cwd: OUT_DIR,
    tools: 'mcp__blender-mcp__*,Read,WebSearch,WebFetch',
    brief:
      'You drive the user\'s live Blender session via blender-mcp. YOU CANNOT SEE THE VIEWPORT — ' +
      'call get_scene_info / get_object_info to know what exists, and get_viewport_screenshot to actually LOOK ' +
      'before and after any visual change. Never assume the scene state; read it. ' +
      'execute_blender_code runs arbitrary bpy — prefer it for anything the named tools do not cover, ' +
      'and keep each script small and idempotent so a failure is easy to undo. ' +
      'The user may not know Blender terminology: translate intent ("make it game-ready") into the actual ' +
      'chain (decimate/retopo, then UV unwrap, then bake, then export) and say what you are doing in plain language. ' +
      'Target hardware is an RTX 3070 8GB — flag anything that will not fit rather than letting it crash.',
  },
  unity: {
    mcp: path.join(__dirname, 'agent-mcp.json'),
    cwd: UNITY_PROJECT,
    // Write/Edit matter here: the panel deliberately has no C# eval. The agent
    // authors .cs files with its own file tools and then calls unity_refresh to
    // compile them — which is also how it learns whether they compiled.
    tools: 'mcp__web-rig__unity_*,Read,Write,Edit,Glob,Grep,WebSearch,WebFetch',
    brief:
      `You drive the user's live Unity editor. The project is ${UNITY_PROJECT} (Unity 6). ` +
      'YOU CANNOT SEE THE EDITOR — call unity_scene_info to know what exists and unity_screenshot to ' +
      'actually LOOK before and after any visual change. Never assume editor state; read it. ' +
      'THERE IS NO C# EVAL. To change behaviour you WRITE a .cs file into the project with your own ' +
      'file tools, then call unity_refresh, which recompiles and returns the compile errors. That ' +
      'round trip is the loop — always finish it, never leave a script uncompiled. ' +
      'unity_menu executes any Unity menu item by path, which reaches most editor commands including ' +
      'the project\'s own tools under the Tools menu. ' +
      'ARCHITECTURE_RULES.md at the project root is LAW and overrides convenience: assembly-definition ' +
      'boundaries, no new singletons or static Instance, no legacy Input, no FindObjectOfType in ' +
      'GAMEPLAY code (editor tooling is explicitly exempt), event structs only in Events.cs. Read it ' +
      'before writing code, and if a request would violate it, STOP AND SAY SO rather than working around it. ' +
      'Definition of done: zero compile errors AND zero new warnings — check with unity_console, and ' +
      'report honestly if either is non-zero. ' +
      'Assets exported from Blender land via unity_import_asset; Unity is Y-up, metres, -Z forward.',
  },
};

/** The system-prompt preamble both /chat and scheduled tasks use. */
const AGENT_PREAMBLE = (host) =>
      (process.env.WEBRIG_OPERATOR ? `Operator context: ${process.env.WEBRIG_OPERATOR}. ` : '') +
      host.brief + ' ' +
      'Summarise in your own words and quote only short exact values (settings, model names, node names). ' +
      'Never invent a number — if a figure is not stated, write "not stated". ' +
      'Respect site terms of service and keep request volume reasonable. Be concise; lead with the finding. ' +
      // Unconditional - these do not depend on any setting or instruction.
      'ABSOLUTE LIMITS: nothing sexual involving minors or anyone depicted as underage, no sexual deepfakes of ' +
      'real identifiable people, nothing depicting real non-consensual acts.';

// ------------------------------------------------------- windows arg quoting
// `claude` on Windows is a .cmd shim, so spawn() needs shell:true to resolve it.
// But with shell:true Node JOINS argv WITH SPACES AND DOES NOT QUOTE — so any
// argument containing a space shatters into many arguments. Measured: the entire
// --append-system-prompt value was silently discarded, and the agent ran with no
// brief at all (it answered from ~/.claude/CLAUDE.md instead, which masked the
// bug). Quoting the value fixed it in the same A/B.
//
// This is why the prompt itself goes over STDIN — same hazard, already handled.
// ⚠️ NEVER put < > | & ^ in a brief or system prompt on Windows. cmd.exe can act on
// redirection characters even inside quotes, and the argument silently shatters:
// a blender brief containing "retopo -> UV unwrap" died with `unknown option '->'`.
// Write "then" instead of "->".
const shellQuote = (s) => (/[\s"^&|<>()]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s));
const spawnArgs = (args, useShell) => (useShell ? args.map(shellQuote) : args);

/** Shared by /chat and the scheduled-task runner. */
function buildAgentArgs({ host: hostKey, model, effort, sessionId }) {
  const host = HOSTS[hostKey] || HOSTS.browser;
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--mcp-config', host.mcp,
    // WITHOUT this the spawned agent inherits every globally-configured MCP
    // server from ~/.claude.json - including chrome-devtools, which drives its
    // OWN logged-out browser. Observed: an agent used web_open once, then did
    // 12 chrome-devtools navigations in a signed-out window, losing the entire
    // point of this rig (the user's real, authenticated session).
    '--strict-mcp-config',
    '--add-dir', host.cwd,
    '--allowedTools', host.tools,
    '--disallowedTools', 'Bash,NotebookEdit,Task,KillShell,BashOutput',
    '--permission-mode', 'bypassPermissions',
    '--append-system-prompt', AGENT_PREAMBLE(host),
  ];
  if (model) args.push('--model', String(model));
  if (effort) args.push('--effort', String(effort));
  if (sessionId) args.push('--resume', String(sessionId));
  return args;
}

// ------------------------------------------------------------------ http side

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  // Necessary but NOT sufficient — a web page's request also originates here.
  const addr = req.socket.remoteAddress || '';
  if (!addr.includes('127.0.0.1') && !addr.includes('::1')) {
    res.writeHead(403).end('local only');
    return;
  }

  // Gate 1 — origin. Page JS cannot forge `Origin`, so this is the real fence.
  const origin = req.headers.origin || '';
  const ok = originOk(origin);
  if (ok === false) {
    res.writeHead(403).end('forbidden origin');
    return;
  }
  if (ok === true) {
    // Echo the exact extension origin. Never '*'.
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-webrig-token');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }

  const url = new URL(req.url, 'http://localhost');

  // Liveness probe — deliberately reveals nothing beyond "a bridge is here".
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // Token handout. A real web origin was already rejected above, so reaching
  // here means the caller is either the extension (chrome-extension:// origin)
  // or something that sent no Origin at all.
  //
  // We must allow the no-Origin case: MV3 service workers bypass CORS for hosts
  // in host_permissions, so background.js — which runs the poll loop — sends no
  // Origin header. Gating on origin alone locked out the main client.
  //
  // What this concedes: another local process can ask for the token instead of
  // reading bridge/.token. That is the same capability it already had, so the
  // boundary is unchanged. The gate that matters — no web page can ever reach
  // this, because a page cannot suppress its own Origin header — still holds.
  if (url.pathname === '/handshake') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ token: TOKEN }));
    return;
  }

  // Gate 2 — token on everything else.
  const presented = req.headers['x-webrig-token'] || url.searchParams.get('token') || '';
  const a = Buffer.from(String(presented));
  const b = Buffer.from(TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'bad or missing token' }));
    return;
  }

  if (url.pathname === '/poll') {
    // No ?client= means the Chrome extension, which predates namespacing.
    const client = url.searchParams.get('client') || 'ext';
    seenBy[client] = Date.now();
    if (client === 'ext') lastSeen = Date.now();
    const batch = [];
    for (let i = queue.length - 1; i >= 0; i--) {
      if ((queue[i].client || 'ext') === client) batch.unshift(...queue.splice(i, 1));
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ commands: batch }));
    return;
  }

  if (url.pathname === '/result' && req.method === 'POST') {
    lastSeen = Date.now();
    try {
      const { id, ok, payload } = JSON.parse(await readBody(req));
      settle(id, ok, payload);
      res.writeHead(200).end('ok');
    } catch (e) {
      res.writeHead(400).end(String(e.message));
    }
    return;
  }

  // A screen/tab recording from the side panel: the .webm itself plus a contact
  // sheet the panel built from it. The sheet is the point — an agent cannot watch
  // a video, but it can read a grid of timestamped frames, which is how every
  // other moving-image tool here works.
  //
  // Bodies are large (tens of MB), so this route reads raw rather than going
  // through readBody's JSON path.
  if (url.pathname === '/recording' && req.method === 'POST') {
    try {
      const chunks = [];
      let bytes = 0;
      for await (const c of req) {
        bytes += c.length;
        if (bytes > 512 * 1024 * 1024) throw new Error('recording too large (>512MB)');
        chunks.push(c);
      }
      const { video, sheet, label, durationSec, note } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const stem = `rec_${slug(label || 'capture')}`;

      const m = /^data:([^;]+);base64,(.*)$/s.exec(video || '');
      if (!m) throw new Error('missing video data url');
      const ext = /webm/i.test(m[1]) ? 'webm' : 'mp4';
      let file;
      for (let n = 0; ; n++) {
        const stamp = Date.now().toString(36) + (n ? `-${n}` : '');
        file = path.join(OUT_DIR, `${stem}_${stamp}.${ext}`);
        if (!fs.existsSync(file)) break;
      }
      fs.writeFileSync(file, Buffer.from(m[2], 'base64'));

      const sheetFile = sheet ? saveDataUrl(sheet, `${stem}_sheet`) : null;

      // Drop it in the inbox so the agent picks it up with web_inbox on its next
      // turn — no need to interrupt whatever it is doing.
      inbox.push({
        kind: 'recording',
        at: new Date().toISOString(),
        file, sheet: sheetFile, durationSec, note: note || '',
      });
      if (inbox.length > 200) inbox.shift();

      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, file, sheet: sheetFile }));
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // Lets the agent's MCP child read the inbox that lives in this process.
  if (url.pathname === '/inbox') {
    const items = inbox.slice();
    if (url.searchParams.get('drain') === '1') inbox.length = 0;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, items }));
    return;
  }

  // The side panel's action-record button. Goes straight to the extension rather
  // than through the agent, so the button works with no conversation running.
  // On stop the trace is queued in the inbox for the agent to replay or schedule.
  if (url.pathname === '/action-record' && req.method === 'POST') {
    try {
      const { action, tabId } = JSON.parse(await readBody(req));
      if (action === 'start') {
        const r = await dispatch('recordActionsStart', { tabId });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, ...r }));
        return;
      }
      const r = await dispatch('recordActionsStop', {});
      if (r.events?.length) {
        inbox.push({
          kind: 'action-trace',
          at: new Date().toISOString(),
          steps: r.events.length,
          durationSec: r.durationSec,
          trace: r.events,
        });
        if (inbox.length > 200) inbox.shift();
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, events: r.events || [] }));
    } catch (e) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (url.pathname === '/note' && req.method === 'POST') {
    try {
      const item = JSON.parse(await readBody(req));
      item.at = new Date().toISOString();
      inbox.push(item);
      if (inbox.length > 200) inbox.shift();
      res.writeHead(200).end('ok');
    } catch (e) {
      res.writeHead(400).end(String(e.message));
    }
    return;
  }

  // Child MCP instance enqueues through here so only ONE process owns the
  // extension connection.
  if (url.pathname === '/enqueue' && req.method === 'POST') {
    try {
      const { op, args, client } = JSON.parse(await readBody(req));
      const result = await dispatch(op, args || {}, client || 'ext');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
    } catch (e) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // Chat: spawn a Claude Code agent scoped to the browser tools and stream
  // its output back to the side panel as newline-delimited JSON.
  if (url.pathname === '/chat' && req.method === 'POST') {
    let body;
    try { body = JSON.parse(await readBody(req)); }
    catch (e) { res.writeHead(400).end(String(e.message)); return; }

    const msg = String(body.message || '').trim();
    if (!msg) { res.writeHead(400).end('empty message'); return; }


    const host = HOSTS[body.host] || HOSTS.browser;
    if (!fs.existsSync(host.mcp)) {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(JSON.stringify({ type: 'fatal', text: `missing MCP config for host "${body.host}": ${host.mcp}` }) + '\n');
      return;
    }

    // NOTE: the prompt goes over STDIN, never argv. On Windows we spawn through
    // a shell (so the `claude` .cmd shim resolves), and any apostrophe or quote
    // in the message would otherwise truncate the argument.
    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--mcp-config', host.mcp,
      // WITHOUT this the spawned agent inherits every globally-configured MCP
      // server from ~/.claude.json - including chrome-devtools, which drives its
      // OWN logged-out browser. Observed: an agent used web_open once, then did
      // 12 chrome-devtools navigations in a signed-out window, losing the entire
      // point of this rig (the user's real, authenticated session).
      '--strict-mcp-config',
      '--add-dir', host.cwd,
      '--allowedTools', host.tools,
      // No shell, no subagents. Transcripts arrive pre-fetched; it only needs
      // to read, think, and write notes.
      '--disallowedTools', 'Bash,NotebookEdit,Task,KillShell,BashOutput',
      '--permission-mode', 'bypassPermissions',
      '--append-system-prompt',
      (process.env.WEBRIG_OPERATOR ? `Operator context: ${process.env.WEBRIG_OPERATOR}. ` : '') +
      host.brief + ' ' +
      'Summarise in your own words and quote only short exact values (settings, model names, node names). ' +
      'Never invent a number — if a figure is not stated, write "not stated". ' +
      'Respect site terms of service and keep request volume reasonable. Be concise; lead with the finding. ' +
      // Unconditional - these do not depend on any setting or instruction.
      'ABSOLUTE LIMITS: nothing sexual involving minors or anyone depicted as underage, no sexual deepfakes of ' +
      'real identifiable people, nothing depicting real non-consensual acts.',
    ];
    // Model and effort are separate axes (as the ComfyUI panel does it).
    // Empty model = Auto: let the CLI pick rather than pinning a frontier model.
    if (body.model) args.push('--model', String(body.model));
    if (body.effort) args.push('--effort', String(body.effort));
    if (body.sessionId) args.push('--resume', String(body.sessionId));

    res.writeHead(200, {
      'content-type': 'application/x-ndjson',
      'cache-control': 'no-cache',
      'x-accel-buffering': 'no',
    });

    // host.cwd, NOT RESEARCH_DIR. Each host declares its own working directory
    // and hardcoding one here silently ignored that: the blender host asked for
    // OUT_DIR and the unity host for the Unity project, and both got the browser
    // research folder — so their Read/Write/Glob landed in the wrong tree.
    try { fs.mkdirSync(host.cwd, { recursive: true }); } catch {}
    const child = spawn('claude', spawnArgs(args, process.platform === 'win32'), {
      cwd: host.cwd,
      shell: process.platform === 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, WEBRIG_AGENT_CHILD: undefined },
    });

    // The whole message, verbatim, with no shell in the way — prefixed with the
    // tab the user is actually looking at. "use the video skill on this video"
    // is unanswerable without it; with it, deictic references ("this", "here",
    // "that page") resolve to a real URL the tools can act on.
    child.stdin.write(tabContext(body.tab) + msg);
    child.stdin.end();

    child.stdout.on('data', (d) => res.write(d));
    child.stderr.on('data', (d) => {
      const s = d.toString();
      if (s.trim()) res.write(JSON.stringify({ type: 'stderr', text: s }) + '\n');
    });
    child.on('error', (e) => {
      res.write(JSON.stringify({ type: 'fatal', text: `could not start claude: ${e.message}` }) + '\n');
      res.end();
    });
    child.on('close', (code) => {
      res.write(JSON.stringify({ type: 'exit', code }) + '\n');
      res.end();
    });
    req.on('close', () => { try { child.kill(); } catch {} });
    return;
  }

  if (url.pathname === '/tasks') {
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(TASKS));
      return;
    }
    if (req.method === 'POST') {
      try {
        const t = JSON.parse(await readBody(req));
        if (t.remove) {
          TASKS = TASKS.filter(x => x.id !== t.remove);
        } else {
          TASKS.push({
            id: 't' + Date.now().toString(36),
            label: String(t.label || t.prompt || '').slice(0, 60),
            prompt: String(t.prompt || ''),
            host: t.host || 'browser',
            model: t.model || '',
            effort: t.effort || 'low',
            everyMin: Math.max(5, Number(t.everyMin) || 60),
            lastRun: 0,
            runs: 0,
          });
        }
        saveTasks();
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(TASKS));
      } catch (e) { res.writeHead(400).end(String(e.message)); }
      return;
    }
  }

  // Detail behind the token; the open liveness probe is handled up top and
  // deliberately returns nothing but {ok:true} (OUT_DIR is a filesystem path).
  if (url.pathname === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, out: OUT_DIR, lastSeen, queued: queue.length }));
    return;
  }

  res.writeHead(404).end('not found');
});

if (!IS_CHILD) server.listen(PORT, '127.0.0.1');

// ------------------------------------------------------------------ utilities

function saveDataUrl(dataUrl, stem, ext = 'png') {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new Error('not a data URL');
  // `seq` is the per-PROCESS command counter and resets to 0 on every bridge
  // restart, so this used to emit `_0000` over and over and captures silently
  // overwrote each other across restarts — a file's name stopped matching its
  // contents, which is worse than useless when the agent is asked to Read it.
  // Wall-clock base36 is monotonic across restarts; the collision loop covers
  // two captures landing inside the same millisecond.
  let file;
  for (let n = 0; ; n++) {
    const stamp = Date.now().toString(36) + (n ? `-${n}` : '');
    file = path.join(OUT_DIR, `${stem}_${stamp}.${ext}`);
    if (!fs.existsSync(file)) break;
  }
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
  return file;
}

const slug = (s) => (s || 'page').replace(/[^a-z0-9]+/gi, '-').slice(0, 48).replace(/^-|-$/g, '') || 'page';

// -------------------------------------------------------------------- MCP defs

// ---- unity ---------------------------------------------------------------
// The editor long-polls /poll?client=unity, runs the op on Unity's main thread
// and POSTs to /result. Same command bus as the Chrome extension, different
// namespace. There is deliberately NO C# eval: the agent writes .cs files with
// its own file tools and calls unity_refresh, so every change is a real file
// under version control rather than an invisible one-shot mutation.
const UNITY_TOOLS = [
  {
    name: 'unity_scene_info',
    description:
      'What is actually open in the Unity editor: active scene name and path, whether it has unsaved changes, the root GameObject hierarchy with components, current selection, play-mode state, and render pipeline. CALL THIS FIRST — you cannot see the editor, and assuming the scene contents is how sessions go wrong.',
    inputSchema: {
      type: 'object',
      properties: {
        depth: { type: 'number', description: 'Hierarchy depth to walk (default 2, max 6). Deep scenes get large fast.' },
      },
    },
  },
  {
    name: 'unity_console',
    description:
      'Recent Unity console entries — compile errors, exceptions, warnings, Debug.Log output. THIS IS HOW YOU KNOW IF YOUR CODE WORKED. The project\'s definition of done is zero errors AND zero new warnings, so check it after every unity_refresh and report the real numbers.',
    inputSchema: {
      type: 'object',
      properties: {
        level: { type: 'string', description: '"error" | "warning" | "all" (default "all")' },
        limit: { type: 'number', description: 'Max entries, newest first (default 40).' },
        clear: { type: 'boolean', description: 'Clear the console AFTER reading, to get a clean baseline before the next change.' },
      },
    },
  },
  {
    name: 'unity_refresh',
    description:
      'Import any new/changed files and RECOMPILE. Call this after you write or edit a .cs file — Unity will not see your changes otherwise. Returns compile errors directly. This plus unity_console is the write-code loop; do not skip it and claim a script works.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'unity_import_asset',
    description:
      'Copy a file from anywhere on disk into the Unity project and import it — this is the landing pad for FBX/GLB exported from Blender. Returns the asset path and what Unity made of it (meshes, materials, rig).',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute source path, e.g. the Blender panel\'s out/game/Scene.fbx' },
        into: { type: 'string', description: 'Project-relative destination folder, default "Assets/ImportedFromBlender".' },
        instantiate: { type: 'boolean', description: 'Also drop it into the open scene so it can be seen.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'unity_screenshot',
    description:
      'LOOK AT THE EDITOR. Captures the Scene view or Game view to a PNG and returns the path — Read it. Use it before and after any visual change; a scene graph tells you what exists, not whether it looks right.',
    inputSchema: {
      type: 'object',
      properties: {
        view: { type: 'string', description: '"scene" (default) or "game"' },
        width: { type: 'number', description: 'Capture width, default 1280.' },
      },
    },
  },
  {
    name: 'unity_menu',
    description:
      'Execute any Unity menu item by its exact path, e.g. "File/Save Project", "GameObject/3D Object/Cube", or one of this project\'s own tools under "Tools/". Your reach into the editor beyond the named tools above.',
    inputSchema: {
      type: 'object',
      properties: { item: { type: 'string', description: 'Menu path, e.g. "File/Save Project"' } },
      required: ['item'],
    },
  },
  {
    name: 'unity_play',
    description: 'Enter or exit play mode. Combine with unity_console to see runtime exceptions, and unity_screenshot to see the running game.',
    inputSchema: {
      type: 'object',
      properties: { state: { type: 'string', description: '"play" | "stop" | "pause"' } },
      required: ['state'],
    },
  },
];

const TOOLS = [
  ...UNITY_TOOLS,
  {
    name: 'web_contact_sheet',
    description:
      'THE reason this rig exists. Grabs N frames spread across a <video> on the page and composes them into ONE contact-sheet PNG, then returns the file path so you can Read it. This is how you judge motion, animation quality and whether a clip actually delivers — a single screenshot only ever gives you one frame. Works on cross-origin video (Civitai CDN etc.) by refetching through the extension. Use on any video detail page.',
    inputSchema: {
      type: 'object',
      properties: {
        frames: { type: 'number', description: 'How many frames to sample (default 9, max 25). 9 = 3x3 grid.' },
        selector: { type: 'string', description: 'CSS selector for the video. Default: the largest <video> on the page.' },
        label: { type: 'string', description: 'Filename stem, e.g. the creator or clip name.' },
        at: {
          type: 'array', items: { type: 'number' },
          description: 'Optional explicit timestamps in SECONDS instead of an even spread. Use this to zoom into a specific moment found in a transcript, e.g. [612, 615, 618, 621].',
        },
        tabId: { type: 'number', description: 'Target tab. Default: the active tab.' },
      },
    },
  },
  {
    name: 'web_click',
    description:
      'Click something on the page — a button, link, tab, "load more", "show transcript", a cookie-banner Accept. Target it by CSS `selector`, or by visible `text` (easier and more robust: it scans links/buttons for that label). Prefer this over hand-writing DOM JS in web_eval; that is where turns get burned on typos. Take a web_screenshot afterwards if you need to confirm what changed.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector. With `text`, narrows which elements are searched.' },
        text: { type: 'string', description: 'Visible text to match (case-insensitive, substring). e.g. "Show more".' },
        nth: { type: 'number', description: 'Which match to click when several fit (0-based, default 0).' },
        confirm: { type: 'boolean', description: 'ONLY set true after the user has explicitly approved this specific action in chat. High-risk labels (buy, delete, publish, send, submit…) are refused without it.' },
        tabId: { type: 'number' },
      },
    },
  },
  {
    name: 'web_fill',
    description:
      'Type into an input, textarea or contenteditable and fire the events a real keystroke would, so React/Vue apps actually register the value (a bare value assignment is ignored by most modern sites). Set submit:true to press Enter / submit the form — use that for search boxes.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector for the field.' },
        value: { type: 'string', description: 'Text to enter.' },
        submit: { type: 'boolean', description: 'Press Enter / submit the form afterwards (default false). Submitting requires user confirmation.' },
        confirm: { type: 'boolean', description: 'ONLY set true after the user has explicitly approved this submission in chat.' },
        tabId: { type: 'number' },
      },
      required: ['selector', 'value'],
    },
  },
  {
    name: 'web_contact_sheet_batch',
    description:
      'Contact-sheet MANY video pages in ONE call — the fast way to review a set of clips (a Civitai collection, a creator\'s posts, search results). Give it a list of urls; it opens each in a background tab, captures a sheet, closes the tab, and returns one saved path per url. Read each path to judge them. Failures are per-url, so one dead link does not sink the batch. Max 25 per call. Get the urls from web_harvest_table or web_scroll_harvest first.',
    inputSchema: {
      type: 'object',
      properties: {
        urls: { type: 'array', items: { type: 'string' }, description: 'Page urls to capture (max 25).' },
        frames: { type: 'number', description: 'Frames per sheet (default 9, max 25).' },
        settleMs: { type: 'number', description: 'Extra wait after load for the video to attach (default 2500).' },
      },
      required: ['urls'],
    },
  },
  {
    name: 'web_type',
    description:
      'Type text character by character with REAL key events (keydown/keypress/input/keyup). Use this instead of web_fill whenever the page reacts to individual keystrokes: typing games, code editors, chat composers, autocomplete/typeahead, keyboard shortcuts, anything that scores or filters as you type. web_fill is faster and right for ordinary forms, but it only sets the value — a keystroke matcher will score it as nothing typed at all.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector for the field. Omit to type into whatever currently has focus.' },
        text: { type: 'string', description: 'Text to type (max 400 chars per call).' },
        delay: { type: 'number', description: 'Milliseconds between keystrokes (default 25, max 200). Raise it if the page drops characters.' },
        clear: { type: 'boolean', description: 'Empty the field before typing (default false).' },
        tabId: { type: 'number' },
      },
      required: ['text'],
    },
  },
  {
    name: 'web_record_actions',
    description:
      'DEMONSTRATE ONCE, REPLAY FOREVER. Records what the USER actually does in a tab — clicks, typed values, navigations — as a replayable JSON trace. Call with action:"start", tell the user to perform the workflow by hand, then action:"stop" to get the trace. Unlike a screen recording (pixels, unrepeatable) this can be re-executed with web_replay_actions or attached to a scheduled task. Password and card fields are recorded as redacted with no value. Each step stores several candidate selectors, so a trace survives a site changing its CSS.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'stop'], description: '"start" then, after the user has done the workflow, "stop".' },
        tabId: { type: 'number', description: 'Tab to record. Default: the active tab.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'web_replay_actions',
    description:
      'Re-execute a trace from web_record_actions. Each step tries its candidate selectors in order of durability (test-id → id → aria-label → name → visible text → css path) and reports WHICH one matched, so you can see when a site has drifted. Use dryRun:true first to check every step still resolves without actually clicking or typing anything.',
    inputSchema: {
      type: 'object',
      properties: {
        trace: { type: 'array', items: { type: 'object' }, description: 'The events array returned by web_record_actions.' },
        dryRun: { type: 'boolean', description: 'Resolve every step but perform nothing (default false). Always worth running first.' },
        stepDelayMs: { type: 'number', description: 'Pause between steps (default 400).' },
        tabId: { type: 'number' },
      },
      required: ['trace'],
    },
  },
  {
    name: 'web_reload_extension',
    description:
      'Reload the Claude Web Rig extension itself. Use ONLY after its background.js has been edited — a service worker keeps running old code until reloaded, which otherwise needs a manual trip to chrome://extensions. The rig goes away for a second or two and the poll loop restarts on its own; just retry your next call.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'web_screenshot',
    description:
      'Capture what the page ACTUALLY LOOKS LIKE right now as a PNG, and return the path to Read. web_eval gives you innerText, which is blind to layout — use this when appearance is the question: is this a paywall or a cookie wall, did the page render or break, what does this design/gallery/dashboard look like, is the element you were told about really on screen. For a VIDEO use web_contact_sheet or web_transcript instead; a screenshot is one frozen frame.',
    inputSchema: {
      type: 'object',
      properties: {
        label: { type: 'string', description: 'Filename stem, e.g. the site or subject.' },
        fullPage: { type: 'boolean', description: 'Scroll and stitch the whole page instead of just the viewport (default false).' },
        tabId: { type: 'number', description: 'Target tab. Default: the active tab.' },
      },
    },
  },
  {
    name: 'web_transcript',
    description:
      'Pulls the TIMED transcript of the current video with per-cue timestamps, AND (by default) a STORYBOARD contact sheet of the same clip, so you both read what was said and SEE what was shown in one call. Works on YouTube (reads the real caption track, including auto-generated) and any page with a <track> element. Returns title, author, duration, language, whether captions are auto-generated, and the storyboard PNG path — Read that path, do not skip it. To zoom into a specific moment found in the transcript, follow up with web_contact_sheet using `at`. Use for analysis and summarisation — do not reproduce transcripts wholesale.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string', description: 'Preferred language code, e.g. "en". Defaults to English then whatever exists.' },
        storyboard: { type: 'boolean', description: 'Also capture a contact sheet of the video (default true). Set false only when you genuinely need text alone.' },
        storyboardFrames: { type: 'number', description: 'Frames in the storyboard grid (default 9, max 25).' },
        tabId: { type: 'number' },
      },
    },
  },
  {
    name: 'web_scroll_harvest',
    description:
      'Auto-scrolls an infinite-scroll feed and collects matching links/elements until it stops growing or the cap is hit. Solves the "Claude only sees the current viewport" problem on gallery and leaderboard pages. Returns deduped results.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector to collect, e.g. \'a[href*="/images/"]\'.' },
        attribute: { type: 'string', description: 'Attribute to read (default "href"). Use "text" for textContent.' },
        maxScrolls: { type: 'number', description: 'Max scroll steps (default 20).' },
        pattern: { type: 'string', description: 'Optional regex the value must match, e.g. "/images/\\\\d+$".' },
        tabId: { type: 'number' },
      },
      required: ['selector'],
    },
  },
  {
    name: 'web_inspect_rows',
    description:
      'Probe an unfamiliar page and report the most-repeated element shapes with sample text. Use this FIRST on a site you have never harvested — it tells you what to pass as rowSelector to web_harvest_table, so you do not have to guess at CSS. Optional `hint` filters candidates to those whose sample text contains a string (e.g. "views").',
    inputSchema: {
      type: 'object',
      properties: {
        hint: { type: 'string', description: 'Filter candidates whose sample text contains this, e.g. "views" or "ago".' },
        tabId: { type: 'number' },
      },
    },
  },
  {
    name: 'web_harvest_table',
    description:
      'MARKET RESEARCH TOOL. Scrolls a feed and returns one structured RECORD per row — title, views, date, duration, link, whatever you map — instead of a flat list of URLs. Runs in the real logged-in browser session, so it works on sites that block headless fetches (Cloudflare, JS challenges, login walls). Pair with web_inspect_rows to discover selectors on a new site. Respect each site\'s terms of service and keep volume reasonable.',
    inputSchema: {
      type: 'object',
      properties: {
        rowSelector: { type: 'string', description: 'CSS selector matching ONE repeated row/card, e.g. "ytd-video-renderer" or "article.post".' },
        fields: {
          type: 'object',
          description: 'Map of output field -> extractor. Value may be a CSS string (reads textContent), or {sel, attr} for an attribute, or {attr} to read the row itself. Example: {"title":"h3","views":".metadata span:first-child","link":{"sel":"a","attr":"href"}}',
        },
        maxScrolls: { type: 'number', description: 'Scroll steps (default 15). Stops early when nothing new appears.' },
        limit: { type: 'number', description: 'Max records (default 500).' },
        tabId: { type: 'number' },
      },
      required: ['rowSelector', 'fields'],
    },
  },
  {
    name: 'web_download',
    description:
      'Triggers a real browser download using the logged-in session, so auth-gated files work. For MODEL WEIGHTS prefer ComfyUI download_model (it lands them in the right models/ folder with progress); use this for workflow JSON, images, or anything gated behind a login.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string', description: 'Suggested filename (may include a subfolder).' },
      },
      required: ['url'],
    },
  },
  {
    name: 'web_grab_media',
    description:
      'Lists every <video>/<img> on the page with its real source URL, dimensions and duration. Use this to find what is actually on a page before capturing frames, or to get a direct media URL to hand to web_download / ComfyUI.',
    inputSchema: {
      type: 'object',
      properties: { tabId: { type: 'number' } },
    },
  },
  {
    name: 'web_eval',
    description:
      'Runs JavaScript in the page and returns the result (JSON-serialised). Runs in the page session, so same-origin fetch() to a logged-in API works — this is how you reach auth-gated endpoints. Async supported: return a Promise. NOTE: sites enforcing Trusted Types (YouTube, most Google properties, many banks) forbid string-to-JS evaluation; this tool automatically retries in the ISOLATED world, which can still query the DOM but cannot see page JS globals, and tells you when it did. If it is blocked in both, do NOT reach for another browser — use web_harvest_table / web_inspect_rows for structured extraction, or web_screenshot + Read.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JS body. Use `return ...`.' },
        tabId: { type: 'number' },
      },
      required: ['code'],
    },
  },
  {
    name: 'web_inbox',
    description:
      'Collects everything the user queued from the browser side panel — notes they typed, plus pages they flagged for a contact sheet / transcript / media list / feed harvest. CHECK THIS whenever the user says they saw something while browsing, or at the start of a research turn. Items are returned oldest-first and cleared once read, so act on them in the same turn. Each item carries its URL, title and tabId so you can act on it directly.',
    inputSchema: {
      type: 'object',
      properties: {
        peek: { type: 'boolean', description: 'Read without clearing (default false).' },
      },
    },
  },
  {
    name: 'web_tabs',
    description: 'Lists open tabs (id, title, url) so you can target one explicitly.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'web_open',
    description: 'Opens a URL, optionally in a new tab, and waits for load. Returns the tab id.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        newTab: { type: 'boolean', description: 'Default false — reuse a tab instead of spawning one.' },
        tabId: { type: 'number', description: 'Navigate THIS existing tab. Use it to drive a specific tab instead of hijacking the active one or littering orphans.' },
      },
      required: ['url'],
    },
  },
];

// -------------------------------------------------------------- tool handlers

// ------------------------------------------------- action-level confirmation
// The site gate answers "which domains", not "which actions". This is the second
// half of the model Anthropic's own Chrome extension uses: high-risk actions get
// an explicit confirmation.
//
// There is no side channel to interrupt a running `claude -p`, so confirmation is
// IN-BAND: a risky call is refused with an instruction to ask the user in chat.
// The user answers in the panel, and the agent retries with `confirm: true`. That
// turns the model's own conversation into the consent UI — no new transport, and
// the human sees the exact action before it happens.
//
// WEBRIG_CONFIRM=off disables it; default is on.
const CONFIRM_ON = (process.env.WEBRIG_CONFIRM || 'on').toLowerCase() !== 'off';

// Deliberately matched against the VISIBLE LABEL, which is what the user would
// read. Ordered roughly by how irreversible the action is.
const RISKY_LABEL = new RegExp([
  'buy', 'purchase', 'checkout', 'place order', 'pay', 'subscribe', 'upgrade', 'donate',
  'delete', 'remove', 'destroy', 'deactivate', 'close account', 'unsubscribe',
  'publish', 'post', 'submit', 'send', 'tweet', 'comment', 'reply', 'share',
  'confirm', 'accept', 'agree', 'authorize', 'authorise', 'grant', 'allow',
  'sign out', 'log out', 'transfer', 'withdraw',
].join('|'), 'i');

function confirmGate(name, args) {
  if (!CONFIRM_ON || args.confirm === true) return;

  let why = null;
  if (name === 'web_click') {
    const label = String(args.text || args.selector || '');
    if (RISKY_LABEL.test(label)) why = `clicking "${label}"`;
  } else if ((name === 'web_fill' || name === 'web_type') && args.submit === true) {
    why = `submitting a form via ${args.selector || 'the focused field'}`;
  } else if (name === 'web_download') {
    why = null;                       // downloads are recoverable; not gated
  }
  if (!why) return;

  throw new Error(
    `CONFIRMATION REQUIRED before ${why}. This action may publish, purchase, send or ` +
    `delete something in the user's real logged-in session, and it may not be reversible. ` +
    `STOP and ask the user in plain language exactly what you are about to do and on which ` +
    `site. If they agree, repeat the SAME call with confirm:true. Never set confirm:true ` +
    `on your own initiative, and never route around this with web_eval.`
  );
}

// Tools that execute script in, or capture pixels from, a live logged-in page.
// These are the ones a hostile page could try to redirect; read-only listing
// tools (web_tabs, web_inbox) are not gated.
const SCRIPTING_TOOLS = new Set([
  'web_eval', 'web_click', 'web_fill', 'web_type', 'web_screenshot', 'web_contact_sheet',
  'web_record_actions', 'web_replay_actions',
  'web_transcript', 'web_scroll_harvest', 'web_harvest_table', 'web_inspect_rows',
  'web_grab_media',
]);

/** Resolve which tab a call will actually hit, and apply the site policy to it. */
async function guardTab(name, args) {
  if (!SCRIPTING_TOOLS.has(name)) return;
  if (!SITE_RULES.length && !args.tabId) {
    // Open policy still has to block browser-internal pages, so we look anyway.
  }
  let tabs;
  try { tabs = await dispatch('tabs', {}); }
  catch { return; }                       // extension down — the real call will report it
  const list = Array.isArray(tabs) ? tabs : tabs?.tabs || [];
  const target = args.tabId
    ? list.find((t) => t.id === args.tabId)
    : list.find((t) => t.active) || list[0];
  if (!target) return;
  const verdict = siteAllowed(target.url);
  if (!verdict.ok) {
    throw new Error(`REFUSED by site policy: ${verdict.why}`);
  }
}

async function callTool(name, args = {}) {
  confirmGate(name, args);
  await guardTab(name, args);
  if (name === 'web_open') {
    const v = siteAllowed(args.url);
    if (!v.ok) throw new Error(`REFUSED by site policy: ${v.why}`);
  }
  // Unity ops all take the same shape: hand the op to the editor, hand its
  // reply straight back. The editor formats its own text because it is the only
  // side that knows what it found.
  if (name.startsWith('unity_')) {
    const op = name.slice('unity_'.length);
    const r = await dispatch(op, args, 'unity');
    if (name === 'unity_screenshot' && r && r.dataUrl) {
      const file = saveDataUrl(r.dataUrl, `unity_${args.view || 'scene'}`);
      return `Unity ${args.view || 'scene'} view saved: ${file}\nRead that path to view it. ${r.note || ''}`;
    }
    return typeof r === 'string' ? r : JSON.stringify(r, null, 2);
  }

  switch (name) {
    case 'web_contact_sheet': {
      const frames = Math.min(Math.max(Number(args.frames) || 9, 1), 25);
      const r = await dispatch('contactSheet', { ...args, frames });
      const file = saveDataUrl(r.dataUrl, `sheet_${slug(args.label || r.title)}`);
      return (
        `Contact sheet saved: ${file}\n` +
        `${r.cols}x${r.rows} grid · ${frames} frames · source ${r.videoWidth}x${r.videoHeight} · ` +
        `duration ${r.duration?.toFixed?.(2)}s · capture mode: ${r.mode}\n` +
        `Read that path to view it. Frame times (s): ${(r.times || []).map(t => t.toFixed(2)).join(', ')}`
      );
    }
    case 'web_click': {
      if (!args.selector && !args.text) throw new Error('web_click needs `selector` or `text`');
      const r = await dispatch('click', args);
      return `Clicked <${r.tag}> "${r.clicked}"\nPage was at ${r.urlBefore}\nTake a web_screenshot if you need to see what changed.`;
    }
    case 'web_fill': {
      const r = await dispatch('fill', args);
      return `Filled ${r.filled} with ${r.length} chars${r.submitted ? ' and submitted' : ''}.`;
    }
    case 'web_contact_sheet_batch': {
      const urls = (args.urls || []).filter(Boolean);
      if (!urls.length) throw new Error('web_contact_sheet_batch needs a non-empty `urls` array');
      for (const u of urls) {
        const v = siteAllowed(u);
        if (!v.ok) throw new Error(`REFUSED by site policy: ${v.why}`);
      }
      const frames = Math.min(Math.max(Number(args.frames) || 9, 1), 25);
      const r = await dispatch('contactSheetBatch', { ...args, urls, frames });
      const lines = (r.results || []).map((x, i) => {
        if (!x.ok) return `${i + 1}. FAILED ${x.url}\n   ${x.error}`;
        const file = saveDataUrl(x.dataUrl, `batch_${slug(x.title || `clip${i + 1}`)}`);
        return `${i + 1}. ${x.title || x.url}\n   ${file}\n   ${x.cols}x${x.rows} · ${x.duration?.toFixed?.(1)}s · ${x.mode}`;
      });
      const okCount = (r.results || []).filter((x) => x.ok).length;
      return `Captured ${okCount}/${urls.length} contact sheets.\n\n${lines.join('\n')}\n\nRead each path to judge the clips.`;
    }
    case 'web_type': {
      const r = await dispatch('type', args);
      return `Typed ${r.typed} chars into ${r.into}. Field now reads: "${r.value}"`;
    }
    case 'web_record_actions': {
      if (args.action === 'start') {
        const r = await dispatch('recordActionsStart', args);
        return `Recording actions on tab ${r.tabId} (${r.url}).\n` +
               `Tell the user to perform the workflow by hand now, then call this again with action:"stop".`;
      }
      const r = await dispatch('recordActionsStop', {});
      if (!r.events.length) return r.note || 'Nothing was recorded.';
      const lines = r.events.map((e, i) => {
        const how = (e.candidates || [])[0];
        const val = e.redacted ? '«redacted»' : (e.value != null ? JSON.stringify(e.value) : '');
        return `${i + 1}. ${e.type.padEnd(8)} ${e.label || ''}${val ? ` = ${val}` : ''}` +
               (e.submit ? ' [+Enter]' : '') +
               (e.type === 'navigate' ? `\n            ${e.url}` : how ? `\n            best selector: ${how.how}=${how.value}` : '');
      });
      const typed = r.events.filter((e) => e.type === 'type').length;
      const diag = r.seen
        ? `\n\nrecorder saw: ${r.seen.input} input, ${r.seen.keyup} keyup, ${r.seen.change} change, ${r.seen.flush} flush` +
          (typed === 0 && (r.seen.input || r.seen.keyup)
            ? ' — events ARRIVED but produced no step, so the flush path is at fault, not the listeners.'
            : typed === 0 ? ' — no typing events reached the recorder at all.' : '')
        : '';
      return `Recorded ${r.events.length} step(s) over ${r.durationSec.toFixed(1)}s:\n\n${lines.join('\n')}${diag}\n\n` +
             `TRACE (pass this verbatim to web_replay_actions):\n${JSON.stringify(r.events)}`;
    }
    case 'web_replay_actions': {
      const r = await dispatch('replayActions', args);
      const lines = (r.log || []).map((l) =>
        `${l.ok ? '✓' : '✗'} ${String(l.i + 1).padStart(2)}. ${l.type.padEnd(8)} ${l.detail || ''}` +
        (l.ok && l.matchedBy ? `  (matched by ${l.matchedBy})` : '') +
        (l.error ? `  ERROR: ${l.error}` : ''));
      return `${args.dryRun ? 'DRY RUN — nothing was performed.\n' : ''}` +
             `${r.ok}/${r.steps} steps resolved.\n\n${lines.join('\n')}` +
             (r.ok < r.steps ? `\n\nFailed steps mean the site has changed. Re-record, or fix that step's selector.` : '');
    }
    case 'web_reload_extension': {
      const r = await dispatch('reloadExtension', {});
      return `Extension v${r.version} is reloading. Wait ~2s, then retry your next call — the poll loop restarts itself.`;
    }
    case 'web_screenshot': {
      const r = await dispatch('screenshot', args);
      const file = saveDataUrl(r.dataUrl, `shot_${slug(args.label || r.title)}`);
      return (
        `Screenshot saved: ${file}\n` +
        `${r.title || '(untitled)'}\n${r.url}\n` +
        `${r.width}x${r.height}${r.fullPage ? ` · full page (${r.segments} segments stitched)` : ' · viewport only'}\n` +
        `Read that path to view it.`
      );
    }
    case 'web_transcript': {
      // The two channels are captured INDEPENDENTLY on purpose. A video with no
      // caption track is the case where the picture is the only signal you have,
      // so a transcript failure must never take the storyboard down with it —
      // and vice versa. Found by running it: an uncaptioned video returned
      // nothing at all when the storyboard was chained after the transcript.
      let r = null, tErr = null;
      try { r = await dispatch('transcript', args); }
      catch (e) { tErr = e; }

      let body;
      if (r) {
        const head =
          `${r.title || '(untitled)'}${r.author ? ' — ' + r.author : ''}\n` +
          `source ${r.source} · ${r.cueCount} cues` +
          (r.durationSec ? ` · ${Math.floor(r.durationSec / 60)}m${String(r.durationSec % 60).padStart(2, '0')}s` : '') +
          (r.language ? ` · ${r.language}${r.autoGenerated ? ' (auto)' : ''}` : '') + '\n\n';
        // Merge cues into ~15s blocks so long videos stay readable.
        const blocks = [];
        let cur = null;
        for (const c of r.cues || []) {
          if (!cur || c.t - cur.t >= 15) { cur = { t: c.t, text: c.text }; blocks.push(cur); }
          else cur.text += ' ' + c.text;
        }
        const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
        body = head + blocks.map((b) => `[${fmt(b.t)}] ${b.text}`).join('\n');
      } else {
        body = `NO TRANSCRIPT: ${tErr.message}\n` +
               `There are no captions to read, so judge this clip from the storyboard below ` +
               `and say plainly that you are going on visuals alone.`;
      }

      if (args.storyboard === false) {
        if (!r) throw tErr;                     // nothing left to return
        return body;
      }

      // STORYBOARD. Captions tell you what was said; they never tell you what was
      // SHOWN — and on a demo, a build, or a render comparison the screen IS the
      // content. One call, both channels.
      try {
        const frames = Math.min(Math.max(Number(args.storyboardFrames) || 9, 1), 25);
        const s = await dispatch('contactSheet', { frames, tabId: args.tabId });
        const file = saveDataUrl(s.dataUrl, `storyboard_${slug((r && r.title) || s.title)}`);
        return (
          body +
          `\n\n---\nSTORYBOARD: ${file}\n` +
          `${s.cols}x${s.rows} grid · ${frames} frames spread across the clip · capture mode: ${s.mode}\n` +
          `Frame times (s): ${(s.times || []).map((t) => t.toFixed(1)).join(', ')}\n` +
          `READ that path now — the transcript alone does not show you what is on screen.`
        );
      } catch (e) {
        if (!r) throw new Error(`no transcript (${tErr.message}) and no storyboard (${e.message})`);
        return body + `\n\n---\n(storyboard unavailable: ${e.message})`;
      }
    }
    case 'web_scroll_harvest': {
      const r = await dispatch('scrollHarvest', args);
      return `Harvested ${r.items.length} unique after ${r.scrolls} scrolls.\n` + JSON.stringify(r.items, null, 2);
    }
    case 'web_inspect_rows': {
      const r = await dispatch('inspectRows', args);
      const lines = (r.candidates || []).map(
        (c) => `  ${String(c.n).padStart(4)}x  ${c.sel}\n        "${(c.sample || '').slice(0, 120)}"`
      );
      return `${r.title}\n${r.url}\n\nRepeated shapes (use one as rowSelector):\n` + lines.join('\n');
    }
    case 'web_harvest_table': {
      const r = await dispatch('harvestTable', args);
      const recs = r.records || [];
      if (!recs.length) return `No rows matched "${args.rowSelector}" after ${r.scrolls} scrolls. Try web_inspect_rows to find the right selector.`;
      const cols = Object.keys(recs[0]);
      const head = `${r.title}\n${r.url}\n${recs.length} records · ${r.scrolls} scrolls · fields: ${cols.join(', ')}\n`;
      // TSV keeps it compact and pastes straight into a sheet
      const tsv = [cols.join('\t'), ...recs.map((x) => cols.map((c) => String(x[c] ?? '').replace(/\t/g, ' ')).join('\t'))];
      return head + '\n' + tsv.join('\n');
    }
    case 'web_download': {
      const r = await dispatch('download', args);
      return `Download started (id ${r.downloadId}) -> ${r.filename || args.url}`;
    }
    case 'web_grab_media': {
      const r = await dispatch('grabMedia', args);
      return JSON.stringify(r, null, 2);
    }
    case 'web_eval': {
      const r = await dispatch('eval', args);
      const body = typeof r.value === 'string' ? r.value : JSON.stringify(r.value, null, 2);
      // Say when we fell back: ISOLATED shares the DOM but NOT the page's JS
      // globals, so a result that silently lost access to e.g. ytInitialData
      // would otherwise look like an empty page rather than a reduced world.
      return r.world === 'ISOLATED'
        ? `[ran in ISOLATED world - this page enforces Trusted Types, so page JS globals were NOT reachable; DOM queries were]
${body}`
        : body;
    }
    case 'web_inbox': {
      // The inbox lives in the PARENT bridge (the side panel posts to it there).
      // Every other tool reaches the extension via dispatch(), which already
      // proxies through the parent — this one read a local array, so as the
      // agent's MCP child it always saw its own empty copy and reported
      // "Inbox empty" no matter what had been queued.
      const items = IS_CHILD
        ? await fetchParentInbox(!args.peek)
        : (() => { const s = inbox.slice(); if (!args.peek) inbox.length = 0; return s; })();
      if (!items.length) return 'Inbox empty — nothing queued from the side panel.';
      const lines = items.map((it, i) => {
        // A recording has no url/title — it has files, and the sheet is the part
        // the agent must actually open. Say so explicitly rather than listing a
        // path and hoping it gets read.
        // A trace queued by the side panel's action-record button. Hand the agent
        // the JSON inline — it is the whole point of the item.
        if (it.kind === 'action-trace') {
          return [
            `${i + 1}. [action-trace] ${it.steps} step(s) recorded over ${Number(it.durationSec || 0).toFixed(1)}s`,
            `   Replay it with web_replay_actions (use dryRun:true first), or turn it into a scheduled task.`,
            `   TRACE: ${JSON.stringify(it.trace)}`,
          ].join('\n');
        }
        if (it.kind === 'recording') {
          return [
            `${i + 1}. [recording] ${it.note || 'screen capture'}`,
            `   video: ${it.file}`,
            it.sheet ? `   CONTACT SHEET: ${it.sheet}` : '   (no contact sheet — decode failed)',
            it.durationSec ? `   duration: ${Number(it.durationSec).toFixed(1)}s` : '',
            it.sheet ? '   READ the contact sheet path now — it is a grid of timestamped frames and is how you see what was recorded.' : '',
          ].filter(Boolean).join('\n');
        }
        const head = `${i + 1}. [${it.kind}] ${it.title || '(untitled)'}\n   ${it.url}`;
        const extra = [];
        if (it.text) extra.push(`   NOTE: ${it.text}`);
        if (it.frames) extra.push(`   requested ${it.frames} frames`);
        if (it.selector) extra.push(`   selector: ${it.selector}`);
        if (it.tabId != null) extra.push(`   tabId: ${it.tabId}`);
        return [head, ...extra].join('\n');
      });
      return `${items.length} queued item(s)${args.peek ? ' (peek — not cleared)' : ' (cleared)'}:\n\n` + lines.join('\n\n');
    }
    case 'web_tabs': {
      const r = await dispatch('tabs', {});
      return JSON.stringify(r.tabs, null, 2);
    }
    case 'web_open': {
      const r = await dispatch('open', args);
      return `Opened tab ${r.tabId}: ${r.url}`;
    }
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

// ------------------------------------------------------- MCP stdio (JSON-RPC)

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (line) handle(line);
  }
});

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }

async function handle(line) {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'claude-web-rig', version: '1.0.0' },
        },
      });
      return;
    }
    if (method === 'notifications/initialized') return;
    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }
    if (method === 'tools/call') {
      const text = await callTool(params?.name, params?.arguments || {});
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      return;
    }
    if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
  } catch (e) {
    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `ERROR: ${e.message}` }], isError: true } });
    }
  }
}


// ------------------------------------------------------- scheduled task runner
// Fires due tasks against the same agent spawn path as /chat, and appends the
// result to a log in the research folder so you can review runs later.
function runTask(t) {
  const args = buildAgentArgs({ host: t.host, model: t.model, effort: t.effort });
  // Same fix as /chat: honour the host's own working directory. A scheduled
  // blender or unity task previously ran in the browser research folder.
  const hostCwd = (HOSTS[t.host] || HOSTS.browser).cwd;
  try { fs.mkdirSync(hostCwd, { recursive: true }); } catch {}
  const child = spawn('claude', spawnArgs(args, process.platform === 'win32'), {
    cwd: hostCwd,
    shell: process.platform === 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, WEBRIG_AGENT_CHILD: undefined },
  });
  child.stdin.write(t.prompt);
  child.stdin.end();

  let out = '';
  child.stdout.on('data', (d) => { out += d.toString(); });
  child.on('close', () => {
    let text = '';
    for (const line of out.split('\n')) {
      try {
        const ev = JSON.parse(line);
        if (ev.type === 'result' && ev.result) text = ev.result;
      } catch {}
    }
    const stamp = new Date().toISOString();
    try {
      fs.appendFileSync(path.join(RESEARCH_DIR, 'scheduled-runs.md'),
        `\n\n## ${t.label} — ${stamp}\n\n${text || '(no result)'}\n`);
    } catch {}
    t.lastRun = Date.now();
    t.runs = (t.runs || 0) + 1;
    saveTasks();
  });
  child.on('error', () => { t.lastRun = Date.now(); saveTasks(); });
}

if (!IS_CHILD) {
  setInterval(() => {
    const now = Date.now();
    for (const t of TASKS) {
      if (now - (t.lastRun || 0) >= t.everyMin * 60000) {
        t.lastRun = now;          // claim it before spawning, so a slow run can't double-fire
        saveTasks();
        runTask(t);
      }
    }
  }, 60000);
}

process.on('SIGINT', () => { server.close(); process.exit(0); });
