"""Copy shared/agent-core (compact.py, prompts.json, model-profiles.json, and the first-run files first_run.py,
providers.json, demo-scripts.json, and the Critique files critique.py, lessons-seed.json) into the plugin's Content/Python/agent_core/.

The plugin is installed into other projects, where the repo's shared/ folder isn't reachable, so it ships a copy.
Run this before building; tests/agent_loop_test.py fails if the copy differs from shared/agent-core.
"""
import os, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "..", "shared", "agent-core"))
DST = os.path.normpath(os.path.join(HERE, "..", "LocalAgentPanel", "Content", "Python", "agent_core"))
os.makedirs(DST, exist_ok=True)
for f in ("compact.py", "prompts.json", "model-profiles.json", "first_run.py", "providers.json", "demo-scripts.json", "critique.py", "lessons-seed.json",
          "attachments.py", "clipboard-image.ps1"):
    shutil.copyfile(os.path.join(SRC, f), os.path.join(DST, f))
with open(os.path.join(DST, "__init__.py"), "w", encoding="utf-8") as fh:
    fh.write('"""Synced copy of shared/agent-core (unreal/tools/sync_agent_core.py). Edit the shared files, not these."""\n')
print("synced", SRC, "->", DST)
