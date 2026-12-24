"""Makes assets/share-card.png, the 1200x630 picture chat apps show when someone shares uiuccornillion.com.

The Quad art scaled up with hard pixel edges, the squirrel in the corner, and the title in the game's pixel font.
    python scripts/make_share_card.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'assets'
W, H = 1200, 630

quad = Image.open(A / 'quad.png').convert('RGBA')
scale = W / quad.width                      # 2.5: 480x288 -> 1200x720
big = quad.resize((W, round(quad.height * scale)), Image.NEAREST)
card = big.crop((0, big.height - H, W, big.height))   # keep the ground, trim the top of the sky

squirrel = Image.open(A / 'squirrel.png').convert('RGBA')
sq = squirrel.resize((squirrel.width * 4, squirrel.height * 4), Image.NEAREST)
card.alpha_composite(sq, (W - sq.width - 40, H - sq.height - 30))

# A soft navy band behind the words so they read over the buildings.
band = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(band).rounded_rectangle((150, 34, W - 150, 246), radius=24, fill=(20, 31, 69, 150))
card.alpha_composite(band)

draw = ImageDraw.Draw(card)
title_font = ImageFont.truetype(str(A / 'Jersey10-Regular.ttf'), 132)
sub_font = ImageFont.truetype(str(A / 'VT323-Regular.ttf'), 46)


def centered(text, font, y, fill, shadow=(20, 31, 69, 255), off=6):
    w = draw.textlength(text, font=font)
    x = (W - w) / 2
    draw.text((x + off, y + off), text, font=font, fill=shadow)
    draw.text((x, y), text, font=font, fill=fill)
    return x, w


# "UIUC" in cream, "Cornillion" in Illini orange, like the page header.
full = 'UIUC Cornillion'
w_full = draw.textlength(full, font=title_font)
x0 = (W - w_full) / 2
y0 = 40
for text, x, fill in [('UIUC ', x0, (255, 241, 210, 255)),
                      ('Cornillion', x0 + draw.textlength('UIUC ', font=title_font), (255, 95, 5, 255))]:
    draw.text((x + 6, y0 + 6), text, font=title_font, fill=(20, 31, 69, 255))
    draw.text((x, y0), text, font=title_font, fill=fill)

centered('Think like an Illini. Pick what others miss.', sub_font, 180, (255, 241, 210, 255), off=3)

out = A / 'share-card.png'
card.convert('RGB').save(out, optimize=True)
print(out, card.size, out.stat().st_size // 1024, 'KB')
