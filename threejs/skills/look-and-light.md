---
name: look-and-light
description: Colours, materials, lighting moods, sky colour and fog that make a scene look good.
---
# Look and light

**Materials** (any shape): `color`, `roughness` (0 shiny .. 1 matte), `metalness` (0 or 1), `emissive` + `emissive_intensity`
for things that glow (lamps, windows, lava), `opacity` < 1 for glass and water.

| Material | color | roughness | metalness | other |
|---|---|---|---|---|
| wood | #8b5a2b | 0.7 | 0 | |
| stone | #8a8a85 | 0.9 | 0 | |
| metal | #b8b8c0 | 0.3 | 1 | |
| grass | #4f8a3c | 1 | 0 | |
| sand | #d9c38f | 1 | 0 | |
| water | #2f6f9f | 0.1 | 0 | opacity 0.8 |
| glass | #cfe8ff | 0.05 | 0 | opacity 0.3 |
| lamp glass | #fff2c0 | 0.2 | 0 | emissive #ffd27a, emissive_intensity 3 |

**Real surfaces.** For a floor, wall or ground up close, cover it with a texture: `search_assets({ kind: "texture", query: "brick" })`,
then `add_asset({ id, on: "Wall" })`. Leave out `repeat`: the surface gets its real size by itself. Results from
"sample pack" (diner floor, cracked red vinyl, rusted chrome, stained wall tile, worn wood counter) and "your materials" work offline.
If you have `make_material`: use it for a surface the search does not have. Describe big shapes, not fine texture ("five wide planks with dark gaps",
"large splits with cloth showing"), set `finish`, and make all materials of a room in one call.

**Realistic scene?** One call instead of everything below: script `look` with `await game.look( 'real', { hour: 10, weather: 'clear' } )`.
Sky, sun, soft light, shadows, contact shade and haze then belong together, outdoors and in rooms. Guide `day-night-weather`.

**Light.** The scene has soft ambient light already. Add ONE `directional_light` for sun and shadows:
- noon: position [5, 12, 4], intensity 2.5, #ffffff
- golden hour: position [-10, 4, 6], intensity 3, #ffc58a
- night: intensity 0.3, #8fa8ff, plus `point_light`s (intensity 10-40) at lamps and windows.
A shadow light you make yourself in `run_js` needs `light.shadow.bias = -0.0004` and `light.shadow.normalBias = 0.02`,
or its shadows come out striped.
Point lights for lamps, fires and windows: color warm (#ffb060), intensity 5-30, put them just in front of the glowing part.

**Sky and fog** need run_js:
```js
scene.background = new THREE.Color('#87b5e0');           // day sky
scene.fog = new THREE.Fog('#87b5e0', 30, 120);           // haze in the distance
scene.environmentIntensity = 0.3;                        // darker ambient (night)
```
Sunset sky: #f2a76b; night sky: #0b1026. For a real sunset (sun disc, its streak on the sea, a lighthouse beam) read
guide `sky-and-water`.

**Fog guard.** Fog is haze far away, never a wash over the subject. Keep `near` beyond the subject and `far` at least
3x the camera's distance to it: a 30 m island seen from 40 m wants `new THREE.Fog(colour, 80, 300)`, not
`Fog(colour, 10, 60)`. If the picture comes back one flat orange or grey colour, the fog is too thick: push near and far
out (or remove it) before changing anything else. look warns when the fog hides the subject.

**Hero shot.** Finish with the shot a poster would use: camera LOW (eye or chest height above the ground or sea,
1.5-4 m), back by about 1.5x the subject's width, looking level at it, with the sky or the sun behind it. Example for
a 25 m island with a lighthouse at the origin, sun towards -z: `look({ camera_position: [14, 3, 38], camera_target: [0, 5, 0] })`.
look answers with `subject_share` (how much of the picture the subject covers): aim for 0.4 to 0.6. Above 0.6 move
back, below 0.4 move in (new distance = old distance x the square root of share / 0.5). look warns below 0.25 and
above 0.85.

**Palette.** Pick 3-5 colours and reuse them. Vary each copy a little (trees in 3 greens) so it looks natural.
