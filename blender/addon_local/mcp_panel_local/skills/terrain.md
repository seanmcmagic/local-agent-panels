# terrain: ground with gentle hills, a flat clearing and a texture-ready UV map

An environment stands on one ground mesh. Make it big enough that its edge never shows from the camera
(120-200 m for a clearing or a camp, 400 m or more for an island), name it "Ground", and keep it under
about 20,000 triangles: the scatter puts the detail on top, the ground only needs gentle shape.

## Hills from noise, flat in the middle
A grid, then each vertex lifted by Blender's noise. A smooth falloff keeps the centre flat (the clearing,
the camp, the village square) so props stand level there. Heights are in metres: 1-4 m hills read as a
forest floor, 10-30 m as rolling country.

```python
import bpy, math
from mathutils import Vector, noise

SIZE, CUTS = 120.0, 80           # 120 m square, 1.5 m grid: 12,800 triangles
FLAT_R, HILL_H = 10.0, 3.0       # flat circle radius, hill height (metres)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=CUTS, y_subdivisions=CUTS, size=SIZE, location=(0, 0, 0))
ground = bpy.context.active_object
ground.name = "Ground"
for v in ground.data.vertices:
    x, y = v.co.x, v.co.y
    r = math.hypot(x, y)
    fall = min(max((r - FLAT_R) / 12.0, 0.0), 1.0)          # 0 inside the clearing, 1 beyond FLAT_R + 12 m
    fall = fall * fall * (3 - 2 * fall)                    # smoothstep
    h = noise.noise(Vector((x / 18.0, y / 18.0, 0.0)))     # about -1..1, wavelength ~18 m
    v.co.z = HILL_H * fall * (0.5 + 0.5 * h)
ground.data.update()
for p in ground.data.polygons:
    p.use_smooth = True
tris = sum(len(p.vertices) - 2 for p in ground.data.polygons)
centre_z = max(v.co.z for v in ground.data.vertices if math.hypot(v.co.x, v.co.y) < FLAT_R)
print("ground triangles", tris, "flat centre", round(centre_z, 3))
# expect: ground triangles 12800 flat centre 0.0
```

The grid keeps its UV map (0 to 1 across the whole ground), so the assets tool can tile a Poly Haven
texture over it at the photo's real size: `assets` action=get, id="forest_ground_04", objects=["Ground"].

## Find the height anywhere (to stand things on the ground)
The assets tool already does this when you give `location` as [x, y]. In run_python:

```python
import bpy
from mathutils import Vector

def height_at(x, y):
    deps = bpy.context.evaluated_depsgraph_get()
    hit, loc, *_ = bpy.context.scene.ray_cast(deps, Vector((x, y, 1000)), Vector((0, 0, -1)))
    return loc.z if hit else 0.0

bpy.ops.mesh.primitive_plane_add(size=50)
bpy.context.active_object.name = "Ground"
print("height at 3, 4:", round(height_at(3, 4), 2))
# expect: height at 3, 4: 0.0
```

## Water or a path
- Water: a plane at the water level, big enough for the horizon, plus a dip in the terrain where it
  should show (lower the vertices inside a radius below that level).
- A path: lower the ground 3-5 cm along a line and give that strip its own material, or lay a thin
  ribbon mesh 2 cm above the ground. Paths 1.5-3 m wide read as footpaths, 4-6 m as roads.

## Mistakes to avoid
- A ground of a few metres: its edge and the grey void show behind everything.
- Mountains in the middle of a clearing: keep FLAT_R wider than the props that stand there.
- 200 x 200 cuts (80,000 triangles) for a gentle forest floor: 80 x 80 is plenty.
- Scatter that stops well short of the ground's edge, with the camera looking out past it: the bare rim
  and the sky below the horizon show. Scatter out to about 40% of SIZE.
- Moving the ground after props stand on it: they float or sink. Shape the ground first.
