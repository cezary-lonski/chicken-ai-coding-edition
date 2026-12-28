'use strict';
// Ekran instalacji Studia AI i generowanie obrazów/muzyki
(() => {
const q = s => document.querySelector(s);
const dialog = q('#studio');
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const gb = n => (n / 1e9).toFixed(1).replace('.', ',') + ' GB';
let timer = null, ready = false;

async function check() {
  clearTimeout(timer);
  const s = await (await fetch('api/studio')).json();
  ready = s.installed;
  q('#studio-btn').textContent = ready ? 'Studio ✓' : s.running ? 'Instaluję ' + Math.floor(100 * s.done / s.total) + '%' : 'Zainstaluj Studio';
  q('#studio-progress').hidden = !s.running && !ready;
  q('#studio-progress').max = s.total;
  q('#studio-progress').value = ready ? s.total : s.done;
  const left = s.speed > 0 ? Math.ceil((s.total - s.done) / s.speed / 60) : 0;
  q('#studio-status').textContent = s.error ? 'Błąd: ' + s.error : ready ? 'Studio zainstalowane!' :
    s.running ? `${s.step} · ${gb(s.done)} z ${gb(s.total)}` + (left ? ` · zostało ok. ${left} min` : '') : '';
  q('#studio-install').hidden = ready || s.running;
  if (s.running) timer = setTimeout(check, 1500);
  return s;
}

async function generate(kind, prompt, extra) {
  if (!ready && !(await check()).installed) { dialog.showModal(); throw new Error('Najpierw zainstaluj Studio AI.'); }
  if ((window.Konto?.plan() || 'free') === 'free') throw new Error('Obrazy, muzyka i 3D są od planu Pro (kurczak.lonski.pl/przelew).');
  const exact = q({ obraz: '#graphic', muzyka: '#music', '3d': '#three' }[kind]).value === 'dokładny';
  const r = await (await post('api/generate', { kind, prompt, exact, ...extra })).json();
  if (r.error) throw new Error(r.error);
  return r.url;
}

window.Studio = { generate };
q('#studio-btn').onclick = () => { dialog.showModal(); check(); };
q('#studio-later').onclick = () => { localStorage.setItem('chicken-studio-later', '1'); dialog.close(); };
q('#studio-install').onclick = async () => { await post('api/studio/install', {}); check(); };
check().then(s => { if (!s.installed && !s.running && !localStorage.getItem('chicken-studio-later')) dialog.showModal(); }).catch(() => {});
})();
