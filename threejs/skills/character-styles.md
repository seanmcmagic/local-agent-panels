---
name: character-styles
description: Character mode: five named character styles with the Humanoit sliders, included clothes, hairstyle and colours for each, built on the creator's own Humanoit skills.
---
# Character styles (Humanoit)

This guide sits on top of the Humanoit creator's own assistant guides (MIT, github.com/azakhary/humanoit:
`mcp/SKILL.md` and `skills/humanoit-*`). Their rules are kept here in short form, and their full guides cover
photo fitting, sewing patterns and hair grooming, which Character mode does not do.

## How to build (from the creator's guide, `mcp/SKILL.md`)
- Look first (`character_status`), then change **one small batch at a time** and check the picture each call
  returns before the next. Check what should have stayed the same, too.
- One writer, one step at a time. Never retry an edit you are unsure about: look again first.
- **Never save or open projects on your own.** Export only when the user asks for the character in the scene.
- If the link drops, stop and ask the user to pair again. Never replay edits.

Pick ONE style, write "Style: <name>" in your progress note, then:

1. **Body**: `character_shape` with the body values. Shape BEFORE dressing: every body change makes Humanoit refit
   all clothes and hair, which is slow and can drop the link (MEASURED: 5-8 s per batch undressed, 100 s+ dressed).
2. **Face**: the face values (`view: "head"`).
3. **Skin**: the skin values.
4. **Clothes**: `character_outfit` with the style's `wear` list (each piece replaces the one it conflicts with),
   then `remove` any accessories the style leaves off (glasses, beanie, chokers, chains, belts).
5. **Hair**: `character_hair` with the style's cut. Included cuts: Silk, Bob, Waves, Curls, Ponytail, Braid,
   Cascade, or none. Braid and Cascade are the heaviest.
6. **Colours**: `character_colors` with `garments: [{type, color}]` and `hair`.
7. **Render**: only the stylised style switches to `character_render_style` `anime`.
8. `character_look` `angle: "triptych"`, fix one thing if needed, describe the character and offer to bring it
   into the scene (`character_export` when the user says yes).

Values are targets, not nudges: set them directly. A value outside a slider's range is clamped and reported.

## Hard rules
- **Adults only.** Every character is a grown adult (looks 20 or older). Never a child or teen look, never "cute
  small" proportions. The tools also clamp height to 155 cm or more, head size to 1.05, eye size to +30.
- **No real people.** Never the likeness of a real, identifiable person (celebrity, someone from a photo, a named
  actor). Make an original character and say so. Character mode has no photo matching.
- **Always clothed.** Only accessories are ever removed; clothes change by wearing a replacement.

## A man
Humanoit has one body for everyone; the starting person is a slight woman. `body.28` alone still looks slight and young, so set body and face
together. These are the numbers of Humanoit's own ready-made man, Evan (MIT):
- Body: body.28 -1.76, body.29 0.58, body.27 -0.12, body.0 181, body.21 40.
- Face: face.faceWidth 32, face.jawWidth 52, face.chinLength 21, face.chinDepth 21, face.cheekbone 21, face.cheekVolume -18, face.browHeight -25,
  face.browDepth 48, face.eyeSize -13, face.eyeOpen -9, face.noseWidth 19, face.noseLength 24, face.upperLip -15, face.lowerLip -13.
- Hair: `preset:sidePart`, `preset:crew`, `preset:buzz` or `preset:slickBack` (included short cuts); colour `#332720`.
- Clothes that suit him: longTee, cargo, boots, a jacket or hoodie. Most of the library is cut for women: longTee is short on him, so look at the
  picture and swap a piece that leaves his belly bare. Suits and dress shirts are not included: say so plainly.
Change several numbers for each new man, so they do not all look like brothers.

## Sliders you need (ids)
| id | what | range (about) |
|---|---|---|
| body.28 | masculine (-2) ... feminine (+2) | -2 .. 2 |
| body.29 | muscularity | -2.3 .. 2.3 |
| body.27 | body fat | -2.7 .. 2.7 |
| body.0 | height, cm | 155 .. 220 |
| body.21 | shoulder width, cm | 25 .. 45 |
| sculpt.deltoid / sculpt.taper / sculpt.posture | shoulder caps / waist taper / upper back curve (%) | -100 .. 100 |
| head.scale | head size | 0.8 .. 1.05 |
| face.* | faceWidth, jawWidth, chinLength, cheekbone, cheekVolume, browHeight, browDepth, eyeSize, eyeOpen, eyeTilt, noseWidth, noseLength, upperLip, lowerLip | -100 .. 100 (0 = neutral) |
| skin.skinMelanin | lighter (-) ... darker (+) skin | -100 .. 100 |
| skin.skinPheo / skinWarmth / skinOlive | red-yellow pigment / warm / olive | 0..100 / -100..100 / -100..100 |
| skin.skinFreckles / skinLines / skinDry / skinSun / skinSpots | freckles / wrinkles / dryness / sun damage / age spots | 0 .. 100 |
| skin.skinSaturation / skinRoughness / skinSweat | colour strength / matte (high) vs glossy (low) / sweat | 0..160 / 0..100 / 0..100 |
| smoothing.cheeks / chin / forehead | broad skin smoothing (%), keeps paint | 0 .. 100 |
| appearance.browDensity / lipTint | eyebrow thickness / lip colour | 0 .. 100 |
| expression.smile | a light smile | 0 .. 1 |

Search others with `character_sliders` (`search: "nose"`, or a group such as `proportion.` or `contour.`).

## The included clothes (Humanoit 1.2, "After Hours" + starter)
`character_outfit` with no arguments lists them; the ids are:

| slot | pieces |
|---|---|
| outer | motoJacket (Onyx moto jacket), checkShirt (Plum flannel) |
| top | knitCrew (Slouch knit), hoodie (Washed hoodie), laceTie (Floral tie top), tourTee (avoid: band print) |
| bottom | plaidMini, plaidInk (plaid skirts), cutoff (denim cutoffs), cargo (cargo jeans) |
| dress | slipDress (lace slip dress), plaidDress (handkerchief dress) |
| base | longTee (black long sleeve), meshTop (mesh long sleeve) |
| feet | boots (lace-up), buckles (double-buckle), strider (harness boots), highTops (canvas high-tops) |
| accessories | glasses, beanie, choker, velvetBand, pendant, crossChain, lockChain, hipChain, eyeletBelt |

There are no built-in armour, robes or space suits, so Character mode has no real fantasy or sci-fi style (a
sci-fi try in white streetwear did not read as sci-fi and was dropped). New garments need the creator's sewing
tools in the editor.

## The styles

### everyday (realistic, the default)
Someone you would pass on the street. Natural proportions, natural colours, nothing exaggerated.
- Clothes: wear knitCrew, cargo, highTops; remove glasses, choker, beanie.
- Hair: Waves, brown `#4a3021`.
- Body: body.28 1.2, body.29 0, body.27 0.2, body.0 168.
- Face: face.cheekVolume 10, face.noseWidth 10, expression.smile 0.2.
- Skin: skinMelanin 10, skinFreckles 12.
- Colours: knitCrew `#b9a58a`, cargo `#3a4a63`, highTops `#e9e4da`.

### athletic
A fit, strong adult: broad shoulders, low fat, visible muscle. Sporty, dark, simple colours.
- Clothes: wear hoodie, cutoff, strider; remove glasses and every chain or choker.
- Hair: `preset:buzz`, or none (shaved).
- Body: body.28 -1.2 (masculine), body.29 1.8, body.27 -1.0, body.0 182, body.21 42, sculpt.deltoid 40, sculpt.taper 30.
- Face: face.jawWidth 35, face.chinLength 15, face.browDepth 25, face.noseWidth 20.
- Skin: skinMelanin 55, skinOlive 15, skinSweat 25.
- Colours: hoodie `#7d838a`, cutoff `#1d1f24`, strider `#2a2a2a`.

### rugged outdoors
A hiker or ranger: weathered, freckled, earthy greens and leather browns, a little gold. (Tried as "fantasy
adventurer": with modern clothes it reads as outdoorswear, so it is named for what it is.)
- Clothes: wear checkShirt over longTee, cargo, strider, eyeletBelt, pendant; remove glasses and chokers.
- Hair: Cascade (or Braid), auburn `#8e3b1c`.
- Body: body.28 1.4, body.29 0.8, body.27 -0.3, body.0 172.
- Face: face.cheekbone 30, face.jawWidth 10, face.eyeTilt 15, face.browHeight -10.
- Skin: skinFreckles 45, skinSun 35, skinPheo 35, skinLines 25.
- Colours: checkShirt `#3d4f2f`, longTee `#6b4a2b`, cargo `#4a3a28`, strider `#4a3020`, eyeletBelt `#2e2118`, pendant `#c9a24a`.

### elderly
An older adult: shorter and softer, rounded upper back, deep lines, sun spots, grey hair, muted colours.
Humanoit has no age control, so age comes from posture, a thinner fuller-jawed face, skin and grey hair.
- Clothes: wear knitCrew, cargo, buckles, glasses (glasses help this style read older).
- Hair: Bob, grey `#b8b4ad`.
- Body: body.28 1.0, body.29 -1.5, body.27 1.2, body.0 160, sculpt.posture 70.
- Face: face.cheekVolume -60, face.browHeight -30, face.upperLip -60, face.lowerLip -50, face.eyeOpen -30, face.jawWidth 15, face.noseLength 20.
- Skin: skinLines 100, skinDry 80, skinSun 70, skinSpots 60, skinRoughness 75, skinSaturation 75, skinMelanin 25, appearance.browDensity 40.
- Colours: knitCrew `#7c6f8a`, cargo `#5b5e63`, buckles `#3b2a20`.

### stylised
A game-hero look: bold hair colour, slightly larger eyes, smaller nose, still an adult face and body, drawn in
Humanoit's anime renderer (from the creator's `humanoit-stylization` guide: change the renderer before the shape).
- Clothes: wear hoodie, plaidMini, highTops; remove glasses.
- Hair: Ponytail, pink `#d2398a`.
- Body: body.28 1.5, body.29 -0.2, body.27 -0.4, body.0 170, head.scale 1.05.
- Face: face.eyeSize 30, face.chinLength -10, face.noseLength -25, face.noseWidth -20, face.jawWidth -15, face.upperLip 20, face.lowerLip 20.
- Skin: skinFreckles 0, skinLines 0, skinSaturation 115, appearance.lipTint 50.
- Colours: hoodie `#5ad0c0`, plaidMini `#3c2b8a`, highTops `#ffffff`.
- Render: `character_render_style` `anime`. Exports keep the realistic mesh and materials (the creator's guide
  says so): tell the user the anime look is the editor's viewport.

## Your own style
Mix: take the closest style, change two or three values, and say what you changed. Keep the hard rules.

## Credits
Build rules, render-style switching and the clothing and hair tool use follow the Humanoit creator's skills
(Avetis Zakharyan, MIT): `mcp/SKILL.md`, `skills/humanoit-stylization`, `skills/humanoit-clothing`,
`skills/humanoit-hair`. Read them for anything beyond these six styles.
