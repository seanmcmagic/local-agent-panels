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
