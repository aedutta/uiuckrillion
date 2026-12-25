"""Redraw Foellinger Auditorium in the Quad art (assets/quad.png, 480x288 pixel art) as it really looks from the Quad.

The first art drew it as a big cream Greek temple: a triangular pediment on eight columns, a tall teal dome, as tall
as the Illini Union. The real north front (photos on Wikimedia Commons, Category:Foellinger Auditorium) is red brick
with cream stone trim, and smaller than the Union across the Quad:
  - a wide, low ribbed dome of grey-blue metal, with a ring of ornaments and a small lantern on top,
  - a green copper cornice with a row of little palmette ornaments, bigger ones at the corners,
  - a brick attic band with cream panels and round medallions,
  - a plain cream stone entablature (no pediment),
  - six cream columns paired 1-2-2-1, with three tall arched doorways and a square cream panel above each,
  - a brick wing either side with stone corners and two windows, one above the other, and wide steps in front.
Its top stays below the Union's roof ridge and its cornice near the Union's eaves.

What stands in front of it stays: the tree and lamppost on the right, the tree on the left, the big tree overhead.
Where the old, bigger building stood, what was behind it is filled back in: the far tree line (copied from the open
stretch of it between the Union and Foellinger) and the low sun with its glow (from its own rings). The doorway glass
and window panes use the color make_night_art.py lights at night inside its PORTICO box, so they glow after dark.

It always starts from the art as it was before the redraw (from git, commit 9e479e2^), so changing the shape here
and rerunning leaves nothing of an earlier shape behind. Then rebuild the other backgrounds and the share card:
  python scripts/redraw_foellinger_art.py && python scripts/make_night_art.py && python scripts/make_snow_art.py
  python scripts/make_share_card.py
"""
import io
import math
import subprocess
import sys
from collections import Counter
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BEFORE = '9e479e2^:assets/quad.png'    # the art with the old temple-style Foellinger
dst = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / 'assets' / 'quad.png')
im = Image.open(io.BytesIO(subprocess.run(['git', 'show', BEFORE], cwd=ROOT, capture_output=True, check=True).stdout))
im = im.convert('RGB')
px = im.load()
W, H = im.size

CX = 390                         # the building is symmetric about this column: x' = 2 * CX - x
L, R = 358, 422                  # outline columns either side of the block
BASE = 206                       # last row (the bottom step)
m = lambda x: 2 * CX - x         # mirror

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


def brick(x0, y0, x1, y1, base=BRICK, shade=BRICK_SHADE):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, shade if y % 3 == 2 and (x + (y // 3) * 2) % 4 == 0 else base)


# Rows, top to bottom.
TOP_ORN, CORNICE, ATTIC, LEDGE, FRIEZE, PORTICO_TOP, STEPS = 166, 168, 172, 176, 177, 181, 203

# Dome: a low ellipse, ribbed, lit from the left; cut flat at the top for the ring.
D_BASE, D_HW, D_H, D_TOP = 167, 21, 11, 158
for y in range(D_TOP, D_BASE + 1):
    hw = D_HW * math.sqrt(max(0, 1 - ((D_BASE - y) / D_H) ** 2))
    for x in range(CX - int(hw), CX + int(hw) + 1):
        s = (x - CX) / hw if hw else 0
        th = math.asin(max(-1, min(1, s)))
        k = th / math.radians(18)
        if abs(x - CX) >= int(hw) or y == D_TOP:
            c = OUTLINE
        elif abs(k - round(k)) * math.radians(18) * hw * max(math.cos(th), 0.2) < 0.55 and round(k) != 0:
            c = DOME_RIB
        elif s < -0.45 and D_TOP + 2 <= y <= D_TOP + 5:
            c = DOME_HI
        elif s > 0.5:
            c = DOME_SHADE
        else:
            c = DOME
        put(x, y, c)
for x in range(CX - 19, CX + 20):   # a darker band low on the dome with a row of little round windows
    if art.get((x, 165)) not in (None, OUTLINE):
        put(x, 165, DOME_SHADE if (x - CX) % 3 else OUTLINE)
# Ring of ornaments at the top, a small lantern and a finial.
rect(CX - 10, 155, CX + 10, 157, RING)
rect(CX - 10, 155, CX + 10, 155, RING_HI)
rect(CX - 11, 154, CX + 11, 154, OUTLINE)
rect(CX - 11, 157, CX + 11, 157, OUTLINE)
rect(CX - 11, 155, CX - 11, 156, OUTLINE)
rect(CX + 11, 155, CX + 11, 156, OUTLINE)
for x in range(CX - 9, CX + 10, 3):
    put(x, 153, OUTLINE)
rect(CX - 2, 151, CX + 2, 153, RING)
rect(CX - 1, 151, CX + 1, 151, RING_HI)
rect(CX - 2, 150, CX + 2, 150, OUTLINE)
rect(CX - 3, 151, CX - 3, 153, OUTLINE)
rect(CX + 3, 151, CX + 3, 153, OUTLINE)
put(CX, 149, OUTLINE)

# The block: outline, copper cornice with ornaments, attic, entablature.
rect(L, CORNICE - 1, R, BASE, OUTLINE)
for x in range(L, R + 1):        # copper cornice, overhanging by a pixel
    put(x, CORNICE, COPPER_HI)
    put(x, CORNICE + 1, COPPER)
    put(x, CORNICE + 2, COPPER_SHADE)
for x in range(L + 3, R - 2, 4):   # little palmettes along the top
    put(x, TOP_ORN, OUTLINE)
for cx in (L + 1, CX - 22, m(CX - 22), R - 1):   # bigger ones at the corners and either end of the dome
    rect(cx - 1, TOP_ORN - 1, cx + 1, CORNICE - 1, OUTLINE)
    put(cx, TOP_ORN, COPPER_HI)
    put(cx, TOP_ORN + 1, COPPER)
rect(L + 1, CORNICE + 3, R - 1, CORNICE + 3, BRICK_DEEP)    # shadow under the cornice
brick(L + 1, ATTIC, R - 1, LEDGE - 1)                       # attic

BAYS = (376, 390, 404)            # door bays' centers
COLS = ((370, 372), (380, 382), (384, 386), (394, 396), (398, 400), (408, 410))
WING = 364                        # left wing window center; the right one is its mirror
for c in BAYS:                    # attic: cream panels over the bays, medallions over the column pairs and wings
    rect(c - 2, ATTIC + 1, c + 2, ATTIC + 2, STONE)
    put(c, ATTIC + 1, STONE_SHADE)
for c in (383, 397, WING, m(WING)):
    put(c, ATTIC + 1, STONE)
    put(c, ATTIC + 2, STONE_SHADE)
rect(L, LEDGE, R, LEDGE, STONE_HI)                         # entablature: a ledge, the band, a line, a shadow
rect(L + 1, FRIEZE, R - 1, PORTICO_TOP - 1, STONE)
rect(L + 1, FRIEZE, R - 1, FRIEZE, STONE_SHADE)
rect(L + 1, PORTICO_TOP - 1, R - 1, PORTICO_TOP - 1, STONE_SHADE)

# Wings: brick with stone corners, a pilaster against the portico, two windows and a stone base.
for side in (0, 1):
    f = (lambda x: x) if side == 0 else m
    xa, xb = sorted((f(L + 1), f(369)))
    brick(xa, PORTICO_TOP, xb, 202)
    for y in range(PORTICO_TOP, 200):                # stone quoins at the outer corner
        if (y - PORTICO_TOP) % 3 < 2:
            put(f(L + 1), y, STONE if (y - PORTICO_TOP) % 3 == 0 else STONE_SHADE)
    rect(f(368), PORTICO_TOP, f(368), 199, STONE)   # pilaster beside the portico
    rect(f(369), PORTICO_TOP, f(369), 199, STONE_SHADE)
    w = f(WING)
    rect(w - 2, 183, w + 2, 187, STONE)              # upper window: cream frame, dark glass, a sill
    rect(w - 1, 184, w + 1, 186, GLASS)
    rect(w - 2, 188, w + 2, 188, STONE_HI)
    rect(w - 2, 191, w + 2, 197, STONE)              # lower window
    rect(w - 1, 192, w + 1, 196, GLASS)
    rect(w - 2, 198, w + 2, 198, STONE_HI)
    rect(xa, 200, xb, 202, STONE_SHADE)              # stone base course
    rect(xa, 200, xb, 200, STONE)
    rect(xa, STEPS, xb, BASE - 1, STONE_DEEP)        # plinth beside the steps

# Portico: recessed brick back wall, three bays, six columns.
brick(373, PORTICO_TOP, 407, 202, BRICK_SHADE, BRICK_DEEP)
rect(373, PORTICO_TOP, 407, PORTICO_TOP, BRICK_DEEP)   # shadow under the entablature
for c in BAYS:
    rect(c - 1, 183, c + 1, 185, STONE)             # square panel with a boss
    put(c, 184, STONE_SHADE)
    put(c, 187, STONE_HI)                           # keystone
    for y in range(188, 203):                       # arched doorway: cream frame, fanlight, glass doors
        for dx in range(-2, 3):
            x = c + dx
            if y < 190:                              # the arch: a half circle of radius 2.5 around (c, 190)
                r = math.hypot(dx, 190 - y)
                if r <= 2.6:
                    put(x, y, STONE if r > 1.6 else GLASS)
            elif abs(dx) == 2:
                put(x, y, STONE)
            elif y == 190:
                put(x, y, STONE)
            elif dx == 0:
                put(x, y, WOOD)
            else:
                put(x, y, GLASS)
for a, b in COLS:
    rect(a - 1, PORTICO_TOP, b + 1, PORTICO_TOP, STONE_HI)   # capital
    rect(a, PORTICO_TOP + 1, b, 200, STONE)
    rect(a, PORTICO_TOP + 1, a, 200, STONE_HI)
    rect(b, PORTICO_TOP + 1, b, 200, STONE_SHADE)
    rect(a - 1, 201, b + 1, 202, STONE)            # base
    rect(a - 1, 202, b + 1, 202, STONE_SHADE)
for i, y in enumerate(range(STEPS, BASE + 1)):   # steps across the front
    rect(367 - i // 2, y, m(367 - i // 2), y, STONE_HI if i % 2 == 0 else STONE_SHADE)
rect(365, BASE, m(365), BASE, STONE_DEEP)

# ---------- fill in what the old, bigger building hid, and set the sun lower behind the smaller dome ----------
light_warm = lambda c: c[0] >= 230 and 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] >= 175
# Plain sky, row by row: the most common light, warm color in the open sky between the Union and Foellinger
# (high up, where the sky is still blue, just the most common color).
row_sky = {}
for y in range(160):
    seen = Counter(px[x, y] for x in range(286, 346) if light_warm(px[x, y]))
    row_sky[y] = (seen or Counter(px[x, y] for x in range(286, 346))).most_common(1)[0][0]

# The old sun and its glow: the disc colors, then everything light and warm around them (as scripts/sun_glow.py).
SUN = {(255, 246, 202), (255, 235, 151), (255, 221, 186), (248, 178, 166)}
GLOW_BOX = (345, 95, 455, 160)
old_sun = {(x, y) for x in range(355, 445) for y in range(105, 160) if px[x, y] in SUN}
todo = list(old_sun)
while todo:
    x, y = todo.pop()
    for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
        if n not in old_sun and inside(GLOW_BOX, *n) and light_warm(px[n]) and n not in front:
            old_sun.add(n)
            todo.append(n)

# Everything the old building covered: its own colors anywhere around it, and all of its block (the pediment's
# light edges are colors the sky has too, so the block is taken whole).
OLD_BLOCK = (346, 140, 435, BASE + 1)
uncover = {(x, y) for x in range(ZONE[0], ZONE[2]) for y in range(ZONE[1], ZONE[3])
           if (x, y) not in art and (x, y) not in front and (px[x, y] in OLD or inside(OLD_BLOCK, x, y))}
# The far tree line runs behind Foellinger; its open stretch between the Union and Foellinger (x 284-334) is the
# pattern, repeated across. Where that stretch shows sky, it's sky here too.
TREELINE = {(183, 106, 112), (166, 99, 118)}
DONOR = range(284, 335)
filled = {}
for x, y in uncover:
    d = px[DONOR[(x - DONOR[0]) % len(DONOR)], y]
    filled[(x, y)] = d if d in TREELINE else row_sky[min(y, 159)]
for x, y in old_sun:
    filled[(x, y)] = row_sky[y]

# The new sun: low behind the dome, a pale core, a gold band and a soft halo fading into the sky.
SX, SY = 398, 150
CORE, RIM, HALO = 12.5, 16.5, 25.0
SUN_CORE, SUN_RIM, SUN_HALO = (255, 246, 202), (255, 235, 151), (255, 221, 186)
for y in range(int(SY - HALO), 160):
    for x in range(int(SX - HALO), int(SX + HALO) + 1):
        if (x, y) in art or (x, y) in front:
            continue
        c = filled.get((x, y), px[x, y])
        if c != row_sky[y]:
            continue                                  # only open sky: clouds, the tree line and the trees stay
        r = math.hypot(x - SX, y - SY)
        if r <= CORE:
            filled[(x, y)] = SUN_CORE
        elif r <= RIM:
            filled[(x, y)] = SUN_RIM
        elif r <= HALO:
            t = ((r - RIM) / (HALO - RIM)) ** 0.8
            filled[(x, y)] = tuple(round(a + (b - a) * t) for a, b in zip(SUN_HALO, row_sky[y]))

for (x, y), c in filled.items():
    px[x, y] = c
for (x, y), c in art.items():
    if (x, y) not in front:
        px[x, y] = c
im.save(dst)
print('wrote', dst, '| drawn', len(art), 'kept in front', len(front & set(art)), 'filled in', len(filled))
