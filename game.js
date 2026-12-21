const get = id => document.getElementById(id);
const entry = get('entry');
const answer = get('answer');
const result = get('result');
let round;
let interval;

document.querySelectorAll('[data-dialog]').forEach(button => {
  button.addEventListener('click', () => get(button.dataset.dialog).showModal());
});

function updateClock(seconds) {
  get('seconds').textContent = seconds + 's';
  get('meter').style.width = (seconds / duration * 100) + '%';
  get('clock').classList.toggle('urgent', seconds <= 5);
}

function start() {
  get('welcome').hidden = result.hidden = true;
  entry.hidden = false;
  entry.reset();
  answer.focus();
  updateClock(duration);
  round = createRound(performance.now());
  interval = setInterval(() => finish(''), 100);
}

function finish(text) {
  if (!round) return;
  const now = performance.now();
  const seconds = round.remaining(now);
  updateClock(seconds);
  const score = round.submit(text, now);
  if (!score) return;

  clearInterval(interval);
  round = null;
  entry.hidden = true;
  get('response').textContent = score.name;
  get('score').textContent = score.label + ' · ' + score.points + ' pts';
  get('detail').textContent = score.points
    ? 'Correct! Try finding another building.'
    : seconds ? 'Check the spelling or try another building.' : 'Submit before the timer reaches zero.';
  result.hidden = false;
  get('response').focus();
}

get('start').addEventListener('click', start);
get('reset').addEventListener('click', start);
entry.addEventListener('submit', event => {
  event.preventDefault();
  finish(answer.value);
});
