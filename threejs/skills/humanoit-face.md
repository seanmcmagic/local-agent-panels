---
name: humanoit-face
description: Character mode: shape the head and face: skull and jaw first, then eyes, nose, mouth, then age and skin, checked in front, three-quarter and profile.
---
# Head and face

Always `view: "head"` in `character_shape`, and review with `character_look` `angle: "triptych"`, `focus: "head"`.

## Order (big forms first)
1. **Head shape**: `face.faceWidth`, `face.jawWidth`, `face.chinLength`, `face.chinDepth`, `face.cheekbone`,
   `face.cheekVolume`. Decide the outline before any feature.
2. **Brow and eyes**: `face.browHeight`, `face.browDepth`, `face.eyeTilt`, `face.eyeSize` (kept adult by the panel).
3. **Nose**: `face.noseWidth`, `face.noseLength`, `face.bridge`.
4. **Mouth**: `face.mouthWidth`, `face.upperLip`, `face.lowerLip`; tint with `appearance.lipTint`.
5. **Age and skin**: `skin.skinLines`, `skin.skinDry`, `skin.skinSpots`, `skin.skinSun`, `skin.skinRoughness`, tone
   with `skin.skinMelanin`, `skin.skinWarmth`. A brief that says 40 or older needs lines AND a firmer jaw, deeper
   brow and thinner cheeks: skin alone still reads young.
6. **Neck join**: search `neckFit` (`neckFit.length` mm, `neckFit.width` %), and `posture.` for head pitch. Check the
   assembled head in profile.

## Rules from Humanoit's face guide
- Separate pose from shape: if the whole face looks off in one view only, it is the view or head pitch.
- Finish one candidate before judging it: do not review a half-changed face.
- Small steps: Humanoit's face sliders only show from about half their range; more than two batches on one feature
  means the wrong slider.
- Judge the worst view: both profiles, three-quarter, from below. Check the expression still works
  (`expression.smile` up, look, then back to where it was).
- Masculine or feminine read lives mostly in jaw width, chin, brow depth and the body, not in the eyes.
- Never fit a real person. Photo and head-scan fitting are not used here.

Adapted for this panel from Humanoit's own guide `skills/humanoit-face/SKILL.md` (MIT, github.com/azakhary/humanoit). Tool names are the panel's.
