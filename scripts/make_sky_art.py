"""Sky above the Quad, for windows taller than the art (phones, tall tablets, portrait monitors).

  assets/sky.png        day: the Quad's blue sky carries on up, darkens through the grow scene's deep blues
                        (game.js ZONES: #2b3f7c, then #141f45) and turns into space
  assets/sky-night.png  night: the night sky carries on up into deep space

Both are 480 wide like quad.png, and their bottom row continues quad.png's top row, so the two meet with no
seam (style.css stacks this image right on top of the Quad art). The Christmas art uses the same skies (only
the ground gets snow). Low down: clouds and birds cut out of the Quad art itself, so they match; higher: a
plane, thin high clouds, stars that thicken as you climb, a faint Milky Way, a satellite, a shooting star and
a ringed planet. Everything is placed from a fixed seed, so a rerun draws the same sky.

Rerun after editing quad.png (or after make_night_art.py):  python scripts/make_sky_art.py
"""
import random
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'assets'
W, H = 480, 1080          # 1080 + the Quad's 288 covers screens up to about 2.85 times taller than wide
hexc = lambda s: tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))
mix = lambda a, b, t: tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

# Row colors, from the seam (0) up to the top. Smooth like the Quad's own sky: one color per row, no dithering.
DAY_STOPS = [(0, '#5984ce'), (130, '#4a72c0'), (280, '#3a5aa8'), (430, '#2b3f7c'), (600, '#141f45'),
             (820, '#0c1336'), (H - 1, '#070b24')]
NIGHT_STOPS = [(0, '#090d24'), (300, '#080b20'), (700, '#06081b'), (H - 1, '#040616')]


def sky_color(stops, up):
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if a <= up <= b:
            return mix(hexc(ca), hexc(cb), (up - a) / (b - a))
    return hexc(stops[-1][1])


DAY_ART = Image.open(A / 'quad.png').convert('RGB')
CLOUD_COLORS = {hexc(c) for c in ('#ffddba', '#ffd6af', '#f8b2a6', '#fff0cf')}   # the Quad's day cloud palette


def cut_sprite(img, box, min_px=25):
    """A cloud from the art: the pixels in box that are cloud-colored in the day art (so no tree, spire or star
    gets in), as big connected blobs, colored from img (the day or night art, same spot)."""
    p, d = img.load(), DAY_ART.load()
    x0, y0, x1, y1 = box
    on = {(x, y) for x in range(x0, x1) for y in range(y0, y1) if d[x, y] in CLOUD_COLORS}
    keep, seen = set(), set()
    for start in on:
        if start in seen:
            continue
        blob, todo = [], [start]
        seen.add(start)
        while todo:
            x, y = todo.pop()
            blob.append((x, y))
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n in on and n not in seen:
                    seen.add(n)
                    todo.append(n)
        if len(blob) >= min_px:
            keep.update(blob)
    return {(x - x0, y - y0): p[x, y] for x, y in keep}, (x1 - x0, y1 - y0)


# Cloud boxes in quad.png (480x288): the big one top left, the small one by Altgeld, the low one by the dome.
CLOUD_BOXES = [(0, 28, 98, 56), (92, 62, 160, 84), (316, 82, 394, 104)]
BIRD = [(0, 0), (1, 1), (2, 1), (3, 0)]   # a little gull, like the Quad's


def paint(art_name, stops, out_name, night):
    art = Image.open(A / art_name).convert('RGB')
    rnd = random.Random(1867)   # the university's founding year: same sky every run
    img = Image.new('RGB', (W, H))
    p = img.load()
    y_of = lambda up: H - 1 - up
    for y in range(H):
        c = sky_color(stops, H - 1 - y)
        for x in range(W):
            p[x, y] = c

    def put(x, y, c, a=1.0):
        if 0 <= x < W and 0 <= y < H:
            p[x, y] = c if a >= 1 else mix(p[x, y], c, a)

    # How far up we are, 0 at the seam to 1 at the top: drives star density and how much "space" shows.
    height = lambda up: up / (H - 1)

    # ---- Milky Way: a faint diagonal glow, only once the sky is dark ----
    glow = hexc('#3b3f86') if night else hexc('#33397a')
    for y in range(H):
        up = H - 1 - y
        fade = min(1, max(0, (up - (420 if not night else 150)) / 260))
        if not fade:
            continue
        mid = 40 + (H - y) * 0.42        # the band's centre line, climbing left to right
        for x in range(W):
            d = abs(x - mid) / 70
            if d < 1 and rnd.random() < (1 - d) * 0.55:
                put(x, y, glow, 0.35 * fade * (1 - d) + 0.08)

    # ---- stars: 1px dots everywhere (more the higher you go), plus the Quad's 5px sparkle crosses ----
    dim, bright = (hexc('#8f97c8'), hexc('#fff0cf')) if not night else (hexc('#555c93'), hexc('#d6deff'))
    for y in range(H):
        up = H - 1 - y
        dens = 0.0016 + 0.010 * height(up) ** 1.3
        for x in range(W):
            if rnd.random() < dens:
                put(x, y, bright if rnd.random() < 0.45 else dim)
    for _ in range(46):
        up = int(rnd.random() ** 0.7 * (H - 60)) + 30
        x, y = rnd.randrange(6, W - 6), y_of(up)
        c = hexc('#fff0cf') if not night or rnd.random() < 0.5 else hexc('#ffffff')
        put(x, y, c)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            put(x + dx, y + dy, c, 0.85)
        if up > 500 and rnd.random() < 0.5:   # bigger sparkles in space
            for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
                put(x + dx, y + dy, c, 0.45)

    # ---- clouds and birds, cut from the Quad art: low in the sky only ----
    clouds = [cut_sprite(art, b) for b in CLOUD_BOXES]
    bird_c = hexc('#654361') if not night else hexc('#3a3560')
    for (k, up, x, flip) in [(0, 40, 300, True), (1, 120, 40, False), (2, 175, 360, True), (0, 250, 120, False),
                             (1, 330, 330, True), (2, 60, 10, False)]:
        spr, (sw, sh) = clouds[k]
        # Higher clouds fade into the darkening sky.
        a = max(0.25, 1 - up / 420)
        for (sx, sy), c in spr.items():
            put(x + (sw - 1 - sx if flip else sx), y_of(up) - sh + sy, c, a)
    for bx, bup in [(210, 95), (224, 101), (236, 92), (60, 205)]:
        for sx, sy in BIRD:
            put(bx + sx, y_of(bup) + sy, bird_c)

    # ---- thin high clouds (cirrus): long faint streaks ----
    streak = hexc('#c9d3f2') if not night else hexc('#2a3062')
    for sx, sup, length in [(40, 380, 120), (90, 386, 70), (280, 430, 150), (320, 437, 90), (150, 470, 80)]:
        for i in range(length):
            edge = min(i, length - 1 - i) / (length / 2)
            put(sx + i, y_of(sup), streak, 0.5 * edge)
            if 10 < i < length - 14:
                put(sx + i + 6, y_of(sup) + 1, streak, 0.3 * edge)

    # ---- a plane: white with a contrail by day, blinking red and green lights at night ----
    px_, pup = 330, 215
    if night:
        for dx in range(-3, 4):
            put(px_ + dx, y_of(pup), hexc('#5a6190'))
        put(px_ - 3, y_of(pup), hexc('#ff5a5a'))
        put(px_ + 3, y_of(pup), hexc('#6dff8a'))
        put(px_, y_of(pup) - 1, hexc('#fff6c8'))
    else:
        body = hexc('#f4f1ff')
        for dx in range(-4, 5):
            put(px_ + dx, y_of(pup), body)
        put(px_ - 1, y_of(pup) - 1, body); put(px_ - 1, y_of(pup) + 1, body)
        put(px_ + 4, y_of(pup) - 1, body)
        for i in range(1, 110):
            put(px_ + 4 + i, y_of(pup), hexc('#e8ecff'), 0.55 * (1 - i / 110))

    # ---- a satellite ----
    sx_, sup = 96, 640
    for dy in range(-1, 2):
        for dx in range(-1, 2):
            put(sx_ + dx, y_of(sup) + dy, hexc('#c7cbd8'))
    for side in (-1, 1):
        for i in range(2, 7):
            for dy in (-1, 0):
                put(sx_ + side * i, y_of(sup) + dy, hexc('#3f6fd1') if i % 2 else hexc('#5f8ff0'))
    put(sx_, y_of(sup) - 2, hexc('#ff6b6b'))

    # ---- a shooting star ----
    tx, tup = 250, 735
    for i in range(46):
        put(tx + i, y_of(tup) + i // 2, hexc('#fff6d8'), 1 - i / 46)
    put(tx - 1, y_of(tup), hexc('#ffffff'))

    # ---- a ringed planet, and a small purple one ----
    def planet(cx, cup, r, bands, ring):
        cy = y_of(cup)
        for y in range(cy - r - 1, cy + r + 2):
            for x in range(cx - r - 1, cx + r + 2):
                dx, dy = x - cx, y - cy
                if dx * dx + dy * dy <= r * r:
                    c = hexc(bands[int((dy + r) / (2 * r + 1) * len(bands))])
                    light = (-dx - dy) / (2 * r)          # lit from the top left
                    c = mix(c, (255, 255, 255), max(0, light) * 0.25) if light > 0 else mix(c, (8, 10, 30), -light * 0.55)
                    put(x, y, c)
        if ring:
            for t in range(0, 360):
                import math
                a = math.radians(t)
                rx, ry = math.cos(a) * r * 1.9, math.sin(a) * r * 0.5
                x, y = round(cx + rx * 0.97 - ry * 0.25), round(cy + ry + rx * 0.22)
                behind = math.sin(a) < 0 and (x - cx) ** 2 + (y - cy) ** 2 <= r * r
                if not behind:
                    put(x, y, hexc(ring), 0.9)
                    put(x, y + 1, hexc(ring), 0.45)

    planet(372, 860, 17, ['#f1c27d', '#e0a25c', '#f4d6a0', '#d38b4a', '#eab676', '#c57a3e'], '#e9d7ad')
    planet(70, 975, 7, ['#9a7fd6', '#7c62bd', '#a58ee0', '#6b52a8'], None)
    img.save(A / out_name, optimize=True)
    print('wrote', A / out_name)


paint('quad.png', DAY_STOPS, 'sky.png', night=False)
paint('quad-night.png', NIGHT_STOPS, 'sky-night.png', night=True)
