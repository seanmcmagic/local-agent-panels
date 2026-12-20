// Port is configurable (chrome.storage.local.bridgePort) so two rigs can coexist.
let BRIDGE = 'http://127.0.0.1:8791';
// Resolved BEFORE any request goes out. Without this gate the first polls fire at the
// default port while storage is still loading - and if another rig is listening there,
// this extension silently steals ITS commands (the queue is spliced by whoever polls first).
const BRIDGE_READY = chrome.storage.local.get(['bridgePort'])
  .then((r) => { if (r.bridgePort) BRIDGE = 'http://127.0.0.1:' + r.bridgePort; })
  .catch(function(){});

// Token auth against the bridge. /handshake is origin-gated to chrome-extension://
// callers, so we can fetch it silently — no paste step. See background.js for the
// full reasoning. /health stays unauthenticated (liveness only).
let TOKEN = null;
async function getToken(force = false) {
  await BRIDGE_READY;
  if (TOKEN && !force) return TOKEN;
  const r = await fetch(`${BRIDGE}/handshake`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`handshake failed (${r.status})`);
  TOKEN = (await r.json()).token;
  return TOKEN;
}
async function bridgeFetch(pathname, init = {}, retry = true) {
  await BRIDGE_READY;
  const token = await getToken();
  const r = await fetch(`${BRIDGE}${pathname}`, {
    ...init,
    headers: { ...(init.headers || {}), 'x-webrig-token': token },
  });
  if (r.status === 401 && retry) {
    await getToken(true);
    return bridgeFetch(pathname, init, false);
  }
  return r;
}

const $ = (id) => document.getElementById(id);

/** Status line doubles as the activity log — one line, no clutter. */
const log = (msg, cls = '') => {
  const el = document.getElementById('status');
  if (el) el.textContent = msg;
  if (cls === 'err') document.getElementById('dot')?.classList.remove('ok');
};

async function health() {
  await BRIDGE_READY;
  try {
    await (await fetch(`${BRIDGE}/health`)).json();
    document.getElementById('dot').classList.add('ok');
    document.getElementById('status').textContent = 'bridge connected — Claude can drive this tab';
    return true;
  } catch {
    document.getElementById('dot').classList.remove('ok');
    document.getElementById('status').textContent = 'bridge offline — ask Claude to run a web_ tool to start it';
    return false;
  }
}
health();
setInterval(health, 5000);

async function activeTab() {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t;
}

/**
 * Queue work into the bridge inbox. The bridge holds it until Claude collects
 * it with web_inbox — we deliberately don't try to interrupt Claude mid-turn.
 */
async function enqueue(kind, extra = {}) {
  const tab = await activeTab();
  const body = { kind, url: tab?.url, title: tab?.title, tabId: tab?.id, ...extra };
  try {
    const r = await bridgeFetch('/note', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(await r.text());
    log(`queued ${kind} · ${tab?.title?.slice(0, 46) || tab?.url}`, 'ok2');
  } catch (e) {
    log(`failed: ${e.message}`, 'err');
  }
}

// ------------------------------------------------------- page-aware chips
//
// Derived from the page TYPE rather than asking a model what to suggest —
// instant, deterministic, and no round trip before the panel is usable.

const CHIP_RULES = [
  { test: (u) => /youtube\.com\/watch/.test(u), chips: [
      ['Is this worth watching?', 'Pull the transcript of this video and tell me in a few lines whether it is worth my time, and what the actual findings are.'],
      ['Show me the key moments', 'Transcript this video, pick the 3-4 moments that actually matter, then contact-sheet those exact timestamps so I can see them.'],
      ['Extract the settings', 'Find every concrete setting, model name, node or number mentioned in this video, with timestamps. Contact-sheet any moment where they are shown on screen rather than said.'],
  ]},
  { test: (u) => /github\.com\/[^/]+\/[^/]+/.test(u), chips: [
      ['What is this and can I run it?', 'Read this repo. Tell me what it does, what it needs to run, and whether it is realistic on a normal desktop. Be blunt about the requirements.'],
      ['How would I install it?', 'Summarise the install steps for this repo, flag the prerequisites, and call out anything likely to conflict with a typical setup.'],
      ['What are the alternatives?', 'What else does this job, and where does this one actually win or lose? Be specific.'],
  ]},
  { test: (u) => /civitai/.test(u), chips: [
      ['Decode this page', 'Pull the generation metadata visible here — model, LoRAs, settings, prompt — and tell me what is reusable.'],
      ['Harvest this listing', 'Inspect the rows on this page, then harvest a structured table of title, views, and date, and rank it.'],
      ['Is this actually AI?', 'Contact-sheet the clips on this page and tell me honestly which are genuinely AI-generated vs mislabelled.'],
  ]},
  { test: (u) => /\/(videos?|watch|embed)\b/.test(u), chips: [
      ['Contact-sheet this clip', 'Take a 9-frame contact sheet of the video on this page and tell me if the motion actually holds up.'],
      ['List the media here', 'List every video and image on this page with real source URLs and durations.'],
  ]},
];

const DEFAULT_CHIPS = [
  ['Summarise this page', 'Read this page and give me the short version — what it is, and whether it is useful to me.'],
  ['Harvest this feed', 'Inspect the repeated rows on this page, then harvest them into a structured table and rank by whatever metric is available.'],
  ['What can you do here?', 'Look at this page and tell me what you could usefully do with it using your browser tools.'],
];

async function renderChips() {
  const tab = await activeTab();
  const url = tab?.url || '';
  const rule = CHIP_RULES.find((r) => r.test(url));
  const chips = rule ? rule.chips : DEFAULT_CHIPS;

  const box = $('chips');
  box.innerHTML = '';
  chips.forEach(([label, prompt]) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = label;
    b.addEventListener('click', () => { $('cmsg').value = prompt; sendChat(); });
    box.appendChild(b);
  });

  const share = $('sharing');
  if (tab?.title) {
    share.style.display = 'flex';
    $('sharing_text').textContent = `Sharing “${tab.title}”`;
  } else share.style.display = 'none';
}

let SHARE_PAGE = true;
$('sharing_off')?.addEventListener('click', () => {
  SHARE_PAGE = !SHARE_PAGE;
  $('sharing').style.opacity = SHARE_PAGE ? '1' : '.45';
  $('sharing_text').textContent = SHARE_PAGE ? $('sharing_text').textContent.replace('Not sharing', 'Sharing')
                                             : $('sharing_text').textContent.replace('Sharing', 'Not sharing');
});

chrome.tabs.onActivated.addListener(renderChips);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'complete') renderChips(); });
renderChips();   // initial paint — chips must be there before the first tab switch

// ------------------------------------------------------------------ session
//
// This build has ONE mode: it spawns its own scoped agent through the local
// bridge's /chat. The upstream rig also had an "Attached" mode that mirrored a
// ComfyUI panel session over ws://127.0.0.1:9182 — that, and only that, was the
// ComfyUI coupling, so this fork simply drops it. No pairing token, no tab-mirror
// protocol, no second bridge.

let CFG_OPEN = false;

chrome.storage.local.get(['model'], (r) => {
  if (r.model !== undefined) $('cmodel').value = r.model;
  if (r.effort) $('ceffort').value = r.effort;
  if (r.customModel) $('ccustom').value = r.customModel;
});
$('cmodel').addEventListener('change', (e) => {
  chrome.storage.local.set({ model: e.target.value });
  cfgSync();
});
$('ccustom').addEventListener('change', (e) => chrome.storage.local.set({ customModel: e.target.value.trim() }));
$('ceffort').addEventListener('change', (e) => chrome.storage.local.set({ effort: e.target.value }));

let sessionId = null;
let streaming = false;

const chatBox = () => document.getElementById('chat');

function bubble(cls, text) {
  const d = document.createElement('div');
  d.className = `msg ${cls}`;
  d.textContent = text;
  chatBox().appendChild(d);
  chatBox().scrollTop = chatBox().scrollHeight;
  return d;
}

/** Render one stream-json event from the Claude CLI. */
function handleEvent(ev, state) {
  if (ev.type === 'system' && ev.subtype === 'init') {
    sessionId = ev.session_id || sessionId;
    return;
  }
  if (ev.type === 'assistant' && ev.message?.content) {
    for (const c of ev.message.content) {
      if (c.type === 'text' && c.text.trim()) {
        state.last = bubble('ai', c.text);
      } else if (c.type === 'tool_use') {
        const name = (c.name || '').replace(/^mcp__web-rig__/, '');
        bubble('tool', `⚙ ${name}`);
      }
    }
    return;
  }
  if (ev.type === 'result') {
    const u = ev.usage || {};
    const used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0);
    if (used) setPct(used);
    if (ev.result && !state.last) bubble('ai', ev.result);
    return;
  }
  if (ev.type === 'fatal' || ev.type === 'stderr') {
    if (/error|not recognized|ENOENT/i.test(ev.text || '')) bubble('tool', `⚠ ${ev.text.trim().slice(0, 200)}`);
  }
}

// ------------------------------------------------------- interrupt + queue
//
// Two things the panel was missing: a way to STOP a reply mid-flight, and a way
// to line up the next message instead of losing your train of thought waiting.

let ownAbort = null;          // AbortController for own-session streaming
const QUEUE = [];             // messages waiting their turn

function renderQueue() {
  const box = $('queue');
  box.innerHTML = '';
  if (!QUEUE.length) return;
  const head = document.createElement('div');
  head.className = 'qhead';
  head.innerHTML = `<span>${QUEUE.length} queued</span>`;
  const sendNext = document.createElement('button');
  sendNext.textContent = 'send next →';
  sendNext.addEventListener('click', flushOne);
  head.appendChild(sendNext);
  box.appendChild(head);

  QUEUE.forEach((text, i) => {
    const row = document.createElement('div');
    row.className = 'qitem';
    const s = document.createElement('span'); s.textContent = text;
    const up = document.createElement('button'); up.textContent = '↑'; up.title = 'send this one now';
    up.addEventListener('click', () => { QUEUE.splice(i, 1); renderQueue(); dispatch(text); });
    const x = document.createElement('button'); x.textContent = '✕'; x.title = 'remove';
    x.addEventListener('click', () => { QUEUE.splice(i, 1); renderQueue(); });
    row.append(s, up, x);
    box.appendChild(row);
  });
}

function flushOne() {
  const next = QUEUE.shift();
  renderQueue();
  if (next) dispatch(next);
}

/** Stop whatever is running — abort the streaming /chat fetch. */
function interrupt() {
  if (ownAbort) { ownAbort.abort(); ownAbort = null; bubble('tool', '◼ stopped'); }
  streaming = false;
}
$('cstop').addEventListener('click', interrupt);

/** Entry point from the UI. Queues if something is already running. */
function sendChat(forceQueue) {
  const box = $('cmsg');
  const text = box.value.trim();
  if (!text) return;
  box.value = '';
  if (forceQueue || streaming) { QUEUE.push(text); renderQueue(); return; }
  dispatch(text);
}

/** Actually send one message. */
async function dispatch(text) {
  bubble('me', text);
  streaming = true;

  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.textContent = 'thinking…';
  chatBox().appendChild(busy);

  // Ambient context: which tab the user is looking at. Without this "this video",
  // "this page" and "here" are unresolvable — the agent receives a bare string and
  // has no way to know what you meant. /note has always sent this; /chat did not.
  const tab = await activeTab();

  const state = { last: null };
  try {
    ownAbort = new AbortController();
    const r = await bridgeFetch('/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: text, sessionId, model: $('cmodel').value === '__custom' ? $('ccustom').value.trim() : $('cmodel').value,
                             effort: $('ceffort').value,
                             tab: tab ? { id: tab.id, url: tab.url, title: tab.title } : null }),
      signal: ownAbort.signal,
    });
    if (!r.ok || !r.body) throw new Error(`bridge returned ${r.status}`);

    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try { handleEvent(JSON.parse(line), state); } catch { /* partial */ }
      }
    }
  } catch (e) {
    bubble('tool', `⚠ ${e.message}`);
  } finally {
    busy.remove();
    streaming = false;
    ownAbort = null;
    chatBox().scrollTop = chatBox().scrollHeight;
    if (QUEUE.length) flushOne();   // next in line goes automatically
  }
}

document.getElementById('csend').addEventListener('click', sendChat);
document.getElementById('cnew').addEventListener('click', () => {
  sessionId = null;
  chatBox().innerHTML = '';
  log('new chat session', 'ok2');
});
$('cmsg').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  sendChat(e.shiftKey);   // Shift+Enter = queue it instead of sending now
});


// ------------------------------------------------------- compact config bar
//
// Model + effort only apply to own-session, and even there you set them once and
// forget. So they collapse behind a one-line summary ("Sonnet · medium ⌄") and
// the bottom row stays narrow enough to fit an undocked panel.
//
// ONE source of truth: CFG_OPEN — the toggle button is the only thing that
// writes visibility.

function cfgLabel() {
  const m = $('cmodel');
  const name = m.value === '' ? 'Auto'
             : m.value === '__custom' ? ($('ccustom').value.trim() || 'custom')
             : m.options[m.selectedIndex].text.split('·')[0].trim();
  $('cfgtoggle').innerHTML = `${name} &middot; ${$('ceffort').value} &#8964;`;
}

/** Paint config visibility from CFG_OPEN. */
function cfgSync() {
  $('cfgrow').classList.toggle('hide', !CFG_OPEN);
  $('ccustom').classList.toggle('hide', !CFG_OPEN || $('cmodel').value !== '__custom');
  cfgLabel();
}

['cmodel', 'ceffort', 'ccustom'].forEach(id => $(id).addEventListener('change', cfgSync));
$('cfgtoggle').addEventListener('click', () => { CFG_OPEN = !CFG_OPEN; cfgSync(); });
cfgSync();

// ------------------------------------------------------------ context ring
// Own-session only: stream-json result events carry real usage numbers.
const CTX_WINDOW = 200000;
function setPct(used) {
  const pct = Math.min(100, Math.round((used / CTX_WINDOW) * 100));
  $('pct').textContent = pct + '%';
  const C = 2 * Math.PI * 8;
  $('ringarc').setAttribute('stroke-dashoffset', String(C * (1 - pct / 100)));
  $('ringarc').setAttribute('stroke', pct > 80 ? 'var(--err)' : 'var(--acc)');
}

// --------------------------------------------------------- scheduled tasks
// Turn the composer's prompt into a recurring job. Runs on the bridge, so it
// keeps firing whether or not this panel is open.

async function loadTasks() {
  try {
    const r = await bridgeFetch('/tasks');
    renderTasks(await r.json());
  } catch { /* bridge down — leave the list alone */ }
}

function renderTasks(list) {
  const box = $('tasks');
  box.innerHTML = '';
  (list || []).forEach(t => {
    const row = document.createElement('div');
    row.className = 'task';
    const s = document.createElement('span');
    s.textContent = '⏰ ' + t.label;
    const meta = document.createElement('small');
    const every = t.everyMin >= 1440 ? `${Math.round(t.everyMin / 1440)}d`
                : t.everyMin >= 60   ? `${Math.round(t.everyMin / 60)}h`
                : `${t.everyMin}m`;
    meta.textContent = `every ${every} · ${t.runs || 0} run${t.runs === 1 ? '' : 's'}`;
    const x = document.createElement('button');
    x.textContent = '✕'; x.title = 'remove';
    x.addEventListener('click', async () => {
      const r = await bridgeFetch('/tasks', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ remove: t.id }),
      });
      renderTasks(await r.json());
    });
    row.append(s, meta, x);
    box.appendChild(row);
  });
}

// One banner for BOTH recorders. Capture is otherwise invisible once started and
// it records whatever the user does — including private pages — so this stays on
// screen the whole time and offers a one-click stop.
function setBanner(kind) {
  const b = $('recbanner');
  if (!kind) { b.classList.add('hide'); return; }
  $('recbanner_text').textContent = kind === 'screen'
    ? 'Screen recording — everything on the shared surface is captured'
    : 'Recording your actions — clicks, typed values and pages visited are captured';
  b.dataset.kind = kind;
  b.classList.remove('hide');
}
$('recbanner_stop').addEventListener('click', () => {
  toggleActionRecording(true);
});

// ---------------------------------------------------------- action recording
// Driven straight through the bridge rather than by asking the agent, so the
// button works even when no conversation is running.
let actionRecording = false;

async function toggleActionRecording(forceStop) {
  const stopping = forceStop || actionRecording;
  if (!stopping && !(await health())) {
    bubble('tool', '⚠ bridge is offline — start it first, otherwise the trace cannot be collected.');
    return;
  }
  try {
    const tab = await activeTab();
    const r = await bridgeFetch('/action-record', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: stopping ? 'stop' : 'start', tabId: tab?.id }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'bridge refused');

    if (stopping) {
      actionRecording = false;
      $('cact').classList.remove('rec');
      setBanner(null);
      const n = (j.events || []).length;
      bubble('tool', n
        ? `⏹ captured ${n} step(s). Queued for Claude — ask it to check its inbox to replay or schedule this.`
        : '⏹ nothing was captured.');
    } else {
      actionRecording = true;
      $('cact').classList.add('rec');
      setBanner('actions');
      bubble('tool', '⏺ recording your actions — do the workflow by hand, then press stop.');
    }
  } catch (e) {
    bubble('tool', `⚠ action recording failed: ${e.message}`);
  }
}

$('cact').addEventListener('click', () => toggleActionRecording(false));

$('csched').addEventListener('click', async () => {
  const box = $('cmsg');
  const prompt = box.value.trim();
  if (!prompt) { bubble('tool', '⚠ type the prompt first, then schedule it'); return; }
  const ans = window.prompt('Run this every how many minutes?\n\n60 = hourly · 1440 = daily', '1440');
  if (ans === null) return;
  const everyMin = Math.max(5, parseInt(ans, 10) || 1440);
  try {
    const r = await bridgeFetch('/tasks', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt, everyMin,
        label: prompt.slice(0, 48),
        host: 'browser',
        model: $('cmodel').value === '__custom' ? $('ccustom').value.trim() : $('cmodel').value,
        effort: $('ceffort').value,
      }),
    });
    renderTasks(await r.json());
    box.value = '';
    bubble('tool', `⏰ scheduled — every ${everyMin} min. Results append to scheduled-runs.md`);
  } catch (e) { bubble('tool', `⚠ ${e.message}`); }
});

loadTasks();
setInterval(loadTasks, 30000);
