"""Render a finished game asset for review: Cycles on the CPU, a camera framed on its meshes, a sun, a grey
floor and a plain sky. These are added for the picture only. Usage:
  blender -b scene.blend --python render_asset.py -- out.png [samples]"""
import bpy, math, os, sys
from mathutils import Vector
sc = bpy.context.scene
meshes = [o for o in sc.objects if o.type == "MESH"]
pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts)); c = (lo + hi) / 2; size = (hi - lo).length
cam = bpy.data.objects.new("ShotCam", bpy.data.cameras.new("ShotCam")); sc.collection.objects.link(cam); sc.camera = cam
r = sc.render; r.resolution_x, r.resolution_y = 1920, 1080
fov = 2 * math.atan(math.tan(cam.data.angle / 2) * 1080 / 1920)
cam.location = c + Vector((1, -1.25, 0.8)).normalized() * (size / (2 * math.tan(fov / 2)) * 1.25)
cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
sun = bpy.data.objects.new("ShotSun", bpy.data.lights.new("ShotSun", "SUN")); sun.data.energy = 3; sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, lo.z)); g = bpy.context.active_object
gm = bpy.data.materials.new("Ground"); gm.use_nodes = True
next(n for n in gm.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.35, 0.35, 0.36, 1); g.data.materials.append(gm)
w = sc.world or bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs["Color"].default_value = (0.55, 0.6, 0.68, 1); bg.inputs["Strength"].default_value = 0.8
for p in r.bl_rna.properties:
    if p.identifier.startswith("use_stamp"): setattr(r, p.identifier, False)
r.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = int(sys.argv[sys.argv.index("--") + 2]) if len(sys.argv) > sys.argv.index("--") + 2 else 48; sc.cycles.use_denoising = True
r.filepath = sys.argv[sys.argv.index("--") + 1]; r.image_settings.file_format = "PNG"
bpy.ops.render.render(write_still=True); print("RENDERED", r.filepath)
