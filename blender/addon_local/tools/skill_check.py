"""Run every ```python block in the panel's skills/*.md, the way the model would, and fail on any error.
No GPU, no model: blender.exe -b --factory-startup --python skill_check.py -- <out.json> [addon_parent_dir]
Each guide starts from a fresh factory scene; its blocks run in order through the panel's own run_python
(so the file-access guard applies). Also checks the skill tool lists and reads every guide.
A '# expect: text' line in a block must appear in that block's output. Exit code 1 when anything fails.
"""
import json
import os
import re
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "skill_check.json"
sys.path.insert(0, argv[1] if len(argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import addon_utils  # noqa: E402
addon_utils.enable("mcp_panel_local", default_set=True)
from mcp_panel_local import agent as A  # noqa: E402

R = {"guides": {}, "failures": []}
have = A.skills() if hasattr(A, "skills") else {}
R["listed"] = sorted(have)
listing = A.t_skill("") if hasattr(A, "t_skill") else ""
for name, (summary, path) in have.items():
    g = R["guides"][name] = {"summary": summary, "bytes": os.path.getsize(path), "blocks": []}
    text = A.t_skill(name)
    if name not in listing or not text.startswith("# " + name + ":"):
        R["failures"].append(f"{name}: skill tool does not list or read it")
    blocks = re.findall(r"```python\n(.*?)```", text, re.S)
    if not blocks:
        R["failures"].append(f"{name}: no python blocks")
    bpy.ops.wm.read_factory_settings(use_empty=False)
    addon_utils.enable("mcp_panel_local", default_set=True)
    for i, code in enumerate(blocks):
        out = A.t_run_python(code)
        ok = "\nERROR:" not in out and not out.startswith("Refused")
        for want in re.findall(r"^# expect: (.+)$", code, re.M):   # the block's own claim about its result
            if want.strip() not in out:
                ok = False
                out += f"\nEXPECTED: {want.strip()}"
        g["blocks"].append({"n": i + 1, "ok": ok, "out": out[-600:]})
        if not ok:
            R["failures"].append(f"{name} block {i + 1}: {out.strip().splitlines()[-1][:200]}")
R["expects"] = sum(len(re.findall(r"^# expect: ", c, re.M)) for n in have for c in re.findall(r"```python\n(.*?)```", A.t_skill(n), re.S))
R["missing"] = [n for n in ("run-python-cheatsheet", "sky-and-world", "camera-framing", "materials",
                            "modeling-basics", "lighting-and-render", "assets-and-scale",
                            "export-glb-for-threejs", "build-a-scene", "bevel-and-normals", "bake-to-textures",
                            "colour-variation", "wear-and-imperfection", "real-world-sizes") if n not in have]
R["failures"] += [f"{n}: missing" for n in R["missing"]]
R["blocks_run"] = sum(len(g["blocks"]) for g in R["guides"].values())
R["blocks_ok"] = sum(b["ok"] for g in R["guides"].values() for b in g["blocks"])
R["passed"] = not R["failures"]
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(R, f, indent=1)
print("SKILLCHECK", "PASS" if R["passed"] else "FAIL", f"{R['blocks_ok']}/{R['blocks_run']} blocks,",
      len(have), "guides,", len(R["failures"]), "failures")
for x in R["failures"]:
    print("  FAIL", x)
sys.exit(0 if R["passed"] else 1)
