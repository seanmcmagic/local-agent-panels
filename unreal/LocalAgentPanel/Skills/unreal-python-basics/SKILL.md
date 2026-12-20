---
name: unreal-python-basics
description: Working Unreal 5.9 Python for run_python - find actors, move and rotate, light colour and intensity, fog, components, listing properties. Read before your first run_python.
---

# unreal-python-basics: calls that work in Unreal 5.9

These calls replace the ones that failed most in the panel's own test runs. Use
`unreal.get_editor_subsystem(unreal.EditorActorSubsystem)`, not `EditorLevelLibrary`, because the
Editor Scripting Utilities calls are deprecated in 5.9.

## Find actors by label and read where they are
`actor.actor_label` does not exist. Use `get_actor_label()`.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)

def find(label):
    for a in eas.get_all_level_actors():
        if a.get_actor_label() == label:
            return a
    return None

cube = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 50))
cube.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Cube"))
cube.set_actor_label("Crate")
a = find("Crate")
print("found", a.get_actor_label(), a.get_actor_location().z)
# expect: found Crate 50.0
```

## Move, rotate and scale
`set_actor_rotation` and `set_actor_location` need a second argument (teleport / sweep).
Make a Rotator with keywords, because the order is not pitch, yaw, roll.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
a = next(x for x in eas.get_all_level_actors() if x.get_actor_label() == "Crate")
a.set_actor_location(unreal.Vector(200, 0, 50), False, False)   # (location, sweep, teleport)
a.set_actor_rotation(unreal.Rotator(roll=0, pitch=0, yaw=45), False)   # (rotation, teleport)
a.set_actor_scale3d(unreal.Vector(2, 1, 1))
r = a.get_actor_rotation()
print("yaw", round(r.yaw), "x", round(a.get_actor_location().x))
# expect: yaw 45 x 200
```

## Lights: colour is unreal.Color (0-255), intensity has a setter
`light_color` takes `unreal.Color(r=, g=, b=, a=255)`. A LinearColor fails with "Cannot nativize".
Give alpha 255. Use the component's setters (`set_intensity`, `set_light_color`) so the change shows at once.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
sun = eas.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 500))
sun.set_actor_label("TestSun")
lc = sun.get_component_by_class(unreal.DirectionalLightComponent)
lc.set_intensity(10.0)                                         # lux for a directional light
lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))    # the setter takes LinearColor 0-1
c = lc.get_editor_property("light_color")                      # reading gives unreal.Color 0-255
print("sun", lc.get_editor_property("intensity"), c.r, c.g > c.b)
# expect: sun 10.0 255 True
```

## Fog and other read-only-looking properties
Writing `comp.fog_density = x` fails ("read-only"). Use the setter, or `set_editor_property`.

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
fog = eas.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 0))
fc = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)
fc.set_fog_density(0.02)
fc.set_fog_inscattering_color(unreal.LinearColor(1.0, 0.55, 0.3, 1.0))   # haze colour
print("fog", round(fc.get_editor_property("fog_density"), 3))
# expect: fog 0.02
```

## Find a property name instead of guessing
Names in Python are snake_case versions of the editor's labels. List the ones that match a word:

```python
import unreal
names = [n for n in dir(unreal.ExponentialHeightFogComponent) if "inscatter" in n]
print("set_fog_inscattering_color" in names, len(names) > 3)
# expect: True True
```

Then read one with `comp.get_editor_property("name")` before you change it.

## Clean up the test actors
```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
gone = [a for a in eas.get_all_level_actors() if a.get_actor_label() in ("Crate", "TestSun")]
for a in gone:
    eas.destroy_actor(a)
print("removed", len(gone))
# expect: removed 2
```


## Traps the model hit in the panel's own runs (lighthouse runs 3-7, from its own progress notes)
Each row cost the model at least one failed run_python. Use the right-hand call the first time.

| Wrong (does not exist or fails in 5.9) | Right |
|---|---|
| `a.actor_label`, `eas.get_actor_from_name(...)`, `EditorLevelLibrary.get_editor_actor` | loop `eas.get_all_level_actors()` and compare `a.get_actor_label()` |
| `unreal.SkyLightActor`, `unreal.DirectionalLightActor` | `isinstance(a, unreal.SkyLight)`, `isinstance(a, unreal.DirectionalLight)` |
| `a.get_class().__name__` | `a.get_class().get_name()` |
| `a.find_component_by_class(...)`, `comp.materials`, `comp.material` | `a.get_components_by_class(unreal.StaticMeshComponent)` (a list), `comp.get_materials()` |
| `comp.set_material(mat, 0)` | `comp.set_material(0, mat)` (slot first) |
| `mel.create_material_instance(...)`, `create_dynamic_material` | `AssetToolsHelpers.get_asset_tools().create_asset(name, folder, unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())` |
| `mat.create_expression(...)`, `mel.get_material_expression` | `mel.create_material_expression(mat, unreal.MaterialExpressionX, x, y)` |
| a colour through `..._texture_parameter_value` | `mel.set_material_instance_vector_parameter_value(mi, name, unreal.LinearColor(...))` |
| `spawn_actor_from_class(cls, loc, None)` | leave rotation out, or pass `unreal.Rotator(roll=0, pitch=0, yaw=0)` |
| `unreal.Color.LinearColor` | `unreal.LinearColor(r, g, b, 1.0)` |
| `fc.set_fog_intensity`, `set_height_fog_density` | `fc.set_fog_density`, `fc.set_fog_height_falloff` |
| sun intensity set on the actor | `sun.get_component_by_class(unreal.DirectionalLightComponent).set_intensity(lux)` |
| moving a camera's component to aim it | rotate the CameraActor itself (`set_actor_rotation`) and look with `camera=<its label>` |

```python
import unreal
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
mel = unreal.MaterialEditingLibrary
suns = [a for a in eas.get_all_level_actors() if isinstance(a, unreal.DirectionalLight)]
rock = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(300, 0, 20), unreal.Rotator(roll=0, pitch=0, yaw=30))
rock.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Sphere"))
rock.set_actor_label("TrapRock")
comps = rock.get_components_by_class(unreal.StaticMeshComponent)
path = "/Game/LocalAgent/Materials/MI_TrapRock"
mi = unreal.load_asset(path) if unreal.EditorAssetLibrary.does_asset_exist(path) else unreal.AssetToolsHelpers.get_asset_tools().create_asset(
    "MI_TrapRock", "/Game/LocalAgent/Materials", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
mel.set_material_instance_parent(mi, unreal.load_asset("/Engine/BasicShapes/BasicShapeMaterial"))
comps[0].set_material(0, mi)
print("traps", len(comps), rock.get_class().get_name(), comps[0].get_materials()[0].get_name(), round(rock.get_actor_rotation().yaw))
# expect: traps 1 StaticMeshActor MI_TrapRock 30
```
