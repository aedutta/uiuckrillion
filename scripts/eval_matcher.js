// Typo stress test: makes realistic typos of every answer and checks what the matcher does.
// Run: node scripts/eval_matcher.js [prompt keys...]   (default: every prompts/*.json)
//
// For each name/alias it makes keyboard-style typos (neighbor-key swap, dropped letter,
// doubled letter, swapped letters, missing space) and counts:
//   right     matched the answer the typo came from
//   WRONG     matched a different answer  <- the number that must stay near 0
//   ambiguous matcher refused to guess
//   none      no match (player gets "not on the list")
const fs = require('fs')
const path = require('path')
const { createMatcher, normalize, shareAliases, borrowAnswers } = require('../matcher.js')

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const NEIGHBORS = {}
ROWS.forEach((row, r) => [...row].forEach((ch, c) => {
  const near = []
  for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, -1], [1, 0]]) {
    const rr = ROWS[r + dr]
    if (rr && rr[c + dc]) near.push(rr[c + dc])
  }
  NEIGHBORS[ch] = near
}))

// Deterministic pseudo-random so runs are comparable.
let seed = 12345
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const pick = arr => arr[Math.floor(rand() * arr.length)]

function typos(s) {
  const out = new Set()
  const letters = [...s].map((ch, i) => [ch, i]).filter(([ch]) => /[a-z]/.test(ch))
  if (letters.length < 4) return []
  for (let k = 0; k < 6; k++) {
    const [ch, i] = pick(letters.slice(1)) // first letters are rarely wrong
    const kind = pick(['neighbor', 'drop', 'double', 'swap'])
    let t
    if (kind === 'neighbor' && NEIGHBORS[ch]) t = s.slice(0, i) + pick(NEIGHBORS[ch]) + s.slice(i + 1)
    else if (kind === 'drop') t = s.slice(0, i) + s.slice(i + 1)
    else if (kind === 'double') t = s.slice(0, i) + ch + s.slice(i)
    else if (kind === 'swap' && i + 1 < s.length && /[a-z]/.test(s[i + 1])) t = s.slice(0, i) + s[i + 1] + ch + s.slice(i + 2)
    if (t && t !== s) out.add(t)
  }
  if (s.includes(' ')) out.add(s.replace(' ', ''))
  return [...out]
}

const dir = path.join(__dirname, '..', 'prompts')
const keyArgs = process.argv.slice(2).filter(a => !a.startsWith('--'))
const keys = keyArgs.length
  ? keyArgs
  : fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''))

// Same as the game: every list borrows its twins' aliases from every other list (pass --own to skip).
const own = process.argv.includes('--own')
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).prompts
const loaded = {}
for (const key of new Set([...manifest, ...keys.filter(k => k !== 'manifest' && k !== 'schedule' && k !== 'categories' && !k.startsWith('--'))]))
  loaded[key] = { key, ...JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8')) }
if (!own) shareAliases(manifest.map(k => loaded[k]))
borrowAnswers(manifest.map(k => loaded[k]))

const totals = { right: 0, wrong: 0, ambiguous: 0, none: 0 }
for (const key of keys) {
  const data = loaded[key]
  if (!data) continue
  const answers = data.answers || []
  if (!answers.length) continue
  const m = createMatcher(answers, data.match)
  const c = { right: 0, wrong: 0, ambiguous: 0, none: 0 }
  const wrongs = []
  answers.forEach(a => {
    for (const surface of [a.name, ...(a.aliases || [])]) {
      for (const t of typos(normalize(surface))) {
        const r = m.match(t)
        if (r.status === 'match' && r.answer === a) c.right++
        else if (r.status === 'match') { c.wrong++; if (wrongs.length < 8) wrongs.push(`"${t}" (from ${a.name}) -> ${r.answer.name}`) }
        else c[r.status]++
      }
    }
  })
  const n = c.right + c.wrong + c.ambiguous + c.none
  const pct = x => ((100 * x) / n).toFixed(1).padStart(5) + '%'
  console.log(`${key.padEnd(20)} ${String(n).padStart(6)} typos  right ${pct(c.right)}  WRONG ${pct(c.wrong)}  ambiguous ${pct(c.ambiguous)}  none ${pct(c.none)}`)
  wrongs.forEach(w => console.log('    wrong:', w))
  for (const k in totals) totals[k] += c[k]
}
const n = totals.right + totals.wrong + totals.ambiguous + totals.none
if (keys.length > 1) console.log(`ALL ${n} typos: right ${(100 * totals.right / n).toFixed(1)}%, WRONG ${(100 * totals.wrong / n).toFixed(1)}%`)
