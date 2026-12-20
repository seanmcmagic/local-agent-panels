"""Offline test of "Share this build" (shared/agent-core/share_card.py). No GPU, no model.
blender.exe -b --factory-startup --python share_test.py -- <out_dir>

The scripted demo model builds its table through the real loop and tools; leak bait (a fake API key, a home-folder
path and the user name) is then planted in the run's request, the saved server and a tool call, and the card the
panel writes must keep none of it. The viewport picture needs a GPU, so the test hands in a JPEG.
Exit code 0 only when every check passes.
"""
import getpass
import io
import json
import os
import sys
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "share_test_out")
os.makedirs(OUT, exist_ok=True)
os.environ["MCP_DETECT"] = "http://127.0.0.1:9/v1"
os.environ["MCP_SHARES"] = os.path.join(OUT, "shares")
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

LATER = []
A.on_main_later = LATER.append
CHECKS = []
USER, HOME = getpass.getuser(), os.path.expanduser("~")
FAKE = "sk-ant-api03-FAKEFAKEFAKE0123456789abcdefXYZ"


def check(name, ok, detail=""):
    CHECKS.append({"name": name, "ok": bool(ok), "detail": str(detail)[:300]})
    print(("PASS " if ok else "FAIL ") + name + (f" - {detail}" if detail else ""))


def settle(cond, secs=30):
    t0 = time.time()
    while time.time() - t0 < secs:
        A.pump()
        while LATER:
            LATER.pop(0)()
        if cond():
            return True
        time.sleep(0.02)
    return False


p = A.prefs()
p.server = "http://127.0.0.1:9/v1"
p.backend = "LOCAL"
p.default_mode = "scene"
check("share_card.py loaded from shared/agent-core", core.share_card is not None)
A.STATE.update(model="", n_ctx=0, online=None)
A.check_online()
settle(lambda: A.STATE["setup"] and not A.STATE["detecting"])
check("demo starts", A.start_demo())
check("demo finishes", settle(lambda: not A.STATE["busy"], 60))
check("no Share button during the demo", M.share_item(380, 1.0, 14) is None)
A.STATE["demo"] = None            # as if a real model had made it
check("Share button under the finished run", M.share_item(380, 1.0, 14) is not None)

run = A.STATE["runs"][-1]
base_err = sum(1 for c in A.STATE["calls"][run.get("call0", 0):] if c.get("ok") is False)   # look fails in -b (no GPU)
run["request"] = f"Build a wooden table. Save it to {HOME}\\Desktop\\table.blend for {USER}. key={FAKE}"
A.STATE["calls"].append({"name": "run_python", "args": {"code": f"open(r'{HOME}\\x.txt'); KEY='{FAKE}'"}, "ok": False})
A.STATE["calls"].append({"name": "run_python", "args": {"code": "print(1)"}})
p.server = f"http://127.0.0.1:9/v1?token={FAKE}"
img = io.BytesIO()
try:
    from PIL import Image
    Image.new("RGB", (64, 40), (200, 120, 60)).save(img, "JPEG")
    jpg = img.getvalue()
except ImportError:      # Blender's Python has no Pillow: a tiny valid JPEG
    jpg = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbd3ffd9")
r1 = A.share_build(include_log=False, picture=jpg)
check("a card was saved", r1.get("ok"), r1)
r2 = A.share_build(include_log=True, picture=jpg)
check("a card with the run log was saved", r2.get("ok"), r2)
if r1.get("ok") and r2.get("ok"):
    card = json.load(open(os.path.join(r2["dir"], "card.json"), encoding="utf-8"))
    check("format id", card["format"] == "local-agent-panels/build-card@1")
    check("numbers from the run", card["numbers"].get("tool_calls", 0) >= 8 and card["numbers"].get("errors") == base_err + 1 and card["numbers"].get("fixes") >= 1, f"{card['numbers']} (demo errors before the bait: {base_err})")
    check("engine and panel versions", card["engine"]["name"] == "Blender" and card["engine"]["version"] == bpy.app.version_string and card["panel"]["version"], card["engine"])
    check("local run carries hardware (or none if no NVIDIA card)", card["model"]["where"] == "local")
    check("only allow-listed fields", set(card) <= {"format", "title", "prompt", "date", "engine", "panel", "model", "numbers", "hardware", "credits", "notes", "files", "approved"}, sorted(card))
    check("not approved yet", card["approved"] is False)
    check("run log only when ticked", not os.path.exists(os.path.join(r1["dir"], "run-log.json")) and os.path.exists(os.path.join(r2["dir"], "run-log.json")))
    for f in ("card.json", "run-log.json"):
        t = open(os.path.join(r2["dir"], f), encoding="utf-8").read().lower()
        hits = [n for n, w in (("fake key", FAKE), ("key tail", "FAKEFAKE"), ("user name", USER), ("home folder", HOME), ("home (JSON)", json.dumps(HOME)[1:-1]))
                if w.lower() in t]
        check(f"{f} has no key, path or user name", not hits, ", ".join(hits) or f"{len(t)} chars clean")
    check("prompt kept, private parts replaced", "wooden table" in card["prompt"] and "<path>" in card["prompt"] and "<key>" in card["prompt"], card["prompt"])
    M.do_action("share_log", None)
    check("the tick-box toggles", M.UI.get("share_log") is True)

ok = all(c["ok"] for c in CHECKS)
json.dump({"checks": CHECKS}, open(os.path.join(OUT, "share_test.json"), "w", encoding="utf-8"), indent=1)
print(json.dumps({"ok": ok, "passed": sum(c["ok"] for c in CHECKS), "failed": [c["name"] for c in CHECKS if not c["ok"]]}))
sys.stdout.flush()
os._exit(0 if ok else 1)
