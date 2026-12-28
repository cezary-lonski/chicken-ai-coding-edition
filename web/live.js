'use strict';
// Podgląd generowania (animacje w anim.js) i fala gotowego utworu
(() => {
const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ułamek całej pracy; 3D ma dwa etapy (obrazek, potem bryła). 100% dopiero gdy plik jest gotowy
function part(s, kind) {
  let p = s.max ? s.value / s.max : 0;
  if (kind === '3d') p = s.stage.startsWith('Lepię') ? .25 + p * .75 : p * .25;
  return Math.min(.99, p);
}

function start(box, kind) {
  const wrap = make('div', 'live'), label = make('div', '', 'Zaczynam…'), bar = make('progress', '');
  const picture = make('img', kind === 'obraz' ? 'preview' : 'source');
  picture.alt = ''; picture.hidden = true;
  bar.max = 1; bar.value = 0;
  let done = false, p = 0;
  // obraz: podgląd silnika widać w otwierającym się jajku, sam <img> jest tylko źródłem
  wrap.append(label, Anim.canvas(kind, () => p, () => picture), ...(kind === 'obraz' ? [] : [picture]), bar);
  box.prepend(wrap);
  // panel ma być widoczny; wywołane po chwili, bo jest jeszcze wstawiany
  const show = () => wrap.scrollIntoView({ block: 'nearest' });
  setTimeout(show);
  (async () => {
    while (!done) {
      try {
        const s = await (await fetch('api/progress')).json();
        if (done) break;
        p = Math.max(p, part(s, kind));  // procent nigdy się nie cofa
        bar.value = p;
        label.textContent = `${s.stage || 'Zaczynam…'} · ${Math.floor(p * 100)}%`;
        const src = kind === 'obraz' ? s.preview : s.source;
        if (src && picture.getAttribute('src') !== src) { picture.src = src; if (kind !== 'obraz' && picture.hidden) { picture.hidden = false; picture.onload = () => { picture.onload = null; show(); }; } }
      } catch { /* podgląd to dodatek, generowanie idzie dalej */ }
      await new Promise(r => setTimeout(r, 250));
    }
  })();
  return () => { done = true; wrap.remove(); };
}

// gotowy obraz wykluwa się z jajka
function reveal(img) {
  if (calm) return;
  const run = () => {
    const c = make('canvas', 'made'), g = c.getContext('2d');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    img.after(c); img.hidden = true;
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 2000);
      Anim.hatch(g, c.width, c.height, now / 1000, k * 1.05, img);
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
