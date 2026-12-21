"""Context budget and auto-compaction for the agent panels: the Python port of compact.mjs.

App-independent, standard library only. Used by the Unreal panel (a synced copy in its Content/Python/agent_core/),
and meant for the Blender panel too. Every sentence the model or user sees comes from prompts.json, next to this
file, so every panel says exactly the same. Keep this in step with compact.mjs: same presets, same 75% trigger,
same message layout.
"""
import json
import math
import os
import re

AUTO_CAP = 262144   # "auto" never plans for more than this, however big the server's window is
PRESETS = [
    {"id": "auto", "label": "Auto", "tokens": None},   # the server's own window (up to AUTO_CAP); Medium when unknown
    {"id": "small", "label": "Small", "tokens": 32768},
    {"id": "medium", "label": "Medium", "tokens": 65536},   # default: room for a whole build, keeps VRAM for the viewport
    {"id": "large", "label": "Large", "tokens": 131072},
    {"id": "max", "label": "Max", "tokens": math.inf},      # whatever the server was started with
]
DEFAULT_PRESET = "medium"
COMPACT_AT = 0.75

_HERE = os.path.dirname(os.path.abspath(__file__))


def load_text(path=None):
    """prompts.json as a dict."""
    with open(path or os.path.join(_HERE, "prompts.json"), encoding="utf-8") as f:
        return json.load(f)


def context_budget(preset_id, server_ctx):
    """The working budget: the preset, never more than the server's own window. 0 = unknown (no compaction)."""
    if preset_id == "auto":
        return min(int(server_ctx), AUTO_CAP) if server_ctx and server_ctx > 0 else 65536
    server = server_ctx if server_ctx and server_ctx > 0 else math.inf
    p = next((x for x in PRESETS if x["id"] == preset_id), None)
    if p is None:
        try:
            n = int(preset_id)   # a plain token count works too (tests use small ones)
        except (TypeError, ValueError):
            n = 0
        p = {"tokens": n} if n > 0 else next(x for x in PRESETS if x["id"] == DEFAULT_PRESET)
    t = min(p["tokens"], server)
    return 0 if math.isinf(t) else int(t)


def should_compact(used_tokens, budget, at=COMPACT_AT):
    return budget > 0 and used_tokens >= budget * at


def reply_limit(cap, budget, used):
    """Output limit for one reply: up to cap, never more than the room left in the budget (floor 2048)."""
    if not budget:
        return cap
    return max(2048, min(cap, budget - (used or 0) - 1024))


def stage_count(progress=""):
    """(done, total) from a progress note's "[x]" / "[ ]" lines."""
    progress = progress or ""
    done = len(re.findall(r"^\s*[-*\d.)]*\s*\[[xX]\]", progress, re.M))
    open_ = len(re.findall(r"^\s*[-*\d.)]*\s*\[ \]", progress, re.M))
    return done, done + open_


# Stage-stall guard (LESSONS.md #10): rounds spent with no new [x] in the progress note.
STAGE_WARN_AT = 25   # rounds on one stage before the model is told to change approach (prompts.json stage_stall)
STAGE_STOP_AT = 50   # rounds on one stage before the panel stops the turn and asks the user (stage_stall_notice)


def stage_stall(progress, guard, round_no, warn_at=STAGE_WARN_AT, stop_at=STAGE_STOP_AT):
    """Call once per tool round with the current progress note and a dict the caller keeps for the whole request.
    Returns "ok", "warn" (once per stage) or "stop". Only a newly ticked stage resets it: rewording the note does not.
    With no stages in the note it stays "ok" (the round cap and the repeat-error guard still apply)."""
    done, total = stage_count(progress)
    if total == 0:
        return "ok"
    if guard.get("done") != done:
        guard.update(done=done, since=round_no, warned=False)
        return "ok"
    n = round_no - guard.get("since", round_no)
    guard["rounds"] = n
    if n >= stop_at:
        return "stop"
    if n >= warn_at and not guard.get("warned"):
        guard["warned"] = True
        return "warn"
    return "ok"


def stall_vars(progress, guard):
    """{n}, {stage}, {total} for the stage_stall sentences."""
    done, total = stage_count(progress)
    return {"n": guard.get("rounds", 0), "stage": min(done + 1, total), "total": total}


def _clip(s, n):
    s = "" if s is None else str(s)
    return s[:n - 1] + "…" if len(s) > n else s


def compact_messages(system, request, text, progress="", state="", recent=None, kind="compacted"):
    """The compacted history: the system prompt and ONE user message carrying everything needed to go on.
    One user message keeps the chat format valid (no orphaned tool results)."""
    parts = [text["continue_header"] if kind == "continue" else text["compacted_header"],
             "", text["original_request"], _clip(request, 6000),
             "", text["progress_heading"], _clip(progress, 6000) if (progress or "").strip() else text["no_progress"]]
    if state:
        parts += ["", text["state_heading"], _clip(state, 8000)]
    recent = list(recent or [])[-3:]
    if recent:
        parts += ["", text["recent_heading"]] + ["- " + _clip(r, 800) for r in recent]
    parts += ["", text["continue_line"]]
    return [{"role": "system", "content": system}, {"role": "user", "content": "\n".join(parts)}]


def compact_notice(progress, kind="compacted"):
    """One line for the user, in plain words."""
    done, total = stage_count(progress)
    where = f"stage {min(done + 1, total)} of {total}" if total else "where it left off"
    return f"New session, continuing from {where}." if kind == "continue" else f"Compacted the conversation, continuing from {where}."


def fill_text(template, **vars):
    """Fill {name} placeholders like compact.mjs fillText(): unknown names and other braces are left as they are."""
    return re.sub(r"\{(\w+)\}", lambda m: str(vars[m.group(1)]) if m.group(1) in vars else m.group(0), str(template))


# Recognising a reply that was cut off at the output limit (llama.cpp answers HTTP 500 with one of these).
CUTOFF_RX = re.compile(r"parse tool call|missing closing quote|unexpected end|invalid string", re.I)
