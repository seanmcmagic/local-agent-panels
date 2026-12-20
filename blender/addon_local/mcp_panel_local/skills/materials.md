# materials: colours that actually render

## Colour goes on the shader, not on diffuse_color
material.diffuse_color only tints the Solid viewport. Renders, Material Preview and GLB export
read the Principled BSDF inputs. Set those (you may also set diffuse_color to match, so the
Solid viewport shows roughly the same colour).

```python
import bpy
def paint(name, rgb, rough=0.5, metal=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    mat.diffuse_color = (*rgb, 1)          # Solid viewport only
    return mat
bpy.ops.mesh.primitive_cube_add(location=(0, 0, 1))
cube = bpy.context.active_object
cube.data.materials.append(paint("RedPaint", (0.7, 0.05, 0.04), rough=0.4))
print("painted", cube.name)
```

## Common looks (Principled BSDF input names in 5.3)
- Glow / lamp: "Emission Color" plus "Emission Strength" 5-50.
- Glass: "Transmission Weight" 1, "Roughness" 0-0.05, "IOR" 1.45.
- Metal: "Metallic" 1, "Roughness" 0.2-0.4.
- Water: dark blue base, "Roughness" 0.05, a little "Transmission Weight"; it mostly shows
  the sky's reflection, so a purple sky gives purple water.

```python
import bpy
mat = bpy.data.materials.new("LampGlow")
b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Emission Color"].default_value = (1.0, 0.85, 0.5, 1)
b.inputs["Emission Strength"].default_value = 20
print("glow ready")
```

## Variation without textures
Noise Texture into a Color Ramp into Base Color breaks up flat colour (rock, sand, grass).

```python
import bpy
mat = bpy.data.materials.new("Rock")
nt = mat.node_tree
b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 6
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.12, 0.1, 0.09, 1)
ramp.color_ramp.elements[1].color = (0.35, 0.3, 0.26, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
print("rock material ready")
```

## The viewport stays Solid while the local model works
Solid shading keeps GPU memory free for the model. Your materials still apply: check colours with
look (it shows Solid colours when you set diffuse_color too) and leave the shading alone; the
panel puts it back to Solid if you change it.

## New in 5.3 (Scene mode: renders only, the GLB does not carry these)
Dispersion: glass and gems that split light into rainbow colours (Cycles). Set Transmission to 1
and the Dispersion Scale above 0.

```python
import bpy
gem = bpy.data.materials.new("Diamond")
b = next(n for n in gem.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
b.inputs["Transmission Weight"].default_value = 1.0
b.inputs["Roughness"].default_value = 0.0
b.inputs["IOR"].default_value = 2.42                              # diamond
b.inputs["Transmission Dispersion Scale"].default_value = 1.0
b.inputs["Transmission Dispersion Abbe Number"].default_value = 55
print("dispersion", b.inputs["Transmission Dispersion Scale"].default_value)
# expect: dispersion 1.0
```

A different colour per object from one material: shader trees now have Index Switch (and Switch,
Boolean Math, Integer Math, Get Vector Component). Object Info's Random picks a colour per object.

```python
import bpy
mat = bpy.data.materials.new("Bricks")
nt = mat.node_tree
b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
info = nt.nodes.new("ShaderNodeObjectInfo")
three = nt.nodes.new("ShaderNodeMath"); three.operation = "MULTIPLY"; three.inputs[1].default_value = 3
pick = nt.nodes.new("GeometryNodeIndexSwitch")
pick.data_type = "RGBA"
while len(pick.index_switch_items) < 3:
    pick.index_switch_items.new()
for i, c in enumerate([(0.30, 0.08, 0.05, 1), (0.36, 0.12, 0.06, 1), (0.25, 0.07, 0.05, 1)]):
    pick.inputs[i + 1].default_value = c
nt.links.new(info.outputs["Random"], three.inputs[0])
nt.links.new(three.outputs[0], pick.inputs["Index"])
nt.links.new(pick.outputs[0], b.inputs["Base Color"])
print("index switch colours", len(pick.index_switch_items))
# expect: index switch colours 3
```

For a game asset use colour-variation instead (vertex colours export; these nodes don't).
