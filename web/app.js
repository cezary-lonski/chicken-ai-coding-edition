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
    content.prepend(...(m.todo ? [Jak.todo(m.todo.plan, m.todo.at, true)] : []), ...steps.children, ...(m.notes || []).map(n => el('div', 'note', n)));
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
  coding: { szybki: ['Chicken Code Szybki', 'Coder 7B, do większości zadań'], madry: ['Chicken Code Mądry', 'Coder 14B, dużo wolniej'] }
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

// obrazek z generatora jako mały sprite: bez białego tła, 64×64 piksele
async function sprite(what) {
  const img = new Image();
  img.src = await Studio.generate('obraz', what + ', pixel art game sprite, 16-bit, single object, centered, plain white background');
  await img.decode();
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 64;
  g.drawImage(img, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64), px = d.data, seen = new Set();
  const edge = [];
  for (let i = 0; i < 64; i++) edge.push(i, 63 * 64 + i, i * 64, i * 64 + 63);
  // tło to jasne piksele połączone z brzegiem (biel wewnątrz kurczaka zostaje)
  while (edge.length) {
    const p = edge.pop(), at = p * 4;
    if (seen.has(p) || Math.min(px[at], px[at + 1], px[at + 2]) < 225) continue;
    seen.add(p); px[at + 3] = 0;
    if (p % 64) edge.push(p - 1);
    if (p % 64 < 63) edge.push(p + 1);
    if (p >= 64) edge.push(p - 64);
    if (p < 4032) edge.push(p + 64);
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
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

// czaty, w których zgodziłeś się na zapis bez pytania (do zamknięcia aplikacji)
const trusted = new WeakSet();

async function agent(text, clear) {
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  chat.messages.push({ role: 'user', content: text });
  clear();
  draw();
  const reply = { role: 'assistant', content: '', steps: [], notes: [], info: 'Agent' };
  let box = message(reply).children[0], note = '';
  busy = new AbortController();
  paintSend();
  const history = chat.messages.map(({ role, content }) => ({ role, content }));
  const paint = () => { box.replaceChildren(); if (plan.length) box.append(Jak.todo(plan, at)); showSteps(box, reply.steps); for (const n of reply.notes) box.append(el('div', 'note', n)); if (note) box.append(el('div', 'text', note)); box.append(thinking(status)); if (live) box.append(live); $('#log').scrollTop = $('#log').scrollHeight; };
  let tokens = 0, repeats = 0, idle = 0, plan = [], at = [], live = null, asked = 0, status = 'Model tekstowy czyta Twoją wiadomość…';
  const show = text => { status = text; paint(); };
  const written = new Map(), tried = new Map();
  // użytkownik rozmawia z modelem tekstowym; koder dostaje od niego zlecenia i pracuje w tle
  // pierwszy niezrobiony task od modelu tekstowego (-1: nie ma albo zadania są od kodera)
  let bossTasks = false;
  const next = () => bossTasks ? plan.findIndex((_, i) => !at.includes(i)) : -1;
  // koder skończył: model tekstowy mówi użytkownikowi, co powstało
  const finish = async said => {
    show('Model tekstowy pisze odpowiedź…');
    const did = reply.steps.map(x => x.label).join('\n');
    const told = await talk([{ role: 'user', content: `Prosiłem: ${text}\nZrobione funkcje: ${plan.filter((_, i) => at.includes(i)).join(', ') || 'brak danych'}\nWykonane kroki:\n${did}\nRaport kodera: ${said}` }], 'report').catch(() => ({ say: said }));
    reply.content = told.say || said;
  };
  const mainFile = () => {
    const paths = [...chat.messages.flatMap(m => m.steps || []), ...reply.steps].map(x => x.label).filter(x => x.startsWith('Zapisuje ')).map(x => x.slice(9).replace(' (odrzucone)', ''));
    return paths.findLast(p => /\.html?$/i.test(p)) || paths.at(-1);
  };
  // zapis bez pytania, jeśli w tym czacie zgodziłeś się „zawsze”
  const confirmSave = async (message, ok) => {
    if (trusted.has(chat)) return true;
    const answer = await ask(message, ok, 'Zawsze w tej sesji');
    if (answer === 'zawsze') trusted.add(chat);
    return !!answer;
  };
  // Zadania po kolei prowadzi aplikacja, nie koder: mały model po jednym mówił „gotowe” i stawał.
  const allTasks = async (path, job) => {
    const failed = new Set();
    let refused = false;
    for (let i; !refused && (i = plan.findIndex((_, k) => !at.includes(k) && !failed.has(k))) >= 0;) {
      const more = heard(chat, reply);
      if (more) { box = more.box; text = more.text; job += '\n\nDodatkowo od użytkownika: ' + text; }
      for (let attempt = 0; attempt < 2 && !at.includes(i); attempt++) {
        live = el('pre', 'live-code');
        show(`Koder robi zadanie ${i + 1} z ${plan.length}: ${plan[i]}…`);
        const w = await writing({ path, messages: [{ role: 'user', content: job }], coding: $('#coding').value, tasks: plan, now: i }, busy.signal, code => {
          live.textContent = code.split('\n').slice(-14).join('\n');
          $('#log').scrollTop = $('#log').scrollHeight;
        });
        live = null;
        tokens += w.tokens;
        window.Konto?.addTokens(w.tokens);
        if (w.bad) continue;
        if (!await confirmSave(`Zapisać plik ${path}?\n\nZadanie: ${plan[i]}`, 'Zapisz')) { refused = true; break; }
        if (busy.signal.aborted) throw new DOMException('', 'AbortError');
        const t = await post('api/agent/tool', { action: 'write', path, content: w.content }, busy.signal);
        if (t.error) throw new Error(t.error);
        reply.steps.push({ label: 'Zapisuje ' + path, detail: w.content.slice(0, 3000) });
        at = [...at, i];
        reply.notes.push('Koder zrobił już: ' + plan[i] + '.');
        window.chickenSync?.();
      }
      if (!at.includes(i)) failed.add(i);
    }
    // „gotowe” tylko, gdy naprawdę wszystko
    if (at.length >= plan.length) await finish('Wszystkie zadania zrobione.');
    else reply.content = `Jeszcze nie wszystko. Zrobione: ${plan.filter((_, i) => at.includes(i)).join(', ') || 'nic'}. Zostało: ${plan.filter((_, i) => !at.includes(i)).join(', ')}. Napisz „dalej”, to spróbuję jeszcze raz.`;
  };
  const talk = async (messages, kind = true) => {
    const r = await post('api/agent/step', { boss: kind, messages, memory: window.Jak?.facts() }, busy.signal);
    if (r.error) throw new Error(r.error);
    tokens += r.tokens;
    window.Konto?.addTokens(r.tokens);
    return r.step;
  };
  const question = s => `[[PYTANIE: ${[s.say, ...(s.options || [])].map(o => String(o).replace(/[\]|\n]/g, ' ')).join(' | ')}]]`;
  const order = (s, words) => {
    const task = `${s.task || words}\n\nProśba użytkownika własnymi słowami: ${words}`;
    reply.steps.push({ label: 'Zleca koderowi', detail: task.slice(0, 3000) });
    return 'Zlecenie:\n' + task;
  };
  try {
    paint();
    const first = await talk(history);
    const job = first.action === 'code';
    if (first.action === 'ask') reply.content = question(first);
    else if (!job) reply.content = first.say;
    else {
      note = first.say || '';
      let left = '';
      const before = chat.messages.findLast(m => m.todo);
      const made = i => Array.isArray(before.todo.at) ? before.todo.at.includes(i) : i < before.todo.at;
      if (before && before.todo.plan.some((_, i) => !made(i)) && (before.coderAsked || /^\s*(kontyn|dalej|dokończ|dokoncz)/i.test(text))) {
        plan = before.todo.plan;
        at = plan.map((_, i) => i).filter(made);
        left = `\n\nZostało do zrobienia z poprzedniej pracy:\n- ${plan.filter((_, i) => !made(i)).join('\n- ')}\nZapisane już pliki: ${before.steps.map(x => x.label).filter(x => x.startsWith('Zapisuje')).join(', ')}`;
      }
      history.splice(0, history.length, { role: 'user', content: order(first, text) + left });
      if (!plan.length) plan = (first.tasks || []).slice(0, 7).map(String);
    }
    bossTasks = plan.length > 0;  // zadania od modelu tekstowego odhacza tylko raport kodera
    // „dalej” przy niedokończonej grze: od razu kolejne zadania na tym samym pliku
    let loop = job;
    if (loop && at.length && next() >= 0 && mainFile()) { await allTasks(mainFile(), history[0].content); loop = false; }
    for (let i = 0; loop; i++) {
      const more = heard(chat, reply);
      if (more) {
        box = more.box; text = more.text; i = 0;
        // nową wiadomość też czyta model tekstowy, koder dostaje tylko zmianę w zleceniu
        const s = await talk(chat.messages.map(({ role, content }) => ({ role, content })));
        note = s.say || '';
        if (s.action === 'ask') { reply.content = question(s); break; }
        if (s.action === 'code') { history.push({ role: 'user', content: 'Zmiana, ważniejsza niż wcześniejsze. ' + order(s, text) }); if (bossTasks) plan = plan.concat((s.tasks || []).slice(0, 4).map(String)); }
      }
      if (i === 30) { reply.content = 'Zrobiłem 30 kroków i się zatrzymuję. Napisz „dalej”, jeśli mam kontynuować.'; break; }
      show('Koder wybiera następny krok…');
      const r = await post('api/agent/step', { messages: history, coding: $('#coding').value, memory: window.Jak?.facts() }, busy.signal);
      if (r.error) throw new Error(r.error);
      const s = r.step;
      tokens += r.tokens;
      window.Konto?.addTokens(r.tokens);
      // w trakcie myślenia przyszła wiadomość: tego kroku już nie wykonuje
      if (queue.length && !intent(queue[0])) continue;
      if (s.action === 'write' && s.path) {
        show(`Koder pisze plik ${s.path}…`);
        live = el('pre', 'live-code');
        paint();
        const w = await writing({ path: s.path, messages: history, coding: $('#coding').value, tasks: bossTasks ? plan : [], now: next() }, busy.signal, code => {
          live.textContent = code.split('\n').slice(-14).join('\n');
          $('#log').scrollTop = $('#log').scrollHeight;
        });
        live = null;
        if (w.bad) {  // nic nowego albo ucięty plik: nie zapisujemy
          if (bossTasks && next() >= 0 && mainFile()) { await allTasks(mainFile(), history[0].content); break; }
          if (++repeats === 3) { reply.content = 'Koder nie robi postępów. Napisz dokładniej, co zmienić.'; break; }
          history.push({ role: 'user', content: 'Wynik:\nTen zapis nic nie zmienia albo gubi kod, więc go pominąłem. Zrób coś innego albo zakończ (done).' });
          continue;
        }
        s.content = w.content;
        tokens += w.tokens;
        window.Konto?.addTokens(w.tokens);
      }
      // treści zapisanych plików nie trzymamy w historii: zapchałyby pamięć modelu
      history.push({ role: 'assistant', content: JSON.stringify(s.action === 'write' ? { ...s, content: '(cała treść zapisana w pliku)' } : s) });
      if (!plan.length && Array.isArray(s.plan) && s.plan.length > 1) plan = s.plan.slice(0, 8).map(String);
      if (s.action === 'ask') {
        // pytanie kodera trafia do modelu tekstowego: sam odpowiada albo pyta użytkownika
        if (++asked > 2) { history.push({ role: 'user', content: 'Wynik:\nNie pytaj więcej, wybierz sam i pisz (write).' }); continue; }
        show('Koder ma pytanie, model tekstowy je czyta…');
        const q = await talk([...chat.messages.map(({ role, content }) => ({ role, content })), { role: 'user', content: 'Koder pyta: ' + s.say }], 'question');
        if (q.action === 'ask') { reply.content = question(q); reply.coderAsked = true; break; }
        const answer = q.task || q.say;
        reply.notes.push(`Koder zapytał: ${s.say} Odpowiedziałem mu: ${answer}`);
        history.push({ role: 'user', content: 'Odpowiedź kierownika: ' + answer });
        continue;
      }
      if (s.action === 'done') {
        // „gotowe” bez żadnej pracy nie przechodzi i niczego nie odhacza
        if (!reply.steps.some(x => /^(Zapisuje|Rysuje|Uruchamia)/.test(x.label) && !x.label.endsWith('(odrzucone)'))) {
          if (++idle === 3) { reply.content = 'Koder nic nie zrobił. Napisz dokładniej, co mam dodać albo poprawić.'; break; }
          history.push({ role: 'user', content: 'Wynik:\nJeszcze nic nie zapisałeś ani nie uruchomiłeś. Zrób teraz write: wybierz plik, który trzeba dopisać lub poprawić.' });
          continue;
        }
        if (next() >= 0 && mainFile()) { await allTasks(mainFile(), history[0].content); break; }
        await finish(s.say);
        break;
      }
      if (s.action === 'write' && written.get(s.path) === s.content) {
        if (next() >= 0) { await allTasks(s.path, history[0].content); break; }
        if (++repeats === 2) { reply.content = s.say; break; }  // zapętlił się, kończymy
        history.push({ role: 'user', content: 'Wynik:\nTen plik ma już dokładnie tę treść. Nie zapisuj go ponownie: uruchom go (run) albo zakończ (done).' });
        continue;
      }
      if (s.action === 'write') {
        const times = reply.steps.filter(x => x.label === 'Zapisuje ' + s.path).length;
        // przy zadaniach ten sam plik rośnie po kawałku, więc limit zależy od ich liczby
        if (times >= (bossTasks ? plan.length + 1 : 2)) {
          if (++repeats === 3) { reply.content = 'Utknąłem: poprawiam w kółko ten sam plik. Sprawdź, co już powstało, i napisz, co zmienić.'; break; }
          history.push({ role: 'user', content: `Wynik:\nPlik ${s.path} był już zapisany wiele razy. Zrób coś innego albo zakończ (done).` });
          continue;
        }
      }
      // ten sam odczyt, obrazek czy polecenie drugi raz: nie wykonujemy, a za trzecim kończymy
      const same = s.action === 'write' ? '' : [s.action, s.path, s.command].join('|');
      if (same && tried.has(same) && !(s.action === 'run' && tried.get(same) !== written.size)) {
        if (++repeats === 3) { reply.content = 'Utknąłem: powtarzam ten sam krok. Napisz dokładniej, co mam zrobić dalej.'; break; }
        history.push({ role: 'user', content: 'Wynik:\nTo już zrobione. Zrób następny krok (write albo image) albo zakończ (done).' });
        continue;
      }
      if (same) tried.set(same, written.size);
      let result, allowed = true;
      if (s.action === 'write') allowed = await confirmSave(`Zapisać plik ${s.path}?\n\n${String(s.content).split('\n').slice(0, 15).join('\n')}\n…`, 'Zapisz');
      if (s.action === 'run') allowed = await ask(`Uruchomić polecenie w folderze?\n\n${s.command}`, 'Uruchom');
      if (s.action === 'image') allowed = await confirmSave(`Narysować obrazek i zapisać jako ${s.path}?\n\n${s.content}`, 'Narysuj');
      if (busy.signal.aborted) throw new DOMException('', 'AbortError');
      if (allowed) {
        if (s.action === 'image') show(`Koder rysuje ${s.path}…`);
        if (s.action === 'run') show('Koder uruchamia polecenie…');
        let t;
        if (s.action === 'image') {
          try { t = await post('api/agent/tool', { action: 'write', path: s.path, content: await sprite(s.content) }, busy.signal); }
          catch (e) { t = { error: e.message }; }
        } else t = await post('api/agent/tool', s, busy.signal);
        result = t.error ? 'Błąd: ' + t.error : t.result;
        if (s.action === 'write' && !t.error) { written.set(s.path, s.content); result += ' Nie zapisuj tej samej treści ponownie: uruchom albo zakończ.'; }
      } else result = 'Użytkownik się nie zgodził. Nie ponawiaj tego kroku.';
      const what = { image: 'Rysuje ' + s.path, list: 'Przegląda folder', read: 'Czyta ' + s.path, write: 'Zapisuje ' + s.path, run: 'Uruchamia: ' + s.command }[s.action] || s.action;
      if (s.action !== 'list' && s.action !== 'read') window.chickenSync?.();
      const failed = !allowed || result.startsWith('Błąd');
      reply.steps.push({ label: what + (allowed ? '' : ' (odrzucone)'), detail: (s.action === 'write' && !failed ? s.content : result).slice(0, 3000) });
      if (!failed && bossTasks) {
        // odhaczamy tylko to jedno zadanie, o które aplikacja właśnie prosiła
        const made = s.action === 'write' ? next() : -1;
        if (made >= 0) { at = [...at, made]; reply.notes.push('Koder zrobił już: ' + plan[made] + '.'); }
      }
      else if (!failed && at.length < plan.length) at = [...at, at.length];
      history.push({ role: 'user', content: 'Wynik:\n' + result });
      // jest już plik: resztę zadań dokłada aplikacja, po jednym
      if (bossTasks && !failed && s.action === 'write' && /\.(html?|py)$/i.test(s.path)) { await allTasks(s.path, history[0].content); break; }
    }
  } catch (e) {
    reply.content = e.name === 'AbortError' ? '(zatrzymano)' : 'Błąd: ' + e.message;
  }
  busy = null;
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
// szybki kod potrzebuje osobnego modelu: pobranie dopiero po zgodzie
let pulling = false;
async function needCoder() {
  if (mode !== 'code' || $('#coding').value !== 'szybki' || pulling) return;
  try {
    if ((await (await fetch('api/coder')).json()).fast) return;
    if (!await ask('Szybkie kodowanie potrzebuje modelu Qwen2.5-Coder 7B (4,7 GB). Pobrać? Do tego czasu koduje mądry.', 'Pobierz') || pulling) return;
    pulling = true;
    const res = await fetch('api/coder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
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
    tell('Szybki model do kodu jest gotowy.');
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
