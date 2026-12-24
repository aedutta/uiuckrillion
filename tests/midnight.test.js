// Every day's Field turns over at midnight Central time (America/Chicago), for every player wherever they are,
// and a page left open moves over by itself unless the player is mid-game or has a dialog open.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { centralDay, msToMidnight, midnightAction } = require('../results.js')

const at = iso => new Date(iso)

test('the day flips at midnight Central in winter (CST, UTC-6)', () => {
  assert.strictEqual(centralDay(at('2026-12-25T05:59:59Z')), '2026-12-24')   // 11:59:59 pm Dec 24 in Champaign
  assert.strictEqual(centralDay(at('2026-12-25T06:00:00Z')), '2026-12-25')   // midnight: launch day, Field #1
})

test('the day flips at midnight Central in summer (CDT, UTC-5)', () => {
  assert.strictEqual(centralDay(at('2027-07-01T04:59:59Z')), '2027-06-30')
  assert.strictEqual(centralDay(at('2027-07-01T05:00:00Z')), '2027-07-01')
})

test('it is Central time no matter where the player is', () => {
  // Same instant, so the same Field, whether it's already the 25th in London or still the 24th in LA.
  const instant = at('2026-12-25T03:00:00Z')   // 9 pm Dec 24 in Champaign
  assert.strictEqual(centralDay(instant), '2026-12-24')
  assert.strictEqual(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(instant), '2026-12-25')
})

test('the countdown runs to the next midnight Central', () => {
  const near = (ms, want) => assert.ok(Math.abs(ms - want) <= 1000, `${ms} vs ${want}`)
  near(msToMidnight(at('2026-12-25T05:59:00Z')), 60e3)                // one minute to launch
  near(msToMidnight(at('2026-12-25T06:00:01Z')), 24 * 3600e3 - 1e3)   // just after: almost a full day
  near(msToMidnight(at('2026-12-24T18:00:00Z')), 12 * 3600e3)         // noon Central
})

test('the countdown is right on daylight-saving days (23- and 25-hour days)', () => {
  const near = (ms, want) => assert.ok(Math.abs(ms - want) <= 1000, `${ms} vs ${want}`)
  // Mar 14 2027: clocks jump 2 am -> 3 am. From 12:30 am it's 22.5 real hours to midnight, not 23.5.
  near(msToMidnight(at('2027-03-14T06:30:00Z')), 22.5 * 3600e3)
  // Nov 7 2027: 2 am happens twice. From 12:30 am it's 24.5 real hours to midnight.
  near(msToMidnight(at('2027-11-07T05:30:00Z')), 24.5 * 3600e3)
})

test('what an open page does when the date moves on', () => {
  const base = { changed: true, playing: false, onResults: false, dialogOpen: false }
  assert.strictEqual(midnightAction({ ...base, changed: false }), 'none')
  assert.strictEqual(midnightAction(base), 'reload', 'start screen: straight to the new Field')
  assert.strictEqual(midnightAction({ ...base, playing: true }), 'wait', 'mid-game: finish first')
  assert.strictEqual(midnightAction({ ...base, dialogOpen: true }), 'wait', 'a dialog open: keep what was typed')
  assert.strictEqual(midnightAction({ ...base, playing: true, onResults: true }), 'offer', 'results: offer the new Field')
})

test('the game uses these for today, the countdown and the midnight watch', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8')
  assert.match(js, /const TODAY = fakeDay && [^\n]*: Results\.centralDay\(\)/)
  assert.match(js, /const \{ centralDay, msToMidnight \} = Results/)
  assert.match(js, /setTimeout\(checkMidnight, msToMidnight\(\) \+ 1000\)/)
  assert.match(js, /setInterval\(checkMidnight, 10000\)/)
  assert.match(js, /addEventListener\('visibilitychange'/)
  assert.doesNotMatch(js, /timeZone: 'America\/Chicago'/, 'one definition of the game day, in results.js')
})
