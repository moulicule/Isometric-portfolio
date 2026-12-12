import { createSheepish } from './sheepish.js';

const root = document.querySelector('.sheepish');
const again = document.querySelector('#again');
const game = createSheepish(root, wake);

function wake() {
  game.stop();
  root.hidden = true;
  again.hidden = false;
  again.focus();
}

again.addEventListener('click', () => {
  root.hidden = false;
  again.hidden = true;
  game.start();
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !root.hidden) wake();
});

const stars = document.querySelector('.stars');
for (let i=1;i<60;i++) {
  const star = document.createElement('i');
  star.style.left = (i*61.8%99)+'%';
  star.style.top = (i*i*5.39%98)+'%';
  stars.append(star);
}
game.start({ autoMode: ['#auto', '#demo'].includes(location.hash) });
