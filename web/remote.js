'use strict';
// Zlecenia z telefonu: gdy włączone, laptop co kilka sekund sprawdza kolejkę swojego konta i odpowiada.
(() => {
const btn = document.querySelector('#phone-btn');
let on = localStorage.getItem('chicken-phone') === '1', running = false, recovered = false;
const label = text => { btn.textContent = '📱 ' + text; };

async function answer(messages) {
  const res = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'chat', messages }) });
  if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
  let text = '';
  for (const line of (await res.text()).split('\n').filter(Boolean)) {
    const d = JSON.parse(line);
    if (d.error) throw new Error(d.error);
    if (d.text) text += d.text;
    if (d.tokens) window.Konto.addTokens(d.tokens);
  }
  return text;
}

async function tick() {
  if (!on) return label('Telefon: wył.');
  if (running) return;
  const db = window.Konto?.db();
  if (!db || window.Konto.plan() !== 'ultra') return label('Telefon: wymaga konta Ultra');
  running = true;
  try {
    const ping = await db.rpc('mobile_ping');
    if (ping.error) throw ping.error;
    label('W gotowości');
    if (!recovered) { // zlecenia przerwane zamknięciem aplikacji wracają do kolejki
      await db.from('mobile_jobs').update({ status: 'new' }).eq('status', 'working');
      recovered = true;
    }
    const next = await db.from('mobile_jobs').select('id,prompt').eq('status', 'new').order('id').limit(1);
    if (next.error) throw next.error;
    const job = next.data[0];
    if (!job) return;
    const claim = await db.from('mobile_jobs').update({ status: 'working' }).eq('id', job.id).eq('status', 'new').select('id');
    if (claim.error) throw claim.error;
    if (!claim.data.length) return;
    label('Robię zlecenie…');
    // podczas długiej odpowiedzi telefon nadal widzi, że laptop żyje
    const alive = setInterval(() => db.rpc('mobile_ping').then(() => {}), 10000);
    let result;
    try {
      const old = await db.from('mobile_jobs').select('prompt,answer').eq('status', 'done').lt('id', job.id).order('id', { ascending: false }).limit(6);
      const history = (old.data || []).reverse().flatMap(j => [{ role: 'user', content: j.prompt }, { role: 'assistant', content: j.answer }]);
      result = { status: 'done', answer: (await answer([...history, { role: 'user', content: job.prompt }])).slice(0, 20000) };
    } catch (e) {
      result = { status: 'error', answer: String(e.message).slice(0, 2000) };
    } finally {
      clearInterval(alive);
    }
    const saved = await db.from('mobile_jobs').update(result).eq('id', job.id);
    if (saved.error) { recovered = false; throw saved.error; }
    label('W gotowości');
  } catch {
    label('Telefon: brak połączenia');
  } finally {
    running = false;
  }
}

btn.onclick = () => {
  on = !on;
  localStorage.setItem('chicken-phone', on ? '1' : '0');
  if (on && window.Konto?.plan() !== 'ultra') alert('Zlecenia z telefonu są w planie Ultra. Zaloguj się na konto z tym planem.');
  tick();
};
// zegar w workerze: przeglądarka nie spowalnia go, gdy okno jest zminimalizowane
new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),5000)'], { type: 'text/javascript' }))).onmessage = tick;
tick();
})();
