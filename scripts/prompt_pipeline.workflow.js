export const meta = {
  name: 'uiuc-krillion-prompt-bank-2',
  description: 'Build sourced, validated, rarity-tiered answer sets for 13 more UIUC Krillion prompts',
  phases: [
    { title: 'Harvest', detail: 'research prompts: 2 harvesters each; official prompts: 1 extractor' },
    { title: 'Validate', detail: 'independent check of research-prompt answers' },
    { title: 'Rarity', detail: 'tier every answer + pick the gem' },
  ],
}

const TODAY = 'December 22, 2026'

const PROMPTS = [
  // ---- local places
  { key: 'green_st_food', mode: 'research', text: 'Name a restaurant on Green Street',
    scope: 'Restaurants, fast food, and counter-service food places with an address on Green Street in Champaign or Urbana (mostly Campustown, roughly First St to Lincoln Ave). Chains count once. Exclude bars that do not serve food as a main business. Tag the address.',
    seeds: ['Chipotle', "Raising Cane's", 'Burrito King', 'Murphy\'s Pub', 'Sakanaya', 'Panda Express', 'Cravings'] },
  { key: 'campus_apartments', mode: 'research', text: 'Name an apartment building in Campustown',
    scope: 'Named apartment buildings and complexes in Campustown and the immediate campus area (Champaign and Urbana) that students rent. Use the building/brand name students say. Exclude university residence halls. Tag the address.',
    seeds: ['HERE Champaign', 'The Dean', '309 Green', 'Octave', 'Latitude', 'Hub on Campus', 'Burnham 310', 'Tower at Third'] },
  { key: 'dessert', mode: 'research', text: 'Name a dessert spot in Champaign-Urbana',
    scope: 'Places in Champaign-Urbana where dessert is the main thing: ice cream, frozen yogurt, cookies, donuts, cupcakes, crepes, bakeries known for sweets. Chains count once. Tag area.',
    seeds: ['Insomnia Cookies', 'Jarling\'s Custard Cup', 'Rick\'s Bakery', 'Pandamonium Doughnuts', 'Cold Stone Creamery', 'Tasty Tart'] },
  { key: 'outdoor_spots', mode: 'research', text: 'Name a park or outdoor hangout in Champaign-Urbana',
    scope: 'Parks, gardens, trails, and outdoor places in Champaign-Urbana (plus university outdoor spaces) where students hang out. Include campus outdoor spaces like the Main Quad and South Quad only if students treat them as hangouts. Tag area.',
    seeds: ['Main Quad', 'Crystal Lake Park', 'Meadowbrook Park', 'Japan House gardens', 'Hessel Park', 'Arboretum', 'Centennial Park'] },
  { key: 'campus_streets', mode: 'research', text: 'Name a street in Campustown',
    scope: 'Streets and avenues that run through or border Campustown and the main UIUC campus in Champaign and Urbana (roughly University Ave to Kirby/Florida, Neil St to Lincoln Ave). Include numbered streets (e.g. "Sixth Street"); aliases should include "6th", "sixth st". Tag Champaign/Urbana.',
    seeds: ['Green Street', 'Wright Street', 'John Street', 'Daniel Street', 'Chalmers Street', 'Armory Avenue', 'Sixth Street', 'Gregory Drive'] },
  // ---- campus
  { key: 'landmarks', mode: 'research', text: 'Name a UIUC campus landmark, statue, or sculpture',
    scope: 'Statues, sculptures, monuments, and recognizable campus landmarks at UIUC (e.g. Alma Mater, Morrow Plots, the Illini Union clock, Foellinger dome). Buildings count only if they are famous as landmarks. Tag current vs removed/relocated.',
    seeds: ['Alma Mater', 'Morrow Plots', 'Foellinger Auditorium', 'Lincoln statue', 'The Sower', 'Altgeld bells', 'Hallene Gateway'] },
  { key: 'main_quad', mode: 'research', text: 'Name something on the Main Quad',
    scope: 'Buildings, statues, landmarks, and fixtures physically on or bordering the UIUC Main Quad (between Green St and Foellinger Auditorium, Wright St and Mathews Ave). Buildings that front the Quad count. Tag what kind of thing it is.',
    seeds: ['Illini Union', 'Foellinger Auditorium', 'Altgeld Hall', 'English Building', 'Lincoln Hall', 'Noyes Lab', 'Smith Memorial Hall'] },
  // ---- people
  { key: 'illini_legends', mode: 'research', text: 'Name a famous Illinois football or basketball player (any era)',
    scope: 'Fighting Illini football or men\'s/women\'s basketball players from any era who have a Wikipedia article or significant coverage (All-Americans, notable pros, program legends). Tag sport and era. Public figures only.',
    seeds: ['Red Grange', 'Dick Butkus', 'Ayo Dosunmu', 'Deron Williams', 'Dee Brown', 'Kofi Cockburn', 'Ray Nitschke', 'Terrence Shannon Jr.'] },
  // ---- official-list prompts
  { key: 'libraries', mode: 'official', text: 'Name a library at UIUC',
    scope: 'Libraries and library units of the University of Illinois Urbana-Champaign Library system (library.illinois.edu), current. Include student nicknames (e.g. "UGL", "Grainger", "Funk", "Main Stacks").' },
  { key: 'greek_life', mode: 'official', text: 'Name a UIUC fraternity or sorority',
    scope: 'Fraternities and sororities currently recognized at UIUC per the Office of Fraternity & Sorority Affairs (or the councils\' official sites). Include Greek-letter names and common nicknames (e.g. "Sig Ep", "Pike"). Tag council (IFC, Panhellenic, NPHC, MGC, etc.).' },
  { key: 'dining', mode: 'official', text: 'Name a UIUC dining hall or campus dining spot',
    scope: 'University Housing dining halls, cafes, and markets currently listed on housing.illinois.edu (e.g. ISR, Ikenberry Dining Center / "IKE", PAR, LAR, FAR, cafes like Caffeinator). Include student nicknames.' },
  { key: 'nobel', mode: 'official', text: 'Name a Nobel Prize winner connected to UIUC',
    scope: 'Nobel laureates who are UIUC alumni or faculty, per the university\'s official list (illinois.edu) cross-checked with Wikipedia. Tag alum vs faculty and prize/year. Public figures only.' },
  { key: 'varsity_sports', mode: 'official', text: 'Name an Illinois varsity sport',
    scope: 'Current NCAA varsity sports at the University of Illinois (fightingillini.com), split by men\'s/women\'s where they are separate teams. Aliases should include the bare sport name (e.g. "basketball").' },
]

const ANSWER_ITEM = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    aliases: { type: 'array', items: { type: 'string' } },
    area: { type: 'string', description: 'location, or for non-places a category tag (sport+league, field, origin, current/past, etc.)' },
    source_urls: { type: 'array', items: { type: 'string' } },
    note: { type: 'string' },
  },
  required: ['name', 'aliases', 'area', 'source_urls'],
}
const HARVEST = { type: 'object', properties: { answers: { type: 'array', items: ANSWER_ITEM } }, required: ['answers'] }
const OFFICIAL = {
  type: 'object',
  properties: {
    official_sources: { type: 'array', items: { type: 'string' } },
    complete: { type: 'boolean', description: 'true if you believe this is the full official list' },
    coverage_note: { type: 'string' },
    answers: { type: 'array', items: ANSWER_ITEM },
  },
  required: ['official_sources', 'complete', 'coverage_note', 'answers'],
}

const VALIDATE = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          aliases: { type: 'array', items: { type: 'string' } },
          area: { type: 'string' },
          status: { type: 'string', enum: ['open', 'closed', 'uncertain'], description: 'for non-places: open = current/active/true, closed = discontinued/past' },
          fits_scope: { type: 'boolean' },
          popularity_signal: { type: 'string' },
          source_urls: { type: 'array', items: { type: 'string' } },
          reason: { type: 'string' },
        },
        required: ['name', 'aliases', 'area', 'status', 'fits_scope', 'popularity_signal', 'source_urls', 'reason'],
      },
    },
    rejected: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, reason: { type: 'string' } }, required: ['name', 'reason'] } },
  },
  required: ['answers', 'rejected'],
}

const TIERS = ['plankton', 'schooler', 'rare', 'deep_cut', 'krillion']
const JUDGE = {
  type: 'object',
  properties: {
    tiers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          freshman: { type: 'string', enum: TIERS },
          senior: { type: 'string', enum: TIERS },
          grad_or_local: { type: 'string', enum: TIERS },
          tier: { type: 'string', enum: TIERS },
          why: { type: 'string' },
        },
        required: ['name', 'freshman', 'senior', 'grad_or_local', 'tier', 'why'],
      },
    },
    gem: { type: 'object', properties: { name: { type: 'string' }, why: { type: 'string' } }, required: ['name', 'why'] },
    too_clever: { type: 'array', items: { type: 'string' } },
  },
  required: ['tiers', 'gem', 'too_clever'],
}

const COMMON = `Today is ${TODAY}. You are building an answer set for a fan-made UIUC (University of Illinois Urbana-Champaign) campus trivia game in the style of Krillion: players get 25 seconds to type an answer to a prompt, and rarer valid answers score more.
Use web search and page fetching tools (load them with ToolSearch if they are deferred). Every answer MUST come with at least one real source URL you actually saw. Never invent entries or aliases. Only public figures for people; no personal information about private individuals. Do not put anything identifying about who is running this in search queries.`

function harvestPrompt(p, angle) {
  const angles = {
    reference: 'Your angle: REFERENCE SOURCES. Official university pages, Wikipedia lists and categories, rosters, directories and listings (Google Maps/Yelp-style), local tourism sites, news archives. Aim for completeness: the long tail matters most.',
    student: 'Your angle: STUDENT VOICE. r/UIUC threads, The Daily Illini, Smile Politely, Her Campus Illinois, student org pages, "best of" lists, social posts. Find what students actually call things (nicknames, abbreviations) and obscure-but-real answers.',
  }
  return `${COMMON}

Prompt: "${p.text}"
Scope: ${p.scope}
${angles[angle]}

Known examples to include and verify: ${(p.seeds || []).join(', ')}.

Return every distinct answer you can source (target 30-80; more if the real set is larger). For each: name, aliases players might type (nicknames, abbreviations; not bare typos), area/category tag, source_urls, and a short note (e.g. may have closed, history caveat).`
}

function officialPrompt(p) {
  return `${COMMON}

Prompt: "${p.text}"
Scope: ${p.scope}

Your job: find the OFFICIAL authoritative source(s) for this list and extract the COMPLETE list from them (fetch the actual pages; follow pagination). The official source is what makes an answer valid. Then add aliases a student would really type (official abbreviations, common nicknames you can source or that are standard usage on official pages). If the official list is very long, still return all of it. Set complete=false and explain in coverage_note if you could not get the whole list.`
}

function norm(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/g, '&').replace(/['’`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '').trim()
}
function lev(a, b) {
  if (a === b) return 0
  const m = a.length, n = b.length
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[n]
}
function mergeLists(lists) {
  // Merge only when one entry's NAME matches the other's name or alias. Two entries that just
  // share an alias ("Phi Sig", "IS", "Alphas") are different answers and stay separate.
  const byName = new Map(), byAny = new Map(), all = []
  for (const a of lists.flat()) {
    const nameKey = norm(a.name)
    const aliasKeys = (a.aliases || []).map(norm).filter(Boolean)
    let hit = byAny.get(nameKey) || null
    if (!hit) for (const k of aliasKeys) if (byName.has(k)) { hit = byName.get(k); break }
    if (!hit) { hit = { name: a.name, aliases: new Set(), area: a.area, source_urls: new Set(), notes: [] }; all.push(hit); byName.set(nameKey, hit) }
    byAny.set(nameKey, hit)
    for (const k of aliasKeys) if (!byAny.has(k)) byAny.set(k, hit)
    ;(a.aliases || []).forEach(x => hit.aliases.add(x))
    ;(a.source_urls || []).forEach(x => hit.source_urls.add(x))
    if (a.note) hit.notes.push(a.note)
  }
  return all.map(h => ({ name: h.name, aliases: [...h.aliases], area: h.area, source_urls: [...h.source_urls], notes: h.notes }))
}
// stricter for short strings: <=5 chars → distance 1; longer → distance 2
function collisions(answers) {
  const entries = []
  for (const a of answers) for (const s of [a.name, ...(a.aliases || [])]) {
    const k = norm(s)
    if (k.length >= 2) entries.push({ owner: a.name, k })
  }
  const out = [], seen = new Set()
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const x = entries[i], y = entries[j]
    if (x.owner === y.owner) continue
    const lim = Math.min(x.k.length, y.k.length) <= 5 ? 1 : 2
    if (Math.abs(x.k.length - y.k.length) > lim) continue
    const d = lev(x.k, y.k)
    if (d <= lim) {
      const key = [x.owner + '|' + x.k, y.owner + '|' + y.k].sort().join('~')
      if (!seen.has(key)) { seen.add(key); out.push({ a: x.owner, a_text: x.k, b: y.owner, b_text: y.k, distance: d }) }
    }
  }
  return out
}

function judgePrompt(p, list) {
  return `You are the RARITY JUDGE for a UIUC Krillion-style game. Prompt: "${p.text}". Players get 25 seconds.

Tiers (most to least common): plankton (most players say it), schooler, rare, deep_cut, krillion (one in a krillion).
For EACH answer, estimate the tier from three independent perspectives (current freshman, current senior, grad student or longtime local), then tier = median. Judge how likely a CURRENT student is to type it in 25 seconds — use the popularity evidence, but mindshare matters more than size.
IMPORTANT policy: a closed / discontinued / past answer is NOT rare just because it is gone. Rate it by how many current students would still type it (usually few, but famous closed places that students still talk about can be schooler or rare). Do not fill the krillion tier with closed or obscure-historical answers.
Aim for a long-tail distribution: few plankton (2-5), more schooler, many rare and deep_cut, and krillion for genuinely rare-but-real answers.

Then pick the GEM (One in a Krillion answer) like Krillion does: the most satisfying answer that at least a few players will actually type — it MUST be current/open/active (status "open"). Also list "too_clever": go-to "obscure" picks that are not actually obscure.

You do not need web tools; judge from the evidence given and your knowledge of UIUC student life. Return a tier for EVERY answer listed.

Answers:
${JSON.stringify(list.map(a => ({ name: a.name, area: a.area, status: a.status, popularity_signal: a.popularity_signal })), null, 1)}`
}

function assemble(p, validated, j, extra) {
  const tierBy = new Map(j.tiers.map(t => [norm(t.name), t]))
  const answers = validated.answers.map(a => {
    const t = tierBy.get(norm(a.name))
    return { ...a, tier: t ? t.tier : null, votes: t ? [t.freshman, t.senior, t.grad_or_local] : null, tier_why: t ? t.why : null }
  })
  const untiered = answers.filter(a => a.fits_scope && !a.tier).length
  if (untiered) log(`${p.key}: ${untiered} in-scope answers missing a tier`)
  return { prompt: p.text, key: p.key, mode: p.mode, scope: p.scope, answers, rejected: validated.rejected || [], gem: j.gem, too_clever: j.too_clever, alias_collisions: collisions(answers.filter(a => a.fits_scope)), ...extra }
}

const results = await pipeline(
  PROMPTS,
  async (p) => {
    if (p.mode === 'official') {
      const o = await agent(officialPrompt(p), { label: `extract:${p.key}`, phase: 'Harvest', schema: OFFICIAL })
      if (!o) throw new Error('extractor failed')
      log(`${p.key}: ${o.answers.length} from official source (complete=${o.complete})`)
      return { official: o, merged: mergeLists([o.answers]) }
    }
    const hs = await parallel(['reference', 'student'].map(angle => () =>
      agent(harvestPrompt(p, angle), { label: `harvest:${p.key}:${angle}`, phase: 'Harvest', schema: HARVEST })))
    const lists = hs.filter(Boolean).map(h => h.answers)
    const merged = mergeLists(lists)
    log(`${p.key}: ${lists.map(l => l.length).join(' + ')} harvested → ${merged.length} after merge`)
    return { merged }
  },
  async (h, p) => {
    if (p.mode === 'official') {
      // official list is the validator; mark all in scope
      return { answers: h.merged.map(a => ({ name: a.name, aliases: a.aliases, area: a.area, status: 'open', fits_scope: true, popularity_signal: (a.notes || []).join(' ') || 'official list', source_urls: a.source_urls, reason: 'on official list' })), rejected: [], official: h.official }
    }
    const v = await agent(`${COMMON}

You are the VALIDATOR. A different agent harvested this list; assume some entries are wrong, duplicated, closed/discontinued, out of scope, mis-attributed, or not real. Check each one independently with fresh searches.

Prompt: "${p.text}"
Scope: ${p.scope}

For each candidate:
- merge duplicates into one canonical answer; union aliases
- status: open (current/active/true) / closed (closed or discontinued as of ${TODAY}; cite evidence) / uncertain
- fits_scope: would a reasonable UIUC student accept it for this prompt?
- popularity_signal: concrete evidence of how well known it is (review counts, number of student mentions, Wikipedia pageview-level fame, awards). Write "none found" rather than guessing.
- aliases: only things a player would really type; drop bare typos and unsourced nicknames; add obvious missing ones.
Put entries that are not real, mis-attributed, or clearly the wrong kind of thing in "rejected" with a reason. Keep closed/past answers with status "closed".
If a well-known answer is MISSING, add it with sources.

Candidates:
${JSON.stringify(h.merged, null, 1)}`, { label: `validate:${p.key}`, phase: 'Validate', schema: VALIDATE })
    if (!v) throw new Error('validator failed')
    log(`${p.key}: ${v.answers.length} validated, ${v.rejected.length} rejected`)
    return v
  },
  async (v, p) => {
    const usable = v.answers.filter(a => a.fits_scope)
    const j = await agent(judgePrompt(p, usable), { label: `rarity:${p.key}`, phase: 'Rarity', schema: JUDGE })
    if (!j) throw new Error('judge failed')
    return assemble(p, v, j, v.official ? { official_sources: v.official.official_sources, official_complete: v.official.complete, coverage_note: v.official.coverage_note } : {})
  },
)

const done = results.filter(Boolean)
const failed = PROMPTS.filter((p, i) => !results[i]).map(p => p.key)
if (failed.length) log(`FAILED prompts: ${failed.join(', ')}`)
return { done, failed }
