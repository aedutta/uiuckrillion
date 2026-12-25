// GET /api/answers?day=YYYY-MM-DD (default: yesterday, Central): what everyone answered on a finished day's Field,
// for the "What everyone said" panel:
//   { updated, day, prompts: { [prompt key]: { players, answers: { [answer name]: players, '': missed } } } }
// Daily plays only (not Past Fields catch-ups), counted once per player. Only days before today: today's answers
// stay hidden until the next Field opens. The game shows only names that are on the answer list, so a made-up
// final_answer sent to /api/log never reaches the page.
// Cached for 10 minutes: a finished day barely changes (only late rounds of games started before 9 am).
import { setup, centralDay, addDays, isDay } from '../../server/db.js'

const CACHE_SECONDS = 600

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url)
  const asked = url.searchParams.get('day') || ''
  const today = centralDay()
  const day = isDay(asked) ? asked : addDays(today, -1)
  if (day >= today) return new Response('not yet', { status: 404 })

  const mem = memo.get(day)
  if (mem && Date.now() - mem.at < CACHE_SECONDS * 1000) return reply(mem.body)
  const key = new Request(`${url.origin}/api/answers?day=${day}`)
  const cache = caches.default
  const hit = await cache.match(key)
  if (hit) return hit

  const db = env.DB
  await setup(db)
  const [answers, players] = await db.batch([
    db.prepare(`SELECT prompt_key AS k, final_answer AS a, COUNT(DISTINCT player) AS n FROM rounds
                WHERE day = ?1 AND mode = 'daily' GROUP BY prompt_key, final_answer`).bind(day),
    db.prepare(`SELECT prompt_key AS k, COUNT(DISTINCT player) AS n FROM rounds
                WHERE day = ?1 AND mode = 'daily' GROUP BY prompt_key`).bind(day),
  ])
  const prompts = {}
  for (const r of players.results) prompts[r.k] = { players: r.n, answers: {} }
  for (const r of answers.results) if (prompts[r.k]) prompts[r.k].answers[r.a || ''] = r.n
  const body = JSON.stringify({ updated: new Date().toISOString(), day, prompts })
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
