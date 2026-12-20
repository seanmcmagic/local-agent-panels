# Claude Agent Bridge

One small local server that gives an autonomous Claude agent to **Chrome, Blender and Unity** —
each independent, each with its own tools, all on **your own Claude subscription** via the
Claude Code CLI. No API keys, no account, nothing leaves localhost.

**Zero dependencies.** One file, Node 18+.

```
                      ┌─ Chrome extension   (web_*      — your real logged-in browser)
agent ── bridge ──────┼─ Blender addon      (bpy        — your live scene)
                      └─ Unity Editor       (unity_*    — your open project)
```

## Why a bridge instead of three tools

Each panel spawns **its own agent** with its own tool allowlist and its own brief. That means:

- **They don't depend on each other.** Closing ComfyUI doesn't kill the Blender agent. Closing
  Blender doesn't kill Unity.
- **They can't blunder into each other's tools.** The Blender agent has no browser tools; the
  Unity agent can't touch your ComfyUI graph.
- **They share one command bus, namespaced by client** — so Chrome and Unity long-polling the
  same endpoint never swallow each other's commands. (They did, once. That bug surfaced as a
  silent timeout, not an error, which is why the namespacing exists.)

## Install

```sh
node server.mjs
```

That's it. It prints a token on first run and writes `.token` beside itself.

Then install whichever clients you want:

| Client | Install |
|---|---|
| **Chrome** | `chrome://extensions` → Developer mode → Load unpacked → the `extension/` folder |
| **Blender** | Preferences → Add-ons → Install from Disk → `claude_panel.py`, then **N → Claude** |
| **Unity** | Copy `Assets/ClaudePanel/` into your project → **Window → Claude Panel** |

> Requires the [Claude Code CLI](https://claude.com/code) on your PATH, signed in once
> (`claude`). The bridge shells out to it; your subscription does the thinking.

## Hosts

A "host" is a profile: an MCP config, a tool allowlist, a working directory and a brief.
Adding a new application means adding an entry to `HOSTS` — not new architecture.

| Host | Tools | Working dir |
|---|---|---|
| `browser` | `web_*` + WebSearch/Fetch/Read/Write/Skill | `WEBRIG_RESEARCH` |
| `blender` | `mcp__blender-mcp__*` | `WEBRIG_OUT` |
| `unity` | `unity_*` + Read/Write/Edit/Glob/Grep | `WEBRIG_UNITY_PROJECT` |

## Configuration

All optional.

| Env var | Default | Effect |
|---|---|---|
| `WEBRIG_PORT` | `8791` | Port |
| `WEBRIG_TIMEOUT` | `120000` | Per-command timeout (ms) |
| `WEBRIG_SITES` | *(open)* | Comma-separated domain allowlist for the browser host |
| `WEBRIG_CONFIRM` | on | Action confirmations on risky clicks / form submits |
| `WEBRIG_EXTENSION_ID` | — | Pin the bridge to one Chrome extension id |
| `WEBRIG_UNITY_PROJECT` | bridge dir | The Unity project the `unity` host works in |
| `WEBRIG_OUT` / `WEBRIG_RESEARCH` | `../out`, `../research` | Where captures and notes land |
| `WEBRIG_OPERATOR` | — | One line about who runs this, injected into every brief |

### Content limits

The agent's brief always carries absolute limits that no setting changes: nothing sexual involving minors or anyone depicted as underage, no sexual deepfakes of real
identifiable people, nothing depicting real non-consensual acts.

## Security

The agent executes code in applications where you are logged in and holds your files. Treat
that seriously.

- **Auth.** A `chrome-extension://` origin **and** a token minted at startup. Page JS cannot
  forge `Origin` (it's a forbidden header name), so a random website cannot reach the bridge.
  A localhost-only check is **not** sufficient on its own — the browser making a page's request
  is also on localhost.
- **`--strict-mcp-config`** is passed at both spawn sites. Without it, a spawned agent inherits
  every globally-configured MCP server from `~/.claude.json` — including, in one observed case,
  a second browser driver that was signed out, silently defeating the entire point.
- **Windows argument quoting.** Node joins `shell: true` args with spaces and does not quote
  them, and `cmd.exe` acts on `< > | & ^` even inside quotes. Args are quoted explicitly; a
  brief containing `retopo -> UV unwrap` once died with `unknown option '->'`.
- **Prompt injection is real.** Page and file content can contain text aimed at the agent.
  Narrow `WEBRIG_SITES` for unattended runs.

## Known limitations

- **No conversation continuity** — each message spawns a fresh agent session.
- **No interrupt that reaches the agent.** Stopping halts the stream; the CLI process runs on.
- **Unity throttles its editor loop in the background**, so an unfocused editor answers slowly.
  A 45-second watchdog recovers stalled polls rather than wedging.
- Young software, exercised on one machine.

MIT.
