# Running these panels on a local model

What we learned getting local models to build scenes and small games inside three.js, Blender, Unity and Unreal.
Read this before your first long build; it will save you the evenings it cost us.

**Where the numbers come from.** One machine: NVIDIA RTX 5080 16 GB, Intel i9-13900K, 64 GB DDR4, Windows 11.
The model ran on the same card as the app. Every number below is marked MEASURED (counted on that machine) or
INFERRED (our best explanation, not proven). A number from a different card, context size or prompt is not your
number. Full speed tables: [BENCHMARKS.md](../BENCHMARKS.md). Full fix records: [LESSONS.md](../shared/agent-core/LESSONS.md).

---

## 1. Pick a model

Any model that does **tool calling** on an **OpenAI-compatible `/v1/chat/completions` endpoint** works with every
panel. In order of what worked for us:

| Size of your card | Try | Why |
|---|---|---|
| 16 GB | **Qwen4-35B-A3B** (mixture of experts, 3B active), an IQ3_XXS-class quant | Fast enough for agent loops (MEASURED 146-284 tok/s median inside real builds, 330-452 on a bare server) and holds a long context. It built the lighthouse brief in Blender and Unity, and three of four stages in Unreal |
| 16 GB | **Qwen 3.8 27B** (dense), IQ3_XXS, context ≤ ~112K | Slower (MEASURED 58-73 tok/s), more careful. At 128K on 16 GB it spills out of VRAM and drops to 16-26 tok/s |
| 24 GB + | The same models at a higher-bit quant, or a larger dense model | We did not test this. INFERRED: fewer malformed tool calls |
| under 12 GB | A smaller tool-calling model, short context (16-32K), small staged briefs | Not tested here. Expect more retries; the guards below matter more |

The model in our demos is a community abliterated quant of Qwen4-35B-A3B
([SC117/Qwen4-35B-A3B-abliterated-GSQ-RCO-GGUF](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-GSQ-RCO-GGUF),
Apache-2.0, from [ISTA-DASLab's GSQ-RCO quant](https://huggingface.co/ISTA-DASLab/Qwen4-35B-A3B-GSQ-RCO-GGUF) of
[Qwen/Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)). The base quant should behave the same for building
scenes; we did not compare them.

**Servers.** [llama.cpp](https://github.com/ggml-org/llama.cpp)'s `llama-server` (`--jinja` turns on tool calling),
[Strata](https://github.com/Niko1221/Strata) (what we ran Qwen 4 on), LM Studio, vLLM and Ollama's `/v1` all speak the
same API. Every panel defaults to `http://127.0.0.1:8080/v1`, which is also llama-server's default port.

```sh
llama-server -m your-model.gguf --port 8080 --jinja -c 65536
```

## 2. Settings that matter

- **Context: 32K-64K is plenty.** The panels compact the history at 75% of the budget and keep a progress note, so a
  long build doesn't need a huge window. Presets: Small 32K, Medium 64K (default), Large 128K.
- **Output limit: about 12K tokens**, never more than the room left in the context. A 4K limit cut a long script in
  half and killed the run (LESSONS #1).
- **Thinking off** for tool loops (`enable_thinking: false` where the template supports it). Faster, and we saw no
  quality loss on build tasks (INFERRED, not A/B tested).
- **Leave VRAM for the app.** Budget about 1.5 GB for the viewport. Software rendering (three.js headless), batch mode
  (Unity) or the commandlet route (Unreal) keep the GPU for the model.
- **One model per GPU.** A second warm model on the same card cut a 27B from ~104 to 26 tok/s (MEASURED).
- **Close browser windows while measuring.** Visible Chrome windows took Qwen 4 from ~217 to 20-33 tok/s (MEASURED).

## 3. The lighthouse test (2026-12-19)

Every panel got the same brief: *"Make a small island with a lighthouse at sunset."* (staged versions split it into
island, lighthouse, dock and boat, sunset). Model: Qwen4-35B-A3B abliterated IQ3_XXS on Strata 0.1.85, same RTX 5080.

| Panel | Setup | Rounds | Time | Decode tok/s | Result |
|---|---|---|---|---|---|
| Blender 5.3 | Medium 64K, run 1 | 17 | 32 s | 210 median (163-297) | 13 objects, 4 errors it fixed itself. Sky drawn in screen space, camera cropped the lantern: both now flagged (1eae591) |
| Blender 5.3 | Medium 64K, run 2, staged | 42 | 160 s | | 36 objects, 1 error, 7 of 8 stages ticked. Ocean "dark blue" in its summary, purple in the render |
| Unity 6000.5 | 32K, batch mode with graphics | 26 | 108 s | 184 median (71-222) | 5/5 stages. Sea plane became a 120 x 10 m strip (Plane is XZ, fixed in cf9feb6) |
| Blender 5.3 | Medium 64K, with the fixes (1eae591, de821fb, skills) | 27 | 50 s | 254 median | 24 objects, 2 errors, 7/7 stages, read 4 guides, Sky Texture, camera framed the whole lighthouse, shading never changed. The sea plane's edge showed |
| Unity 6000.7.1 LTS | 32K, with the fixes (cf9feb6, 4e0ccd8, 60ab757) | 19 | 42 s | 284 median (208-330) | 5/5 stages, 0 console errors, sea square; only 4 looks, and the palms came out as bare trunks |
| Unity 6000.6.8 | 32K, with the fixes (cf9feb6, 4e0ccd8) | 59 | 127 s | 225 median | 5/5 stages, 0 console errors; the sea square this time; the stall guard warned once at round 56 |
| Unity 6000.5 | 16K, forced compaction | 54 | 170 s | 208 median (92-268) | 5/5 stages, 2 compactions, 1 console error (`renderer.material`) |
| Unreal 5.9 | 9K budget, headless rendering | 200 (cap) | 652 s | 219 median (184-281) | Stages 1-3 right by round 48; stuck 150 rounds on the sunset behind a sky sphere; final frame black |
| Unreal 5.9 | same, with the fixes (fc1da59, dcc2b6e) | 108 (guard stop) | 276 s | 257 median (211-314) | No sky sphere; island, lighthouse, dock and boat lit in the final frame. The guard stopped the unfinished sunset stage and asked. VRAM peak 15.3 of 16.3 GB, no spill |

three.js, same one-sentence brief on three models (64K budget, 30-round cap, thinking off, software WebGL):

| Model | Rounds | Time | Decode tok/s (median) | Result |
|---|---|---|---|---|
| Qwen4-35B-A3B abliterated IQ3_XXS (Strata) | 17 | 49 s (67 s clip) | 146 | 26 objects, 0 errors, 7/7 stages. Strong sunset, frame mostly orange |
| Qwen4-35B-A3B abliterated IQ3_XXS (Strata), 2026-12-20, three runs | 19 / **12** / 18 | 53 s / **27 s** / 43 s | 169 / 206 / 167 | All 0 errors. Run 2 is the README demo clip: 41 objects, full island, lamp lit, a faint dark strip right of the island. Run 1: small island, the sea plane's edge showed. Run 3: orange fog washed out the scene |
| Mistral 5 Nano 95B-A7B uncensored MXFP4 (Strata fork, ~80% of experts in RAM) | 30 (the cap) | 474 s | 34 | 55 objects, 0 errors, the most finished-looking scene; needed every round |
| Muse Glimmer 1.5 30B uncensored IQ3_XXS (llama.cpp) | 16 | 250 s | 61 | 66 objects, 1 error. Wrapped the scene in a 1,386 m sky sphere, so the final auto-framed render was one coloured disc (fixed in 6987353, not yet re-run) |

"Time" for the Qwen rows is from pressing send to the model's last reply; each clip adds a few seconds of typing
before and a slow orbit after.

Unreal VRAM (MEASURED): 2.3 GB before the model, 13.5 GB with it loaded, 14.2 GB peak with the editor rendering
offscreen, of 16.3 GB. No spill.

What this says: a 35B-A3B local model builds a recognisable scene in 30 s to 3 minutes in Blender and Unity, and got
Unreal's first three stages right in about 2 minutes. Where it fails, it fails the same few ways: wrong axis conventions, skies, cameras, and getting stuck on one stage. Those are what
the panels now check for.

## 4. What the panels do so a local model finishes

These are in [`shared/agent-core/`](../shared/agent-core/) and used by every panel. Each has a full record in LESSONS.md.

| Guard | What it stops | Record |
|---|---|---|
| Output limit follows the budget; a cut-off reply is recoverable ("split the code, keep going", max 3) | A 500 from half a tool call ending the run | #1 |
| Repeat-error guard: from the 2nd identical error, "don't resend it"; stop at 6 | 24 identical failing calls in a row | #2 |
| Progress note with stages; reminder every 6 rounds; refresh before compacting | "Stage 1 of 9" after every compaction | #3 |
| Stage-stall guard: warn after 25 rounds on one stage, stop after 50 and ask you | 150 rounds of *different* mistakes on one stage | #10 |
| `look` says where its camera is, warns on black or flat frames and a camera inside a mesh | A model "fixing" a material it can't see | #11 |
| The game's UI stays inside the viewport | A game-over screen covering the chat | #4 |

## 5. What helped the model most

- **Stage the brief.** One stage at a time with a `look` after each. The progress note, compaction and the stage guards
  all work per stage (INFERRED that staging itself helps; we did not A/B it).
- **Short guides loaded on demand**, with only a one-line index in the system prompt (330 tokens for 34 guides in
  three.js). The model asks for the camera or sky guide when it needs it.
- **The official API docs behind a search tool** that returns one trimmed page, not the whole reference.
- **Tool descriptions that state the engine's conventions** ("Unity's Plane is 10 x 10 m in XZ; scale x and z").
  Unity's plane and material hints went there for that reason (offline check 5/5; live re-test pending).
- **Let it play its own game**, with game time frozen while it thinks (three.js `game live` / `act`).
- **Checks after every script**, not trust in the summary: the model's own "verified" was wrong in Blender, Unity
  and Unreal alike.

## 6. Guides you can reuse

- [`docs/skills/game-break-tests`](skills/game-break-tests/SKILL.md): the bugs that ship in browser games (speed
  banking against walls, seams, tunnelling, NaN, frame-rate-dependent physics, pools at 10x, year-old saves) as
  do / measure / pass tests, plus a playtest that survives level edits.
- [`docs/skills/first-minute-onboarding`](skills/first-minute-onboarding/SKILL.md): make a game teach itself in the
  first minute, and test it with a silent observer.
- Blender: 9 tested guides in [`blender/addon_local/mcp_panel_local/skills/`](../blender/addon_local/mcp_panel_local/skills/)
  (sky and world, camera framing, materials, modelling, lighting, scale, GLB export for three.js, a full scene).
- three.js: the panel's own guides plus CloudAI-X's three.js skills (MIT) and fifteen game-design guides from
  awesome-gamedev-agent-skills (Apache-2.0, NOTICE kept) in [`threejs/skills/`](../threejs/skills/).

All of them are plain Markdown with a short front matter, so they work as Claude Code skills or as files a local
agent reads with a `skill` tool.

## Glossary

- **Strata**: an OpenAI-compatible local inference server ([github.com/Niko1221/Strata](https://github.com/Niko1221/Strata)).
- **Qwen 4 SC117**: SC117's abliterated GSQ-RCO IQ3_XXS quant of Qwen4-35B-A3B (link above).
- **MoE / A3B**: mixture of experts with about 3B parameters active per token, which is why a 35B model is fast.
- **Abliterated / uncensored**: community builds with refusals removed. Not needed for anything in this repo.
- **Profile**: an entry in `shared/agent-core/model-profiles.json`: a model, its server flags, port and measured
  speed at each context size on our card. Optional; every panel also works with just a server URL.
- **Compaction**: replacing old turns with a short summary plus the progress note when the context fills up.
