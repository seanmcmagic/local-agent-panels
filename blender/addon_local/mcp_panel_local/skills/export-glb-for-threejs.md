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
mat.use_nodes = True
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

## Check the export by importing it back
```python
import bpy, os, tempfile
path = os.path.join(tempfile.gettempdir(), "panel_test_tower.glb")
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=path)
new = [o for o in bpy.data.objects if o not in before]
print("re-imported", [(o.name, o.type, [s.material.name for s in o.material_slots if s.material]) for o in new])
# expect: 'MESH', ['White
```
