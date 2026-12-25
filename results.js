// Results-screen math, kept free of the page so it can be tested in Node (tests/results.test.js):
// the "Better than X%" line, the smooth score curve, The Harvest's answer lists, and the localhost mock crowd.
;(function (root) {
  const MAX_PTS = 500   // 5 rounds x 100
  // Rarest first: the order of The Harvest's tier chips and of each answer list.
  const TIER_ORDER = ['krillion', 'deep_cut', 'rare', 'schooler', 'plankton']

  // Share of the day's scores strictly below yours, as a whole percent rounded down (a tie doesn't count as beaten).
  function betterThan(mine, scores) {
    if (!scores || !scores.length) return 0
    return Math.floor(100 * scores.filter(x => x < mine).length / scores.length)
  }
  // The same share as text for the results line. From 99% up a whole number hides how good it was (99% of 2,000
  // players is anything from 1,980 to 1,999 beaten), so it gets a tenth, still rounded down: "99.6", "99.0".
  function betterThanText(mine, scores) {
    if (!scores || !scores.length) return '0'
    const share = scores.filter(x => x < mine).length / scores.length
    if (share < 0.99) return String(Math.floor(100 * share))
    if (share >= 1) return '100'
    return (Math.floor(1000 * share + 1e-9) / 10).toFixed(1)
  }

  // ---------- streak: Fields in a row played on their own day (Wordle-style) ----------
  // history: the browser's saved days, { 'YYYY-MM-DD': { live?, ... } }. A day counts unless it was played later
  // from Past Fields (live: false); days saved before the flag existed count. today: the game day as a day
  // number (days since 1970, game days, so the 9 am switch is already built in). Not having played yet today
  // keeps yesterday's streak alive until the next switch.
  function streakOf(history, today) {
    const dayNo = iso => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5)
    const days = new Set()
    for (const [iso, rec] of Object.entries(history || {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && rec && rec.live !== false) days.add(dayNo(iso))
    }
    const playedToday = days.has(today)
    let current = 0
    for (let d = playedToday ? today : today - 1; days.has(d); d--) current++
    let best = 0
    for (const d of days) {
      if (days.has(d - 1)) continue   // only start counting at the first day of a run
      let n = 0
      while (days.has(d + n)) n++
      best = Math.max(best, n)
    }
    return { current, best, playedToday }
  }

  // The score curve: a Gaussian kernel density of the scores over 0..max, at n+1 evenly spaced points, scaled
  // so the peak is 1. The bandwidth follows the spread (Silverman's rule), kept between 18 and 45 points so a
  // handful of scores doesn't draw spikes and a big crowd doesn't flatten out.
  function scoreCurve(scores, max = MAX_PTS, n = 64) {
    const list = (scores || []).filter(x => x >= 0 && x <= max)
    const xs = Array.from({ length: n + 1 }, (_, k) => k * max / n)
    if (!list.length) return xs.map(x => ({ x, y: 0 }))
    const mean = list.reduce((a, b) => a + b, 0) / list.length
    const sd = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length) || 30
    const bw = Math.max(18, Math.min(45, 1.06 * sd * Math.pow(list.length, -0.2)))
    const ys = xs.map(x => list.reduce((a, v) => a + Math.exp(-((x - v) ** 2) / (2 * bw * bw)), 0))
    const peak = Math.max(...ys) || 1
    return xs.map((x, k) => ({ x, y: ys[k] / peak }))
  }

  // One round's answer list for The Harvest: every answer with the tier it scores (tierOf), and its name and
  // aliases normalized for search. Rarest tier first, then A-Z.
  function bankEntries(answers, tierOf, normalize) {
    return answers.map(a => ({ a, tier: tierOf(a), find: [a.name, ...(a.aliases || [])].map(normalize).join(' / ') }))
      .sort((x, y) => TIER_ORDER.indexOf(x.tier) - TIER_ORDER.indexOf(y.tier) || x.a.name.localeCompare(y.a.name))
  }
  // How many answers each tier chip holds, plus `all`.
  function tierCounts(list) {
    const counts = { all: list.length }
    for (const x of list) counts[x.tier] = (counts[x.tier] || 0) + 1
    return counts
  }
  // The search box: every typed word must appear somewhere in the name or an alias ("intro computer science"
  // finds CS 124 by its alias), within the chosen tier ('all' for every tier).
  function searchWords(text, normalize) {
    return normalize(text).split(' ').filter(Boolean)
  }
  function filterBank(list, tier, words) {
    return list.filter(x => (tier === 'all' || x.tier === tier) && words.every(w => x.find.includes(w)))
  }

  // Localhost ?mock=1: a made-up crowd for the leaderboard and score curve, shaped like the real reply
  // (?view=leaders&day=). The same day always gets the same crowd. Each mock player plays 5 rounds:
  // miss 15%, Popcorn 30%, Knee High 25%, Sky High 18%, Bell Tower 10%, Cornillion 2%.
  const MOCK_ODDS = [[0.15, 0], [0.45, 10], [0.70, 30], [0.88, 60], [0.98, 85], [1, 100]]
  const MOCK_NAMES = ['Grainger Ghost', 'Quad Squirrel', 'Murphy’s Regular', 'Altgeld Bells', 'Anonymous Squirrel',
    'Green St Walker', 'Union Napper', 'Ike Diner', 'Siebel Night Owl', 'Alma Fan']
  function mockLeaders(day, count = 240) {
    let seed = [...String(day)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const round = () => { const x = rnd(); return MOCK_ODDS.find(o => x < o[0])[1] }
    const EMOJI = { 0: '🟫', 10: '🍿', 30: '🌿', 60: '🌾', 85: '🔔', 100: '🌽' }   // the share grid's tier emoji
    const players = Array.from({ length: count }, (_, k) => {
      const rounds = Array.from({ length: 5 }, round)
      return { id: `mock${k}`, name: MOCK_NAMES[k % MOCK_NAMES.length], pts: rounds.reduce((a, b) => a + b, 0),
        grid: rounds.map(r => EMOJI[r]).join('') }
    })
    players.sort((a, b) => b.pts - a.pts)
    return { updated: new Date().toISOString(), day, players: players.length, top: players, scores: players.map(p => p.pts) }
  }

  // ---------- What everyone said: one question's answer counts from a finished day (/api/answers) ----------
  // answers: the question's answer list; tierOf(answer): the tier it scores; tally: { players, answers: { name: n,
  // '': missed } }; gem: the Cornillion's name. Only names on the list count, so nothing made up is ever shown.
  // common: the 5 most said. rare: up to 4 Bell Tower / Sky High finds not already in common, rarest tier first,
  // then fewest players. gem: the Cornillion and how many found it (0 if no one did). rank(name): 1 for the most
  // said answer (ties share a rank), 0 for a name no one said.
  function answerStats(answers, tierOf, tally, gem, { top = 5, rareCount = 4 } = {}) {
    const byName = new Map((answers || []).map(a => [a.name, a]))
    const counts = (tally && tally.answers) || {}
    const rows = []
    for (const [name, raw] of Object.entries(counts)) {
      const a = name && byName.get(name), n = Math.floor(Number(raw))
      if (a && n > 0) rows.push({ name, n, tier: tierOf(a) })
    }
    const players = Math.max(Math.floor(Number(tally && tally.players)) || 0, rows.reduce((m, r) => Math.max(m, r.n), 0))
    const missed = Math.max(0, Math.floor(Number(counts[''])) || 0)
    const common = rows.slice().sort((x, y) => y.n - x.n || x.name.localeCompare(y.name)).slice(0, top)
    const rare = rows.filter(r => (r.tier === 'deep_cut' || r.tier === 'rare') && !common.includes(r))
      .sort((x, y) => TIER_ORDER.indexOf(x.tier) - TIER_ORDER.indexOf(y.tier) || x.n - y.n || x.name.localeCompare(y.name))
      .slice(0, rareCount)
    const gemRow = gem && byName.has(gem) ? rows.find(r => r.name === gem) || { name: gem, n: 0, tier: 'krillion' } : null
    const count = name => (rows.find(r => r.name === name) || { n: 0 }).n
    const rank = name => { const n = count(name); return n ? 1 + rows.filter(r => r.n > n).length : 0 }
    return { players, missed, common, rare, gem: gemRow, count, rank }
  }
  // "41%", "<1%" for a sliver, '' when there's nothing to divide by.
  function sharePct(n, players) {
    if (!players || !(n > 0)) return ''
    const pct = 100 * n / players
    return pct < 1 ? '<1%' : `${Math.round(pct)}%`
  }
  // Localhost ?mock=1: made-up answer counts for a day, in /api/answers' shape. prompts: [{ key, answers: [{ name,
  // tier }] }], tiers already worked out. Same odds as mockLeaders; the same day always gets the same counts.
  function mockAnswers(day, prompts, count = 240) {
    let seed = [...String(day) + 'answers'].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const TIERS = [[0.15, null], [0.45, 'plankton'], [0.70, 'schooler'], [0.88, 'rare'], [0.985, 'deep_cut'], [1, 'krillion']]
    const out = {}
    for (const p of prompts) {
      const byTier = {}
      for (const a of p.answers) (byTier[a.tier] = byTier[a.tier] || []).push(a.name)
      // Popular answers are popular: within a tier, the first few names take most of the picks.
      for (const t in byTier) byTier[t] = byTier[t].slice(0, t === 'plankton' || t === 'schooler' ? 6 : 40)
      const answers = {}
      for (let k = 0; k < count; k++) {
        const x = rnd(), tier = TIERS.find(o => x < o[0])[1]
        const names = tier && byTier[tier]
        const name = names && names.length ? names[Math.floor(Math.pow(rnd(), 2) * names.length)] : ''
        answers[name] = (answers[name] || 0) + 1
      }
      out[p.key] = { players: count, answers }
    }
    return { updated: new Date().toISOString(), day, prompts: out }
  }

  // ---------- the game day: it turns over at 9 am Central time, for every player wherever they are ----------
  // Day D's Field runs from 9 am Central on D to 9 am the next day, so a late night still counts as that day.
  // (The names say "midnight" from when the day turned at 12 am; they mean the turnover.)
  const CENTRAL = 'America/Chicago'
  const TURNOVER_HOUR = 9
  const central = new Intl.DateTimeFormat('en-CA', { timeZone: CENTRAL, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
  // The game day at an instant, as YYYY-MM-DD: the Central date, or the day before until 9 am on the Central clock
  // (wall-clock hours, so the turnover stays at 9 am on daylight-saving days too). `launch` (YYYY-MM-DD): on
  // launch day the first Field is open from midnight, not only from 9 am.
  function centralDay(at = new Date(), launch = '') {
    const p = {}
    for (const x of central.formatToParts(at)) p[x.type] = x.value
    const date = `${p.year}-${p.month}-${p.day}`
    if (Number(p.hour) >= TURNOVER_HOUR || date === launch) return date
    const d = new Date(`${date}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - 1)
    return d.toISOString().slice(0, 10)
  }
  // The plain calendar date in Central time, YYYY-MM-DD, with no 9 am turnover: for date-specific touches like
  // the holiday greeting, where Merry Christmas should start at midnight.
  function centralDate(at = new Date()) {
    const p = {}
    for (const x of central.formatToParts(at)) p[x.type] = x.value
    return `${p.year}-${p.month}-${p.day}`
  }
  // Milliseconds from an instant to the next turnover, 9 am Central (daylight saving included: it measures to
  // the real next change of game day). Pass the same `launch` as centralDay.
  function msToMidnight(at = new Date(), launch = '') {
    const today = centralDay(at, launch)
    let lo = at.getTime(), hi = lo + 34 * 3600e3        // the next turnover is within 34 hours (launch day: 33)
    while (hi - lo > 500) {                              // the first instant whose game day isn't today
      const mid = (lo + hi) / 2
      if (centralDay(new Date(mid), launch) === today) lo = mid
      else hi = mid
    }
    return Math.round(hi - at.getTime())
  }
  // What an open page does once the Central date has moved past the Field it shows. Mid-round: let the
  // round and game finish. A dialog open: wait until it closes (don't lose what was typed). Results on screen:
  // offer the new Field (don't yank away the score being looked at). Anywhere else: load the new Field now.
  function midnightAction({ changed, playing, onResults, dialogOpen }) {
    if (!changed) return 'none'
    if (onResults) return 'offer'
    if (playing || dialogOpen) return 'wait'
    return 'reload'
  }

  const api = { MAX_PTS, TIER_ORDER, betterThan, betterThanText, streakOf, scoreCurve, bankEntries, tierCounts, searchWords, filterBank, mockLeaders,
    answerStats, sharePct, mockAnswers, centralDay, centralDate, msToMidnight, midnightAction }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.KrillionResults = api
})(typeof window !== 'undefined' ? window : globalThis)
