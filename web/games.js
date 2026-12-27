'use strict';
// 10 małych gier na jednym płótnie 480x320. Gra: {name, help, speed, init(s), step(s,k), draw(s), key(s,k), click(s,x,y)}
(() => {
const W = 480, H = 320;
const cv = document.querySelector('#canvas'), g = cv.getContext('2d');
const chick = new Image(); chick.src = 'img/avatar_t.png';
const rnd = n => Math.floor(Math.random() * n);
const bird = (x, y, size = 32) => g.drawImage(chick, x, y, size, size);
const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const word = (t, x, y, size = 24) => { g.font = size + 'px Segoe UI Emoji'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#4a1c12'; g.fillText(t, x, y); };
const hit = (a, b, d) => Math.abs(a.x - b.x) < d && Math.abs(a.y - b.y) < d;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const GAMES = [
  { name: 'Snake', help: 'Strzałki. Zbieraj ziarno.',
    init: s => Object.assign(s, { body: [[5, 8], [4, 8], [3, 8]], dir: [1, 0], next: [1, 0], food: [15, 8], t: 0 }),
    key: (s, k) => { const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k]; if (d && (d[0] + s.dir[0] || d[1] + s.dir[1])) s.next = d; },
    step: s => {
      if (++s.t % 7) return;
      s.dir = s.next;
      const head = [s.body[0][0] + s.dir[0], s.body[0][1] + s.dir[1]];
      const eat = head[0] === s.food[0] && head[1] === s.food[1];
      if (!eat) s.body.pop();
      if (head[0] < 0 || head[1] < 0 || head[0] > 23 || head[1] > 15 || s.body.some(p => p[0] === head[0] && p[1] === head[1])) return s.over = true;
      s.body.unshift(head);
      if (eat) { s.score++; do s.food = [rnd(24), rnd(16)]; while (s.body.some(p => p[0] === s.food[0] && p[1] === s.food[1])); }
    },
    draw: s => { s.body.slice(1).forEach(p => box(p[0] * 20 + 2, p[1] * 20 + 2, 16, 16, '#fdb813')); bird(s.body[0][0] * 20 - 4, s.body[0][1] * 20 - 4, 28); word('🌽', s.food[0] * 20 + 10, s.food[1] * 20 + 10, 18); } },
  { name: 'Platformówka', help: 'Strzałki i spacja. Skacz po grzędach po jajka.',
    init: s => Object.assign(s, { x: 40, y: 250, vy: 0, on: false, p: [[0, 300, 480], [90, 235, 90], [230, 180, 90], [360, 125, 90], [180, 80, 80]], egg: { x: 390, y: 105 } }),
    step: (s, k) => {
      s.x = clamp(s.x + (k.ArrowRight ? 3.5 : 0) - (k.ArrowLeft ? 3.5 : 0), 0, W - 32);
      if ((k[' '] || k.ArrowUp) && s.on) s.vy = -9.5;
      const before = s.y + 32; s.vy += .45; s.y += s.vy; s.on = false;
      for (const [x, y, w] of s.p) if (s.vy >= 0 && before <= y && s.y + 32 >= y && s.x + 24 > x && s.x + 8 < x + w) { s.y = y - 32; s.vy = 0; s.on = true; }
      if (hit({ x: s.x + 16, y: s.y + 16 }, s.egg, 26)) { s.score++; const [x, y, w] = s.p[rnd(s.p.length)]; s.egg = { x: x + 20 + rnd(w - 40), y: y - 18 }; }
    },
    draw: s => { s.p.forEach(([x, y, w]) => box(x, y, w, 8, '#a8692f')); word('🥚', s.egg.x, s.egg.y); bird(s.x, s.y); } },
  { name: 'Łap jajka', help: 'Strzałki lub mysz. Nie upuść trzech.',
    init: s => Object.assign(s, { x: 220, eggs: [], t: 0, lost: 0 }),
    step: (s, k) => {
      s.x = clamp(s.x + (k.ArrowRight ? 6 : 0) - (k.ArrowLeft ? 6 : 0), 0, W - 40);
      if (++s.t % 50 === 1) s.eggs.push({ x: 20 + rnd(440), y: 0 });
      s.eggs.forEach(e => e.y += 2.5 + s.score / 15);
      s.eggs = s.eggs.filter(e => { if (e.y > 270 && Math.abs(e.x - s.x - 20) < 30) { s.score++; return false; } if (e.y > H) { s.lost++; return false; } return true; });
      if (s.lost >= 3) s.over = true;
    },
    click: (s, x) => s.x = clamp(x - 20, 0, W - 40),
    draw: s => { s.eggs.forEach(e => word('🥚', e.x, e.y)); bird(s.x, 275, 40); word('❤'.repeat(3 - s.lost), 440, 20); } },
  { name: 'Lot kurczaka', help: 'Spacja lub klik, żeby machać skrzydłami.',
    init: s => Object.assign(s, { y: 140, vy: 0, pipes: [], t: 0 }),
    key: (s, k) => { if (k === ' ' || k === 'ArrowUp') s.vy = -5.5; },
    click: s => s.vy = -5.5,
    step: s => {
      s.vy += .28; s.y += s.vy;
      if (s.t++ % 100 === 0) s.pipes.push({ x: W, gap: 30 + rnd(150) });
      for (const p of s.pipes) { p.x -= 2.6; if (p.x < 108 && p.x + 46 > 84 && (s.y + 6 < p.gap || s.y + 28 > p.gap + 110)) s.over = true; if (!p.done && p.x + 46 < 84) { p.done = true; s.score++; } }
      s.pipes = s.pipes.filter(p => p.x > -50);
      if (s.y > H - 30 || s.y < -20) s.over = true;
    },
    draw: s => { s.pipes.forEach(p => { box(p.x, 0, 46, p.gap, '#6aa84f'); box(p.x, p.gap + 110, 46, H, '#6aa84f'); }); bird(80, s.y); } },
  { name: 'Unik przed lisem', help: 'Strzałki. Uciekaj lisom.',
    init: s => Object.assign(s, { x: 220, y: 260, foxes: [], t: 0 }),
    step: (s, k) => {
      s.x = clamp(s.x + (k.ArrowRight ? 4 : 0) - (k.ArrowLeft ? 4 : 0), 0, W - 32);
      s.y = clamp(s.y + (k.ArrowDown ? 4 : 0) - (k.ArrowUp ? 4 : 0), 0, H - 32);
      if (++s.t % 35 === 0) { s.foxes.push({ x: rnd(450), y: -20, v: 2 + Math.random() * 2 + s.t / 1500 }); s.score++; }
      s.foxes.forEach(f => { f.y += f.v; if (hit({ x: s.x + 16, y: s.y + 16 }, f, 22)) s.over = true; });
      s.foxes = s.foxes.filter(f => f.y < H + 30);
    },
    draw: s => { s.foxes.forEach(f => word('🦊', f.x, f.y, 28)); bird(s.x, s.y); } },
  { name: 'Jajko-pong', help: 'Góra/dół. Odbij jajko przed kogutem.',
    init: s => Object.assign(s, { me: 130, cpu: 130, b: { x: 240, y: 160, vx: -3.5, vy: 2 } }),
    step: (s, k) => {
      const b = s.b;
      s.me = clamp(s.me + (k.ArrowDown ? 5 : 0) - (k.ArrowUp ? 5 : 0), 0, H - 60);
      s.cpu = clamp(s.cpu + clamp(b.y - s.cpu - 30, -2.8, 2.8), 0, H - 60);
      b.x += b.vx; b.y += b.vy;
      if (b.y < 8 || b.y > H - 8) b.vy *= -1;
      if (b.vx < 0 && b.x < 30 && b.x > 14 && b.y > s.me - 8 && b.y < s.me + 68) { b.vx = -b.vx * 1.05; b.vy = (b.y - s.me - 30) / 9; s.score++; }
      if (b.vx > 0 && b.x > 450 && b.x < 466 && b.y > s.cpu - 8 && b.y < s.cpu + 68) b.vx *= -1;
      if (b.x < 0) s.over = true;
      if (b.x > W) { s.score += 5; Object.assign(b, { x: 240, y: 160, vx: -3.5, vy: 2 }); }
    },
    draw: s => { box(14, s.me, 10, 60, '#fdb813'); box(456, s.cpu, 10, 60, '#a8692f'); word('🥚', s.b.x, s.b.y, 20); } },
  { name: 'Rozbij skorupki', help: 'Strzałki lub klik. Zbij wszystkie bloki.',
    init: s => Object.assign(s, { x: 200, b: { x: 240, y: 250, vx: 2.5, vy: -3.5 }, blocks: Array.from({ length: 32 }, (_, i) => ({ x: 8 + (i % 8) * 58, y: 30 + Math.floor(i / 8) * 20 })) }),
    click: (s, x) => s.x = clamp(x - 40, 0, W - 80),
    step: (s, k) => {
      const b = s.b;
      s.x = clamp(s.x + (k.ArrowRight ? 6 : 0) - (k.ArrowLeft ? 6 : 0), 0, W - 80);
      b.x += b.vx; b.y += b.vy;
      if (b.x < 6 || b.x > W - 6) b.vx *= -1;
      if (b.y < 6) b.vy *= -1;
      if (b.vy > 0 && b.y > 286 && b.y < 298 && b.x > s.x - 5 && b.x < s.x + 85) { b.vy *= -1; b.vx = (b.x - s.x - 40) / 10; }
      const i = s.blocks.findIndex(q => b.x > q.x && b.x < q.x + 52 && b.y > q.y && b.y < q.y + 16);
      if (i >= 0) { s.blocks.splice(i, 1); b.vy *= -1; s.score++; }
      if (b.y > H) s.over = true;
      if (!s.blocks.length) s.over = s.won = true;
    },
    draw: s => { s.blocks.forEach(q => box(q.x, q.y, 52, 16, '#e8a33d')); box(s.x, 292, 80, 9, '#a8692f'); word('🥚', s.b.x, s.b.y, 16); } },
  { name: 'Złap kurczaka', help: 'Klikaj kurczaka. Masz 30 sekund.',
    init: s => Object.assign(s, { left: 1800, x: 200, y: 130, hop: 0 }),
    click: (s, x, y) => { if (hit({ x, y }, { x: s.x + 28, y: s.y + 28 }, 32)) { s.score++; s.hop = 0; s.x = rnd(420); s.y = 30 + rnd(230); } },
    step: s => { if (++s.hop > 55) { s.hop = 0; s.x = rnd(420); s.y = 30 + rnd(230); } if (--s.left <= 0) s.over = true; },
    draw: s => { bird(s.x, s.y, 56); word(Math.ceil(s.left / 60) + ' s', 440, 20); } },
  { name: 'Memory', help: 'Klikaj karty i szukaj par.',
    init: s => Object.assign(s, { cards: '🐔🐣🥚🌽🦊🌻🐛🏠'.match(/./gu).flatMap(c => [c, c]).map(c => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => ({ c, up: false, done: false })), open: [], wait: 0, moves: 0 }),
    click: (s, x, y) => {
      const c = s.cards[Math.floor((y - 20) / 72) * 4 + Math.floor((x - 80) / 80)];
      if (x < 80 || x >= 400 || y < 20 || !c || c.up || s.open.length > 1) return;
      c.up = true; s.open.push(c);
      if (s.open.length === 2) { s.moves++; s.wait = 40; }
    },
    step: s => {
      if (s.wait && !--s.wait) {
        const [a, b] = s.open;
        if (a.c === b.c) { a.done = b.done = true; s.score++; } else a.up = b.up = false;
        s.open = [];
        if (s.cards.every(c => c.done)) s.over = s.won = true;
      }
    },
    draw: s => s.cards.forEach((c, i) => { const x = 84 + (i % 4) * 80, y = 24 + Math.floor(i / 4) * 72; box(x, y, 72, 64, c.up ? '#fff8ec' : '#fdb813'); if (c.up) word(c.c, x + 36, y + 34, 32); }) },
  { name: 'Kółko i kogut', help: 'Klik. Grasz kurczakiem przeciw lisowi.',
    init: s => Object.assign(s, { f: Array(9).fill(''), wait: 0 }),
    click: (s, x, y) => {
      const i = Math.floor((y - 10) / 100) * 3 + Math.floor((x - 90) / 100);
      if (x < 90 || x >= 390 || y < 10 || y >= 310 || s.f[i] !== '' || s.wait) return;
      s.f[i] = '🐔'; s.wait = 25;
    },
    step: s => {
      if (!s.wait || --s.wait) return;
      const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
      const won = m => lines.some(l => l.every(i => s.f[i] === m));
      if (won('🐔')) { s.score = 1; return s.over = s.won = true; }
      const free = s.f.map((v, i) => v ? -1 : i).filter(i => i >= 0);
      if (!free.length) return s.over = true;
      const finish = m => free.find(i => lines.some(l => l.includes(i) && l.filter(j => s.f[j] === m).length === 2));
      s.f[finish('🦊') ?? finish('🐔') ?? free[rnd(free.length)]] = '🦊';
      if (won('🦊') || !s.f.includes('')) s.over = true;
    },
    draw: s => s.f.forEach((v, i) => { const x = 92 + (i % 3) * 100, y = 12 + Math.floor(i / 3) * 100; box(x, y, 96, 96, '#fdeec4'); word(v, x + 48, y + 50, 52); }) }
];

const dialog = document.querySelector('#games'), pick = document.querySelector('#game'), speed = document.querySelector('#speed');
pick.append(new Option('losowa', 'random'), ...GAMES.map((q, i) => new Option(q.name, i)));
pick.value = localStorage.getItem('chicken-game') || 'random';
speed.value = localStorage.getItem('chicken-speed') || '1';
let game, state, frame, keys = {}, last = 0, acc = 0;

function start() {
  game = GAMES[pick.value === 'random' ? rnd(GAMES.length) : +pick.value];
  state = { score: 0 }; game.init(state); keys = {}; acc = 0; last = performance.now();
  document.querySelector('#game-help').textContent = game.name + ': ' + game.help;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(loop);
  cv.focus();
}
function loop(now) {
  // stały krok 60/s niezależnie od ekranu
  acc += Math.min(now - last, 100) * +speed.value; last = now;
  while (acc >= 1000 / 60) { if (!state.over) game.step(state, keys); acc -= 1000 / 60; }
  g.clearRect(0, 0, W, H);
  game.draw(state);
  word('Wynik: ' + state.score, 60, 16, 16);
  if (state.over) { box(90, 120, 300, 80, '#fff8ecee'); word(state.won ? 'Wygrana! 🎉' : 'Koniec gry', W / 2, 145); word('Enter lub klik: jeszcze raz', W / 2, 178, 15); }
  frame = requestAnimationFrame(loop);
}
window.Gry = { open() { if (!dialog.open) { dialog.showModal(); start(); } } };
document.querySelector('#games-btn').onclick = () => Gry.open();
document.querySelector('#games-close').onclick = () => dialog.close();
dialog.onclose = () => cancelAnimationFrame(frame);
pick.onchange = () => { localStorage.setItem('chicken-game', pick.value); start(); };
speed.onchange = () => { localStorage.setItem('chicken-speed', speed.value); cv.focus(); };
cv.onkeydown = e => {
  if (e.key === 'Escape') return;
  e.preventDefault();
  if (state.over) { if (e.key === 'Enter') start(); return; }
  keys[e.key] = true; game.key?.(state, e.key);
};
cv.onkeyup = e => { keys[e.key] = false; };
cv.onpointerdown = e => {
  cv.focus();
  if (state.over) return start();
  const r = cv.getBoundingClientRect();
  game.click?.(state, (e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height);
};
})();
