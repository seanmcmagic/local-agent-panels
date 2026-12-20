---
name: sky-and-sunset
description: Day, golden hour, sunset and night with the SkyAtmosphere and the sun (directional light) - pitch, yaw, colour, intensity, sky light recapture, fog haze - in one tested run_python, plus how to tell a dark frame from a wrong one.
---

# sky-and-sunset: the sun's angle makes the sky

Unreal's SkyAtmosphere colours the sky by itself from the sun's angle. You only set the **sun**
(the directional light marked "atmosphere sun light"), then recapture the sky light so shadows
and ambient light match. Leave SkyAtmosphere's scattering values alone: setting them to colours
or zero makes the air black or opaque.

- **Pitch** is the sun's height: negative = above the horizon. -45 midday, -15 golden hour,
  -4 to -8 sunset, 0 or positive is under the ground (night).
- **Yaw** is the compass direction the light travels. For a sunset picture, put the sun **to one side and a
  little behind the camera**: camera yaw = sun yaw - 60. The warm sky stays in the frame and the subject is lit
  from the side. Measured brightness of a lit tower at frame centre (sun pitch -8): looking straight into the
  sun 0 (black silhouette, lighthouse run 3), 45 degrees off 12, 90 off 31, 120 off (camera yaw = sun yaw - 60) 57.
- **Colour**: warm for a low sun. **Intensity** in lux: 10-20. Do not go to 50-200, and do not add a
  post process volume or change exposure: the look picture uses auto exposure and that works.

Measured in this panel's look picture (brightness of 255, sky = top third, ground = lower centre):

| Setup | sky | ground |
|---|---|---|
| day, pitch -45, 10 lux | 109 | 100 |
| golden hour, pitch -15, 10 lux | 144 | 93 |
| sunset, pitch -6, 10 lux, camera low and facing the sun | 185 | 62 |
| sunset, pitch -4, 20 lux, same camera | 197 | 41 |
| sunset, pitch -6, camera high (pitch -29) looking down at the ground | 0.4 | 0.4 |
| manual exposure on the capture (any EV) | 0.1-2 | 0.1 |

**The ground must reach the horizon.** A 60 m water plane shows black empty space past its edge (the world
below the horizon is dark), and with fog it floats in beige haze. For sea or land around a scene, scale a
basic plane to 2000 (2 km across) and keep the camera over it; `look` warns when the edge is in view.

**The camera for a sunset is low and nearly level** (pitch -5 to -12), so the glowing sky fills the top of
the frame. `look` does this by itself when the sun is low and you have no camera placed; for your own shot
use camera-and-framing with a small height_ratio and yaw_deg = sun yaw + 120 (the camera then looks along
sun yaw - 60).

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)

def one(cls, label):
    a = next((x for x in eas.get_all_level_actors() if isinstance(x, cls)), None)
    if a is None:
        a = eas.spawn_actor_from_class(cls, unreal.Vector(0, 0, 500))
        a.set_actor_label(label)
    return a

TIMES = {   # pitch, colour (0-1), sun lux, sky light intensity
    "day":         (-45, (1.0, 0.97, 0.92), 10.0, 1.0),
    "golden_hour": (-15, (1.0, 0.75, 0.5), 10.0, 1.0),
    "sunset":      (-6,  (1.0, 0.6, 0.35), 12.0, 1.0),
    "night":       (15,  (0.6, 0.7, 1.0), 0.5, 0.3),
}

def set_time(name, sun_yaw):
    pitch, col, lux, sky = TIMES[name]
    one(unreal.SkyAtmosphere, "SkyAtmosphere")
    sun = one(unreal.DirectionalLight, "Sun")
    sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=pitch, yaw=sun_yaw), False)
    lc = sun.get_component_by_class(unreal.DirectionalLightComponent)
    lc.set_editor_property("atmosphere_sun_light", True)
    lc.set_intensity(lux)
    lc.set_light_color(unreal.LinearColor(*col, 1.0))
    sl = one(unreal.SkyLight, "SkyLight").light_component
    sl.set_editor_property("real_time_capture", True)
    sl.set_intensity(sky)
    sl.recapture_sky()
    r = sun.get_actor_rotation()
    return f"{name}: sun pitch {r.pitch:.0f} yaw {r.yaw:.0f} lux {lc.get_editor_property('intensity'):.0f}"

camera_yaw = 40                       # yaw your look/shot camera faces (look reports it)
print(set_time("sunset", camera_yaw + 180))
# expect: sunset: sun pitch -6 yaw -140 lux 12
```

Haze is optional. Measured (fog sweep, 2 km sea): fog density 0 to 0.03 with a bright or dim colour never
washed out a scene whose ground reaches the horizon; it only brightened the sky and horizon (52 to 117 with a
bright orange colour, 56 to 70 with a dim one). Lighthouse run 3 washed out because its 40 m water plane ended
and the fog filled the empty space behind it. So: first make the ground reach the horizon, then use fog
0.005-0.015 for haze. The sky light's intensity (1 vs 5) made no measured difference.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
fog = next((x for x in eas.get_all_level_actors() if isinstance(x, unreal.ExponentialHeightFog)), None)
if fog is None:
    fog = eas.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 0))
    fog.set_actor_label("SunsetFog")
fc = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)
fc.set_fog_density(0.006)
fc.set_fog_inscattering_color(unreal.LinearColor(0.35, 0.22, 0.14, 1.0))   # dim warm, not bright orange
print("haze", round(fc.get_editor_property("fog_density"), 3))
# expect: haze 0.006
```

## Warm key, cool fill, rim (optional, after the sun is set)
The low sun is the warm key light. Two cheap additions separate the subject from the sky (the Unity panel's
renders found this helps; in Unreal it runs here but the look is **not yet measured**):
- a cool fill: tint the SkyLight a little blue, so the shadow side is cool, not black;
- a rim: a weak warm point light behind the subject, away from the camera, so its edge catches light.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
acts = eas.get_all_level_actors()
sky = next((a for a in acts if isinstance(a, unreal.SkyLight)), None) or eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 400))
sc = sky.get_component_by_class(unreal.SkyLightComponent)
sc.set_light_color(unreal.LinearColor(0.75, 0.85, 1.0, 1.0))      # cool fill
sc.set_intensity(1.0)
rim = eas.spawn_actor_from_class(unreal.PointLight, unreal.Vector(900, 0, 600))   # behind the subject, opposite the camera
rim.set_actor_label("RimLight")
rc = rim.get_component_by_class(unreal.PointLightComponent)
rc.set_intensity(3000.0)
rc.set_light_color(unreal.LinearColor(1.0, 0.7, 0.45, 1.0))
rc.set_attenuation_radius(2500.0)
c = sc.get_editor_property("light_color")
print("fill blue", c.b > c.r, "rim", rim.get_actor_label())
# expect: fill blue True rim RimLight
```

## Read your look correctly
- **Orange sky, black ground**: the camera looks down from high up at ground the low sun barely
  lights, or the sun is under the horizon. Fix the angles (sun pitch -4 to -15, camera facing the sun, low camera). Do not raise
  intensities, do not touch the atmosphere's scattering, and do not add exposure settings.
- **Black band under the horizon, or the plane's edge floating in haze**: the ground or water plane is too
  small; scale it to 2000.
- **Washed out, one colour everywhere**: thinner fog (halve it or delete it), dimmer inscattering colour,
  sky light 1-2.
- The `look` note gives the measured brightness and the sun's position; if it gives no warning, the
  frame is lit, even if a dusk scene looks dim to you.
- Night: the sky turns dark; light the scene with point lights (lamps, windows) and glowing materials
  (see materials), not with the sun.

## Check the state in one line
```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
sun = next(x for x in eas.get_all_level_actors() if isinstance(x, unreal.DirectionalLight))
lc = sun.get_component_by_class(unreal.DirectionalLightComponent)
r = sun.get_actor_rotation()
print("sun above horizon:", r.pitch < 0, "atmosphere sun:", lc.get_editor_property("atmosphere_sun_light"))
# expect: sun above horizon: True atmosphere sun: True
```
