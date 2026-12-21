---
name: humanoit-smoothing
description: Character mode: fix a dent, hard step or uneven patch on the face: find the cause first (light, hair shadow, surface), then the smallest regional smoothing.
---
# Smoothing: fix the exact patch

Name the patch: which two structures it separates and viewer left or right. A cheek beside the mouth and the
underside of the chin can both look uneven in one picture.

## Find the cause before smoothing
| You see | Do |
| --- | --- |
| The mark moves or flips with the view | It is light or shading: look from two more angles, change nothing |
| Steps under the jaw only with hair on | It is the hair's shadow: leave the face alone |
| A line that follows colour or skin detail | Check `skin.` sliders (lines, spots, roughness) before shape |
| A break that follows the jaw through views | Neck join: `neckFit.length`, `neckFit.width` (guide `humanoit-face`) |
| The same ridge in every view | Real surface: smooth it, below |

## Smallest effective edit
- Broad roughness: `smoothing.cheeks`, `smoothing.chin`, `smoothing.forehead` (percent), ONE at a time, through
  `character_shape` with `view: "head"`. Start low; do not copy another face's values.
- Look again at the same view, then at the profile.
- Reject the edit if a new ring appears at its edge, the lips flatten, the other side moved or the outline drifted:
  set it back to the value before.
- Report the weakest remaining view and any cause you could not test.

Adapted for this panel from Humanoit's own guide `skills/humanoit-smoothing/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
