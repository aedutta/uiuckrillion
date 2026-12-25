// Plans the daily fields: which 5 prompts each day gets, saved to prompts/schedule.json.
//
// The game plays a day's scheduled prompts, so adding or removing prompts never changes a day players have
// already seen. Days through tomorrow (Central time) are locked and kept as they are; every later day is
// planned again, so new prompts join the rotation soon after this runs. Future days stay hidden (the
// calendar only offers today and earlier).
//
// How a day is filled: prompts never played yet go first, then any prompt that has waited too long, then a
// random pick weighted toward prompts that haven't been played in a while. A prompt never repeats within
// a few days, and a day never has two prompts from the same category (prompts/categories.json, the "category"
// in each prompt file) or the same group (GROUPS in game.js: food, people, places, which cut across categories,
// e.g. professors and athletes are both "people").
//
// Run after adding or removing prompts, and before the schedule runs out (tests/schedule.test.js warns):
//   node scripts/schedule.js [days ahead, default 120]
// Field #1 is the `launch` date in config.js. Past the end of the schedule the game falls back to a computed
// shuffle, which does change when prompts are added.
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const FILE = path.join(ROOT, 'prompts', 'schedule.json')
const gameSrc = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8')
const ROUNDS = Number((gameSrc.match(/const ROUNDS = (\d+)/) || [])[1]) || 5   // the game's own round count
const AHEAD = Number(process.argv[2]) || 120
const PER_GROUP = 1
const PER_CATEGORY = 1
// For now only prompts whose answer list is complete get scheduled: official or countable sets (every class,
// major, dorm, bus route, chapter, town...), not open or opinion lists ("something on the Main Quad", "a famous
// alum", "a weed-out class") where a right answer can still miss. Empty this list to schedule every prompt again.
const CLOSED = [
  'classes', 'majors',
  'res_halls', 'libraries', 'buildings', 'building_nicknames', 'campus_streets',
  'dining', 'green_st_food', 'bars', 'pizza', 'boba', 'chinese_food', 'mexican_food',
  'apartment_companies', 'campus_apartments',
  'varsity_sports', 'intramurals', 'illini_coaches',
  'mtd_routes', 'illinois_towns', 'chicago_suburbs',
  'greek_life', 'nobel',
]
// Every day has one prompt from this category, even if that means repeating it sooner than MIN_GAP.
const EVERY_DAY = 'academics'

const dayOf = iso => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5)
const isoOf = day => new Date(day * 864e5).toISOString().slice(0, 10)
const TODAY = dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
const LOCKED_THROUGH = TODAY + 1   // tomorrow too, so a deploy just after midnight can't swap a day mid-play

const allPrompts = JSON.parse(fs.readFileSync(path.join(ROOT, 'prompts', 'manifest.json'), 'utf8')).prompts
const manifest = CLOSED.length ? allPrompts.filter(k => CLOSED.includes(k)) : allPrompts
const config = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8')
const launchIso = (config.match(/launch:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1]
const LAUNCH = launchIso ? dayOf(launchIso) : TODAY
const groupsSrc = (gameSrc.match(/const GROUPS = (\[[\s\S]*?\n {2}\])/) || [])[1]
const GROUPS = groupsSrc ? Function(`return ${groupsSrc}`)() : []
const groupOf = key => GROUPS.findIndex(g => g.includes(key))
const CATEGORY = Object.fromEntries(manifest.map(k => [k, JSON.parse(fs.readFileSync(path.join(ROOT, 'prompts', `${k}.json`), 'utf8')).category || '']))

const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')).days || {} : {}
const days = {}
for (const [iso, keys] of Object.entries(old)) if (dayOf(iso) <= LOCKED_THROUGH && dayOf(iso) >= LAUNCH) days[iso] = keys

const last = {}   // prompt key -> the latest day it is played
for (const [iso, keys] of Object.entries(days)) for (const k of keys) last[k] = Math.max(last[k] ?? -Infinity, dayOf(iso))

const cycle = Math.max(1, Math.floor(manifest.length / ROUNDS))   // days to play every prompt once
const MIN_GAP = Math.max(1, cycle - 2)                            // no repeat sooner than this
const OVERDUE = cycle * 2                                         // waited this long: goes in first

function planDay(day) {
  const age = k => (k in last ? day - last[k] : Infinity)
  const picks = []
  const fits = k => !picks.includes(k) &&
    (groupOf(k) < 0 || picks.filter(p => groupOf(p) === groupOf(k)).length < PER_GROUP) &&
    (!CATEGORY[k] || picks.filter(p => CATEGORY[p] === CATEGORY[k]).length < PER_CATEGORY)
  const take = list => { for (const k of list) if (picks.length < ROUNDS && fits(k)) picks.push(k) }
  const shuffled = list => list.map(k => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1])
  // The every-day category goes first: its longest-rested prompt (a never-played one before any other).
  take(shuffled(manifest.filter(k => CATEGORY[k] === EVERY_DAY && age(k) > 0)).sort((a, b) => age(b) - age(a)).slice(0, 1))
  take(shuffled(manifest.filter(k => age(k) === Infinity)))
  take(manifest.filter(k => age(k) >= OVERDUE && age(k) !== Infinity).sort((a, b) => age(b) - age(a)))
  // Weighted pick without replacement: key = rand^(1/weight), largest first; weight grows with age.
  take(manifest.filter(k => age(k) >= MIN_GAP).map(k => [Math.pow(Math.random(), 1 / (age(k) ** 2)), k]).sort((a, b) => b[0] - a[0]).map(x => x[1]))
  // Not enough rested prompts in the missing categories: allow a sooner repeat before mixing categories.
  take(manifest.filter(k => age(k) > 0).sort((a, b) => age(b) - age(a)))
  // Small bank or tight groups: relax the rules rather than play fewer than ROUNDS.
  for (const k of manifest.slice().sort((a, b) => age(b) - age(a))) if (picks.length < ROUNDS && !picks.includes(k)) picks.push(k)
  return picks
}

let planned = 0
for (let day = LAUNCH; day <= TODAY + AHEAD; day++) {
  const have = days[isoOf(day)]
  if (have) continue
  const picks = planDay(day)
  days[isoOf(day)] = picks
  for (const k of picks) last[k] = day
  planned++
}

const out = {}
for (const iso of Object.keys(days).sort()) if (dayOf(iso) >= LAUNCH) out[iso] = days[iso]
const note = 'Generated by scripts/schedule.js. Days through tomorrow are locked; rerun after adding or removing prompts.'
fs.writeFileSync(FILE, `{\n  "note": ${JSON.stringify(note)},\n  "days": {\n${Object.entries(out).map(([d, k]) => `    "${d}": ${JSON.stringify(k)}`).join(',\n')}\n  }\n}\n`)
const kept = Object.keys(out).length - planned
console.log(`prompts/schedule.json: ${Object.keys(out).length} days (${isoOf(LAUNCH)} to ${isoOf(TODAY + AHEAD)}), ${kept} kept, ${planned} planned. ${manifest.length} prompts, no repeat within ${MIN_GAP} days.`)
