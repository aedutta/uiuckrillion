"""Turns the lampposts off in the daytime Quad (assets/quad.png), in place.

The art was drawn with the lamps lit: pale yellow glass (#ffffc8) in an orange frame (#ffb44f). In daylight they
should be off, so the glass becomes unlit grey-blue glass and the frame dark metal. Only pixels in each lamp's
head are changed (found by clustering the glass pixels), so the same colors elsewhere are left alone.
make_night_art.py recognizes the unlit colors and lights the lamps again at night.
Safe to rerun: a picture with no lit glass is left as it is.
  python scripts/lamps_off_day.py [path]   then rerun make_snow_art.py and make_night_art.py
"""
import sys
from PIL import Image

LIT_GLASS, LIT_FRAME = (255, 255, 200), (255, 180, 79)
OFF_GLASS, OFF_FRAME = (150, 164, 184), (62, 66, 98)   # make_night_art.py reads these too

path = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
im = Image.open(path).convert('RGB')
W, H = im.size
px = im.load()

glass = [(x, y) for x in range(W) for y in range(H) if px[x, y] == LIT_GLASS]
heads = []
for p in glass:
    for c in heads:
        if abs(c[0][0] - p[0]) < 8 and abs(c[0][1] - p[1]) < 10:
            c.append(p)
            break
    else:
        heads.append([p])

changed = 0
for c in heads:
    x0, x1 = min(x for x, _ in c) - 2, max(x for x, _ in c) + 2
    y0, y1 = min(y for _, y in c) - 2, max(y for _, y in c) + 3
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if px[x, y] == LIT_GLASS:
                px[x, y] = OFF_GLASS
                changed += 1
            elif px[x, y] == LIT_FRAME:
                px[x, y] = OFF_FRAME
                changed += 1

im.save(path)
print(f'{path}: {len(heads)} lamps turned off, {changed} pixels')
