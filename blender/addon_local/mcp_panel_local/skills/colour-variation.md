# colour-variation: colour and shading that survive the GLB (vertex colours, AO, palettes)

A prop in one flat colour looks like plastic. Real wood, stone and paint vary from part to part and
get darker in corners. Do this with things glTF carries: a few Principled materials, and a colour
attribute (vertex colours) that the material multiplies into Base Color.

## 1. A tint per part, stored as vertex colours
Every part gets its own slightly different shade. The material reads the attribute through a
Color Attribute node: that is what makes Blender's renders and viewport show it. (The GLB carries
the colours either way on 5.3.1, and three.js shows them; without the node the Blender view and the
game would differ.)

```python
import bpy, random
random.seed(7)                                    # same result every run
bpy.ops.object.select_all(action="SELECT")        # start clean: anything around the parts darkens the AO bake
bpy.ops.object.delete()
mat = bpy.data.materials.new("Planks")
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.42, 0.26, 0.13, 1)   # oak, linear
bsdf.inputs["Roughness"].default_value = 0.75
attr = nt.nodes.new("ShaderNodeVertexColor")      # the "Color Attribute" node
attr.layer_name = "Col"
mix = nt.nodes.new("ShaderNodeMix")
mix.data_type = "RGBA"
mix.blend_type = "MULTIPLY"
mix.inputs["Factor"].default_value = 1.0
mix.inputs["A"].default_value = (0.42, 0.26, 0.13, 1)
nt.links.new(attr.outputs["Color"], mix.inputs["B"])
nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

planks = []
for i in range(5):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.1 + i * 0.21))
    p = bpy.context.active_object
    p.name = f"Plank_{i}"
    p.scale = (1.0, 0.2, 0.1)
    bpy.ops.object.transform_apply(scale=True)
    p.data.materials.append(mat)
    col = p.data.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    k = random.uniform(0.72, 1.0)                 # +-16% around 0.86; never above 1 (see below)
    warm = random.uniform(0.95, 1.0)
    for c in col.data:
        c.color = (k, k * warm, k * 0.95, 1)
    planks.append(p)
ks = [p.data.color_attributes["Col"].data[0].color[0] for p in planks]
print("planks with colour attribute:", len(ks), "spread", "ok" if max(ks) - min(ks) > 0.1 else "too flat")
# expect: planks with colour attribute: 5
```

Spread the tints about +-12-16% around their middle. Under +-10% the parts read as one flat colour
(the 12-19 crate's planks differed too little); past +-25% it reads as a toy.
**Keep every tint at 1.0 or below.** A colour attribute stores 0-1, so `min(k, 1)` on k from 0.85 to
1.15 makes half the parts exactly 1.0, the same shade (the 12-20 Qwen crate came out one flat colour
this way). Use k from 0.72 to 1.0 and make the material's base colour about 15% brighter instead.
Colours here are linear (what the shader uses); sRGB picker values look brighter.

## 2. Darker corners (ambient occlusion) baked into the vertex colours
Cycles can bake AO straight into a colour attribute: no UVs, no image. Run it on the finished,
joined mesh. It needs enough vertices to show: a bevelled or subdivided mesh, not a bare cube.

```python
import bpy
bpy.ops.object.select_all(action="DESELECT")
for o in bpy.data.objects:
    if o.name.startswith("Plank_"):
        o.select_set(True)
bpy.context.view_layer.objects.active = bpy.data.objects["Plank_0"]
bpy.ops.object.join()
body = bpy.context.active_object
body.name = "PlankStack"
ao = body.data.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
body.data.color_attributes.active_color = ao      # the bake writes into the active attribute
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"                          # the GPU belongs to the local model
sc.cycles.samples = 16
sc.render.bake.target = "VERTEX_COLORS"
bpy.ops.object.bake(type="AO")
vals = [c.color[0] for c in ao.data]
print("ao baked,", "varies" if max(vals) - min(vals) > 0.1 else "FLAT", "darkest", round(min(vals), 2),
      "lightest", round(max(vals), 2))
# expect: ao baked, varies
```

Then multiply it in like the tint: a second Color Attribute node (layer "AO") into another
Multiply Mix before Base Color. glTF exports one colour attribute per mesh, so for export combine
them: multiply AO into "Col" and keep only "Col".

```python
import bpy
me = bpy.data.objects["PlankStack"].data
col, ao = me.color_attributes["Col"], me.color_attributes["AO"]
for c, a in zip(col.data, ao.data):
    c.color = tuple(c.color[i] * a.color[i] for i in range(3)) + (1,)
me.color_attributes.remove(me.color_attributes["AO"])
me.color_attributes.active_color = me.color_attributes["Col"]
print("colour attributes:", [a.name for a in me.color_attributes])
# expect: colour attributes: ['Col']
```

Check that the colours export (outside Game asset mode; there the panel checks it when you finish).
The file goes to Blender's own session temp folder, which Blender empties when it closes:

```python
import bpy, os
o = bpy.data.objects["PlankStack"]
bpy.ops.object.select_all(action="DESELECT")
o.select_set(True)
path = os.path.join(bpy.app.tempdir, "colour_check.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=path)
new = [x for x in bpy.data.objects if x not in before]
kept = [a.name for x in new if x.type == "MESH" for a in x.data.color_attributes]
for x in new:
    bpy.data.objects.remove(x, do_unlink=True)
print("colour attributes after re-import:", "kept" if kept else "LOST", kept)
# expect: colour attributes after re-import: kept
```

## 3. Small palettes that read well (linear values for the shader)
| Material | Base colour (linear) | Roughness | Metallic |
|---|---|---|---|
| Oak, unfinished | 0.42, 0.26, 0.13 | 0.6-0.8 | 0 |
| Dark stained wood | 0.15, 0.08, 0.04 | 0.5-0.7 | 0 |
| Pine, pale | 0.60, 0.45, 0.28 | 0.7 | 0 |
| Iron / steel | 0.56, 0.57, 0.58 | 0.3-0.6 | 1 |
| Rusty iron (dielectric) | 0.25, 0.10, 0.04 | 0.85 | 0 |
| Brass | 0.91, 0.78, 0.42 | 0.2-0.4 | 1 |
| Rope / burlap | 0.45, 0.36, 0.22 | 0.9 | 0 |
| Stone, grey | 0.25-0.30 | 0.8-0.95 | 0 |
| Red brick | 0.30, 0.08, 0.05 | 0.85 | 0 |
| Black rubber | 0.03 | 0.85 | 0 |
| White plastic | 0.70-0.80 | 0.3-0.5 | 0 |
Pick one main material, one secondary and at most one accent per prop. Avoid pure black (0) and
pure white (1) on non-metals. Metals are metallic 1 with a bright base colour; dirt and rust on
them are separate non-metal parts or materials.

Metal and dielectric values adapted from EL4CTEO/blender-skills (blender-pbr-materials/pbr-values, MIT),
converted to linear. Vertex-colour approach after arjun988/blender-skills (lowpoly-style, MIT).
