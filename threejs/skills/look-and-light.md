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

**Light.** The scene has soft ambient light already. Add ONE `directional_light` for sun and shadows:
- noon: position [5, 12, 4], intensity 2.5, #ffffff
- golden hour: position [-10, 4, 6], intensity 3, #ffc58a
- night: intensity 0.3, #8fa8ff, plus `point_light`s (intensity 10-40) at lamps and windows.
Point lights for lamps, fires and windows: color warm (#ffb060), intensity 5-30, put them just in front of the glowing part.

**Sky and fog** need run_js:
```js
scene.background = new THREE.Color('#87b5e0');           // day sky
scene.fog = new THREE.Fog('#87b5e0', 30, 120);           // haze in the distance
scene.environmentIntensity = 0.3;                        // darker ambient (night)
```
Sunset sky: #f2a76b; night sky: #0b1026.

**Palette.** Pick 3-5 colours and reuse them. Vary each copy a little (trees in 3 greens) so it looks natural.
