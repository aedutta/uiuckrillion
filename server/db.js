// Shared by the Pages Functions in functions/api/. The D1 database is bound as env.DB (wrangler.toml).
//
// Tables (created on first use, so a fresh database needs no setup):
//   games       one row per player per day and mode: the first finished game only (INSERT OR IGNORE)
//   day_scores  per day, how many daily players got each score: the score curve and "#12 of 340"
//   players     the latest leaderboard name each player saved
//   rounds      every round: final answer, tier, time, and its guesses as JSON (for tuning the answer lists)
//   reports     missing-answer and wrong-match reports, prompt ideas (JSON)
//   views       panel opens worth counting, e.g. "What everyone said" (scripts/views.sql); not sent to the sheet
import NameFilter from '../names.js'

export const MAX_GAME_PTS = 500   // 5 rounds x 100

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS games (player TEXT NOT NULL, day TEXT NOT NULL, mode TEXT NOT NULL, pts INTEGER NOT NULL,
     grid TEXT, name TEXT, build TEXT, received INTEGER NOT NULL, PRIMARY KEY (player, day, mode)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS games_rank ON games (day, mode, pts DESC, received)`,
  `CREATE TABLE IF NOT EXISTS day_scores (day TEXT NOT NULL, pts INTEGER NOT NULL, n INTEGER NOT NULL,
     PRIMARY KEY (day, pts)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT, updated INTEGER) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS rounds (received INTEGER, player TEXT, mode TEXT, day TEXT, round INTEGER, prompt_key TEXT,
     final_answer TEXT, tier TEXT, pts INTEGER, ms INTEGER, guesses TEXT, build TEXT)`,
  // A day's answer counts (functions/api/answers.js) read only this index, not every round ever played.
  `CREATE INDEX IF NOT EXISTS rounds_day ON rounds (day, mode, prompt_key, final_answer, player)`,
  `CREATE TABLE IF NOT EXISTS reports (received INTEGER, type TEXT, player TEXT, prompt_key TEXT, data TEXT)`,
  `CREATE TABLE IF NOT EXISTS views (received INTEGER, player TEXT, what TEXT, src TEXT, day TEXT)`,
]

let ready = null
// Once per worker instance: CREATE ... IF NOT EXISTS is cheap, but there's no need to repeat it per request.
export function setup(db) {
  if (!ready) ready = db.batch(SCHEMA.map(s => db.prepare(s))).catch(err => { ready = null; throw err })
  return ready
}

// The game day (YYYY-MM-DD), as in results.js: the Central date, or the day before until 9 am Central.
const TURNOVER_HOUR = 9
const central = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
function centralParts(date) {
  const p = {}
  for (const x of central.formatToParts(date)) p[x.type] = x.value
  return p
}
// The calendar date in Central time.
export function centralDate(date = new Date()) {
  const p = centralParts(date)
  return `${p.year}-${p.month}-${p.day}`
}
export function centralDay(date = new Date()) {
  const p = centralParts(date)
  const d = `${p.year}-${p.month}-${p.day}`
  return Number(p.hour) >= TURNOVER_HOUR ? d : addDays(d, -1)
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
export const isPlayer = s => typeof s === 'string' && /^[A-Za-z0-9-]{6,64}$/.test(s)
export const str = (v, max = 400) => (v === undefined || v === null ? '' : String(v).slice(0, max).trim())
export const int = v => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null)

// The same cleaning and check as the game (names.js): letters, digits, space _ . - only, at most 20 characters.
export function cleanName(typed) {
  const name = str(typed, 60).replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 20)
  if (!name || NameFilter.blocked(name) || NameFilter.blocked(str(typed, 60))) return ''
  return name
}
export const shownName = name => (name && !NameFilter.blocked(name) ? name : '')
