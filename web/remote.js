'use strict';
// Zlecenia z telefonu: gdy włączone, laptop co kilka sekund sprawdza kolejkę swojego konta i odpowiada.
(() => {
const btn = document.querySelector('#phone-btn');
let on = localStorage.getItem('chicken-phone') === '1', running = false, recovered = false;
const label = text => { btn.textContent = text; };

// pierwsza linia zlecenia z telefonu: ⟨czat|tryb|model⟩
function parse(prompt) {
  const m = prompt.match(/^⟨(\w+)\|(chat|code)\|(\w+)⟩\n/);
  return m ? { chat: m[1], mode: m[2], effort: m[3], text: prompt.slice(m[0].length) } : { chat: 'stare', mode: 'chat', effort: 'normalny', text: prompt };
}

async function talk(job, messages, onText, signal) {
  const res = await fetch('api/chat', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: job.mode, effort: job.effort, coding: job.effort, messages }) });
  if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let text = '', rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    const lines = (rest + decoder.decode(value, { stream: !done })).split('\n');
    rest = done ? '' : lines.pop();
    for (const line of lines.filter(Boolean)) {
      const d = JSON.parse(line);
      if (d.error) throw new Error(d.error);
      if (d.text) { text += d.text; onText(text.split('[[')[0]); }  // polecenia dla generatora nie pokazujemy
      if (d.tokens) window.Konto.addTokens(d.tokens);
    }
    if (done) return text;
  }
}

// obraz, muzyka i 3D: generator na tym komputerze, plik przez prywatną chmurę konta
// podgląd dla telefonu: mały, żeby zmieścił się w polu zlecenia
async function shrink(src) {
  if (!src) return '';
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  c.getContext('2d').drawImage(img, 0, 0, 160, 160);
  return c.toDataURL('image/jpeg', .7);
}

async function generate(db, kind, prompt, report, extra) {
  label('Generuję dla telefonu…');
  let done = false, p = 0;
  // postęp jedzie w polu answer jako [[POSTEP]]{...}; limit pola to 20000 znaków, więc za duży podgląd pomijamy
  const send = (stage, preview = '') => {
    const state = JSON.stringify({ kind, stage, p, preview });
    report('[[POSTEP]]' + (state.length < 19000 ? state : JSON.stringify({ kind, stage, p })));
  };
  send('Zaczynam…');
  const made = Studio.generate(kind, prompt, extra).finally(() => done = true);
  made.catch(() => {});  // błąd łapie await niżej
  while (!done) {
    await new Promise(r => setTimeout(r, 1000));
    try {
      const s = await (await fetch('api/progress')).json();
      if (done || !s.stage) continue;
      p = Math.max(p, window.Live.part(s, kind));
      send(s.stage, await shrink(s.preview));
    } catch { /* podgląd to dodatek */ }
  }
  const path = await made, name = path.split('/').pop();
  const blob = await (await fetch(path)).blob();
  const { error } = await db.storage.from('chmura').upload(`${window.Konto.uid()}/library/${name}`, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
  if (error) throw new Error('Plik powstał, ale nie zmieścił się w chmurze: ' + error.message);
  return `[[PLIK:${kind}:${name}]]`;
}

async function answer(db, job, history, onText, report, signal) {
  const last = job.mode === 'chat' ? lastMade(window.Chats.find(job.chat)?.messages) : null;
  const create = async (kind, text, plan) => {
    // animacja rusza od razu, także gdy model dopiero czyta polecenie
    report('[[POSTEP]]' + JSON.stringify({ kind, stage: 'Czytam, co mam zrobić…', p: 0 }));
    plan ||= await brief(text, kind, last);
    job.made = plan.opis;
    signal.throwIfAborted();  // Stop wciśnięty, zanim generator ruszył
    return generate(db, plan.kind, plan.prompt ? plan.opis : text, report, extras(plan, last));
  };
  const direct = job.mode === 'chat' && intent(job.text);
  if (direct) return create(...direct);
  if (last) {
    const plan = await brief(job.text, null, last);
    if (plan.akcja === 'zmiana') return create(plan.kind, job.text, plan);
  }
  signal.throwIfAborted();
  const text = await talk(job, [...history, { role: 'user', content: job.text }], onText, signal);
  const order = job.mode === 'chat' && text.match(/\[\[GENERUJ:\s*(obraz|muzyka|3d)\]\]\s*([^\n]*)/i);
  if (!order) return text;
  return create(order[1].toLowerCase(), order[2].trim() || job.text);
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
    let result, view, sent = 0, writing = Promise.resolve(), partial = '';
    // Stop: z przycisku na komputerze albo z telefonu (zlecenie przestaje być „working”)
    const ctl = new AbortController();
    const stop = () => { if (!ctl.signal.aborted) { ctl.abort(); cancel(); } };
    window.zdalne = { stop };
    const watch = setInterval(async () => {
      const { data } = await db.from('mobile_jobs').select('status').eq('id', job.id);
      if (data && data[0]?.status !== 'working') stop();
    }, 2000);
    try {
      const task = parse(job.prompt);
      await window.Chats.sync();  // najpierw to, co doszło gdzie indziej
      const known = window.Chats.find(task.chat)?.messages.length;
      view = window.Chats.start(task, job.id);
      let memory = view.memory;
      if (!known) {  // rozmowa sprzed synchronizacji: pamięć z dawnych zleceń tego czatu
        const old = await db.from('mobile_jobs').select('prompt,answer').eq('status', 'done').lt('id', job.id).order('id', { ascending: false }).limit(60);
        memory = (old.data || []).map(j => ({ ...parse(j.prompt), answer: j.answer })).filter(j => j.chat === task.chat).slice(0, 6).reverse()
          .flatMap(j => [{ role: 'user', content: j.text }, { role: 'assistant', content: j.answer.startsWith('[[PLIK:') ? 'Gotowe, plik wygenerowany.' : j.answer }]);
      }
      // telefon widzi odpowiedź, gdy się pisze (albo postęp generatora): co chwilę dosyłamy to, co już jest
      const send = text => {
        if (Date.now() - sent < 900) return;
        sent = Date.now();
        writing = writing.then(() => db.from('mobile_jobs').update({ answer: text.slice(0, 20000) }).eq('id', job.id).eq('status', 'working')).then(() => {}, () => {});
      };
      const live = text => { partial = text; view.set(text); send(text); };
      const report = text => {
        let making;
        try { making = JSON.parse(text.slice('[[POSTEP]]'.length)).kind; } catch { /* sam napis */ }
        view.set('Generuję…', making);
        send(text);
      };
      result = { status: 'done', answer: (await answer(db, task, memory, live, report, ctl.signal)).slice(0, 20000) };
      view.done(result.answer, task.made);
      await window.Chats.sync();  // czat w chmurze, zanim telefon zobaczy „gotowe”
    } catch (e) {
      result = ctl.signal.aborted
        ? { status: 'done', answer: (partial ? partial + '\n\n' : '') + '(zatrzymano)' }
        : { status: 'error', answer: String(e.message).slice(0, 2000) };
      view?.done(ctl.signal.aborted ? result.answer : 'Błąd: ' + result.answer);
    } finally {
      clearInterval(alive);
      clearInterval(watch);
      window.zdalne = null;
    }
    await writing;
    // zatrzymane z telefonu ma już swój wpis; wynik z komputera go nie nadpisuje, chyba że to Stop stąd
    const saved = await db.from('mobile_jobs').update(result).eq('id', job.id).eq('status', 'working');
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
  if (on && window.Konto?.plan() !== 'ultra') tell('Zlecenia z telefonu są w planie Ultra. Zaloguj się na konto z tym planem.');
  tick();
};
// zegar w workerze: przeglądarka nie spowalnia go, gdy okno jest zminimalizowane
new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),2000)'], { type: 'text/javascript' }))).onmessage = tick;
tick();
})();
