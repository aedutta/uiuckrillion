// Settings the team changes without touching game code.
window.GAME_CONFIG = {
  // Where answer reports and prompt ideas are sent. Paste the Google Apps Script
  // web-app URL here (see scripts/feedback_apps_script.gs). While empty, nothing is logged and
  // reports stay on the player's device.
  feedbackUrl: 'https://script.google.com/macros/s/AKfycbw27SJLcrLz8D9vIbt0P-FAO5aBkpIllxAXcQs_dpbih9FrSp-9OASPJ_-Cs0hhRHA/exec',
  // Sent with every report so we know which answer lists a player was looking at.
  // The sheet's leaderboard and crowd stats count only builds starting with "beta", so playtest rows
  // from before launch are kept but ignored.
  build: 'beta-2026-12-24b',
  // true: everyone gets the same 5 prompts each day, with a #number, share text and a calendar of past days.
  // false: every game draws 5 random prompts from the whole bank.
  daily: true,
  // Daily mode starts on this date (Central time): it is field #1, and the first day the calendar offers.
  // Before it, the game stays in random mode. Rerun `node scripts/schedule.js` after changing it.
  launch: '2026-12-25',
}

// Local dev (scripts/serve.py on localhost): still read the live leaderboard and crowd stats, but send nothing
// to the sheet, so test games don't count toward them. Reports queue on the device instead. Add ?send=1 to send anyway.
// Also local only: ?day=YYYY-MM-DD pretends it is that day (Central), to preview launch day or any scheduled field,
// and ?mock=1 fills the daily leaderboard and score curve with made-up players (results.js mockLeaders).
;(function (cfg) {
  var h = location.hostname
  var local = h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.localhost$/.test(h)
  cfg.local = local
  cfg.send = !local || new URLSearchParams(location.search).get('send') === '1'
  if (!cfg.send) console.info('Local dev: plays and reports are not sent to the sheet (add ?send=1 to send).')
})(window.GAME_CONFIG)
