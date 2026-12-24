"""Builds assets/quad-night.png (dark mode background) from assets/quad.png.

Night version of the same Quad: navy sky with more stars, the sunset sun behind Foellinger gone and a
full moon up in the open sky to the upper right (clear of the dome, the clouds and the title), Altgeld's windows and Foellinger's portico lit (floodlights fade out, no hard edges), and the
lampposts on with warm light around each.
The day art has the lamps off (scripts/lamps_off_day.py); their unlit glass and frame are lit again here.
Rerun after editing quad.png:  python scripts/make_night_art.py
"""
import random
import sys
from collections import Counter
from PIL import Image
from sun_glow import sun_glow   # scripts/sun_glow.py

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
dst = sys.argv[2] if len(sys.argv) > 2 else 'assets/quad-night.png'
day = Image.open(src).convert('RGB')
W, H = day.size
dp = day.load()
night = Image.new('RGB', (W, H))
np_ = night.load()

clamp = lambda v: max(0, min(255, int(round(v))))

def darken(c):
    """Moonlit version of a color: much darker, shifted toward blue."""
    r, g, b = c
    l = 0.3 * r + 0.59 * g + 0.11 * b
    return (clamp(0.26 * r + 0.06 * l + 4), clamp(0.27 * g + 0.08 * l + 8), clamp(0.40 * b + 0.16 * l + 26))

# --- what is sky: the per-row background color across the open middle of the picture
HORIZON = 160
# Sampled beside the Illini Union (x 159-281), which stands in the middle of the picture.
SKY_COLS = list(range(120, 156)) + list(range(286, 346))
row_sky = {y: Counter(dp[x, y] for x in SKY_COLS).most_common(1)[0][0] for y in range(HORIZON)}
sky_colors = set(row_sky.values())
TOP, LOW = (9, 13, 36), (46, 40, 92)   # night gradient, top → horizon

def sky_at(y):
    t = min(1, y / HORIZON) ** 1.3
    return tuple(clamp(a + (b - a) * t) for a, b in zip(TOP, LOW))

inside = lambda b, x, y: b[0] <= x < b[2] and b[1] <= y < b[3]

# The day art's sun sits low behind Foellinger's dome. At night it becomes plain sky, and the moon is drawn
# whole in open sky instead (MOON_AT), so it isn't hidden behind the dome.
MOON = {(255, 246, 202): (238, 242, 255), (255, 235, 151): (214, 222, 248), (255, 221, 186): (178, 188, 228),
        (248, 178, 166): (120, 130, 186)}
# The sun and its glow (found in the day art, so the snowy version gets exactly the same area) become plain sky.
sun_px = sun_glow()
MOON_AT, MOON_R = (364, 30), 10      # upper right: right of the title, below the header buttons, left of the tree

# Lamps: glass pixels clustered into heads. The day art's lamps are off (scripts/lamps_off_day.py); older art had
# them lit. Either way they come out lit: unlit glass/frame colors map to the lit ones.
LIT_OF = {(150, 164, 184): (255, 255, 200), (62, 66, 98): (255, 180, 79),          # unlit glass, frame -> lit
          (255, 255, 200): (255, 255, 200), (255, 180, 79): (255, 180, 79)}        # already lit
GLASS = {(255, 255, 200), (150, 164, 184)}
glass = [(x, y) for x in range(W) for y in range(H) if dp[x, y] in GLASS]
lamps = []
for p in glass:
    for c in lamps:
        if abs(c[0][0] - p[0]) < 8 and abs(c[0][1] - p[1]) < 10:
            c.append(p)
            break
    else:
        lamps.append([p])
lamps = [(sum(x for x, _ in c) / len(c), sum(y for _, y in c) / len(c)) for c in lamps]

def near_lamp(x, y, r=7):
    return any(abs(x - lx) <= r and abs(y - ly) <= 9 for lx, ly in lamps)

# Windows and the portico.
TOWER = (40, 95, 110, 210)
WINDOW = (60, 41, 70)
PORTICO = (350, 160, 442, 206)
GAP = (81, 39, 65)
UNION = (150, 95, 292, 210)              # scripts/add_union_art.py
UNION_PANE, UNION_PORTICO = (58, 57, 86), (196, 189, 246, 206)   # the lounge under the balustrade

def box_light(b, x, y, feather):
    """1 inside box b, easing to 0 over `feather` pixels outside it (smoothstep), so a floodlight has no edge."""
    dx = max(b[0] - x, 0, x - (b[2] - 1))
    dy = max(b[1] - y, 0, y - (b[3] - 1))
    d = (dx * dx + dy * dy) ** 0.5
    if d >= feather:
        return 0
    t = 1 - d / feather
    return t * t * (3 - 2 * t)

# Floodlights: (box, extra brightness at full strength, fade distance). They used to brighten a hard-edged box,
# which left visible lines across the trees beside Foellinger; now they fade out past the box.
FLOODS = [(PORTICO, 0.35, 12), (UNION_PORTICO, 0.30, 8)]

for y in range(H):
    for x in range(W):
        c = dp[x, y]
        if y < HORIZON and c == row_sky.get(y):
            out = sky_at(y)
        elif y < HORIZON and min(c) > 235 and c not in MOON and not near_lamp(x, y):
            out = (255, 255, 255)                       # existing stars
        elif (x, y) in sun_px:
            out = sky_at(y)                             # the sun is gone; the moon is drawn below
        elif c in LIT_OF and near_lamp(x, y):
            out = LIT_OF[c]                             # lamp glass and frame lit
        elif inside(TOWER, x, y) and c == WINDOW:
            out = (255, 196, 110) if (y % 6) else (236, 160, 84)
        elif inside(UNION, x, y) and c == UNION_PANE:
            out = (255, 204, 120) if (x + y) % 5 else (236, 166, 88)   # lit Union windows
        elif inside(PORTICO, x, y) and c == GAP:
            out = (196, 122, 70)                        # lit lobby between the columns
        else:
            out = darken(c)
            # Floodlit facades (Foellinger's portico, the Union's lounge front), fading out around them.
            lift = 1 + sum(k * box_light(b, x, y, f) for b, k, f in FLOODS)
            if lift > 1:
                out = tuple(clamp(v * lift) for v in out)
        np_[x, y] = out

def add_light(cx, cy, rx, ry, color, strength, only=None):
    for y in range(max(0, int(cy - ry)), min(H, int(cy + ry) + 1)):
        for x in range(max(0, int(cx - rx)), min(W, int(cx + rx) + 1)):
            d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if d >= 1 or (only and not only(x, y)):
                continue
            k = strength * (1 - d ** 0.5) ** 2
            r, g, b = np_[x, y]
            np_[x, y] = (clamp(r + color[0] * k), clamp(g + color[1] * k), clamp(b + color[2] * k))

WARM = (255, 176, 92)
for lx, ly in lamps:
    keep = lambda x, y: not (dp[x, y] in LIT_OF and near_lamp(x, y))
    add_light(lx, ly, 24, 24, WARM, 0.7, keep)          # halo around the head
    add_light(lx, ly + 40, 20, 5, WARM, 0.5)            # pool of light at the base
# The moon: a full disc, lit from the upper left, with a few darker craters, and a soft glow around it.
mx, my = MOON_AT
moon_cells = set()
for y in range(my - MOON_R, my + MOON_R + 1):
    for x in range(mx - MOON_R, mx + MOON_R + 1):
        dx, dy = x - mx, y - my
        if dx * dx + dy * dy <= MOON_R * MOON_R + MOON_R * 0.6:
            moon_cells.add((x, y))
add_light(mx, my, 40, 40, (120, 140, 220), 0.35, lambda x, y: (x, y) not in moon_cells)
CRATERS = {(-4, -3), (-3, -3), (-4, -2), (3, 2), (4, 2), (3, 3), (-2, 4), (5, -4), (1, -6)}
for x, y in moon_cells:
    dx, dy = x - mx, y - my
    edge = (dx * dx + dy * dy) ** 0.5 / MOON_R
    lit = -(dx + dy) / (2 * MOON_R)          # upper left is brightest
    c = (238, 242, 255) if lit > 0.25 else (214, 222, 248) if edge < 0.86 or lit > 0 else (178, 188, 228)
    if (dx, dy) in CRATERS:
        c = (178, 188, 228) if lit > -0.1 else (150, 160, 206)
    np_[x, y] = c
moon_c = MOON_AT

# More stars in the open sky (fixed seed so the picture never changes between builds).
rng = random.Random(7)
for _ in range(90):
    x, y = rng.randrange(W), rng.randrange(0, 120)
    if dp[x, y] == row_sky.get(y) and (x, y) not in moon_cells:
        np_[x, y] = rng.choice([(255, 255, 255), (214, 222, 255), (255, 236, 190), (150, 160, 210)])

night.save(dst)
print('wrote', dst, 'lamps:', len(lamps), 'moon:', bool(moon_c))
