/**
 * Receives playtest reports and question ideas from the game and appends them to a Google Sheet.
 *
 * Setup (about 5 minutes, free):
 *   1. Create a Google Sheet (e.g. "Krillion playtest feedback").
 *   2. Extensions → Apps Script. Replace the code with this file. Save.
 *   3. Deploy → New deployment → type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *   4. Copy the web app URL (ends in /exec) into config.js → feedbackUrl.
 *   5. After editing this script, deploy again (Manage deployments → edit → New version).
 *
 * Rows land in tabs, created on first use:
 *   reports      missing_answer (typed something we didn't recognize) and wrong_match
 *   suggestions  prompt_idea (new question ideas)
 *   plays        round (one row per round: all guesses, final answer, tier, time taken)
 *   guesses      one row per guess, from the round's guess_list: what was typed, what the matcher made of it
 *                (exact / fuzzy / prefix / word / ambiguous / none / unsent), and what the player did next
 *                (planted, accepted, edited, picked …, rejected, time ran out). Use it to tune typo
 *                matching and to find answers the lists are missing.
 *   games        game (one row per finished game: score and emoji grid)
 *   ratings      rating (thumbs up/down and optional comment; rows with a prompt_key rate that one prompt)
 * Players are identified only by a random id their browser makes up (column "player"), plus an
 * optional leaderboard nickname they type (column "name").
 *
 * GET ?view=stats    per prompt: distinct players who played it, who gave a matched answer, and how many gave each answer.
 *                    The game uses it to re-tier answers by what players really type (crowd.js).
 * GET ?view=leaders  leaderboard: players with 3+ daily games since launch, ranked by their average over their last 10.
 * Both are counts only (no ids, no typed text) and are cached for a few minutes.
 *
 * The endpoint is public, so this keeps only known fields, trims them, and caps how many rows one
 * minute can add. Review rows before adding anything to the answer lists.
 */

// New fields go at the end so existing tabs keep their columns.
const FIELDS = ['at', 'type', 'prompt_key', 'prompt', 'typed', 'matched', 'final_answer', 'note', 'build',
  'player', 'mode', 'day', 'round', 'tier', 'pts', 'guesses', 'ms', 'vote', 'name']
const TYPES = {
  missing_answer: 'reports', wrong_match: 'reports', prompt_idea: 'suggestions',
  round: 'plays', game: 'games', rating: 'ratings',
}
const MAX_PER_MINUTE = 600
const GUESS_FIELDS = ['at', 'build', 'player', 'mode', 'day', 'prompt_key', 'round', 'guess', 'result', 'matched',
  'outcome', 'ms', 'final_answer', 'tier']
const MAX_GUESSES_PER_ROUND = 30

function doPost(e) {
  let item
  try { item = JSON.parse(e.postData.contents) } catch (err) { return reply('bad json') }
  const tab = TYPES[item.type]
  if (!tab) return reply('unknown type')
  if (item.name) item.name = String(item.name).replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 20)

  const cache = CacheService.getScriptCache()
  const bucket = 'n' + Math.floor(Date.now() / 60000)
  const n = Number(cache.get(bucket) || 0)
  if (n >= MAX_PER_MINUTE) return reply('busy')
  cache.put(bucket, String(n + 1), 120)

  const lock = LockService.getScriptLock()
  lock.waitLock(5000)
  try {
    const sheet = getTab(tab)
    const now = new Date()
    sheet.appendRow([now].concat(FIELDS.map(f => clean(item[f]))))
    if (item.type === 'round' && Array.isArray(item.guess_list) && item.guess_list.length) {
      const list = item.guess_list.slice(0, MAX_GUESSES_PER_ROUND).filter(g => g && typeof g === 'object')
      const out = list.map(g => [now].concat(GUESS_FIELDS.map(f => clean(f in g ? g[f] : item[f]))))
      if (out.length) {
        const gs = getTab('guesses', GUESS_FIELDS)
        gs.getRange(gs.getLastRow() + 1, 1, out.length, out[0].length).setValues(out)
      }
    }
  } finally {
    lock.releaseLock()
  }
  return reply('ok')
}

// ---------- reads for the game ----------
// Only public-beta rows count toward stats and the leaderboard; earlier playtest rows stay in the sheet.
const COUNT_BUILD_PREFIX = 'beta'
const SKIP_PLAYERS = { 'test-setup': true }
// Nicknames containing any of these are shown as "Squirrel xxxx" instead.
const BLOCKED_NAME = /fuck|shit|bitch|cunt|nigg|fag|retard|whore|slut|dick|cock|pussy|porn|nazi|hitler|rape|penis|vagina|cum|sex|kkk/i
const PLACEMENT_GAMES = 3
// Leaderboard season: only games this sheet received from launch (midnight Central, December 25, 2026) count,
// and only daily-field games (the game sends a game row only for the first play of each day's field). Playtest
// games stay in the sheet but don't rank. Crowd stats (stats) still use every round, playtests included.
const LEADERBOARD_FROM = new Date('2026-12-25T06:00:00Z')
const RANKED_MODES = { daily: true, archive: true }
const RANK_WINDOW = 10

function doGet(e) {
  const view = (e && e.parameter && e.parameter.view) || ''
  if (view !== 'stats' && view !== 'leaders') return reply('ok')
  const cache = CacheService.getScriptCache()
  const hit = cache.get(view)
  if (hit) return json(hit)
  const out = JSON.stringify(view === 'stats' ? stats() : leaders())
  try { cache.put(view, out, view === 'stats' ? 600 : 120) } catch (err) {} // values over 100 KB just skip the cache
  return json(out)
}

function rows(tab) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab)
  if (!sheet || sheet.getLastRow() < 2) return []
  const values = sheet.getDataRange().getValues()
  const head = values[0].map(String)
  return values.slice(1).map(r => {
    const o = {}
    head.forEach((h, k) => { o[h] = r[k] })
    return o
  }).filter(o => String(o.build).indexOf(COUNT_BUILD_PREFIX) === 0 && !SKIP_PLAYERS[o.player] && o.mode !== 'single' && o.mode !== 'tester')
}

function stats() {
  const by = {}
  for (const r of rows('plays')) {
    if (!r.prompt_key || !r.player) continue
    const p = by[r.prompt_key] || (by[r.prompt_key] = { played: {}, players: {}, a: {} })
    p.played[r.player] = true
    if (!r.final_answer) continue
    p.players[r.player] = true
    const seen = p.a[r.final_answer] || (p.a[r.final_answer] = {})
    seen[r.player] = true
  }
  const prompts = {}
  for (const key in by) {
    const a = {}
    for (const name in by[key].a) a[name] = Object.keys(by[key].a[name]).length
    prompts[key] = { n: Object.keys(by[key].players).length, played: Object.keys(by[key].played).length, a: a }
  }
  return { updated: new Date().toISOString(), prompts: prompts }
}

function leaders() {
  const by = {}
  for (const r of rows('games')) {
    if (!r.player || !RANKED_MODES[r.mode] || !(new Date(r.received) >= LEADERBOARD_FROM)) continue
    const p = by[r.player] || (by[r.player] = { pts: [], name: '' })
    p.pts.push(Number(r.pts) || 0)
    if (r.name) p.name = BLOCKED_NAME.test(String(r.name).replace(/[^a-z]/gi, '')) ? '' : String(r.name)
  }
  const list = []
  for (const id in by) {
    const p = by[id]
    if (p.pts.length < PLACEMENT_GAMES) continue
    const recent = p.pts.slice(-RANK_WINDOW)
    const avg = recent.reduce((x, y) => x + y, 0) / recent.length
    list.push({ id: String(id).slice(0, 8), name: p.name, avg: Math.round(avg), best: Math.max.apply(null, p.pts), games: p.pts.length })
  }
  list.sort((x, y) => y.avg - x.avg || y.games - x.games)
  return { updated: new Date().toISOString(), players: list.length, top: list.slice(0, 50) }
}

function json(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON)
}

function getTab(name, fields) {
  const book = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = book.getSheetByName(name)
  const header = ['received'].concat(fields || FIELDS)
  if (!sheet) {
    sheet = book.insertSheet(name)
    sheet.appendRow(header)
    sheet.setFrozenRows(1)
  } else if (sheet.getLastColumn() < header.length) {
    sheet.getRange(1, 1, 1, header.length).setValues([header])
  }
  return sheet
}

// Strings only, trimmed, and never starting with = + - @ so a cell can't become a formula.
function clean(v) {
  if (v === undefined || v === null) return ''
  const s = String(v).slice(0, 400).trim()
  return /^[=+\-@]/.test(s) ? "'" + s : s
}

function reply(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT)
}
