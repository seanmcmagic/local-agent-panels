"""GPU (take the lock): render the sunset variants behind the sky-and-sunset guide. -RenderOffscreen -AllowCommandletRendering.
Writes C:/ue59build/probe/calib/*.png + calib.json; brightness per region via lap_checks.region_means."""
"""Render-only calibration: which sun/sky settings give a lit island under an orange sky in the panel's look capture."""
import unreal, json, os, sys, shutil
import local_agent_panel as lap
OUT = "C:/ue59build/probe/calib"
os.makedirs(OUT, exist_ok=True)
res = []
for a in lap._actors():
    lap.unreal.get_editor_subsystem(unreal.EditorActorSubsystem).destroy_actor(a)
S = lambda *a, **k: lap.t_spawn_actor(*a, **k)
S("plane", "Water", [0, 0, 20], None, [60, 60, 1], [0.05, 0.2, 0.35])
S("cube", "SandBase", [0, 0, 60], None, [9, 9, 1], [0.8, 0.7, 0.45])
S("cube", "GrassTop", [0, 0, 130], None, [7.5, 7.5, 0.4], [0.2, 0.45, 0.15])
S("cylinder", "Tower", [0, 0, 410], None, [3.2, 3.2, 5], [0.9, 0.9, 0.9])
S("sky_atmosphere", "SkyAtmosphere")
S("sky_light", "SkyLight")
S("directional_light", "Sun")
sun = lap._find("Sun"); sc = sun.get_component_by_class(unreal.DirectionalLightComponent)
sl = lap._find("SkyLight").light_component
def shot(tag, pitch, yaw=210, inten=10.0, color=(255, 255, 255), sky_int=1.0, fog=False, recap=True):
    sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=pitch, yaw=yaw), False)
    sc.set_editor_property("intensity", inten)
    sc.set_editor_property("light_color", unreal.Color(r=color[0], g=color[1], b=color[2], a=255))
    sl.set_editor_property("intensity", sky_int)
    if recap:
        sl.recapture_sky()
    uri, path, note = lap.t_look()
    dst = os.path.join(OUT, tag + ".png"); shutil.copy(path, dst)
    res.append({"tag": tag, "pitch": pitch, "yaw": yaw, "inten": inten, "color": color, "sky_int": sky_int, "note": note, "png": dst})
shot("day_p-45", -45)
shot("p-10_i10", -10)
shot("p-10_i10_warm", -10, color=(255, 170, 110))
shot("p-6_i10_warm", -6, color=(255, 170, 110))
shot("p-15_i10_warm", -15, color=(255, 170, 110))
shot("p-10_i50_warm", -10, inten=50, color=(255, 170, 110))
shot("p-10_yaw30", -10, yaw=30, color=(255, 170, 110))      # run-2 yaw (sun behind the camera)
shot("p-10_sky3", -10, color=(255, 170, 110), sky_int=3.0)
shot("p+10", 10)                                             # sun pointing up = below horizon
# exposure variants on one unbound post process volume
ppv = unreal.get_editor_subsystem(unreal.EditorActorSubsystem).spawn_actor_from_class(unreal.PostProcessVolume, unreal.Vector(0, 0, 0))
ppv.set_editor_property("unbound", True)
def exposure(mode, value=0.0):
    s = unreal.PostProcessSettings()
    if mode == "manual":
        s.set_editor_property("override_auto_exposure_method", True); s.set_editor_property("auto_exposure_method", unreal.AutoExposureMethod.AEM_MANUAL)
        s.set_editor_property("override_auto_exposure_bias", True); s.set_editor_property("auto_exposure_bias", value)
    elif mode == "minmax1":
        s.set_editor_property("override_auto_exposure_min_brightness", True); s.set_editor_property("auto_exposure_min_brightness", 1.0)
        s.set_editor_property("override_auto_exposure_max_brightness", True); s.set_editor_property("auto_exposure_max_brightness", 1.0)
    ppv.set_editor_property("settings", s)
W = (255, 170, 110)
exposure("minmax1")
shot("minmax1_p-6_warm", -6, color=W); shot("minmax1_p-10_warm", -10, color=W); shot("minmax1_day", -45)
for ev in (0.0, 4.0, 8.0, 11.0):
    exposure("manual", ev)
    shot("manual%g_p-6_warm" % ev, -6, color=W)
exposure("manual", 8.0); shot("manual8_day", -45); shot("manual8_p-10_i50", -10, inten=50, color=W)
exposure("none")
# sun facing the camera vs behind (camera framed ~yaw 39): sunset shot design
shot("auto_p-6_into_camera", -6, yaw=39 + 180, color=W)
open(os.path.join(OUT, "calib.json"), "w").write(json.dumps(res, indent=1))
