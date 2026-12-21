---
name: humanoit-wizard
description: Character mode: Humanoit's New Human order for a new character: brief, body, head, hair, clothing, assemble, result, with a look-compare-adjust review after every part. Read first.
---
# New character: order of work (Humanoit's New Human workflow)

Humanoit's wizard builds a character as parts, each reviewed before the next, then assembled. Keep that order. The
wizard screen itself (its approvals, generated preview pictures and scans) belongs to the Humanoit editor and is not
driven from here: you do the same steps with the `character_*` tools and the user reviews in the chat.

1. **Brief.** `character_status` first. Write in your progress note, one line each: who this is (age band, build,
   masculine or feminine, mood), head, hair, clothes, realistic or anime. A named style comes from `character-styles`.
   One stage per part below.
2. **Body** before anything is worn (guide `humanoit-body`). Height, build, masculine/feminine and frame in ONE
   `character_shape` call, then contours. Body changes refit all clothes and hair, so they come first.
3. **Head** (guide `humanoit-face`): head shape, then eyes, nose, mouth, then skin. `view: "head"`.
4. **Hair** (guide `humanoit-hair`): the whole cut first, then colour.
5. **Clothing** (guide `humanoit-clothing`): one piece at a time, outer layer last, then colours.
6. **Assemble.** `character_look` `angle: "triptych"` full body, then `focus: "head"`. Check the parts still agree:
   neck join, collar against hair, hands and feet (guides `humanoit-hands`, `humanoit-feet`), posture.
7. **Result.** Say what you made in two sentences, name the weakest remaining detail, offer to bring it into the scene.

## Review loop, after every part (Humanoit's rule: look, compare, adjust)
- **Look**: the same view every time (same angle and focus), so pictures compare.
- **Compare** with the brief line for that part. Name the single biggest difference in plain words
  ("reads 25, brief says 45", "shoulders too narrow for the brief").
- **Adjust** one small batch for that difference only, then look again. At most three rounds per part; then tick the
  stage and note what is left.
- Verdict words: **rework** (a visible miss), **unverified** (not looked at), **pass** (looked, nothing to name).
  Never call a part done from numbers alone.
- One writer, one step at a time. Never repeat an edit you are unsure of: look first. Never save or open projects.

Adapted for this panel from Humanoit's own guide `skills/humanoit-wizard/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
