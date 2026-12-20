# materials: colours that actually render

## Colour goes on the shader, not on diffuse_color
material.diffuse_color only tints the Solid viewport. Renders, Material Preview and GLB export
read the Principled BSDF inputs. Set those (you may also set diffuse_color to match, so the
Solid viewport shows roughly the same colour).

```python
import bpy
def paint(name, rgb, rough=0.5, metal=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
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
mat.use_nodes = True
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
mat.use_nodes = True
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
