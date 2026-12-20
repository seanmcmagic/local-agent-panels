"""Real assets for the panel: Poly Haven (CC0 HDRIs, textures and models, through its public API) and the
user's own GLBs. Written from scratch against the HTTP API (https://api.polyhaven.com); no Poly Haven code is used.

Poly Haven's API terms ask for two things, both done here: every request carries this app's own User-Agent, and
the chat names Poly Haven next to anything it brings in (the step card reads "Poly Haven: ..." and every import
adds a credit line to the "Asset credits" text block in the .blend).

Threads: search() and download() touch only the network and the disk, so they run on the agent thread. The
import_* functions use bpy and must run on Blender's main thread (agent.on_main).
"""
import hashlib
import json
import math
import os
import re
import time
import urllib.error
import urllib.request

API = "https://api.polyhaven.com"
UA = "blender-local-mcp-panel/0.2"           # Poly Haven asks every app to identify itself
INDEX_MAX_AGE = 12 * 3600                    # their own Cache-Control is 12 h
MAX_DOWNLOAD_MB = 80                         # one asset; bigger ones are refused with lighter suggestions
HEAVY_POLYS = 150_000                        # above this a model gets a warning (and a Decimate if asked)
KINDS = {"hdri": ("hdris", 0), "texture": ("textures", 1), "model": ("models", 2)}
KIND_OF_TYPE = {0: "hdri", 1: "texture", 2: "model"}
OFFLINE = ("Poly Haven can't be reached (no internet, or the site is down): {err}. "
           "Assets already downloaded still work; build the rest from primitives.")


class AssetError(Exception):
    """A plain-words problem to hand back to the model."""


# ------------------------------------------------------------- cache + http ----

def cache_dir(setting=""):
    d = os.path.abspath(os.path.expanduser(setting)) if setting else \
        os.path.join(os.path.expanduser("~"), "Documents", "Blender Assets", "Poly Haven")
    os.makedirs(d, exist_ok=True)
    return d


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise AssetError(f"Poly Haven has no '{url.rsplit('/', 1)[-1]}' (404).")
        raise AssetError(OFFLINE.format(err=f"HTTP {e.code}"))
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        raise AssetError(OFFLINE.format(err=getattr(e, "reason", e)))


def _json_cached(path, url, max_age):
    if os.path.exists(path) and time.time() - os.path.getmtime(path) < max_age:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    try:
        data = _get(url, timeout=60)
    except AssetError:
        if os.path.exists(path):          # offline: an old copy beats nothing
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        raise
    obj = json.loads(data.decode("utf-8"))
    tmp = path + ".part"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f)
    os.replace(tmp, path)
    return obj


def index(root):
    """Every Poly Haven asset: {id: info} (one ~2.5 MB list, cached 12 h)."""
    return _json_cached(os.path.join(root, "_index.json"), f"{API}/assets?type=all", INDEX_MAX_AGE)


def files(root, slug):
    return _json_cached(os.path.join(root, slug, "_files.json"), f"{API}/files/{slug}", 30 * 24 * 3600)


# ------------------------------------------------------------------ search ----

def _size_m(info):
    d = info.get("dimensions")
    return [round(v / 1000, 2) for v in d] if d else None


def search(root, query, kind="any", limit=8, local_dirs=()):
    """Best matches for `query`: Poly Haven assets plus the user's own GLBs. Returns a list of dicts."""
    words = [w for w in re.findall(r"[a-z0-9]+", (query or "").lower()) if w not in ("a", "an", "the", "of")]
    want = None if kind in (None, "", "any") else KINDS.get(kind, (None, None))[1]
    out = []
    if want in (None, 2):
        for path in local_glbs(local_dirs):
            stem = os.path.splitext(os.path.basename(path))[0].lower()
            hay = re.sub(r"[^a-z0-9]+", " ", stem + " " + os.path.basename(os.path.dirname(path)).lower())
            score = sum(3 if re.search(rf"\b{re.escape(w)}", hay) else 0 for w in words)
            if score:
                out.append({"id": "local:" + path, "kind": "model", "name": os.path.basename(path),
                            "source": "your GLB", "score": score + 1})
    try:
        idx = index(root)
    except AssetError as e:
        if out:
            out.sort(key=lambda r: -r["score"])
            return out[:limit] + [{"note": str(e)}]
        raise
    for slug, info in idx.items():
        if want is not None and info.get("type") != want:
            continue
        name = (slug.replace("_", " ") + " " + info.get("name", "")).lower()
        tags = " ".join(info.get("tags", [])).lower()
        cats = " ".join(info.get("categories", [])).lower()
        score = 0
        for w in words:
            stem = w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w
            rx = rf"\b{re.escape(stem)}(s|es)?\b"
            if re.search(rx, name):
                score += 3
            elif re.search(rx, tags):
                score += 2
            elif re.search(rx, cats):
                score += 1
        if not score:
            continue
        polys = info.get("polycount")
        if polys and polys > 2_000_000:
            score -= 2                       # millions of polygons: useless in a game scene
        r = {"id": slug, "kind": KIND_OF_TYPE.get(info.get("type"), "?"), "name": info.get("name", slug),
             "score": score + min(info.get("download_count", 0), 2_000_000) / 4_000_000}
        if polys:
            r["polys"] = polys
        if r["kind"] != "hdri" and _size_m(info):
            r["size_m"] = _size_m(info)
        if r["kind"] == "hdri":
            r["time"] = (info.get("attributes") or {}).get("time_of_day") or ""
        out.append(r)
    out.sort(key=lambda r: -r["score"])
    return out[:limit]


def describe(results):
    """Search results as short lines for the model."""
    if not results:
        return "No match. Try a simpler word (rock, tree, grass, forest ground, sunset)."
    lines = []
    for r in results:
        if "note" in r:
            lines.append(r["note"])
            continue
        bits = [r["id"], r["kind"]]
        if r.get("size_m"):
            bits.append("x".join(f"{v:g}" for v in r["size_m"]) + " m")
        if r.get("polys"):
            heavy = " TOO HEAVY for a game, decimate or skip" if r["polys"] > HEAVY_POLYS else ""
            bits.append(f"{r['polys']:,} polygons{heavy}")
        if r.get("time"):
            bits.append(r["time"].replace("_", " "))
        if r.get("source"):
            bits.append(r["source"])
        lines.append("- " + ", ".join(bits))
    return "\n".join(lines)


def local_glbs(dirs):
    found = []
    for d in dirs:
        if d and os.path.isdir(d):
            for base, sub, fns in os.walk(d):
                sub[:] = [s for s in sub if not s.startswith(("_", "."))]
                found += [os.path.join(base, f) for f in fns if f.lower().endswith(".glb")]
    return sorted(found)


# ---------------------------------------------------------------- download ----

def _pick_res(table, res):
    order = [res, "1k", "2k", "4k"]
    for r in order:
        if r in table:
            return r
    return sorted(table)[0]


def plan(root, slug, res="1k"):
    """(kind, [(url, relative path, size, md5)], info) for one asset, without downloading."""
    idx = index(root)
    if slug not in idx:
        close = [s for s in idx if slug.split("_")[0] in s][:6]
        raise AssetError(f"No Poly Haven asset called '{slug}'." + (f" Close: {', '.join(close)}" if close else
                                                                     " Search first and copy an id exactly."))
    info = idx[slug]
    kind = KIND_OF_TYPE[info["type"]]
    fl = files(root, slug)
    parts = []
    if kind == "hdri":
        r = _pick_res(fl["hdri"], res)
        f = fl["hdri"][r]["hdr"]
        parts.append((f["url"], f"{slug}_{r}.hdr", f["size"], f.get("md5")))
    elif kind == "model":
        r = _pick_res(fl["gltf"], res)
        g = fl["gltf"][r]["gltf"]
        parts.append((g["url"], f"{r}/{slug}_{r}.gltf", g["size"], g.get("md5")))
        for rel, f in g.get("include", {}).items():
            parts.append((f["url"], f"{r}/{rel}", f["size"], f.get("md5")))
    else:
        for key, rel_name in (("Diffuse", "diff"), ("nor_gl", "nor_gl"), ("Rough", "rough")):
            if key in fl:
                r = _pick_res(fl[key], res)
                f = fl[key][r].get("jpg") or next(iter(fl[key][r].values()))
                parts.append((f["url"], f"{r}/{slug}_{rel_name}_{r}.{f['url'].rsplit('.', 1)[-1]}", f["size"],
                              f.get("md5")))
    return kind, parts, info


def download(root, slug, res="1k", max_mb=MAX_DOWNLOAD_MB):
    """Fetch an asset into the cache (skipping files already there). Returns (kind, main path, info, MB fetched)."""
    kind, parts, info = plan(root, slug, res)
    total = sum(p[2] for p in parts) / 1e6
    if total > max_mb:
        raise AssetError(f"'{slug}' is {total:.0f} MB ({info.get('polycount', 0):,} polygons), over the "
                         f"{max_mb} MB limit for one asset. Pick a lighter one from the search, or build it "
                         "from primitives.")
    fetched = 0.0
    for url, rel, size, md5 in parts:
        path = os.path.join(root, slug, rel.replace("/", os.sep))
        if os.path.exists(path) and os.path.getsize(path) == size:
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = _get(url, timeout=300)
        if md5 and hashlib.md5(data).hexdigest() != md5:
            raise AssetError(f"Download of {rel} was damaged (checksum mismatch); try again.")
        with open(path + ".part", "wb") as f:
            f.write(data)
        os.replace(path + ".part", path)
        fetched += len(data) / 1e6
    main = os.path.join(root, slug, parts[0][1].replace("/", os.sep))
    return kind, main, info, round(fetched, 1)


def credit(slug, info):
    authors = ", ".join((info or {}).get("authors", {}).keys()) or "Poly Haven"
    return f"{(info or {}).get('name', slug)} by {authors}, Poly Haven (CC0), https://polyhaven.com/a/{slug}"


# ------------------------------------------------------- imports (main thread) ----

def add_credit(line):
    import bpy
    txt = bpy.data.texts.get("Asset credits") or bpy.data.texts.new("Asset credits")
    if line not in txt.as_string():
        txt.write(line + "\n")


def _bounds(objs):
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    return Vector(map(min, *pts)), Vector(map(max, *pts))


def _overlap_xy(a, b):
    (alo, ahi), (blo, bhi) = a, b
    ix = min(ahi.x, bhi.x) - max(alo.x, blo.x)
    iy = min(ahi.y, bhi.y) - max(alo.y, blo.y)
    if ix <= 0 or iy <= 0:
        return 0.0
    small = min((ahi.x - alo.x) * (ahi.y - alo.y), (bhi.x - blo.x) * (bhi.y - blo.y))
    return ix * iy / max(small, 1e-9)


def _groups(meshes):
    """Split imported meshes into separate pieces: parts whose footprints overlap belong together (a crate and
    its lid), parts laid out apart are separate pieces of a set (rock_moss_set_01 is six rocks)."""
    boxes = {o: _bounds([o]) for o in meshes}
    parent = {o: o for o in meshes}

    def find(o):
        while parent[o] is not o:
            o = parent[o]
        return o
    for i, a in enumerate(meshes):
        for b in meshes[i + 1:]:
            if _overlap_xy(boxes[a], boxes[b]) > 0.2:
                parent[find(a)] = find(b)
    out = {}
    for o in meshes:
        out.setdefault(find(o), []).append(o)
    return sorted(out.values(), key=lambda g: min(o.name for o in g))


def _join(objs, name):
    """One mesh object from several, transforms applied, origin at the bottom centre, standing at (0, 0, 0)."""
    import bpy
    from mathutils import Matrix, Vector
    for o in objs:
        if o.data.users > 1:
            o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    main = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=main, object=main, selected_objects=objs,
                                       selected_editable_objects=objs):
            bpy.ops.object.join()
    main.name = main.data.name = name
    lo, hi = _bounds([main])
    base = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    main.data.transform(Matrix.Translation(-base))
    main.location = (0, 0, 0)
    return main


def ground_z(x, y, skip=()):
    """Height of whatever mesh is under (x, y) (terrain, a floor), or 0 when there is nothing."""
    import bpy
    from mathutils import Vector
    sc = bpy.context.scene
    deps = bpy.context.evaluated_depsgraph_get()
    origin = Vector((x, y, 10000.0))
    for _ in range(8):
        hit, loc, _n, _i, obj, _m = sc.ray_cast(deps, origin, Vector((0, 0, -1)))
        if not hit:
            return 0.0
        if obj.name not in skip and obj.original.name not in skip:
            return loc.z
        origin = loc - Vector((0, 0, 0.001))
    return 0.0


def triangles_of(objs):
    import bpy
    deps = bpy.context.evaluated_depsgraph_get()
    n = 0
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(deps)
        m = ev.to_mesh()
        n += sum(len(p.vertices) - 2 for p in m.polygons)
        ev.to_mesh_clear()
    return n


def _decimate(o, max_tris):
    tris = triangles_of([o])
    if max_tris and tris > max_tris:
        mod = o.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = max(0.01, max_tris / tris)
        return tris, triangles_of([o])
    return tris, tris


def library_collection(name):
    """A hidden collection under 'Asset Library' (excluded from the view layer, so it neither shows nor
    renders, and Geometry Nodes can still instance it)."""
    import bpy
    sc = bpy.context.scene
    lib = bpy.data.collections.get("Asset Library")
    if not lib:
        lib = bpy.data.collections.new("Asset Library")
        sc.collection.children.link(lib)
    coll = bpy.data.collections.get(name)
    if not coll:
        coll = bpy.data.collections.new(name)
        lib.children.link(coll)

    def find(lc):
        if lc.collection == lib:
            return lc
        for c in lc.children:
            r = find(c)
            if r:
                return r
    lc = find(bpy.context.view_layer.layer_collection)
    if lc:
        lc.exclude = True
    return coll


def import_model(path, name, location=None, rotation=0.0, scale=1.0, variant=None, library=False,
                 max_triangles=0, real_size=None):
    """Import a glTF/GLB at real size. Placed: one object standing on the ground at `location` ([x, y] puts it
    on whatever is under that point). library=True: each piece of the set becomes a source object in a hidden
    collection for the scatter tool. Returns a report dict."""
    import bpy
    from mathutils import Vector
    before = set(bpy.data.objects)
    sel = [o for o in bpy.context.selected_objects]
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    extra = [o.name for o in new if o.type != "MESH"]       # glTF node empties, removed at the end
    for o in sel:
        try:
            o.select_set(False)
        except Exception:
            pass
    if not meshes:
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        raise AssetError(f"'{os.path.basename(path)}' imported no meshes.")
    groups = _groups(meshes)
    rep = {"pieces": len(groups)}
    if variant is not None and not library:
        k = int(variant) % len(groups)
        for g_i, g in enumerate(groups):
            if g_i != k:
                for o in g:
                    bpy.data.objects.remove(o, do_unlink=True)
        groups = [groups[k]]
        rep["variant"] = k
    # scale check against the size Poly Haven lists (dimensions are in mm, the model should be in metres)
    lo, hi = _bounds([o for g in groups for o in g])
    fix = 1.0
    if real_size and variant is None:
        want, got = max(real_size), max(hi - lo)
        if got > 0 and not 0.33 < want / got < 3:
            fix = want / got
    objs = []
    if library:
        coll = library_collection(f"Lib_{name}")
        for g_i, g in enumerate(groups):
            o = _join(g, f"{name}_{g_i}" if len(groups) > 1 else name)
            if fix != 1.0:
                o.data.transform(__import__("mathutils").Matrix.Scale(fix, 4))
            # decimate while the piece is still in the scene, and apply it: objects in the hidden library
            # collection are not evaluated, so a modifier there would never run for the triangle count
            _tb, _ta = _decimate(o, max_triangles)
            if o.modifiers:
                with bpy.context.temp_override(object=o, active_object=o):
                    bpy.ops.object.modifier_apply(modifier=o.modifiers[-1].name)
            for c in list(o.users_collection):
                c.objects.unlink(o)
            coll.objects.link(o)
            objs.append(o)
        rep["collection"] = coll.name
        rep["sources"] = [o.name for o in objs]
    else:
        o = _join([m for g in groups for m in g], name)
        if fix != 1.0:
            o.data.transform(__import__("mathutils").Matrix.Scale(fix, 4))
        o.scale = (scale, scale, scale)
        o.rotation_euler.z = math.radians(rotation or 0)
        loc = list(location or (0, 0))
        if len(loc) < 3:
            loc = [loc[0], loc[1], ground_z(loc[0], loc[1], skip={o.name})]
        o.location = Vector(loc)
        objs.append(o)
        rep["object"] = o.name
        rep["location"] = [round(v, 2) for v in o.location]
        rep["triangles_before"], rep["triangles"] = _decimate(o, max_triangles)
    for n in extra:
        if n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
    bpy.context.view_layer.update()
    lo, hi = _bounds(objs)
    rep["size_m"] = [round(v, 2) for v in (hi - lo)] if not library else \
        [[round(v, 2) for v in o.dimensions] for o in objs]
    if fix != 1.0:
        rep["rescaled"] = round(fix, 4)
    if library:
        rep["triangles_each"] = [sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs]
    return rep


def _image(path, colour):
    import bpy
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    except TypeError:
        ids = [i.identifier for i in img.colorspace_settings.bl_rna.properties["name"].enum_items]
        img.colorspace_settings.name = next((i for i in ids if ("sRGB" if colour else "Non") in i), ids[0])
    return img


def import_texture(folder, slug, objects, tile_m):
    """A Principled material from the diffuse / normal / roughness maps, on each named object, tiled so one
    repeat covers tile_m metres (Poly Haven's real size of the photo)."""
    import bpy
    maps = {}
    for fn in os.listdir(folder):
        for key in ("diff", "nor_gl", "rough"):
            if f"_{key}_" in fn:
                maps[key] = os.path.join(folder, fn)
    if "diff" not in maps:
        raise AssetError(f"'{slug}' has no colour map in the cache.")
    done = []
    for name in objects:
        o = bpy.data.objects.get(name)
        if not o or o.type != "MESH":
            raise AssetError(f"No mesh object called '{name}'. Objects: " +
                             ", ".join(x.name for x in bpy.context.scene.objects if x.type == "MESH")[:400])
        mat = bpy.data.materials.new(f"PH_{slug}_{o.name}")
        try:
            mat.use_nodes = True                 # deprecated in 5.x (always on) but harmless where it still exists
        except Exception:
            pass
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        if not o.data.uv_layers:
            uv = o.data.uv_layers.new(name="UVMap")
            for loop in o.data.loops:
                v = o.data.vertices[loop.vertex_index].co
                uv.data[loop.index].uv = (v.x, v.y)
            span = 1.0                           # UVs are in metres: one repeat per tile_m
        else:
            span = max(o.dimensions.x, o.dimensions.y, 0.01)   # UVs 0-1 across the object
        k = span / max(tile_m, 0.01)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (k, k, 1)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = _image(maps["diff"], True)
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if "rough" in maps:
            tr = nt.nodes.new("ShaderNodeTexImage")
            tr.image = _image(maps["rough"], False)
            nt.links.new(mp.outputs["Vector"], tr.inputs["Vector"])
            nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
        if "nor_gl" in maps:
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = _image(maps["nor_gl"], False)
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(mp.outputs["Vector"], tn.inputs["Vector"])
            nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
            nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
        # Solid view shows diffuse_color: give it the photo's average so the viewport is close before textures
        px = tex.image.pixels
        if len(px) >= 4:
            step = max(4, (len(px) // 4 // 256) * 4)
            vals = [px[i:i + 3] for i in range(0, len(px) - 3, step)]
            avg = [sum(v[c] for v in vals) / len(vals) for c in range(3)]
            mat.diffuse_color = (*avg, 1)
        o.data.materials.clear()
        o.data.materials.append(mat)
        done.append(o.name)
    return {"objects": done, "tiles_per_object": round(k, 2), "tile_m": tile_m}


def import_hdri(path, strength=1.0, rotation=0.0):
    """The World becomes this HDRI (light and background)."""
    import bpy
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new("World")
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, math.radians(rotation or 0))
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(path, check_existing=True)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return {"world": w.name, "strength": strength, "rotation": rotation}
