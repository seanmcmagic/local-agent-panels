"""Headless test of the Claude Code backend: `claude -p` drives this editor through its own MCP endpoint.

Run (CPU only, no GPU, no window):
  UnrealEditor-Cmd.exe <LPScratch.uproject> -run=pythonscript -script=<this file> -unattended -nopause -nosplash -NullRHI
Writes $LAP_OUT/claude_test.json: the run's timings, the chat rows, and the level's actors after it.
No `look` here (a Null RHI can't render); the windowed run covers that.
"""
import tempfile
import json, os, sys, time
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"))
os.makedirs(OUT, exist_ok=True)
PROMPT = ("Start with list_actors. Then spawn a plane named Floor scaled 10x10x1 at the origin, a cube named "
          "TestCube resting on it, and a red sphere named RedBall resting on the floor 200 cm to the cube's right. "
          "Do not call look (this editor has no renderer). Finish with one short sentence.")

lap.STATE["sync"] = True
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("server_url", "http://127.0.0.1:9/v1")   # if anything falls back to local, it can't reach Strata
consent = json.loads(unreal.LocalAgentPanelLibrary.get_cloud_consent_json("claude") or "null")
if not consent or consent.get("choice") != "use":
    # The cloud consent card (Editor Preferences > Local Agent Panel > Backend = Claude) must have been answered
    # "Use Claude" in this project first. A test never answers it for the user.
    json.dump({"skipped": "no 'use' answer to the cloud consent card in this project", "consent": consent},
              open(f"{OUT}/claude_test.json", "w"), indent=1)
    raise SystemExit(0)
s.set_editor_property("backend", unreal.LocalAgentBackend.CLAUDE)
s.set_editor_property("claude_model", "sonnet")

unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).new_level("/Game/LAPTest/Claude_%d" % int(time.time()))
t0 = time.time()
lap.check_online()
lap.send(PROMPT)
actors = [lap._fmt(a) for a in lap._actors()]
json.dump({"wall_s": round(time.time() - t0, 2), "online": lap.STATE.get("online"), "model": lap.STATE.get("model"),
           "mcp_port": lap.MCP["port"], "run": lap.STATE["timings"][-1] if lap.STATE["timings"] else None,
           "messages": json.loads(unreal.LocalAgentPanelLibrary.get_messages_json() or "[]"), "actors": actors},
          open(f"{OUT}/claude_test.json", "w"), indent=1, default=str)
