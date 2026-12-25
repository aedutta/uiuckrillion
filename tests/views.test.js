// Panel opens (/api/log type 'view'): saved in the views table, checked, and never passed on to the Google Sheet.
const test = require('node:test')
const assert = require('node:assert')

function fakeDb() {
  const runs = []
  const stmt = sql => ({ sql, args: [], bind(...a) { this.args = a; return this }, async run() { runs.push(this); return { meta: { changes: 1 } } } })
  return { runs, prepare: stmt, batch: async list => list.map(() => ({ results: [] })) }
}
async function post(item) {
  const { onRequestPost } = await import('../functions/api/log.js')
  const db = fakeDb(), sent = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => { sent.push(url); return new Response(null, { status: 302 }) }
  const waits = []
  try {
    const res = await onRequestPost({
      request: new Request('https://uiuccornillion.com/api/log', { method: 'POST', body: JSON.stringify(item) }),
      env: { DB: db, SHEET_URL: 'https://script.google.com/fake' }, waitUntil: p => waits.push(p),
    })
    await Promise.all(waits)
    return { res, db, sent }
  } finally { globalThis.fetch = realFetch }
}
const player = 'abcdef12-3456'

test('opening "What everyone said" is counted, and stays out of the sheet', async () => {
  const { res, db, sent } = await post({ type: 'view', what: 'said', src: 'start', day: '2026-12-24', player })
  assert.strictEqual(res.status, 204)
  const ins = db.runs.find(s => /INSERT INTO views/.test(s.sql))
  assert.deepStrictEqual(ins.args.slice(1), [player, 'said', 'start', '2026-12-24'])
  assert.deepStrictEqual(sent, [])
})

test('a view with an unknown panel, source or day is refused', async () => {
  for (const bad of [{ what: 'other', src: 'start', day: '2026-12-24' }, { what: 'said', src: 'menu', day: '2026-12-24' },
    { what: 'said', src: 'results', day: 'yesterday' }]) {
    const { res, db } = await post({ type: 'view', player, ...bad })
    assert.strictEqual(res.status, 400, JSON.stringify(bad))
    assert.ok(!db.runs.some(s => /INSERT INTO views/.test(s.sql)))
  }
})

test('other items still go on to the sheet', async () => {
  const { res, sent } = await post({ type: 'prompt_idea', prompt: 'Name a bus stop', player })
  assert.strictEqual(res.status, 204)
  assert.deepStrictEqual(sent, ['https://script.google.com/fake'])
})
