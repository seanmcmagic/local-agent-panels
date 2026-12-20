# modeling-basics: shapes, modifiers and tidy scenes

## Primitives, then shape them
Operators add an object and make it active. Set name, location, rotation (radians) and scale.

```python
import bpy, math
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1, depth=4, location=(0, 0, 2))
tower = bpy.context.active_object
tower.name = "Tower"
bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=1.2, depth=1.2, location=(0, 0, 4.6))
roof = bpy.context.active_object
roof.name = "Roof"
roof.rotation_euler = (0, 0, math.radians(15))
print(tower.name, roof.name)
```

## Apply scale before modifiers and export
Bevel, solidify and physics read the scale; apply it so they behave.

```python
import bpy
tower = bpy.data.objects["Tower"]
tower.scale = (1, 1, 1.2)
bpy.ops.object.select_all(action="DESELECT")
tower.select_set(True)
bpy.context.view_layer.objects.active = tower
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
print("scale applied", tuple(tower.scale))
# expect: (1.0, 1.0, 1.0)
```

## Modifiers do the detail
- Bevel: soft edges that catch light. Subdivision Surface: smooth organic shapes.
- Array: repeats (fence posts, windows). Displace + a texture: bumpy ground, rocks.
- Boolean: cut holes (doors, windows); keep the cutter hidden.

```python
import bpy
tower = bpy.data.objects["Tower"]
bev = tower.modifiers.new("Bevel", "BEVEL")
bev.width, bev.segments = 0.05, 2
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=3, location=(0, 0, -1.8))
island = bpy.context.active_object
island.name = "Island"
island.scale = (1.6, 1.4, 0.7)
tex = bpy.data.textures.new("IslandNoise", "CLOUDS")
tex.noise_scale = 0.8
disp = island.modifiers.new("Displace", "DISPLACE")
disp.texture, disp.strength = tex, 0.6
print("modifiers", [m.type for m in tower.modifiers], [m.type for m in island.modifiers])
```

## A custom shape with bmesh
For shapes no primitive gives you, build vertices and faces directly.

```python
import bpy, bmesh
bm = bmesh.new()
v = [bm.verts.new(p) for p in [(0, 0, 0), (2, 0, 0), (2, 1, 0), (0, 1, 0), (1, 0.5, 1.2)]]
bm.faces.new(v[:4][::-1])
for i in range(4):
    bm.faces.new((v[i], v[(i + 1) % 4], v[4]))
mesh = bpy.data.meshes.new("Tent")
bm.to_mesh(mesh)
bm.free()
tent = bpy.data.objects.new("Tent", mesh)
bpy.context.collection.objects.link(tent)
tent.location = (4, 0, 0)
print("tent faces", len(mesh.polygons))
# expect: tent faces 5
```

## Keep it organised
Parent parts to a root (move them together), group by collection, number repeated props
(Rock_0, Rock_1...) so the panel knows they are props.

```python
import bpy
col = bpy.data.collections.new("Lighthouse")
bpy.context.scene.collection.children.link(col)
for name in ("Tower", "Roof"):
    o = bpy.data.objects[name]
    for c in list(o.users_collection):
        c.objects.unlink(o)
    col.objects.link(o)
roof, tower = bpy.data.objects["Roof"], bpy.data.objects["Tower"]
roof.parent = tower
roof.matrix_parent_inverse = tower.matrix_world.inverted()   # keeps the roof where it is
print("collection", [o.name for o in col.objects])
```

## New in 5.3: Quad-Sphere and edge-loop tools
A Quad-Sphere is a sphere made of even quads (no poles), so it bevels, subdivides and UV-unwraps
cleanly: use it for balls, lamps, knobs, boulders and heads instead of a UV sphere.

```python
import bpy
bpy.ops.mesh.primitive_quad_sphere_add(radius=0.5, location=(0, 0, 0.5))
ball = bpy.context.active_object
print("quad sphere faces", len(ball.data.polygons), "all quads",
      all(len(p.vertices) == 4 for p in ball.data.polygons))
# expect: quad sphere faces 96 all quads True
```

The old Loop Tools add-on is built in: `mesh.relax_edge_loops` smooths a wobbly loop,
`mesh.space_edge_loops_evenly` evens out its spacing, and `mesh.curve_edge_loops_between_selected`
bends loops into a curve. They work on the selected edges in Edit Mode.

```python
import bpy, random
random.seed(1)
bpy.ops.mesh.primitive_circle_add(vertices=24, radius=1, location=(3, 0, 0))
ring = bpy.context.active_object
for v in ring.data.vertices:                         # make it wobbly
    v.co *= random.uniform(0.85, 1.15)
spread = lambda: max(v.co.length for v in ring.data.vertices) - min(v.co.length for v in ring.data.vertices)
before = spread()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.relax_edge_loops(iterations=10)
bpy.ops.object.mode_set(mode="OBJECT")
print("loop relaxed:", "smoother" if spread() < before * 0.7 else "NOT smoother")
# expect: loop relaxed: smoother
```
