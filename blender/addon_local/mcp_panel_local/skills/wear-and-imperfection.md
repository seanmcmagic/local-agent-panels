# wear-and-imperfection: make props look used, not computer-perfect

**Do at least step 1 on every prop with repeated parts**, after the parts are built and before you
finish (the 12-19 crate read this guide and skipped it, and looked machine-made).

Perfectly straight, identical parts are what make a model look generated. A few small, seeded
irregularities make it look made and used. Keep them small: the silhouette stays the same.

Details that read at game distance, and cost few triangles: a diagonal brace across each side, a small
bevel on every edge, metal corner caps or bands on wooden boxes (a darker, slightly metallic material),
and a frame that is a shade darker than the panels it holds. The best 12-20 crates had all four.

Where wear belongs: corners and edges people touch or knock; grime in recesses and at the base;
dust on top surfaces. Leave the big flat areas quiet so the worn spots read.

## 1. Nudge repeated parts a little
Planks, bricks, boards and slats: offset each by a few millimetres and turn it a fraction of a degree.

```python
import bpy, random, math
random.seed(3)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
boards = []
for i in range(6):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, i * 0.16, 0.01))
    b = bpy.context.active_object
    b.name = f"Board_{i}"
    b.scale = (1.2, 0.15, 0.02)
    boards.append(b)
for b in boards:
    b.location.x += random.uniform(-0.006, 0.006)          # +- 6 mm
    b.location.z += random.uniform(0, 0.002)               # never below the base
    b.rotation_euler.z += math.radians(random.uniform(-0.6, 0.6))
    b.scale.x *= random.uniform(0.98, 1.0)                 # boards cut to slightly different lengths
turn = max(abs(math.degrees(b.rotation_euler.z)) for b in boards)
bpy.ops.object.select_all(action="DESELECT")
for b in boards:
    b.select_set(True)
bpy.context.view_layer.objects.active = boards[0]
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
print("boards nudged", len(boards), "turned" if 0.05 < turn < 1 else "NOT turned",
      "applied" if all(tuple(b.scale) == (1, 1, 1) for b in boards) else "NOT applied")
# expect: boards nudged 6 turned applied
```

Apply rotation and scale afterwards (the last lines), so Game asset mode's transform check passes.

## 2. Rough up the edges: chipped bevels and a little vertex jitter
Give each part a slightly different bevel width, and move vertices by a millimetre or two.

```python
import bpy, random, bmesh
random.seed(5)
for b in [o for o in bpy.data.objects if o.name.startswith("Board_")]:
    bev = b.modifiers.new("Bevel", "BEVEL")
    bev.limit_method = "ANGLE"
    bev.width = random.uniform(0.002, 0.005)             # chipped: no two edges alike
    bev.segments = 1
    bm = bmesh.new()
    bm.from_mesh(b.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2)   # enough vertices to move
    for v in bm.verts:
        v.co.x += random.uniform(-0.0015, 0.0015)
        v.co.y += random.uniform(-0.0015, 0.0015)
    bm.to_mesh(b.data)
    bm.free()
print("chipped", len([o for o in bpy.data.objects if o.modifiers.get("Bevel")]))
# expect: chipped 6
```

Keep jitter under about a fifth of the bevel width on top faces, or flat tops look lumpy.

## 3. Wear in the colour
Use the colour attribute from colour-variation: darken vertices near the base (grime) and lighten a
few on the top edges (worn paint). Example: `k = 0.75 + 0.25 * min(1, z / 0.15)` for grime in the
bottom 15 cm. Keep the change within 0.7-1.1 so it reads as wear, not stains.

Wear placement adapted from EL4CTEO/blender-skills (blender-pbr-materials/surface-detail, MIT).

## 4. Parts that should touch must overlap (lids, walls, posts)
Butted parts leave thin dark slits in the render: a lid plank 1 cm short of the rail shows as a black
line. Make touching parts overlap by 1-2 cm, then check the world boxes of neighbours for small gaps:

```python
import bpy
from mathutils import Vector
def gaps(objs, lo=0.001, hi=0.03):
    boxes = []
    for o in objs:
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        boxes.append((o.name, Vector(map(min, *pts)), Vector(map(max, *pts))))
    out = []
    for i, (na, alo, ahi) in enumerate(boxes):
        for nb, blo, bhi in boxes[i + 1:]:
            sep = [max(alo[k] - bhi[k], blo[k] - ahi[k]) for k in range(3)]
            apart = [k for k in range(3) if sep[k] > 0]
            if len(apart) == 1 and lo < sep[apart[0]] <= hi:
                out.append((na, nb, round(sep[apart[0]] * 100, 1)))
    return out
bpy.ops.mesh.primitive_cube_add(size=1, location=(10, 0, 0.5)); rail = bpy.context.active_object
rail.name = "Rail"; rail.scale = (0.1, 1, 0.1)
bpy.ops.mesh.primitive_cube_add(size=1, location=(10.565, 0, 0.5)); lid = bpy.context.active_object
lid.name = "LidPlank"; lid.scale = (1, 1, 0.05)          # 1.5 cm short of the rail
print("before:", gaps([rail, lid]))
lid.location.x -= 0.03                                    # now 1.5 cm into the rail
bpy.context.view_layer.update()
print("after:", gaps([rail, lid]))
# expect: before: [('Rail', 'LidPlank', 1.5)]
# expect: after: []
```

In Game asset mode the panel runs the same check while you work and names the pairs it finds. It
skips two parts of the same size side by side (planks next to planks), where a gap is usually meant.
