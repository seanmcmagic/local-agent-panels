"""Render the PrimeIcons glyphs the panel uses into coloured PNGs for Blender's preview icons.

Blender's UI can't use an icon font, and preview icons are never tinted, so every colour is its own PNG.
Run with any Python that has Pillow:  python render_icons.py [path/to/primeicons.ttf]
Writes into ../mcp_panel_local/icons/.
"""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "mcp_panel_local", "icons")
TTF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    HERE, "..", "..", "..", "unreal", "LocalAgentPanel", "Resources", "Fonts", "primeicons.ttf")
S = 64  # rendered size; Blender scales it to the icon size

# panel-look-spec_2026-12-18.md palette
ACCENT, INK, MUTED = "#86b4f3", "#e4e4e7", "#b4b4b5"
OK, ERR, WARN = "#65c5a2", "#f58181", "#f7be6c"

CP = {
    "send": 0xE9CA, "stop-circle": 0xE9D2, "plus": 0xE90D, "cog": 0xE94A, "angle-down": 0xE930,
    "check": 0xE909, "exclamation-triangle": 0xE922, "sparkles": 0xEA31, "arrow-up-right": 0xE9D4,
    "list": 0xE967, "eye": 0xE966, "info-circle": 0xE924, "palette": 0xE995, "video": 0xE962,
    "sun": 0xE9C8, "plus-circle": 0xE90E, "bolt": 0xE9DB, "circle-fill": 0xE9DD, "code": 0xE9E7,
    "box": 0xE9D9, "circle": 0xE9DC, "link": 0xE9C1, "refresh": 0xE938, "play": 0xE9B3, "external-link": 0xE93C,
    "share-alt": 0xE97A, "check-square": 0xE98C, "stop-square": 0xE9D1,
}

# (file name, glyph, colour, glyph scale)
ICONS = [
    ("send", "send", "#ffffff", 0.78), ("stop", "stop-circle", "#ffffff", 0.82),
    ("plus", "plus", INK, 0.72), ("cog", "cog", MUTED, 0.78), ("angle-down", "angle-down", MUTED, 0.72),
    ("check", "check", OK, 0.72), ("error", "exclamation-triangle", ERR, 0.78),
    ("warn", "exclamation-triangle", WARN, 0.78), ("sparkles", "sparkles", ACCENT, 0.86),
    ("arrow", "arrow-up-right", MUTED, 0.62),
    ("dot-ok", "circle-fill", OK, 0.42), ("dot-err", "circle-fill", ERR, 0.42),
    ("dot-wait", "circle-fill", WARN, 0.42),
    ("radio-on", "circle-fill", ACCENT, 0.5), ("radio-off", "circle", MUTED, 0.62),
    # first-run "Connect a model" screen
    ("link", "link", ACCENT, 0.86), ("refresh", "refresh", "#ffffff", 0.72), ("play", "play", INK, 0.72),
    ("external-link", "external-link", ACCENT, 0.66),
    # "Share this build"
    ("share", "share-alt", ACCENT, 0.74), ("box-on", "check-square", ACCENT, 0.78), ("box-off", "stop-square", MUTED, 0.78),
]
# tool / action icons: accent for cards and activity rows, ink for the composer's icon buttons
for name in ("list", "eye", "info-circle", "palette", "video", "sun", "plus-circle", "bolt", "code", "box"):
    ICONS.append((f"a-{name}", name, ACCENT, 0.78))
    ICONS.append((f"i-{name}", name, INK, 0.78))


def glyph(name, colour, scale):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    font = ImageFont.truetype(TTF, int(S * scale))
    d = ImageDraw.Draw(img)
    ch = chr(CP[name])
    l, t, r, b = d.textbbox((0, 0), ch, font=font)
    d.text(((S - (r - l)) / 2 - l, (S - (b - t)) / 2 - t), ch, font=font, fill=colour)
    return img


def ring(pct):
    """Context ring: 18 px box, r 7, stroke 2 in the spec -> scaled to S. Track muted 35%, accent arc from 12 o'clock."""
    k = 4  # supersample
    big = S * k
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = big * 7 / 18
    w = int(big * 2 / 18 * 1.25)
    box = [big / 2 - r, big / 2 - r, big / 2 + r, big / 2 + r]
    track = tuple(int(MUTED[i:i + 2], 16) for i in (1, 3, 5)) + (int(255 * 0.35),)
    d.ellipse(box, outline=track, width=w)
    if pct > 0:
        acc = tuple(int(ACCENT[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
        d.arc(box, -90, -90 + 360 * pct / 100, fill=acc, width=w)
        # round caps
        for ang in (-90, -90 + 360 * pct / 100):
            a = math.radians(ang)
            cx, cy = big / 2 + (r - w / 2) * math.cos(a), big / 2 + (r - w / 2) * math.sin(a)
            d.ellipse([cx - w / 2, cy - w / 2, cx + w / 2, cy + w / 2], fill=acc)
    return img.resize((S, S), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    for fname, g, colour, scale in ICONS:
        glyph(g, colour, scale).save(os.path.join(OUT, fname + ".png"))
    for p in range(0, 101, 10):
        ring(p).save(os.path.join(OUT, f"ring-{p:03d}.png"))
    print("wrote", len(ICONS) + 11, "icons to", os.path.normpath(OUT))


if __name__ == "__main__":
    main()
