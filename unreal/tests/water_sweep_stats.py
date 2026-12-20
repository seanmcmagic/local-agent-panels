"""Measure water_sweep frames (system Python with Pillow): sea brightness near the camera and just under the horizon,
and their ratio (real water darkens toward the viewer; flat sand does not). Usage: python water_sweep_stats.py <folder>"""
import json, os, sys
from PIL import Image
D = sys.argv[1]
d = json.load(open(os.path.join(D, "water_sweep.json")))
im = Image.open(d["variants"][0]["png"]).convert("L"); w, h = im.size
col = range(0, w // 5)   # left fifth: open sea, away from the island
rows = [sum(im.getpixel((x, y)) for x in col) / len(col) for y in range(h)]
hz = max(range(h // 5, h * 4 // 5), key=lambda y: abs(rows[y - 2] - rows[y + 2]))
def band(img, y0, y1):
    px = [img.getpixel((x, y)) for y in range(max(0, y0), min(h, y1)) for x in col]
    return sum(px) / max(1, len(px))
for v in d["variants"]:
    img = Image.open(v["png"]).convert("L")
    v.update(sky=round(band(img, hz - h // 8, hz - 3), 1), far_sea=round(band(img, hz + 3, hz + h // 12), 1),
             near_sea=round(band(img, h - h // 10, h), 1))
    v["near_over_far"] = round(v["near_sea"] / max(0.1, v["far_sea"]), 2)
    print(v["tag"], "sky", v["sky"], "far", v["far_sea"], "near", v["near_sea"], "near/far", v["near_over_far"])
d["horizon_row"], d["height"] = hz, h
json.dump(d, open(os.path.join(D, "water_sweep.json"), "w"), indent=1)
print("horizon row", hz, "of", h, "| step frames", d.get("step_frames"), d.get("look_errors"))
