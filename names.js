// Leaderboard name check. Works in the browser (window.NameFilter) and in Node (require('./names.js')).
//
//   NameFilter.blocked('Grainger Ghost')  // false
//   NameFilter.blocked('B1g D1ck')        // true
//
// Blocks slurs, sexual words, profanity and hate terms, including number-for-letter spellings (sh1t),
// stretched letters (fuuuck), spaced or dotted letters (f.u.c.k) and run-together names (BigDick69).
// Ordinary names that merely contain a bad word (Dickens, Hancock, Cassidy, Harshit, Fukuda) are allowed:
// short or ambiguous words only count as a whole word or with a known insult prefix/suffix.
// The block between the "shared" markers is copied into scripts/feedback_apps_script.gs, so the sheet
// hides the same names; tests/names.test.js fails if the two copies differ.
(function (root) {
  'use strict'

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

  const api = { blocked: nameBlocked }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.NameFilter = api
})(typeof self !== 'undefined' ? self : this)
