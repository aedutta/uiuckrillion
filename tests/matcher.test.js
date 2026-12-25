// Run: node --test tests/
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { createMatcher, normalize, editDistance, borrowAnswers } = require('../matcher.js')

const load = key => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'prompts', `${key}.json`), 'utf8'))

function expectMatch(m, input, name) {
  const r = m.match(input)
  assert.equal(r.status, 'match', `${JSON.stringify(input)} should match ${name}, got ${r.status}`)
  assert.equal(r.answer.name, name, `${JSON.stringify(input)} matched ${r.answer.name}, expected ${name}`)
}
function expectNoMatch(m, input) {
  const r = m.match(input)
  assert.notEqual(r.status, 'match', `${JSON.stringify(input)} should not match, got ${r.answer && r.answer.name}`)
}

test('normalize', () => {
  assert.equal(normalize("  Joe's  Brewery!! "), 'joes brewery')
  assert.equal(normalize('Café Bene'), 'cafe bene')
  assert.equal(normalize('CS-124'), 'cs 124')
  assert.equal(normalize('cs124'), 'cs 124')
  assert.equal(normalize('Legends Bar &amp; Grill'), 'legends bar and grill')
})

test('edit distance counts a swap as one edit', () => {
  assert.equal(editDistance('kams', 'kmas', 3), 1)
  assert.equal(editDistance('starbucks', 'starbuks', 3), 1)
  assert.equal(editDistance('kams', 'amys', 3), 2)
})

test('small made-up list', () => {
  const m = createMatcher([
    { name: 'Corner Cafe', aliases: [] },
    { name: 'Courier Cafe', aliases: [] },
    { name: 'Caffe Paradiso', aliases: ['Paradiso'] },
  ])
  expectMatch(m, 'corner', 'Corner Cafe')
  expectMatch(m, 'courrier cafe', 'Courier Cafe')
  expectMatch(m, 'paradisso', 'Caffe Paradiso')
  expectNoMatch(m, 'cafe')        // filler word alone is not an answer
  expectNoMatch(m, 'cour')        // too short to guess
})

test('bars', () => {
  const m = createMatcher(load('bars').answers)
  expectMatch(m, 'kams', 'KAMS')
  expectMatch(m, 'kmas', 'KAMS')
  expectMatch(m, 'the red loin', 'The Red Lion')
  expectMatch(m, 'redlion', 'The Red Lion')
  expectMatch(m, 'joes', "Joe's Brewery")
  expectMatch(m, 'illni inn', 'Illini Inn')
  expectMatch(m, 'legnds', 'Legends Bar & Grill')
  expectMatch(m, 'murpheys', "Murphy's Pub")
  expectMatch(m, 'tumble', 'Tumble Inn Tavern')
  expectMatch(m, 'amys', "Amy's Place")   // must not become KAMS
  expectNoMatch(m, 'bar')
  expectNoMatch(m, 'asdf')
  expectNoMatch(m, 'gridiron')            // historic name the validator removed
})

test('coffee', () => {
  const m = createMatcher(load('coffee').answers)
  expectMatch(m, 'starbuks', 'Starbucks')
  expectMatch(m, 'espresso royal', 'Espresso Royale')
  expectMatch(m, 'cafe paradiso', 'Caffe Paradiso')
  expectMatch(m, 'brew lab', 'BrewLab Coffee')
  expectMatch(m, 'the caffinator', 'The Caffeinator')
  expectMatch(m, 'yummy futur', 'Yummy Future')
  expectNoMatch(m, 'cafe')
  expectNoMatch(m, 'coffee')
})

test('classes: numbers must match exactly, letters can have typos', () => {
  const m = createMatcher(load('classes').answers)
  for (const s of ['cs124', 'CS-124', 'cs 124', 'Cs 124']) expectMatch(m, s, 'CS 124')
  expectMatch(m, 'data structures', 'CS 225')
  expectMatch(m, 'ecno 102', 'ECON 102')
  expectMatch(m, 'chm 102', 'CHEM 102')
  expectNoMatch(m, 'cs 123')   // a number one off a real class (CS 124) is not a typo of it
  expectNoMatch(m, 'cs 1240')
})

test('date spots borrow open places from the food and bar lists', () => {
  const keys = ['date_spots', ...load('date_spots').borrow.from]
  const ps = keys.map(k => ({ key: k, ...load(k) }))
  const own = ps[0].answers.length
  const added = borrowAnswers(ps)
  assert.ok(added > 100, `borrowed ${added}`)
  const d = ps[0], m = createMatcher(d.answers, d.match)
  const hit = t => { const r = m.match(t); return r.status === 'match' ? r.answer : null }
  // a café that is only on the coffee list now counts, at the borrow tier
  const borrowed = d.answers.slice(own).find(a => a.borrowed === 'coffee')
  assert.equal(hit(borrowed.name).tier, 'deep_cut')
  // the date list's own entry wins over a borrowed copy
  assert.equal(hit('Mad Goat Coffee').borrowed, undefined)
  // closed places and the list's own rejections are not borrowed
  assert.ok(!d.answers.slice(own).some(a => a.status === 'closed'))
  assert.equal(hit('Circle K'), null)
})

test('campus concerts recognize billed names and aliases without collisions', () => {
  const { answers } = load('campus_concerts')
  const m = createMatcher(answers)
  for (const a of answers) {
    for (const alias of [a.name, ...a.aliases]) expectMatch(m, alias, a.name)
  }
  for (const input of ['destroy lonely', 'DestroyLonely', 'Lone']) expectMatch(m, input, 'Destroy Lonely')
  const typo = m.match('Destroy Lonley')
  assert.equal(typo.method, 'fuzzy')
  assert.equal(typo.answer.name, 'Destroy Lonely')
  for (const name of ['Armani White', 'Ava Max', 'A Tribe Called Quest', 'Nayu']) expectMatch(m, name, name)
  for (const name of ['Pink Floyd', 'The Beatles', 'Theo Von']) expectNoMatch(m, name)
})

test('a course code followed by its nickname is that course', () => {
  const m = createMatcher([
    { name: 'ECON 102', aliases: ['Micro'] },
    { name: 'CS 233', aliases: [] },
    { name: 'ACE 100', aliases: [] },
  ], { subjects: ['econ', 'cs', 'ace'], rewrite: { 'ag econ': 'ace' } })
  expectMatch(m, 'econ 102 micro', 'ECON 102')
  expectMatch(m, 'cs233 comp arch', 'CS 233')
  expectMatch(m, 'ag econ 100 intro', 'ACE 100')
  expectNoMatch(m, 'cs 999 comp arch')   // a real subject, but no such course on the list
})
