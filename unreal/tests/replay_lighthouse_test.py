"""Replay the saved 2026-12-19 lighthouse run (tests/results/) against the three fixes. No editor, no model, no GPU.

  python replay_lighthouse_test.py                  # the current plugin code: every check should pass
  python replay_lighthouse_test.py --before <dir>   # a folder holding the old compact.py / local_agent_panel.py (git show
                                                    # HEAD~ versions) and no lap_checks.py: every check should fail
Needs Pillow for the frame check (system Python has it; the editor's Python is not used here).
"""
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


check("(b) the sky sphere is recognised as a backdrop and left out of the framing",
      lambda: [b[0] for b in framing()[1]] == ["SunsetSkySphere"])
check("(b) the framing camera now frames the island (within 5,000 cm of it)",
      lambda: sum(c * c for c in framing()[2]) ** 0.5 < 5000)
check("(b) the island's own meshes are not backdrops", lambda: {"Water", "SandBase", "Lighthouse_Base"} <= {b[0] for b in framing()[0]})
check("(b) look's note says where the camera is", lambda: "camera: {src} at (" in panel_src)

# ---- (c) the sky / sunset hint ----------------------------------------------------------------------------------
check("(c) the prompt says: leave SkyAtmosphere scattering alone", lambda: re.search(r"rayleigh and mie scattering at their defaults", panel_src))
check("(c) the prompt says: never a sky sphere around the scene", lambda: "Never build a sky out of a sphere" in panel_src)
check("(c) the hint is part of SYSTEM", lambda: "SKY_HINT +" in panel_src)

passed = sum(1 for k, v in checks.items() if v is True)
total = sum(1 for k in checks if not k.endswith("(error)"))
for k, v in checks.items():
    print(("PASS " if v is True else "FAIL " if v is False else "     ") + k + ("" if isinstance(v, bool) else ": " + str(v)))
print("%s: %d of %d" % ("BEFORE" if SRC else "AFTER", passed, total))
if not SRC:
    print("guard verdicts:", {i: v for i, v in enumerate(replay_guard()) if v != "ok"})
sys.exit(0 if passed == total else 1)
