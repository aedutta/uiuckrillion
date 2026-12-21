const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRound, tiers } = require('./round.js');

test('all 13 buildings and their aliases return the canonical result', () => {
  const names = new Set();
  for (const { label, points, buildings } of tiers) {
    for (const [name, ...aliases] of buildings) {
      names.add(name);
      for (const text of [name, ...aliases]) {
        assert.deepEqual(createRound(0).submit(text, 123), { name, label, points });
      }
    }
  }
  assert.equal(names.size, 13);
});

test('spacing, case, punctuation and former names work across tiers', () => {
  for (const [text, points] of [
    [' The  illini UNION ', 25], ['Noyes LAB.', 50], ['N.H.B.', 75],
    ['F.L.B.', 100], ['Literatures, Cultures and Linguistics Building', 100],
  ]) assert.equal(createRound(0).submit(text, 100).points, points);
});

test('blanks leave the round open and an incorrect guess locks it', () => {
  const round = createRound(0);
  assert.equal(round.submit('   ', 200), undefined);
  const miss = round.submit('Illini Union Bookstore', 300);
  assert.equal(miss.points, 0);
  assert.equal(round.submit('Union', 400), miss);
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
