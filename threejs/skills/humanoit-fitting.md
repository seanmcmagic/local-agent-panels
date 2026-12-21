---
name: humanoit-fitting
description: Character mode: match a description or the user's own drawing: choose which part is wrong, run one repeatable comparison, judge the weakest view.
---
# Fitting: make it match the brief

For a described character, or the user's own drawing or picture of a fictional adult. Never the likeness of a real
person: Humanoit's photo, scan and head-mesh fitting are not used here.

## Start with the evidence
1. Say what must match (the brief lines, or what the picture shows) and what must stay as it is.
2. Reproduce the complaint first: `character_look` at the view that shows it. Describe it as a place and a visible
   difference ("viewer left, jaw too soft").
3. If two areas could explain it, look at both before changing anything.

## Shortest route
| What is off | Guide |
| --- | --- |
| Height, build, proportions, reads too young or too slight | `humanoit-body` |
| Face shape, age, eyes, nose, mouth, neck join | `humanoit-face` |
| Hair size, silhouette, fringe, curls, colour | `humanoit-hair` |
| A dent, a hard step at chin or cheek | `humanoit-smoothing` |
| Drawn or cel-shaded look | `humanoit-stylization`, `humanoit-anime` |
| Fingers, nails / toes, arches | `humanoit-hands` / `humanoit-feet` |
| Clothes | `humanoit-clothing` |

## One repeatable comparison
- Explore with `character_look` `angle: "triptych"`, `focus: "head"` (front, three-quarter, profile in one picture).
- Read sliders with `character_sliders` (ids or a search word): respect units and ranges.
- Change ONE small batch with `character_shape`, then the same look again. Check the change in every view AND that
  what should not move did not.
- A miss shared by far-apart features is the view or the pose, not the shape. A miss that gets worse as you push a
  slider means the wrong slider: put it back and pick another.
- Use `character_measure` for sizes in cm or mm instead of guessing from a picture.

## Finish
Look at the weakest view (profile, back, from below), both sides, with the real hair and outfit on. Report the
strongest remaining difference. **Pass** only when you looked and can name none.

Adapted for this panel from Humanoit's own guide `skills/humanoit-fitting/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
