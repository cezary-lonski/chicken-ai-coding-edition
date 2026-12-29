'use strict';
// Kolejne minigry (razem z games.js jest ich 57). Rysowanie i efekty pochodzą z GryKit.
(() => {
const { W, H, TAU, g, rnd, clamp, hit, oval, rect, tri, line, label, shadow, bird, egg, corn, fox, sky, burst, pop, boom, hearts } = window.GryKit;
const tick = () => window.GryKit.tick();
const bg = c => rect(0, 0, W, H, c);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const note = (t, y = 300, c = '#33261a') => label(t, W / 2, y, 14, c);
const lose = s => { s.over = true; boom(10); };
const win = s => { s.over = s.won = true; };
const damage = (s, x, y) => { boom(10); burst(x, y, '#fff6e2', 16); if (--s.lives <= 0) s.over = true; };
const button = (x, y, w, h, t, c = '#fff8ec', size = 18) => { rect(x, y + 3, w, h, '#33261a2a', 12); rect(x, y, w, h, c, 12); label(t, x + w / 2, y + h / 2, size); };
const inside = (x, y, bx, by, w, h) => x >= bx && x < bx + w && y >= by && y < by + h;
const axis = k => [(k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0), (k.ArrowDown ? 1 : 0) - (k.ArrowUp ? 1 : 0)];
const DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const COLORS = ['#d8452e', '#3b82c4', '#f7c531', '#6fae4a', '#7a5cc4'];
const clock = (s, x = 436) => { rect(x - 36, 8, 72, 22, '#fff8ecdd', 11); label('Czas: ' + Math.ceil(s.left / 60) + ' s', x, 20, 13); };

// plansza do czwórek i odwracanki
const inBoard = (x, y, w, h) => x >= 0 && y >= 0 && x < w && y < h;
function flips(b, i, me) {
  if (b[i]) return [];
  const out = [], x = i % 8, y = i / 8 | 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const run = [];
    let a = x + dx, c = y + dy;
    while (inBoard(a, c, 8, 8) && b[c * 8 + a] && b[c * 8 + a] !== me) { run.push(c * 8 + a); a += dx; c += dy; }
    if (run.length && inBoard(a, c, 8, 8) && b[c * 8 + a] === me) out.push(...run);
  }
  return out;
}
const fourAt = (b, m) => b.some((v, i) => v === m && [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dx, dy]) =>
  [1, 2, 3].every(n => { const x = i % 7 + dx * n, y = (i / 7 | 0) + dy * n; return inBoard(x, y, 7, 6) && b[y * 7 + x] === m; })));
const low = (b, col) => { for (let y = 5; y >= 0; y--) if (!b[y * 7 + col]) return y * 7 + col; return -1; };

// labirynt: komórki nieparzyste, ściany wybijane w losowej kolejności
function maze(w, h, loops = 0) {
  const m = Array.from({ length: h }, () => Array(w).fill(1)), path = [[1, 1]];
  m[1][1] = 0;
  while (path.length) {
    const [x, y] = path.at(-1);
    const next = shuffle([[2, 0], [-2, 0], [0, 2], [0, -2]]).find(([dx, dy]) => m[y + dy]?.[x + dx] === 1 && x + dx > 0 && x + dx < w - 1);
    if (!next) { path.pop(); continue; }
    const [dx, dy] = next;
    m[y + dy / 2][x + dx / 2] = m[y + dy][x + dx] = 0;
    path.push([x + dx, y + dy]);
  }
  for (let i = 0; i < loops; i++) { const x = 1 + rnd(w - 2), y = 1 + rnd(h - 2); m[y][x] = 0; }
  return m;
}

const SOKO = [
  ['########', '#      #', '# @$ . #', '#      #', '########'],
  ['########', '#  .   #', '# $##  #', '# @ $ .#', '#      #', '########'],
  ['#########', '#   #   #', '# $   $ #', '## .#. ##', '#   @   #', '#  $ .  #', '#########']
];
const WORDS = [['KURNIK', 'dom kury'], ['JAJKO', 'z niego kurczak'], ['PISKLAK', 'młody ptak'], ['ZIARNO', 'kurzy obiad'], ['GRZEDA', 'tu kury spią'], ['KOGUT', 'pieje rano'], ['SKORUPKA', 'pęka'], ['PODWORKO', 'tu się grzebie'], ['KOMPUTER', 'liczy za ciebie'], ['RAKIETA', 'leci w kosmos'], ['ZAMEK', 'ma wieże'], ['MARCHEWKA', 'pomarańczowa']];

// --- Chicken Escape: droga do drzwi, która oszukuje. Pułapka rusza, gdy kurczak minie punkt „at” ---
const FLOOR = 250;
// floor: [x, szerokość, at?] – odcinek z „at” zapada się; spikes i rocks wyskakują; run: drzwi uciekają
const ESCAPE = [
  { say: 'Prosta droga. Naprawdę.', floor: [[0, 200], [200, 80, 185], [280, 200]], door: 430 },
  { say: 'Tu nic nie ma.', floor: [[0, 480]], spikes: [{ x: 230, w: 36, at: 188 }, { x: 350, w: 30, at: 312 }], door: 430 },
  { say: 'Drzwi czekają.', floor: [[0, 200], [260, 220]], door: 430, run: { at: 380, to: 50 } },
  { say: 'Nie spiesz się.', floor: [[0, 480]], rocks: [{ x: 160, at: 80 }, { x: 290, at: 210 }, { x: 370, at: 325 }], door: 440 },
  { say: 'Coś tu jest nie tak…', floor: [[0, 140], [200, 80], [340, 140]], door: 430, reverse: true },
  { say: 'Ostatnie. Powodzenia.', floor: [[0, 150], [150, 70, 135], [220, 260]], spikes: [{ x: 320, w: 30, at: 282 }], door: 430, run: { at: 396, to: 30 } }
];
function escapeLevel(s) {
  const L = ESCAPE[s.level - 1];
  Object.assign(s, { x: 30, y: FLOOR - 32, vx: 0, vy: 0, on: true, dir: 1, buffer: 0, dead: 0, door: L.door, ran: false,
    floor: L.floor.map(([x, w, at]) => ({ x, w, at, y: FLOOR, fall: 0 })),
    spikes: (L.spikes || []).map(p => ({ ...p, up: 0, go: false })),
    rocks: (L.rocks || []).map(p => ({ ...p, y: -30, v: 0, go: false, done: false })) });
}
function escapeStep(s, k) {
  const L = ESCAPE[s.level - 1];
  if (s.dead) { if (!--s.dead) escapeLevel(s); return; }
  const move = ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * (L.reverse ? -1 : 1);
  s.vx = move * 3;
  if (move) s.dir = move;
  s.x = clamp(s.x + s.vx, 0, W - 28);
  if (s.buffer > 0) { s.buffer--; if (s.on) { s.vy = -8.2; s.buffer = 0; } }
  const feet = s.y + 32;
  s.vy = Math.min(s.vy + .45, 10); s.y += s.vy; s.on = false;
  for (const p of s.floor) if (!p.fall && s.vy >= 0 && feet <= p.y + 1 && s.y + 32 >= p.y && s.x + 22 > p.x && s.x + 6 < p.x + p.w) { s.y = p.y - 32; s.vy = 0; s.on = true; }
  const mid = s.x + 14;
  for (const p of s.floor) {
    if (p.at !== undefined && !p.fall && mid > p.at) { p.fall = 1; boom(4); }
    if (p.fall) { p.fall += .5; p.y += p.fall; }
  }
  for (const p of s.spikes) {
    if (!p.go && mid > p.at) p.go = true;
    if (p.go) p.up = Math.min(1, p.up + .15);
  }
  for (const r of s.rocks) {
    if (!r.go && mid > r.at) r.go = true;
    if (r.go && !r.done) { r.v += .5; r.y += r.v; if (r.y >= FLOOR - 22) { r.y = FLOOR - 22; r.done = true; boom(6); burst(r.x + 15, FLOOR, '#d9c29a', 10); } }
  }
  if (L.run && !s.ran && mid > L.run.at) { s.ran = true; s.door = L.run.to; pop('pa pa!', L.door + 10, FLOOR - 60); }
  const hurt = s.y > H
    || s.spikes.some(p => p.up > .5 && s.x + 22 > p.x && s.x + 6 < p.x + p.w && s.y + 30 > FLOOR - 12)
    || s.rocks.some(r => r.go && !r.done && s.x + 22 > r.x && s.x + 6 < r.x + 30 && r.y + 22 > s.y + 4 && r.y < s.y + 28);
  if (hurt) { s.deaths++; s.dead = 35; boom(10); burst(mid, Math.min(s.y + 16, H - 10), '#fff6e2', 22); return; }
  if (s.on && Math.abs(mid - (s.door + 15)) < 12) {
    s.score++; burst(s.door + 15, FLOOR - 30, '#f7c531', 24);
    if (s.level === ESCAPE.length) return win(s);
    s.level++; escapeLevel(s);
  }
}
function escapeDraw(s) {
  const L = ESCAPE[s.level - 1];
  sky(0, false, '#b9a7e6', '#fde8d0');
  for (const p of s.floor) { rect(p.x, p.y, p.w, H - p.y + 40, '#8c5524'); rect(p.x, p.y, p.w, 9, '#6fae4a', 3); }
  rect(s.door, FLOOR - 48, 30, 48, '#5b3413', 6); rect(s.door + 4, FLOOR - 44, 22, 44, '#a8692f', 4); oval(s.door + 21, FLOOR - 22, 2.5, 2.5, '#f7c531');
  label('WYJŚCIE', s.door + 15, FLOOR - 58, 10);
  for (const p of s.spikes) if (p.up) for (let x = p.x; x < p.x + p.w - 4; x += 10) tri('#d8d8df', x, FLOOR, x + 5, FLOOR - 16 * p.up, x + 10, FLOOR);
  for (const r of s.rocks) if (r.go) { oval(r.x + 15, r.y + 11, 15, 12, '#7d7a86'); oval(r.x + 10, r.y + 7, 5, 3, '#a6a3ae'); }
  if (!s.dead) bird(s.x - 2, s.y, 32, { dir: s.dir, run: s.on && s.vx !== 0, flap: !s.on });
  label(`Poziom ${s.level}/${ESCAPE.length} · ${L.say}`, W / 2, 48, 16);
  label('Wpadki: ' + s.deaths, 436, 20, 13);
}

// --- Chicken Coop: dwa takie same przeciągnięte na siebie dają o jeden wyższy ---
const COOP = ['Jajko', 'Jajko pęka', 'Pisklak', 'Kurka', 'Kura', 'Kogut', 'Złota kura', 'Złoty kogut', 'Król kurnika'];
const coopName = n => COOP[n - 1] || 'Legenda ' + (n - COOP.length);
const cell = i => ({ x: 40 + (i % 6) * 68, y: 62 + (i / 6 | 0) * 68 });
const cellAt = (x, y) => { const c = Math.floor((x - 40) / 68), r = Math.floor((y - 62) / 68); return c >= 0 && c < 6 && r >= 0 && r < 3 ? r * 6 + c : -1; };
// kurnik zostaje zapamiętany między grami
const coopSave = s => { try { localStorage.setItem('chicken-coop', JSON.stringify({ board: s.board, grain: s.grain, top: s.score })); } catch { /* bez zapisu też działa */ } };
function coopBuy(s) {
  const free = s.board.indexOf(0);
  if (free < 0) return pop('Kurnik pełny', 130, 280);
  if (s.grain < 1) return pop('Brak ziarna', 130, 280);
  s.grain--; s.board[free] = 1; const p = cell(free); burst(p.x + 32, p.y + 32, '#f7ead0', 8); coopSave(s);
}
function coopPiece(n, x, y) {  // (x, y) = środek pola
  if (n === 1) egg(x, y, 17);
  else if (n === 2) { egg(x, y, 19); line(x - 13, y, x - 5, y - 6, '#8a5a22', 2); line(x - 5, y - 6, x + 2, y + 3, '#8a5a22', 2); line(x + 2, y + 3, x + 12, y - 4, '#8a5a22', 2); }
  else if (n === 3) { oval(x, y + 6, 14, 12, '#ffd93d'); oval(x + 5, y - 7, 9, 9, '#ffd93d'); oval(x + 8, y - 9, 2, 2, '#33261a'); tri('#f29d0b', x + 13, y - 8, x + 20, y - 5, x + 13, y - 3); }
  else {
    if (n >= 7) oval(x, y, 29, 29, n >= 9 ? '#d8452e44' : '#f7c53166');
    const size = n === 4 ? 32 : 42;
    if (n === 6 || n === 8 || n >= 10) { tri('#2f6f5f', x - 8, y + 6, x - 28, y - 18, x - 4, y - 4); tri('#d8452e', x - 8, y + 8, x - 30, y - 4, x - 6, y + 2); }
    bird(x - size / 2, y - size / 2 + 2, size);
    if (n >= 9) { rect(x - 2, y - 27, 18, 6, '#f7c531'); for (let i = 0; i < 3; i++) tri('#f7c531', x - 2 + i * 6, y - 26, x + 1 + i * 6, y - 34, x + 4 + i * 6, y - 26); }
  }
  oval(x + 21, y + 20, 9, 9, '#33261a'); label(String(n), x + 21, y + 21, 11, '#fff8ec');
}

// --- Ślizgawka: kura sunie po lodzie, aż na coś wpadnie ---
const ICE = 36, iceAt = (c, r) => ({ x: 96 + c * ICE, y: 16 + r * ICE });
function iceLevel(s) {
  // losujemy lodowisko, aż do jajka da się dojechać w co najmniej kilku ruchach
  for (let i = 0; i < 400; i++) {
    const map = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => rnd(6) === 0 ? 1 : 0));
    const start = [rnd(8), rnd(8)], seen = new Map([[start.join(), 0]]), todo = [start];
    map[start[1]][start[0]] = 0;
    while (todo.length) {
      const [x, y] = todo.shift();
      for (const d of Object.values(DIRS)) {
        const to = slide(map, x, y, d), key = to.join();
        if (!seen.has(key)) { seen.set(key, seen.get([x, y].join()) + 1); todo.push(to); }
      }
    }
    const want = Math.min(3 + (s.score / 2 | 0), 7);
    const far = [...seen].filter(([, n]) => n >= (i < 300 ? want : 1));
    if (far.length) { const [key, n] = far[rnd(far.length)]; return Object.assign(s, { map, pos: start, goal: key.split(',').map(Number), moves: n + 4 }); }
  }
}
function slide(map, x, y, [dx, dy]) {
  while (map[y + dy]?.[x + dx] === 0) { x += dx; y += dy; }
  return [x, y];
}
function iceMove(s, d) {
  const to = slide(s.map, ...s.pos, d);
  if (to.join() === s.pos.join()) return;
  s.pos = to; s.moves--; boom(2);
  if (to.join() === s.goal.join()) { s.score++; const p = iceAt(...to); burst(p.x + 18, p.y + 18, '#f7c531', 18); pop('+1', p.x + 18, p.y); iceLevel(s); }
  else if (s.moves <= 0) lose(s);
}

const NEW = [
  { name: 'Ślizgawka', help: 'Strzałki (albo klik obok kury): kura sunie po lodzie, aż na coś wpadnie. Dojedź do jajka, zanim skończą się ruchy.',
    init: iceLevel,
    step: () => {},
    key: (s, k) => { if (DIRS[k]) iceMove(s, DIRS[k]); },
    click: (s, x, y) => {
      const p = iceAt(...s.pos), dx = x - p.x - 18, dy = y - p.y - 18;
      iceMove(s, Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
    },
    draw: s => {
      bg('#5d88a8');
      s.map.forEach((row, r) => row.forEach((v, c) => { const p = iceAt(c, r); rect(p.x + 1, p.y + 1, ICE - 2, ICE - 2, v ? '#8a5a2b' : '#dff3fb', 7); if (v) line(p.x + 6, p.y + 12, p.x + 30, p.y + 24, '#6b421d', 3); }));
      const e = iceAt(...s.goal), k = iceAt(...s.pos);
      egg(e.x + 18, e.y + 18, 13, true); bird(k.x + 3, k.y + 3, 30);
      label('Ruchy: ' + s.moves, 44, 160, 14, '#fff8ec');
    } },

  { name: 'Rzut do gniazda', help: 'Kliknij, żeby rzucić jajko: im dalej od kury klikniesz, tym mocniej. Trzy pudła i koniec.',
    init: s => Object.assign(s, { lives: 3, nest: 300, egg: null, wind: 0 }),
    click: (s, x, y) => { if (!s.egg) s.egg = { x: 70, y: 240, vx: Math.max(1, (x - 70) / 30), vy: Math.min(-1, (y - 240) / 22) }; },
    step: s => {
      const e = s.egg;
      if (!e) return;
      e.vy += .25; e.vx += s.wind; e.x += e.vx; e.y += e.vy;
      const caught = e.vy > 0 && e.y > 246 && e.y < 268 && Math.abs(e.x - s.nest) < 30;
      if (caught) { s.score++; burst(s.nest, 250, '#f7c531', 16); pop('+1', s.nest, 225); }
      else if (e.y < 290 && e.x < W + 20) return;
      else { damage(s, Math.min(e.x, W - 20), 280); pop('Pudło!', Math.min(e.x, W - 40), 250); }
      s.egg = null;
      if (caught) { s.nest = 200 + rnd(240); s.wind = s.score > 3 ? (Math.random() - .5) * .06 : 0; }
    },
    draw: s => {
      sky(0, true);
      for (let i = -3; i <= 3; i++) line(s.nest + i * 9, 256, s.nest + i * 4, 272, '#8a5a2b', 4);
      oval(s.nest, 262, 32, 9, '#a9772f');
      bird(36, 236, 44);
      if (s.egg) egg(s.egg.x, s.egg.y, 11);
      else egg(70, 240, 11);
      hearts(s.lives);
      if (s.wind) label((s.wind > 0 ? 'Wiatr →' : '← Wiatr'), W / 2, 24, 14);
    } },

  { name: 'Balony z jajkami', help: 'Klikaj balony z jajkami, zanim odlecą. Balonów z lisem nie ruszaj!',
    init: s => Object.assign(s, { list: [], lives: 3, t: 0 }),
    step: s => {
      if (++s.t % Math.max(22, 55 - s.score) === 1) s.list.push({ x: 40 + rnd(400), y: H + 30, fox: !rnd(4), c: COLORS[rnd(5)], v: 1 + Math.random() + s.score / 60 });
      s.list = s.list.filter(b => {
        b.y -= b.v;
        if (b.y > -30) return true;
        if (!b.fox) damage(s, b.x, 12);
        return false;
      });
    },
    click: (s, x, y) => {
      const i = s.list.findLastIndex(b => Math.hypot(b.x - x, b.y - y) < 30);
      if (i < 0) return;
      const [b] = s.list.splice(i, 1);
      burst(b.x, b.y, b.c, 18);
      if (b.fox) return damage(s, b.x, b.y);
      s.score++; pop('+1', b.x, b.y); boom(3);
    },
    draw: s => {
      sky(0, false);
      for (const b of s.list) {
        line(b.x, b.y + 26, b.x + Math.sin(b.y / 18) * 5, b.y + 52, '#33261a88', 1);
        oval(b.x, b.y, 24, 28, b.c); oval(b.x - 8, b.y - 10, 5, 8, '#ffffff77');
        if (b.fox) fox(b.x, b.y, 22); else egg(b.x, b.y + 2, 11);
      }
      hearts(s.lives);
    } },

  { name: 'Tajny kod jajek', help: 'Klikaj kolory (albo klawisze 1–5) i zgadnij ułożenie 4 jajek. Czarna kropka: dobre miejsce, biała: dobry kolor.',
    init: s => Object.assign(s, { code: Array.from({ length: 4 }, () => rnd(5)), rows: [], now: [] }),
    step: () => {},
    key: (s, k) => {
      if (!/^[1-5]$/.test(k)) return;
      s.now.push(+k - 1);
      if (s.now.length < 4) return;
      const exact = s.now.filter((c, i) => c === s.code[i]).length;
      const same = [0, 1, 2, 3, 4].reduce((n, c) => n + Math.min(s.now.filter(v => v === c).length, s.code.filter(v => v === c).length), 0);
      s.rows.push({ guess: s.now, exact, near: same - exact });
      s.now = [];
      if (exact === 4) { s.score = 9 - s.rows.length; burst(240, 60, '#f7c531', 30); win(s); }
      else if (s.rows.length === 8) lose(s);
    },
    click: (s, x, y) => { for (let i = 0; i < 5; i++) if (inside(x, y, 380, 30 + i * 52, 60, 46)) NEW.find(n => n.name === 'Tajny kod jajek').key(s, String(i + 1)); },
    draw: s => {
      bg('#f3d9a4');
      [...s.rows, { guess: s.now }].slice(0, 8).forEach((row, r) => {
        const y = 40 + r * 34;
        for (let i = 0; i < 4; i++) { const x = 90 + i * 40; oval(x, y, 12, 14, row.guess[i] === undefined ? '#00000018' : COLORS[row.guess[i]]); }
        for (let i = 0; i < (row.exact || 0) + (row.near || 0); i++) oval(268 + i * 18, y, 6, 6, i < row.exact ? '#33261a' : '#ffffff');
      });
      COLORS.forEach((c, i) => { button(380, 30 + i * 52, 60, 42, '', '#fff8ec'); oval(404, 51 + i * 52, 13, 15, c); label(String(i + 1), 430, 51 + i * 52, 13); });
    } },

  { name: 'Most z desek', help: 'Przytrzymaj (spacja albo przycisk myszy), deska rośnie. Puść, żeby kura przeszła na następny słupek.',
    init: s => Object.assign(s, { a: 60, gap: 90, b: 70, len: 0, state: 'wait', held: false, walk: 0 }),
    key: (s, k) => { if (k === ' ' && s.state === 'wait') s.state = 'grow'; },
    click: s => { if (s.state === 'wait') { s.state = 'grow'; s.held = true; } },
    drop: s => { if (s.state === 'grow') s.state = 'walk'; s.held = false; },
    step: (s, k) => {
      if (s.state === 'grow') { s.len += 3; if ((!s.held && !k[' ']) || s.len > 330) s.state = 'walk'; return; }
      if (s.state !== 'walk') return;
      s.walk += 4;
      const ok = s.len >= s.gap && s.len <= s.gap + s.b;
      if (s.walk < (ok ? s.gap + s.b - 24 : s.len)) return;
      if (!ok) { burst(20 + s.a + s.len, 240, '#fff6e2', 20); return lose(s); }
      s.score++; pop('+1', 100, 190);
      Object.assign(s, { a: s.b, gap: 30 + rnd(150), b: Math.max(28, 80 - s.score * 3 + rnd(30)), len: 0, walk: 0, state: 'wait' });
    },
    draw: s => {
      sky(0, false);
      const edge = 20 + s.a;
      rect(20, 240, s.a, 90, '#8a5a2b', 4); rect(edge + s.gap, 240, s.b, 90, '#8a5a2b', 4);
      if (s.state === 'walk') line(edge, 240, edge + s.len, 240, '#c98d52', 6);
      else if (s.len) line(edge, 240, edge, 240 - s.len, '#c98d52', 6);
      bird(edge - 30 + s.walk, 208, 32, { run: s.state === 'walk' });
    } },
  { name: 'Chicken Coop', help: 'Kup jajko (spacja), przeciągnij jedno na drugie takie samo. Większe kury dają więcej ziarna. Sprzedajesz, przeciągając na „Sprzedaj”.',
    init: s => {
      let saved; try { saved = JSON.parse(localStorage.getItem('chicken-coop')); } catch { /* od nowa */ }
      Object.assign(s, { board: saved?.board || Array(18).fill(0), grain: saved?.grain ?? 10, score: saved?.top || 1, held: -1, x: 0, y: 0, time: 0 });
    },
    key: (s, k) => { if (k === ' ') coopBuy(s); },
    click: (s, x, y) => {
      if (inside(x, y, 40, 272, 180, 38)) return coopBuy(s);
      const i = cellAt(x, y);
      if (i >= 0 && s.board[i]) Object.assign(s, { held: i, x, y });
    },
    drag: (s, x, y) => { if (s.held >= 0) Object.assign(s, { x, y }); },
    drop: (s, x, y) => {
      const from = s.held, to = cellAt(x, y);
      if (from < 0) return;
      s.held = -1;
      const n = s.board[from];
      if (inside(x, y, 350, 268, 90, 46)) { s.board[from] = 0; s.grain += n; pop('+' + n + ' ziarna', 395, 260); }
      else if (to >= 0 && to !== from) {
        if (s.board[to] === n) {
          s.board[from] = 0; s.board[to] = n + 1;
          const p = cell(to); burst(p.x + 32, p.y + 32, '#f7c531', 20); pop(coopName(n + 1) + '!', p.x + 32, p.y); boom(3);
          if (n + 1 > s.score) s.score = n + 1;
        } else [s.board[from], s.board[to]] = [s.board[to], n];
      }
      coopSave(s);
    },
    step: s => {
      // co 3 sekundy: 1 ziarno i dodatkowe od każdego, co się już wykluło
      if (++s.time % 180) return;
      s.grain += 1 + s.board.reduce((sum, n) => sum + Math.max(0, n - 2), 0);
      coopSave(s);
    },
    draw: s => {
      bg('#c98d52');
      for (let x = 0; x < W; x += 40) line(x, 0, x, H, '#b97c43', 2);
      tri('#8a4a2a', 0, 52, W / 2, -20, W, 52);
      s.board.forEach((n, i) => {
        const p = cell(i);
        rect(p.x + 3, p.y + 3, 62, 62, '#f3d9a4', 14);
        if (n && i !== s.held) coopPiece(n, p.x + 34, p.y + 32);
      });
      button(40, 272, 180, 34, 'Kup jajko · 1 ziarno', s.grain ? '#fdc94a' : '#e4dac3', 14);
      label('Ziarno: ' + s.grain, 285, 290, 16);
      button(350, 272, 90, 34, 'Sprzedaj', '#f1a08f', 14);
      label('Najwyżej: ' + coopName(s.score), W / 2, 45, 15, '#fff8ec');
      if (s.held >= 0) coopPiece(s.board[s.held], s.x, s.y);
    } },
  { name: 'Chicken Escape', help: 'Strzałki, spacja = skok. Dojdź do drzwi i nie ufaj niczemu.',
    init: s => { Object.assign(s, { level: 1, deaths: 0 }); escapeLevel(s); },
    key: (s, k) => { if (k === ' ' || k === 'ArrowUp') s.buffer = 8; },
    click: s => { s.buffer = 8; },
    step: escapeStep, draw: escapeDraw },
  { name: 'Lisy z nory', help: 'Klikaj lisy wychylające się z nor. Kur nie ruszaj. 30 sekund.',
    init: s => Object.assign(s, { left: 1800, holes: Array(9).fill(null), t: 0 }),
    step: s => {
      s.holes = s.holes.map(h => h && --h.life > 0 ? h : null);
      if (++s.t % Math.max(22, 44 - s.score) === 0) { const i = rnd(9); s.holes[i] ||= { fox: rnd(4) > 0, life: 70 }; }
      if (--s.left <= 0) s.over = true;
    },
    click: (s, x, y) => s.holes.forEach((h, i) => {
      const hx = 120 + (i % 3) * 120, hy = 80 + (i / 3 | 0) * 90;
      if (!h || !hit({ x, y }, { x: hx, y: hy }, 34)) return;
      s.score = Math.max(0, s.score + (h.fox ? 1 : -3)); pop(h.fox ? '+1' : '-3', hx, hy - 20); burst(hx, hy, h.fox ? '#e0701c' : '#fff6e2'); s.holes[i] = null;
    }),
    draw: s => {
      bg('#8cc267');
      s.holes.forEach((h, i) => {
        const x = 120 + (i % 3) * 120, y = 80 + (i / 3 | 0) * 90;
        oval(x, y + 20, 40, 14, '#5b3417');
        if (h) h.fox ? fox(x, y + 4, 40) : bird(x - 20, y - 20, 40);
      });
      clock(s);
    } },
  { name: 'Kurzy chór', help: 'Zapamiętaj, które kury pieją, i powtórz kliknięciami.',
    init: s => Object.assign(s, { seq: [rnd(4)], at: 0, t: -30, lit: -1, mine: false, flash: 0 }),
    step: s => {
      if (s.mine) { if (s.flash && !--s.flash) s.lit = -1; return; }
      s.t++;
      const i = Math.floor(s.t / 36);
      s.lit = s.t >= 0 && s.t % 36 < 24 && i < s.seq.length ? s.seq[i] : -1;
      if (i >= s.seq.length) { s.mine = true; s.at = 0; s.lit = -1; }
    },
    click: (s, x, y) => {
      if (!s.mine) return;
      const i = (y > 160 ? 2 : 0) + (x > 240 ? 1 : 0);
      s.lit = i; s.flash = 12;
      if (i !== s.seq[s.at]) return lose(s);
      if (++s.at === s.seq.length) { s.score++; pop('+1', 240, 160); s.seq.push(rnd(4)); s.mine = false; s.t = -40; }
    },
    draw: s => {
      bg('#4a3b5c');
      for (let i = 0; i < 4; i++) {
        const x = 70 + (i % 2) * 180, y = 30 + (i / 2 | 0) * 135;
        rect(x, y, 160, 120, s.lit === i ? '#fff3b0' : COLORS[i], 18);
        bird(x + 50, y + 30, 60, { flap: s.lit === i });
        if (s.lit === i) label('ko!', x + 130, y + 24, 18);
      }
      note(s.mine ? 'Twoja kolej' : 'Słuchaj…', 308, '#fff');
    } },
  { name: 'Wylęgarnia 2048', help: 'Strzałki. Łącz takie same jajka, aż powstanie 2048.',
    init: s => { s.b = Array(16).fill(0); s.b[rnd(8)] = 2; s.b[8 + rnd(8)] = 2; },
    key: (s, k) => {
      if (!DIRS[k]) return;
      let moved = false;
      for (let n = 0; n < 4; n++) {
        const at = i => k === 'ArrowLeft' ? n * 4 + i : k === 'ArrowRight' ? n * 4 + 3 - i : k === 'ArrowUp' ? i * 4 + n : (3 - i) * 4 + n;
        const old = [0, 1, 2, 3].map(i => s.b[at(i)]), row = old.filter(Boolean), out = [];
        for (let i = 0; i < row.length; i++) {
          if (row[i] === row[i + 1]) { out.push(row[i] * 2); s.score += row[i] * 2; i++; } else out.push(row[i]);
        }
        [0, 1, 2, 3].forEach(i => { s.b[at(i)] = out[i] || 0; if ((out[i] || 0) !== old[i]) moved = true; });
      }
      if (!moved) return;
      const free = s.b.map((v, i) => v ? -1 : i).filter(i => i >= 0);
      if (free.length) s.b[free[rnd(free.length)]] = rnd(10) ? 2 : 4;
      if (s.b.includes(2048)) return win(s);
      if (!s.b.includes(0) && !s.b.some((v, i) => (i % 4 < 3 && v === s.b[i + 1]) || v === s.b[i + 4])) s.over = true;
    },
    step: () => {},
    draw: s => {
      bg('#f3e3bd');
      s.b.forEach((v, i) => {
        const x = 98 + (i % 4) * 72, y = 36 + (i / 4 | 0) * 68;
        rect(x, y, 68, 64, v ? `hsl(${48 - Math.log2(v) * 4} 90% ${82 - Math.log2(v) * 3.5}%)` : '#e3cf9f', 12);
        if (v) label(String(v), x + 34, y + 33, v > 512 ? 20 : 24);
      });
    } },
  { name: 'Lisie pole', help: 'Klik odkrywa trawę. Liczba mówi, ile lisów jest obok. Nie obudź lisa.',
    init: s => Object.assign(s, { bombs: null, open: Array(96).fill(false) }),
    step: () => {},
    click: (s, x, y) => {
      const cx = Math.floor((x - 60) / 30), cy = Math.floor((y - 40) / 32);
      if (!inBoard(cx, cy, 12, 8)) return;
      const near = i => [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => [i % 12 + dx, (i / 12 | 0) + dy])).filter(([a, b]) => inBoard(a, b, 12, 8)).map(([a, b]) => b * 12 + a);
      const first = cy * 12 + cx;
      // lisy losowane po pierwszym kliknięciu, więc ono zawsze jest bezpieczne
      s.bombs ||= new Set(shuffle([...Array(96).keys()].filter(i => !near(first).includes(i))).slice(0, 14));
      if (s.bombs.has(first)) { s.open = s.open.map((v, i) => v || s.bombs.has(i)); return lose(s); }
      const todo = [first];
      while (todo.length) {
        const i = todo.pop();
        if (s.open[i]) continue;
        s.open[i] = true; s.score++;
        if (!near(i).some(j => s.bombs.has(j))) todo.push(...near(i));
      }
      if (s.open.filter(Boolean).length === 82) win(s);
    },
    draw: s => {
      bg('#cfe8a9');
      for (let i = 0; i < 96; i++) {
        const x = 60 + (i % 12) * 30, y = 40 + (i / 12 | 0) * 32;
        rect(x + 1, y + 1, 28, 30, s.open[i] ? '#f3e3bd' : '#6fae4a', 5);
        if (!s.open[i]) continue;
        if (s.bombs.has(i)) { fox(x + 14, y + 18, 24); continue; }
        const n = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => [i % 12 + dx, (i / 12 | 0) + dy])).filter(([a, b]) => inBoard(a, b, 12, 8) && s.bombs.has(b * 12 + a)).length;
        if (n) label(String(n), x + 15, y + 17, 16, COLORS[(n - 1) % 5]);
      }
    } },
  { name: 'Przepchnij jajka', help: 'Strzałki. Dopchnij wszystkie jajka na gniazda. R = od nowa.',
    init: s => {
      s.level ??= 0;
      s.map = SOKO[s.level].map(r => [...r]);
      s.goals = []; s.eggs = [];
      s.map.forEach((r, y) => r.forEach((c, x) => {
        if (c === '.') s.goals.push([x, y]);
        if (c === '$') s.eggs.push([x, y]);
        if (c === '@') s.me = [x, y];
      }));
    },
    step: () => {},
    key: function (s, k) {
      if (k === 'r') return this.init(s);
      const d = DIRS[k];
      if (!d) return;
      const x = s.me[0] + d[0], y = s.me[1] + d[1];
      if (s.map[y][x] === '#') return;
      const box = s.eggs.find(e => e[0] === x && e[1] === y);
      if (box) {
        const bx = x + d[0], by = y + d[1];
        if (s.map[by][bx] === '#' || s.eggs.some(e => e[0] === bx && e[1] === by)) return;
        box[0] = bx; box[1] = by;
      }
      s.me = [x, y];
      if (s.eggs.every(e => s.goals.some(q => q[0] === e[0] && q[1] === e[1]))) {
        s.score += 10; burst(240, 160);
        if (++s.level === SOKO.length) return win(s);
        this.init(s);
      }
    },
    draw: s => {
      bg('#d9c29a');
      const ox = (W - s.map[0].length * 40) / 2, oy = (H - s.map.length * 40) / 2;
      s.map.forEach((r, y) => r.forEach((c, x) => rect(ox + x * 40 + 1, oy + y * 40 + 1, 38, 38, c === '#' ? '#8c5524' : '#f3e3bd', 6)));
      for (const [x, y] of s.goals) oval(ox + x * 40 + 20, oy + y * 40 + 22, 15, 10, '#c99055');
      for (const [x, y] of s.eggs) egg(ox + x * 40 + 20, oy + y * 40 + 20, 14, s.goals.some(q => q[0] === x && q[1] === y));
      bird(ox + s.me[0] * 40 + 4, oy + s.me[1] * 40 + 4, 32);
    } },
  { name: 'Układanka', help: 'Klik przesuwa kafelek w puste miejsce. Ułóż liczby po kolei.',
    init: s => {
      s.p = [1, 2, 3, 4, 5, 6, 7, 8, 0];
      s.moves = 0;
      // mieszanie prawdziwymi ruchami, żeby zawsze dało się ułożyć
      for (let n = 0, last = -1; n < 80; n++) {
        const e = s.p.indexOf(0), near = [e - 3, e + 3, e % 3 ? e - 1 : -1, e % 3 < 2 ? e + 1 : -1].filter(i => i >= 0 && i < 9 && i !== last);
        const i = near[rnd(near.length)];
        [s.p[e], s.p[i]] = [s.p[i], 0]; last = e;
      }
    },
    step: () => {},
    click: (s, x, y) => {
      const cx = Math.floor((x - 105) / 90), cy = Math.floor((y - 25) / 90);
      if (!inBoard(cx, cy, 3, 3)) return;
      const i = cy * 3 + cx, e = s.p.indexOf(0);
      if (Math.abs(i % 3 - e % 3) + Math.abs((i / 3 | 0) - (e / 3 | 0)) !== 1) return;
      [s.p[e], s.p[i]] = [s.p[i], 0]; s.moves++;
      if (s.p.every((v, j) => v === (j + 1) % 9)) { s.score = Math.max(10, 200 - s.moves); win(s); }
    },
    draw: s => {
      bg('#8c5524');
      s.p.forEach((v, i) => { if (v) button(108 + (i % 3) * 90, 28 + (i / 3 | 0) * 90, 84, 84, String(v), '#fdeec4', 32); });
      label('Ruchy: ' + s.moves, 430, 160, 14, '#fff');
    } },
  { name: 'Zgaś lampy', help: 'Klik przełącza lampę i jej sąsiadki. Zgaś wszystkie, kury chcą spać.',
    init: function (s) {
      s.on = Array(25).fill(false); s.moves = 0;
      for (let n = 0; n < 7; n++) this.flip(s, rnd(25));
      if (!s.on.includes(true)) this.flip(s, 12);
    },
    flip: (s, i) => [i, i - 5, i + 5, i % 5 ? i - 1 : -1, i % 5 < 4 ? i + 1 : -1].forEach(j => { if (j >= 0 && j < 25) s.on[j] = !s.on[j]; }),
    step: () => {},
    click: function (s, x, y) {
      const cx = Math.floor((x - 115) / 50), cy = Math.floor((y - 35) / 50);
      if (!inBoard(cx, cy, 5, 5)) return;
      this.flip(s, cy * 5 + cx); s.moves++;
      if (!s.on.includes(true)) { s.score = Math.max(10, 100 - s.moves); win(s); }
    },
    draw: s => {
      bg('#1f2547');
      s.on.forEach((v, i) => {
        const x = 140 + (i % 5) * 50, y = 60 + (i / 5 | 0) * 50;
        if (v) oval(x, y, 24, 24, '#ffe48a44');
        oval(x, y, 17, 17, v ? '#ffd54a' : '#454c73'); oval(x - 5, y - 6, 4, 4, '#ffffff66');
      });
      label('Ruchy: ' + s.moves, 430, 160, 14, '#fff');
    } },
  { name: 'Labirynt kurnika', help: 'Strzałki. Znajdź ziarno, zanim skończy się czas.',
    init: s => Object.assign(s, { m: maze(23, 15), at: [1, 1], left: 1800 }),
    step: s => { if (--s.left <= 0) lose(s); },
    key: (s, k) => {
      const d = DIRS[k];
      if (!d || s.m[s.at[1] + d[1]][s.at[0] + d[0]]) return;
      s.at = [s.at[0] + d[0], s.at[1] + d[1]];
      if (s.at[0] === 21 && s.at[1] === 13) { s.score++; burst(440, 280); s.m = maze(23, 15); s.at = [1, 1]; s.left = Math.max(900, 1800 - s.score * 150); }
    },
    draw: s => {
      bg('#f3e3bd');
      s.m.forEach((r, y) => r.forEach((c, x) => { if (c) rect(11 + x * 20, 14 + y * 20, 20, 20, '#8c5524', 4); }));
      corn(441, 284, 9);
      bird(11 + s.at[0] * 20 - 2, 14 + s.at[1] * 20 - 3, 23);
      clock(s, 240);
    } },
  { name: 'Refleks koguta', help: 'Czekaj. Gdy kogut zapieje, klik lub spacja jak najszybciej. 5 prób.',
    init: s => Object.assign(s, { wait: 90 + rnd(150), t: 0, round: 0, last: '' }),
    step: s => { if (s.wait > 0) s.wait--; else s.t++; },
    key: function (s, k) { if (k === ' ') this.click(s); },
    click: s => {
      if (s.wait > 0) { s.last = 'Falstart!'; boom(8); }
      else { const ms = Math.round(s.t * 1000 / 60); s.last = ms + ' ms'; s.score += Math.max(0, Math.round((600 - ms) / 10)); }
      if (++s.round >= 5) return win(s);
      s.wait = 90 + rnd(150); s.t = 0;
    },
    draw: s => {
      const go = s.wait <= 0;
      sky(0, true, go ? '#f7b267' : '#2e3a66', go ? '#fde8b0' : '#7a6aa8');
      bird(180, 140 - (go ? 12 : 0), 130, { flap: go });
      if (go) label('KUKURYKU!', 240, 80, 40, '#d8452e');
      note(`Próba ${Math.min(5, s.round + 1)} z 5   ${s.last}`, 314, '#fff');
    } },
  { name: 'W samą porę', help: 'Spacja lub klik, gdy wskaźnik jest w zielonym polu.',
    init: s => Object.assign(s, { x: 0, v: 4, zone: 200, size: 90, lives: 3 }),
    step: s => { s.x += s.v; if (s.x <= 0 || s.x >= 400) { s.v = -s.v; s.x = clamp(s.x, 0, 400); } },
    key: function (s, k) { if (k === ' ') this.click(s); },
    click: s => {
      if (s.x >= s.zone && s.x <= s.zone + s.size) {
        s.score++; burst(40 + s.x, 170, '#6fae4a', 14); s.size = Math.max(24, s.size - 6); s.zone = rnd(400 - s.size); s.v += Math.sign(s.v) * .35;
      } else damage(s, 40 + s.x, 170);
    },
    draw: s => {
      sky();
      rect(36, 156, 408, 30, '#fff8ec', 15); rect(40 + s.zone, 160, s.size, 22, '#6fae4a', 8);
      rect(37 + s.x, 148, 6, 46, '#d8452e', 3); egg(40 + s.x, 130, 14);
      hearts(s.lives);
    } },
  { name: 'Wieża z grzęd', help: 'Spacja lub klik kładzie deskę. To, co wystaje, odpada.',
    init: s => Object.assign(s, { stack: [{ x: 160, w: 160 }], x: 0, v: 3 }),
    step: s => { s.x += s.v; const w = s.stack.at(-1).w; if (s.x < 0 || s.x > W - w) s.v = -s.v; },
    key: function (s, k) { if (k === ' ') this.click(s); },
    click: s => {
      const top = s.stack.at(-1), from = Math.max(s.x, top.x), to = Math.min(s.x + top.w, top.x + top.w);
      if (to - from < 4) return lose(s);
      if (Math.abs(s.x - top.x) < 5) { s.stack.push({ x: top.x, w: top.w }); s.score += 2; pop('idealnie!', 240, 90); }
      else { s.stack.push({ x: from, w: to - from }); s.score++; burst(s.x < top.x ? from : to, 100, '#c99055', 8); }
      s.x = 0; s.v = 3 + Math.min(4, s.score / 8);
    },
    draw: s => {
      sky(0, false);
      const skip = Math.max(0, s.stack.length - 9);
      s.stack.slice(skip).forEach((p, i) => { rect(p.x, 296 - i * 22, p.w, 20, i % 2 ? '#c99055' : '#a8692f', 4); });
      const y = 296 - (s.stack.length - skip) * 22;
      rect(s.x, y, s.stack.at(-1).w, 20, '#e8c08a', 4);
      bird(s.x + s.stack.at(-1).w / 2 - 14, y - 28, 28);
    } },
  { name: 'Kurze rachunki', help: 'Klikaj dobry wynik. 45 sekund.',
    init: function (s) { s.left = 2700; this.next(s); },
    next: s => {
      const a = 2 + rnd(9 + Math.min(20, s.score)), b = 2 + rnd(9), op = ['+', '−', '×'][rnd(3)];
      s.q = `${a} ${op} ${b}`;
      s.right = op === '+' ? a + b : op === '−' ? a - b : a * b;
      s.options = shuffle([s.right, s.right + 1 + rnd(3), s.right - 1 - rnd(3)]);
    },
    step: s => { if (--s.left <= 0) s.over = true; },
    click: function (s, x, y) {
      const i = Math.floor((x - 45) / 135);
      if (y < 190 || y > 260 || i < 0 || i > 2) return;
      if (s.options[i] === s.right) { s.score++; burst(105 + i * 135, 220, '#6fae4a', 14); } else { s.left -= 300; boom(10); }
      this.next(s);
    },
    draw: s => {
      bg('#3f7d4a'); rect(100, 50, 280, 100, '#2e5c38', 16);
      label(s.q + ' = ?', 240, 100, 40, '#fff');
      s.options.forEach((v, i) => button(55 + i * 135, 195, 100, 56, String(v), '#fff8ec', 24));
      bird(20, 260, 48); clock(s);
    } },
  { name: 'Znajdź inną', help: 'Jedna kura różni się od reszty. Kliknij ją, zanim minie czas.',
    init: function (s) { s.left = 1800; this.next(s); },
    next: s => { s.n = Math.min(7, 3 + (s.score / 3 | 0)); s.odd = rnd(s.n * s.n); s.kind = rnd(2); },
    step: s => { if (--s.left <= 0) s.over = true; },
    click: function (s, x, y) {
      const c = 260 / s.n, cx = Math.floor((x - 110) / c), cy = Math.floor((y - 45) / c);
      if (!inBoard(cx, cy, s.n, s.n)) return;
      if (cy * s.n + cx === s.odd) { s.score++; s.left = Math.min(1800, s.left + 120); burst(x, y); this.next(s); }
      else { s.left -= 240; boom(8); }
    },
    draw: s => {
      bg('#fde8b0');
      const c = 260 / s.n;
      for (let i = 0; i < s.n * s.n; i++) {
        const x = 110 + (i % s.n) * c, y = 45 + (i / s.n | 0) * c, odd = i === s.odd;
        bird(x + c * .1, y + c * .05, c * .8, { dir: odd && !s.kind ? -1 : 1 });
        if (odd && s.kind) oval(x + c * .3, y + c * .68, c * .1, c * .08, '#8c5524');
      }
      clock(s);
    } },
  { name: 'Ile kurczaków?', help: 'Policz kurczaki, zanim uciekną, potem kliknij liczbę.',
    init: function (s) { s.lives = 3; this.next(s); },
    next: s => {
      s.n = 3 + rnd(4 + Math.min(8, s.score));
      s.spots = shuffle([...Array(40).keys()]).slice(0, s.n).map(i => ({ x: 30 + (i % 8) * 54 + rnd(14), y: 45 + (i / 8 | 0) * 44 + rnd(8) }));
      s.show = 80 + s.n * 6;
      const from = Math.max(1, s.n - rnd(4));
      s.options = [0, 1, 2, 3].map(i => from + i);
    },
    step: s => { if (s.show) s.show--; },
    click: function (s, x, y) {
      const i = Math.floor((x - 50) / 100);
      if (s.show || y < 140 || y > 200 || i < 0 || i > 3) return;
      if (s.options[i] === s.n) { s.score++; burst(x, y); } else damage(s, x, y);
      if (!s.over) this.next(s);
    },
    draw: s => {
      bg('#9ccc66');
      if (s.show) for (const p of s.spots) bird(p.x, p.y, 34);
      else { label('Ile było?', 240, 90, 28); s.options.forEach((v, i) => button(60 + i * 100, 145, 80, 52, String(v), '#fff8ec', 24)); }
      hearts(s.lives);
    } },
  { name: 'Trzy kubki', help: 'Śledź kubek z jajkiem, potem go kliknij.',
    init: function (s) { s.lives = 3; s.cups = [0, 1, 2]; this.next(s); },
    next: s => Object.assign(s, { egg: rnd(3), show: 60, swaps: 4 + s.score, t: 0, pair: null }),
    step: function (s) {
      if (s.show) { s.show--; return; }
      if (s.reveal) { if (!--s.reveal) this.next(s); return; }
      if (!s.pair) { if (!s.swaps) return; const a = rnd(3); s.pair = [a, (a + 1 + rnd(2)) % 3]; s.t = 0; return; }
      s.t += Math.min(.12, .04 + s.score * .006);
      if (s.t >= 1) {
        const [a, b] = s.pair;
        if (s.egg === a) s.egg = b; else if (s.egg === b) s.egg = a;
        s.pair = null; s.swaps--;
      }
    },
    click: (s, x, y) => {
      const i = Math.floor((x - 60) / 120);
      if (s.show || s.swaps || s.pair || s.reveal || i < 0 || i > 2 || y < 120) return;
      s.reveal = 70;
      if (i === s.egg) { s.score++; burst(120 + i * 120, 220); } else damage(s, 120 + i * 120, 180);
    },
    draw: s => {
      bg('#7a4a26'); rect(0, 250, W, 70, '#5b3417');
      for (let i = 0; i < 3; i++) {
        let x = 120 + i * 120, y = 190;
        if (s.pair?.includes(i)) { const o = s.pair[0] === i ? s.pair[1] : s.pair[0]; x += (o - i) * 120 * s.t; y += Math.sin(s.t * Math.PI) * (i < o ? -40 : 30); }
        const up = i === s.egg && (s.show || s.reveal);
        if (up) egg(x, 235, 18);
        const lift = up ? 60 : 0;
        tri('#d8452e', x - 45, y + 55 - lift, x, y - 60 - lift, x + 45, y + 55 - lift); rect(x - 45, y + 45 - lift, 90, 12, '#a8301c', 6);
      }
      hearts(s.lives);
    } },
  { name: 'Wysiadywanie', help: 'Na zmianę strzałka w lewo i w prawo (albo klikaj), żeby ogrzać jajko.',
    init: s => Object.assign(s, { heat: 30, side: '', done: 0, left: 1800 }),
    step: s => {
      s.heat = Math.max(0, s.heat - .12 - s.score * .03);
      if (--s.left <= 0) s.over = true;
    },
    key: (s, k) => {
      if ((k !== 'ArrowLeft' && k !== 'ArrowRight') || k === s.side) return;
      s.side = k; s.heat += 3;
      if (s.heat >= 100) { s.score++; s.heat = 30; burst(240, 200, '#ffe48a', 24); pop('wykluty!', 240, 150); }
    },
    click: function (s) { this.key(s, s.side === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'); },
    draw: s => {
      bg('#fde8b0'); oval(240, 250, 120, 34, '#a8692f'); oval(240, 240, 95, 22, '#c99055');
      const w = Math.sin(tick() * .4) * s.heat / 600;
      g.save(); g.translate(240, 190); g.rotate(w); egg(0, 0, 55); if (s.heat > 70) { line(-25, -5, -8, 8, '#8c5524'); line(-8, 8, 10, -6, '#8c5524'); line(10, -6, 26, 6, '#8c5524'); } g.restore();
      rect(90, 40, 300, 18, '#fff', 9); rect(90, 40, s.heat * 3, 18, '#e0701c', 9);
      clock(s);
    } },
  { name: 'Robaczki', help: 'Strzałki. Opuszczaj dziób na sznurku po robaki, omijaj stare buty.',
    init: s => Object.assign(s, { x: 240, y: 70, things: [], t: 0, left: 2400 }),
    step: (s, k) => {
      const [dx, dy] = axis(k);
      s.x = clamp(s.x + dx * 3.5, 20, 460); s.y = clamp(s.y + dy * 4, 70, 300);
      if (++s.t % 36 === 1) { const d = rnd(2) ? 1 : -1; s.things.push({ x: d > 0 ? -20 : 500, y: 120 + rnd(170), v: d * (1.2 + Math.random() * 2), boot: !rnd(4) }); }
      for (const o of s.things) {
        o.x += o.v;
        if (!hit(o, s, 16)) continue;
        o.gone = true;
        if (o.boot) { s.score = Math.max(0, s.score - 3); boom(10); pop('-3', o.x, o.y); } else { s.score++; burst(o.x, o.y, '#e08a8a'); pop('+1', o.x, o.y); }
      }
      s.things = s.things.filter(o => !o.gone && o.x > -40 && o.x < 520);
      if (--s.left <= 0) s.over = true;
    },
    draw: s => {
      bg('#bfe3f5'); rect(0, 90, W, 230, '#a8692f');
      line(s.x, 40, s.x, s.y, '#33261a', 1.5); tri('#f29d0b', s.x - 7, s.y - 6, s.x + 7, s.y - 6, s.x, s.y + 8);
      bird(s.x - 20, 8, 40);
      for (const o of s.things) {
        if (o.boot) { rect(o.x - 10, o.y - 12, 12, 20, '#33261a', 3); rect(o.x - 10, o.y, 24, 10, '#33261a', 4); }
        else for (let i = 0; i < 5; i++) oval(o.x - Math.sign(o.v) * i * 5, o.y + Math.sin(tick() * .3 + i) * 3, 4, 4, '#e08a8a');
      }
      clock(s);
    } },
  { name: 'Strzelnica', help: 'Klikaj baloniki. Masz 20 jajek, złoty balon daje dodatkowe.',
    init: s => Object.assign(s, { ammo: 20, things: [], t: 0 }),
    step: s => {
      if (++s.t % 30 === 1 && s.ammo) s.things.push({ x: 30 + rnd(420), y: 340, v: 1 + Math.random() * 1.6, c: rnd(5), gold: !rnd(8) });
      s.things.forEach(o => { o.y -= o.v; o.x += Math.sin(tick() * .05 + o.c) * .6; });
      s.things = s.things.filter(o => o.y > -30);
      if (!s.ammo && !s.things.length) s.over = true;
    },
    click: (s, x, y) => {
      if (!s.ammo) return;
      s.ammo--;
      const o = s.things.find(o => hit(o, { x, y }, 20));
      if (o) { s.score++; if (o.gold) s.ammo += 3; o.y = -99; burst(x, y, o.gold ? '#f7c531' : COLORS[o.c], 16); }
      else burst(x, y, '#ffffff', 5);
      if (!s.ammo) s.things = [];
    },
    draw: s => {
      sky();
      for (const o of s.things) { line(o.x, o.y + 18, o.x + 3, o.y + 40, '#33261a88', 1); oval(o.x, o.y, 16, 19, o.gold ? '#f7c531' : COLORS[o.c]); oval(o.x - 5, o.y - 7, 4, 6, '#ffffff66'); }
      for (let i = 0; i < Math.min(s.ammo, 30); i++) egg(12 + i * 13, 308, 6);
    } },
  { name: 'Kosmiczna kura', help: 'Lewo/prawo obraca, góra to ciąg, spacja strzela. Rozbij meteory.',
    init: s => Object.assign(s, { x: 240, y: 160, vx: 0, vy: 0, a: -TAU / 4, rocks: [], shots: [], cool: 0, t: 0, lives: 3, safe: 90 }),
    step: (s, k) => {
      s.a += axis(k)[0] * .07;
      if (k.ArrowUp) { s.vx += Math.cos(s.a) * .14; s.vy += Math.sin(s.a) * .14; burst(s.x - Math.cos(s.a) * 16, s.y - Math.sin(s.a) * 16, '#f29d0b', 1); }
      s.vx *= .99; s.vy *= .99;
      s.x = (s.x + s.vx + W) % W; s.y = (s.y + s.vy + H) % H;
      if (s.cool) s.cool--;
      if (s.safe) s.safe--;
      if (k[' '] && !s.cool) { s.cool = 14; s.shots.push({ x: s.x, y: s.y, vx: Math.cos(s.a) * 7, vy: Math.sin(s.a) * 7, life: 45 }); }
      if (++s.t % Math.max(60, 150 - s.score * 3) === 1) s.rocks.push({ x: rnd(2) ? 0 : W, y: rnd(H), vx: Math.random() * 2 - 1, vy: Math.random() * 2 - 1, r: 26 });
      for (const q of s.shots) { q.x += q.vx; q.y += q.vy; q.life--; }
      const born = [];
      for (const r of s.rocks) {
        r.x = (r.x + r.vx + W) % W; r.y = (r.y + r.vy + H) % H;
        const q = s.shots.find(q => q.life > 0 && hit(q, r, r.r));
        if (q) {
          q.life = 0; r.gone = true; s.score++; burst(r.x, r.y, '#8a8f99', 12);
          if (r.r > 14) for (const d of [-1, 1]) born.push({ x: r.x, y: r.y, vx: r.vy * d * 1.4, vy: -r.vx * d * 1.4, r: 14 });
        } else if (!s.safe && hit(s, r, r.r + 6)) { damage(s, s.x, s.y); Object.assign(s, { x: 240, y: 160, vx: 0, vy: 0, safe: 120 }); }
      }
      s.rocks = [...s.rocks.filter(r => !r.gone), ...born];
      s.shots = s.shots.filter(q => q.life > 0);
    },
    draw: s => {
      bg('#141833');
      for (let i = 0; i < 40; i++) oval((i * 137) % W, (i * 89) % H, 1.2, 1.2, '#ffffff88');
      for (const r of s.rocks) { oval(r.x, r.y, r.r, r.r * .9, '#8a8f99'); oval(r.x - r.r * .3, r.y - r.r * .2, r.r * .25, r.r * .2, '#6b707a'); }
      for (const q of s.shots) egg(q.x, q.y, 5, true);
      if (s.safe % 12 < 8) { g.save(); g.translate(s.x, s.y); g.rotate(s.a); tri('#d8452e', -14, -12, -4, 0, -14, 12); oval(0, 0, 16, 10, '#fff6e2'); oval(8, 0, 6, 6, '#8fd0f5'); g.restore(); }
      hearts(s.lives);
    } },
  { name: 'Inwazja lisów', help: 'Lewo/prawo i spacja. Zestrzel cały szyk, zanim zejdzie na dół.',
    init: function (s) { Object.assign(s, { x: 220, shots: [], lives: 3, wave: 0, cool: 0 }); this.next(s); },
    next: s => { s.wave++; s.dir = 1; s.bombs = []; s.foes = Array.from({ length: 24 }, (_, i) => ({ x: 40 + (i % 8) * 46, y: 40 + (i / 8 | 0) * 36 })); },
    step: function (s, k) {
      s.x = clamp(s.x + axis(k)[0] * 5, 0, W - 40);
      if (s.cool) s.cool--;
      if (k[' '] && !s.cool) { s.cool = 18; s.shots.push({ x: s.x + 20, y: 270 }); }
      const v = (.4 + s.wave * .15 + (24 - s.foes.length) * .05) * s.dir;
      if (s.foes.some(f => f.x + v > 460 || f.x + v < 20)) { s.dir = -s.dir; s.foes.forEach(f => f.y += 14); }
      else s.foes.forEach(f => f.x += v);
      if (!rnd(Math.max(30, 90 - s.wave * 10)) && s.foes.length) { const f = s.foes[rnd(s.foes.length)]; s.bombs.push({ x: f.x, y: f.y }); }
      s.shots.forEach(q => q.y -= 7);
      s.bombs.forEach(b => b.y += 3);
      for (const q of s.shots) { const f = s.foes.find(f => !f.gone && hit(q, f, 17)); if (f) { f.gone = q.gone = true; s.score++; burst(f.x, f.y, '#e0701c'); } }
      for (const b of s.bombs) if (hit(b, { x: s.x + 20, y: 286 }, 18)) { b.gone = true; damage(s, b.x, b.y); }
      s.foes = s.foes.filter(f => !f.gone);
      s.shots = s.shots.filter(q => !q.gone && q.y > 0);
      s.bombs = s.bombs.filter(b => !b.gone && b.y < H);
      if (s.foes.some(f => f.y > 260)) lose(s);
      if (!s.foes.length) this.next(s);
    },
    draw: s => {
      bg('#2e2a4a');
      for (const f of s.foes) fox(f.x, f.y, 28, s.dir);
      for (const q of s.shots) egg(q.x, q.y, 7);
      for (const b of s.bombs) oval(b.x, b.y, 5, 7, '#a8692f');
      bird(s.x, 270, 40, { run: true }); hearts(s.lives);
    } },
  { name: 'Ślad piór', help: 'Strzałki. Nie wpadnij w ślad swój ani lisa. Przetrwaj dłużej niż on.',
    init: function (s) { s.lives = 3; this.next(s); },
    next: s => { s.used = new Set(); s.me = [8, 16]; s.him = [39, 16]; s.d = [1, 0]; s.e = [-1, 0]; s.next = [1, 0]; s.t = 0; s.used.add('8,16').add('39,16'); },
    key: (s, k) => { const d = DIRS[k]; if (d && (d[0] + s.d[0] || d[1] + s.d[1])) s.next = d; },
    step: function (s) {
      if (++s.t % 5) return;
      const free = (x, y) => x >= 0 && y >= 0 && x < 48 && y < 32 && !s.used.has(x + ',' + y);
      const room = d => { let n = 0; while (n < 8 && free(s.him[0] + d[0] * (n + 1), s.him[1] + d[1] * (n + 1))) n++; return n; };
      // lis idzie prosto, póki ma miejsce; czasem skręca
      if (room(s.e) < 2 || !rnd(12)) s.e = [s.e, [s.e[1], s.e[0]], [-s.e[1], -s.e[0]]].sort((a, b) => room(b) - room(a))[0];
      s.d = s.next;
      const a = [s.me[0] + s.d[0], s.me[1] + s.d[1]], b = [s.him[0] + s.e[0], s.him[1] + s.e[1]];
      const me = free(...a), him = free(...b) && String(a) !== String(b);
      if (!me) { damage(s, s.me[0] * 10, s.me[1] * 10); if (!s.over) this.next(s); return; }
      if (!him) { s.score++; burst(s.him[0] * 10, s.him[1] * 10, '#e0701c', 20); this.next(s); return; }
      s.me = a; s.him = b; s.used.add(String(a)).add(String(b));
      s.trail = s.used;
    },
    draw: s => {
      bg('#33261a');
      let i = 0;
      for (const c of s.used) { const [x, y] = c.split(',').map(Number); rect(x * 10 + 1, y * 10 + 1, 8, 8, i++ % 2 ? '#e0701c' : '#fff6e2', 3); }
      bird(s.me[0] * 10 - 6, s.me[1] * 10 - 12, 22); fox(s.him[0] * 10 + 5, s.him[1] * 10 + 3, 20);
      hearts(s.lives);
    } },
  { name: 'Czwórki', help: 'Klik w kolumnę. Ułóż cztery jajka w linii, zanim zrobi to lis.',
    init: s => Object.assign(s, { b: Array(42).fill(0), wait: 0 }),
    click: (s, x) => {
      const col = Math.floor((x - 100) / 40);
      if (s.wait || col < 0 || col > 6) return;
      const i = low(s.b, col);
      if (i < 0) return;
      s.b[i] = 1; s.wait = 25;
      if (fourAt(s.b, 1)) { s.score = 1; win(s); }
    },
    step: s => {
      if (!s.wait || --s.wait) return;
      const cols = [0, 1, 2, 3, 4, 5, 6].filter(c => low(s.b, c) >= 0);
      if (!cols.length) { s.over = true; return; }
      const wins = (c, m) => { const b = [...s.b]; b[low(b, c)] = m; return fourAt(b, m); };
      const col = cols.find(c => wins(c, 2)) ?? cols.find(c => wins(c, 1)) ?? shuffle(cols).sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3) + rnd(3) - 1)[0];
      s.b[low(s.b, col)] = 2;
      if (fourAt(s.b, 2) || !s.b.includes(0)) s.over = true;
    },
    draw: s => {
      bg('#fde8b0'); rect(94, 34, 292, 252, '#3b82c4', 14);
      s.b.forEach((v, i) => { const x = 120 + (i % 7) * 40, y = 60 + (i / 7 | 0) * 40; oval(x, y, 16, 16, '#fde8b0'); if (v) egg(x, y, 15, v === 1); if (v === 2) oval(x, y, 12, 14, '#d8452e'); });
      note('Twoje: złote', 306);
    } },
  { name: 'Odwracanka', help: 'Klik. Otocz czerwone jajka, żeby zmienić je w złote. Miej ich więcej.',
    init: s => { s.b = Array(64).fill(0); s.b[27] = s.b[36] = 2; s.b[28] = s.b[35] = 1; s.wait = 0; s.mine = true; s.score = 2; },
    click: (s, x, y) => {
      const cx = Math.floor((x - 112) / 32), cy = Math.floor((y - 32) / 32);
      if (!s.mine || !inBoard(cx, cy, 8, 8)) return;
      const i = cy * 8 + cx, f = flips(s.b, i, 1);
      if (!f.length) return;
      [i, ...f].forEach(j => s.b[j] = 1); s.mine = false; s.wait = 35;
    },
    step: s => {
      s.score = s.b.filter(v => v === 1).length;
      const moves = m => [...Array(64).keys()].map(i => [i, flips(s.b, i, m)]).filter(([, f]) => f.length);
      if (s.wait && --s.wait) return;
      if (!s.mine) {
        // lis bierze rogi, a poza tym jak najwięcej jajek
        const all = moves(2), worth = ([i, f]) => f.length + ([0, 7, 56, 63].includes(i) ? 20 : 0);
        if (all.length) { const [i, f] = all.sort((a, b) => worth(b) - worth(a))[0]; [i, ...f].forEach(j => s.b[j] = 2); }
        if (moves(1).length) s.mine = true;
        else if (moves(2).length) s.wait = 35;
        else end();
      } else if (!moves(1).length) { if (moves(2).length) { s.mine = false; s.wait = 35; } else end(); }
      function end() { s.over = true; s.score = s.b.filter(v => v === 1).length; s.won = s.score > s.b.filter(v => v === 2).length; }
    },
    draw: s => {
      bg('#5b3417');
      s.b.forEach((v, i) => {
        const x = 112 + (i % 8) * 32, y = 32 + (i / 8 | 0) * 32;
        rect(x + 1, y + 1, 30, 30, '#6fae4a', 4);
        if (v) { oval(x + 16, y + 16, 11, 13, v === 1 ? '#f7c531' : '#d8452e'); oval(x + 12, y + 11, 3, 4, '#ffffff77'); }
        else if (s.mine && flips(s.b, i, 1).length) oval(x + 16, y + 16, 4, 4, '#ffffff66');
      });
    } },
  { name: 'Lis, kura, ziarno', help: 'Klik: kura je ziarno, ziarno wabi lisa, lis łapie kurę. 10 rund.',
    init: s => Object.assign(s, { round: 0, me: -1, him: -1, show: 0, result: '' }),
    step: s => { if (s.show && !--s.show) { s.me = -1; if (s.round >= 10) { s.over = true; s.won = s.score > 4; } } },
    click: (s, x, y) => {
      const i = Math.floor((x - 60) / 130);
      if (s.show || y < 200 || i < 0 || i > 2) return;
      s.me = i; s.him = rnd(3); s.show = 70; s.round++;
      // 0 lis, 1 kura, 2 ziarno: każde wygrywa z następnym
      const d = (s.him - i + 3) % 3;
      s.result = d === 1 ? 'Wygrywasz!' : d ? 'Przegrywasz' : 'Remis';
      if (d === 1) { s.score++; burst(140, 100); }
    },
    draw: s => {
      bg('#f3e3bd');
      const icon = (i, x, y) => i === 0 ? fox(x, y + 4, 44) : i === 1 ? bird(x - 24, y - 26, 48) : corn(x, y, 22);
      [0, 1, 2].forEach(i => { button(70 + i * 130, 205, 80, 76, '', s.me === i ? '#ffe48a' : '#fff8ec'); icon(i, 110 + i * 130, 243); });
      if (s.me >= 0) { icon(s.me, 140, 100); icon(s.him, 340, 100); label(s.result, 240, 165, 22); label('ty', 140, 50, 14); label('lis', 340, 50, 14); }
      label(`Runda ${Math.min(10, s.round + 1)} z 10`, 240, 22, 14);
    } },
  { name: 'Wyżej czy niżej', help: 'Czy następna liczba będzie większa? Klik lub strzałki góra/dół.',
    init: s => Object.assign(s, { n: 1 + rnd(20), lives: 3 }),
    step: () => {},
    key: (s, k) => {
      if (k !== 'ArrowUp' && k !== 'ArrowDown') return;
      let n;
      do n = 1 + rnd(20); while (n === s.n);
      if ((n > s.n) === (k === 'ArrowUp')) { s.score++; burst(240, 130); pop('dobrze', 240, 70); }
      else damage(s, 240, 130);
      s.n = n;
    },
    click: function (s, x, y) { if (x > 340) this.key(s, y < 160 ? 'ArrowUp' : 'ArrowDown'); },
    draw: s => {
      sky();
      egg(210, 150, 90); label(String(s.n), 210, 160, 56);
      button(360, 80, 90, 60, '▲ wyżej', '#eaf6d8', 15); button(360, 180, 90, 60, '▼ niżej', '#fde0d8', 15);
      note('liczby od 1 do 20', 312); hearts(s.lives);
    } },
  { name: 'Zgadnij słowo', help: 'Klikaj litery (albo pisz). Zła litera to jedno pióro mniej.',
    init: s => { const [w, hint] = WORDS[rnd(WORDS.length)]; Object.assign(s, { w, hint, tried: new Set(), lives: 6 }); },
    step: () => {},
    guess: (s, c) => {
      if (s.tried.has(c)) return;
      s.tried.add(c);
      if (!s.w.includes(c)) { s.lives--; boom(8); if (!s.lives) s.over = true; return; }
      if ([...s.w].every(l => s.tried.has(l))) { s.score = s.lives; win(s); }
    },
    key: function (s, k) {
      // a, d, w, s przychodzą jako strzałki
      const c = ({ ArrowLeft: 'A', ArrowRight: 'D', ArrowUp: 'W', ArrowDown: 'S' })[k] || k.toUpperCase();
      if (/^[A-Z]$/.test(c)) this.guess(s, c);
    },
    click: function (s, x, y) {
      const cx = Math.floor((x - 45) / 30), cy = Math.floor((y - 210) / 36);
      if (!inBoard(cx, cy, 13, 2)) return;
      this.guess(s, String.fromCharCode(65 + cy * 13 + cx));
    },
    draw: s => {
      bg('#f3e3bd');
      label('Podpowiedź: ' + s.hint, 240, 50, 15);
      [...s.w].forEach((c, i) => { const x = 240 - s.w.length * 18 + i * 36; rect(x + 3, 140, 30, 4, '#33261a', 2); if (s.tried.has(c) || s.over) label(c, x + 18, 122, 26, s.tried.has(c) ? '#33261a' : '#d8452e'); });
      for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); button(46 + (i % 13) * 30, 210 + (i / 13 | 0) * 36, 27, 30, c, s.tried.has(c) ? (s.w.includes(c) ? '#bde29a' : '#c9b48a') : '#fff8ec', 14); }
      for (let i = 0; i < s.lives; i++) oval(410 + i * 9, 24, 3.5, 11, '#e59a0c', .5);
    } },
  { name: 'Kurzy rytm', help: 'Naciskaj strzałkę, gdy nutka dojdzie do linii (albo klikaj tor).',
    init: s => Object.assign(s, { notes: [], t: 0, lives: 5, flash: [0, 0, 0, 0] }),
    step: s => {
      const gap = Math.max(20, 44 - (s.score / 6 | 0));
      if (++s.t % gap === 1) s.notes.push({ lane: rnd(4), y: -10 });
      for (const n of s.notes) n.y += 2.6 + Math.min(3, s.score / 30);
      for (const n of s.notes) if (n.y > 300) { n.gone = true; damage(s, 150 + n.lane * 60, 290); }
      s.notes = s.notes.filter(n => !n.gone);
      s.flash = s.flash.map(v => Math.max(0, v - 1));
    },
    lane: (s, i) => {
      s.flash[i] = 10;
      const n = s.notes.find(n => n.lane === i && Math.abs(n.y - 265) < 30);
      if (!n) return;
      s.notes.splice(s.notes.indexOf(n), 1); s.score++; burst(150 + i * 60, 265, COLORS[i], 8);
    },
    key: function (s, k) { const i = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'].indexOf(k); if (i >= 0) this.lane(s, i); },
    click: function (s, x) { const i = Math.floor((x - 120) / 60); if (i >= 0 && i < 4) this.lane(s, i); },
    draw: s => {
      bg('#2e2a4a');
      ['←', '↓', '↑', '→'].forEach((a, i) => { rect(122 + i * 60, 0, 56, H, '#ffffff11'); rect(122 + i * 60, 250, 56, 30, s.flash[i] ? COLORS[i] : '#ffffff33', 8); label(a, 150 + i * 60, 266, 18, '#fff'); });
      for (const n of s.notes) egg(150 + n.lane * 60, n.y, 14, true);
      bird(40, 230, 56, { flap: s.flash.some(Boolean) }); hearts(s.lives);
    } },
  { name: 'Skok na grzędy', help: 'Lewo/prawo. Kurczak sam skacze, wspinaj się jak najwyżej.',
    init: s => Object.assign(s, { x: 224, y: 220, vy: -9, plats: Array.from({ length: 8 }, (_, i) => ({ x: i ? rnd(400) : 200, y: 290 - i * 45 })), dir: 1, height: 0 }),
    step: (s, k) => {
      const dx = axis(k)[0];
      s.x = (s.x + dx * 4.5 + W) % W; if (dx) s.dir = dx;
      const before = s.y + 32;
      s.vy += .32; s.y += s.vy;
      if (s.vy > 0) for (const p of s.plats) if (before <= p.y && s.y + 32 >= p.y && s.x + 24 > p.x && s.x + 8 < p.x + 80) { s.vy = -9; burst(s.x + 16, p.y, '#d9c29a', 5); }
      if (s.y < 130) {
        const d = 130 - s.y;
        s.y = 130; s.height += d; s.score = Math.floor(s.height / 50);
        for (const p of s.plats) { p.y += d; if (p.y > H) { p.y -= 360; p.x = rnd(400); } }
      }
      if (s.y > H) lose(s);
    },
    draw: s => {
      sky(0, false);
      for (const p of s.plats) { rect(p.x, p.y, 80, 9, '#a8692f', 4); line(p.x + 8, p.y + 4, p.x + 72, p.y + 4, '#c99055', 2); }
      bird(s.x, s.y, 32, { dir: s.dir, flap: s.vy < 0 });
    } },
  { name: 'W dół kurnika', help: 'Lewo/prawo. Spadaj przez dziury, nie daj się wypchnąć na górę.',
    init: s => Object.assign(s, { x: 224, y: 100, vy: 0, floors: [1, 2, 3, 4].map(i => ({ y: i * 90, hole: rnd(400) })), t: 0, dir: 1 }),
    step: (s, k) => {
      const dx = axis(k)[0], v = 1 + Math.min(2.5, s.t / 2400);
      s.x = clamp(s.x + dx * 4.5, 0, W - 32); if (dx) s.dir = dx;
      const before = s.y + 32;
      s.vy = Math.min(8, s.vy + .4); s.y += s.vy;
      for (const f of s.floors) {
        const old = f.y;
        f.y -= v;
        const gap = s.x + 8 > f.hole && s.x + 24 < f.hole + 74;
        if (!gap && before <= old + 1 && s.y + 32 >= f.y) { s.y = f.y - 32; s.vy = 0; }
        if (f.y < -10) { f.y += 360; f.hole = rnd(400); s.score++; }
      }
      s.y = Math.min(s.y, H - 32); s.t++;
      if (s.y < 0) lose(s);
    },
    draw: s => {
      bg('#4a3b5c');
      for (const f of s.floors) { rect(0, f.y, f.hole, 12, '#a8692f', 3); rect(f.hole + 74, f.y, W - f.hole - 74, 12, '#a8692f', 3); }
      for (let i = 0; i < W; i += 20) tri('#8a8f99', i, 0, i + 10, 14, i + 20, 0);
      bird(s.x, s.y, 32, { dir: s.dir, flap: s.vy > 2 });
    } },
  { name: 'Miękkie lądowanie', help: 'Góra = dmuchawa, lewo/prawo = boki. Usiądź delikatnie na gnieździe.',
    init: function (s) { s.lives = 3; this.next(s); },
    next: s => Object.assign(s, { x: 40 + rnd(100), y: 30, vx: 1, vy: 0, fuel: 100, pad: 220 + rnd(180) }),
    step: function (s, k) {
      const dx = axis(k)[0];
      if (s.fuel > 0) {
        if (k.ArrowUp) { s.vy -= .09; s.fuel -= .45; burst(s.x + 16, s.y + 36, '#ffffff', 1); }
        if (dx) { s.vx += dx * .05; s.fuel -= .15; }
      }
      s.vy += .035; s.x = clamp(s.x + s.vx, 0, W - 32); s.y = Math.max(0, s.y + s.vy);
      if (s.y + 32 < 290) return;
      const soft = s.vy < 1.3 && Math.abs(s.vx) < .9 && s.x + 16 > s.pad && s.x + 16 < s.pad + 70;
      if (soft) { s.score += 10 + Math.floor(Math.max(0, s.fuel) / 10); burst(s.x + 16, 280); } else damage(s, s.x + 16, 285);
      if (!s.over) this.next(s);
    },
    draw: s => {
      sky(0, true, '#2e3a66', '#f4a261');
      oval(s.pad + 35, 292, 40, 10, '#c99055'); oval(s.pad + 35, 289, 28, 6, '#a8692f');
      oval(s.x + 16, s.y - 8, 14, 17, '#d8452e'); line(s.x + 16, s.y + 8, s.x + 16, s.y + 12, '#33261a', 1);
      bird(s.x, s.y, 32, { flap: true });
      rect(150, 10, 104, 10, '#fff8ec', 5); rect(152, 12, Math.max(0, s.fuel), 6, '#e0701c', 3);
      label(`opadanie ${s.vy.toFixed(1)}`, 320, 16, 13, s.vy < 1.3 ? '#bde29a' : '#ffb0a0'); hearts(s.lives);
    } },
  { name: 'Slalom w dół', help: 'Lewo/prawo. Omijaj choinki, przejeżdżaj przez bramki.',
    init: s => Object.assign(s, { x: 224, things: [], t: 0, lives: 3, dir: 1, safe: 0 }),
    step: (s, k) => {
      const dx = axis(k)[0], v = 3 + Math.min(4, s.t / 900);
      s.x = clamp(s.x + dx * 4, 0, W - 32); if (dx) s.dir = dx;
      if (++s.t % 22 === 0) s.things.push(rnd(4) ? { x: 20 + rnd(440), y: 340, tree: true } : { x: 60 + rnd(360), y: 340, gate: true });
      if (s.safe) s.safe--;
      for (const o of s.things) {
        o.y -= v;
        if (o.tree && !s.safe && hit(o, { x: s.x + 16, y: 90 }, 18)) { damage(s, o.x, o.y); s.safe = 60; }
        if (o.gate && !o.done && o.y < 90) { o.done = true; if (Math.abs(s.x + 16 - o.x) < 30) { s.score += 3; pop('+3', o.x, 110); } }
      }
      s.things = s.things.filter(o => o.y > -30);
      if (s.t % 60 === 0) s.score++;
    },
    draw: s => {
      bg('#eef6ff');
      for (const o of s.things) {
        if (o.tree) { rect(o.x - 3, o.y + 6, 6, 10, '#8c5524'); tri('#3f7d4a', o.x - 16, o.y + 8, o.x, o.y - 22, o.x + 16, o.y + 8); }
        else for (const d of [-30, 30]) { line(o.x + d, o.y + 10, o.x + d, o.y - 18, '#33261a', 2); tri(o.done ? '#6fae4a' : '#d8452e', o.x + d, o.y - 18, o.x + d + 14, o.y - 12, o.x + d, o.y - 6); }
      }
      if (s.safe % 10 < 6) { line(s.x + 2, 108, s.x + 30, 108, '#3b82c4', 3); bird(s.x, 74, 32, { dir: s.dir }); }
      hearts(s.lives);
    } },
  { name: 'Jaskinia', help: 'Trzymaj spację (lub strzałkę w górę), żeby lecieć wyżej. Klik = podskok.',
    init: s => Object.assign(s, { y: 160, vy: 0, t: 0, cols: Array.from({ length: 49 }, () => ({ top: 40, gap: 230 })), mid: 155, gap: 230 }),
    step: (s, k) => {
      s.vy = clamp(s.vy + (k[' '] || k.ArrowUp ? -.32 : .26), -5, 5); s.y += s.vy;
      if (++s.t % 3 === 0) {
        s.gap = Math.max(100, 230 - s.t / 25);
        s.mid = clamp(s.mid + rnd(31) - 15, s.gap / 2 + 8, H - s.gap / 2 - 8);
        s.cols.shift(); s.cols.push({ top: s.mid - s.gap / 2, gap: s.gap });
      }
      const c = s.cols[9];
      if (s.y + 6 < c.top || s.y + 28 > c.top + c.gap) { burst(96, s.y + 16, '#fff6e2', 20); lose(s); }
      if (s.t % 20 === 0) s.score++;
    },
    click: s => { s.vy = -4.5; },
    draw: s => {
      bg('#5c4a6e');
      s.cols.forEach((c, i) => { const x = i * 10 - (s.t % 3) * 3; rect(x, 0, 11, c.top, '#33261a'); rect(x, c.top + c.gap, 11, H - c.top - c.gap, '#33261a'); });
      bird(80, s.y, 32, { flap: true });
    } },
  { name: 'Do góry nogami', help: 'Spacja lub klik odwraca grawitację. Omijaj kolce.',
    init: s => Object.assign(s, { y: 254, vy: 0, g: 1, spikes: [], t: 0, next: 80 }),
    key: function (s, k) { if (k === ' ' || k === 'ArrowUp' || k === 'ArrowDown') this.click(s); },
    click: s => { if (s.y >= 254 || s.y <= 34) { s.g = -s.g; burst(96, s.y + 16, '#ffffff', 6); } },
    step: s => {
      const v = 4 + Math.min(4, s.t / 900);
      s.vy = clamp(s.vy + s.g * .7, -9, 9); s.y += s.vy;
      if (s.y >= 254) { s.y = 254; s.vy = 0; }
      if (s.y <= 34) { s.y = 34; s.vy = 0; }
      if (++s.t > s.next) { s.spikes.push({ x: W + 20, top: !!rnd(2) }); s.next = s.t + 34 + rnd(40); }
      for (const q of s.spikes) {
        q.x -= v;
        if (Math.abs(q.x - 96) < 20 && (q.top ? s.y < 56 : s.y + 32 > 264)) { burst(96, s.y + 16, '#fff6e2', 24); lose(s); }
        if (!q.done && q.x < 76) { q.done = true; s.score++; }
      }
      s.spikes = s.spikes.filter(q => q.x > -30);
    },
    draw: s => {
      bg('#8fd0f5'); rect(0, 0, W, 34, '#a8692f'); rect(0, 286, W, 34, '#a8692f');
      for (const q of s.spikes) { const y = q.top ? 34 : 286, d = q.top ? 1 : -1; tri('#8a8f99', q.x - 16, y, q.x, y + 26 * d, q.x + 16, y); }
      g.save(); g.translate(96, s.y + 16); if (s.g < 0) g.scale(1, -1); bird(-16, -16, 32, { run: s.y >= 254 || s.y <= 34 }); g.restore();
    } },
  { name: 'Ziarnożerca', help: 'Strzałki. Wyzbieraj ziarno z labiryntu i uciekaj lisom.',
    init: function (s) { s.lives = 3; this.next(s); },
    next: s => {
      s.m = maze(23, 15, 60);
      s.food = new Set();
      s.m.forEach((r, y) => r.forEach((c, x) => { if (!c) s.food.add(x + ',' + y); }));
      s.me = [1, 1]; s.food.delete('1,1'); s.foxes = [[21, 13], [21, 1]].map(([x, y]) => ({ x, y, d: [0, 0] })); s.want = [0, 0]; s.d = [0, 0]; s.t = 0;
    },
    key: (s, k) => { if (DIRS[k]) s.want = DIRS[k]; },
    step: function (s) {
      s.t++;
      const open = (x, y) => !s.m[y][x];
      const caught = () => s.foxes.some(f => f.x === s.me[0] && f.y === s.me[1]);
      if (s.t % 9 === 0) {
        if (open(s.me[0] + s.want[0], s.me[1] + s.want[1])) s.d = s.want;
        if (open(s.me[0] + s.d[0], s.me[1] + s.d[1])) s.me = [s.me[0] + s.d[0], s.me[1] + s.d[1]];
        if (s.food.delete(String(s.me))) s.score++;
      }
      if (s.t % 15 === 0 && s.t > 90) for (const f of s.foxes) {
        const ways = Object.values(DIRS).filter(([x, y]) => open(f.x + x, f.y + y));
        const onward = ways.filter(([x, y]) => x + f.d[0] || y + f.d[1]);
        const list = onward.length ? onward : ways;
        const near = ([x, y]) => Math.abs(f.x + x - s.me[0]) + Math.abs(f.y + y - s.me[1]);
        f.d = rnd(3) ? [...list].sort((a, b) => near(a) - near(b))[0] : list[rnd(list.length)];
        f.x += f.d[0]; f.y += f.d[1];
      }
      if (caught()) {
        damage(s, 11 + s.me[0] * 20, 14 + s.me[1] * 20);
        s.me = [1, 1]; s.d = s.want = [0, 0]; s.t = 0; s.foxes.forEach((f, i) => Object.assign(f, { x: 21, y: i ? 1 : 13 }));
      }
      if (!s.food.size) { s.score += 20; this.next(s); }
    },
    draw: s => {
      bg('#f3e3bd');
      s.m.forEach((r, y) => r.forEach((c, x) => { if (c) rect(11 + x * 20, 14 + y * 20, 20, 20, '#5d9c3f', 5); }));
      for (const c of s.food) { const [x, y] = c.split(',').map(Number); oval(21 + x * 20, 24 + y * 20, 3, 4, '#e59a0c'); }
      bird(10 + s.me[0] * 20, 12 + s.me[1] * 20, 22);
      for (const f of s.foxes) fox(21 + f.x * 20, 26 + f.y * 20, 20);
      hearts(s.lives);
    } },
  { name: 'Pękaj gniazda', help: 'Klikaj grupy co najmniej dwóch takich samych jajek. Duże grupy dają dużo punktów.',
    init: s => { s.cols = Array.from({ length: 12 }, () => Array.from({ length: 8 }, () => rnd(4))); },
    step: () => {},
    group: (s, x, y) => {
      const c = s.cols[x]?.[y];
      if (c === undefined) return [];
      const seen = new Set([x + ',' + y]), todo = [[x, y]];
      while (todo.length) {
        const [a, b] = todo.pop();
        for (const [dx, dy] of Object.values(DIRS)) {
          const n = (a + dx) + ',' + (b + dy);
          if (!seen.has(n) && s.cols[a + dx]?.[b + dy] === c) { seen.add(n); todo.push([a + dx, b + dy]); }
        }
      }
      return [...seen].map(v => v.split(',').map(Number));
    },
    click: function (s, x, y) {
      const list = this.group(s, Math.floor((x - 60) / 30), Math.floor((300 - y) / 32));
      if (list.length < 2) return;
      s.score += (list.length - 1) ** 2;
      for (const [a, b] of list.sort((p, q) => q[1] - p[1])) { burst(75 + a * 30, 284 - b * 32, COLORS[s.cols[a][b]], 3); s.cols[a].splice(b, 1); }
      s.cols = s.cols.filter(c => c.length);
      if (!s.cols.length) { s.score += 100; return win(s); }
      if (!s.cols.some((c, a) => c.some((_, b) => this.group(s, a, b).length > 1))) s.over = true;
    },
    draw: s => {
      bg('#5b3417');
      s.cols.forEach((c, x) => c.forEach((v, y) => { oval(75 + x * 30, 284 - y * 32, 12, 14.5, COLORS[v]); oval(71 + x * 30, 279 - y * 32, 3, 4.5, '#ffffff77'); }));
    } },
  { name: 'Sortownia jajek', help: 'Złote w prawo, białe w lewo (strzałki lub klik). Liczy się czas.',
    init: s => Object.assign(s, { queue: Array.from({ length: 6 }, () => rnd(2)), left: 1800, fly: [] }),
    step: s => { if (--s.left <= 0) s.over = true; for (const f of s.fly) f.x += f.v; s.fly = s.fly.filter(f => f.x > 0 && f.x < W); },
    key: (s, k) => {
      if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
      const right = k === 'ArrowRight', gold = s.queue[0];
      if (!!gold === right) { s.score++; s.fly.push({ x: 240, v: right ? 14 : -14, gold }); s.queue.shift(); s.queue.push(rnd(2)); }
      else { s.left -= 180; boom(10); burst(240, 220, '#d8452e'); }
    },
    click: function (s, x) { this.key(s, x < 240 ? 'ArrowLeft' : 'ArrowRight'); },
    draw: s => {
      bg('#fde8b0');
      rect(20, 190, 90, 70, '#c99055', 14); egg(65, 225, 18);
      rect(370, 190, 90, 70, '#c99055', 14); egg(415, 225, 18, true);
      s.queue.forEach((v, i) => egg(240, 225 - i * 36, i ? 14 : 24, !!v));
      for (const f of s.fly) egg(f.x, 225, 20, !!f.gold);
      clock(s);
    } },
  { name: 'Przeciąganie robaka', help: 'Wal w spację (albo klikaj), żeby wyciągnąć robaka szybciej niż lis.',
    init: s => Object.assign(s, { pos: 0, round: 1 }),
    key: (s, k) => { if (k === ' ') { s.pos -= 9; burst(150, 210, '#d9c29a', 3); } },
    click: function (s) { this.key(s, ' '); },
    step: s => {
      s.pos += .55 + s.round * .18;
      if (s.pos < -100) { s.score++; s.round++; s.pos = 0; burst(120, 180, '#e08a8a', 30); pop('mój!', 120, 140); }
      if (s.pos > 100) lose(s);
    },
    draw: s => {
      sky();
      const x = 240 + s.pos;
      for (let i = -10; i <= 10; i++) oval(x + i * 9, 250 + Math.sin(tick() * .5 + i) * 2, 6, 5, '#e08a8a');
      bird(x - 165, 200, 76, { run: true }); fox(x + 125, 244, 70, -1);
      line(240, 265, 240, 295, '#d8452e', 3); label('Runda ' + s.round, 240, 40, 18);
    } }
];

window.Gry.add(NEW);
})();
