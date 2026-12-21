---
name: humanoit-stylization
description: Character mode: stylised characters: decide proportions, head and render look separately, switch realistic or anime, and review in the requested style.
---
# Stylization

Three separate choices. Write each in the progress note: **proportions** (realistic or illustrated), **head**
(the native face, or Humanoit's illustrated anime face), **fill** (realistic or anime render).

| Request | Do |
| --- | --- |
| Only the look of the picture | `character_render_style` and nothing else: shape and outfit are kept |
| Anime look, keep this face | `style: "anime"`, `anime_face: false` |
| The built-in illustrated head | `style: "anime"`, `anime_face: true` |
| Illustrated proportions | Body first (`humanoit-body`): longer legs, narrower shoulders, slimmer neck through `proportion.`; the head stays adult size (the panel clamps it) |

How
1. Shape first, in the realistic view, where forms are easiest to judge.
2. Switch the look once, then keep it: do not flip styles between comparisons.
3. Review in the requested style: front and profile, jaw from below, hair as grouped locks, the outfit's prints
   and trims still readable.
4. Exports always use the realistic mesh and materials; the anime look is a viewport look. Tell the user.

Limits: adults only in every style: no child-like proportions, eye size and head size stay adult. Mature mode keeps
the realistic renderer.

Adapted for this panel from Humanoit's own guide `skills/humanoit-stylization/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
