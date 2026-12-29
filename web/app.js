'use strict';
const $ = s => document.querySelector(s);
const KEY = 'chicken-chats';
let chats = JSON.parse(localStorage.getItem(KEY) || '[]');
let current = null, mode = localStorage.getItem('chicken-mode') || 'chat', busy = null;
// wiadomości wysłane w trakcie pracy czekają w kolejce, aż model będzie wolny
let working = false;
const queue = [];
const occupied = () => working || !!busy;

const save = () => localStorage.setItem(KEY, JSON.stringify(chats));
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label, fn) { const b = el('button', '', label); b.onclick = fn; return b; }
function icon(name, e) { e.dataset.ic = name; return e; }  // rysunek ikony jest w icons.css

// tekst modelu trafia do strony wyłącznie przez textContent, nigdy jako HTML
// born: pozycja słowa w tekście -> kiedy się pokazało (świeże słowa dostają animację)
function render(box, text, born) {
  box.replaceChildren();
  const asks = window.Jak && !born ? Jak.questions(text) : [];
  let at = 0;
  text.split('```').forEach((part, i) => {
    const start = at;
    at += part.length + 3;
    if (i % 2 === 0) {
      const shown = window.Jak ? Jak.hide(part) : part;
      if (shown.trim()) box.append(words(shown.trim(), start + shown.length - shown.trimStart().length, born));
      return;
    }
    const nl = part.indexOf('\n');
    const lang = part.slice(0, Math.max(nl, 0)).trim().replace(/:+$/, '') || 'kod';
    const code = part.slice(nl + 1).replace(/\n$/, '');
    if (born) { box.append(coding(code)); return; }  // w trakcie pisania kodu nie pokazujemy
    if (window.Jak && ['mockup', 'svg'].includes(lang.toLowerCase())) { box.append(Jak.mockup(code, lang.toLowerCase())); return; }
    if (lang.toLowerCase() === 'html') { box.append(artifact(code)); return; }
    const wrap = el('div', 'code'), head = el('div');
    head.append(el('span', '', lang), icon('copy', button('Kopiuj', () => navigator.clipboard.writeText(code))));
    wrap.append(head, el('pre', '', code));
    box.append(wrap);
  });
  asks.forEach(q => box.append(Jak.askCard(q)));
}

// strona lub gra: karta w rozmowie, a całość w panelu obok
function artifact(code) {
  const name = (code.match(/<title>([^<]{1,60})<\/title>/i)?.[1] || 'Strona HTML').trim();
  const card = button('', () => openPanel(name, code)), label = el('span');
  card.className = 'artifact';
  label.append(el('b', '', name), el('small', '', 'Kliknij, aby otworzyć · HTML'));
  card.append(el('i', '', '</>'), label);
  return card;
}

// podgląd w piaskownicy nie sięga do aplikacji, więc modele 3D trafiają prosto do kodu strony
async function inline(code) {
  for (const found of new Set(code.match(/(?:\.?\/)?media\/[\w-]+\.(?:glb|png|jpg|flac|mp3|wav)/g) || [])) {
    const res = await fetch(found.replace(/^\.?\//, ''));
    if (!res.ok) continue;
    const blob = await res.blob();
    const data = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
    code = code.replaceAll(found, data);
  }
  return code;
}

let link = '';
async function openPanel(name, source) {
  const code = await inline(source), frame = $('#panel iframe');
  frame.onload = () => frame.focus();  // gra od razu dostaje klawiaturę
  frame.srcdoc = code;
  $('#panel pre').textContent = source;
  $('#panel-title').textContent = name;
  URL.revokeObjectURL(link);
  link = $('#panel-get').href = URL.createObjectURL(new Blob([code], { type: 'text/html' }));
  showCode(false);
  $('#panel').hidden = false;
  document.body.classList.add('paneled');
}
function showCode(yes) {
  $('#panel iframe').hidden = yes; $('#panel pre').hidden = !yes;
  $('#tab-code').classList.toggle('on', yes); $('#tab-view').classList.toggle('on', !yes);
}
function closePanel() {
  $('#panel').hidden = true;
  $('#panel iframe').srcdoc = '';  // zatrzymuje grę
  document.body.classList.remove('paneled');
}

// dwie animacje myślenia na zmianę: sprężyste jajka i karuzela
let turn = 0;
function eggs() {
  const carousel = turn % 2 === 1, e = el('span', 'eggs ' + (carousel ? 'ring-eggs' : 'jump-eggs'));
  for (let i = 0; i < (carousel ? 4 : 3); i++) e.append(el('b'));
  return e;
}

function coding(code) {
  const e = el('div', 'think coding'), lines = code ? code.split('\n').length : 0;
  e.style.setProperty('--t', -performance.now() / 1000 + 's');  // przerysowanie nie cofa animacji
  e.append(Anim.canvas('kod'), el('span', 'shine', 'Koduję…'), el('small', '', lines > 1 ? lines + ' linii' : ''));
  return e;
}

function words(text, offset, born) {
  if (!born) return el('div', 'text', text);
  const div = el('div', 'text'), now = performance.now();
  for (const m of text.matchAll(/(\S+)(\s*)/g)) {
    const age = now - born.get(offset + m.index);
    if (age < 500) {
      const span = el('span', 'w', m[1]);
      span.style.animationDelay = -age + 'ms';  // przerysowanie nie zaczyna animacji od nowa
      div.append(span, m[2]);
    } else div.append(m[0]);
  }
  return div;
}

// płynne pisanie: słowo wyłania się dopiero, gdy następne jest już gotowe
function typer(box, reply, stop) {
  const born = new Map();
  let shown = 0, ended = false, finish;
  const done = new Promise(r => finish = r);
  const timer = setInterval(() => {
    const all = [...reply.content.matchAll(/\S+\s*/g)];
    // w trakcie pisania: ostatnie słowo może być urwane, a jedno gotowe czeka w zapasie
    const ready = ended ? all.length : Math.max(all.length - 2, 0);
    if (shown < ready) {
      // zaległości nadrabia szybciej, a schowany kod od razu w całości
      const hidden = reply.content.slice(0, all[shown].index).split('```').length % 2 === 0;
      const step = stop.aborted || hidden ? ready : Math.max(1, Math.floor((ready - shown) / 12));
      const log = $('#log'), atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      for (const m of all.slice(shown, shown += Math.min(step, ready - shown))) born.set(m.index, performance.now());
      const last = all[shown - 1];
      render(box, reply.content.slice(0, last.index + last[0].length), born);
      if (atEnd) log.scrollTop = log.scrollHeight;
    }
    if (ended && shown >= all.length) { clearInterval(timer); setTimeout(finish, stop.aborted ? 0 : 500); }
  }, 55);
  return () => { ended = true; return done; };
}

// zamiast „Myślę…” napis mówi, co model właśnie robi
function doing(text) {
  if (/(zadaj|wymy[sś]l|u[lł][oó][zż]|podaj|daj|opowiedz)(?!\p{L}).*(zagadk|[lł]amig[lł][oó]wk|rebus)/iu.test(text)) return 'Wymyślam zagadkę…';
  if (/zagadk|[lł]amig[lł][oó]wk|rebus/i.test(text)) return 'Rozwiązuję zagadkę…';
  if (/(?<!\p{L})(oblicz|policz|r[oó]wnani)|\d\s*[+*×÷^=]\s*\d/iu.test(text)) return 'Liczę…';
  if (/(?<!\p{L})przet[lł]umacz/iu.test(text)) return 'Tłumaczę…';
  return 'Myślę…';
}

// znika sam, gdy pierwsze słowo odpowiedzi zastąpi zawartość ramki
function thinking(label = 'Myślę…') {
  const e = el('div', 'think'), time = el('small'), t0 = Date.now();
  turn++;
  e.append(eggs(), el('span', 'shine', label), time);
  const timer = setInterval(() => {
    if (!e.isConnected) return clearInterval(timer);
    time.textContent = Math.round((Date.now() - t0) / 1000) + ' s';
  }, 500);
  return e;
}

function showModels(box, models) {
  for (const made of models || []) {
    const is3d = made.url.endsWith('.glb'), isImage = /\.(png|jpg)$/.test(made.url);
    const out = el(is3d ? 'model-viewer' : isImage ? 'img' : 'audio', is3d || isImage ? 'asset' : '');
    out.setAttribute('src', made.url); out.title = made.name;
    if (is3d) { out.setAttribute('camera-controls', ''); out.setAttribute('auto-rotate', ''); }
    else if (isImage) out.alt = made.name; else out.controls = true;
    box.append(out);
  }
}

function message(m) {
  const row = el('div', 'msg' + (m.role === 'user' ? ' user' : ''));
  const body = el('div', 'body');
  if (m.role === 'user') body.textContent = m.content;
  else {
    const content = el('div');
    // zlecenie z telefonu, zanim przyjdą pierwsze słowa: to samo myślenie co przy pisaniu tutaj
    if (m.live && !m.making && m.content === 'Piszę…') content.append(thinking(doing('')));
    else if (!(m.live && m.making)) render(content, m.content);
    const steps = el('div');
    showSteps(steps, m.steps);
    content.prepend(...(m.todo ? [Jak.todo(m.todo.plan, m.todo.at, true)] : []), ...steps.children, ...(m.notes || []).map(n => el('div', 'agent-note', n)));
    if (m.media) {
      const isImage = /\.(png|jpg)$/.test(m.media), is3d = m.media.endsWith('.glb');
      const out = el(isImage ? 'img' : is3d ? 'model-viewer' : 'audio', isImage ? 'made' : '');
      out.setAttribute('src', m.media);
      if (isImage) out.alt = m.content; else if (is3d) { out.setAttribute('camera-controls', ''); out.setAttribute('auto-rotate', ''); } else out.controls = true;
      content.append(out);
      if (!isImage && !is3d) Live.wave(out);
      if (is3d) { const a = icon('download', el('a', '', 'Pobierz model 3D (.glb)')); a.href = m.media; a.download = 'kurczak.glb'; content.append(a); }
    }
    showModels(content, m.models);
    if (m.live && m.making) {  // zlecenie z telefonu: ta sama animacja co przy generowaniu tutaj
      const wait = el('div', 'wait');
      wait.append(icon('play', button('Zagraj w minigrę', () => Gry.open())));
      Live.start(wait, m.making);
      content.append(wait);
    }
    const foot = el('div', 'foot'), copy = icon('copy', button('Kopiuj', () => navigator.clipboard.writeText(m.content)));
    const again = icon('retry', button('Jeszcze raz', () => retry(m)));
    again.className = 'again';
    const img = el('img'); img.src = 'img/avatar_t.png'; img.alt = 'Chicken AI';
    foot.append(img, copy, again, el('span', 'meta', m.info || ''));
    body.append(content, ...(m.tasks ? [cards(m.tasks)] : []), foot);
  }
  row.append(body);
  $('#log').append(row);
  return body;
}

// ponawia ostatnią odpowiedź tekstową (przycisk widać tylko pod ostatnią)
function retry(m) {
  const list = current?.messages;
  if (occupied() || !list || list.at(-1) !== m || m.media || list.at(-2)?.role !== 'user') return;
  $('#input').value = list.at(-2).content;
  list.splice(-2);
  work(send);
}

function hello() {
  if (mode === 'code') return 'Co dziś budujemy?';
  const hour = new Date().getHours(), name = document.body.dataset.login;
  return (hour >= 5 && hour < 18 ? 'Dzień dobry' : 'Dobry wieczór') + (name ? ', ' + name : '');
}

const CHIPS = {
  chat: [['image', 'Obraz', 'narysuj '], ['music', 'Muzyka', 'skomponuj '], ['cube', 'Model 3D', 'wygeneruj 3d '], ['bulb', 'Pomysł', 'Daj mi pomysł na ']],
  code: [['game', 'Gra', 'Zrób w HTML grę, w której '], ['globe', 'Strona', 'Zrób w HTML stronę o '], ['bug', 'Popraw błąd', 'Popraw błąd w tym kodzie: '], ['book', 'Wyjaśnij', 'Wyjaśnij ten kod: ']]
};

function draw() {
  document.querySelector('main').classList.remove('paging');
  $('#page').hidden = true;
  $('#log').replaceChildren();
  document.querySelector('main').classList.toggle('home', !current);
  if (current) current.messages.forEach(message);
  else {
    $('#model').textContent = '';
    const w = el('div', 'welcome'), img = el('img'), h = el('h1', '', hello());
    img.src = 'img/logo_t.png'; img.alt = ''; h.id = 'hello';
    w.append(img, h);
    $('#log').append(w);
    $('#chips').replaceChildren(...CHIPS[mode].map(([ic, label, start]) => {
      const b = icon(ic, button(label, () => { $('#input').value = start; $('#input').focus(); grow(); }));
      if (['image', 'music', 'cube'].includes(ic)) b.dataset.min = 'pro';
      return b;
    }));
  }
  $('#input').placeholder = current ? 'Odpowiedz…' : mode === 'code' ? 'Opisz, co zbudować…' : 'Jak mogę pomóc?';
  $('#title').textContent = current ? current.title : '';
  list();
  grow();
  $('#log').scrollTop = $('#log').scrollHeight;
}

// pole rośnie razem z tekstem
function grow() {
  const t = $('#input');
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 200) + 'px';
}

const LEVELS = {
  effort: { szybki: ['Chicken Szybki', 'Krótkie, szybkie odpowiedzi'], normalny: ['Chicken Normalny', 'Na co dzień'], madry: ['Chicken Mądry', 'Trudne sprawy, wolniej'] },
  coding: { szybki: ['Chicken Code Szybki', 'Coder 7B, do większości zadań'], lepszy: ['Chicken Code Lepszy', 'Qwen3.5 4B, ładniejsze gry, trwa dłużej'], madry: ['Chicken Code Mądry', 'Coder 14B, dużo wolniej'] }
};
function picker() {
  const select = $(mode === 'code' ? '#coding' : '#effort');
  $('#picker summary').textContent = LEVELS[select.id][select.value][0] + ' ▾';
  // bez planu zostaje tylko ten poziom, którego można używać
  $('#efforts').replaceChildren(...[...select.options].filter(o => !select.disabled || o.value === select.value).map(o => {
    const [name, about] = LEVELS[select.id][o.value], b = button('', () => {
      select.value = o.value;
      select.dispatchEvent(new Event('change'));
      $('#picker').open = false;
    }), text = el('span');
    b.disabled = select.disabled;
    b.title = select.title;
    text.append(el('b', '', name), el('small', '', about));
    b.append(text, el('i', '', select.value === o.value ? '✓' : ''));
    return b;
  }));
}

function list() {
  const q = $('#search').value.toLowerCase();
  $('#chats').replaceChildren(...chats.filter(c => c.mode === mode && c.title.toLowerCase().includes(q)).map(c => {
    const d = el('div', c === current ? 'on' : '');
    d.append(el('span', '', c.title), icon('close', button('', async e => {
      e.stopPropagation();
      if (occupied() || !await ask('Usunąć rozmowę „' + c.title + '”?', 'Usuń') || occupied()) return;
      chats = chats.filter(x => x !== c); if (current === c) current = null; save(); draw();
    })));
    d.onclick = () => { if (!occupied()) { current = c; closePanel(); draw(); } };
    return d;
  }));
  $('#total').textContent = chats.reduce((s, c) => s + (c.tokens || 0), 0).toLocaleString('pl') + ' tok.';
}

function setMode(m) {
  if (occupied()) return;
  mode = m; localStorage.setItem('chicken-mode', m); current = null;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.body.dataset.view = m;
  closePanel();
  picker();
  draw();
}

// po pierwszej odpowiedzi model sam nazywa rozmowę; do tego czasu widać początek polecenia
async function rename(chat, model) {
  if (chat.messages.length !== 2) return;
  try {
    const r = await (await fetch('api/title', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: chat.messages[0].content, model }) })).json();
    if (!r.title || !chats.includes(chat)) return;
    chat.title = r.title;
    save(); list();
    if (current === chat) $('#title').textContent = chat.title;
  } catch { /* zostaje dotychczasowa nazwa */ }
}

// zadania jako karty: ikona, co robi, stan i pasek postępu
const ICONS = {
  obraz: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
  muzyka: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  '3d': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  kod: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'
};
const STATES = { queue: 'W kolejce', wait: 'Oczekuje', run: 'Generowanie…', done: 'Gotowe', fail: 'Nie wyszło', stop: 'Zatrzymane' };
const task = (kind, title, sub, state = 'queue') => ({ kind, title, sub, state, p: 0 });

function cards(tasks) {
  const row = el('div', 'tasks');
  row.draw = () => row.replaceChildren(...tasks.map(t => {
    const card = el('div', 'task ' + t.state), icon = el('i'), foot = el('div'), bar = el('b', 'bar-line'), fill = el('em');
    icon.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[t.kind]}</svg>`;  // tylko stałe ikony powyżej
    fill.style.width = (t.state === 'done' ? 100 : Math.round(t.p * 100)) + '%';
    bar.append(fill);
    foot.append(el('span', 'dot', t.state === 'done' ? '✓' : ''), el('span', 'state', STATES[t.state] + (t.state === 'run' && t.kind !== 'kod' ? ` ${Math.floor(t.p * 100)}%` : '')));
    card.append(icon, el('strong', '', t.title), el('small', '', t.sub), foot, bar);
    return card;
  }));
  row.draw();
  return row;
}

// przesuwa pasek karty w trakcie generowania
async function follow(row, t) {
  while (t.state === 'run') {
    try {
      const s = await (await fetch('api/progress')).json();
      if (t.state === 'run') {
        t.p = Math.max(t.p, Live.part(s, t.kind));
        const fill = row.querySelector('.run em'), text = row.querySelector('.run .state');
        if (fill) fill.style.width = t.p * 100 + '%';
        if (text && t.kind !== 'kod') text.textContent = `${STATES.run} ${Math.floor(t.p * 100)}%`;
      }
    } catch { /* pasek to dodatek */ }
    await new Promise(r => setTimeout(r, 500));
  }
}

// ostatni wygenerowany plik w rozmowie: do niego odnoszą się poprawki
function lastMade(messages = []) {
  const m = messages.slice(-6).reverse().find(m => m.media);
  return m && { kind: m.kind, opis: m.ask || '', url: m.media };
}

// model czatu pisze zlecenie dla generatora (i widzi poprzedni obraz)
async function brief(text, kind, last) {
  try {
    const r = await post('api/brief', { text, kind, last });
    if (!r.error) return r;
  } catch { /* bez modelu czatu generator dostaje tekst użytkownika */ }
  return { akcja: kind ? 'nowy' : 'rozmowa', opis: text, kind };
}

const extras = (plan, last) => ({ english: plan.prompt, source: plan.baza ? last?.url : '' });
const CHANGE = /(zmie[nń]|zmian|popraw|dodaj|dorysuj|usu[nń]|za[lł][oó][zż]|za[lł]u[zż]|ubierz|pomaluj|kolor|zamiast|bez |niech|zr[oó]b|daj |bardziej|mniej|wi[eę]cej|szybciej|wolniej|g[lł]o[sś]niej|ciszej|weselsz|smutniej|d[lł]u[zż]sz|kr[oó]tsz|wi[eę]ksz|mniejsz|t[lł]o|inn[yaąe]|jeszcze raz|w nocy|w dzie[nń]|(?<!\p{L})(teraz|mu|jej)(?!\p{L}))/iu;
const HERE = { obraz: 'Oto twój obraz', muzyka: 'Oto twoja muzyka', '3d': 'Oto twój model 3D' };

// ordered: zlecił to model czatu, więc wiadomość użytkownika już jest w rozmowie
async function make(kind, prompt, ordered, plan) {
  if (busy) return;
  const text = (prompt || $('#input').value).trim();
  if (!text) return tell('Napisz w polu, co mam zrobić.');
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  if (!ordered) { chat.messages.push({ role: 'user', content: text }); if (!prompt) $('#input').value = ''; }
  draw();
  busy = new AbortController();
  const signal = busy.signal;
  const last = lastMade(chat.messages);
  if (!plan) {
    const think = thinking('Czytam, co mam zrobić…');
    $('#log').append(think);
    plan = await brief(text, kind, last);
    think.remove();
  }
  if (signal.aborted) {  // zatrzymane, zanim generator ruszył
    busy = null;
    chat.messages.push({ role: 'assistant', content: '(zatrzymano)' });
    save(); draw();
    return;
  }
  signal.addEventListener('abort', cancel);
  const body = message({ role: 'assistant', content: `Zaczynam generowanie: ${plan.opis}` });
  body.querySelector('.foot').remove();
  const wait = el('div', 'wait');
  wait.append(icon('play', button('Zagraj w minigrę', () => Gry.open())));
  body.append(wait);
  const stopLive = Live.start(wait, kind);
  const job = task(kind, { obraz: 'wygenerować obraz', muzyka: 'wygenerować muzykę', '3d': 'wygenerować model 3D' }[kind], plan.opis.slice(0, 40), 'run');
  const row = cards([job]);
  body.append(row);
  follow(row, job);
  const reply = { role: 'assistant', content: '', tasks: [job], ask: plan.opis, kind };
  try {
    reply.media = await Studio.generate(kind, plan.prompt ? plan.opis : text, extras(plan, last));
    reply.content = signal.aborted && kind === 'obraz' ? `Zatrzymano. Oto niedokończony obraz: ${plan.opis}`
      : `${HERE[kind]}: ${plan.opis}\n\nChcesz coś zmienić, czy jest okej?`;
  } catch (e) { reply.content = signal.aborted ? '(zatrzymano)' : 'Błąd: ' + e.message; }
  job.state = signal.aborted ? 'stop' : reply.media ? 'done' : 'fail';
  stopLive();
  busy = null;
  chat.messages.push(reply);
  save(); draw();
  rename(chat);
  const img = [...document.querySelectorAll('#log img.made')].pop();
  if (reply.media?.endsWith('.png') && img && !signal.aborted) Live.reveal(img);
}

// czy to polecenie dla generatora? np. „wygeneruj kurczaka 3d”, „zrób mi zdjęcie kota”, także z literówką
const VERBS = ['wygeneruj', 'generuj', 'narysuj', 'namaluj', 'skomponuj', 'stwórz', 'utwórz', 'zrób'];
// czy słowa różnią się najwyżej jedną literówką (brak, nadmiar, zła lub przestawiona litera)
function close(a, b) {
  if (a === b) return true;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, y) => a.slice(i + x) === b.slice(i + y);
  return rest(1, 0) || rest(0, 1) || rest(1, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2));
}
function intent(text) {
  if (/(?<!\p{L})(makiet|mockup|mock-up|wireframe)/iu.test(text)) return null;  // makietę rysuje model w rozmowie
  const slash = text.match(/^\/(obraz|muzyk\S*|3d)\s+(.+)/is);
  if (slash) return [{ obraz: 'obraz', '3d': '3d' }[slash[1].toLowerCase()] || 'muzyka', slash[2]];
  const m = text.match(/^\s*(?:(?:proszę|prosze|hej|a teraz|teraz)[\s,]+)?(\p{L}+)\s+(?:(?:mi|nam)\s+)?(.+)/isu);
  if (!m) return null;
  const word = m[1].toLowerCase(), rest = m[2], has = re => re.test(rest);
  const plain = t => t.replace(/ó/g, 'o');
  const verb = VERBS.find(v => plain(v) === plain(word)) || (word.length > 5 ? VERBS.find(v => v.length > 5 && close(word, v)) : null);
  if (!verb) return null;
  // „muzykę do gry” to muzyka, nie gra
  const first = rest.match(/^(muzyk|piosenk|melodi)|^(obraz|zdj[eę]ci|grafik|rysun|fotk|tapet|logo)/iu);
  if (first) return [first[1] ? 'muzyka' : 'obraz', rest];
  if (has(/(?<!\p{L})(gr[aęyę]|gierk|stron|kod|program|skrypt|aplikacj|funkcj)/iu)) return null;  // to zadanie z kodu
  if (has(/(?<!\p{L})3\s?-?d(?!\p{L})/iu)) return ['3d', rest];
  if (verb === 'skomponuj' || has(/(?<!\p{L})(muzyk|piosenk|melodi|utw[oó]r)/iu)) return ['muzyka', rest];
  if (/narysuj|namaluj/.test(verb) || has(/(?<!\p{L})(obraz|zdj[eę]ci|zdi[eę]ci|grafik|rysun|fotk|tapet|logo)/iu)) return ['obraz', rest];
  // samo „wygeneruj serce” to obrazek, chyba że chodzi o coś do czytania
  if (/generuj/.test(verb) && !has(/(?<!\p{L})(tekst|wiersz|list|has[lł]|opis|histori|bajk|opowiada|e-?mail|wiadomo|pomys|tabel|odpowied|plan|nazw|zdani|liczb|quiz|przepis|dane|json|csv)/iu)) return ['obraz', rest];
  return null;
}

// „odpal chroma i wejdź na ...” — tylko z tego, co wpisał użytkownik, nigdy z odpowiedzi modelu
const OPEN = '(odpal|otwórz|otworz|włącz|wlacz|uruchom|wejdź|wejdz|wejć|wejdż)';
const ACT = '(zagraj|pograj|sprawd[zź]|zobacz|przeczytaj|kliknij|poszukaj|znajd[zź]|przewi[nń]|naci[sś]nij|wpisz|graj|za[lł][oó][zżź](?=\\s+(?:\\S+\\s+)?kont)|zarejestruj|zaloguj|odbierz|kup|wr[oó][cć])';
const starts = (verbs, text) => new RegExp('^\\s*(?:(?:proszę|prosze|hej|teraz|a teraz|no|a|to|ty|sam)[\\s,]+)*' + verbs + '(?!\\p{L})', 'iu').test(text);

// czy to polecenie dla przeglądarki? null: nie; '': sama przeglądarka (albo ta już otwarta strona); inaczej adres
function site(text, browsing) {
  const open = starts(OPEN, text), act = starts(ACT, text);
  if (!open && !act) return null;
  const found = text.match(/https?:\/\/[^\s"]+|(?<![\w@.-])(?:[\w-]+\.)+(?:pl|com|net|org|io|dev|eu|app|gg|tv|edu|gov)(?![\w-])(?:\/[^\s"]*)?/i);
  if (found) { const url = found[0].replace(/[.,!?)]+$/, ''); return /^https?:/i.test(url) ? url : 'https://' + url; }
  if (browsing && act) return '';  // „kliknij start” po wejściu na stronę
  return /(?<!\p{L})(chrom|przegl[aą]dark)/iu.test(text) && !/(?<!\p{L})(kod|program|skrypt)/iu.test(text) ? '' : null;
}

async function browse(text, url, clear, browsing) {
  if (!['max', 'ultra'].includes(window.Konto?.plan())) return tell('Otwieranie stron w Chrome jest od planu Max.');
  const builtIn = window.chickenBrowser && window.chrome?.webview;  // stare okno i zwykła przeglądarka: Chrome
  const where = builtIn ? 'wbudowanej przeglądarce' : 'osobnym Chrome';
  // samo „wejdź na …” tylko otwiera; reszta to zadanie, które AI wykonuje na stronie
  const rest = text.replace(/https?:\/\/\S+|\S+\.(pl|com|net|org|io|dev|eu|app|gg|tv|edu|gov)\S*/gi, '')
    .replace(new RegExp(OPEN + '|proszę|prosze|hej|teraz|chrom\\p{L}*|przegl[aą]dark\\p{L}*|stron\\p{L}*|(?<!\\p{L})(na|w|mi|moj\\p{L}*|t[eę])(?!\\p{L})', 'giu'), '');
  const task = builtIn && /\p{L}{3}/u.test(rest);
  // dalsze polecenie na już otwartej stronie nie pyta drugi raz o otwarcie
  if (!(browsing && !url && task) && !await ask(url ? `Otworzyć ${url} w ${where} (bez Twojego konta)?` : `Otworzyć przeglądarkę (bez Twojego konta)?`, 'Otwórz') || busy) return;
  if (task) return window.browserAgent(text, url, clear);
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  let answer;
  try {
    let r = {};
    if (builtIn) builtIn.postMessage('browser:' + url);
    else r = await post('api/browser', { url });
    answer = r.error ? 'Błąd: ' + r.error : `Otworzyłem ${url || 'przeglądarkę'} w ${where}.`;
  } catch { answer = 'Błąd: Nie udało się otworzyć przeglądarki.'; }
  chat.messages.push({ role: 'user', content: text }, { role: 'assistant', content: answer });
  clear();
  save(); draw();
}

// „zrób grę 3D” → najpierw modele z generatora 3D, potem kod, który ich używa
function game3d(text, chat) {
  const before = chat.messages.map(m => m.content).join('\n');
  return /(?<!\p{L})3\s?-?d(?!\p{L})/iu.test(text) && /(zr[oó]b|z[oó]b|stw[oó]rz|napisz|wygeneruj|zbuduj|chc[eę]|daj)/iu.test(text)
    && (/(?<!\p{L})(gr[aęyę]|gierk)/iu.test(text) || before.includes('```html'))
    && !/media\/[\w-]+\.glb/.test(before);  // modele już są
}

async function makeModels(text, box, signal, reply) {
  if ((window.Konto?.plan() || 'free') === 'free') { await tell('Modele 3D są od planu Pro. Zrobię grę bez nich.'); return []; }
  const wait = thinking();
  wait.querySelector('.shine').textContent = 'Wybieram modele 3D…';
  box.replaceChildren(wait);
  const plan = await (await fetch('api/assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ text, coding: $('#coding').value }) })).json();
  if (plan.error || !plan.models.length) return [];
  const names = plan.models.map(m => m.name).join(', ');
  if (!await ask(`Do gry wygeneruję: tło, muzykę i modele 3D (${names}). To potrwa kilka minut. Generować?`, 'Generuj')) return [];
  const made = [];
  const jobs = [
    { kind: 'obraz', name: 'tło', prompt: 'video game background scenery, no characters, no text, for this game: ' + text, title: 'wygenerować obraz', sub: 'tło do gry' },
    { kind: 'muzyka', name: 'muzyka', prompt: 'cheerful looping video game music for this game: ' + text, title: 'wygenerować muzykę', sub: 'ścieżka w tle' },
    ...plan.models.map(m => ({ kind: '3d', name: m.name, prompt: m.prompt, title: 'wygenerować 3D: ' + m.name, sub: 'model do gry' }))];
  reply.tasks = [...jobs.map(x => task(x.kind, x.title, x.sub)), task('kod', 'i złożyć wszystko w kod gry', 'integracja w projekcie', 'wait')];
  const row = cards(reply.tasks);
  box.after(row);
  for (const [i, m] of jobs.entries()) {
    if (signal.aborted) break;
    const job = reply.tasks[i], step = el('div', 'wait');
    job.state = 'run';
    row.draw();
    follow(row, job);
    step.append(icon('play', button('Zagraj w minigrę', () => Gry.open())));
    box.replaceChildren(step);
    const stopLive = Live.start(step, m.kind);
    signal.addEventListener('abort', cancel);
    try { made.push({ name: m.name, url: await Studio.generate(m.kind, m.prompt) }); job.state = 'done'; }
    catch (e) { job.state = signal.aborted ? 'stop' : 'fail'; if (!signal.aborted) await tell(`Nie udało się wygenerować („${m.name}”): ${e.message}`); }
    signal.removeEventListener('abort', cancel);
    stopLive();
    row.draw();
  }
  const code = reply.tasks.at(-1);
  code.state = 'run';
  row.draw();
  return made;
}

// gotowy szkielet (scena, światła, klawisze, pętla), żeby mały model pisał tylko samą grę
const with3d = assets => {
  const models = assets.filter(a => a.url.endsWith('.glb'));
  const picture = assets.find(a => a.url.endsWith('.png')), song = assets.find(a => /\.(flac|mp3|wav)$/.test(a.url));
  const sky = picture ? `new THREE.TextureLoader().load('${picture.url}')` : 'new THREE.Color(0x87ceeb)';
  const audio = song ? `\nconst music = new Audio('${song.url}'); music.loop = true; addEventListener('keydown', () => music.play(), { once: true });` : '';
  return `

W grze użyj gotowych modeli 3D: ${models.map(m => `'${m.url}' (${m.name})`).join(', ')}. Zwróć jeden plik HTML. Skopiuj ten szkielet i dopisz grę w oznaczonych miejscach: ruch strzałkami, zbieranie lub cel, punkty na ekranie. Nie używaj OrbitControls ani innych dodatków.
<body style="margin:0"><div id="score" style="position:fixed;top:10px;left:10px;font:24px sans-serif"></div>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
async function model(url, size, color) {
  const o = (await new GLTFLoader().loadAsync(url)).scene;
  o.traverse(m => { if (m.isMesh) { m.geometry.computeVertexNormals(); m.material = new THREE.MeshStandardMaterial({ color }); } });
  const box = new THREE.Box3().setFromObject(o), s = size / Math.max(...box.getSize(new THREE.Vector3()).toArray());
  o.scale.setScalar(s);
  o.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-s));
  const group = new THREE.Group();
  group.add(o);
  return group;
}
const scene = new THREE.Scene(); scene.background = ${sky};${audio}
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100); camera.position.set(0, 8, 10); camera.lookAt(0, 0, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x446622, 2));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x6ab04c })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
const keys = {}; onkeydown = e => keys[e.key] = true; onkeyup = e => keys[e.key] = false;
// TU: wczytaj modele przez await model(adres, rozmiar, kolor), ustaw je i scene.add
renderer.setAnimationLoop(() => {
  // TU: ruch, kolizje (odległość position.distanceTo), punkty
  renderer.render(scene, camera);
});
</script></body>`;
};

// Code jako agent: model czyta i zmienia pliki w wybranym folderze, zapis i polecenia po zgodzie
let folder = '';
function folderChanged(path) { folder = path; showFolder(); }
const post = async (url, body, signal) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })).json();
function showFolder() { $('#folder').textContent = (folder ? folder.split(/[\\/]/).pop() : 'Wybierz folder'); $('#folder').title = folder || 'Folder, w którym pracuje agent'; }
async function chooseFolder() {
  const r = await post('api/folder', {});
  if (r.error) await tell(r.error);
  folder = r.folder || folder;
  window.chickenSync?.();
  showFolder();
}

function showSteps(box, steps) {
  for (const s of steps || []) {
    const row = el('details', 'step');
    row.append(el('summary', '', s.label), el('pre', '', s.detail));
    box.append(row);
  }
}

// treść pliku od kodera przychodzi po kawałku; show dostaje to, co już napisał
async function writing(body, signal, show) {
  const res = await fetch('api/agent/write', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '', code = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buf + value).split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const d = JSON.parse(line);
      if (d.error) throw new Error(d.error);
      if (d.content !== undefined) return d;
      show(code += d.text);
    }
  }
  throw new Error('Koder nie dokończył pliku');
}

// Test strony w ramce bez dostępu do aplikacji: błędy, pusty ekran i czy coś się rusza po klawiszach.
// Jedna linia, żeby numery linii w błędach zgadzały się z plikiem gry.
const HARNESS = `<script>(()=>{const say=m=>parent.postMessage({gameTest:m},'*');window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);window.cancelAnimationFrame=clearTimeout;try{localStorage.length}catch{Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){},clear(){}}})}addEventListener('error',e=>say({error:(e.message||'nie wczytał się plik '+(e.target&&e.target.src||''))+(e.lineno?' (linia '+e.lineno+')':'')}),true);addEventListener('unhandledrejection',e=>say({error:String(e.reason)}));console.error=(...a)=>say({error:a.join(' ')});const look=()=>{const c=document.querySelector('canvas');if(!c||!c.width)return {text:document.body.innerText.trim()};try{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=4;i<d.length;i+=4)if(d[i]!==d[0]||d[i+1]!==d[1]||d[i+2]!==d[2]||d[i+3]!==d[3])return {shot:c.toDataURL()};return {shot:''}}catch{return {shot:'?'}}};const key=(type,key,code,n)=>{const e=new KeyboardEvent(type,{key,code,bubbles:true});Object.defineProperty(e,'keyCode',{get:()=>n});Object.defineProperty(e,'which',{get:()=>n});document.body.dispatchEvent(e)};const wait=ms=>new Promise(r=>setTimeout(r,ms));addEventListener('load',async()=>{await wait(300);key('keydown','Enter','Enter',13);key('keyup','Enter','Enter',13);document.querySelector('canvas,button')?.click();await wait(500);const a=look();key('keydown','ArrowRight','ArrowRight',39);key('keydown','d','KeyD',68);await wait(500);const b=look();key('keyup','ArrowRight','ArrowRight',39);key('keyup','d','KeyD',68);key('keydown',' ','Space',32);await wait(250);const c=look();key('keyup',' ','Space',32);say({done:true,blank:c.shot===''||(c.shot===undefined&&!c.text),still:!!a.shot&&a.shot===b.shot&&b.shot===c.shot})})})()<\/script>`;

function testGame(html, into) {
  return new Promise(resolve => {
    const frame = el('iframe', 'tester'), errors = [];
    frame.setAttribute('sandbox', 'allow-scripts');
    const end = last => { clearTimeout(timer); removeEventListener('message', heard); frame.remove(); resolve([...new Set([...errors, ...last])].slice(0, 4)); };
    const heard = e => {
      const m = e.source === frame.contentWindow && e.data?.gameTest;
      if (!m) return;
      if (m.error) errors.push(m.error);
      if (m.done) end(m.blank ? ['ekran jest pusty, nic nie jest narysowane'] : m.still ? ['po wciśnięciu strzałki w prawo, D i spacji nic się nie rusza'] : []);
    };
    const timer = setTimeout(() => end(['gra się nie wczytała albo się zawiesiła']), 8000);
    addEventListener('message', heard);
    into.append(frame);
    // treść dopiero po chwili: wstawiona od razu, gra startuje w ramce o rozmiarze 0×0
    setTimeout(() => { frame.srcdoc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + HARNESS) : HARNESS + html; }, 100);
    $('#log').scrollTop = $('#log').scrollHeight;
  });
}

// Rozmawiasz prosto z koderem. Nie pyta o zgodę na zapis i nie staje sam: kolejne zadania, test
// w podglądzie i poprawki prowadzi aplikacja. Zatrzymuje się tylko z pytaniem albo z opisanym problemem.
async function agent(text, clear) {
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  chat.messages.push({ role: 'user', content: text });
  clear();
  draw();
  const reply = { role: 'assistant', content: '', steps: [], notes: [], info: 'Koder' };
  let box = message(reply).children[0], note = '', tokens = 0, plan = [], at = [], scene = null, code = '', status = 'Czytam, o co chodzi…';
  busy = new AbortController();
  paintSend();
  const paint = () => {
    box.replaceChildren();
    if (plan.length) box.append(Jak.todo(plan, at));
    showSteps(box, reply.steps);
    for (const n of reply.notes) box.append(el('div', 'agent-note', n));
    if (note) box.append(el('div', 'text', note));
    box.append(thinking(status));
    if (scene) box.append(scene);
    $('#log').scrollTop = $('#log').scrollHeight;
  };
  const show = next => { status = next; paint(); };
  const count = n => { tokens += n; window.Konto?.addTokens(n); };
  try {
    const before = chat.messages.findLast(m => m.todo);
    const made = i => Array.isArray(before.todo.at) ? before.todo.at.includes(i) : i < before.todo.at;
    let file = chat.messages.flatMap(m => m.steps || []).map(x => x.label).filter(x => /^Zapisuje .*\.\w+$/.test(x)).map(x => x.slice(9)).at(-1);
    const more = before && before.todo.plan.some((_, i) => !made(i)) && /^\s*(kontyn|dalej|dokończ|dokoncz)/i.test(text);
    if (more && file) {
      plan = before.todo.plan;
      at = plan.map((_, i) => i).filter(made);
    } else {
      show(status);
      const r = await post('api/agent/step', { messages: chat.messages.map(({ role, content }) => ({ role, content })), file, coding: $('#coding').value, memory: window.Jak?.facts() }, busy.signal);
      if (r.error) throw new Error(r.error);
      count(r.tokens);
      const s = r.step;
      if (s.action === 'ask') reply.content = `[[PYTANIE: ${[s.say, ...(s.options || [])].map(o => String(o).replace(/[\]|\n]/g, ' ')).join(' | ')}]]`;
      else if (s.action !== 'build') reply.content = s.say;
      else {
        note = s.say;
        file = s.file || file || 'gra/index.html';
        plan = s.tasks?.length ? s.tasks.map(String) : [text];
      }
    }
    if (plan.length) {
      let job = 'Zadanie:\n' + chat.messages.filter(m => m.role === 'user').slice(-6).map(m => m.content).join('\n');
      const page = /\.html?$/i.test(file), failed = new Set();
      let saved = false;
      const write = async content => {
        const t = await post('api/agent/tool', { action: 'write', path: file, content, backup: !saved }, busy.signal);
        if (t.error) throw new Error(t.error);
        saved = true;
        reply.steps.push({ label: 'Zapisuje ' + file, detail: content.slice(0, 3000) });
        window.chickenSync?.();
      };
      for (let i; (i = plan.findIndex((_, k) => !at.includes(k) && !failed.has(k))) >= 0;) {
        const added = heard(chat, reply);
        if (added) { box = added.box; job += '\nDodatkowo: ' + added.text; }
        let draft = '', errors = [], whole = false;
        // najpierw cały plik, potem łatanie samego miejsca błędu; dwie ostatnie próby robi Mądry
        for (let attempt = 0; attempt < 6 && !at.includes(i); attempt++) {
          code = '';
          scene ||= Scena.scena(Scena.sceneFor(job), () => code);
          const coding = attempt >= 4 ? 'madry' : $('#coding').value;
          show(errors.length ? `${attempt >= 4 ? 'Mądry poprawia' : 'Poprawiam'} błąd: ${errors[0]}` : `Koduję (${i + 1} z ${plan.length}): ${plan[i]}…`);
          const fix = errors.length ? '\n\nTest w przeglądarce pokazał błędy, napraw je:\n- ' + errors.join('\n- ') : '';
          const w = await writing({ path: file, messages: [{ role: 'user', content: job + fix }], coding, tasks: plan, now: i, draft, errors: whole ? [] : errors }, busy.signal, text => { code = text; });
          count(w.tokens);
          // koder nic nie zmienił, a gra działa: to zadanie było już zrobione wcześniej
          if (w.same && !errors.length && !draft && attempt && (!page || !(await testGame(w.content, box)).length)) {
            at = [...at, i];
            reply.notes.push('To już było w grze, sprawdź: ' + plan[i] + '.');
            break;
          }
          if (w.bad) { whole = w.fragment; continue; }
          let found = [];
          if (page) {
            show('Testuję w podglądzie, zanim Ci dam…');
            found = await testGame(w.content, box);
            if (busy.signal.aborted) throw new DOMException('', 'AbortError');
          }
          if (found.length) {
            // ten sam błąd po łataniu: następnym razem przepisuje całość
            whole = w.fragment && found[0] === errors[0];
            draft = w.content; errors = found;
            reply.notes.push('Test znalazł błąd: ' + found.join('; '));
            continue;
          }
          await write(w.content);
          at = [...at, i];
          reply.notes.push((errors.length ? 'Naprawione. ' : '') + 'Napisane' + (page ? ', gra się uruchamia: ' : ': ') + plan[i] + '.');
        }
        if (at.includes(i)) continue;
        // nic jeszcze nie działa: zamiast stawać, robi najpierw najprostszą wersję i od niej idzie dalej
        if (page && !saved && !at.length) {
          code = '';
          show('Robię najprostszą działającą wersję…');
          const simple = job + '\n\nNa razie zrób najprostszą działającą wersję: postać sterowana strzałkami i jedna rzecz z gry. Bez dodatków.';
          const w = await writing({ path: file, messages: [{ role: 'user', content: simple }], coding: 'madry' }, busy.signal, text => { code = text; });
          count(w.tokens);
          if (!(await testGame(w.content, box)).length) {
            await write(w.content);
            reply.notes.push('Na razie działa prosta wersja. Dokładam resztę.');
            failed.add(i);
            continue;
          }
        }
        failed.add(i);
        if (saved) reply.notes.push('Pomijam na razie: ' + plan[i] + '. Zostaje ostatnia działająca wersja.');
        // nie ma jeszcze żadnej działającej wersji: dalej nie ma na czym budować
        if (!saved && !at.length && draft) {
          await write(draft);
          reply.content = `Potrzebuję Twojej pomocy. Nie umiem naprawić błędu: ${errors.join('; ')}. Plik ${file} zapisałem, ale nie działa. Opisz grę prościej albo napisz, co zmienić.`;
          break;
        }
      }
      if (!reply.content) {
        const list = ok => plan.filter((_, i) => at.includes(i) === ok).join(', ');
        reply.content = at.length >= plan.length
          ? `Gotowe, plik: ${file}.${page ? ' Sprawdziłem w podglądzie, że się uruchamia i reaguje na klawisze. Zagraj i napisz, co nie działa.' : ''}`
          : `Potrzebuję Twojej pomocy. Działa: ${list(true) || 'jeszcze nic'}. Nie wyszło mi: ${list(false)}. Opisz to dokładniej albo napisz „dalej”.`;
      }
    }
  } catch (e) {
    reply.content = e.name === 'AbortError' ? '(zatrzymano)' : 'Błąd: ' + e.message;
  }
  busy = null;
  if (scene) scene.done = true;
  if (plan.length) reply.todo = { plan, at };
  if (tokens) { chat.tokens += tokens; reply.info += ' · ' + tokens + ' tokenów'; }
  chat.messages.push(reply);
  save(); draw();
  window.chickenSync?.();
  rename(chat);
}

// generator obrazu przerywa pracę i oddaje to, co zdążył narysować
function cancel() { post('api/stop', {}).catch(() => {}); }

// przycisk: ■ zatrzymuje, a gdy w polu jest tekst, ↑ dodaje go do kolejki
// zlecenie z telefonu robione w otwartym właśnie czacie (window.zdalne ustawia remote.js)
const fromPhone = () => window.zdalne && current?.messages.some(m => m.live);

function paintSend() {
  const stop = (occupied() || fromPhone()) && !$('#input').value.trim();
  $('#send').textContent = stop ? '■' : '↑';
  $('#send').title = stop ? 'Zatrzymaj' : occupied() ? 'Dodaj do kolejki' : 'Wyślij';
}

function paintQueue() {
  $('#queue').replaceChildren(...queue.map((text, i) => {
    const row = el('div', 'queued'), drop = icon('close', button('', () => { queue.splice(i, 1); paintQueue(); }));
    drop.title = 'Usuń z kolejki';
    row.append(el('span', '', text), el('small', '', 'w kolejce'), drop);
    return row;
  }));
}

// wiadomość wysłana, gdy agent pracuje, nie czeka na koniec: trafia do rozmowy między krokami.
// Prośby o obraz, muzykę i 3D zostają w kolejce. Oddaje { text, box } albo null.
function heard(chat, reply) {
  if (!queue.length || intent(queue[0])) return null;
  const text = queue.shift();
  paintQueue();
  if (reply.steps.length) chat.messages.push({ ...reply, content: reply.content || 'Przechodzę do Twojej nowej wiadomości.' });
  chat.messages.push({ role: 'user', content: text });
  reply.steps = [];
  reply.content = '';
  draw();
  return { text, box: message(reply).children[0] };
}

// „odpal grę w przeglądarce” otwiera ostatnio zapisaną grę w bocznym panelu, zamiast ją przepisywać
// krótka prośba o uruchomienie, bez słów o zmianach w kodzie
const PLAY = /^\s*(prosz[eę]\s+)?(odpal|uruchom|otw[oó]rz|w[lł][aą]cz|poka[zż]|zagraj)(?!\p{L})/iu;
const CODE_WORDS = /(?<!\p{L})(zr[oó]b|dodaj|popraw|zmie[nń]|napraw|napisz|[zż]eby|aby|by|kart[aęyeę]?|stron[aęyeę]|kod)(?!\p{L})|https?:\/\/|\.(pl|com)(?!\p{L})/iu;
const wantsPlay = text => PLAY.test(text) && !CODE_WORDS.test(text) && !/d[zź]wi[eę]k|muzyk/i.test(text)
  && text.trim().split(/\s+/).length <= 8 && (/gr[aęyeą]|przegl|boczn/i.test(text) || text.trim().split(/\s+/).length <= 2);
function playCommand(text, clear) {
  if (mode !== 'code' || !folder || !wantsPlay(text)) return null;
  const path = current?.messages.flatMap(m => m.steps || []).map(x => x.label).filter(x => /^Zapisuje .*\.html?$/i.test(x)).map(x => x.slice(9)).at(-1);
  return (async () => {
    if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
    const chat = current;
    let answer;
    if (!['max', 'ultra'].includes(window.Konto?.plan())) answer = 'Przeglądarka jest od planu Max.' + (path ? ' Plik gry: ' + path : '');
    else if (!window.chickenBrowser) answer = 'Boczna przeglądarka działa tylko w oknie aplikacji na komputerze.';
    else try {
      const r = await (await fetch('api/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: path || '', text }) })).json();
      if (r.error) throw new Error(r.error);
      window.chrome.webview.postMessage('browser:' + r.url);
      answer = `Otworzyłem grę w bocznej przeglądarce (${r.path}). Kliknij w nią, żeby działały klawisze.`;
    } catch (e) { answer = 'Błąd: ' + e.message; }
    chat.messages.push({ role: 'user', content: text }, { role: 'assistant', content: answer, info: 'Przeglądarka' });
    clear();
    save(); draw();
  })();
}

// za co należą się monetki: gotowy plik z generatora albo napisany kod
function earned(m) {
  const file = String(m.media || '');
  if (/\.(png|jpg)$/.test(file)) return 'obraz';
  if (/\.(flac|mp3|wav)$/.test(file)) return 'muzyka';
  if (/\.glb$/.test(file)) return '3d';
  const wrote = m.steps?.some(s => s.label.startsWith('Zapisuje ') && !s.label.endsWith('(odrzucone)'));
  return wrote || /```[\s\S]{80,}?```/.test(m.content) ? 'kod' : '';
}

// jedna praca naraz; po niej model bierze następną wiadomość z kolejki
async function work(job) {
  working = true;
  const before = current?.messages.at(-1);
  try { await job(); }
  finally {
    const last = current?.messages.at(-1);
    if (last && last !== before && last.role === 'assistant' && last.content !== '(zatrzymano)') {
      window.Fx?.answered(last);
      const za = earned(last);
      if (za) window.Konto?.earn(za);
    }
    working = false;
    busy = null;
    const next = queue.shift();
    paintQueue();
    if (next !== undefined) work(() => send(next));
    paintSend();
  }
}

function submit() {
  const text = $('#input').value.trim();
  if (!text && !occupied() && fromPhone()) return window.zdalne.stop();
  if (!occupied()) return work(send);
  if (!text) return busy?.abort();
  queue.push(text);
  $('#input').value = '';
  grow();
  paintQueue();
  paintSend();
}

// queued: wiadomość z kolejki; pole tekstowe może już mieć następną, więc go nie ruszamy
async function send(queued) {
  const text = (queued ?? $('#input').value).trim();
  if (!text) return;
  const clear = () => { if (queued === undefined && $('#input').value.trim() === text) $('#input').value = ''; };
  if (/(z )?innego (komputera|urz[aą]dzenia)/i.test(text) && await window.Projects?.fromOtherDevice()) return;
  const fact = window.Jak?.remember(text);
  if (fact) {
    if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
    current.messages.push({ role: 'user', content: text }, { role: 'assistant', content: 'Zapamiętałem: ' + fact + '\nMożesz to usunąć w Ustawieniach.', info: 'Pamięć' });
    clear(); save(); draw();
    return;
  }
  const game = playCommand(text, clear);
  if (game) return game;
  const tab = window.chickenBrowser && window.tabCommand?.(text, clear);
  if (tab) return tab;
  // przeglądarka była przed chwilą w użyciu: „załóż konto” dotyczy tej strony, nawet po zwykłej odpowiedzi w międzyczasie
  const browsing = current?.messages.slice(-12).some(m => m.info === 'Przeglądarka');
  const url = site(text, browsing);
  if (url !== null) return browse(text, url, clear, browsing);
  const made = mode === 'chat' && intent(text);
  if (made) { clear(); return make(...made); }
  const limit = window.Konto?.blocked();
  if (limit) {
    window.chickenSync?.();
    if (!$('#input').value) $('#input').value = text;  // wiadomość z kolejki nie przepada
    return tell(limit + ' Poczekaj albo kup wyższy plan.');
  }
  // po wygenerowaniu „załóż mu skarpetkę” to poprawka, a „ok, dzięki” zwykła rozmowa
  // tylko wiadomość, która brzmi jak poprawka: inaczej po kołysance każde zdanie stawało się muzyką
  const previous = mode === 'chat' && CHANGE.test(text) && !/https?:\/\//i.test(text) && lastMade(current?.messages);
  if (previous) {
    busy = new AbortController();
    const think = thinking(previous.kind === 'obraz' ? 'Patrzę na obraz…' : 'Myślę…');
    $('#log').append(think);
    $('#log').scrollTop = $('#log').scrollHeight;
    const plan = await brief(text, null, previous);
    think.remove();
    const stopped = busy.signal.aborted;
    busy = null;
    if (stopped) return;
    if (plan.akcja === 'zmiana') { clear(); return make(plan.kind, text, false, plan); }
  }
  if (mode === 'code') {
    if (!folder && !current && await ask('W trybie Code mogę działać jak agent: czytać i zmieniać pliki w wybranym folderze. Wybrać folder?', 'Wybierz')) await chooseFolder();
    if (folder) return agent(text, clear);
  }
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  chat.messages.push({ role: 'user', content: text });
  clear();
  draw();
  const reply = { role: 'assistant', content: '', info: '' };
  const body = message(reply), box = body.children[0];
  const think = thinking(doing(text));
  box.append(think);
  busy = new AbortController();
  paintSend();
  const stop = busy.signal;
  const flush = typer(box, reply, busy.signal);
  let use = mode, raw = '';
  try {
    // wcześniejsze generowania model widzi jako swoje polecenia, więc wie, jak je wydawać
    let history = chat.messages.map(m => ({ role: m.role, content: m.ask ? `[[GENERUJ:${m.kind}]] ${m.ask}` : m.content }));
    if (game3d(text, { messages: chat.messages.slice(0, -1) })) {
      reply.models = await makeModels(text, box, busy.signal, reply);
      if (reply.models.length) {
        history[history.length - 1].content += with3d(reply.models);
        use = 'code';  // w Chat odpowiedź ma limit długości, gra musi być cała
      }
      box.replaceChildren(think);
      if (busy.signal.aborted) throw new DOMException('', 'AbortError');
    }
    const res = await fetch('api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: busy.signal,
      body: JSON.stringify({ mode: use, effort: $('#effort').value, coding: $('#coding').value, memory: window.Jak?.facts(), messages: history })
    });
    if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    raw = reply.content;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buf + value).split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const d = JSON.parse(line);
        if (d.error) throw new Error(d.error);
        if (d.model) reply.info = $('#model').textContent = d.model;
        if (d.text) {
          raw += d.text;
          // polecenia dla generatora nie pokazujemy użytkownikowi
          reply.content = use === 'chat' && '[[GENERUJ'.startsWith(raw.trimStart().slice(0, 9)) ? '' : raw;
        }
        if (d.tokens) { window.Konto?.addTokens(d.tokens); chat.tokens += d.tokens; reply.info += ' · ' + d.tokens + ' tokenów'; }
      }
    }
  } catch (e) {
    reply.content += (reply.content ? '\n\n' : '') + (e.name === 'AbortError' ? '(zatrzymano)' : 'Błąd: ' + e.message);
  }
  await flush();
  const order = use === 'chat' && !stop.aborted && reply.content === '' && raw.match(/\[\[GENERUJ:\s*(obraz|muzyka|3d)\]\]\s*([^\n]*)/i);
  if (order) {
    busy = null;
    return make(order[1].toLowerCase(), order[2].trim() || text, true);
  }
  if (!reply.content) reply.content = raw;
  if (reply.tasks) {  // karta kodu dostaje wynik
    reply.tasks.at(-1).state = busy.signal.aborted || !reply.content.includes('```') ? 'fail' : 'done';
    body.querySelector('.tasks')?.draw();
  }
  busy = null;
  chat.messages.push(reply);
  save();
  // bez draw(): przerysowanie całej rozmowy mignęłoby po płynnym pisaniu
  render(box, reply.content);
  showModels(box, reply.models);
  body.querySelector('.meta').textContent = reply.info;
  // message() dostało pustą odpowiedź, więc przyciski muszą dostać gotową
  const [copy, again] = body.querySelectorAll('.foot button');
  copy.onclick = () => navigator.clipboard.writeText(reply.content);
  again.onclick = () => retry(reply);
  if (!stop.aborted && current === chat) box.querySelector('.artifact')?.click();
  list();
  rename(chat, reply.info.split(' · ')[0]);  // ten sam model, żeby nie ładować drugiego
}

document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.querySelectorAll('.menu select').forEach(s => {
  s.value = localStorage.getItem('chicken-' + s.id) || s.value;
  s.addEventListener('change', () => { localStorage.setItem('chicken-' + s.id, s.value); picker(); });
});
$('#picker').addEventListener('toggle', picker);
// menu zamyka się po kliknięciu obok albo po wybraniu akcji
document.addEventListener('click', e => document.querySelectorAll('.menu[open]').forEach(d => {
  if (!d.contains(e.target) || e.target.closest('#plus button, #me-menu button')) d.open = false;
}));
// szybki i lepszy kod potrzebują osobnych modeli: pobranie dopiero po zgodzie
let pulling = false;
async function needCoder() {
  const level = $('#coding').value;
  const want = { szybki: ['fast', 'Szybkie kodowanie potrzebuje modelu Qwen2.5-Coder 7B (4,7 GB)'], lepszy: ['best', 'Lepsze kodowanie potrzebuje modelu Qwen3.5 4B (3,3 GB)'] }[level];
  if (mode !== 'code' || !want || pulling) return;
  try {
    if ((await (await fetch('api/coder')).json())[want[0]]) return;
    if (!await ask(want[1] + '. Pobrać? Do tego czasu koduje inny model.', 'Pobierz') || pulling) return;
    pulling = true;
    const res = await fetch('api/coder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level }) });
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '', ok = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buf + value).split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const d = JSON.parse(line);
        if (d.error) throw new Error(d.error);
        if (d.total && d.completed) $('#pulling').textContent = ' pobieram ' + Math.floor(100 * d.completed / d.total) + '%';
        if (d.status === 'success') ok = true;
      }
    }
    if (!ok) throw new Error('pobieranie przerwane');
    tell('Model do kodu jest gotowy.');
  } catch (e) { tell('Nie udało się pobrać modelu: ' + e.message); }
  pulling = false;
  $('#pulling').textContent = '';
}
$('#coding').addEventListener('change', needCoder);
document.querySelector('[data-mode="code"]').addEventListener('click', needCoder);

$('#send').onclick = submit;
$('#make-image').onclick = () => { if (!occupied()) work(() => make('obraz')); };
$('#make-music').onclick = () => { if (!occupied()) work(() => make('muzyka')); };
$('#make-3d').onclick = () => { if (!occupied()) work(() => make('3d')); };
$('#input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if ($('#input').value.trim()) submit(); } };
$('#new').onclick = () => { if (!occupied()) { current = null; closePanel(); draw(); $('#input').focus(); } };
$('#search').oninput = list;
$('#menu').onclick = document.querySelector('[data-toggle-side]').onclick = () => $('#side').classList.toggle('hidden');
$('#close').onclick = closePanel;
$('#tab-view').onclick = () => showCode(false);
$('#tab-code').onclick = () => showCode(true);
$('#panel-copy').onclick = () => navigator.clipboard.writeText($('#panel pre').textContent);
$('#input').oninput = () => { grow(); paintSend(); };
setInterval(paintSend, 300);  // pole bywa czyszczone w trakcie pracy
$('#search-btn').onclick = () => { $('#search').hidden = !$('#search').hidden; if ($('#search').hidden) { $('#search').value = ''; list(); } else $('#search').focus(); };
$('#browser-btn').onclick = () => {
  if (!['max', 'ultra'].includes(window.Konto?.plan())) return tell('Przeglądarka jest od planu Max.');
  if (window.chickenBrowser) window.chrome.webview.postMessage('browser:');
  else tell('Wbudowana przeglądarka pojawi się po zamknięciu i ponownym otwarciu aplikacji.');
};
$('#folder').onclick = () => { if (!busy) chooseFolder(); };
fetch('api/folder').then(r => r.json()).then(r => { folder = r.folder || ''; showFolder(); }).catch(showFolder);
const openSettings = () => { window.Konto?.draw(); if (!$('#settings').open) $('#settings').showModal(); };
$('#settings-btn').onclick = $('#usage-btn').onclick = openSettings;
addEventListener('keydown', e => { if (e.ctrlKey && e.key === ',') { e.preventDefault(); openSettings(); } });
$('#help-btn').onclick = () => tell('Enter wysyła, Shift+Enter robi nową linię, Ctrl+, otwiera ustawienia.\n\nChat: rozmowa, obrazy, muzyka i 3D (menu ＋).\nCode: gry i strony, a po wybraniu folderu agent pracuje na plikach.');
$('#signout-btn').onclick = () => $('#logout').click();
$('#me-menu').addEventListener('toggle', () => window.Konto?.draw());
$('#settings-close').onclick = () => $('#settings').close();
// studio i gry mają własne okna, więc ustawienia się wtedy chowają
['#studio-btn', '#games-btn'].forEach(id => $(id).addEventListener('click', () => $('#settings').close()));
// konto wczytuje się później: powitanie i blokada effortu muszą się odświeżyć
addEventListener('konto', () => { picker(); if ($('#hello')) $('#hello').textContent = hello(); });
setMode(mode);
needCoder();  // gdy aplikacja otwiera się od razu w trybie kodu
