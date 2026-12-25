// What everyone said: the tally math (results.js) and the /api/answers endpoint (functions/api/answers.js),
// run against a fake D1 database.
const test = require('node:test')
const assert = require('node:assert')
const R = require('../results.js')

const answers = [
  { name: 'Grainger', tier: 'plankton' }, { name: 'Main Library', tier: 'plankton' }, { name: 'Undergrad', tier: 'schooler' },
  { name: 'Funk ACES', tier: 'rare' }, { name: 'Math Library', tier: 'deep_cut' }, { name: 'Mortenson', tier: 'deep_cut' },
  { name: 'Ricker', tier: 'krillion' },
]
const tierOf = a => a.tier

test('a question\'s tally: the most said, rare finds, the Cornillion, misses', () => {
  const st = R.answerStats(answers, tierOf, {
    players: 100,
    answers: { Grainger: 41, 'Main Library': 30, Undergrad: 12, 'Funk ACES': 4, 'Math Library': 1, Mortenson: 2, Ricker: 3, '': 7 },
  }, 'Ricker', { top: 3, rareCount: 3 })
  assert.strictEqual(st.players, 100)
  assert.strictEqual(st.missed, 7)
  assert.deepStrictEqual(st.common.map(r => r.name), ['Grainger', 'Main Library', 'Undergrad'])
  // Bell Tower before Sky High, then fewest players first
  assert.deepStrictEqual(st.rare.map(r => [r.name, r.n]), [['Math Library', 1], ['Mortenson', 2], ['Funk ACES', 4]])
  assert.deepStrictEqual(st.gem, { name: 'Ricker', n: 3, tier: 'krillion' })
  assert.strictEqual(st.count('Undergrad'), 12)
  assert.strictEqual(st.count('Nope'), 0)
  assert.strictEqual(st.rank('Grainger'), 1)
  assert.strictEqual(st.rank('Undergrad'), 3)
  assert.strictEqual(st.rank('Nope'), 0)
})

test('by default: the top 5 and up to 4 rare finds', () => {
  const st = R.answerStats(answers, tierOf, {
    players: 100,
    answers: { Grainger: 41, 'Main Library': 30, Undergrad: 12, 'Funk ACES': 4, 'Math Library': 1, Mortenson: 2, Ricker: 3 },
  }, 'Ricker')
  assert.deepStrictEqual(st.common.map(r => r.name), ['Grainger', 'Main Library', 'Undergrad', 'Funk ACES', 'Ricker'])
  assert.deepStrictEqual(st.rare.map(r => r.name), ['Math Library', 'Mortenson'])
  const tie = R.answerStats(answers, tierOf, { players: 9, answers: { Grainger: 4, Undergrad: 4, Ricker: 1 } }, 'Ricker')
  assert.deepStrictEqual([tie.rank('Grainger'), tie.rank('Undergrad'), tie.rank('Ricker')], [1, 1, 3])
})

test('names that aren\'t on the answer list are never shown', () => {
  const st = R.answerStats(answers, tierOf, { players: 10, answers: { '<script>bad</script>': 9, 'Some slur': 8, Grainger: 2 } }, 'Ricker')
  assert.deepStrictEqual(st.common.map(r => r.name), ['Grainger'])
  assert.deepStrictEqual(st.gem, { name: 'Ricker', n: 0, tier: 'krillion' }, 'nobody found it')
})

test('an empty or missing tally', () => {
  for (const tally of [undefined, null, {}, { players: 0, answers: {} }]) {
    const st = R.answerStats(answers, tierOf, tally, 'Ricker')
    assert.strictEqual(st.players, 0)
    assert.deepStrictEqual(st.common, [])
    assert.deepStrictEqual(st.rare, [])
  }
  assert.strictEqual(R.answerStats(answers, tierOf, {}, 'Not on the list').gem, null)
})

test('shares: whole percents, <1% for a sliver', () => {
  assert.strictEqual(R.sharePct(41, 100), '41%')
  assert.strictEqual(R.sharePct(1, 300), '<1%')
  assert.strictEqual(R.sharePct(2, 3), '67%')
  assert.strictEqual(R.sharePct(0, 100), '')
  assert.strictEqual(R.sharePct(3, 0), '')
})

test('the localhost mock tally is the API\'s shape and the same every time', () => {
  const prompts = [{ key: 'libraries', answers }]
  const a = R.mockAnswers('2026-12-24', prompts), b = R.mockAnswers('2026-12-24', prompts)
  assert.deepStrictEqual(a.prompts, b.prompts)
  const t = a.prompts.libraries
  assert.strictEqual(t.players, 240)
  assert.strictEqual(Object.values(t.answers).reduce((x, y) => x + y, 0), 240)
  assert.ok(Object.keys(t.answers).every(n => n === '' || answers.some(x => x.name === n)))
})

// A fake D1: records the SQL and returns canned rows.
function fakeDb(rows) {
  const seen = []
  const stmt = sql => ({ sql, bind(...args) { seen.push({ sql, args }); return this }, run: async () => ({}) })
  return {
    seen,
    prepare: stmt,
    batch: async list => list.map(s => (/final_answer AS a/.test(s.sql) ? { results: rows.answers }
      : /COUNT\(DISTINCT player\) AS n FROM rounds/.test(s.sql) ? { results: rows.players } : { results: [] })),
  }
}
async function call(day, rows) {
  globalThis.caches = { default: { match: async () => null, put: async () => {} } }
  const { onRequestGet } = await import('../functions/api/answers.js')
  const db = fakeDb(rows)
  const url = `https://uiuccornillion.com/api/answers${day ? `?day=${day}` : ''}`
  const res = await onRequestGet({ request: new Request(url), env: { DB: db }, waitUntil: () => {} })
  return { res, db }
}

test('/api/answers: a past day\'s counts, daily plays only, per question', async () => {
  const { res, db } = await call('2026-12-20', {
    players: [{ k: 'libraries', n: 50 }],
    answers: [{ k: 'libraries', a: 'Grainger', n: 30 }, { k: 'libraries', a: '', n: 5 }, { k: 'other', a: 'X', n: 1 }],
  })
  assert.strictEqual(res.status, 200)
  const body = await res.json()
  assert.strictEqual(body.day, '2026-12-20')
  assert.deepStrictEqual(body.prompts, { libraries: { players: 50, answers: { Grainger: 30, '': 5 } } })
  const q = db.seen.filter(s => /FROM rounds/.test(s.sql))
  assert.ok(q.length === 2 && q.every(s => /mode = 'daily'/.test(s.sql) && s.args[0] === '2026-12-20'))
})

test('/api/answers never shows today\'s (or a later) Field', async () => {
  const { centralDay, addDays } = await import('../server/db.js')
  const today = centralDay()
  for (const day of [today, addDays(today, 1)]) {
    const { res, db } = await call(day, { players: [], answers: [] })
    assert.strictEqual(res.status, 404, day)
    assert.strictEqual(db.seen.length, 0)
  }
  const { res } = await call('', { players: [], answers: [] })
  assert.strictEqual((await res.json()).day, addDays(today, -1), 'no day asked: yesterday')
})

test('the rounds table has an index for a day\'s counts', async () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server', 'db.js'), 'utf8')
  assert.match(src, /CREATE INDEX IF NOT EXISTS rounds_day ON rounds \(day, mode, prompt_key, final_answer, player\)/)
})
