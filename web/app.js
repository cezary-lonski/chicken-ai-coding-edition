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
    const wrap = el('div', 'code'), head = el('div');
    head.append(el('span', '', lang));
    if (lang.toLowerCase() === 'html') head.append(button('▶ Podgląd', () => { $('#preview iframe').srcdoc = code; $('#preview').showModal(); }));
    head.append(button('Kopiuj', () => navigator.clipboard.writeText(code)));
    wrap.append(head, el('pre', '', code));
    box.append(wrap);
  });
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
      const step = stop.aborted ? ready : Math.max(1, Math.floor((ready - shown) / 12));  // zaległości nadrabia szybciej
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
    d.append(el('span', '', c.title), button('✕', e => {
      e.stopPropagation();
      if (busy || !confirm('Usunąć rozmowę „' + c.title + '”?')) return;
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
  draw();
}

async function make(kind, prompt) {
  if (busy) return;
  const text = (prompt || $('#input').value).trim();
  if (!text) return alert('Napisz w polu, co mam zrobić.');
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

async function send() {
  if (busy) return busy.abort();
  const text = $('#input').value.trim();
  if (!text) return;
  const ask = mode === 'chat' && intent(text);
  if (ask) return make(...ask);
  const limit = window.Konto?.blocked();
  if (limit) return alert(limit + ' Poczekaj albo kup wyższy plan.');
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
      body: JSON.stringify({ mode, effort: $('#effort').value, messages: chat.messages.map(({ role, content }) => ({ role, content })) })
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
}

document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
document.querySelectorAll('.bar select').forEach(s => {
  s.value = localStorage.getItem('chicken-' + s.id) || s.value;
  s.onchange = () => {
    localStorage.setItem('chicken-' + s.id, s.value);
  };
});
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
