"""Every panel guide's code runs in the editor and prints what its '# expect:' lines say. Headless with -NullRHI
(no rendering, no model, no GPU). Each guide gets a fresh lit level; its python blocks run in order in one namespace.
Also checks the skill tool lists every guide and the system prompt points at it.
  UnrealEditor-Cmd.exe <proj> -run=pythonscript -script=skills_test.py -unattended -nopause -nosplash -NullRHI
With -NullRHI a block that compiles a material is listed in unproven_without_renderer; run once with
-RenderOffscreen -AllowCommandletRendering (GPU, take the lock) to prove those too.
Results: $LAP_OUT/skills_test.json"""
import io, os, re, sys, traceback
from contextlib import redirect_stdout
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unreal
from _stage import stage, dump
import local_agent_panel as lap

NULLRHI = "-nullrhi" in unreal.SystemLibrary.get_command_line().lower()
BLOCK = re.compile(r"```python\n(.*?)```", re.S)
have = lap.skills() if hasattr(lap, "skills") else {}
results, checks = {}, {}
for name, (desc, path) in have.items():
    text = open(path, encoding="utf-8").read()
    blocks = BLOCK.findall(text)
    stage("skill_" + re.sub(r"\W", "_", name))
    ns = {"unreal": unreal, "__name__": "__guide__"}
    rows = []
    for i, code in enumerate(blocks):
        expects = [e.strip() for e in re.findall(r"^# expect: (.+)$", code, re.M)]
        buf = io.StringIO()
        try:
            with redirect_stdout(buf):
                exec(compile(code, f"<{name}#{i}>", "exec"), ns)
            err = ""
        except Exception:
            err = traceback.format_exc()[-600:]
        out = buf.getvalue()
        # -NullRHI cannot compile materials; such a block is only proven by a rendering run (-RenderOffscreen).
        needs_renderer = "has no renderer" in err
        ok = (not err or (needs_renderer and NULLRHI)) and all(e in out for e in expects if not needs_renderer)
        rows.append({"block": i, "ok": ok, "expects": expects, "out": out[-400:], "err": err, "needs_renderer": needs_renderer})
    results[name] = rows
    checks[f"{name}: has a description"] = len(desc) > 20
    checks[f"{name}: has code with '# expect:' lines"] = bool(blocks) and all(r["expects"] for r in rows)
    checks[f"{name}: every block runs and prints what it expects"] = bool(rows) and all(r["ok"] for r in rows)

names = set(have)
listing = lap.t_skill("") if hasattr(lap, "t_skill") else ""
checks["at least 6 guides installed"] = len(names) >= 6
checks["skill tool lists every guide"] = bool(names) and all(f"- {n}:" in listing for n in names)
checks["skill tool reads a guide without its front matter"] = bool(names) and not lap.t_skill(sorted(names)[0]).startswith("---")
checks["skill tool is in TOOLS"] = any(t["function"]["name"] == "skill" for t in lap.TOOLS)
checks["system prompt points at the guides"] = "skill tool" in lap.SYSTEM and "build-a-scene" in lap.SYSTEM
needs = [f"{n}#{r['block']}" for n, rows in results.items() for r in rows if r["needs_renderer"]]
dump("skills_test.json", {"pass": all(checks.values()), "nullrhi": NULLRHI, "unproven_without_renderer": needs,
                          "checks": checks, "results": results})
