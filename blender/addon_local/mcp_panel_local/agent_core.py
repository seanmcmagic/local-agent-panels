"""The Blender panel's link to shared/agent-core: the shared Python port compact.py (also used by the Unreal panel)
and prompts.json, the sentences every panel uses. Nothing is re-implemented here.

Both files are looked for beside this one (install_to_blender53.cmd copies them in) and then, in the repo, in
shared/agent-core/.
"""

import importlib.util
import json
import os

_HERE = os.path.dirname(os.path.abspath(__file__))
_SHARED = os.path.normpath(os.path.join(_HERE, "..", "..", "..", "shared", "agent-core"))


def _find(name):
    for d in (_HERE, _SHARED):
        p = os.path.join(d, name)
        if os.path.exists(p):
            return p
    raise FileNotFoundError(f"{name} not found beside the add-on or in {_SHARED}")


_spec = importlib.util.spec_from_file_location("mcp_panel_agent_core_compact", _find("compact.py"))
_compact = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_compact)

# First-run model setup (shared/agent-core/first_run.py): detection, GPU memory, the scripted demo model. It reads
# providers.json / demo-scripts.json from its own folder, so the install script copies them beside it.
try:
    _fr_spec = importlib.util.spec_from_file_location("mcp_panel_agent_core_first_run", _find("first_run.py"))
    first_run = importlib.util.module_from_spec(_fr_spec)
    _fr_spec.loader.exec_module(first_run)
except FileNotFoundError:   # an older install without it: no first-run screen, the panel works as before
    first_run = None

# Pictures attached to a prompt and the clipboard helper (shared/agent-core/attachments.py + clipboard-image.ps1).
try:
    _at_spec = importlib.util.spec_from_file_location("mcp_panel_agent_core_attachments", _find("attachments.py"))
    attachments = importlib.util.module_from_spec(_at_spec)
    _at_spec.loader.exec_module(attachments)
    if not attachments._script():           # in the repo the script sits in shared/agent-core, beside attachments.py
        attachments = None
except FileNotFoundError:   # an older install without it: no attach button, the panel works as before
    attachments = None

# "Share this build" cards (shared/agent-core/share_card.py, format gallery/FORMAT.md).
try:
    _sc_spec = importlib.util.spec_from_file_location("mcp_panel_agent_core_share_card", _find("share_card.py"))
    share_card = importlib.util.module_from_spec(_sc_spec)
    _sc_spec.loader.exec_module(share_card)
except FileNotFoundError:
    share_card = None

# Critique by a reviewer model and Proposed lessons (shared/agent-core/critique.py; seeds in lessons-seed.json).
try:
    _cr_spec = importlib.util.spec_from_file_location("mcp_panel_agent_core_critique", _find("critique.py"))
    critique = importlib.util.module_from_spec(_cr_spec)
    _cr_spec.loader.exec_module(critique)
except FileNotFoundError:
    critique = None

PRESETS = _compact.PRESETS
DEFAULT_PRESET = _compact.DEFAULT_PRESET
COMPACT_AT = _compact.COMPACT_AT
context_budget = _compact.context_budget
should_compact = _compact.should_compact
reply_limit = _compact.reply_limit
stage_count = _compact.stage_count
compact_notice = _compact.compact_notice
CUTOFF_RX = _compact.CUTOFF_RX
# Stage-stall guard (LESSONS #10). An older compact.py copied in by an earlier install has none: never stall then.
stage_stall = getattr(_compact, "stage_stall", lambda progress, guard, round_no, **kw: "ok")
stall_vars = getattr(_compact, "stall_vars", lambda progress, guard: {})

TEXT = {}


def text():
    if not TEXT:
        with open(_find("prompts.json"), encoding="utf-8") as f:
            TEXT.update(json.load(f))
    return TEXT


def t(key, **kw):
    """A prompts.json sentence with its {name} placeholders filled the way every panel does it (fill_text):
    unknown names and stray braces are left alone instead of raising."""
    return _compact.fill_text(text().get(key, ""), **kw)


def compact_messages(system, request, progress="", state="", recent=(), kind="compacted"):
    return _compact.compact_messages(system, request, text(), progress=progress, state=state,
                                     recent=list(recent), kind=kind)


# ------------------------------------------------- measured model profiles ----
# shared/agent-core/model-profiles.json (written by the coordinating session after each tune). Re-read when it
# changes. The panel only points at a model's port; it never starts one.
_PROF = {"mtime": None, "data": {"models": []}}


def profiles():
    try:
        path = _find("model-profiles.json")
        mt = os.path.getmtime(path)
        if mt != _PROF["mtime"]:
            with open(path, encoding="utf-8") as f:
                _PROF["data"] = json.load(f)
            _PROF["mtime"] = mt
            # The profiles were measured at their own preset sizes, so those sizes win (all but max, which stays
            # "the server's window"); compact.py's sizes remain the fallback when there is no profiles file.
            sizes = _PROF["data"].get("presets_tokens") or {}
            for p in PRESETS:
                if p["id"] != "max" and isinstance(sizes.get(p["id"]), int):
                    p["tokens"] = sizes[p["id"]]
    except Exception:
        pass
    return _PROF["data"]


def profile_preset(m):
    """The context preset a profile asks for (its own, else the file's default), mapped to this panel's presets."""
    want = m.get("default_preset") or profiles().get("default_preset") or DEFAULT_PRESET
    ids = [p["id"] if isinstance(p, dict) else p[0] for p in PRESETS]
    return want if want in ids else DEFAULT_PRESET
