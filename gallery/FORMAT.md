# Build card format (`local-agent-panels/build-card@1`)

Each build in the gallery is one folder under `gallery/builds/`, named `<date>-<engine>-<title>` (lower case,
dashes). The panels' **Share this build** button writes exactly this folder; you can also write one by hand.

```
gallery/builds/2026-12-20-three-js-lighthouse-island-at-sunset/
  card.json        required: the card below
  picture.jpg      required: the finished build, the engine's viewport only (no panel, no desktop), at most 1.5 MB
  clip.mp4         optional: a short real-speed clip, at most 6 MB
  run-log.json     optional: the full run (requests, model rounds, tool calls), only if you ticked the box
```

## card.json

| Field | Type | What |
|---|---|---|
| `format` | string | always `local-agent-panels/build-card@1` |
| `title` | string, ≤ 80 | a short name for the build |
| `prompt` | string | what you typed (paths, keys and your user name are replaced by `<path>`, `<key>`, `<name>`) |
| `date` | `YYYY-MM-DD` | the day it was built |
| `engine` | `{ name, version }` | `three.js` / `Blender` / `Unity` / `Unreal`, and its version (`r187`, `5.3.1`, `6000.7.1f1 URP`) |
| `panel` | `{ name, version }` | which panel and its version |
| `model` | `{ name, where, provider, settings }` | `where` is `local` or `cloud`. `provider`: LM Studio, Ollama, llama.cpp-compatible server, or the cloud company. `settings`: any of `context`, `thinking`, `temperature`, `preset`, `reasoning` |
| `numbers` | object | measured, never estimated: `rounds`, `seconds` (send to done), `tool_calls`, `errors`, `fixes` (a failed tool call later redone without error), `guides_read`, `objects` |
| `hardware` | `{ gpu, vram_gb, ram_gb }` | **local runs only**. Left out for cloud runs |
| `credits` | `[{ what, license, source }]` | every asset that isn't the model's own (HDRIs, textures, models, fonts), with its licence |
| `notes` | string, ≤ 400 | optional: how it was measured, anything odd about the run |
| `critique` | object, optional | a friendly review by another model, added only when the builder ticks *include the critique*: `worked` (2-3), `next` (1-2), `guide` (one line), or `raw` when the reply had no shape; `reviewer` `{ model, where }`; `date`. No scores |
| `files` | `{ picture, clip, run_log }` | the file names in the folder |
| `approved` | boolean | `false` until a maintainer approves it (see below). Only approved builds show in the public lists |

Nothing else goes in a card. The panels build it from this list only, so a setting, a server address or a key
can't slip in, and refuse to write it if a leak check still finds a machine path, an API key or your user name.

## Rules for the public gallery

- **Every entry is approved by the maintainer** before it is public. Until then `gallery/README.md` and
  `gallery/index.html` leave it out (they only count it); the maintainer reviews it in `gallery/review.local.html`,
  which is never committed.
- **No likeness of real, identifiable people.** No minors. Nothing sexual.
- **Credit the model** (the card does) **and every asset** with its licence. Assets must allow redistribution of
  a screenshot or clip.
- **Real numbers only**: what the panel measured on that run. A picture and its numbers come from the same run.

## Regenerating the lists

`node gallery/build.mjs` checks every folder (fields, file sizes, the leak check) and rewrites `gallery/README.md`
and `gallery/index.html` (approved builds, grouped by engine and then by model) and `gallery/review.local.html`
(every build). No dependencies. `--check` only checks.
