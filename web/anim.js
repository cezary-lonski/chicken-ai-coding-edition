'use strict';
// Animacje generowania wybrane przez użytkownika: A2 obraz z jajka, B1 koło dźwięku, C2 kurczak dziobie kod, D3 jajko 3D.
// Rysowane na płótnie 200x120 (skalowanym), p = postęp 0..1, t = czas w sekundach.
(() => {
const Y = '#e59a0c', L = '#fdc94a', C = '#f1e3bf', B = '#8a5a22', R = '#d8452e', D = '#33261a', W = '#fff6e2', TAU = Math.PI * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const cl = v => Math.min(1, Math.max(0, v)), ease = k => 1 - (1 - k) ** 3, back = k => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const oval = (g, c, x, y, rx, ry, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), a, 0, TAU); g.fill(); };
const tri = (g, c, a, b, d) => { g.fillStyle = c; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.fill(); };
function chick(g, x, y, s, peck = 0) {
  g.save(); g.translate(x, y); g.scale(s, s); oval(g, '#f4e3bd', 0, 1, 11.5, 9.5); oval(g, W, 0, 0, 11, 9);
  g.translate(5, -7 + peck); oval(g, W, 0, 0, 7, 7); oval(g, R, -1, -8, 2.4, 3); oval(g, R, 3, -7, 2.4, 3);
  tri(g, Y, [6, -2], [13, 1], [6, 3]); oval(g, D, 3, -2, 1.6, 1.8); g.restore();
}

// obraz: jajko się trzęsie, potem otwiera się od środka i pokazuje obraz; (w, h) = rozmiar płótna
function hatch(g, w, h, t, p, img) {
  const u = h / 120;
  // ostatni wczytany podgląd zostaje na płótnie, bo kolejny wczytuje się przez chwilę
  if (img?.naturalWidth) {
    g.kept ||= document.createElement('canvas');
    g.kept.width = img.naturalWidth; g.kept.height = img.naturalHeight;
    g.kept.getContext('2d').drawImage(img, 0, 0);
  }
  const k = g.kept ? ease(cl((p - .2) * 1.4)) : 0;  // bez obrazu jajko się nie otwiera
  g.clearRect(0, 0, w, h);
  g.fillStyle = C; g.fillRect(0, 0, w, h);
  if (k) {
    const s = Math.max(w / g.kept.width, h / g.kept.height);
    g.save(); g.beginPath(); g.ellipse(w / 2, h / 2, k * w * .75, k * h * .85, 0, 0, TAU); g.clip();
    g.drawImage(g.kept, (w - g.kept.width * s) / 2, (h - g.kept.height * s) / 2, g.kept.width * s, g.kept.height * s);
    g.restore();
  }
  if (p < .3 || !g.kept) {
    // jajko się trzęsie, a im bliżej końca, tym bardziej pęka
    g.save(); g.translate(w / 2, h / 2); g.rotate(Math.sin(t * 16) * Math.min(.3, Math.max(.05, p)));
    oval(g, '#fffaf0', 0, 0, 17 * u, 22 * u);
    if (p > .3) {
      g.strokeStyle = B; g.lineWidth = 1.2 * u; g.beginPath();
      [[-17, 0], [-10, -5], [-4, 3], [3, -4], [9, 4], [17, -1]].slice(0, 2 + Math.round((p - .3) * 6)).forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * u, y * u));
      g.stroke();
    }
    g.restore();
  } else if (k < 1) {
    g.strokeStyle = '#fffaf0'; g.lineWidth = 5 * u; g.beginPath(); g.ellipse(w / 2, h / 2, k * w * .75, k * h * .85, 0, 0, TAU); g.stroke();
  }
}

const amp = (i, t) => Math.abs(Math.sin(t * 3 + i * .55) * Math.sin(t * 1.3 + i * .31));
function ring(g, t, p) {
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * TAU - TAU / 4, h = amp(i, t) * 4;
    for (let j = 0; j < 4; j++) {
      const k = cl(h - j + 1);
      if (k) oval(g, i / 32 < p ? [Y, L, Y, R][j] : C, 100 + Math.cos(a) * (22 + j * 8), 60 + Math.sin(a) * (22 + j * 8), 2.9 * k, 2.9 * k);
    }
  }
  chick(g, 98, 64, 1, Math.abs(Math.sin(t * 5)) * 2);
}

const CODE = ['function kura() {', '  const jajko = 1;', '  znies(jajko);', '  return true;', '}'];
function peck(g, t) {
  const all = CODE.join('').length;
  let n = (t * 14) % (all + 12);  // po napisaniu chwila przerwy i od nowa
  g.fillStyle = D; g.beginPath(); g.roundRect(16, 8, 168, 104, 10); g.fill();
  g.font = '11px monospace';
  CODE.forEach((s, i) => {
    if (n < 0) return;
    const part = s.slice(0, Math.floor(n));
    g.fillStyle = [L, C, '#a8d672', L, L][i]; g.fillText(part, 28, 30 + i * 17);
    if (n < s.length) chick(g, 44 + g.measureText(part).width, 27 + i * 17, .75, Math.abs(Math.sin(t * 12)) * 5);
    n -= s.length;
  });
}

// 3D: jajko buduje się z wirujących plastrów, na końcu pęka i wygląda kurczak
function slices(g, t, p) {
  const n = p * 22, open = cl((p - .9) * 11);
  oval(g, C, 100, 110, 46, 8);
  for (let i = 0; i < 22 && i <= n; i++) {
    const u = (i + .5) / 22, w = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * (36 - u * 8) * back(cl(n - i));
    const x = 100 + Math.sin(t * 4 + i * .45) * (1 - p) * 10, y = 102 - i * 4.1 - (i > 13 ? open * 12 : 0), turn = t * 3 + i * .3;
    oval(g, B, x, y + 2.5, w, w * .26); oval(g, i % 2 ? Y : L, x, y, w, w * .26);
    for (let j = 0; j < 3; j++) {
      const q = turn + j * TAU / 3;
      if (Math.sin(q) > 0) oval(g, '#fff6e288', x + Math.cos(q) * w * .8, y + Math.sin(q) * w * .2, 3, 1.4);
    }
  }
  if (open) chick(g, 98, 55 - open * 6, 1.1 * open);
}

// płótno, które samo się odświeża, dopóki jest na stronie; progress() i image() czytane co klatkę
function canvas(kind, progress = () => 0, image = () => null) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const square = kind === 'obraz';
  c.width = 420; c.height = square ? 420 : 252; c.className = 'anim anim-' + kind;
  c.setAttribute('aria-hidden', 'true');
  let shown = 0, seen = false;
  const paint = now => {
    if (seen && !c.isConnected) return;
    seen ||= c.isConnected;
    const t = calm ? 0 : now / 1000;
    shown += (progress() - shown) * .08;  // skoki silnika wygładzone
    if (square) hatch(g, c.width, c.height, t, shown, image());
    else {
      g.setTransform(2.1, 0, 0, 2.1, 0, 0); g.clearRect(0, 0, 200, 120);
      ({ muzyka: ring, kod: peck, '3d': slices })[kind](g, calm && kind === 'kod' ? 5 : t, calm ? 1 : shown);
    }
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
  return c;
}

window.Anim = { canvas, hatch };
})();
