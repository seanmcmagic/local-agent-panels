---
name: humanoit-body
description: Character mode: shape the body: stature and build first, then proportions, then local contours, measuring between steps. Fixes a body that reads too young, slight or feminine for the brief.
---
# Body

Do this before clothes and hair are on. Hide nothing by dressing: judge the body itself.

## Order
1. **Stature and build in one batch**: `body.0` height (cm), `body.28` masculine (-2) to feminine (+2), `body.29`
   muscle, `body.27` weight, `body.21` shoulder width. These decide who the viewer sees; do not leave them at the
   starting body's values for a brief that says otherwise.
2. **Proportions** (broad): search `character_sliders` for `proportion.` (head, neck, shoulder, rib depth, pelvis,
   limb lengths). Units differ inside one group (percent and mm): read them.
3. **Local contours** (one section): search `contour.` (shoulder cap and slope, upper arm, forearm, thigh, calf,
   `contour.bladeRelief`, `contour.spineRelief`, `contour.lumbarFill` for the back). Check the sections next to it.
4. **Sculpt**: `sculpt.posture`, `sculpt.taper`, `sculpt.deltoid` for the overall read.

## Pick the correction by what you see
| Symptom | Try first |
| --- | --- |
| Reads young or slight | More height, `body.28` toward the brief, wider shoulders, longer limbs via `proportion.`; never a bigger head |
| Front fine, belly ahead of chest in profile | rib depth and chest-forward in `proportion.`, then re-read chest and waist |
| Shoulders wide but low | shoulder cap height and shoulder slope, separately |
| Arms broad but flat | upper-arm depth, check the triceps in profile |
| Flat back | `contour.bladeRelief`, `contour.spineRelief` before blaming the light |

## Measure, then iterate
- `character_measure` (body) gives height, chest, waist, hip and more. Compare before and after.
- One batch, look (`angle: "triptych"`, `focus: "full"`), then profile and back. A good front outline can hide a
  wrong profile.
- Two small opposite tries from the same state tell you more than one large push.
- Height stays adult (the panel clamps it) and head size stays adult. `identity.` sliders are refused.

Adapted for this panel from Humanoit's own guide `skills/humanoit-body/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
