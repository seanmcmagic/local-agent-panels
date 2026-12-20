"""Turn a recorded smoke run (SmokeOut/rec/frames.tsv + f_*.jpg, from LocalAgentSmoke -mcpRecord) into an MP4
where each frame stays on screen as long as it really did, with the chat line and the elapsed time burned in.

    python -I build_video.py <SmokeOut/rec folder> <out.mp4> [--speed 1] [--title "..."]

Needs Pillow and ffmpeg on PATH. --speed 2 plays twice as fast (the caption still shows real seconds).
"""
import argparse, os, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("rec"); ap.add_argument("out")
ap.add_argument("--speed", type=float, default=1.0); ap.add_argument("--title", default="")
a = ap.parse_args()
rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(a.rec, "frames.tsv"), encoding="utf-8") if l.strip()]
try:
    font = ImageFont.truetype("segoeui.ttf", 22); small = ImageFont.truetype("segoeui.ttf", 18)
except OSError:
    font = small = ImageFont.load_default()
tmp = tempfile.mkdtemp(prefix="buildvid_")
lines = []
for i, (f, t, chat) in enumerate(rows):
    t = float(t)
    nxt = float(rows[i + 1][1]) if i + 1 < len(rows) else t + 2.0
    im = Image.open(os.path.join(a.rec, f)).convert("RGB")
    d = ImageDraw.Draw(im)
    W, H = im.size
    d.rectangle((0, H - 46, W, H), fill=(0, 0, 0))
    d.text((12, H - 38), chat[:110], fill=(255, 255, 255), font=font)
    stamp = f"{t:5.1f} s" + (f"  (x{a.speed:g})" if a.speed != 1 else "")
    d.rectangle((W - 170, 0, W, 34), fill=(0, 0, 0)); d.text((W - 160, 6), stamp, fill=(255, 220, 120), font=small)
    if a.title:
        d.rectangle((0, 0, min(W - 180, 14 + len(a.title) * 10), 34), fill=(0, 0, 0)); d.text((10, 6), a.title, fill=(255, 255, 255), font=small)
    p = os.path.join(tmp, f"c_{i:04d}.png"); im.save(p)
    lines.append(f"file '{p}'\nduration {max(0.04, (nxt - t) / a.speed):.3f}\n")
lines.append(f"file '{p}'\n")   # the concat demuxer needs the last file twice
lst = os.path.join(tmp, "list.txt"); open(lst, "w", encoding="utf-8").write("".join(lines))
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-vf", "fps=30,format=yuv420p",
                "-c:v", "libx264", "-crf", "22", a.out], check=True)
print(f"{a.out}: {len(rows)} frames, {float(rows[-1][1]) + 2:.0f} s real time")
