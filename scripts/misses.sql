-- The day's most common guesses that didn't count, per prompt: the best source of missed answers and nicknames.
-- Run in the D1 console (Cloudflare dashboard > D1 > the game's database > Console). Change the day first.
-- result: none = not on the list, held = on the "left it off" list, ambiguous = matched more than one answer,
-- unsent = typed but time ran out. Only guesses at least 3 different players typed.
SELECT r.prompt_key,
       lower(trim(json_extract(g.value, '$.guess'))) AS guess,
       json_extract(g.value, '$.result') AS result,
       count(*) AS times,
       count(DISTINCT r.player) AS players
FROM rounds r, json_each(r.guesses) g
WHERE r.day = '2026-12-25' AND r.mode = 'daily'
  AND json_extract(g.value, '$.result') IN ('none', 'held', 'ambiguous', 'unsent')
GROUP BY 1, 2, 3
HAVING players >= 3
ORDER BY r.prompt_key, players DESC
LIMIT 500;
