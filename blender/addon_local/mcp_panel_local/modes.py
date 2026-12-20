"""Build modes (Blender's templates as starting points). v1 ships two: Scene (default) and Game asset -> GLB.

A mode changes the model's rules, the guides it is pointed at and the checks the panel runs. When a request
names no mode, the chat shows a "Which kind of build?" card (drawn by __init__.py) and starts with the guess
after CARD_WAIT seconds. Everything here except the guess runs on Blender's main thread.
"""
import math
import os
import re

import bpy

CARD_WAIT = 20          # seconds before the card starts with its pick
TRI_BUDGET = 20000      # whole asset; the export-glb guide gives the per-prop numbers

MODES = {
    "scene": {
        "label": "Scene", "sub": "General: build and light", "icon": "sun",
        "guides": "build-a-scene, sky-and-world, camera-framing, materials, lighting-and-render",
        "checks": "camera frame, sky coordinates, stage progress",
        "rules": "",
    },
    "game_asset": {
        "label": "Game asset", "sub": "GLB for three.js", "icon": "box",
        "guides": "export-glb-for-threejs, bevel-and-normals, colour-variation, wear-and-imperfection, "
                  "real-world-sizes, bake-to-textures, modeling-basics",
        "checks": f"triangles under {TRI_BUDGET // 1000}k, materials that export, transforms applied, origin "
                  "at the base, export and re-import",
        "rules": ("MODE: game asset for a three.js game. Build ONE asset at real size in metres, centred on the "
                  "origin and standing on the ground (z = 0). Read the export-glb-for-threejs guide first, then "
                  "real-world-sizes, bevel-and-normals and colour-variation (wear-and-imperfection for a used look). "
                  f"Keep the whole asset under {TRI_BUDGET:,} triangles. Use only Principled BSDF materials "
                  "with plain values or image textures: procedural textures (Noise, Voronoi, Color Ramp...) "
                  "do not export. Parent every part to one root object (or join them), apply rotation and "
                  "scale, and put the root's origin at the base. No camera, lights or ground plane are "
                  "needed. Do not export or re-import it yourself: when you finish, the panel exports it to GLB, imports "
                  "it back in a throw-away scene and tells you what to fix. Close every visible side, let parts "
                  "overlap 1-2 cm so no gaps show (a lid plank must reach the rails), give each part its own shade "
                  "(+-12-15%), and after building apply at least the nudge step of wear-and-imperfection."),
    },
}
ORDER = ["game_asset", "scene"]  # tile order on the card
LATER = "Sculpting, 2D Animation, Storyboarding, VFX and Video Editing are coming later."

# Named outright: no card. Hinted: the card opens with that tile picked.
EXPLICIT = {"game_asset": r"three\.?js|\bglb\b|\bgltf\b|game[- ](asset|model|prop|ready)|for (my|a|the) game"}
HINTS = {"game_asset": r"\b(prop|asset|crate|barrel|chest|sword|axe|shield|weapon|tree|rock|chair|table|"
                       r"character|creature|low[- ]?poly|lowpoly|vehicle|car|house|tower|fence)s?\b"}


def guess(text):
    """(mode id, named outright?) for a request."""
    t = (text or "").lower()
    for mode, rx in EXPLICIT.items():
        if re.search(rx, t):
            return mode, True
    for mode, rx in HINTS.items():
        if re.search(rx, t):
            return mode, False
    return "scene", False


# ------------------------------------------------------------ scene state ----

def _meshes(sc=None):
    sc = sc or bpy.context.scene
    return [o for o in sc.objects if o.type == "MESH"]


def scene_kind():
    """'empty', 'default' (the untouched startup cube, light and camera) or 'work'."""
    objs = list(bpy.context.scene.objects)
    if not objs:
        return "empty"
    names = sorted(o.name for o in objs)
    if names == ["Camera", "Cube", "Light"]:
        cube = bpy.data.objects["Cube"]
        if len(cube.data.vertices) == 8 and tuple(cube.location) == (0, 0, 0):
            return "default"
    return "work"


def clear_scene():
    """Empty the current scene's objects (data blocks, not a file reload, so the chat column stays)."""
    for o in list(bpy.context.scene.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


# --------------------------------------------------------- game-asset checks ----

PROCEDURAL = {"TEX_NOISE", "TEX_VORONOI", "TEX_WAVE", "TEX_GRADIENT", "TEX_MAGIC", "TEX_CHECKER", "TEX_BRICK",
              "TEX_MUSGRAVE", "TEX_WHITE_NOISE", "VALTORGB", "TEX_GABOR"}


def triangles(objs=None):
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objs if objs is not None else _meshes():
        ev = o.evaluated_get(deps)
        m = ev.to_mesh()
        total += sum(len(p.vertices) - 2 for p in m.polygons)
        ev.to_mesh_clear()
    return total


def material_problems(objs=None):
    """{material name: reason} for materials glTF will not carry over as they look."""
    bad = {}
    for o in objs if objs is not None else _meshes():
        for slot in o.material_slots:
            mat = slot.material
            if not mat or mat.name in bad:
                continue
            if not mat.use_nodes or not mat.node_tree:
                continue
            nodes = mat.node_tree.nodes
            out = next((n for n in nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None) or \
                next((n for n in nodes if n.type == "OUTPUT_MATERIAL"), None)
            src = out.inputs["Surface"].links[0].from_node if out and out.inputs["Surface"].links else None
            if src is None or src.type != "BSDF_PRINCIPLED":
                bad[mat.name] = f"its surface is {src.type.replace('_', ' ').title() if src else 'not connected'}, " \
                                "not a Principled BSDF"
            elif any(n.type in PROCEDURAL for n in nodes):
                kinds = sorted({n.type.replace("TEX_", "").replace("VALTORGB", "Color Ramp").title()
                                for n in nodes if n.type in PROCEDURAL})
                bad[mat.name] = "procedural nodes (" + ", ".join(kinds) + ") do not export"
    return bad


def colour_spread(meshes):
    """(spread, n): how far the brightest part's average colour-attribute value is above the darkest's,
    as a fraction of the brightest; n = parts with a colour attribute."""
    means = []
    for o in meshes:
        ca = o.data.color_attributes.active_color or (o.data.color_attributes[0] if o.data.color_attributes else None)
        if ca and len(ca.data):
            step = max(1, len(ca.data) // 64)
            vals = [sum(ca.data[i].color[:3]) / 3 for i in range(0, len(ca.data), step)]
            means.append(sum(vals) / len(vals))
    if len(means) < 3 or max(means) <= 0:
        return None, len(means)
    return (max(means) - min(means)) / max(means), len(means)


def neighbour_gaps(meshes, lo=0.001, hi=0.03, limit=6):
    """Pairs of parts that almost touch: their world boxes overlap on two axes and are 1 mm - 3 cm apart on
    the third. In a prop these show as dark slits (a lid plank short of the rail, a wall short of a post).
    Pairs of the same size (planks next to planks) are skipped: spacing between them is usually meant."""
    from mathutils import Vector
    boxes = []
    for o in meshes:
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        boxes.append((o.name, Vector(map(min, *pts)), Vector(map(max, *pts))))
    found = []
    for i, (na, alo, ahi) in enumerate(boxes):
        for nb, blo, bhi in boxes[i + 1:]:
            seps = [max(alo[k] - bhi[k], blo[k] - ahi[k]) for k in range(3)]
            apart = [k for k in range(3) if seps[k] > 0]
            da, db = sorted(ahi - alo), sorted(bhi - blo)
            if all(abs(x - y) <= 0.15 * max(x, y, 1e-6) for x, y in zip(da, db)):
                continue  # two parts of the same kind side by side (planks, slats): a gap there is a design choice
            if len(apart) == 1 and lo < seps[apart[0]] <= hi and \
                    all(-seps[k] > 0.2 * min(ahi[k] - alo[k], bhi[k] - blo[k]) for k in range(3) if k != apart[0]):
                found.append((na, nb, round(seps[apart[0]] * 100, 1)))
                if len(found) >= limit:
                    return found
    return found


TOP_WORDS = re.compile(r"lid|top|roof|cap|cover|dome", re.I)
BOTTOM_WORDS = re.compile(r"bottom|floor|under|(^|[_ .])base", re.I)   # "LidBase" is part of a lid
FOOT_WORDS = re.compile(r"leg|foot|feet|wheel|stand|(^|[_ .])base", re.I)
FIN_OK = re.compile(r"handle|ring|hook|flame|fire|spark|smoke|antenna|flag|sign|arrow|board|post|chimney|"
                    r"light|bulb|knob|feather|leaf|branch|stem", re.I)


def shape_problems(meshes):
    """Cheap sanity checks on how the parts sit, by name and world box (the 12-19 chest passed every export
    check with its lid upside-down under the box and its metal bands standing up like fins):
    a lid/top part below the asset's middle; a part reaching below the feet or legs; thin parts sticking
    up past the top like fins. Returns problem strings."""
    from mathutils import Vector
    if len(meshes) < 2:
        return []
    bpy.context.view_layer.update()   # matrix_world is stale right after a script moves things
    box = {}
    for o in meshes:
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        box[o.name] = (Vector(map(min, *pts)), Vector(map(max, *pts)))
    zlo = min(b[0].z for b in box.values())
    zhi = max(b[1].z for b in box.values())
    h = max(zhi - zlo, 1e-6)
    mid = zlo + h / 2
    out = []
    tops = [n for n in box if TOP_WORDS.search(n) and not BOTTOM_WORDS.search(n)]
    for n in tops:
        lo, hi = box[n]
        if (lo.z + hi.z) / 2 < mid:
            out.append(f"'{n}' is a top part but sits in the lower half of the asset (centre {((lo.z + hi.z) / 2):.2f} m, "
                       f"asset {zlo:.2f}-{zhi:.2f} m): it is probably upside-down or rotated the wrong way.")
    feet = [n for n in box if FOOT_WORDS.search(n) and not TOP_WORDS.search(n)]
    if feet:
        floor = min(box[n][0].z for n in feet)
        below = [n for n in box if n not in feet and box[n][0].z < floor - max(0.02, 0.03 * h)]
        if below:
            out.append(f"{', '.join(below[:4])} reach{'es' if len(below) == 1 else ''} below the feet/legs "
                       f"({', '.join(feet[:2])} end at {floor:.2f} m). Nothing should hang under what the asset stands on.")
    if tops:
        foot = lambda n: (box[n][1].x - box[n][0].x) * (box[n][1].y - box[n][0].y)
        whole = (max(b[1].x for b in box.values()) - min(b[0].x for b in box.values())) * \
                (max(b[1].y for b in box.values()) - min(b[0].y for b in box.values()))
        big = [n for n in tops if foot(n) >= 0.25 * whole] or tops   # the real lid/roof, not a "Band_Top" strip
        roof = max(box[n][1].z for n in big)
        fins = []
        for n, (lo, hi) in box.items():
            dims = sorted(hi - lo)
            if n in big or FIN_OK.search(n) or dims[2] <= 0:
                continue
            if dims[0] < 0.12 * dims[2] and hi.z > roof + 0.05 * h and (hi.z - lo.z) > 0.5 * dims[2] * 0.2:
                fins.append(n)
        if fins:
            out.append(f"{', '.join(fins[:4])} stick{'s' if len(fins) == 1 else ''} up past the top ({roof:.2f} m) like "
                       "fins. Bands and trims should lie flat on the surface they wrap.")
    return out


def frame_for_review(turn=0):
    """Turn the first 3D viewport to a three-quarter view framed on the meshes, with material colours, for the
    look check. Returns what restore_view() needs to put the user's view back.
    Background runs have no GPU context: RegionView3D.update() crashes Blender there (5.3.1), so do nothing."""
    import mathutils
    if bpy.app.background:
        return None
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            region = next(r for r in area.regions if r.type == "WINDOW")
            r3d = space.region_3d
            mats = {}
            for o in _meshes():                      # Solid view shows diffuse_color: copy the shader colour in
                for sl in o.material_slots:
                    m = sl.material
                    if m and m.name not in mats and m.node_tree:
                        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                        if bsdf and not bsdf.inputs["Base Color"].is_linked:
                            mats[m.name] = tuple(m.diffuse_color)
                            m.diffuse_color = tuple(bsdf.inputs["Base Color"].default_value)
            saved = (space, r3d.view_rotation.copy(), r3d.view_location.copy(), r3d.view_distance,
                     r3d.view_perspective, space.shading.color_type, space.overlay.show_overlays, mats)
            space.shading.color_type = "MATERIAL"
            space.overlay.show_overlays = False
            r3d.view_perspective = "PERSP"
            r3d.view_rotation = mathutils.Euler((math.radians(62), 0, math.radians(38 + turn))).to_quaternion()
            meshes = _meshes()
            if meshes:
                from mathutils import Vector
                pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
                lo, hi = Vector(map(min, *pts)), Vector(map(max, *pts))
                r3d.view_location = (lo + hi) / 2
                r3d.view_distance = max((hi - lo).length * 1.3, 0.2)
            r3d.update()                             # recompute the view matrices the offscreen draw reads
            return saved
    return None


def restore_view(saved):
    if not saved:
        return
    space, rot, loc, dist, persp, color, overlays, mats = saved
    r3d = space.region_3d
    r3d.view_rotation, r3d.view_location, r3d.view_distance, r3d.view_perspective = rot, loc, dist, persp
    r3d.update()
    space.shading.color_type = color
    space.overlay.show_overlays = overlays
    for name, c in mats.items():
        if name in bpy.data.materials:
            bpy.data.materials[name].diffuse_color = c


LOOK_PROMPT = ("The user asked for: \"{req}\". The image is the finished 3D game asset in Blender's viewport "
               "(Solid shading with material colours, no textures, grey background). Judge the shape and how the "
               "parts sit, not the render quality: does it look like what was asked? Look for parts that are "
               "upside-down, floating, inside-out, in the wrong place, sticking out, or missing (a chest without a "
               "lid, a chair without legs). Small style differences are fine; say false only for problems a "
               "player would notice. Reply with only JSON: "
               "{{\"looks_like\": true or false, \"wrong\": [\"short, specific problem\", ...]}}")


def parse_look(text):
    """(looks_like or None, [problems]) from the model's reply; tolerant of thinking text and code fences."""
    import json as _json
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
    for m in reversed(list(re.finditer(r"\{[^{}]*\"looks_like\"[^{}]*\}", text, re.S))):
        try:
            d = _json.loads(m.group(0))
            wrong = [str(w)[:200] for w in (d.get("wrong") or []) if str(w).strip()]
            return bool(d.get("looks_like")), wrong[:5]
        except Exception:
            continue
    low = text.lower()
    if '"looks_like": false' in low or "looks_like: false" in low:
        return False, []
    return None, []


def running_notes(state):
    """Short notes after a run_python in game-asset mode; each problem is reported once until it changes."""
    seen = state.setdefault("ga_seen", {})
    notes = []
    tris = triangles()
    if tris > TRI_BUDGET:
        key = f"tris{math.ceil(tris / 5000)}"
        if seen.get("tris") != key:
            seen["tris"] = key
            notes.append(f"The asset has {tris:,} triangles; the game-asset budget is {TRI_BUDGET:,}. Use fewer "
                         "segments or subdivision levels, or a Decimate modifier.")
    else:
        seen.pop("tris", None)
    meshes = _meshes()
    if len(meshes) >= 3 and not seen.get("bevel") and not any(m.type == "BEVEL" for o in meshes for m in o.modifiers):
        seen["bevel"] = True
        notes.append("Tip: no part has a Bevel modifier yet. On hard props a small bevel plus Weighted Normal "
                     "makes edges catch the light (guide: bevel-and-normals). Skip it for a flat low-poly style.")
    if len(meshes) >= 3 and not seen.get("flat") and not any(o.data.color_attributes for o in meshes) \
            and len({s.material for o in meshes for s in o.material_slots if s.material}) <= 1:
        seen["flat"] = True
        notes.append("Tip: every part shares one flat material. A per-part tint in a colour attribute, or two or "
                     "three shades, reads as real wood or paint (guide: colour-variation).")
    spread, n = colour_spread(meshes)
    if spread is not None and spread < 0.10 and not seen.get("spread"):
        seen["spread"] = True
        notes.append(f"Tip: the {n} parts' colours differ by only {spread * 100:.0f}%, which reads as one flat "
                     "colour. Spread the per-part tint to about +-12-15% (k from 0.85 to 1.15).")
    gaps = neighbour_gaps(meshes) if len(meshes) >= 3 else []
    key = len(gaps)
    if gaps and seen.get("gaps") != key:
        seen["gaps"] = key
        notes.append("Tip: parts that look meant to touch have small gaps, which show as dark slits: "
                     + "; ".join(f"{a} and {b} {g} cm apart" for a, b, g in gaps[:4])
                     + ". Make parts that touch overlap by 1-2 cm (or join them).")
    for name, why in material_problems().items():
        if seen.get("mat:" + name) != why:
            seen["mat:" + name] = why
            notes.append(f"Material '{name}': {why}. Use plain Principled values (or an image texture) so the "
                         "GLB looks the same.")
    return notes


def export_folder(setting=""):
    """Where finished assets go: next to the saved .blend, else the folder in the settings, else
    Documents/Blender Game Assets (created when missing). Never the temp folder: files there get lost."""
    if bpy.data.filepath:
        return os.path.dirname(bpy.data.filepath)
    folder = bpy.path.abspath(setting) if setting else os.path.join(os.path.expanduser("~"), "Documents",
                                                                   "Blender Game Assets")
    os.makedirs(folder, exist_ok=True)
    return folder


def uses_colour_node(o):
    """Does a material on this object read a colour attribute (the only way glTF exports vertex colours)?"""
    return any(s.material and s.material.use_nodes and
               any(n.type == "VERTEX_COLOR" or (n.type == "ATTRIBUTE" and n.attribute_type == "GEOMETRY")
                   for n in s.material.node_tree.nodes) for s in o.material_slots)


def free_path(folder, stem, own=None):
    """<stem>.glb, or <stem>_2.glb, _3... when that name holds a file this chat did not write (never overwrite
    an earlier asset). `own` is the set of paths this chat exported, which it may replace while it iterates."""
    own = own if own is not None else set()
    path, n = os.path.join(folder, f"{stem}.glb"), 1
    while os.path.exists(path) and path not in own:
        n += 1
        path = os.path.join(folder, f"{stem}_{n}.glb")
    own.add(path)
    return path


def asset_roots(objs):
    return [o for o in objs if o.parent is None or o.parent not in objs]


def finish_check(export_dir=None, own=None):
    """The end-of-build check: budget, materials, transforms, one root with its origin at the base, then export
    to GLB and import it back into a throw-away scene to compare. Returns (problems, report dict)."""
    sc = bpy.context.scene
    meshes = _meshes(sc)
    problems, rep = [], {"meshes": len(meshes)}
    if not meshes:
        return ["There is no mesh in the scene to export."], rep
    rep["triangles"] = tris = triangles(meshes)
    if tris > TRI_BUDGET:
        problems.append(f"{tris:,} triangles, over the {TRI_BUDGET:,} budget.")
    for name, why in material_problems(meshes).items():
        problems.append(f"Material '{name}': {why}.")
    problems += shape_problems(meshes)
    objs = [o for o in sc.objects if o.type in ("MESH", "EMPTY")]
    unapplied = [o.name for o in objs if any(abs(v - 1) > 1e-4 for v in o.scale)
                 or any(abs(v) > 1e-4 for v in o.rotation_euler)]
    if unapplied:
        problems.append("Rotation or scale not applied on: " + ", ".join(unapplied[:6]) +
                        ". Apply them (Object > Apply > Rotation & Scale) so the GLB matches.")
    roots = asset_roots(objs)
    rep["roots"] = [o.name for o in roots]
    if len(roots) > 1:
        problems.append(f"{len(roots)} separate root objects ({', '.join(o.name for o in roots[:5])}). Parent the "
                        "parts to one root, or join them, so the asset moves as one in the game.")
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    lo = Vector(map(min, *pts))
    hi = Vector(map(max, *pts))
    size = hi - lo
    rep["size_m"] = [round(v, 2) for v in size]
    root = roots[0]
    base = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    off = root.matrix_world.translation - base
    tol = 0.03 * max(size.z, 0.01)
    if abs(off.z) > tol or math.hypot(off.x, off.y) > 0.05 * max(size.x, size.y, 0.01):
        problems.append(f"The root '{root.name}' has its origin {off.length:.2f} m from the asset's base centre. "
                        "Put the origin at the bottom centre (the asset stands on z = 0 in the game).")
    # export, then import back into a throw-away scene and compare
    folder = export_dir or export_folder()
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", root.name).strip("_") or "asset"
    path = free_path(folder, stem, own)
    rep["glb"] = path
    try:
        sel = {o: o.select_get() for o in sc.objects}
        for o in sc.objects:
            o.select_set(o in objs)
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True,
                                  export_yup=True, export_cameras=False, export_lights=False)
        for o, v in sel.items():
            o.select_set(v)
        rep["glb_bytes"] = os.path.getsize(path)
        rep["reimport"] = reimport(path)
        r = rep["reimport"]
        if r["meshes"] == 0:
            problems.append("The exported GLB has no meshes.")
        elif abs(r["triangles"] - tris) > max(2, 0.01 * tris):
            problems.append(f"The GLB has {r['triangles']:,} triangles but the scene shows {tris:,}: a modifier "
                            "or a hidden part did not export as it looks.")
        if r["materials"] < len({s.material.name for o in meshes for s in o.material_slots if s.material}):
            problems.append("Some materials were lost in the export.")
        rep["colour_meshes"] = coloured = sum(1 for o in meshes if o.data.color_attributes and uses_colour_node(o))
        if coloured and not r.get("colour_meshes"):
            problems.append("Vertex colours did not survive the export (guide: colour-variation).")
    except Exception as e:  # report, never break the user's scene
        problems.append(f"Export check failed: {type(e).__name__}: {e}")
    return problems, rep


def reimport(path):
    """Import a GLB into a temporary scene, count what came back, then remove all of it again."""
    before = {c: set(getattr(bpy.data, c)) for c in ("objects", "meshes", "materials", "images", "collections")}
    tmp = bpy.data.scenes.new("_panel_glb_check")
    try:
        with bpy.context.temp_override(scene=tmp, view_layer=tmp.view_layers[0]):
            bpy.ops.import_scene.gltf(filepath=path)
        new_objs = [o for o in bpy.data.objects if o not in before["objects"]]
        meshes = [o for o in new_objs if o.type == "MESH"]
        mats = {s.material.name for o in meshes for s in o.material_slots if s.material}
        tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)  # imported meshes: no modifiers
        return {"objects": len(new_objs), "meshes": len(meshes), "triangles": tris, "materials": len(mats),
                "images": len([i for i in bpy.data.images if i not in before["images"]]),
                "colour_meshes": sum(1 for o in meshes if o.data.color_attributes)}
    finally:
        for c in ("objects", "meshes", "materials", "images", "collections"):
            coll = getattr(bpy.data, c)
            for block in [b for b in coll if b not in before[c]]:
                try:
                    coll.remove(block)
                except Exception:
                    pass
        bpy.data.scenes.remove(tmp)
