// Editorial tiers for playtesting. Each row is [canonical name, ...aliases].
const tiers = [
  { label: 'Campus classic', points: 25, buildings: [
    ['Illini Union', 'Union', 'IU'],
    ['Foellinger Auditorium', 'Foellinger', 'Foellinger Aud', 'Follinger', 'Foelinger'],
  ] },
  { label: 'Quad regular', points: 50, buildings: [
    ['Altgeld Hall', 'Altgeld', 'Altgeld Tower', 'Altgeld Bell Tower'],
    ['Lincoln Hall', 'Lincoln', 'LH'],
    ['English Building', 'English', 'English Bldg', 'EB'],
    ['Noyes Laboratory', 'Noyes', 'Noyes Lab', 'Noyes Laboratory of Chemistry'],
  ] },
  { label: 'Campus insider', points: 75, buildings: [
    ['Gregory Hall', 'Gregory', 'Greg Hall'],
    ['Davenport Hall', 'Davenport'],
    ['Natural History Building', 'Natural History', 'Natural History Bldg', 'NHB'],
    ['Henry Administration Building', 'Henry Administration', 'Henry Admin', 'Henry Admin Building',
      'Henry Admin Bldg', 'HAB', 'David D Henry Administration Building', 'David Dodds Henry Administration Building'],
  ] },
  { label: 'Hidden gem', points: 100, buildings: [
    ['Harker Hall', 'Harker'],
    ['Chemistry Annex', 'Chem Annex', 'Chemistry Annex Building'],
    ['Literatures, Cultures & Linguistics Building', 'LCLB', 'LCL', 'FLB',
      'Foreign Languages Building', 'Foreign Language Building', 'Foreign Languages',
      'Literatures Cultures and Linguistics', 'Literatures Cultures Linguistics Building'],
  ] },
];

function normalize(text) {
  return text.toLowerCase().trim().replace(/^the\s+/, '')
    .replaceAll('&', 'and').replace(/[\s.,’'\-]/g, '');
}

const answers = new Map();
for (const { buildings, label, points } of tiers) {
  for (const names of buildings) {
    for (const name of names) {
      const key = normalize(name);
      if (!key || answers.has(key)) throw new Error('Invalid alias: ' + name);
      answers.set(key, { name: names[0], label, points });
    }
  }
}

const duration = 25;
function createRound(start) {
  const deadline = start + duration * 1000;
  let result;
  function remaining(now) {
    return Math.max(0, Math.ceil((deadline - now) / 1000));
  }
  function submit(text, now) {
    if (result) return result;
    if (!remaining(now)) {
      result = { name: 'Time’s up!', label: 'Out of time', points: 0 };
    } else if (text.trim()) {
      result = answers.get(normalize(text)) ??
        { name: text.trim(), label: 'Unrecognized answer', points: 0 };
    }
    return result;
  }
  return { remaining, submit };
}

// Keep the browser version usable from file:// without a bundler.
if (typeof module !== 'undefined') module.exports = { createRound, tiers };
