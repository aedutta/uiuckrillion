"""Paint the Illini Union into the middle of the Quad art (assets/quad.png, 480x288 pixel art).

Drawn from its Quad (south) side, as seen across the lawn: a long red-brick Georgian front with
three floors of white-framed windows and arched windows on the ground floor, a white balustrade
over the big lounge windows in the middle, a tall dark hip roof with a row of white dormers, two
brick chimneys, and the white cupola with its blue clock, a lantern and a dark bell-shaped cap.
(Composite postcard view: on campus Foellinger faces it from the far end of the Quad.)

Idempotent on the original art: it only overwrites its own pixels. Run it on the pre-Union
quad.png, then rebuild the other backgrounds:
  python scripts/add_union_art.py && python scripts/make_night_art.py && python scripts/make_snow_art.py
"""
import sys
from PIL import Image

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/quad.png'
dst = sys.argv[2] if len(sys.argv) > 2 else src
im = Image.open(src).convert('RGB')
px = im.load()

CX, BASE = 220, 205                      # center column, last row of the building
L, R = 158, 282                          # facade edges
OUTLINE = (27, 36, 64)
BRICK, BRICK_SHADE, BRICK_DEEP = (166, 74, 56), (148, 64, 50), (110, 48, 40)
WHITE, WHITE_SHADE = (238, 232, 220), (204, 194, 182)
PANE, PANE_HI = (58, 57, 86), (98, 106, 146)     # PANE is unique to the Union: the night art lights it
ROOF, ROOF_SHADE, ROOF_RIDGE = (96, 56, 60), (80, 46, 52), (70, 40, 46)
STONE = (214, 200, 186)
CLOCK, CLOCK_RIM = (120, 170, 220), (64, 100, 150)
SPIRE = (40, 44, 62)

mask = set()


def put(x, y, c):
    px[x, y] = c
    mask.add((x, y))


def rect(x0, y0, x1, y1, c):           # inclusive
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, c)


# Roof: tall dark hip roof, steep, ridge at row 146.
for y in range(146, 170):
    inset = (169 - y) // 2
    rect(L + inset, y, R - inset, y, ROOF_RIDGE if y == 146 else ROOF_SHADE if (y - 146) % 5 == 4 else ROOF)

# Chimneys either side of the center, rising above the ridge.
for cx in (CX - 26, CX + 23):
    rect(cx, 133, cx + 3, 152, BRICK)
    rect(cx, 133, cx + 3, 133, STONE)
    rect(cx + 3, 134, cx + 3, 152, BRICK_SHADE)

# Cupola on the ridge: white base with the blue clock, a lantern with a tall window, a bell-shaped cap.
rect(CX - 6, 128, CX + 6, 147, WHITE)
rect(CX + 5, 128, CX + 6, 147, WHITE_SHADE)
for y in range(134, 141):
    for x in range(CX - 3, CX + 4):
        d = (x - CX) ** 2 + (y - 137) ** 2
        if d <= 10:
            put(x, y, CLOCK_RIM if d > 5 else CLOCK)
rect(CX - 7, 126, CX + 7, 127, WHITE_SHADE)          # ledge
rect(CX - 5, 115, CX + 5, 125, WHITE)                # lantern
rect(CX - 1, 117, CX + 1, 123, PANE)
rect(CX - 6, 114, CX + 6, 114, WHITE_SHADE)
for i, half in enumerate([6, 6, 5, 5, 4, 3, 2, 1]):  # bell-shaped cap
    rect(CX - half, 113 - i, CX + half, 113 - i, ROOF)
rect(CX, 99, CX, 105, SPIRE)                         # spire

# Dormers: a row of white dormers with round-topped windows along the lower roof.
for dx in range(L + 6, R - 6, 8):
    rect(dx, 159, dx + 4, 167, WHITE)
    rect(dx + 1, 158, dx + 3, 158, WHITE)
    rect(dx + 1, 161, dx + 3, 166, PANE)
    put(dx + 1, 161, WHITE); put(dx + 3, 161, WHITE)  # round top of the window
    put(dx + 1, 162, PANE_HI)

# Brick front.
rect(L - 1, 168, R + 1, 169, WHITE)                  # cornice
for y in range(170, BASE + 1):
    for x in range(L, R + 1):
        put(x, y, BRICK_SHADE if y % 3 == 0 else BRICK)
rect(L, 170, R, 170, BRICK_DEEP)                     # cornice shadow
for x0 in range(L + 3, R - 3, 8):                    # 2nd and 3rd floor windows (6-over-6)
    for y0 in (173, 182):
        rect(x0, y0, x0 + 4, y0 + 6, WHITE)
        rect(x0 + 1, y0 + 1, x0 + 3, y0 + 5, PANE)
        rect(x0 + 1, y0 + 3, x0 + 3, y0 + 3, WHITE)  # meeting rail
        put(x0 + 1, y0 + 1, PANE_HI)
# Ground floor: arched windows, and the big lounge windows under a balustrade in the middle.
for x0 in range(L + 3, R - 3, 8):
    if x0 + 4 >= CX - 23 and x0 <= CX + 23:        # leave room for the balustrade
        continue
    rect(x0, 193, x0 + 4, 203, WHITE)
    rect(x0 + 1, 195, x0 + 3, 203, PANE)
    put(x0, 193, BRICK); put(x0 + 4, 193, BRICK)     # round the arch
    put(x0 + 2, 194, PANE)
rect(CX - 22, 191, CX + 22, 192, WHITE)              # balustrade rail
for x in range(CX - 22, CX + 23, 2):
    put(x, 193, WHITE)
for x0 in (CX - 20, CX - 6, CX + 8):                 # three wide lounge windows
    rect(x0, 195, x0 + 12, 204, WHITE)
    rect(x0 + 1, 196, x0 + 11, 204, PANE)
    for x in range(x0 + 4, x0 + 12, 4):
        rect(x, 196, x, 204, WHITE)
    rect(x0 + 1, 199, x0 + 11, 199, WHITE)
rect(L, BASE, R, BASE, BRICK_DEEP)                   # foundation line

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
