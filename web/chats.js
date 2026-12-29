'use strict';
// Te same czaty na komputerze i telefonie: każdy czat to plik <konto>/chats/<id>.json w prywatnej chmurze (od Pro).
(() => {
let queue = Promise.resolve();
const newId = () => Math.random().toString(36).slice(2, 10);
const sign = c => JSON.stringify([c.title, c.mode, c.messages, c.tokens]);

async function run() {
  const uid = window.Konto?.uid();
  if (!uid || window.Konto.plan() === 'free') return;
  const store = window.Konto.db().storage.from('chmura'), dir = uid + '/chats';
  const key = 'chicken-chat-sync-' + uid;
  const seen = JSON.parse(localStorage.getItem(key) || '{}');  // id -> { sig, at } z ostatniej synchronizacji
  const check = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const files = new Map(check(await store.list(dir, { limit: 1000 })).map(f => [f.name.replace(/\.json$/, ''), f.updated_at]));
  const put = async (id, data) => check(await store.upload(`${dir}/${id}.json`, new Blob([JSON.stringify(data)], { type: 'application/json' }), { upsert: true, cacheControl: '0' }));
  const get = async id => {
    const { signedUrl } = check(await store.createSignedUrl(`${dir}/${id}.json`, 60));
    return (await fetch(signedUrl, { cache: 'no-store' })).json();
  };
  let changed = false;
  const keep = () => { localStorage.setItem(key, JSON.stringify(seen)); };

  // z chmury: nowe i zmienione gdzie indziej
  for (const [id, at] of files) {
    if (seen[id]?.at === at) continue;
    const remote = await get(id);
    const local = chats.find(c => c.id === id);
    if (local && ((busy && local === current) || local.messages.some(m => m.live))) continue;  // w trakcie odpowiedzi nie ruszamy
    if (remote.deleted) {
      if (local) { chats = chats.filter(c => c !== local); if (current === local) current = null; changed = true; }
      seen[id] = { at, gone: true };
      continue;
    }
    const data = { id, owner: uid, title: remote.title, mode: remote.mode, messages: remote.messages, tokens: remote.tokens || 0 };
    // zmieniony po obu stronach: zostaje dłuższa rozmowa
    if (local && seen[id] && sign(local) !== seen[id].sig && local.messages.length >= data.messages.length) { seen[id].at = at; continue; }
    if (local) Object.assign(local, data); else chats.unshift(data);
    seen[id] = { sig: sign(data), at };
    changed = true;
  }

  // do chmury: nowe i zmienione tutaj (czaty innego konta zostają tylko na komputerze)
  for (const chat of chats) {
    if ((chat.owner && chat.owner !== uid) || (busy && chat === current) || !chat.messages.length || chat.messages.some(m => m.live)) continue;
    if (!chat.id) { chat.id = newId(); changed = true; }
    if (!chat.owner) { chat.owner = uid; changed = true; }
    const sig = sign(chat);
    if (seen[chat.id]?.sig === sig) continue;
    await put(chat.id, { title: chat.title, mode: chat.mode, messages: chat.messages, tokens: chat.tokens });
    seen[chat.id] = { sig };  // datę z chmury dopisze następne przejście
  }

  // usunięte tutaj: zostawiamy znacznik, żeby telefon też usunął
  for (const [id, was] of Object.entries(seen)) {
    if (was.gone || chats.some(c => c.id === id)) continue;
    await put(id, { deleted: true });
    seen[id] = { gone: true };
  }

  keep();
  if (changed) {
    save();
    if (!busy) document.querySelector('main').classList.contains('paging') ? list() : draw();
  }
}

window.Chats = {
  sync: () => queue = queue.then(run).catch(e => console.warn('czaty:', e.message)),
  find: id => chats.find(c => c.id === id),
  // zlecenie z telefonu widać w tym samym czacie na komputerze od razu, z odpowiedzią pisaną na żywo
  start(task, job) {
    let chat = chats.find(c => c.id === task.chat);
    if (!chat) { chat = { id: task.chat, owner: window.Konto.uid(), title: task.text.slice(0, 40), mode: task.mode, messages: [], tokens: 0 }; chats.unshift(chat); }
    let at = chat.messages.findIndex(m => m.job === job);  // zlecenie wznowione po zamknięciu aplikacji
    if (at < 0) at = chat.messages.push({ role: 'user', content: task.text, job }) - 1;
    const reply = { role: 'assistant', content: 'Piszę…', live: true };
    chat.messages.splice(at + 1, 1, reply);
    let drawnAt = 0;
    const show = () => {
      if (busy || document.querySelector('main').classList.contains('paging')) return list();
      current === chat ? draw() : list();
    };
    save(); show();
    return {
      memory: chat.messages.slice(0, at).slice(-12).map(({ role, content }) => ({ role, content })),
      // making: co teraz powstaje (obraz, muzyka, 3d), żeby pokazać animację; bez zmian nie przerysowujemy
      set(text, making) {
        const next = text || 'Piszę…', starts = making !== reply.making;
        if (!starts && next === reply.content) return;
        Object.assign(reply, { content: next, making });
        if (current === chat && (starts || Date.now() - drawnAt > 500)) { drawnAt = Date.now(); show(); }
      },
      done(text, made) {
        const file = text.match(/^\[\[PLIK:(obraz|muzyka|3d):([\w-]+\.\w+)\]\]$/);
        delete reply.live;
        delete reply.making;
        Object.assign(reply, file ? { content: 'Gotowe:', media: 'media/' + file[2], kind: file[1], ask: made || task.text } : { content: text });
        save(); show();
      }
    };
  }
};
setInterval(window.Chats.sync, 8000);
addEventListener('konto', () => window.Chats.sync());
})();
