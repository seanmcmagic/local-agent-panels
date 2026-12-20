"""Build a batch of game props with the local model, one headless-ish Blender run each, then render them,
make a contact sheet and a results table.

Run with the system Python (not Blender's), AFTER taking the GPU lock and starting the model server:
  python tools/prop_batch.py OUT_DIR [--port 8080] [--minutes 9] [--props props.txt] [--game "a pirate game"]
  python tools/prop_batch.py OUT_DIR --render-only      # re-render / re-tabulate runs already in OUT_DIR
props.txt: one prop per line ("a wooden barrel"). Without it, DEFAULT_PROPS is used.
Each prop gets OUT_DIR/NN_name/ (report.json, calls.json, scene.blend, render.png). GLBs go to
Documents/Blender Game Assets/<OUT_DIR name>/. Outputs: OUT_DIR/contact_sheet.png and OUT_DIR/results.md.
Blender windows: the build uses the same factory-startup window as lighthouse_test.py (the panel needs a
Text editor); renders run in the background (-b)."""
import argparse
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
DEFAULT_PROPS = ["a wooden barrel", "a treasure chest", "a wooden chair", "a lantern", "a signpost",
                 "a campfire", "a bookshelf", "an anvil", "a potted plant", "a wooden crate"]


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")[:30]


def build(prop, d, args, asset_dir):
    brief = f"Make {prop} for {args.game}"
    env = dict(os.environ, MCP_BRIEF=brief, MCP_ASSET_FOLDER=asset_dir)
    t0 = time.time()
    with open(os.path.join(d, "blender.log"), "w", encoding="utf-8", errors="replace") as log:
        subprocess.run([BLENDER, "--factory-startup", "--window-geometry", "0", "0", "2400", "1350",
                        "--no-window-focus", "--python", os.path.join(HERE, "lighthouse_test.py"), "--",
                        d, str(args.port), str(args.minutes)], env=env, stdout=log, stderr=subprocess.STDOUT,
                       timeout=args.minutes * 60 + 120)
    return round(time.time() - t0, 1)


def render(d, samples):
    blend = os.path.join(d, "scene.blend")
    if not os.path.exists(blend):
        return False
    if os.path.exists(os.path.join(d, "render.png")) and os.path.getmtime(os.path.join(d, "render.png")) > os.path.getmtime(blend):
        return True  # already rendered
    subprocess.run([BLENDER, "-b", "--factory-startup", blend, "--python", os.path.join(HERE, "render_asset.py"),
                    "--", os.path.join(d, "render.png"), str(samples)], stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, timeout=900)
    return os.path.exists(os.path.join(d, "render.png"))


def summarise(prop, d):
    row = {"prop": prop, "dir": os.path.basename(d)}
    try:
        rep = json.load(open(os.path.join(d, "report.json"), encoding="utf-8"))
    except Exception as e:
        row["error"] = "not built (the batch's GPU time ran out first)" if not os.path.exists(os.path.join(d, "blender.log")) \
            else f"build failed, no report ({type(e).__name__})"
        return row
    run = rep.get("run", {})
    checks = run.get("ga_checks", [])
    last = checks[-1] if checks else {}
    r = last.get("report", {})
    row.update(rounds=run.get("rounds"), seconds=rep.get("build_seconds"), ok=run.get("ok"),
               timed_out=bool(rep.get("timed_out")), checks=len(checks),
               passed=bool(checks) and not last.get("problems"), first_try=bool(checks) and not checks[0].get("problems"),
               triangles=r.get("triangles"), meshes=r.get("meshes"), glb=r.get("glb"), glb_kb=round(r.get("glb_bytes", 0) / 1024),
               problems=last.get("problems", []),
               looks=[(os.path.basename(l.get("image", "")), l.get("looks_like"))
                      for c in checks for l in (c.get("report", {}).get("look") or {}).get("looks", [])],
               disagreements=len(run.get("look_disagreements", [])))
    return row


def sheet(rows, out_dir, cols=5, cell=(480, 270)):
    from PIL import Image, ImageDraw
    shots = [(r, os.path.join(out_dir, r["dir"], "render.png")) for r in rows]
    n = len(shots)
    cols = max(1, min(cols, n))
    rows_n = (n + cols - 1) // cols
    im = Image.new("RGB", (cols * cell[0], rows_n * (cell[1] + 28)), (28, 28, 30))
    dr = ImageDraw.Draw(im)
    for i, (r, path) in enumerate(shots):
        x, y = (i % cols) * cell[0], (i // cols) * (cell[1] + 28)
        if os.path.exists(path):
            im.paste(Image.open(path).convert("RGB").resize(cell), (x, y))
        mark = "pass" if r.get("passed") else ("FAIL" if r.get("checks") else "no check")
        dr.text((x + 8, y + cell[1] + 6), f"{i + 1}. {r['prop']}  ({r.get('triangles') or '-'} tris, {mark})",
                fill=(230, 230, 230))
    path = os.path.join(out_dir, "contact_sheet.png")
    im.save(path)
    return path


def table(rows, out_dir):
    lines = ["| # | Prop | Rounds | Time (s) | Triangles | Meshes | GLB (KB) | Finish check | Looks |",
             "|---|---|---|---|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        if r.get("error"):
            lines.append(f"| {i} | {r['prop']} | - | - | - | - | - | {r['error']} | - |")
            continue
        check = ("passed first try" if r["first_try"] else f"passed after {r['checks']} checks") if r["passed"] else \
            ("no check (run ended before finishing)" if not r["checks"] else "failed: " + "; ".join(r["problems"])[:120])
        if r.get("timed_out"):
            check += " (time cap hit)"
        looks = " ".join(f"[{'ok' if ok else ('no' if ok is False else '?')}]({r['dir']}/{img})"
                         for img, ok in r.get("looks", []) if img) or "-"
        if r.get("disagreements"):
            looks += f" ({r['disagreements']} disagreement{'s' if r['disagreements'] > 1 else ''}, not counted)"
        lines.append(f"| {i} | {r['prop']} | {r['rounds']} | {r['seconds']} | {r['triangles'] or '-'} | {r['meshes'] or '-'} | "
                     f"{r['glb_kb'] or '-'} | {check} | {looks} |")
    ok = sum(1 for r in rows if r.get("passed"))
    lines.append(f"\n{ok} of {len(rows)} passed the finish check. Looks link to the exact image the model judged "
                 "(look_<n>.json beside it holds its reply); runs from before 12-20 kept no look images.")
    path = os.path.join(out_dir, "results.md")
    open(path, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--minutes", type=float, default=9)
    ap.add_argument("--props")
    ap.add_argument("--game", default="my three.js game")
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--render-only", action="store_true")
    ap.add_argument("--no-render", action="store_true", help="build only (render later with --render-only, off the GPU turn)")
    ap.add_argument("--deadline", type=float, default=0, help="stop starting new builds after this many minutes")
    args = ap.parse_args()
    if not re.search(r"three\.?js|\bgame\b", args.game):
        args.game += " (a three.js game)"      # keeps the request in Game asset mode
    os.makedirs(args.out, exist_ok=True)
    props = [l.strip() for l in open(args.props, encoding="utf-8") if l.strip()] if args.props else DEFAULT_PROPS
    asset_dir = os.path.join(os.path.expanduser("~"), "Documents", "Blender Game Assets", os.path.basename(os.path.abspath(args.out)))
    rows = []
    t_start = time.time()
    for i, prop in enumerate(props, 1):
        d = os.path.join(args.out, f"{i:02d}_{slug(prop)}")
        os.makedirs(d, exist_ok=True)
        if not args.render_only:
            if args.deadline and time.time() - t_start > args.deadline * 60:
                print(f"[{i}/{len(props)}] skipped (past the {args.deadline} min deadline): {prop}", flush=True)
                rows.append({"prop": prop, "dir": os.path.basename(d), "error": "not built: GPU time ran out"})
                continue
            print(f"[{i}/{len(props)}] build: {prop}", flush=True)
            build(prop, d, args, asset_dir)
        if args.no_render:
            rows.append(summarise(prop, d))
            continue
        render(d, args.samples)
        rows.append(summarise(prop, d))
        print("   ", {k: rows[-1].get(k) for k in ("rounds", "seconds", "triangles", "passed")}, flush=True)
    json.dump(rows, open(os.path.join(args.out, "results.json"), "w", encoding="utf-8"), indent=1)
    print("sheet:", sheet(rows, args.out))
    print("table:", table(rows, args.out))


if __name__ == "__main__":
    main()
