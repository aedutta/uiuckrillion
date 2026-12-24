// Every prompt belongs to exactly one category from prompts/categories.json.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const dir = path.join(__dirname, '..', 'prompts')
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
const { categories } = read('categories.json')
const keys = categories.map(c => c.key)
// Every prompt file, in the manifest or not: a prompt out of rotation keeps its category for when it comes back.
const promptFiles = fs.readdirSync(dir).filter(f => f.endsWith('.json') && !['manifest.json', 'schedule.json', 'categories.json', 'bundle.json'].includes(f))

test('categories have unique keys, names and icons', () => {
  assert.equal(new Set(keys).size, keys.length, 'duplicate category key')
  for (const c of categories) {
    assert.match(c.key, /^[a-z_]+$/, `bad key ${c.key}`)
    assert.ok(c.name && c.icon && c.about, `${c.key} needs a name, icon and about`)
  }
  assert.equal(new Set(categories.map(c => c.name)).size, keys.length, 'duplicate category name')
})

test('every prompt names a category that exists', () => {
  for (const f of promptFiles) {
    const p = read(f)
    assert.ok(p.category, `${f} has no "category" (pick one from prompts/categories.json)`)
    assert.ok(keys.includes(p.category), `${f}: unknown category "${p.category}" (known: ${keys.join(', ')})`)
  }
})

test('every prompt in the manifest has a file with a category', () => {
  for (const k of read('manifest.json').prompts) {
    assert.ok(promptFiles.includes(`${k}.json`), `manifest lists ${k} but prompts/${k}.json is missing`)
  }
})

test('questions sit in the categories the team agreed on (Dec 24 moves)', () => {
  const want = {
    greek_life: 'greek_life',            // its own category, and the only question in it
    outdoor_spots: 'cu_town_life',       // C-U parks and hangouts are town life, not the rest of Illinois
    date_spots: 'cu_town_life',
    campus_streets: 'campus_places',     // Campustown streets are campus geography
    gone_cu_spots: 'uiuc_history',       // "what used to be here"
  }
  for (const [key, cat] of Object.entries(want)) assert.equal(read(`${key}.json`).category, cat, key)
  const manifest = read('manifest.json').prompts
  assert.deepEqual(manifest.filter(k => read(`${k}.json`).category === 'greek_life'), ['greek_life'])
})
