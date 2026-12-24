// Tiers are fixed: an answer always scores the tier its reviewed prompt file gives it, for every player on every
// day. Nothing a player types can move it (the old crowd re-tiering, crowd.js, was removed for that reason).
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const read = f => fs.readFileSync(path.join(root, f), 'utf8')
const js = read('game.js')

// game.js's own tierOf, lifted out of its IIFE so the test runs the real code.
function lift(name) {
  const start = js.indexOf(`function ${name}(`)
  let depth = 0
  for (let k = js.indexOf('{', start); k < js.length; k++) {
    if (js[k] === '{') depth++
    else if (js[k] === '}' && --depth === 0) return js.slice(start, k + 1)
  }
}
const GEM_ONLY = /const GEM_ONLY_KRILLION = (true|false)/.exec(js)[1] === 'true'
const tierOf = Function('GEM_ONLY_KRILLION', lift('tierOf') + '\nreturn tierOf')(GEM_ONLY)

const prompts = JSON.parse(read('prompts/manifest.json')).prompts.map(k => ({ key: k, ...JSON.parse(read(`prompts/${k}.json`)) }))

test('every answer scores exactly its file tier (gem = Cornillion, other Cornillion-tier answers = Bell Tower)', () => {
  let n = 0
  for (const p of prompts) for (const a of p.answers) {
    const want = p.gem && p.gem.name === a.name ? 'krillion' : a.tier === 'krillion' ? 'deep_cut' : (a.tier || 'rare')
    assert.strictEqual(tierOf(p, a), want, `${p.key}: ${a.name}`)
    n++
  }
  assert.ok(n > 1000, 'checked the whole bank')
})

test('tierOf depends only on the prompt file: it reads no outside data', () => {
  const body = lift('tierOf')
  assert.doesNotMatch(body, /crowd|stats|fetch|store|localStorage/i)
})

test('nothing can re-tier answers: no crowd module, no stats read, no "% of players" note', () => {
  assert.ok(!fs.existsSync(path.join(root, 'crowd.js')), 'crowd.js is gone')
  assert.doesNotMatch(read('index.html'), /crowd\.js/)
  assert.doesNotMatch(js, /KrillionCrowd|crowdTier|lastCrowd|fetchJSON\('stats'\)/)
  assert.doesNotMatch(js, /players said this/)
})

test('scoring and the results answer lists use the same tier function', () => {
  assert.match(js, /const tierKey = answer \? tierOf\(p, answer\) : null/)
  assert.match(js, /Results\.bankEntries\(p\.answers, a => tierOf\(p, a\)/)
})
