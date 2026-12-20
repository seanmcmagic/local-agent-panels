"""'Share this build' card folders for the Python panels (Blender, Unreal). Standard library only.
The JS twin is share-card.mjs (three.js); keep them in step. Format: gallery/FORMAT.md.

- build_card(inp, date, secrets, words): the card from an allow-list of fields, scrubbed.
- run_numbers(calls, seconds, rounds): rounds, seconds, tool calls, errors, fixes, guides read.
- scrub(text, secrets, words) / leaks(obj, words, secrets): paths, keys and private words; leaks() == [] is clean.
- write_card(parent, card, files, words, secrets): writes the folder, or refuses with the leaks it found.
"""
import datetime
import getpass
import json
import os
import re
import socket

FORMAT = "local-agent-panels/build-card@1"
HERE = os.path.dirname(os.path.abspath(__file__))

KEY_RES = [r"sk-ant-[A-Za-z0-9_-]{10,}", r"sk-(?:proj-)?[A-Za-z0-9_-]{16,}", r"\bAIza[0-9A-Za-z_-]{20,}", r"\bhf_[A-Za-z0-9]{20,}",
           r"\bgh[pousr]_[A-Za-z0-9]{20,}", r"\bxai-[A-Za-z0-9]{20,}", r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{12,}"]
KEY_FIELD = r'(?i)("?(?:api[_-]?key|authorization|x-api-key|token|secret|password)"?\s*[:=]\s*)"[^"]{6,}"'
PATH_RES = [r"\b[A-Za-z]:[\\/][^\s\"'<>|*?]+", r"(?<![\w.])/(?:Users|home|root|mnt|Volumes|var|tmp)/[^\s\"')]+", r"\\\\[A-Za-z0-9._-]+\\[^\s\"']+"]


def private_words(core_dir=HERE):
    """The user name, home folder and host name, plus providers.local.json's share_private list."""
    w = [getpass.getuser(), socket.gethostname(), os.path.expanduser("~")]
    try:
        with open(os.path.join(core_dir, "providers.local.json"), encoding="utf-8") as f:
            w += json.load(f).get("share_private") or []
    except (OSError, ValueError):
        pass
    return [x for x in w if x and len(str(x)) >= 3]


def scrub(text, secrets=(), words=()):
    s = str(text if text is not None else "")
    for k in secrets:
        if k and len(str(k)) >= 6:
            s = s.replace(str(k), "<key>")
    for r in KEY_RES:
        s = re.sub(r, "<key>", s)
    s = re.sub(KEY_FIELD, lambda m: m.group(1) + '"<key>"', s)
    for r in PATH_RES:
        s = re.sub(r, "<path>", s)
    for w in sorted(words, key=lambda x: -len(str(x))):
        s = re.sub(re.escape(str(w)), "<name>", s, flags=re.I)
    return s


def leaks(obj, words=(), secrets=()):
    text = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
    out = []
    for k in secrets:
        if k and len(str(k)) >= 6 and str(k) in text:
            out.append("a saved API key")
    for r in KEY_RES + [KEY_FIELD] + PATH_RES:
        for m in re.finditer(r, text):
            out.append("looks like a key or path: " + m.group(0)[:12] + "...")
    low = text.lower()
    for w in words:
        if str(w).lower() in low or json.dumps(str(w))[1:-1].lower() in low:
            out.append("a private word (" + str(w)[:2] + "...)")
    return sorted(set(out))


def run_numbers(calls, seconds=None, rounds=None, guide_tools=("skill", "guide", "docs")):
    """calls: [{name, ok}] for one run, ok False for a call that failed. A fix is a failed call redone later without error."""
    failed = [i for i, c in enumerate(calls) if c.get("ok") is False]
    fixes = sum(1 for i in failed if any(c.get("name") == calls[i].get("name") and c.get("ok") is not False for c in calls[i + 1:]))
    return {"rounds": rounds, "seconds": round(seconds) if seconds is not None else None, "tool_calls": len(calls),
            "errors": len(failed), "fixes": fixes, "guides_read": sum(1 for c in calls if c.get("name") in guide_tools)}


def _num(v):
    try:
        return float(v) if v is not None and v != "" and not isinstance(v, bool) else None
    except (TypeError, ValueError):
        return None


def _int(v):
    n = _num(v)
    return int(n) if n is not None and n == int(n) else n


def _pick(d, keys):
    return {k: d[k] for k in keys if d.get(k) is not None and d.get(k) != ""}


def _s(v, n=200):
    return None if v is None else str(v)[:n]


def critique_field(c):
    """The allow-listed part of a critique: its three parts (or its raw reply when it had no shape) and the reviewer."""
    lst = lambda a, n: [x for x in (_s(t, 300) for t in (a if isinstance(a, list) else [])[:n]) if x]
    r = c.get("reviewer") or {}
    return _pick({"worked": lst(c.get("worked"), 3), "next": lst(c.get("next"), 2), "guide": _s(c.get("guide"), 300),
                  "raw": None if c.get("ok") else _s(c.get("raw"), 1500),
                  "reviewer": {"model": _s(r.get("model"), 80) or "unknown", "where": "cloud" if r.get("where") == "cloud" else "local"},
                  "date": _s(c.get("at"), 10)}, ["worked", "next", "guide", "raw", "reviewer", "date"])


def build_card(inp, date=None, secrets=(), words=()):
    """Only these fields get in, each trimmed and type-checked; hardware only for local runs."""
    date = date or datetime.date.today()
    m = inp.get("model") or {}
    where = "cloud" if m.get("where") == "cloud" else "local"
    st = m.get("settings") or {}
    nums = {k: _int(v) for k, v in (inp.get("numbers") or {}).items()}
    card = {
        "format": FORMAT,
        "title": _s(inp.get("title"), 80) or "Untitled build",
        "prompt": _s(inp.get("prompt"), 4000) or "",
        "date": date.isoformat()[:10],
        "engine": {"name": _s((inp.get("engine") or {}).get("name"), 40), "version": _s((inp.get("engine") or {}).get("version"), 40)},
        "panel": {"name": _s((inp.get("panel") or {}).get("name"), 40), "version": _s((inp.get("panel") or {}).get("version"), 20)},
        "model": {"name": _s(m.get("name"), 80) or "unknown model", "where": where, "provider": _s(m.get("provider"), 40),
                  "settings": _pick({"context": _int(st.get("context")), "thinking": st.get("thinking") if isinstance(st.get("thinking"), bool) else None,
                                     "temperature": _num(st.get("temperature")), "preset": _s(st.get("preset"), 20), "reasoning": _s(st.get("reasoning"), 20)},
                                    ["context", "thinking", "temperature", "preset", "reasoning"])},
        "numbers": dict(_pick(nums, ["rounds", "seconds", "tool_calls", "errors", "fixes", "guides_read"]),
                        **({"objects": _int(inp["objects"])} if _num(inp.get("objects")) is not None else {})),
    }
    hw = inp.get("hardware")
    if where == "local" and hw:
        card["hardware"] = _pick({"gpu": _s(hw.get("gpu"), 60), "vram_gb": _int(hw.get("vram_gb")), "ram_gb": _int(hw.get("ram_gb"))}, ["gpu", "vram_gb", "ram_gb"])
    card["credits"] = [_pick({"what": _s(c.get("what"), 120), "license": _s(c.get("license"), 40), "source": _s(c.get("source"), 200)}, ["what", "license", "source"])
                       for c in (inp.get("credits") or [])[:30]]
    if inp.get("notes"):
        card["notes"] = _s(inp["notes"], 400)
    if inp.get("critique"):   # a critique by a reviewer model (critique.py), only when the user ticks it in
        card["critique"] = critique_field(inp["critique"])
    f = inp.get("files") or {}
    card["files"] = _pick({"picture": f.get("picture") or "picture.jpg", "clip": f.get("clip"), "run_log": f.get("run_log")}, ["picture", "clip", "run_log"])
    card["approved"] = False
    jw = [json.dumps(str(w))[1:-1] for w in words]
    return json.loads(scrub(json.dumps(card, ensure_ascii=False), secrets, jw))


def slug(s):
    return (re.sub(r"[^a-z0-9]+", "-", str(s or "build").lower()).strip("-")[:48]) or "build"


def write_card(parent, card, files, words=(), secrets=()):
    """files: {'picture.jpg': bytes, 'run-log.json': obj or None}. Returns {'ok', 'dir', 'name'} or {'ok': False, 'leaks'}."""
    found = leaks([card, files.get("run-log.json")], words, secrets)
    if found:
        return {"ok": False, "leaks": found}
    name = f"{card['date']}-{slug((card.get('engine') or {}).get('name'))}-{slug(card.get('title'))}"
    d, i = os.path.join(parent, name), 2
    while os.path.exists(d):
        d, i = os.path.join(parent, f"{name}-{i}"), i + 1
    os.makedirs(d)
    with open(os.path.join(d, "card.json"), "w", encoding="utf-8") as fh:
        json.dump(card, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    for fn, v in files.items():
        if v is None:
            continue
        with open(os.path.join(d, fn), "wb") as fh:
            fh.write(v if isinstance(v, (bytes, bytearray)) else json.dumps(v, indent=1, ensure_ascii=False).encode("utf-8"))
    return {"ok": True, "dir": d, "name": os.path.basename(d)}
