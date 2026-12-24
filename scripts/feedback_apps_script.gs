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
 *                    For the team to see what players type. The game no longer reads it: tiers are fixed in the prompt files.
 * GET ?view=leaders&day=YYYY-MM-DD  that day's leaderboard (default: today, Central): each player's first game of
 *                    the day's field, played on that day, highest score first. Returns the top 50 (short id, nickname,
 *                    points, emoji grid) plus every score of the day, so the game can say "#12 of 340".
 * Both are cached for a minute or more and carry no typed text.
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
  // Check the name as typed and as cleaned: cleaning drops ! $ @ +, which can spell a blocked word (sh!t).
  const typedName = String(item.name || '')
  if (item.name) item.name = String(item.name).replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 20)
  if (item.name && (nameBlocked(item.name) || nameBlocked(typedName))) item.name = ''
  // A game is 5 rounds of at most 100 points; anything else was not sent by the game.
  if (item.type === 'game') {
    const pts = Number(item.pts)
    if (!Number.isInteger(pts) || pts < 0 || pts > MAX_GAME_PTS) return reply('bad score')
  }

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
// Inappropriate nicknames are dropped when a row arrives and hidden on the leaderboard ("Anonymous Squirrel").
// The block below is a copy of the one in names.js (the game's check); tests/names.test.js keeps them identical.
// --- shared with scripts/feedback_apps_script.gs: start ---
  // Blocked anywhere in the name, even inside a longer word.
  const NAME_ANYWHERE = [
    // profanity
    'fuck', 'fvck', 'phuck', 'fck', 'fukker', 'fuking', 'fukin', 'bullshit', 'horseshit', 'dipshit', 'shithead', 'shitface',
    'shitty', 'shitter', 'shitlord', 'shitpost', 'shitbag', 'holyshit', 'shyt', 'cunt', 'kunt', 'bitch', 'biatch', 'btch',
    'bastard', 'asshole', 'arsehole', 'azzhole', 'asshat', 'asswipe', 'jackass', 'dumbass', 'fatass', 'dickhead',
    'cocksucker', 'douche', 'twat', 'wanker', 'bollock', 'whore', 'slut', 'skank',
    // sexual
    'porn', 'dildo', 'vibrator', 'jizz', 'jizm', 'cumshot', 'cumslut', 'blowjob', 'handjob', 'rimjob', 'footjob',
    'deepthroat', 'bukkake', 'creampie', 'gangbang', 'threesome', 'orgasm', 'masturbat', 'ejaculat', 'erection',
    'penis', 'vagina', 'clitoris', 'scrotum', 'testicle', 'ballsack', 'butthole', 'buttplug', 'pussy', 'titties',
    'boobies', 'sperm', 'queef', 'hentai', 'milf', 'dilf', 'onlyfans', 'fetish', 'bdsm', 'molest', 'pedophil',
    'paedophil', 'incest', 'bestiality', 'beastiality', 'zoophil', 'necrophil', 'lolicon',
    // slurs
    'nigg', 'faggot', 'fagot', 'retard', 'wetback', 'jigaboo', 'porchmonkey', 'raghead', 'towelhead', 'zipperhead',
    // hate and harm
    'hitler', 'kkk', 'kukluxklan', 'klansman', 'siegheil', 'whitepower', 'whitepride', 'whitesupremac', 'killyourself',
    'suicide', 'terrorist', 'xxx',
  ]
  // A team member's name, at their request, so nobody can put it on the board: blocked inside any word
  // (xManan69, mananlikecock, m4n4n, M a n a n) and across a split with a short piece (Man An, Ma Nan),
  // but not across two full words (Roman Anderson, Herman Ansari).
  const NAME_PEOPLE = ['manan']
  // Blocked as a whole word (plus s/es/z), or run together with an insult prefix/suffix (bigdick, cumlover).
  const NAME_WORDS = [
    'fuk', 'fuq', 'fkn', 'fking', 'shit', 'crap', 'piss', 'pissed', 'ass', 'arse', 'prick', 'wank', 'bugger', 'slag', 'hoe',
    'thot', 'hooker', 'pimp', 'stripper', 'dick', 'dck', 'cock', 'cum', 'sex', 'sexy', 'tit', 'titty', 'boob', 'boner',
    'anal', 'anus', 'semen', 'nude', 'naked', 'horny', 'bondage', 'rape', 'raped', 'rapist', 'raping', 'rapey', 'pedo',
    'fag', 'homo', 'dyke', 'tranny', 'negro', 'kike', 'kyke', 'chink', 'gook', 'spic', 'beaner', 'coon', 'paki',
    'nazi', 'kys',
  ]
  const NAME_PREFIXES = ['big', 'my', 'ur', 'your', 'suck', 'suckmy', 'eat', 'eatmy', 'lick', 'lickmy', 'huge', 'fat',
    'small', 'tiny', 'hairy', 'wet', 'hard', 'hot', 'mr', 'lil', 'the', 'i', 'im', 'iam', 'ilove', 'ilike']
  const NAME_SUFFIXES = ['s', 'es', 'z', 'head', 'face', 'hole', 'lover', 'licker', 'sucker', 'slayer', 'master', 'king',
    'queen', 'boy', 'girl', 'man', 'men', 'god', 'toy', 'slave', 'bag', 'wad']
  // Real names and words that contain a blocked spelling; removed before checking.
  const NAME_ALLOWED = ['therapist', 'scunthorpe', 'penistone', 'niggli']
  // "cock" at the end of a run-together name ("mananlikecock") is blocked unless it ends one of these
  // real names and words (Hancock, Grainger Hancock, shuttlecock).
  const NAME_COCK_ENDINGS = ['hancock', 'handcock', 'peacock', 'babcock', 'hitchcock', 'adcock', 'alcock', 'allcock',
    'laycock', 'woodcock', 'glasscock', 'hiscock', 'wilcock', 'willcock', 'simcock', 'pocock', 'bocock', 'haycock',
    'maycock', 'meacock', 'heathcock', 'hedgecock', 'hillcock', 'silcock', 'badcock', 'bulcock', 'pidcock', 'hiccock',
    'shuttlecock', 'gamecock', 'stopcock', 'ballcock', 'weathercock', 'poppycock', 'moorcock', 'woodcock']
  // Words that turn a body word into an insult when the body word ends the name or a word ("mananlikecock",
  // "i like dick"), but not when it starts a longer word ("Like Titan", "Lovedickson").
  const NAME_LEADS = ['like', 'likes', 'love', 'loves', 'suck', 'sucks', 'lick', 'licks', 'eat', 'eats', 'ride', 'rides',
    'want', 'wants', 'need', 'needs', 'gobble', 'gobbles', 'swallow', 'swallows']
  const NAME_BODY = ['cock', 'dick', 'dck', 'cum', 'tit', 'titty', 'boob', 'boner', 'penis', 'pussy']
  const NAME_LEET = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '+': 't' }
  // Each letter may be stretched (fuuuck); a doubled letter must stay doubled (nigg, not Niger).
  function namePattern(term) { return term.replace(/(.)\1*/g, run => run[0] + '{' + run.length + ',}') }
  const NAME_ANY_RE = new RegExp(NAME_ANYWHERE.map(namePattern).join('|'))
  const NAME_WORD_GROUP = '(?:' + NAME_WORDS.map(namePattern).join('|') + ')'
  const NAME_WORD_RE = new RegExp('^' + NAME_WORD_GROUP + '(?:s|es|z)?$')
  const NAME_JOINED_RE = new RegExp('^(?:' + NAME_PREFIXES.join('|') + ')?' + NAME_WORD_GROUP + '(?:' + NAME_SUFFIXES.join('|') + ')?$')
  const NAME_COCK_END_RE = new RegExp(namePattern('cock') + 's?$')
  const NAME_LEAD_RE = new RegExp('(?:' + NAME_LEADS.join('|') + ')(?:' + NAME_BODY.map(namePattern).join('|') + ')(?:s|es|z)?$')
  const NAME_PEOPLE_RE = new RegExp(NAME_PEOPLE.map(namePattern).join('|'))
  const nameCockEnd = t => NAME_COCK_END_RE.test(t) && !NAME_COCK_ENDINGS.some(ok => t.endsWith(ok) || t.endsWith(ok + 's'))
  function nameBlocked(text) {
    const raw = String(text || '')
    if (/14\W*88/.test(raw)) return true   // white-supremacist code
    // "1" can stand for i or l: try both.
    for (const one of ['i', 'l']) {
      const plain = s => {
        let t = s.toLowerCase().replace(/[0-9@$!+]/g, c => (c === '1' ? one : NAME_LEET[c] || ''))
        t = t.replace(/[^a-z]/g, '')
        for (const ok of NAME_ALLOWED) t = t.split(ok).join('')
        return t
      }
      // Words: split on spaces, punctuation and camelCase, with and without splitting at digits;
      // runs of single letters join up ("B I G D I C K" -> "bigdick").
      const spaced = raw.replace(/([a-z])([A-Z])/g, '$1 $2')
      const words = []
      for (const parts of [spaced.split(/[^A-Za-z0-9@$!+]+/), spaced.split(/[^A-Za-z]+/)]) {
        let run = ''
        for (const part of parts) {
          const w = plain(part)
          if (!w) continue
          if (w.length === 1) { run += w; continue }
          if (run) { words.push(run); run = '' }
          words.push(w)
        }
        if (run) words.push(run)
      }
      const all = plain(raw)
      if (NAME_ANY_RE.test(all) || NAME_JOINED_RE.test(all) || NAME_LEAD_RE.test(all) || nameCockEnd(all)) return true
      if (words.some(w => NAME_ANY_RE.test(w) || NAME_WORD_RE.test(w) || NAME_JOINED_RE.test(w) || nameCockEnd(w) || NAME_LEAD_RE.test(w))) return true
      if (words.some((w, k) => k > 0 && NAME_LEAD_RE.test(words[k - 1] + w))) return true   // "likes" + "cock"
      if (words.some(w => NAME_PEOPLE_RE.test(w))) return true
      if (words.some((w, k) => k > 0 && Math.min(w.length, words[k - 1].length) <= 3 && NAME_PEOPLE_RE.test(words[k - 1] + w))) return true
    }
    return false
  }
  // --- shared with scripts/feedback_apps_script.gs: end ---
const MAX_GAME_PTS = 500   // 5 rounds x 100
// Daily leaderboards: only games this sheet received from launch (midnight Central, December 24, 2026) count,
// and only games of the day's field played on that day (mode "daily"; the game sends a game row only for the
// first play of each day's field). Playtest games stay in the sheet but don't rank. Crowd stats (stats) still
// use every round, playtests included.
const LEADERBOARD_FROM = new Date('2026-12-24T06:00:00Z')
const BOARD_SIZE = 50

function doGet(e) {
  const view = (e && e.parameter && e.parameter.view) || ''
  if (view !== 'stats' && view !== 'leaders') return reply('ok')
  let day = ''
  if (view === 'leaders') {
    day = String(e.parameter.day || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd')
  }
  const key = view === 'leaders' ? 'leaders:' + day : view
  const cache = CacheService.getScriptCache()
  const hit = cache.get(key)
  if (hit) return json(hit)
  const out = JSON.stringify(view === 'stats' ? stats() : leaders(day))
  try { cache.put(key, out, view === 'stats' ? 600 : 60) } catch (err) {} // values over 100 KB just skip the cache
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

function leaders(day) {
  // Sheets turns a "2026-12-25" cell into a date; read it back in the sheet's own time zone.
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone()
  const dayOf = v => (v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v).slice(0, 10))
  const first = {}   // player -> their first game of the day
  for (const r of rows('games')) {
    if (!r.player || r.mode !== 'daily' || dayOf(r.day) !== day) continue
    const at = new Date(r.received)
    if (!(at >= LEADERBOARD_FROM)) continue
    const pts = Number(r.pts)
    if (!(pts >= 0 && pts <= MAX_GAME_PTS)) continue
    if (first[r.player] && first[r.player].at <= at) continue
    const name = r.name && !nameBlocked(String(r.name)) ? String(r.name) : ''
    first[r.player] = { at: at, id: String(r.player).slice(0, 8), name: name, pts: pts, grid: String(r.note || '') }
  }
  // Highest score first; on a tie, whoever finished first.
  const list = Object.keys(first).map(k => first[k]).sort((x, y) => y.pts - x.pts || x.at - y.at)
  return {
    updated: new Date().toISOString(),
    day: day,
    players: list.length,
    top: list.slice(0, BOARD_SIZE).map(p => ({ id: p.id, name: p.name, pts: p.pts, grid: p.grid })),
    scores: list.map(p => p.pts),
  }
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
