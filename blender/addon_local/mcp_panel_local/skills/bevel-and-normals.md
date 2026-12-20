# bevel-and-normals: edges that catch the light on hard props

Real objects have no perfectly sharp edges. A small bevel makes an edge catch a highlight, which is what
makes a game prop read as wood, metal or plastic instead of a grey box. Use it on crates, furniture,
weapons, machines, buildings. Skip it for a deliberately flat low-poly / PS1 style.

## The stack (in this order)
1. Bevel modifier, limit by angle (only real corners), 1-2 segments, harden normals on.
2. Weighted Normal modifier, keep sharp on: flat faces stay flat, the bevel takes the shading.
3. Shade the mesh smooth (the data API, no operator needed).
Width: about 1% of the object's largest size, but at most a quarter of its thinnest part. A 1 m
crate body gets 1 cm; a 2 cm thick plank on it gets at most 5 mm. Use the same width on parts made
the same way, so the asset looks like one object.

Blender 5.x has no `mesh.use_auto_smooth` any more. `bpy.ops.object.shade_auto_smooth()` now adds a
"Smooth by Angle" modifier instead. With the stack below you don't need either.

```python
import bpy, math
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))
crate = bpy.context.active_object
crate.name = "CrateBody"
crate.data.shade_smooth()                        # smooth shading on every face
bev = crate.modifiers.new("Bevel", "BEVEL")
bev.limit_method = "ANGLE"
bev.angle_limit = math.radians(30)
bev.width = 0.01                                 # 1% of 1 m, on applied scale
bev.segments = 2
bev.harden_normals = True
wn = crate.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
wn.keep_sharp = True
print("stack", [m.type for m in crate.modifiers])
# expect: stack ['BEVEL', 'WEIGHTED_NORMAL']
```

Apply scale first (object scale 1, 1, 1), or the bevel width is stretched. The glTF export applies
modifiers when export_apply=True, which Game asset mode uses.

## Count what it costs
Each bevelled edge adds faces. Check the evaluated triangle count against the budget:

```python
import bpy
deps = bpy.context.evaluated_depsgraph_get()
o = bpy.data.objects["CrateBody"]
m = o.evaluated_get(deps).to_mesh()
tris = sum(len(p.vertices) - 2 for p in m.polygons)
o.evaluated_get(deps).to_mesh_clear()
print("triangles with bevel", tris)
# expect: triangles with bevel 108
```

A cube goes from 12 to 108 triangles with 2 segments (measured on 5.3.1). Use 1 segment on small or distant parts.

## Only some edges
To bevel just chosen edges, use limit_method "WEIGHT" and set the edge attribute
`bevel_weight_edge` (FLOAT, EDGE domain) to 1.0 on those edges.

```python
import bpy
bpy.ops.mesh.primitive_cube_add(size=1, location=(2, 0, 0.5))
o = bpy.context.active_object
me = o.data
bw = me.attributes.get("bevel_weight_edge") or me.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
top = [e.index for e in me.edges if all(me.vertices[v].co.z > 0.4 for v in e.vertices)]
for i in top:
    bw.data[i].value = 1.0
mod = o.modifiers.new("Bevel", "BEVEL")
mod.limit_method = "WEIGHT"
mod.width = 0.05
print("weighted edges", len(top))
# expect: weighted edges 4
```

Ideas adapted from EL4CTEO/blender-skills (blender-hardsurface-modeling, MIT).
