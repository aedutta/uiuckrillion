-- How many players open "What everyone said" (the Yesterday's Field panel), per day it was opened, and from where.
-- Paste into the D1 console (Cloudflare dashboard > D1 > cornillion > Console). Times are UTC; a game day starts
-- at 15:00 UTC (9 am Central), so "opened" uses the game day: the UTC time shifted back 15 hours.
SELECT date((received / 1000) - 15 * 3600, 'unixepoch') AS opened,
       src,
       COUNT(DISTINCT player) AS players,
       COUNT(*) AS opens
FROM views
WHERE what = 'said'
GROUP BY opened, src
ORDER BY opened DESC, src;

-- The same day's players, for comparison: everyone who finished that day's Field.
-- SELECT day, COUNT(*) AS players FROM games WHERE mode = 'daily' GROUP BY day ORDER BY day DESC;
