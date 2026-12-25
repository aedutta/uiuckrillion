"""Make the site icons from assets/squirrel.png (48x44 pixel art): the browser tab, Google results and phone home screens.

Google shows a site icon only if it is square and a multiple of 48 px, and browsers ask for /favicon.ico on their own,
so: the squirrel centred on a square, scaled up by whole numbers (nearest neighbour keeps the pixels crisp).

  favicon.ico                  48, 32 and 16 px (repo root, where browsers and Google's crawler look first)
  assets/icon-192.png          192 px, transparent (4x)
  assets/apple-touch-icon.png  180 px on the game's navy, since iOS fills transparency with black (3x)

Usage: python3 scripts/make_icons.py   (Pillow required). Bump the ?v= on the icon links in index.html and test.html after.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
NAVY = (20, 36, 71, 255)   # #142447, the game's dark blue


def squared(img, side):
    """The image centred on a transparent square of `side` px."""
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(img, ((side - img.width) // 2, (side - img.height) // 2), img)
    return out


def main():
    sq = Image.open(ROOT / "assets" / "squirrel.png").convert("RGBA")
    sq = sq.crop(sq.getbbox())                    # trim empty edges so the squirrel fills the icon
    base = squared(sq, max(sq.size) + 2)          # one pixel of air around it
    k = 192 // base.width                         # the biggest whole-number scale that fits 192 px
    big = squared(base.resize((base.width * k, base.width * k), Image.NEAREST), 192)
    big.save(ROOT / "assets" / "icon-192.png")

    # The .ico sizes come from the 192 px one, smoothly scaled: whole-number steps from 48 px art don't reach 32 or 16.
    big.save(ROOT / "favicon.ico", sizes=[(48, 48), (32, 32), (16, 16)])

    touch = Image.new("RGBA", (180, 180), NAVY)
    art = sq.resize((sq.width * 3, sq.height * 3), Image.NEAREST)
    touch.paste(art, ((180 - art.width) // 2, (180 - art.height) // 2), art)
    touch.convert("RGB").save(ROOT / "assets" / "apple-touch-icon.png")
    print("favicon.ico, assets/icon-192.png, assets/apple-touch-icon.png from a", sq.size, "squirrel")


if __name__ == "__main__":
    main()
