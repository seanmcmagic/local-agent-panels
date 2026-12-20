"""Every tool once, no model. Run headless:
UnrealEditor-Cmd.exe <proj> -run=pythonscript -script=tools_test.py -unattended -nopause -nosplash -RenderOffscreen -AllowCommandletRendering
"""
import os, sys, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump, OUT
import local_agent_panel as lap

lap.STATE["sync"] = True
R = {"interactive": unreal.LocalAgentPanelLibrary.is_interactive()}


def step(name, fn):
    t = time.time()
    try:
        out = fn()
        R[name] = {"ok": True, "s": round(time.time() - t, 2), "out": out if isinstance(out, str) else repr(out)[:300]}
    except Exception:
        R[name] = {"ok": False, "s": round(time.time() - t, 2), "out": traceback.format_exc()[-800:]}


stage("tools")
step("spawn_floor", lambda: lap.t_spawn_actor("plane", "Floor", [0, 0, 0], None, [10, 10, 1]))
step("spawn_cube", lambda: lap.t_spawn_actor("cube", "Cube", [0, 0, 50], [0, 20, 0], None, [0.8, 0.2, 0.1]))
step("set_transform", lambda: lap.t_set_transform("Cube", location=[50, 0, 50]))
step("set_material", lambda: lap.t_set_material("Floor", color=[0.6, 0.6, 0.6]))
step("list_actors", lambda: lap.t_list_actors())
step("run_python", lambda: lap.t_run_python("print(len(unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors()))"))
step("run_python_refused", lambda: lap.t_run_python("import subprocess; subprocess.run('calc')"))
def look():
    uri, path, note = lap.t_look()
    return f"{path} {os.path.getsize(path)} bytes, {note}, uri {len(uri)} chars"
step("look", look)
step("read_log", lambda: lap.t_read_log(5))
step("delete", lambda: lap.t_delete_actors(["Cube"]))
step("check_online", lambda: (lap.check_online(), lap.STATE["online"], lap.STATE["model"]))
step("material_params", lambda: str(unreal.MaterialEditingLibrary.get_vector_parameter_names(unreal.load_asset(lap.BASE_MATERIAL))))
step("render_panel", lambda: unreal.LocalAgentPanelLibrary.render_panel_to_png(os.path.join(OUT, "panel_tools.png"), 460, 720))
dump("tools_test.json", R)
