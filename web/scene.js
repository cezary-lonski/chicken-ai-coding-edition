// Zamiast ściany kodu: kurczak budzi się, koduje na laptopie i buduje poziom, a potem następny.
window.Scena = (() => {
const W = 320, H = 180;
const INK = '#2b2118', GOLD = '#f2a516';
// własny pikselowy kurczak w kasku budowniczego; litery to kolory
const BODY = ['.....yyyy.....', '....yyyyyy....', '...yyyyyyyy...', '....wwwwww....', '....wwwkww....', '....wwwwwwoo..', '.ww.wwwwww....', '.wwwwwwwwww...', '.wwwggggwww...', '..wwwgggwww...', '..wwwwwwww....', '...wwwwww.....'];
const LEGS = [['....o..o......', '...oo..oo.....'], ['.....o.o......', '....oo.oo.....']];
const COLORS = { y: '#f5c518', w: '#fffdf6', k: INK, o: '#e8791e', g: '#e6ddc8' };

function sprite(g, rows, x, y, flip) {
  rows.forEach((row, j) => [...row].forEach((c, i) => {
    if (c === '.') return;
    g.fillStyle = COLORS[c];
    g.fillRect(x + (flip ? 13 - i : i) * 2, y + j * 2, 2, 2);
  }));
}
const rect = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };

// klocki: każdy rysuje się wokół punktu (0,0) = środek jego podstawy; t to czas, żeby po postawieniu żył
const ground = c => (g) => { rect(g, -20, -20, 40, 20, '#8a5a2b'); rect(g, -20, -20, 40, 5, c || '#4caf50'); for (let i = -18; i < 20; i += 8) rect(g, i, -10, 3, 3, '#6d451f'); };
const brick = g => { rect(g, -11, -16, 22, 16, '#c4572e'); rect(g, -11, -9, 22, 1, '#7d3217'); rect(g, 0, -16, 1, 7, '#7d3217'); rect(g, -6, -8, 1, 8, '#7d3217'); };
const coin = (g, t) => { const w = Math.abs(Math.sin(t * 4)) * 6 + 2; rect(g, -w / 2, -14, w, 12, GOLD); rect(g, -1, -11, 2, 6, '#fff3b0'); };
const monster = c => (g, t) => { const d = Math.sin(t * 3) * 8, b = Math.abs(Math.sin(t * 9)) * 2; rect(g, d - 9, -14 - b, 18, 12, c); rect(g, d - 6, -11 - b, 4, 4, '#fff'); rect(g, d + 2, -11 - b, 4, 4, '#fff'); rect(g, d - 5, -10 - b, 2, 2, INK); rect(g, d + 3, -10 - b, 2, 2, INK); rect(g, d - 8, -2, 5, 2, INK); rect(g, d + 3, -2, 5, 2, INK); };
const spikes = g => { for (let i = -12; i < 12; i += 8) poly(g, '#8d99a6', i, 0, i + 4, -11, i + 8, 0); };
const flag = (g, t) => { rect(g, -1, -40, 2, 40, '#555'); poly(g, '#e23b3b', 1, -40, 18, -34 + Math.sin(t * 6) * 2, 1, -28); };
const cloud = (g, t) => { const d = Math.sin(t * .7) * 6; rect(g, d - 18, -10, 36, 10, '#fff'); rect(g, d - 10, -16, 20, 8, '#fff'); };
const cube = (top, left, right) => g => { poly(g, top, 0, -30, 18, -21, 0, -12, -18, -21); poly(g, left, -18, -21, 0, -12, 0, 4, -18, -5); poly(g, right, 18, -21, 0, -12, 0, 4, 18, -5); };
const tree = g => { rect(g, -2, -12, 4, 12, '#7a4a22'); poly(g, '#2f8f4e', -12, -10, 0, -32, 12, -10); poly(g, '#3aa85d', -9, -20, 0, -40, 9, -20); };
const gem = (g, t) => { const b = Math.sin(t * 4) * 3; poly(g, '#35c6e8', 0, -26 + b, 8, -18 + b, 0, -6 + b, -8, -18 + b); poly(g, '#a6ecfb', 0, -26 + b, 4, -18 + b, 0, -14 + b, -4, -18 + b); };
const road = (g, t) => { rect(g, -32, -34, 64, 34, '#4b4b55'); rect(g, -32, -34, 64, 2, '#fff'); rect(g, -32, -2, 64, 2, '#fff'); for (let i = -32 - (t * 60 % 32); i < 32; i += 32) rect(g, Math.max(i, -32), -18, Math.max(0, Math.min(16, 32 - i, i + 48)), 3, '#ffd84d'); };
const car = c => (g, t) => { const d = Math.sin(t * 2) * 3; rect(g, d - 16, -13, 32, 8, c); rect(g, d - 8, -20, 16, 8, c); rect(g, d - 5, -18, 10, 5, '#bfe9ff'); rect(g, d - 12, -6, 7, 6, INK); rect(g, d + 5, -6, 7, 6, INK); };
const cone = g => { poly(g, '#f26b1d', -7, 0, 0, -18, 7, 0); rect(g, -4, -9, 8, 3, '#fff'); };
const apple = (g, t) => { const s = 1 + Math.sin(t * 5) * .1; rect(g, -6 * s, -13 * s, 12 * s, 11 * s, '#e23b3b'); rect(g, 0, -17, 2, 5, '#3a7d2c'); };
const snake = (g, t) => { for (let i = 0; i < 6; i++) rect(g, -36 + i * 12, -12 + Math.round(Math.sin(t * 5 - i) * 3), 11, 11, i === 5 ? '#7be36a' : '#3fbf4a'); rect(g, 30, -10 + Math.round(Math.sin(t * 5 - 5) * 3), 2, 2, INK); };
const wall = g => { rect(g, -12, -24, 24, 24, '#6b7c93'); rect(g, -12, -24, 24, 4, '#8fa2bb'); };
const planet = g => { g.fillStyle = '#b65fd0'; g.beginPath(); g.arc(0, -16, 16, 0, 7); g.fill(); rect(g, -24, -17, 48, 3, '#f0c36b'); };
const ship = (g, t) => { const b = Math.sin(t * 3) * 3; poly(g, '#dfe8ff', 0, -26 + b, 12, -2 + b, -12, -2 + b); rect(g, -3, -14 + b, 6, 6, '#35c6e8'); rect(g, -4, -2 + b, 8, 3 + Math.sin(t * 30) * 2, '#ff9d2e'); };
const ufo = (g, t) => { const d = Math.sin(t * 2) * 10; rect(g, d - 6, -16, 12, 6, '#8ff0a4'); rect(g, d - 15, -11, 30, 7, '#9aa4b5'); for (let i = -11; i < 12; i += 10) rect(g, d + i, -9, 3, 3, Math.sin(t * 8 + i) > 0 ? GOLD : '#e23b3b'); };
const laser = (g, t) => { const y = -(t * 90 % 40); rect(g, -1, y - 12, 3, 10, '#ff5470'); };
const box = (w, h, c, extra) => g => { rect(g, -w / 2, -h, w, h, c); extra && extra(g, w, h); };
const lines = (g, w, h) => { for (let y = -h + 7; y < -4; y += 7) rect(g, -w / 2 + 6, y, w - 12 - (y % 14 ? 14 : 0), 3, '#c9bda4'); };

// niebo i ozdoby, które kurczak dodaje na końcu
const sun = (g, t) => { for (let i = 0; i < 8; i++) { const a = i * .785 + t; rect(g, Math.cos(a) * 17 - 1, Math.sin(a) * 17 - 15, 3, 3, GOLD); } rect(g, -10, -25, 20, 20, '#ffd84d'); };
const moon = g => { g.fillStyle = '#f4efc8'; g.beginPath(); g.arc(0, -14, 12, 0, 7); g.fill(); rect(g, -5, -18, 4, 4, '#d8d2a4'); rect(g, 3, -10, 3, 3, '#d8d2a4'); };
const twinkle = (g, t) => { for (const [i, [x, y]] of [[0, 0], [-18, -10], [16, -14], [6, 12], [-12, 14]].entries()) { const k = 1 + Math.abs(Math.sin(t * 3 + i)) * 2; rect(g, x - k, y - 1, k * 2, 2, '#fff'); rect(g, x - 1, y - k, 2, k * 2, '#fff'); } };
const bird = (g, t) => { const f = Math.sin(t * 10) * 4, d = Math.sin(t) * 14; rect(g, d - 3, -6, 6, 4, '#4a4a58'); rect(g, d - 11, -6 - f, 8, 2, '#4a4a58'); rect(g, d + 3, -6 - f, 8, 2, '#4a4a58'); };

// scena: kolor nieba, miejsce łóżka [x, podłoga], klocki poziomu i niebo; kolejność = kolejność stawiania
const DAY = [[48, 46, sun], [120, 38, cloud], [232, 52, cloud], [286, 34, bird]];
const SCENES = {
  platformowka: { title: 'Platformówka', hint: 'platformówka, skakanie', sky: '#8fd3f4', bed: [150, 160], air: DAY, items: [
    ...[20, 60, 100, 140, 240, 280, 320].map(x => [x, 180, ground()]),
    [80, 118, brick], [102, 118, brick], [124, 118, brick], [102, 100, coin], [190, 140, brick], [190, 178, spikes],
    [212, 92, brick], [234, 92, brick], [223, 74, coin], [60, 160, monster('#e2582b')], [270, 160, monster('#7a4fd0')], [305, 160, flag]],
    code: ['const kura = { x: 40, y: 0, vy: 0 };', 'function skok() {', '  if (kura.naZiemi) kura.vy = -11;', '}', 'for (const p of platformy)', '  if (dotyka(kura, p)) kura.vy = 0;'] },
  trzyd: { title: 'Gra 3D', hint: '3D, świat z klocków', sky: '#bfe3ff', bed: [46, 172], air: DAY, items: [
    ...[[160, 78], [142, 87], [178, 87], [124, 96], [160, 96], [196, 96], [106, 105], [142, 105], [178, 105], [214, 105], [124, 114], [160, 114], [196, 114], [142, 123], [178, 123], [160, 132]].map(([x, y]) => [x, y + 30, cube('#7fce5a', '#8a5a2b', '#6d451f')]),
    [124, 100, tree], [214, 110, tree], [160, 98, cube('#c8ced8', '#8b93a1', '#6f7785')], [160, 82, cube('#c8ced8', '#8b93a1', '#6f7785')], [160, 62, gem], [190, 130, monster('#e2582b')], [132, 140, tree]],
    code: ['const scena = new Scena3D();', 'for (let x = 0; x < 16; x++)', '  for (let z = 0; z < 16; z++)', '    scena.dodaj(klocek(x, 0, z));', 'kamera.patrzNa(gracz);', 'rysuj(scena, kamera);'] },
  wyscigi: { title: 'Wyścigi', hint: 'wyścigi, samochody', sky: '#9fd8a0', bed: [150, 172], air: DAY, items: [
    ...[32, 96, 160, 224, 288].map(x => [x, 130, road]), [50, 82, tree], [130, 84, tree], [250, 80, tree], [90, 122, car('#e23b3b')], [190, 122, car('#2f6fe0')], [145, 125, cone], [270, 122, car(GOLD)], [40, 165, cone], [240, 172, tree], [300, 164, flag]],
    code: ['let predkosc = 0, okrazenie = 1;', 'if (klawisze.gora) predkosc += 0.3;', 'predkosc *= 0.98;', 'auto.x += Math.cos(kat) * predkosc;', 'auto.y += Math.sin(kat) * predkosc;', 'if (meta(auto)) okrazenie++;'] },
  zbieranie: { title: 'Wąż i zbieranie', hint: 'wąż, zbieranie, labirynt', sky: '#1f3b2c', bed: [170, 176], air: [[46, 36, moon], [130, 30, twinkle], [220, 34, twinkle], [296, 100, twinkle]], items: [
    ...[30, 54, 78, 102].map(x => [x, 74, wall]), ...[222, 246, 270].map(x => [x, 140, wall]), [270, 116, wall], [160, 100, snake], [236, 80, apple], [70, 130, apple], [110, 155, apple], [290, 60, coin], [190, 60, monster('#e2582b')], [66, 174, monster('#35a8e8')]],
    code: ['const waz = [{ x: 8, y: 8 }];', 'waz.unshift(nowaGlowa());', 'if (zjadl(jablko)) punkty += 10;', 'else waz.pop();', 'if (sciana(waz[0]))', '  koniecGry();'] },
  kosmos: { title: 'Kosmos', hint: 'strzelanka, statki, kosmos', sky: '#141432', stars: true, bed: [250, 174], air: [[46, 38, moon], [120, 34, twinkle], [210, 40, twinkle], [284, 66, planet]], items: [
    [60, 170, ship], [60, 140, laser], [80, 76, ufo], [160, 64, ufo], [150, 170, ship], [150, 140, laser], [220, 108, ufo], [110, 114, coin], [290, 120, ufo], [30, 100, planet]],
    code: ['const statek = { x: 160, zycia: 3 };', 'if (spacja) lasery.push(strzal());', 'for (const u of ufo) {', '  u.y += u.predkosc;', '  if (trafiony(u)) wybuch(u);', '}'] },
  strona: { title: 'Strona i aplikacja', hint: 'strona WWW, aplikacja', sky: '#efe6d2', bed: [282, 178], air: DAY, items: [
    [160, 86, box(290, 22, INK, g => { rect(g, -137, -15, 34, 8, GOLD); for (let i = 40; i < 130; i += 32) rect(g, i, -13, 22, 4, '#fff'); })],
    [160, 134, box(290, 44, '#fff', (g, w, h) => { rect(g, -130, -h + 8, 120, 8, INK); rect(g, -130, -h + 22, 90, 4, '#c9bda4'); rect(g, 60, -h + 6, 70, 32, '#8fd3f4'); })],
    [52, 172, box(76, 34, '#fff', lines)], [136, 172, box(76, 34, '#fff', lines)], [220, 172, box(76, 34, '#fff', lines)],
    [70, 126, box(70, 12, GOLD, g => rect(g, -18, -8, 36, 4, '#fff'))]],
    code: ['<header class="menu">', '  <h1>Mój sklep</h1>', '</header>', '.kafelek { border-radius: 12px; }', 'guzik.onclick = () => {', '  koszyk.push(produkt);'] }
};

// dobór sceny z prośby użytkownika
function sceneFor(text) {
  const t = text.toLowerCase();
  if (/3d|trzy wymiar|minecraft|voxel|klock/.test(t)) return 'trzyd';
  if (/wy[sś]cig|samoch|auto|tor\b|kierow/.test(t)) return 'wyscigi';
  if (/w[aą][zż]|snake|zbier|[lł]ap|labirynt|jaj/.test(t)) return 'zbieranie';
  if (/kosmos|statek|strzel|galakt|ufo/.test(t)) return 'kosmos';
  if (/stron|aplikacj|kalkulator|sklep|www|list[aę]/.test(t)) return 'strona';
  return 'platformowka';
}

// getCode() daje to, co koder właśnie napisał; po skończonej pracy ustaw canvas.done = true
function scena(kind, getCode) {
  const s = SCENES[kind], canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = W * 2; canvas.height = H * 2; canvas.className = 'scene';
  const [bx, floor] = s.bed, lx = bx + 12, ly = floor - 17;  // laptop na kołdrze; (lx, ly) = środek ekranu
  let st, level = 1, now = 0;
  const fresh = () => ({ pose: 'sleep', bed: 1, laptop: 0, lid: 1, zoom: 0, typed: 0, x: bx - 14, y: floor - 10, flip: false, snap: 0, word: '', placed: [], air: [], sparks: [], pan: 0 });

  // --- scenariusz ---
  function* wait(sec, each) {
    for (let t = 0; t < sec;) { t += yield; each?.(Math.min(1, t / sec)); }
  }
  const sparks = (x, y) => { for (let i = 0; i < 9; i++) st.sparks.push({ x, y, a: i * .7, born: now }); };
  function* pstryk() { st.snap = .45; st.word = 'pstryk!'; yield* wait(.3); }
  const ease = k => k * k * (3 - 2 * k);
  function* walk(x) {
    const from = st.x, far = Math.abs(x - from);
    st.flip = x < from; st.pose = 'walk';
    yield* wait(far / 190 + .05, k => st.x = from + (x - from) * k);
    st.pose = 'stand';
  }
  function* story() {
    for (;;) {
      st = fresh();
      yield* wait(1.6);                                        // śpi
      st.pose = 'sit'; st.x = bx - 12; st.y = floor - 12; st.word = '!'; st.snap = .5;
      yield* wait(.7);
      yield* pstryk(); st.laptop = 1; sparks(lx, ly);
      yield* wait(.5);
      yield* wait(1.1, k => st.zoom = ease(k));                // kamera wjeżdża w ekran
      yield* wait(4.6, k => st.typed = k);                     // pisze
      yield* wait(1.1, k => st.zoom = 1 - ease(k));            // i wyjeżdża
      for (const item of s.items) {                            // 1 blok, 2, 3...
        st.placed.push({ item, born: now }); sparks(item[0], item[1] - 10);
        yield* wait(.34);
      }
      yield* wait(.4);
      yield* wait(.45, k => st.lid = 1 - k);                   // zamyka laptop
      st.pose = 'stand'; st.x = bx - 12; st.y = floor - 28;
      yield* wait(.4);
      yield* pstryk(); sparks(bx, floor - 14);
      yield* wait(.35, k => { st.bed = 1 - k; st.laptop = 1 - k; });
      for (const item of s.air) {                              // chodzi i dodaje niebo
        yield* walk(Math.max(16, Math.min(W - 16, item[0])));
        yield* pstryk(); st.air.push({ item, born: now }); sparks(item[0], item[1] - 10);
        yield* wait(.25);
      }
      yield* wait(.5);
      st.pose = 'fly';                                         // odlatuje przez górę
      const x0 = st.x, y0 = st.y;
      yield* wait(1.7, k => { st.x = x0 + Math.sin(k * 3) * 30; st.y = y0 - (y0 + 50) * k * k; });
      st.word = ''; st.snap = 0;
      yield* wait(1, k => st.pan = ease(k));                   // nowa kartka: następny level
      level++;
    }
  }

  // --- rysowanie ---
  function paper() {
    rect(g, 0, 0, W, H, '#ffffff');
  }
  function sleeper() {
    bed(1);
    sprite(g, BODY.slice(0, 9), bx - 34, floor - 36, false);
    rect(g, bx - 24, floor - 28, 2, 2, '#fffdf6'); rect(g, bx - 24, floor - 27, 4, 1, INK);  // zamknięte oko
    blanket(1);
    g.fillStyle = '#7b8fb0'; g.font = 'bold 9px "Segoe UI"';
    for (let i = 0; i < 3; i++) { const k = (now * .6 + i / 3) % 1; g.globalAlpha = 1 - k; g.fillText('z', bx - 12 + k * 14, floor - 34 - k * 22); }
    g.globalAlpha = 1;
  }
  function bed(k) {
    if (k <= 0) return;
    g.save(); g.translate(bx, floor); g.scale(k, k);
    rect(g, -38, -30, 6, 30, '#7a4a22'); rect(g, 34, -18, 5, 18, '#7a4a22');
    rect(g, -34, -12, 70, 7, '#fff'); rect(g, -34, -6, 70, 3, '#9a6232');
    rect(g, -32, -18, 18, 7, '#dfe8f5');
    g.restore();
  }
  function blanket(k) {
    if (k <= 0) return;
    g.save(); g.translate(bx, floor); g.scale(k, k);
    rect(g, -13, -17, 49, 11, '#e2584a'); rect(g, -13, -17, 49, 3, '#f58a7a'); rect(g, 4, -14, 4, 8, '#c23f33');
    g.restore();
  }
  function laptop() {
    if (st.laptop <= 0) return;
    const h = 16 * st.lid * st.laptop;
    rect(g, lx - 13, floor - 9, 26, 3, '#6d7480');
    if (h > 1) rect(g, lx - 12, floor - 9 - h, 24, h, '#9aa4b5');
  }
  // zawartość ekranu we współrzędnych płótna, żeby kod był ostry także po przybliżeniu
  function screen(cam) {
    if (st.laptop < 1 || st.lid < .95) return;
    const x = (lx - 11 - cam.x) * cam.k * 2 + W, y = (floor - 24 - cam.y) * cam.k * 2 + H, w = 22 * cam.k * 2, h = 14 * cam.k * 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    rect(g, x, y, w, h, INK);
    const source = getCode ? getCode().slice(-2000).replace(/^```.*$/gm, '').trimEnd() : s.code.join('\n');
    const text = getCode ? source : source.slice(0, Math.floor(source.length * st.typed));
    const rows = text.split('\n').slice(-7), size = h / 12.5;
    if (size > 5) {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.font = size + 'px Consolas, monospace'; g.textBaseline = 'top'; g.textAlign = 'left';
      rows.forEach((row, i) => { g.fillStyle = /^\s*(const|let|for|if|function|<|\.)/.test(row) ? '#ffcf6b' : '#f7ead0'; g.fillText(row, x + size, y + size + i * size * 1.2); });
      if (now % .8 < .45) rect(g, x + size + g.measureText(rows.at(-1) || '').width + 2, y + size + (rows.length - 1) * size * 1.2, size * .55, size, GOLD);
      g.restore();
    } else rows.forEach((row, i) => rect(g, x + w * .08, y + h * .1 + i * h * .11, Math.min(w * .84, row.length * w * .022), h * .05, '#ffcf6b'));
    g.textBaseline = 'alphabetic';
  }
  function pop(list) {
    for (const p of list) {
      const age = now - p.born, k = age < .35 ? 1 + 2.2 * Math.pow(age / .35 - 1, 3) + 1.2 * Math.pow(age / .35 - 1, 2) : 1;
      g.save(); g.translate(p.item[0], p.item[1]); g.scale(k, k); p.item[2](g, now); g.restore();
    }
  }
  function chicken() {
    const walking = st.pose === 'walk', flying = st.pose === 'fly', sitting = st.pose === 'sit';
    const hop = walking ? Math.abs(Math.sin(now * 16)) * 4 : 0;
    const x = Math.round(st.x - 14), y = Math.round(st.y - hop);
    if (sitting) {
      const tap = st.lid === 1 && st.laptop && Math.floor(now * 10) % 2;
      sprite(g, BODY, x, y - 14, false);
      blanket(st.bed);
      rect(g, st.x + 8, floor - 12 - (tap ? 2 : 0), 6, 3, '#fffdf6');  // skrzydło stuka w klawisze
    } else {
      sprite(g, [...BODY, ...LEGS[walking ? Math.floor(now * 10) % 2 : 0]], x, y, st.flip);
      if (flying) { const f = Math.sin(now * 22) * 7; poly(g, '#e6ddc8', x + 4, y + 14, x - 12, y + 8 - f, x + 4, y + 20); poly(g, '#e6ddc8', x + 22, y + 14, x + 40, y + 8 - f, x + 22, y + 20); }
    }
    if (st.snap > 0) {
      g.font = 'bold 10px "Segoe UI"'; g.textAlign = 'center';
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(st.word, st.x + 2, y - (sitting ? 18 : 3)); g.fillStyle = INK; g.fillText(st.word, st.x + 2, y - (sitting ? 18 : 3));
    }
  }
  function frame() {
    const z = st.zoom, k = 1 + 10 * z * z;  // ekran laptopa wypełnia prawie cały kadr
    const cam = { k, x: W / 2 + (lx - W / 2) * Math.min(1, z * 1.6), y: H / 2 + (floor - 17 - H / 2) * Math.min(1, z * 1.6) };
    g.setTransform(1, 0, 0, 1, 0, 0);
    rect(g, 0, 0, W * 2, H * 2, '#ffffff');
    g.setTransform(2 * k, 0, 0, 2 * k, W - cam.x * k * 2, H - cam.y * k * 2 + st.pan * H * 2);
    paper();
    g.globalAlpha = st.air.length ? Math.min(1, (now - st.air[0].born) / .8) : 0;
    rect(g, 0, 0, W, H, s.sky);
    if (s.stars) for (let i = 0; i < 40; i++) rect(g, (i * 83) % W, (i * 47 + now * 20) % H, 1 + (i % 7 === 0), 1, '#fff');
    g.globalAlpha = 1;
    pop(st.air); pop(st.placed);
    st.sparks = st.sparks.filter(p => now - p.born < .4);
    for (const p of st.sparks) { const r = (now - p.born) * 70; rect(g, p.x + Math.cos(p.a) * r, p.y + Math.sin(p.a) * r, 2, 2, GOLD); }
    if (st.pose === 'sleep') sleeper();
    else {
      bed(st.bed);
      if (st.pose !== 'sit') blanket(st.bed);
      chicken();
      laptop();
      screen(cam);
    }
    if (st.pan > 0) {  // z góry zjeżdża pusta kartka ze śpiącym kurczakiem
      g.setTransform(2, 0, 0, 2, 0, (st.pan - 1) * H * 2);
      paper(); sleeper(); rect(g, 0, H - 1, W, 1, '#e7d9bd');
    }
    g.setTransform(2, 0, 0, 2, 0, 0);
    if (z < .2) {
      rect(g, 6, 6, 46, 13, 'rgba(43,33,24,.75)');
      g.fillStyle = '#fff'; g.font = 'bold 8px "Segoe UI"'; g.textAlign = 'center';
      g.fillText('LEVEL ' + (level + (st.pan > .5 ? 1 : 0)), 29, 15.5);
    }
  }

  const play = story();
  play.next();
  let last = 0;
  canvas.tick = dt => { now += dt; st.snap -= dt; play.next(dt); frame(); };  // tick także do przewijania w testach
  const step = ms => {
    if (canvas.done) return;
    canvas.tick(Math.min(.05, ms / 1000 - (last || ms / 1000)));
    last = ms / 1000;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return canvas;
}
return { scena, sceneFor };
})();
