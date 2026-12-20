# run-python-cheatsheet: bpy patterns that work in Blender 5.3

Read this before your first run_python. Each call runs in the user's live Blender.

## One call per step
Batch a whole step (many objects) into ONE run_python call, and print() what you made, so the
result tells you it worked. Use the data API (bpy.data, object properties) rather than bpy.ops
when you can: operators need the right context and fail with "poll() failed" from a script.

```python
import bpy
made = []
for i in range(3):
    mesh = bpy.data.meshes.new(f"Post_{i}")
    obj = bpy.data.objects.new(f"Post_{i}", mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (i * 2.0, 0, 0)
    made.append(obj.name)
print("made", made)
```

## Never guess a name: read it
Attribute and enum names change between Blender versions (5.3 has no Sky "dust_density", and
the EEVEE engine is "BLENDER_EEVEE", not "BLENDER_EEVEE_NEXT"). Read the real list first.

```python
import bpy
sc = bpy.context.scene
try:
    sc.render.engine = "CYCLES"
except TypeError as e:          # the message lists every valid engine
    print(e)
print("engine now", sc.render.engine)
props = [p.identifier for p in bpy.types.ShaderNodeTexSky.bl_rna.properties if not p.is_readonly]
print("sky settings", props[-12:])
```

## Find shader nodes by type, not by name
Node names are translated in other languages. Look them up by .type.

```python
import bpy
mat = bpy.data.materials.new("Paint")
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.8, 0.1, 0.1, 1)
print(bsdf.name, "set")
```

## Objects you will edit again
Give every object a clear name, and fetch it with bpy.data.objects.get("Name") (None when
missing) instead of bpy.data.objects["Name"], which raises KeyError.

```python
import bpy
obj = bpy.data.objects.get("Post_0")
print("found" if obj else "missing", "Post_0")
```

## Rules
- No network, processes or files outside Blender's temp folder: the panel refuses that code.
- When an error comes back, read the line it names; don't send the same code again.
- Call look after a visible change, before you say it is done.

## Changed in 5.3 (don't write the old way)
- `material.use_nodes = True` / `world.use_nodes = True`: not needed. New materials and worlds
  already have a node tree, and the property warns it will be removed in 6.0.
- Colour spaces: prefer `colorspace_settings.interop_id` ("data", "srgb_rec709_display") over names.
- The Sky Texture sun disc now lights the scene (see sky-and-world).
- A PropertyGroup's built-in `name` is read-only; don't assign it.
- `bpy.data.all_ids` order changed and is not guaranteed: look things up by name or type.
- New: `bpy.ops.mesh.primitive_quad_sphere_add`, `mesh.relax_edge_loops`,
  `mesh.space_edge_loops_evenly`, `mesh.curve_edge_loops_between_selected`;
  `obj.constraints.new("COPY_LOCATION", name="Follow")`; `obj.convert_rotation_mode(...)` and
  `bpy.ops.anim.rotation_mode_convert`; `scene.compositor_effects` (see lighting-and-render).
- Removed earlier in 5.x and still tempting: `mesh.use_auto_smooth` (use `mesh.shade_smooth()` and a
  Weighted Normal modifier, or `bpy.ops.object.shade_auto_smooth()`).
