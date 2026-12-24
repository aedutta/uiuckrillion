// The background art, checked pixel by pixel (the PNGs are decoded right here; no image library needed):
// the painted skies continue the Quad's sky with no seam, the night moon sits in open sky clear of
// Foellinger's dome, and the old sunset sun behind the dome leaves nothing behind at night or under snow.
// The art comes from scripts/make_night_art.py, make_snow_art.py, make_sky_art.py and sun_glow.py.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const asset = f => path.join(__dirname, '..', 'assets', f)

// Minimal PNG reader: 8-bit RGB or RGBA, not interlaced (what Pillow writes for these files).
function readPNG(f) {
  const buf = fs.readFileSync(asset(f))
  let w, h, type, idat = []
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o), kind = buf.toString('ascii', o + 4, o + 8), data = buf.subarray(o + 8, o + 8 + len)
    if (kind === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]
      assert.strictEqual(data[8], 8, `${f}: 8-bit`)
      assert.strictEqual(data[12], 0, `${f}: not interlaced`)
    } else if (kind === 'IDAT') idat.push(data)
    o += 12 + len
  }
  const bpp = { 2: 3, 6: 4 }[type]
  assert.ok(bpp, `${f}: RGB or RGBA`)
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[y * stride + i - bpp] : 0, b = y ? px[(y - 1) * stride + i] : 0
      const c = i >= bpp && y ? px[(y - 1) * stride + i - bpp] : 0
      const pred = ft === 0 ? 0 : ft === 1 ? a : ft === 2 ? b : ft === 3 ? (a + b) >> 1
        : (() => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c })()
      px[y * stride + i] = (line[i] + pred) & 255
    }
  }
  const at = (x, y) => { const k = y * stride + x * bpp; return [px[k], px[k + 1], px[k + 2]] }
  return { w, h, at }
}
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
// The most common color across a row's open middle (stars and clouds aside, that's the plain sky).
function rowSky(img, y, xs = range(150, 330)) {
  const n = {}
  for (const x of xs) { const k = hex(img.at(x, y)); n[k] = (n[k] || 0) + 1 }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]
}
function range(a, b) { return Array.from({ length: b - a }, (_, i) => a + i) }

const day = readPNG('quad.png'), night = readPNG('quad-night.png')
const snowDay = readPNG('quad-snow.png'), snowNight = readPNG('quad-night-snow.png')
const sky = readPNG('sky.png'), skyNight = readPNG('sky-night.png')

// The low sun behind the dome and its glow, found the same way as scripts/sun_glow.py: its disc colors,
// then filling outward over light, warm pixels until the dark outlines of the dome and tree stop it.
const SUN = new Set(['#fff6ca', '#ffeb97', '#ffddba', '#f8b2a6'])
function sunGlow() {
  const inBox = (b, x, y) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]
  const DISC = [355, 105, 445, 170], GLOW = [345, 95, 455, 175], HORIZON = 160
  const warm = ([r, g, b]) => r >= 230 && 0.3 * r + 0.59 * g + 0.11 * b >= 175
  const seen = new Set(), todo = []
  for (let x = DISC[0]; x < DISC[2]; x++) for (let y = DISC[1]; y < DISC[3]; y++)
    if (SUN.has(hex(day.at(x, y)))) { seen.add(x + ',' + y); todo.push([x, y]) }
  while (todo.length) {
    const [x, y] = todo.pop()
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const k = nx + ',' + ny
      if (!seen.has(k) && inBox(GLOW, nx, ny) && ny < HORIZON && warm(day.at(nx, ny))) { seen.add(k); todo.push([nx, ny]) }
    }
  }
  return [...seen].map(k => k.split(',').map(Number))
}
const glow = sunGlow()
// The plain night sky color of row y: what the night art has where the day art shows open sky, in the columns
// beside the Illini Union (it stands in the middle, so the middle isn't sky low down). As make_night_art.py does.
const SKY_COLS = [...range(120, 156), ...range(286, 346)]
function nightSky(img, y) {
  const daySky = rowSky(day, y, SKY_COLS)
  return rowSky(img, y, SKY_COLS.filter(x => hex(day.at(x, y)) === daySky))
}

test('all the background art is the same size, and the skies are as wide as it', () => {
  for (const img of [night, snowDay, snowNight]) assert.deepStrictEqual([img.w, img.h], [day.w, day.h])
  for (const img of [sky, skyNight]) assert.deepStrictEqual([img.w, img.h], [day.w, 1080])
})

test('the painted skies carry on from the Quad’s top row with no seam', () => {
  assert.strictEqual(rowSky(sky, sky.h - 1), rowSky(day, 0), 'day')
  assert.strictEqual(rowSky(skyNight, skyNight.h - 1), rowSky(night, 0), 'night')
  // The rows just above the seam change only a little at a time (a smooth gradient, no band).
  for (const img of [sky, skyNight])
    for (let y = img.h - 40; y < img.h - 1; y++) {
      const a = parseInt(rowSky(img, y).slice(1), 16), b = parseInt(rowSky(img, y + 1).slice(1), 16)
      const d = [16, 8, 0].map(s => Math.abs(((a >> s) & 255) - ((b >> s) & 255)))
      assert.ok(Math.max(...d) <= 3, `row ${y}: sky color jumps by ${d}`)
    }
})

test('the skies end in the color style.css fills above them (--top)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8')
  assert.match(css, new RegExp(`--top: ${rowSky(sky, 0)};`), 'day')
  assert.match(css, new RegExp(`html\\.dark body::before \\{[^}]*--top: ${rowSky(skyNight, 0)};`), 'night')
})

test('the skies get darker toward space (the top is darker than the seam)', () => {
  const lum = h => { const v = parseInt(h.slice(1), 16); return 0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255) }
  assert.ok(lum(rowSky(sky, 0)) < lum(rowSky(sky, sky.h - 1)) / 3, 'day sky turns into space')
  assert.ok(lum(rowSky(skyNight, 0)) <= lum(rowSky(skyNight, skyNight.h - 1)))
})

test('the old sunset sun behind the dome is found (the glow area is real)', () => {
  assert.ok(glow.length > 1000, `only ${glow.length} pixels`)
})

for (const [name, img] of [['night', night], ['Christmas night', snowNight]]) {
  test(`${name}: nothing of the old sun or its glow is left behind the dome`, () => {
    for (const [x, y] of glow) {
      const c = img.at(x, y)
      assert.strictEqual(hex(c), nightSky(img, y), `${x},${y} is ${hex(c)}, not the night sky`)
    }
  })
}

test('Christmas day: no snow cap floats along the sun’s edge (snow goes on the dome instead)', () => {
  const SNOW = new Set(['#fafcff', '#d6e2f4'])   // the cap and the line under it (make_snow_art.py)
  for (const [x, y] of glow) assert.ok(!SNOW.has(hex(snowDay.at(x, y))), `snow at ${x},${y}`)
  // The dome still has snow on top.
  let caps = 0
  for (let x = 370; x < 440; x++) for (let y = 100; y < 160; y++) if (SNOW.has(hex(snowDay.at(x, y)))) caps++
  assert.ok(caps > 20, 'the dome lost its snow')
})

const MOON = new Set(['#eef2ff', '#d6def8'])     // the moon's lit colors (make_night_art.py)
const moonPixels = img => {
  const out = []
  for (let y = 0; y < 160; y++) for (let x = 0; x < img.w; x++) if (MOON.has(hex(img.at(x, y)))) out.push([x, y])
  return out
}

for (const [name, img] of [['night', night], ['Christmas night', snowNight]]) {
  test(`${name}: the moon is up in open sky at the upper right, clear of the dome`, () => {
    const m = moonPixels(img)
    assert.ok(m.length > 200, 'a whole moon, not a sliver')
    const xs = m.map(p => p[0]), ys = m.map(p => p[1])
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    assert.ok(box[0] > 300 && box[2] < 390, `moon spans x ${box[0]}-${box[2]}`)
    assert.ok(box[3] < 60, `moon reaches down to y ${box[3]}, near the dome and clouds`)
  })
}
