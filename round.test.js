const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRound, bank, scorecard, typoSize } = require('./round.js');

test('every canonical answer and alias returns its assigned score', () => {
  assert.equal(bank.length, 7);
  bank.forEach(({ groups }, index) => {
    assert.equal(groups.length, 4);
    groups.forEach((rows, tier) => {
      assert.ok(rows.length);
      for (const names of rows) {
        for (const text of names) {
          const result = createRound(0, index).submit(text, 123);
          assert.equal(result.name, names[0]);
          assert.equal(result.points, 25 * (tier + 1));
        }
      }
    });
  });
});

test('spacing, case, punctuation and former names work across tiers', () => {
  for (const [text, points] of [
    [' The  illini UNION ', 25], ['Noyes LAB.', 50], ['N.H.B.', 75],
    ['F.L.B.', 100], ['Literatures, Cultures and Linguistics Building', 100],
  ]) assert.equal(createRound(0).submit(text, 100).points, points);
});

test('misses leave the deadline unchanged and allow a correct retry', () => {
  const round = createRound(0);
  assert.equal(round.submit('   ', 200), undefined);
  assert.equal(round.submit('Illini Union Bookstore', 300), undefined);
  assert.equal(round.submit('Nope', 24000), undefined);
  assert.equal(round.remaining(24000), 1);
  assert.equal(round.submit('Union', 24999).points, 25);
});

test('nearby typos suggest a spelling and require confirmation', () => {
  const round = createRound(0);
  for (const typo of ['foelinger', 'foeinger', 'foelligner', 'foellxxinger']) {
    assert.equal(round.suggest(typo), 'Foellinger');
    assert.equal(round.submit(typo, 8000), undefined);
  }
  assert.equal(round.submit(round.suggest('foelinger'), 9000).name, 'Foellinger Auditorium');
});

test('a suggestion can be ignored or expire', () => {
  const round = createRound(0);
  assert.equal(round.suggest('foelinger'), 'Foellinger');
  assert.equal(round.suggest('Chem Annex'), undefined);
  assert.equal(round.submit('Chem Annex', 24000).name, 'Chemistry Annex');
  const late = createRound(0);
  assert.equal(late.submit('foelinger', 24900), undefined);
  assert.equal(late.submit(late.suggest('foelinger'), 25000).points, 0);
});

test('scattered errors and unrelated guesses never suggest or score', () => {
  assert.ok(typoSize('morbis', 'zorbas') > 2);
  assert.ok(typoSize('ragilos', 'manolos') > 2);
  const round = createRound(0, 1);
  for (const guess of ['morbis', 'ragilos', 'foelinger']) {
    assert.equal(round.suggest(guess), undefined);
    assert.equal(round.submit(guess, 3000), undefined);
  }
  assert.equal(round.submit('Zorbas', 4000).points, 100);
});

test('a last-millisecond answer survives a later timeout tick', () => {
  const round = createRound(500);
  assert.equal(round.remaining(500), 25);
  assert.equal(round.remaining(25499), 1);
  assert.equal(round.submit('Harker', 25499).points, 100);
  assert.equal(round.submit('', 25500).points, 100);
});

test('a tick or submission at or after the deadline times out', () => {
  for (const time of [25500, 30000]) {
    for (const text of ['', 'Union']) {
      const round = createRound(500);
      assert.equal(round.remaining(time), 0);
      assert.equal(round.submit(text, time).label, 'Out of time');
      assert.equal(round.submit('Harker', time + 1).points, 0);
    }
  }
});


function play(guesses) {
  return guesses.map((text, i) => {
    const start = i * 60000;
    const round = createRound(start, i);
    assert.equal(round.remaining(start), 25);
    return round.submit(text, start + 1000) ?? round.submit('', start + 25000);
  });
}

test('category-specific aliases, miss, timeout and spoiler-free scorecard', () => {
  const results = play(['Harker', 'Canes', 'I.S.R.', 'Harker', '', 'cs + econ', 'KCPA']);
  assert.deepEqual(results.map(r => r.points), [100, 50, 25, 0, 0, 75, 50]);
  const card = scorecard(results);
  assert.equal(card.total, 300);
  assert.equal(card.text.split('\n').length, 8);
  assert.match(card.text, /300\/700/);
  assert.doesNotMatch(card.text, /Harker|Raising|Krannert|Economics/);
});

test('perfect score and an independent zero-score game', () => {
  const guesses = ['FLB', 'Zorbas', 'Carr', 'XC', 'Eternal Flame', 'Agronomy', 'Busey Woods'];
  assert.equal(scorecard(play(guesses)).total, 700);
  assert.equal(scorecard(play(Array(7).fill(''))).total, 0);
});


test('qualifying a sport with a team preserves its rarity', () => {
  const guess = text => createRound(0, 3).submit(text, 100);
  assert.deepEqual(guess("women's basketball"), guess('Basketball'));
  assert.deepEqual(guess("men's golf"), guess('Golf'));
  assert.equal(guess("men's soccer"), undefined);
});
