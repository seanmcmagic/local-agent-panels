# camera-framing: get the whole subject in the shot

## Aim at the subject and back off far enough
Fit the camera to the subject's bounding box: distance = size / (2 * tan(fov / 2)), plus margin.
Use the narrower field of view: for a wide (16:9) frame that is the vertical one.

```python
import bpy, math
from mathutils import Vector
sc = bpy.context.scene
bpy.ops.mesh.primitive_cylinder_add(radius=0.6, depth=5, location=(0, 0, 2.5))
subject = bpy.context.active_object
subject.name = "Tower"
cam_data = bpy.data.cameras.new("Camera")
cam = bpy.data.objects.new("Camera", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
corners = [subject.matrix_world @ Vector(c) for c in subject.bound_box]
centre = sum(corners, Vector()) / 8
size = max((a - b).length for a in corners for b in corners)
r = sc.render
aspect = min(1.0, r.resolution_y / r.resolution_x)            # 0.5625 for 16:9
fov = 2 * math.atan(math.tan(cam_data.angle / 2) * aspect)     # the narrower angle
dist = size / (2 * math.tan(fov / 2)) * 1.2                   # 20% margin
direction = Vector((1, -1, 0.35)).normalized()
cam.location = centre + direction * dist
cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
print("camera at", tuple(round(v, 1) for v in cam.location), "distance", round(dist, 1))
```

## Check it: every main part inside the frame
world_to_camera_view gives x, y from 0 to 1 inside the frame, and z > 0 in front of the camera.

```python
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
sc = bpy.context.scene
bpy.context.view_layer.update()
for o in [bpy.data.objects["Tower"]]:          # your main subject's parts
    pts = [world_to_camera_view(sc, sc.camera, o.matrix_world @ Vector(c)) for c in o.bound_box]
    inside = all(p.z > 0 and 0.03 <= p.x <= 0.97 and 0.03 <= p.y <= 0.97 for p in pts)
    print(o.name, "in frame" if inside else "CUT OFF")
# expect: Tower in frame
```

The panel runs the same check after you move the camera and names what pokes out.
Then look through the camera to judge the composition: a low camera makes towers look tall,
and the subject a little off centre usually reads better than dead centre.

## 360 and fisheye shots (EEVEE renders these too since 5.3)
A panoramic camera sees all around: good for a 360 image of an environment or a fisheye look.

```python
import bpy
cam_data = bpy.data.cameras.new("Pano")
cam_data.type = "PANO"
cam_data.panorama_type = "EQUIRECTANGULAR"       # or FISHEYE_EQUISOLID, MIRRORBALL, ...
cam = bpy.data.objects.new("PanoCam", cam_data)
bpy.context.scene.collection.objects.link(cam)
cam.location = (0, 0, 1.6)                       # eye height, upright: rotation (90 deg, 0, 0)
cam.rotation_euler = (1.5708, 0, 0)
bpy.context.scene.camera = cam
r = bpy.context.scene.render
r.resolution_x, r.resolution_y = 2048, 1024      # equirectangular is 2:1
print("camera", cam_data.type, cam_data.panorama_type)
# expect: camera PANO EQUIRECTANGULAR
```

In EEVEE panoramic cameras have no depth of field, no raytracing yet. Scene mode only.
