// Playtest game loop: loads prompts/manifest.json, plays up to 5 prompts, scores by tier.
// After each answer a cornstalk grows: rarer answers grow taller, past real campus landmarks.
// Uses KrillionMatcher (matcher.js), NameFilter (names.js), GameSound (sound.js) and GAME_CONFIG (config.js).
(function () {
  'use strict'

  const CFG = window.GAME_CONFIG || {}
  // Post plays and reports to the sheet? config.js turns this off on localhost; reads (stats, leaderboard) still work.
  const SEND = !!CFG.feedbackUrl && CFG.send !== false
  // The game's own API (Cloudflare Pages Functions). config.js decides when to use it (off on plain local dev).
  const SEND_API = !!CFG.apiUrl && CFG.sendApi === true
  const READ_API = !!CFG.apiUrl && CFG.readApi === true
  const Sound = window.GameSound || { isOn: () => false, toggle() {}, unlock() {}, go() {}, tick() {}, nope() {}, maybe() {}, plant() {}, grow() {}, reveal() {}, done() {} }

  const SECONDS = 25
  const READY_MS = 1800
  const GROW_MS = 2600
  const ROUNDS = 5

  // Tier keys stay the same as the data files; names and heights are ours.
  // `ft` is how tall a stalk of that tier grows: one height per tier, so every answer in a tier looks and
  // scores the same. Heights only place the stalk among the sky bands and landmarks; they are never shown.
  const TIERS = {
    plankton: { label: 'Popcorn', pts: 10, emoji: '🍿', icon: 'popcorn', ft: 1.4, note: 'Popular pick. Half of campus said this.' },
    schooler: { label: 'Knee High', pts: 30, emoji: '🌿', icon: 'knee', ft: 3.5, note: 'Solid. Plenty of people got here.' },
    rare: { label: 'Sky High', pts: 60, emoji: '🌾', icon: 'stalk', ft: 22, note: 'Taller than the Alma. Not many people think of this one.' },
    deep_cut: { label: 'Bell Tower', pts: 85, emoji: '🔔', icon: 'bell', ft: 100, note: 'Real insider knowledge.' },
    krillion: { label: 'Cornillion', pts: 100, emoji: '🌽', icon: 'corn', ft: 300, note: 'The best answer on the board.' },
  }
  const MISS_EMOJI = '🟫'   // emoji stay in the share text; the page draws pixel icons (icons.js)
  const iconOf = r => PixelIcons.svg(r.tier ? TIERS[r.tier].icon : 'miss')

  // Sky bands (feet). Each band contains its tier's `ft`.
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
    [9, 'a full-grown Illinois cornfield'],
    [13, 'the Alma Mater'],
    [45, 'tallest corn plant on record (2017)'],
    [132, 'Altgeld bell tower'],
  ]

  // Feet → pixels above the ground. Log scale so 1 ft and 300 ft both fit.
  const SCALE = 140, K = 1.5
  const s = ft => SCALE * Math.log2(1 + ft / K)
  const ftAt = h => K * (Math.pow(2, h / SCALE) - 1)
  const SOIL = 300 // px of soil under the ground line, so the ground sits mid-view
  const TOP = s(ZONES[ZONES.length - 1].to)

  const GEM_ONLY_KRILLION = true // only the prompt's gem scores Cornillion
  // The tier an answer scores. Tiers are fixed: they come only from the reviewed prompt file, never from
  // what players type, so an answer is worth the same to everyone on every day (like Krillion's set bank).
  // The results' answer lists use this too, so they always match what was scored.
  function tierOf(p, answer) {
    if (GEM_ONLY_KRILLION && p.gem && p.gem.name === answer.name) return 'krillion'
    const t = answer.tier || 'rare'
    return GEM_ONLY_KRILLION && t === 'krillion' ? 'deep_cut' : t
  }

  const $ = id => document.getElementById(id)
  const el = {
    round: $('round'), steps: $('steps'), clock: $('clock'), sound: $('sound'),
    start: $('start'), count: $('count'), begin: $('begin'),
    entry: $('entry'), q: $('q'), answer: $('answer'), hint: $('hint'), choices: $('choices'),
    submit: $('submit'), bar: $('timebar'), ready: $('ready'),
    grow: $('grow'), world: $('world'), score: $('score'),
    reveal: $('reveal'), rvTier: $('rv-tier'), rvAnswer: $('rv-answer'), rvPts: $('rv-pts'), rvNote: $('rv-note'),
    rvReport: $('rv-report'), next: $('next'),
    summary: $('summary'), total: $('total'), streak: $('streak'), field: $('field'), log: $('log'), curve: $('curve'), nextField: $('next-field'),
    share: $('share'), again: $('again'),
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
  let schedule = null   // { 'YYYY-MM-DD': [prompt keys] } from prompts/schedule.json
  let i = 0, deadline = 0, timer = null, barFrame = 0, readyTimer = null, totalPts = 0, live = false, lastLeft = 0

  const show = (...shown) => {
    for (const x of [el.start, el.entry, el.grow, el.summary]) x.hidden = !shown.includes(x)
    document.body.dataset.panel = shown.map(x => x.id).join(' ')   // lets the CSS lay out each screen
  }
  const rand = (a, b) => a + Math.random() * (b - a)
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  // ---------- anonymous player id, daily set, answer logging ----------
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
  function fetchJSON(view, params = '', ms = 6000) {
    if (MOCK && view === 'leaders') return Promise.resolve(Results.mockLeaders((params.match(/day=([\d-]+)/) || [])[1] || ''))
    const get = url => {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), ms)
      return fetch(url, { signal: ctl.signal })
        .then(r => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(t))
    }
    // A finished day's answer counts (functions/api/answers.js): the database only; the sheet has no such view.
    if (view === 'answers') return CFG.apiUrl && READ_API ? get(`${CFG.apiUrl}/answers?${params.replace(/^&/, '')}`) : Promise.resolve(null)
    const sheet = () => (CFG.feedbackUrl ? get(`${CFG.feedbackUrl}?view=${view}${params}`) : null)
    // The leaderboard comes from the game's database (functions/api/leaders.js); the sheet is the fallback.
    // A board without the day's scores is no board: the deployed Apps Script still answers with the old beta
    // ranking (avg/best per player, no pts, no scores), which drew 7 "#1 ... undefined pts" rows. Treat it as
    // "couldn't load" instead.
    const board = d => (d && Array.isArray(d.scores) ? d : null)
    if (view === 'leaders' && CFG.apiUrl && READ_API) {
      return get(`${CFG.apiUrl}/leaders?${params.replace(/^&/, '')}`).then(d => board(d) || Promise.resolve(sheet()).then(board))
    }
    if (view === 'leaders') return Promise.resolve(sheet()).then(board)
    return Promise.resolve(sheet())
  }
  // Localhost only: ?mock=1 makes the daily leaderboard and score curve use made-up players instead of the sheet,
  // to see what they look like with a crowd (e.g. ?day=2026-12-25&mock=1). The same day always gets the same crowd.
  const MOCK = CFG.local && new URLSearchParams(location.search).get('mock') === '1'
  const Results = window.KrillionResults   // results.js: curve, Better than X%, answer lists, mock crowd
  // Day numbers are days since 1970 (UTC dates). Game #1 is launch day; archive games replay a past day.
  const dayOf = iso => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5)
  const isoOf = day => new Date(day * 864e5).toISOString().slice(0, 10)
  // The game day turns over at 9 am Central time (results.js); on launch day Field #1 is open from midnight.
  // On localhost, ?day=YYYY-MM-DD pretends it is that day.
  const LAUNCH_ISO = CFG.daily === true ? CFG.launch || '' : ''
  const centralDay = () => Results.centralDay(new Date(), LAUNCH_ISO)
  const msToMidnight = () => Results.msToMidnight(new Date(), LAUNCH_ISO)   // to the next turnover, 9 am Central
  const fakeDay = CFG.local && new URLSearchParams(location.search).get('day')
  const TODAY = fakeDay && /^\d{4}-\d{2}-\d{2}$/.test(fakeDay) ? fakeDay : centralDay()
  const DAY = dayOf(TODAY)
  // Daily mode starts on launch day; earlier visits preview the opening field without using a ranked attempt.
  const LAUNCH = dayOf(CFG.launch || TODAY)
  const PREVIEW = CFG.daily === true && DAY < LAUNCH
  const DAILY = CFG.daily === true && DAY >= LAUNCH
  if (!DAILY) document.documentElement.classList.add('no-daily')
  let mode = DAILY ? 'daily' : 'practice', roundStart = 0, attempts = [], guessLog = [], pending = null
  const LAUNCH_DAY = Math.min(LAUNCH, DAY)
  const gameNo = day => day - LAUNCH_DAY + 1
  let playDay = DAY
  function history() {
    let h = {}
    try { h = JSON.parse(store.get('history') || '{}') || {} } catch (_) {}
    try { const old = JSON.parse(store.get('daily') || 'null'); if (old && old.day && !h[old.day]) h[old.day] = old } catch (_) {}
    return h
  }
  // The first play of a day is kept whole (every round), so coming back shows the same results screen.
  // Only that play counts; the day can't be played again.
  function savePlayed(day, rec) {
    const h = history()
    if (!h[isoOf(day)]) h[isoOf(day)] = { day: isoOf(day), ...rec }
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
  // Random draw (before launch): tilted away from prompts this player saw recently, so games don't repeat.
  function mySeen() { try { return JSON.parse(store.get('seen') || '{}') } catch (_) { return {} } }
  function drawPrompts(list, count) {
    const seen = mySeen()
    const weight = q => 1 / (1 + 2 * (seen[q.key] || 0))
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
  // Everyone gets the same prompts each day: the day's entry in prompts/schedule.json (scripts/schedule.js),
  // so adding or removing prompts never changes a day players have already seen.
  function dailySet(list, day = DAY) {
    const planned = ((schedule && schedule[isoOf(day)]) || []).map(k => list.find(p => p.key === k)).filter(Boolean)
    if (planned.length >= Math.min(ROUNDS, list.length)) return planned.slice(0, ROUNDS)
    // Past the end of the schedule, or a scheduled prompt was removed: fill from the computed deck.
    return planned.concat(computedSet(list, day).filter(p => !planned.includes(p))).slice(0, ROUNDS)
  }
  // Fallback: a shuffled deck, so no prompt repeats until the deck runs out. It depends on the whole
  // prompt list, so adding a prompt reshuffles every day it covers; keep the schedule ahead of today.
  function computedSet(list, day) {
    const sorted = list.slice().sort((a, b) => (a.key < b.key ? -1 : 1))
    const days = Math.max(1, Math.floor(sorted.length / ROUNDS))
    const deck = shuffle(sorted, seeded(Math.floor(day / days) * 7919 + 13))
    const start = (day % days) * ROUNDS
    return deck.slice(start, start + ROUNDS)
  }
  function dailyDone() { return history()[TODAY] || null }

  // Anonymous play log: every round's guesses and final answer, so tiers can come from real answers.
  function track(type, data) {
    if (!SEND && !SEND_API) return
    const item = { type, player: PLAYER, mode, day: mode === 'archive' ? isoOf(playDay) : TODAY, build: CFG.build || 'dev', at: new Date().toISOString(), ...data }
    for (const k of Object.keys(item)) if (typeof item[k] === 'string') item[k] = item[k].slice(0, 400)
    // The API passes it on to the sheet itself; the game posts to the sheet only when the API can't be reached.
    postApi(item).then(ok => { if (!ok) postSheet(item, true).catch(() => {}) })
  }
  // The game's own database (functions/api/log.js on Cloudflare): scores, names, rounds. It forwards a copy to the sheet.
  function postApi(item) {
    if (!SEND_API) return Promise.resolve(false)
    return fetch(`${CFG.apiUrl}/log`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) })
      .then(r => r.ok).catch(() => false)
  }
  // Straight to the Apps Script sheet. text/plain + no-cors: a "simple" request Apps Script accepts without a CORS preflight.
  function postSheet(item, keepalive) {
    if (!SEND) return Promise.reject(new Error('sheet off'))
    return fetch(CFG.feedbackUrl, { method: 'POST', mode: 'no-cors', keepalive, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(item) })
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

  // Once the camera stops, a landmark caption or tier label left half out of the top of the window looks cut
  // off (a Sky High stalk stops with "tallest corn plant on record" on the edge), so those fade out. T is the
  // world's translateY; an element at bottom:B sits B - T px above the window's bottom edge.
  function fitLabels(T) {
    const H = el.grow.clientHeight || 430
    const cut = (lo, hi) => hi > H - 2 && lo < H
    for (const m of el.world.querySelectorAll('.marker')) {
      const mid = parseFloat(m.style.bottom) - T, half = m.offsetHeight / 2
      m.classList.toggle('off', cut(mid - half, mid + half))
    }
    for (const l of el.world.querySelectorAll('.line span')) {
      const lo = parseFloat(l.parentNode.style.bottom) - T + 3
      l.classList.toggle('off', cut(lo, lo + l.offsetHeight))
    }
  }

  // Put the stalk at height h (px) and move the camera to keep its tip in view.
  function setHeight(h) {
    const H = el.grow.clientHeight || 430
    plant.style.height = `${h}px`
    tip.style.bottom = `${SOIL + h}px`
    el.world.style.transform = `translateY(${SOIL + h - H * 0.6}px)`
    if (!h) fitLabels(SOIL - H * 0.6)   // a new round: show every label again
  }

  async function load() {
    // no-cache: answer lists change often, so always check for a newer copy (cheap 304 if unchanged).
    const planned = fetch('prompts/schedule.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    // One file with every prompt (scripts/bundle.js, built on each deploy); without it, one file per prompt.
    const bundle = await fetch('prompts/bundle.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
    let files = bundle && Array.isArray(bundle.prompts) ? bundle.prompts : null
    if (!files) {
      const manifest = await (await fetch('prompts/manifest.json', { cache: 'no-cache' })).json()
      files = await Promise.all(manifest.prompts.map(k =>
        fetch(`prompts/${k}.json`, { cache: 'no-cache' }).then(r => r.json()).then(d => ({ key: k, ...d })).catch(() => null)))
    }
    all = bank = files.filter(d => d && d.answers && d.answers.length)
    schedule = ((await planned) || {}).days || null
    KrillionMatcher.shareAliases(all)
    KrillionMatcher.borrowAnswers(all)
    const only = new URLSearchParams(location.search).get('prompt')
    if (only) { bank = all.filter(d => d.key === only); mode = 'single' }
    if (mode !== 'single') {
      if (bank.length < ROUNDS) throw new Error('Too few prompts')
      if (CFG.daily) {
        const keys = schedule && schedule[PREVIEW ? CFG.launch : TODAY]
        if (!schedule || (keys && (keys.length !== ROUNDS || keys.some(key => !all.some(p => p.key === key))))) {
          throw new Error('Incomplete daily field')
        }
      }
    }
    paintStart()
    buildWorld()
    // Already played today's field: show its results, every time the site is opened that day.
    if (DAILY && mode === 'daily' && savedDay(DAY)) showSaved(DAY)
    paintTop()
  }

  function paintStart() {
    // Only for a day saved before results were kept whole; a full save opens the results screen instead.
    const done = DAILY && mode === 'daily' && dailyDone()
    const n = Math.min(ROUNDS, bank.length)
    $('rule-count').textContent = n + (n === 1 ? ' question' : ' questions') + ', 25 seconds each.'
    // Headline plus a smaller line under it, so the big pixel text stays on one line.
    const [head, subText] = done ? [`You played #${gameNo(DAY)}: ${done.pts} pts`, 'New Field at 9 am Central!']
      : mode === 'single' ? [`1 prompt · ${SECONDS} seconds`, '']
      : mode === 'archive' ? [`Field #${gameNo(playDay)}`, `${fmtDay(playDay)} · ${n} prompts · ${SECONDS}s each`]
      : DAILY ? [`Field #${gameNo(DAY)}`, `${n} prompts · ${SECONDS} seconds each`]
      : [`${n} questions · ${SECONDS}s each`, PREVIEW ? 'Field #1 preview' : 'New mix every game']
    el.count.textContent = head
    el.count.classList.toggle('long', head.length > 12)   // only short titles ("Field #12") get the big size
    if (subText) {
      const sub = document.createElement('small')
      sub.className = 'count-sub'
      sub.textContent = subText
      el.count.append(sub)
    }
    // A streak to keep: shown before today's Field is played (the start card is the reminder to come back).
    const streak = DAILY && mode === 'daily' && !done ? Results.streakOf(history(), DAY) : null
    if (streak && streak.current && !streak.playedToday) {
      const line = document.createElement('small')
      line.className = 'count-streak'
      line.innerHTML = `${PixelIcons.svg('fire')} ${streak.current}-day streak: keep it going`   // numbers only, safe as HTML
      el.count.append(line)
    }
    el.begin.firstChild.textContent = done ? 'See you tomorrow ' : 'Begin '
    paintSaidButtons()
    el.begin.disabled = !bank.length || !!done
    el.round.textContent = mode === 'single' ? 'ONE PROMPT' : mode === 'archive' ? 'PAST FIELD' : DAILY ? 'TODAY’S FIELD' : 'NEW FIELD'
  }

  function begin() {
    // A first-time player is asked for a leaderboard name once (they can skip); then the game starts.
    if (!store.get('name') && !store.get('nameAsked')) return askName(begin)
    Sound.unlock()
    if (mode === 'daily') playDay = DAY
    if (!fakeDay && CFG.daily && centralDay() !== TODAY) return location.reload()
    rounds = PREVIEW && mode !== 'single' ? dailySet(bank, LAUNCH)
      : mode === 'daily' || mode === 'archive' ? dailySet(bank, playDay) : drawPrompts(bank, ROUNDS)
    results = []; misses = []; i = 0; totalPts = 0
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
    el.choices.innerHTML = ''
    // A wrong guess shakes the answer area; never carry that into the next question (a hidden element's
    // animation replays when it is shown again, so a leftover class would shake every new question).
    el.entry.classList.remove('shake')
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
      // Held names can carry a reviewer's note in brackets ("Taft Drive (alias on Lorado Taft Drive)"): players see the name only.
      if (sure(r)) return { text: `We’ve looked at ${r.answer.name.replace(/\s*\([^)]*\)\s*$/, '')} for this one and left it off for now.`, where: 'held' }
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
      miss = { round: i, key: rounds[i].key, prompt: rounds[i].prompt, text: typed, known_in: elsewhere ? elsewhere.where : '' }
      misses.push(miss)
    }
    el.choices.innerHTML = ''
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
      el.entry.classList.remove('shake'); void el.entry.offsetWidth; el.entry.classList.add('shake')
      el.entry.addEventListener('animationend', () => el.entry.classList.remove('shake'), { once: true })
    }
    el.answer.select()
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
    const tierKey = answer ? tierOf(p, answer) : null
    const t = tierKey ? TIERS[tierKey] : null
    const ft = t ? t.ft : 0
    results.push({ key: p.key, prompt: p.prompt, label: p.label || p.prompt.replace(/^Name (a|an) /i, ''), answer, typed, tier: tierKey, pts: t ? t.pts : 0, ft })
    track('round', {
      prompt_key: p.key, prompt: p.prompt, round: i + 1, typed: typed || '', final_answer: answer ? answer.name : '',
      tier: tierKey || 'miss', pts: t ? t.pts : 0, guesses: attempts.join(' | '), ms: Math.round(performance.now() - roundStart),
      guess_list: guessLog.slice(0, 30),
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
    // band, with a callout for each stage. A Cornillion is different, like a legendary card: it glows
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
    totalPts += t ? t.pts : 0
    el.score.textContent = `${totalPts - (t ? t.pts : 0)} pts`
    const target = t ? s(ft) : 0
    const duration = !t || reduce ? 0 : GROW_MS * (0.45 + 0.55 * Math.min(1, target / TOP))
    const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
    // The legendary build-up before a Cornillion grows.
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
        if (t && !legend) {
          const n = k === 1 ? ZONES.findIndex(Z => Z.tier === tierKey) : ZONES.findIndex(Z => ftAt(h) < Z.to)
          // One stage per frame, so a slow frame never skips a stage; the last frame lands on the final one.
          if (n > stage) evolve(k === 1 ? n : stage + 1)
        }
        if (k < 1) return requestAnimationFrame(frame)
        const pause = t ? tierFx(tierKey) : 350
        setTimeout(() => revealCard(p, answer, typed, tierKey, ft), pause)
      }
      requestAnimationFrame(frame)
    }, wait)
  }

  // A pixel tag that pops beside the ear when it evolves ("Sky High!"), or "So close!" on a near miss.
  const LEGEND_MS = 900
  function callout(kind) {
    tip.querySelectorAll('.call').forEach(x => x.remove())
    const c = document.createElement('b')
    c.className = 'call'
    c.dataset.tier = kind
    c.textContent = kind === 'tease' ? 'So close!' : kind === 'krillion' ? 'CORNILLION!' : `${TIERS[kind].label}!`
    tip.appendChild(c)
    setTimeout(() => c.remove(), kind === 'krillion' ? 1700 : 1100)
  }

  // The Cornillion ends with a burst of kernels at the top of the stalk; the other tiers' effect is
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
    el.rvPts.textContent = t ? `+${t.pts} pts` : '+0 pts'
    const bits = []
    if (t) bits.push(t.note)
    const closedNote = p.key in CLOSED_NOTE ? CLOSED_NOTE[p.key] : 'Closed now, but it counts.'
    if (answer && answer.status === 'closed' && closedNote) bits.push(closedNote)
    el.rvNote.textContent = bits.join(' ')
    fillReportRow(p, answer, typed)
    el.next.textContent = i + 1 < rounds.length ? 'Next ▲' : 'See your cornfield ▲'
    el.reveal.hidden = false
    el.reveal.className = `reveal in${tierKey === 'krillion' ? ' gold' : ''}`
    // Lift the camera so the ear and its label stay visible above the card.
    const H = el.grow.clientHeight || 430
    const lift = Math.max(0, Math.min(H - 80, el.reveal.offsetHeight + 30) - H * 0.6)
    el.world.style.transition = 'transform .35s ease-out'
    const rest = SOIL + (t ? s(ft) : 0) - H * 0.6 - lift
    el.world.style.transform = `translateY(${rest}px)`
    fitLabels(rest)
    setTimeout(() => { el.world.style.transition = '' }, 400)
    el.next.focus()
  }

  // ---------- reports ----------
  // A player can flag a match that isn't what they meant ("I didn't mean …"). It goes to the team for review.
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

  // Sends to the API (which copies it to the sheet), else straight to the sheet; failing both, keeps it on this device.
  async function sendFeedback(payload) {
    const item = { ...payload, player: PLAYER, mode, day: TODAY, build: CFG.build || 'dev', at: new Date().toISOString() }
    for (const k of Object.keys(item)) if (typeof item[k] === 'string') item[k] = item[k].slice(0, 400)
    if (await postApi(item)) return 'sent'   // the API forwards it to the sheet
    if (SEND) {
      try { await postSheet(item, false); return 'sent' } catch (_) { /* offline: fall through and keep it */ }
    }
    const q = readQueue(); q.push(item); saveQueue(q)
    return 'saved'
  }

  // ---------- results ----------
  function next() {
    i++
    if (i < rounds.length) startRound()
    else showSummary()
  }

  const gridOf = list => list.map(r => (r.tier ? TIERS[r.tier].emoji : MISS_EMOJI)).join('')
  function showSummary() {
    const grid = gridOf(results)
    // Daily mode: only the first play of each day's field is saved and sent (the leaderboard counts today's
    // field played today). Before launch, every random game is sent.
    const fieldGame = mode === 'daily' || mode === 'archive'
    const first = DAILY ? fieldGame && !history()[isoOf(playDay)] : mode !== 'single'
    if (fieldGame && first) {
      const rounds = results.map(r => ({ key: r.key, prompt: r.prompt, label: r.label, answer: r.answer ? r.answer.name : null, typed: r.typed || '', tier: r.tier, pts: r.pts }))
      // live: today's Field played today. Past Fields catch-up plays are saved but don't extend a streak.
      savePlayed(playDay, { pts: totalPts, grid, rounds, live: mode === 'daily' })
    }
    if (first) track('game', { pts: totalPts, note: grid, name: store.get('name') || '' })
    paintSummary()
    Sound.done()
    // No focus on Share: the round's last Enter made focus keyboard-driven, so the browser drew a focus ring
    // around it. Move focus off the hidden Next button without a ring instead.
    document.activeElement && document.activeElement.blur()
  }

  // A saved day (history) with its rounds, or null for a day not played or saved before rounds were kept.
  function savedDay(day) {
    const rec = history()[isoOf(day)]
    return rec && Array.isArray(rec.rounds) && rec.rounds.length ? rec : null
  }
  // Coming back to a played day: the same results screen, drawn from what was saved. Nothing is sent.
  function showSaved(day) {
    const rec = savedDay(day)
    clearInterval(timer); clearTimeout(readyTimer); live = false
    mode = day === DAY ? 'daily' : 'archive'
    playDay = day
    results = rec.rounds.map(r => ({ ...r, answer: r.answer ? { name: r.answer } : null }))
    totalPts = rec.pts
    el.score.textContent = `${totalPts} pts`
    document.body.classList.add('playing')
    el.steps.innerHTML = results.map(() => '<i></i>').join('')
    paintSummary()
  }

  // Results for today's Field: the streak this play makes (or keeps). Not on Past Fields, which don't count.
  function paintStreak() {
    const show = DAILY && mode === 'daily' && playDay === DAY
    const s = show ? Results.streakOf(history(), DAY) : null
    el.streak.hidden = !(s && s.current)
    if (el.streak.hidden) return
    // The pixel flame matches the tier icons (icons.js); the text is numbers only, safe as HTML.
    el.streak.innerHTML = PixelIcons.svg('fire') + (s.current === 1 ? ' 1-day streak: come back tomorrow'
      : ` ${s.current}-day streak${s.best > s.current ? ` · best ${s.best}` : ''}`)
  }

  function paintSummary() {
    el.total.innerHTML = `${totalPts} <small>pts</small>`
    paintStreak()
    // The cornfield: one stalk per round, same log scale as the game, shrunk to fit.
    el.field.innerHTML = ''
    results.forEach((r, k) => {
      const col = document.createElement('div')
      col.className = `stalk${r.tier ? '' : ' miss'}${r.tier === 'krillion' ? ' gold' : ''}`
      col.style.setProperty('--h', r.tier ? (14 + 86 * s(TIERS[r.tier].ft) / TOP).toFixed(1) : '0')
      col.style.setProperty('--d', `${k * 140}ms`)
      col.dataset.tier = r.tier || 'none'
      col.setAttribute('role', 'listitem')
      col.title = `${r.prompt}: ${r.answer ? r.answer.name : 'no answer'}`
      // Caption = what the player said; the prompt is in the tooltip and The Harvest.
      col.innerHTML = '<div class="cap"><b></b></div><div class="mini"><i></i><i></i><b></b></div><span></span>'
      col.querySelector('.cap b').textContent = r.answer ? r.answer.name : '—'
      col.lastChild.innerHTML = iconOf(r)
      el.field.appendChild(col)
    })
    paintHarvest()
    paintSaidButtons()
    paintCurve()
    paintNext()
    show(el.summary)
    requestAnimationFrame(fitCaptions)
  }

  // ---------- What everyone said: a finished day's most common answers, rare finds and Cornillions ----------
  // Opened from the start screen (yesterday) and the results screen (yesterday, or the past day just shown). Only
  // days before today: today's answers stay hidden until the next Field opens. The counts come from
  // /api/answers; names, tiers and the Cornillion come from the answer lists, so only real answers are shown.
  const said = { dialog: $('said'), title: $('said-title'), sub: $('said-sub'), note: $('said-note'), list: $('said-list') }
  const saidOpen = day => DAILY && mode !== 'single' && day >= LAUNCH_DAY && day < DAY
  function paintSaidButtons() {
    document.querySelectorAll('[data-said]').forEach(b => {
      const inSummary = !!b.closest('#summary')
      // The start screen offers yesterday (not on a Past Field's start screen: that would spoil it). Results offer
      // yesterday after today's Field, or the day itself after a Past Field.
      const day = inSummary && mode === 'archive' ? playDay : DAY - 1
      const ok = saidOpen(day) && (inSummary ? mode === 'daily' || mode === 'archive' : mode === 'daily')
      b.hidden = !ok
      if (!ok) return
      b.dataset.day = day
      const when = day === DAY - 1 ? 'yesterday' : `on ${fmtDay(day)}`
      b.innerHTML = inSummary ? '' : PixelIcons.svg('corn')
      b.append(inSummary ? `See what everyone said ${when}` : 'What everyone said yesterday')
    })
  }
  let saidToken = 0
  const saidSeen = new Set()   // days whose open was already counted on this page
  async function openSaid(day, src) {
    const token = ++saidToken, iso = isoOf(day), prompts = dailySet(all, day)
    // Count the open (once per day shown per page load), to see whether players use this. Database only, no sheet.
    if (!saidSeen.has(iso)) { saidSeen.add(iso); postApi({ type: 'view', what: 'said', src, day: iso, player: PLAYER, build: CFG.build || 'dev' }) }
    said.title.textContent = day === DAY - 1 ? 'Yesterday’s Field' : `The ${fmtDay(day)} Field`
    said.sub.textContent = `Field #${gameNo(day)} on ${fmtDay(day)}`
    said.list.innerHTML = '<p class="said-wait">Loading…</p>'
    // Not played: these are its answers, so offer to play it first (Past Fields).
    const mine = savedDay(day)
    said.note.hidden = !!history()[iso]
    said.note.textContent = 'You haven’t played this one yet. '
    const play = document.createElement('button')
    play.type = 'button'
    play.className = 'link'
    play.textContent = 'Play it first'
    play.addEventListener('click', () => { said.dialog.close(); playArchive(day) })
    said.note.append(play)
    if (!said.dialog.open) said.dialog.showModal()
    said.dialog.focus()
    const d = MOCK
      ? Results.mockAnswers(iso, prompts.map(p => ({ key: p.key, answers: p.answers.map(a => ({ name: a.name, tier: tierOf(p, a) })) })))
      : await fetchJSON('answers', `&day=${iso}`)
    if (token !== saidToken) return
    said.list.innerHTML = ''
    const wait = text => { const p = document.createElement('p'); p.className = 'said-wait'; p.textContent = text; said.list.append(p) }
    if (!d || !d.prompts) return wait('Couldn’t load the answers right now. Try again in a bit.')
    const qs = prompts.map(p => ({
      p, st: Results.answerStats(p.answers, a => tierOf(p, a), d.prompts[p.key], p.gem && p.gem.name),
      you: mine ? mine.rounds.find(x => x.key === p.key) || null : null,
    }))
    const players = Math.max(0, ...qs.map(x => x.st.players))
    if (!players) return wait('No answers are in for this day yet.')
    said.sub.textContent = `Field #${gameNo(day)} on ${fmtDay(day)}, played by `
    said.sub.append(Object.assign(document.createElement('b'), { textContent: players.toLocaleString() }))

    // One question at a time: tabs 1-5 (each with your result's icon when you played), then that question.
    const tabs = document.createElement('div'), page = document.createElement('div')
    tabs.className = 'said-tabs'
    tabs.setAttribute('role', 'tablist')
    page.className = 'said-page'
    page.setAttribute('role', 'tabpanel')
    let at = 0
    qs.forEach((q, k) => {
      const t = document.createElement('button')
      t.type = 'button'
      t.setAttribute('role', 'tab')
      t.setAttribute('aria-label', `Question ${k + 1}: ${q.p.prompt}`)
      t.innerHTML = `<b>${k + 1}</b>` + (q.you ? PixelIcons.svg(q.you.tier ? TIERS[q.you.tier].icon : 'miss') : '')
      t.addEventListener('click', () => go(k))
      tabs.append(t)
    })
    said.list.append(tabs, page)
    said.list.onkeydown = e => {
      if (e.key === 'ArrowRight' && at < qs.length - 1) go(at + 1)
      else if (e.key === 'ArrowLeft' && at > 0) go(at - 1)
    }
    function go(k) {
      at = k
      tabs.querySelectorAll('button').forEach((t, j) => t.setAttribute('aria-selected', String(j === k)))
      drawQuestion(qs[k])
    }
    function drawQuestion({ p, st, you }) {
      page.innerHTML = ''
      const add = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x }
      page.append(add('h3', 'said-prompt', p.prompt))

      // The Cornillion, in the spotlight: the number players come back for.
      if (st.gem) {
        const g = add('div', 'said-gem')
        const icon = add('span', 'said-gem-icon')
        icon.innerHTML = PixelIcons.svg('corn')
        const text = add('div', 'said-gem-text')
        text.append(add('small', '', 'The Cornillion'), add('strong', '', st.gem.name),
          add('span', '', st.gem.n ? `${st.gem.n.toLocaleString()} of ${st.players.toLocaleString()} found it` : 'Nobody found it'))
        g.append(icon, text)
        page.append(g)
      }

      // The most said, as bars: each scaled to the top answer, so the gaps between them show.
      if (st.common.length) {
        page.append(add('h4', 'said-head', 'Most said'))
        const ol = add('ol', 'said-bars')
        const top = st.common[0].n
        for (const r of st.common) {
          const li = add('li')
          li.dataset.tier = r.tier
          li.title = `${r.name}: ${r.n.toLocaleString()} ${r.n === 1 ? 'player' : 'players'}`
          const line = add('div', 'said-line')
          const name = add('span', 'said-name')
          name.innerHTML = PixelIcons.svg(TIERS[r.tier].icon)
          name.append(add('span', 'said-text', r.name))
          if (you && you.answer === r.name) name.append(add('em', 'said-me', 'you'))
          line.append(name, add('b', '', Results.sharePct(r.n, st.players)))
          const bar = add('div', 'said-bar')
          bar.style.setProperty('--w', `${Math.max(2, 100 * r.n / top).toFixed(1)}%`)
          li.append(line, bar)
          ol.append(li)
        }
        page.append(ol)
      }

      // A few answers almost no one gave.
      if (st.rare.length) {
        page.append(add('h4', 'said-head', 'Hardly anyone said'))
        const ul = add('ul', 'said-chips')
        for (const r of st.rare) {
          const li = add('li')
          li.title = `${r.name}: ${r.n.toLocaleString()} ${r.n === 1 ? 'player' : 'players'}`
          li.innerHTML = PixelIcons.svg(TIERS[r.tier].icon)
          li.append(add('span', '', r.name), add('small', '', `${r.n.toLocaleString()} ${r.n === 1 ? 'player' : 'players'}`))
          if (you && you.answer === r.name) li.classList.add('me')
          ul.append(li)
        }
        page.append(ul)
      }

      // How your own answer stacked up, in a sentence.
      if (you) {
        const line = add('p', 'said-you')
        line.innerHTML = PixelIcons.svg(you.tier ? TIERS[you.tier].icon : 'miss')
        const text = add('span')
        if (you.answer) {
          const n = st.count(you.answer), rank = st.rank(you.answer), b = add('b', '', you.answer)
          const others = Math.max(0, n - 1)
          text.append('You said ', b, rank === 1 && others ? ', the most common answer.'
            : others ? `. ${others.toLocaleString()} ${others === 1 ? 'other player' : 'others'} did too.`
              : ', and nobody else did.')
        } else {
          text.append(st.missed > 1 ? `You didn’t land one, like ${Results.sharePct(st.missed, st.players)} of players.` : 'You didn’t land one this time.')
        }
        line.append(text)
        page.append(line)
      } else if (st.missed) {
        page.append(add('p', 'said-miss', `${Results.sharePct(st.missed, st.players)} of players didn’t land an answer.`))
      }
    }
    go(0)
  }
  document.querySelectorAll('[data-said]').forEach(b =>
    b.addEventListener('click', () => openSaid(+b.dataset.day, b.closest('#summary') ? 'results' : 'start')))

  // ---------- score curve: where the day's players landed (daily results only) ----------
  // Like Krillion's: a smooth curve of every score for the day's Field, a YOU marker, and "Better than X%".
  // The scores come from the daily leaderboard (?view=leaders&day=), one per player, first play only.
  let curveToken = 0
  async function paintCurve() {
    const MAX_PTS = results.length * 100
    const box = el.curve
    const daily = DAILY && (mode === 'daily' || mode === 'archive')
    box.hidden = !daily
    if (!daily) return
    const token = ++curveToken, day = playDay, mine = totalPts
    const who = day === DAY ? 'players today' : `players on ${fmtDay(day)}`
    const note = text => { box.innerHTML = ''; const p = document.createElement('p'); p.className = 'curve-note'; p.textContent = text; box.append(p) }
    note('Loading scores…')
    const d = await fetchJSON('leaders', `&day=${isoOf(day)}`)
    if (token !== curveToken) return   // a newer results screen replaced this one
    const scores = d && Array.isArray(d.scores) ? d.scores.map(Number).filter(n => n >= 0 && n <= MAX_PTS) : null
    if (!scores) return note('Couldn’t load the scores right now.')
    // Your own score can take a minute to reach the sheet, so it may or may not be in the list yet.
    // Too few scores for a curve (the first players of a day always see this): say so, and invite them back.
    if (scores.length < 3) {
      box.innerHTML = ''
      const head = document.createElement('p'), sub = document.createElement('p')
      head.className = 'curve-pct'
      head.textContent = day === DAY ? 'You’re one of the first to finish today’s Field!' : `You’re one of the first to play the ${fmtDay(day)} Field!`
      sub.className = 'curve-note curve-later'
      sub.textContent = 'Check back later to see how you stack up.'
      return box.append(head, sub)
    }
    const pct = Results.betterThanText(mine, scores)   // a tenth from 99% up: "99.6"
    const many = Math.max(Number(d.players) || 0, scores.length).toLocaleString()
    const W = 320, BASE = 74, TOPY = 18
    const pts = Results.scoreCurve(scores, MAX_PTS, 64)
    const px = x => (x / MAX_PTS * W).toFixed(1), py = y => (BASE - y * (BASE - TOPY)).toFixed(1)
    const line = pts.map((q, k) => `${k ? 'L' : 'M'}${px(q.x)} ${py(q.y)}`).join(' ')
    const you = Math.max(6, Math.min(W - 6, mine / MAX_PTS * W))
    box.innerHTML = `<svg class="curve-svg" viewBox="0 0 ${W} 92" role="img" aria-label="Score distribution of ${scores.length} players; your score beats ${pct}% of them">` +
      `<path class="curve-area" d="${line} L${W} ${BASE} L0 ${BASE} Z"/><path class="curve-line" d="${line}"/>` +
      `<line class="curve-base" x1="0" y1="${BASE}" x2="${W}" y2="${BASE}"/>` +
      `<line class="curve-you" x1="${you.toFixed(1)}" y1="12" x2="${you.toFixed(1)}" y2="${BASE}"/>` +
      `<text class="curve-you-label" x="${you.toFixed(1)}" y="9" text-anchor="middle">YOU</text>` +
      `<text class="curve-axis" x="0" y="89">0</text><text class="curve-axis" x="${W}" y="89" text-anchor="end">${MAX_PTS}</text></svg>` +
      `<p class="curve-pct">Better than <b>${pct}%</b> of ${many} ${who}</p>`
  }

  // ---------- The Harvest: your rounds; tap one to browse every answer it had ----------
  // Like Krillion's "tap a round for every answer": tier chips (with counts) above a search box, then the list,
  // rarest first, your own answer marked. Only this game's questions, so other days stay unspoiled.
  const TIER_ORDER = Results.TIER_ORDER
  const BANK_PAGE = 100
  function paintHarvest() {
    el.log.innerHTML = ''
    results.forEach(r => {
      const li = document.createElement('li')
      li.dataset.tier = r.tier || 'none'
      const t = r.tier ? TIERS[r.tier] : null
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'harvest-round'
      btn.setAttribute('aria-expanded', 'false')
      btn.innerHTML = '<span class="hr-icon"></span><span class="hr-text"><small></small><span></span></span><b></b>'
      btn.querySelector('.hr-icon').innerHTML = iconOf(r)
      btn.querySelector('small').textContent = r.prompt
      btn.querySelector('.hr-text > span').textContent = r.answer ? r.answer.name : 'No answer'
      if (r.answer) btn.title = r.answer.name   // a long answer is cut off with … ; the full name shows on hover
      btn.querySelector('b').textContent = t ? `${t.label} · ${t.pts}` : '0'
      const panel = document.createElement('div')
      panel.className = 'bank'
      panel.hidden = true
      btn.addEventListener('click', () => {
        const wasOpen = btn.getAttribute('aria-expanded') === 'true'
        el.log.querySelectorAll(':scope > li').forEach(x => {   // rounds only, not the answer rows inside an open one
          x.querySelector('.harvest-round').setAttribute('aria-expanded', 'false')
          const b = x.querySelector('.bank')
          b.hidden = true
          b.innerHTML = ''
        })
        if (!wasOpen) openBank(r, btn, panel)
      })
      li.append(btn, panel)
      el.log.append(li)
    })
  }
  function openBank(r, btn, panel) {
    btn.setAttribute('aria-expanded', 'true')
    panel.hidden = false
    const p = all.find(q => q.key === r.key)
    if (!p) { panel.textContent = 'This question’s answers aren’t available right now.'; return }
    const norm = KrillionMatcher.normalize
    const mineName = r.answer ? r.answer.name : null
    const list = Results.bankEntries(p.answers, a => tierOf(p, a), norm)
    const counts = Results.tierCounts(list)
    // The list starts at 100 answers (classes has 6,000+); "Show all" lists the rest of the current filter.
    let tier = r.tier && counts[r.tier] ? r.tier : 'all', words = [], showAll = false
    panel.innerHTML = '<div class="bank-tiers" role="group" aria-label="Filter answers by tier"></div>' +
      '<input type="search" class="bank-search" aria-label="Search answers" autocomplete="off" spellcheck="false">' +
      '<ul class="bank-list" aria-label="Answers"></ul><p class="bank-count" role="status"></p>' +
      '<button type="button" class="link bank-more" hidden></button>'
    const chips = panel.querySelector('.bank-tiers'), search = panel.querySelector('.bank-search')
    const ul = panel.querySelector('.bank-list'), count = panel.querySelector('.bank-count'), more = panel.querySelector('.bank-more')
    for (const key of ['all', ...TIER_ORDER]) {
      const c = document.createElement('button')
      c.type = 'button'
      c.dataset.tier = key
      c.disabled = !counts[key]
      c.innerHTML = key === 'all' ? '' : PixelIcons.svg(TIERS[key].icon)
      c.append(`${key === 'all' ? 'All' : TIERS[key].label} `)
      const n = document.createElement('small')
      n.textContent = (counts[key] || 0).toLocaleString()
      c.append(n)
      c.addEventListener('click', () => { tier = key; showAll = false; draw() })
      chips.append(c)
    }
    // Every typed word must appear somewhere in the name or an alias: "intro computer science" finds CS 124.
    search.addEventListener('input', () => { words = Results.searchWords(search.value, norm); showAll = false; draw() })
    more.addEventListener('click', () => { showAll = true; draw() })
    function draw() {
      chips.querySelectorAll('button').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.tier === tier)))
      search.placeholder = tier === 'all' ? 'Search all answers…' : `Search ${TIERS[tier].label} answers…`
      const hits = Results.filterBank(list, tier, words)
      ul.innerHTML = ''
      const shown = showAll ? hits.length : BANK_PAGE
      for (const x of hits.slice(0, shown)) {
        const t = TIERS[x.tier]
        const li = document.createElement('li')
        li.dataset.tier = x.tier
        li.innerHTML = '<span class="bank-icon"></span><span class="bank-name"></span><b></b>'
        li.querySelector('.bank-icon').innerHTML = PixelIcons.svg(t.icon)
        // The name sits in its own box so a long one ends in … while its closed/you tags stay visible.
        const name = li.querySelector('.bank-name'), text = document.createElement('span')
        text.className = 'bank-text'
        text.textContent = x.a.name
        li.title = x.a.name
        name.append(text)
        if (x.a.status === 'closed') { const c = document.createElement('em'); c.textContent = 'closed'; name.append(c) }
        if (x.a.name === mineName) { li.classList.add('you'); const y = document.createElement('span'); y.className = 'bank-you'; y.textContent = 'you'; name.append(y) }
        li.querySelector('b').textContent = `+${t.pts}`
        ul.append(li)
      }
      count.textContent = hits.length ? `${Math.min(shown, hits.length).toLocaleString()} of ${hits.length.toLocaleString()} answers` : 'No matching answers'
      more.hidden = hits.length <= shown
      more.textContent = `Show all ${hits.length.toLocaleString()}`
    }
    draw()
  }

  // Under the results. Before launch: Play again. Today's Field: a countdown to the next one (a day can't be
  // replayed). A past day's results: a link back to today.
  let countdown = null
  const dayMoved = () => !fakeDay && centralDay() !== TODAY
  // The new Field is out: a link to it in place of the countdown (or Play again, before launch).
  function offerNewField() {
    clearInterval(countdown)
    el.again.hidden = true
    el.nextField.hidden = false
    el.nextField.textContent = ''
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'link'
    b.textContent = 'Play the new Field'
    b.addEventListener('click', () => location.reload())
    el.nextField.append(b)
  }
  function paintNext() {
    clearInterval(countdown)
    if (mode !== 'single' && dayMoved()) return offerNewField()
    const random = !DAILY || mode === 'single'
    el.again.hidden = !random
    el.nextField.hidden = random
    if (random) return
    el.nextField.textContent = ''
    if (mode === 'archive') {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'link'
      b.textContent = 'Back to today’s Field'
      b.addEventListener('click', goToday)
      el.nextField.append(b)
      return
    }
    const tick = () => {
      if (dayMoved()) return offerNewField()   // left open past 9 am: the new Field is ready
      const mins = Math.max(1, Math.ceil(msToMidnight() / 6e4))
      el.nextField.textContent = `New Field in ${mins >= 60 ? `${Math.floor(mins / 60)}h ` : ''}${mins % 60}m`
    }
    tick()
    countdown = setInterval(tick, 20000)
  }
  // Back to today: its results if it's been played, otherwise the start screen.
  function goToday() {
    clearInterval(countdown)
    mode = 'daily'
    playDay = DAY
    if (savedDay(DAY)) return showSaved(DAY)
    document.body.classList.remove('playing')
    paintStart()
    show(el.start)
  }

  async function copy(text, button) {
    try { await navigator.clipboard.writeText(text) } catch (_) { return false }
    const old = button.textContent
    button.textContent = 'Copied!'
    setTimeout(() => { button.textContent = old }, 1500)
    return true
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
      while (b.scrollWidth > b.clientWidth + 1 && size > 6) { size -= 0.5; b.style.fontSize = `${size}px` }
      if (b.scrollWidth > b.clientWidth + 1) b.style.overflowWrap = 'anywhere'
    })
  }
  addEventListener('resize', () => { if (!el.summary.hidden) fitCaptions() })
  el.again.addEventListener('click', begin)   // random mode only (before launch); daily results show paintNext's line

  // ---------- share ----------
  // Same shape as other daily games:  "UIUC Cornillion #3 🌽 / 385 / emoji grid / uiuccornillion.com"
  // The link goes last on its own line, so chats turn it into a tap-to-play link (and a preview card).
  const SHARE_LINK = 'uiuccornillion.com'
  function shareText() {
    const grid = gridOf(results)
    const icon = XMAS ? '🌽🎄' : '🌽'
    const title = mode === 'daily' || mode === 'archive' ? `UIUC Cornillion #${gameNo(playDay)} ${icon}` : DAILY ? `UIUC Cornillion practice ${icon}` : `UIUC Cornillion ${icon}`
    return `${title}\n${totalPts}\n\n${grid}\n${SHARE_LINK}`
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
  const cal = { dialog: $('calendar'), grid: $('cal-grid'), title: $('cal-title'), prev: $('cal-prev'), next: $('cal-next'), note: $('cal-note') }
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
      const open = DAILY && day >= LAUNCH_DAY && day <= DAY   // before launch nothing opens
      const cls = ['day', played ? 'played' : '', day === DAY ? 'today' : '', open ? '' : 'locked'].join(' ').trim()
      const label = open ? `#${gameNo(day)}, ${iso}${played ? `, played: ${played.pts} points` : ', not played yet'}` : `${iso}, not available`
      cells.push(`<button type="button" class="${cls}" data-day="${day}" ${open ? '' : 'disabled'} aria-label="${label}">` +
        `<b>${d}</b>${played ? `<small>${played.pts}</small>` : open ? `<small>#${gameNo(day)}</small>` : ''}</button>`)
    }
    cal.grid.innerHTML = cells.join('')
    // Before launch every day is locked: say when the first one opens.
    cal.note.hidden = DAILY
    cal.note.textContent = `Field #1 opens ${fmtDay(LAUNCH)}. Every day after that shows up here, so you can play any you missed.`
  }
  // A played day opens its saved results; an unplayed one is played (and saved) once.
  function playArchive(day) {
    cal.dialog.close()
    clearInterval(timer); clearTimeout(readyTimer); live = false
    if (savedDay(day)) return showSaved(day)
    if (day === DAY) return goToday()
    // An unplayed past day opens on its own start screen; the player starts it with Begin.
    mode = 'archive'
    playDay = day
    document.body.classList.remove('playing')
    paintStart()
    show(el.start)
    el.begin.focus()
  }
  cal.grid.addEventListener('click', e => {
    const b = e.target.closest('button[data-day]')
    if (b && !b.disabled) playArchive(+b.dataset.day)
  })
  cal.prev.addEventListener('click', () => { calMonth--; paintCalendar() })
  cal.next.addEventListener('click', () => { calMonth++; paintCalendar() })
  document.querySelectorAll('[data-calendar]').forEach(b => b.addEventListener('click', openCalendar))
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

  // ---------- day / night ----------
  // Auto (the default) is night from 7 pm to 7 am on this device's clock; Day or Night in the menu is the
  // player's pick and stays. The inline script in index.html applies the same rule before first paint.
  const themePref = () => { const t = store.get('theme'); return t === 'light' || t === 'dark' ? t : 'auto' }
  const nightNow = () => { const h = new Date().getHours(); return h >= 19 || h < 7 }
  const themeBtns = document.querySelectorAll('[data-theme]')
  const themeBtn = $('theme-btn')
  function applyTheme() {
    const pref = themePref()
    const dark = pref === 'dark' || (pref === 'auto' && nightNow())
    document.documentElement.classList.toggle('dark', dark)
    themeBtns.forEach(b => b.setAttribute('aria-checked', String(b.dataset.theme === pref)))
    themeBtn.setAttribute('aria-label', dark ? 'Switch to day' : 'Switch to night')
    themeBtn.title = dark ? 'Switch to day' : 'Switch to night'
  }
  themeBtns.forEach(b => b.addEventListener('click', () => { store.set('theme', b.dataset.theme); applyTheme() }))
  // The top-bar button flips straight between Day and Night (a fixed pick, like choosing it in the menu, which
  // still has Auto) so more players find the night Quad.
  themeBtn.addEventListener('click', () => {
    store.set('theme', document.documentElement.classList.contains('dark') ? 'light' : 'dark')
    applyTheme()
  })
  // An open tab switches at 7 pm / 7 am too.
  setInterval(() => { if (themePref() === 'auto') applyTheme() }, 60000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme() })
  applyTheme()

  // ---------- menu (☰) ----------
  const menu = { btn: $('menu-btn'), panel: $('menu'), name: $('menu-name') }
  function setMenu(open) {
    menu.panel.hidden = !open
    menu.btn.setAttribute('aria-expanded', String(open))
    if (open) { paintMenuName(); (menu.panel.querySelector('button') || menu.btn).focus() }
  }
  menu.btn.addEventListener('click', e => { e.stopPropagation(); setMenu(menu.panel.hidden) })
  document.addEventListener('click', e => { if (!menu.panel.hidden && !menu.panel.contains(e.target)) setMenu(false) })
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.panel.hidden) { setMenu(false); menu.btn.focus() } })
  function paintMenuName() { menu.name.textContent = store.get('name') || 'Add a name' }
  menu.name.addEventListener('click', () => { setMenu(false); askName(null) })

  // ---------- name (asked once, shown on the leaderboard) ----------
  // names.js does the check (the sheet runs the same one). The typed text is checked too, before cleaning
  // strips symbols, so "sh!t" can't slip through as "sht".
  const cleanName = text => String(text || '').replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 20)
  const badName = (name, typed = name) => !!window.NameFilter && (NameFilter.blocked(typed) || NameFilter.blocked(name))
  const ANON = 'Anonymous Squirrel'
  // The database keeps each player's latest name, so a new name shows on every board right away.
  const saveNameOnline = name => postApi({ type: 'name', player: PLAYER, name, build: CFG.build || 'dev' })
  const nm = { dialog: $('name-dialog'), form: $('name-form'), input: $('name-input'), msg: $('name-msg'), skip: $('name-skip') }
  let afterName = null
  function askName(then) {
    afterName = then
    nm.input.value = store.get('name') || ''
    nm.msg.textContent = ''
    nm.skip.textContent = store.get('name') ? 'Cancel' : 'Skip'
    nm.dialog.showModal()
  }
  nm.form.addEventListener('submit', e => {
    e.preventDefault()
    const name = cleanName(nm.input.value)
    if (!name) { nm.msg.textContent = 'Type a name, or press Skip.'; return }
    if (badName(name, nm.input.value)) { nm.msg.textContent = 'Pick a different name.'; return }
    store.set('name', name)
    saveNameOnline(name)
    nm.dialog.close()
  })
  nm.skip.addEventListener('click', () => nm.dialog.close())
  // Save, Skip and Escape all end here: never ask again, then go on (start the game, if Begin opened it).
  nm.dialog.addEventListener('close', () => {
    store.set('nameAsked', '1')
    paintMenuName()
    const then = afterName
    afterName = null
    if (then) then()
  })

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
  // Holiday greeting by the calendar date in Central time (not the 9 am game day, so Merry Christmas starts at
  // midnight); ?day= on localhost previews another date. Rechecked every minute for a page left open overnight.
  const GREETINGS = { '12-25': 'Merry Christmas', '12-31': 'Happy New Year’s Eve', '01-01': 'Happy New Year' }
  const TAGLINE = document.querySelector('.tagline').textContent   // the everyday line from index.html
  function paintGreeting() {
    const md = (fakeDay && /^\d{4}-\d{2}-\d{2}$/.test(fakeDay) ? fakeDay : Results.centralDate()).slice(5)
    // From Jan 2 the snow and lights stay until Jan 6, but the greeting goes back to the usual line.
    const hello = GREETINGS[md] || (md >= '12-01' ? 'Happy holidays' : '')
    document.querySelector('.tagline').textContent = hello ? `${hello}, Illini! Pick what others miss.` : TAGLINE
  }
  if (XMAS) {
    paintGreeting()
    setInterval(paintGreeting, 60000)
    const sq = document.querySelector('main > img')
    sq.src = 'assets/squirrel-xmas.png'
    sq.alt = 'Pixel squirrel in a Santa hat and an Illini scarf'
    stringLights()
    snowfall()
  }
  // ---------- squirrel: never on top of the card ----------
  // The squirrel is placed with percentages of the window (style.css) while the card is a centered box, so at
  // some sizes they would overlap. After every layout change, measure both. If they touch, first slide the
  // squirrel toward the window's left edge, then shrink it (pinned by its bottom edge) until it fits beside the
  // card, or below it when that leaves it bigger. When even a small one wouldn't fit, hide it.
  const squirrel = document.querySelector('main > img')
  function fitSquirrel() {
    const card = document.querySelector('main > section')
    if (!squirrel || !card) return
    squirrel.style.width = squirrel.style.left = squirrel.style.visibility = ''
    const fit = window.KrillionLayout.fitSquirrel(squirrel.getBoundingClientRect(), card.getBoundingClientRect())   // layout.js
    if (!fit) return
    if (fit.hidden) { squirrel.style.visibility = 'hidden'; return }
    squirrel.style.width = `${fit.width}px`
    if (fit.shift) squirrel.style.left = `${parseFloat(getComputedStyle(squirrel).left) - fit.shift}px`
  }
  // Fit right away (observer callbacks run before the next paint), so the squirrel is never drawn for a frame
  // in its old spot and then jumps.
  const refitSquirrel = fitSquirrel
  addEventListener('resize', refitSquirrel)
  squirrel && squirrel.addEventListener('load', refitSquirrel)
  // The card changes size between screens (start dock, game card, results) and as fonts load.
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(refitSquirrel)
    ro.observe(document.querySelector('main'))
    document.querySelectorAll('main > section').forEach(x => ro.observe(x))
  }
  new MutationObserver(refitSquirrel).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-panel'] })
  refitSquirrel()

  // ---------- daily leaderboard (from the sheet's web app) ----------
  // Today's field only: each player's first play, highest score first. Ties share a rank.
  const lb = { title: $('ranking'), list: $('lb-list'), me: $('lb-me'), form: $('lb-name-form'), name: $('lb-name') }
  const fmtDay = day => new Date(day * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const placeOf = (pts, scores) => 1 + scores.filter(x => x > pts).length
  async function openLeaders() {
    lb.name.value = store.get('name') || ''
    lb.list.innerHTML = ''
    lb.me.textContent = ''
    if (!DAILY) {
      lb.title.textContent = 'Leaderboard'
      lb.me.textContent = `Daily leaderboards start with Field #1 on ${fmtDay(LAUNCH)}.`
      return
    }
    lb.title.textContent = `Field #${gameNo(DAY)} · ${fmtDay(DAY)}`
    lb.list.innerHTML = '<li>Loading…</li>'
    const d = await fetchJSON('leaders', `&day=${TODAY}`)
    lb.list.innerHTML = ''
    const rows = d && d.top ? d.top : []
    const scores = d && d.scores ? d.scores : rows.map(p => p.pts)
    const mine = dailyDone()
    // No board loaded: no place to claim either (an empty list would make everyone "#1 of 1").
    if (mine && !d) lb.me.textContent = `You played today’s Field: ${mine.pts} pts.`
    else if (mine) {
      // Your row can take a minute to reach the board (cache); count it either way.
      const place = placeOf(mine.pts, scores)
      lb.me.textContent = `You’re #${place} of ${Math.max(scores.length, place)} today with ${mine.pts} pts.`
    } else lb.me.textContent = 'Play today’s Field to get on the board.'
    if (!rows.length) {
      const li = document.createElement('li')
      li.textContent = d ? 'No one is on today’s board yet. Be the first!' : 'Couldn’t load the leaderboard right now.'
      lb.list.append(li)
      return
    }
    // Everyone the board sent, in order. Your own game goes in where it ranks even before the board's cache
    // catches up, and the list opens scrolled to you.
    const me = PLAYER.slice(0, 8)
    const list = rows.slice()
    if (mine && !list.some(p => p.id === me)) {
      const at = list.findIndex(p => p.pts < mine.pts)
      const you = { id: me, name: store.get('name') || '', pts: mine.pts }
      if (at >= 0) list.splice(at, 0, you)
      else list.push(scores.length > rows.length ? { gap: true } : null, you)
    }
    let mineLi = null
    list.filter(Boolean).forEach(p => {
      const li = document.createElement('li')
      if (p.gap) { li.className = 'lb-gap'; li.textContent = '⋯'; lb.list.append(li); return }
      const pos = document.createElement('span')
      pos.className = 'lb-pos'
      pos.textContent = `#${placeOf(p.pts, scores)}`
      const who = document.createElement('span')
      who.textContent = p.name || ANON
      const b = document.createElement('b')
      b.textContent = `${p.pts} pts`
      li.append(pos, who)
      const corn = cornBadge(p.grid)
      if (corn) li.append(corn)
      li.append(b)
      if (p.id === me) { li.classList.add('me'); who.textContent += ' (you)'; mineLi = li }
      lb.list.append(li)
    })
    if (mineLi) lb.list.scrollTop = mineLi.offsetTop - lb.list.offsetTop - (lb.list.clientHeight - mineLi.offsetHeight) / 2
  }
  document.querySelectorAll('[data-dialog="leaders"]').forEach(b => b.addEventListener('click', openLeaders))

  // A player's Cornillions on a board row: counted from the row's emoji grid (🌽 is the Cornillion tier) and shown
  // after the name as the orange pixel corn, with ×2, ×3... for more than one. Nothing for a row without any.
  const cornCount = grid => [...String(grid || '')].filter(ch => ch === TIERS.krillion.emoji).length
  function cornBadge(grid) {
    const n = cornCount(grid)
    if (!n) return null
    const badge = document.createElement('span')
    badge.className = 'cn-badge'
    badge.title = n === 1 ? '1 Cornillion' : `${n} Cornillions`
    badge.innerHTML = PixelIcons.svg('corn', badge.title) + (n > 1 ? `×${n}` : '')   // a number only: safe as HTML
    return badge
  }

  // ---------- today's top 5 on the start screen ----------
  // A look at the board before playing, so there's someone to beat: one line in the card on phones, a small card
  // beside the title on wide screens (style.css). Read on load and when the tab comes back, at most once a minute.
  const top = { box: $('top-today'), list: $('tt-list'), line: $('tt-line') }
  const playedLine = $('live-count')
  let topRead = 0
  async function paintTop() {
    if (!DAILY || mode === 'single' || !top.box || Date.now() - topRead < 60e3) return
    topRead = Date.now()
    const d = await fetchJSON('leaders', `&day=${TODAY}`)
    if (!d || !Array.isArray(d.scores)) { topRead = 0; return }   // couldn't load: keep whatever is shown
    const rows = (d.top || []).slice(0, 5)
    const n = Math.max(Number(d.players) || 0, d.scores.length)
    const me = PLAYER.slice(0, 8)
    top.list.innerHTML = ''
    rows.forEach(p => {
      const li = document.createElement('li')
      const pos = document.createElement('span'), who = document.createElement('span'), pts = document.createElement('b')
      pos.className = 'tt-pos'
      pos.textContent = `#${placeOf(p.pts, d.scores)}`
      who.textContent = (p.name || ANON) + (p.id === me ? ' (you)' : '')
      pts.textContent = p.pts
      if (p.id === me) li.className = 'me'
      li.append(pos, who)
      const corn = cornBadge(p.grid)
      if (corn) li.append(corn)
      li.append(pts)
      top.list.append(li)
    })
    if (!rows.length) {
      const li = document.createElement('li')
      li.className = 'empty'
      li.textContent = 'No one yet. Be the first!'
      top.list.append(li)
    }
    const lead = document.createElement('span')
    lead.className = 'tt-lead'
    if (rows.length) {
      const name = document.createElement('b')
      name.textContent = rows[0].name || ANON
      lead.append(name, ` leads with ${rows[0].pts}`)
    } else lead.textContent = 'No one on today’s board yet. Be the first!'
    top.line.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-5 1h10"/></svg>'
    top.line.append(lead)
    top.box.hidden = false
    // How many have played today: its own line in the start card, so it's seen before Begin on every screen.
    playedLine.innerHTML = '<i class="live-dot" aria-hidden="true"></i>'
    const b = document.createElement('b')
    b.textContent = n.toLocaleString()
    playedLine.append(b, n === 1 ? ' person has played today' : ' people have played today')
    playedLine.hidden = !n
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.body.classList.contains('playing')) paintTop() })
  lb.form.addEventListener('submit', e => {
    e.preventDefault()
    const name = cleanName(lb.name.value)
    if (badName(name, lb.name.value)) {
      lb.form.querySelector('button').textContent = 'Pick a different name'
      setTimeout(() => { lb.form.querySelector('button').textContent = 'Save' }, 2500)
      return
    }
    lb.name.value = name
    store.set('name', name)
    const online = saveNameOnline(name)
    store.set('nameAsked', '1')
    paintMenuName()
    online.then(ok => { lb.form.querySelector('button').textContent = name && !ok ? 'Saved! Shows after your next game' : 'Saved!' })
    setTimeout(() => { lb.form.querySelector('button').textContent = 'Save' }, 2500)
  })
  document.querySelectorAll('[data-dialog]').forEach(b =>
    b.addEventListener('click', () => {
      const d = document.getElementById(b.dataset.dialog)
      d.showModal()
      // showModal puts the cursor in the first box, the leaderboard's name field. With a name already saved that
      // is just a stray outline and, on phones, a keyboard popping up, so focus the panel itself instead.
      if (d.id === 'leaders' && store.get('name')) d.focus()
    }))
  // Past Fields, How to play, What everyone said and the leaderboard also close on a click outside the panel (the dimmed backdrop).
  // A backdrop click lands on the <dialog> itself, but so does a click on its own padding, so check the point
  // against its box. The press must start outside too: dragging a text selection out of the panel doesn't close it.
  // Not the name or suggestion forms, where a stray click would throw away what was typed.
  for (const d of ['rules', 'calendar', 'leaders', 'said'].map(id => document.getElementById(id))) {
    const outside = e => {
      const r = d.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    let pressedOutside = false
    d.addEventListener('pointerdown', e => { pressedOutside = e.target === d && outside(e) })
    d.addEventListener('click', e => {
      if (pressedOutside && e.target === d && outside(e)) d.close()
      pressedOutside = false
    })
  }

  // 9 am Central: the next Field opens for everyone at once. A page left open (or a phone tab woken up the
  // next morning) moves over by itself when the player isn't in the middle of something; see
  // Results.midnightAction. Checked at the turnover, every 10 s (timers sleep in background tabs), and whenever the
  // tab comes back or a dialog closes. Not with ?day= (a pretend date) or ?prompt= (one prompt).
  function checkMidnight() {
    if (mode === 'single') return
    const action = Results.midnightAction({
      changed: dayMoved(),
      playing: document.body.classList.contains('playing'),
      onResults: (document.body.dataset.panel || '').split(' ').includes('summary'),
      dialogOpen: !!document.querySelector('dialog[open]'),
    })
    if (action === 'reload') location.reload()
    else if (action === 'offer') offerNewField()
  }
  if (!fakeDay) {
    setTimeout(checkMidnight, msToMidnight() + 1000)
    setInterval(checkMidnight, 10000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkMidnight() })
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', checkMidnight))
  }

  load().catch(err => {
    el.count.textContent = 'Couldn’t load the field. Refresh to try again.'
    el.begin.disabled = true
    console.error(err)
  })
})()
