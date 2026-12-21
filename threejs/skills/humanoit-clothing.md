---
name: humanoit-clothing
description: Character mode: dress with the included pieces: read what the brief needs, wear one piece at a time, check contact and layering, then colours. Custom sewing is not used.
---
# Clothing

Humanoit's own guide covers sewing new garments from patterns; Character mode only wears and adjusts the included
pieces. If the brief needs a garment that is not in the list (armour, a cloak), choose the closest piece, say so,
and never pretend it matches.

1. **Read the garment**: name the two or three features that identify each piece up close (length, neckline,
   sleeve, colour).
2. `character_outfit` with no arguments: what is worn and what can be worn. Pick by type and length first.
3. **Wear one piece at a time**, inner layers before outer. A piece replaces the one it conflicts with.
4. **Look after each piece**: `character_look` front and `left`, `focus: "torso"` or `"legs"`. Check skin showing
   through, collars against the neck and hair, hems against shoes, sleeves at the wrist.
5. **Colours**: `character_colors` with `garments: [{type, color}]`. A colour dyes the whole garment.
6. **Assembled check**: full body triptych. The outfit must still read at normal size, not only in close-up.

Rules
- Characters stay clothed: only accessories (glasses, hats, chains, belts) are removed or hidden.
- Verdict per piece: **pass**, **rework** (a visible difference you can fix by another piece or colour) or
  **closest available** (say what differs).

Adapted for this panel from Humanoit's own guide `skills/humanoit-clothing/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
