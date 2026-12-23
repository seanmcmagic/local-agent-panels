# agent-core: shared pieces for every panel

The parts of an agent panel that don't depend on the app. Today the three.js panel uses them. Blender, Unity
and Unreal will port them in that order. Nothing app-specific goes here.

| File | What |
|---|---|
| `compact.mjs` | context presets, the working budget, the 75% trigger, the compacted history, the plain-words notice (JS, no dependencies) |
| `prompts.json` | every sentence the model or user sees from this, so Python and C# panels say exactly the same |
| `attachments.py` | pictures attached to a prompt for the Python panels (Blender, Unreal): the tray, the limits (4 per message, 20 MB, shrunk to 1024 px), the OpenAI `image_url` parts marked as reference, the "this model does not take pictures" sentence. Same rules as `threejs/js/attachments.js` and Unity's `Attachments.cs`; keep the three in step |
| `clipboard-image.ps1` | the clipboard's picture to a PNG file, a picture file onto the clipboard, and shrink. Editor UI toolkits read only text from the clipboard, so Blender, Unity and Unreal run this with Windows PowerShell (Windows only; elsewhere the attach button, drop and a pasted path still work). Test: `python attachments_test.py --clipboard` |

**Read `LESSONS.md` first:** what broke in long local-model builds and what fixed it (cut-off replies, error loops, an
unticked progress note, the game covering the panel, GPU spill).

## How a panel plugs in

1. **Budget.** Let the user pick a preset (Small 32K, Medium 64K default, Large 128K, Max = the server's window).
   `contextBudget(preset, serverCtx)` gives the working budget, never more than the server was started with.
   The panel cannot resize the server's context; that is the model-picker / auto-fit work, which comes later.
   **With a tuned profile picked, the profile's numbers win.** `model-profiles.json` → `presets_tokens` (32K / 64K /
   128K) are the sizes its tok/s and VRAM figures were measured at, so overwrite `PRESETS[].tokens` with them (all but
   `max`) before calling `contextBudget`. `PRESETS` in compact.* stays the fallback for a model with no profile.
   three.js does this in `app.js` `loadProfiles()`.
2. **Progress note.** Give the model a `progress` tool that replaces the note's whole text, and add
   `prompts.json.progress_rule` to the system prompt. The panel keeps the note (and saves it as
   `progress.md` with run results).
3. **Compaction.** After each model reply, take `usage.prompt_tokens + usage.completion_tokens`. If
   `shouldCompact(used, budget)` (75%), replace the history with `compactMessages({system, request, progress,
   state, recent, text})`. `state` is a short app summary (scene graph, object names), and `recent` holds the
   last 3 tool results as strings. Show `compactNotice(progress)` to the user and keep going in the same run.
4. **New session.** A "continue in a new session" action builds the same messages with `kind: 'continue'`
   on a fresh chat (scene kept), for when the user would rather start clean.
5. **Log it.** Record each compaction in the run log: the round, tokens before, messages before and after.

Porting: `compact.mjs` is about 80 lines of plain logic. A Python or C# port should read `prompts.json` rather
than copy the strings.

## Ports

- **Blender** (2026-12-19): uses the shared Python port `compact.py` and this `prompts.json` through a thin
  `blender/addon_local/mcp_panel_local/agent_core.py`. The install script copies both into the add-on. Its loop
  (`agent.py`) has lessons 1-4 and 7. Offline test against a scripted model: `blender/addon_local/tools/loop_test.py`.
- **Python port** (`compact.py`, 2026-12-19): `compact.mjs` in Python (presets, `context_budget`, `should_compact`,
  `reply_limit`, `stage_count`, `stage_stall`, `stall_vars`, `compact_messages`, `compact_notice`, `CUTOFF_RX`), standard library only. Used by Blender
  and Unreal. Keep it in step with `compact.mjs`.
- **Unreal** (`unreal/LocalAgentPanel/Content/Python/local_agent_panel.py`, 2026-12-19): lessons 1, 2, 3 and 7, plus a
  200-round cap. It ships a synced copy of `compact.py` + `prompts.json` (`unreal/tools/sync_agent_core.py`), because an
  installed plugin can't see the repo. `unreal/tests/agent_loop_test.py` (headless, scripted model) fails if the copy drifts.
  Lesson 6 for every panel's tests: `unreal/tests/gpu_run.sh` gives the GPU lock back even when the run is hard-killed.
- Stage-stall guard (LESSONS.md #10): `stage_stall(progress, guard, round)` / `stageStall(...)` returns ok / warn / stop
  (25 / 50 rounds with no new `[x]`); sentences `stage_stall` (to the model) and `stage_stall_notice` (to the user).
- Loop sentences added to `prompts.json` for every panel: `split_rule`, `cutoff`, `cutoff_notice`, `same_error`,
  `stuck_notice`, `progress_reminder`, `progress_refresh` (same wording as the three.js panel's agent.js).

## Cloud consent card (any panel with a cloud or keyed backend)

Shown **once per provider**, the first time the user switches to a cloud backend (Claude via Claude Code, an
OpenAI-compatible endpoint with a key, ...). Local backends never show it.

- **Text:** the `consent_*` keys in `prompts.json`, in this order: `consent_title`, `consent_data`, `consent_cost`,
  `consent_quality` (`{results_link}` = `consent_results_link`, linked to the results page once it exists),
  `consent_local`, then the buttons `consent_use` / `consent_stay`, and `consent_change` as small print.
  Use `consent_cost_plan` instead of `consent_cost` for a subscription (e.g. Claude Code on the user's plan), where
  there is no per-build charge. Until the results page exists, show `{results_link}` as plain words.
  Fill `{provider}` with the provider's plain name ("Claude") and `{cost}` with a rough estimate or "a few cents to a
  dollar, depending on the build".
- **Buttons:** "Use {provider}" switches and remembers; "Stay local" keeps or returns to the local backend and
  remembers. Either choice can be changed in the panel's settings, which shows the card again.
- **Stored per provider:** `{ "provider": "claude", "choice": "use" | "stay", "at": "<ISO time>" }` in the panel's own
  settings (never in the repo).
- **Results file:** every run on a cloud backend writes that record as `consent` in its results JSON. A run with no
  record means nobody consented, which is a bug.
- **Rules:** the card informs and asks, nothing else. Never add prompt tricks or rewording meant to get a cloud
  model past its own refusals. When one declines or renames something, record it plainly in the results
  (`refused` / `renamed` with the model's own words).
