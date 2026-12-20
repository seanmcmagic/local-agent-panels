# bake-to-textures: make procedural materials survive the GLB export

glTF only carries Principled values and image textures. Noise, Voronoi, Color Ramp and other node
setups are dropped on export. To keep the look, bake them into an image on the object's UVs and wire
that image into the Principled BSDF. Do it at the end, on the finished mesh.

**For small props, don't bake.** Two or three Principled colours plus vertex colours
(see colour-variation) export as they are and cost nothing. Bake only a look that really needs
procedural detail, and first join the parts that share that material into one mesh
(`bpy.ops.object.join()`), so they get one UV layout and one image. Baking parts separately into one
shared image makes them overwrite each other.

Steps: unwrap (Smart UV Project), add an image and an Image Texture node that is the active node, bake
on the CPU with Cycles, then connect the image to Base Color and remove the procedural nodes.
Sizes: 512 px for props, 1024 for a hero asset. Bake with only a few samples: diffuse colour needs no
lighting. Bakes take seconds to minutes on the CPU; keep the resolution small while testing.

```python
import bpy
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.5))
o = bpy.context.active_object
o.name = "Box"
mat = bpy.data.materials.new("Rusty")
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 8
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.25, 0.12, 0.05, 1)
ramp.color_ramp.elements[1].color = (0.55, 0.35, 0.2, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
o.data.materials.append(mat)
print("procedural material ready")
# expect: procedural material ready
```

## 1. Unwrap
```python
import bpy
o = bpy.data.objects["Box"]
bpy.ops.object.select_all(action="DESELECT")
o.select_set(True)
bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
bpy.ops.object.mode_set(mode="OBJECT")
print("uv layers", [u.name for u in o.data.uv_layers])
# expect: uv layers ['UVMap']
```

## 2. Bake the colour into an image
```python
import bpy
o = bpy.data.objects["Box"]
mat = o.active_material
nt = mat.node_tree
img = bpy.data.images.new("Box_BaseColor", 256, 256)      # 512-1024 for the real asset
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = img
nt.nodes.active = tex                                      # the bake writes into the active image node
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"                                   # the GPU belongs to the local model
sc.cycles.samples = 4
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=8)
img.pack()                                                 # keeps it inside the .blend; the GLB embeds it
px = img.pixels[:]
shades = len({round(px[i], 2) for i in range(0, len(px), 4)})
print("baked", img.size[0], "px,", "varied" if shades > 5 else "FLAT", "colour,", shades, "shades")
# expect: px, varied colour
```

## 3. Rewire and remove the procedural nodes
```python
import bpy
mat = bpy.data.objects["Box"].active_material
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
for n in [n for n in nt.nodes if n.type in ("TEX_NOISE", "VALTORGB", "TEX_VORONOI", "TEX_WAVE")]:
    nt.nodes.remove(n)
print("nodes now", sorted(n.type for n in nt.nodes))
# expect: 'TEX_IMAGE'
```

Roughness can be baked the same way (type "ROUGHNESS", a data image, connected to Roughness).
Since 5.3 set colour spaces by their standard id, which works with any colour config:
`img.colorspace_settings.interop_id = "data"` for roughness and normal maps (shows as Non-Color),
`"srgb_rec709_display"` for colour. 5.3 also bakes small and thin triangles and margins better.

```python
import bpy
rough = bpy.data.images.new("Box_Roughness", 256, 256)
rough.colorspace_settings.interop_id = "data"
print("roughness image colour space:", rough.colorspace_settings.name)
# expect: roughness image colour space: Non-Color
```
A normal map needs a high-poly source and is rarely worth it for small props; use bevels instead.

Ideas adapted from EL4CTEO/blender-skills (blender-texture-baking, MIT).
