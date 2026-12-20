"""Record a video of the Local Agent panel doing one live request in a real (windowed) editor.

Run:  UnrealEditor.exe <LPScratch.uproject> -ExecCmds="py <this file>"
Frames are Slate's own render of the editor window (CaptureEditorFrame -> BMP), so only Unreal is ever recorded,
even if another window is in front. frames.txt holds each frame's time for ffmpeg's concat demuxer.
Every frame is the whole editor window: the panel stays docked at its normal width beside the live viewport.
Timeline: empty chat with example cards (hold) -> send the request -> live work -> reply (hold) -> quit.
"""
import tempfile
import os, sys, time, json
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap
from _stage import stage

L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"), "video")
os.makedirs(OUT, exist_ok=True)
PROMPT = "Spawn a cube on a floor and look."
MAX_W = 1920
MIN_DT = 1.0 / 12          # cap the frame rate; each grab costs a GPU readback
S = {"t0": time.time(), "phase": "boot", "mark": 0.0, "frames": [], "last": 0.0, "log": []}


def grab(now):
    if now - S["last"] < MIN_DT:
        return
    p = f"{OUT}/f_{len(S['frames']):05d}.bmp"
    if L.capture_editor_frame(p, MAX_W):
        S["frames"].append((p, now))
        S["last"] = now


def finish():
    fr = S["frames"]
    with open(f"{OUT}/frames.txt", "w") as f:
        for i, (p, t) in enumerate(fr):
            dur = (fr[i + 1][1] - t) if i + 1 < len(fr) else 1.0
            f.write(f"file '{os.path.basename(p)}'\nduration {dur:.4f}\n")
        if fr:
            f.write(f"file '{os.path.basename(fr[-1][0])}'\n")
    with open(f"{OUT}/video_run.json", "w") as f:
        json.dump({"frames": len(fr), "span_s": round(fr[-1][1] - fr[0][1], 2) if fr else 0,
                   "log": S["log"], "timings": lap.STATE.get("timings")}, f, indent=1, default=str)
    unreal.unregister_slate_post_tick_callback(_H)
    try:
        unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True)
    except Exception as e:
        S["log"].append({"save_error": repr(e)})
    unreal.SystemLibrary.quit_editor()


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
                # (Sean: keep the panel docked and the level visible, that's the point of the video).
                ues = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
                ues.set_level_viewport_camera_info(unreal.Vector(-520, -390, 300), unreal.Rotator(roll=0, pitch=-24, yaw=37))
                S.update(phase="empty", mark=now)
        elif ph == "empty":                       # show the empty chat and example cards
            grab(now)
            if now - S["mark"] > 4.0:
                L.push_command("send:" + PROMPT)
                S.update(phase="busy", mark=now)
        elif ph == "busy":                        # the live run
            grab(now)
            if (now - S["mark"] > 3 and not lap.STATE["busy"]) or now - S["mark"] > 600:
                S.update(phase="hold", mark=now)
        elif ph == "hold":                        # let the reply sit on screen
            grab(now)
            if now - S["mark"] > 5.0:
                S["phase"] = "quit"
                finish()
    except Exception as e:
        S["log"].append({"error": repr(e)})
        S["phase"] = "quit"
        finish()


unreal.get_default_object(unreal.LocalAgentPanelSettings).set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
lap.startup()
_H = unreal.register_slate_post_tick_callback(tick)
