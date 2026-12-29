'use strict';
// drobne animacje: „Skopiowano” i powiadomienie o gotowej odpowiedzi
(() => {
// ikona zamienia się na chwilę w ptaszka, obok wyskakuje dymek
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ic="copy"], #panel-copy');
  if (!b) return;
  b.classList.remove('copied');
  void b.offsetWidth;  // drugi klik puszcza animację od nowa
  b.classList.add('copied');
  clearTimeout(b.copiedTimer);
  b.copiedTimer = setTimeout(() => b.classList.remove('copied'), 1400);
});

let box;
// pasek wysuwa się z góry, czas ucieka na kresce; klik przewija do odpowiedzi
function answered(m) {
  box?.remove();
  const text = String(m.content || '').replace(/```[\s\S]*?(```|$)/g, ' [kod] ').replace(/\s+/g, ' ').trim();
  const img = document.createElement('img'), words = document.createElement('div'), title = document.createElement('b'), short = document.createElement('small');
  img.src = 'img/avatar_t.png'; img.alt = '';
  title.textContent = m.media ? 'Gotowe!' : 'Odpowiedź gotowa';
  short.textContent = text.slice(0, 90) || 'Zajrzyj do rozmowy.';
  words.append(title, short);
  box = document.createElement('div');
  box.className = 'toast';
  box.setAttribute('role', 'status');
  box.append(img, words, document.createElement('i'));
  const mine = box, hide = () => { mine.classList.add('out'); setTimeout(() => mine.remove(), 300); };
  box.onclick = () => { const log = document.querySelector('#log'); log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' }); hide(); };
  document.body.append(box);
  setTimeout(hide, 4500);
  // okno w tle: ikonka na pasku zadań mruga
  if (!document.hasFocus()) window.chrome?.webview?.postMessage('flash');
}
// „+10 monet” wyskakuje i leci w stronę konta
function coins(n) {
  const e = document.createElement('div');
  e.className = 'coins';
  e.dataset.ic = 'coin';
  e.textContent = `+${n} monet`;
  document.body.append(e);
  setTimeout(() => e.remove(), 2200);
}
window.Fx = { answered, coins };
})();
