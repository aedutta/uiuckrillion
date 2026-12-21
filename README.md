# UIUC Krillion

An unofficial UIUC trivia game with one playable practice round. Open `index.html` in a modern browser. All assets are local and there is no package install or build step.

For local development with Python 3, run this from the checkout and visit http://127.0.0.1:8000/.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Main Quad round

Select **Start round** to reveal the prompt and start 25 seconds. Submit one building with Enter or **Submit answer**. The timer continues in menus. Only submitted answers count. **Play again** starts a fresh attempt at the same question.

We use the 13 buildings in the [Main Quad listing](https://en.wikipedia.org/wiki/Campus_of_the_University_of_Illinois_Urbana-Champaign#Main_Quad), including corners and excluding monuments. See also the [Quad Day map](https://studentengagement.illinois.edu/quadday/maps). Both [FLB and LCLB](https://slcl.illinois.edu/news/2023-03-23t160809/foreign-languages-building-renamed-literatures-cultures-linguistics-building) count. Matching ignores case, spacing, common punctuation and a leading “the”. Only listed variants count.

| Estimated rarity | Points | Buildings |
| --- | ---: | --- |
| Campus classic | 25 | Illini Union, Foellinger |
| Quad regular | 50 | Altgeld, Lincoln, English, Noyes |
| Campus insider | 75 | Gregory, Davenport, Natural History, Henry Administration |
| Hidden gem | 100 | Harker, Chemistry Annex, Literatures, Cultures & Linguistics |

Timeouts and unrecognized guesses score zero. These tiers are editorial estimates. The leaderboard is fictional. Scores are local to the current attempt. No backend, tracking, ads or accounts.

## Design notes

The fun is comparing different correct answers to the same question. [Berkrillion](https://everydaypuzzles.org/games/berkrillion/) ties progress to a Berkeley landmark and includes campus sponsor promotions. [Woxbrillion](https://theboar.org/2026/12/students-launch-warwick-themed-version-of-viral-quiz-game-krillion/) uses Warwick slang for tiers. [Classic City Daily](https://classiccitydaily.com/about) mixes Athens and UGA topics. For Illinois, the original artwork brings together Altgeld, Foellinger and a Quad squirrel. Keep any future sponsorship clearly labeled and outside the timed question.

## Editing and checks

- Edit the names, aliases and tiers in `round.js`. The page uses `index.html`, `style.css` and `game.js`.
- Original pixel artwork lives in `assets/`. Jersey 10 is bundled under the [SIL Open Font License](assets/OFL.txt).
- With Node 20+ run `node --test`, `node --check round.js` and `node --check game.js`. No build or linter is configured.
- On desktop and mobile try a nickname, a wrong answer, an unanswered round and a replay.

## Next playtest

Ask each teammate to collect five independent first guesses without showing the list. Record exact spellings, rejected guesses and which buildings repeat. Resolve boundary disputes and adjust tiers before adding prompts.
