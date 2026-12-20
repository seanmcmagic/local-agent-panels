"""Headless test of the cloud consent gate (shared/agent-core README, "Cloud consent card"). No GPU, no Claude call.

Run:  UnrealEditor-Cmd.exe <LPScratch.uproject> -run=pythonscript -script=<this file> -unattended -nopause -nosplash -NullRHI
Writes $LAP_OUT/consent_test.json. A commandlet can't show the card, so this checks the rules around it:
  - no stored answer   -> a Claude run doesn't start, and says why
  - stored "stay"      -> same
  - stored "use"       -> the run starts and its results carry the record as `consent`
    (claude.exe is swapped for a stand-in that exits at once, so nothing is sent anywhere)
  - the card's wording is the shared prompts.json consent_* keys, all present
"""
import tempfile
import json, os, shutil, sys
import unreal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import local_agent_panel as lap

L = unreal.LocalAgentPanelLibrary
OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"))
os.makedirs(OUT, exist_ok=True)
lap.STATE["sync"] = True
s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
s.set_editor_property("server_url", "http://127.0.0.1:9/v1")   # a misrouted local run must not reach Strata (GPU)
L.set_cloud_consent("claude", "")                    # start from "never asked" (scratch project only)

started = []
real_popen = lap.subprocess.Popen


def fake_popen(args, **kw):                          # stands in for claude.exe: records the call, exits at once
    started.append(args[0])
    return real_popen([shutil.which("python") or "python", "-c", "pass"], **kw)


lap.subprocess.Popen = fake_popen
lap.claude_exe = lambda: "claude.exe"


def claude_run():                                    # straight into the Claude runner: its own gate, not the setting's
    lap.STATE.update(busy=True, stop=False)
    return lap.agent_run_claude("Spawn a cube.")


# Gate 1, the setting: switching Backend to Claude with no answer can't show the card headless, so it stays Local.
s.set_editor_property("backend", unreal.LocalAgentBackend.CLAUDE)
reverted = lap.settings()["backend"]
# Gate 2, the runner: no answer / "stay" -> doesn't start; "use" -> starts and records consent.
r_none = claude_run()
L.set_cloud_consent("claude", "stay")
r_stay = claude_run()
L.set_cloud_consent("claude", "use")
r_use = claude_run()
s.set_editor_property("backend", unreal.LocalAgentBackend.CLAUDE)   # with "use" stored, the switch sticks
stuck = lap.settings()["backend"]
s.set_editor_property("backend", unreal.LocalAgentBackend.LOCAL)
lap.subprocess.Popen = real_popen

keys = ["consent_title", "consent_data", "consent_cost", "consent_quality", "consent_results_link", "consent_local",
        "consent_use", "consent_stay", "consent_change"]
checks = {
    "setting: no answer -> stays local": reverted == "local",
    "setting: with use -> Claude sticks": stuck == "claude",
    "no answer: not started, says why": r_none.get("error") == "no cloud consent" and r_none.get("consent") is None,
    "card can't show headless (returns empty)": L.show_cloud_consent("claude") == "",
    "stay: not started": r_stay.get("error") == "no cloud consent" and (r_stay.get("consent") or {}).get("choice") == "stay",
    "use: started, consent in results": len(started) == 1 and (r_use.get("consent") or {}).get("choice") == "use"
                                         and (r_use["consent"].get("provider") == "claude") and bool(r_use["consent"].get("at")),
    "card wording all in shared prompts.json": all(k in lap.CORE for k in keys),
    "fill_text fills the card": "Claude" in lap.core.fill_text(lap.CORE["consent_title"], provider="Claude")
                                and "{" not in lap.core.fill_text(lap.CORE["consent_cost"], provider="Claude", cost="x"),
}
INI = unreal.Paths.convert_relative_path_to_full(unreal.Paths.generated_config_dir()) + "WindowsEditor/EditorPerProjectUserSettings.ini"
ini = open(INI, encoding="utf-8-sig", errors="replace").read()
checks["consent saved alone (no test ServerUrl in the ini)"] = 'Choice="use"' in ini and "127.0.0.1:9/" not in ini
L.set_cloud_consent("claude", "")   # leave no test answer behind: the card shows when Sean really switches
ini2 = open(INI, encoding="utf-8-sig", errors="replace").read()
checks["Backend back to Local in the ini"] = "Backend=Local" in ini2
checks["test answer removed afterwards"] = L.get_cloud_consent_json("claude") == "" and 'Choice="use"' not in open(INI, encoding="utf-8-sig", errors="replace").read()
json.dump({"pass": all(checks.values()), "checks": checks, "runs": [r_none, r_stay, r_use], "started": started,
           "stored": L.get_cloud_consent_json("claude")}, open(f"{OUT}/consent_test.json", "w"), indent=1, default=str)
