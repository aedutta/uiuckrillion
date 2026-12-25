// POST /api/log: the game's play log (same items the Apps Script sheet gets).
//   game     a finished game. Only the first game of each day's field per player is kept; daily games
//            from today or yesterday (Central) count toward that day's leaderboard and score curve.
//   round    one round: final answer, tier, time, and up to 30 guesses
//   name     a player saved a leaderboard name (shows on every board right away)
//   missing_answer, wrong_match, prompt_idea, rating   reports for the team
//   view     a panel was opened (what: 'said', src: 'start' or 'results', day: the Field shown). Counted in the
//            views table only, never sent on to the sheet (scripts/views.sql)
// The endpoint is public: everything is checked, trimmed and capped. Bad items get 400; nothing is echoed back.
// After an item is saved and answered, it is passed on to the Google Sheet (the Apps Script in SHEET_URL) in the
// background, so the sheet stays a full copy for the team without the player ever waiting on Google.
import { setup, centralDay, centralDate, addDays, isDay, isPlayer, str, int, cleanName, MAX_GAME_PTS } from '../../server/db.js'

const MODES = { daily: true, archive: true, practice: true }
const REPORTS = { missing_answer: true, wrong_match: true, prompt_idea: true, rating: true }
const VIEWS = { said: { start: true, results: true } }
const GUESS_FIELDS = ['guess', 'result', 'matched', 'outcome', 'ms']
const MAX_BODY = 32 * 1024

export async function onRequestPost(context) {
  const { request, env } = context
  const text = await request.text()
  if (text.length > MAX_BODY) return new Response('too big', { status: 413 })
  let item
  try { item = JSON.parse(text) } catch (_) { return new Response('bad json', { status: 400 }) }
  if (!item || typeof item !== 'object' || !isPlayer(item.player)) return new Response('bad item', { status: 400 })

  const res = await save(env.DB, item)
  if (res.status === 204 && item.type !== 'view' && forwards(env, request)) context.waitUntil(toSheet(env.SHEET_URL, text))
  return res
}

async function save(db, item) {
  await setup(db)
  const now = Date.now()
  const player = item.player
  const build = str(item.build, 40)

  if (item.type === 'name') {
    await savePlayerName(db, player, item.name, now)
    return new Response(null, { status: 204 })
  }

  if (item.type === 'game') {
    const pts = Number(item.pts)
    const mode = str(item.mode, 20)
    const day = str(item.day, 10)
    if (!Number.isInteger(pts) || pts < 0 || pts > MAX_GAME_PTS || !MODES[mode] || !isDay(day)) {
      return new Response('bad game', { status: 400 })
    }
    // A daily game ranks only on its own day (the game day turns over at 9 am Central): today, yesterday too for
    // games finished just after 9 am, and the Central calendar date, for launch day, when Field #1 opens at midnight.
    const today = centralDay()
    const ranked = mode === 'daily' && (day === today || day === addDays(today, -1) || day === centralDate())
    const name = cleanName(item.name)
    const res = await db.prepare(
      'INSERT OR IGNORE INTO games (player, day, mode, pts, grid, name, build, received) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
      .bind(player, day, ranked ? 'daily' : mode === 'daily' ? 'late' : mode, pts, str(item.note, 40), name, build, now).run()
    const fresh = res.meta && res.meta.changes > 0
    const writes = []
    if (fresh && ranked) {
      writes.push(db.prepare('INSERT INTO day_scores (day, pts, n) VALUES (?1, ?2, 1) ON CONFLICT (day, pts) DO UPDATE SET n = n + 1')
        .bind(day, pts))
    }
    if (name) writes.push(playerName(db, player, name, now))
    if (writes.length) await db.batch(writes)
    return new Response(null, { status: 204 })
  }

  if (item.type === 'round') {
    const list = Array.isArray(item.guess_list) ? item.guess_list.slice(0, 30).filter(g => g && typeof g === 'object') : []
    const guesses = list.map(g => {
      const o = {}
      for (const f of GUESS_FIELDS) if (g[f] !== undefined && g[f] !== null && g[f] !== '') o[f] = f === 'ms' ? int(g[f]) : str(g[f], 120)
      return o
    })
    await db.prepare(
      `INSERT INTO rounds (received, player, mode, day, round, prompt_key, final_answer, tier, pts, ms, guesses, build)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`)
      .bind(now, player, str(item.mode, 20), str(item.day, 10), int(item.round), str(item.prompt_key, 60),
        str(item.final_answer, 200), str(item.tier, 20), int(item.pts), int(item.ms), JSON.stringify(guesses), build).run()
    return new Response(null, { status: 204 })
  }

  if (item.type === 'view') {
    const what = str(item.what, 20), src = str(item.src, 20), day = str(item.day, 10)
    if (!VIEWS[what] || !VIEWS[what][src] || !isDay(day)) return new Response('bad view', { status: 400 })
    await db.prepare('INSERT INTO views (received, player, what, src, day) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(now, player, what, src, day).run()
    return new Response(null, { status: 204 })
  }

  if (REPORTS[item.type]) {
    const data = {}
    for (const k of ['prompt', 'typed', 'matched', 'note', 'vote', 'mode', 'day', 'build']) if (item[k] !== undefined) data[k] = str(item[k])
    await db.prepare('INSERT INTO reports (received, type, player, prompt_key, data) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(now, item.type, player, str(item.prompt_key, 60), JSON.stringify(data)).run()
    return new Response(null, { status: 204 })
  }

  return new Response('unknown type', { status: 400 })
}

// The sheet copy: the item exactly as the game sent it, as the game itself used to post it. Google answers a web
// app POST with a redirect to the result page; that page isn't needed, so the redirect isn't followed.
// Off on local dev (wrangler pages dev) unless SHEET_LOCAL=1, so local test games stay out of the sheet.
function forwards(env, request) {
  if (!env.SHEET_URL) return false
  const host = new URL(request.url).hostname
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
  return !local || env.SHEET_LOCAL === '1'
}
async function toSheet(url, text) {
  try {
    await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: text })
  } catch (_) { /* the database already has it; the sheet just misses this one */ }
}

function playerName(db, player, name, now) {
  return db.prepare('INSERT INTO players (id, name, updated) VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET name = ?2, updated = ?3')
    .bind(player, name, now)
}
// A saved name replaces the old one; an empty or blocked name clears it (the board shows Anonymous Squirrel).
async function savePlayerName(db, player, typed, now) {
  await playerName(db, player, cleanName(typed), now).run()
}
