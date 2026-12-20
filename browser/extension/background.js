/**
 * Claude Web Rig — service worker.
 *
 * MV3 service workers get killed after ~30s idle, so a long-lived WebSocket is
 * a bad fit. Instead we poll the local bridge over HTTP and use chrome.alarms
 * to get woken back up. Cheap, and it survives termination cleanly.
 */

// Port is configurable so this build can coexist with the upstream rig on one machine.
// Two extensions polling ONE bridge silently steal each other's commands - /poll splices
// the queue and the first caller wins. Resolved BEFORE any request goes out.
let BRIDGE = 'http://127.0.0.1:8791';
const BRIDGE_READY = chrome.storage.local.get(['bridgePort'])
  .then((r) => { if (r.bridgePort) BRIDGE = 'http://127.0.0.1:' + r.bridgePort; })
  .catch(function(){});

// ------------------------------------------------------------------ auth
// The bridge hands its token to /handshake callers whose Origin is a
// chrome-extension:// one — which a web page can never present, since Origin is
// a forbidden header name that only the browser sets. So there is no paste step.
// Cached in memory; re-fetched on 401 (bridge restarted with a new token).
let TOKEN = null;

async function getToken(force = false) {
  await BRIDGE_READY;
  if (TOKEN && !force) return TOKEN;
  const r = await fetch(`${BRIDGE}/handshake`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`handshake failed (${r.status})`);
  TOKEN = (await r.json()).token;
  return TOKEN;
}

// Drop-in for fetch() against the bridge: attaches the token and retries once
// with a fresh one if the bridge says it's stale.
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
const POLL_MS = 700;

let running = false;

async function activeTabId(explicit) {
  if (explicit) return explicit;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) throw new Error('no active tab');
  return tab.id;
}

/**
 * Run a function in the page and return its result.
 *
 * Wrapped in a watchdog: a page that hangs (blocked play(), infinite await)
 * must abort the OPERATION, not wedge the whole extension. Field-reported:
 * one blocked play() left the rig dead for 4+ minutes.
 */
async function inPage(tabId, func, args = [], timeoutMs = 45000, world = 'MAIN') {
  const work = chrome.scripting.executeScript({ target: { tabId }, world, func, args });
  let timer;
  const guard = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error(`page operation timed out after ${timeoutMs}ms — aborted, rig still alive`)), timeoutMs);
  });
  let res;
  try {
    [res] = await Promise.race([work, guard]);
  } finally {
    clearTimeout(timer);
  }
  if (!res) throw new Error('no result from page');
  if (res.result && res.result.__error) throw new Error(res.result.__error);
  return res.result;
}

// ---------------------------------------------------------------- operations

// ----------------------------------------------------------- action recording
//
// Demonstrate once, replay forever. A screen recording gives you PIXELS — it can
// never be replayed. This records the ACTIONS instead: what was clicked, what was
// typed, where you navigated, as a JSON trace the agent can re-execute or turn
// into a scheduled prompt.
//
// The brittleness problem is selectors: a recorded `.css-1x2y3z` is dead the next
// time the site ships CSS. So every step stores SEVERAL candidate selectors
// (test-id, id, aria-label, visible text, role, css path) and replay tries them
// in order of durability. That is also why web_click already accepts `text`.
//
// The recorder runs in the ISOLATED world so it can talk to this service worker;
// inPage() uses MAIN, which cannot reach chrome.runtime.
// MV3 kills this worker after ~30s idle, taking any in-memory recording with it.
// A user demonstrating a workflow will absolutely pause for longer than that, so
// the recording is mirrored into chrome.storage.session and rehydrated on wake.
// (Same class of bug as the original WebSocket-in-a-service-worker mistake.)
let actionRec = null;   // { tabId, events: [], startedAt }

const REC_KEY = 'webrig_action_rec';
const persistRec = () => {
  const r = actionRec ? { tabId: actionRec.tabId, events: actionRec.events, startedAt: actionRec.startedAt } : null;
  return chrome.storage.session.set({ [REC_KEY]: r }).catch(() => {});
};
async function loadRec() {
  if (actionRec) return actionRec;
  try {
    const got = await chrome.storage.session.get(REC_KEY);
    const r = got[REC_KEY];
    if (r) actionRec = r;                 // listeners are re-added by the injector
  } catch {}
  return actionRec;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.__webrigAction) return;
  loadRec().then((rec) => {
    if (!rec) return;
    rec.events.push(msg.event);
    persistRec();
  });
});

/** Injected into the page. Attaches capture-phase listeners and reports upward. */
function __webrigRecorder() {
  if (window.__webrigRecording) return 'already';
  window.__webrigRecording = true;

  const send = (event) => {
    try { chrome.runtime.sendMessage({ __webrigAction: true, event }); } catch {}
  };

  // Ordered most→least durable. Replay walks this list until one still matches.
  const candidates = (el) => {
    const out = [];
    const attr = (a) => el.getAttribute && el.getAttribute(a);
    const testid = attr('data-testid') || attr('data-test') || attr('data-cy');
    if (testid) out.push({ how: 'css', value: `[data-testid="${CSS.escape(testid)}"]` });
    if (el.id && !/^[0-9]/.test(el.id)) out.push({ how: 'css', value: `#${CSS.escape(el.id)}` });
    const aria = attr('aria-label');
    if (aria) out.push({ how: 'css', value: `[aria-label="${CSS.escape(aria)}"]` });
    if (attr('name')) out.push({ how: 'css', value: `${el.tagName.toLowerCase()}[name="${CSS.escape(attr('name'))}"]` });
    const text = (el.innerText || el.value || '').trim().slice(0, 60);
    if (text) out.push({ how: 'text', value: text });
    // Last resort: a short structural path. Most likely to rot, so it goes last.
    const path = [];
    for (let n = el; n && n.nodeType === 1 && path.length < 4; n = n.parentElement) {
      const tag = n.tagName.toLowerCase();
      const cls = (n.className && typeof n.className === 'string')
        ? '.' + n.className.trim().split(/\s+/).slice(0, 2).map((c) => CSS.escape(c)).join('.')
        : '';
      path.unshift(tag + cls);
    }
    if (path.length) out.push({ how: 'css', value: path.join(' > ') });
    return out;
  };

  // Labels come out of container innerText, so they arrive full of newlines and
  // sibling text ("7\n0", "5\nMessages"). Collapse them and prefer an explicit
  // accessible name — that is both nicer to read and a far better text selector.
  const label = (el) => {
    const explicit = el.getAttribute?.('aria-label') || el.getAttribute?.('title')
                  || el.getAttribute?.('placeholder') || el.getAttribute?.('alt');
    const raw = explicit || el.innerText || el.value || el.tagName || '';
    return String(raw).replace(/\s+/g, ' ').trim().slice(0, 60);
  };

  document.addEventListener('click', (e) => {
    // Prefer a genuinely interactive ancestor, but never climb to a wrapper that
    // swallows half the page — that is where "DIV" and "7 0" labels came from.
    const interactive = e.target.closest('a,button,[role="button"],input,select,summary,[tabindex]');
    const el = (interactive && interactive.querySelectorAll('*').length < 40) ? interactive : e.target;
    send({ type: 'click', at: Date.now(), url: location.href, label: label(el), candidates: candidates(el) });
  }, true);

  // `change` alone misses programmatic fills and anything typed then navigated
  // away from before blur — which is exactly how the first test lost its typing
  // step. Debounced `input` catches the value; change/blur still finalises it.
  let typeTimer = null, typingEl = null;
  // Re-read the field AT FLUSH TIME. Snapshotting the value on each input event
  // recorded whatever had been typed when the debounce happened to fire — a
  // 16-character entry came back as "laten". Hold the element, read it last.
  const flushTyped = () => {
    const el = typingEl;
    typingEl = null;
    clearTimeout(typeTimer);
    if (!el || !el.isConnected) return;
    window.__webrigSeen.flush++;
    const secret = el.type === 'password' || /pass|card|cvv|secret|token/i.test(el.name || el.id || '');
    send({
      type: 'type', at: Date.now(), url: location.href, label: label(el),
      value: secret ? null : String(el.value).slice(0, 500),
      redacted: secret, submit: false, candidates: candidates(el),
    });
  };
  // Diagnostics: two previous fixes failed because I could not tell whether the
  // listener never fired or the flush dropped the value. The counters ride along
  // in the trace so the next failure is readable instead of guesswork.
  window.__webrigSeen = { input: 0, change: 0, keyup: 0, flush: 0 };

  const noteTyping = (el) => {
    if (!el || !('value' in el)) return;
    if (typingEl && typingEl !== el) flushTyped();   // moved to another field
    typingEl = el;
    clearTimeout(typeTimer);
    typeTimer = setTimeout(flushTyped, 700);
  };

  document.addEventListener('input', (e) => {
    window.__webrigSeen.input++;
    noteTyping(e.target);
  }, true);

  // Belt and braces: some editors and framework inputs swallow `input`, and a
  // synthetic fill may not raise it at all. keyup catches real typing regardless.
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === 'Tab') return;
    window.__webrigSeen.keyup++;
    noteTyping(e.target);
  }, true);

  // Leaving the field, or clicking anything else, finalises whatever is pending —
  // otherwise a fast click after typing raced the debounce and lost the value.
  document.addEventListener('blur', () => flushTyped(), true);
  document.addEventListener('click', () => flushTyped(), true);
  // Do not lose a pending field because the page unloaded.
  window.addEventListener('beforeunload', flushTyped, true);

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el || !('value' in el)) return;
    clearTimeout(typeTimer); typingEl = null;
    const secret = el.type === 'password' || /pass|card|cvv|secret|token/i.test(el.name || el.id || '');
    send({
      type: 'type', at: Date.now(), url: location.href, label: label(el),
      value: secret ? null : String(el.value).slice(0, 500),
      redacted: secret,
      submit: false,
      candidates: candidates(el),
    });
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const el = e.target;
    if (!el || !('value' in el)) return;
    send({ type: 'submit', at: Date.now(), url: location.href, label: label(el), candidates: candidates(el) });
  }, true);

  return 'attached';
}

// captureVisibleTab is quota-limited to roughly 2 calls/second per Chrome.
// Serialise every capture behind this gap rather than sprinkling sleeps around.
const CAPTURE_MIN_GAP_MS = 600;
let lastCaptureAt = 0;

const ops = {
  /**
   * See the page, not just read it. captureVisibleTab only ever grabs the
   * viewport, so fullPage scrolls and stitches segments on an OffscreenCanvas —
   * the service worker has no DOM, so document.createElement('canvas') is not
   * available here.
   *
   * The tab must be ACTIVE to be captured, so we focus it first and put the
   * user's original tab back afterwards.
   */
  async screenshot({ tabId, fullPage = false } = {}) {
    const id = await activeTabId(tabId);
    const tab = await chrome.tabs.get(id);
    const [prev] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const restore = prev && prev.id !== id ? prev.id : null;
    if (restore) await chrome.tabs.update(id, { active: true });

    // Chrome enforces MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (~2/s). A naive
    // capture-per-segment loop blows that quota on the second or third screen and
    // the whole stitch fails. Found by running it on a long page — the viewport
    // path only ever captures once, so it never surfaced there.
    const shoot = async () => {
      for (let attempt = 0; ; attempt++) {
        const wait = Math.max(0, CAPTURE_MIN_GAP_MS - (Date.now() - lastCaptureAt));
        if (wait) await new Promise((r) => setTimeout(r, wait));
        try {
          lastCaptureAt = Date.now();
          return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        } catch (e) {
          // Quota is the one error worth retrying; back off and try again.
          if (attempt >= 3 || !/quota|per.?second/i.test(e.message || '')) throw e;
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        }
      }
    };

    try {
      if (!fullPage) {
        const dataUrl = await shoot();
        const dims = await inPage(id, () => ({ w: innerWidth, h: innerHeight }));
        return { dataUrl, title: tab.title, url: tab.url, width: dims.w, height: dims.h, fullPage: false, segments: 1 };
      }

      const m = await inPage(id, () => ({
        total: document.documentElement.scrollHeight,
        vh: innerHeight, vw: innerWidth, was: scrollY,
      }));
      const steps = Math.min(Math.ceil(m.total / m.vh), 12);   // cap: 12 screens is plenty
      const shots = [];
      for (let i = 0; i < steps; i++) {
        await inPage(id, (y) => { scrollTo(0, y); }, [i * m.vh]);
        // Sticky/fixed chrome (YouTube's masthead, cookie bars, floating nav) is
        // painted into EVERY segment, so the stitched image repeats it down the
        // page and the banded content no longer lines up. Neutralise it after the
        // first screen — where it legitimately belongs — and restore at the end.
        if (i === 1) {
          await inPage(id, () => {
            const s = document.createElement('style');
            s.id = '__webrig_nostick';
            s.textContent = '*{scroll-behavior:auto !important}' +
              '[style*="position: fixed"],[style*="position:fixed"]{position:absolute !important}';
            document.documentElement.appendChild(s);
            const marked = [];
            for (const el of document.querySelectorAll('body *')) {
              const p = getComputedStyle(el).position;
              if (p === 'fixed' || p === 'sticky') {
                marked.push([el, el.style.position, el.style.visibility]);
                el.style.position = 'static';
                el.style.visibility = 'hidden';
              }
            }
            window.__webrigStuck = marked;
            return marked.length;
          });
        }
        await new Promise((r) => setTimeout(r, 350));           // let lazy images settle
        shots.push(await shoot());
      }
      // Restore the page exactly as we found it before anything else runs.
      await inPage(id, (y) => {
        for (const [el, pos, vis] of (window.__webrigStuck || [])) {
          el.style.position = pos; el.style.visibility = vis;
        }
        delete window.__webrigStuck;
        document.getElementById('__webrig_nostick')?.remove();
        scrollTo(0, y);
      }, [m.was]);

      const bitmaps = await Promise.all(
        shots.map(async (d) => createImageBitmap(await (await fetch(d)).blob()))
      );
      const w = bitmaps[0].width;
      const h = bitmaps.reduce((a, b) => a + b.height, 0);
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      let y = 0;
      for (const b of bitmaps) { ctx.drawImage(b, 0, y); y += b.height; }
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const dataUrl = await new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.readAsDataURL(blob);
      });
      return { dataUrl, title: tab.title, url: tab.url, width: w, height: h, fullPage: true, segments: steps };
    } finally {
      if (restore) await chrome.tabs.update(restore, { active: true }).catch(() => {});
    }
  },

  /**
   * Reload the extension itself. Every edit to this file otherwise needs a manual
   * trip to chrome://extensions, because a service worker only re-reads its source
   * on reload. The poll loop restarts automatically afterwards, so the rig comes
   * back on its own a second or two later.
   */
  async reloadExtension() {
    setTimeout(() => chrome.runtime.reload(), 250);   // let the result POST land first
    return { reloading: true, version: chrome.runtime.getManifest().version };
  },

  /** Click an element by CSS selector, or by visible text when text is given. */
  async click({ selector, text, tabId, nth = 0 }) {
    const id = await activeTabId(tabId);
    return inPage(id, (sel, txt, index) => {
      let el;
      if (txt) {
        const all = [...document.querySelectorAll(sel || 'a,button,[role="button"],input[type="submit"],summary')];
        const hits = all.filter((e) => (e.innerText || e.value || '').trim().toLowerCase().includes(txt.toLowerCase()));
        el = hits[index];
        if (!el) return { __error: `no element matching text "${txt}" (${hits.length} candidates for selector ${sel || 'default'})` };
      } else {
        const all = [...document.querySelectorAll(sel)];
        el = all[index];
        if (!el) return { __error: `selector matched ${all.length} elements, index ${index} out of range: ${sel}` };
      }
      el.scrollIntoView({ block: 'center' });
      const before = location.href;
      el.click();
      return {
        clicked: (el.innerText || el.value || el.tagName).trim().slice(0, 80),
        tag: el.tagName.toLowerCase(),
        urlBefore: before,
      };
    }, [selector || null, text || null, Number(nth) || 0]);
  },

  /**
   * Fill an input/textarea/contenteditable. Sets the value the way a real user
   * would as far as the page is concerned: React and Vue listen for input/change,
   * so a bare `.value =` is silently ignored by most modern apps.
   */
  async fill({ selector, value, submit = false, tabId }) {
    const id = await activeTabId(tabId);
    return inPage(id, (sel, val, doSubmit) => {
      const el = document.querySelector(sel);
      if (!el) return { __error: `no element for selector: ${sel}` };
      el.scrollIntoView({ block: 'center' });
      el.focus();
      if (el.isContentEditable) {
        el.textContent = val;
      } else {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
        const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set;
        if (setter) setter.call(el, val); else el.value = val;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (doSubmit) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
        el.form?.requestSubmit?.();
      }
      return { filled: sel, length: val.length, submitted: !!doSubmit };
    }, [selector, String(value ?? ''), !!submit]);
  },

  /**
   * Type character by character with real key events.
   *
   * web_fill sets .value and fires input/change — correct for React/Vue forms,
   * but anything that MATCHES KEYSTROKES ignores it. Verified on monkeytype: the
   * textarea held the text and the game scored 0 letters. Games, code editors,
   * autocompletes and shortcut handlers all need the real event sequence.
   */
  async type({ selector, text, tabId, delay = 25, clear = false }) {
    const id = await activeTabId(tabId);
    const str = String(text ?? '').slice(0, 400);          // watchdog is 45s; 400*25ms fits
    return inPage(id, async (sel, val, gap, doClear) => {
      const el = sel ? document.querySelector(sel) : document.activeElement;
      if (!el) return { __error: `no element for selector: ${sel}` };
      el.scrollIntoView({ block: 'center' });
      el.focus();
      const editable = el.isContentEditable;
      const setValue = (v) => {
        if (editable) { el.textContent = v; return; }
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
        const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set;
        if (setter) setter.call(el, v); else el.value = v;
      };
      if (doClear) { setValue(''); el.dispatchEvent(new Event('input', { bubbles: true })); }

      let sent = 0;
      for (const ch of val) {
        const init = { key: ch, code: `Key${ch.toUpperCase()}`, bubbles: true, cancelable: true };
        // A cancelled keydown means the page is handling the key itself — respect it.
        const proceed = el.dispatchEvent(new KeyboardEvent('keydown', init));
        if (proceed) {
          el.dispatchEvent(new KeyboardEvent('keypress', init));
          setValue((editable ? el.textContent : el.value) + ch);
          el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
        }
        el.dispatchEvent(new KeyboardEvent('keyup', init));
        sent++;
        if (gap) await new Promise((r) => setTimeout(r, gap));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { typed: sent, into: sel || el.tagName.toLowerCase(), value: (editable ? el.textContent : el.value).slice(0, 120) };
    }, [selector || null, str, Math.max(0, Math.min(Number(delay) || 25, 200)), !!clear]);
  },

  /**
   * Contact-sheet MANY pages in one call.
   *
   * The single-clip flow costs an open + capture + close round trip each time, so
   * reviewing twenty Civitai clips meant twenty conversational turns. This opens
   * each url in a background tab, captures, closes it, and moves on — one turn for
   * the whole set. Failures are per-item so one dead link cannot sink the batch.
   */
  async contactSheetBatch({ urls = [], frames = 9, closeWhenDone = true, settleMs = 2500 }) {
    const out = [];
    const [origin] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });

    for (const url of urls.slice(0, 25)) {
      let tab = null;
      try {
        tab = await chrome.tabs.create({ url, active: false });
        await new Promise((resolve) => {
          const done = (id, info) => {
            if (id === tab.id && info.status === 'complete') {
              chrome.tabs.onUpdated.removeListener(done); resolve();
            }
          };
          chrome.tabs.onUpdated.addListener(done);
          setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); resolve(); }, 20000);
        });

        // Chrome THROTTLES BACKGROUND TABS: YouTube never attaches its <video> in
        // one, so a background-only batch fails with "no <video> found". Focus the
        // tab just long enough to capture, then move on. Measured, not guessed —
        // the background-only version scored 1/2.
        await chrome.tabs.update(tab.id, { active: true });
        await new Promise((r) => setTimeout(r, settleMs));

        let sheet;
        try {
          sheet = await ops.contactSheet({ frames, tabId: tab.id });
        } catch (e) {
          // Slow players (or a cold CDN) just need longer; one patient retry.
          if (!/no <video>/i.test(e.message || '')) throw e;
          await new Promise((r) => setTimeout(r, settleMs * 2));
          sheet = await ops.contactSheet({ frames, tabId: tab.id });
        }
        out.push({ url, ok: true, ...sheet });
      } catch (e) {
        out.push({ url, ok: false, error: e.message });
      } finally {
        if (tab && closeWhenDone) await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }

    // Put the user back where they were, whatever happened above.
    if (origin) await chrome.tabs.update(origin.id, { active: true }).catch(() => {});
    return { results: out };
  },

  async recordActionsStart({ tabId } = {}) {
    const id = await activeTabId(tabId);
    const tab = await chrome.tabs.get(id);
    actionRec = { tabId: id, events: [], startedAt: Date.now() };
    actionRec.events.push({ type: 'navigate', at: Date.now(), url: tab.url, label: tab.title });

    // Re-inject after every navigation — a page load wipes the listeners, and a
    // recorded workflow that survives a page change is the whole point.
    // Re-attach as early as possible. Waiting for `complete` lost every action
    // performed on a fast page before load finished — that is how the first test
    // recorded a Wikipedia navigation and click but no typing. `loading` fires as
    // soon as the new document exists, and re-running is harmless (the injected
    // script no-ops when window.__webrigRecording is already set).
    actionRec.onUpdated = (tid, info) => {
      if (tid !== id || !actionRec) return;
      if (info.status !== 'loading' && info.status !== 'complete') return;
      chrome.scripting.executeScript({ target: { tabId: id }, func: __webrigRecorder }).catch(() => {});
      if (info.status !== 'complete') return;
      chrome.tabs.get(id).then((t) => {
        const last = actionRec?.events[actionRec.events.length - 1];
        if (last && last.type === 'navigate' && last.url === t.url) return;
        actionRec?.events.push({ type: 'navigate', at: Date.now(), url: t.url, label: t.title });
      }).catch(() => {});
    };
    chrome.tabs.onUpdated.addListener(actionRec.onUpdated);

    // Also follow the user if they switch tabs. Binding to a single tabId meant a tab
    // change produced a silent empty trace - observed live: recorder attached to one tab,
    // the typing happened in another, stop() returned only the navigate step with no error.
    actionRec.onActivated = (info) => {
      if (!actionRec) return;
      chrome.scripting.executeScript({ target: { tabId: info.tabId }, func: __webrigRecorder })
        .then(() => { actionRec && (actionRec.tabsSeen = (actionRec.tabsSeen || 1) + 1); })
        .catch(() => {});
    };
    chrome.tabs.onActivated.addListener(actionRec.onActivated);
    await persistRec();

    const [res] = await chrome.scripting.executeScript({ target: { tabId: id }, func: __webrigRecorder });
    return { recording: true, tabId: id, url: tab.url, injected: res?.result };
  },

  async recordActionsStop() {
    await loadRec();                       // may have been rehydrated after a worker death
    if (!actionRec) return { events: [], note: 'no recording was running' };
    if (actionRec.onUpdated) chrome.tabs.onUpdated.removeListener(actionRec.onUpdated);
    if (actionRec.onActivated) chrome.tabs.onActivated.removeListener(actionRec.onActivated);
    const { events, startedAt, tabId } = actionRec;
    // Pull the diagnostic counters out of the page before we detach.
    let seen = null;
    try { seen = await inPage(tabId, () => window.__webrigSeen || null); } catch {}
    // Collapse repeated typing into the last value per field, and mark a type
    // immediately followed by Enter as a submit.
    const out = [];
    for (const e of events) {
      const prev = out[out.length - 1];
      if (e.type === 'submit' && prev && prev.type === 'type') { prev.submit = true; continue; }
      if (e.type === 'type' && prev && prev.type === 'type' && prev.label === e.label) { out[out.length - 1] = e; continue; }
      if (e.type === 'navigate' && prev && prev.type === 'navigate' && prev.url === e.url) continue;
      out.push(e);
    }
    actionRec = null;
    await persistRec();
    try { await chrome.scripting.executeScript({ target: { tabId }, func: () => { delete window.__webrigRecording; delete window.__webrigSeen; } }); } catch {}
    return { events: out, durationSec: (Date.now() - startedAt) / 1000, tabId, seen };
  },

  async replayActions({ trace = [], tabId, dryRun = false, stepDelayMs = 400 }) {
    const id = await activeTabId(tabId);
    const log = [];
    for (const [i, step] of trace.entries()) {
      try {
        if (step.type === 'navigate') {
          if (!dryRun) {
            await chrome.tabs.update(id, { url: step.url });
            await new Promise((resolve) => {
              const done = (t, info) => {
                if (t === id && info.status === 'complete') { chrome.tabs.onUpdated.removeListener(done); resolve(); }
              };
              chrome.tabs.onUpdated.addListener(done);
              setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); resolve(); }, 20000);
            });
          }
          log.push({ i, type: 'navigate', ok: true, detail: step.url });
          continue;
        }

        // Try each candidate until one resolves — this is what makes a trace
        // survive a site reskin.
        const r = await inPage(id, (cands, action, value, doSubmit, dry) => {
          const find = () => {
            for (const c of cands) {
              if (c.how === 'css') {
                const el = document.querySelector(c.value);
                if (el) return { el, used: c };
              } else if (c.how === 'text') {
                const all = [...document.querySelectorAll('a,button,[role="button"],input,select,summary,li,div')];
                const el = all.find((e) => (e.innerText || e.value || '').trim().includes(c.value));
                if (el) return { el, used: c };
              }
            }
            return null;
          };
          const hit = find();
          if (!hit) return { __error: `no candidate matched (${cands.length} tried)` };
          if (dry) return { used: hit.used, dryRun: true, label: (hit.el.innerText || hit.el.value || '').trim().slice(0, 60) };
          hit.el.scrollIntoView({ block: 'center' });
          if (action === 'click') { hit.el.click(); return { used: hit.used }; }
          const proto = hit.el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
          const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set;
          hit.el.focus();
          if (setter) setter.call(hit.el, value); else hit.el.value = value;
          hit.el.dispatchEvent(new Event('input', { bubbles: true }));
          hit.el.dispatchEvent(new Event('change', { bubbles: true }));
          if (doSubmit) {
            hit.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
            hit.el.form?.requestSubmit?.();
          }
          return { used: hit.used };
        }, [step.candidates || [], step.type === 'click' ? 'click' : 'type', step.value ?? '', !!step.submit, !!dryRun]);

        log.push({ i, type: step.type, ok: true, matchedBy: r.used?.how, selector: r.used?.value, detail: step.label });
      } catch (e) {
        log.push({ i, type: step.type, ok: false, error: e.message, detail: step.label });
      }
      if (!dryRun) await new Promise((r) => setTimeout(r, stepDelayMs));
    }
    return { log, steps: trace.length, ok: log.filter((l) => l.ok).length };
  },

  async tabs() {
    const tabs = await chrome.tabs.query({});
    return { tabs: tabs.map((t) => ({ id: t.id, title: t.title, url: t.url, active: t.active })) };
  },

  async open({ url, newTab, tabId }) {
    let tab;
    if (newTab) tab = await chrome.tabs.create({ url });
    else {
      // Honour an explicit tabId — otherwise every navigation had to either
      // hijack the active tab or spawn a new one, which littered orphans.
      const id = await activeTabId(tabId);
      tab = await chrome.tabs.update(id, { url });
    }
    await new Promise((resolve) => {
      const listener = (id, info) => {
        if (id === tab.id && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(() => { chrome.tabs.onUpdated.removeListener(listener); resolve(); }, 20000);
    });
    // Re-read AFTER the load settles. `tab` came from tabs.update(), which
    // resolves before navigation finishes, so tab.url was still the OLD page —
    // web_open kept reporting the previous URL and made every caller doubt where
    // it had actually landed.
    let landed = url;
    try { landed = (await chrome.tabs.get(tab.id)).url || url; } catch {}
    return { tabId: tab.id, url: landed };
  },

  /**
   * Run arbitrary JS in the page.
   *
   * TRUSTED TYPES: sites like YouTube (and most Google properties, many banks)
   * ship a Trusted Types policy that forbids string->JavaScript conversion, so
   * `new Function(src)` throws in the MAIN world:
   *   "Evaluating a string as JavaScript violates this document's Trusted Type
   *    assignment requirements."
   * Observed live: this killed every web_eval on YouTube, and an agent quietly
   * escaped to a different (logged-out) browser to get its job done.
   *
   * The ISOLATED world is a separate realm and is not governed by the page's
   * Trusted Types policy, while still sharing the DOM. So: try MAIN first (full
   * capability, can see page globals like ytInitialData), and on a Trusted-Types
   * failure retry in ISOLATED, which covers any DOM-only query. Report which
   * world ran so the caller knows whether page globals were reachable.
   */
  async eval({ code, tabId }) {
    const id = await activeTabId(tabId);
    const run = (src) => {
      try {
        const fn = new Function('return (async () => {' + src + '})()');
        return Promise.resolve(fn()).then((v) => ({ __v: v }), (e) => ({ __error: e.message }));
      } catch (e) { return { __error: e.message }; }
    };

    let out, world = 'MAIN';
    try {
      out = await inPage(id, run, [code], 45000, 'MAIN');
    } catch (e) {
      if (!/trusted type/i.test(e.message || '')) throw e;
      out = null;
    }
    // inPage throws on __error, so a TT failure can surface either way.
    if (!out) {
      world = 'ISOLATED';
      try {
        out = await inPage(id, run, [code], 45000, 'ISOLATED');
      } catch (e2) {
        throw new Error(
          `web_eval blocked in both MAIN and ISOLATED worlds (${e2.message}). ` +
          `This page enforces Trusted Types. Use web_harvest_table / web_inspect_rows ` +
          `for structured extraction, or web_screenshot + Read to see the page instead.`
        );
      }
    }
    return { value: out.__v, world };
  },

  async grabMedia({ tabId }) {
    const id = await activeTabId(tabId);
    return inPage(id, () => {
      const vids = [...document.querySelectorAll('video')].map((v, i) => ({
        index: i,
        src: v.currentSrc || v.src || (v.querySelector('source') || {}).src || null,
        width: v.videoWidth, height: v.videoHeight,
        duration: isFinite(v.duration) ? v.duration : null,
      }));
      const imgs = [...document.querySelectorAll('img')]
        .filter((im) => im.naturalWidth > 200)
        .slice(0, 40)
        .map((im, i) => ({ index: i, src: im.currentSrc || im.src, width: im.naturalWidth, height: im.naturalHeight }));
      return { title: document.title, url: location.href, videos: vids, images: imgs };
    });
  },

  async download({ url, filename }) {
    const downloadId = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify' });
    return { downloadId, filename };
  },

  async scrollHarvest({ selector, attribute = 'href', maxScrolls = 20, pattern, tabId }) {
    const id = await activeTabId(tabId);
    return inPage(id, async (sel, attr, maxScroll, pat) => {
      const rx = pat ? new RegExp(pat) : null;
      const seen = new Set();
      const grab = () => {
        for (const el of document.querySelectorAll(sel)) {
          const v = attr === 'text' ? (el.textContent || '').trim() : (el.getAttribute(attr) || el[attr] || '');
          const val = String(v);
          if (val && (!rx || rx.test(val))) seen.add(val);
        }
      };
      grab();
      let scrolls = 0, stagnant = 0;
      while (scrolls < maxScroll && stagnant < 3) {
        const before = seen.size;
        window.scrollBy(0, window.innerHeight * 0.9);
        await new Promise((r) => setTimeout(r, 900));
        grab();
        scrolls++;
        stagnant = seen.size === before ? stagnant + 1 : 0;
      }
      return { items: [...seen], scrolls };
    }, [selector, attribute, maxScrolls, pattern || null]);
  },

  /**
   * The important one. Cross-origin <video> taints a canvas, so we refetch the
   * media as a blob (extension host permissions bypass CORS), load it into a
   * detached <video>, seek to each timestamp and draw into a grid.
   */
  async contactSheet({ frames = 9, selector, label, tabId, at }) {
    const id = await activeTabId(tabId);
    return inPage(id, async (n, sel, atTimes) => {
      /**
       * Pick the CONTENT video, not an ad.
       * "Largest <video>" was naive — on tube sites the biggest element is
       * often a 950x250 ad banner. Score candidates instead.
       */
      const pick = () => {
        if (sel) return document.querySelector(sel);
        const all = [...document.querySelectorAll('video')];
        if (!all.length) return null;

        const AD_HINT = /(^|[^a-z])(ad|ads|advert|banner|promo|sponsor|preroll|vast|outstream)([^a-z]|$)/i;
        const PLAYER_HINT = /(player|video-?wrapper|video-?container|videoplayer|watch|theater|mainvideo)/i;

        const scored = all.map((v) => {
          const dur = isFinite(v.duration) ? v.duration : 0;
          const w = v.videoWidth || 0, h = v.videoHeight || 0;
          const ar = h ? w / h : 0;
          // Look at the element plus a few ancestors for ad / player markers.
          let ctx = '';
          let n = v;
          for (let i = 0; i < 4 && n; i++, n = n.parentElement) {
            ctx += ' ' + (n.id || '') + ' ' + ((n.className || '') + '');
          }
          let score = 0;
          if (dur >= 20) score += 40; else if (dur >= 5) score += 15; else score -= 30; // ads are short
          if (ar > 0.4 && ar < 2.6) score += 20; else score -= 25;                       // banners are extreme
          if (w * h >= 320 * 240) score += 15;
          if (PLAYER_HINT.test(ctx)) score += 35;
          if (AD_HINT.test(ctx)) score -= 60;
          if (v.closest('iframe')) score -= 20;
          return { v, score, dur, w, h };
        });

        scored.sort((a, b) => b.score - a.score || b.dur - a.dur);
        return scored[0] && scored[0].score > -20 ? scored[0].v : null;
      };
      const el = pick();
      if (!el) return { __error: 'no <video> found on this page' };
      const src = el.currentSrc || el.src || (el.querySelector('source') || {}).src || '';

      // Can we draw the LIVE element without tainting the canvas?
      // YouTube & other MSE players expose a blob: src that cannot be refetched,
      // but their media is CORS-clean, so the direct path works there.
      const canDrawLive = (() => {
        try {
          const t = document.createElement('canvas');
          t.width = t.height = 2;
          t.getContext('2d').drawImage(el, 0, 0, 2, 2);
          t.toDataURL();           // throws SecurityError if tainted
          return true;
        } catch { return false; }
      })();

      let v, objUrl = null, restore = null;

      if (canDrawLive) {
        v = el;
        const wasPaused = el.paused, wasTime = el.currentTime, wasMuted = el.muted;
        el.muted = true;
        if (!wasPaused) el.pause();
        restore = () => {
          try {
            el.currentTime = wasTime; el.muted = wasMuted;
            if (!wasPaused) el.play().catch(() => {});
          } catch {}
        };
      } else {
        if (!src || src.startsWith('blob:')) {
          return { __error: 'video is an unfetchable MSE/blob stream and the canvas is tainted — cannot capture' };
        }
        try {
          const blob = await (await fetch(src, { credentials: 'include' })).blob();
          objUrl = URL.createObjectURL(blob);
        } catch (e) {
          return { __error: 'could not refetch video: ' + e.message };
        }
        v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = objUrl;
        await new Promise((res, rej) => {
          v.onloadedmetadata = res;
          v.onerror = () => rej(new Error('decode failed'));
          setTimeout(res, 15000);
        });
      }

      const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      if (!dur) {
        if (objUrl) URL.revokeObjectURL(objUrl);
        if (restore) restore();
        return { __error: 'video duration unavailable' };
      }

      const cols = Math.ceil(Math.sqrt(n));
      const rows = Math.ceil(n / cols);
      const cw = Math.min(v.videoWidth || 480, 480);
      const ch = Math.round(cw * ((v.videoHeight || 270) / (v.videoWidth || 480)));

      const canvas = document.createElement('canvas');
      canvas.width = cols * cw;
      canvas.height = rows * ch;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Explicit timestamps if given, else spread across the clip avoiding
      // the very first/last frame (encoders often put black there).
      const explicit = Array.isArray(atTimes) && atTimes.length ? atTimes : null;
      const times = [];
      for (let i = 0; i < n; i++) {
        const t = explicit && explicit[i] != null
          ? Math.max(0, Math.min(Number(explicit[i]), dur - 0.05))
          : dur * ((i + 0.5) / n);
        times.push(t);
        await new Promise((res) => {
          const done = () => { v.onseeked = null; res(); };
          v.onseeked = done;
          v.currentTime = Math.min(t, Math.max(0, dur - 0.05));
          setTimeout(done, 4000);
        });
        const x = (i % cols) * cw;
        const y = Math.floor(i / cols) * ch;
        try { ctx.drawImage(v, x, y, cw, ch); } catch (e) { /* keep going */ }
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(x + 4, y + 4, 54, 18);
        ctx.fillStyle = '#0f0';
        ctx.font = '12px monospace';
        ctx.fillText(t.toFixed(2) + 's', x + 8, y + 17);
        ctx.fillStyle = '#111';
      }

      if (objUrl) URL.revokeObjectURL(objUrl);
      if (restore) restore();
      return {
        dataUrl: canvas.toDataURL('image/png'),
        cols, rows, times,
        duration: dur,
        videoWidth: v.videoWidth, videoHeight: v.videoHeight,
        title: document.title,
        mode: canDrawLive ? 'live-element' : 'blob-refetch',
      };
    }, [frames, selector || null, Array.isArray(at) ? at : null]);
  },

  /**
   * Structured harvest: scroll a feed and pull one RECORD per row, not just a
   * link. This is what makes market research possible — title + views + date +
   * duration in one pass, from any site, using the logged-in session.
   */
  async harvestTable({ rowSelector, fields, maxScrolls = 15, limit = 500, tabId }) {
    const id = await activeTabId(tabId);
    return inPage(id, async (rowSel, fieldMap, maxScroll, cap) => {
      const readField = (row, spec) => {
        // spec: string (CSS, textContent) | {sel, attr} | {attr} for the row itself
        let el = row, attr = 'text';
        if (typeof spec === 'string') { el = row.querySelector(spec) || null; }
        else if (spec && typeof spec === 'object') {
          el = spec.sel ? row.querySelector(spec.sel) : row;
          attr = spec.attr || 'text';
        }
        if (!el) return null;
        if (attr === 'text') return (el.textContent || '').replace(/\s+/g, ' ').trim() || null;
        if (attr === 'html') return el.innerHTML;
        return el.getAttribute(attr) ?? el[attr] ?? null;
      };

      // Field values arrive as display strings ("1.4M", "382.9k Views",
       // "12:34", "4 years ago"). Coerce the common ones so results are
       // sortable without hand-parsing every time.
      const coerce = (name, raw) => {
        if (raw == null) return null;
        const s = String(raw).trim();
        if (/view|count|likes?$/i.test(name)) {
          const m = s.replace(/,/g, '').match(/([\d.]+)\s*([kmb])?/i);
          if (m) {
            const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1;
            return Math.round(parseFloat(m[1]) * mult);
          }
        }
        if (/duration|length|time$/i.test(name)) {
          const p = s.match(/(\d+):(\d+)(?::(\d+))?/);
          if (p) return p[3] ? (+p[1]) * 3600 + (+p[2]) * 60 + (+p[3]) : (+p[1]) * 60 + (+p[2]);
        }
        if (/date|ago|uploaded|published/i.test(name)) {
          const r = s.match(/(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/i);
          if (r) {
            const per = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000 };
            return new Date(Date.now() - (+r[1]) * per[r[2].toLowerCase()] * 1000).toISOString().slice(0, 10);
          }
        }
        return s;
      };

      const out = new Map();          // dedup key -> record
      const collect = () => {
        for (const row of document.querySelectorAll(rowSel)) {
          if (out.size >= cap) return;
          const rec = {};
          for (const [name, spec] of Object.entries(fieldMap)) rec[name] = coerce(name, readField(row, spec));
          // dedupe on the first non-null field (usually a link or title)
          const key = JSON.stringify(Object.values(rec).slice(0, 2));
          if (key !== '[null,null]' && !out.has(key)) out.set(key, rec);
        }
      };

      collect();
      let scrolls = 0, stagnant = 0;
      while (scrolls < maxScroll && stagnant < 3 && out.size < cap) {
        const before = out.size;
        window.scrollBy(0, window.innerHeight * 0.9);
        await new Promise((r) => setTimeout(r, 1000));
        collect();
        scrolls++;
        stagnant = out.size === before ? stagnant + 1 : 0;
      }
      return { records: [...out.values()], scrolls, url: location.href, title: document.title };
    }, [rowSelector, fields || {}, maxScrolls, limit]);
  },

  /**
   * Probe a page's structure so you can WRITE a harvestTable call for a site
   * you've never scraped. Returns the most repeated element shapes.
   */
  async inspectRows({ tabId, hint }) {
    const id = await activeTabId(tabId);
    return inPage(id, (h) => {
      const counts = new Map();
      for (const el of document.querySelectorAll('article, li, [role="listitem"], div[class]')) {
        const cls = (el.className || '').toString().split(/\s+/).filter(Boolean).slice(0, 2).join('.');
        if (!cls) continue;
        const sel = el.tagName.toLowerCase() + (cls ? '.' + cls : '');
        const e = counts.get(sel) || { sel, n: 0, sample: null };
        e.n++;
        if (!e.sample && el.textContent.trim().length > 20) {
          e.sample = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 160);
        }
        counts.set(sel, e);
      }
      let rows = [...counts.values()].filter((r) => r.n >= 3 && r.sample);
      if (h) rows = rows.filter((r) => (r.sample || '').toLowerCase().includes(h.toLowerCase())) .concat(rows);
      rows.sort((a, b) => b.n - a.n);
      return { url: location.href, title: document.title, candidates: rows.slice(0, 12) };
    }, [hint || null]);
  },

  /**
   * Pull a timed transcript. Special-cases YouTube (reads the caption track
   * straight off the player response); falls back to any <track> element.
   */
  async transcript({ tabId, lang }) {
    const id = await activeTabId(tabId);
    return inPage(id, async (wantLang) => {
      // --- YouTube -------------------------------------------------------
      if (location.hostname.includes('youtube.com')) {
        let pr = window.ytInitialPlayerResponse;
        if (!pr) {
          const m = document.body.innerHTML.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;\s*(?:var|<\/script>)/s);
          if (m) { try { pr = JSON.parse(m[1]); } catch {} }
        }
        const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        if (!tracks || !tracks.length) return { __error: 'no caption track available for this video' };

        const pickTrack =
          (wantLang && tracks.find(t => (t.languageCode || '').startsWith(wantLang))) ||
          tracks.find(t => (t.languageCode || '').startsWith('en')) ||
          tracks[0];

        const res = await fetch(pickTrack.baseUrl + '&fmt=json3', { credentials: 'include' });
        const data = await res.json();
        const cues = (data.events || [])
          .filter(e => e.segs)
          .map(e => ({
            t: +(e.tStartMs / 1000).toFixed(2),
            text: e.segs.map(s => s.utf8).join('').replace(/\s+/g, ' ').trim(),
          }))
          .filter(c => c.text);

        const vid = pr?.videoDetails || {};
        return {
          source: 'youtube',
          title: vid.title,
          author: vid.author,
          durationSec: Number(vid.lengthSeconds) || null,
          language: pickTrack.languageCode,
          autoGenerated: (pickTrack.kind === 'asr'),
          cueCount: cues.length,
          cues,
        };
      }

      // --- generic <track> ----------------------------------------------
      const tr = document.querySelector('track[kind="captions"], track[kind="subtitles"]');
      if (tr?.src) {
        const vtt = await (await fetch(tr.src, { credentials: 'include' })).text();
        const cues = [];
        for (const block of vtt.split(/\r?\n\r?\n/)) {
          const m = block.match(/(\d+:)?(\d+):(\d+)[.,](\d+)\s*-->/);
          if (!m) continue;
          const t = (+(m[1] || '0:').slice(0, -1)) * 3600 + (+m[2]) * 60 + (+m[3]);
          const text = block.split(/\r?\n/).slice(1).join(' ').replace(/<[^>]+>/g, '').trim();
          if (text) cues.push({ t, text });
        }
        return { source: 'vtt', title: document.title, cueCount: cues.length, cues };
      }

      return { __error: 'no transcript/caption track found on this page' };
    }, [lang || null]);
  },
};

// -------------------------------------------------------------- the poll loop

async function tick() {
  if (running) return;
  running = true;
  try {
    const r = await bridgeFetch('/poll', { cache: 'no-store' });
    const { commands } = await r.json();
    for (const cmd of commands) {
      let ok = true, payload;
      try {
        const fn = ops[cmd.op];
        if (!fn) throw new Error(`unknown op ${cmd.op}`);
        payload = await fn(cmd.args || {});
        if (payload && payload.__error) { ok = false; payload = { message: payload.__error }; }
      } catch (e) {
        ok = false;
        payload = { message: e.message };
      }
      await bridgeFetch('/result', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: cmd.id, ok, payload }),
      }).catch(() => {});
    }
  } catch {
    // Bridge not running — stay quiet, try again next tick.
  } finally {
    running = false;
  }
}

// Clicking the toolbar icon opens the side panel.
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});

setInterval(tick, POLL_MS);
chrome.alarms.create('keepalive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener(tick);
chrome.runtime.onStartup.addListener(tick);
chrome.runtime.onInstalled.addListener(tick);
tick();
