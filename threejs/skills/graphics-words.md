---
name: graphics-words
description: What graphics and game words mean here and which call does each - Gerstner waves, caustics, volumetric fog, ambient occlusion, subsurface scattering, Voronoi fracture, coyote time and more. Read it when the user lists such words.
---
# Graphics words, and what does them here

Do not write a shader for a word in the first table: it is there already, and two versions of the same effect spoil each other.

| The user says | Do this |
|---|---|
| ambient occlusion, global illumination, bounced light | comes with `game.look( 'real' )` |
| volumetric fog, volumetric light, god rays, haze | comes with `game.look( 'real' )`; `haze` and `rays` change how much |
| sky shader, atmospheric scattering, volumetric clouds, day and night | comes with `game.look( 'real', { hour, weather } )` |
| soft shadows, shadow mapping, tone mapping, color grading, bloom, film grain | comes with `game.look( 'real', { genre } )` |
| wet reflections, screen space reflections, puddles | `weather: 'rain'` in the real look |
| Gerstner waves, Jacobian foam, depth absorption, buoyancy, wake | `game.ocean`, `game.float` (guide `sea-and-ships`) |
| Voronoi fracture, destruction, debris | `game.breakApart` (guide `break-apart`) |
| particle systems, sparks, smoke, fire | `game.burst`, `game.trail`, `game.vfx` (guides `vfx-bursts`, `vfx-effects`) |
| emissive lighting, neon, lit windows | `emissive` on the material; glow is in the look |
| PBR materials, normal map, roughness map | library models have them; use `find_asset` before making your own |
| instancing, instanced foliage | guide `many-things` |
| rigid bodies, collision | `game.physics()` (guide `physics`) |
| traffic, driving, vehicles, bikes, skateboards, helicopter, plane | `game.traffic`, `game.rides` (guide `traffic-and-rides`) |
| navmesh, crowds, NPC behaviour | `game.people` (guide `people`) |

These are not ready made. Say so, and make a simple version only if the user wants it: cloth simulation, water caustics, subsurface scattering,
parallax mapping, inverse kinematics, ragdoll, decals, flocking, terrain erosion, motion blur.

**A word needs a place.** "Realistic" says little, "edge wear on the planks of the bridge" says it all. For each word the user gives, decide which object it is for.
