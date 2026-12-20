# scatter-with-geometry-nodes: trees, rocks and grass over the ground, without overlaps, under a budget

Use the **scatter tool** for this. It builds the Geometry Nodes setup below for you, keeps copies apart so
none overlap, leaves a clear circle (a clearing, a campfire), stays off steep ground, and cuts the count
until the triangles fit `max_triangles`. It answers with how many copies landed and what they cost.

## How to call it
1. Make or fetch the source pieces, at real size, standing on z = 0:
   - from Poly Haven: `assets` action=get, id="rock_moss_set_01", library=true. A set's pieces each
     become a source (six rocks here), decimated to 2,000 triangles each unless you say otherwise.
     It answers with the collection name, e.g. "Lib_rock_moss_set_01".
   - or build simple ones in run_python (a low-poly tree below) and pass their names.
2. Call `scatter` with name, ground, sources and the area:
   - a ring of trees around a clearing: center=[0, 0], inner_radius=9, outer_radius=35, count=60
   - rocks near a campfire but not on it: avoid=["Campfire"], clearance=1.5, count=12
   - grass all over: outer_radius=0 (whole ground), max_slope=25, count=300, small scale_min/max
3. Read the answer. "instances" is how many landed. If it is far below `count`, the note says why
   (budget, area too small, ground too steep).

## Triangle budget for games
Each copy costs its source's triangles. Rules of thumb for a three.js scene (desktop):
| Kind | Triangles per piece | How many |
|---|---|---|
| Tree (low-poly) | 100-600 | 30-150 |
| Rock (decimated scan) | 500-2,000 | 10-60 |
| Grass clump / small plant | 20-200 | 100-1,000 |
Scanned Poly Haven trees are 1-17 million polygons: far too heavy for a game. Build low-poly trees, or
decimate hard (`max_triangles` on the assets tool). The whole environment budget is in the mode rules.

## Low-poly tree sources (when the scanned ones are too heavy)
Three variants, about 130 triangles each, in a hidden collection so only the copies show.

```python
import bpy, math

coll = bpy.data.collections.get("TreeSources") or bpy.data.collections.new("TreeSources")
if coll.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(coll)

def material(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 0.9
    m.diffuse_color = (*rgb, 1)          # what Solid view shows
    return m

bark, leaf = material("Bark", (0.20, 0.12, 0.06)), material("Leaves", (0.08, 0.25, 0.07))
names = []
for i, (h, r) in enumerate([(6.0, 1.6), (8.0, 1.9), (5.0, 1.4)]):
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.18, depth=h * 0.35, location=(0, 0, h * 0.175))
    trunk = bpy.context.active_object
    trunk.data.materials.append(bark)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r, depth=h * 0.75, location=(0, 0, h * 0.6))
    crown = bpy.context.active_object
    crown.data.materials.append(leaf)
    with bpy.context.temp_override(active_object=trunk, selected_editable_objects=[trunk, crown]):
        bpy.ops.object.join()
    trunk.name = f"TreeSrc_{i}"
    for c in list(trunk.users_collection):
        c.objects.unlink(trunk)
    coll.objects.link(trunk)
    names.append(trunk.name)
tris = [sum(len(p.vertices) - 2 for p in bpy.data.objects[n].data.polygons) for n in names]
print("sources", names, "triangles", tris)
# expect: sources ['TreeSrc_0', 'TreeSrc_1', 'TreeSrc_2']
```

Then: `scatter` name="Trees", ground="Ground", sources=["TreeSrc_0", "TreeSrc_1", "TreeSrc_2"],
center=[0, 0], inner_radius=9, outer_radius=38, count=80, scale_min=0.8, scale_max=1.3.
The scatter tool hides the source collection itself.

## What the scatter tool builds (to read, or to adjust by hand)
The node tree on the "Scatter_<name>" object, written out in plain bpy. It runs as it is; use it to
change one detail the tool has no setting for.

```python
import bpy, math

bpy.ops.mesh.primitive_grid_add(x_subdivisions=40, y_subdivisions=40, size=40)
ground = bpy.context.active_object
ground.name = "Ground"
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.5, location=(0, 0, 0.4))
rock = bpy.context.active_object
rock.name = "RockSrc"
src = bpy.data.collections.new("RockSources")
bpy.context.scene.collection.children.link(src)
for c in list(rock.users_collection):
    c.objects.unlink(rock)
src.objects.link(rock)
bpy.context.view_layer.layer_collection.children[src.name].exclude = True   # hidden, still instanced

nt = bpy.data.node_groups.new("ScatterRocks", "GeometryNodeTree")
nt.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
nt.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
N, L = nt.nodes, nt.links
gout = N.new("NodeGroupOutput")
info = N.new("GeometryNodeObjectInfo")
info.transform_space = "RELATIVE"
info.inputs["Object"].default_value = ground
dist = N.new("GeometryNodeDistributePointsOnFaces")
dist.distribute_method = "POISSON"                 # Poisson disk: points keep Distance Min apart
dist.inputs["Distance Min"].default_value = 2.0     # at least one piece's width at its largest scale
dist.inputs["Density Max"].default_value = 0.05     # points per square metre, at most
L.new(info.outputs["Geometry"], dist.inputs["Mesh"])
coll = N.new("GeometryNodeCollectionInfo")
coll.inputs["Collection"].default_value = src
coll.inputs["Separate Children"].default_value = True
coll.inputs["Reset Children"].default_value = True
inst = N.new("GeometryNodeInstanceOnPoints")
inst.inputs["Pick Instance"].default_value = True
L.new(dist.outputs["Points"], inst.inputs["Points"])
L.new(coll.outputs[0], inst.inputs["Instance"])
turn = N.new("FunctionNodeRandomValue")
turn.data_type = "FLOAT_VECTOR"
turn.inputs["Max"].default_value = (0, 0, 2 * math.pi)       # random turn around Z only: stays upright
L.new(turn.outputs["Value"], inst.inputs["Rotation"])
L.new(inst.outputs["Instances"], gout.inputs[0])

holder = bpy.data.objects.new("Scatter_Rocks", bpy.data.meshes.new("Scatter_Rocks"))
bpy.context.scene.collection.objects.link(holder)
holder.modifiers.new("Scatter", "NODES").node_group = nt
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
copies = sum(1 for i in deps.object_instances if i.is_instance and i.parent and i.parent.original == holder)
print("copies", copies, "ok" if 40 <= copies <= 90 else "check the numbers")
# expect: ok
```

Notes:
- `Distance Min` spaces the points, not the pieces: set it to at least 2 x the piece's half-width x
  scale_max, or big copies overlap. The tool does this for you.
- Keep the copies as instances (no Realize Instances): cheap to draw, and the panel's GLB export writes
  them out (Geometry Nodes instances are exported as meshes).
- An object's own mesh on a scatter holder is empty, so counting `obj.data.polygons` says 0 triangles.
  Count copies through `depsgraph.object_instances`, as above (the panel's budget check does).
- To scatter on part of the ground only, the tool uses the distance from `center` and the face normal's Z
  (flatness) as the Selection of Distribute Points on Faces.
