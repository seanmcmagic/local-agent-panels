"""GPU (take the lock): does the water material keep a sunset sea from going black? Same scene and low-sun look camera,
plain dark-blue sea vs MI_Sea (M_AgentWater from the materials guide). -RenderOffscreen -AllowCommandletRendering.
Writes $LAP_OUT/water_check/*.png + water_check.json with sky / ground brightness."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, OUT
import local_agent_panel as lap
import lap_checks

D = os.path.join(OUT, "water_check"); os.makedirs(D, exist_ok=True)
stage("watercheck")
S = lap.t_spawn_actor
S("plane", "Sea", [0, 0, 0], None, [2000, 2000, 1], [0.03, 0.15, 0.25])
S("cube", "Sand", [0, 0, 50], None, [9, 9, 1], [0.76, 0.66, 0.45])
S("cylinder", "Tower", [0, 0, 420], None, [2.5, 2.5, 6], [0.9, 0.9, 0.9])
sun = lap._find("Sun"); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-6, yaw=200), False)
lc = sun.get_component_by_class(unreal.DirectionalLightComponent); lc.set_intensity(12.0); lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))
res = []
def shot(tag):
    uri, path, note = lap.t_look()
    dst = os.path.join(D, tag + ".png"); open(dst, "wb").write(open(path, "rb").read())
    res.append({"tag": tag, "png": dst, "note": note})
shot("plain_sea")
guide = open(os.path.join(lap.SKILLS_DIR, "materials", "SKILL.md"), encoding="utf-8").read()
blocks = re.findall(r"```python\n(.*?)```", guide, re.S)
ns = {"unreal": unreal}
for code in blocks:
    if "M_AgentWater" in code and "create_asset" in code and "MI_Sea" not in code:
        exec(code, ns)
mel = unreal.MaterialEditingLibrary
mip = "/Game/LocalAgent/Materials/MI_SeaCheck"
mi = unreal.load_asset(mip) if unreal.EditorAssetLibrary.does_asset_exist(mip) else unreal.AssetToolsHelpers.get_asset_tools().create_asset(
    "MI_SeaCheck", "/Game/LocalAgent/Materials", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
mel.set_material_instance_parent(mi, unreal.load_asset("/Game/LocalAgent/Materials/M_AgentWater"))
for glow in (1.0, 2.0):
    mel.set_material_instance_scalar_parameter_value(mi, "SkyGlow", glow); mel.update_material_instance(mi)
    lap._find("Sea").static_mesh_component.set_material(0, mi)
    lap.L.finish_compilation()
    shot("water_glow%g" % glow)
json.dump(res, open(os.path.join(D, "water_check.json"), "w"), indent=1)
