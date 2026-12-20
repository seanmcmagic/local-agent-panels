"""Geometry Nodes scatter, built by the panel so a local model only chooses numbers.

scatter() makes one object "Scatter_<name>" whose Geometry Nodes modifier reads the ground, spreads points with
Poisson-disk spacing (so instances don't overlap), keeps only flat-enough ground inside a ring (a clearing
stays empty), drops points too close to the objects to avoid (the campfire, a tent), and puts a random piece of
the source collection on each point with random turn and size. Instances stay instances (cheap to draw). The
count is cut until the triangles fit the budget. Everything uses Blender's Python API only.
"""
import math

import bpy


def _src_objects(sources):
    """A collection (by name) or a list of object names -> (collection, [objects])."""
    if isinstance(sources, str):
        sources = [sources]
    sources = [s for s in sources if s]
    if len(sources) == 1 and sources[0] in bpy.data.collections:
        coll = bpy.data.collections[sources[0]]
        return coll, [o for o in coll.all_objects if o.type == "MESH"]
    objs = []
    for n in sources:
        o = bpy.data.objects.get(n)
        if not o:
            colls = [c.name for c in bpy.data.collections if c.name.startswith("Lib_")]
            raise ValueError(f"No object or collection called '{n}'." +
                             (f" Library collections: {', '.join(colls)}" if colls else ""))
        objs.append(o)
    return None, objs


def footprint(objs):
    """Largest half-width (XY radius) of the source pieces, in metres, at scale 1."""
    r = 0.0
    for o in objs:
        d = o.dimensions
        sx, sy = (o.scale.x or 1), (o.scale.y or 1)
        r = max(r, 0.5 * max(d.x / abs(sx), d.y / abs(sy)))
    return max(r, 0.05)


def _source_collection(name, objs):
    """Put the source pieces in a hidden collection (instanced at the origin, not drawn where they stand)."""
    from .assets import library_collection
    coll = library_collection(f"Lib_{name}_src")
    for o in objs:
        if coll not in o.users_collection:
            coll.objects.link(o)
        for c in list(o.users_collection):
            if c is not coll and not c.name.startswith("Lib_"):
                c.objects.unlink(o)
    return coll


def _tree(name):
    nt = bpy.data.node_groups.new(f"Scatter_{name}", "GeometryNodeTree")
    nt.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    nt.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    return nt


def _math(nt, op, a=None, b=None, value=None):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def _random(nt, kind, lo, hi, seed):
    n = nt.nodes.new("FunctionNodeRandomValue")
    n.data_type = kind
    ins = [s for s in n.inputs if s.enabled]
    # enabled inputs: Min, Max, (Probability for BOOLEAN), ID, Seed
    ins[0].default_value, ins[1].default_value = lo, hi
    next(s for s in ins if s.name == "Seed").default_value = seed
    return next(s for s in n.outputs if s.enabled)


def build(name, ground, coll, avoid, center, inner, outer, max_slope, spacing, density, scale_min, scale_max,
          seed):
    nt = _tree(name)
    N = nt.nodes
    L = nt.links
    gin = N.new("NodeGroupInput")
    gout = N.new("NodeGroupOutput")
    gi = N.new("GeometryNodeObjectInfo")
    gi.transform_space = "RELATIVE"
    gi.inputs["Object"].default_value = ground
    dist = N.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"
    dist.inputs["Distance Min"].default_value = spacing
    dist.inputs["Density Max"].default_value = density
    dist.inputs["Seed"].default_value = seed
    L.new(gi.outputs["Geometry"], dist.inputs["Mesh"])
    # where: flat enough, and inside the ring around the centre
    nrm = N.new("GeometryNodeInputNormal")
    sep_n = N.new("ShaderNodeSeparateXYZ")
    L.new(nrm.outputs["Normal"], sep_n.inputs[0])
    flat = _math(nt, "GREATER_THAN", sep_n.outputs["Z"], math.cos(math.radians(max_slope)))
    pos = N.new("GeometryNodeInputPosition")
    sep_p = N.new("ShaderNodeSeparateXYZ")
    L.new(pos.outputs["Position"], sep_p.inputs[0])
    dx = _math(nt, "SUBTRACT", sep_p.outputs["X"], center[0])
    dy = _math(nt, "SUBTRACT", sep_p.outputs["Y"], center[1])
    r = _math(nt, "SQRT", _math(nt, "ADD", _math(nt, "MULTIPLY", dx, dx), _math(nt, "MULTIPLY", dy, dy)))
    keep = _math(nt, "MULTIPLY", flat, _math(nt, "GREATER_THAN", r, inner))
    if outer and outer > 0:
        keep = _math(nt, "MULTIPLY", keep, _math(nt, "LESS_THAN", r, outer))
    L.new(keep, dist.inputs["Selection"])
    pts = dist.outputs["Points"]
    # not too close to the objects to avoid
    if avoid:
        join = N.new("GeometryNodeJoinGeometry")
        for o, _clear in avoid:
            oi = N.new("GeometryNodeObjectInfo")
            oi.transform_space = "RELATIVE"
            oi.inputs["Object"].default_value = o
            L.new(oi.outputs["Geometry"], join.inputs[0])
        prox = N.new("GeometryNodeProximity")
        L.new(join.outputs[0], prox.inputs[0])
        clear = max(c for _o, c in avoid)
        near = _math(nt, "LESS_THAN", prox.outputs["Distance"], clear)
        dele = N.new("GeometryNodeDeleteGeometry")
        dele.domain = "POINT"
        L.new(pts, dele.inputs["Geometry"])
        L.new(near, dele.inputs["Selection"])
        pts = dele.outputs["Geometry"]
    ci = N.new("GeometryNodeCollectionInfo")
    ci.transform_space = "ORIGINAL"
    ci.inputs["Collection"].default_value = coll
    ci.inputs["Separate Children"].default_value = True
    ci.inputs["Reset Children"].default_value = True
    iop = N.new("GeometryNodeInstanceOnPoints")
    L.new(pts, iop.inputs["Points"])
    L.new(ci.outputs[0], iop.inputs["Instance"])
    iop.inputs["Pick Instance"].default_value = True
    n_src = max(1, len([o for o in coll.all_objects if o.type == "MESH"]))
    L.new(_random(nt, "INT", 0, n_src - 1, seed + 1), iop.inputs["Instance Index"])
    turn = N.new("ShaderNodeCombineXYZ")
    L.new(_random(nt, "FLOAT", 0.0, 2 * math.pi, seed + 2), turn.inputs["Z"])
    L.new(turn.outputs[0], iop.inputs["Rotation"])   # upright, turned at random (trees must not lean)
    L.new(_random(nt, "FLOAT", scale_min, scale_max, seed + 3), iop.inputs["Scale"])
    L.new(iop.outputs["Instances"], gout.inputs[0])
    return nt, dist


def count(obj):
    """(instances, triangles) the scatter object really draws (depsgraph instances x each piece's triangles)."""
    deps = bpy.context.evaluated_depsgraph_get()
    tri_cache, n, tris = {}, 0, 0
    for inst in deps.object_instances:
        if not inst.is_instance or inst.parent is None or inst.parent.original != obj:
            continue
        src = inst.object.original
        if src.name not in tri_cache:
            ev = inst.object
            m = ev.to_mesh() if hasattr(ev, "to_mesh") else None
            tri_cache[src.name] = sum(len(p.vertices) - 2 for p in m.polygons) if m else 0
            if m:
                ev.to_mesh_clear()
        n += 1
        tris += tri_cache[src.name]
    return n, tris


def scatter(name, ground, sources, count_target=0, density=0.5, center=(0, 0), inner_radius=0.0,
            outer_radius=0.0, max_slope=30.0, scale_min=0.8, scale_max=1.2, avoid=(), clearance=1.0,
            spacing=0.0, max_triangles=100_000, seed=0):
    """Make or remake Scatter_<name>. Returns a report dict."""
    g = bpy.data.objects.get(ground)
    if not g or g.type != "MESH":
        meshes = [o.name for o in bpy.context.scene.objects if o.type == "MESH"]
        raise ValueError(f"No ground mesh called '{ground}'. Meshes: {', '.join(meshes[:30])}")
    coll, objs = _src_objects(sources)
    if not objs:
        raise ValueError("The sources hold no mesh objects.")
    if coll is None:
        coll = _source_collection(name, objs)
    elif coll.name not in [c.name for c in bpy.data.collections if c.name.startswith("Lib_")]:
        coll = _source_collection(name, objs)
    av = []
    for n in avoid or ():
        o = bpy.data.objects.get(n)
        if o is None:
            raise ValueError(f"No object called '{n}' to keep clear of.")
        av.append((o, float(clearance)))
    # spacing: at least one piece's width at the largest scale, so pieces never overlap
    min_space = 2 * footprint(objs) * max(scale_max, scale_min)
    spacing = max(float(spacing or 0), min_space)
    old = bpy.data.objects.get(f"Scatter_{name}")
    if old:
        tree = old.modifiers[0].node_group if old.modifiers and old.modifiers[0].type == "NODES" else None
        bpy.data.objects.remove(old, do_unlink=True)
        if tree and tree.users == 0:
            bpy.data.node_groups.remove(tree)
    mesh = bpy.data.meshes.new(f"Scatter_{name}")
    obj = bpy.data.objects.new(f"Scatter_{name}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if density <= 0:
        density = 0.5
    nt, dist = build(name, g, coll, av, center, float(inner_radius or 0), float(outer_radius or 0),
                     float(max_slope), spacing, float(density), float(scale_min), float(scale_max), int(seed))
    mod = obj.modifiers.new("Scatter", "NODES")
    mod.node_group = nt
    obj["ring_center"] = [float(center[0]), float(center[1])]   # the panel's camera framing keeps a clearing in view
    obj["ring_inner"] = float(inner_radius or 0)
    bpy.context.view_layer.update()
    n, tris = count(obj)
    tries, cut = 0, False
    want = int(count_target or 0)
    while tries < 6 and n > 0 and ((max_triangles and tris > max_triangles) or (want and n > want * 1.15)):
        k = 1.0
        if max_triangles and tris > max_triangles:
            k = min(k, 0.95 * max_triangles / tris)
            cut = True
        if want and n > want:
            k = min(k, want / n)
        dist.inputs["Density Max"].default_value *= k
        bpy.context.view_layer.update()
        n, tris = count(obj)
        tries += 1
    rep = {"object": obj.name, "instances": n, "triangles": tris, "spacing_m": round(spacing, 2),
           "density_per_m2": round(dist.inputs["Density Max"].default_value, 4), "pieces": len(objs),
           "source_collection": coll.name}
    if want and n < want * 0.6 and cut:
        rep["note"] = (f"Cut to {n} (asked {want}) to stay under max_triangles={max_triangles:,}: each piece is "
                       f"about {tris // max(n, 1):,} triangles. Decimate the sources (assets tool max_triangles) "
                       "for more copies.")
    elif want and n < want * 0.6:
        rep["note"] = (f"Only {n} fit (asked {want}): the ring is too small for the spacing, or too much ground is "
                       "steep or kept clear. Widen outer_radius, lower scale_max or raise max_slope.")
    if max_triangles and tris > max_triangles:
        rep["note"] = f"Still {tris:,} triangles: the pieces are heavy. Decimate the sources or pick lighter ones."
    return rep


def grow(name, fraction):
    """Show only `fraction` of a scatter's points (Density Factor), for the step-by-step reveal while a viewer
    watches; 1.0 puts every point back."""
    obj = bpy.data.objects.get(f"Scatter_{name}")
    if not obj or not obj.modifiers or obj.modifiers[0].type != "NODES":
        return False
    dist = next((n for n in obj.modifiers[0].node_group.nodes if n.type == "DISTRIBUTE_POINTS_ON_FACES"), None)
    if dist is None:
        return False
    dist.inputs["Density Factor"].default_value = max(0.0, min(1.0, fraction))
    obj.update_tag()
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                area.tag_redraw()
    return True
