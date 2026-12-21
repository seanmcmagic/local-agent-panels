---
name: why-invisible
description: An object was added but cannot be seen: eight checks in order (name, console, in the scene, visible, size, place, material, light)
---

# Added it, cannot see it

`look` warns when a named object is hidden, has no size, is see-through or is too small to see. If you
still cannot see something, go down this list in order. Stop at the first one that is true.

1. **Is it there at all?** `scene_diff` (or `get_scene`). Not listed means the code never added it:
   `scene.add(thing)` is missing, or it was added to a group that is not in the scene.
2. **Did the code stop early?** `read_console`. An error on line 3 means lines 4 onwards never ran.
3. **Is it switched off?** `inspect_object`: `visible: false` on it or on its parent hides it.
4. **Is it the wrong size?** Scale 0, or a size in millimetres or kilometres. A 0.001 m box is there but
   smaller than a pixel; a 5,000 m box swallows the camera. Sizes are metres: a person is 1.8, a door 2.
5. **Is it somewhere else?** Under the ground (negative y), inside another object, or far away.
   Compare its `world_box` with the things around it. `game.placeOn(thing, [x, z])` puts it on the ground.
6. **Is the camera wrong?** `look()` with no arguments frames everything. If it shows up there, your earlier
   camera was pointing elsewhere or was inside the object.
7. **Is the material the problem?** `opacity: 0` with `transparent: true`; a flat plane seen from behind
   (set `side: THREE.DoubleSide`); the same colour as the background; a texture that failed to load (black).
8. **Is there light?** Standard materials are black without light. Add a `HemisphereLight` and a
   `DirectionalLight`. (Since three.js r188 a hemisphere or ambient light also lights metals, so a metal that is
   still black has no light at all.) Glowing or unlit things use `MeshBasicMaterial` or `emissive`.

Special cases:

- **Flickering or half visible:** two surfaces in the same place. Lift one by 1 to 2 cm.
- **Visible in `look`, not in play mode:** the play camera starts somewhere else; move the player or the camera.
- **Bursts and trails** fade in under two seconds, so a later `look` will not show them.
- **Text:** needs a font loaded first (guide: `text-3d`).

Fix one thing, then `look` again. Do not change three things at once: you will not know which one worked.
