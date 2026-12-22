"""One-off pixel edits to assets/quad.png (480x288 pixel art), kept so the change is reproducible.

1. Altgeld Hall: replace the flag and battlements on the tower with the real building's steep
   red pyramid roof and finial (see the Wikipedia photo of Altgeld Hall). The roof is drawn
   only over sky, so the tree in front still overlaps it.
2. The lamppost at the right edge of the path stood on the sidewalk. Erase it (copying nearby
   texture over it) and redraw the same lamp on the grass left of the path.

Usage: python scripts/fix_quad_art.py [in.png] [out.png]   (defaults: assets/quad.png in place)
"""
import sys
from collections import Counter
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
dst = sys.argv[2] if len(sys.argv) > 2 else src
im = Image.open(src).convert('RGB')
orig = im.copy()
px, op = im.load(), orig.load()
W, H = im.size

# ---------- 1. Altgeld roof ----------
# Colors that belong to the sky (gradient, clouds, stars), sampled from open sky right of the tower.
SKY = {op[x, y] for x in range(140, 300) for y in range(0, 120)}
# Background color for each row: the most common sky color in that row.
row_sky = {y: Counter(op[x, y] for x in range(140, 300)).most_common(1)[0][0] for y in range(0, 120)}

# Clear the flag, its pole and the battlements/pinnacles above the roof line (non-sky pixels).
FLAG = (83, 81, 98, 90)      # x0, y0, x1, y1 inclusive
POLE_X, POLE_Y = 83, (81, 99)
for y in range(FLAG[1], FLAG[3] + 1):
    for x in range(FLAG[0], FLAG[2] + 1):
        if op[x, y] not in SKY:
            px[x, y] = row_sky[y]
for y in range(POLE_Y[0], POLE_Y[1] + 1):
    left = op[POLE_X - 1, y]
    px[POLE_X, y] = left if left not in SKY else row_sky[y]   # pole crossed the tree lower down
for y in range(93, 104):                                      # battlements + right pinnacle caps
    for x in range(86, 106):
        if op[x, y] not in SKY:
            px[x, y] = row_sky[y]

def is_background(x, y):
    """True where the roof may paint: sky, or tower top we just cleared."""
    c = px[x, y]
    return c in SKY or c == row_sky.get(y)

APEX = (84, 58)
BASE_Y, LEFT, RIGHT = 104, 63, 105
OUT = (0x63, 0x27, 0x48)       # plum outline used across the art
LIT = (0xd2, 0x4f, 0x34)       # terracotta, sunlit face
MID = (0xb8, 0x37, 0x2c)
SHADE = (0x85, 0x38, 0x45)
TILE = (0x9b, 0x30, 0x30)
TRIM = (0xff, 0xbc, 0x79)
NAVY = (0x18, 0x21, 0x41)

def roof_span(y):
    t = (y - APEX[1]) / (BASE_Y - APEX[1])
    return APEX[0] - t * (APEX[0] - LEFT), APEX[0] + t * (RIGHT - APEX[0])

for y in range(APEX[1], BASE_Y + 1):
    a, b = roof_span(y)
    xa, xb = round(a), round(b)
    for x in range(xa, xb + 1):
        if not is_background(x, y) and not (y >= 93 and 86 <= x <= 105):
            continue                      # tree in front: leave it
        if x in (xa, xb) or y == APEX[1]:
            c = OUT
        elif y >= BASE_Y - 1:
            c = TRIM if y == BASE_Y - 1 else OUT
        elif x == APEX[0]:
            c = OUT                       # hip line between the two faces
        elif x < APEX[0]:
            c = TILE if (y - APEX[1]) % 4 == 3 else LIT
        else:
            c = SHADE if (y - APEX[1]) % 4 == 3 else MID
        px[x, y] = c
# Two small dormers like the real roof's lucarnes.
for cx in (77, 92):
    for dy, half in enumerate([0, 1, 2, 2, 2]):
        y = 88 + dy
        for x in range(cx - half, cx + half + 1):
            if is_background(x, y) or px[x, y] in (LIT, MID, TILE, SHADE, OUT):
                px[x, y] = OUT if abs(x - cx) == half or dy == 0 else (0xff, 0xd1, 0x84) if dy >= 2 and x == cx else SHADE
# Finial.
for y in range(52, APEX[1]):
    if is_background(APEX[0], y):
        px[APEX[0], y] = NAVY
for x in (APEX[0] - 1, APEX[0] + 1):
    if is_background(x, 54):
        px[x, 54] = NAVY

# ---------- 2. Move the lamppost off the sidewalk ----------
# Lamp pixels (from a dump of the original): cap, head with glow, post, base.
lamp = set()
lamp |= {(x, y) for y in range(166, 169) for x in range(347, 350)}
lamp |= {(x, y) for y in range(169, 181) for x in range(344, 353)}
lamp |= {(x, y) for y in range(170, 175) for x in (342, 343, 353) if op[x, y] == (0xff, 0x93, 0x27)}
lamp |= {(x, y) for y in range(181, 213) for x in range(347, 350)}
lamp |= {(x, y) for y in range(213, 217) for x in range(345, 352)}
sprite = {(x, y): op[x, y] for (x, y) in lamp}

# Erase: copy texture from beside the lamp (tree to the left above the grass, path to the right below).
for (x, y) in sorted(lamp):
    if y <= 180:
        px[x, y] = op[x - 12, y]
    elif y <= 211:
        px[x, y] = op[x - 3, y]
    else:
        px[x, y] = op[x + 7, y]

# Redraw on the grass left of the path, in front of the small tree.
DX = -25
for (x, y), c in sprite.items():
    px[x + DX, y] = c

im.save(dst)
print('wrote', dst)
