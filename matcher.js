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
      .replace(/[α-ω]/g, c => ' ' + (GREEK[c] || '') + ' ')   // ΤΚΕ -> tau kappa epsilon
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
  // Greek letters typed on a Greek keyboard, spelled out the way the lists name them.
  const GREEK = Object.fromEntries([...'αβγδεζηθικλμνξοπρςστυφχψω'].map((c, k) => [c, [
    'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu', 'nu',
    'xi', 'omicron', 'pi', 'rho', 'sigma', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega'][k]]))

  function tokens(norm) { return norm ? norm.split(' ') : [] }

  // "coffees", "bars" and "cafes" are filler too.
  const isFiller = w => FILLER.has(w) || (w.length > 3 && w.endsWith('s') && FILLER.has(w.slice(0, -1)))

  function core(norm, extra) {
    const t = tokens(norm)
    const kept = t.filter(w => !isFiller(w) && !(extra && extra.has(w)))
    return (kept.length ? kept : t).join(' ')
  }

  // Filler words that still say what KIND of place it is. "Lincoln Hall" is not "Lincoln" (Avenue) and
  // "Evans Hall" is not Bob Evans: if the guess has one of these, the answer it matches must have it too.
  // (Leaving it off is fine: "Altgeld" still finds Altgeld Hall.)
  const KIND = new Set(['hall', 'building', 'center', 'house', 'inn'])
  const kindsOf = norm => tokens(norm)
    .map(w => (w === 'centre' || w === 'centres' ? 'center' : w.length > 3 && w.endsWith('s') && KIND.has(w.slice(0, -1)) ? w.slice(0, -1) : w))
    .filter(w => KIND.has(w))
  const hasKinds = (need, have) => need.every(w => have.includes(w))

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
    // Extra filler words for one prompt, e.g. "east"/"west" for streets ("East John Street" is John Street).
    const extra = new Set((opts.filler || []).map(w => normalize(w)))
    const coreOf = n => core(n, extra)
    // Course prompts: subject words students use ("psych 100" -> "psyc 100"), and the real subject codes,
    // so "ECE 449" keeps its subject instead of typo-jumping to ACE 449. A made-up subject ("mtah 241")
    // can still be a typo.
    const rewrite = Object.entries(opts.rewrite || {}).map(([a, b]) => [normalize(a), normalize(b)]).sort((x, y) => y[0].length - x[0].length)
    const subjects = opts.subjects ? new Set(opts.subjects.map(normalize)) : null
    const fill = w => isFiller(w) || extra.has(w)
    const forms = []          // { id, full, core, fullC, coreC, digits, kinds }
    const fullExact = new Map()   // a name or alias as written (normalized, or without spaces) -> Set(answer index)
    const coreExact = new Map()   // the same with filler words dropped
    const tokenOwners = new Map() // core token -> Set(answer index)

    const addTo = (map, key, id) => {
      if (!key) return
      if (!map.has(key)) map.set(key, new Set())
      map.get(key).add(id)
    }

    answers.forEach((a, id) => {
      const surfaces = [a.name, a.title].concat(a.aliases || []).filter(Boolean)
      for (const s of surfaces) {
        const full = normalize(s)
        if (!full) continue
        const c = coreOf(full)
        forms.push({ id, full, core: c, fullC: compact(full), coreC: compact(c), digits: digitsOf(full), kinds: kindsOf(full) })
        addTo(fullExact, full, id); addTo(fullExact, compact(full), id)
        addTo(coreExact, c, id); addTo(coreExact, compact(c), id)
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
      let full = normalize(input)
      if (!full) return result('none', { reason: 'empty' })
      for (const [a, b] of rewrite) {
        if (full.startsWith(a + ' ') && /^\d/.test(full.slice(a.length + 1))) { full = b + full.slice(a.length); break }
      }
      const code = subjects && /^([a-z]+) (\d{3})$/.exec(full)
      const c = coreOf(full)
      const digits = digitsOf(full)
      const kinds = kindsOf(full)
      // Can this answer's form be reached through its core, given the kind words the guess used?
      const kindOk = f => hasKinds(kinds, f.kinds)
      const idKindOk = (id, key) => forms.some(f => f.id === id && [f.full, f.fullC, f.core, f.coreC].includes(key) && kindOk(f))
      const exactResult = ids => ids.size === 1
        ? result('match', { answer: answers[one(ids)], method: 'exact', distance: 0 })
        : result('ambiguous', { options: [...ids].map(i => answers[i]), method: 'exact' })

      // 1a. Exact: the guess is a name or alias as written. This beats a match that needs filler dropped,
      //     so "isr" is ISR on the dining list even though "ISR cafe" (InfiniTEA) also cores to "isr".
      for (const key of [full, compact(full)]) {
        const ids = fullExact.get(key)
        if (ids) return exactResult(ids)
      }
      // 1b. Exact once filler words are dropped from the guess and/or the answer ("the murphys bar").
      //     Through the core, only answers that also carry the guess's kind words.
      for (const key of [full, compact(full), c, compact(c)]) {
        let ids = new Set([...(coreExact.get(key) || []), ...(key === c || key === compact(c) ? fullExact.get(key) || [] : [])])
        if (kinds.length) ids = new Set([...ids].filter(id => idKindOk(id, key)))
        if (ids.size) return exactResult(ids)
      }

      // A course code followed by what students call it ("econ 102 micro", "cs 233 comp arch"): the code decides.
      const coded = subjects && /^([a-z]+) ?(\d{3}) (.+)$/.exec(full)
      if (coded && subjects.has(coded[1])) {
        const ids = fullExact.get(`${coded[1]} ${coded[2]}`)
        if (ids) return exactResult(ids)
      }

      // A real course code that is not on this list is not a typo of another one.
      if (code && subjects.has(code[1])) return result('none', { reason: 'no such course here' })

      const q = compact(c)
      const qFull = compact(full)
      if (q.length < 2) return result('none', { reason: 'too short' })
      // Only filler words ("cafe", "the bar", "coffees") and no exact hit: never guess.
      if (tokens(full).every(fill)) return result('none', { reason: 'only generic words' })

      // 2. Fuzzy: best distance per answer. Digits must match exactly.
      const best = new Map() // id -> distance
      for (const f of forms) {
        if (f.digits !== digits) continue
        if (!kindOk(f)) continue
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
          // A guess that names its kind ("lincoln hall") is not cut off mid-name: only the full form counts.
          // The core of the guess must itself be long enough ("the arc" is not a cut-off "Archives …").
          if (f.fullC.startsWith(qFull) || (!kinds.length && q.length >= minPrefix && f.coreC.startsWith(q))) ids.add(f.id)
        }
        if (ids.size === 1) return result('match', { answer: answers[one(ids)], method: 'prefix', distance: 0 })
        if (ids.size > 1) return result('ambiguous', { options: [...ids].slice(0, 3).map(i => answers[i]), method: 'prefix' })
      }

      // 4. One distinctive word ("paradiso" -> Caffe Paradiso), with typo tolerance.
      const words = tokens(c)
      // Only for a guess that is just that word: "lincoln hall" is not a cut-down "Lincoln Avenue Residence Halls".
      if (words.length === 1 && q.length >= 5 && !digits && !kinds.length) {
        const ids = new Set(), shared = new Set()
        for (const [tok, owners] of tokenOwners) {
          if (owners.size > 3) continue
          if (editDistance(q, tok, allowance(tok.length) - 1) > allowance(tok.length) - 1) continue
          if (owners.size === 1) ids.add(one(owners))
          else for (const id of owners) shared.add(id)
        }
        if (ids.size === 1) return result('match', { answer: answers[one(ids)], method: 'word', distance: 0 })
        // A word two or three answers share ("malatang"): offer them.
        if (!ids.size && shared.size >= 2 && shared.size <= 3) return result('ambiguous', { options: [...shared].map(i => answers[i]), method: 'word' })
      }

      return result('none', { reason: 'no close answer' })
    }

    return { match, size: answers.length, forms: forms.length }
  }

  // The same place is often an answer to several prompts, and each list grew its own nicknames ("Chem Annex"
  // was on the Main Quad list but not the buildings list). Give every answer the names and aliases its
  // same-named twins carry on other lists, unless one would collide with a different answer on this list,
  // by any of the keys the matcher looks up (as written, without spaces, or with filler words dropped).
  // Opt out per list ("share_aliases": false) or per answer ("share": false) when a name means different
  // things on different lists (varsity vs intramural Basketball; Latitude the dining station vs the apartments).
  // Answers keep their identity; only their alias arrays grow. Run it once, before building matchers.
  function shareAliases(prompts) {
    const keysOf = f => {
      const n = normalize(f), c = core(n)
      return [...new Set([n, compact(n), c, compact(c)])].filter(Boolean)
    }
    const sharing = p => p.share_aliases !== false
    // "CHEM 232" (classes) and "CHEM 232: Elementary Organic Chemistry I" (weed-outs) are the same course.
    const twinKey = name => { const m = /^([A-Za-z]{2,5}) ?(\d{3})\b/.exec(name); return m ? normalize(m[1] + ' ' + m[2]) : normalize(name) }
    const twins = new Map()
    for (const p of prompts) {
      if (!sharing(p)) continue
      for (const a of p.answers || []) {
        if (a.share === false) continue
        const key = twinKey(a.name)
        if (!twins.has(key)) twins.set(key, [])
        twins.get(key).push({ p, forms: [a.name, ...(a.aliases || [])] })
      }
    }
    let added = 0
    for (const p of prompts) {
      if (!sharing(p)) continue
      const owner = new Map() // key -> answer, or null when two answers already share it
      const own = (k, a) => owner.set(k, owner.has(k) && owner.get(k) !== a ? null : a)
      for (const a of p.answers || []) for (const f of [a.name, ...(a.aliases || [])]) for (const k of keysOf(f)) own(k, a)
      for (const a of p.answers || []) {
        if (a.share === false) continue
        const mine = new Set([a.name, ...(a.aliases || [])].map(normalize))
        const extra = []
        for (const t of twins.get(twinKey(a.name)) || []) {
          if (t.p === p) continue
          for (const f of t.forms) {
            const n = normalize(f)
            if (!n || mine.has(n)) continue
            const keys = keysOf(f)
            if (keys.some(k => owner.has(k) && owner.get(k) !== a)) continue
            for (const k of keys) owner.set(k, a)
            mine.add(n)
            extra.push(f)
          }
        }
        if (extra.length) { a.aliases = [...(a.aliases || []), ...extra]; added += extra.length }
      }
    }
    return added
  }

  // A list can count answers from other lists: date_spots has "borrow": { "from": ["coffee", ...], "tier": "deep_cut" },
  // so any open café, restaurant or bar we know elsewhere is a fine first-date answer. Borrowed answers are copies
  // (marked borrowed: <source key>) at the borrow tier. Skipped: closed places, anything the list already has by an
  // exact name or alias, anything the list deliberately leaves out (excluded), and repeats across source lists.
  // Run it after shareAliases and before building matchers.
  function borrowAnswers(prompts) {
    const byKey = new Map(prompts.map(p => [p.key, p]))
    let added = 0
    for (const p of prompts) {
      const b = p.borrow
      if (!b || !Array.isArray(b.from)) continue
      const ex = p.excluded || {}
      const taken = new Set()
      for (const a of p.answers || []) for (const f of [a.name, ...(a.aliases || [])]) taken.add(normalize(f))
      for (const x of [...(ex.out_of_scope || []), ...(ex.rejected || [])]) if (x && x.name) taken.add(normalize(x.name))
      const extra = []
      for (const key of b.from) {
        const src = byKey.get(key)
        if (!src || src === p) continue
        for (const a of src.answers || []) {
          if (a.status === 'closed') continue
          const forms = [a.name, ...(a.aliases || [])].filter(f => normalize(f))
          if (forms.some(f => taken.has(normalize(f)))) continue
          for (const f of forms) taken.add(normalize(f))
          extra.push({ name: a.name, aliases: (a.aliases || []).slice(), tier: b.tier || 'deep_cut',
            status: a.status || 'open', area: a.area || '', borrowed: key })
        }
      }
      p.answers = [...(p.answers || []), ...extra]
      added += extra.length
    }
    return added
  }

  const api = { createMatcher, normalize, core, editDistance, allowance, shareAliases, borrowAnswers }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.KrillionMatcher = api
})(typeof self !== 'undefined' ? self : this)
