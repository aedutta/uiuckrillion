// Leaderboard name filter (names.js), and its copy in the Apps Script.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { blocked } = require('../names.js')

const BAD = [
  // plain, stretched, spaced, dotted, number-for-letter
  'fuck', 'fuuuuck', 'F U C K', 'f.u.c.k', 'FuckBoy', 'MoFuckin', 'phuck', 'fvck', 'fuk', 'fkn', 'motherfucker',
  'shit', 'sh1t', 'sh!t', '5h1t', '$hit', 's h i t', 'bullshit', 'HolyShit', 'shithead', 'BigShit',
  'bitch', 'b1tch', 'B!tch', 'cunt', 'kunt', 'twat', 'wanker', 'douchebag', 'bastard', 'asshole', 'a55hole',
  'ass', 'Eat My Ass', 'jackass', 'dumbass', 'prick', 'crap', 'piss', 'bollocks',
  // sexual
  'dick', 'Dick', 'd!ck', 'BigDick', 'bigdick69', 'Big D1ck', 'B I G D I C K', 'lilDick', 'DickLicker', 'dick head',
  'cock', 'c0ck', 'cOcK', 'suckmycock', 'cocksucker', 'mananlikecock', 'MananLikeCock', 'manan_likes_cock',
  'manan likes cock lol', 'manancock', 'loves cocks', 'iliketits', 'lovesdick', 'i like dick', 'ridesdick',
  // a team member's name, at their request
  'Manan', 'MANAN', 'm4n4n', 'M a n a n', 'm.a.n.a.n', 'xManan69', 'iLoveManan', 'Maaanan', 'Man An', 'Ma Nan', 'I hate manan', 'cum', 'cumlover', 'sex', 's3x', 'Sexy Sam', 'sexgod',
  'ilovesex', 'i love sex', 'pussy', 'pu55y', 'porn', 'PornHub', 'tits', 'titty', 'boobs', 'b00bs', 'anal', 'an4l',
  'penis', 'pen1s', 'Mr Penis', 'vagina', 'dildo', 'jizz', 'blowjob', 'whore', 'slut', 'sluttt', 'hoe', 'hoes', 'thot',
  'milf', 'hentai', 'onlyfans', 'skank', 'horny', 'IAmHorny', 'nude', 'naked', 'semen', 'ballsack', 'buttplug', 'xxx',
  // violence and abuse
  'rape', 'Rape', 'r4pe', 'r a p e', 'raped', 'rapist', 'pedo', 'pedophile', 'molester', 'kys', 'KillYourself',
  // slurs
  'n1gga', 'niggggger', 'N i g g a', 'n!gg', 'faggot', 'fag', 'Fags', 'retarded', 'kike', 'chink', 'spic', 'negro',
  'beaner', 'coon', 'paki', 'tranny', 'dyke', 'raghead', 'wetback',
  // hate
  'nazi', 'Nazis', 'Hitler', 'HeilHitler', 'siegheil', 'kkk', 'WhitePower', '1488', '14 88',
]
const OK = [
  'Grainger Ghost', 'Alma', 'Chief', 'Illini 4ever', 'Big Ten', 'Lil Illini', 'Mr Illini', 'The Quad', 'Hot Dog',
  'Coffee Lover', 'Corn King', 'Spice Girl', 'Squirrel69', 'Grainger88', 'Sam 2026', 'Kit 7', 'Penne Lane',
  // real names and words that contain a blocked spelling
  'Dickens', 'Dickinson', 'Dickson', 'Hancock', 'Peacock', 'Hitchcock', 'Cockburn', 'Cocker', 'Cassidy', 'Cassandra',
  'Class Clown', 'Bass Player', 'Thomas', 'Lassie', 'Glassman', 'Assassin', 'Grass', 'Arsenal', 'Harshit', 'Rakshit',
  'Akshit', 'Ishita', 'Shital', 'Kshitij', 'Shiitake', 'Mishit', 'Fukuda', 'Fukushima', 'Fuqua', 'Scunthorpe',
  'Analyst', 'Annalise', 'Therapist', 'Grape Ape', 'Drape', 'Scraping', 'Essex', 'Sussex', 'Sexton', 'Cumming',
  'Scum', 'Titus', 'Titan', 'Petit', 'Shoe', 'Pedro', 'Montenegro', 'Raccoon', 'Spicy', 'Pakistan', 'Nazir', 'Heilman',
  'Niger', 'Nigeria', 'Hannah', 'Shivani', 'Kumar', 'Roman Anderson', 'Herman Ansari', 'RomanAndrews', 'Manny', 'Annan',
  // -cock names and words, and lookalikes of "likes ..." that are fine
  'Babcock', 'Woodcock', 'Glasscock', 'Adcock', 'Grainger Hancock', 'Alice Peacock', 'shuttlecock', 'Gamecocks',
  'cocktail', 'Cocky', 'Cockrell', 'Like Titan', 'Eats Titanic', 'Lovedickson', 'I Like Cumin', 'Loves Basketballs',
]

test('blocks inappropriate names, however they are spelled', () => {
  assert.deepEqual(BAD.filter(n => !blocked(n)), [])
})

test('allows ordinary names that contain a blocked spelling', () => {
  assert.deepEqual(OK.filter(n => blocked(n)), [])
})

test('the Apps Script has the same name filter', () => {
  const part = file => {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
    const m = src.match(/\/\/ --- shared with scripts\/feedback_apps_script\.gs: start ---\n([\s\S]*?)\n\s*\/\/ --- shared with scripts\/feedback_apps_script\.gs: end ---/)
    assert.ok(m, `${file} is missing the shared name-filter block`)
    return m[1].split('\n').map(l => l.trim()).join('\n')
  }
  assert.equal(part('scripts/feedback_apps_script.gs'), part('names.js'), 'copy the shared block from names.js into scripts/feedback_apps_script.gs')
})
