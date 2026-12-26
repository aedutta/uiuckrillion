// Plans the daily fields: which 5 prompts each day gets, saved to prompts/schedule.json.
//
// A prompt is played once, ever (user decision, 2026-12-25: new questions every day is the point of the
// game). Days already locked keep their prompts, and every prompt they used is spent; later days are planned
// only from prompts no day has used, until too few are left to fill a day. Past the last planned day the game
// opens no Field ("new questions are on the way") rather than repeat one, so add prompts before the schedule
// runs out: tests/schedule.test.js fails when fewer than RUNWAY days are planned ahead.
//
// The game plays a day's scheduled prompts, so adding or removing prompts never changes a day players have
// already seen. Days through tomorrow (Central time) are locked; pass --replan-tomorrow to plan tomorrow
// again too (safe until its Field opens at 9 am Central). Future days stay hidden (the calendar only offers
// today and earlier).
//
// How days are filled: one EVERY_DAY (academics) prompt while any is left, then complete-list prompts
// (CLOSED) before open lists. A day never has two prompts from the same category (prompts/categories.json,
// the "category" in each prompt file) or the same group (GROUPS in game.js: food, people, places, which cut
// across categories); only when no full day can be made that way are those rules relaxed, never the no-repeat
// rule. The plan that keeps the rules for the most days wins out of many random tries.
//
// Run after adding or removing prompts:
//   node scripts/schedule.js [--replan-tomorrow]
// Field #1 is the `launch` date in config.js.
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const FILE = path.join(ROOT, 'prompts', 'schedule.json')
const gameSrc = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8')
const ROUNDS = Number((gameSrc.match(/const ROUNDS = (\d+)/) || [])[1]) || 5   // the game's own round count
const PER_GROUP = 1
const PER_CATEGORY = 1
// Prompts whose answer list is complete: official or countable sets (every class, major, dorm, bus route,
// chapter, town...). They go first; open or opinion lists ("a famous alum", "a weed-out class") fill in after.
const CLOSED = [
  'classes', 'majors',
  'res_halls', 'libraries', 'buildings', 'building_nicknames', 'campus_streets',
  'dining', 'green_st_food', 'bars', 'pizza', 'boba', 'chinese_food', 'mexican_food',
  'apartment_companies', 'campus_apartments',
  'varsity_sports', 'intramurals', 'illini_coaches',
  'mtd_routes', 'illinois_towns', 'chicago_suburbs',
  'greek_life', 'nobel',
]
// Every day has one prompt from this category while any unplayed one is left.
const EVERY_DAY = 'academics'

const dayOf = iso => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5)
const isoOf = day => new Date(day * 864e5).toISOString().slice(0, 10)
const TODAY = dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
const LOCKED_THROUGH = TODAY + (process.argv.includes('--replan-tomorrow') ? 0 : 1)   // a deploy just after midnight can't swap an open day

const allPrompts = JSON.parse(fs.readFileSync(path.join(ROOT, 'prompts', 'manifest.json'), 'utf8')).prompts
const manifest = allPrompts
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

const used = new Set(Object.values(days).flat())   // spent: never scheduled again
const lastLocked = Math.max(LAUNCH - 1, ...Object.keys(days).map(dayOf))

const shuffled = list => list.map(k => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1])
// One try at planning every remaining day. Each day takes, in order: an academics prompt, complete lists,
// open lists, the biggest buckets (category, group) first so they don't strand prompts at the end.
function tryPlan() {
  const left = new Set(manifest.filter(k => !used.has(k)))
  const plan = []
  let strict = 0
  while (left.size >= ROUNDS) {
    const size = k => [...left].filter(x => CATEGORY[x] === CATEGORY[k]).length + (groupOf(k) < 0 ? 0 : [...left].filter(x => groupOf(x) === groupOf(k)).length)
    const order = shuffled([...left]).sort((a, b) => (CLOSED.includes(b) - CLOSED.includes(a)) || size(b) - size(a))
    const picks = []
    const fits = (k, rules) => !picks.includes(k) && (rules < 1 ||
      ((groupOf(k) < 0 || picks.filter(p => groupOf(p) === groupOf(k)).length < PER_GROUP) &&
       (!CATEGORY[k] || picks.filter(p => CATEGORY[p] === CATEGORY[k]).length < PER_CATEGORY)))
    const take = (list, rules) => { for (const k of list) if (picks.length < ROUNDS && fits(k, rules)) picks.push(k) }
    take(order.filter(k => CATEGORY[k] === EVERY_DAY).slice(0, 1), 1)
    take(order, 1)
    if (picks.length === ROUNDS) strict++
    take(order, 0)   // no full day under the rules: relax them (never the no-repeat rule)
    plan.push(picks)
    for (const k of picks) left.delete(k)
  }
  return { plan, strict, left: [...left] }
}
// Keep the try with the most rule-keeping days, then complete lists earliest.
const early = r => r.plan.reduce((s, picks, d) => s + picks.filter(k => CLOSED.includes(k)).length * (r.plan.length - d), 0)
let best = null
for (let t = 0; t < 2000; t++) {
  const r = tryPlan()
  if (!best || r.strict > best.strict || (r.strict === best.strict && early(r) > early(best))) best = r
}
best.plan.forEach((picks, d) => { days[isoOf(lastLocked + 1 + d)] = picks })
const planned = best.plan.length

const out = {}
for (const iso of Object.keys(days).sort()) if (dayOf(iso) >= LAUNCH) out[iso] = days[iso]
const note = 'Generated by scripts/schedule.js. A prompt is played once, ever; days through tomorrow are locked. Rerun after adding prompts.'
fs.writeFileSync(FILE, `{\n  "note": ${JSON.stringify(note)},\n  "days": {\n${Object.entries(out).map(([d, k]) => `    "${d}": ${JSON.stringify(k)}`).join(',\n')}\n  }\n}\n`)
const lastDay = Object.keys(out).sort().pop()
console.log(`prompts/schedule.json: ${Object.keys(out).length} days through ${lastDay}, ${Object.keys(out).length - planned} kept, ${planned} planned (${best.strict} keep every rule). Never played and not enough for a day: ${best.left.join(', ') || 'none'}.`)
