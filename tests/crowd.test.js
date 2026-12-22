const test = require('node:test')
const assert = require('node:assert')
const { crowdTier, share, tierOfShare, PRIOR_SHARE } = require('../crowd.js')

test('each starting tier maps back to itself with no data', () => {
  for (const t of ['plankton', 'schooler', 'rare', 'deep_cut']) assert.strictEqual(tierOfShare(share(t, 0, 0)), t)
  assert.strictEqual(tierOfShare(PRIOR_SHARE.krillion), 'deep_cut')
})

test('too few players keeps the file tiers', () => {
  assert.strictEqual(crowdTier('KAMS', 'plankton', false, { n: 12, a: { KAMS: 0 } }), null)
  assert.strictEqual(crowdTier('KAMS', 'plankton', false, undefined), null)
})

test('a popular "deep cut" climbs, an unpopular "plankton" sinks', () => {
  const stats = { n: 300, a: { 'Tumble Inn': 60, KAMS: 2 } }
  assert.strictEqual(crowdTier('Tumble Inn', 'deep_cut', false, stats).tier, 'plankton')
  assert.strictEqual(crowdTier('KAMS', 'plankton', false, stats).tier, 'rare')   // the prior still slows the fall
  assert.strictEqual(crowdTier('KAMS', 'plankton', false, { n: 1000, a: { KAMS: 2 } }).tier, 'deep_cut')
})

test('the gem stays Illini until players find it often', () => {
  assert.strictEqual(crowdTier('El Oasis', 'krillion', true, { n: 200, a: { 'El Oasis': 3 } }).tier, 'krillion')
  assert.notStrictEqual(crowdTier('El Oasis', 'krillion', true, { n: 200, a: { 'El Oasis': 20 } }).tier, 'krillion')
})

test('crowd tiers never award Illini to a non-gem answer', () => {
  const r = crowdTier('X', 'krillion', false, { n: 500, a: {} })
  assert.strictEqual(r.tier, 'deep_cut')
})
