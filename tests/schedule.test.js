// Daily schedule (prompts/schedule.json, written by scripts/schedule.js). If these fail, run:
//   node scripts/schedule.js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const fs = require('fs')

const days = require(path.join(__dirname, '..', 'prompts', 'schedule.json')).days
const manifest = require(path.join(__dirname, '..', 'prompts', 'manifest.json')).prompts
const dayOf = iso => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5)
const TODAY = dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
const launchIso = (fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8').match(/launch:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1]
const START = Math.max(TODAY, launchIso ? dayOf(launchIso) : TODAY)   // before launch, count from launch day
const upcoming = Object.entries(days).filter(([iso]) => dayOf(iso) > TODAY)

test('every day has 7 different prompts', () => {
  for (const [iso, keys] of Object.entries(days)) assert.equal(new Set(keys).size, 7, iso)
})

test('upcoming days never repeat a category or a group (rerun scripts/schedule.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8')
  const GROUPS = Function(`return ${src.match(/const GROUPS = (\[[\s\S]*?\n {2}\])/)[1]}`)()
  const category = k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'prompts', `${k}.json`), 'utf8')).category
  for (const [iso, keys] of upcoming) {
    const cats = keys.map(category)
    assert.equal(new Set(cats).size, cats.length, `${iso}: two prompts from one category (${cats.join(', ')})`)
    const groups = keys.map(k => GROUPS.findIndex(g => g.includes(k))).filter(g => g >= 0)
    assert.equal(new Set(groups).size, groups.length, `${iso}: two prompts from one group (${keys.join(', ')})`)
  }
})

test('the schedule starts on launch day', () => {
  assert.equal(Object.keys(days).sort()[0], launchIso)
})

test('the schedule covers the next 14 days (rerun scripts/schedule.js)', () => {
  for (let d = START; d <= START + 14; d++) {
    const iso = new Date(d * 864e5).toISOString().slice(0, 10)
    assert.ok(days[iso], `no field scheduled for ${iso}`)
  }
})

test('upcoming days only use prompts in the manifest (rerun after removing one)', () => {
  for (const [iso, keys] of upcoming) for (const k of keys) assert.ok(manifest.includes(k), `${iso}: ${k} is not in the manifest`)
})

test('every prompt is scheduled within the next 30 days (rerun after adding one)', () => {
  const soon = new Set(upcoming.filter(([iso]) => dayOf(iso) <= START + 30).flatMap(([, keys]) => keys))
  assert.deepEqual(manifest.filter(k => !soon.has(k)), [])
})

test('Field #1 (launch day) keeps its first five questions, topped up to seven', () => {
  assert.deepEqual(days['2026-12-25'].slice(0, 5), ['green_st_food', 'res_halls', 'traditions', 'campus_concerts', 'varsity_sports'])
  assert.equal(days['2026-12-25'].length, 7)
})
