// Layout math kept free of the page so it can be tested in Node (tests/layout.test.js).
;(function (root) {
  // The squirrel must never sit on the card. Given where the squirrel would be at its CSS size and where the
  // card is (both {left, right, top, bottom} in px), say how to change it:
  //   null                       it's clear of the card already; leave it
  //   { hidden: true }           no room for even a small one (narrower than `min`)
  //   { width, shift }           make it `width` px wide and move it `shift` px left (it's pinned by its left
  //                              and bottom edges, so a smaller one shrinks toward its bottom-left corner)
  // It first slides toward the window's left edge (no closer than `edge`), then shrinks to end `gap` short of
  // the card; or it shrinks to start `gap` below the card, whichever leaves it bigger.
  function fitSquirrel(sq, card, { gap = 14, edge = 12, min = 40 } = {}) {
    const w0 = sq.right - sq.left, h0 = sq.bottom - sq.top
    if (!(w0 > 0) || !(h0 > 0) || !(card.right > card.left)) return null
    const hit = sq.left < card.right + gap && sq.right > card.left - gap && sq.top < card.bottom + gap && sq.bottom > card.top - gap
    if (!hit) return null
    const ratio = w0 / h0
    const left = Math.min(sq.left, edge)                     // how far left it may go (never past where it started)
    const beside = card.left - gap - left                    // widest it can be and still end left of the card
    const below = (sq.bottom - card.bottom - gap) * ratio    // widest it can be and still start under the card
    if (Math.max(beside, below) < min) return { hidden: true }
    if (beside >= below) {
      const width = Math.floor(Math.min(w0, beside))
      return { width, shift: Math.max(0, sq.left + width - (card.left - gap)) }
    }
    return { width: Math.floor(Math.min(w0, below)), shift: 0 }
  }

  const api = { fitSquirrel }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.KrillionLayout = api
})(typeof window !== 'undefined' ? window : globalThis)
