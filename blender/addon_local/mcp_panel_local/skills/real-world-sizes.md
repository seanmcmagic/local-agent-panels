# real-world-sizes: build props at the size they are in real life

Blender units are metres, and so are three.js units. Build at real size with scale 1, 1, 1, and
the asset fits the game's player, doors and physics without scaling. Check yourself with this
table, then with the object's dimensions.

| Prop | Size (metres, width x depth x height) |
|---|---|
| Shipping / storage crate | 0.6-1.2 cube (small 0.4) |
| Barrel (wine / oil) | 0.6 across, 0.9 tall |
| Wooden chair | 0.45 x 0.5, seat 0.45 high, back 0.9 |
| Table (dining) | 1.6 x 0.9, 0.75 high |
| Desk | 1.2-1.6 x 0.6-0.8, 0.75 high |
| Bed (double) | 1.4 x 2.0, 0.5 high |
| Door (interior) | 0.8-0.9 wide, 2.0-2.1 tall |
| Window | 1.0-1.2 wide, sill 0.9 above the floor |
| Bookshelf | 0.8-1.0 wide, 0.3 deep, 1.8-2.0 tall |
| Treasure chest | 0.8 x 0.5 x 0.5 |
| Sword (one-handed) | 0.9-1.0 long, blade 0.05 wide |
| Lamp post / street light | 4-6 tall |
| Fence panel | 1.8-2.4 wide, 1.0-1.8 tall |
| Rock (small / boulder) | 0.3 / 1.5-3 |
| Tree (small / large) | 4-6 / 12-20 tall |
| Car | 4.5 x 1.8 x 1.5 |
| Person (for checking) | 1.7-1.8 tall, 0.5 shoulders |
| Stair step | 0.17-0.19 rise, 0.28 run |

```python
import bpy
bpy.ops.mesh.primitive_cube_add(size=1)
crate = bpy.context.active_object
crate.dimensions = (0.8, 0.8, 0.8)                # metres
bpy.ops.object.transform_apply(scale=True)
crate.location.z = crate.dimensions.z / 2         # stand it on the ground
print("crate", tuple(round(v, 2) for v in crate.dimensions), "scale", tuple(crate.scale))
# expect: crate (0.8, 0.8, 0.8) scale (1.0, 1.0, 1.0)
```

For a stylised game, scale the whole set together (for example everything 1.2x), never one prop.
