"""Headless test of the Critique row (agent.critique_last, critique.py) with a fake reviewer server. No GPU.
blender.exe -b --factory-startup --python critique_test.py -- <out_dir>

The scripted demo builds a table through the real loop; a fake OpenAI-compatible reviewer answers the critique only
when it really got a picture and the prompt. Checks the three parts, the saved critique, Add to proposed lessons,
Blender's seed lessons, a reply without the shape, and "include the critique" on a share card.
"""
import base64
import http.server
import json
import os
import sys
import threading
import time

import addon_utils
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(HERE, "critique_test_out")
os.makedirs(OUT, exist_ok=True)
os.environ["MCP_DETECT"] = "http://127.0.0.1:9/v1"
os.environ["MCP_SHARES"] = os.path.join(OUT, "shares")
addon_utils.enable("mcp_panel_local", default_set=True)
import mcp_panel_local as M  # noqa: E402
from mcp_panel_local import agent as A, agent_core as core  # noqa: E402

SHAPED = """What worked
- The table has four legs and a red mug on top.
- No failed tool calls in the last steps.

Try next
- Bevel the table top edges so they catch the light.

Guide idea
- After the last change, look again before the final reply."""
SEEN = []


class Fake(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        self._send({"data": [{"id": "reviewer-blender-test"}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        SEEN.append(body)
        parts = body["messages"][1]["content"] if len(body.get("messages", [])) > 1 else []
        text = " ".join(p.get("text", "") for p in parts if p.get("type") == "text")
        pics = [p for p in parts if p.get("type") == "image_url" and p["image_url"]["url"].startswith("data:image/jpeg;base64,")]
        content = "Nice table!" if len(SEEN) > 1 else SHAPED if pics and "table" in text.lower() else "I was not sent a picture."
        self._send({"model": "reviewer-blender-test", "choices": [{"message": {"role": "assistant", "content": content}}]})


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=srv.serve_forever, daemon=True).start()
LATER = []
A.on_main_later = LATER.append
CHECKS = []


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


JPG = bytes.fromhex("ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbd3ffd9")
URI = "data:image/jpeg;base64," + base64.b64encode(JPG).decode()

p = A.prefs()
p.server = "http://127.0.0.1:9/v1"
p.backend = "LOCAL"
p.default_mode = "scene"
check("critique.py loaded from shared/agent-core", core.critique is not None)
A.STATE.update(model="", n_ctx=0, online=None)
A.check_online()
settle(lambda: A.STATE["setup"] and not A.STATE["detecting"])
check("demo starts", A.start_demo())
check("demo finishes", settle(lambda: not A.STATE["busy"], 60))
check("no Critique row during the demo", M.critique_item(380, 1.0, 14) is None)
A.STATE["demo"] = None            # as if a real model had made it
p.server = f"http://127.0.0.1:{srv.server_address[1]}/v1"
A.STATE["model"] = "reviewer-blender-test"
check("Critique row under the finished run", M.critique_item(380, 1.0, 14) is not None)

M.start_critique(picture=URI)
check("the critique finishes", settle(lambda: not M.UI.get("crit_busy"), 60), M.UI.get("crit_err"))
c = (A.STATE["runs"][-1].get("critique") or {})
req = SEEN[0] if SEEN else {}
txt = " ".join(x.get("text", "") for x in (req.get("messages") or [{}, {"content": []}])[1]["content"] if x.get("type") == "text")
check("the reviewer got the picture, the prompt, the numbers and the steps",
      any(x.get("type") == "image_url" for x in req["messages"][1]["content"]) and "table" in txt.lower() and "rounds" in txt and "1. " in txt, txt[:160])
check("the same system prompt as the other panels", req.get("messages", [{}])[0].get("content") == core.t("critique_system"))
check("thinking off for the local reviewer", req.get("chat_template_kwargs", {}).get("enable_thinking") is False)
check("three parts parsed", c.get("ok") and len(c["worked"]) == 2 and len(c["next"]) == 1 and "look again" in c["guide"], c)
check("the reviewer is named", c.get("reviewer", {}).get("model") == "reviewer-blender-test")
saved = open(os.path.join(OUT, "critiques.jsonl"), encoding="utf-8").read()
check("saved in critiques.jsonl beside the shares folder", "four legs" in saved)
item = M.critique_item(380, 1.0, 14)
check("the row grows to show the critique", item and item[0] > 150, item and item[0])

M.do_action("crit_lesson", None)
L = A.lesson_store().list("blender")
mine = [l for l in L if "look again" in l["text"]]
check("Add to proposed lessons makes a proposed lesson that names its reviewer", mine and mine[0]["status"] == "proposed" and "reviewer-blender-test" in mine[0]["source"], mine)
check("Blender's seed lessons (inner box, checked by look) and not three.js's", {"seed-inner-box", "seed-look-vs-numbers"} <= {l["id"] for l in L} and "seed-hero-shot" not in {l["id"] for l in L})

M.do_action("share_crit", None)
r = A.share_build(include_log=False, picture=JPG, include_critique=bool(M.UI.get("share_crit")))
card = json.load(open(os.path.join(r["dir"], "card.json"), encoding="utf-8")) if r.get("ok") else {}
check("include the critique puts it on the share card", card.get("critique", {}).get("worked") == c.get("worked") and card.get("approved") is False, card.get("critique"))
r0 = A.share_build(include_log=False, picture=JPG, include_critique=False)
check("without the tick the card has no critique", r0.get("ok") and "critique" not in json.load(open(os.path.join(r0["dir"], "card.json"), encoding="utf-8")))

M.start_critique(picture=URI)
settle(lambda: not M.UI.get("crit_busy"), 60)
c2 = A.STATE["runs"][-1].get("critique") or {}
check("a reply without the three headings is kept as it came", c2.get("ok") is False and "Nice table" in (c2.get("raw") or ""), c2)

srv.shutdown()
ok = all(x["ok"] for x in CHECKS)
json.dump({"checks": CHECKS}, open(os.path.join(OUT, "critique_test.json"), "w", encoding="utf-8"), indent=1)
print(json.dumps({"ok": ok, "passed": sum(x["ok"] for x in CHECKS), "failed": [x["name"] for x in CHECKS if not x["ok"]]}))
sys.stdout.flush()
os._exit(0 if ok else 1)
