// Crowd rarity: re-tier answers from what beta players actually type.
//
// The sheet's web app serves, per prompt, how many distinct players gave a matched answer (n) and how many
// of them gave each answer. An answer's share of players decides its tier, the way Krillion ranks answers.
// The pipeline's tier is the starting guess: it counts as PRIOR_PLAYERS imaginary players, so a handful
// of games can't swing a tier, and real data takes over as players pile up.
;(function (root) {
  // Share of players each starting tier stands for, and the share needed to be in each tier.
  const PRIOR_SHARE = { plankton: 0.20, schooler: 0.07, rare: 0.025, deep_cut: 0.008, krillion: 0.003 }
  const CUTOFFS = [['plankton', 0.12], ['schooler', 0.04], ['rare', 0.014]]  // below the last one: deep_cut
  const PRIOR_PLAYERS = 40
  const MIN_PLAYERS = 40      // fewer players than this on a prompt: keep the pipeline's tiers
  const GEM_LOSES_AT = 0.04   // the gem stops being Illini once this share of players finds it

  function share(prior, count, n) {
    const p = PRIOR_SHARE[prior] != null ? PRIOR_SHARE[prior] : PRIOR_SHARE.rare
    return (count + PRIOR_PLAYERS * p) / (n + PRIOR_PLAYERS)
  }
  function tierOfShare(x) {
    for (const [tier, min] of CUTOFFS) if (x >= min) return tier
    return 'deep_cut'
  }

  // stats: { n, a: { answerName: count } } for one prompt, or undefined.
  // Returns { tier, share, n } when crowd data decides, or null to keep the file's tier.
  function crowdTier(answerName, priorTier, isGem, stats) {
    if (!stats || !(stats.n >= MIN_PLAYERS)) return null
    const count = (stats.a && stats.a[answerName]) || 0
    const x = share(isGem ? 'krillion' : priorTier, count, stats.n)
    if (isGem && x < GEM_LOSES_AT) return { tier: 'krillion', share: count / stats.n, n: stats.n }
    return { tier: tierOfShare(x), share: count / stats.n, n: stats.n }
  }

  const api = { crowdTier, share, tierOfShare, PRIOR_SHARE, MIN_PLAYERS }
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.KrillionCrowd = api
})(typeof window !== 'undefined' ? window : globalThis)
