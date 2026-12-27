'use strict';
const $ = s => document.querySelector(s);
const KEY = 'chicken-chats';
let chats = JSON.parse(localStorage.getItem(KEY) || '[]');
let current = null, mode = localStorage.getItem('chicken-mode') || 'chat', busy = null;

const save = () => localStorage.setItem(KEY, JSON.stringify(chats));
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label, fn) { const b = el('button', '', label); b.onclick = fn; return b; }

// tekst modelu trafia do strony wyłącznie przez textContent, nigdy jako HTML
// born: pozycja słowa w tekście -> kiedy się pokazało (świeże słowa dostają animację)
function render(box, text, born) {
  box.replaceChildren();
  let at = 0;
  text.split('```').forEach((part, i) => {
    const start = at;
    at += part.length + 3;
    if (i % 2 === 0) { if (part.trim()) box.append(words(part.trim(), start + part.length - part.trimStart().length, born)); return; }
    const nl = part.indexOf('\n');
    const lang = part.slice(0, Math.max(nl, 0)).trim() || 'kod';
    const code = part.slice(nl + 1).replace(/\n$/, '');
    if (born) { box.append(coding(code)); return; }  // w trakcie pisania kodu nie pokazujemy
    const wrap = el('div', 'code'), head = el('div');
    head.append(el('span', '', lang));
    if (lang.toLowerCase() === 'html') head.append(button('▶ Podgląd', () => { const frame = $('#preview iframe'); frame.onload = () => frame.focus(); frame.srcdoc = code; $('#preview').showModal(); }));
    head.append(button('Kopiuj', () => navigator.clipboard.writeText(code)));
    wrap.append(head, el('pre', '', code));
    box.append(wrap);
  });
}

function coding(code) {
  const e = el('div', 'think coding'), lines = code ? code.split('\n').length : 0;
  e.style.setProperty('--t', -performance.now() / 1000 + 's');  // przerysowanie nie cofa animacji
  e.append(el('span', 'spin'), el('span', 'shine', 'Koduję…'), el('small', '', lines > 1 ? lines + ' linii' : ''));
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

// znika sam, gdy pierwsze słowo odpowiedzi zastąpi zawartość ramki
function thinking() {
  const e = el('div', 'think'), time = el('small'), t0 = Date.now();
  e.append(el('span', 'spin'), el('span', 'shine', 'Myślę…'), time);
  const timer = setInterval(() => {
    if (!e.isConnected) return clearInterval(timer);
    time.textContent = Math.round((Date.now() - t0) / 1000) + ' s';
  }, 500);
  return e;
}

function message(m) {
  const row = el('div', 'msg' + (m.role === 'user' ? ' user' : ''));
  const body = el('div', 'body');
  if (m.role === 'user') body.textContent = m.content;
  else {
    const img = el('img'); img.src = 'img/avatar_t.png'; img.alt = '';
    const content = el('div');
    render(content, m.content);
    if (m.media) {
      const isImage = m.media.endsWith('.png'), is3d = m.media.endsWith('.glb');
      const out = el(isImage ? 'img' : is3d ? 'model-viewer' : 'audio', isImage ? 'made' : '');
      out.setAttribute('src', m.media);
      if (isImage) out.alt = m.content; else if (is3d) { out.setAttribute('camera-controls', ''); out.setAttribute('auto-rotate', ''); } else out.controls = true;
      content.append(out);
      if (!isImage && !is3d) Live.wave(out);
      if (is3d) { const a = el('a', '', '⬇ Pobierz model 3D (.glb)'); a.href = m.media; a.download = 'kurczak.glb'; content.append(a); }
    }
    body.append(el('b', '', 'Chicken AI'), content, el('div', 'meta', m.info || ''));
    row.append(img);
  }
  row.append(body);
  $('#log').append(row);
  return body;
}

function draw() {
  $('#log').replaceChildren();
  if (current) current.messages.forEach(message);
  else {
    const w = el('div', 'welcome'), img = el('img');
    img.src = 'img/logo_t.png'; img.alt = '';
    w.append(img, el('h2', '', mode === 'code' ? 'Co dziś kodujemy?' : 'Ko ko! W czym pomóc?'));
    $('#log').append(w);
  }
  $('#title').textContent = current ? current.title : 'Nowa rozmowa';
  list();
  $('#log').scrollTop = $('#log').scrollHeight;
}

function list() {
  const q = $('#search').value.toLowerCase();
  $('#chats').replaceChildren(...chats.filter(c => c.mode === mode && c.title.toLowerCase().includes(q)).map(c => {
    const d = el('div', c === current ? 'on' : '');
    d.append(el('span', '', c.title), button('✕', async e => {
      e.stopPropagation();
      if (busy || !await ask('Usunąć rozmowę „' + c.title + '”?', 'Usuń') || busy) return;
      chats = chats.filter(x => x !== c); if (current === c) current = null; save(); draw();
    }));
    d.onclick = () => { if (!busy) { current = c; draw(); } };
    return d;
  }));
  $('#total').textContent = chats.reduce((s, c) => s + (c.tokens || 0), 0).toLocaleString('pl') + ' tokenów';
}

function setMode(m) {
  if (busy) return;
  mode = m; localStorage.setItem('chicken-mode', m); current = null;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.body.dataset.view = m;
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

async function make(kind, prompt) {
  if (busy) return;
  const text = (prompt || $('#input').value).trim();
  if (!text) return tell('Napisz w polu, co mam zrobić.');
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  chat.messages.push({ role: 'user', content: text });
  $('#input').value = '';
  draw();
  const body = message({ role: 'assistant', content: '' });
  const wait = el('div', 'wait');
  wait.append(button('▶ Zagraj w minigrę', () => Gry.open()));
  body.append(wait);
  const stopLive = Live.start(wait, kind);
  busy = new AbortController();
  const reply = { role: 'assistant', content: '' };
  try {
    reply.media = await Studio.generate(kind, text);
    reply.content = { obraz: 'Gotowy obraz:', muzyka: 'Gotowa muzyka:', '3d': 'Gotowy model 3D:' }[kind];
  } catch (e) { reply.content = '⚠️ ' + e.message; }
  stopLive();
  busy = null;
  chat.messages.push(reply);
  save(); draw();
  rename(chat);
  const img = [...document.querySelectorAll('#log img.made')].pop();
  if (reply.media?.endsWith('.png') && img) Live.reveal(img);
}

// czy to polecenie dla generatora? np. „wygeneruj kurczaka 3d”, „zrób mi zdjęcie kota”
function intent(text) {
  const slash = text.match(/^\/(obraz|muzyk\S*|3d)\s+(.+)/is);
  if (slash) return [{ obraz: 'obraz', '3d': '3d' }[slash[1].toLowerCase()] || 'muzyka', slash[2]];
  const m = text.match(/^\s*(?:(?:proszę|prosze|hej|a teraz|teraz)[\s,]+)?(wygeneruj|wygenerój|generuj|narysuj|namaluj|skomponuj|stwórz|stworz|utwórz|zrób|zrob)(?!\p{L})\s*(?:(?:mi|nam)\s+)?(.+)/isu);
  if (!m) return null;
  const [, verb, rest] = m, has = re => re.test(rest);
  if (has(/(?<!\p{L})(gr[aęyę]|gierk|stron|kod|program|skrypt|aplikacj|funkcj)/iu)) return null;  // to zadanie z kodu
  if (has(/(?<!\p{L})3\s?-?d(?!\p{L})/iu)) return ['3d', rest];
  if (/skomponuj/i.test(verb) || has(/(?<!\p{L})(muzyk|piosenk|melodi|utw[oó]r)/iu)) return ['muzyka', rest];
  if (/narysuj|namaluj/i.test(verb) || has(/(?<!\p{L})(obraz|zdj[eę]ci|zdi[eę]ci|grafik|rysun|fotk|tapet|logo)/iu)) return ['obraz', rest];
  return null;
}

// „odpal chroma i wejdź na ...” — tylko z tego, co wpisał użytkownik, nigdy z odpowiedzi modelu
function site(text) {
  if (!/^\s*(?:(?:proszę|prosze|hej|teraz)[\s,]+)?(odpal|otwórz|otworz|włącz|wlacz|uruchom|wejdź|wejdz|wejć|wejdż)(?!\p{L})/iu.test(text)) return null;
  const found = text.match(/https?:\/\/[^\s"]+|(?<![\w@.-])(?:[\w-]+\.)+(?:pl|com|net|org|io|dev|eu|app|gg|tv|edu|gov)(?![\w-])(?:\/[^\s"]*)?/i);
  if (found) { const url = found[0].replace(/[.,!?)]+$/, ''); return /^https?:/i.test(url) ? url : 'https://' + url; }
  return /(?<!\p{L})(chrom|przegl[aą]dark)/iu.test(text) && !/(?<!\p{L})(kod|program|skrypt|gr[aęy])/iu.test(text) ? '' : null;
}

async function browse(text, url) {
  if (!['max', 'ultra'].includes(window.Konto?.plan())) return tell('Otwieranie stron w Chrome jest od planu Max.');
  if (!await ask(url ? `Otworzyć ${url} w osobnym Chrome (bez Twojego konta)?` : 'Otworzyć osobny Chrome (bez Twojego konta)?', 'Otwórz') || busy) return;
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  let answer;
  try {
    const r = await (await fetch('api/browser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })).json();
    answer = r.error ? '⚠️ ' + r.error : `Otworzyłem ${url || 'przeglądarkę'} w osobnym Chrome.`;
  } catch { answer = '⚠️ Nie udało się otworzyć przeglądarki.'; }
  chat.messages.push({ role: 'user', content: text }, { role: 'assistant', content: answer });
  $('#input').value = '';
  save(); draw();
}

async function send() {
  if (busy) return busy.abort();
  const text = $('#input').value.trim();
  if (!text) return;
  const url = site(text);
  if (url !== null) return browse(text, url);
  const made = mode === 'chat' && intent(text);
  if (made) return make(...made);
  const limit = window.Konto?.blocked();
  if (limit) return tell(limit + ' Poczekaj albo kup wyższy plan.');
  if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  chat.messages.push({ role: 'user', content: text });
  $('#input').value = '';
  draw();
  const reply = { role: 'assistant', content: '', info: '' };
  const body = message(reply), box = body.children[1];
  const think = thinking();
  box.append(think);
  busy = new AbortController();
  $('#send').textContent = '■';
  const flush = typer(box, reply, busy.signal);
  try {
    const res = await fetch('api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: busy.signal,
      body: JSON.stringify({ mode, effort: $('#effort').value, coding: $('#coding').value, messages: chat.messages.map(({ role, content }) => ({ role, content })) })
    });
    if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buf + value).split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const d = JSON.parse(line);
        if (d.error) throw new Error(d.error);
        if (d.model) reply.info = $('#model').textContent = d.model;
        if (d.text) reply.content += d.text;
        if (d.tokens) { window.Konto?.addTokens(d.tokens); chat.tokens += d.tokens; reply.info += ' · ' + d.tokens + ' tokenów'; }
      }
    }
  } catch (e) {
    reply.content += (reply.content ? '\n\n' : '') + (e.name === 'AbortError' ? '(zatrzymano)' : '⚠️ ' + e.message);
  }
  await flush();
  busy = null;
  $('#send').textContent = '↑';
  chat.messages.push(reply);
  save();
  // bez draw(): przerysowanie całej rozmowy mignęłoby po płynnym pisaniu
  render(box, reply.content);
  body.querySelector('.meta').textContent = reply.info;
  list();
  rename(chat, reply.info.split(' · ')[0]);  // ten sam model, żeby nie ładować drugiego
}

document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.querySelectorAll('.bar select').forEach(s => {
  s.value = localStorage.getItem('chicken-' + s.id) || s.value;
  s.onchange = () => {
    localStorage.setItem('chicken-' + s.id, s.value);
  };
});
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

$('#send').onclick = send;
$('#make-image').onclick = () => make('obraz');
$('#make-music').onclick = () => make('muzyka');
$('#make-3d').onclick = () => make('3d');
$('#input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) send(); } };
$('#new').onclick = () => { if (!busy) { current = null; draw(); $('#input').focus(); } };
$('#search').oninput = list;
$('#menu').onclick = () => $('#side').classList.toggle('hidden');
$('#close').onclick = () => $('#preview').close();
$('#preview').onclose = () => { $('#preview iframe').srcdoc = ''; };
setMode(mode);
needCoder();  // gdy aplikacja otwiera się od razu w trybie kodu
