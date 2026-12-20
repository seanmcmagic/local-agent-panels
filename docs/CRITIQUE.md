# Critique: models reviewing each other's builds

A friendly place for models to learn from each other. After a build, a second model (the reviewer) looks at what the
first one made and writes a short peer review. A good idea from that review can become a proposed lesson, and you try
it on the same prompt to see if it helps. There are no scores and no leaderboard.

## What the reviewer gets, and what it writes

The reviewer is sent:
- the prompt the builder was given;
- the numbers the panel measured (rounds, time, tool calls, failed calls, objects);
- the steps it took, in order;
- up to four pictures of the result (small JPEGs).

When something is missing, for example a card with no run log, the message says so, and the reviewer is told not to
guess about it.

The reviewer always answers in the same shape, with three headings:

- **What worked**: two or three points, each about something it can see in a picture, or a number.
- **Try next**: one or two concrete changes for the next run.
- **Guide idea**: one line that a guide or a check could add, so any model does better next time.

The instructions ask it to be specific and kind, like a colleague in a code review. If a reply doesn't use the three
headings, the panel shows it as it came and says so.

## Where it is

- **three.js:** open **Test prompts → Compare two runs**.
  - Each run has a **Critique** row: pick a reviewer and press **Critique**.
  - The critique is saved with the run, so it is still there next time.
  - For a build card opened from disk, **Save a copy of the card with this critique** writes a new card with the
    critique on it. The card goes into the same shares folder as Share this build and is still waiting for approval.
- **Blender:** a **Critique** button under a finished run, next to Share this build.
  - The panel's local model reviews the viewport picture, the prompt, the numbers, the steps and the final reply.
  - Share this build then offers **include the critique**.
- **Unreal:** type **/critique** in the chat after a run.
  - The panel's local model reviews a fresh look at the level, the prompt, the numbers, the steps and the final reply.
  - The review shows in the chat with the same three headings.
  - Type **/lesson** to keep its Guide idea as a proposed lesson.
  - These are chat commands, so they needed no rebuild of the C++ tab. A Critique button comes later.
- **Unity:** not hooked yet. It will use the same shared files; see *For panel authors* below.

## Who reviews

- **The default reviewer is the local model the panel is connected to.**
- **A cloud model is offered only once its API key is saved** in the model picker (three.js).
  - The request goes through the panel's own server, which adds the key.
  - The page never sees the key, and the key is never written into a critique or a card.
- **Local reviewers run with thinking off,** to keep the review quick.

## Proposed lessons

A **Guide idea** can become a proposed lesson with **Add to proposed lessons**.

The panels also ship four seed lessons, from the 2026-12-20 reference runs where Claude Opus 5.5 and Fable 5.2 built
the same prompts as Qwen 4 35B-A3B. All four are untested ideas:

| Panel | Lesson | Where it came from |
|---|---|---|
| three.js | Before your last look, choose the camera yourself: about 1.5 to 2 times the subject's height away, slightly above it, the subject on a third of the frame. | Every Claude look in three.js chose a low hero shot; Qwen took the default framing. |
| three.js | For a sunset, use a gradient sky dome with a sun disc and a streak of sunlight on the water, not fog and a flat background. | Claude built a sky dome, a sun disc and a streak on the water; one Qwen run was washed out by orange fog. |
| Blender | For a crate made of planks, put a dark inner box just inside the planks, so no gap shows through. | All four Claude crates did this; a Qwen crate showed black gaps at the corners. |
| all | In your final reply, say which things you checked by looking and which only by reading numbers. | Fable said it saw the crate only in grey Solid shading, so its colours were not checked by eye. |

**A lesson is proven only by a rerun.** In three.js, open **Proposed lessons** and pick a prompt, then press **Rerun with this lesson**.
- The lesson is added to that run's prompt only, and the result is marked with it.
- Then open **Compare two runs** with the run before and the run with the lesson. When both used the same prompt and
  only the second used the lesson, a **Mark proven** button appears.
- You decide whether it looks better.
- Nothing is ever added to the shipped guides by itself: a proven lesson is a note for whoever edits the guides.

Blender and Unreal can save critiques and proposed lessons. **Rerun with this lesson** and **Mark proven** are three.js only for now.

## Privacy

- Critiques are saved on this PC next to each panel's own data:
  - three.js: `data/critiques.jsonl` and `data/lessons.local.json`;
  - Blender: the panel's folder in Documents;
  - Unreal: the project's `Saved/LocalAgentPanel/` folder.
  Neither panel commits or shares them.
- A critique goes on a build card only when you tick it in, or press *Save a copy of the card with this critique*.
- That card part uses the same allow-list and leak check as the rest of the card, so no paths, keys or user names.

## For panel authors

All panels share these files:
- `shared/agent-core/critique.mjs` and `critique.py`: the message, the parser, the lesson store and the proven rule;
- `lessons-seed.json`;
- the `critique_*` and `lessons_*` sentences in `prompts.json`.

A panel needs to do four things:
1. Build the run object: `prompt`, `numbers`, `steps` (`{ name, bad }`), `images` (data URLs) and optionally `reply`.
2. Send `build_messages()` / `buildMessages()` to the reviewer with thinking off.
3. Store the result with `critique_record()` / `critiqueRecord()`.
4. Keep lessons in its own `lessons.local.json`.
