// The prompt bundle (scripts/bundle.js) the game loads in one request instead of one file per prompt.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const { build } = require('../scripts/bundle.js')

test('the bundle has every manifest prompt, in order, without sources or review notes', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'prompts', 'manifest.json'), 'utf8'))
  const { prompts } = build()
  assert.deepStrictEqual(prompts.map(p => p.key), manifest.prompts)
  const text = JSON.stringify(prompts)
  assert.ok(!/"(sources|review|built)":/.test(text), 'dropped fields are gone')
  for (const p of prompts) {
    const file = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'prompts', `${p.key}.json`), 'utf8'))
    assert.strictEqual(p.prompt, file.prompt)
    assert.strictEqual(p.answers.length, file.answers.length, `${p.key} keeps every answer`)
    assert.deepStrictEqual(p.answers.map(a => [a.name, a.tier, a.status, a.aliases]), file.answers.map(a => [a.name, a.tier, a.status, a.aliases]))
    assert.deepStrictEqual(p.excluded, file.excluded === undefined ? undefined : JSON.parse(JSON.stringify(file.excluded)))
  }
})
