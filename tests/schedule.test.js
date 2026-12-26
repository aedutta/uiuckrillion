// Daily schedule (prompts/schedule.json, written by scripts/schedule.js). If these fail, run:
//   node scripts/schedule.js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const fs = require('fs')

const days = require(path.join(__dirname, '..', 'prompts', 'schedule.json')).days
const manifest = require(path.join(__dirname, '..', 'prompts', 'manifest.json')).prompts
const scheduler = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'schedule.js'), 'utf8')
const CLOSED = Function(`return ${scheduler.match(/const CLOSED = (\[[\s\S]*?\])/)[1]}`)()
const EVERY_DAY = scheduler.match(/const EVERY_DAY = '(\w+)'/)[1]
const categoryOf = k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'prompts', `${k}.json`), 'utf8')).category
const dayOf = iso => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5)
const TODAY = dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
const launchIso = (fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8').match(/launch:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1]
const START = Math.max(TODAY, launchIso ? dayOf(launchIso) : TODAY)   // before launch, count from launch day
const upcoming = Object.entries(days).filter(([iso]) => dayOf(iso) > TODAY)
// How many days ahead must be planned. A prompt is played once, ever, and past the schedule there is no
// Field, so this failing means: add new prompts and rerun scripts/schedule.js within the week.
const RUNWAY = 7

test('every field has distinct prompts', () => {
  for (const [iso, keys] of Object.entries(days)) assert.equal(new Set(keys).size, keys.length, iso)
})

test('a prompt is never played twice (user decision, 2026-12-25)', () => {
  const seen = {}
  for (const [iso, keys] of Object.entries(days).sort()) for (const k of keys) {
    assert.ok(!seen[k], `${k} is on ${seen[k]} and again on ${iso}`)
    seen[k] = iso
  }
})

test('upcoming days keep one category and one group per day, except the last days of a run (rerun scripts/schedule.js)', () => {
  // The scheduler relaxes these rules only when the prompts left can't fill a day otherwise, which only
  // happens at the end of what is left: a rule-keeping day never comes after a rule-breaking one.
  const src = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8')
  const GROUPS = Function(`return ${src.match(/const GROUPS = (\[[\s\S]*?\n {2}\])/)[1]}`)()
  let broken = null
  for (const [iso, keys] of upcoming) {
    const cats = keys.map(categoryOf)
    const groups = keys.map(k => GROUPS.findIndex(g => g.includes(k))).filter(g => g >= 0)
    const ok = new Set(cats).size === cats.length && new Set(groups).size === groups.length
    if (!ok) broken = broken || iso
    else assert.equal(broken, null, `${iso} keeps the rules but ${broken}, before it, doesn't (${keys.join(', ')})`)
  }
})

test('the schedule starts on launch day', () => {
  assert.equal(Object.keys(days).sort()[0], launchIso)
})

test(`the schedule covers the next ${RUNWAY} days (add prompts, then rerun scripts/schedule.js)`, () => {
  for (let d = START; d <= START + RUNWAY; d++) {
    const iso = new Date(d * 864e5).toISOString().slice(0, 10)
    assert.ok(days[iso], `no field scheduled for ${iso}: the game shows "No Field today" from then on`)
  }
})

test('upcoming days only use prompts in the manifest (rerun after removing one)', () => {
  for (const [iso, keys] of upcoming) for (const k of keys) assert.ok(manifest.includes(k), `${iso}: ${k} is not in the manifest`)
})

test('every CLOSED prompt is in the manifest', () => {
  assert.deepEqual(CLOSED.filter(k => !manifest.includes(k)), [])
})

test(`upcoming days have a ${EVERY_DAY} prompt until they run out`, () => {
  let missing = null
  for (const [iso, keys] of upcoming) {
    if (!keys.some(k => categoryOf(k) === EVERY_DAY)) missing = missing || iso
    else assert.equal(missing, null, `${iso} has a ${EVERY_DAY} prompt but ${missing}, before it, doesn't`)
  }
})

test('every upcoming day has a full field', () => {
  for (const [iso, keys] of upcoming) assert.equal(keys.length, 5, iso)
})

test('Field #1 (launch day) has exactly the five release questions in order', () => {
  assert.deepEqual(days[launchIso], ['res_halls', 'majors', 'mtd_routes', 'varsity_sports', 'campus_concerts'])
})
