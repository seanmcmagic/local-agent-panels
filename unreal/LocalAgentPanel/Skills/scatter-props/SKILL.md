---
name: scatter-props
description: Scatter rocks, trees, grass tufts or crates naturally - seeded random positions with spacing, varied size and rotation, each one dropped onto the ground with a line trace, in one run_python call. When to use PCG instead.
---

# scatter-props: many small things that look placed by nature

Hand-placing 20 rocks one call at a time wastes rounds and looks like a grid. For many copies use the **scatter**
tool (next section). For a handful you want exact control over, do it in one `run_python`:
seeded random points (same seed = same layout, so you can tweak and rerun), a minimum spacing, random
yaw and size, and a line trace down so each prop sits on whatever ground is below it.

```python
import unreal, random, math
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()

# ground to scatter on (in a real scene this already exists)
g = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 100))
g.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Cube"))
g.set_actor_scale3d(unreal.Vector(20, 20, 2))       # 2000 x 2000 cm block, top at z=200
g.set_actor_label("Ground")

def ground_z(x, y, default=0.0):
    hit = unreal.SystemLibrary.line_trace_single(world, unreal.Vector(x, y, 5000), unreal.Vector(x, y, -5000),
                                                 unreal.TraceTypeQuery.TRACE_TYPE_QUERY1, False, [], unreal.DrawDebugTrace.NONE, True)
    if hit:
        t = hit.to_tuple()
        if t[0]:                          # blocking hit
            return t[4].z                 # impact point
    return default

def scatter(mesh, prefix, count, center, r_min, r_max, spacing, size=(0.4, 1.0), seed=7, sink=0.15):
    rng = random.Random(seed)
    pts, made, tries = [], [], 0
    while len(pts) < count and tries < count * 40:
        tries += 1
        ang, rad = rng.uniform(0, 2 * math.pi), math.sqrt(rng.uniform(r_min ** 2, r_max ** 2))   # even over the ring's area
        x, y = center[0] + rad * math.cos(ang), center[1] + rad * math.sin(ang)
        if any((x - px) ** 2 + (y - py) ** 2 < spacing ** 2 for px, py in pts):
            continue
        pts.append((x, y))
        s = rng.uniform(*size)
        z = ground_z(x, y) + 50 * s * (1 - sink)     # basic shapes are 100 cm with a centred pivot; sink a little
        a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(x, y, z),
                                       unreal.Rotator(roll=rng.uniform(-8, 8), pitch=rng.uniform(-8, 8), yaw=rng.uniform(0, 360)))
        a.static_mesh_component.set_static_mesh(unreal.load_asset(mesh))
        a.set_actor_scale3d(unreal.Vector(s * rng.uniform(0.8, 1.3), s * rng.uniform(0.8, 1.3), s * rng.uniform(0.5, 0.9)))
        a.set_actor_label(f"{prefix}{len(pts)}")
        made.append(a)
    return made

rocks = scatter("/Engine/BasicShapes/Sphere", "Rock", 12, (0, 0), 300, 900, 150)
zs = [r.get_actor_location().z for r in rocks]
print("rocks", len(rocks), "on top of the ground", all(200 < z < 260 for z in zs))
# expect: rocks 12 on top of the ground True
```

Then paint them in one go with one or two shared materials (see materials), for example two greys:
`for i, r in enumerate(rocks): r.static_mesh_component.set_material(0, grey_a if i % 2 else grey_b)`.


## The scatter tool first (Unreal's PCG, one call)
For many copies (rocks round an island, trees on a hill, grass, crates) call the **scatter** tool instead of writing
a loop. It builds and runs a tested PCG graph: points on a grid, dropped onto whatever ground is under them, random
turn and size, drawn as instances (one draw call per mesh, so hundreds stay fast).

- `meshes`: shape kinds (`sphere`, `cube`, `cone`, `cylinder`) or static mesh paths; each copy picks one at random.
- `center` and `radius_m`: the area is a square 2 x radius_m across. Match radius_m to the ground you want covered
  (an island's radius), or most points fall in the sea and get culled.
- `count`: the budget, at most 2000. You get up to that many; fewer when part of the area is culled.
- `min_z` (cm): drop anything that lands lower, e.g. just above the sea so rocks stay on the island.
- `scale`: [min, max] size factor, default 0.6-1.4.

Example (measured headless: 9 rocks on a 12 m island, all on its top at z 80, none in the sea):
`scatter label=ShoreRocks meshes=[sphere, cube] center=[0,0,0] radius_m=6 count=40 min_z=30`

PCG generates on the next editor ticks, so `look` after the call, not in it.

## Tips
- Grow from small to big: a few big props first with a large spacing, then smaller ones in the gaps.
- Keep a clear zone around the main subject (r_min) and paths (skip points near a line).
- Use clusters: scatter 3-5 props tightly around a few random centres, not evenly everywhere.
- Over about 300 props, or for grass and foliage that should follow the ground, Unreal's PCG
  (Procedural Content Generation) graphs are the right tool. Building PCG graphs from Python is
  slow and fragile for a local model, so in this panel prefer this script for up to a few hundred props.
