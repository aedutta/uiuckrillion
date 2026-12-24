const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const R = require('../results.js')
const { normalize } = require('../matcher.js')

const root = path.join(__dirname, '..')
const prompt = key => JSON.parse(fs.readFileSync(path.join(root, 'prompts', `${key}.json`), 'utf8'))
const fileTier = a => a.tier || 'rare'

test('"Better than X%" counts only scores strictly below yours, rounded down', () => {
  assert.strictEqual(R.betterThan(230, [100, 200, 230, 300]), 50)       // the tie at 230 isn't beaten
  assert.strictEqual(R.betterThan(500, [100, 200, 300]), 100)
  assert.strictEqual(R.betterThan(0, [0, 10, 20]), 0)
  assert.strictEqual(R.betterThan(250, [100, 200, 300]), 66)            // 66.67 rounds down
  assert.strictEqual(R.betterThan(250, []), 0)
})

test('the score curve spans 0-500, peaks at 1 and sits where the scores are', () => {
  const scores = [180, 190, 200, 200, 210, 220, 400]
  const c = R.scoreCurve(scores, 500, 64)
  assert.strictEqual(c.length, 65)
  assert.strictEqual(c[0].x, 0)
  assert.strictEqual(c[64].x, 500)
  assert.ok(c.every(p => p.y >= 0 && p.y <= 1))
  const top = c.reduce((a, b) => (b.y > a.y ? b : a))
  assert.strictEqual(top.y, 1)
  assert.ok(top.x >= 170 && top.x <= 230, `peak at ${top.x}`)
  assert.ok(c.find(p => p.x === 312.5).y < c.find(p => p.x === 203.125).y)   // fewer players far from the crowd
})

test('the score curve ignores impossible scores and draws flat with none', () => {
  assert.deepStrictEqual(R.scoreCurve([-5, 900], 500, 4).map(p => p.y), [0, 0, 0, 0, 0])
  assert.deepStrictEqual(R.scoreCurve([], 500, 2), [{ x: 0, y: 0 }, { x: 250, y: 0 }, { x: 500, y: 0 }])
})

test('answer lists run rarest tier first, then A-Z, and the tier counts add up', () => {
  const list = R.bankEntries(prompt('bars').answers, fileTier, normalize)
  for (let k = 1; k < list.length; k++) {
    const a = list[k - 1], b = list[k]
    const ta = R.TIER_ORDER.indexOf(a.tier), tb = R.TIER_ORDER.indexOf(b.tier)
    assert.ok(ta < tb || (ta === tb && a.a.name.localeCompare(b.a.name) <= 0), `${a.a.name} before ${b.a.name}`)
  }
  const counts = R.tierCounts(list)
  assert.strictEqual(counts.all, list.length)
  assert.strictEqual(R.TIER_ORDER.reduce((n, t) => n + (counts[t] || 0), 0), list.length)
})

test('the tier chips filter the list to one tier', () => {
  const list = R.bankEntries(prompt('bars').answers, fileTier, normalize)
  for (const t of R.TIER_ORDER) {
    const hits = R.filterBank(list, t, [])
    assert.ok(hits.every(x => x.tier === t))
    assert.strictEqual(hits.length, R.tierCounts(list)[t] || 0)
  }
  assert.strictEqual(R.filterBank(list, 'all', []).length, list.length)
})

test('search matches names and aliases, every word, in any order', () => {
  const classes = R.bankEntries(prompt('classes').answers, fileTier, normalize)
  const find = q => R.filterBank(classes, 'all', R.searchWords(q, normalize)).map(x => x.a.name)
  assert.ok(find('CS 124').includes('CS 124'))
  assert.ok(find('cs124').includes('CS 124'))                          // normalized like the game's matcher
  assert.ok(find('intro computer science').includes('CS 124'))         // by its alias
  assert.deepStrictEqual(find('science computer intro'), find('intro computer science'))
  assert.deepStrictEqual(find('zzzz nothing'), [])
  const bars = R.bankEntries(prompt('bars').answers, fileTier, normalize)
  assert.ok(R.filterBank(bars, 'all', R.searchWords("Kam's", normalize)).some(x => x.a.name === 'KAMS'))
  // A search inside a tier stays in that tier.
  const tier = classes.find(x => x.a.name === 'CS 124').tier
  assert.ok(R.filterBank(classes, tier, R.searchWords('cs', normalize)).every(x => x.tier === tier))
})

test('the mock crowd is the same for a day, different across days, and shaped like the real reply', () => {
  const a = R.mockLeaders('2026-12-25'), b = R.mockLeaders('2026-12-25'), c = R.mockLeaders('2026-12-26')
  assert.deepStrictEqual(a.scores, b.scores)
  assert.notDeepStrictEqual(a.scores, c.scores)
  assert.strictEqual(a.players, 240)
  assert.strictEqual(a.scores.length, 240)
  assert.strictEqual(a.top.length, 240)   // the board lists everyone who played (b3f093f), like the real reply
  assert.ok(a.scores.every(s => s >= 0 && s <= 500 && s % 5 === 0))
  assert.ok(a.scores.every((s, k) => k === 0 || a.scores[k - 1] >= s))   // highest first, like the sheet
})

test('tier points are unchanged and every tier grows to one fixed height', () => {
  const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8')
  const want = { plankton: 10, schooler: 30, rare: 60, deep_cut: 85, krillion: 100 }
  for (const [key, pts] of Object.entries(want)) {
    const line = game.match(new RegExp(`\\n\\s+${key}: \\{[^\\n]*`))
    assert.ok(line, `TIERS.${key}`)
    assert.match(line[0], new RegExp(`pts: ${pts},`))
    assert.match(line[0], /ft: [\d.]+,/)      // one height, not a random range
    assert.doesNotMatch(line[0], /land:/)
  }
})

test('the page loads the shared modules before game.js', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const at = f => html.indexOf(`src="${f}"`)
  for (const f of ['matcher.js', 'names.js', 'results.js', 'layout.js', 'icons.js']) {
    assert.ok(at(f) > 0 && at(f) < at('game.js'), `${f} before game.js`)
  }
})

test('every field has five rounds and both backends cap scores at 500', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
  const rounds = Number(read('game.js').match(/const ROUNDS = (\d+)/)[1])
  assert.strictEqual(rounds, 5)
  assert.strictEqual(R.MAX_PTS, rounds * 100)
  assert.strictEqual(Number(read('scripts/feedback_apps_script.gs').match(/const MAX_GAME_PTS = (\d+)/)[1]), rounds * 100)
  assert.strictEqual(Number(read('server/db.js').match(/const MAX_GAME_PTS = (\d+)/)[1]), rounds * 100)
  assert.match(read('index.html'), /id="rule-count"/)
  assert.match(read('scripts/schedule.js'), /const ROUNDS = Number\(\(gameSrc\.match\(/, 'the planner reads the round count from game.js')
  for (const [iso, keys] of Object.entries(JSON.parse(read('prompts/schedule.json')).days)) assert.strictEqual(keys.length, rounds, iso)
})

// ---------- streak and the top-1% decimal ----------
const isoAt = n => new Date(n * 864e5).toISOString().slice(0, 10)
const playedOn = (...days) => Object.fromEntries(days.map(n => [isoAt(n), { pts: 100 }]))
const T = R.streakOf ? 20812 : 0   // a game day number (2026-12-24)

test('a streak counts Fields in a row, from today or (not played yet) from yesterday', () => {
  assert.deepStrictEqual(R.streakOf({}, T), { current: 0, best: 0, playedToday: false })
  assert.deepStrictEqual(R.streakOf(playedOn(T), T), { current: 1, best: 1, playedToday: true })
  assert.deepStrictEqual(R.streakOf(playedOn(T, T - 1, T - 2), T), { current: 3, best: 3, playedToday: true })
  // Not played yet today: yesterday's streak is still alive until the next switch.
  assert.deepStrictEqual(R.streakOf(playedOn(T - 1, T - 2), T), { current: 2, best: 2, playedToday: false })
  // Missed yesterday: it's over.
  assert.deepStrictEqual(R.streakOf(playedOn(T - 2, T - 3), T), { current: 0, best: 2, playedToday: false })
  // The best run is remembered after a streak breaks.
  assert.deepStrictEqual(R.streakOf(playedOn(T - 10, T - 9, T - 8, T - 7, T - 1, T), T), { current: 2, best: 4, playedToday: true })
})

test('catching up through Past Fields does not save a streak; saves from before the flag still count', () => {
  const h = { ...playedOn(T, T - 2), [isoAt(T - 1)]: { pts: 100, live: false } }
  assert.deepStrictEqual(R.streakOf(h, T), { current: 1, best: 1, playedToday: true })
  const old = { [isoAt(T - 1)]: { pts: 90, grid: '' }, [isoAt(T)]: { pts: 80, live: true } }
  assert.strictEqual(R.streakOf(old, T).current, 2)
  assert.strictEqual(R.streakOf({ junk: {}, [isoAt(T)]: null }, T).current, 0)
})

test('"Better than" gets a tenth from 99% up, always rounded down, ties not beaten', () => {
  const field = below => Array.from({ length: 1000 }, (_, k) => (k < below ? 0 : 999))
  assert.strictEqual(R.betterThanText(500, field(500)), '50')
  assert.strictEqual(R.betterThanText(500, field(989)), '98')
  assert.strictEqual(R.betterThanText(500, field(990)), '99.0')
  assert.strictEqual(R.betterThanText(500, field(996)), '99.6')
  assert.strictEqual(R.betterThanText(500, field(999)), '99.9')
  assert.strictEqual(R.betterThanText(500, field(1000)), '100')
  assert.strictEqual(R.betterThanText(5, [1, 5, 5]), '33')           // ties don't count as beaten
  assert.strictEqual(R.betterThanText(500, []), '0')
  assert.strictEqual(R.betterThan(500, field(996)), 99)               // the whole-number version is unchanged
})
