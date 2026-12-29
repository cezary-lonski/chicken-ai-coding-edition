'use strict';
// jak w asystentach: pytania z przyciskami, makiety w rozmowie, lista zadań i pamięć
(() => {
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

// [[PYTANIE: treść | opcja | opcja]] → karta z przyciskami
const ASK = /\[\[PYTANIE:\s*([^\]\n]*)\]\]\.?/gi;
const questions = text => [...text.matchAll(ASK)].map(m => m[1].split('|').map(s => s.trim()).filter(Boolean)).filter(p => p.length);
// w tekście znacznika nie pokazujemy, także urwanego w trakcie pisania
const hide = text => text.replace(ASK, '').replace(/\[\[(P(Y(T(A(N(I(E[^\]]*)?)?)?)?)?)?)?$/i, '').trimEnd();

function answer(text) {
  const input = document.querySelector('#input');
  input.value = text;
  input.dispatchEvent(new Event('input'));
  document.querySelector('#send').click();
}

function askCard([question, ...options]) {
  const card = make('div', 'question'), row = make('div');
  card.append(make('b', '', question));
  for (const [i, option] of options.slice(0, 4).entries()) {
    const b = make('button', '');
    b.type = 'button';
    b.append(make('i', '', String(i + 1)), make('span', '', option));
    b.onclick = () => answer(option);
    row.append(b);
  }
  card.append(row, make('small', '', options.length ? 'Kliknij odpowiedź albo napisz własną.' : 'Napisz odpowiedź poniżej.'));
  return card;
}

// makieta: sam HTML i CSS w zamkniętej ramce (bez skryptów i bez dostępu do aplikacji)
function mockup(code, lang) {
  const box = make('div', 'mockup'), head = make('div', 'mockup-head'), frame = make('iframe');
  const page = lang === 'svg' ? '<body style="margin:0;display:grid;place-items:center">' + code : code;
  frame.setAttribute('sandbox', '');
  frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">' + page;
  const big = make('button', '', 'Powiększ'), copy = make('button', '', 'Kopiuj');
  big.type = copy.type = 'button';
  big.onclick = () => box.classList.toggle('big');
  copy.dataset.ic = 'copy';
  copy.onclick = () => navigator.clipboard.writeText(code);
  head.append(make('span', '', 'Makieta'), big, copy);
  box.append(head, frame);
  return box;
}

// lista zadań agenta: co zrobione, co teraz
// still: praca już się skończyła lub stanęła, więc żaden punkt się nie kręci
function todo(plan, at, still) {
  const list = make('ol', 'todo');
  // at: numery zrobionych zadań (w starszych czatach: ile pierwszych)
  const done = i => Array.isArray(at) ? at.includes(i) : i < at;
  const now = plan.findIndex((_, i) => !done(i));
  plan.forEach((step, i) => list.append(make('li', done(i) ? 'ok' : i === now && !still ? 'now' : '', step)));
  return list;
}

// pamięć: rzeczy, o których użytkownik kazał pamiętać; trafiają do każdej rozmowy
const KEY = 'chicken-memory';
const facts = () => JSON.parse(localStorage.getItem(KEY) || '[]');
const save = list => { localStorage.setItem(KEY, JSON.stringify(list.slice(-30))); draw(); };
function remember(text) {
  const found = text.trim().match(/^(?:proszę\s+|prosze\s+)?(?:zapamiętaj|zapamietaj|pamiętaj|pamietaj)(?:\s+sobie)?[\s,:]+(?:(?:że|ze)\s+)?([\s\S]{3,300})$/i);
  if (!found) return '';
  save([...facts(), found[1].trim()]);
  return found[1].trim();
}
function draw() {
  const box = document.querySelector('#memory');
  if (!box) return;
  const list = facts();
  box.replaceChildren(...list.map((text, i) => {
    const row = make('div', 'fact'), drop = make('button', 'round');
    drop.type = 'button'; drop.title = 'Zapomnij'; drop.dataset.ic = 'close';
    drop.onclick = () => save(facts().filter((_, n) => n !== i));
    row.append(make('span', '', text), drop);
    return row;
  }));
  if (!list.length) box.append(make('small', '', 'Napisz w rozmowie „zapamiętaj, że…”, a będę o tym pamiętać.'));
}
draw();
window.Jak = { questions, hide, askCard, mockup, todo, remember, facts };
})();
