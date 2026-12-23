# UIUC Cornion

An unofficial UIUC trivia game (formerly "UIUC Krillion"; the repo, URL and data keys keep that name), live at https://uiuckrillion.pages.dev/ (Cloudflare Pages; every push to `main` deploys automatically). All assets are local and there is no package install or build step.

For local development with Python 3, run this from the checkout and visit http://127.0.0.1:8000/.

```sh
python scripts/serve.py 8000
```

On localhost the game sends nothing to the team sheet (it still reads the leaderboard and crowd stats), so test games don't count. Add `?send=1` to send anyway, or `?day=2026-12-25` to pretend it is another day (localhost only), for example to preview launch day.

## How it plays

Press **Begin** to play seven prompts, 25 seconds each. With `daily: false` in `config.js`, every game draws seven random prompts. With `daily: true`, everyone gets the same numbered set each day, with a new one at midnight Central, a calendar of past days that can be replayed, and a share card (`UIUC Cornion #N 🌽`, score, emoji grid). Each day's prompts come from `prompts/schedule.json`, so adding or removing prompts never changes a day players have already seen. Daily mode starts on the `launch` date in `config.js` (December 25, 2026), which is field #1; before that date the game stays in random mode, so it can be deployed early. After the daily game, players can practice with random prompts. Only the first play of each day's field counts toward rank and the leaderboard; practice games and replays don't. Answers are matched with typo tolerance (`matcher.js`); when a guess is not an exact name or alias (a typo fix or a filled-in name), the game puts the answer it found in the input box and the player presses Enter again to plant it, or edits it. Each answer grows a cornstalk, and rarer answers grow taller, past the Alma Mater (13 ft) and the Altgeld bell tower (132 ft). Tiers: Popcorn 10, Knee-High 30, Sky-High 60, Bell Tower 85. Each prompt's one gem answer scores Cornion, 100. (The data files keep the tier keys `plankton`, `schooler`, `rare`, `deep_cut` and `krillion`.) Unrecognized guesses can be retried until time runs out. The results screen shows the seven stalks as a cornfield, each captioned with the player's answer (the prompt is in the tooltip and Round details), and can copy a share grid. Add `?prompt=bars` to play one prompt.

From December 1 to January 6 (Central time) the **Christmas edition** turns on: a snowy Quad (day and night), falling snow, string lights on the game card, a Santa hat for the squirrel and a holiday tagline. Add `?season=christmas` to preview it any time of year, or `?season=off` to turn it off. The snowy art comes from `python scripts/make_snow_art.py`.

Sounds are synthesized in `sound.js` with Web Audio; there are no audio files. The speaker button mutes them, and the choice is remembered on that device.

There are no accounts or advertising. The **Leaderboard** ranks players by their average over their last 10 daily games (3 to place), computed by the sheet's web app. It starts fresh at launch: only daily games the sheet receives from midnight Central on December 25, 2026 count (`LEADERBOARD_FROM` in `scripts/feedback_apps_script.gs`), and each player's own rank drops pre-launch scores once on launch day.

## Logging

The game logs anonymously to the Google Sheet in `config.js`. Each round becomes a row in **plays**: every guess, the final answer, its tier and time taken. These rows are the data for re-tiering answers by how often people really give them, and the rejected guesses in **guesses** show which answers the lists are missing. Each finished game becomes a row in **games**. Players are identified only by a random id stored in their browser. The sheet counts only rows whose `build` starts with `beta` (see `COUNT_BUILD_PREFIX` in `scripts/feedback_apps_script.gs`); that is an internal label, not shown to players.

After a round, players can report a match they didn't mean. **Suggest a question** sends new prompt ideas. To collect these in a Google Sheet, follow the setup steps at the top of `scripts/feedback_apps_script.gs` and paste the web-app URL into `config.js` as `feedbackUrl`. Until then, reports stay in the player's browser. Reports contain only the prompt, the typed text, the matched answer, a build label and a timestamp.

## Design notes

The fun is comparing different correct answers to the same question. [Berkrillion](https://everydaypuzzles.org/games/berkrillion/) ties progress to a Berkeley landmark and includes campus sponsor promotions. [Woxbrillion](https://theboar.org/2026/12/students-launch-warwick-themed-version-of-viral-quiz-game-krillion/) uses Warwick slang for tiers. [Classic City Daily](https://classiccitydaily.com/about) mixes Athens and UGA topics. For Illinois, the original artwork brings together Altgeld, Foellinger and a Quad squirrel. Keep any future sponsorship clearly labeled and outside the timed question.

## Editing and checks

- Markup and dialogs live in `index.html`, layout in `style.css`, the game loop in `game.js`, answer matching in `matcher.js`, sounds in `sound.js` and team settings in `config.js`.
- Each prompt is a JSON file in `prompts/` and must be listed in `prompts/manifest.json`. `scripts/build_classes.py` regenerates `prompts/classes.json`.
- After adding or removing a prompt, run `node scripts/schedule.js` to plan the daily fields again. It keeps every day through tomorrow (Central) as it is and re-plans later days, about 4 months ahead. New prompts are scheduled first. The tests fail when the schedule has under two weeks left or leaves out a prompt.
- Original pixel artwork lives in `assets/`. The Illini Union (its Quad side) is painted into the middle by `python scripts/add_union_art.py`, run on the original art; then rerun the night and snow scripts. Dark mode uses `assets/quad-night.png`, generated from `quad.png` by `python scripts/make_night_art.py`; rerun it after editing the day art. Titles use Jersey 10 ([SIL Open Font License](assets/OFL.txt)); body text uses VT323, the same font Krillion uses ([SIL Open Font License](assets/OFL-VT323.txt)), scaled up with `size-adjust` in `style.css`.
- Run `node --test tests/*.test.js` for matcher tests and `node scripts/eval_matcher.js` for the typo stress test across every prompt.
- Matching notes for list editors. An answer also accepts the aliases its same-named twins have on other lists (`shareAliases` in `matcher.js`); turn that off for a list with `"share_aliases": false` or for one answer with `"share": false` when the same name means different things (varsity vs intramural Basketball). A list can add its own filler words with `"match": {"filler": ["east", "west"]}`. Names in a list's `excluded.out_of_scope` / `excluded.rejected` are turned down outright instead of becoming a "did you mean" for a lookalike. Kind words (hall, building, center, house, inn) must agree: "Lincoln Hall" will not fill in to Lincoln Avenue.
- On desktop and a narrow phone, play a full game: typo matching, the "did you mean" choices, timeout, results, and both dialogs.

## Next steps

1. Each teammate writes two campus prompts with acceptable names, aliases and proposed rarity tiers. Swap lists and answer blind.
2. Agree on one question with an unambiguous answer set. Test it with a few students and revise disputed examples.
3. Build that one playable round with local data and tests for aliases, invalid answers and timeout before expanding to a daily set.
