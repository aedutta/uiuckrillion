// Run: node --test tests/
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { createMatcher, normalize, editDistance } = require('../matcher.js')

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
  expectNoMatch(m, 'cs 125')   // a different number is a different class
  expectNoMatch(m, 'cs 1240')
})
