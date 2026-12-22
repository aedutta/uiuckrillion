// Folds the teammate's hand-checked lists (questions.js on feature/quad-quest-ui) into prompts/*.json.
//   node scripts/merge_teammate_lists.js <path to questions.js> [--write]
// A row that matches one of our answers adds its missing spellings as aliases.
// A row we don't have is listed; with --write it is added at the teammate's tier, marked for review.
const fs = require('fs'), path = require('path')
const { createMatcher, normalize } = require('../matcher.js')
const src = process.argv[2], write = process.argv.includes('--write')
const questions = require(path.resolve(src))
const MAP = { 'Main Quad': 'main_quad', 'Green Street': 'green_st_food', 'Residence halls': 'res_halls',
  'Illinois sports': 'varsity_sports', 'Traditions': 'traditions', 'UIUC majors': 'majors', 'C-U landmarks': 'landmarks' }
const TIER = ['plankton', 'schooler', 'rare', 'deep_cut']   // their 25 / 50 / 75 / 100 groups
// Their landmarks prompt covers city parks and museums (ours is campus statues), and their extra majors may be
// concentrations, which our scope leaves out. Those only gain aliases; new answers are listed for a person to check.
const ADD_NEW = new Set(['main_quad', 'green_st_food', 'res_halls', 'varsity_sports', 'traditions'])

for (const q of questions) {
  const key = MAP[q.category]
  if (!key) { console.log('?? no prompt for', q.category); continue }
  const file = path.join(__dirname, '..', 'prompts', key + '.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  const m = createMatcher(data.answers)
  const exact = new Map()   // normalized form -> answer, to avoid stealing a spelling from another answer
  data.answers.forEach(a => [a.name, ...(a.aliases || [])].forEach(f => exact.set(normalize(f), a)))
  let aliases = 0; const added = [], unsure = []
  q.groups.forEach((group, g) => group.forEach(row => {
    let hit = null
    for (const form of row) { const r = m.match(form); if (r.status === 'match' && r.method !== 'word') { hit = r.answer; break } }
    if (!hit) {
      const r = m.match(row[0])
      if (r.status !== 'none') { unsure.push(`${row[0]} ~ ${r.status === 'match' ? r.answer.name : r.options.map(o => o.name).join(' / ')}`); return }
      added.push(`${row[0]} [${TIER[g]}]`)
      if (write && ADD_NEW.has(key)) data.answers.push({ name: row[0], aliases: row.slice(1), tier: TIER[g], status: 'open', tier_source: 'teammate list', review: 'from teammate hand-checked list; confirm scope + sources' })
      return
    }
    for (const form of row) {
      const n = normalize(form)
      if (!n || exact.has(n)) continue
      hit.aliases = hit.aliases || []; hit.aliases.push(form); exact.set(n, hit); aliases++
    }
  }))
  console.log(`\n${key}: +${aliases} aliases, ${added.length} new${write ? (ADD_NEW.has(key) ? ' (added)' : ' (listed only)') : ''}`)
  if (added.length) console.log('  new:', added.join('; '))
  if (unsure.length) console.log('  close but not exact (skipped):', unsure.join('; '))
  if (write) fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}
