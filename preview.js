const entry = document.querySelector('#entry');
const answer = document.querySelector('#answer');
const result = document.querySelector('#result');
const reset = document.querySelector('#reset');

document.querySelectorAll('[data-dialog]').forEach(button => {
  button.addEventListener('click', () => {
    document.getElementById(button.dataset.dialog).showModal();
  });
});

entry.addEventListener('submit', event => {
  event.preventDefault();
  document.querySelector('#response').textContent = answer.value.trim();
  entry.hidden = true;
  result.hidden = false;
  reset.focus();
});

reset.addEventListener('click', () => {
  entry.reset();
  result.hidden = true;
  entry.hidden = false;
  answer.focus();
});
