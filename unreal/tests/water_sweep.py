"""GPU (take the lock): why run 7's sea read as sand, one variable at a time. Scene like run 7's (round sand island,
tower, sun pitch -6 at 12 lux, fog 0.008 with dim inscattering), seen from the low-sun framing camera.
Variants of M_AgentWater (materials guide): SkyGlow 1/0.5/0.25/0 at FresnelPower 4, then FresnelPower 8 at 0.5 and 1.
Metrics per frame: sea brightness near the camera (bottom rows) and at the far sea (just under the horizon), and their
ratio (real water darkens toward the viewer; sand is flat). Also checks step frames render (_step_frame).
Writes $LAP_OUT/water_sweep/*.png + water_sweep.json; tests/water_sweep_stats.py measures the frames (Unreal's Python has no PIL)."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, OUT
import local_agent_panel as lap

D = os.path.join(OUT, "water_sweep"); os.makedirs(D, exist_ok=True)
stage("watersweep")
for p in ("/Game/LocalAgent/Materials/M_AgentWater", "/Game/LocalAgent/Materials/MI_Sea", "/Game/LocalAgent/Materials/MI_SeaSweep"):
    if unreal.EditorAssetLibrary.does_asset_exist(p):
        unreal.EditorAssetLibrary.delete_asset(p)
lap.STATE["sync"] = True
S = lap.t_spawn_actor
S("plane", "Sea", [0, 0, 0], None, [2000, 2000, 1], [0.03, 0.15, 0.25])
S("cylinder", "Sand", [0, 0, 40], None, [9, 9, 0.8], [0.76, 0.66, 0.45])
S("cylinder", "Grass", [0, 0, 90], None, [7.5, 7.5, 0.3], [0.25, 0.45, 0.15])
S("cylinder", "Tower", [0, 0, 700], None, [2.2, 2.2, 12], [0.9, 0.9, 0.9])
sun = lap._find("Sun"); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-6, yaw=200), False)
lc = sun.get_component_by_class(unreal.DirectionalLightComponent); lc.set_intensity(12.0); lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))
lap.t_run_python("import unreal\neas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)\n"
                 "f = eas.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 0))\nf.set_actor_label('Fog')\n"
                 "c = f.component\nc.set_fog_density(0.008)\nc.set_fog_inscattering_color(unreal.LinearColor(0.35, 0.22, 0.14, 1))\nprint('fog')")
guide = open(os.path.join(lap.SKILLS_DIR, "materials", "SKILL.md"), encoding="utf-8").read()
ns = {"unreal": unreal}
for code in re.findall(r"```python\n(.*?)```", guide, re.S):
    if "M_AgentWater" in code and "create_asset" in code and "MI_Sea" not in code:
        exec(code, ns)
mel = unreal.MaterialEditingLibrary
mi = unreal.AssetToolsHelpers.get_asset_tools().create_asset("MI_SeaSweep", "/Game/LocalAgent/Materials", unreal.MaterialInstanceConstant,
                                                             unreal.MaterialInstanceConstantFactoryNew())
mel.set_material_instance_parent(mi, unreal.load_asset("/Game/LocalAgent/Materials/M_AgentWater"))
mel.set_material_instance_vector_parameter_value(mi, "SkyColor", unreal.LinearColor(1.0, 0.55, 0.3, 1.0))


res = []
def shot(tag):
    uri, path, note = lap.t_look()
    dst = os.path.join(D, tag + ".png"); open(dst, "wb").write(open(path, "rb").read())
    res.append({"tag": tag, "png": dst, "note": note[:200]})


shot("plain")
for glow, power in ((1, 4), (0.5, 4), (0.25, 4), (0, 4), (0.5, 8), (1, 8)):
    mel.set_material_instance_scalar_parameter_value(mi, "SkyGlow", float(glow))
    mel.set_material_instance_scalar_parameter_value(mi, "FresnelPower", float(power))
    mel.update_material_instance(mi)
    lap._find("Sea").static_mesh_component.set_material(0, mi)
    lap.L.finish_compilation()
    shot("glow%g_power%g" % (glow, power))
# step frames render under -RenderOffscreen
sf = os.path.join(D, "steps"); os.makedirs(sf, exist_ok=True)
lap.STATE["step_frames"] = sf
lap.run_tool("spawn_actor", {"kind": "cube", "label": "Hut", "location": [200, 0, 150], "scale": [1, 1, 1]})
lap.run_tool("set_material", {"label": "Hut", "color": [0.8, 0.3, 0.2]})
json.dump({"variants": res, "step_frames": sorted(os.listdir(sf)),
           "look_errors": lap.STATE.get("look_errors", [])[-3:]}, open(os.path.join(D, "water_sweep.json"), "w"), indent=1)
