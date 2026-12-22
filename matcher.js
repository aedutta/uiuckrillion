// Answer matching for UIUC Krillion prompts. Works in the browser (window.KrillionMatcher)
// and in Node (require('./matcher.js')).
//
//   const m = KrillionMatcher.createMatcher(promptJson.answers)
//   m.match('murphs')  // { status: 'match', answer: {...}, method: 'fuzzy', distance: 1 }
//
// Statuses: 'match' (count it), 'ambiguous' (two answers about equally close: don't guess),
// 'none' (not on the list: log it for review).
(function (root) {
  'use strict'

  // Words that don't identify a place on their own. Dropped to get the "core" of a name,
  // so "Murphy's Pub", "murphys" and "the murphys bar" all compare as "murphys".
  const FILLER = new Set([
    'the', 'a', 'an', 'and', 'of', 'at', 'on', 'in',
    'bar', 'grill', 'pub', 'tavern', 'lounge', 'inn', 'brewery', 'brewing', 'brewpub', 'taproom',
    'cafe', 'caffe', 'coffee', 'coffeehouse', 'espresso', 'tea', 'bakery', 'bistro', 'diner',
    'restaurant', 'kitchen', 'eatery', 'house', 'shop', 'co', 'company', 'inc', 'llc',
    'pizza', 'pizzeria', 'hall', 'building', 'center', 'centre',
  ])

  function normalize(s) {
    return String(s == null ? '' : s)
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&amp;/g, '&').replace(/&/g, ' and ')
      .replace(/['’‘`´]/g, '')            // joe's -> joes
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/([a-z])(\d)/g, '$1 $2')   // cs124 -> cs 124
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim()
      // Roman numerals are numbers: "Calculus II" vs "Calculus III" must match exactly.
      .replace(/\b(i{1,3}|iv|v)\b/g, r => ROMAN[r])
  }
  const ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' }

  function tokens(norm) { return norm ? norm.split(' ') : [] }

  // "coffees", "bars" and "cafes" are filler too.
  const isFiller = w => FILLER.has(w) || (w.length > 3 && w.endsWith('s') && FILLER.has(w.slice(0, -1)))

  function core(norm) {
    const t = tokens(norm)
    const kept = t.filter(w => !isFiller(w))
    return (kept.length ? kept : t).join(' ')
  }

  const compact = s => s.replace(/ /g, '')
  const digitsOf = s => (s.match(/\d+/g) || []).join(' ')

  // Optimal string alignment distance (Levenshtein + adjacent transpositions), with an early
  // exit once every cell in a row exceeds `max`.
  function editDistance(a, b, max) {
    if (a === b) return 0
    const m = a.length, n = b.length
    if (Math.abs(m - n) > max) return max + 1
    let prev2 = null
    let prev = new Array(n + 1)
    for (let j = 0; j <= n; j++) prev[j] = j
    for (let i = 1; i <= m; i++) {
      const cur = new Array(n + 1)
      cur[0] = i
      let rowMin = cur[0]
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          v = Math.min(v, prev2[j - 2] + 1)
        }
        cur[j] = v
        if (v < rowMin) rowMin = v
      }
      if (rowMin > max) return max + 1
      prev2 = prev
      prev = cur
    }
    return prev[n]
  }

  // How many typos a string of this length can absorb.
  function allowance(len) {
    if (len <= 3) return 0
    if (len <= 5) return 1
    if (len <= 9) return 2
    if (len <= 14) return 3
    return 4
  }

  function createMatcher(answers, opts) {
    opts = opts || {}
    const minPrefix = opts.minPrefix || 5
    const forms = []          // { id, full, core, fullC, coreC, digits }
    const exact = new Map()   // normalized string -> Set(answer index)
    const tokenOwners = new Map() // core token -> Set(answer index)

    const addExact = (key, id) => {
      if (!key) return
      if (!exact.has(key)) exact.set(key, new Set())
      exact.get(key).add(id)
    }

    answers.forEach((a, id) => {
      const surfaces = [a.name, a.title].concat(a.aliases || []).filter(Boolean)
      for (const s of surfaces) {
        const full = normalize(s)
        if (!full) continue
        const c = core(full)
        forms.push({ id, full, core: c, fullC: compact(full), coreC: compact(c), digits: digitsOf(full) })
        addExact(full, id); addExact(compact(full), id)
        addExact(c, id); addExact(compact(c), id)
        for (const t of tokens(c)) {
          if (t.length >= 5 && !/\d/.test(t)) {
            if (!tokenOwners.has(t)) tokenOwners.set(t, new Set())
            tokenOwners.get(t).add(id)
          }
        }
      }
    })

    const result = (status, extra) => Object.assign({ status }, extra)
    const one = set => (set && set.size === 1 ? [...set][0] : null)

    function match(input) {
      const full = normalize(input)
      if (!full) return result('none', { reason: 'empty' })
      const c = core(full)
      const digits = digitsOf(full)

      // 1. Exact (normalized, filler-stripped, or space-insensitive)
      for (const key of [full, compact(full), c, compact(c)]) {
        const ids = exact.get(key)
        if (ids && ids.size === 1) return result('match', { answer: answers[one(ids)], method: 'exact', distance: 0 })
        if (ids && ids.size > 1) return result('ambiguous', { options: [...ids].map(i => answers[i]), method: 'exact' })
      }

      const q = compact(c)
      const qFull = compact(full)
      if (q.length < 2) return result('none', { reason: 'too short' })
      // Only filler words ("cafe", "the bar", "coffees") and no exact hit: never guess.
      if (tokens(full).every(isFiller)) return result('none', { reason: 'only generic words' })

      // 2. Fuzzy: best distance per answer. Digits must match exactly.
      const best = new Map() // id -> distance
      for (const f of forms) {
        if (f.digits !== digits) continue
        for (const [inp, cand] of [[q, f.coreC], [qFull, f.fullC]]) {
          // Judge by the shorter side, so a missing whole word ("library" vs "law library") is not a typo.
          const max = Math.min(allowance(cand.length), allowance(inp.length))
          if (max === 0) continue
          // Digits already match exactly (filtered above), so any edits are in the letters.
          let d = editDistance(inp, cand, max)
          // A different first letter is rarer than a later typo; make it cost a bit more.
          if (d <= max && inp[0] !== cand[0]) d += 0.5
          if (d <= max && (!best.has(f.id) || d < best.get(f.id))) best.set(f.id, d)
        }
      }
      const ranked = [...best.entries()].sort((x, y) => x[1] - y[1])
      if (ranked.length) {
        const [id1, d1] = ranked[0]
        const second = ranked[1]
        if (!second || second[1] - d1 >= 1) {
          return result('match', { answer: answers[id1], method: 'fuzzy', distance: d1 })
        }
        return result('ambiguous', { options: ranked.slice(0, 3).map(([i]) => answers[i]), method: 'fuzzy' })
      }

      // 3. Cut off mid-answer: a unique prefix of some form.
      if (qFull.length >= minPrefix && !digits) {
        const ids = new Set()
        for (const f of forms) {
          if (f.fullC.startsWith(qFull) || f.coreC.startsWith(q)) ids.add(f.id)
        }
        if (ids.size === 1) return result('match', { answer: answers[one(ids)], method: 'prefix', distance: 0 })
        if (ids.size > 1) return result('ambiguous', { options: [...ids].slice(0, 3).map(i => answers[i]), method: 'prefix' })
      }

      // 4. One distinctive word ("paradiso" -> Caffe Paradiso), with typo tolerance.
      const words = tokens(c)
      if (words.length === 1 && q.length >= 5 && !digits) {
        const ids = new Set()
        for (const [tok, owners] of tokenOwners) {
          if (owners.size !== 1) continue
          if (editDistance(q, tok, allowance(tok.length) - 1) <= allowance(tok.length) - 1) ids.add(one(owners))
        }
        if (ids.size === 1) return result('match', { answer: answers[one(ids)], method: 'word', distance: 0 })
      }

      return result('none', { reason: 'no close answer' })
    }

    return { match, size: answers.length, forms: forms.length }
  }

  // The same place is often an answer to several prompts, and each list grew its own nicknames ("Chem Annex"
  // was on the Main Quad list but not the buildings list). Give every answer the names and aliases its
  // same-named twins carry on other lists, unless one would collide with a different answer on this list.
  // Answers keep their identity; only their alias arrays grow. Run it once, before building matchers.
  function shareAliases(prompts) {
    const twins = new Map()
    for (const p of prompts) for (const a of p.answers || []) {
      const key = normalize(a.name)
      if (!twins.has(key)) twins.set(key, [])
      twins.get(key).push({ p, forms: [a.name, ...(a.aliases || [])] })
    }
    let added = 0
    for (const p of prompts) {
      const owner = new Map()
      for (const a of p.answers || []) for (const f of [a.name, ...(a.aliases || [])]) {
        const n = normalize(f)
        owner.set(n, owner.has(n) && owner.get(n) !== a ? null : a)
      }
      for (const a of p.answers || []) {
        const extra = []
        for (const t of twins.get(normalize(a.name)) || []) {
          if (t.p === p) continue
          for (const f of t.forms) {
            const n = normalize(f)
            if (!n || owner.has(n)) continue
            owner.set(n, a)
            extra.push(f)
          }
        }
        if (extra.length) { a.aliases = [...(a.aliases || []), ...extra]; added += extra.length }
      }
    }
    return added
  }

  const api = { createMatcher, normalize, core, editDistance, allowance, shareAliases }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.KrillionMatcher = api
})(typeof self !== 'undefined' ? self : this)
