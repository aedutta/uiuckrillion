# UIUC Krillion

An unofficial UIUC trivia game with seven fixed questions. Open `index.html` in a modern browser. All assets are local and there is no package install or build step.

For local development with Python 3, run this from the checkout and visit http://127.0.0.1:8000/.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Play

Select **Start game**. Each question gives you 25 seconds. Submit with Enter or **Submit answer**. Wrong guesses leave the original countdown running. Keep trying until a correct answer or timeout. Menus do not pause the clock. Press **Next question** for a fresh timer.

Select **Did you mean** to submit a suggested spelling or ignore it and keep typing. Suggestions require a single contiguous block of up to two changed, extra or missing characters, including adjacent swaps. Short initials require exact matches. Ties between different answers are suppressed.

After question seven, choose **See scorecard** for a total out of 700 and the category breakdown. **Copy results** copies spoiler-free text or displays it for manual copying. **Save card** downloads a PNG. Neither shares anything automatically. **Play again** resets the score and starts the same set.

## Question scope

The lists are curated and incomplete. Rejected guesses can be valid, especially for open-ended categories. The prompts use these references.

- [Green Street restaurants](https://dailyillini.com/infobox/green-street-food-options/) include former locations such as [Zorba’s](https://dailyillini.com/news-stories/2020/05/06/campus-restaurant-zorbas-closes-permanently/).
- [University Housing](https://housing.illinois.edu/living-communities/halls/undergraduate) includes individual undergraduate halls and complexes. Private housing is excluded.
- [Illini sports](https://fightingillini.com/) cover NCAA varsity sports. Men's and women's teams in a shared sport earn the same score.
- [Student life](https://www.admissions.illinois.edu/student-life/) inspired the traditions, chants and annual events.
- Majors draw on the [undergraduate catalog](https://catalog.illinois.edu/degree-programs/undergraduate_index/).
- Landmarks include campus and off-campus sites in [Champaign](https://experiencecu.org/trip-planning/our-communities/champaign) and [Urbana](https://experiencecu.org/trip-planning/our-communities/urbana).

### Main Quad and scoring example

We use the 13 buildings in the [Main Quad listing](https://en.wikipedia.org/wiki/Campus_of_the_University_of_Illinois_Urbana-Champaign#Main_Quad), including corners and excluding monuments. See also the [Quad Day map](https://studentengagement.illinois.edu/quadday/maps). Both [FLB and LCLB](https://slcl.illinois.edu/news/2023-03-23t160809/foreign-languages-building-renamed-literatures-cultures-linguistics-building) count. Matching ignores case, spacing, common punctuation and a leading “the”. Only listed variants count.

| Estimated rarity | Points | Buildings |
| --- | ---: | --- |
| Campus classic | 25 | Illini Union, Foellinger |
| Quad regular | 50 | Altgeld, Lincoln, English, Noyes |
| Campus insider | 75 | Gregory, Davenport, Natural History, Henry Administration |
| Hidden gem | 100 | Harker, Chemistry Annex, Literatures, Cultures & Linguistics |

Timeouts score zero. These tiers are editorial estimates. The leaderboard is fictional. Scores are local to the current attempt. No backend, tracking, ads or accounts.

## Design notes

The fun is comparing different correct answers to the same question. [Berkrillion](https://everydaypuzzles.org/games/berkrillion/) ties progress to a Berkeley landmark and includes campus sponsor promotions. [Woxbrillion](https://theboar.org/2026/12/students-launch-warwick-themed-version-of-viral-quiz-game-krillion/) uses Warwick slang for tiers. [Classic City Daily](https://classiccitydaily.com/about) mixes Athens and UGA topics. For Illinois, the original artwork brings together Altgeld, Foellinger and a Quad squirrel. Keep any future sponsorship clearly labeled and outside the timed question.

## Editing and checks

- Edit prompts and answer groups in `questions.js`. Each row starts with the displayed answer followed by aliases. The four groups award 25 through 100 points in ascending order. `round.js` handles matching, deadlines and totals. The page uses `index.html`, `style.css` and `game.js`.
- Original pixel artwork lives in `assets/`. Jersey 10 is bundled under the [SIL Open Font License](assets/OFL.txt).
- With Node 20+ run `node --test`, `node --check questions.js`, `node --check round.js` and `node --check game.js`. No build or linter is configured.
- On desktop and mobile try a nickname, a wrong answer, an unanswered round and a replay.

## Next playtest

Ask each teammate to collect five first playthroughs without showing the lists. Record exact spellings, rejected guesses and which answers repeat. Resolve boundary disputes and adjust tiers before adding prompts.
