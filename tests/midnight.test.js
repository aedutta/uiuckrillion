// Every day's Field turns over at 9 am Central time (America/Chicago), for every player wherever they are,
// and a page left open moves over by itself unless the player is mid-game or has a dialog open.
// (File and function names say "midnight" from when the day turned at 12 am.)
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { centralDay, msToMidnight, midnightAction } = require('../results.js')

const at = iso => new Date(iso)
const near = (ms, want) => assert.ok(Math.abs(ms - want) <= 1000, `${ms} vs ${want}`)

test('the day flips at 9 am Central in winter (CST, UTC-6)', () => {
  assert.strictEqual(centralDay(at('2026-12-26T14:59:59Z')), '2026-12-25')   // 8:59:59 am Dec 26 in Champaign
  assert.strictEqual(centralDay(at('2026-12-26T15:00:00Z')), '2026-12-26')   // 9 am: the new Field
})

test('the day flips at 9 am Central in summer (CDT, UTC-5)', () => {
  assert.strictEqual(centralDay(at('2027-07-01T13:59:59Z')), '2027-06-30')
  assert.strictEqual(centralDay(at('2027-07-01T14:00:00Z')), '2027-07-01')
})

test('a late night still counts as that day', () => {
  assert.strictEqual(centralDay(at('2026-12-26T06:00:00Z')), '2026-12-25')   // midnight Dec 26 in Champaign
  assert.strictEqual(centralDay(at('2026-12-26T08:00:00Z')), '2026-12-25')   // 2 am
})

test('on launch day Field #1 opens at midnight and runs to 9 am the next day', () => {
  const L = '2026-12-24'
  assert.strictEqual(centralDay(at('2026-12-24T05:59:00Z'), L), '2026-12-23')   // 11:59 pm Dec 23: not yet
  assert.strictEqual(centralDay(at('2026-12-24T06:00:00Z'), L), L)              // midnight: Field #1
  assert.strictEqual(centralDay(at('2026-12-24T12:40:00Z'), L), L)              // 6:40 am
  assert.strictEqual(centralDay(at('2026-12-24T12:40:00Z')), '2026-12-23')      // (any other day: still yesterday's)
  assert.strictEqual(centralDay(at('2026-12-25T14:59:00Z'), L), L)              // 8:59 am Dec 25: still Field #1
  assert.strictEqual(centralDay(at('2026-12-25T15:00:00Z'), L), '2026-12-25')   // 9 am: Field #2
  near(msToMidnight(at('2026-12-24T12:40:00Z'), L), (26 * 60 + 20) * 60e3)     // 6:40 am to 9 am tomorrow
  near(msToMidnight(at('2026-12-24T05:59:00Z'), L), 60e3)                       // one minute to launch
})

test('it is Central time no matter where the player is', () => {
  // Same instant, so the same Field, whether it's already the 26th in London or still the 25th in LA.
  const instant = at('2026-12-26T03:00:00Z')   // 9 pm Dec 25 in Champaign
  assert.strictEqual(centralDay(instant), '2026-12-25')
  assert.strictEqual(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(instant), '2026-12-26')
})

test('the countdown runs to the next 9 am Central', () => {
  near(msToMidnight(at('2026-12-26T14:59:00Z')), 60e3)                // one minute to the new Field
  near(msToMidnight(at('2026-12-26T15:00:01Z')), 24 * 3600e3 - 1e3)   // just after: almost a full day
  near(msToMidnight(at('2026-12-26T18:00:00Z')), 21 * 3600e3)         // noon Central
})

test('the countdown is right on daylight-saving days (23- and 25-hour days)', () => {
  // Mar 14 2027: clocks jump 2 am -> 3 am. From 9 am Mar 13 it's 23 real hours to 9 am Mar 14.
  near(msToMidnight(at('2027-03-13T15:00:01Z')), 23 * 3600e3 - 1e3)
  near(msToMidnight(at('2027-03-14T06:30:00Z')), 7.5 * 3600e3)       // 12:30 am CST to 9 am CDT
  // Nov 7 2027: 1 am happens twice. From 9 am Nov 6 it's 25 real hours to 9 am Nov 7.
  near(msToMidnight(at('2027-11-06T14:00:01Z')), 25 * 3600e3 - 1e3)
  near(msToMidnight(at('2027-11-07T05:30:00Z')), 9.5 * 3600e3)       // 12:30 am CDT to 9 am CST
})

test('the API uses the same game day as the page', async () => {
  const db = await import('../server/db.js')
  for (const iso of ['2026-12-26T14:59:59Z', '2026-12-26T15:00:00Z', '2026-12-26T08:00:00Z', '2027-07-01T13:59:59Z',
    '2027-07-01T14:00:00Z', '2027-03-14T06:30:00Z', '2027-11-07T05:30:00Z', '2027-11-07T15:00:00Z']) {
    assert.strictEqual(db.centralDay(at(iso)), centralDay(at(iso)), iso)
  }
  assert.strictEqual(db.centralDate(at('2026-12-24T12:40:00Z')), '2026-12-24')   // launch morning: ranked too
})

test('what an open page does when the date moves on', () => {
  const base = { changed: true, playing: false, onResults: false, dialogOpen: false }
  assert.strictEqual(midnightAction({ ...base, changed: false }), 'none')
  assert.strictEqual(midnightAction(base), 'reload', 'start screen: straight to the new Field')
  assert.strictEqual(midnightAction({ ...base, playing: true }), 'wait', 'mid-game: finish first')
  assert.strictEqual(midnightAction({ ...base, dialogOpen: true }), 'wait', 'a dialog open: keep what was typed')
  assert.strictEqual(midnightAction({ ...base, playing: true, onResults: true }), 'offer', 'results: offer the new Field')
})

test('the game uses these for today, the countdown and the turnover watch', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8')
  assert.match(js, /const centralDay = \(\) => Results\.centralDay\(new Date\(\), LAUNCH_ISO\)/)
  assert.match(js, /const msToMidnight = \(\) => Results\.msToMidnight\(new Date\(\), LAUNCH_ISO\)/)
  assert.match(js, /const TODAY = fakeDay && [^\n]*: centralDay\(\)/)
  assert.match(js, /setTimeout\(checkMidnight, msToMidnight\(\) \+ 1000\)/)
  assert.match(js, /setInterval\(checkMidnight, 10000\)/)
  assert.match(js, /addEventListener\('visibilitychange'/)
  assert.doesNotMatch(js, /timeZone: 'America\/Chicago'/, 'one definition of the game day, in results.js')
})

test('centralDate is the plain Central calendar date: it turns at midnight, not 9 am (holiday greeting)', () => {
  const R = require('../results.js')
  assert.equal(R.centralDate(new Date('2026-12-25T05:59:00Z')), '2026-12-24')   // 11:59 pm Dec 24, CST
  assert.equal(R.centralDate(new Date('2026-12-25T06:00:00Z')), '2026-12-25')   // midnight: Merry Christmas
  assert.equal(R.centralDay(new Date('2026-12-25T06:00:00Z')), '2026-12-24')    // the game day waits for 9 am
  assert.equal(R.centralDate(new Date('2027-07-04T04:59:00Z')), '2027-07-03')   // 11:59 pm CDT
  assert.equal(R.centralDate(new Date('2027-07-04T05:00:00Z')), '2027-07-04')
})
