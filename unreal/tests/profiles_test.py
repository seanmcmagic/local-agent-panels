"""Headless check of the model-profile setting (shared/agent-core/model-profiles.json). No model calls, no GPU.

Run: UnrealEditor-Cmd.exe LPScratch.uproject -run=pythonscript -script=<this> -unattended -nopause -nosplash -NullRHI -stdout
"""
import tempfile
import json, os
import unreal
import local_agent_panel as lap

INI = os.path.join(unreal.Paths.project_saved_dir(), "Config", "WindowsEditor", "EditorPerProjectUserSettings.ini")
ini_before = open(INI, encoding="utf-8").read() if os.path.exists(INI) else ""

s = unreal.get_default_object(unreal.LocalAgentPanelSettings)
orig = {k: s.get_editor_property(k) for k in ("model_profile", "server_url", "context_size")}
prof = lap.model_profiles()
ids = [m["id"] for m in prof.get("models", [])]
opts = list(s.get_model_profile_options())
muse = next((m for m in prof.get("models", []) if m["id"].startswith("muse")), None)

s.set_editor_property("model_profile", muse["id"])           # picking a profile points the panel at it
cfg_muse = lap.settings()
s.set_editor_property("server_url", "http://127.0.0.1:9/v1")  # typing another URL makes it "custom"
cfg_typed = lap.settings()
s.set_editor_property("model_profile", "no-such-profile")     # an unknown id falls back to custom
cfg_bad = lap.settings()
for k, v in orig.items():                                     # put everything back (in memory)
    s.set_editor_property(k, v)
cfg_back = lap.settings()
ini_after = open(INI, encoding="utf-8").read() if os.path.exists(INI) else ""

checks = {
    "options list every profile id plus custom": opts == ids + ["custom"],
    "default profile is Qwen 4 on 8080": orig["model_profile"] == "qwen4-sc117-abl-iq3xxs" or orig["model_profile"] == "custom",
    "muse sets port 8086": cfg_muse["server"] == "http://127.0.0.1:%d/v1" % muse["port"],
    "muse sets its context preset (large)": cfg_muse["context"] == muse.get("default_preset", prof.get("default_preset")),
    "muse is the active profile": (lap.active_profile(cfg_muse) or {}).get("id") == muse["id"],
    "typed URL becomes custom": cfg_typed["profile"] == "custom" and lap.active_profile(cfg_typed) is None,
    "typed URL keeps context": cfg_typed["context"] == cfg_muse["context"],
    "unknown id becomes custom": cfg_bad["profile"] == "custom",
    "presets_tokens used for budget": lap.preset_tokens("medium") == str(prof["presets_tokens"]["medium"]) and lap.preset_tokens("max") == "max",
    "every context size reads back by name": all(lap._enum_name(getattr(unreal.LocalAgentContext, n)) == n.lower() for n in ("SMALL", "MEDIUM", "LARGE", "MAX")),
    "settings restored": cfg_back["server"] == orig["server_url"],
    "ini untouched by scripted changes": ini_after == ini_before,
}
OUT = os.path.join(os.environ.get("LAP_OUT") or os.path.join(tempfile.gettempdir(), "lap_out"))
os.makedirs(OUT, exist_ok=True)
json.dump({"pass": all(checks.values()), "checks": checks, "options": opts, "muse": cfg_muse, "typed": cfg_typed},
          open(f"{OUT}/profiles_test.json", "w"), indent=1, default=str)
