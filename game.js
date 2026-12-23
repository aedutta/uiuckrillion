// Playtest game loop: loads prompts/manifest.json, plays up to 7 prompts, scores by tier.
// After each answer a cornstalk grows: rarer answers grow taller, past real campus landmarks.
// Uses KrillionMatcher (matcher.js), GameSound (sound.js) and GAME_CONFIG (config.js).
(function () {
  'use strict'

  const CFG = window.GAME_CONFIG || {}
  const Sound = window.GameSound || { isOn: () => false, toggle() {}, unlock() {}, go() {}, tick() {}, nope() {}, maybe() {}, plant() {}, grow() {}, reveal() {}, done() {} }

  const SECONDS = 25
  const READY_MS = 1800
  const GROW_MS = 2600
  const ROUNDS = 7

  // Tier keys stay the same as the data files; names and heights are ours.
  // `land` is the height range (feet) a stalk of that tier grows to.
  const TIERS = {
    plankton: { label: 'Popcorn', pts: 10, emoji: '🍿', icon: 'popcorn', land: [1, 1.8], note: 'Popular pick. Half of campus said this.' },
    schooler: { label: 'Knee-High', pts: 30, emoji: '🌿', icon: 'knee', land: [2.6, 4.5], note: 'Solid. Plenty of people got here.' },
    rare: { label: 'Sky-High', pts: 60, emoji: '🌾', icon: 'stalk', land: [16, 28], note: 'Taller than the Alma. Not many people think of this one.' },
    deep_cut: { label: 'Bell Tower', pts: 85, emoji: '🔔', icon: 'bell', land: [70, 128], note: 'Real insider knowledge.' },
    krillion: { label: 'Cornion', pts: 100, emoji: '🌽', icon: 'corn', land: [300, 300], note: 'The best answer on the board.' },
  }
  const MISS_EMOJI = '🟫'   // emoji stay in the share text; the page draws pixel icons (icons.js)
  const iconOf = r => PixelIcons.svg(r.tier ? TIERS[r.tier].icon : 'miss')
  const RATINGS = [[600, 'Alma Mater'], [450, 'Super senior'], [300, 'Upperclassman'], [150, 'Sophomore'], [0, 'Freshman orientation']]

  // Sky bands (feet). Boundaries contain each tier's `land` range.
  const ZONES = [
    { from: 0, to: 2, tier: 'plankton', color: '#fff1d2' },
    { from: 2, to: 6, tier: 'schooler', color: '#ffe0ae' },
    { from: 6, to: 35, tier: 'rare', color: '#cfe6ef' },
    { from: 35, to: 140, tier: 'deep_cut', color: '#7fb3dc' },
    { from: 140, to: 340, tier: 'krillion', color: '#2b3f7c' },
  ]
  const TOP_COLOR = '#141f45'
  // Things the stalk grows past. Sources: UIUC Facilities (Alma, 13 ft),
  // Wikipedia "Altgeld Chimes" (tower, 132 ft), The Scientist 2017 (45 ft corn plant).
  const MARKERS = [
    [1.8, 'knee-high by the Fourth of July'],
    [9, 'about 9 ft · a full-grown Illinois cornfield'],
    [13, '13 ft · the Alma Mater'],
    [45, '45 ft · tallest corn plant on record (2017)'],
    [132, '132 ft · Altgeld bell tower'],
  ]

  // Feet → pixels above the ground. Log scale so 1 ft and 300 ft both fit.
  const SCALE = 140, K = 1.5
  const s = ft => SCALE * Math.log2(1 + ft / K)
  const ftAt = h => K * (Math.pow(2, h / SCALE) - 1)
  const SOIL = 300 // px of soil under the ground line, so the ground sits mid-view
  const TOP = s(ZONES[ZONES.length - 1].to)
  const fmtFt = ft => ft < 10 ? `${ft.toFixed(1)} ft` : `${Math.round(ft)} ft`

  const GEM_ONLY_KRILLION = true // only the prompt's gem scores Cornion
  // Crowd rarity (crowd.js): once enough beta players have played a prompt, what they actually typed
  // decides each answer's tier. Loaded from the sheet's web app; until then the file tiers stand.
  let crowd = null, lastCrowd = null
  function scoreTier(p, answer) {
    const isGem = !!(p.gem && p.gem.name === answer.name)
    lastCrowd = crowd && window.KrillionCrowd ? KrillionCrowd.crowdTier(answer.name, answer.tier || 'rare', isGem, crowd[p.key]) : null
    if (lastCrowd) return lastCrowd.tier
    if (GEM_ONLY_KRILLION && p.gem && p.gem.name === answer.name) return 'krillion'
    const t = answer.tier || 'rare'
    return GEM_ONLY_KRILLION && t === 'krillion' ? 'deep_cut' : t
  }

  const $ = id => document.getElementById(id)
  const el = {
    round: $('round'), steps: $('steps'), clock: $('clock'), sound: $('sound'),
    start: $('start'), count: $('count'), begin: $('begin'),
    entry: $('entry'), q: $('q'), answer: $('answer'), hint: $('hint'), choices: $('choices'),
    submit: $('submit'), bar: $('timebar'), ready: $('ready'), reportNow: $('report-now'),
    grow: $('grow'), world: $('world'), height: $('height'), score: $('score'),
    reveal: $('reveal'), rvTier: $('rv-tier'), rvAnswer: $('rv-answer'), rvPts: $('rv-pts'), rvNote: $('rv-note'),
    rvReport: $('rv-report'), next: $('next'),
    summary: $('summary'), total: $('total'), rating: $('rating'), rankBox: $('rank'), dug: $('dug'), field: $('field'), rvVote: $('rv-vote'), log: $('log'),
    share: $('share'), sharePreview: $('share-preview'), reportAll: $('report-all'), again: $('again'),
    rate: $('rate'), rateMore: $('rate-more'), rateNote: $('rate-note'),
    suggest: $('suggest'), suggestForm: $('suggest-form'), suggestMsg: $('suggest-msg'),
  }
  let plant, tip, tag

  // Prompts whose lists overlap. When a guess misses here but is on a sibling's list,
  // the player is told why (e.g. a Nobel-winning professor who isn't an alum).
  // Lists whose 'closed' answers are retired things, not shut-down places.
  // What a "closed" answer means on each list; '' shows nothing (a former coach is just history).
  const CLOSED_NOTE = {
    invented_at_uiuc: 'Retired now, but it counts.', traditions: 'Retired now, but it counts.',
    illini_chants: 'Retired now, but it counts.', icard_freebies: 'No longer free, but it counts.',
    alum_founded: 'Defunct now, but it counts.', illini_coaches: '',
    greek_life: 'Not on campus now, but it counts.', campus_apps: 'Retired now, but it counts.', gone_cu_spots: '',
    uiuc_professors: 'Not teaching here now, but it counts.', campus_animals: '',
  }
  const GROUPS = [
    ['late_night_food', 'green_st_food', 'pizza', 'boba', 'brunch', 'dessert', 'coffee', 'dining', 'bars',
      'chinese_food', 'mexican_food', 'food_trucks', 'gone_cu_spots'],
    ['alums', 'nobel', 'illini_legends', 'pro_athletes', 'uiuc_professors', 'illini_coaches'],
    ['buildings', 'building_nicknames', 'landmarks', 'main_quad', 'libraries', 'outdoor_spots', 'res_halls', 'campus_apartments', 'campus_streets',
      'apartment_companies'],
  ]

  let all = [], bank = [], rounds = [], results = [], misses = []
  let i = 0, deadline = 0, timer = null, barFrame = 0, readyTimer = null, totalFt = 0, totalPts = 0, live = false, lastLeft = 0

  const show = (...shown) => {
    for (const x of [el.start, el.entry, el.grow, el.summary]) x.hidden = !shown.includes(x)
    document.body.dataset.panel = shown.map(x => x.id).join(' ')   // lets the CSS lay out each screen
  }
  const rand = (a, b) => a + Math.random() * (b - a)
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  // ---------- beta: anonymous player id, daily set, answer logging ----------
  const store = {
    get(k) { try { return localStorage.getItem(k) } catch (_) { return null } },
    set(k, v) { try { localStorage.setItem(k, v) } catch (_) {} },
  }
  // A random id kept in this browser, so we can count players and return visits. No names or emails.
  const PLAYER = (() => {
    let id = store.get('player')
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)
      store.set('player', id)
    }
    return id
  })()
  // ---------- beta rank: placement games, then a rank from your recent average (like a ranked beta) ----------
  const LADDER = [[600, 'Alma Mater'], [450, 'Super senior'], [300, 'Upperclassman'], [150, 'Sophomore'], [0, 'Freshman']]
  const PLACEMENT = 3, WINDOW = 10
  function myScores() { try { return JSON.parse(store.get('scores') || '[]') } catch (_) { return [] } }
  function rankOf(avg) {
    const [floor, name] = LADDER.find(([min]) => avg >= min)
    if (floor >= 600) return { name, label: name, floor, next: null }
    const div = Math.min(2, Math.floor((avg - floor) / 50))
    return { name, label: `${name} ${['I', 'II', 'III'][div]}`, floor: floor + div * 50, next: floor + (div + 1) * 50 }
  }
  function myRank(list = myScores()) {
    if (list.length < PLACEMENT) return { placing: true, played: list.length }
    const recent = list.slice(-WINDOW)
    const avg = recent.reduce((a, b) => a + b, 0) / recent.length
    return { avg: Math.round(avg), games: list.length, ...rankOf(avg) }
  }
  // Fills a .rank box: placement progress, or rank + average + a bar to the next division.
  function paintRank(box, r, before) {
    box.textContent = ''
    const line = document.createElement('p')
    if (r.placing) {
      line.innerHTML = '<span aria-hidden="true">' + PixelIcons.svg('target') + '</span> '
      line.append(r.played ? `Placement ${r.played}/${PLACEMENT}: ${PLACEMENT - r.played} more ${PLACEMENT - r.played === 1 ? 'game' : 'games'} to get your beta rank`
        : `Play ${PLACEMENT} games to get your beta rank`)
      box.append(line)
      return
    }
    const b = document.createElement('b')
    b.textContent = r.label
    let tag = ''
    if (before && before.placing) tag = ' · Placed!'
    else if (before && before.label !== r.label) tag = r.avg > before.avg ? ' · ▲ Ranked up!' : ' · ▼ Dropped'
    else if (before) tag = r.avg > before.avg ? ` · +${r.avg - before.avg}` : r.avg < before.avg ? ` · −${before.avg - r.avg}` : ''
    line.append('Beta rank: ', b, ` · avg ${r.avg} over last ${Math.min(r.games, WINDOW)}${tag}`)
    box.append(line)
    if (r.next) {
      const bar = document.createElement('div')
      bar.className = 'rank-bar'
      bar.style.setProperty('--p', `${Math.max(4, Math.min(100, (r.avg - r.floor) / (r.next - r.floor) * 100)).toFixed(0)}%`)
      bar.title = `${r.next - r.avg} to go`
      box.append(bar)
    }
  }
  function fetchJSON(view, ms = 6000) {
    if (!CFG.feedbackUrl) return Promise.resolve(null)
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), ms)
    return fetch(`${CFG.feedbackUrl}?view=${view}`, { signal: ctl.signal })
      .then(r => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(t))
  }
  // The game day turns over at midnight Central time.
  const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const DAY = Math.round(Date.UTC(+TODAY.slice(0, 4), +TODAY.slice(5, 7) - 1, +TODAY.slice(8, 10)) / 864e5)
  const DAILY = CFG.daily === true
  if (!DAILY) document.documentElement.classList.add('no-daily')
  let mode = DAILY ? 'daily' : 'practice', roundStart = 0, attempts = [], guessLog = [], vote = '', pending = null
  // Day numbers are days since 1970 (UTC dates). Game #1 is launch day; archive games replay a past day.
  const dayOf = iso => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5)
  const isoOf = day => new Date(day * 864e5).toISOString().slice(0, 10)
  const LAUNCH_DAY = Math.min(dayOf(CFG.launch || '2026-12-22'), DAY)
  const gameNo = day => day - LAUNCH_DAY + 1
  let playDay = DAY
  function history() {
    let h = {}
    try { h = JSON.parse(store.get('history') || '{}') || {} } catch (_) {}
    try { const old = JSON.parse(store.get('daily') || 'null'); if (old && old.day && !h[old.day]) h[old.day] = old } catch (_) {}
    return h
  }
  function savePlayed(day, pts, grid) {
    const h = history()
    if (!h[isoOf(day)]) h[isoOf(day)] = { day: isoOf(day), pts, grid }   // first play of a day counts
    store.set('history', JSON.stringify(h))
  }

  function seeded(seed) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6D2B79F5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  function shuffle(list, rnd) {
    const a = list.slice()
    for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [a[k], a[j]] = [a[j], a[k]] }
    return a
  }
  // Beta draw: random, but tilted toward prompts that few players have tried (so every prompt collects
  // enough answers to re-tier) and away from ones this player saw recently (so games don't repeat).
  function mySeen() { try { return JSON.parse(store.get('seen') || '{}') } catch (_) { return {} } }
  function drawPrompts(list, count) {
    const seen = mySeen()
    const weight = q => {
      const s = crowd && crowd[q.key]
      const played = s ? (s.played || s.n || 0) : 0
      return 1 / (1 + played / 25) / (1 + 2 * (seen[q.key] || 0))
    }
    // Weighted sampling without replacement (each prompt gets key rnd^(1/w); take the largest).
    const picks = list.map(q => ({ q, k: Math.pow(Math.random(), 1 / Math.max(weight(q), 1e-6)) }))
      .sort((a, b) => b.k - a.k).slice(0, count).map(x => x.q)
    // Remember what was dealt; older sightings fade so prompts come back around eventually.
    for (const key in seen) seen[key] = Math.round(seen[key] * 0.7 * 100) / 100
    picks.forEach(q => { seen[q.key] = (seen[q.key] || 0) + 1 })
    for (const key in seen) if (seen[key] < 0.05) delete seen[key]
    store.set('seen', JSON.stringify(seen))
    return picks
  }
  // Everyone gets the same prompts each day. They're dealt from a shuffled deck, so no prompt
  // repeats until the deck runs out (30 prompts = a new deck every 4 days).
  // Adding prompts to the manifest reshuffles future days.
  function dailySet(list, day = DAY) {
    const sorted = list.slice().sort((a, b) => (a.key < b.key ? -1 : 1))
    const days = Math.max(1, Math.floor(sorted.length / ROUNDS))
    const deck = shuffle(sorted, seeded(Math.floor(day / days) * 7919 + 13))
    const start = (day % days) * ROUNDS
    return deck.slice(start, start + ROUNDS)
  }
  function dailyDone() { return history()[TODAY] || null }

  // Anonymous play log: every round's guesses and final answer, so tiers can come from real answers.
  function track(type, data) {
    if (!CFG.feedbackUrl) return
    const item = { type, player: PLAYER, mode, day: mode === 'archive' ? isoOf(playDay) : TODAY, build: CFG.build || 'dev', at: new Date().toISOString(), ...data }
    for (const k of Object.keys(item)) if (typeof item[k] === 'string') item[k] = item[k].slice(0, 400)
    fetch(CFG.feedbackUrl, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item) }).catch(() => {})
  }

  // ---------- the field you see during a round ----------
  function buildWorld() {
    const H = SOIL + TOP + 260
    el.world.style.height = `${H}px`
    const b = y => SOIL + y
    const parts = [`<div class="space" style="bottom:${b(TOP)}px"></div>`]
    ZONES.forEach((Z, k) => {
      const lo = s(Z.from), hi = s(Z.to)
      const next = ZONES[k + 1] ? ZONES[k + 1].color : TOP_COLOR
      parts.push(`<div class="band${Z.tier === 'krillion' ? ' stars' : ''}" style="bottom:${b(lo)}px;height:${hi - lo}px;background-color:${Z.color};background-image:linear-gradient(to top,${Z.color},${next})"></div>`)
      const t = TIERS[Z.tier]
      parts.push(`<div class="line${Z.from === 0 ? ' first' : ''}" style="bottom:${b(lo)}px"><span>${t.label} · ${t.pts}</span></div>`)
    })
    parts.push(`<div class="tower" style="bottom:${b(0)}px;height:${s(132)}px"></div>`)
    parts.push(`<div class="alma" style="bottom:${b(0)}px;height:${s(13)}px"></div>`)
    for (const [y, w, x] of [[165, 70, 12], [205, 52, 62], [250, 84, 28]]) {
      parts.push(`<div class="cloud" style="bottom:${b(s(y))}px;width:${w}px;left:${x}%"></div>`)
    }
    for (const [ft, text] of MARKERS) parts.push(`<div class="marker" style="bottom:${b(s(ft))}px">${esc(text)}</div>`)
    parts.push(`<div class="soil" style="height:${SOIL}px"></div><div class="rows" style="bottom:${SOIL - 4}px"></div>`)
    const leaves = []
    for (let y = 26, k = 0; y < TOP; y += y < 200 ? 30 : 46, k++) leaves.push(`<i class="leaf ${k % 2 ? 'r' : 'l'}" style="bottom:${y}px"></i>`)
    parts.push(`<div class="plant" id="plant" style="bottom:${SOIL}px"><b class="stalk"></b>${leaves.join('')}</div>`)
    parts.push(`<div class="tip" id="tip" style="bottom:${SOIL}px"><i class="ear"></i><span id="tag"></span></div>`)
    el.world.innerHTML = parts.join('')
    plant = $('plant'); tip = $('tip'); tag = $('tag')
  }

  // Put the stalk at height h (px) and move the camera to keep its tip in view.
  function setHeight(h) {
    const H = el.grow.clientHeight || 430
    plant.style.height = `${h}px`
    tip.style.bottom = `${SOIL + h}px`
    el.world.style.transform = `translateY(${SOIL + h - H * 0.6}px)`
  }

  async function load() {
    // no-cache: answer lists change often in the beta, so always check for a newer copy (cheap 304 if unchanged).
    const manifest = await (await fetch('prompts/manifest.json', { cache: 'no-cache' })).json()
    const files = await Promise.all(manifest.prompts.map(k =>
      fetch(`prompts/${k}.json`, { cache: 'no-cache' }).then(r => r.json()).then(d => ({ key: k, ...d })).catch(() => null)))
    all = bank = files.filter(d => d && d.answers && d.answers.length)
    KrillionMatcher.shareAliases(all)
    KrillionMatcher.borrowAnswers(all)
    const only = new URLSearchParams(location.search).get('prompt')
    if (only) { bank = all.filter(d => d.key === only); mode = 'single' }
    paintStart()
    buildWorld()
    fetchJSON('stats').then(d => { if (d && d.prompts) crowd = d.prompts })
  }

  function paintStart() {
    const done = DAILY && mode !== 'single' && dailyDone()
    if (done) mode = 'practice'
    const n = Math.min(ROUNDS, bank.length)
    el.count.textContent = done ? `You played #${gameNo(DAY)}: ${done.pts} pts. New field at midnight!`
      : mode === 'single' ? `1 prompt · ${SECONDS} seconds`
      : DAILY ? `Field #${gameNo(DAY)} · ${n} prompts · ${SECONDS} seconds each`
      : `${n} questions · ${SECONDS}s each`
    if (!DAILY && mode !== 'single' && !done) {
      const sub = document.createElement('small')
      sub.className = 'count-sub'
      sub.textContent = 'New mix every game'
      el.count.append(sub)
    }
    el.begin.firstChild.textContent = done ? 'Practice with random prompts ' : 'Begin '
    el.begin.disabled = !bank.length
    el.round.textContent = mode === 'single' ? 'ONE PROMPT' : DAILY && mode === 'daily' ? 'TODAY’S FIELD' : 'BETA FIELD'
    const meRank = $('me-rank')
    meRank.hidden = mode === 'single' || !myScores().length
    if (!meRank.hidden) paintRank(meRank, myRank())
  }

  function begin() {
    Sound.unlock()
    if (mode === 'daily') playDay = DAY
    rounds = mode === 'daily' || mode === 'archive' ? dailySet(bank, playDay) : drawPrompts(bank, ROUNDS)
    results = []; misses = []; i = 0; totalFt = 0; totalPts = 0
    el.score.textContent = '0 pts'
    document.body.classList.add('playing')
    el.steps.innerHTML = rounds.map(() => '<i></i>').join('')
    startRound()
  }

  function startRound() {
    const p = rounds[i]
    if (!p.matcher) p.matcher = KrillionMatcher.createMatcher(p.answers, p.match)
    el.round.textContent = `ROUND ${i + 1} / ${rounds.length}`
    ;[...el.steps.children].forEach((x, k) => { x.className = k < i ? 'done' : k === i ? 'now' : '' })
    el.q.textContent = p.prompt
    attempts = []
    guessLog = []
    clearPending()
    el.answer.value = ''
    el.hint.textContent = ''
    el.reportNow.hidden = true
    el.choices.innerHTML = ''
    el.clock.lastChild.textContent = `${SECONDS}s`
    el.clock.classList.remove('low')
    cancelAnimationFrame(barFrame)
    el.bar.style.transition = 'none'
    el.bar.style.transform = 'scaleX(1)'
    // Read the prompt first; the clock starts after a short countdown.
    el.answer.disabled = true; el.submit.disabled = true
    el.ready.hidden = false
    show(el.entry)
    live = false
    clearTimeout(readyTimer)
    readyTimer = setTimeout(goLive, READY_MS)
  }

  function goLive() {
    el.ready.hidden = true
    el.answer.disabled = false; el.submit.disabled = false
    el.answer.focus()
    live = true
    lastLeft = SECONDS
    roundStart = performance.now()
    Sound.go()
    deadline = performance.now() + SECONDS * 1000
    drawBar()
    tick()
    clearInterval(timer)
    timer = setInterval(tick, 100)
  }

  // The bar is drawn from the same deadline as the seconds, every frame. (A 25s CSS transition could start
  // from wherever the last round's bar stopped on iPhone Safari, so it ran ahead of the countdown.)
  function drawBar() {
    cancelAnimationFrame(barFrame)
    const left = Math.max(0, deadline - performance.now()) / (SECONDS * 1000)
    el.bar.style.transform = `scaleX(${left.toFixed(4)})`
    if (live && left > 0) barFrame = requestAnimationFrame(drawBar)
  }

  function tick() {
    const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
    el.clock.lastChild.textContent = `${left}s`
    el.clock.classList.toggle('low', left <= 5)
    if (left !== lastLeft && left <= 5 && left > 0 && live) Sound.tick(left === 1)
    lastLeft = left
    // A spelling fix still waiting for its confirm counts: the player did name it.
    if (left === 0 && live) {
      if (pending) {
        pending.entry.outcome = 'accepted (time ran out)'
        return finishRound(pending.answer, pending.typed)
      }
      // Typed but never sent: still worth seeing.
      const unsent = el.answer.value.trim()
      if (unsent) guessLog.push({ guess: unsent, result: 'unsent', matched: '', outcome: 'time ran out', ms: Math.round(performance.now() - roundStart) })
      finishRound(null, '')
    }
  }

  // Where else do we know this guess from? Only confident matches (exact name/alias or one typo).
  // Names this list deliberately leaves out (excluded.out_of_scope / rejected), as a matcher of their own.
  function heldMatcherOf(p) {
    if (p.heldMatcher !== undefined) return p.heldMatcher
    const ex = p.excluded || {}
    const held = [...(ex.out_of_scope || []), ...(ex.rejected || [])].filter(x => x && x.name).map(x => ({ name: x.name, aliases: [] }))
    return (p.heldMatcher = held.length ? KrillionMatcher.createMatcher(held, p.match) : null)
  }

  function knownElsewhere(p, typed) {
    const sure = r => r.status === 'match' && (r.method === 'exact' || r.distance <= 1)
    const hm = heldMatcherOf(p)
    if (hm) {
      const r = hm.match(typed)
      if (sure(r)) return { text: `We’ve looked at ${r.answer.name} for this one and left it off for now.`, where: 'held' }
    }
    const group = GROUPS.find(g => g.includes(p.key)) || []
    for (const key of group) {
      if (key === p.key) continue
      const o = all.find(d => d.key === key)
      if (!o) continue
      o.matcher = o.matcher || KrillionMatcher.createMatcher(o.answers, o.match)
      const r = o.matcher.match(typed)
      if (sure(r)) {
        const list = o.prompt.replace(/^Name (a|an) /i, '')
        return { text: `${r.answer.name} is on our “${list}” list, not this one.`, where: key }
      }
    }
    return null
  }

  function submit(e) {
    e.preventDefault()
    if (!live) return
    const typed = el.answer.value.trim()
    if (!typed) return
    // Second Enter on the corrected text (still in the box, unedited) plants it.
    if (pending && typed === pending.answer.name) {
      pending.entry.outcome = 'accepted'
      return finishRound(pending.answer, pending.typed)
    }
    clearPending()
    attempts.push(typed)
    let r = rounds[i].matcher.match(typed)
    // A name this list deliberately leaves out ("Chicago" for suburbs) is rejected outright, not turned into
    // a "did you mean" for a lookalike (Chicago Heights). Exact names and aliases on the list still win.
    if (r.status === 'ambiguous' || (r.status === 'match' && r.method !== 'exact')) {
      const hm = heldMatcherOf(rounds[i])
      const h = hm && hm.match(typed)
      if (h && h.status === 'match' && h.method === 'exact') r = { status: 'none', reason: 'held' }
    }
    const entry = logGuess(typed, r)
    // Corrections happen in the box before anything is planted: a typo fix ('fuzzy') or a filled-in
    // name ('prefix', 'word') replaces the text with the answer it found, and Enter again plants it.
    // Exact names and aliases plant right away.
    if (r.status === 'match' && r.method !== 'exact') return askConfirm(r.answer, typed, entry)
    if (r.status === 'match') return finishRound(r.answer, typed)
    const elsewhere = r.status === 'none' ? knownElsewhere(rounds[i], typed) : null
    let miss = misses.find(m => m.round === i && m.text.toLowerCase() === typed.toLowerCase())
    if (!miss) {
      miss = { round: i, key: rounds[i].key, prompt: rounds[i].prompt, text: typed, known_in: elsewhere ? elsewhere.where : '', reported: false }
      misses.push(miss)
    }
    el.choices.innerHTML = ''
    el.reportNow.hidden = true
    if (r.status === 'ambiguous') {
      Sound.maybe()
      el.hint.textContent = 'Did you mean…'
      for (const opt of r.options) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = opt.name
        b.addEventListener('click', () => {
          entry.outcome = `picked ${opt.name}`
          misses = misses.filter(m => !(m.round === i && m.text === typed))
          finishRound(opt, typed)
        })
        el.choices.appendChild(b)
      }
    } else {
      Sound.nope()
      // Same message whether or not we know the answer from another prompt: naming the other list reads like
      // a ruling, and plenty of answers fit two prompts. Which list knew it still goes in the report (known_in).
      if (elsewhere) entry.outcome = `rejected (on ${elsewhere.where})`
      el.hint.textContent = `“${typed}” didn’t take root. Try another!`
      offerReport(miss)
      el.entry.classList.remove('shake'); void el.entry.offsetWidth; el.entry.classList.add('shake')
    }
    el.answer.select()
  }

  // Report a rejected guess right away; the clock keeps running so they can keep guessing.
  function offerReport(miss) {
    el.reportNow.hidden = false
    el.reportNow.disabled = miss.reported
    el.reportNow.dataset.text = miss.text
    el.reportNow.textContent = miss.reported ? `Reported “${miss.text}”. Keep guessing!` : `Should “${miss.text}” count? Report it`
    el.reportNow.onclick = async () => {
      if (miss.reported) return
      miss.reported = true
      el.reportNow.disabled = true
      el.reportNow.textContent = 'Reporting…'
      await sendFeedback(missPayload(miss))
      if (el.reportNow.dataset.text === miss.text) el.reportNow.textContent = `Reported “${miss.text}”. Keep guessing!`
      if (live) el.answer.focus()
    }
  }

  function missPayload(m) {
    const r = results.find(x => x.key === m.key)
    return { type: 'missing_answer', prompt_key: m.key, prompt: m.prompt, typed: m.text, final_answer: r && r.answer ? r.answer.name : '', note: m.known_in ? `known in: ${m.known_in}` : '' }
  }

  // One entry per guess, sent with the round to the sheet's "guesses" tab: what was typed, what the matcher
  // made of it, and what the player did next. That shows which typos to forgive and which answers are missing.
  function logGuess(text, r) {
    const entry = {
      guess: text, result: r.status === 'match' ? r.method : r.reason === 'held' ? 'held' : r.status,
      matched: r.status === 'match' ? r.answer.name : r.status === 'ambiguous' ? r.options.map(o => o.name).join(' / ') : '',
      outcome: r.status === 'match' ? (r.method === 'exact' ? 'planted' : 'suggested') : r.status === 'ambiguous' ? 'offered choices' : 'rejected',
      ms: Math.round(performance.now() - roundStart),
    }
    guessLog.push(entry)
    return entry
  }

  function askConfirm(answer, typed, entry) {
    pending = { answer, typed, entry }
    Sound.maybe()
    el.reportNow.hidden = true
    el.choices.innerHTML = ''
    el.hint.textContent = 'Did you mean this? Enter to plant it, or edit it.'
    el.answer.value = answer.name
    el.answer.classList.add('fixed')
    el.answer.focus()
    el.answer.setSelectionRange(answer.name.length, answer.name.length)
  }

  function clearPending() {
    pending = null
    el.answer.classList.remove('fixed')
  }

  function finishRound(answer, typed) {
    if (!live) return
    live = false
    clearInterval(timer)
    const p = rounds[i]
    lastCrowd = null
    const tierKey = answer ? scoreTier(p, answer) : null
    const t = tierKey ? TIERS[tierKey] : null
    const ft = t ? rand(t.land[0], t.land[1]) : 0
    results.push({ key: p.key, prompt: p.prompt, label: p.label || p.prompt.replace(/^Name (a|an) /i, ''), answer, typed, tier: tierKey, pts: t ? t.pts : 0, ft })
    track('round', {
      prompt_key: p.key, prompt: p.prompt, round: i + 1, typed: typed || '', final_answer: answer ? answer.name : '',
      tier: tierKey || 'miss', pts: t ? t.pts : 0, guesses: attempts.join(' | '), ms: Math.round(performance.now() - roundStart),
      guess_list: guessLog.slice(0, 30),
      note: lastCrowd ? `crowd tier (${lastCrowd.n} players)` : '',
    })
    grow(p, answer, typed, tierKey, ft)
  }

  // The stalk grows, the camera follows its tip, then the reveal card pops up.
  function grow(p, answer, typed, tierKey, ft) {
    const t = tierKey ? TIERS[tierKey] : null
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.reveal.hidden = true
    el.reveal.className = 'reveal'
    tag.textContent = answer ? answer.name : (typed ? typed : 'no answer')
    // The ear starts as a Popcorn bud and evolves each time the stalk climbs into the next tier's
    // band, with a callout for each stage. A Cornion is different, like a legendary card: it glows
    // from the start, after a short build-up with light rays, then shoots up already gold.
    tip.className = `tip${t ? '' : ' seed'}`
    plant.className = 'plant'
    tip.querySelectorAll('.call, .rays').forEach(x => x.remove())
    const legend = tierKey === 'krillion'
    let stage = -1
    const evolve = (n, quiet) => {
      const z = ZONES[n].tier
      tip.dataset.stage = z
      tip.classList.toggle('gold', z === 'krillion')
      plant.classList.toggle('gold', z === 'krillion')
      stage = n
      if (quiet) return
      tip.classList.remove('evolve')
      void tip.offsetWidth   // restart the CSS animation
      tip.classList.add('evolve')
      callout(z)
      Sound.evolve(n)
      if (z === 'deep_cut') Sound.bell()
    }
    if (legend) evolve(ZONES.length - 1, true)
    else if (t) evolve(0, true)
    else delete tip.dataset.stage
    show(el.grow)
    setHeight(0)
    el.grow.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
    totalFt += ft
    totalPts += t ? t.pts : 0
    el.score.textContent = `${totalPts - (t ? t.pts : 0)} pts`
    el.height.textContent = '0 ft'
    const target = t ? s(ft) : 0
    const duration = !t || reduce ? 0 : GROW_MS * (0.45 + 0.55 * Math.min(1, target / TOP))
    const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
    // The legendary build-up before a Cornion grows.
    const wait = legend && !reduce ? LEGEND_MS : 0
    if (wait) {
      const rays = document.createElement('i')
      rays.className = 'rays'
      tip.appendChild(rays)
      setTimeout(() => rays.remove(), wait + 1400)
      tip.classList.add('legend')
      callout('krillion')
      Sound.legend()
    }
    // A Bell Tower answer that stops just under the Cornion line nearly evolves, then doesn't.
    const tease = tierKey === 'deep_cut' && ft >= TEASE_FT && !reduce
    setTimeout(() => {
      if (t) {
        Sound.plant()
        Sound.grow(duration, Array.from({ length: 48 }, (_, n) => ease(n / 47) * target / TOP))
      }
      tip.classList.remove('legend')
      const t0 = performance.now()
      const frame = now => {
        const k = duration ? Math.min(1, (now - t0) / duration) : 1
        const h = target * ease(k)
        setHeight(h)
        el.height.textContent = fmtFt(k === 1 ? ft : ftAt(h))
        if (t && !legend) {
          const n = k === 1 ? ZONES.findIndex(Z => Z.tier === tierKey) : ZONES.findIndex(Z => ftAt(h) < Z.to)
          // One stage per frame, so a slow frame never skips a stage; the last frame lands on the final one.
          if (n > stage) evolve(k === 1 ? n : stage + 1)
        }
        if (k < 1) return requestAnimationFrame(frame)
        let pause = t ? tierFx(tierKey) : 350
        if (tease) {
          tip.classList.add('tease')
          callout('tease')
          Sound.tease()
          setTimeout(() => tip.classList.remove('tease'), 900)
          pause = 1000
        }
        setTimeout(() => revealCard(p, answer, typed, tierKey, ft), pause)
      }
      requestAnimationFrame(frame)
    }, wait)
  }

  // A pixel tag that pops beside the ear when it evolves ("Sky-High!"), or "So close!" on a near miss.
  const LEGEND_MS = 900
  const TEASE_FT = 105   // Bell Tower answers land at 70-128 ft; the Cornion line is 140 ft
  function callout(kind) {
    tip.querySelectorAll('.call').forEach(x => x.remove())
    const c = document.createElement('b')
    c.className = 'call'
    c.dataset.tier = kind
    c.textContent = kind === 'tease' ? 'So close!' : kind === 'krillion' ? 'CORNION!' : `${TIERS[kind].label}!`
    tip.appendChild(c)
    setTimeout(() => c.remove(), kind === 'krillion' ? 1700 : 1100)
  }

  // The Cornion ends with a burst of kernels at the top of the stalk; the other tiers' effect is
  // the ear evolving on the way up. Returns how long to wait before the reveal card.
  function tierFx(tierKey) {
    if (tierKey !== 'krillion' || matchMedia('(prefers-reduced-motion: reduce)').matches) return 250
    const box = document.createElement('div')
    box.className = 'fx'
    const colors = ['#ff6728', '#ffd84d', '#fff3d6', '#f7c843']
    for (let n = 0; n < 22; n++) {
      const a = n / 22 * 2 * Math.PI + rand(-0.15, 0.15), r = rand(65, 125)
      const k = document.createElement('i')
      k.className = 'fx-spark'
      k.style.cssText = `--dx:${(Math.cos(a) * r).toFixed(1)}px;--dy:${(Math.sin(a) * r).toFixed(1)}px;--c:${colors[n % 4]};--s:9px;--d:${Math.round(rand(0, 120))}ms`
      box.appendChild(k)
    }
    tip.appendChild(box)
    setTimeout(() => box.remove(), 2000)
    return 760
  }

  function revealCard(p, answer, typed, tierKey, ft) {
    const t = tierKey ? TIERS[tierKey] : null
    Sound.reveal(tierKey)
    if (t && navigator.vibrate && (tierKey === 'krillion' || tierKey === 'deep_cut')) navigator.vibrate(tierKey === 'krillion' ? [40, 60, 40, 60, 120] : 40)
    el.score.textContent = `${totalPts} pts`
    el.rvTier.textContent = t ? t.label : (misses.some(m => m.round === i) ? 'Not on our list' : 'Time’s up')
    el.rvTier.dataset.tier = tierKey || 'none'
    el.rvAnswer.textContent = answer ? answer.name : 'Nothing sprouted this round.'
    el.rvPts.textContent = t ? `+${t.pts} pts · grew ${fmtFt(ft)}` : '+0 pts'
    const bits = []
    if (t && lastCrowd) {
      const pct = lastCrowd.share * 100
      bits.push(`${pct < 1 ? 'Under 1%' : `${Math.round(pct)}%`} of ${lastCrowd.n} players said this.`)
    } else if (t) bits.push(t.note)
    const closedNote = p.key in CLOSED_NOTE ? CLOSED_NOTE[p.key] : 'Closed now, but it counts.'
    if (answer && answer.status === 'closed' && closedNote) bits.push(closedNote)
    el.rvNote.textContent = bits.join(' ')
    fillReportRow(p, answer, typed)
    el.rvVote.querySelectorAll('button').forEach(x => x.classList.remove('picked'))
    el.next.textContent = i + 1 < rounds.length ? 'Next ▲' : 'See your cornfield ▲'
    el.reveal.hidden = false
    el.reveal.className = `reveal in${tierKey === 'krillion' ? ' gold' : ''}`
    // Lift the camera so the ear and its label stay visible above the card.
    const H = el.grow.clientHeight || 430
    const lift = Math.max(0, Math.min(H - 80, el.reveal.offsetHeight + 30) - H * 0.6)
    el.world.style.transition = 'transform .35s ease-out'
    el.world.style.transform = `translateY(${SOIL + (t ? s(ft) : 0) - H * 0.6 - lift}px)`
    setTimeout(() => { el.world.style.transition = '' }, 400)
    el.next.focus()
  }

  // ---------- reports ----------
  // A player can flag (a) something they typed that we didn't recognize, and
  // (b) a match that isn't what they meant. Both go to the team for review.
  function looseMatch(typed, answer) {
    const n = KrillionMatcher.normalize
    const want = n(typed)
    return [answer.name, ...(answer.aliases || [])].some(a => n(a) === want)
  }

  function fillReportRow(p, answer, typed) {
    el.rvReport.innerHTML = ''
    const add = (label, payload, onSent) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'link'
      b.textContent = label
      b.addEventListener('click', async () => {
        b.disabled = true
        const how = await sendFeedback(payload)
        b.textContent = how === 'sent' ? 'Reported. Thanks!' : 'Saved. Thanks!'
        if (onSent) onSent()
      })
      el.rvReport.appendChild(b)
    }
    if (answer && typed && !looseMatch(typed, answer)) {
      add(`I didn’t mean ${answer.name}`, { type: 'wrong_match', prompt_key: p.key, prompt: p.prompt, typed, matched: answer.name })
    }
  }

  function readQueue() {
    try { return JSON.parse(localStorage.getItem('feedback') || '[]') } catch (_) { return [] }
  }
  function saveQueue(q) {
    try { localStorage.setItem('feedback', JSON.stringify(q.slice(-300))) } catch (_) {}
  }

  // Sends to CFG.feedbackUrl (Apps Script web app). Without one, keeps it on this device.
  async function sendFeedback(payload) {
    const item = { ...payload, player: PLAYER, mode, day: TODAY, build: CFG.build || 'dev', at: new Date().toISOString() }
    for (const k of Object.keys(item)) if (typeof item[k] === 'string') item[k] = item[k].slice(0, 400)
    if (CFG.feedbackUrl) {
      try {
        // text/plain + no-cors: a "simple" request Apps Script accepts without a CORS preflight.
        await fetch(CFG.feedbackUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item) })
        return 'sent'
      } catch (_) { /* offline: fall through and keep it */ }
    }
    const q = readQueue(); q.push(item); saveQueue(q)
    return 'saved'
  }

  function updateReportAll() {
    const unreported = misses.filter(m => !m.reported).length
    const queued = CFG.feedbackUrl ? 0 : readQueue().length
    el.reportAll.disabled = false
    if (unreported) {
      el.reportAll.textContent = `Report ${unreported} unrecognized answer${unreported === 1 ? '' : 's'}`
      el.reportAll.dataset.mode = 'report'
    } else if (queued) {
      el.reportAll.textContent = `Copy ${queued} saved report${queued === 1 ? '' : 's'}`
      el.reportAll.dataset.mode = 'copy'
    }
    el.reportAll.hidden = !unreported && !queued
  }

  // ---------- results ----------
  function next() {
    i++
    if (i < rounds.length) startRound()
    else showSummary()
  }

  function showSummary() {
    ;[...el.steps.children].forEach(x => { x.className = 'done' })
    el.round.textContent = 'HARVEST'
    el.clock.lastChild.textContent = '—'
    el.clock.classList.remove('low')
    el.total.textContent = `${totalPts} pts`
    el.rating.textContent = RATINGS.find(([min]) => totalPts >= min)[1]
    el.dug.textContent = `Your cornfield grew ${fmtFt(totalFt)} in all.`
    // The cornfield: one stalk per round, same log scale as the game, shrunk to fit.
    el.field.innerHTML = ''
    results.forEach((r, k) => {
      const col = document.createElement('div')
      col.className = `stalk${r.tier ? '' : ' miss'}${r.tier === 'krillion' ? ' gold' : ''}`
      col.style.setProperty('--h', r.tier ? (14 + 86 * s(r.ft) / TOP).toFixed(1) : '0')
      col.style.setProperty('--d', `${k * 140}ms`)
      col.dataset.tier = r.tier || 'none'
      col.setAttribute('role', 'listitem')
      col.title = `${r.prompt}: ${r.answer ? r.answer.name : 'no answer'}`
      // Caption = what the player said; the prompt is in the tooltip and Round details.
      col.innerHTML = '<div class="cap"><b></b></div><div class="mini"><i></i><i></i><b></b></div><span></span>'
      col.querySelector('.cap b').textContent = r.answer ? r.answer.name : '—'
      col.lastChild.innerHTML = iconOf(r)
      el.field.appendChild(col)
    })
    el.log.innerHTML = ''
    for (const r of results) {
      const li = document.createElement('li')
      const t = r.tier ? TIERS[r.tier] : null
      li.innerHTML = '<span></span><b></b>'
      li.firstChild.innerHTML = iconOf(r) + ' '
      li.firstChild.append(`${r.prompt.replace(/^Name (a|an) /i, '')}: ${r.answer ? r.answer.name : '—'}`)
      li.lastChild.textContent = t ? `${t.label} · ${t.pts}` : '0'
      li.dataset.tier = r.tier || 'none'
      el.log.appendChild(li)
    }
    updateReportAll()
    const grid = results.map(r => (r.tier ? TIERS[r.tier].emoji : MISS_EMOJI)).join('')
    if (mode === 'daily' || mode === 'archive') savePlayed(playDay, totalPts, grid)
    track('game', { pts: totalPts, note: grid, name: store.get('name') || '' })
    el.rankBox.hidden = mode === 'single'
    if (mode !== 'single') {
      const before = myRank()
      const list = myScores()
      list.push(totalPts)
      store.set('scores', JSON.stringify(list.slice(-100)))
      paintRank(el.rankBox, myRank(), before)
    }
    // The preview draws the pixel icons; the text that is shared or copied keeps real emoji (shareText).
    const [title, pts] = shareText().split('\n')
    el.sharePreview.textContent = title.replace(/\s*🌽(🎄)?$/u, '') + ' '
    el.sharePreview.insertAdjacentHTML('beforeend', PixelIcons.svg('corn') + '\n' + pts + '\n\n' + results.map(iconOf).join(''))
    el.again.textContent = mode === 'single' || !DAILY ? 'Play again' : mode === 'practice' ? 'Another practice round' : 'Practice with random prompts'
    vote = ''
    el.rate.hidden = false
    el.rate.querySelectorAll('button').forEach(b => b.classList.remove('picked'))
    el.rateMore.hidden = true
    el.rateMore.reset()
    show(el.summary)
    requestAnimationFrame(fitCaptions)
    Sound.done()
    el.share.focus()
  }

  async function copy(text, button) {
    try { await navigator.clipboard.writeText(text) } catch (_) { return false }
    const old = button.textContent
    button.textContent = 'Copied!'
    setTimeout(() => { button.textContent = old }, 1500)
    return true
  }

  async function reportAll() {
    if (el.reportAll.dataset.mode === 'copy') {
      return copy(readQueue().map(x => JSON.stringify(x)).join('\n'), el.reportAll)
    }
    el.reportAll.disabled = true
    for (const m of misses.filter(m => !m.reported)) {
      m.reported = true
      await sendFeedback(missPayload(m))
    }
    updateReportAll()
    if (el.reportAll.hidden) {
      el.reportAll.hidden = false
      el.reportAll.disabled = true
      el.reportAll.textContent = 'Reported. Thanks!'
    }
  }

  // ---------- suggest a prompt ----------
  function openSuggest() {
    el.suggestForm.reset()
    el.suggestMsg.textContent = ''
    el.suggest.showModal()
  }

  async function sendSuggestion(e) {
    e.preventDefault()
    const f = new FormData(el.suggestForm)
    const prompt = String(f.get('prompt') || '').trim()
    if (prompt.length < 6) { el.suggestMsg.textContent = 'Write the question first.'; return }
    const examples = ['ex1', 'ex2', 'ex3'].map(k => String(f.get(k) || '').trim()).filter(Boolean)
    const how = await sendFeedback({ type: 'prompt_idea', prompt, typed: examples.join(' | '), note: String(f.get('note') || '').trim() })
    el.suggestMsg.textContent = how === 'sent' ? 'Sent! Thanks for the idea.' : 'Saved on this device. Thanks!'
    if (!el.summary.hidden) updateReportAll()
    setTimeout(() => el.suggest.close(), 1100)
  }

  // ---------- sound toggle ----------
  function paintSound() {
    const on = Sound.isOn()
    el.sound.setAttribute('aria-pressed', String(on))
    el.sound.setAttribute('aria-label', 'Sound')
    el.sound.title = on ? 'Sound on: click to mute' : 'Sound off: click to unmute'
    el.sound.classList.toggle('off', !on)
  }

  el.begin.addEventListener('click', begin)
  el.entry.addEventListener('submit', submit)
  el.next.addEventListener('click', next)
  // Shrink each stalk caption until its longest word fits the column; only break words as a last resort.
  function fitCaptions() {
    el.field.querySelectorAll('.cap b').forEach(b => {
      b.style.fontSize = ''
      b.style.overflowWrap = 'normal'
      let size = parseFloat(getComputedStyle(b).fontSize)
      while (b.scrollWidth > b.clientWidth + 1 && size > 7) { size -= 0.5; b.style.fontSize = `${size}px` }
      if (b.scrollWidth > b.clientWidth + 1) b.style.overflowWrap = 'anywhere'
    })
  }
  addEventListener('resize', () => { if (!el.summary.hidden) fitCaptions() })
  // "Fun prompt?" thumbs on every round's reveal card: which prompts are fun, which are boring. Sent to the ratings tab.
  el.rvVote.addEventListener('click', e => {
    const b = e.target.closest('button[data-pv]')
    const r = results[results.length - 1]
    if (!b || !r || b.classList.contains('picked')) return
    el.rvVote.querySelectorAll('button').forEach(x => x.classList.toggle('picked', x === b))
    track('rating', {   // a rating row with prompt_key = a vote on that prompt; without = the whole game
      prompt_key: r.key, prompt: r.prompt, vote: b.dataset.pv, final_answer: r.answer ? r.answer.name : '', tier: r.tier || '' })
  })
  el.again.addEventListener('click', () => { if (mode !== 'single') mode = 'practice'; begin() })

  // ---------- share ----------
  // Same shape as other daily games:  "UIUC Cornion #3 🌽 / 385 / emoji grid"
  function shareText() {
    const grid = results.map(r => (r.tier ? TIERS[r.tier].emoji : MISS_EMOJI)).join('')
    const icon = XMAS ? '🌽🎄' : '🌽'
    const title = mode === 'daily' || mode === 'archive' ? `UIUC Cornion #${gameNo(playDay)} ${icon}` : DAILY ? `UIUC Cornion practice ${icon}` : `UIUC Cornion (beta) ${icon}`
    return `${title}\n${totalPts}\n\n${grid}`
  }
  el.share.addEventListener('click', async () => {
    const text = shareText()
    // Phones get the system share sheet (Messages, Instagram, GroupMe…); computers copy to the clipboard.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ text }); return } catch (e) { if (e && e.name === 'AbortError') return }
    }
    copy(text, el.share)
  })

  // ---------- calendar: past fields ----------
  const cal = { dialog: $('calendar'), grid: $('cal-grid'), title: $('cal-title'), prev: $('cal-prev'), next: $('cal-next') }
  let calMonth = 0   // months since year 0, for paging
  const monthIdx = iso => +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1)
  function openCalendar() {
    calMonth = monthIdx(TODAY)
    paintCalendar()
    cal.dialog.showModal()
  }
  function paintCalendar() {
    const y = Math.floor(calMonth / 12), m = calMonth % 12
    cal.title.textContent = new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    cal.prev.disabled = calMonth <= monthIdx(isoOf(LAUNCH_DAY))
    cal.next.disabled = calMonth >= monthIdx(TODAY)
    const first = Math.round(Date.UTC(y, m, 1) / 864e5)
    const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
    const lead = new Date(Date.UTC(y, m, 1)).getUTCDay()
    const h = history()
    const cells = []
    for (let k = 0; k < lead; k++) cells.push('<span></span>')
    for (let d = 1; d <= days; d++) {
      const day = first + d - 1, iso = isoOf(day), played = h[iso]
      const open = day >= LAUNCH_DAY && day <= DAY
      const cls = ['day', played ? 'played' : '', day === DAY ? 'today' : '', open ? '' : 'locked'].join(' ').trim()
      const label = open ? `#${gameNo(day)}, ${iso}${played ? `, played: ${played.pts} points` : ', not played yet'}` : `${iso}, not available`
      cells.push(`<button type="button" class="${cls}" data-day="${day}" ${open ? '' : 'disabled'} aria-label="${label}">` +
        `<b>${d}</b>${played ? `<small>${played.pts}</small>` : open ? `<small>#${gameNo(day)}</small>` : ''}</button>`)
    }
    cal.grid.innerHTML = cells.join('')
  }
  function playArchive(day) {
    cal.dialog.close()
    clearInterval(timer); clearTimeout(readyTimer); live = false
    mode = day === DAY && !dailyDone() ? 'daily' : 'archive'
    playDay = day
    begin()
  }
  cal.grid.addEventListener('click', e => {
    const b = e.target.closest('button[data-day]')
    if (b && !b.disabled) playArchive(+b.dataset.day)
  })
  cal.prev.addEventListener('click', () => { calMonth--; paintCalendar() })
  cal.next.addEventListener('click', () => { calMonth++; paintCalendar() })
  document.querySelectorAll('[data-calendar]').forEach(b => b.addEventListener('click', openCalendar))
  // One-tap "was this fun?" with an optional comment.
  el.rate.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    vote = b.dataset.vote
    el.rate.querySelectorAll('button').forEach(x => x.classList.toggle('picked', x === b))
    track('rating', { vote, pts: totalPts })
    el.rateMore.hidden = false
    el.rateNote.focus()
  }))
  el.rateMore.addEventListener('submit', e => {
    e.preventDefault()
    const note = el.rateNote.value.trim()
    if (note) track('rating', { vote, pts: totalPts, note })
    el.rateMore.hidden = true
    el.rate.hidden = true
    el.dug.textContent += ' Thanks for the feedback!'
  })
  el.reportAll.addEventListener('click', reportAll)
  el.answer.addEventListener('input', () => {
    if (!pending) return
    pending.entry.outcome = 'edited'
    clearPending()
    el.hint.textContent = ''
  })
  el.suggestForm.addEventListener('submit', sendSuggestion)
  document.querySelectorAll('[data-suggest]').forEach(b => b.addEventListener('click', openSuggest))
  el.sound.addEventListener('click', () => { Sound.toggle(); paintSound(); if (Sound.isOn()) Sound.go() })
  paintSound()

  // ---------- light / dark ----------
  // Light by default. The inline script in index.html applies a saved choice before paint;
  // this keeps the button in sync and saves the player's choice.
  const themeBtn = $('theme')
  function setTheme(dark) {
    document.documentElement.classList.toggle('dark', dark)
    themeBtn.setAttribute('aria-pressed', String(dark))
    themeBtn.title = dark ? 'Switch to light mode' : 'Switch to dark mode'
  }
  setTheme(document.documentElement.classList.contains('dark'))

  // ---------- Christmas edition ----------
  const XMAS = document.documentElement.classList.contains('xmas')
  function stringLights() {
    const box = document.querySelector('main section')
    const n = 13, colors = ['#ff4b3e', '#ffd34d', '#3ecf6a', '#5ab4ff', '#ff8a2a']
    const wrap = document.createElement('div')
    wrap.className = 'lights'
    wrap.setAttribute('aria-hidden', 'true')
    // The wire droops between bulbs; bulbs hang at alternating heights.
    let d = 'M0 4'
    for (let k = 0; k < n - 1; k++) {
      const x0 = (k / (n - 1)) * 100, x1 = ((k + 1) / (n - 1)) * 100
      d += ` Q${(x0 + x1) / 2} 14 ${x1} 4`
    }
    wrap.innerHTML = `<svg viewBox="0 0 100 26" preserveAspectRatio="none"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>` +
      Array.from({ length: n }, (_, k) => `<i style="--c:${colors[k % colors.length]};--y:${k % 2 ? 7 : 2}px;--d:${(k % 4) * 0.35}s"></i>`).join('')
    box.prepend(wrap)
  }
  function snowfall() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const c = document.createElement('canvas')
    c.className = 'snowfall'
    c.setAttribute('aria-hidden', 'true')
    document.body.prepend(c)
    const g = c.getContext('2d')
    let w = 0, h = 0
    const size = () => { w = c.width = innerWidth; h = c.height = innerHeight }
    size()
    addEventListener('resize', size)
    const flakes = Array.from({ length: Math.round(Math.min(110, innerWidth / 12)) }, () => ({
      x: Math.random() * w, y: Math.random() * h, s: 2 + Math.floor(Math.random() * 3), v: 0.35 + Math.random() * 0.75, p: Math.random() * 6,
    }))
    let last = performance.now()
    const step = now => {
      const dt = Math.min(50, now - last) / 16
      last = now
      g.clearRect(0, 0, w, h)
      g.fillStyle = 'rgba(255,255,255,.85)'
      for (const f of flakes) {
        f.y += f.v * dt
        f.p += 0.02 * dt
        f.x += Math.sin(f.p) * 0.35 * dt
        if (f.y > h) { f.y = -4; f.x = Math.random() * w }
        if (f.x > w) f.x = 0
        if (f.x < 0) f.x = w
        g.fillRect(Math.round(f.x), Math.round(f.y), f.s, f.s)
      }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  if (XMAS) {
    document.querySelector('.tagline').textContent = 'Happy holidays, Illini! Pick what others miss.'
    const sq = document.querySelector('main > img')
    sq.src = 'assets/squirrel-xmas.png'
    sq.alt = 'Pixel squirrel in a Santa hat and an Illini scarf'
    stringLights()
    snowfall()
  }
  themeBtn.addEventListener('click', () => {
    const dark = !document.documentElement.classList.contains('dark')
    store.set('theme', dark ? 'dark' : 'light')
    setTheme(dark)
  })
  // ---------- beta leaderboard (from the sheet's web app) ----------
  const lb = { list: $('lb-list'), me: $('lb-me'), form: $('lb-name-form'), name: $('lb-name') }
  async function openLeaders() {
    lb.name.value = store.get('name') || ''
    paintRank(lb.me, myRank())
    lb.list.innerHTML = '<li>Loading…</li>'
    const d = await fetchJSON('leaders')
    lb.list.innerHTML = ''
    const rows = d && d.top ? d.top : []
    if (!rows.length) {
      const li = document.createElement('li')
      li.textContent = d ? `No one has placed yet. Play ${PLACEMENT} games to be first!` : 'Couldn’t load the leaderboard right now.'
      lb.list.append(li)
      return
    }
    const me = PLAYER.slice(0, 8)
    rows.slice(0, 25).forEach(p => {
      const li = document.createElement('li')
      const who = document.createElement('span')
      who.textContent = p.name || `Squirrel ${p.id.slice(0, 4)}`
      const b = document.createElement('b')
      b.textContent = `${rankOf(p.avg).label} · ${p.avg}`
      li.append(who, b)
      if (p.id === me) { li.classList.add('me'); who.textContent += ' (you)' }
      lb.list.append(li)
    })
  }
  document.querySelectorAll('[data-dialog="leaders"]').forEach(b => b.addEventListener('click', openLeaders))
  lb.form.addEventListener('submit', e => {
    e.preventDefault()
    let name = lb.name.value.replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 20)
    if (/fuck|shit|bitch|cunt|nigg|fag|retard|whore|slut|dick|cock|pussy|porn|nazi|hitler|rape|penis|vagina|cum|sex|kkk/i.test(name.replace(/[^a-z]/gi, ''))) {
      lb.form.querySelector('button').textContent = 'Pick a different name'
      setTimeout(() => { lb.form.querySelector('button').textContent = 'Save' }, 2500)
      return
    }
    lb.name.value = name
    store.set('name', name)
    lb.form.querySelector('button').textContent = name ? 'Saved! Shows after your next game' : 'Saved'
    setTimeout(() => { lb.form.querySelector('button').textContent = 'Save' }, 2500)
  })
  document.querySelectorAll('[data-dialog]').forEach(b =>
    b.addEventListener('click', () => document.getElementById(b.dataset.dialog).showModal()))

  load().catch(err => {
    el.count.textContent = 'Couldn’t load prompts. Run a local server (see README).'
    el.begin.disabled = true
    console.error(err)
  })
})()
