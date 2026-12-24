"""Where the low sun and its glow are in the day art (assets/quad.png), behind Foellinger's dome.

Shared by make_night_art.py (at night the sun and glow become plain sky; the moon is drawn elsewhere) and
make_snow_art.py (the glow is sky, so snow caps go on the dome, not around the sun's edge).
"""
from pathlib import Path
from PIL import Image

DAY = Path(__file__).resolve().parent.parent / 'assets' / 'quad.png'
SUN_COLORS = {(255, 246, 202), (255, 235, 151), (255, 221, 186), (248, 178, 166)}
SUN_BOX = (355, 105, 445, 170)     # the disc
GLOW_BOX = (345, 95, 455, 175)     # the disc and its halo
HORIZON = 160


def sun_glow(path=DAY):
    """The sun disc's pixels, plus the halo around it: a ring of many pale pink and cream shades, found by
    filling outward from the disc over light, warm pixels. The dome, the tree and the portico have dark
    outlines and darker or cooler colors of their own, so the fill stops at them."""
    p = Image.open(path).convert('RGB').load()
    inside = lambda b, x, y: b[0] <= x < b[2] and b[1] <= y < b[3]
    light_warm = lambda c: c[0] >= 230 and 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] >= 175
    disc = [(x, y) for x in range(SUN_BOX[0], SUN_BOX[2]) for y in range(SUN_BOX[1], SUN_BOX[3]) if p[x, y] in SUN_COLORS]
    glow, todo = set(disc), list(disc)
    while todo:
        x, y = todo.pop()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if n not in glow and inside(GLOW_BOX, *n) and n[1] < HORIZON and light_warm(p[n]):
                glow.add(n)
                todo.append(n)
    return glow
