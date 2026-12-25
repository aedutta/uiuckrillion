"""Redraw Foellinger Auditorium in the Quad art (assets/quad.png, 480x288 pixel art) as it really looks from the Quad.

The first art drew it as a cream Greek temple: a triangular pediment on eight columns, a tall teal dome. The real
north front (photos on Wikimedia Commons, Category:Foellinger Auditorium) is red brick with cream stone trim:
  - a wide, low ribbed dome of grey-blue metal, with a ring of ornaments and a small lantern on top,
  - a green copper cornice with a row of little palmette ornaments, bigger ones at the corners,
  - a brick attic band with cream panels and round medallions,
  - a plain cream stone entablature (no pediment),
  - six cream columns paired 1-2-2-1, with three tall arched doorways and a square cream panel above each,
  - a brick wing either side with stone corners and two windows, one above the other, and wide steps in front.

What stands in front of it stays: the tree and lamppost on the right, the tree on the left, the big tree overhead.
Where the old, taller dome covered the low sun behind it, the sun and its glow are filled back in from their own
rings, so the sun stays whole. The doorway glass and window panes use the color make_night_art.py lights at night
inside its PORTICO box, so they glow after dark.

Safe to rerun: it only repaints the building's own outline. To change its shape (say, the dome's height), run it
on the art from before the redraw, so nothing of the old shape is left:
  git show 9e479e2^:assets/quad.png > old.png && python scripts/redraw_foellinger_art.py old.png assets/quad.png
Then rebuild the other backgrounds (and the share card: python scripts/make_share_card.py):
  python scripts/redraw_foellinger_art.py && python scripts/make_night_art.py && python scripts/make_snow_art.py
"""
import math
import sys
from collections import Counter
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
dst = sys.argv[2] if len(sys.argv) > 2 else src
im = Image.open(src).convert('RGB')
px = im.load()
W, H = im.size

CX = 390                         # the building is symmetric about this column: x' = 2 * CX - x
L, R = 345, 435                  # outline columns either side of the block
BASE = 206                       # last row (the bottom step)

OUTLINE = (24, 33, 65)
BRICK, BRICK_SHADE, BRICK_DEEP = (166, 74, 56), (148, 64, 50), (110, 48, 40)
STONE_HI, STONE, STONE_SHADE, STONE_DEEP = (244, 224, 188), (228, 204, 166), (196, 164, 134), (150, 118, 106)
COPPER_HI, COPPER, COPPER_SHADE = (140, 200, 172), (92, 160, 138), (58, 116, 104)
DOME_HI, DOME, DOME_SHADE, DOME_RIB = (166, 186, 202), (128, 150, 174), (98, 116, 144), (80, 96, 124)
RING, RING_HI = (98, 112, 132), (152, 166, 180)
GLASS = (81, 39, 65)             # make_night_art.py's GAP: lit warm inside the PORTICO box at night
WOOD = (120, 72, 56)

# ---------- what's in front of the building and what was the old building ----------
TREE = {(99, 39, 72), (184, 55, 44), (236, 83, 33), (255, 147, 39), (133, 56, 69), (136, 57, 70), (221, 98, 52),
        (221, 128, 61), (244, 124, 50), (255, 175, 71), (255, 184, 84), (53, 38, 68)}
LAMP = {(62, 66, 98), (150, 164, 184), (255, 255, 200), (255, 180, 79)}
LAMP_BOX = (426, 180, 437, H)    # the lamppost right of the steps: head, post and base, all drawn in front
OLD = {(39, 66, 90), (55, 64, 87), (64, 112, 118), (72, 51, 76), (56, 43, 69), (81, 39, 65), (173, 80, 71),
       (188, 103, 88), (236, 137, 85), (255, 172, 108), (255, 207, 138), (255, 209, 132), (174, 96, 88), OUTLINE}
ZONE = (340, 104, 446, 212)
inside = lambda b, x, y: b[0] <= x < b[2] and b[1] <= y < b[3]


def in_front(x, y):
    c = px[x, y]
    if c in TREE or c in LAMP:
        return True
    if inside(LAMP_BOX, x, y) and c == OUTLINE:
        return True
    if c == OUTLINE:   # a tree's own outline: next to its leaves
        return any(0 <= x + dx < W and 0 <= y + dy < H and px[x + dx, y + dy] in TREE
                   for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    return False


front = {(x, y) for x in range(ZONE[0], ZONE[2]) for y in range(ZONE[1], ZONE[3]) if in_front(x, y)}

# ---------- the new drawing, on its own layer ----------
art = {}


def put(x, y, c):
    art[(x, y)] = c


def rect(x0, y0, x1, y1, c):     # inclusive
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, c)


def both(x0, y0, x1, y1, c):     # a rect and its mirror image
    rect(x0, y0, x1, y1, c)
    rect(2 * CX - x1, y0, 2 * CX - x0, y1, c)


def brick(x0, y0, x1, y1, base=BRICK, shade=BRICK_SHADE):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, shade if y % 3 == 2 and (x + (y // 3) * 2) % 4 == 0 else base)


# Dome: a low ellipse, ribbed, lit from the left; cut flat at the top for the ring.
D_BASE, D_HW, D_H, D_TOP = 150, 30, 14, 138
for y in range(D_TOP, D_BASE + 1):
    hw = D_HW * math.sqrt(max(0, 1 - ((D_BASE - y) / D_H) ** 2))
    for x in range(CX - int(hw), CX + int(hw) + 1):
        s = (x - CX) / hw if hw else 0
        th = math.asin(max(-1, min(1, s)))
        k = th / math.radians(15)
        edge = abs(x - CX) >= int(hw)
        if edge or y == D_TOP:
            c = OUTLINE
        elif abs(k - round(k)) * math.radians(15) * hw * max(math.cos(th), 0.2) < 0.55 and round(k) != 0:
            c = DOME_RIB
        elif s < -0.45 and D_TOP + 2 <= y <= D_TOP + 7:
            c = DOME_HI
        elif s > 0.5:
            c = DOME_SHADE
        else:
            c = DOME
        put(x, y, c)
# A darker band low on the dome with a row of little round windows.
for x in range(CX - 27, CX + 28):
    if (x, 147) in art and art[(x, 147)] != OUTLINE:
        put(x, 147, DOME_SHADE)
        put(x, 148, DOME_SHADE if (x - CX) % 4 else OUTLINE)
# Ring of ornaments at the top, a small lantern and a finial.
rect(CX - 13, 135, CX + 13, 137, RING)
rect(CX - 13, 135, CX + 13, 135, RING_HI)
rect(CX - 14, 137, CX + 14, 137, OUTLINE)
rect(CX - 14, 134, CX + 14, 134, OUTLINE)
for x in range(CX - 12, CX + 13, 4):
    put(x, 134, RING_HI)
    put(x, 133, OUTLINE)
rect(CX - 14, 135, CX - 14, 136, OUTLINE)
rect(CX + 14, 135, CX + 14, 136, OUTLINE)
rect(CX - 3, 131, CX + 3, 133, RING)
rect(CX - 2, 131, CX + 2, 131, RING_HI)
rect(CX - 3, 130, CX + 3, 130, OUTLINE)
rect(CX - 4, 131, CX - 4, 133, OUTLINE)
rect(CX + 4, 131, CX + 4, 133, OUTLINE)
rect(CX, 128, CX, 129, OUTLINE)

# The block: outline, copper cornice with ornaments, attic, entablature.
rect(L, 150, R, BASE, OUTLINE)
for x in range(L, R + 1):        # copper cornice, overhanging by a pixel
    put(x, 151, COPPER_HI)
    put(x, 152, COPPER)
    put(x, 153, COPPER_SHADE)
for x in range(L + 4, R - 3, 5):   # little palmettes along the top
    put(x, 149, COPPER)
    put(x, 148, OUTLINE)
    put(x - 1, 149, OUTLINE)
    put(x + 1, 149, OUTLINE)
for cx in (L + 1, CX - 31, 2 * CX - (CX - 31), R - 1):   # bigger ones at the corners and either end of the dome
    rect(cx - 1, 146, cx + 1, 149, COPPER)
    put(cx, 146, COPPER_HI)
    put(cx, 147, COPPER_HI)
    rect(cx - 2, 146, cx - 2, 149, OUTLINE)
    rect(cx + 2, 146, cx + 2, 149, OUTLINE)
    rect(cx - 1, 145, cx + 1, 145, OUTLINE)
rect(L + 1, 154, R - 1, 154, BRICK_DEEP)          # shadow under the cornice
brick(L + 1, 155, R - 1, 160)                     # attic


def panel(cx, w):                                 # cream panel with a round medallion, in the attic
    rect(cx - w, 156, cx + w, 159, STONE)
    rect(cx - w, 159, cx + w, 159, STONE_SHADE)
    put(cx, 157, STONE_SHADE)
    put(cx, 158, STONE_SHADE)
    if w >= 3:
        put(cx - 2, 157, STONE_HI)
        put(cx + 2, 157, STONE_HI)


def medallion(cx):
    rect(cx - 1, 157, cx + 1, 158, STONE)
    put(cx, 157, STONE_HI)


BAYS = (372, 390, 408)            # door bays' centers
COLS = ((364, 367), (377, 380), (382, 385), (395, 398), (400, 403), (413, 416))
WING = 354                        # left wing window center; the right one is 2 * CX - 354
for c in BAYS:
    panel(c, 3)
for c in (381, 399):
    medallion(c)
for c in (WING, 2 * CX - WING):
    panel(c, 2)
rect(L, 161, R, 161, STONE_HI)                    # entablature: a ledge, the band, a fine line, a shadow
rect(L + 1, 162, R - 1, 168, STONE)
rect(L + 1, 162, R - 1, 162, STONE_SHADE)
rect(L + 1, 165, R - 1, 165, STONE_SHADE)
for c in (365, 415):                               # small wreaths over the outer columns
    put(c, 166, STONE_DEEP)
    put(c + 1, 167, STONE_DEEP)
    put(c - 1, 167, STONE_DEEP)
rect(L + 1, 168, R - 1, 168, STONE_SHADE)

# Wings: brick with stone corners, a pilaster against the portico, two windows and a stone base.
for side in (0, 1):
    m = (lambda x: x) if side == 0 else (lambda x: 2 * CX - x)
    xa, xb = sorted((m(L + 1), m(363)))
    brick(xa, 169, xb, 201)
    for y in range(169, 202):                       # stone quoins at the outer corner
        q = STONE if (y - 169) % 4 < 2 else STONE_SHADE
        put(m(L + 1), y, q)
        if (y - 169) % 4 < 2:
            put(m(L + 2), y, q)
    for x in (m(362), m(363)):                      # pilaster beside the portico
        rect(x, 169, x, 201, STONE if x == m(362) else STONE_SHADE)
    w = m(WING)
    rect(w - 2, 171, w + 2, 177, STONE)             # upper window: cream frame, dark glass, a sill
    rect(w - 1, 172, w + 1, 176, GLASS)
    rect(w - 3, 178, w + 3, 178, STONE_HI)
    rect(w - 2, 181, w + 2, 182, STONE)             # little carved panel
    put(w, 181, STONE_SHADE)
    rect(w - 2, 185, w + 2, 195, STONE)             # lower window, with a transom bar
    rect(w - 1, 186, w + 1, 194, GLASS)
    rect(w - 1, 189, w + 1, 189, STONE)
    rect(w - 3, 196, w + 3, 196, STONE_HI)
    rect(xa, 198, xb, 201, STONE_SHADE)             # stone base course
    rect(xa, 198, xb, 198, STONE)
    rect(xa, 202, xb, 205, STONE_DEEP)              # plinth beside the steps

# Portico: recessed brick back wall, three bays, six columns.
brick(368, 169, 412, 201, BRICK_SHADE, BRICK_DEEP)
rect(368, 169, 412, 169, BRICK_DEEP)               # shadow under the entablature
for c in BAYS:
    rect(c - 2, 172, c + 2, 176, STONE)             # square panel with a round boss
    rect(c - 1, 173, c + 1, 175, STONE_SHADE)
    put(c, 174, STONE_HI)
    put(c, 179, STONE_HI)                           # keystone
    # Arched doorway: a cream frame, a fanlight, then glass doors with wooden frames.
    for y in range(180, 202):
        for dx in range(-3, 4):
            x = c + dx
            if y < 184:                              # arch: a half circle of radius 3.5 around (c, 184)
                r = math.hypot(dx, 184 - y)
                if r > 3.6:
                    continue
                put(x, y, STONE if r > 2.6 else GLASS)
                continue
            if abs(dx) == 3:
                put(x, y, STONE)
            elif y == 184 or y == 185:
                put(x, y, STONE if y == 185 else GLASS)
            elif dx == 0 or y == 193:
                put(x, y, WOOD)
            else:
                put(x, y, GLASS)
    put(c, 181, STONE)                              # fanlight bar
    put(c, 182, STONE)
for a, b in COLS:
    rect(a - 1, 169, b + 1, 170, STONE_HI)         # capital
    rect(a, 171, b - 1, 199, STONE)
    rect(b, 171, b, 199, STONE_SHADE)
    rect(a, 171, a, 199, STONE_HI)
    rect(a - 1, 200, b + 1, 201, STONE)            # base
    rect(a - 1, 201, b + 1, 201, STONE_SHADE)
# Steps across the front.
for i, y in enumerate(range(202, BASE + 1)):
    x0, x1 = 361 - i // 2, 419 + i // 2
    rect(x0, y, x1, y, STONE_HI if i % 2 == 0 else STONE_SHADE)
rect(361 - 2, BASE, 419 + 2, BASE, STONE_DEEP)

# ---------- the low sun behind it: fill in what the old dome hid ----------
SX, SY, SR = 402, 137, 26        # its center and the reach of its rings (from the visible part)
uncover = {(x, y) for x in range(ZONE[0], ZONE[2]) for y in range(ZONE[1], ZONE[3])
           if (x, y) not in art and (x, y) not in front and px[x, y] in OLD}
visible = {(x, y): px[x, y] for x in range(ZONE[0], ZONE[2]) for y in range(ZONE[1], 160)
           if px[x, y] not in OLD and (x, y) not in front and (x, y) not in art}
by_ring = {}
for (x, y), c in visible.items():
    by_ring.setdefault(round(math.hypot(x - SX, y - SY)), Counter())[c] += 1
row_sky = {y: Counter(px[x, y] for x in range(286, 346)).most_common(1)[0][0] for y in range(160)}
filled = {}
for x, y in uncover:
    m = (2 * SX - x, y)                              # the same spot on the far side of the sun
    r = round(math.hypot(x - SX, y - SY))
    if m in visible and r <= SR:
        filled[(x, y)] = visible[m]
    elif r <= SR and r in by_ring:
        filled[(x, y)] = by_ring[r].most_common(1)[0][0]
    else:
        filled[(x, y)] = row_sky.get(y, px[x, y])

for (x, y), c in filled.items():
    px[x, y] = c
for (x, y), c in art.items():
    if (x, y) not in front:
        px[x, y] = c
im.save(dst)
print('wrote', dst, '| drawn', len(art), 'kept in front', len(front & set(art)), 'sun filled', len(filled))
