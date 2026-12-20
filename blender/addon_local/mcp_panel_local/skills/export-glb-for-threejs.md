# export-glb-for-threejs: models for the user's web games

three.js loads .glb (binary glTF) best. What survives the export:
- Principled BSDF materials (base colour, metal, roughness, emission, alpha, normal maps).
  Procedural node setups (Noise into Color Ramp) do NOT export: bake them to a texture or use
  flat colours.
- Mesh, UVs, vertex colours, object hierarchy, armatures and actions, cameras, lights (optional).
- Modifiers only when export_apply=True.
glTF is Y-up; keep export_yup=True (the default) and model in Blender's Z-up as usual.

```python
import bpy, os, tempfile
bpy.ops.mesh.primitive_cylinder_add(radius=0.5, depth=3, location=(0, 0, 1.5))
part = bpy.context.active_object
part.name = "Tower"
mat = bpy.data.materials.new("White")
b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Base Color"].default_value = (0.9, 0.9, 0.88, 1)
part.data.materials.append(mat)
part.modifiers.new("Bevel", "BEVEL").width = 0.03
path = os.path.join(tempfile.gettempdir(), "panel_test_tower.glb")
bpy.ops.object.select_all(action="DESELECT")
part.select_set(True)
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                          export_apply=True, export_yup=True, export_lights=False)
print("exported", path, os.path.getsize(path), "bytes")
# expect: exported
```

## Budgets for the phone and tablet
- A hero model 5-20k triangles, props 0.5-3k; a whole scene under ~150k.
- Textures 1024 px (2048 only for the hero), one material per object where possible.
- Put the origin where the object should pivot (feet for characters, base for buildings).
Count triangles before exporting:

```python
import bpy
deps = bpy.context.evaluated_depsgraph_get()
for o in bpy.context.scene.objects:
    if o.type == "MESH":
        m = o.evaluated_get(deps).to_mesh()
        print(o.name, sum(len(p.vertices) - 2 for p in m.polygons), "triangles")
        o.evaluated_get(deps).to_mesh_clear()
```

## Make it read well in a game (from the 12-19 crate run)
- Close every side the player can see: a crate needs its lid and bottom, not just four walls. Planks
  must cover each side (4-6 planks edge to edge, small gaps), not three thin slats with air between:
  the 12-20 Qwen crate was 70% open on every side and read as an empty frame. The panel measures how
  closed each side is when the request names a crate, box, chest or cabinet.
- Put a dark inner box just inside the walls (2-3 cm in, near-black brown, roughness 1): the small gaps
  between planks then show shadow instead of the ground behind (all four Claude crates on 12-20 did).
- Let parts overlap a little (walls 1-2 cm into the corner posts) or join them; butted edges leave
  black gaps that show in the render.
- One flat colour looks like plastic. Give planks two or three Principled colours that differ slightly
  (or vertex colours, or an image texture): procedural Noise does not export.

## Check the export by importing it back
In Game asset mode, don't do this yourself: the panel exports and re-imports the asset in a throw-away
scene when you finish, and tells you what differs. In other modes, delete what you imported straight
after (the example does), or the copy stays in the scene and doubles the asset.

```python
import bpy, os, tempfile
path = os.path.join(tempfile.gettempdir(), "panel_test_tower.glb")
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=path)
new = [o for o in bpy.data.objects if o not in before]
print("re-imported", [(o.name, o.type, [s.material.name for s in o.material_slots if s.material]) for o in new])
for o in new:                                  # remove the copy again
    bpy.data.objects.remove(o, do_unlink=True)
print("objects after cleanup:", len(bpy.data.objects) == len(before))
# expect: 'MESH', ['White
# expect: objects after cleanup: True
```

## Exporter notes for 5.3
- Smaller textures: `export_image_format="WEBP"` (three.js reads WebP). KTX2 is listed in the 5.3
  notes, but this build's exporter offers only AUTO, JPEG, WEBP and NONE; don't ask for KTX2.
- Vertex colours: 5.3 fixed their export. With the default `export_vertex_color="MATERIAL"` they
  go out when a material reads them, and `export_active_vertex_color_when_no_material` (on by
  default) covers objects without one.

```python
import bpy
bpy.ops.mesh.primitive_cube_add(size=1)
box = bpy.context.active_object
img = bpy.data.images.new("Tex", 64, 64)
img.pixels = [0.5] * (64 * 64 * 4)
img.pack()
m = bpy.data.materials.new("Tex")
t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
box.data.materials.append(m)
import os
path = os.path.join(bpy.app.tempdir, "webp_check.glb")
bpy.ops.object.select_all(action="DESELECT"); box.select_set(True)
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="WEBP")
data = open(path, "rb").read()
print("webp texture inside:", b"image/webp" in data, os.path.getsize(path), "bytes")
# expect: webp texture inside: True
```
