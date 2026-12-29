'use strict';
// Projekty i Biblioteka. Kopie w chmurze: prywatny magazyn konta w Supabase (od planu Pro).
(() => {
const page = () => $('#page');
const paid = () => !!window.Konto?.uid() && window.Konto.plan() !== 'free';
const store = () => window.Konto.db().storage.from('chmura');
const size = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const call = async (url, body) => { const r = await post(url, body); if (r.error) throw new Error(r.error); return r; };
const toBlob = b64 => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]);
const toBase64 = blob => new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1] || ''); r.readAsDataURL(blob); });
const check = r => { if (r.error) throw new Error(r.error.message); return r.data; };

let status = '', warned = '', queue = Promise.resolve();
function say(text) { status = text; const e = $('#sync-status'); if (e) e.textContent = text; }

function open(title, ...content) {
  closePanel();
  current = null;
  list();
  document.querySelector('main').classList.remove('home');
  document.querySelector('main').classList.add('paging');
  $('#title').textContent = title;
  page().hidden = false;
  page().replaceChildren(...content);
}

async function info() {
  if (!window.Konto?.uid()) return null;
  try { return check(await window.Konto.db().rpc('cloud_info')); } catch { return null; }
}
const space = i => i ? `Chmura: ${size(i.used)} z ${size(i.quota)} (miejsce dzieli się po równo między konta z planem)` : 'Chmura: zaloguj się na Chicken Account';

// ---------- wysyłanie i pobieranie projektu ----------
async function cloudRow(p) {
  return p.cloudId ? check(await window.Konto.db().from('cloud_projects').select('id,files,updated_at').eq('id', p.cloudId).maybeSingle()) : null;
}
const newer = (row, p) => row && row.files.length && (!p.synced || new Date(row.updated_at) > new Date(p.synced));

async function push(p) {
  if (!p.cloud || !paid()) return;
  const table = () => window.Konto.db().from('cloud_projects');
  let row = await cloudRow(p);
  if (newer(row, p)) return say('Uwaga: „' + p.name + '”: w chmurze jest nowsza wersja. Otwórz Projekty i ją pobierz.');
  const { files, skipped } = await call('api/sync', { id: p.id, action: 'scan' });
  const old = new Map((row?.files || []).map(f => [f.path, f.hash]));
  const changed = files.filter(f => old.get(f.path) !== f.hash);
  const gone = (row?.files || []).filter(f => !files.some(x => x.path === f.path));
  if (row && !changed.length && !gone.length) return;
  const i = await info(), add = changed.reduce((s, f) => s + f.size, 0);
  if (i && i.used + add > i.quota) throw new Error(`brakuje miejsca w chmurze (zostało ${size(Math.max(0, i.quota - i.used))}, trzeba ${size(add)})`);
  if (!row) {
    row = check(await table().insert({ name: p.name, repo: p.repo || null }).select('id,files,updated_at').single());
    p.cloudId = row.id;
    await call('api/projects', { id: p.id, action: 'meta', cloudId: row.id });
  }
  const dir = `${window.Konto.uid()}/projects/${p.cloudId}/`;
  say('Zapisuję „' + p.name + '” w chmurze…');
  for (const f of changed) {
    const { data } = await call('api/sync', { id: p.id, action: 'read', path: f.path });
    check(await store().upload(dir + f.key, toBlob(data), { upsert: true, contentType: 'application/octet-stream' }));
  }
  if (gone.length) await store().remove(gone.map(f => dir + f.key));
  const saved = check(await table().update({ files, updated_at: new Date().toISOString() }).eq('id', p.cloudId).select('updated_at').single());
  p.synced = saved.updated_at;
  await call('api/projects', { id: p.id, action: 'meta', synced: saved.updated_at });
  say(`„${p.name}” zapisany w chmurze o ${new Date().toLocaleTimeString('pl')}` + (skipped.length ? ` · pominięte (hasła, klucze lub za duże): ${skipped.length}` : ''));
}

async function pull(p) {
  const row = await cloudRow(p);
  if (!row) throw new Error('tego projektu nie ma już w chmurze');
  const dir = `${window.Konto.uid()}/projects/${p.cloudId}/`;
  for (const [i, f] of row.files.entries()) {
    say(`Pobieram ${i + 1} z ${row.files.length}: ${f.path}`);
    const blob = check(await store().download(dir + f.key));
    await call('api/sync', { id: p.id, action: 'write', path: f.path, data: await toBase64(blob) });
  }
  p.synced = row.updated_at;
  await call('api/projects', { id: p.id, action: 'meta', synced: row.updated_at });
  say(`Pobrane: ${row.files.length} plików. Nadpisane wersje są w folderze .chicken-backup.`);
}

// zalogowane konto z planem trzyma zdjęcia, modele i muzykę także w chmurze
async function backupLibrary(files, cloud, progress = () => {}) {
  const dir = window.Konto.uid() + '/library';
  for (const f of files) {
    if (cloud.some(c => c.name === f.name) || f.size > 20971520) continue;
    const i = await info();
    if (!i || i.used + f.size > i.quota) continue;
    progress('Wysyłam do chmury: ' + f.name);
    const res = await fetch('media/' + f.name);
    if (!res.ok) continue;  // usunięty w międzyczasie: strony błędu nie wysyłamy
    const blob = await res.blob();
    if (!(await store().upload(dir + '/' + f.name, blob, { contentType: 'application/octet-stream' })).error) cloud.push({ name: f.name });
  }
}
let known = 0;
async function syncLibrary() {
  const { files } = await (await fetch('api/library')).json();
  if (files.length === known) return;
  const cloud = (await store().list(window.Konto.uid() + '/library', { limit: 1000 })).data;
  if (!cloud) return;
  await backupLibrary(files, cloud);
  known = files.length;
}

// po każdej zmianie, przy końcu limitu, co minutę i przed zamknięciem: jedna synchronizacja naraz
window.chickenSync = () => queue = queue.then(async () => {
  if (!paid()) return;
  await window.Chats?.sync();
  await syncLibrary();
  const { projects, folder } = await (await fetch('api/projects')).json();
  const p = projects.find(x => x.folder === folder && x.cloud);
  if (p) await push(p);
}).catch(e => {
  say('Uwaga, kopia w chmurze: ' + e.message);
  if (warned !== e.message) { warned = e.message; tell('Nie zapisałem kopii w chmurze: ' + e.message); }
});
setInterval(() => window.chickenSync(), 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden) window.chickenSync(); });

// ---------- strona Projekty ----------
async function use(p) {
  await call('api/projects', { id: p.id, action: 'open' });
  folderChanged(p.folder);
  setMode('code');
  if (p.cloud && paid() && newer(await cloudRow(p), p) && await ask(`W chmurze jest nowsza wersja „${p.name}”. Pobrać ją do folderu ${p.folder}? Zmienione pliki trafią też do .chicken-backup.`, 'Pobierz')) await pull(p);
  window.chickenSync();
}

async function download(row) {
  await tell(`Wybierz pusty folder na projekt „${row.name}”.`);
  const p = await call('api/projects', { action: 'create', name: row.name, cloud: true, cloudId: row.id });
  folderChanged(p.folder);
  await pull(p);
  await showProjects();
}

const guard = fn => async () => { try { await fn(); } catch (e) { tell('Nie udało się: ' + e.message); } };

async function showProjects() {
  const head = el('div', 'page-head'), add = icon('plus', button('Nowy projekt', newProject)), note = el('small', '', 'Ładuję…');
  add.className = 'primary';
  head.append(note, add);
  const grid = el('div', 'grid'), state = el('small', '', status);
  state.id = 'sync-status';
  open('Projekty', head, state, grid);
  const { projects } = await (await fetch('api/projects')).json();
  let rows = [];
  if (window.Konto?.uid()) rows = (await window.Konto.db().from('cloud_projects').select('id,name,updated_at,files')).data || [];
  note.textContent = paid() ? space(await info()) + ` · projekty w chmurze: ${rows.length}${window.Konto.plan() === 'ultra' ? ' (bez limitu)' : ' z 3'}` : '';
  for (const p of projects) {
    const card = el('div', 'card'), row = el('div');
    row.append(button('Otwórz', guard(() => use(p))),
      ...(!paid() ? [] : [p.cloud ? icon('cloud', button('Zapisz teraz', guard(async () => { warned = ''; await push(p); await showProjects(); })))
        : icon('cloud', button('Włącz kopię', guard(async () => {
          p.cloud = true; await call('api/projects', { id: p.id, action: 'meta', cloud: true }); await push(p); await showProjects();
        })))]),
      button('Usuń z listy', guard(async () => { if (await ask(`Usunąć „${p.name}” z listy? Pliki na dysku i kopia w chmurze zostają.`, 'Usuń')) { await call('api/projects', { id: p.id, action: 'forget' }); await showProjects(); } })));
    card.append(icon(p.cloud ? 'cloud' : 'projects', el('b', '', p.name)), el('small', '', p.folder), el('small', '', p.repo || ''), row);
    grid.append(card);
  }
  for (const r of rows) {
    const here = projects.some(p => p.cloudId === r.id), card = el('div', 'card'), row = el('div');
    if (!here) row.append(button('Pobierz na ten komputer', guard(() => download(r))));
    row.append(button('Usuń z chmury', guard(async () => {
      if (!await ask(`Usunąć kopię „${r.name}” z chmury? Tego nie da się cofnąć. Pliki na komputerze zostają.`, 'Usuń z chmury')) return;
      const dir = `${window.Konto.uid()}/projects/${r.id}/`;
      if (r.files.length) check(await store().remove(r.files.map(f => dir + f.key)));
      check(await window.Konto.db().from('cloud_projects').delete().eq('id', r.id));
      for (const p of projects.filter(p => p.cloudId === r.id)) await call('api/projects', { id: p.id, action: 'meta', cloud: false, cloudId: '', synced: '' });
      await showProjects();
    })));
    card.append(icon('cloud', el('b', '', r.name)), el('small', '', `W chmurze: ${r.files.length} plików, ${size(r.files.reduce((s, f) => s + f.size, 0))}` + (here ? ' · jest też tutaj' : ' · nie ma go na tym komputerze')), row);
    grid.append(card);
  }
  if (!grid.children.length) grid.append(el('small', '', 'Nie masz jeszcze projektów.'));
}

function newProject() {
  $('#project-form').reset();
  $('#where-cloud').disabled = !paid();
  $('#cloud-note').textContent = paid() ? 'Hasła i klucze (.env, *.pem itp.) nie są wysyłane.' : '';
  $('#project').showModal();
}
$('#project-close').onclick = () => $('#project').close();
$('#project-form').onsubmit = async e => {
  e.preventDefault();
  const body = { action: 'create', name: $('#project-name').value, repo: $('#project-repo').value, cloud: $('#project-form').where.value === 'cloud' };
  $('#project').close();
  try {
    const p = await call('api/projects', body);
    folderChanged(p.folder);
    if (p.cloud) await push(p);
    await showProjects();
  } catch (x) { tell(x.message); }
};

// ---------- strona Biblioteka ----------
// duży podgląd; strzałkami przechodzi się po kolejnych plikach z listy
let shown = [], at = 0;
function preview(i) {
  at = (i + shown.length) % shown.length;
  const f = shown[at], url = 'media/' + f.name, is3d = f.name.endsWith('.glb'), isImage = /\.(png|jpg)$/.test(f.name);
  const view = el(is3d ? 'model-viewer' : isImage ? 'img' : 'audio');
  view.setAttribute('src', url);
  if (is3d) { view.setAttribute('camera-controls', ''); view.setAttribute('auto-rotate', ''); } else if (!isImage) { view.controls = true; view.autoplay = true; }
  const get = icon('download', el('a', '', 'Pobierz')); get.href = url; get.download = f.name;
  const bar = el('div');
  if (shown.length > 1) bar.append(button('‹ Poprzedni', () => preview(at - 1)), button('Następny ›', () => preview(at + 1)));
  bar.append(el('small', '', new Date(f.time * 1000).toLocaleString('pl') + ' · ' + size(f.size)), get);
  $('#preview-body').replaceChildren(view, bar);
  if (!$('#preview').open) $('#preview').showModal();
}
$('#preview-close').onclick = () => $('#preview').close();
$('#preview').onclose = () => $('#preview-body').replaceChildren();  // zatrzymuje muzykę
$('#preview').onclick = e => { if (e.target === $('#preview')) $('#preview').close(); };
$('#preview').onkeydown = e => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step && e.target.tagName !== 'AUDIO') preview(at + step); };
// klik otwiera podgląd; przeciąganie (obracanie modelu) już nie
function opens(element, i) {
  let from;
  element.classList.add('zoom');
  element.onpointerdown = e => { from = [e.clientX, e.clientY]; };
  element.onclick = e => { if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6) preview(i); };
}

// usuwa plik z komputera i z chmury; po kolei z synchronizacją, żeby kopia nie wróciła w trakcie
async function remove(name, inCloud) {
  const where = inCloud ? 'z tego komputera i z chmury' : 'z tego komputera';
  if (!await ask(`Usunąć ${name} ${where}? Tego nie da się cofnąć. W rozmowach, w których jest ten plik, przestanie się wyświetlać.`, 'Usuń')) return;
  const job = queue.then(async () => {
    if (inCloud) check(await store().remove([window.Konto.uid() + '/library/' + name]));  // najpierw chmura: gdy się nie uda, nic nie ginie
    await call('api/library', { name, action: 'delete' });
    known = 0;
  });
  queue = job.catch(() => {});
  await job;
  await showLibrary();
}

const KINDS = [['Wszystko', /./], ['Zdjęcia', /\.(png|jpg)$/], ['Modele 3D', /\.glb$/], ['Muzyka', /\.(flac|mp3|wav)$/]];
let kind = 0;

async function showLibrary() {
  const tabs = el('div', 'page-head'), grid = el('div', 'grid'), note = el('small', '', 'Ładuję…');
  KINDS.forEach(([name], i) => { const b = button(name, () => { kind = i; showLibrary(); }); if (i === kind) b.className = 'on'; tabs.append(b); });
  open('Biblioteka', tabs, note, grid);
  const { files } = await (await fetch('api/library')).json();
  const dir = window.Konto?.uid() + '/library';
  let cloud = window.Konto?.uid() ? (await store().list(dir, { limit: 1000 })).data || [] : [];
  if (paid()) { await backupLibrary(files, cloud, t => note.textContent = t); }
  if (page().firstChild !== tabs) return;  // użytkownik przeszedł już gdzie indziej
  note.textContent = paid() ? space(await info()) : '';
  shown = files.filter(f => KINDS[kind][1].test(f.name));
  const local = new Set(files.map(f => f.name));
  for (const f of [...files, ...cloud.filter(c => !local.has(c.name))]) {
    if (!KINDS[kind][1].test(f.name)) continue;
    const card = el('div', 'card'), url = 'media/' + f.name, here = local.has(f.name);
    const drop = icon('trash', button('Usuń', guard(() => remove(f.name, cloud.some(c => c.name === f.name)))));
    if (!here) {
      card.append(icon('cloud', el('b', '', f.name)), button('Pobierz z chmury', guard(async () => {
        const blob = check(await store().download(dir + '/' + f.name));
        await call('api/library', { name: f.name, data: await toBase64(blob) });
        await showLibrary();
      })), drop);
    } else {
      const is3d = f.name.endsWith('.glb'), isImage = /\.(png|jpg)$/.test(f.name);
      const view = el(is3d ? 'model-viewer' : isImage ? 'img' : 'audio');
      view.setAttribute('src', url);
      if (is3d) { view.setAttribute('camera-controls', ''); view.setAttribute('auto-rotate', ''); } else if (isImage) view.loading = 'lazy'; else view.controls = true;
      const get = icon('download', el('a', '', 'Pobierz')); get.href = url; get.download = f.name;
      const i = shown.indexOf(f);
      if (is3d || isImage) opens(view, i);
      card.append(view, ...(is3d || isImage ? [] : [icon('expand', button('Powiększ', () => preview(i)))]), el('small', '', new Date(f.time * 1000).toLocaleString('pl') + ' · ' + size(f.size) + (cloud.some(c => c.name === f.name) ? ' · w chmurze' : '')), get, drop);
    }
    grid.append(card);
  }
  if (!grid.children.length) grid.append(el('small', '', 'Tu pojawią się Twoje zdjęcia, modele 3D i muzyka.'));
}

// „jestem z innego komputera” w rozmowie → propozycja pobrania projektów
async function fromOtherDevice() {
  if (!paid()) return false;
  const { data } = await window.Konto.db().from('cloud_projects').select('id');
  if (!data?.length || !await ask('Masz projekty zapisane w chmurze. Pobrać pliki na ten komputer?', 'Pokaż projekty')) return false;
  $('#input').value = '';
  showProjects();
  return true;
}

window.Projects = { fromOtherDevice };
$('#projects-btn').onclick = () => { if (!busy) showProjects(); };
$('#library-btn').onclick = () => { if (!busy) showLibrary(); };
})();
