---
name: humanoit-hair
description: Character mode: hair: pick the whole cut first, judge size and silhouette in front and profile, then curl or groom, then colour.
---
# Hair

Fit the whole hairstyle first; polish last.

1. **Choose the starting cut**: `character_hair` with no arguments lists the cuts; apply the closest one by overall
   length and mass, not by detail. `"none"` for no hair.
2. **Two views before any polish**: `character_look` front and `left`, `focus: "head"`. Compare with the brief:
   width at temples, ears and jaw; height above the brow; where the bulk ends (jaw, collar, chest); the fringe and
   how much forehead shows; back projection and the nape in profile.
3. **Wrong size or silhouette = wrong cut.** Change the cut; do not try to rescue it with colour.
4. **Colour last**: `character_colors` `hair: "#RRGGBB"`. Judge colour and shadow separately: a dark picture is
   often the light, not the dye.
5. **Check it with the character**: collar and shoulder contact, glasses, ears; `character_measure` (hair) reports
   the hair guides when the editor supports it.

Notes
- Heavy cuts (long, braided) make every later body change slow: finish the body first.
- Hair from files in the Projects folder is not used. Only included and package cuts.
- For the cel-shaded look, hair is drawn as grouped locks: check it again after `character_render_style`.

Adapted for this panel from Humanoit's own guide `skills/humanoit-hair/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
