// Packs every prompt in prompts/manifest.json into prompts/bundle.json, so the game loads one file instead of 55.
// Drops what the game never reads (sources, review notes, build dates), which halves the size.
// Cloudflare Pages runs this on every deploy (build command: node scripts/bundle.js), so the bundle always matches
// the prompt files; it is not committed. Without it (e.g. plain local dev) the game loads the files one by one.
//
//   node scripts/bundle.js
const fs = require('fs')
const path = require('path')

const DIR = path.join(__dirname, '..', 'prompts')
const DROP = new Set(['sources', 'review', 'built'])

function slim(v) {
  if (Array.isArray(v)) return v.map(slim)
  if (v && typeof v === 'object') {
    const out = {}
    for (const k of Object.keys(v)) if (!DROP.has(k)) out[k] = slim(v[k])
    return out
  }
  return v
}

function build() {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'))
  const prompts = manifest.prompts.map(key => ({ key, ...slim(JSON.parse(fs.readFileSync(path.join(DIR, `${key}.json`), 'utf8'))) }))
  return { prompts }
}

if (require.main === module) {
  const out = JSON.stringify(build())
  fs.writeFileSync(path.join(DIR, 'bundle.json'), out)
  console.log(`prompts/bundle.json: ${JSON.parse(out).prompts.length} prompts, ${(out.length / 1024).toFixed(0)} KB`)
}
module.exports = { build, slim }
