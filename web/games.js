'use strict';
// Minigry na płótnie 480x320 (rysowane w 2x, żeby były ostre). Cała grafika jest rysowana kodem.
// Gra: {name, help, init(s), step(s,k), draw(s), key(s,k), click(s,x,y), drag(s,x,y), drop(s,x,y)}
(() => {
const W = 480, H = 320, TAU = Math.PI * 2;
const cv = document.querySelector('#canvas'), g = cv.getContext('2d');
cv.width = W * 2; cv.height = H * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = n => Math.floor(Math.random() * n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hit = (a, b, d) => Math.abs(a.x - b.x) < d && Math.abs(a.y - b.y) < d;

let tick = 0, parts = [], texts = [], shake = 0;

// ---------- rysowanie ----------
const fill = (c, path) => { g.fillStyle = c; g.beginPath(); path(); g.fill(); };
const oval = (x, y, rx, ry, c, a = 0) => fill(c, () => g.ellipse(x, y, rx, ry, a, 0, TAU));
const rect = (x, y, w, h, c, r = 0) => fill(c, () => g.roundRect(x, y, w, h, r));
const tri = (c, x1, y1, x2, y2, x3, y3) => fill(c, () => { g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); });
const line = (x1, y1, x2, y2, c, w = 2) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
function label(t, x, y, size = 24, color = '#33261a', align = 'center') {
  g.font = `600 ${size}px "Segoe UI","Segoe UI Emoji",sans-serif`;
  g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(t, x, y);
}
const shadow = (x, y, w) => oval(x, y, w, w * .22, '#33261a22');

// kurczak: (x, y) = lewy górny róg kwadratu o boku size; dir 1 w prawo, -1 w lewo
function bird(x, y, size = 32, o = {}) {
  const { dir = 1, run = false, flap = false, squash = 0 } = o;
  const step = run ? Math.sin(tick * .5) : 0;
  g.save();
  g.translate(x + size / 2, y + size);
  g.scale(dir * size / 32 * (1 + squash), size / 32 * (1 - squash));
  line(-4, -7, -4 - step * 5, 0, '#d9730d', 2.5); line(5, -7, 5 + step * 5, 0, '#d9730d', 2.5);
  const bob = run ? Math.abs(step) * -1.5 : Math.sin(tick * .08) * .6;
  g.translate(0, bob);
  tri('#e8d5b0', -11, -16, -19, -24, -15, -9);                       // ogon
  oval(-1, -14, 13, 11, '#fff6e2');                                  // tułów
  oval(6, -23, 8.5, 8.5, '#fff6e2');                                 // głowa
  oval(5, -32, 2.6, 3.2, '#d8452e'); oval(9, -31, 2.8, 3.6, '#d8452e'); oval(2, -30, 2.2, 2.6, '#d8452e');
  tri('#f29d0b', 13, -25, 20, -22, 13, -20);                         // dziób
  oval(12.5, -18.5, 2, 3, '#d8452e');                                // korale
  oval(8, -25, 2.1, 2.4, '#33261a'); oval(8.7, -25.8, .7, .7, '#fff'); // oko
  oval(-3, -14 + (flap ? Math.sin(tick * .7) * 3 : 0), 7.5, 5, '#ecd9b4', flap ? Math.sin(tick * .7) * .7 : .25);
  g.restore();
}
function egg(x, y, r = 9, gold = false) {
  oval(x, y, r * .8, r, gold ? '#f7c531' : '#f7ead0');
  oval(x, y + r * .25, r * .68, r * .68, gold ? '#e59a0c55' : '#d9c29a44');
  oval(x - r * .28, y - r * .38, r * .18, r * .28, '#ffffffcc', .4);
}
function corn(x, y, r = 9) {
  oval(x, y, r * .55, r, '#f7c531');
  for (let i = -2; i <= 2; i++) line(x - r * .4, y + i * r * .3, x + r * .4, y + i * r * .3, '#d99a0c', .8);
  tri('#5d9c3f', x - r * .7, y, x - r * .1, y + r * 1.1, x, y + r * .2);
  tri('#6fae4a', x + r * .7, y, x + r * .1, y + r * 1.1, x, y + r * .2);
}
function fox(x, y, size = 30, dir = 1) {
  g.save(); g.translate(x, y); g.scale(dir * size / 30, size / 30);
  const step = Math.sin(tick * .35) * 4;
  line(-6, 6, -6 + step, 13, '#7a3b12', 3); line(7, 6, 7 - step, 13, '#7a3b12', 3);
  oval(-16, -2 + Math.sin(tick * .15) * 2, 10, 5, '#e0701c', .5); oval(-23, -6 + Math.sin(tick * .15) * 2, 4, 3, '#fff6e2', .5);
  oval(-1, 2, 13, 8, '#e0701c');
  oval(10, -6, 9, 8, '#ee8327');
  tri('#ee8327', 3, -10, 5, -20, 11, -12); tri('#ee8327', 11, -12, 18, -19, 18, -8);
  tri('#7a3b12', 5, -12, 6, -17, 9, -13);
  tri('#fff6e2', 9, -4, 23, -2, 11, 2); oval(22, -2.5, 2, 2, '#33261a');
  oval(12, -8, 1.6, 2, '#33261a');
  g.restore();
}
function cloud(x, y, s) { for (const [dx, dy, r] of [[0, 0, 14], [16, -6, 17], [34, 0, 13], [17, 4, 16]]) oval(x + dx * s, y + dy * s, r * s, r * s * .8, '#ffffffd9'); }
// niebo, słońce, chmury i wzgórza przesuwane z kamerą
function sky(cam = 0, ground = true, top = '#8fd0f5', bottom = '#fdf0cf') {
  const sk = g.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, top); sk.addColorStop(1, bottom);
  g.fillStyle = sk; g.fillRect(0, 0, W, H);
  oval(410, 52, 30, 30, '#ffe48a55'); oval(410, 52, 20, 20, '#ffd54a');
  for (let i = 0; i < 4; i++) cloud(((i * 170 - cam * .15 - tick * .12) % 680 + 680) % 680 - 80, 40 + (i % 3) * 28, .8 + (i % 2) * .3);
  for (const [k, c, base, r] of [[.25, '#b7d98a', 300, 120], [.5, '#93c468', 325, 90]])
    for (let i = -1; i < 5; i++) oval(i * r * 1.5 - (cam * k) % (r * 1.5), base, r, r * .65, c);
  if (ground) { rect(0, 296, W, 24, '#6fae4a'); rect(0, 304, W, 16, '#a8692f'); }
}
function grass(x, y, w, h) {
  rect(x, y, w, h, '#a8692f', 5); rect(x, y, w, 8, '#6fae4a', 4);
  for (let i = 6; i < w - 4; i += 14) tri('#7dbe55', x + i - 3, y + 1, x + i, y - 4, x + i + 3, y + 1);
  for (let i = 10; i < w - 6 && h > 20; i += 27) oval(x + i, y + 18 + (i % 3) * 5, 2.5, 2, '#8c5524');
}

// ---------- efekty ----------
function burst(x, y, color = '#f7c531', n = 10) {
  for (let i = 0; i < n; i++) parts.push({ x, y, vx: (Math.random() - .5) * 5, vy: -Math.random() * 3.5, life: 30 + rnd(15), r: 1.5 + Math.random() * 2.5, color });
}
const pop = (t, x, y) => texts.push({ t, x, y, life: 45 });
const boom = n => { if (!calm) shake = n; };
function effects() {
  for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += .18; p.life--; oval(p.x, p.y, p.r, p.r, p.color); }
  parts = parts.filter(p => p.life > 0);
  for (const t of texts) { t.y -= .8; t.life--; g.globalAlpha = Math.min(1, t.life / 20); label(t.t, t.x, t.y, 15, '#7a3b12'); g.globalAlpha = 1; }
  texts = texts.filter(t => t.life > 0);
}
const hearts = (n, x = 462, y = 17) => { for (let i = 0; i < n; i++) label('❤', x - i * 18, y, 16, '#d8452e'); };

// ---------- platformówka: kolejne poziomy z przepaściami, lisami, ruchomymi grzędami i kurnikiem na końcu ----------
function level(s) {
  const n = s.level, plats = [{ x: 0, y: 280, w: 300 }], corns = [], foxes = [], spikes = [];
  let x = 300;
  for (let i = 0; i < 7 + n; i++) {
    x += 55 + rnd(Math.min(20 + n * 6, 45));
    const w = 150 + rnd(120);
    plats.push({ x, y: 280, w });
    if (i % 2 === 0) {
      const up = { x: x + 20 + rnd(40), y: 205 - rnd(20), w: 80, move: n > 1 && i % 4 === 0 ? 40 : 0 };
      up.base = up.x; plats.push(up);
      for (let c = 0; c < 3; c++) corns.push({ x: up.x + 18 + c * 22, y: up.y - 20 });
      if (i % 4 === 2) { plats.push({ x: x + 100, y: 135, w: 70 }); corns.push({ x: x + 135, y: 112, gold: true }); }
    } else {
      corns.push({ x: x + w / 2 - 20, y: 255 }, { x: x + w / 2 + 20, y: 255 });
      if (n > 1 && i % 4 === 3) spikes.push({ x: x + w - 50, w: 28 });
    }
    if (i > 0 && (i % 2 || n > 2)) foxes.push({ x: x + 50, min: x + 14, max: x + w - (spikes.at(-1)?.x > x ? 66 : 14), v: .8 + n * .2 });
    x += w;
  }
  x += 60;
  plats.push({ x, y: 280, w: 320 });
  Object.assign(s, { plats, corns, foxes, spikes, goal: x + 160, x: 40, y: 240, vx: 0, vy: 0, cam: 0, safe: 40, banner: 90, squash: 0 });
}
const platformer = {
  name: 'Platformówka', help: 'Strzałki lub A/D, spacja = skok (w locie drugi). Zbieraj ziarno, skacz na lisy, dojdź do kurnika.',
  init: s => { Object.assign(s, { level: 1, lives: 3, jumps: 0, buffer: 0, coyote: 0, dir: 1, on: false }); level(s); },
  key: (s, k) => { if (k === ' ' || k === 'ArrowUp') s.buffer = 8; },
  click: s => { s.buffer = 8; },
  step: (s, k) => {
    const move = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0);
    s.vx += (move * 3.3 - s.vx) * .25;
    if (move) s.dir = move;
    s.x = Math.max(0, s.x + s.vx);
    for (const p of s.plats) if (p.move) { const old = p.x; p.x = p.base + Math.sin(tick * .025) * p.move; if (p === s.ride) s.x += p.x - old; }
    s.coyote = s.on ? 7 : s.coyote - 1;
    if (s.buffer > 0) {
      s.buffer--;
      if (s.coyote > 0 || s.jumps > 0) {
        if (s.coyote <= 0) { s.jumps--; burst(s.x + 16, s.y + 30, '#ffffff', 6); }
        s.vy = -8.6; s.buffer = 0; s.coyote = 0; s.squash = -.2; burst(s.x + 16, s.y + 32, '#d9c29a', 5);
      }
    }
    if (!k[' '] && !k.ArrowUp && s.vy < -3 && s.on === false) s.vy *= .93;  // krótkie wciśnięcie = niższy skok
    const before = s.y + 32, was = s.on;
    s.vy = Math.min(s.vy + .42, 10); s.y += s.vy; s.on = false; s.ride = null;
    for (const p of s.plats) if (s.vy >= 0 && before <= p.y + 1 && s.y + 32 >= p.y && s.x + 24 > p.x && s.x + 8 < p.x + p.w) {
      if (!was && s.vy > 4) { s.squash = .28; burst(s.x + 16, p.y, '#d9c29a', 6); }
      s.y = p.y - 32; s.vy = 0; s.on = true; s.jumps = 1; s.ride = p;
      if (p.y === 280) s.safe = clamp(s.x, p.x + 10, p.x + p.w - 90);
    }
    s.squash *= .8;
    const me = { x: s.x + 16, y: s.y + 18 };
    s.corns = s.corns.filter(c => {
      if (!hit(me, c, 20)) return true;
      const worth = c.gold ? 5 : 1; s.score += worth; burst(c.x, c.y, '#f7c531', 8); pop('+' + worth, c.x, c.y - 8); return false;
    });
    let hurt = s.y > H + 20 || s.spikes.some(p => s.y + 30 > 270 && s.x + 24 > p.x && s.x + 8 < p.x + p.w);
    for (const f of s.foxes) {
      f.x += f.v; if (f.x > f.max || f.x < f.min) { f.v = -f.v; f.x = clamp(f.x, f.min, f.max); }
      if (f.dead || !hit(me, { x: f.x, y: 266 }, 22)) continue;
      if (s.vy > 1 && s.y + 32 < 272) { f.dead = true; s.vy = -7; s.jumps = 1; s.score += 3; burst(f.x, 266, '#e0701c', 16); pop('+3', f.x, 245); boom(5); }
      else hurt = true;
    }
    s.foxes = s.foxes.filter(f => !f.dead);
    if (hurt) {
      s.lives--; boom(12); burst(s.x + 16, Math.min(s.y + 16, H - 10), '#fff6e2', 20);
      if (!s.lives) s.over = true; else Object.assign(s, { x: Math.max(0, s.safe - (s.spikes.some(p => Math.abs(p.x - s.safe) < 60) ? 70 : 0)), y: 200, vx: 0, vy: 0 });
      s.foxes.forEach(f => { if (Math.abs(f.x - s.x) < 90) f.x = f.max; });
    }
    if (s.x > s.goal) { s.score += 10; s.level++; s.lives = Math.min(3, s.lives + 1); pop('+10', s.x, s.y); level(s); }
    s.cam += (Math.max(0, s.x - 170) - s.cam) * .12;
    if (s.banner) s.banner--;
  },
  draw: s => {
    sky(s.cam, false);
    g.save(); g.translate(-s.cam, 0);
    for (const p of s.plats) if (p.x + p.w > s.cam - 20 && p.x < s.cam + W + 20) grass(p.x, p.y, p.w, p.y === 280 ? 40 : 15);
    for (const p of s.spikes) for (let i = 0; i < p.w; i += 9) tri('#8a8f99', p.x + i, 281, p.x + i + 4.5, 266, p.x + i + 9, 281);
    const gx = s.goal;                                                   // kurnik
    rect(gx - 10, 225, 70, 55, '#c4773a', 4); tri('#d8452e', gx - 20, 228, gx + 25, 190, gx + 70, 228);
    rect(gx + 12, 248, 24, 32, '#5b3417', 12); line(gx + 25, 190, gx + 25, 170, '#5b3417', 2);
    tri('#f7c531', gx + 26, 170, gx + 48 + Math.sin(tick * .1) * 3, 176, gx + 26, 183);
    for (const c of s.corns) { const y = c.y + Math.sin(tick * .08 + c.x) * 3; if (c.gold) { oval(c.x, y, 13, 13, '#ffe48a77'); egg(c.x, y, 10, true); } else corn(c.x, y, 8); }
    for (const f of s.foxes) { shadow(f.x, 280, 16); fox(f.x, 267, 30, Math.sign(f.v)); }
    bird(s.x, s.y, 32, { dir: s.dir, run: s.on && Math.abs(s.vx) > .4, flap: !s.on, squash: s.squash });
    g.restore();
    hearts(s.lives);
    label('Poziom ' + s.level, W / 2, 17, 14);
    if (s.banner) { g.globalAlpha = Math.min(1, s.banner / 30); label('Poziom ' + s.level, W / 2, 110, 34, '#7a3b12'); g.globalAlpha = 1; }
  }
};

const GAMES = [
  platformer,
  { name: 'Snake', help: 'Strzałki. Zbieraj ziarno, rośnie stadko.',
    init: s => Object.assign(s, { body: [[5, 8], [4, 8], [3, 8]], dir: [1, 0], next: [1, 0], food: [15, 8], t: 0 }),
    key: (s, k) => { const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k]; if (d && (d[0] + s.dir[0] || d[1] + s.dir[1])) s.next = d; },
    step: s => {
      if (++s.t % Math.max(4, 8 - Math.floor(s.score / 6))) return;
      s.prev = s.body.map(p => [...p]);
      s.dir = s.next;
      const head = [s.body[0][0] + s.dir[0], s.body[0][1] + s.dir[1]];
      const eat = head[0] === s.food[0] && head[1] === s.food[1];
      if (!eat) s.body.pop();
      if (head[0] < 0 || head[1] < 0 || head[0] > 23 || head[1] > 15 || s.body.some(p => p[0] === head[0] && p[1] === head[1])) { boom(10); return s.over = true; }
      s.body.unshift(head);
      if (eat) { s.score++; burst(head[0] * 20 + 10, head[1] * 20 + 10); do s.food = [rnd(24), rnd(16)]; while (s.body.some(p => p[0] === s.food[0] && p[1] === s.food[1])); }
    },
    draw: s => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) rect(x * 20, y * 20, 20, 20, (x + y) % 2 ? '#a5d46f' : '#9ccc66');
      for (let i = s.body.length - 1; i > 0; i--) {
        const [x, y] = s.body[i], r = 9 - Math.min(3, i * .25);
        shadow(x * 20 + 10, y * 20 + 18, 8); oval(x * 20 + 10, y * 20 + 10 + Math.sin(tick * .2 - i) * 1.2, r, r, '#f7c531');
        oval(x * 20 + 13, y * 20 + 8, 1.4, 1.4, '#33261a'); tri('#e0701c', x * 20 + 16, y * 20 + 9, x * 20 + 21, y * 20 + 11, x * 20 + 16, y * 20 + 13);
      }
      bird(s.body[0][0] * 20 - 5, s.body[0][1] * 20 - 12, 30, { dir: s.dir[0] < 0 ? -1 : 1, run: true });
      oval(s.food[0] * 20 + 10, s.food[1] * 20 + 10, 12 + Math.sin(tick * .15) * 2, 12 + Math.sin(tick * .15) * 2, '#ffffff55'); corn(s.food[0] * 20 + 10, s.food[1] * 20 + 9, 9);
    } },
  { name: 'Łap jajka', help: 'Strzałki lub mysz. Złote jajka są warte więcej. Nie upuść trzech.',
    init: s => Object.assign(s, { x: 220, eggs: [], t: 0, lost: 0, dir: 1 }),
    step: (s, k) => {
      const move = (k.ArrowRight ? 6 : 0) - (k.ArrowLeft ? 6 : 0);
      s.x = clamp(s.x + move, 0, W - 48); if (move) s.dir = Math.sign(move);
      if (++s.t % Math.max(24, 52 - Math.floor(s.score / 4)) === 1) s.eggs.push({ x: 20 + rnd(440), y: -10, gold: !rnd(8), spin: Math.random() * TAU });
      s.eggs.forEach(e => e.y += 2.3 + s.score / 25);
      s.eggs = s.eggs.filter(e => {
        if (e.y > 250 && e.y < 290 && Math.abs(e.x - s.x - 24) < 30) { const n = e.gold ? 5 : 1; s.score += n; burst(e.x, e.y, '#f7c531'); pop('+' + n, e.x, e.y); return false; }
        if (e.y > 296) { s.lost++; boom(8); burst(e.x, 296, '#fff6e2', 14); burst(e.x, 296, '#f29d0b', 8); return false; }
        return true;
      });
      if (s.lost >= 3) s.over = true;
    },
    click: (s, x) => s.x = clamp(x - 24, 0, W - 48),
    draw: s => {
      sky();
      for (const e of s.eggs) { g.save(); g.translate(e.x, e.y); g.rotate(Math.sin(tick * .1 + e.spin) * .4); if (e.gold) oval(0, 0, 14, 14, '#ffe48a88'); egg(0, 0, 10, e.gold); g.restore(); }
      shadow(s.x + 24, 297, 22); bird(s.x, 250, 46, { dir: s.dir, run: true });
      rect(s.x + 4, 250, 40, 10, '#a8692f', 5); line(s.x + 8, 255, s.x + 40, 255, '#c99055', 2);
      hearts(3 - s.lost);
    } },
  { name: 'Lot kurczaka', help: 'Spacja lub klik, żeby machać skrzydłami.',
    init: s => Object.assign(s, { y: 140, vy: 0, pipes: [], t: 0 }),
    key: (s, k) => { if (k === ' ' || k === 'ArrowUp') { s.vy = -5.3; burst(92, s.y + 26, '#ffffff', 4); } },
    click: s => { s.vy = -5.3; burst(92, s.y + 26, '#ffffff', 4); },
    step: s => {
      s.vy += .27; s.y += s.vy;
      if (s.t++ % 100 === 0) s.pipes.push({ x: W, gap: 40 + rnd(130) });
      for (const p of s.pipes) {
        p.x -= 2.6 + Math.min(1.4, s.score / 25);
        if (p.x < 108 && p.x + 46 > 84 && (s.y + 6 < p.gap || s.y + 28 > p.gap + 112)) s.over = true;
        if (!p.done && p.x + 46 < 84) { p.done = true; s.score++; pop('+1', 100, s.y); }
      }
      s.pipes = s.pipes.filter(p => p.x > -60);
      if (s.y > H - 52 || s.y < -20) s.over = true;
      if (s.over) { boom(10); burst(96, s.y + 16, '#fff6e2', 24); }
    },
    draw: s => {
      sky(s.t * 2.6);
      for (const p of s.pipes) for (const [y, h, cap] of [[-5, p.gap + 5, p.gap - 14], [p.gap + 112, 296 - p.gap - 112, p.gap + 112]]) {
        rect(p.x + 4, y, 38, h, '#5d9c3f'); rect(p.x + 9, y, 8, h, '#7dbe55'); rect(p.x, cap, 46, 14, '#4f8a34', 4);
      }
      bird(80, s.y, 32, { flap: true });
    } },
  { name: 'Bieg kurczaka', help: 'Spacja = skok (w locie drugi). Omijaj płoty i lisy.',
    init: s => Object.assign(s, { y: 264, vy: 0, jumps: 2, things: [], t: 0, next: 60, far: 0 }),
    key: (s, k) => { if ((k === ' ' || k === 'ArrowUp') && s.jumps) { s.vy = -8.8; s.jumps--; burst(96, s.y + 32, '#d9c29a', 6); } },
    click: s => { if (s.jumps) { s.vy = -8.8; s.jumps--; } },
    step: s => {
      const speed = 4 + Math.min(4, s.t / 900);
      s.far += speed; s.vy += .46; s.y += s.vy;
      if (s.y >= 264) { s.y = 264; s.vy = 0; s.jumps = 2; }
      if (++s.t > s.next) {
        const kind = ['fence', 'fence', 'fox', 'egg'][rnd(4)];
        s.things.push({ x: W + 20, kind, y: kind === 'egg' ? 190 + rnd(70) : 280 });
        s.next = s.t + 45 + rnd(50);
      }
      for (const o of s.things) {
        o.x -= speed + (o.kind === 'fox' ? 1 : 0);
        if (o.kind === 'egg') { if (hit({ x: 96, y: s.y + 16 }, o, 22)) { o.gone = true; s.score += 3; burst(o.x, o.y); pop('+3', o.x, o.y); } }
        else if (Math.abs(o.x - 96) < 18 && s.y + 32 > (o.kind === 'fox' ? 264 : 254)) { s.over = true; boom(12); burst(96, s.y + 16, '#fff6e2', 24); }
        if (o.kind !== 'egg' && !o.passed && o.x < 70) { o.passed = true; s.score++; }
      }
      s.things = s.things.filter(o => o.x > -30 && !o.gone);
    },
    draw: s => {
      sky(s.far, true, '#f7b267', '#fde8b0');
      for (let i = 0; i < 9; i++) rect(((i * 60 - s.far) % 540 + 540) % 540 - 30, 301, 24, 3, '#8c5524', 2);
      for (const o of s.things) {
        if (o.kind === 'egg') egg(o.x, o.y + Math.sin(tick * .1) * 3, 10, true);
        else if (o.kind === 'fox') { shadow(o.x, 296, 16); fox(o.x, 283, 30, -1); }
        else { for (const dx of [-12, 0, 12]) { rect(o.x + dx - 4, 268, 8, 28, '#c99055', 3); tri('#c99055', o.x + dx - 4, 269, o.x + dx, 261, o.x + dx + 4, 269); } line(o.x - 16, 280, o.x + 16, 280, '#8c5524', 4); }
      }
      shadow(96, 296, 16 - (264 - s.y) / 14); bird(80, s.y, 32, { run: s.y >= 264, flap: s.y < 264 });
    } },
  { name: 'Obrona kurnika', help: 'Strzałki i spacja. Strzelaj jajkami w lisy, zanim dojdą na dół.',
    init: s => Object.assign(s, { x: 220, shots: [], foxes: [], t: 0, cool: 0, lives: 3 }),
    click: (s, x) => { s.x = clamp(x - 20, 0, W - 40); if (!s.cool) { s.cool = 14; s.shots.push({ x: s.x + 20, y: 258 }); } },
    step: (s, k) => {
      const move = (k.ArrowRight ? 5 : 0) - (k.ArrowLeft ? 5 : 0);
      s.x = clamp(s.x + move, 0, W - 40);
      if (s.cool) s.cool--;
      if (k[' '] && !s.cool) { s.cool = 14; s.shots.push({ x: s.x + 20, y: 258 }); }
      if (++s.t % Math.max(28, 80 - s.score * 2) === 1) s.foxes.push({ x: 30 + rnd(420), y: -10, v: .6 + Math.random() * .5 + s.score / 60, wave: Math.random() * TAU });
      s.shots.forEach(q => q.y -= 7);
      for (const f of s.foxes) {
        f.y += f.v; f.x = clamp(f.x + Math.sin(tick * .04 + f.wave) * 1.4, 20, 460);
        const q = s.shots.find(q => !q.gone && hit(q, f, 18));
        if (q) { q.gone = f.gone = true; s.score++; burst(f.x, f.y, '#e0701c', 14); burst(f.x, f.y, '#f7c531', 6); pop('+1', f.x, f.y); boom(4); }
        else if (f.y > 278) { f.gone = true; s.lives--; boom(12); burst(f.x, 285, '#d8452e', 16); }
      }
      s.shots = s.shots.filter(q => !q.gone && q.y > -10);
      s.foxes = s.foxes.filter(f => !f.gone);
      if (s.lives <= 0) s.over = true;
    },
    draw: s => {
      sky(0, true, '#4a5a8c', '#f4a261');
      for (let i = 0; i < 16; i++) { rect(i * 30 + 4, 278, 10, 20, '#c99055', 3); }
      line(0, 286, W, 286, '#8c5524', 3);
      for (const q of s.shots) { oval(q.x, q.y + 8, 3, 7, '#ffffff66'); egg(q.x, q.y, 7); }
      for (const f of s.foxes) fox(f.x, f.y, 30, Math.cos(tick * .04 + f.wave) > 0 ? 1 : -1);
      bird(s.x, 256, 40, { run: true });
      hearts(s.lives);
    } },
  { name: 'Przez drogę', help: 'Strzałki. Przeprowadź kurczaka przez jezdnię.',
    init: s => Object.assign(s, { x: 224, y: 280, lives: 3, dir: 1, cars: [0, 1, 2, 3, 4, 5].flatMap(i => [0, 1].map(j => ({ lane: i, x: j * 260 + rnd(120), v: (i % 2 ? -1 : 1) * (1.2 + Math.random() * 1.4), c: ['#d8452e', '#3b82c4', '#f7c531', '#7a5cc4'][rnd(4)] }))) }),
    key: (s, k) => {
      if (k === 'ArrowUp') s.y -= 40; if (k === 'ArrowDown') s.y = Math.min(280, s.y + 40);
      if (k === 'ArrowLeft') { s.x = Math.max(0, s.x - 32); s.dir = -1; } if (k === 'ArrowRight') { s.x = Math.min(448, s.x + 32); s.dir = 1; }
      burst(s.x + 16, s.y + 30, '#d9c29a', 4);
    },
    click: (s, x, y) => platformKey(s, x, y),
    step: s => {
      for (const c of s.cars) {
        c.x += c.v * (1 + s.score / 12);
        if (c.x > W + 40) c.x = -80; if (c.x < -80) c.x = W + 40;
        if (s.y === 40 + c.lane * 40 && s.x + 24 > c.x && s.x + 8 < c.x + 56) { s.lives--; boom(12); burst(s.x + 16, s.y + 16, '#fff6e2', 22); Object.assign(s, { x: 224, y: 280 }); if (!s.lives) s.over = true; }
      }
      if (s.y < 40) { s.score++; burst(s.x + 16, 20); pop('+1', s.x + 16, 30); s.y = 280; }
    },
    draw: s => {
      rect(0, 0, W, 40, '#6fae4a'); for (let i = 0; i < 12; i++) corn(i * 44 + 16, 22, 8);
      rect(0, 40, W, 240, '#55524d'); rect(0, 280, W, 40, '#6fae4a');
      for (let y = 80; y < 280; y += 40) for (let x = 0; x < W; x += 40) rect(x + 8, y - 1, 20, 2, '#e8e2d0');
      for (const c of s.cars) {
        const y = 40 + c.lane * 40, d = Math.sign(c.v);
        rect(c.x, y + 8, 56, 24, c.c, 8); rect(c.x + (d > 0 ? 26 : 12), y + 12, 18, 16, '#bfe3f5', 4);
        for (const dx of [10, 46]) { rect(c.x + dx - 6, y + 4, 12, 5, '#222', 2); rect(c.x + dx - 6, y + 31, 12, 5, '#222', 2); }
        oval(c.x + (d > 0 ? 54 : 2), y + 14, 2, 3, '#ffe48a'); oval(c.x + (d > 0 ? 54 : 2), y + 26, 2, 3, '#ffe48a');
      }
      bird(s.x, s.y + 4, 32, { dir: s.dir });
      hearts(s.lives);
    } },
  { name: 'Unik przed lisem', help: 'Strzałki. Uciekaj lisom.',
    init: s => Object.assign(s, { x: 220, y: 260, foxes: [], t: 0, dir: 1 }),
    step: (s, k) => {
      const mx = (k.ArrowRight ? 4 : 0) - (k.ArrowLeft ? 4 : 0), my = (k.ArrowDown ? 4 : 0) - (k.ArrowUp ? 4 : 0);
      s.x = clamp(s.x + mx, 0, W - 32); s.y = clamp(s.y + my, 0, H - 32); if (mx) s.dir = Math.sign(mx); s.moving = !!(mx || my);
      if (++s.t % Math.max(18, 40 - Math.floor(s.t / 200)) === 0) { s.foxes.push({ x: 20 + rnd(440), y: -20, v: 2 + Math.random() * 2 + s.t / 1500 }); s.score++; }
      s.foxes.forEach(f => { f.y += f.v; if (hit({ x: s.x + 16, y: s.y + 18 }, f, 21)) s.over = true; });
      if (s.over) { boom(14); burst(s.x + 16, s.y + 16, '#fff6e2', 26); }
      s.foxes = s.foxes.filter(f => f.y < H + 30);
    },
    draw: s => {
      rect(0, 0, W, H, '#9ccc66');
      for (let i = 0; i < 40; i++) { const x = (i * 97) % W, y = (i * 61 + s.t) % H; tri('#86b956', x - 4, y, x, y - 7, x + 4, y); if (i % 7 === 0) oval(x + 20, y, 2.5, 2.5, '#fff6e2'); }
      for (const f of s.foxes) { shadow(f.x, f.y + 14, 14); fox(f.x, f.y, 30, f.x < s.x ? 1 : -1); }
      shadow(s.x + 16, s.y + 32, 13); bird(s.x, s.y, 32, { dir: s.dir, run: s.moving });
    } },
  { name: 'Jajko-pong', help: 'Góra/dół. Odbij jajko przed kogutem.',
    init: s => Object.assign(s, { me: 130, cpu: 130, b: { x: 240, y: 160, vx: -3.5, vy: 2 }, trail: [] }),
    step: (s, k) => {
      const b = s.b;
      s.me = clamp(s.me + (k.ArrowDown ? 5 : 0) - (k.ArrowUp ? 5 : 0), 0, H - 60);
      s.cpu = clamp(s.cpu + clamp(b.y - s.cpu - 30, -2.8, 2.8), 0, H - 60);
      b.x += b.vx; b.y += b.vy;
      s.trail = [...s.trail.slice(-7), [b.x, b.y]];
      if (b.y < 8 || b.y > H - 8) b.vy *= -1;
      if (b.vx < 0 && b.x < 32 && b.x > 14 && b.y > s.me - 8 && b.y < s.me + 68) { b.vx = -b.vx * 1.05; b.vy = (b.y - s.me - 30) / 9; s.score++; burst(30, b.y); boom(3); }
      if (b.vx > 0 && b.x > 448 && b.x < 466 && b.y > s.cpu - 8 && b.y < s.cpu + 68) { b.vx *= -1; burst(450, b.y, '#d8452e'); }
      if (b.x < 0) { s.over = true; boom(10); }
      if (b.x > W) { s.score += 5; pop('+5', 440, b.y); Object.assign(b, { x: 240, y: 160, vx: -3.5, vy: 2 }); }
    },
    draw: s => {
      rect(0, 0, W, H, '#3f7d4a');
      for (let y = 6; y < H; y += 22) rect(238, y, 4, 12, '#ffffff55', 2);
      g.strokeStyle = '#ffffff55'; g.lineWidth = 3; g.beginPath(); g.arc(240, 160, 48, 0, TAU); g.stroke();
      s.trail.forEach(([x, y], i) => oval(x, y, i * .9, i * .9, '#ffffff22'));
      rect(14, s.me, 12, 60, '#f7c531', 6); rect(454, s.cpu, 12, 60, '#d8452e', 6);
      g.save(); g.translate(s.b.x, s.b.y); g.rotate(tick * .15); egg(0, 0, 10); g.restore();
    } },
  { name: 'Rozbij skorupki', help: 'Strzałki lub klik. Zbij wszystkie bloki.',
    init: s => Object.assign(s, { x: 200, b: { x: 240, y: 250, vx: 2.5, vy: -3.5 }, trail: [], blocks: Array.from({ length: 40 }, (_, i) => ({ x: 8 + (i % 8) * 58, y: 34 + Math.floor(i / 8) * 19, c: ['#d8452e', '#e0701c', '#f7c531', '#6fae4a', '#3b82c4'][Math.floor(i / 8)] })) }),
    click: (s, x) => s.x = clamp(x - 40, 0, W - 80),
    step: (s, k) => {
      const b = s.b;
      s.x = clamp(s.x + (k.ArrowRight ? 6 : 0) - (k.ArrowLeft ? 6 : 0), 0, W - 80);
      b.x += b.vx; b.y += b.vy;
      s.trail = [...s.trail.slice(-7), [b.x, b.y]];
      if (b.x < 6 || b.x > W - 6) b.vx *= -1;
      if (b.y < 6) b.vy *= -1;
      if (b.vy > 0 && b.y > 286 && b.y < 298 && b.x > s.x - 5 && b.x < s.x + 85) { b.vy *= -1; b.vx = (b.x - s.x - 40) / 10; }
      const i = s.blocks.findIndex(q => b.x > q.x && b.x < q.x + 52 && b.y > q.y && b.y < q.y + 16);
      if (i >= 0) { const [q] = s.blocks.splice(i, 1); b.vy *= -1; s.score++; burst(q.x + 26, q.y + 8, q.c, 12); boom(3); }
      if (b.y > H) s.over = true;
      if (!s.blocks.length) s.over = s.won = true;
    },
    draw: s => {
      sky(0, false, '#2e3a66', '#7a6aa8');
      s.blocks.forEach(q => { rect(q.x, q.y, 52, 16, q.c, 5); rect(q.x + 4, q.y + 2, 44, 4, '#ffffff55', 2); });
      s.trail.forEach(([x, y], i) => oval(x, y, i * .8, i * .8, '#ffffff22'));
      rect(s.x, 291, 80, 11, '#c99055', 6); rect(s.x + 6, 293, 68, 3, '#e8c08a', 2);
      egg(s.b.x, s.b.y, 8);
    } },
  { name: 'Złap kurczaka', help: 'Klikaj kurczaka. Masz 30 sekund.',
    init: s => Object.assign(s, { left: 1800, x: 200, y: 130, hop: 0, dir: 1 }),
    click: (s, x, y) => {
      if (!hit({ x, y }, { x: s.x + 28, y: s.y + 28 }, 32)) return burst(x, y, '#d9c29a', 5);
      s.score++; s.hop = 0; burst(x, y, '#fff6e2', 16); pop('+1', x, y); s.x = rnd(420); s.y = 40 + rnd(210); s.dir = rnd(2) ? 1 : -1;
    },
    step: s => { if (++s.hop > Math.max(32, 58 - s.score)) { s.hop = 0; burst(s.x + 28, s.y + 40, '#d9c29a', 6); s.x = rnd(420); s.y = 40 + rnd(210); s.dir = rnd(2) ? 1 : -1; } if (--s.left <= 0) s.over = true; },
    draw: s => {
      sky();
      for (let i = 0; i < 12; i++) { oval(i * 44 + 20, 292, 26, 14 + (i % 3) * 5, '#5d9c3f'); }
      shadow(s.x + 28, s.y + 56, 20); bird(s.x, s.y - Math.max(0, 12 - s.hop) * 1.5, 56, { dir: s.dir, flap: s.hop < 14 });
      rect(400, 8, 72, 22, '#fff8ecdd', 11); label('Czas: ' + Math.ceil(s.left / 60) + ' s', 436, 20, 13);
    } },
  { name: 'Memory', help: 'Klikaj karty i szukaj par.',
    init: s => Object.assign(s, { cards: ['bird', 'egg', 'gold', 'corn', 'fox', 'heart', 'sun', 'cloud'].flatMap(c => [c, c]).map(c => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => ({ c, up: false, done: false, turn: 0 })), open: [], wait: 0 }),
    click: (s, x, y) => {
      const c = s.cards[Math.floor((y - 20) / 72) * 4 + Math.floor((x - 80) / 80)];
      if (x < 80 || x >= 400 || y < 20 || !c || c.up || s.open.length > 1) return;
      c.up = true; s.open.push(c);
      if (s.open.length === 2) s.wait = 40;
    },
    step: s => {
      for (const c of s.cards) c.turn += ((c.up ? 1 : 0) - c.turn) * .2;
      if (s.wait && !--s.wait) {
        const [a, b] = s.open;
        if (a.c === b.c) { a.done = b.done = true; s.score++; for (const c of s.open) { const i = s.cards.indexOf(c); burst(120 + (i % 4) * 80, 56 + Math.floor(i / 4) * 72); } }
        else a.up = b.up = false;
        s.open = [];
        if (s.cards.every(c => c.done)) s.over = s.won = true;
      }
    },
    draw: s => {
      rect(0, 0, W, H, '#f3e3bd');
      s.cards.forEach((c, i) => {
        const x = 120 + (i % 4) * 80, y = 56 + Math.floor(i / 4) * 72, face = c.turn > .5;
        g.save(); g.translate(x, y); g.scale(Math.max(.05, Math.abs(c.turn - .5) * 2), 1);
        rect(-36, -29, 72, 64, '#33261a1f', 10); rect(-36, -32, 72, 64, face ? (c.done ? '#eaf6d8' : '#fffaf0') : '#e59a0c', 10);
        if (!face) { egg(0, 0, 14); }
        else ({
          bird: () => bird(-20, -22, 40), egg: () => egg(0, 0, 20), gold: () => egg(0, 0, 20, true), corn: () => corn(0, -2, 20),
          fox: () => fox(-2, 4, 38), heart: () => label('❤', 0, 2, 38, '#d8452e'), sun: () => { oval(0, 0, 15, 15, '#ffc52e'); for (let a = 0; a < TAU; a += TAU / 8) line(Math.cos(a) * 19, Math.sin(a) * 19, Math.cos(a) * 26, Math.sin(a) * 26, '#ffc52e', 3); },
          cloud: () => { rect(-28, -20, 56, 40, '#8fd0f5', 8); cloud(-17, 2, 1); }
        })[c.c]();
        g.restore();
      });
    } },
  { name: 'Kółko i kogut', help: 'Klik. Grasz kurczakiem przeciw lisowi.',
    init: s => Object.assign(s, { f: Array(9).fill(''), age: Array(9).fill(0), wait: 0 }),
    click: (s, x, y) => {
      const i = Math.floor((y - 10) / 100) * 3 + Math.floor((x - 90) / 100);
      if (x < 90 || x >= 390 || y < 10 || y >= 310 || s.f[i] !== '' || s.wait) return;
      s.f[i] = 'k'; s.wait = 25; burst(140 + (i % 3) * 100, 60 + Math.floor(i / 3) * 100, '#fff6e2', 10);
    },
    step: s => {
      s.f.forEach((v, i) => { if (v) s.age[i] = Math.min(1, s.age[i] + .1); });
      if (!s.wait || --s.wait) return;
      const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
      const won = m => lines.find(l => l.every(i => s.f[i] === m));
      if ((s.row = won('k'))) { s.score = 1; return s.over = s.won = true; }
      const free = s.f.map((v, i) => v ? -1 : i).filter(i => i >= 0);
      if (!free.length) return s.over = true;
      const finish = m => free.find(i => lines.some(l => l.includes(i) && l.filter(j => s.f[j] === m).length === 2));
      s.f[finish('l') ?? finish('k') ?? free[rnd(free.length)]] = 'l';
      if ((s.row = won('l')) || !s.f.includes('')) s.over = true;
    },
    draw: s => {
      rect(0, 0, W, H, '#9ccc66');
      s.f.forEach((v, i) => {
        const x = 92 + (i % 3) * 100, y = 12 + Math.floor(i / 3) * 100, k = s.age[i];
        rect(x, y + 3, 96, 96, '#33261a22', 14); rect(x, y, 96, 96, s.row?.includes(i) ? '#ffe48a' : '#fff8ec', 14);
        if (!v) return;
        g.save(); g.translate(x + 48, y + 50); g.scale(k * (1 + Math.sin(k * Math.PI) * .3), k * (1 + Math.sin(k * Math.PI) * .3));
        if (v === 'k') bird(-30, -32, 60); else fox(-3, 6, 60);
        g.restore();
      });
    } }
];
// klik w „Przez drogę” = krok w stronę kliknięcia
function platformKey(s, x, y) {
  const dx = x - s.x - 16, dy = y - s.y - 16;
  GAMES.find(q => q.name === 'Przez drogę').key(s, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'));
}

const dialog = document.querySelector('#games'), pick = document.querySelector('#game-pick'), speed = document.querySelector('#speed');
const gallery = document.querySelector('#gallery'), help = document.querySelector('#game-help');
let chosen = localStorage.getItem('chicken-game') || 'random';
speed.value = localStorage.getItem('chicken-speed') || '1';
let game, state, frame, keys = {}, last = 0, acc = 0;
const best = () => +localStorage.getItem('chicken-best-' + game.name) || 0;

function start() {
  showGallery(false);
  game = GAMES.find(q => q.name === chosen) || GAMES[rnd(GAMES.length)];
  state = { score: 0 }; game.init(state); keys = {}; parts = []; texts = []; shake = 0; acc = 0; last = performance.now();
  help.textContent = game.name + ': ' + game.help;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(loop);
  cv.focus();
}
function loop(now) {
  // stały krok 60/s niezależnie od ekranu
  acc += Math.min(now - last, 100) * +speed.value; last = now;
  while (acc >= 1000 / 60) {
    if (!state.over) { tick++; game.step(state, keys); }
    else {
      state.end = (state.end || 0) + 1;
      if (state.end === 1 && state.score > best()) { localStorage.setItem('chicken-best-' + game.name, state.score); state.record = true; }
    }
    shake *= .85;
    acc -= 1000 / 60;
  }
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.clearRect(0, 0, W, H);
  g.save();
  if (shake > .5) g.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  game.draw(state);
  effects();
  g.restore();
  rect(8, 7, 104, 22, '#fff8ecdd', 11);
  label(`Wynik ${state.score}`, 18, 19, 13, '#33261a', 'left');
  if (best()) label('rekord ' + best(), 120, 19, 11, '#33261a', 'left');
  if (state.end) {
    const k = Math.min(1, state.end / 18), size = 1 - (1 - k) ** 3;
    rect(0, 0, W, H, `rgba(51,38,26,${.35 * k})`);
    g.save(); g.translate(W / 2, H / 2); g.scale(size, size);
    rect(-150, -66, 300, 132, '#fff8ec', 18);
    bird(-22, -92, 44, { flap: state.won });
    label(state.won ? 'Wygrana!' : 'Koniec gry', 0, -28, 26);
    label(state.record ? 'Nowy rekord: ' + state.score : 'Wynik: ' + state.score, 0, 8, 16, '#7a3b12');
    label('Enter lub klik: jeszcze raz', 0, 42, 13, '#8a7a62');
    g.restore();
    if (state.won && state.end % 12 === 0) burst(60 + rnd(360), 80 + rnd(120), ['#f7c531', '#d8452e', '#3b82c4'][rnd(3)], 14);
  }
  frame = requestAnimationFrame(loop);
}
// galeria: obrazek każdej gry to jej prawdziwa klatka, rysowana raz przy pierwszym otwarciu
function thumb(q) {
  const t = document.createElement('canvas'); t.width = 240; t.height = 160;
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
  if (q) {
    const s = { score: 0 }; q.init(s);
    for (let i = 0; i < 90 && !s.over; i++) { tick++; q.step(s, {}); }
    q.draw(s);
  } else {
    rect(0, 0, W, H, '#fde8b0'); label('?', W / 2, H / 2, 200, '#e59a0c');
  }
  t.getContext('2d').drawImage(cv, 0, 0, 240, 160);
  return t;
}
function tile(name, title, q) {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.game = name;
  b.append(thumb(q), title);
  b.onclick = () => { chosen = name; localStorage.setItem('chicken-game', name); start(); };
  return b;
}
function showGallery(open) {
  gallery.hidden = !open; cv.hidden = open;
  pick.textContent = open ? 'Wróć do gry' : 'Wybierz mini grę';
  if (!open) return;
  cancelAnimationFrame(frame); keys = {};
  help.textContent = `${GAMES.length} gier. Kliknij obrazek.`;
  if (!gallery.childElementCount) gallery.append(tile('random', 'Losowa'), ...GAMES.map(q => tile(q.name, q.name, q)));
  parts = []; texts = []; shake = 0;
  for (const b of gallery.children) b.classList.toggle('on', b.dataset.game === chosen);
  gallery.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
window.Gry = {
  open() { if (!dialog.open) { dialog.showModal(); start(); } },
  names: () => GAMES.map(q => q.name),
  all: () => GAMES,
  add(more) {  // gry z games2.js
    GAMES.push(...more);
    gallery.replaceChildren();
  }
};
// narzędzia dla kolejnych gier
window.GryKit = { W, H, TAU, g, rnd, clamp, hit, oval, rect, tri, line, label, shadow, bird, egg, corn, fox, sky, burst, pop, boom, hearts, tick: () => tick };
document.querySelector('#games-btn').onclick = () => Gry.open();
document.querySelector('#games-close').onclick = () => dialog.close();
dialog.onclose = () => cancelAnimationFrame(frame);
pick.onclick = () => gallery.hidden ? showGallery(true) : start();
speed.onchange = () => { localStorage.setItem('chicken-speed', speed.value); cv.focus(); };
const WASD = { a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown' };
const name = e => WASD[e.key.toLowerCase()] || e.key;
cv.onkeydown = e => {
  if (e.key === 'Escape') return;
  e.preventDefault();
  if (state.over) { if (e.key === 'Enter' && state.end > 20) start(); return; }
  keys[name(e)] = true;
  if (!e.repeat) game.key?.(state, name(e));
};
cv.onkeyup = e => { keys[name(e)] = false; };
cv.onblur = () => { keys = {}; };
cv.onpointerdown = e => {
  e.preventDefault();
  cv.focus();
  if (state.over) return state.end > 20 ? start() : undefined;
  if (game.drop) cv.setPointerCapture(e.pointerId);
  game.click?.(state, ...at(e));
};
const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
cv.onpointermove = e => game?.drag?.(state, ...at(e));
cv.onpointerup = cv.onpointercancel = e => { if (!state.over) game?.drop?.(state, ...at(e)); };
})();
