'use strict';
// Zlecenia z telefonu: gdy włączone, laptop co kilka sekund sprawdza kolejkę swojego konta i odpowiada.
(() => {
const btn = document.querySelector('#phone-btn');
let on = localStorage.getItem('chicken-phone') === '1', running = false, recovered = false;
const label = text => { btn.textContent = '📱 ' + text; };

// pierwsza linia zlecenia z telefonu: ⟨czat|tryb|model⟩
function parse(prompt) {
  const m = prompt.match(/^⟨(\w+)\|(chat|code)\|(\w+)⟩\n/);
  return m ? { chat: m[1], mode: m[2], effort: m[3], text: prompt.slice(m[0].length) } : { chat: 'stare', mode: 'chat', effort: 'normalny', text: prompt };
}

// podgląd na żywo dla telefonu: częściowa odpowiedź (albo postęp) w polu answer, póki zlecenie ma status working
function live(db, id) {
  let next = null, writing = null;
  const flush = async () => {
    while (next !== null) {
      const answer = next.slice(0, 20000);
      next = null;
      await db.from('mobile_jobs').update({ answer }).eq('id', id).eq('status', 'working');
      await new Promise(r => setTimeout(r, 700));
    }
  };
  return {
    show(text) { next = text; writing ||= flush().catch(() => {}).finally(() => writing = null); },
    // przed zapisem wyniku: podgląd nie może go nadpisać
    async end() { next = null; await writing; }
  };
}

async function talk(job, messages, view) {
  const res = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: job.mode, effort: job.effort, coding: job.effort, messages }) });
  if (!res.ok) throw new Error('Serwer odpowiedział ' + res.status);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '', buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buf + value).split('\n');
    buf = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const d = JSON.parse(line);
      if (d.error) throw new Error(d.error);
      if (d.text) {
        text += d.text;
        // polecenia dla generatora nie pokazujemy
        if (!(job.mode === 'chat' && '[[GENERUJ'.startsWith(text.trimStart().slice(0, 9)))) view.show(text);
      }
      if (d.tokens) window.Konto.addTokens(d.tokens);
    }
  }
  return text;
}

// obraz, muzyka i 3D: generator na tym komputerze, plik przez prywatną chmurę konta
async function generate(db, kind, prompt, view) {
  label('Generuję dla telefonu…');
  let done = false, p = 0;
  const send = (stage, preview = '') => {
    const state = JSON.stringify({ kind, stage, p, preview });
    view.show('[[POSTEP]]' + (state.length < 19000 ? state : JSON.stringify({ kind, stage, p })));
  };
  send('Zaczynam…');
  const made = Studio.generate(kind, prompt).finally(() => done = true);
  made.catch(() => {});  // błąd łapie await niżej
  while (!done) {
    await new Promise(r => setTimeout(r, 1000));
    try {
      const s = await (await fetch('api/progress')).json();
      if (done || !s.stage) continue;
      p = Math.max(p, window.Live.part(s, kind));
      send(s.stage, s.preview);
    } catch { /* podgląd to dodatek */ }
  }
  const path = await made, name = path.split('/').pop();
  const blob = await (await fetch(path)).blob();
  const { error } = await db.storage.from('chmura').upload(`${window.Konto.uid()}/library/${name}`, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
  if (error) throw new Error('Plik powstał, ale nie zmieścił się w chmurze: ' + error.message);
  return `[[PLIK:${kind}:${name}]]`;
}

async function answer(db, job, history, view) {
  const direct = job.mode === 'chat' && intent(job.text);
  if (direct) return generate(db, ...direct, view);
  const text = await talk(job, [...history, { role: 'user', content: job.text }], view);
  const order = job.mode === 'chat' && text.match(/\[\[GENERUJ:\s*(obraz|muzyka|3d)\]\]\s*([^\n]*)/i);
  return order ? generate(db, order[1].toLowerCase(), order[2].trim() || job.text, view) : text;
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
    const view = live(db, job.id);
    let result;
    try {
      const task = parse(job.prompt);
      await window.Chats.sync();  // najpierw to, co doszło gdzie indziej
      const chat = window.Chats.find(task.chat);
      const old = await db.from('mobile_jobs').select('prompt,answer').eq('status', 'done').lt('id', job.id).order('id', { ascending: false }).limit(60);
      // pamięć rozmowy tylko z tego samego czatu
      const history = (old.data || []).map(j => ({ ...parse(j.prompt), answer: j.answer })).filter(j => j.chat === task.chat).slice(0, 6).reverse()
        .flatMap(j => [{ role: 'user', content: j.text }, { role: 'assistant', content: j.answer.startsWith('[[PLIK:') ? 'Gotowe, plik wygenerowany.' : j.answer }]);
      // cała rozmowa (także to, co pisane na komputerze) ma pierwszeństwo przed historią zleceń
      const memory = chat ? chat.messages.slice(-12).map(({ role, content }) => ({ role, content })) : history;
      result = { status: 'done', answer: (await answer(db, task, memory, view)).slice(0, 20000) };
      window.Chats.append(task, job.id, result.answer);
      await window.Chats.sync();  // czat w chmurze, zanim telefon zobaczy „gotowe”
    } catch (e) {
      result = { status: 'error', answer: String(e.message).slice(0, 2000) };
    } finally {
      clearInterval(alive);
      await view.end();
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
  if (on && window.Konto?.plan() !== 'ultra') tell('Zlecenia z telefonu są w planie Ultra. Zaloguj się na konto z tym planem.');
  tick();
};
// zegar w workerze: przeglądarka nie spowalnia go, gdy okno jest zminimalizowane
new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),5000)'], { type: 'text/javascript' }))).onmessage = tick;
tick();
})();
