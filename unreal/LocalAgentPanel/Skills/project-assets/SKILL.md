---
name: project-assets
description: Use real meshes the user already has in the project (Fab, Quixel Megascans, their own imports) instead of basic shapes - find them by name, read their real size, place them on the ground or scatter them. The panel ships none.
---

# project-assets: real meshes from the user's own project

Scanned rocks, trees and props look far better than basic shapes. **This panel ships no Fab, Quixel or Megascans
content.** The user gets those under Epic's licence (Fab in the Epic launcher, or the Fab plugin inside Unreal), and
they land in the project's Content folder, often under `/Game/Fab` or `/Game/Megascans`. Use what is already there;
never claim an asset exists without finding it first, and never download anything yourself.

## Find meshes by name and read their size
Names are the maker's, so search for a few words. The size comes from the mesh's bounds, in cm.

```python
import unreal
ar = unreal.AssetRegistryHelpers.get_asset_registry()
ar.search_all_assets(True)
words = ["rock", "cliff", "boulder", "tree", "bush", "cone"]
hits = []
for a in ar.get_assets_by_path("/Game", True):
    if str(a.asset_class_path.asset_name) != "StaticMesh":
        continue
    n = str(a.asset_name).lower()
    if any(w in n for w in words) and "lod" not in n:
        mesh = unreal.load_asset(str(a.package_name))
        e = mesh.get_bounds().box_extent
        hits.append((str(a.package_name), round(2 * e.x), round(2 * e.y), round(2 * e.z)))
for h in hits[:8]:
    print(h)
print("meshes", len(hits))
# expect: meshes
```

## Place one, or scatter many
- One: `spawn_actor kind=<mesh path> location=[x, y, ground_z]`. For a mesh path the panel puts the mesh's
  **bottom** at that z, whatever its pivot (pivots differ: a Fab traffic cone's is at its centre). Basic shapes
  still use their centre.
- Many: `scatter meshes=[<path>, <path>] center=[...] radius_m=... count=... min_z=...` (scatter-props).
- Keep their real size. A scanned rock is already 30-300 cm; scale only to vary it (0.7-1.3).
- Scans bring their own materials. Do not paint them with set_material unless asked.
