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

const results = [];
const total = () => scorecard(results).total;

const hint = get('hint');
const feedback = get('feedback');

function updateHint() {
  feedback.textContent = '';
  const suggestion = round?.suggest(answer.value);
  hint.hidden = !suggestion;
  get('spelling').textContent = suggestion || '';
}

answer.addEventListener('input', updateHint);
hint.addEventListener('click', () => finish(get('spelling').textContent));

function start() {
  const index = results.length;
  get('welcome').hidden = result.hidden = get('card').hidden = true;
  get('status').hidden = get('running').hidden = entry.hidden = false;
  get('count').textContent = 'ROUND ' + (index + 1) + ' / ' + questions.length;
  get('prompt').textContent = questions[index].prompt;
  get('running').textContent = questions[index].category + ' · ' + total() + ' / 700 pts';
  entry.reset();
  updateHint();
  answer.focus();
  updateClock(duration);
  round = createRound(performance.now(), index);
  interval = setInterval(() => {
    const left = round.remaining(performance.now());
    if (left === 0) finish('');
    else updateClock(left);
  }, 100);
}

function finish(text) {
  if (!round) return;
  const now = performance.now();
  const score = round.submit(text, now);
  if (!score) {
    updateHint();
    feedback.textContent = 'Incorrect. Try again!';
    answer.focus();
    answer.select();
    return;
  }

  clearInterval(interval);
  updateClock(round.remaining(now));
  round = null;
  entry.hidden = true;
  results.push(score);
  get('response').textContent = score.name;
  get('score').textContent = score.label + ' · ' + score.points + ' pts';
  const question = questions[results.length - 1];
  get('detail').textContent = score.points
    ? 'Correct! You’re at ' + total() + ' out of 700.'
    : 'One possible answer was ' + question.groups[0][0][0] + '.';
  get('running').textContent = 'Total · ' + total() + ' / 700 pts';
  get('next').textContent = results.length === questions.length ? 'See scorecard' : 'Next question →';
  result.hidden = false;
  get('response').focus();
}

function showCard() {
  get('running').hidden = get('status').hidden = result.hidden = true;
  get('total').textContent = total() + ' / 700';
  get('breakdown').replaceChildren(...results.map(({ points }, i) => {
    const row = document.createElement('li');
    const bar = document.createElement('meter');
    bar.max = 100;
    bar.value = points;
    bar.setAttribute('aria-hidden', 'true');
    const value = document.createElement('b');
    value.textContent = points;
    row.append(questions[i].category, bar, value);
    return row;
  }));
  get('manual').hidden = true;
  get('notice').textContent = 'Share without revealing your answers.';
  get('card').hidden = false;
  get('total').focus();
}

get('start').addEventListener('click', start);
get('next').addEventListener('click', () => {
  if (results.length === questions.length) showCard();
  else start();
});
get('reset').addEventListener('click', () => {
  results.length = 0;
  start();
});
entry.addEventListener('submit', event => {
  event.preventDefault();
  finish(answer.value);
});

get('copy').addEventListener('click', async () => {
  const { text } = scorecard(results);
  try {
    await navigator.clipboard.writeText(text);
    get('notice').textContent = 'Copied! Paste your score into a group chat.';
  } catch {
    const field = get('manual');
    field.hidden = false;
    field.value = text;
    field.select();
    get('notice').textContent = 'Select and copy the text below.';
  }
});

// Draw only public scores so the PNG works offline, including from file://.
get('download').addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const navy = '#142447';
  const orange = '#ff6728';
  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, 900, 1080);
  ctx.fillStyle = '#fff7df';
  ctx.fillRect(32, 32, 836, 1016);
  ctx.textAlign = 'center';
  ctx.fillStyle = navy;
  ctx.font = '88px Jersey, monospace';
  ctx.fillText('UIUC Krillion', 450, 143);
  ctx.fillStyle = orange;
  ctx.font = '154px Jersey, monospace';
  ctx.fillText(total() + ' / 700', 450, 292);
  results.forEach(({ points }, i) => {
    const y = 394 + i * 94;
    ctx.textAlign = 'left';
    ctx.font = 'bold 34px Arial';
    ctx.fillStyle = navy;
    ctx.fillText(questions[i].category, 78, y, 378);
    ctx.textAlign = 'right';
    ctx.fillText(points, 820, y);
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = points > j * 25 ? orange : '#dfd6c1';
      ctx.fillRect(480 + j * 56, y - 30, 44, 34);
    }
  });
  const link = document.createElement('a');
  link.download = 'uiuc-krillion-' + total() + '.png';
  link.href = canvas.toDataURL();
  link.click();
});
