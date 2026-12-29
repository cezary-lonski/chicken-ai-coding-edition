'use strict';
// AI obsługuje boczną przeglądarkę: patrzy na stronę, klika, pisze i naciska klawisze (tylko w oknie aplikacji)
(() => {
const waiting = new Map();
let last = 0;
window.chrome?.webview?.addEventListener('message', e => {
  const reply = JSON.parse(e.data), done = waiting.get(reply.id);
  if (!done) return;
  waiting.delete(reply.id);
  reply.error ? done.fail(new Error(reply.error)) : done.ok(reply.result);
});
// polecenie DevTools dla strony w panelu; stare okno aplikacji nie odpowie
function cdp(method, params = {}) {
  const id = ++last;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    setTimeout(() => { if (waiting.delete(id)) fail(new Error('Przeglądarka nie odpowiada. Zamknij aplikację i otwórz ją ponownie.')); }, 20000);
    window.chrome.webview.postMessage('cdp:' + JSON.stringify({ id, method, params }));
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = async code => (await cdp('Runtime.evaluate', { expression: code, returnByValue: true })).result?.value;

// widoczne rzeczy do kliknięcia dostają numery, żeby model mógł je wskazać
const LOOK = `(() => {
  const items = [], real = 'a[href],button,input,textarea,select,summary,[role=button],[onclick]';
  document.querySelectorAll('[data-ck]').forEach(e => e.removeAttribute('data-ck'));
  // karty gier to zwykłe bloki z kursorem „rączka”, więc ich też szukamy
  const pointer = e => e && getComputedStyle(e).cursor === 'pointer';
  const all = [...document.querySelectorAll('body *')].filter(e => e.matches(real + ',canvas') || pointer(e) && !pointer(e.parentElement));
  for (const e of all) {
    if (e.parentElement.closest('[data-ck]')) continue;  // obrazek w karcie to ta sama karta
    const r = e.getBoundingClientRect();
    if (items.length >= 40 || r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(e).visibility === 'hidden') continue;
    const tag = e.tagName === 'CANVAS' ? 'plansza gry' : e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' ? 'pole' : e.tagName === 'A' ? 'link' : 'przycisk';
    const label = (e.innerText || e.getAttribute('aria-label') || e.placeholder || e.title || e.value || e.querySelector('img')?.alt || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
    e.setAttribute('data-ck', items.length);
    items.push({ n: items.length, tag, label, secret: e.type === 'password' });
  }
  return { url: location.href, title: document.title, text: document.body.innerText.replace(/\\n{2,}/g, '\\n').slice(0, 1500), items };
})()`;

async function look() {
  const page = await run(LOOK);
  if (!page) throw new Error('Strona jeszcze się nie wczytała.');
  const shot = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 50 });
  Object.assign(page, await cdp('Tabs.list'));
  return { page, image: shot.data };
}

async function click(n) {
  const at = await run(`(() => { const e = document.querySelector('[data-ck="${n | 0}"]'); if (!e) return null;
    e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!at) return false;
  // widać, gdzie AI klika: żółte kółka rozchodzą się z tego miejsca
  await run(`(() => { for (const [delay, color] of [[0, '#fdb913'], [130, '#e59a0c']]) { const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:${at.x - 24}px;top:${at.y - 24}px;width:48px;height:48px;border-radius:50%;border:4px solid ' + color + ';background:#fdb91333;pointer-events:none;z-index:2147483647;opacity:0';
    document.documentElement.append(d);
    d.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 650, delay, easing: 'ease-out' }).onfinish = () => d.remove(); } })()`);
  await sleep(350);
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  return true;
}

const KEYS = { lewo: ['ArrowLeft', 37], prawo: ['ArrowRight', 39], gora: ['ArrowUp', 38], dol: ['ArrowDown', 40], spacja: [' ', 32, 'Space'], enter: ['Enter', 13] };
async function press(name, times) {
  const [key, code, id = key] = KEYS[name] || KEYS.spacja;
  for (let i = 0; i < Math.min(Math.max(times | 0, 1), 10); i++) {
    const text = key === ' ' ? ' ' : key === 'Enter' ? '\r' : undefined;
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code: id, windowsVirtualKeyCode: code, text });
    await sleep(120);
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: id, windowsVirtualKeyCode: code });
    await sleep(120);
  }
}

// kliknięcia, których nie da się cofnąć, wymagają zgody
const RISKY = /kup|zap[lł]a[cć]|p[lł]ac|zam[oó]w|usu[nń]|skasuj|wy[sś]lij|opublikuj|zaloguj|zarejestruj|za[lł][oó][zż]|buy|pay|order|delete|remove|send|submit|sign/i;

// wprost wydane polecenia o kartach wykonuje od razu: mały model je myli
function tabAsk(text) {
  const t = text.trim();
  if (!/kart[aęyeę]?(?!\p{L})|karcie/iu.test(t)) return null;
  if (/^(proszę\s+|prosze\s+)?zamknij\s+(t[aąeę]\s+|aktualn\S+\s+|obecn\S+\s+)?kart/iu.test(t)) return { op: 'close' };
  if (/^(proszę\s+|prosze\s+)?(otw[oó]rz|odpal|dodaj|zr[oó]b|daj)\s+(mi\s+)?(now[aą]\s+kart|w\s+nowej\s+karcie)|w nowej karcie/iu.test(t)) {
    const found = t.match(/https?:\/\/\S+|(?<![\w@.-])(?:[\w-]+\.)+(?:pl|com|net|org|io|dev|eu|app|gg|tv|edu|gov)(?![\w-])(?:\/\S*)?/i)?.[0].replace(/[.,!?)]+$/, '');
    return { op: 'new', url: found && (/^https?:/i.test(found) ? found : 'https://' + found) };
  }
  if (!/(prze[lł][aą]cz|przejd[zź]|wr[oó][cć]|poka[zż]|otw[oó]rz)/iu.test(t)) return null;
  const word = t.match(/(pierwsz|drug|trzeci|czwart|pi[aą]t)\p{L}*\s+kart|kart\p{L}*\s+(?:numer\s+|nr\s+)?(\d)|(\d)\.?\s+kart/iu);
  if (!word) return null;
  const n = word[1] ? ['pierwsz', 'drug', 'trzeci', 'czwart', 'pi'].findIndex(w => word[1].toLowerCase().startsWith(w)) : (word[2] || word[3]) - 1;
  return { op: 'select', n };
}

window.tabCommand = function (text, clear) {
  const want = tabAsk(text);
  if (!want || !['max', 'ultra'].includes(window.Konto?.plan())) return null;
  return (async () => {
    if (!current) { current = { title: text.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
    const chat = current;
    let answer;
    try {
      const params = want.op === 'new' ? { url: want.url ? new URL(want.url).href : '' } : want.op === 'select' ? { n: want.n } : {};
      window.chrome.webview.postMessage('browser:');
      const { tabs, active } = await cdp('Tabs.' + want.op, params);
      answer = want.op === 'close' ? 'Zamknąłem kartę.' : `Otwarta karta ${active + 1} z ${tabs.length}: ${tabs[active]}.`;
    } catch (e) { answer = 'Błąd: ' + e.message; }
    chat.messages.push({ role: 'user', content: text }, { role: 'assistant', content: answer, info: 'Przeglądarka' });
    clear();
    save(); draw();
  })();
};

// „wejdź na moją stronę adres” i nic więcej: otwiera i pyta, co dalej, zamiast klikać na ślepo
const WORDS = /(?<!\p{L})(proszę|prosze|wejdź|wejdz|wejść|otwórz|otworz|odpal|pokaż|pokaz|idź|idz|na|do|w|mi|moją|moja|mojej|oją|tę|te|tą|stronę|strone|strona|stronie|chrome|chromie|przeglądarce|przegladarce|przeglądarkę|i)(?!\p{L})/giu;
const onlyOpen = task => !task.replace(/https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,}\S*/gi, '').replace(WORDS, '').replace(/[\s.,!:]+/g, '');

window.browserAgent = async function (task, url, clear) {
  if (!current) { current = { title: task.slice(0, 40), mode, messages: [], tokens: 0 }; chats.unshift(current); }
  const chat = current;
  const asked = task, earlier = chat.messages.filter(m => m.role === 'user').slice(-3).map(m => m.content.slice(0, 200));
  chat.messages.push({ role: 'user', content: task });
  if (earlier.length) task = `${task}\nWcześniej w tej rozmowie użytkownik pisał (dla kontekstu): ${earlier.join(' | ')}`;
  clear();
  draw();
  const reply = { role: 'assistant', content: '', steps: [], info: 'Przeglądarka' };
  let box = message(reply).children[0], note = '', answering = false;
  busy = new AbortController();
  const signal = busy.signal;
  paintSend();
  const paint = label => { box.replaceChildren(); showSteps(box, reply.steps); if (note) box.append(el('div', 'text', note)); box.append(thinking(label)); $('#log').scrollTop = $('#log').scrollHeight; };
  const done = [];
  const seen = new Map();  // ile razy ten sam krok w tym samym miejscu
  try {
    paint('Otwieram stronę…');
    window.chrome.webview.postMessage('browser:' + url);
    await sleep(url ? 3500 : 500);
    for (let i = 0; ; i++) {
      if (signal.aborted) throw new DOMException('', 'AbortError');
      const more = heard(chat, reply);
      if (more) {
        box = more.box; note = ''; answering = true; i = 0; seen.clear();
        task += '\nPotem użytkownik napisał (to ważniejsze, odpowiedz mu w say): ' + more.text;
      } else if (i === 0 && url && onlyOpen(asked)) { reply.content = `Otworzyłem ${url}. Co mam tam zrobić?`; break; }
      if (i === 12) { reply.content = 'Zrobiłem 12 kroków i się zatrzymuję. Napisz, co kliknąć dalej.'; break; }
      paint('Patrzę na stronę…');
      const { page, image } = await look();
      paint('Myślę, co kliknąć…');
      const r = await post('api/web/step', { task, done, page, image }, signal);
      if (r.error) throw new Error(r.error);
      const s = r.step, item = page.items[s.n];
      window.Konto?.addTokens(r.tokens);
      chat.tokens += r.tokens;
      // w trakcie myślenia przyszła wiadomość: tego kroku już nie wykonuje
      if (queue.length && !intent(queue[0])) continue;
      if (answering) { note = s.say || ''; answering = false; }
      if (s.action === 'koniec') { reply.content = s.say; break; }
      // trzeci raz to samo w tym samym miejscu (także na zmianę, np. gra i „Wróć”): krążę w kółko
      const now = [s.action, item?.label ?? s.n, page.url].join();
      if (s.action !== 'klawisz') seen.set(now, (seen.get(now) || 0) + 1);
      if (seen.get(now) === 3) { reply.content = 'Krążę w kółko, więc się zatrzymuję. Napisz, co kliknąć.'; break; }
      let what, allowed = true;
      if (s.action === 'klik' && !item) {
        what = 'Szukam dalej';
        await run('scrollBy(0, innerHeight * 0.8)');
      } else if (s.action === 'klik') {
        what = `Klikam „${item.label || item.tag}”`;
        if (RISKY.test(item.label)) allowed = await ask(`Na stronie ${page.url} kliknąć „${item.label}”?`, 'Kliknij');
        if (allowed && !await click(s.n)) what += ' (nie ma takiego elementu)';
      } else if (s.action === 'wpisz') {
        what = `Wpisuję „${s.text}”`;
        if (!item || item.secret) { allowed = false; if (item) await tell('Haseł nie wpisuję. Zrób to samodzielnie w przeglądarce.'); }
        else allowed = await ask(`Wpisać „${s.text}” w pole „${item.label}” na stronie ${page.url}?`, 'Wpisz');
        if (allowed && await click(s.n)) await cdp('Input.insertText', { text: String(s.text) });
      } else if (s.action === 'klawisz') {
        what = `Naciskam: ${s.key} × ${Math.max(s.times | 0, 1)}`;
        await press(s.key, s.times);
      } else if (s.action === 'karta') {
        const text = String(s.text || '').trim();
        const to = /^https?:\/\//i.test(text) ? text : /^\S+\.\S+$/.test(text) ? 'https://' + text : 'https://duckduckgo.com/?q=' + encodeURIComponent(text);
        what = `Nowa karta: ${to}`;
        allowed = await ask(`Otworzyć w nowej karcie ${to}?`, 'Otwórz');
        if (allowed) { await cdp('Tabs.new', { url: new URL(to).href }); await sleep(2500); }
      } else if (s.action === 'przelacz') {
        what = `Przechodzę na kartę „${page.tabs[s.n] || s.n}”`;
        await cdp('Tabs.select', { n: s.n | 0 });
      } else {
        what = 'Przewijam w dół';
        await run('scrollBy(0, innerHeight * 0.8)');
      }
      done.push(what + (allowed ? '' : ' (użytkownik się nie zgodził)'));
      reply.steps.push({ label: what + (allowed ? '' : ' (odrzucone)'), detail: s.say });
      await sleep(1200);
    }
  } catch (e) {
    reply.content = e.name === 'AbortError' ? '(zatrzymano)' : 'Błąd: ' + e.message;
  }
  busy = null;
  chat.messages.push(reply);
  save(); draw();
  rename(chat);
};
})();
