// Settings the team changes without touching game code.
window.GAME_CONFIG = {
  // Where answer reports and prompt ideas are sent. Paste the Google Apps Script
  // web-app URL here (see scripts/feedback_apps_script.gs). While empty, reports stay
  // on the player's device and the results screen offers to copy them.
  feedbackUrl: 'https://script.google.com/macros/s/AKfycbw27SJLcrLz8D9vIbt0P-FAO5aBkpIllxAXcQs_dpbih9FrSp-9OASPJ_-Cs0hhRHA/exec',
  // Sent with every report so we know which answer lists a player was looking at.
  build: 'playtest-2026-12-22',
}
