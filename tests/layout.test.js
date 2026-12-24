const test = require('node:test')
const assert = require('node:assert')
const { fitSquirrel } = require('../layout.js')

const GAP = 14, MIN = 40
const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h })
// Where the squirrel ends up after a fit (it's pinned by its left and bottom edges).
function apply(sq, fit) {
  if (!fit) return sq
  if (fit.hidden) return null
  const h = fit.width * (sq.bottom - sq.top) / (sq.right - sq.left)
  const left = sq.left - fit.shift
  return { left, right: left + fit.width, top: sq.bottom - h, bottom: sq.bottom }
}
const touches = (a, b, gap) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap

test('a squirrel already clear of the card is left alone', () => {
  assert.strictEqual(fitSquirrel(rect(20, 600, 150, 137), rect(400, 600, 640, 140)), null)
})

test('it slides left before it shrinks', () => {
  // 1440x900 start screen: the squirrel at left 14% reached into the centered 640px card.
  const sq = rect(202, 661, 216, 198), card = rect(400, 726, 640, 147)
  const fit = fitSquirrel(sq, card)
  assert.strictEqual(fit.width, 216)                  // full size: there is room once it moves left
  assert.ok(fit.shift > 0)
  const out = apply(sq, fit)
  assert.ok(!touches(out, card, GAP))
  assert.ok(out.left >= 12)
})

test('it shrinks when sliding is not enough, and hides when even a small one will not fit', () => {
  const card = rect(70, 800, 640, 150)               // a 780px-wide window leaves a 70px gutter
  const fit = fitSquirrel(rect(31, 820, 117, 107), card)
  assert.ok(fit.width >= MIN && fit.width < 117)
  assert.ok(!touches(apply(rect(31, 820, 117, 107), fit), card, GAP))
  assert.deepStrictEqual(fitSquirrel(rect(20, 820, 117, 107), rect(40, 800, 700, 150)), { hidden: true })
})

test('it can sit below the card instead when that leaves it bigger', () => {
  // A full-width card high up the screen, the squirrel low down: it fits under the card.
  const sq = rect(20, 500, 120, 110), card = rect(0, 100, 400, 420)
  const fit = fitSquirrel(sq, card)
  assert.strictEqual(fit.shift, 0)
  const out = apply(sq, fit)
  assert.ok(out.top >= card.bottom + GAP - 1)
})

test('across thousands of layouts it never overlaps the card and never grows', () => {
  let checked = 0, hidden = 0
  for (let vw = 320; vw <= 2560; vw += 60) {
    for (let vh = 480; vh <= 1440; vh += 120) {
      for (const cardW of [430, 640, 720, Math.min(vw - 32, 640)]) {
        for (const cardH of [120, 147, 400, vh - 200]) {
          const card = rect(Math.max(0, (vw - cardW) / 2), vh - cardH - 30, Math.min(cardW, vw), cardH)
          const w = Math.max(48, Math.min(vw * 0.15, vh * 0.25))
          for (const leftPct of [0.04, 0.09, 0.14]) {
            const sq = rect(vw * leftPct, vh * 0.93 - w * 44 / 48, w, w * 44 / 48)
            const fit = fitSquirrel(sq, card)
            const out = apply(sq, fit)
            checked++
            if (!out) { hidden++; continue }
            assert.ok(!(out.left < card.right && out.right > card.left && out.top < card.bottom && out.bottom > card.top),
              `overlap at ${vw}x${vh}, card ${cardW}x${cardH}, left ${leftPct}`)
            assert.ok(out.right - out.left <= w + 1e-9)
            if (fit) assert.ok(fit.width >= MIN)
          }
        }
      }
    }
  }
  assert.ok(checked > 5000)
  assert.ok(hidden < checked)
})
