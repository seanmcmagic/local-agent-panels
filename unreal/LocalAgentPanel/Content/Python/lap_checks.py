"""Pure checks behind the look tool (no unreal import, so tests can replay saved runs outside the editor).

Found in the 2026-12-19 lighthouse run (unreal/README.md): the model laid the sun flat, so ~120 rounds of looks were black,
then wrapped the scene in a sky sphere at scale 500. The framing camera framed that sphere too, stood far outside it, and
every look was one flat blue. The model never knew where the look camera was.
"""
import math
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
        if _radius(b[2]) > BACKDROP_RATIO * max(biggest_other, 1.0) and _contains(b[1], b[2], mid):
            backdrops.append(b)
        else:
            kept.append(b)
    return (kept or boxes), backdrops


def framed_pose(boxes):
    """The 3/4 framing camera of local_agent_panel._camera_pose, as plain numbers: (camera xyz, target xyz)."""
    if boxes:
        lo = [min(b[1][i] - b[2][i] for b in boxes) for i in range(3)]
        hi = [max(b[1][i] + b[2][i] for b in boxes) for i in range(3)]
    else:
        lo, hi = [-300, -300, 0], [300, 300, 200]
    c = [(a + b) / 2 for a, b in zip(lo, hi)]
    radius = max(100.0, math.sqrt(sum(((b - a) / 2) ** 2 for a, b in zip(lo, hi))))
    d = radius * 1.15 + 150
    n = math.sqrt(1 + 0.64 + 0.5)
    return [c[0] - d / n, c[1] - 0.8 * d / n, c[2] + 0.707 * d / n], c


def inside(camera, boxes):
    """Names of the boxes the camera stands inside."""
    return [b[0] for b in boxes if _contains(b[1], b[2], camera)]
