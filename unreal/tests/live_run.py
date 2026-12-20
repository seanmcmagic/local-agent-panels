"""Live lighthouse run in a real (windowed) editor, recorded in real time (run 11, 12-20; visible editors allowed).
Same as panel_video.py with the lighthouse brief from LAP_BRIEF (or lighthouse_test.BRIEF + LAP_BRIEF_EXTRA), a
longer cap (LAP_CAP_S, default 780 s), 4 fps frames, and the run's timings, steps and look check saved.
Run:  UnrealEditor.exe <LPScratch.uproject> -ExecCmds="py <this file>"  (LAP_OUT, LAP_TAG in the environment)
Original notes:
Record a video of the Local Agent panel doing one live request in a real (windowed) editor.

Run:  UnrealEditor.exe <LPScratch.uproject> -ExecCmds="py <this file>"
Frames are Slate's own render of the editor window (CaptureEditorFrame -> BMP, piped into ffmpeg; no frame dumps), so only Unreal is ever recorded,
even if another window is in front. frames.txt holds each frame's time for ffmpeg's concat demuxer.
Every frame is the whole editor window: the panel stays docked at its normal width beside the live viewport.
Timeline: empty chat with example cards (hold) -> send the request -> live work -> reply (hold) -> quit.
"""
import tempfile
import os, sys, time, json, shutil, subprocess
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap
from _stage import stage

L = unreal.LocalAgentPanelLibrary
TAG = os.environ.get("LAP_TAG", "run11")
OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"), "live_" + TAG)
os.makedirs(OUT, exist_ok=True)
BRIEF = ("Make a small island with a lighthouse at sunset. Work in stages and keep your progress note current: "
         "1) the island (sand base, a grassy top, a few rocks at the shore) and water around it; "
         "2) the lighthouse: a tall striped tower, a gallery ring, a lamp room with a glowing light; "
         "3) a small wooden dock with a boat; "
         "4) sunset lighting: a low warm sun, a matching sky, light fog. "
         "Look at the scene after each stage and fix what looks wrong.")
PROMPT = os.environ.get("LAP_BRIEF") or (BRIEF + " " + os.environ.get("LAP_BRIEF_EXTRA", "")).strip()
CAP_S = float(os.environ.get("LAP_CAP_S", "780"))
MAX_W = 1280
MIN_DT = 1.0 / 4           # 4 fps at 1280: ~2.7 MB BMPs, ~8.5 GB for 13 min; each grab is a GPU readback
S = {"t0": time.time(), "phase": "boot", "mark": 0.0, "frames": [], "last": 0.0, "log": []}


_WINGET_FF = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe")
FFMPEG = os.environ.get("LAP_FFMPEG") or shutil.which("ffmpeg") or (_WINGET_FF if os.path.exists(_WINGET_FF) else "ffmpeg")
FPS = 4
MIN_FREE = 20e9            # stop recording if C: drops below 20 GB free (disk rule, 12-20)


def _rec_start():
    """ffmpeg reads BMP frames on stdin and writes the MP4 as it goes: one temp frame on disk at a time, no dumps."""
    S["mp4"] = os.path.join(OUT, f"live_{TAG}.mp4")
    S["ff"] = subprocess.Popen([FFMPEG, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS),
                                "-c:v", "bmp", "-i", "-", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
                                "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p",
                                S["mp4"]], stdin=subprocess.PIPE, stderr=open(os.path.join(OUT, "ffmpeg.log"), "w"),
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    S["rec_t0"] = time.time(); S["written"] = 0; S["disk_t"] = 0.0
    S["free_start_gb"] = round(shutil.disk_usage("C:/").free / 1e9, 1)


def _rec_stop(reason=""):
    ff = S.pop("ff", None)
    if ff:
        try:
            ff.stdin.close(); ff.wait(120)
        except Exception as e:
            S["log"].append({"ffmpeg_close": repr(e)[:200]})
        S["log"].append({"recording_stopped": reason or "end", "frames_written": S.get("written", 0),
                         "free_gb": round(shutil.disk_usage("C:/").free / 1e9, 1)})
    tmp = os.path.join(OUT, "_frame.bmp")
    if os.path.exists(tmp):
        os.remove(tmp)


def grab(now):
    if now - S["last"] < MIN_DT or "ff" not in S and S.get("rec_t0"):
        return
    if "ff" not in S:
        _rec_start()
    if now - S["disk_t"] > 30:
        S["disk_t"] = now
        if shutil.disk_usage("C:/").free < MIN_FREE:
            _rec_stop("C: below 20 GB free"); return
    p = os.path.join(OUT, "_frame.bmp")
    if L.capture_editor_frame(p, MAX_W):
        data = open(p, "rb").read()
        due = int((now - S["rec_t0"]) * FPS) + 1        # real time: repeat the frame if the editor was busy
        n = max(1, due - S["written"])
        try:
            for _ in range(n):
                S["ff"].stdin.write(data)
            S["written"] += n
        except Exception as e:
            _rec_stop("ffmpeg pipe: " + repr(e)[:120]); return
        S["frames"].append(now)
        S["last"] = now


def finish():
    fr = S["frames"]
    _rec_stop()
    with open(f"{OUT}/video_run.json", "w") as f:
        json.dump({"frames": len(fr), "span_s": round(fr[-1] - fr[0], 2) if fr else 0, "mp4": S.get("mp4"),
                   "free_start_gb": S.get("free_start_gb"), "prompt": PROMPT,
                   "log": S["log"], "timings": lap.STATE.get("timings"), "steps": lap.STATE.get("steps"),
                   "progress": lap.STATE.get("progress"), "transcript": lap.STATE.get("transcript"),
                   "actors": lap.t_list_actors() if hasattr(lap, "t_list_actors") else ""}, f, indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    try:
        unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True)
    except Exception as e:
        S["log"].append({"save_error": repr(e)})
    unreal.SystemLibrary.quit_editor()


def ocean_setup():
    """A fresh level: the water-check island, a low warm sun, and the Water plugin ocean 200 m across (coastline ring
    just inside the 6 m sand edge, extents 20000 cm)."""
    stage("OceanWindowed")
    lap.STATE["water_ocean"] = True
    T = lap.t_spawn_actor
    T("cylinder", "Sand", [0, 0, 40], None, [12, 12, 0.8], [0.76, 0.66, 0.45])
    T("cylinder", "Grass", [0, 0, 95], None, [9, 9, 0.3], [0.25, 0.45, 0.15])
    T("cylinder", "Tower", [0, 0, 800], None, [2.2, 2.2, 14], [0.9, 0.9, 0.9])
    sun = lap._find("Sun"); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-8, yaw=200), False)
    lc = sun.get_component_by_class(unreal.DirectionalLightComponent); lc.set_intensity(12.0)
    lc.set_light_color(unreal.LinearColor(1.0, 0.6, 0.35, 1.0))
    t = time.time()
    lap._make_ocean(unreal.Vector(0, 0, 0), 550.0, 20000.0)
    S["log"].append({"ocean_setup_s": round(time.time() - t, 1)})
    lap.STATE["water_ocean"] = False


def ocean_shot(tag):
    try:
        uri, path, note = lap.t_look()
        dst = os.path.join(OUT, tag + ".png"); open(dst, "wb").write(open(path, "rb").read())
        S["log"].append({"ocean_shot": dst, "note": note[:200]})
    except Exception as e:
        S["log"].append({"ocean_shot_error": repr(e)[:200]})


def tick(dt):
    now = time.time()
    try:
        ph = S["phase"]
        if ph == "boot":
            S["log"].append({"open_panel": bool(L.open_panel())})
            S.update(phase="wait_online", mark=now)
        elif ph == "wait_online":
            if (lap.STATE.get("online") and now - S["mark"] > 3) or now - S["t0"] > 90:
                stage("Video")
                # Frame the build spot so objects appear in the viewport as the agent makes them
                # (keep the panel docked and the level visible, that's the point of the video).
                ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
                ues.set_level_viewport_camera_info(unreal.Vector(-2200, -1650, 900), unreal.Rotator(roll=0, pitch=-18, yaw=37))
                S.update(phase="empty", mark=now)
        elif ph == "empty":                       # show the empty chat and example cards
            grab(now)
            if now - S["mark"] > 4.0:
                L.push_command("send:" + PROMPT)
                S.update(phase="busy", mark=now)
        elif ph == "busy":                        # the live run
            grab(now)
            if (now - S["mark"] > 3 and not lap.STATE["busy"]) or now - S["mark"] > CAP_S:
                if lap.STATE["busy"]:
                    lap.STATE["stop"] = True
                    S["log"].append({"capped_at_s": round(now - S["mark"])})
                S.update(phase="hold", mark=now)
        elif ph == "hold":                        # let the reply sit on screen
            grab(now)
            if now - S["mark"] > 5.0:
                if os.environ.get("LAP_OCEAN_CHECK", "1") == "1":
                    S.update(phase="ocean_setup", mark=now)
                    return
                S["phase"] = "quit"
                finish()
        elif ph == "ocean_setup":                 # after the agent run (Main 12-20): does the ocean render windowed?
            ocean_setup()
            S.update(phase="ocean_wait", mark=now, shots=0)
        elif ph == "ocean_wait":                  # the windowed editor ticks: let Water build its zone and shaders
            grab(now)
            if now - S["mark"] > 25.0 * (S["shots"] + 1):
                ocean_shot("ocean_windowed_%ds" % round(now - S["mark"]))
                S["shots"] += 1
            if S["shots"] >= 3:
                S["phase"] = "quit"
                finish()
    except Exception as e:
        S["log"].append({"error": repr(e)})
        S["phase"] = "quit"
        finish()


unreal.get_default_object(unreal.LocalAgentPanelSettings).set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
