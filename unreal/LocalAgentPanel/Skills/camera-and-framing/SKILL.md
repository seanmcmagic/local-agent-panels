---
name: camera-and-framing
description: Place a camera that frames the subject (look-at rotation, distance from size, low hero angles), look through it with look camera=..., and camera-relative forward/right vectors for player controls.
---

# camera-and-framing: a shot you chose, not a default one

`look` shows the editor viewport, or, when there is none, a 3/4 view that fits every mesh. For the
final picture, place a camera yourself and call `look` with `camera=` set to its label.

## Frame a subject from its bounds
Distance that fits an object of radius r in a horizontal field of view f: d = r / tan(f/2), plus about 30%.
`find_look_at_rotation` gives the rotation that points the camera at the target.

```python
import unreal, math
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
tower = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 400))
tower.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Cylinder"))
tower.set_actor_scale3d(unreal.Vector(3, 3, 8))
tower.set_actor_label("Tower")

def frame(target_actor, yaw_deg=215.0, height_ratio=0.35, fov=70.0, label="ShotCamera"):
    origin, ext = target_actor.get_actor_bounds(False)
    r = math.sqrt(ext.x ** 2 + ext.y ** 2 + ext.z ** 2)
    d = 1.3 * r / math.tan(math.radians(fov / 2))
    yaw = math.radians(yaw_deg)
    loc = unreal.Vector(origin.x + d * math.cos(yaw), origin.y + d * math.sin(yaw), origin.z + d * height_ratio)
    rot = unreal.MathLibrary.find_look_at_rotation(loc, origin)
    cam = next((a for a in eas.get_all_level_actors() if a.get_actor_label() == label), None)
    if cam is None:
        cam = eas.spawn_actor_from_class(unreal.CameraActor, loc, rot)
        cam.set_actor_label(label)
    cam.set_actor_location(loc, False, False)
    cam.set_actor_rotation(rot, False)
    cam.camera_component.set_editor_property("field_of_view", fov)
    return cam

cam = frame(tower)
fwd = cam.get_actor_forward_vector()
to_target = (tower.get_actor_location() - cam.get_actor_location()).normal()
print("aimed", round(fwd.dot(to_target), 2) > 0.95, round(cam.get_actor_rotation().pitch) < 0)
# expect: aimed True True
```

Then: `look camera=ShotCamera`.

## Good shots
- **Hero shot**: low camera (height_ratio 0.1-0.2) looking slightly up makes towers and buildings feel tall.
- **Overview**: height_ratio 0.6-1.0 shows the layout; use it while building.
- **Sunset**: frame(subject, yaw_deg=sun_yaw + 120, height_ratio=0.12): the sun is to one side and a little
  behind, the warm sky stays in frame and the subject is side-lit (measured: 57 of 255 on the tower, against 0
  looking straight into the sun). Keep the horizon in the upper third and the ground or sea reaching it.
- Fill the frame: the subject should fill about 70-85% of the frame height, with a little space above it and
  nothing cut off. (The Unity panel's renders found about 85% read best; in Unreal this is not yet measured.)
- Check what is in front of the camera: if `look` warns the camera is inside a mesh, move it.

## Move the editor viewport too (live editor only)
In a live editor the viewport is what the user sees; move it to the shot so they see it as well:

```python
import unreal
ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
cam = next(a for a in eas.get_all_level_actors() if a.get_actor_label() == "ShotCamera")
ues.set_level_viewport_camera_info(cam.get_actor_location(), cam.get_actor_rotation())
print("viewport moved")
# expect: viewport moved
```

## Camera-relative controls (for a playable character)
Players expect W to move "into the screen" whatever way the camera faces. Take the camera's yaw only
(flatten the vectors onto the ground), then combine with the stick or WASD input:

```python
import unreal
def move_dir(camera_rot, fwd_input, right_input):
    flat = unreal.Rotator(roll=0, pitch=0, yaw=camera_rot.yaw)
    f, r = flat.get_forward_vector(), flat.get_right_vector()
    v = f * fwd_input + r * right_input
    return v.normal() if v.length() > 0 else v

d = move_dir(unreal.Rotator(roll=0, pitch=-30, yaw=90), 1.0, 0.0)   # camera looks along +Y, tilted down
print("W moves", round(d.x, 2), round(d.y, 2), round(d.z, 2))
# expect: W moves 0.0 1.0 0.0
```

In a Blueprint or C++ character the same idea is: Get Control Rotation, keep yaw, Get Forward/Right
Vector, then Add Movement Input with each axis of the Enhanced Input action.
