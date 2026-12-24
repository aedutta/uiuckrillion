// Runs the real Apps Script backend (scripts/feedback_apps_script.gs) against a fake Google Sheet, so the daily
// leaderboard and the checks on incoming rows are tested before the script is pasted into Google's editor.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const SRC = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'feedback_apps_script.gs'), 'utf8')

// A fake spreadsheet: tabs of rows (first row = header), plus just enough of Google's services.
function backend(tabs = {}) {
  const sheet = name => {
    const data = tabs[name]
    if (!data) return null
    return {
      getLastRow: () => data.length,
      getLastColumn: () => data[0].length,
      getDataRange: () => ({ getValues: () => data.map(r => r.slice()) }),
      appendRow: r => data.push(r),
      getRange: () => ({ setValues: v => data.push(...v) }),
      setFrozenRows: () => {},
    }
  }
  const book = {
    getSheetByName: sheet,
    insertSheet: name => { tabs[name] = []; return sheet(name) },
    getSpreadsheetTimeZone: () => 'America/Chicago',
  }
  const cache = new Map()
  const out = text => ({ text, setMimeType() { return this } })
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => book },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: out, MimeType: { JSON: 'json', TEXT: 'text' } },
    Utilities: {
      formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
    },
  }
  vm.createContext(ctx)
  vm.runInContext(SRC + '\n;this.api = { leaders, doPost, doGet, FIELDS, BOARD_SIZE }; this.sheetDate = s => new Date(s)', ctx)
  // Results go through JSON, as the web app's reply does (and objects made in the sandbox then compare normally).
  const leaders = day => JSON.parse(JSON.stringify(ctx.api.leaders(day)))
  return { ...ctx.api, leaders, sheetDate: ctx.sheetDate, tabs, cache }
}

// A games tab with rows built from partial objects (everything else blank).
function gamesTab(fields, rows) {
  const head = ['received'].concat(fields)
  return [head].concat(rows.map(r => head.map(h => (h in r ? r[h] : ''))))
}
const AFTER = '2026-12-25T15:00:00Z'   // 9 am Central on launch day
const game = (player, pts, extra = {}) => ({ received: AFTER, type: 'game', build: 'beta-2026-12-23', player, mode: 'daily', day: '2026-12-25', pts, note: '🍿🌿🌾🔔🌽', name: '', ...extra })

test('the daily board: first game per player, highest score first, ties by who finished first', () => {
  const { FIELDS } = backend()
  const b = backend({
    games: gamesTab(FIELDS, [
      game('aaaaaaaa-1', 300, { received: '2026-12-25T16:00:00Z', name: 'Alma' }),
      game('aaaaaaaa-1', 480, { received: '2026-12-25T18:00:00Z' }),   // a later play by the same player: ignored
      game('bbbbbbbb-2', 300, { received: '2026-12-25T15:30:00Z', name: 'Grainger' }),  // same score, finished earlier
      game('cccccccc-3', 410),
      game('dddddddd-4', 90),
    ]),
  })
  const board = b.leaders('2026-12-25')
  assert.strictEqual(board.players, 4)
  assert.deepStrictEqual(board.scores, [410, 300, 300, 90])
  assert.deepStrictEqual(board.top.map(p => p.id), ['cccccccc', 'bbbbbbbb', 'aaaaaaaa', 'dddddddd'])
  assert.strictEqual(board.top[2].pts, 300)                 // the first game counts, not the 480
  assert.strictEqual(board.top[1].name, 'Grainger')
  assert.strictEqual(board.top[0].grid, '🍿🌿🌾🔔🌽')
})

test('only daily games of that day, received from launch, with possible scores and a public build, count', () => {
  const { FIELDS } = backend()
  const b = backend({
    games: gamesTab(FIELDS, [
      game('ok-player', 200),
      game('archive-1', 250, { mode: 'archive' }),                               // replaying a past day
      game('random-1', 260, { mode: 'practice' }),
      game('early-1', 270, { received: '2026-12-24T05:59:00Z' }),                // before launch (midnight Central, Dec 24)
      game('otherday', 280, { day: '2026-12-26', received: '2026-12-26T15:00:00Z' }),
      game('toohigh1', 501),
      game('negative', -10),
      game('old-build', 290, { build: 'playtest-1' }),
      game('test-setup', 295),
      game('', 299),
    ]),
  })
  const board = b.leaders('2026-12-25')
  assert.deepStrictEqual(board.top.map(p => p.id), ['ok-playe'])
  assert.deepStrictEqual(board.scores, [200])
  assert.strictEqual(b.leaders('2026-12-26').players, 1)
})

test('a day cell that Sheets turned into a date still matches', () => {
  const { FIELDS } = backend()
  // Sheets stores "2026-12-25" as midnight in the sheet's time zone (Central = 06:00 UTC).
  const b = backend({ games: [] })
  b.tabs.games.push(...gamesTab(FIELDS, [game('dated-01', 150, { day: b.sheetDate('2026-12-25T06:00:00Z') })]))
  assert.strictEqual(b.leaders('2026-12-25').players, 1)
})

test('inappropriate names are hidden on the board, and only the top 50 are listed', () => {
  const { FIELDS } = backend()
  const rows = [game('badname1', 400, { name: 'B1g D1ck' }), game('goodname', 390, { name: 'Dickens' })]
  for (let k = 0; k < 60; k++) rows.push(game(`p${String(k).padStart(7, '0')}`, k))
  const board = backend({ games: gamesTab(FIELDS, rows) }).leaders('2026-12-25')
  assert.strictEqual(board.top[0].name, '')
  assert.strictEqual(board.top[1].name, 'Dickens')
  assert.strictEqual(board.top.length, 50)
  assert.strictEqual(board.scores.length, 62)               // every score still feeds the curve and "#12 of 340"
})

test('incoming game rows: impossible scores are refused, names cleaned and filtered', () => {
  const b = backend()
  const post = item => b.doPost({ postData: { contents: JSON.stringify(item) } }).text
  const base = { type: 'game', build: 'beta-x', player: 'p1', mode: 'daily', day: '2026-12-25' }
  assert.strictEqual(post({ ...base, pts: 501 }), 'bad score')   // 5 rounds x 100 is the most a game can score
  assert.strictEqual(post({ ...base, pts: -1 }), 'bad score')
  assert.strictEqual(post({ ...base, pts: 12.5 }), 'bad score')
  assert.strictEqual(post({ ...base, pts: 'lots' }), 'bad score')
  assert.strictEqual(post({ ...base, pts: 245, name: 'Grainger <b>Ghost</b>!!' }), 'ok')
  assert.strictEqual(post({ ...base, pts: 100, name: 'sh!t head' }), 'ok')
  assert.strictEqual(post({ type: 'nope' }), 'unknown type')
  assert.strictEqual(post({ ...base, player: 'p9', pts: 500 }), 'ok')   // a perfect game
  const tab = b.tabs.games, name = tab[0].indexOf('name'), pts = tab[0].indexOf('pts')
  assert.strictEqual(tab.length, 4)                         // header + the three good games
  assert.strictEqual(tab[1][name], 'Grainger bGhostb')      // only letters, digits, space _ . - kept
  assert.strictEqual(tab[1][pts], '245')
  assert.strictEqual(tab[2][name], '')                      // blocked name blanked
})

test('the leaders view answers JSON for the asked day and caches it', () => {
  const { FIELDS } = backend()
  const b = backend({ games: gamesTab(FIELDS, [game('cached-1', 333)]) })
  const reply = b.doGet({ parameter: { view: 'leaders', day: '2026-12-25' } })
  assert.deepStrictEqual(JSON.parse(reply.text).scores, [333])
  assert.ok(b.cache.has('leaders:2026-12-25'))
})
