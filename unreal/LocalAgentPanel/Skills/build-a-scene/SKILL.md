---
name: build-a-scene
description: The order that finishes a whole scene - list what exists, set sky and sun first, ground, main subject, details, scatter, final camera - with one look per stage and real-world sizes in centimetres. Read before building any scene.
---

# build-a-scene: an order that finishes

Units are centimetres, Z is up. Basic shapes are 100 cm across with the pivot at the centre.

## Stages (write them into your progress note)
1. **Look around**: `list_actors`. Reuse the Sun, SkyLight and SkyAtmosphere that are already there.
2. **Sky and sun first**: set the time of day now (read sky-and-sunset), not at the end. Every later
   look then shows the real light, and you never rebuild the lighting around a finished scene.
3. **Ground**: floor, terrain blocks or water plane. A sea or open land must reach the horizon: scale a basic
   plane to 2000 (2 km); a 60 m plane leaves a black band or a haze edge past it. Put the island on top of it.
   Give a sea the water material from the materials guide (M_AgentWater); a plain blue plane goes black at sunset.
4. **Main subject**: the thing the scene is about, at real size, standing on the ground.
5. **Supporting pieces**: paths, dock, fences, smaller buildings, around the subject.
6. **Scatter**: rocks, plants, crates in one `scatter` tool call (read scatter-props).
7. **Materials**: shared instances per look (read materials); glowing parts get Glow plus a point light.
8. **Final shot**: place a camera (read camera-and-framing) and `look camera=ShotCamera`.
   The look note lists named props that are outside the frame or hidden; move the camera until the ones that
   matter (dock, boat, ...) are in view.

One `look` after each stage, not after each object. Mark a stage [x] when the look shows it.

## Check every look against these (say the answers in one line before you go on)
1. Does the subject fill most of the frame? Aim for about 70-85% of the frame height, not a speck and not cut off.
2. Is the far sea or ground no brighter than the sky just above the horizon? (Brighter reads as sand.)
3. Are the named props you built (dock, boat, ...) in view? The look note lists the ones that are not.
4. Does the light come from the side, with the sun warm and the shadows cool?
Fix the first "no", then look again. Do not start the next stage on a "no" you can fix in one call.

## Round, layered shapes, not blocks
A scaled cube reads as a block (lighthouse run 7: the island and the water were both cubes). Build an island from
stacked cylinders (sand, then a smaller, flatter grass disc) with half-sunk spheres for rocks, and the sea from a
**plane**, never a cube. The sides of a scaled cube show as walls at the horizon.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
def shape(label, mesh, loc, scale):
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(*loc))
    a.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/" + mesh))
    a.set_actor_scale3d(unreal.Vector(*scale))
    a.set_actor_label(label)
    return a
shape("Sea", "Plane", (0, 0, 0), (2000, 2000, 1))                 # a plane, 2 km: reaches the horizon
shape("IslandSand", "Cylinder", (0, 0, 40), (12, 12, 0.8))        # 12 m across, 80 cm tall, top at 80
shape("IslandGrass", "Cylinder", (0, 0, 95), (9, 9, 0.3))         # smaller and flatter, sits on the sand
import math
rocks = [shape(f"ShoreRock{i + 1}", "Sphere", (620 * math.cos(i * 1.1), 620 * math.sin(i * 1.1), 10), (0.9, 0.7, 0.5))
         for i in range(5)]                                        # half-sunk at the sand's edge
print("island", len(rocks), "rocks; sea mesh", eas.get_all_level_actors() and "Plane")
# expect: island 5 rocks; sea mesh Plane
```

## Real sizes (cm)
person 175 · door 210 x 90 · storey 300 · house 800-1200 wide · car 450 long · rowing boat 400 ·
lighthouse 1500-3000 tall · tree 400-1500 · rock 30-300 · dock plank 20 wide · lamp post 400.

## Put things on the ground
A shape scaled to height h (cm) resting on ground at z0 has its centre at z0 + h/2.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
def place_box(label, x, y, ground_z, size_cm, mesh="/Engine/BasicShapes/Cube"):
    sx, sy, sz = (v / 100.0 for v in size_cm)
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(x, y, ground_z + size_cm[2] / 2))
    a.static_mesh_component.set_static_mesh(unreal.load_asset(mesh))
    a.set_actor_scale3d(unreal.Vector(sx, sy, sz))
    a.set_actor_label(label)
    return a

hut = place_box("Hut", 0, 0, 0, (800, 600, 300))
o, e = hut.get_actor_bounds(False)
print("hut bottom", round(o.z - e.z), "top", round(o.z + e.z))
# expect: hut bottom 0 top 300
```

## Batch a stage into one run_python
Make lists and loop: a dock is a deck plus N posts in a row, a fence is N posts plus rails. One call
per stage is faster and keeps the chat short. Print one line per group you made.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
cube = unreal.load_asset("/Engine/BasicShapes/Cube")
made = []
for i in range(6):                               # 6 fence posts, 150 cm apart, 120 cm tall
    a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(-400 + i * 150, 500, 60))
    a.static_mesh_component.set_static_mesh(cube)
    a.set_actor_scale3d(unreal.Vector(0.12, 0.12, 1.2))
    a.set_actor_label(f"FencePost{i + 1}")
    made.append(a)
print("fence posts", len(made))
# expect: fence posts 6
```

## When stuck
- The same error twice: read unreal-python-basics, or list the property names with `dir()` and a filter.
- A stage taking many rounds: accept a simpler version, mark it done, and move on; detail can come later.
