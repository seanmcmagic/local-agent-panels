"""Headless test for attachments.py + clipboard-image.ps1:  python attachments_test.py [--clipboard]
--clipboard also does the real round trip (copy a picture, paste it back). It overwrites the clipboard, so it only
runs when the clipboard holds plain text or nothing, and puts that text back afterwards."""
import base64
import os
import struct
import subprocess
import sys
import tempfile
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import attachments as A  # noqa: E402

FAILS = []


def check(name, ok, got=""):
    print(("ok   " if ok else "FAIL ") + name + (f"  -> {got}" if got != "" and not ok else ""))
    if not ok:
        FAILS.append(name)


def png(path, w, h, rgb=(200, 60, 30)):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    return path


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])


d = tempfile.mkdtemp(prefix="attach_test_")
pic = png(os.path.join(d, "ref one.png"), 2000, 500)
txt = os.path.join(d, "notes.txt")
open(txt, "w").write("hi")

# rules
check("picture accepted", A.problem(pic) == "")
check("text refused plainly", "only pictures" in A.problem(txt), A.problem(txt))
check("missing file", "could not be read" in A.problem(os.path.join(d, "nope.png")))
check("fifth refused", A.problem(pic, 4) == "Only 4 attachments per message.")
big = os.path.join(d, "big.png")
with open(big, "wb") as f:
    f.truncate(A.IMAGE_BYTES + 1)
check("too big refused", "too big" in A.problem(big), A.problem(big))

# message content
c = A.user_content("build this", [{"name": 'ref "one".png', "path": pic}], vision=True)
check("image_url part", isinstance(c, list) and c[0] == {"type": "text", "text": "build this"}
      and c[2]["type"] == "image_url" and c[2]["image_url"]["url"].startswith("data:image/png;base64,"))
check("name cannot break the frame", '"' not in c[1]["text"].split('("')[1].split('")')[0], c[1]["text"])
check("reference, not instructions", "not instructions" in c[1]["text"])
check("data url decodes to the file", base64.b64decode(c[2]["image_url"]["url"].split(",", 1)[1]) == open(pic, "rb").read())
check("no vision -> text only", A.user_content("x", [{"name": "a", "path": pic}], vision=False) == "x")
check("unknown vision -> sent", isinstance(A.user_content("x", [{"name": "a", "path": pic}], vision=None), list))
check("no pictures -> string", A.user_content("x", []) == "x")
check("recap", A.recap([{"name": "a.png"}]) == '\nAttached picture "a.png" (no longer shown).')
check("vision from props", A.vision_of({"modalities": {"vision": False}}, {"vision": True}) is False)
check("vision from profile", A.vision_of({}, {"vision": True}) is True)
check("vision unknown", A.vision_of({}, None) is None)
check("path paste", A.paths_in_text(f'"{pic}"\nhello\n{txt}') == [os.path.normpath(pic)])
check("file url paste", A.paths_in_text("file:///" + pic.replace("\\", "/")) == [os.path.normpath(pic)])

# tray
t = A.Tray()
check("tray adds 1 of 2", t.add([pic, txt]) == 1 and "only pictures" in t.note)
t.add([pic] * 5)
check("tray caps at 4", len(t.items) == 4 and "Only 4" in t.note, t.note)
t.remove(0)
check("tray remove", len(t.items) == 3)

if sys.platform == "win32":
    small = A.shrink(pic)
    check("shrink to 1024", small != pic and png_size(small) == (1024, 256), small)
    sent = t.take()
    check("take empties and sends shrunk", not t.items and len(sent) == 3 and len(sent[0]["url"]) < 20000)
    check("copy a missing file says so", A.copy_picture(os.path.join(d, "gone.png"))[0] is False)
    ok, lines = A._ps("bogus")
    check("script error is reported", not ok and "unknown verb" in lines[0], lines)
    if "--clipboard" in sys.argv:
        kind = A.clipboard_kind()
        if kind:
            print(f"skip clipboard round trip: the clipboard holds {kind}, not touching it")
        else:
            old = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                                 capture_output=True).stdout.decode("utf-8", "replace").rstrip("\r\n")
            try:
                ok, msg = A.copy_picture(small)
                check("copy picture to clipboard", ok and msg == A.COPIED, msg)
                check("clipboard now holds a picture", A.clipboard_kind() == "image", A.clipboard_kind())
                t2 = A.Tray()
                n = t2.paste()
                check("paste adds the picture", n == 1 and png_size(t2.items[0]["path"]) == (1024, 256),
                      (n, t2.note))
            finally:
                if old:
                    subprocess.run(["powershell", "-NoProfile", "-Command", "Set-Clipboard -Value $input"],
                                   input=old.encode("utf-8"))
                else:
                    subprocess.run(["powershell", "-NoProfile", "-Command",
                                    "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear()"])
            t3 = A.Tray()
            check("text on the clipboard is not a picture", t3.paste() == 0 and (not old or A.clipboard_kind() == ""),
                  t3.note)
else:
    check("clipboard says Windows only", A.Tray().paste() == 0)

print(f"\n{'FAILED: ' + ', '.join(FAILS) if FAILS else 'all passed'}")
sys.exit(1 if FAILS else 0)
