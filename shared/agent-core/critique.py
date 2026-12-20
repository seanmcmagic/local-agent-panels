"""critique.py: the Python twin of critique.mjs (a friendly peer review of a build by a reviewer model).

Same message, same fixed shape ("What worked" 2-3 points, "Try next" 1-2, "Guide idea" one line), same words
(prompts.json critique_*), same lesson file format, so a critique or a lesson reads the same in every panel.
A lesson is only proven by a rerun of the same prompt with it, looked at beside the run without it; nothing here
writes to the shipped guides.
"""
import json
import os
import random
import re
import string
import time

SECTIONS = [("worked", re.compile(r"^what\s+worked\b", re.I)), ("next", re.compile(r"^try\s+next\b", re.I)),
            ("guide", re.compile(r"^guide\s+idea\b", re.I))]
DEFAULT_SYSTEM = "You are a friendly peer reviewing another model's build."


def _fill(s, **v):
    return re.sub(r"\{(\w+)\}", lambda m: str(v.get(m.group(1), m.group(0))), str(s or ""))


def describe_run(run):
    """(text, missing): what the reviewer is told about the run, and what could not be sent."""
    lines, missing = [], []
    if run.get("prompt"):
        lines += ["Prompt the builder was given:", str(run["prompt"]).strip(), ""]
    else:
        missing.append("the prompt")
    n = run.get("numbers") or {}
    words = [("rounds", "rounds"), ("seconds", "s"), ("tool_calls", "tool calls"), ("errors", "failed tool calls"),
             ("fixes", "fixed"), ("guides_read", "guides read"), ("objects", "objects in the scene")]
    nums = [f"{n[k]} {w}" for k, w in words if n.get(k) is not None]
    if run.get("finished") is not None:
        nums.append("finished" if run["finished"] else "did not finish")
    lines.append("Measured by the panel: " + (", ".join(nums) if nums else "nothing recorded") + ".")
    if run.get("engine"):
        lines.append("Engine: " + run["engine"] + ".")
    if run.get("model"):
        lines.append("Builder model: " + run["model"] + ".")
    steps = run.get("steps") or []
    if steps:
        lines += ["", "Steps (tool calls in order):"]
        lines += [f"{i + 1}. {s['name']}{' (failed)' if s.get('bad') else ''}" for i, s in enumerate(steps[:60])]
        if len(steps) > 60:
            lines.append(f"... and {len(steps) - 60} more")
    else:
        missing.append("the steps (no run log)")
    if run.get("reply"):
        lines += ["", "The builder's final reply:", str(run["reply"])[:1500]]
    if not run.get("images"):
        missing.append("any picture")
    return "\n".join(lines), missing


def build_messages(run, P=None):
    """OpenAI-compatible chat messages for the reviewer; pictures as image_url parts (data URLs)."""
    P = P or {}
    text, missing = describe_run(run)
    note = ("\n\n" + _fill(P.get("critique_missing") or "Not sent to you: {what}. Do not guess about those.",
                           what=", ".join(missing))) if missing else ""
    pics = (run.get("images") or [])[:4]
    intro = _fill(P.get("critique_pictures") or "{n} picture(s) of the result follow, the last one is the final view.",
                  n=len(pics)) if pics else ""
    content = [{"type": "text", "text": text + note + ("\n\n" + intro if intro else "")}]
    content += [{"type": "image_url", "image_url": {"url": u}} for u in pics]
    return [{"role": "system", "content": P.get("critique_system") or DEFAULT_SYSTEM}, {"role": "user", "content": content}]


def parse_critique(text):
    """{worked, next, guide, raw, ok}; ok is False when a section is missing (the panel then shows raw)."""
    out = {"worked": [], "next": [], "guide": "", "raw": str(text or "").strip(), "ok": False}
    cur = None

    def push(k, t):
        if not t:
            return
        if k == "guide":
            out["guide"] = (out["guide"] + " " + t) if out["guide"] else t
        else:
            out[k].append(t)
    for line in out["raw"].splitlines():
        line = re.sub(r"^\s*#+\s*", "", line).replace("**", "").strip()
        if not line:
            continue
        head = next(((k, rx) for k, rx in SECTIONS if rx.match(re.sub(r"[:：]\s*$", "", line))), None)
        if head:
            cur = head[0]
            rest = re.sub(r"^\s*[:：\-–]\s*", "", head[1].sub("", line, count=1)).strip()
            push(cur, rest)
            continue
        if cur:
            push(cur, re.sub(r"^([-*•]|\d+[.)])\s*", "", line))
    out["ok"] = bool(out["worked"] and out["next"] and out["guide"])
    return out


def critique_record(parsed, reviewer=None, where="local", sent=None, at=None):
    rec = {"worked": parsed["worked"][:3], "next": parsed["next"][:2], "guide": parsed["guide"], "ok": parsed["ok"],
           "reviewer": {"model": reviewer or "unknown", "where": where},
           "at": at or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sent": sent}
    if not parsed["ok"]:
        rec["raw"] = parsed["raw"][:4000]
    return rec


def can_prove(lesson_id, before, after):
    """Two runs prove a lesson only when they ran the same prompt and only the later one used it."""
    return bool(lesson_id and before and after and before.get("prompt_id") and before.get("prompt_id") == after.get("prompt_id")
                and after.get("lesson_id") == lesson_id and before.get("lesson_id") != lesson_id)


def with_lesson(prompt, lesson, P=None):
    return str(prompt).rstrip() + "\n\n" + _fill((P or {}).get("critique_lesson_add") or "Lesson to apply in this build: {text}",
                                                 text=lesson["text"])


class LessonStore:
    """Seeds (lessons-seed.json, shipped) merged with the user's own file; the same format as critique.mjs."""

    def __init__(self, path, seed_path):
        self.path, self.seed_path = path, seed_path

    @staticmethod
    def _read(p):
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def _own(self):
        return self._read(self.path) or {"lessons": []}

    def _save(self, own):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump(own, f, indent=1, ensure_ascii=False)

    def list(self, panel=None):
        ok = lambda l: not panel or l.get("panel") in (panel, "all")
        by = {l["id"]: dict(l, seed=True) for l in (self._read(self.seed_path) or {}).get("lessons", []) if ok(l)}
        for l in self._own()["lessons"]:
            by[l["id"]] = dict(by.get(l["id"], {}), **l)
        return [l for l in by.values() if not l.get("removed") and ok(l)]

    def add(self, text, panel, source=""):
        t = str(text or "").strip()[:400]
        if not t:
            return None
        own = self._own()
        lid = "l-" + format(int(time.time() * 1000), "x") + "".join(random.choice(string.ascii_lowercase) for _ in range(3))
        lesson = {"id": lid, "panel": panel, "text": t, "source": str(source)[:200], "status": "proposed",
                  "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        own["lessons"].append(lesson)
        self._save(own)
        return lesson

    def _patch(self, lid, **change):
        own = self._own()
        l = next((x for x in own["lessons"] if x.get("id") == lid), None)
        if l is None:
            l = {"id": lid}
            own["lessons"].append(l)
        l.update(change)
        self._save(own)
        return l

    def prove(self, lid, before, after):
        if not can_prove(lid, before, after):
            return None
        return self._patch(lid, status="proven", proven={"before": before.get("rid"), "after": after.get("rid"),
                                                         "prompt_id": after.get("prompt_id"),
                                                         "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})

    def remove(self, lid):
        return self._patch(lid, removed=True)
