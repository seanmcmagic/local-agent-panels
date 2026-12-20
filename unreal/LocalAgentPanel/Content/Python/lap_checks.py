"""Pure checks behind the look tool (no unreal import, so tests can replay saved runs outside the editor).

Found in the 2026-12-19 lighthouse run (unreal/README.md): the model laid the sun flat, so ~120 rounds of looks were black,
then wrapped the scene in a sky sphere at scale 500. The framing camera framed that sphere too, stood far outside it, and
every look was one flat blue. The model never knew where the look camera was.
"""
import math
import re
import statistics

FLAT_LUM_SD = 9.0      # brightness spread below this = one flat colour (MEASURED: flat-blue looks 6.7-7.3, island 20.3)
DARK_LUM_MEAN = 6.0    # average brightness below this = almost black (MEASURED: black looks 1.4-3.0, island 9.9)
BACKDROP_RATIO = 8.0   # a box this many times larger than everything else, around it, is a backdrop (sky sphere, dome)


def frame_warning(samples):
    """samples: (r, g, b) 0-255 picked across the frame. Returns a warning sentence or None."""
    px = [tuple(p[:3]) for p in samples]
    if len(px) < 16:
        return None
    lum = [0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in px]
    mean, sd = statistics.fmean(lum), statistics.pstdev(lum)
    if mean < DARK_LUM_MEAN:
        return ("WARNING: the frame is almost black (average brightness %.1f of 255). The sun may be below the horizon, "
                "pointing up, or too weak, or something is blocking the camera." % mean)
    if sd < FLAT_LUM_SD:
        med = [round(statistics.median(c)) for c in zip(*px)]
        return ("WARNING: the frame is one flat colour (RGB %d,%d,%d). Something fills the whole view, e.g. a big mesh in front "
                "of the camera or around the scene; the scene itself is not visible." % tuple(med))
    return None


def _radius(ext):
    return math.sqrt(sum(e * e for e in ext))


def _contains(center, ext, p, pad=0.0):
    return all(abs(p[i] - center[i]) <= ext[i] + pad for i in range(3))


def framing_boxes(boxes):
    """boxes: [(name, center xyz, half-extent xyz)]. Returns (kept, backdrops): a box much bigger than all the others
    that also contains their middle is a backdrop, left out of the framing (the old framing put the camera outside it)."""
    boxes = list(boxes)
    if len(boxes) < 2:
        return boxes, []
    kept, backdrops = [], []
    for b in boxes:
        others = [o for o in boxes if o is not b]
        biggest_other = max(_radius(o[2]) for o in others)
        lo = [min(o[1][i] - o[2][i] for o in others) for i in range(3)]
        hi = [max(o[1][i] + o[2][i] for o in others) for i in range(3)]
        mid = [(a + c) / 2 for a, c in zip(lo, hi)]
        # A huge flat ground or sea (the guides ask for a 2 km plane) only has to cover the middle in X and Y.
        # MEASURED 12-19 fog sweep: without this the framing camera fitted the whole 2 km sea and stood 2 km away.
        flat = b[2][2] < 0.05 * min(b[2][0], b[2][1])
        covers = _contains(b[1], b[2], mid) or (flat and all(abs(mid[i] - b[1][i]) <= b[2][i] for i in (0, 1)))
        if _radius(b[2]) > BACKDROP_RATIO * max(biggest_other, 1.0) and covers:
            backdrops.append(b)
        else:
            kept.append(b)
    # The ground or sea is the setting, not the subject: leave the largest flat box out when it is much bigger than the
    # rest (run 1's 60 m water made the framing fit the whole plane once the distance fitted height too).
    g = ground_box(kept) if len(kept) > 1 else None
    if g is not None:
        others = [b for b in kept if b is not g]
        if g[2][0] * g[2][1] > 4 * max(b[2][0] * b[2][1] for b in others):
            kept, backdrops = others, backdrops + [g]
    return (kept or boxes), backdrops


def framed_pose(boxes):
    """The 3/4 framing camera of local_agent_panel._camera_pose, as plain numbers: (camera xyz, target xyz)."""
    if boxes:
        lo = [min(b[1][i] - b[2][i] for b in boxes) for i in range(3)]
        hi = [max(b[1][i] + b[2][i] for b in boxes) for i in range(3)]
    else:
        lo, hi = [-300, -300, 0], [300, 300, 200]
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    rh = max(100.0, math.hypot((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2))
    rv = max(50.0, (hi[2] - lo[2]) / 2)
    # Fit width in the 70-degree horizontal view and height in the ~39-degree vertical one, seen from 30 degrees up.
    # Run 6 (12-19): the old radius * 1.15 + 150 put a 28 m lighthouse's whole scene outside the frame.
    d = 1.15 * max(rh / math.tan(math.radians(35)), (rv * math.cos(math.radians(30)) + rh * math.sin(math.radians(30)))
                   / math.tan(math.radians(19.6))) + rh
    n = math.sqrt(1 + 0.64 + 0.5)
    return [c[0] - d / n, c[1] - 0.8 * d / n, c[2] + 0.707 * d / n], c


SIDE_LIGHT_DEG = 120.0  # turn from 'into the sun'. MEASURED 12-19 (tower brightness at frame centre, sun pitch -8): 45 deg 12,
# 70 deg 19, 90 deg 31, 120 deg 57 of 255; the warm sky stays in frame at 120. Run 3 (0 deg) was a black silhouette.
LOW_SUN_PITCH = -20.0   # sun pitch above this (and below 0) = a low sun: frame toward it, nearly level


def low_sun_pose(boxes, sun_yaw):
    """Framing camera for a low sun: nearly level, with the sun to one side and a little behind (120 degrees from looking
    straight into it), so the warm sky stays in frame and the subject is lit from the side.
    MEASURED 2026-12-19 (sunset calibration, scene capture): the 3/4 view from above gave land 0.4 / sky 0.4 of 255 at
    sun pitch -6; this pose gave land 62 / sky 185 with ground reaching the horizon."""
    if boxes:
        lo = [min(b[1][i] - b[2][i] for b in boxes) for i in range(3)]
        hi = [max(b[1][i] + b[2][i] for b in boxes) for i in range(3)]
    else:
        lo, hi = [-300, -300, 0], [300, 300, 200]
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    rh = max(100.0, math.hypot((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2))
    rv = max(100.0, (hi[2] - lo[2]) / 2)
    # fit width in the 70-degree horizontal view and height in the ~39-degree vertical one (run 5 cut off the roof)
    d = 1.15 * max(rh / math.tan(math.radians(35)), rv / math.tan(math.radians(19.6))) + rh
    yaw = math.radians(sun_yaw + 180.0 + SIDE_LIGHT_DEG)   # toward the light, turned aside so the subject is side-lit
    return [c[0] - d * math.cos(yaw), c[1] - d * math.sin(yaw), c[2] + 0.12 * d], c


def inside(camera, boxes):
    """Names of the boxes the camera stands inside."""
    return [b[0] for b in boxes if _contains(b[1], b[2], camera)]


GROUND_DARK = 4.0      # lower-centre brightness below this under a lit sky = unlit ground (MEASURED run 2: 0.0 in looks 13-16)
SKY_LIT = 40.0         # top-third brightness above this = the sky is lit (run 2 looks 13-16: 110-139)


def region_means(pixels, width, height):
    """pixels: row-major (r, g, b) list of the whole frame. Returns (top-third mean, lower-centre mean) brightness."""
    def lum(p):
        return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
    top, low = [], []
    for y in range(0, height, 4):
        row = y * width
        for x in range(0, width, 4):
            if y < height // 3:
                top.append(lum(pixels[row + x]))
            elif y >= height // 2 and width // 4 <= x < 3 * width // 4:
                low.append(lum(pixels[row + x]))
    mean = lambda v: statistics.fmean(v) if v else 0.0
    return mean(top), mean(low)


def ground_warning(top, low):
    """The lighthouse run 2 failure: an orange sky over solid black ground for 4 looks, then the model raised every
    intensity to 50-200 and zeroed the atmosphere instead of fixing the sun."""
    if top > SKY_LIT and low < GROUND_DARK:
        return ("WARNING: the sky is lit but the ground and objects are black (sky brightness %.0f, ground %.0f of 255). "
                "Check the sun's pitch is negative (above the horizon) and that no huge mesh shadows everything; for a low sun, "
                "look from a low camera facing the sun (read the sky-and-sunset guide). Do not raise intensities, add "
                "exposure settings or change the atmosphere's scattering." % (top, low))
    return None


def sun_note(pitch, yaw, camera_yaw):
    """One line on the sun for the look note: height in words and where it is relative to the camera."""
    if pitch >= 0:
        height = "below the horizon (night: the sun lights nothing)"
    elif pitch >= -10:
        height = "low (sunset / sunrise)"
    elif pitch > -25:
        height = "golden hour"
    else:
        height = "high (daytime)"
    rel = (yaw - camera_yaw + 540.0) % 360.0 - 180.0   # 0 = light travels the way the camera looks (sun behind camera)
    side = "behind the camera" if abs(rel) < 60 else ("in front of the camera" if abs(rel) > 120 else "to the side")
    return "sun: pitch %.0f yaw %.0f, %s, %s" % (pitch, yaw, height, side)


EMPTY_DARK = 4.0       # pixel brightness below this counts as black
EMPTY_FRAC = 0.4       # this share of black pixels in a strip just under a lit sky = empty space past the ground's edge
# MEASURED 2026-12-19 (24 strips): under the sky, a 60 m plane gave 0.45-0.54 black; a 2 km plane 0.00-0.05, day 0.00-0.07.


def band_stats(pixels, width, height, bands=24):
    """(mean brightness, share of black pixels) of `bands` horizontal strips, top to bottom."""
    out = []
    for k in range(bands):
        vals = []
        for y in range(k * height // bands, (k + 1) * height // bands, 3):
            row = y * width
            for x in range(0, width, 5):
                p = pixels[row + x]
                vals.append(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2])
        out.append((statistics.fmean(vals), sum(1 for v in vals if v < EMPTY_DARK) / len(vals)) if vals else (0.0, 1.0))
    return out


def ground_reaches_horizon(camera, pitch, yaw, ground):
    """Geometry says there is no empty space to see: the camera stands over the ground and its edge is out of view.
    Run 4 (12-19): a 5 km sea, dark under a low sun, read as a 'black strip' 8 times and the model chased it for 25
    rounds until the stall guard stopped it. Pixels cannot tell dark water from empty space; the geometry can."""
    if ground is None:
        return False
    (cx, cy, _), (ex, ey, _) = ground[1], ground[2]
    over = abs(camera[0] - cx) <= ex and abs(camera[1] - cy) <= ey
    return over and ground_edge_warning(camera, pitch, yaw, ground) is None


def empty_space_warning(bands, sun_pitch):
    """Empty world past the edge of the ground: black just under a lit sky, or a black top over lit ground in a high
    view. MEASURED 2026-12-19: run 2's final look (60 m plane, high camera) had a black top quarter over lit ground; the
    calibration's 60 m plane gave a black strip under a lit sky. A 2 km plane removed both."""
    if sun_pitch is None or sun_pitch >= 0 or len(bands) < 8:
        return None   # night: a dark sky is right
    sky = 0
    while sky < len(bands) and bands[sky][0] > 40 and bands[sky][1] < 0.02:
        sky += 1
    if sky >= 2 and sky < len(bands) - 2 and max(f for _, f in bands[sky:sky + 4]) > EMPTY_FRAC:
        return ("WARNING: a black strip lies under the horizon: empty space past the edge of the ground or water. "
                "Scale the ground or water plane to 1000-2000 (1-2 km) so it reaches the horizon.")
    top = bands[:len(bands) // 4]
    if all(f > 0.9 for _, f in top) and statistics.fmean(m for m, _ in bands[len(bands) // 2:]) > 20:
        return ("WARNING: the top of the frame is black although the sun is up: the camera sees empty space past the edge "
                "of the ground. Scale the ground or water plane to 1000-2000 (1-2 km), or use a lower camera.")
    return None


def washed_out_warning(samples):
    """One hue over the whole frame, mostly bright, nothing dark: haze or coloured fog drowning the materials.
    MEASURED 2026-12-19 (160x90 thumbnails): run 3's final look = 98% coloured, 100% in one 90-degree hue range, 93% bright,
    2% dark. A good 2 km sunset is also one hue (100%) but has 21% dark and 53% bright; the grey day test scene has 67% in one
    hue. So: one hue >= 90%, bright >= 80%, dark < 5%."""
    import colorsys
    px = [tuple(p[:3]) for p in samples]
    if len(px) < 50:
        return None
    hsv = [colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0) for r, g, b in px]
    col = [h for h, s, v in hsv if s > 0.2 and v > 0.15]
    if len(col) < 0.5 * len(hsv):
        return None
    bins = [0] * 12
    for h in col:
        bins[int(h * 12) % 12] += 1
    i = bins.index(max(bins))
    one_hue = (bins[i] + bins[(i - 1) % 12] + bins[(i + 1) % 12]) / len(col)
    bright = sum(1 for _, _, v in hsv if v > 0.5) / len(hsv)
    dark = sum(1 for _, _, v in hsv if v < 0.08) / len(hsv)
    if one_hue >= 0.9 and bright >= 0.8 and dark < 0.05:
        return ("WARNING: the frame is washed out: one colour everywhere, bright, nothing dark, so material colours are lost. "
                "Usually fog or haze is too thick or tinted: halve the fog density (or delete the fog), use a dim inscattering "
                "colour, and keep the sky light at 1-2. Check that objects still show their own colours.")
    return None


def ground_box(boxes):
    """The ground or water: the box with the largest footprint that is flat (height under a tenth of its width)."""
    flat = [b for b in boxes if b[2][2] * 2 < 0.1 * min(b[2][0], b[2][1]) * 2]
    return max(flat, key=lambda b: b[2][0] * b[2][1]) if flat else None


EDGE_DEG = 1.0   # the ground's far edge this far (degrees) under the horizon shows as a line. MEASURED 12-19: a 2 km plane's
# edge at 0.5 degrees (camera 9 m up, edge 1 km away) did not show in the calibration sunset; a camera past a 60 m plane's edge
# showed a black strip. 1.0 is between the two (INFERRED).


def ground_edge_warning(camera, pitch, yaw, ground, fov=70.0, aspect=16 / 9):
    """Is the edge of the ground/water visible under the horizon? Pure geometry: the edge at distance d looks
    atan(height / d) below the horizon. A sea or open land must reach about 60 x the camera height to hide it."""
    if ground is None:
        return None
    vhalf = math.degrees(math.atan(math.tan(math.radians(fov / 2)) / aspect))
    if pitch + vhalf <= 0:
        return None   # the horizon is above the frame: looking down, the edge test is the empty-space check's job
    (cx, cy, cz), (ex, ey, ez) = ground[1], ground[2]
    h = camera[2] - (cz + ez)
    if h <= 0:
        return None
    nearest = None
    for k in range(-7, 8):   # rays across the horizontal field of view
        a = math.radians(yaw + k * fov / 14)
        dx, dy = math.cos(a), math.sin(a)
        px, py = camera[0] - cx, camera[1] - cy
        if abs(px) > ex or abs(py) > ey:
            nearest = 0.0
            break
        ts = [((ex if dx > 0 else -ex) - px) / dx if abs(dx) > 1e-9 else float("inf"),
              ((ey if dy > 0 else -ey) - py) / dy if abs(dy) > 1e-9 else float("inf")]
        d = min(ts)
        nearest = d if nearest is None else min(nearest, d)
    if nearest == 0.0:
        return ("WARNING: the camera stands beyond the edge of %s, so empty space or haze shows under the horizon. Scale %s "
                "so it reaches past the camera, about %.0f m from it in every direction (a scale of %d or more on a basic "
                "plane)." % (ground[0], ground[0], h * 60 / 100, int(h * 60 * 2 / 100) + 1))
    if nearest is not None and math.degrees(math.atan2(h, max(nearest, 1e-6))) > EDGE_DEG:
        return ("WARNING: the far edge of %s is in view under the horizon (the camera is %.0f m up, the edge %.0f m away), so "
                "empty space or haze shows past it. Scale %s so it reaches about %.0f m from the camera in every direction "
                "(a scale of %d or more on a basic plane), or lower the camera." % (ground[0], h / 100, nearest / 100, ground[0],
                                                                                    h * 60 / 100, int(h * 60 * 2 / 100) + 1))
    return None


def in_frame(camera, pitch, yaw, point, fov=70.0, aspect=16 / 9):
    """Is the point inside the look camera's view (in front, within the horizontal and vertical field of view)?
    Unreal axes: yaw 0 looks along +X, right is +Y, pitch up is positive."""
    p, y = math.radians(pitch), math.radians(yaw)
    f = (math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), math.sin(p))
    r = (-math.sin(y), math.cos(y), 0.0)
    u = (-math.sin(p) * math.cos(y), -math.sin(p) * math.sin(y), math.cos(p))
    v = [point[i] - camera[i] for i in range(3)]
    dot = lambda a, b: sum(a[i] * b[i] for i in range(3))
    x = dot(v, f)
    if x <= 0:
        return False
    hhalf = math.radians(fov / 2)
    vhalf = math.atan(math.tan(hhalf) / aspect)
    return abs(math.atan2(dot(v, r), x)) <= hhalf and abs(math.atan2(dot(v, u), x)) <= vhalf


def touching(a, b, pad=5.0):
    """Do two (name, center, half-extent) boxes touch or overlap? Parts of one assembly (stacked tower segments) do."""
    return all(abs(a[1][i] - b[1][i]) <= a[2][i] + b[2][i] + pad for i in range(3))


def props_note(outside, hidden, limit=5):
    """'not in view: A, B (outside the frame); C (behind D)' or '' when every named prop is visible."""
    parts = []
    if outside:
        parts.append(", ".join(outside[:limit]) + (" and %d more" % (len(outside) - limit) if len(outside) > limit else "")
                     + " (outside the frame)")
    for name, by in hidden[:limit]:
        parts.append("%s (behind %s)" % (name, by))
    return ("not in view: " + "; ".join(parts) + ". Move the camera if they matter.") if parts else ""


# ---- one warning per look ---------------------------------------------------------------------------------------
# Lighthouse runs 3-5 (12-19): each run, the newest look warning became the model's task and derailed it (run 4: a false
# black strip, 25 rounds rescaling the sea; run 5: a props note on all 22 looks, 25+ rounds moving the camera). So look
# shows ONE warning, the most important, and lists the rest as minor. Shared rule: shared/agent-core/LESSONS.md.
PRIORITY = {"frame": 1, "composition": 2, "props": 3}   # broken frame > composition > props or notes


def _first_sentence(text, n=110):
    t = text.replace("WARNING: ", "").split(". ")[0].strip().rstrip(".")
    return t if len(t) <= n else t[:n - 1] + "…"


def compose_warnings(findings):
    """findings: [(kind, text)] with kind in PRIORITY. Returns (main warning or '', minor line or '').
    Ties keep the order the checks ran in."""
    ranked = sorted([(PRIORITY.get(k, 9), i, k, t) for i, (k, t) in enumerate(findings) if t], key=lambda x: (x[0], x[1]))
    if not ranked:
        return "", ""
    main = ranked[0][3]
    main = main if main.startswith("WARNING:") else "WARNING: " + main
    minor = ["%s" % _first_sentence(t) for _, _, _, t in ranked[1:]]
    return main, ("minor, fix only after the warning (you may ignore these): " + "; ".join(minor)) if minor else ""


def pixel_findings(px, width, height, sun_pitch=None, ground_ok=False):
    """Every pixel-based look check, in one registry, so the replay gate (tests/replay_lighthouse_test.py) runs each new
    check on the saved lit, finished frames of runs 3-5 before it can reach the model. px: row-major (r, g, b)."""
    out = [("frame", frame_warning(px[::97])), ("frame", washed_out_warning(px[::61]))]
    top, low = region_means(px, width, height)
    out.append(("frame", ground_warning(top, low)))
    if not ground_ok:   # geometry says the ground reaches the horizon: a dark strip is dark water, not empty space
        out.append(("composition", empty_space_warning(band_stats(px, width, height), sun_pitch)))
    return [(k, t) for k, t in out if t]


def warning_noise(rounds):
    """Run metric from a run's rounds ([{'tools': [{'name', 'result'}]}]): looks, looks with a warning, warnings per look
    (main + minor), and rounds spent after a warning (from that look until a look without the same warning, or the end)."""
    looks = []
    for i, r in enumerate(rounds):
        for t in r.get("tools", []):
            if t.get("name") == "look":
                res = t.get("result", "")
                warns = [w.strip()[:40] for w in res.split("WARNING:")[1:]]
                if not warns and "not in view:" in res:   # run 5's props note came without the word WARNING
                    warns = ["not in view"]
                minor = res.split("you may ignore these):", 1)[1].count(";") + 1 if "you may ignore these):" in res else 0
                looks.append((i, warns, minor))
    spent = set()   # each round counted once, however many warned looks it follows
    for k, (i, warns, _) in enumerate(looks):
        if not warns:
            continue
        nxt = next((j for j, w, _ in looks[k + 1:] if warns[0] not in w), len(rounds))
        spent.update(range(i + 1, nxt))
    n = len(looks)
    return {"looks": n, "looks_with_warning": sum(1 for _, w, _ in looks if w),
            "warnings_per_look": round(sum(len(w) + m for _, w, m in looks) / n, 2) if n else 0.0,
            "rounds_after_warning": len(spent)}


# ---- ending with stages unticked --------------------------------------------------------------------------------
# Run 6 (12-19): the model ended its turn at round 99 with stage 4 (sunset lighting) still [ ]. The panel now answers
# such an end once; a second end is final.
_OPEN_RX = re.compile(r"^\s*[-*]?\s*\[ \]\s*(?:(\d+)[.)]\s*)?(.*)$", re.M)


def first_open_stage(progress):
    """(number, name) of the first unticked stage in a progress note, or None. The name stops at ':' or a dash."""
    for i, m in enumerate(_OPEN_RX.finditer(progress or "")):
        name = re.split(r"\s*[:—–]\s*|\s+-\s+", m.group(2).strip(), maxsplit=1)[0].strip(" *.") or "next stage"
        if m.group(1):
            return int(m.group(1)), name
        done = len(re.findall(r"^\s*[-*]?\s*\[[xX]\]", progress, re.M))
        return done + 1 + i, name
    return None


def unfinished_nudge(progress, request=""):
    """The one reply to an early end. With a request, only for a stage the user asked for: one whose name shares a
    word of 4+ letters with the request (run 8: the reminder pushed a stage the model invented, 'Final polish', and
    the model spent its last 48 rounds on it)."""
    s = first_open_stage(progress)
    if not s:
        return ""
    if request:
        words = lambda t: {w for w in re.findall(r"[a-z]{4,}", t.lower())}
        if not words(s[1]) & words(request):
            return ""
    return "Stage %d (%s) isn't done: finish it or say why you can't." % s


# ---- look check: the model judges its own final picture (from the Blender panel's look check, 12-20) ------------
SCENE_LOOK_PROMPT = (
    "The user asked for: \"{req}\". The image is the finished scene in Unreal Engine, rendered from a camera. "
    "Judge it against the request: are the things that were asked for there and visible, do they sit on the ground "
    "or the water (not floating or sunk), is the lighting what was asked (time of day, mood), and does the scene "
    "read clearly (subject large enough, not cut off, not black or washed out)? Small style differences are fine; "
    "name only problems a viewer would notice, at most 3, each short and specific. Reply with only JSON: "
    "{{\"looks_like\": true or false, \"wrong\": [\"short, specific problem\", ...]}}")


def parse_look(text, limit=3):
    """(looks_like or None, [problems]) from the model's reply; tolerant of thinking text and code fences."""
    import json as _json
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
    for m in reversed(list(re.finditer(r"\{[^{}]*\"looks_like\"[^{}]*\}", text, re.S))):
        try:
            d = _json.loads(m.group(0))
        except Exception:
            continue
        wrong = [str(w)[:160] for w in (d.get("wrong") or []) if str(w).strip()]
        return bool(d.get("looks_like")), wrong[:limit]
    low = text.lower()
    if '"looks_like": false' in low or "looks_like: false" in low:
        return False, []
    return None, []


def look_check_message(wrong):
    items = "\n".join("- " + w for w in wrong) or "- it does not look like what was asked yet"
    return ("Look check before you finish (one time): your final picture does not match the request yet:\n" + items +
            "\nFix these, look once more, then finish. If one cannot be fixed, say why.")


def orbit(cam, target, deg):
    """The camera position turned `deg` degrees around the target's vertical axis (a second angle)."""
    a = math.radians(deg)
    dx, dy = cam[0] - target[0], cam[1] - target[1]
    return [target[0] + dx * math.cos(a) - dy * math.sin(a), target[1] + dx * math.sin(a) + dy * math.cos(a), cam[2]]
