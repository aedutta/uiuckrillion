// GET /api/leaders?day=YYYY-MM-DD (default: today, Central): that day's leaderboard, the same shape the
// Apps Script returned, so the game can use either:
//   { updated, day, players, top: [{ id, name, pts, grid }], scores: [every player's score] }
// Each player's first daily game of the day only. Highest score first; on a tie, whoever finished first.
// Cached at the edge for 30 s, so a crowd refreshing the results page costs a handful of queries a minute.
import { setup, centralDay, isDay, shownName, BOARD_SIZE } from '../../server/db.js'

const CACHE_SECONDS = 30

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url)
  const asked = url.searchParams.get('day') || ''
  const day = isDay(asked) ? asked : centralDay()
  // Two caches: this worker instance's memory (works everywhere) and Cloudflare's edge cache (custom domains only;
  // on *.pages.dev it quietly does nothing).
  const mem = memo.get(day)
  if (mem && Date.now() - mem.at < CACHE_SECONDS * 1000) return reply(mem.body)
  const key = new Request(`${url.origin}/api/leaders?day=${day}`)
  const cache = caches.default
  const hit = await cache.match(key)
  if (hit) return hit

  const db = env.DB
  await setup(db)
  const [top, hist] = await db.batch([
    db.prepare(`SELECT g.player, g.pts, g.grid, COALESCE(p.name, g.name, '') AS name
                FROM games g LEFT JOIN players p ON p.id = g.player
                WHERE g.day = ?1 AND g.mode = 'daily' ORDER BY g.pts DESC, g.received ASC LIMIT ?2`).bind(day, BOARD_SIZE),
    db.prepare('SELECT pts, n FROM day_scores WHERE day = ?1 ORDER BY pts DESC').bind(day),
  ])
  const scores = []
  for (const r of hist.results) for (let k = 0; k < r.n; k++) scores.push(r.pts)
  const body = JSON.stringify({
    updated: new Date().toISOString(),
    day,
    players: scores.length,
    top: top.results.map(r => ({ id: String(r.player).slice(0, 8), name: shownName(r.name), pts: r.pts, grid: r.grid || '' })),
    scores,
  })
  if (memo.size > 50) memo.clear()
  memo.set(day, { at: Date.now(), body })
  const res = reply(body)
  waitUntil(cache.put(key, res.clone()))
  return res
}

const memo = new Map()   // day -> { at, body }
const reply = body => new Response(body, {
  headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
})
