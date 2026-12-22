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
 *   games        game (one row per finished game: score and emoji grid)
 *   ratings      rating (thumbs up/down and optional comment; rows with a prompt_key rate that one prompt)
 * Players are identified only by a random id their browser makes up (column "player").
 *
 * The endpoint is public, so this keeps only known fields, trims them, and caps how many rows one
 * minute can add. Review rows before adding anything to the answer lists.
 */

// New fields go at the end so existing tabs keep their columns.
const FIELDS = ['at', 'type', 'prompt_key', 'prompt', 'typed', 'matched', 'final_answer', 'note', 'build',
  'player', 'mode', 'day', 'round', 'tier', 'pts', 'guesses', 'ms', 'vote']
const TYPES = {
  missing_answer: 'reports', wrong_match: 'reports', prompt_idea: 'suggestions',
  round: 'plays', game: 'games', rating: 'ratings',
}
const MAX_PER_MINUTE = 600

function doPost(e) {
  let item
  try { item = JSON.parse(e.postData.contents) } catch (err) { return reply('bad json') }
  const tab = TYPES[item.type]
  if (!tab) return reply('unknown type')

  const cache = CacheService.getScriptCache()
  const bucket = 'n' + Math.floor(Date.now() / 60000)
  const n = Number(cache.get(bucket) || 0)
  if (n >= MAX_PER_MINUTE) return reply('busy')
  cache.put(bucket, String(n + 1), 120)

  const lock = LockService.getScriptLock()
  lock.waitLock(5000)
  try {
    const sheet = getTab(tab)
    sheet.appendRow([new Date()].concat(FIELDS.map(f => clean(item[f]))))
  } finally {
    lock.releaseLock()
  }
  return reply('ok')
}

function getTab(name) {
  const book = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = book.getSheetByName(name)
  const header = ['received'].concat(FIELDS)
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
