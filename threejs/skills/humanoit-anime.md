---
name: humanoit-anime
description: Character mode: match a stylised drawing of an adult character: silhouette, then head, then shading; diagnose anime-look problems one cause at a time.
---
# Anime look: match the drawing

Read `humanoit-stylization` first for the three choices (proportions, head, fill).

## Choose what changes
- **Shape**: body proportions and contours (`humanoit-body`). A drawing exaggerates on purpose: match the rhythm of
  the outline, not every pixel.
- **Head**: native face or the illustrated face (`character_render_style` `anime_face`).
- **Fill**: the anime render.

## Fit once, then challenge the result
1. From the drawing take, in this order: stature and leg length, shoulder width, waist and hip, hair mass, outfit.
2. One `character_shape` batch for the silhouette, then `character_look` front. If the picture came with the
   request, the look shows it beside Humanoit's capture.
3. Turn it: `left` and `back`. A front that matches with a wrong profile is not a match.

## One cause at a time
| Symptom | Check |
| --- | --- |
| Face looks pasted on | Head turn and jaw from below; try the other `anime_face` setting |
| Hair vanished or went flat | Look in realistic, then anime again: if it is wrong in both, it is the cut (`humanoit-hair`) |
| Clothes still look photographic | Compare realistic and anime at the same view; prints and trims should survive |
| Looks child-like | Stop: raise height, lengthen limbs, keep head and eye size adult. Never a child or teen look |

Fictional adults only; never the likeness of a real person.

Adapted for this panel from Humanoit's own guide `skills/humanoit-anime/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
