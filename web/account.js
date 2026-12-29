// Chicken Account: logowanie, monetki i plany. Bez internetu aplikacja działa jako Free.
const URL_ = 'https://ieaxhrpooakjmepexsoh.supabase.co';
const KEY = 'sb_publishable_rZYwXV-AIpYTqbZsT-w4nw_fEM-2zmJ';
const $ = s => document.querySelector(s);
const PLANS = { free: [1e6, 20e6], pro: [5e6, 50e6], max: [15e6, 150e6], ultra: [Infinity, Infinity] };
let db = null, profile = null;

const plan = () => profile && profile.plan !== 'free' && new Date(profile.plan_until) > new Date() ? profile.plan : 'free';
const usageKey = () => 'chicken-usage-' + (profile ? profile.id : 'gosc');
function usage() {
  const week = Date.now() - 7 * 864e5;
  return JSON.parse(localStorage.getItem(usageKey()) || '[]').filter(u => u[0] > week);
}
const sum = since => usage().filter(u => u[0] > since).reduce((s, u) => s + u[1], 0);
const short = n => n === Infinity ? '∞' : n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? +(n / 1e3).toFixed(1) + 'k' : String(n);

window.Konto = {
  plan,
  draw: () => draw(),
  db: () => db,
  uid: () => profile?.id,
  wallet: () => profile?.portfel || 0,
  refresh: () => refresh(),
  // monetki za pracę: kwotę i dzienny limit pilnuje baza, tu tylko prośba i animacja
  async earn(za) {
    if (!db || !profile) return;
    const { data, error } = await db.rpc('zarobek', { za });
    if (error || !data) return;
    profile.portfel += data;
    draw();
    window.Fx?.coins(data);
  },
  addTokens(n) { localStorage.setItem(usageKey(), JSON.stringify([...usage(), [Date.now(), n]])); draw(); },
  blocked() {
    const [h3, week] = PLANS[plan()];
    if (sum(Date.now() - 3 * 36e5) >= h3) return 'Limit na 3 godziny wykorzystany.';
    if (sum(0) >= week) return 'Limit tygodniowy wykorzystany.';
    return '';
  }
};

const left = ms => {
  const min = Math.max(1, Math.ceil(ms / 6e4)), d = Math.floor(min / 1440), h = Math.floor(min / 60) % 24;
  return d ? `${d} d ${h} godz.` : h ? `${h} godz. ${min % 60} min` : `${min} min`;
};

// limity są kroczące: najstarsze zużycie zwalnia się pierwsze
function bar(key, span, max) {
  const list = usage().filter(u => u[0] > Date.now() - span), used = list.reduce((s, u) => s + u[1], 0);
  const part = Math.min(100, used / max * 100);
  const percent = max === Infinity ? 'bez limitu' : (used && part < 1 ? '<1' : Math.floor(part)) + '% wykorzystane';
  const note = `${short(used)} z ${short(max)} tokenów` +
    (list.length && max !== Infinity ? ` · zacznie się odnawiać za ${left(list[0][0] + span - Date.now())}` : '');
  document.querySelectorAll(`[data-use="${key}"]`).forEach(e => {
    e.querySelector('span').textContent = percent;
    e.querySelector('progress').value = used && part ? Math.max(part, 1) : 0;
    e.querySelector('small').textContent = note;
  });
  if (key === '3h') {
    $('#use-ring').style.setProperty('--p', used && part ? Math.max(part, 4) : 0);
    $('#menu-usage').textContent = max === Infinity ? 'bez limitu' : Math.floor(part) + '%' + (list.length ? ' · za ' + left(list[0][0] + span - Date.now()) : '');
  }
}

function draw() {
  const p = plan(), [h3, week] = PLANS[p];
  const name = profile ? profile.login : 'Gość';
  $('#who').replaceChildren(name, Object.assign(document.createElement('small'), { textContent: 'Plan ' + p[0].toUpperCase() + p.slice(1) }));
  $('#initial').textContent = name[0].toUpperCase();
  $('#menu-name').textContent = profile ? name + '@chicken' : 'Nie zalogowano';
  $('#signout-btn').hidden = !profile;
  document.body.dataset.login = profile ? profile.login : '';
  document.body.dataset.tier = p;
  dispatchEvent(new Event('konto'));
  bar('3h', 3 * 36e5, h3);
  bar('week', 7 * 864e5, week);
  $('#plan-name').textContent = 'Plan ' + p[0].toUpperCase() + p.slice(1);
  const effort = $('#effort');
  if (p === 'free') effort.value = 'normalny';
  effort.disabled = p === 'free';
  effort.title = p === 'free' ? 'Effort od planu Pro' : '';
  $('#login-form').hidden = !!profile || !$('#recover').hidden;
  if (profile) $('#recover').hidden = true;
  $('#me').hidden = !profile;
  if (profile) {
    $('#balance').textContent = `Portfel w aplikacji: ${profile.portfel} monet`;
    $('#until').textContent = p === 'free' ? 'Masz plan Free.' : `Plan ${p.toUpperCase()} do ${new Date(profile.plan_until).toLocaleDateString('pl')}`;
  }
}

async function refresh() {
  if (!db) return draw();
  const { data: { session } } = await db.auth.getSession();
  if (!session) { profile = null; return draw(); }
  await db.rpc('moj_team');  // wygasły zespół: wraca wcześniejszy plan
  const { data, error } = await db.from('profiles').select('id,login,portfel,plan,plan_until').single();
  if (error) $('#account-msg').textContent = 'Nie udało się pobrać konta.';
  else profile = data;
  draw();
}

$('#account-btn').onclick = () => {
  $('#account-msg').textContent = db ? '' : 'Brak połączenia z kontami (sprawdź internet).';
  $('#account').showModal();
  refresh();
};
$('#account-close').onclick = () => $('#account').close();
$('#login-form').onsubmit = async e => {
  e.preventDefault();
  if (!db) return;
  const creds = { email: $('#login').value + '@konta.kurczak.lonski.pl', password: $('#pass').value };
  const up = e.submitter.value === 'up';
  $('#account-msg').textContent = 'Chwila…';
  const { error } = up ? await db.auth.signUp(creds) : await db.auth.signInWithPassword(creds);
  const why = { user_already_exists: 'Ten login jest już zajęty.', invalid_credentials: 'Zły login lub hasło.' };
  $('#account-msg').textContent = error ? why[error.code] || error.message : '';
  if (!error) $('#pass').value = '';
  await refresh();
  if (up && !error) await rescue();
};
// kod ratunkowy: jedyny sposób na nowe hasło, pokazywany tylko raz (w bazie jest sam skrót)
async function showCode(code) {
  if (await ask(`Twój kod ratunkowy:\n\n${code}\n\nZapisz go poza tym komputerem. Gdy zapomnisz hasła, tylko on pozwoli ustawić nowe. Drugi raz go nie pokażę.`, 'Kopiuj')) navigator.clipboard.writeText(code);
}
async function rescue() {
  const { data, error } = await db.rpc('nowy_kod_ratunkowy');
  if (error) return say(error.message);
  await showCode(data);
}
$('#rescue').onclick = async () => { if (db && await ask('Utworzyć nowy kod ratunkowy? Poprzedni przestanie działać.', 'Utwórz')) await rescue(); };
const recovering = on => { $('#recover').hidden = !on; $('#login-form').hidden = on; $('#account-msg').textContent = ''; };
$('#forgot').onclick = () => { $('#recover-login').value = $('#login').value; recovering(true); };
$('#recover-back').onclick = () => recovering(false);
$('#recover').onsubmit = async e => {
  e.preventDefault();
  if (!db) return;
  const login = $('#recover-login').value, haslo = $('#recover-pass').value;
  $('#account-msg').textContent = 'Chwila…';
  const { data, error } = await db.rpc('odzyskaj_haslo', { konto: login, kod: $('#recover-code').value, haslo });
  if (error) return say(error.message);
  $('#recover').reset();
  recovering(false);
  $('#login').value = login;
  await showCode(data);
  await db.auth.signInWithPassword({ email: login + '@konta.kurczak.lonski.pl', password: haslo });
  say('Nowe hasło ustawione.');
  refresh();
};
$('#logout').onclick = async () => { await db.auth.signOut({ scope: 'local' }); refresh(); };
const say = text => { $('#account-msg').textContent = text; };
$('#transfer').onsubmit = async e => {
  e.preventDefault();
  if (!db) return;
  const kod = $('#transfer-code').value;
  const check = await db.rpc('przelew_w_aplikacji', { kod, platne: false });
  if (check.error) return say(check.error.message);
  const { kwota, od, darmowy } = check.data;
  if (!await ask(darmowy ? `Odebrać darmowe ${kwota} monetek?` : `Pobrać ${kwota} monetek z konta „${od}”?`, darmowy ? 'Odbierz' : 'Zapłać')) return;
  const paid = await db.rpc('przelew_w_aplikacji', { kod, platne: true });
  say(paid.error ? paid.error.message : `Zapłacone: +${kwota} monet w aplikacji`);
  if (!paid.error) $('#transfer-code').value = '';
  refresh();
};
// po powrocie z przelewu odśwież saldo i plan
addEventListener('focus', () => refresh());

draw();
try {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  db = createClient(URL_, KEY);
  await refresh();
} catch { /* offline */ }
