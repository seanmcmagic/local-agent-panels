# sky-and-world: sunset, daylight and gradient skies

The sky belongs to the World's node tree. Two good ways, one bad one:

## 1. Sky Texture (best for real skies)
sky_type in 5.3: SINGLE_SCATTERING, MULTIPLE_SCATTERING (default), PREETHAM, HOSEK_WILKIE.
sun_elevation is in radians: about 2-5 degrees above the horizon gives a sunset. There is no dust_density
in 5.3: the haze settings are air_density, aerosol_density and ozone_density. The low sun does most of the
sunset colour; change one haze setting at a time and look.

```python
import bpy, math
sc = bpy.context.scene
w = sc.world or bpy.data.worlds.new("World")
sc.world = w
nt = w.node_tree
nt.nodes.clear()
sky = nt.nodes.new("ShaderNodeTexSky")
sky.sky_type = "MULTIPLE_SCATTERING"
sky.sun_elevation = math.radians(3)
sky.sun_rotation = math.radians(200)
sky.sun_disc = False      # 5.3: the disc now lights the scene; off here because a Sun light does the sun
bg = nt.nodes.new("ShaderNodeBackground")
bg.inputs["Strength"].default_value = 0.6
out = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
print("sky set", sky.sky_type, "sun disc", sky.sun_disc)
# expect: sky set MULTIPLE_SCATTERING sun disc False
```

Match a Sun light to the sky: same rotation, low angle, warm colour (see lighting-and-render).

New in 5.3: the Sky Texture's sun disc (on by default) now adds sunlight in EEVEE as well, so a sky
with the disc on plus a Sun light gives two suns and a blown-out scene. Pick one: disc off plus a
Sun light (shadows you can aim, as above), or disc on and no Sun light.

## 2. A stylised gradient
Drive a Color Ramp with the Generated coordinate's Z (up is up, whatever the camera does).

```python
import bpy
w = bpy.context.scene.world or bpy.data.worlds.new("World")
bpy.context.scene.world = w
nt = w.node_tree
nt.nodes.clear()
tc = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
ramp = nt.nodes.new("ShaderNodeValToRGB")
els = ramp.color_ramp.elements
els[0].position, els[0].color = 0.48, (1.0, 0.45, 0.15, 1)   # horizon: orange
els[1].position, els[1].color = 0.62, (0.18, 0.12, 0.45, 1)  # higher up: purple
bg = nt.nodes.new("ShaderNodeBackground")
out = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
print("gradient sky set")
# expect: gradient sky set
```

## 3. Never: Window or Camera coordinates
They paint the colours onto the screen, not the sky: the gradient moves with the framing and
looks flat from most cameras. The panel flags a World that uses them.

## Fog
A Volume Scatter or Principled Volume in the World's Volume socket makes haze, but it multiplies
render time, especially on the CPU. Keep density tiny (0.002-0.01) or skip it unless asked.
