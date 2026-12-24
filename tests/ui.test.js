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
const ART = 288 / 480   // assets/quad*.png are 480x288

test('the background is pinned to the window, so a long results page never stretches it', () => {
  assert.match(base, /position:\s*fixed/)
  assert.doesNotMatch(base, /100% 100%/, 'the art is not sized to fill both ways (that distorts it)')
  assert.doesNotMatch(css, /body::before\s*\{[^}]*background-size:\s*auto 100%/, 'no height-only fit left over')
})

test('the background keeps the art’s shape: width from the formula, height auto', () => {
  assert.match(base, /background-size:\s*var\(--w\) auto,/)
  assert.match(base, /calc\(100% - \.6 \* var\(--w\) \+ 2px\)/, 'the sky layer starts where the art ends')
})

test('the art always spans the window width and the sky fills any gap above it', () => {
  for (const vw of [761, 900, 1000, 1280, 1440, 1920, 2400, 3440])
    for (const vh of [500, 700, 800, 900, 1100, 1400]) {
      const w = artWidth(vw, vh), h = w * ART
      assert.ok(w >= vw - 1e-6, `${vw}x${vh}: art ${w} narrower than the window`)
      assert.ok(h >= vh - 1e-6 || vh - h + 2 > 0, `${vw}x${vh}: gap with no sky`)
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

test('phones show the whole scene full-width', () => {
  assert.match(css, /@media \(max-width: 760px\) \{\s*body::before \{ --w: 100vw; \}/)
})

test('each theme sets its own art, and only the art layer (so night and snow keep the same shape)', () => {
  for (const sel of ['html.dark body::before', 'html.xmas body::before', 'html.xmas.dark body::before']) {
    const r = rule(sel)
    assert.match(r, /--art:\s*url\(/, sel)
    assert.doesNotMatch(r, /background-image|background-size/, `${sel} must not override the sizing`)
  }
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
