const bank = typeof module !== 'undefined' ? require('./questions.js') : questions;
const labels = ['Campus classic', 'Quad regular', 'Campus insider', 'Hidden gem'];

function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
    .replace(/^the\s+/, '').replaceAll('&', 'and').replace(/([a-z])\s*\+\s*(?=[a-z])/g, '$1and')
    .replace(/[\s.,’'–-]/g, '');
}

const answerMaps = bank.map(({ groups }) => {
  const answers = new Map();
  groups.forEach((rows, tier) => {
    for (const names of rows) {
      for (const name of names) {
        const key = normalize(name);
        if (!key || answers.has(key)) throw new Error('Invalid alias: ' + name);
        answers.set(key, { name: names[0], label: labels[tier], points: (tier + 1) * 25 });
      }
    }
  });
  return answers;
});

const duration = 25;
function createRound(start, index = 0) {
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
      result = answerMaps[index].get(normalize(text)) ??
        { name: text.trim(), label: 'Unrecognized answer', points: 0 };
    }
    return result;
  }
  return { remaining, submit };
}


function scorecard(results) {
  const total = results.reduce((sum, result) => sum + result.points, 0);
  const rows = results.map(({ points }, i) => {
    const blocks = points / 25;
    const bar = '🟧'.repeat(blocks) + '⬜'.repeat(4 - blocks);
    return bar + ' ' + bank[i].category + ' · ' + points;
  });
  return { total, text: ['UIUC Krillion · ' + total + '/700', ...rows].join('\n') };
}

if (typeof module !== 'undefined') module.exports = { createRound, scorecard, bank };
