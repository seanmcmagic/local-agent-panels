# Claude Browser Agent

An autonomous Claude agent that drives **your real, logged-in Chrome** — not a headless copy of
it. Because it runs in your actual session, it works on the sites that defeat headless tooling:
Cloudflare challenges, login walls, paywalled dashboards.

Runs on **your own Claude subscription** via the Claude Code CLI. No API keys, nothing leaves
localhost except the pages you point it at.

Sibling of [Claude Blender Agent](../claude-blender-agent) and
[Claude Unity Agent](../claude-unity-agent); all three share
[Claude Agent Bridge](../claude-agent-bridge).

## What it can do

| | |
|---|---|
| **Watch video** | `web_transcript` returns timed captions **and** a storyboard contact sheet — it reads what was said *and* sees what was shown |
| **Judge many clips at once** | `web_contact_sheet_batch` — up to 25 urls, one sheet each |
| **See a page** | `web_screenshot`, viewport or `fullPage:true` (scrolls and stitches) |
| **Harvest a feed** | `web_inspect_rows` finds the row shape, `web_harvest_table` returns records with numbers coerced (`"1.4M"` → `1400000`) |
| **Act** | `web_click` (selector *or* visible text), `web_fill`, `web_type` (real per-key events) |
| **Download** | `web_download` uses the logged-in session, so auth-gated files work |
| **Demonstrate once, replay** | `web_record_actions` captures your real clicks as a JSON trace; `web_replay_actions` re-runs it, trying several selectors per step so it survives a reskin |

## Install

**1. Start the bridge** (shared — skip if it's already running for another panel):

```sh
node ../claude-agent-bridge/server.mjs
```

**2. Load the extension** — `chrome://extensions` → enable **Developer mode** →
**Load unpacked** → select the `extension/` folder.

Open the side panel and ask it something about the page you're on.

> Requires the [Claude Code CLI](https://claude.com/code) on your PATH, signed in once.

## One mode only

This build spawns **its own scoped agent** through the bridge's `/chat`. The original rig also
had an "Attached" mode that mirrored a ComfyUI panel session over `ws://127.0.0.1:9182` — that,
and only that, was the ComfyUI coupling, so this build drops it. No pairing token, no
tab-mirror protocol, no second bridge.

It talks to the shared bridge on **port 8791**. Change it in `background.js` and
`sidepanel.js` if you run the bridge elsewhere.

## Security

This executes JavaScript in pages where you are **logged in**. Treat that seriously.

- **Auth.** The bridge requires a `chrome-extension://` origin *and* a token minted at startup.
  Page JS cannot forge `Origin` (it's a forbidden header name), so a random site cannot reach
  the bridge. A localhost-only check is **not** sufficient on its own — the browser making a
  page's request is also on localhost.
- **Site allowlist.** `WEBRIG_SITES="civitai.com,youtube.com"` restricts the agent to those
  domains and their subdomains. Unset means open. `chrome://`, `chrome-extension://`,
  `devtools://` and `view-source:` are always refused.
- **Action confirmation.** Clicks on high-risk labels (buy, delete, publish, send, submit…)
  and form submissions are refused until the agent asks you in chat and you approve. Disable
  with `WEBRIG_CONFIRM=off`.
- **Prompt injection is a real risk.** Page content can contain text aimed at the agent. The
  allowlist is your main defence — narrow it for unattended runs.

## Known limitations

Honest list. All found by running it.

- **SPA selectors are ephemeral.** Frameworks destroy elements on focus or route change, so a
  selector that resolved a minute ago can be gone. Replay tries several candidates per step
  (test-id → id → aria-label → name → visible text → CSS path) and reports which matched.
- **`web_eval` cannot evaluate strings on Trusted-Types sites** (YouTube, most Google
  properties, many banks). It retries in the ISOLATED world — DOM queries work there, page JS
  globals do not — and tells you when it fell back.
- **Contact sheets need the tab in the foreground.** Chrome throttles background tabs so hard
  that `<video>` will not render frames.
- **`captureVisibleTab` is rate-limited** to ~2 calls/sec per Chrome process, so a full-page
  stitch takes a few seconds.
- **The action recorder captures everything you do while it runs**, including private pages. A
  banner stays on screen for that reason. Password, card, CVV and token fields are recorded
  redacted with no value.
- **One agent should drive the browser at a time**, and tools should be given an explicit
  `tabId`. Focus-stealing operations will otherwise interrupt another run — or you.

## Distribution note

Not on the Chrome Web Store and not intended to be: an extension requesting `<all_urls>` that
pairs with a local helper process is a poor fit for that review process. Load it unpacked, or
self-host a `.crx` with an `update_url`.

MIT.
