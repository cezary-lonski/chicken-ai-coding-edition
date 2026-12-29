'use strict';
// okno „Ulepsz plan”: plany dla jednej osoby i Team (zakup za monetki, zaproszenia do zespołu)
(() => {
const $ = s => document.querySelector(s);
const POBIERZ = 'https://github.com/cezary-lonski/chicken-ai-coding-edition/releases/latest/download/ChickenAICoding-Setup.exe';
const Big = p => p[0].toUpperCase() + p.slice(1);
const K = () => window.Konto;
let tab = 'ja', period = 'miesiac', team = null, picked = 'max';

// ceny w monetkach; te same są sprawdzane w bazie
const PLANS = {
  pro: { name: 'Pro', about: 'Obrazy, muzyka, 3D i więcej limitu', price: { tydzien: 500, miesiac: 1000 },
    from: 'Free', gives: ['Obrazy, muzyka i modele 3D', 'Wybór effortu', 'Kopie projektów i biblioteki w chmurze', '5M tokenów na 3 godziny'] },
  max: { name: 'Max', about: 'Większe limity i przeglądarka', price: { tydzien: 1500, miesiac: 5000 },
    from: 'Pro', gives: ['Wbudowana przeglądarka, którą obsługuje AI', '3 razy więcej limitu niż Pro'] },
  ultra: { name: 'Ultra', about: 'Bez limitu', price: { tydzien: 3000, miesiac: 10000 },
    from: 'Max', gives: ['Bez limitu tokenów', 'Zlecenia z telefonu na ten komputer', 'Projekty w chmurze bez limitu (liczy się tylko miejsce)'] }
};
const TEAMS = {
  max: { name: 'Team Max', about: 'Dla 3 osób', price: { tydzien: 4000, miesiac: 12000 }, gives: ['3 konta z planem Max', 'Ty płacisz i zapraszasz', 'Każdy ma własne rozmowy i limit'] },
  ultra: { name: 'Team Ultra', about: 'Dla 5 osób', price: { tydzien: 12000, miesiac: 40000 }, gives: ['5 kont z planem Ultra', 'Ty płacisz i zapraszasz', 'Każdy ma własne rozmowy bez limitu'] }
};

function make(tag, cls, ...children) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}
const text = (tag, content, cls) => make(tag, cls, content);
function act(label, onclick, cls = '') {
  const b = text('button', label, cls);
  b.type = 'button';
  b.onclick = onclick;
  return b;
}
const note = msg => { $('#upgrade-msg').textContent = msg; };

// woła funkcję w bazie; błąd pokazuje pod oknem i zwraca null
async function rpc(name, args) {
  const db = K()?.db();
  if (!db || !K().uid()) { note('Najpierw zaloguj się na Chicken Account.'); return null; }
  const { data, error } = await db.rpc(name, args);
  if (error) { note(error.message); return null; }
  return { data };
}
const reload = async () => { await K().refresh(); await load(); draw(); };

async function buy(fn, args, what, cost) {
  if (!K().uid()) return openAccount();
  if (K().wallet() < cost) {
    if (await ask(`Potrzeba ${cost} monet, w aplikacji masz ${K().wallet()}. Wpłacić kodem przelewu?`, 'Wpłać')) openAccount();
    return;
  }
  if (!await ask(`Kupić ${what} za ${cost} monet?`, 'Kup')) return;
  if (await rpc(fn, args)) { await reload(); note('Plan włączony!'); }
}
function openAccount() {
  $('#upgrade').close();
  $('#account-btn').click();
}

function card(title, about, price, gives, from, button, extra) {
  const list = make('ul', '', ...gives.map(g => text('li', g)));
  return make('article', 'plan-card',
    make('div', 'eggs-icon', ...Array.from({ length: extra || 1 }, () => make('b'))),
    text('h3', title), text('p', about, 'dim'),
    make('div', 'price', text('strong', price.toLocaleString('pl') + ' monet'), text('small', period === 'miesiac' ? ' / miesiąc' : ' / tydzień')),
    button,
    text('p', from ? `Wszystko z ${from}, a do tego:` : 'W planie:', 'from'), list);
}

function mine() {
  const now = K()?.plan() || 'free';
  const buyButton = key => {
    const p = PLANS[key];
    return act(now === key ? `Przedłuż ${p.name}` : `Kup ${p.name}`, () => buy('kup_plan_na', { nowy: key, okres: period }, `${p.name} na ${period === 'miesiac' ? 'miesiąc' : 'tydzień'}`, p.price[period]), key === 'pro' ? 'wide' : 'wide dark');
  };
  const one = (key, extra) => { const p = PLANS[key]; return card(p.name, p.about, p.price[period], p.gives, p.from, buyButton(key), extra); };
  const top = one(picked, picked === 'max' ? 2 : 3);
  const which = make('div', 'seg', ...['max', 'ultra'].map(k => act(PLANS[k].name, () => { picked = k; draw(); }, picked === k ? 'on' : '')));
  top.querySelector('.price').before(which);
  return [make('div', 'plan-cards', one('pro', 1), top)];
}

function teams() {
  const buyButton = key => {
    const t = TEAMS[key];
    return act(team?.szef && team.plan === key ? `Przedłuż ${t.name}` : `Kup ${t.name}`, () => buy('kup_team', { nowy: key, okres: period }, `${t.name} (${t.about.toLowerCase()})`, t.price[period]), key === 'max' ? 'wide' : 'wide dark');
  };
  const out = [make('div', 'plan-cards', ...['max', 'ultra'].map((k, i) => card(TEAMS[k].name, TEAMS[k].about, TEAMS[k].price[period], TEAMS[k].gives, '', buyButton(k), i ? 5 : 3)))];
  if (team?.szef) out.push(manage());
  else if (team?.plan) out.push(make('section', 'team-box',
    text('h4', `Jesteś w zespole ${team.wlasciciel} (Team ${Big(team.plan)})`),
    act('Wyjdź z zespołu', async () => { if (await ask('Wyjść z zespołu? Stracisz plan z zespołu.', 'Wyjdź') && await rpc('opusc_team', { konto: null })) reload(); })));
  out.push(joinBox());
  return out;
}

// właściciel: wyszukiwanie po nicku, link dla nowej osoby i lista zespołu
function manage() {
  const found = make('div', 'people'), input = make('input');
  input.placeholder = 'Wyszukaj po nicku (min. 3 litery)';
  input.maxLength = 20;
  let timer;
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const fraza = input.value.trim().toLowerCase();
      if (fraza.length < 3) return found.replaceChildren();
      const r = await rpc('szukaj_kont', { fraza });
      if (!r || input.value.trim().toLowerCase() !== fraza) return;
      found.replaceChildren(...r.data.map(login => make('div', 'person', text('span', login),
        act('Wyślij zaproszenie', async () => { if (await rpc('zapros', { konto: login })) { await reload(); note(`Zaproszenie dla ${login} wysłane. Zobaczy je w swojej aplikacji.`); } }, 'primary'))));
      if (!r.data.length) found.replaceChildren(text('small', 'Nikogo takiego nie ma.'));
    }, 300);
  };
  const share = async () => {
    const r = await rpc('kod_zaproszenia');
    if (!r) return;
    const link = 'https://kurczak.lonski.pl/#zaproszenie=' + r.data;
    const message = `Zapraszam Cię do mojego zespołu w Chicken AI Coding.\n1. Pobierz aplikację: ${POBIERZ}\n2. Załóż Chicken Account.\n3. W „Ulepsz plan” → Team wklej ten link: ${link}`;
    try { await navigator.clipboard.writeText(message); note('Skopiowane. Wklej tej osobie w wiadomości (link działa 7 dni, raz).'); }
    catch { await tell(message); }
  };
  const people = team.osoby.map(o => make('div', 'person', text('span', o.login), text('small', o.jest ? 'w zespole' : 'zaproszony, czeka'),
    act('Usuń', async () => { if (await ask(`Usunąć ${o.login} z zespołu?`, 'Usuń') && await rpc('opusc_team', { konto: o.login })) reload(); })));
  return make('section', 'team-box',
    text('h4', `Twój zespół: ${team.osoby.length + 1} z ${team.miejsca} miejsc`),
    text('small', `Team ${Big(team.plan)} do ${new Date(team.do).toLocaleDateString('pl')}`),
    ...people, input, found,
    make('div', 'invite-new', text('span', 'Nie ma konta?'), act('Zaproś nową osobę: wyślij link', share)));
}

function joinBox() {
  const input = make('input');
  input.placeholder = 'Wklej link z zaproszeniem';
  input.maxLength = 200;
  const join = act('Dołącz', async () => {
    const kod = input.value.trim().split('zaproszenie=').pop();
    if (!kod) return;
    const r = await rpc('przyjmij_kod', { kod });
    if (r) { await reload(); note(`Jesteś w zespole ${r.data}!`); }
  });
  return make('section', 'team-box join', text('h4', 'Masz zaproszenie?'), make('div', 'person', input, join));
}

function draw() {
  const seg = (now, items, set) => make('div', 'seg', ...items.map(([key, label]) => act(label, () => { set(key); note(''); draw(); }, now === key ? 'on' : '')));
  const invitations = (team?.zaproszenia || []).map(i => make('section', 'team-box invite',
    text('span', `${i.od} zaprasza Cię do Team ${Big(i.plan)}`),
    act('Dołącz', () => answer(i, true), 'primary'), act('Odrzuć', () => answer(i, false))));
  $('#upgrade-body').replaceChildren(
    text('h2', 'Plany, które rosną z Tobą'),
    make('div', 'switches', seg(tab, [['ja', 'Dla Ciebie'], ['team', 'Team']], k => { tab = k; }), seg(period, [['tydzien', 'Tydzień'], ['miesiac', 'Miesiąc']], k => { period = k; })),
    ...invitations,
    ...(tab === 'ja' ? mine() : teams()),
    make('p', 'wallet', K()?.uid() ? `W aplikacji masz ${K().wallet()} monet. ` : 'Nie jesteś zalogowany. ', act(K()?.uid() ? 'Wpłać monetki' : 'Zaloguj się', openAccount, 'link')));
}

async function answer(invitation, yes) {
  if (await rpc('odpowiedz_na_zaproszenie', { od: invitation.od, tak: yes })) { await reload(); if (yes) note(`Jesteś w zespole ${invitation.od}!`); }
}

async function load() {
  const db = K()?.db();
  team = db && K().uid() ? (await db.rpc('moj_team')).data : null;
}

async function open() {
  note('');
  draw();
  if (!$('#upgrade').open) $('#upgrade').showModal();
  await load();
  draw();
}

// zaproszenie przychodzi do aplikacji: pyta od razu, raz na każde
const asked = new Set();
async function check() {
  if (!K()?.uid() || document.querySelector('dialog[open]')) return;
  await load();
  for (const i of team?.zaproszenia || []) {
    if (asked.has(i.od)) continue;
    asked.add(i.od);
    if (await ask(`${i.od} zaprasza Cię do zespołu Team ${Big(i.plan)}. Zobaczyć?`, 'Zobacz')) { tab = 'team'; await open(); }
    break;
  }
}
setInterval(check, 60000);
let seen;  // po zalogowaniu sprawdza od razu, potem co minutę
addEventListener('konto', () => { const id = K()?.uid(); if (id && id !== seen) { seen = id; setTimeout(check, 1500); } });

$('#upgrade-close').onclick = () => $('#upgrade').close();
$('#upgrade-btn').onclick = $('#plans-btn').onclick = () => { if ($('#account').open) $('#account').close(); open(); };
})();
