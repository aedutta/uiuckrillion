export const meta = {
  name: 'uiuc-krillion-prompt-bank-3',
  description: 'Build sourced, validated, rarity-tiered answer sets for 7 student-life UIUC Krillion prompts',
  phases: [
    { title: 'Harvest', detail: '1 harvester per prompt, reference + student sources' },
    { title: 'Validate', detail: 'independent check of every answer' },
    { title: 'Rarity', detail: 'tier every answer + pick the gem' },
  ],
}

const TODAY = 'December 22, 2026'

const PROMPTS = [
  // Student-life prompts in the style players liked (Illinois Chicks' version): opinionated, everyday, argued about.
  { key: 'study_spots', mode: 'research', text: 'Name a good study spot on campus',
    scope: 'Named places at UIUC or in Champaign-Urbana where students actually go to study: libraries, study lounges and atriums in campus buildings (e.g. BIF atrium, Siebel Center for Design, ECEB, CIF), the Illini Union, cafes students study in, public libraries. Must be a real, specific place a student could walk into today (tag closed ones). Use the name students say; aliases for nicknames (UGL, Grainger, BIF, SCD).',
    seeds: ['Grainger Library', 'Main Library', 'Illini Union', 'BIF', 'Siebel Center for Design', 'Funk ACES Library', 'Champaign Public Library', 'CIF', 'ECEB'] },
  { key: 'date_spots', mode: 'research', text: 'Name a first-date spot in Champaign-Urbana',
    scope: 'Specific places in Champaign-Urbana that students and locals recommend for a date: restaurants, cafes, dessert spots, bars with a date vibe, activities (bowling, mini golf, escape rooms, movie theaters, arcades), parks and gardens. Must be a real named place (tag closed ones). Generic categories ("a restaurant") do not count.',
    seeds: ['Japan House', 'Allerton Park', 'Krannert Center', 'Art Theater', 'Crystal Lake Park', 'Hopscotch Bakery', 'Kopi Cafe', 'Sakanaya'] },
  { key: 'easy_gen_eds', mode: 'research', text: 'Name a Gen Ed people take for an easy A',
    scope: 'UIUC courses that satisfy a General Education requirement (per courses.illinois.edu / the catalog Gen Ed lists) and that students describe as easy or high-GPA (use the UIUC GPA dataset at waf.cs.illinois.edu/discovery/gpa_of_every_course, r/UIUC "easy gen ed" threads, Daily Illini). Answer name = course code and title (e.g. "ESE 210: Social & Environmental Issues"); aliases must include the code with and without the space ("ESE 210", "ESE210") and common nicknames. Exclude courses no longer offered.',
    seeds: ['ESE 210', 'NRES 102', 'RST 100', 'KIN 249', 'MUS 130', 'CHLH 101', 'ATMS 120'] },
  { key: 'weed_out_classes', mode: 'research', text: 'Name a weed-out class at UIUC',
    scope: 'UIUC courses that students widely call weed-out, brutal, or infamous (low average GPA in the UIUC GPA dataset at waf.cs.illinois.edu/discovery/gpa_of_every_course, r/UIUC threads, Daily Illini). Answer name = course code and title (e.g. "CHEM 102: General Chemistry I"); aliases must include the code with and without the space and common nicknames ("orgo", "MCB 150"). Course must be currently offered.',
    seeds: ['CHEM 102', 'CHEM 232', 'MATH 241', 'PHYS 211', 'CS 225', 'ECE 391', 'MCB 150', 'TAM 210'] },
  { key: 'chicago_suburbs', mode: 'research', text: 'Name a Chicago suburb UIUC students are from',
    scope: 'Incorporated suburbs of Chicago (municipalities in Cook, DuPage, Lake, Kane, McHenry, Will counties; use Wikipedia "List of Chicago suburbs" / county municipality lists). Any real Chicago suburb counts; tier by how many UIUC students come from there (larger, higher-income, closer suburbs and big feeder high schools are common: Naperville, Schaumburg). Chicago neighborhoods (Lincoln Park) are NOT suburbs; put them in rejected. Aliases: common short forms ("Arlington Heights" -> "Arlington Hts", "AH"), "Naperville" not "Naper".',
    seeds: ['Naperville', 'Schaumburg', 'Evanston', 'Oak Park', 'Hinsdale', 'Glenview', 'Palatine', 'Buffalo Grove', 'Skokie', 'Orland Park'] },
  { key: 'day_trips', mode: 'research', text: 'Name a day trip from Champaign-Urbana',
    scope: 'Specific destinations within about 3 hours of Champaign-Urbana that students and locals actually make day trips to: cities (Chicago, Indianapolis, St. Louis, Bloomington-Normal, Springfield), state parks and nature areas (Allerton Park, Kickapoo, Turkey Run, Starved Rock), attractions (Arthur Amish country, Monticello, Danville), orchards, outlets. Tag distance/area.',
    seeds: ['Chicago', 'Indianapolis', 'St. Louis', 'Allerton Park', 'Kickapoo State Recreation Area', 'Turkey Run State Park', 'Starved Rock', 'Arthur'] },
  { key: 'photo_spots', mode: 'research', text: 'Name a spot for photos or the sunset in C-U',
    scope: 'Specific named places in Champaign-Urbana (including campus) where students take graduation, couple, or sunset photos: e.g. Alma Mater, Main Quad, Morrow Plots, Japan House, Arboretum, Hallene Gateway, parking-garage rooftops, Meadowbrook Park, Crystal Lake. Must be a real named spot; tag area.',
    seeds: ['Alma Mater', 'Main Quad', 'Hallene Gateway', 'Japan House', 'Arboretum', 'Morrow Plots', 'Meadowbrook Park', 'Foellinger steps'] },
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
    both: 'Use BOTH kinds of sources: (1) reference sources (official university pages, Wikipedia lists, directories and listings, local tourism sites, news archives) for completeness and the long tail, and (2) student voice (r/UIUC threads, The Daily Illini, Smile Politely, student org pages, "best of" lists) for what students actually say and call things.',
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
    const hs = [await agent(harvestPrompt(p, 'both'), { label: `harvest:${p.key}`, phase: 'Harvest', schema: HARVEST })]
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
