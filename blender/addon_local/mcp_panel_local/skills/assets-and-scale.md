# assets-and-scale: imported models arrive at any size

GLB, FBX and OBJ files from libraries or generators come in at arbitrary scale and position.
After importing, measure the world bounding box, scale to a real size, and stand it on the ground.

```python
import bpy
from mathutils import Vector

def fit(objs, height_m, ground_z=0.0, at=(0, 0)):
    """Scale a just-imported group so it is height_m tall, centred at `at`, resting on ground_z."""
    def bounds():
        pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
        return Vector(map(min, *pts)), Vector(map(max, *pts))
    roots = [o for o in objs if o.parent not in objs]
    lo, hi = bounds()
    k = height_m / max(hi.z - lo.z, 1e-6)
    for r in roots:
        r.scale = r.scale * k
        r.location = r.location * k
    bpy.context.view_layer.update()
    lo, hi = bounds()
    shift = Vector((at[0] - (lo.x + hi.x) / 2, at[1] - (lo.y + hi.y) / 2, ground_z - lo.z))
    for r in roots:
        r.location += shift
    bpy.context.view_layer.update()
    lo, hi = bounds()
    return round(hi.z - lo.z, 2), round(lo.z, 2)

# stand-in for an import: a 300-unit-tall object floating at z=50
bpy.ops.mesh.primitive_cube_add(size=300, location=(40, 0, 50))
imported = [bpy.context.active_object]
print("height, bottom:", fit(imported, height_m=1.8))
# expect: (1.8, 0.0)
```

With a real file: `bpy.ops.import_scene.gltf(filepath=...)` leaves the new objects selected, so
`imported = list(bpy.context.selected_objects)` right after the import.

Real-world sizes: door 2.1 m, person 1.7-1.8 m, car 4.5 m long, house storey 3 m, tree 4-15 m.

Licences: Poly Haven assets are CC0 (free for anything). Sketchfab models carry their own
licence; check it before using one in a game the user will publish.
