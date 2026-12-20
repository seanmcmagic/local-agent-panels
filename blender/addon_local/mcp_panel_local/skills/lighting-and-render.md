# lighting-and-render: lights, engines and a still image

## Lights (strength guide)
- SUN: strength 2-5 for daylight, 1-3 at sunset; its rotation sets the direction, not location.
- AREA: 50-500 W indoors or as a soft fill. POINT: 100-1000 W for a lamp. SPOT: a beam.
A sunset is one low warm Sun plus a weak cool fill from the other side.

```python
import bpy, math
sc = bpy.context.scene
sun = bpy.data.lights.new("SunsetSun", "SUN")
sun.energy, sun.color = 2.5, (1.0, 0.55, 0.3)
sun.angle = math.radians(2)
o = bpy.data.objects.new("SunsetSun", sun)
sc.collection.objects.link(o)
o.rotation_euler = (math.radians(86), 0, math.radians(200))   # nearly flat: low sun
fill = bpy.data.lights.new("Fill", "AREA")
fill.energy, fill.color, fill.size = 80, (0.5, 0.6, 1.0), 6
f = bpy.data.objects.new("Fill", fill)
sc.collection.objects.link(f)
f.location = (-6, 6, 5)
f.rotation_euler = (f.location * -1).to_track_quat("-Z", "Y").to_euler()
print("lights", o.name, f.name)
```

## Engines
Names in 5.3: "CYCLES", "BLENDER_EEVEE", "BLENDER_WORKBENCH". Set them in try/except TypeError
(the message lists the valid ones). While the local model is running, the GPU is busy: render on
the CPU (Cycles device "CPU") or use EEVEE for a quick preview, and keep samples low.

```python
import bpy
sc = bpy.context.scene
try:
    sc.render.engine = "CYCLES"
except TypeError as e:
    print(e)
sc.cycles.device = "CPU"
sc.cycles.samples = 32
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
print(sc.render.engine, sc.cycles.device, sc.cycles.samples)
```

## Rendering a still
Render only when the user asks for an image: it can take minutes. Save into Blender's temp folder
unless the user names a place. You need a camera (see camera-framing).

```python
import bpy, os, tempfile
sc = bpy.context.scene
if not sc.camera:
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = (8, -8, 5)
    cam.rotation_euler = (cam.location * -1).to_track_quat("-Z", "Y").to_euler()
sc.render.resolution_x, sc.render.resolution_y = 320, 180      # small test size
sc.cycles.samples = 8
sc.render.filepath = os.path.join(tempfile.gettempdir(), "panel_test_render.png")
bpy.ops.render.render(write_still=True)
print("saved", sc.render.filepath)
# expect: panel_test_render.png
```

## Glow on bright things: the Bloom effect (new in 5.3)
The compositor now has a stack of effects on the scene, and Bloom ships as a built-in one. It makes
lamps, windows, neon and sunsets glow in the final render (Scene mode; the GLB never carries it).

```python
import bpy, os
sc = bpy.context.scene
lib = os.path.join(os.path.dirname(bpy.app.binary_path), "%d.%d" % bpy.app.version[:2], "datafiles",
                   "assets", "nodes", "compositing_nodes_essentials.blend")
if "Bloom" not in bpy.data.node_groups:
    with bpy.data.libraries.load(lib) as (src, dst):
        dst.node_groups = ["Bloom"]
fx = sc.compositor_effects.new(name="Bloom")        # takes only a name ...
fx.node_group = bpy.data.node_groups["Bloom"]       # ... then the effect's node group
print("effects:", [(e.name, e.node_group.name) for e in sc.compositor_effects])
# expect: effects: [('Bloom', 'Bloom')]
```

Only pixels brighter than the Threshold (1.0) glow, so it needs emissive parts or strong lights.
MEASURED on 5.3.1 (64 px Cycles CPU test, bright emissive ball on black): 42 lit pixels without
Bloom, 2,407 with it. Remove it with `sc.compositor_effects.remove(fx)`.
