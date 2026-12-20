"""GPU (take the lock): fog density and inscattering colour against colour loss, one variable at a time, on a 2 km sea
with coloured objects, sun pitch -8, camera low and 45 degrees off the sun (the panel's low-sun framing).
-RenderOffscreen -AllowCommandletRendering. Writes $LAP_OUT/fog_sweep/*.png + fog_sweep.json (washed-out stats per variant)."""
import colorsys, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, OUT
import local_agent_panel as lap
import lap_checks

D = os.path.join(OUT, "fog_sweep"); os.makedirs(D, exist_ok=True)
stage("fogsweep")
S = lap.t_spawn_actor
S("plane", "Sea", [0, 0, 0], None, [2000, 2000, 1], [0.03, 0.15, 0.25])
S("cube", "Sand", [0, 0, 50], None, [9, 9, 1], [0.76, 0.66, 0.45])
S("cube", "Grass", [0, 0, 110], None, [7, 7, 0.2], [0.2, 0.45, 0.15])
S("cylinder", "Tower", [0, 0, 420], None, [2.5, 2.5, 6], [0.9, 0.9, 0.9])
S("cylinder", "Stripe", [0, 0, 400], None, [2.6, 2.6, 0.8], [0.8, 0.1, 0.08])
sun = lap._find("Sun")
sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-8, yaw=200), False)
lc = sun.get_component_by_class(unreal.DirectionalLightComponent)
lc.set_intensity(12.0); lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))
sl = lap._find("SkyLight").light_component
eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
fog = eas.spawn_actor_from_class(unreal.ExponentialHeightFog, unreal.Vector(0, 0, 0)); fog.set_actor_label("Fog")
fc = fog.get_component_by_class(unreal.ExponentialHeightFogComponent)


res = []
def shot(tag, density, inscatter, sky=1.0):
    fog.set_actor_hidden_in_game(density <= 0)
    fc.set_visibility(density > 0)
    fc.set_fog_density(max(density, 0.0))
    fc.set_fog_inscattering_color(unreal.LinearColor(*inscatter, 1.0))
    sl.set_intensity(sky); sl.recapture_sky()
    uri, path, note = lap.t_look()
    dst = os.path.join(D, tag + ".png")
    with open(path, "rb") as a, open(dst, "wb") as b:
        b.write(a.read())
    res.append({"tag": tag, "density": density, "inscatter": inscatter, "sky": sky, "note": note, "png": dst})

BRIGHT, DIM = (1.0, 0.6, 0.3), (0.35, 0.22, 0.14)
for d in (0.0, 0.002, 0.005, 0.01, 0.015, 0.03):          # density, bright inscattering (run 3's colour)
    shot("d%g_bright" % d, d, BRIGHT)
for d in (0.005, 0.01, 0.015, 0.03):                      # density, dim inscattering
    shot("d%g_dim" % d, d, DIM)
shot("run3_like", 0.015, BRIGHT, sky=5.0)                  # run 3: 0.015, bright colour, sky light 5
shot("d0.006_dim_sky5", 0.006, DIM, sky=5.0)               # sky light alone
with open(os.path.join(D, "fog_sweep.json"), "w") as f:
    json.dump(res, f, indent=1)
