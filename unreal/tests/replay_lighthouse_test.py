"""Replay the saved 2026-12-19 lighthouse run (tests/results/) against the three fixes. No editor, no model, no GPU.

  python replay_lighthouse_test.py                  # the current plugin code: every check should pass
  python replay_lighthouse_test.py --before <dir>   # a folder holding the old compact.py / local_agent_panel.py (git show
                                                    # HEAD~ versions) and no lap_checks.py: every check should fail
Needs Pillow for the frame check (system Python has it; the editor's Python is not used here).
"""
import inspect
import importlib.util, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PLUG = os.path.normpath(os.path.join(HERE, "..", "LocalAgentPanel", "Content", "Python"))
SRC = sys.argv[sys.argv.index("--before") + 1] if "--before" in sys.argv else None
RUN = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19.json"), encoding="utf-8"))
FRAMES = os.path.join(HERE, "results", "lighthouse_frames")


def load(name, path):
    if not os.path.exists(path):
        return None
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


core = load("compact_under_test", os.path.join(SRC, "compact.py") if SRC else os.path.join(PLUG, "agent_core", "compact.py"))
checks_mod = load("lap_checks_under_test", os.path.join(SRC, "lap_checks.py") if SRC else os.path.join(PLUG, "lap_checks.py"))
panel_src = open(os.path.join(SRC, "local_agent_panel.py") if SRC else os.path.join(PLUG, "local_agent_panel.py"), encoding="utf-8").read()
checks = {}


def check(name, fn):
    try:
        checks[name] = bool(fn())
    except Exception as e:
        checks[name] = False
        checks[name + " (error)"] = repr(e)[:200]


# ---- (a) stage-stall guard, fed the run's own progress notes round by round --------------------------------------
def notes_by_round():
    """The note as the panel held it each round: the model's progress calls, and the 4-of-5 state each compaction
    reported ("continuing from stage 5 of 5", from round 12 on)."""
    known = {}
    for i, rd in enumerate(RUN["run"]["rounds"]):
        for t in rd.get("tools", []):
            if t.get("name") == "progress":
                known[i] = t["args"]["text"]
    four_of_five = "\n".join("[x] stage %d" % k for k in range(4)) + "\n[ ] stage 4 (sunset)"
    for c in RUN["run"].get("compactions", []):
        known.setdefault(c["round"], four_of_five)
    note, out = "", []
    for i in range(len(RUN["run"]["rounds"])):
        note = known.get(i, note)
        out.append(note)
    return out


def replay_guard():
    guard, verdicts = {}, []
    for i, note in enumerate(notes_by_round()):
        v = core.stage_stall(note, guard, i)
        verdicts.append(v)
        if v == "stop":
            break
    return verdicts


check("(a) the saved run really was stuck: 200 rounds, last stage never ticked",
      lambda: len(RUN["run"]["rounds"]) == 200 and "[ ] 4)" in RUN["progress"])
check("(a) guard warns the model once, then stops the turn", lambda: replay_guard().count("warn") == 1 and replay_guard()[-1] == "stop")
check("(a) guard stops by round 70 (130+ rounds saved)", lambda: len(replay_guard()) <= 70)
check("(a) guard stays quiet while stages get ticked (first 12 rounds)", lambda: "warn" not in replay_guard()[:12])
check("(a) a healthy 100-round build (a tick every 10 rounds) is never stopped",
      lambda: (lambda g: all(core.stage_stall("\n".join(["[x] s"] * (i // 10) + ["[ ] s"] * (10 - i // 10)), g, i) == "ok"
                             for i in range(100)))({}))
check("(a) no stages in the note: the guard stays out of it", lambda: core.stage_stall("just notes", {}, 99) == "ok")
check("(a) the wording exists in prompts.json", lambda: all(k in core.load_text() for k in ("stage_stall", "stage_stall_notice")))


# ---- (b) look warnings: flat / black frames, and the backdrop the framing camera framed ----------------------------
def samples(name):
    from PIL import Image
    im = Image.open(os.path.join(FRAMES, name)).convert("RGB")
    return list(im.getdata())[::97]


check("(b) flat blue frame (sky sphere filling the view) is flagged", lambda: "flat colour" in (checks_mod.frame_warning(samples("flat_blue_late.png")) or ""))
check("(b) black frame is flagged", lambda: "almost black" in (checks_mod.frame_warning(samples("black_mid.png")) or ""))
check("(b) the good island frame is not flagged", lambda: checks_mod.frame_warning(samples("island_round48.png")) is None)

SHAPE_HALF = 50.0   # engine basic shapes are 100 cm across
boxes = []
for line in RUN["final_actors"].splitlines():
    m = re.match(r"- (\S+) \[StaticMeshActor\] loc=\(([^)]*)\).*scale=\(([^)]*)\)", line)
    if m:
        loc = tuple(float(v) for v in m.group(2).split(","))
        sc = tuple(float(v) for v in m.group(3).split(","))
        boxes.append((m.group(1), loc, tuple(SHAPE_HALF * s for s in sc)))


def framing():
    kept, backdrops = checks_mod.framing_boxes(boxes)
    cam, target = checks_mod.framed_pose(kept)
    return kept, backdrops, cam, target


check("(b) the sky sphere is recognised as a backdrop and left out of the framing (and the 60 m water as ground)",
      lambda: [b[0] for b in framing()[1]] == ["SunsetSkySphere", "Water"])
check("(b) the framing camera now frames the island (within 5,000 cm of it)",
      lambda: sum(c * c for c in framing()[2]) ** 0.5 < 5000)
check("(b) the island's own meshes are not backdrops", lambda: {"SandBase", "Lighthouse_Base"} <= {b[0] for b in framing()[0]})
check("(b) look's note says where the camera is", lambda: "camera: {src} at (" in panel_src)

# ---- (c) the sky / sunset hint ----------------------------------------------------------------------------------
check("(c) the prompt says: leave SkyAtmosphere scattering alone", lambda: re.search(r"rayleigh and mie scattering at their defaults", panel_src))
check("(c) the prompt says: never a sky sphere around the scene", lambda: "Never build a sky out of a sphere" in panel_src)
check("(c) the hint is part of SYSTEM", lambda: "SKY_HINT +" in panel_src)


# ---- (d) run 2: orange sky over black ground, and the sun's angle in every look note ----------------------------
def regions(name):
    from PIL import Image
    im = Image.open(os.path.join(FRAMES, name)).convert("RGB")
    return checks_mod.region_means(list(im.getdata()), *im.size)


check("(d) run 2's orange-sky / black-ground look is flagged",
      lambda: "the sky is lit but the ground" in (checks_mod.ground_warning(*regions("orange_sky_black_ground_run2.png")) or ""))
check("(d) run 2's lit final look is not flagged", lambda: checks_mod.ground_warning(*regions("lit_ground_run2_final.png")) is None)
check("(d) the lit island look is not flagged", lambda: checks_mod.ground_warning(*regions("island_round48.png")) is None)
check("(d) a sun at pitch -6 is called low, at +5 below the horizon",
      lambda: "low" in checks_mod.sun_note(-6, 200, 20) and "below the horizon" in checks_mod.sun_note(5, 0, 0))
check("(d) look's note carries the sun line", lambda: "lap_checks.sun_note(" in panel_src)

def low_pose():
    import math
    boxes = [("SandBase", (0, 0, 60), (450, 450, 50)), ("Tower", (0, 0, 410), (160, 160, 250))]
    cam, target = checks_mod.low_sun_pose(boxes, sun_yaw=200.0)
    dx, dy, dz = (t - c for t, c in zip(target, cam))
    yaw = math.degrees(math.atan2(dy, dx)) % 360
    pitch = math.degrees(math.atan2(dz, math.hypot(dx, dy)))
    return yaw, pitch


check("(d) with a low sun the framing camera turns 120 degrees from the sun (measured side light; run 3 straight on = silhouette)",
      lambda: abs(low_pose()[0] - 140.0) < 1)
check("(d) ... and is nearly level (pitch -5 to -12; the 3/4 view at -29 gave a black frame)", lambda: -12 <= low_pose()[1] <= -5)

def empty(name, pitch):
    from PIL import Image
    im = Image.open(os.path.join(FRAMES, name)).convert("RGB")
    return checks_mod.empty_space_warning(checks_mod.band_stats(list(im.getdata()), *im.size), pitch)


check("(e) run 2's final look (60 m plane, black top) is flagged as empty space", lambda: "empty space" in (empty("lit_ground_run2_final.png", -10) or ""))
check("(e) the calibration's 60 m plane (black strip under the sky) is flagged", lambda: "black strip" in (empty("calib_60m_plane_black_band.png", -6) or ""))
check("(e) the 2 km plane at sunset is not flagged", lambda: empty("calib_2km_plane_sunset.png", -6) is None)
check("(e) the 2 km plane by day is not flagged", lambda: empty("calib_2km_plane_day.png", -45) is None)
check("(e) a dark sky at night is not flagged", lambda: empty("lit_ground_run2_final.png", 10) is None)
check("(e) look runs the empty-space check (through the gated registry)",
      lambda: "lap_checks.pixel_findings(" in panel_src and "empty_space_warning(band_stats" in inspect.getsource(checks_mod.pixel_findings))

def washed(name):
    from PIL import Image
    im = Image.open(os.path.join(FRAMES, name)).convert("RGB")
    return checks_mod.washed_out_warning(list(im.getdata())[::61])


check("(f) run 3's one-colour final look is flagged as washed out", lambda: "washed out" in (washed("washed_out_run3_final.png") or ""))
check("(f) the 2 km sunset calibration frame is not flagged", lambda: washed("calib_2km_plane_sunset.png") is None)
check("(f) the grey day frame and run 2's lit frame are not flagged",
      lambda: washed("calib_2km_plane_day.png") is None and washed("lit_ground_run2_final.png") is None)
RUN3_WATER = ("Water", (0, 0, 0), (2000, 2000, 1))   # run 3: cube scale (40, 40, 0.02) at the origin
check("(g) run 3's camera (past the 40 m water's edge, horizon in frame) gets the ground-edge warning",
      lambda: "beyond the edge of Water" in (checks_mod.ground_edge_warning((4033, 2824, 1073), -7, -145, RUN3_WATER) or ""))
check("(g) the 2 km calibration sea is not flagged",
      lambda: checks_mod.ground_edge_warning((-2600, -2100, 900), -7, 39, ("Sea", (0, 0, 0), (100000, 100000, 1))) is None)
check("(g) a high view with the horizon out of frame is left to the empty-space check",
      lambda: checks_mod.ground_edge_warning((-3462, -2770, 2795), -29, 39, RUN3_WATER) is None)
check("(g) the ground is found: the largest flat box",
      lambda: checks_mod.ground_box([("Tower", (0, 0, 400), (160, 160, 250)), RUN3_WATER])[0] == "Water")
check("(f/g) look runs both checks", lambda: "washed_out_warning(" in inspect.getsource(checks_mod.pixel_findings)
      and "ground_edge_warning(" in panel_src)

SEA_SCENE = [("Sea", (0, 0, 0), (100000, 100000, 0)), ("Sand", (0, 0, 50), (450, 450, 50)), ("Tower", (0, 0, 420), (125, 125, 300))]
check("(h) a 2 km flat sea is left out of the framing (fog sweep framed it and stood 2 km away)",
      lambda: "Sea" in [b[0] for b in checks_mod.framing_boxes(SEA_SCENE)[1]])
check("(h) ... so the low-sun camera stands within 50 m of the island",
      lambda: sum(c * c for c in checks_mod.low_sun_pose(checks_mod.framing_boxes(SEA_SCENE)[0], 200.0)[0][:2]) ** 0.5 < 5000)
check("(h) ... and over the sea, so no ground-edge warning",
      lambda: checks_mod.ground_edge_warning(checks_mod.low_sun_pose(checks_mod.framing_boxes(SEA_SCENE)[0], 200.0)[0], -7, 65,
                                             checks_mod.ground_box(SEA_SCENE)) is None)

RUN4_SEA = ("Water", (0, 0, -20), (250000, 250000, 0))   # run 4: basic plane scale 5000 at z -20
RUN4_CAM, RUN4_ROT = (-1937, 906, 750), (-7, -25)
check("(i) run 4's dark sea frame does show a 'black strip' by pixels alone (why the geometry gate is needed)",
      lambda: empty("dark_sea_run4_final.png", -6) is not None)
check("(i) ... but the geometry says its ground reaches the horizon, so look skips that warning",
      lambda: checks_mod.ground_reaches_horizon(RUN4_CAM, RUN4_ROT[0], RUN4_ROT[1], RUN4_SEA))
check("(i) the 60 m calibration plane (camera past its edge) still gets it",
      lambda: not checks_mod.ground_reaches_horizon((-2600, -2100, 900), -7, 39, ("W", (0, 0, 20), (3000, 3000, 0))))
check("(i) look gates the strip check on the geometry", lambda: "ground_reaches_horizon(" in panel_src)

def tall_fit():
    import math
    boxes = [("Sand", (0, 0, 50), (450, 450, 50)), ("Tower", (0, 0, 900), (150, 150, 800))]   # 17 m lighthouse
    cam, target = checks_mod.low_sun_pose(boxes, 200.0)
    d = math.dist(cam[:2], target[:2])
    return math.degrees(math.atan2(800 + 400, d))   # angle from the centre to the roof, as seen from the camera


check("(j) the low-sun framing fits a tall tower in the ~39-degree vertical view (run 5 cut off its roof)", lambda: tall_fit() < 19.6)

def run5_box(name):
    import json, re
    run = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19_run5.json"), encoding="utf-8"))
    for line in run["final_actors"].splitlines():
        m = re.match(r"- (\S+) \[StaticMeshActor\] loc=\(([^)]*)\).*scale=\(([^)]*)\)", line)
        if m and m.group(1) == name:
            c = [float(v) for v in m.group(2).split(",")]
            return (name, c, [50 * float(v) for v in m.group(3).split(",")])


check("(k) run 5's stacked lighthouse parts count as touching, so neither is reported 'behind' the other",
      lambda: checks_mod.touching(run5_box("LighthouseMid1"), run5_box("LighthouseBase"))
      and checks_mod.touching(run5_box("LighthouseTop"), run5_box("LighthouseMid2")))
check("(k) the dock does not touch the island top, so a real occlusion would still be reported",
      lambda: not checks_mod.touching(run5_box("BoatBow"), run5_box("GrassTop")))

# ---- (l) the warning gate: every pixel check stays quiet on lit, finished looks from runs 3-5 ----------------------
# A new look warning reaches the model only through lap_checks.pixel_findings, and this replay runs every check in it on
# the gate frames each time. Runs 3-5: each newest warning derailed the model (shared LESSONS.md: every warning is a task).
GATE = os.path.join(FRAMES, "gate")


def gate_findings(name, ground_ok=False):
    from PIL import Image
    im = Image.open(os.path.join(GATE, name)).convert("RGB")
    return checks_mod.pixel_findings(list(im.getdata()), im.width, im.height, -8.0, ground_ok)


for _g in sorted(f for f in os.listdir(GATE) if f.endswith(".png")) if os.path.isdir(GATE) else []:
    _ok = _g == "run4_final_dark_sea.png"   # its geometry says the 5 km sea reaches the horizon
    check("(l) gate: no pixel warning on %s" % _g, lambda g=_g, ok=_ok: gate_findings(g, ok) == [])
check("(l) gate is not empty-handed: run 3's washed-out final still warns", lambda: bool(checks_mod.pixel_findings(
      *(lambda im: (list(im.getdata()), im.width, im.height))(__import__("PIL.Image", fromlist=["Image"]).open(
          os.path.join(FRAMES, "washed_out_run3_final.png")).convert("RGB")), -10.0, False)))
check("(l) look runs its pixel checks only through the gated registry",
      lambda: "lap_checks.pixel_findings(" in panel_src and "lap_checks.washed_out_warning(" not in panel_src
      and "lap_checks.empty_space_warning(" not in panel_src and "lap_checks.ground_warning(" not in panel_src)

# ---- (m) one warning per look, by priority ----------------------------------------------------------------------
try:
    _main, _minor = checks_mod.compose_warnings([("props", "not in view: Dock (outside the frame)."),
                                                 ("composition", "WARNING: the far edge of Water is in view. Scale it."),
                                                 ("frame", "WARNING: the frame is washed out: one colour everywhere. Halve the fog.")])
except AttributeError:
    _main, _minor = "", ""
check("(m) the broken-frame warning wins over composition and props", lambda: _main.startswith("WARNING: the frame is washed out"))
check("(m) the rest go on one minor line the model may ignore",
      lambda: "you may ignore" in _minor and "far edge of Water is in view" in _minor and "Dock" in _minor and "Scale it" not in _minor)
check("(m) exactly one WARNING per look", lambda: (_main + _minor).count("WARNING") == 1)
check("(m) no findings: no warning", lambda: checks_mod.compose_warnings([]) == ("", ""))
check("(m) look composes its findings", lambda: "lap_checks.compose_warnings(" in panel_src)

def noise(tag):
    run = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19_%s.json" % tag), encoding="utf-8"))
    return checks_mod.warning_noise(run["run"]["rounds"])


check("(n) warning noise: run 4 had 14 of 24 looks warned, 40 rounds after a warning",
      lambda: (noise("run4")["looks_with_warning"], noise("run4")["looks"], noise("run4")["rounds_after_warning"]) == (14, 24, 40))
check("(n) warning noise: run 5's props note counts (22 of 22 looks)", lambda: noise("run5")["looks_with_warning"] == 22)

def run6_frame():
    import math
    run = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19_run6.json"), encoding="utf-8"))
    half = {"Cube": (50, 50, 50), "Cylinder": (50, 50, 50), "Sphere": (50, 50, 50), "Cone": (50, 50, 50), "Plane": (50, 50, 0)}
    boxes = []
    for line in run["final_actors"].splitlines():
        m = re.match(r"- (\S+) \[StaticMeshActor\] loc=\(([^)]*)\) rot\(p,y,r\)=\(([^)]*)\) scale=\(([^)]*)\) mesh=/Engine/BasicShapes/(\w+)", line)
        if m:
            c = [float(v) for v in m.group(2).split(",")]
            s = [float(v) for v in m.group(4).split(",")]
            boxes.append((m.group(1), c, [h * k for h, k in zip(half[m.group(5)], s)]))
    kept, _ = checks_mod.framing_boxes(boxes)
    cam, target = checks_mod.framed_pose(kept)
    dx, dy, dz = (t - c for t, c in zip(target, cam))
    yaw, pitch = math.degrees(math.atan2(dy, dx)), math.degrees(math.atan2(dz, math.hypot(dx, dy)))
    pts = [(b[1][0], b[1][1], b[1][2] + sz * b[2][2]) for b in kept for sz in (-1, 1)]
    return sum(1 for p in pts if not checks_mod.in_frame(cam, pitch, yaw, p)), len(pts)


check("(o) run 6's whole scene (a 28 m lighthouse, dock, boat) fits the default framing: every top and bottom in frame",
      lambda: run6_frame()[0] == 0)

def nudge_for(tag):
    run = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19_%s.json" % tag), encoding="utf-8"))
    try:
        return checks_mod.unfinished_nudge(run["run"]["progress"], run["run"]["request"])
    except TypeError:
        return checks_mod.unfinished_nudge(run["run"]["progress"])


check("(p) the end reminder still fires for a stage the user asked for (run 6: Sunset lighting)",
      lambda: nudge_for("run6").startswith("Stage 4 (Sunset lighting)"))
def run8_at_152():
    run = json.load(open(os.path.join(HERE, "results", "lighthouse_2026-12-19_run8.json"), encoding="utf-8"))
    note = "\n".join("[x] %d) stage" % i for i in range(8)) + "\n[ ] 8) Final polish: check everything, fix what looks off"
    assert run["run"]["end_nudge"]["text"].startswith("Stage 8 (Final polish)")   # what the panel said at round 152
    try:
        return checks_mod.unfinished_nudge(note, run["run"]["request"])
    except TypeError:
        return checks_mod.unfinished_nudge(note)


check("(p) the end reminder does not push a stage the model invented (run 8 at round 152: Final polish)",
      lambda: run8_at_152() == "")

passed = sum(1 for k, v in checks.items() if v is True)
total = sum(1 for k in checks if not k.endswith("(error)"))
for k, v in checks.items():
    print(("PASS " if v is True else "FAIL " if v is False else "     ") + k + ("" if isinstance(v, bool) else ": " + str(v)))
print("%s: %d of %d" % ("BEFORE" if SRC else "AFTER", passed, total))
if not SRC:
    print("guard verdicts:", {i: v for i, v in enumerate(replay_guard()) if v != "ok"})
sys.exit(0 if passed == total else 1)
