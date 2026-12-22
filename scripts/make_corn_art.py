"""Draw the giant pixel cornstalk that stands in the middle of the quad on the start screen.

Run: python scripts/make_corn_art.py  ->  assets/corn-hero.png
Same look as the quad art: flat colors, a dark navy outline (like the lamp posts), no anti-aliasing.
"""
import math
from pathlib import Path
from PIL import Image

W, H = 64, 150
OUTLINE = (27, 36, 64, 255)
STALK = [(52, 102, 40), (79, 150, 58), (79, 150, 58), (122, 186, 74), (52, 102, 40)]  # x 30..34
NODE = (41, 84, 33)
LEAF_TOP, LEAF_MID, LEAF_LOW = (134, 196, 82), (88, 162, 60), (56, 116, 44)
KERNEL, KERNEL_DARK, KERNEL_LIGHT = (255, 216, 77), (236, 170, 42), (255, 240, 160)
HUSK, HUSK_DARK = (126, 178, 70), (80, 140, 52)
SILK = (233, 196, 106)

img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
px = img.load()


def put(x, y, c):
    if 0 <= x < W and 0 <= y < H:
        px[x, y] = c + (255,) if len(c) == 3 else c


# Stalk, with darker nodes where the leaves come out.
for y in range(44, H):
    for i, c in enumerate(STALK):
        put(30 + i, y, NODE if y in (61, 62, 83, 84, 105, 106, 127, 128) and 0 < i < 4 else c)


def leaf(x0, y0, side, length, lift):
    """A leaf that rises from the stalk, arcs over and droops at the tip; thick at the base."""
    for t in range(length):
        f = t / (length - 1)
        x = x0 + side * t
        y = y0 - round(lift * math.sin(math.pi * f * 0.85)) + round(6 * f * f)
        thick = 4 if f < .3 else 3 if f < .6 else 2 if f < .85 else 1
        for k in range(thick):
            put(x, y + k, LEAF_TOP if k == 0 else LEAF_LOW if k == thick - 1 and thick > 1 else LEAF_MID)


leaf(29, 140, -1, 15, 5)
leaf(35, 127, 1, 26, 11)
leaf(29, 105, -1, 26, 12)
leaf(35, 83, 1, 24, 11)
leaf(29, 63, -1, 20, 9)

# The ear on top: rounded, kernels in offset rows, a light edge on the left.
for y in range(14, 50):
    half = 5 if y > 19 else {14: 2, 15: 3, 16: 4, 17: 4, 18: 5, 19: 5}[y]
    for x in range(32 - half, 32 + half + 1):
        c = KERNEL_DARK if (x + (y // 2)) % 2 == 0 and y % 2 == 0 else KERNEL
        if x == 32 - half + 1 and y > 16:
            c = KERNEL_LIGHT
        put(x, y, c)

# Husk leaves: flare out at the bottom of the ear and hug its sides on the way up.
for side in (-1, 1):
    for t in range(22):
        y = 56 - t
        edge = 32 + side * (8 - (t * 4) // 21)
        w = 3 if t < 9 else 2 if t < 17 else 1
        for k in range(w):
            put(edge - side * k, y, HUSK_DARK if k == 0 else HUSK)
for y in range(52, 58):
    for x in range(27, 38):
        put(x, y, HUSK_DARK if x in (27, 37) or y == 57 else HUSK)

# Silk at the tip: a few strands curling up.
for x, y in [(32, 13), (32, 12), (31, 11), (31, 10), (30, 9), (33, 12), (34, 11), (34, 10), (35, 9), (32, 11), (32, 10), (33, 9)]:
    put(x, y, SILK)

# Outline every opaque shape (4-neighbour), like the rest of the scene.
src = img.copy()
sp = src.load()
for y in range(H):
    for x in range(W):
        if sp[x, y][3]:
            continue
        if any(0 <= x + dx < W and 0 <= y + dy < H and sp[x + dx, y + dy][3] and sp[x + dx, y + dy] != OUTLINE
               for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            px[x, y] = OUTLINE

out = Path(__file__).resolve().parent.parent / 'assets' / 'corn-hero.png'
img.save(out)
print('wrote', out, img.size)
