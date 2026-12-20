---
name: materials
description: Colours, roughness, metal and glowing (emissive) materials in Unreal 5.9 Python - one base material with parameters, then cheap instances per colour. Read before any material work beyond set_material colours.
---

# materials: one base material, many instances

`set_material` with a colour is enough for plain painted shapes. For shiny metal, wet rock, water, or a
lamp that glows, make **one** base material with parameters, then a material instance per look. Do not
build a new node graph for every object: each graph compiles shaders and costs minutes.

## Make the base material once
Parameters: `Color` (vector), `Roughness`, `Metallic`, `Glow` (scalars). Emissive = Color x Glow, so
Glow 0 is a normal surface and Glow 5-20 makes it light up (with bloom).

```python
import unreal
mel = unreal.MaterialEditingLibrary
path = "/Game/LocalAgent/Materials/M_AgentBase"
if unreal.EditorAssetLibrary.does_asset_exist(path):
    base = unreal.load_asset(path)
else:
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    base = tools.create_asset("M_AgentBase", "/Game/LocalAgent/Materials", unreal.Material, unreal.MaterialFactoryNew())
    col = mel.create_material_expression(base, unreal.MaterialExpressionVectorParameter, -600, 0)
    col.set_editor_property("parameter_name", "Color")
    col.set_editor_property("default_value", unreal.LinearColor(0.7, 0.7, 0.7, 1.0))
    def scalar(name, value, y):
        e = mel.create_material_expression(base, unreal.MaterialExpressionScalarParameter, -600, y)
        e.set_editor_property("parameter_name", name)
        e.set_editor_property("default_value", value)
        return e
    rough, metal, glow = scalar("Roughness", 0.6, 200), scalar("Metallic", 0.0, 300), scalar("Glow", 0.0, 400)
    mul = mel.create_material_expression(base, unreal.MaterialExpressionMultiply, -300, 400)
    mel.connect_material_expressions(col, "", mul, "A")
    mel.connect_material_expressions(glow, "", mul, "B")
    mel.connect_material_property(col, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    mel.connect_material_property(mul, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(base)
    unreal.EditorAssetLibrary.save_asset(path)
print("base", base.get_name(), sorted(str(n) for n in mel.get_scalar_parameter_names(base)))
# expect: base M_AgentBase ['Glow', 'Metallic', 'Roughness']
```

## An instance per look, put on an actor
Instances are cheap (no shader compile). Reuse one instance for every object that looks the same.

```python
import unreal
mel = unreal.MaterialEditingLibrary
def look_mi(name, color, roughness=0.6, metallic=0.0, glow=0.0):
    path = "/Game/LocalAgent/Materials/" + name
    if unreal.EditorAssetLibrary.does_asset_exist(path):
        mi = unreal.load_asset(path)
    else:
        mi = unreal.AssetToolsHelpers.get_asset_tools().create_asset(
            name, "/Game/LocalAgent/Materials", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
        mel.set_material_instance_parent(mi, unreal.load_asset("/Game/LocalAgent/Materials/M_AgentBase"))
    mel.set_material_instance_vector_parameter_value(mi, "Color", unreal.LinearColor(*color, 1.0))
    mel.set_material_instance_scalar_parameter_value(mi, "Roughness", roughness)
    mel.set_material_instance_scalar_parameter_value(mi, "Metallic", metallic)
    mel.set_material_instance_scalar_parameter_value(mi, "Glow", glow)
    mel.update_material_instance(mi)
    return mi

lamp = look_mi("MI_LampGlow", (1.0, 0.8, 0.4), glow=12.0)      # glowing lamp glass
metal = look_mi("MI_Brass", (0.8, 0.6, 0.3), roughness=0.3, metallic=1.0)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
a = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 50))
a.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Sphere"))
a.set_actor_label("LampGlass")
a.static_mesh_component.set_material(0, lamp)
print("glow", mel.get_material_instance_scalar_parameter_value(lamp, "Glow"), a.static_mesh_component.get_material(0).get_name())
# expect: glow 12.0 MI_LampGlow
```

Or with the panel's tool: `set_material label=LampGlass material=/Game/LocalAgent/Materials/MI_LampGlow`.

## Water that reflects a sunset sky

Use the plane and the water material below for the sea. Unreal's Water plugin ocean is switched off in this panel
(MEASURED 12-20). Headless it renders near-black. In a visible editor it draws waves, but the sea near the island
stays black.
A plain dark-blue plane renders almost black under a low sun (lighthouse run 4: the sea was 1-3 of 255).
Real water at a grazing angle mirrors the sky, so give the sea its own material: a smooth dark base, plus a
glow toward the sky colour that grows toward the horizon (a Fresnel term, strongest where you look along the
surface). Set SkyColor to the sky's colour near the horizon: warm orange at sunset, pale blue by day.

```python
import unreal
mel = unreal.MaterialEditingLibrary
path = "/Game/LocalAgent/Materials/M_AgentWater"
if unreal.EditorAssetLibrary.does_asset_exist(path):
    water = unreal.load_asset(path)
else:
    tools = unreal.AssetToolsHelpers.get_asset_tools()
    water = tools.create_asset("M_AgentWater", "/Game/LocalAgent/Materials", unreal.Material, unreal.MaterialFactoryNew())
    def vec(name, rgb, y):
        e = mel.create_material_expression(water, unreal.MaterialExpressionVectorParameter, -700, y)
        e.set_editor_property("parameter_name", name)
        e.set_editor_property("default_value", unreal.LinearColor(*rgb, 1.0))
        return e
    def scalar(name, value, y):
        e = mel.create_material_expression(water, unreal.MaterialExpressionScalarParameter, -700, y)
        e.set_editor_property("parameter_name", name)
        e.set_editor_property("default_value", value)
        return e
    deep = vec("DeepColor", (0.02, 0.07, 0.1), 0)
    sky = vec("SkyColor", (1.0, 0.55, 0.3), 200)
    rough = scalar("Roughness", 0.06, 400)
    glow = scalar("SkyGlow", 0.5, 500)
    power = scalar("FresnelPower", 8.0, 700)   # higher keeps the sky glow nearer the horizon
    fres = mel.create_material_expression(water, unreal.MaterialExpressionFresnel, -500, 600)
    mel.connect_material_expressions(power, "", fres, "ExponentIn")
    m1 = mel.create_material_expression(water, unreal.MaterialExpressionMultiply, -400, 300)
    mel.connect_material_expressions(sky, "", m1, "A")
    mel.connect_material_expressions(fres, "", m1, "B")
    m2 = mel.create_material_expression(water, unreal.MaterialExpressionMultiply, -200, 400)
    mel.connect_material_expressions(m1, "", m2, "A")
    mel.connect_material_expressions(glow, "", m2, "B")
    mel.connect_material_property(deep, "", unreal.MaterialProperty.MP_BASE_COLOR)
    mel.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    mel.connect_material_property(m2, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    mel.recompile_material(water)
    unreal.EditorAssetLibrary.save_asset(path)
print("water", sorted(str(n) for n in mel.get_vector_parameter_names(water)), sorted(str(n) for n in mel.get_scalar_parameter_names(water)))
# expect: water ['DeepColor', 'SkyColor'] ['FresnelPower', 'Roughness', 'SkyGlow']
```

Then an instance on a sea that reaches the horizon (basic plane scale 2000 or more):

```python
import unreal
mel = unreal.MaterialEditingLibrary
path = "/Game/LocalAgent/Materials/MI_Sea"
if unreal.EditorAssetLibrary.does_asset_exist(path):
    sea_mi = unreal.load_asset(path)
else:
    sea_mi = unreal.AssetToolsHelpers.get_asset_tools().create_asset(
        "MI_Sea", "/Game/LocalAgent/Materials", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(sea_mi, unreal.load_asset("/Game/LocalAgent/Materials/M_AgentWater"))
mel.set_material_instance_vector_parameter_value(sea_mi, "SkyColor", unreal.LinearColor(1.0, 0.55, 0.3, 1.0))   # sunset
mel.update_material_instance(sea_mi)
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
sea = eas.spawn_actor_from_class(unreal.StaticMeshActor, unreal.Vector(0, 0, 0))
sea.static_mesh_component.set_static_mesh(unreal.load_asset("/Engine/BasicShapes/Plane"))
sea.set_actor_scale3d(unreal.Vector(2000, 2000, 1))
sea.set_actor_label("Sea")
sea.static_mesh_component.set_material(0, sea_mi)
print("sea", sea.static_mesh_component.get_material(0).get_name(), round(sea.get_actor_scale3d().x))
# expect: sea MI_Sea 2000
```

**The far sea must not be brighter than the sky just above the horizon**, or it reads as sand (lighthouse run 7).
Measured (water sweep 12-20, sun pitch -6 at 12 lux, fog 0.008, low camera; brightness of 255 in the open sea):

| SkyGlow, FresnelPower | sky above horizon | far sea | near sea | reads as |
|---|---|---|---|---|
| plain dark plane | 47 | 0.5 | 0.1 | black hole |
| 1, 4 (old default) | 47 | 116 | 8 | sand: brighter than the sky |
| 0.5, 4 | 47 | 59 | 1 | still a little bright |
| **0.5, 8 (default)** | 47 | 48 | 0.1 | water: a bright band at the horizon, dark under you |
| 1, 8 | 47 | 102 | 0.2 | bright band |

Use SkyGlow 0.5 and FresnelPower 8 at sunset. Check with look: compare the sea just under the horizon with the
sky just above it; if the sea is brighter, halve SkyGlow.

## Good values
| Look | Color | Roughness | Metallic | Glow |
|---|---|---|---|---|
| painted wood | warm brown 0.45,0.28,0.15 | 0.7 | 0 | 0 |
| wet rock | 0.25,0.24,0.22 | 0.35 | 0 | 0 |
| sand | 0.76,0.66,0.45 | 0.9 | 0 | 0 |
| water (simple; a sea: use M_AgentWater above) | 0.02,0.12,0.2 | 0.05 | 0 | 0 |
| brass / gold | 0.8,0.6,0.3 | 0.3 | 1 | 0 |
| lamp glass, window at night | 1.0,0.8,0.4 | 0.2 | 0 | 8-20 |

Colours are 0-1 linear. Real surfaces are rarely brighter than 0.85 or darker than 0.03.
A glowing material lights nothing by itself: add a point_light inside the lamp for light on the scene.
