"""Paint the Illini Union into the middle of the Quad art (assets/quad.png, 480x288 pixel art).

The Union stands at the north end of the Quad, opposite Foellinger: red brick Georgian front,
a white portico with four columns and a pediment, three floors of white-framed windows, a slate
roof with dormers and the white cupola with its clock. Here it sits on the far edge of the lawn
at the end of the path, between Altgeld (left) and Foellinger (right).

Idempotent: it only overwrites its own pixels. Afterwards rebuild the other backgrounds:
  python scripts/add_union_art.py && python scripts/make_night_art.py && python scripts/make_snow_art.py
"""
import sys
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
dst = sys.argv[2] if len(sys.argv) > 2 else src
im = Image.open(src).convert('RGB')
px = im.load()

CX, BASE = 220, 205                      # center column, last row of the building
OUTLINE = (27, 36, 64)
BRICK, BRICK_SHADE, BRICK_DEEP = (170, 78, 58), (150, 66, 50), (112, 50, 42)
WHITE, WHITE_SHADE, TYMPANUM = (238, 230, 216), (206, 194, 180), (222, 208, 192)
PANE, PANE_HI = (58, 57, 86), (98, 106, 146)     # PANE is unique to the Union: night art lights it
SLATE, SLATE_RIDGE = (98, 92, 114), (80, 74, 98)
STEP_A, STEP_B = (226, 216, 204), (196, 186, 174)
DOME, SPIRE, CLOCK = (124, 152, 144), (40, 44, 62), (250, 246, 232)

mask = set()


def put(x, y, c):
    px[x, y] = c
    mask.add((x, y))


def rect(x0, y0, x1, y1, c):           # inclusive
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, c)


# Cupola (drawn first; the roof and pediment overlap its base).
rect(CX - 7, 126, CX + 7, 150, WHITE)
for x in (CX - 7, CX + 7):
    rect(x, 126, x, 150, WHITE_SHADE)
for ox in (-4, 3):                      # two arched openings
    rect(CX + ox, 131, CX + ox + 1, 138, PANE)
    put(CX + ox, 130, PANE) if ox < 0 else put(CX + ox + 1, 130, PANE)
rect(CX - 8, 124, CX + 8, 125, WHITE_SHADE)          # ledge
rect(CX - 5, 116, CX + 5, 123, WHITE)                # clock stage
for y in range(117, 123):                            # clock face
    for x in range(CX - 3, CX + 4):
        if (x - CX) ** 2 + (y - 119.5) ** 2 <= 9:
            put(x, y, CLOCK)
put(CX, 118, SPIRE); put(CX, 119, SPIRE); put(CX + 1, 120, SPIRE)   # hands
for i, half in enumerate([5, 5, 4, 4, 3, 2, 1]):     # little dome
    rect(CX - half, 115 - i, CX + half, 115 - i, DOME)
rect(CX, 102, CX, 108, SPIRE)                        # plain spire (a crossbar or ball reads as a cross)

# Roof: slate hip roof with dormers.
for i, y in enumerate(range(150, 162)):
    rect(160 + 11 - i, y, 280 - 11 + i, y, SLATE_RIDGE if y == 150 else SLATE)
for dx in (176, 190, 246, 260):
    rect(dx, 153, dx + 4, 158, WHITE)
    rect(dx + 1, 155, dx + 3, 157, PANE)
    rect(dx, 152, dx + 4, 152, SLATE_RIDGE)

# Wings: brick with three floors of windows.
for y in range(164, BASE + 1):
    for x in range(160, 281):
        put(x, y, BRICK_SHADE if y % 4 == 0 else BRICK)
rect(159, 162, 281, 163, WHITE)                      # cornice
rect(160, 164, 280, 164, BRICK_DEEP)                 # its shadow
for x0 in list(range(164, 194, 8)) + list(range(248, 278, 8)):
    for y0, h in ((167, 7), (178, 7), (189, 8)):
        rect(x0, y0, x0 + 3, y0 + h - 1, WHITE)
        rect(x0 + 1, y0 + 1, x0 + 2, y0 + h - 2, PANE)
        put(x0 + 1, y0 + 1, PANE_HI)
rect(160, 199, 280, BASE, BRICK_DEEP)                # foundation band

# Central pavilion with the portico.
rect(197, 164, 243, BASE, BRICK)
for x in range(200, 241):                            # recess behind the columns
    for y in range(166, 199):
        put(x, y, BRICK_DEEP)
for x0 in (203, 216, 229):                           # tall doors/windows in the recess
    rect(x0 + 2, 170, x0 + 5, 180, PANE)
    rect(x0 + 2, 185, x0 + 5, 198, PANE)
    put(x0 + 2, 170, PANE_HI)
for cx in (201, 213, 226, 238):                      # four columns
    rect(cx - 1, 165, cx + 3, 166, WHITE)            # capital
    rect(cx, 167, cx + 2, 198, WHITE)
    rect(cx + 2, 167, cx + 2, 198, WHITE_SHADE)
rect(196, 160, 244, 164, WHITE)                      # entablature
rect(196, 164, 244, 164, WHITE_SHADE)
for i, y in enumerate(range(141, 160)):              # pediment
    half = round(i * 23 / 18)
    rect(CX - half, y, CX + half, y, TYMPANUM)
    put(CX - half, y, WHITE); put(CX + half, y, WHITE)
rect(CX - 23, 159, CX + 23, 159, WHITE)
for y in range(150, 154):                            # round window in the pediment
    for x in range(CX - 2, CX + 3):
        if (x - CX) ** 2 + (y - 151.5) ** 2 <= 4.5:
            put(x, y, PANE)
for i, y in enumerate(range(199, BASE + 1)):         # steps
    rect(194 - i // 2, y, 246 + i // 2, y, STEP_A if i % 2 == 0 else STEP_B)

# Navy outline around the whole silhouette, like the lamps and the other buildings.
edge = set()
for (x, y) in mask:
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        n = (x + dx, y + dy)
        if n not in mask and 0 <= n[0] < im.width and 0 <= n[1] < im.height:
            edge.add(n)
for x, y in edge:
    px[x, y] = OUTLINE

im.save(dst)
print('wrote', dst, 'with the Illini Union:', len(mask), 'pixels')
