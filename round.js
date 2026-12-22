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
        const score = { name: names[0], label: labels[tier], points: (tier + 1) * 25 };
        answers.set(key, { spelling: name, score });
      }
    }
  });
  return answers;
});

// Strip matching ends. The entire difference must fit in one short block.
function typoSize(a, b) {
  const length = Math.min(a.length, b.length);
  let left = 0;
  while (left < length && a[left] === b[left]) left++;
  let right = 0;
  while (right < length - left && a.at(-1 - right) === b.at(-1 - right)) right++;
  return Math.max(a.length, b.length) - left - right;
}

function suggest(text, answers) {
  const guess = normalize(text);
  if (guess.length < 3 || answers.has(guess)) return;
  let best = 3;
  let match;
  let tied = false;
  for (const [key, candidate] of answers) {
    // Avoid turning short initials into hints for unrelated guesses.
    if (key.length < 4 || Math.abs(key.length - guess.length) > 2) continue;
    const size = typoSize(guess, key);
    if (size > 2 || size > best || (size === 2 && key.length < 5)) continue;
    if (size < best) {
      best = size;
      match = candidate;
      tied = false;
    } else if (candidate.score.name !== match.score.name) {
      tied = true;
    }
  }
  return tied ? undefined : match?.spelling;
}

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
      result = answerMaps[index].get(normalize(text))?.score;
    }
    return result;
  }
  return { remaining, submit, suggest: text => suggest(text, answerMaps[index]) };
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

if (typeof module !== 'undefined') module.exports = { createRound, scorecard, bank, typoSize };
