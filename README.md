# UIUC Krillion

An unofficial UIUC trivia UI prototype. Open `index.html` in a modern browser. All assets are local and there is no package install or build step.

For local development with Python 3, run this from the checkout and visit http://127.0.0.1:8000/.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Preview

Type a building name and press Enter or **Preview result**. Every nonblank entry gets the same example score. **Try again** clears the field. **How to play** explains the proposed format and **Leaderboard** shows fictional players.

The working title, seven daily prompts, 25 seconds per prompt and rarity scoring are proposals. Only one screen is mocked up. The clock stays paused. There is no answer matching, actual scoring, daily rotation, storage, authentication, backend, analytics or advertising.

## Design notes

The fun is comparing different correct answers to the same question. [Berkrillion](https://everydaypuzzles.org/games/berkrillion/) ties progress to a Berkeley landmark and includes campus sponsor promotions. [Woxbrillion](https://theboar.org/2026/12/students-launch-warwick-themed-version-of-viral-quiz-game-krillion/) uses Warwick slang for tiers. [Classic City Daily](https://classiccitydaily.com/about) mixes Athens and UGA topics. For Illinois, the original artwork brings together Altgeld, Foellinger and a Quad squirrel. Keep any future sponsorship clearly labeled and outside the timed question.

## Editing and checks

- Edit the sample content and native dialogs in `index.html`, responsive layout in `style.css`, and temporary transitions in `preview.js`.
- Original pixel artwork lives in `assets/`. Jersey 10 is bundled under the [SIL Open Font License](assets/OFL.txt).
- Run `node --check preview.js` with Node.js for syntax. No lint or automated test suite is configured.
- On desktop and a narrow phone, check empty input, answer preview, reset focus, and opening and dismissing both dialogs.

## Next steps

1. Each teammate writes two campus prompts with acceptable names, aliases and proposed rarity tiers. Swap lists and answer blind.
2. Agree on one question with an unambiguous answer set. Test it with a few students and revise disputed examples.
3. Build that one playable round with local data and tests for aliases, invalid answers and timeout before expanding to a daily set.
