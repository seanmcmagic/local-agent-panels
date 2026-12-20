# build-an-environment: the stage plan for a whole place (a forest clearing, a camp, a beach, a village)

Use this in Environment mode, or for any request for a place rather than one object. Write the stages into
your progress note first and tick each one. Do one stage per step; the viewport follows the build so the
user watches each stage land.

## Stages
1. **Ground.** One mesh called "Ground", big enough that its edge never shows (guide: terrain). Flat
   where the heroes stand, gentle hills around. No textures yet.
2. **Sky and light.** `assets` action=search kind="hdri" with the time of day ("dusk", "sunset", "overcast",
   "midday"), then action=get with the id: the HDRI becomes the sky and lights the scene. Add one Sun
   (energy 2-4, warm and low for dusk/sunset, white and high for midday), rotated to match the sky.
   At dusk and night lower the HDRI `strength` to 0.3-0.6.
3. **Ground material.** `assets` action=search kind="texture" ("forest ground", "sand", "grass", "mud",
   "cobblestone"), then action=get with objects=["Ground"]. It tiles at the photo's real size.
4. **Heroes.** The things the request names (a campfire, a tent, a well, a cart), at real size (guide:
   real-world-sizes). Search the assets tool first: Poly Haven models and the user's own GLBs (ids that
   start with "local:"). `location` as [x, y] stands it on the ground. Build only what you can't find,
   and keep it simple. Emissive or point lights for fire and lamps (warm, 50-200 W).
5. **Scatter.** The scatter tool, from big to small: trees (or large rocks) first, then rocks, then plants.
   Keep heroes clear with avoid=[...] and a clearance, or a clearing with inner_radius. Scanned trees are
   too heavy for a game: build low-poly tree sources (guide: scatter-with-geometry-nodes).
6. **Look and fix.** Call look, compare with the request, fix the worst thing first (something floating,
   a hero hidden by trees, an empty patch). Then finish: the panel frames the camera on the scene, exports a
   GLB, imports it back, and tells you if anything needs fixing.

## Rules that save rounds
- Real size in metres, z up, the ground at z = 0 in the middle.
- One step per run_python call, many objects per call. print() names and counts.
- Don't download or scatter inside run_python (no network there); the assets and scatter tools do it.
- Don't place the camera by hand: the panel does it at the end (or call frame_camera).
- Name things for what they are (Campfire, Tent, Log_0..Log_3): the checks and the camera use names.
- Say only what you checked. If the scatter landed 40 of 80 trees, say 40.

## A campfire made from primitives (when no asset fits)
Stones in a ring, three crossed logs, and an orange point light with a glowing core.

```python
import bpy, math

def mat(name, rgb, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*rgb, 1)
    return m

stone, wood, fire = mat("Stone", (0.35, 0.33, 0.30)), mat("Wood", (0.25, 0.14, 0.07)), mat("Fire", (1.0, 0.45, 0.1), 8)
parts = []
for i in range(9):
    a = i * 2 * math.pi / 9
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.16, location=(0.55 * math.cos(a), 0.55 * math.sin(a), 0.08))
    s = bpy.context.active_object
    s.scale = (1.0, 0.8, 0.6)
    s.data.materials.append(stone)
    parts.append(s)
for i in range(3):
    a = i * math.pi / 3
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.06, depth=0.8, location=(0, 0, 0.18),
                                        rotation=(math.radians(65), 0, a))
    bpy.context.active_object.data.materials.append(wood)
    parts.append(bpy.context.active_object)
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.2, depth=0.45, location=(0, 0, 0.3))
bpy.context.active_object.data.materials.append(fire)
parts.append(bpy.context.active_object)
root = parts[0]
with bpy.context.temp_override(active_object=root, selected_editable_objects=parts):
    bpy.ops.object.join()
root.name = "Campfire"
bpy.ops.object.light_add(type="POINT", location=(0, 0, 0.6))
light = bpy.context.active_object
light.name = "CampfireLight"
light.data.energy, light.data.color = 150, (1.0, 0.55, 0.25)
print("campfire", root.name, "triangles", sum(len(p.vertices) - 2 for p in root.data.polygons))
# expect: campfire Campfire
```

## Example: "a forest clearing with a campfire at dusk" (what good calls look like)
- run_python: the terrain block from the terrain guide (120 m, flat radius 10 m).
- assets: search kind="hdri" query="dusk" -> get id=<a dusk sky> strength=0.5; run_python: a Sun at
  4-8 degrees, warm (1.0, 0.6, 0.35), energy 2.
- assets: search kind="texture" query="forest ground" -> get id=<id> objects=["Ground"].
- run_python: the campfire block above (or assets: a campfire GLB the user already has), a log to sit on.
- run_python: the low-poly tree sources; scatter name="Trees" center=[0, 0] inner_radius=10
  outer_radius=50 count=140; assets get id="rock_moss_set_01" library=true; scatter name="Rocks"
  sources=["Lib_rock_moss_set_01"] count=15 scale_min=0.2 scale_max=0.5 avoid=["Campfire"] clearance=2.
- look; fix; finish.
