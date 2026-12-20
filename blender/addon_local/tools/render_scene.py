"""Render a saved test scene with its own materials, on the CPU (no GPU lock needed).

blender.exe -b --factory-startup <scene.blend> --python render_scene.py -- <out_dir> [samples] [engine]
engine: CYCLES (default, device CPU, denoised) or EEVEE. Writes render.png from the scene camera at 1920x1080.
For a Material Preview viewport shot run it windowed with --preview (blender.exe <scene.blend> --python ...).
"""
import os
import sys
import time

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.dirname(bpy.data.filepath)
SAMPLES = int(argv[1]) if len(argv) > 1 and argv[1].isdigit() else 48
ENGINE = argv[2].upper() if len(argv) > 2 else "CYCLES"
os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene
r = sc.render
r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1080, 100
# No metadata in the PNG: Blender's stamp fields would embed the .blend's full path, date and render times.
for prop in r.bl_rna.properties:
    if prop.identifier.startswith("use_stamp"):
        setattr(r, prop.identifier, False)
if not sc.camera:
    cams = [o for o in sc.objects if o.type == "CAMERA"]
    sc.camera = cams[0] if cams else None


def preview_shot():
    """Runs from a timer, once the window exists: Material Preview through the scene camera, then a screenshot."""
    win = bpy.context.window_manager.windows[0]
    area = max((a for a in win.screen.areas if a.type == "VIEW_3D"), key=lambda a: a.width * a.height)
    region = next(r for r in area.regions if r.type == "WINDOW")
    space = area.spaces.active
    space.shading.type = "MATERIAL"
    space.overlay.show_overlays = False
    space.region_3d.view_perspective = "CAMERA"
    with bpy.context.temp_override(window=win, area=area, region=region):
        bpy.ops.view3d.view_center_camera()

    def grab():
        with bpy.context.temp_override(window=win, area=area, region=region):
            bpy.ops.screen.screenshot_area(filepath=os.path.join(OUT, "material_preview.png"))
        bpy.ops.wm.quit_blender()
    bpy.app.timers.register(lambda: (grab(), None)[-1], first_interval=10.0)


if "--preview" in argv:
    bpy.context.preferences.view.show_splash = False
    bpy.app.timers.register(lambda: (preview_shot(), None)[-1], first_interval=3.0)
else:
    if ENGINE == "EEVEE":
        ids = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
        r.engine = next(i for i in ids if "EEVEE" in i)
    else:
        r.engine = "CYCLES"
        sc.cycles.device = "CPU"
        sc.cycles.samples = SAMPLES
        sc.cycles.use_denoising = True
    r.filepath = os.path.join(OUT, "render.png")
    r.image_settings.file_format = "PNG"
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {r.engine} {SAMPLES} samples in {time.time() - t:.1f}s -> {r.filepath}")
