'use strict';
// Podgląd generowania: obraz (prawdziwe kroki silnika), muzyka (nuty i fale), 3D (bryła z punktów)
(() => {
const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function music(g, w, h, t, p) {
  for (let i = 0; i < 48; i++) {
    const a = (Math.sin(t * 3 + i * .5) * .5 + .5) * (Math.sin(t * 1.7 + i * .23) * .35 + .65);
    const size = 6 + a * h * .55;
    g.fillStyle = i / 48 < p ? '#fdb913' : '#e8d9b8';
    g.fillRect(i * w / 48 + 1, (h - size) / 2, w / 48 - 3, size);
  }
  g.fillStyle = '#4a1c12'; g.font = '22px serif';
  for (let i = 0; i < 7; i++) {
    const life = (t * .35 + i / 7) % 1;
    g.globalAlpha = Math.sin(life * Math.PI);
    g.fillText('♪♫♩♬'[i % 4], (i + .5) * w / 7 + Math.sin(t + i) * 12, h - life * h);
  }
  g.globalAlpha = 1;
}

// punkty kuli (spirala Fibonacciego), które zlatują się w bryłę wraz z postępem
const dots = Array.from({ length: 420 }, (_, i) => {
  const y = 1 - 2 * (i + .5) / 420, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, far: [Math.sin(i * 12.9) * 3, Math.sin(i * 78.2) * 3, Math.sin(i * 37.7) * 3] };
});
function shape(g, w, h, t, p) {
  const cos = Math.cos(t), sin = Math.sin(t), R = h * .38;
  dots.forEach((d, i) => {
    const k = Math.min(1, Math.max(0, p * 1.6 - i / dots.length * .6)), e = 1 - (1 - k) ** 3;
    const x = d.far[0] + (d.x - d.far[0]) * e, y = d.far[1] + (d.y - d.far[1]) * e, z = d.far[2] + (d.z - d.far[2]) * e;
    const rx = x * cos - z * sin, rz = x * sin + z * cos;
    g.globalAlpha = .35 + .65 * Math.max(0, Math.min(1, (rz + 1) / 2));
    g.fillStyle = k >= 1 ? '#fdb913' : '#b08a4a';
    g.fillRect(w / 2 + rx * R, h / 2 + y * R, 3, 3);
  });
  g.globalAlpha = 1;
}

// ułamek całej pracy; 3D ma dwa etapy (obrazek, potem bryła). 100% dopiero gdy plik jest gotowy
function part(s, kind) {
  let p = s.max ? s.value / s.max : 0;
  if (kind === '3d') p = s.stage.startsWith('Lepię') ? .25 + p * .75 : p * .25;
  return Math.min(.99, p);
}

function start(box, kind) {
  const wrap = make('div', 'live'), label = make('div', '', 'Zaczynam…'), bar = make('progress', '');
  const picture = make('img', kind === 'obraz' ? 'preview' : 'source'), canvas = make('canvas', '');
  picture.alt = ''; picture.hidden = true;
  canvas.width = 420; canvas.height = kind === '3d' ? 240 : 150;
  bar.max = 1; bar.value = 0;
  wrap.append(label, picture, ...(kind === 'obraz' ? [] : [canvas]), bar);
  box.prepend(wrap);
  const g = canvas.getContext('2d');
  // panel ma być widoczny; wywołane po chwili, bo jest jeszcze wstawiany
  const show = () => wrap.scrollIntoView({ block: 'nearest' });
  setTimeout(show);
  let done = false, p = 0, frame;
  const paint = now => {
    g.clearRect(0, 0, canvas.width, canvas.height);
    (kind === '3d' ? shape : music)(g, canvas.width, canvas.height, calm ? 0 : now / 1000, p);
    frame = requestAnimationFrame(paint);
  };
  if (kind !== 'obraz') frame = requestAnimationFrame(paint);
  (async () => {
    while (!done) {
      try {
        const s = await (await fetch('api/progress')).json();
        if (done) break;
        p = Math.max(p, part(s, kind));  // procent nigdy się nie cofa
        bar.value = p;
        label.textContent = `${s.stage} · ${Math.floor(p * 100)}%`;
        const src = kind === 'obraz' ? s.preview : s.source;
        if (src && picture.getAttribute('src') !== src) { picture.src = src; if (picture.hidden) { picture.hidden = false; picture.onload = () => { picture.onload = null; show(); }; } }
      } catch { /* podgląd to dodatek, generowanie idzie dalej */ }
      await new Promise(r => setTimeout(r, 250));
    }
  })();
  return () => { done = true; cancelAnimationFrame(frame); wrap.remove(); };
}

// gotowy obraz wyostrza się z dużych pikseli
function reveal(img) {
  if (calm) return;
  const run = () => {
    const c = make('canvas', 'made'), g = c.getContext('2d'), small = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    img.after(c); img.hidden = true;
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 1400), side = Math.max(1, Math.round(8 * (c.width / 8) ** k));
      small.width = small.height = side;
      small.getContext('2d').drawImage(img, 0, 0, side, side);
      g.imageSmoothingEnabled = false;
      g.drawImage(small, 0, 0, c.width, c.height);
      if (k < 1) requestAnimationFrame(step); else { c.remove(); img.hidden = false; }
    };
    requestAnimationFrame(step);
  };
  img.complete && img.naturalWidth ? run() : img.addEventListener('load', run, { once: true });
}

// prawdziwa fala gotowego utworu, ze złotym znacznikiem odtwarzania
async function wave(audio) {
  const canvas = make('canvas', 'wave'); canvas.width = 420; canvas.height = 70;
  audio.before(canvas);
  try {
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const data = (await ctx.decodeAudioData(await (await fetch(audio.getAttribute('src'))).arrayBuffer())).getChannelData(0);
    const n = 140, part = Math.floor(data.length / n), peaks = [];
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i * part; j < (i + 1) * part; j += 16) m = Math.max(m, Math.abs(data[j]));
      peaks.push(m);
    }
    const top = Math.max(...peaks, .01), g = canvas.getContext('2d');
    const paint = () => {
      const at = audio.currentTime / (audio.duration || 1);
      g.clearRect(0, 0, 420, 70);
      peaks.forEach((v, i) => { const h = 3 + v / top * 64; g.fillStyle = i / n < at ? '#fdb913' : '#c9b48a'; g.fillRect(i * 3, (70 - h) / 2, 2, h); });
    };
    paint();
    audio.addEventListener('timeupdate', paint);
    canvas.onclick = e => { if (audio.duration) audio.currentTime = e.offsetX / canvas.clientWidth * audio.duration; };
  } catch { canvas.remove(); }
}

window.Live = { start, part, reveal, wave };
})();
