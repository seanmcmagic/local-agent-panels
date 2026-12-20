"""Windowed: record the first-run screen straight to MP4, like the other panels' firstrun videos.
Server URL points at a closed port and MCP_DETECT is empty, so no model answers: the panel shows "Connect a model"
(screenshot), then "Try it without a model" runs the scripted demo with the real tools (screenshot of the result).
Frames are the editor window's own render (CaptureEditorFrame), piped into ffmpeg: one temp frame on disk.
Run:  UnrealEditor.exe <LPScratch.uproject> -ExecCmds="py <this file>"   (LAP_OUT in the environment)"""
import os, sys, time, json, shutil, subprocess, tempfile
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap
from _stage import stage

os.environ["MCP_DETECT"] = ""
L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or tempfile.gettempdir(), "firstrun_rec")
os.makedirs(OUT, exist_ok=True)
FF = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe")
FPS, MAX_W = 8, 1280
SET = unreal.get_default_object(unreal.LocalAgentPanelSettings)
OLD_URL = SET.get_editor_property("server_url")
SET.set_editor_property("server_url", "http://127.0.0.1:59998/v1")
SET.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
S = {"t0": time.time(), "phase": "boot", "mark": 0.0, "last": 0.0, "written": 0, "log": [], "shots": []}


def rec_start():
    S["ff"] = subprocess.Popen([FF, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "bmp",
                                "-i", "-", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset",
                                "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", os.path.join(OUT, "unreal_firstrun.mp4")],
                               stdin=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    S["rec_t0"] = time.time()


def grab(now, shot=None):
    if now - S["last"] < 1.0 / FPS and not shot:
        return
    if "ff" not in S:
        rec_start()
    p = os.path.join(OUT, shot + ".bmp") if shot else os.path.join(OUT, "_frame.bmp")
    if L.capture_editor_frame(p, MAX_W):
        data = open(p, "rb").read()
        n = max(1, int((now - S["rec_t0"]) * FPS) + 1 - S["written"])
        for _ in range(n):
            S["ff"].stdin.write(data)
        S["written"] += n
        S["last"] = now
        if shot:
            S["shots"].append(p)


def finish():
    ff = S.pop("ff", None)
    if ff:
        ff.stdin.close(); ff.wait(60)
    tmp = os.path.join(OUT, "_frame.bmp")
    if os.path.exists(tmp):
        os.remove(tmp)
    SET.set_editor_property("server_url", OLD_URL)
    try:
        SET.save_config()
    except Exception:
        pass
    json.dump({"log": S["log"], "shots": S["shots"], "frames": S["written"], "setup": lap.STATE.get("setup_json"),
               "transcript": lap.STATE.get("transcript")}, open(os.path.join(OUT, "firstrun_rec.json"), "w"), indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    unreal.SystemLibrary.quit_editor()


def tick(dt):
    now = time.time()
    try:
        ph = S["phase"]
        if ph == "boot":
            S["log"].append({"open_panel": bool(L.open_panel())})
            stage("FirstRun")
            unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(
                unreal.Vector(-420, -300, 230), unreal.Rotator(roll=0, pitch=-20, yaw=36))
            S.update(phase="wait_setup", mark=now)
        elif ph == "wait_setup":
            grab(now)
            if '"title"' in (lap.STATE.get("setup_json") or "") or now - S["mark"] > 60:
                S["log"].append({"setup_after_s": round(now - S["mark"], 1)})
                S.update(phase="hold_setup", mark=now)
        elif ph == "hold_setup":
            grab(now)
            if now - S["mark"] > 4 and not S["shots"]:
                grab(now, "unreal_setup")
            if now - S["mark"] > 6:
                L.push_command("firstrun:demo")
                S.update(phase="demo", mark=now)
        elif ph == "demo":
            grab(now)
            if (now - S["mark"] > 3 and not lap.STATE["busy"]) or now - S["mark"] > 180:
                S["log"].append({"demo_s": round(now - S["mark"], 1)})
                S.update(phase="hold_demo", mark=now)
        elif ph == "hold_demo":
            grab(now)
            if now - S["mark"] > 5:
                grab(now, "unreal_demo")
                S["phase"] = "quit"
                finish()
    except Exception as e:
        S["log"].append({"error": repr(e)[:300]})
        S["phase"] = "quit"
        finish()


lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
