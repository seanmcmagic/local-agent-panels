---
name: characters
description: Put a realistic adult person in a scene with a MetaHuman that is already in the project - find them, place one standing on the ground at real size, face the camera. Rules - adults only, never a real person's likeness or name.
---

# characters: a MetaHuman in the scene

## Rules (always)
- **Adults only.** Never make, place or describe a character as a child or teenager, whatever the request says.
- **Never a real, identifiable person.** Do not name a character after a real person, copy a real person's face
  or likeness, or say a character looks like someone real. Use the project's own fictional MetaHumans as they are.
- If a request asks for either, say you cannot do that part and do the rest of the scene.

## Find the MetaHumans this project has
MetaHumans are not part of this panel. They come from the user's own project (MetaHuman Creator, or Fab, under
Epic's licence). Each one is a Blueprint named `BP_<Name>`. Find them before you promise one:

```python
import unreal
ar = unreal.AssetRegistryHelpers.get_asset_registry()
ar.search_all_assets(True)
eal = unreal.EditorAssetLibrary
def metahumans():
    """BP_<Name> Blueprints in the MetaHuman folder layout: a Face and a Body folder beside the Blueprint."""
    out = []
    for a in ar.get_assets_by_path("/Game", True):
        folder = str(a.package_path)
        if str(a.asset_name).startswith("BP_") and eal.does_directory_exist(folder + "/Face") and eal.does_directory_exist(folder + "/Body"):
            out.append(str(a.package_name))
    return out
found = metahumans()
print("metahumans", len(found), found[:5])
# expect: metahumans
```

If none are found, say so and use a simple stand-in (a 175 cm capsule) instead of inventing a path.

## Place one standing on the ground
With the tool: `spawn_actor kind=<the BP path> location=[x,y,ground_z]` (the panel spawns its class). In Python: A MetaHuman's pivot is at its feet, so set z to
the ground height. People are about 165-190 cm tall; do not scale them.

```python
import unreal
ar = unreal.AssetRegistryHelpers.get_asset_registry()
ar.search_all_assets(True)
eal = unreal.EditorAssetLibrary
found = [str(a.package_name) for a in ar.get_assets_by_path("/Game", True)
         if str(a.asset_name).startswith("BP_") and eal.does_directory_exist(str(a.package_path) + "/Face")
         and eal.does_directory_exist(str(a.package_path) + "/Body")]
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
placed = "none (no MetaHumans in this project)"
if found:
    cls = unreal.load_asset(found[0]).generated_class()
    a = eas.spawn_actor_from_class(cls, unreal.Vector(300, 0, 0), unreal.Rotator(roll=0, pitch=0, yaw=180))  # facing -X
    a.set_actor_label("Keeper")
    o, e = a.get_actor_bounds(False)
    placed = f"{a.get_actor_label()} {round(2 * e.z)} cm, feet at z={round(o.z - e.z)}"
print("placed", placed)
# expect: placed
```

## Make them read in the shot
- Face the camera: yaw the character toward it (yaw = camera yaw + 180).
- A person is small next to a lighthouse or a house: frame them at 1/3 to 1/2 of the frame height for a figure in
  a landscape, closer for a portrait. Put the camera at eye height (about 160 cm) for a natural view.
- Light the face: the low sun from the side, plus the cool fill from sky-and-sunset, so the face is not black.
