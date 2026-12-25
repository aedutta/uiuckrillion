"""Make the site icons from the Cornillion: the glowing orange ear (the 12x12 'corn' pixel art in icons.js), for the
browser tab, Google results and phone home screens.

Google shows a site icon only if it is square and a multiple of 48 px, and browsers ask for /favicon.ico on their own.
Every size is drawn from the 12x12 art at a whole-number scale (nearest neighbour keeps the pixels crisp), centred:

  favicon.ico                  16 (1x), 32 (2x) and 48 px (3x), transparent; the 48 px one with the orange glow
  assets/icon-192.png          192 px (14x), transparent, with the glow
  assets/apple-touch-icon.png  180 px (12x) on the game's navy, since iOS fills transparency with black, with the glow

Usage: python3 scripts/make_icons.py   (Pillow required). Bump the ?v= on the icon links in index.html and test.html after.
"""
import re
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
NAVY = (20, 36, 71, 255)    # #142447, the game's dark blue
GLOW = (255, 138, 77)       # #ff8a4d, the corn's glow in style.css (svg.px-corn)


def corn_art():
    """The 'corn' rows and the palette, read from icons.js so the icon always matches the game's corn."""
    src = (ROOT / "icons.js").read_text(encoding="utf-8")
    pal = {k: v for k, v in re.findall(r"^\s*(\w): '(#[0-9a-fA-F]{6})'", src, re.M)}
    block = re.search(r"\bcorn: \[(.*?)\]", src, re.S).group(1)
    rows = re.findall(r"'([^']+)'", block)
    img = Image.new("RGBA", (len(rows[0]), len(rows)), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                h = pal[ch]
                img.putpixel((x, y), (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255))
    return img


def icon(art, side, scale, glow=0, bg=None):
    """The art at `scale`, centred on a `side` px square (transparent, or `bg`), with an orange glow `glow` px wide."""
    big = art.resize((art.width * scale, art.height * scale), Image.NEAREST)
    out = Image.new("RGBA", (side, side), bg or (0, 0, 0, 0))
    at = ((side - big.width) // 2, (side - big.height) // 2)
    if glow:
        mask = Image.new("L", (side, side), 0)
        mask.paste(big.getchannel("A"), at)
        halo = mask.filter(ImageFilter.MaxFilter(glow // 2 * 2 + 1)).filter(ImageFilter.GaussianBlur(glow))
        halo = halo.point(lambda a: int(a * 0.75))
        out.alpha_composite(Image.merge("RGBA", (*(Image.new("L", (side, side), c) for c in GLOW), halo)))
    out.alpha_composite(big, at)
    return out


def main():
    art = corn_art()
    icon(art, 192, 14, glow=8).save(ROOT / "assets" / "icon-192.png")
    ico = [icon(art, 48, 3, glow=3), icon(art, 32, 2), icon(art, 16, 1)]
    ico[0].save(ROOT / "favicon.ico", sizes=[(48, 48), (32, 32), (16, 16)], append_images=ico[1:])
    icon(art, 180, 12, glow=10, bg=NAVY).convert("RGB").save(ROOT / "assets" / "apple-touch-icon.png")
    print("favicon.ico, assets/icon-192.png, assets/apple-touch-icon.png from the", art.size, "Cornillion")


if __name__ == "__main__":
    main()
