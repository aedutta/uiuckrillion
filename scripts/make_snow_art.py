"""Christmas edition art, generated from the regular art so they never drift apart.

  assets/quad-snow.png        snowy Quad: lawns under snow, snow caps on trees, roofs and lamps
  assets/quad-night-snow.png  the same at night (via make_night_art.py)
  assets/squirrel-xmas.png    the squirrel with a Santa hat in place of the beanie (Illini scarf stays)

Rerun after editing quad.png or squirrel.png:  python scripts/make_snow_art.py
"""
import subprocess
import sys
from collections import Counter
from pathlib import Path
from PIL import Image
from sun_glow import sun_glow   # scripts/sun_glow.py

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'assets'
clamp = lambda v: max(0, min(255, int(round(v))))

# ---------- snowy Quad ----------
day = Image.open(A / 'quad.png').convert('RGB')
W, H = day.size
dp = day.load()
snow = day.copy()
sp = snow.load()

HORIZON = 160
# The Illini Union stands in the middle (scripts/add_union_art.py): skip its cupola, and take the
# per-row sky color from beside it.
SKY = {dp[x, y] for x in range(140, 300) for y in range(0, 120) if not (196 <= x < 244 and y >= 90)}
SKY_COLS = list(range(120, 156)) + list(range(286, 346))
row_sky = {y: Counter(dp[x, y] for x in SKY_COLS).most_common(1)[0][0] for y in range(HORIZON)}

# Lawn colors: sampled from open lawn left of the path, minus anything that also appears on the path.
lawn = Counter(dp[x, y] for x in range(150, 250) for y in range(206, 250))
path = {dp[x, y] for x in range(250, 300) for y in range(260, 275)}      # middle of the path, no lawn edges
PATH_EDGE = (84, 41, 65)
LAWN = {c for c, n in lawn.items() if c not in path and c != PATH_EDGE and n >= 20}
lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
SNOW = [(132, 146, 192), (172, 188, 222), (212, 224, 244), (240, 246, 255)]   # dark → bright

def snow_for(c):
    l = lum(c)
    return SNOW[0] if l < 95 else SNOW[1] if l < 140 else SNOW[2] if l < 185 else SNOW[3]

for y in range(200, H):
    for x in range(W):
        if dp[x, y] in LAWN:
            sp[x, y] = snow_for(dp[x, y])

# Snow caps: wherever something solid has open sky (or lawn-turned-snow) right above it. The low sun behind
# Foellinger and its glow count as sky (scripts/sun_glow.py): otherwise the sun's top edge got snow, which
# floated in the night sky once the sun is gone. The dome under it gets its snow instead.
GLOW = sun_glow()
def open_above(x, y):
    if y == 0:
        return False
    c = dp[x, y - 1]
    return c in SKY or (x, y - 1) in GLOW or (y - 1 < HORIZON and c == row_sky.get(y - 1))

for y in range(1, H):
    for x in range(W):
        c = dp[x, y]
        if c in SKY or (x, y) in GLOW or (y < HORIZON and c == row_sky.get(y)) or c in LAWN:
            continue
        if open_above(x, y):
            sp[x, y] = (250, 252, 255)
            if y + 1 < H and dp[x, y + 1] not in SKY and (x, y + 1) not in GLOW:
                sp[x, y + 1] = (214, 226, 244)

snow.save(A / 'quad-snow.png')
subprocess.run([sys.executable, str(ROOT / 'scripts' / 'make_night_art.py'),
                str(A / 'quad-snow.png'), str(A / 'quad-night-snow.png')], check=True)

# ---------- Santa hat squirrel ----------
sq = Image.open(A / 'squirrel.png').convert('RGBA')
qp = sq.load()
# Remove the beanie (rows 1-9, x 28-38) back to what the original sprite had: transparent above the
# head, outline on the head's top edge (row 9) and the ear outlines it covered.
ORIGINAL_TOP = {  # x: color on row 9 before the beanie
    **{x: (24, 33, 65, 255) for x in range(29, 38)},
}
for y in range(1, 10):
    for x in range(28, 40):
        qp[x, y] = (0, 0, 0, 0)
for x, c in ORIGINAL_TOP.items():
    qp[x, 9] = c
# Ear outlines the beanie had covered (from the original sprite dump).
for x, y in [(28, 7), (29, 7), (28, 8), (29, 8), (30, 8), (36, 8), (37, 7), (37, 8), (38, 7), (38, 8)]:
    qp[x, y] = (24, 33, 65, 255)

O, R, D, Wt, Ws = (24, 33, 65, 255), (214, 40, 48, 255), (150, 24, 40, 255), (250, 250, 255, 255), (206, 214, 232, 255)
pal = {'#': O, 'R': R, 'D': D, 'W': Wt, 'w': Ws}
hat = {  # x offset 27; the tip flops to the right with a white pom
    0: "..........###.",
    1: ".......###WWW#",
    2: ".....##RRD#Ww#",
    3: "....#RRRRD#WW#",
    4: "...#RRRRRRD###",
    5: "..#RRRRRRRRD#.",
    6: "..#RRRRRRRRD#.",
    7: ".#WWWWWWWWWWW#",
    8: ".#wWWWwWWWwWW#",
    9: "..###########.",
}
for y, row in hat.items():
    for i, ch in enumerate(row):
        if ch != '.':
            qp[27 + i, y] = pal[ch]
sq.save(A / 'squirrel-xmas.png')
print('wrote quad-snow.png, quad-night-snow.png, squirrel-xmas.png')
