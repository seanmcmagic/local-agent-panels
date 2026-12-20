"""Shared set-up for the headless tests: a fresh empty level lit like a new editor level (sun + sky), no floor."""
import tempfile
import os, sys, time, json
import unreal

OUT = os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out")
os.makedirs(OUT, exist_ok=True)


def stage(name):
    les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    les.new_level("/Game/LAPTest/%s_%d" % (name, int(time.time())))
    eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    sun = eas.spawn_actor_from_class(unreal.DirectionalLight, unreal.Vector(0, 0, 600), unreal.Rotator(roll=0, pitch=-45, yaw=35))
    sun.set_actor_label("Sun")
    sky = eas.spawn_actor_from_class(unreal.SkyLight, unreal.Vector(0, 0, 400))
    sky.set_actor_label("SkyLight")
    atm = eas.spawn_actor_from_class(unreal.SkyAtmosphere, unreal.Vector(0, 0, 0))
    atm.set_actor_label("SkyAtmosphere")


def dump(name, obj):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, indent=1, default=str)
