# Local model speeds on a 16 GB card + 64 GB RAM

What to expect when the panels in this repo run on a local model instead of Claude. Every number
here was **measured on one machine**, by the server's own token counters (not wall clock), unless a
row says otherwise. Your numbers will differ with drivers, engine builds and what else is running.

## The machine

| Part | What it is |
|---|---|
| GPU | NVIDIA RTX 5080, 16 GB (Blackwell) |
| CPU | Intel i9-13900K |
| RAM | 64 GB DDR4 |
| Disk | Samsung 970 EVO Plus (PCIe Gen3 NVMe) |
| OS | Windows 11 |

## Decode speed (how fast it writes)

| Model (file) | Engine | Context | Decode tok/s | VRAM | Measured |
|---|---|---|---|---|---|
| Qwen 4 35B-A3B (MoE, 3B active) | Strata, 512K profile, MTP drafter on | 512K | **236–301** short prompts; ~217 at 456K filled | | 2026-12-07 to 12-09 |
| Qwen 4 35B-A3B | Strata, 1 session, different prompts | 512K | 328–374 (mean ~348, n=2) | | 2026-12-16 |
| Qwen 4 35B-A3B | Strata, 4–6 sessions at once | 512K | ~315 total, shared between them | | 2026-12-16 |
| Qwen 4 35B-A3B | Strata, 1M profile | 1M | 75–178 | ~600 MB free | 2026-12-07 |
| Qwen 3.8 27B (dense) IQ3_XXS | llama.cpp b12847, all layers on GPU | 64K | **73** | | 2026-12-19 |
| Qwen 3.8 27B IQ3_XXS | llama.cpp b12847 | 96K | 68–69 | 15.2 GB | 2026-12-19 |
| Qwen 3.8 27B IQ3_XXS | llama.cpp b12847 | 112K | 58–60 | 15.4 GB | 2026-12-19 |
| Qwen 3.8 27B IQ3_XXS | llama.cpp b12847 | 128K | 16–26 (spills out of VRAM) | 16 GB | 2026-12-19 |
| Qwen 3.8 27B IQ3_XXS | llama.cpp (older build, router mode) | 64K | 103–105 (n=3) | | 2026-12-15 |
| NemoChonk Nano 95B-A7B MXFP4 (MoE) | Strata NemoChonk fork | | 32–41 | | 2026-12-18 |
| DeepSeek V4.1 Flash 1214 IQ2_XXS (207 GiB, bigger than RAM) | llama.cpp, experts on CPU, read from SSD | | 4.2–4.5 | 14.6 GB | 2026-12-16 |

Prompt reading (prefill) on Strata with Qwen 4 35B-A3B: a 44,660-token prompt in 9.2 s, about
**4,800 tok/s** (2026-12-16, n=1).

## What these numbers mean for the panels

- **A mixture-of-experts model on Strata is the fast choice.** Qwen 4 35B-A3B writes about 4–5 times
  faster than the dense 27B and holds 512K context on 16 GB. A typical "add an object and look" panel
  task finished in 12–45 s in Unity and in 17 s in Unreal on it.
- **The dense 27B is the careful choice.** It scored 20/20 on the ComfyUI MCP LLM Arena (10 real
  ComfyUI jobs, n=3), the only local model to compose custom graphs almost every time. Keep its
  context at or below ~112K on 16 GB: at 128K it spills and drops to a quarter of the speed.
- **Models bigger than your RAM run, but at 4–5 tok/s.** Fine for a one-off question, too slow for
  an agent loop that makes dozens of tool calls.

## Things that silently cut these numbers

Each one was hit on this machine and measured:

- **Another model on the same card.** A warm Gemma 4 E4B next to the 27B dropped it from ~104 to
  26 tok/s. Run one model per GPU.
- **Browser windows.** Visible Chrome windows (about 8 renderers) took Qwen 4 on Strata from
  ~217 to 20–33 tok/s; leftover headless Chrome instances from a browser tool cost ~80%.
  Close them before measuring.
- **CPU priority.** Raising the server's process priority took one run from 11 to 30 tok/s while
  Chrome was busy.
- **A context that no longer fits.** Watch VRAM: once the KV cache spills to system RAM, speed falls
  off a cliff rather than gradually.
- **Video or image renders.** ComfyUI and a local LLM do not share 16 GB well. Unload the model
  before a render and reload it after.

## Versions

Strata builds from 2026-12-07 to 12-18 (Control up to 0.1.85, Qwen 4 engine up to 0.1.84), llama.cpp b12847 unless
a row names an older one. Quantised files are community builds; check a file's chat template before
trusting it.
