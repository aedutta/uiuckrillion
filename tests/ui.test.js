// Guards for screen behaviour that lives in style.css and game.js (no DOM here, so these read the source):
// the background's shape, what shows while playing, the past-day start screen, the results page's
// few-players message, focus and long answers. The background test evaluates the real CSS sizing formula.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const css = read('style.css')
const js = read('game.js')

// The declarations of the first rule whose selector is exactly `sel` (rules inside @media included).
function rule(sel, from = css) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = from.match(new RegExp('(?:^|[}\\n])\\s*' + esc + '\\s*\\{([^}]*)\\}'))
  assert.ok(m, `no CSS rule for ${sel}`)
  return m[1]
}
// The body of a game.js function, by brace matching from its declaration.
function fn(name) {
  const start = js.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `no function ${name}`)
  let i = js.indexOf('{', start), depth = 0
  for (let k = i; k < js.length; k++) {
    if (js[k] === '{') depth++
    else if (js[k] === '}' && --depth === 0) return js.slice(i, k + 1)
  }
  throw new Error(`unbalanced ${name}`)
}
const media = q => {
  const i = css.indexOf(`@media (${q})`)
  assert.ok(i >= 0, `no @media (${q})`)
  return css.slice(i)
}

// ---------- background ----------
const base = rule('body::before')
const W_EXPR = base.match(/--w:\s*([^;]+);/)[1]
// The CSS length formula as a function of the window size (vw/vh units → px).
const artWidth = (vw, vh) => Function('vw', 'vh', 'return ' + W_EXPR
  .replace(/max\(/g, 'Math.max(').replace(/min\(/g, 'Math.min(')
  .replace(/([\d.]+)vw/g, '($1 * vw / 100)').replace(/([\d.]+)vh/g, '($1 * vh / 100)'))(vw, vh)
// Image sizes straight from the PNG headers (width and height sit at bytes 16-23).
const pngSize = f => { const b = fs.readFileSync(path.join(__dirname, '..', 'assets', f)); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const [QW, QH] = pngSize('quad.png')
const ART = QH / QW                   // 288 / 480
const SKY = pngSize('sky.png')[1] / QW   // the painted sky above it, same width

test('the background is pinned to the window, so a long results page never stretches it', () => {
  assert.match(base, /position:\s*fixed/)
  assert.doesNotMatch(base, /100% 100%/, 'the art is not sized to fill both ways (that distorts it)')
  assert.doesNotMatch(css, /body::before\s*\{[^}]*background-size:\s*auto 100%/, 'no height-only fit left over')
})

test('the background keeps the art’s shape: width from the formula, height auto', () => {
  assert.match(base, /background-image:\s*var\(--art\), var\(--skyart\);/)
  assert.match(base, /background-size:\s*var\(--w\) auto, var\(--w\) auto;/, 'art and sky share one width')
  // The sky sits right on top of the art: its bottom edge is the art's height (.6 of its width) up.
  assert.ok(Math.abs(ART - 0.6) < 1e-9)
  assert.match(base, /background-position:\s*center bottom, center bottom calc\(\.6 \* var\(--w\) - 2px\);/)
})

test('the painted skies are as wide as the Quad art (so they line up pixel for pixel)', () => {
  for (const f of ['sky.png', 'sky-night.png']) assert.strictEqual(pngSize(f)[0], QW, f)
  for (const f of ['quad-night.png', 'quad-snow.png', 'quad-night-snow.png']) assert.deepStrictEqual(pngSize(f), [QW, QH], f)
  assert.deepStrictEqual(pngSize('sky-night.png'), pngSize('sky.png'))
})

test('the art always spans the window width and the sky fills any gap above it', () => {
  for (const vw of [761, 900, 1000, 1280, 1440, 1920, 2400, 3440])
    for (const vh of [500, 700, 800, 900, 1100, 1400]) {
      const w = artWidth(vw, vh), h = w * ART
      assert.ok(w >= vw - 1e-6, `${vw}x${vh}: art ${w} narrower than the window`)
      assert.ok(h + SKY * w >= vh, `${vw}x${vh}: the painted sky doesn't reach the top`)
      // Side crop stays small enough to keep Altgeld (left) and the Auditorium (right) on screen.
      assert.ok((w - vw) / 2 / w <= 1 / 12 + 1e-9, `${vw}x${vh}: sides cropped too far`)
      // Windows a bit taller than the art (aspect 5/3 down to 5/3 / 1.2, about 1.39) get full-height art.
      if (vw / vh >= 5 / 3 / 1.2 && vw / vh <= 5 / 3) assert.ok(h >= vh - 1e-6, `${vw}x${vh}: art shrank below the window height`)
    }
})

test('resizing never makes the background jump (the formula is continuous)', () => {
  for (const vh of [600, 800, 1000])
    for (let vw = 761; vw < 3000; vw++) {
      const jump = Math.abs(artWidth(vw + 1, vh) - artWidth(vw, vh))
      assert.ok(jump <= 1.21, `${vw}->${vw + 1} at height ${vh}: art width jumped by ${jump}`)
    }
  for (const vw of [900, 1280, 1920])
    for (let vh = 300; vh < 1600; vh++)
      assert.ok(Math.abs(artWidth(vw, vh + 1) - artWidth(vw, vh)) <= 1.67, `height ${vh} at ${vw}: jump`)
})

test('phones show the whole scene full-width, with painted sky all the way to the top', () => {
  assert.match(css, /@media \(max-width: 760px\) \{\s*body::before \{ --w: 100vw; \}/)
  // Phones from 320 wide up, including tall ones (19.5:9 and taller).
  for (const [vw, vh] of [[320, 568], [320, 700], [360, 800], [375, 812], [390, 844], [412, 915], [430, 932], [360, 1000]])
    assert.ok(vw * ART + vw * SKY >= vh, `${vw}x${vh}: sky runs out`)
})

test('no plain dot pattern stands in for sky any more', () => {
  assert.doesNotMatch(css, /--dots/)
})

test('each theme sets its own art, and only the art layer (so night and snow keep the same shape)', () => {
  for (const sel of ['html.dark body::before', 'html.xmas body::before', 'html.xmas.dark body::before']) {
    const r = rule(sel)
    assert.match(r, /--art:\s*url\(/, sel)
    if (sel.includes('dark')) assert.match(rule('html.dark body::before'), /--skyart:\s*url\("assets\/sky-night\.png/)
    assert.doesNotMatch(r, /background-image|background-size/, `${sel} must not override the sizing`)
  }
})

test('the tagline stays readable on the sky: light text with a dark drop', () => {
  const r = rule('.tagline')
  assert.match(r, /color:\s*#fff7df/)
  assert.match(r, /text-shadow:\s*2px 2px var\(--ink\)/)
})

// ---------- playing a round ----------
test('the top-right buttons are hidden during a round and back on the results', () => {
  assert.match(css, /body\.playing:not\(\[data-panel~="summary"\]\) nav \{ visibility: hidden; \}/)
  assert.match(js, /classList\.add\('playing'\)/)
})

test('a wrong guess shakes once and the shake never carries into the next question', () => {
  assert.match(fn('startRound'), /el\.entry\.classList\.remove\('shake'\)/)
  assert.match(js, /el\.entry\.addEventListener\('animationend', \(\) => el\.entry\.classList\.remove\('shake'\), \{ once: true \}\)/)
})

test('the squirrel refits before paint, not a frame later', () => {
  assert.match(js, /const refitSquirrel = fitSquirrel\b/)
  assert.doesNotMatch(js, /sqFrame/)
})

// ---------- Past Fields ----------
test('picking an unplayed past day opens its start screen instead of starting the game', () => {
  const body = fn('playArchive')
  assert.doesNotMatch(body, /\bbegin\(\)/, 'must wait for Begin')
  assert.match(body, /paintStart\(\)/)
  assert.match(body, /show\(el\.start\)/)
  assert.match(body, /if \(savedDay\(day\)\) return showSaved\(day\)/, 'a played day still opens its results')
})

test('a past day’s start card names that Field and its date', () => {
  assert.match(fn('paintStart'), /mode === 'archive' \? \[`Field #\$\{gameNo\(playDay\)\}`, `\$\{fmtDay\(playDay\)\}/)
  assert.doesNotMatch(read('index.html'), /start-today/, 'no "Back to today’s Field" link on the start card')
})

// ---------- results ----------
test('with too few scores for a curve, early players are told to check back', () => {
  const body = fn('paintCurve')
  assert.match(body, /scores\.length < 3/)
  assert.match(body, /'Check back later to see how you stack up\.'/)
})

test('the check-back line fits on one line at any card width', () => {
  assert.match(rule('#curve'), /container-type:\s*inline-size/)
  const r = rule('#summary .curve-later')
  assert.match(r, /white-space:\s*nowrap/)
  // 21.32em is the line's width in VT323 (measured in the browser); the divisor must be at least that.
  const div = +r.match(/100cqi \/ ([\d.]+)/)[1]
  assert.ok(div >= 21.32, `font shrinks by 100cqi/${div}, too little for a 21.32em line`)
})

test('the results page opens with no focus ring on Share', () => {
  const body = fn('showSummary')
  assert.doesNotMatch(body, /el\.share\.focus\(\)/)
  assert.match(body, /document\.activeElement\.blur\(\)/)
})

test('long answers end in … before the tier and points', () => {
  const ell = /overflow:\s*hidden;\s*text-overflow:\s*ellipsis;\s*white-space:\s*nowrap/
  assert.match(rule('.harvest-round .hr-text > span'), ell, 'round rows')
  assert.match(rule('.harvest-round .hr-text'), /min-width:\s*0/, 'the text box may shrink past its content')
  assert.match(rule('.bank-list .bank-text'), ell, 'answer list')
  assert.match(rule('.bank-list .bank-name'), /min-width:\s*0/)
  // Tags sit outside the cut-off text, so "you" and "closed" always show.
  assert.match(rule('.bank-list .bank-you'), /flex:\s*none/)
  assert.match(rule('.bank-list .bank-name em'), /flex:\s*none/)
  assert.match(js, /text\.className = 'bank-text'/)
  assert.match(js, /name\.append\(y\)/)
})

test('on narrow phones the tier moves under the answer', () => {
  const m = media('max-width: 480px')
  assert.match(m, /\.harvest-round \{ display: grid;/)
  assert.match(m, /\.harvest-round b \{ grid-column: 2; grid-row: 2;/)
})

test('tier icons have a closed outline at the top (no corn tassel chopped off by the icon edge)', () => {
  const { ART } = require('../icons.js')
  for (const name of ['popcorn', 'knee', 'stalk', 'bell', 'corn', 'fire']) {
    const rows = ART[name]
    assert.strictEqual(rows.length, 12, name)
    rows.forEach((row, y) => {
      assert.strictEqual(row.length, 12, `${name} row ${y}`)
      for (let x = 0; x < 12; x++) {
        if (row[x] === '.' || row[x] === 'k') continue
        // A coloured pixel needs something above it: outline or more colour, never the empty edge.
        assert.ok(y > 0 && rows[y - 1][x] !== '.', `${name}: colour at ${x},${y} is open at the top`)
      }
    })
  }
})

test('tier names have no hyphens: Sky High, Knee High', () => {
  for (const f of ['game.js', 'index.html', 'test.html', 'results.js', 'README.md']) {
    assert.doesNotMatch(read(f), /Sky-High|Knee-High/, f)
  }
  assert.match(js, /schooler: \{ label: 'Knee High'/)
  assert.match(js, /rare: \{ label: 'Sky High'/)
})

test('landmark captions and tier labels left half out of the grow window fade out', () => {
  assert.match(js, /function fitLabels\(T\)/)
  assert.match(js, /el\.world\.style\.transform = `translateY\(\$\{rest\}px\)`\n\s*fitLabels\(rest\)/, 'checked where the camera stops')
  assert.match(js, /if \(!h\) fitLabels\(/, 'every label comes back at the start of a round')
  assert.match(css, /#world \.marker\.off, #world \.line span\.off \{ opacity: 0; \}/)
})

test("on wide screens today's top-5 card lines up with the top-right buttons", () => {
  // The buttons end at the header's side padding; the fixed card must use the same right edge, at every width.
  const pad = css.match(/\nheader \{\s*padding: \S+ (\S+);/)[1]
  const card = css.match(/body:not\(\.playing\) #start \.top-today \{[^}]*position: fixed;[^}]*\}/)[0]
  assert.strictEqual(card.match(/; right: ([^;]+);/)[1], pad)
})

test("the title never runs under today's top-5 card on wide screens", () => {
  // Card: fixed, right 4vw, 250px wide. Title: centred, half its width is about 2.41em (Jersey, measured).
  const rule = css.match(/:has\(#start:not\(\[hidden\]\) #top-today:not\(\[hidden\]\)\) h1 \{ font-size: clamp\(64px, min\(11\.5vw, 17vh, \(46vw - 274px\) \/ 2\.45\), 164px\); \}/)
  assert.ok(rule, 'the title cap is in place while the card shows')
  for (let w = 1000; w <= 2560; w += 20) {
    for (const h of [600, 700, 800, 900, 1080, 1440]) {
      const font = Math.max(64, Math.min(0.115 * w, 0.17 * h, (0.46 * w - 274) / 2.45, 164))
      const titleRight = w / 2 + 2.41 * font, cardLeft = w - 0.04 * w - 250
      assert.ok(cardLeft - titleRight >= 16, `${w}x${h}: title ends ${titleRight.toFixed(0)}, card starts ${cardLeft.toFixed(0)}`)
    }
  }
})

test('streaks: today\'s plays are marked live, both screens show the streak, the curve uses the decimal text', () => {
  assert.match(js, /savePlayed\(playDay, \{ pts: totalPts, grid, rounds, live: mode === 'daily' \}\)/)
  assert.match(js, /Results\.streakOf\(history\(\), DAY\)/)
  assert.match(js, /-day streak: keep it going/)
  assert.match(js, /const pct = Results\.betterThanText\(mine, scores\)/)
  assert.match(read('index.html'), /<h2 id="total"><\/h2>\s*<p id="streak" class="streak" hidden><\/p>/)
  assert.match(css, /#count \.count-streak \{/)
})

test('the streak uses the pixel flame, not the emoji', () => {
  assert.match(js, /PixelIcons\.svg\('fire'\)\} \$\{streak\.current\}-day streak: keep it going/)
  assert.match(js, /el\.streak\.innerHTML = PixelIcons\.svg\('fire'\)/)
  assert.doesNotMatch(js, /🔥/)
})

test('Past Fields, How to play, What everyone said and the leaderboard close on a click outside the panel', () => {
  assert.match(js, /for \(const d of \['rules', 'calendar', 'leaders', 'said'\]\.map\(id => document\.getElementById\(id\)\)\)/)
  assert.match(js, /if \(pressedOutside && e\.target === d && outside\(e\)\) d\.close\(\)/)
})
