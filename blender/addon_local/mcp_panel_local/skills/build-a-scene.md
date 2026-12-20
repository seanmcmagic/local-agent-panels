# build-a-scene: the stage plan for a whole scene

Use this for any request like "make an island with a lighthouse at sunset" or "a small village".

Read run-python-cheatsheet first if you have not this chat: it lists the names that do not exist in 5.3.

## Stages (write them into your progress note first, tick each when it is done)
1. Blockout: the main shapes at real sizes (metres), named, nothing fancy. A sea or ground plane must reach
   the horizon from the camera (size 1000 or more), or its edge shows in the shot. look.
2. Materials: one Principled material per surface (see materials). Set diffuse_color too, so the
   Solid viewport shows the colours.
3. Sky and light: World sky (see sky-and-world) plus a Sun that matches it.
4. Camera: frame the subject fully with margin (see camera-framing). look.
5. Detail: props as numbered sets (Rock_0..), bevels, displacement, a few small touches.
6. Check: look again, compare with the request, fix the worst thing first.
7. Report: say what is in the scene, and say honestly what is missing or rough.

## Worked example: what went wrong in the 12-19 lighthouse runs
- The sky used Window coordinates, so the sunset gradient only showed from one framing.
  Use Sky Texture or Generated Z.
- The camera was too close and cut off the lantern and dome. Fit the camera to the whole tower.
- The model switched the viewport to Material Preview and Rendered five times. The panel keeps it
  Solid while it works; judge colours from diffuse_color in look, or render a small CPU still
  only when needed.
- It guessed attribute names (Sky "dust_density", engine "BLENDER_EEVEE_NEXT") and lost rounds.
  Read the names first (run-python-cheatsheet).
- The final summary claimed details the render did not show. Describe only what you checked.

## A compact blockout to start from

```python
import bpy, math
sc = bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=1000, location=(0, 0, 0))   # reaches the horizon
bpy.context.active_object.name = "Ocean"
bpy.ops.mesh.primitive_uv_sphere_add(radius=4, location=(0, 0, -2.2))
island = bpy.context.active_object
island.name, island.scale = "Island", (1.4, 1.2, 0.6)
bpy.ops.mesh.primitive_cylinder_add(radius=0.7, depth=5, location=(0, 0, 2.6))
bpy.context.active_object.name = "Tower"
bpy.ops.mesh.primitive_cylinder_add(radius=0.8, depth=0.9, location=(0, 0, 5.55))
bpy.context.active_object.name = "Lantern"
bpy.ops.mesh.primitive_cone_add(radius1=0.95, depth=0.8, location=(0, 0, 6.4))
bpy.context.active_object.name = "Roof"
for i in range(5):
    a = i * 2 * math.pi / 5
    bpy.ops.mesh.primitive_ico_sphere_add(radius=0.4, location=(5 * math.cos(a), 4 * math.sin(a), 0.1))
    bpy.context.active_object.name = f"Rock_{i}"
print("blockout", [o.name for o in sc.objects])
# expect: 'Rock_4'
```
