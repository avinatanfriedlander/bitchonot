// המסכים והאירועים של לוח הבטחונות.
import * as L from './logic.js';
import { DEAL_TYPES, BANKS } from './templates.js';
import * as Control from './control.js';
import * as Intake from './intake.js';
import * as Case from './case.js';
import * as After from './after.js';

const DEMO = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('demo');
// קישור "שכחתי סיסמה" חוזר עם type=recovery בכתובת. קוראים את זה לפני שספריית הכניסה מנקה את הכתובת.
let RECOVERY = /type=recovery/.test(location.hash);
const db = await import(DEMO ? './demo-db.js' : './db.js');

const S = {
  me: null, clients: [], items: [], reminders: [], templates: [], intake_clients: [], intake_docs: [], case_files: [], case_banks: [], after_clients: [], after_tasks: [],
  sel: null, q: '', archive: false, near: false, view: 'board', live: 'ok', addOpen: false, tab: (() => { try { return localStorage.getItem('lb-tab') === 'intake' ? 'intake' : 'docs'; } catch { return 'docs'; } })(), waiting: 0, sort: (() => { try { return localStorage.getItem('lb-sort') || 'default'; } catch { return 'default'; } })(),
  rules: { type: DEAL_TYPES[0], bank: BANKS[0], rows: null, dirty: false },
};
const app = document.getElementById('app');
const isAdmin = () => S.me?.role === 'admin';
const narrow = () => matchMedia('(max-width: 899px)').matches;

// ===== עזרים =====
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (d, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  bell: svg('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>', ''),
  more: svg('<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  back: svg('<path d="m9 6 6 6-6 6"/>'),
  up: svg('<path d="m6 15 6-6 6 6"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  archive: svg('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>'),
  download: svg('<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>'),
  out: svg('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'),
  grip: svg('<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3"/>'),
  send: svg('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7z"/>'),
};

let toastTimer;
function toast(msg, error = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  // מעל כל חלון פתוח: פתיחה מחדש שמה את ההודעה בשכבה העליונה
  if (t.showPopover) { t.popover = 'manual'; try { t.hidePopover(); } catch {} t.showPopover(); }
  t.className = `show${error ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, error ? 5000 : 2600);
}
const netError = (e) => !navigator.onLine || /fetch|network|Failed to fetch|NetworkError|Load failed/i.test(String(e?.message || e));
const failMsg = (e) => (netError(e) ? 'השינוי לא נשמר – אין חיבור' : 'השינוי לא נשמר. נסו שוב.');

const itemsOf = (cid) => S.items.filter((i) => i.client_id === cid).sort((a, b) => a.position - b.position);
const progressOf = (cid) => L.progress(itemsOf(cid));
const client = (id) => S.clients.find((c) => c.id === id);
const metaLine = (c) => [c.deal_type, c.bank, c.lawyer ? `עו״ד ${c.lawyer}` : ''].filter(Boolean).map(esc).join(' · ');

// מי בלוח לפי השלב בגיליון (PRD R85). null = הגיליון עוד לא נטען, ואז מציגים את כולם
let places = null;
const offBoard = (c) => !!c && !c.archived && places?.[c.id]?.state === 'off';
// פתיחה של רשימה שמורה, של מי שלא בלוח. מי שבלוח ועובר שלב יורד גם מהפרטים
const peekAt = (id) => { places = Case.boardPlaces(); return places && !offBoard(client(id)) ? null : id; };
function visibleClients() {
  const list = S.clients.filter((c) => !!c.archived === S.archive && !offBoard(c) && L.matchesSearch(c, S.q));
  const p = Object.fromEntries(list.map((c) => [c.id, progressOf(c.id)]));
  return L.sortClients(S.near && !S.archive ? list.filter((c) => L.isNearDone(p[c.id])) : list, p, S.sort);
}

// ===== התחברות =====
function renderForgot(note = '', error = '') {
  app.innerHTML = `
  <main class="login"><form class="box" id="forgot" novalidate>
    <img src="assets/logo.png" alt="פרידלנדר">
    <h1>שכחתי סיסמה</h1>
    <p class="hint">כתבו את המייל שלכם. נשלח אליו קישור, ובו בוחרים סיסמה חדשה.</p>
    <label class="field"><span>מייל</span><input type="email" name="email" autocomplete="email" inputmode="email" dir="ltr" required></label>
    ${note ? `<p class="hint" role="status"><b>${esc(note)}</b></p>` : ''}
    ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
    <button class="btn primary" type="submit">שלחו לי קישור</button>
    <button class="link quiet" type="button" data-back>חזרה לכניסה</button>
  </form></main>`;
  const form = document.getElementById('forgot');
  form.querySelector('[data-back]').onclick = () => renderLogin('in');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    if (!email.includes('@')) return renderForgot('', 'צריך מייל תקין.');
    form.querySelector('button[type=submit]').disabled = true;
    try { await db.resetPassword(email); renderForgot('שלחנו קישור למייל. פתחו אותו במכשיר הזה, ובחרו סיסמה חדשה.'); }
    catch (err) { renderForgot('', /rate limit|seconds/i.test(String(err?.message)) ? 'כבר נשלח קישור לפני רגע. חכו דקה ונסו שוב.' : netError(err) ? 'אין חיבור לאינטרנט. נסו שוב.' : 'לא הצלחנו לשלוח קישור למייל הזה. בקשו מאבינתן לאפס לכם את הסיסמה.'); }
  };
}

function renderNewPassword(error = '') {
  app.innerHTML = `
  <main class="login"><form class="box" id="newpw" novalidate>
    <img src="assets/logo.png" alt="פרידלנדר">
    <h1>בחירת סיסמה חדשה</h1>
    <label class="field"><span>סיסמה חדשה (6 תווים לפחות)</span><input type="password" name="p1" autocomplete="new-password" dir="ltr" required minlength="6"></label>
    <label class="field"><span>שוב את אותה סיסמה</span><input type="password" name="p2" autocomplete="new-password" dir="ltr" required minlength="6"></label>
    ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
    <button class="btn primary" type="submit">שמירה וכניסה</button>
  </form></main>`;
  const form = document.getElementById('newpw');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const p1 = form.p1.value, p2 = form.p2.value;
    if (p1.length < 6) return renderNewPassword('הסיסמה צריכה להיות 6 תווים לפחות.');
    if (p1 !== p2) return renderNewPassword('שתי הסיסמאות לא זהות. נסו שוב.');
    form.querySelector('button[type=submit]').disabled = true;
    try {
      await db.setPassword(p1);
      RECOVERY = false;
      history.replaceState(null, '', location.pathname + location.search);
      toast('הסיסמה נשמרה');
      await boot();
    } catch (err) {
      renderNewPassword(/should be different/i.test(String(err?.message)) ? 'זו הסיסמה הקודמת. בחרו סיסמה אחרת.' : netError(err) ? 'אין חיבור לאינטרנט. נסו שוב.' : 'לא הצלחנו לשמור. פתחו שוב את הקישור מהמייל.');
    }
  };
}

function renderLogin(mode = 'in', error = '') {
  app.innerHTML = `
  <main class="login"><form class="box" id="login" novalidate>
    <div class="brand"><img src="assets/logo-mark.png" alt="פרידלנדר"><h1>משכנתאות</h1></div>
    <div class="tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${mode === 'in'}" data-mode="in">כניסה</button>
      <button type="button" role="tab" aria-selected="${mode === 'up'}" data-mode="up">הרשמה בפעם הראשונה</button>
    </div>
    ${mode === 'up' ? '<p class="hint">בחרו סיסמה לעצמכם (6 תווים לפחות). אפשר להירשם רק עם מייל שאבינתן הוסיף לצוות.</p>' : ''}
    <label class="field"><span>מייל</span><input type="email" name="email" autocomplete="email" inputmode="email" dir="ltr" required></label>
    <label class="field"><span>סיסמה</span><input type="password" name="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" dir="ltr" required minlength="6"></label>
    ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
    <button class="btn primary" type="submit">${mode === 'up' ? 'הרשמה וכניסה' : 'כניסה'}</button>
    ${mode === 'in' ? '<button class="link quiet" type="button" data-forgot>שכחתי סיסמה</button>' : ''}
  </form></main>`;
  const form = document.getElementById('login');
  form.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => renderLogin(b.dataset.mode));
  form.querySelector('[data-forgot]')?.addEventListener('click', () => renderForgot());
  form.onsubmit = async (e) => {
    e.preventDefault();
    const email = form.email.value, password = form.password.value;
    if (!email.includes('@') || password.length < 6) return renderLogin(mode, 'צריך מייל תקין וסיסמה של 6 תווים לפחות.');
    form.querySelector('button[type=submit]').disabled = true;
    try {
      await (mode === 'up' ? db.signUp(email, password) : db.signIn(email, password));
      await boot();
    } catch (err) {
      const m = String(err?.message || err);
      const msg = /Invalid login/i.test(m) ? 'המייל או הסיסמה לא נכונים.'
        : /already registered/i.test(m) ? 'המייל הזה כבר רשום. עברו ללשונית "כניסה".'
        : /confirm-email|not confirmed/i.test(m) ? 'ההרשמה נקלטה, אבל הכניסה מחכה לאישור מייל. בקשו מאבינתן לבדוק את ההגדרות.'
        : /Password should/i.test(m) ? 'הסיסמה צריכה להיות 6 תווים לפחות.'
        : netError(err) ? 'אין חיבור לאינטרנט. נסו שוב.' : 'משהו השתבש. נסו שוב.';
      renderLogin(mode, msg);
    }
  };
}

function renderNoAccess(email) {
  app.innerHTML = `<main class="login"><div class="box">
    <img src="assets/logo.png" alt="פרידלנדר"><h1>עוד אין לך גישה</h1>
    <p>המייל <b class="ltr">${esc(email)}</b> עוד לא קיבל גישה ללוח. בקשו מאבינתן להוסיף אתכם, ואז היכנסו שוב.</p>
    <button class="btn" id="out">יציאה</button></div></main>`;
  document.getElementById('out').onclick = async () => { await db.signOut(); renderLogin(); };
}

// ===== מעטפת =====
function renderShell() {
  app.innerHTML = `
  <header class="top">
    <div class="brand"><img src="assets/logo-mark.png" alt="פרידלנדר"><h1>משכנתאות</h1></div>
    <label class="search"><span class="sr">חיפוש לקוח</span>${I.search}<input id="q" data-key="q" type="search" placeholder="חיפוש לקוח" value="${esc(S.q)}"></label>
    <div class="top-actions">
      <button class="btn primary" data-act="new-client">${I.plus}<span class="lbl-long">לקוח חדש</span><span class="lbl-short">חדש</span></button>
      <button class="avatar" data-act="menu" aria-label="תפריט" aria-haspopup="true">${esc(L.initials(S.me.display_name || S.me.email))}</button>
    </div>
    <nav class="navtabs" aria-label="מסכים" title="אפשר לגרור לשונית כדי לשנות את הסדר">${tabOrder().map(([t, label]) => `<button type="button" data-act="tab" data-id="${t}"${S.tab === t ? ' aria-current="page"' : ''}>${label}${t === 'waiting' ? `<b id="kcnt">${S.waiting || ''}</b>` : ''}</button>`).join('')}</nav>
  </header>
  <div id="view"></div>`;
  const q = document.getElementById('q');
  q.oninput = () => { S.q = q.value; renderRegions(); };
  refresh();
}

// הסדר ההתחלתי, מימין לשמאל. גרירה משנה אותו ונשמרת במכשיר הזה (PRD R56).
const TABS = [['system', 'מצב המערכת'], ['intake', 'איסוף מסמכים'], ['docs', 'בטחונות'], ['after', 'אחרי ביצוע'], ['waiting', 'משימות'], ['clients', 'הלקוחות']];
// בטלפון "משימות" ראשונה, והסדר נשמר בנפרד מהמחשב (PRD R86)
const tabsKey = () => (narrow() ? 'lb-tabs-m' : 'lb-tabs');
function tabOrder() {
  let ids = narrow() ? ['waiting'] : []; try { ids = JSON.parse(localStorage.getItem(tabsKey())) || ids; } catch {}
  const at = (t) => { const i = ids.indexOf(t[0]); return i < 0 ? 99 : i; };
  return [...TABS].sort((a, b) => at(a) - at(b));
}
const saveTabs = (nav) => { try { localStorage.setItem(tabsKey(), JSON.stringify([...nav.children].map((b) => b.dataset.id))); } catch {} };
let tabDragged = false;
// במחשב גוררים מיד. באצבע מחזיקים רגע ואז גוררים, כדי שגלילה של השורה תמשיך לעבוד.
app.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.navtabs button'); if (!b || e.button) return;
  const nav = b.parentNode, x0 = e.clientX, touch = e.pointerType !== 'mouse';
  let on = false;
  tabDragged = false;
  const start = () => { on = tabDragged = true; b.classList.add('dragging'); };
  const hold = touch ? setTimeout(start, 350) : 0;
  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    if (!on) { if (Math.abs(ev.clientX - x0) < 7) return; if (touch) return end(); start(); }
    const mid = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
    for (let n; (n = b.nextElementSibling) && ev.clientX < mid(n);) b.before(n);
    for (let p; (p = b.previousElementSibling) && ev.clientX > mid(p);) b.after(p);
  };
  const noScroll = (ev) => { if (on) ev.preventDefault(); };
  const noMenu = (ev) => { if (touch) ev.preventDefault(); };
  const end = () => {
    clearTimeout(hold); b.classList.remove('dragging');
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); nav.removeEventListener('touchmove', noScroll); nav.removeEventListener('contextmenu', noMenu);
    if (on) { on = false; saveTabs(nav); setTimeout(() => { tabDragged = false; }, 50); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  nav.addEventListener('touchmove', noScroll, { passive: false }); nav.addEventListener('contextmenu', noMenu);
});
// במקלדת: שיפט וחץ מזיזים את הלשונית
app.addEventListener('keydown', (e) => {
  const b = e.target.closest?.('.navtabs button'); if (!b || !e.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  if (e.key === 'ArrowLeft') b.nextElementSibling?.after(b); else b.previousElementSibling?.before(b);
  b.focus(); saveTabs(b.parentNode);
});
function setTab(t) {
  S.tab = t;
  try { localStorage.setItem('lb-tab', t); } catch {}
  document.querySelectorAll('.navtabs button').forEach((b) => (b.dataset.id === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  refresh();
  window.scrollTo(0, 0);
  document.querySelector('.navtabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function setWaiting(n) {
  S.waiting = n;
  const b = document.getElementById('kcnt');
  if (b) b.textContent = n || '';
  // הגיליון נטען או השתנה: מי שעבר שלב יורד מהלוח או חוזר אליו
  if (S.view === 'board' && S.tab === 'docs' && JSON.stringify(Case.boardPlaces()) !== JSON.stringify(places)) renderRegions();
}

function refresh() {
  const view = document.getElementById('view');
  if (!view) return;
  const ctl = !['docs', 'intake', 'after'].includes(S.tab);
  document.body.classList.toggle('tab-ctl', ctl);
  document.body.classList.remove('detail-open');
  if (S.tab === 'intake') { Control.show(null); return Intake.show(view); }
  if (S.tab === 'after') { Control.show(null); return After.show(view); }
  if (ctl) {
    view.innerHTML = '<section class="ctl" id="ctl" aria-label="לוח הבקרה"></section>';
    return Control.show(document.getElementById('ctl'), S.tab);
  }
  Control.show(null);
  // שמירת מיקוד והקלדה, כדי שעדכון בלייב לא יקטע הקלדה
  const a = document.activeElement, key = a?.dataset?.key, val = a?.value, pos = a?.selectionStart;
  if (S.view === 'rules') view.innerHTML = rulesHtml();
  else {
    view.innerHTML = `<section class="stats" id="stats"></section><div id="banners"></div>
      <div class="main"><section class="cards" id="cards" aria-label="לקוחות"></section><section class="detail" id="detail" aria-label="פרטי לקוח"></section></div>`;
    renderRegions();
  }
  if (key) {
    const el = document.querySelector(`[data-key="${key}"]`);
    if (el) { el.focus(); if (val !== undefined && el.value !== val && key !== 'q') el.value = val; try { el.setSelectionRange(pos, pos); } catch {} }
  }
}

function renderRegions() {
  if (S.tab === 'intake') return Intake.render();
  if (S.tab === 'after') return After.render();
  if (S.drag) return; // באמצע גרירה לא מציירים מחדש. בסוף הגרירה הכול מצויר עם הנתונים העדכניים
  if (S.view !== 'board' || S.tab !== 'docs' || !document.getElementById('stats')) return;
  const a = document.activeElement, key = a?.dataset?.key, val = a?.value, pos = a?.selectionStart;
  places = Case.boardPlaces();
  const st = L.statsFor(S.clients.filter((c) => !offBoard(c)), S.items, S.reminders);
  document.getElementById('stats').innerHTML = `
    <button class="stat" data-act="stat-active" data-key="st-active" aria-pressed="${!S.near && !S.archive}" title="להציג את כל הלקוחות הפעילים"><b>${st.active}</b><span>לקוחות פעילים</span></button>
    <button class="stat" data-act="stat-near" data-key="st-near" aria-pressed="${S.near && !S.archive}" title="להציג רק לקוחות מ-80% ומעלה שעוד לא הושלמו"><b>${st.nearDone}</b><span>קרובים לסיום</span></button>
    <button class="stat" data-act="stat-rem" data-key="st-rem" aria-haspopup="dialog" title="לפתוח את רשימת התזכורות של היום"><b>${st.remindersToday}</b><span>תזכורות היום</span></button>`;
  document.getElementById('banners').innerHTML = [
    S.archive ? `<div class="banner">מציג את הארכיון<button class="btn" data-act="archive-view">חזרה ללקוחות פעילים</button></div>` : '',
    S.live === 'down' ? `<div class="banner warn">העדכון בלייב נותק. מנסה להתחבר מחדש…</div>` : '',
    DEMO ? `<div class="banner warn">מצב הדגמה במחשב המקומי – הנתונים לדוגמה ולא נשמרים</div>` : '',
  ].join('');
  const list = visibleClients();
  if (S.sel && !list.some((c) => c.id === S.sel) && !client(S.sel)) S.sel = null;
  if (S.sel !== S.peek && offBoard(client(S.sel))) { S.sel = null; S.mobileOpen = false; }
  if (!S.sel && list.length && !narrow()) S.sel = list[0].id;
  // כפתורים ולא רשימה נפתחת: רשימה נפתחת נסגרת כשהמסך מתעדכן (רפאל 30.12.2026, R84)
  const sortOn = S.sort === 'default' ? 'progress-asc' : S.sort;
  const sortBar = S.clients.length ? `<div class="sortbar" role="group" aria-label="מיון הלקוחות"><span>מיון</span>${L.SORTS.map(([v, t, sub]) => `<button type="button" data-act="sort" data-id="${v}" data-key="sort-${v}" aria-pressed="${sortOn === v}"><b>${t}</b><small>${sub}</small></button>`).join('')}</div>` : '';
  document.getElementById('cards').innerHTML = sortBar + (list.length ? list.map(cardHtml).join('') : emptyHtml());
  const d = document.getElementById('detail');
  const c = client(S.sel);
  d.className = `detail${c ? '' : ' placeholder'}`;
  d.innerHTML = c ? detailHtml(c) : '<p>בחרו לקוח כדי לראות את רשימת המסמכים שלו.</p>';
  document.body.classList.toggle('detail-open', !!c && narrow() && S.mobileOpen);
  if (key) {
    const el = document.querySelector(`[data-key="${key}"]`);
    if (el && el !== document.activeElement) { el.focus(); if (key !== 'q' && val !== undefined) el.value = val; try { el.setSelectionRange(pos, pos); } catch {} }
  }
}

function emptyHtml() {
  const away = S.q && !S.archive && S.clients.find((c) => offBoard(c) && L.matchesSearch(c, S.q));
  if (away) return `<div class="empty"><p>${esc(away.name)} לא בשלב בטחונות. השלב עכשיו: ${esc(places[away.id].stage)}.</p><button class="btn" data-act="select" data-id="${away.id}">פתח את הרשימה השמורה</button></div>`;
  if (S.q) return `<div class="empty"><p>לא נמצא לקוח בשם "${esc(S.q)}".</p></div>`;
  if (S.near && !S.archive) return '<div class="empty"><p>אין כרגע לקוחות שקרובים לסיום.</p><button class="btn" data-act="stat-active">הצג את כל הלקוחות</button></div>';
  if (S.archive) return `<div class="empty"><p>הארכיון ריק. לקוח שהושלם ועבר לארכיון יופיע כאן.</p></div>`;
  return `<div class="empty"><h3>עוד אין לקוחות בלוח</h3><p>מוסיפים לקוח, בוחרים סוג עסקה ובנק, ורשימת המסמכים נוצרת לבד.</p><button class="btn primary" data-act="new-client">${I.plus}לקוח חדש</button></div>`;
}

// תאריך ביצוע + תוקף אישור עקרוני – תיבה אחת עם שני חלקים, כדי לראות אותם יחד.
// editable – בפרטי הלקוח: לחיצה על תאריך הביצוע פותחת עריכה מהירה (בכרטיס אי אפשר – הכרטיס עצמו כפתור).
function datesBox(c, editable = false) {
  const dSt = c.due_date ? L.dueState(c.due_date) : 'none';
  const aSt = c.approval_until ? L.approvalState(c.approval_until) : 'none';
  const due = c.due_date ? `${dSt === 'late' ? 'ביצוע עבר: ' : 'ביצוע: '}${esc(L.dueLabel(c.due_date))}` : 'ביצוע: —';
  const appr = c.approval_until ? `${aSt === 'late' ? 'אישור עקרוני פג: ' : 'אישור עקרוני עד '}${esc(L.dueLabel(c.approval_until))}` : 'אישור עקרוני: —';
  const dueSeg = editable
    ? `<button class="seg ${dSt} edit" data-act="edit-due" title="לשנות את תאריך הביצוע">${due}<span class="pen" aria-hidden="true">✎</span><span class="sr">שינוי</span></button>`
    : `<span class="seg ${dSt}">${due}</span>`;
  return `<div class="dates">${dueSeg}<span class="seg ${aSt}">${appr}</span></div>`;
}

// שינוי מהיר של תאריך הביצוע (למשל כשעו״ד המוכר הסכים לדחות תשלום). הסיבה נשמרת בהערות הלקוח.
function dueDialog(c) {
  dialog(`<h2>תאריך ביצוע</h2><p class="hint">${esc(c.name)}</p>
    <label class="field"><span>תאריך ביצוע חדש</span><input name="due" type="date" value="${esc(c.due_date || '')}"></label>
    <label class="field"><span>למה השתנה? (לא חובה)</span><input name="why" maxlength="200" placeholder="למשל: עו״ד המוכר הסכים לדחות את התשלום"></label>
    <p class="hint">משאירים ריק כדי למחוק את התאריך.</p>
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const due_date = f.due.value || null;
    if (due_date === (c.due_date || null)) return;
    const why = f.why.value.trim();
    const t = new Date(), stamp = `${t.getDate()}.${t.getMonth() + 1}`;
    const line = `${stamp}: תאריך ביצוע ${c.due_date ? L.dueLabel(c.due_date) : '—'} ← ${due_date ? L.dueLabel(due_date) : '—'}${why ? ` (${why})` : ''}`;
    const notes = [c.notes, line].filter(Boolean).join('\n').slice(-2000);
    upsert('clients', await db.updateClient(c.id, { due_date, notes })); renderRegions();
    toast('תאריך הביצוע עודכן');
  });
}

function placeTag(c) {
  const s = !c.archived && places && (places[c.id]?.state || 'missing');
  return s === 'missing' ? '<span class="tag place">לא נמצא בגיליון</span>' : s === 'done' ? '<span class="tag place">בגיליון כתוב שבוצע. ללחוץ "בוצע"</span>' : '';
}
function cardHtml(c) {
  const p = progressOf(c.id);
  const missing = p.total - p.done;
  return `<button class="card${c.id === S.sel ? ' sel' : ''}" data-act="select" data-id="${c.id}" aria-pressed="${c.id === S.sel}">
    <h3>${esc(c.name)}</h3>
    <div class="meta">${metaLine(c)}</div>
    <div class="prog"><div class="bar" aria-hidden="true"><i style="width:${p.percent ?? 0}%"></i></div><span class="pct">${p.percent === null ? '—' : `${p.percent}%`}</span></div>
    <div class="foot">${p.complete ? '<span class="tag done">הושלם</span>' : p.total === 0 ? '<span class="meta">אין פריטים פעילים</span>' : `<span class="meta">עוד ${missing} ${missing === 1 ? 'מסמך חסר' : 'מסמכים חסרים'}</span>`}</div>
    ${datesBox(c)}${placeTag(c)}
  </button>`;
}

function ringHtml(p) {
  const r = 46, len = 2 * Math.PI * r, val = p.percent ?? 0;
  return `<div class="ring" role="img" aria-label="${p.percent ?? 0} אחוז הושלמו"><svg viewBox="0 0 112 112">
    <defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#FBAB18"/><stop offset="1" stop-color="#F37222"/></linearGradient></defs>
    <circle cx="56" cy="56" r="${r}" fill="none" stroke="#EFEDF2" stroke-width="10"/>
    <circle cx="56" cy="56" r="${r}" fill="none" stroke="url(#rg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - val / 100)}"/>
  </svg><b>${p.percent === null ? '—' : `${val}%`}</b></div>`;
}

function detailHtml(c) {
  const items = itemsOf(c.id);
  const active = items.filter((i) => !i.removed), removed = items.filter((i) => i.removed);
  const p = L.progress(items);
  const canDrag = openIds(c.id).length > 1;
  return `
  <button class="link quiet back" data-act="back">${I.back}חזרה ללקוחות</button>
  <div class="dhead"><div><h2>${esc(c.name)}</h2><div class="meta">${metaLine(c)}</div>${datesBox(c, !c.archived)}</div>${ringHtml(p)}</div>
  <div class="dactions">
    <a class="link wa" href="${esc(L.whatsappUrl(L.missingMessage(c.name, active)))}" target="_blank" rel="noopener">${I.send}וואטסאפ מה חסר – מפורט</a>
    <a class="link wa" href="${esc(L.whatsappUrl(L.shortMessage(c, active)))}" target="_blank" rel="noopener">${I.send}וואטסאפ לאבינתן – בקיצור</a>
    <button class="link quiet" data-act="edit-client">ערוך פרטים</button>
    ${c.archived ? '' : '<button class="link" data-act="executed">בוצע</button><button class="link" data-act="move-stage">העבר שלב</button>'}
    ${c.archived ? '<button class="link quiet" data-act="unarchive">החזר ללקוחות פעילים</button>'
      : `<button class="link ${p.complete ? '' : 'quiet'}" data-act="archive">העבר לארכיון</button>`}
    ${isAdmin() ? '<button class="link danger" data-act="delete-client">מחק לקוח</button>' : ''}
  </div>
  ${offBoard(c) ? `<p class="notes"><b>לא בלוח.</b> השלב עכשיו: ${esc(places[c.id].stage)}. הרשימה שמורה, ותחזור ללוח כשהלקוח יחזור לבטחונות.</p>` : ''}
  ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}
  <ul class="list">${active.length ? L.openFirst(active).map((i) => itemHtml(i, canDrag)).join('') : '<li class="item"><span class="meta">אין פריטים פעילים. אפשר להחזיר פריט שהורד או להוסיף משימה.</span></li>'}</ul>
  <div class="add-row">${S.addOpen
    ? `<input data-key="new-task" id="new-task" maxlength="200" placeholder="מה צריך לעשות?" aria-label="משימה חדשה"><button class="btn purple" data-act="add-task">הוסף</button><button class="link quiet" data-act="add-cancel">ביטול</button>`
    : `<button class="link" data-act="add-open">${I.plus}הוסף משימה</button>`}</div>
  ${removed.length ? `<details class="removed"><summary>הורדו מהרשימה (${removed.length})</summary><ul class="list">${removed.map((i) => `<li><span>${esc(i.title)}</span><button class="link" data-act="restore" data-id="${i.id}">החזר</button></li>`).join('')}</ul></details>` : ''}`;
}

function itemHtml(i, canDrag = false) {
  const rems = S.reminders.filter((r) => r.item_id === i.id && r.status !== 'cancelled');
  const open = rems.filter((r) => r.status === 'pending' || r.status === 'queued');
  const past = rems.filter((r) => r.status === 'sent' || r.status === 'failed').slice(-1);
  const sub = [i.done && i.done_by ? esc(L.formatWho(L.firstName(i.done_by), i.done_at)) : '', i.note ? esc(i.note) : ''].filter(Boolean);
  const ins = L.isInsuranceItem(i) && !i.done && !i.removed;
  const sign = L.isSignItem(i) && !i.done && !i.removed;
  const insT = ins ? L.insTag(i, S.me.display_name) : sign ? L.signTag(i, S.me.display_name) : null;
  const tags = [i.owner && !i.done ? `<span class="tag own">אצל ${esc(i.owner)}</span>` : '',
    insT ? `<span class="tag ins ${insT.cls}">${esc(insT.text)}</span>` : '',
    i.optional ? '<span class="tag">לפי הצורך</span>' : '', i.manual ? '<span class="tag">ידני</span>' : '',
    ...past.filter((r) => (r.kind || 'manual') === 'manual').map((r) => `<span class="tag rem ${r.status}">${esc(L.reminderLabel(r))}</span>`)].filter(Boolean);
  return `<li class="item${i.done ? ' done' : ''}" data-id="${i.id}">
    ${canDrag && !i.done ? `<button class="grip" data-drag="${i.id}" data-key="drag-${i.id}" title="לגרור למעלה או למטה" aria-label="שינוי מקום: ${esc(i.title)}. גוררים, או לוחצים על חץ למעלה או למטה">${I.grip}</button>` : ''}
    <button class="check" role="checkbox" aria-checked="${i.done}" aria-label="${esc(i.title)}" data-act="toggle" data-id="${i.id}">${I.check}</button>
    <div class="ibody"><div class="ititle">${esc(i.title)}</div>
      ${sub.length ? `<div class="isub">${sub.join(' · ')}</div>` : ''}
      ${tags.length ? `<div class="itags">${tags.join('')}</div>` : ''}</div>
    <div class="iside">
      ${ins && !i.ins_status ? `<button class="btn ins-btn" data-act="ins-request" data-id="${i.id}" aria-label="הקם ליד: ${esc(i.title)}">הקם ליד</button>` : ''}
      ${ins && L.canTakeIns(i, S.me.display_name) ? `<button class="btn ins-btn" data-act="ins-take" data-id="${i.id}" aria-label="קח אליי את בקשת הליד: ${esc(i.title)}">קח אליי</button>` : ''}
      ${ins && L.canOpenIns(i, S.me.display_name) ? `<button class="btn ins-btn" data-act="ins-open" data-id="${i.id}" aria-label="הפעל את קלוד: ${esc(i.title)}">הפעל את קלוד</button>` : ''}
      ${sign && !i.ins_status ? `<button class="btn ins-btn" data-act="sign-request" data-id="${i.id}" aria-label="הכן חתימה ירוקה: ${esc(i.title)}">הכן חתימה ירוקה</button>` : ''}
      ${sign && L.canOpenSign(i, S.me.display_name) ? `<button class="btn ins-btn" data-act="sign-open" data-id="${i.id}" aria-label="הפעל את קלוד: ${esc(i.title)}">הפעל את קלוד</button>` : ''}
      ${sign && i.ins_status === 'ready' ? `<button class="btn ins-btn" data-act="sign-sent" data-id="${i.id}" aria-label="שלחתי ללקוחות: ${esc(i.title)}">שלחתי ללקוחות</button>` : ''}
      ${L.isLawyerItem(i, client(i.client_id)) && !i.done && !i.removed ? `<button class="btn ins-btn" data-act="sign-how" data-id="${i.id}" aria-haspopup="true" aria-label="איך חותמים: ${esc(i.title)}">איך חותמים?</button>` : ''}
      ${open.map((r) => r.status === 'pending'
        ? `<button class="tag rem" data-act="cancel-rem" data-id="${r.id}" title="לחצו כדי לבטל">${I.bell}${esc(L.reminderLabel(r))}</button>`
        : `<span class="tag rem" title="כבר בתור הוואטסאפ, אי אפשר לבטל">${I.bell}${esc(L.reminderLabel(r))} · בתור</span>`).join('')}
      ${open.length ? '' : `<button class="bell" data-act="remind" data-id="${i.id}" aria-label="תזכורת: ${esc(i.title)}">${I.bell}<span class="lbl">תזכורת</span></button>`}
      <button class="more" data-act="item-menu" data-id="${i.id}" aria-label="עוד פעולות: ${esc(i.title)}">${I.more}</button>
    </div>
  </li>`;
}

// ===== תפריטים צפים =====
function popMenu(anchor, entries) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu'; m.id = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = entries.map((e, n) => (e.html ? e.html : `<button role="menuitem" data-n="${n}">${e.icon || ''}${esc(e.label)}</button>`)).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const left = Math.min(Math.max(8, r.left + window.scrollX), window.scrollX + innerWidth - m.offsetWidth - 8);
  m.style.left = `${left}px`;
  m.style.top = `${r.bottom + window.scrollY + 6}px`;
  m.onclick = (ev) => { const b = ev.target.closest('[data-n]'); if (!b) return; closeMenu(); entries[+b.dataset.n].run(); };
  m.querySelector('button')?.focus();
  setTimeout(() => document.addEventListener('click', outside, { once: true }), 0);
  function outside(ev) { if (!m.contains(ev.target)) closeMenu(); else document.addEventListener('click', outside, { once: true }); }
}
function closeMenu() { document.getElementById('menu')?.remove(); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// ===== חלונות =====
function dialog(html, onSubmit) {
  const d = document.createElement('dialog');
  d.className = 'dlg';
  d.innerHTML = `<form method="dialog" novalidate>${html}</form>`;
  document.body.appendChild(d);
  const form = d.querySelector('form');
  form.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) { e.preventDefault(); d.close(); } });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const errEl = form.querySelector('.err');
    btn.disabled = true;
    try { const msg = await onSubmit(form); if (msg) { errEl.textContent = msg; btn.disabled = false; return; } d.close(); }
    catch (err) { errEl.textContent = failMsg(err); btn.disabled = false; }
  };
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
const chipGroup = (name, options, checked) => `<div class="chips" role="radiogroup">${options.map((o) => `<label><input type="radio" name="${name}" value="${esc(o)}" ${o === checked ? 'checked' : ''} required><span>${esc(o)}</span></label>`).join('')}</div>`;

function clientDialog(c) {
  dialog(`<h2>${c ? 'עריכת פרטי לקוח' : 'לקוח חדש'}</h2>
    <label class="field"><span>שם הלקוח</span><input name="name" maxlength="120" value="${esc(c?.name)}" placeholder="למשל: משפחת כהן" required></label>
    ${c ? `<p class="hint">סוג העסקה והבנק: ${esc(c.deal_type)} · ${esc(c.bank)}. כדי לשנות אותם, פותחים לקוח חדש.</p>` : `
    <div class="field"><span>סוג עסקה</span>${chipGroup('deal_type', DEAL_TYPES)}</div>
    <div class="field"><span>בנק</span>${chipGroup('bank', BANKS)}</div>`}
    <label class="field"><span>עורך דין (לא חובה)</span><input name="lawyer" maxlength="80" value="${esc(c?.lawyer)}"></label>
    <label class="field"><span>תאריך ביצוע (לא חובה)</span><input name="due" type="date" value="${esc(c?.due_date || '')}"></label>
    ${c ? `<label class="field"><span>אישור עקרוני בתוקף עד (לא חובה)</span><input name="approval" type="date" value="${esc(c.approval_until || '')}"></label>
    <p class="hint">10 ימים לפני שהאישור פג תצא לרפאל תזכורת בוואטסאפ.</p>` : ''}
    <label class="field"><span>הערות (לא חובה)</span><textarea name="notes" maxlength="2000">${esc(c?.notes)}</textarea></label>
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">${c ? 'שמירה' : 'יצירת לקוח'}</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const name = f.name.value.trim();
    if (!name) return 'צריך לכתוב שם לקוח.';
    const due_date = f.due.value || null;
    if (c) { await db.updateClient(c.id, { name, lawyer: f.lawyer.value.trim() || null, notes: f.notes.value.trim() || null, due_date, approval_until: f.approval.value || null }); toast('הפרטים נשמרו'); return; }
    const deal = f.querySelector('[name=deal_type]:checked')?.value, bank = f.querySelector('[name=bank]:checked')?.value;
    if (!deal || !bank) return 'צריך לבחור סוג עסקה ובנק.';
    const id = await db.createClient({ name, deal_type: deal, bank, lawyer: f.lawyer.value, notes: f.notes.value });
    // הלקוח כבר נוצר. אם רק התאריך לא נשמר – לא משאירים את החלון פתוח (לחיצה נוספת הייתה יוצרת לקוח כפול).
    let dueFailed = false;
    if (due_date) { try { await db.updateClient(id, { due_date }); } catch { dueFailed = true; } }
    await reload();
    S.sel = id; S.archive = S.near = false; S.mobileOpen = true; S.addOpen = false;
    renderRegions();
    if (narrow()) scrollTo(0, 0);
    toast(dueFailed ? 'הלקוח נוסף, אבל תאריך הביצוע לא נשמר. אפשר להוסיף אותו בעריכת הפרטים.' : 'הלקוח נוסף, ורשימת המסמכים מוכנה');
  });
}

function tomorrowNineLocal() {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
}

function reminderDialog(item) {
  const c = client(item.client_id);
  const meIsRafael = /רפאל/.test(S.me.display_name || '');
  dialog(`<h2>תזכורת בוואטסאפ</h2>
    <p class="hint">${esc(item.title)} – ${esc(c.name)}</p>
    <div class="field"><span>למי לשלוח</span>${chipGroup('to', Object.values(L.RECIPIENTS), meIsRafael ? 'רפאל' : 'אבינתן')}</div>
    <div class="field"><span>מתי</span>${chipGroup('when', ['עכשיו', 'בתאריך ושעה'], 'בתאריך ושעה')}
      <input type="datetime-local" name="at" value="${tomorrowNineLocal()}" aria-label="תאריך ושעה"></div>
    <label class="field"><span>הטקסט שיישלח</span><textarea name="text" maxlength="500">${esc(L.defaultReminderText(item.title, c.name))}</textarea></label>
    <p class="hint">התזכורת יוצאת מהוואטסאפ של המשרד, כשהמחשב במשרד דולק. בשבת היא תצא אחרי צאת השבת.</p>
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">שמירת תזכורת</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const to = Object.keys(L.RECIPIENTS).find((k) => L.RECIPIENTS[k] === f.querySelector('[name=to]:checked')?.value);
    const now = f.querySelector('[name=when]:checked')?.value === 'עכשיו';
    const text = f.text.value.trim();
    if (!to) return 'צריך לבחור למי לשלוח.';
    if (!text) return 'צריך לכתוב טקסט לתזכורת.';
    let at = new Date();
    if (!now) {
      if (!f.at.value) return 'צריך לבחור תאריך ושעה.';
      at = new Date(f.at.value);
      if (at < new Date(Date.now() - 60000)) return 'הזמן שבחרתם כבר עבר. בחרו זמן עתידי, או "עכשיו".';
    }
    const r = await db.createReminder({ item_id: item.id, client_id: item.client_id, recipient: to, send_at: at.toISOString(), text });
    upsert('reminders', r); renderRegions();
    toast(now ? 'התזכורת תצא בדקות הקרובות' : 'התזכורת נשמרה');
  });
}

// לחיצה על המספרים למעלה (רפאל 29.12.2026, PRD R75)
function showNear(on) {
  S.near = on; S.archive = false;
  if (!visibleClients().some((c) => c.id === S.sel)) { S.sel = null; S.addOpen = false; }
  renderRegions();
}
function todayDialog() {
  const list = L.remindersToday(S.reminders);
  const d = dialog(`<h2>תזכורות היום</h2>
    ${list.length ? `<ul class="list today">${list.map((r) => {
    const c = client(r.client_id);
    return `<li class="item"><div class="ibody"><div class="ititle">${esc(r.text)}</div><div class="isub">${esc(L.reminderLabel(r))}${r.status === 'queued' ? ' · בתור לשליחה' : ''}</div></div>${c ? `<button class="btn" type="button" data-go="${c.id}" aria-label="פתח את ${esc(c.name)}">פתח לקוח</button>` : ''}</li>`;
  }).join('')}</ul>` : '<p class="hint">אין תזכורות שמחכות לשליחה היום.</p>'}
    <div class="row"><button class="btn" data-close>סגור</button></div>`, async () => {});
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    d.close();
    if (narrow()) S.listY = scrollY;
    Object.assign(S, { sel: b.dataset.go, archive: !!client(b.dataset.go)?.archived, near: false, q: '', mobileOpen: true, addOpen: false });
    document.getElementById('q').value = '';
    renderRegions();
    if (narrow()) scrollTo(0, 0); else document.querySelector('.card.sel')?.scrollIntoView({ block: 'center' });
  });
}

// "על מי זה עכשיו": תגית אחת לשורה פתוחה (PRD R21)
function ownerDialog(item) {
  const NONE = 'אף אחד';
  dialog(`<h2>על מי זה עכשיו?</h2><p class="hint">${esc(item.title)}</p>
    <div class="field">${chipGroup('owner', [...L.OWNERS, NONE], item.owner || NONE)}</div>
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const v = f.querySelector('[name=owner]:checked')?.value;
    const owner = !v || v === NONE ? null : v;
    upsert('items', await db.setItemOwner(item.id, owner)); renderRegions();
    toast(owner ? `סומן: אצל ${owner}` : 'התגית הוסרה');
  });
}

function noteDialog(item) {
  dialog(`<h2>הערה</h2><p class="hint">${esc(item.title)}</p>
    <label class="field"><span>הערה קצרה</span><textarea name="note" maxlength="300" placeholder="למשל: אצל עו״ד, לבקש עד חמישי">${esc(item.note)}</textarea></label>
    <p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => { upsert('items', await db.setItemNote(item.id, f.note.value)); renderRegions(); });
}

function confirmDialog(title, text, okLabel, run) {
  dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p><p class="err" role="alert"></p>
    <div class="row"><button class="btn danger" type="submit">${esc(okLabel)}</button><button class="btn" data-close>ביטול</button></div>`, run);
}

// ===== פעולות =====
function upsert(table, row) {
  const arr = S[table], i = arr.findIndex((r) => r.id === row.id);
  if (i >= 0) arr[i] = { ...arr[i], ...row }; else arr.push(row);
}

async function reload() { Object.assign(S, await db.loadAll()); }

async function toggle(id) {
  const it = S.items.find((i) => i.id === id);
  if (!it) return;
  const before = { done: it.done, done_by: it.done_by, done_at: it.done_at };
  Object.assign(it, { done: !it.done, done_by: !it.done ? S.me.display_name : null, done_at: !it.done ? new Date().toISOString() : null });
  renderRegions();
  try { upsert('items', await db.toggleItem(id, it.done)); renderRegions(); return true; }
  catch (e) { Object.assign(it, before); renderRegions(); toast(failMsg(e), true); return false; }
}

// "הקם ליד" / "הכן חתימה ירוקה" / "שלחתי ללקוחות": מסמן מיד, ואם השמירה נכשלה – מחזיר כמו שהיה
// פותח את קלוד במחשב של מי שלחץ, כשהמילה כבר כתובה (PRD R68). השליחה עצמה היא לחיצה של האדם. בטלפון אין קלוד שולחני.
function openClaude(word) {
  if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) { toast(`נרשם. עכשיו כתוב לקלוד במחשב שלך: ${word}`); return; }
  window.location.href = `claude://code/new?q=${encodeURIComponent(word)}`;
  toast(`קלוד נפתח במחשב שלך, לחץ שם על שליחה. לא נפתח? כתוב לקלוד: ${word}`);
}
async function insRequest(id, status = 'requested', okMsg = '') {
  const it = S.items.find((i) => i.id === id);
  if (!it || (status === 'requested' ? it.ins_status : it.ins_status !== 'ready')) return;
  const before = { ins_status: it.ins_status, ins_by: it.ins_by, ins_at: it.ins_at, ins_note: it.ins_note };
  Object.assign(it, status === 'requested'
    ? { ins_status: 'requested', ins_by: S.me.display_name, ins_at: new Date().toISOString(), ins_note: null }
    : { ins_status: status, ins_at: new Date().toISOString() });
  renderRegions();
  try {
    upsert('items', await db.setInsurance(id, status));
    renderRegions(); Control.render();
    if (okMsg) toast(okMsg); else openClaude(L.isSignItem(it) ? 'חתימות' : 'ביטוחים');
  } catch (e) { Object.assign(it, before); renderRegions(); toast(failMsg(e), true); }
}

// "קח אליי": בקשת ליד של מישהו אחר שעוד לא נשלחה עוברת למי שלחץ (PRD R67). השרת רושם שם רק בבקשה חדשה, לכן מבטלים ומבקשים שוב.
function insTake(id) {
  const it = S.items.find((i) => i.id === id);
  if (!L.canTakeIns(it, S.me.display_name)) return;
  confirmDialog('לקחת את הבקשה אליי', `להעביר אליך את בקשת הליד של "${it.title}" (עכשיו אצל ${L.firstName(it.ins_by) || 'לא ידוע'})?${it.ins_status === 'needs_id' ? ` הטיפול כבר התחיל ונעצר ב: ${it.ins_note || 'הקלדת ת״ז'}. קלוד יבדוק מה כבר נשלח לפני שימשיך.` : ''}`, 'קח אליי', async () => {
    upsert('items', await db.setInsurance(id, null));
    try { upsert('items', await db.setInsurance(id, 'requested')); }
    finally { renderRegions(); Control.render(); }
    openClaude('ביטוחים');
  });
}
// "איך חותמים?": הבחירה מסמנת ✓, והשרת פותח לרפאל את משימת ההמשך (PRD R30)
function signHowMenu(btn, item) {
  const run = (where, msg) => async () => {
    const before = { done: item.done, done_by: item.done_by, done_at: item.done_at, note: item.note };
    const note = L.signedNote(item.note, where);
    Object.assign(item, { done: true, done_by: S.me.display_name, done_at: new Date().toISOString(), note });
    renderRegions();
    try { upsert('items', await db.setSigned(item.id, note)); renderRegions(); toast(msg); }
    catch (e) { Object.assign(item, before); renderRegions(); toast(failMsg(e), true); }
  };
  popMenu(btn, [
    { label: 'עו״ד של הלקוח – התקבל סרוק וחתום', run: run('client', 'סומן. כשכל המקורות של הלקוחות יהיו מוכנים, תיפתח השורה: מסמכי מקור לקוחות') },
    { label: 'עו״ד בסניף', run: run('branch', 'סומן. נפתחה משימה: לדאוג שעורך דין יגיע לסניף') },
  ]);
}

// ===== סדר המשימות: גרירה, חצים במקלדת ותפריט השורה (PRD R28) =====
const openIds = (cid) => L.openFirst(itemsOf(cid).filter((i) => !i.removed && !i.done)).map((i) => i.id);

// מסדר מיד על המסך, ואם השמירה נכשלה – מחזיר כמו שהיה
async function saveOrder(cid, ids) {
  if (!ids || ids.join() === openIds(cid).join()) return renderRegions();
  const before = new Map(itemsOf(cid).map((i) => [i.id, i.position]));
  const apply = (map) => S.items.forEach((i) => { if (map.has(i.id)) i.position = map.get(i.id); });
  apply(L.reorder(itemsOf(cid), ids));
  renderRegions();
  try { await db.reorderItems(cid, ids); toast('הסדר נשמר'); }
  catch (e) { apply(before); renderRegions(); toast(failMsg(e), true); }
}
const moveItem = (item, to) => saveOrder(item.client_id, L.moveId(openIds(item.client_id), item.id, to));

app.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('[data-drag]');
  if (!grip || S.drag || e.button) return;
  e.preventDefault();
  grip.focus({ preventScroll: true });
  const li = grip.closest('.item'), list = li.parentNode, cid = S.sel;
  const isOpen = (el) => el?.matches?.('.item:not(.done)');
  const detail = document.getElementById('detail');
  const grab = e.clientY - li.getBoundingClientRect().top;
  let y = e.clientY, raf = 0;
  S.drag = true;
  li.classList.add('dragging'); document.body.classList.add('is-dragging');
  // הדף זז לבד כשמגיעים לקצה
  const edgeScroll = () => {
    const phone = narrow(), r = detail.getBoundingClientRect();
    const top = phone ? document.querySelector('.top').getBoundingClientRect().bottom : Math.max(r.top, 0);
    const bottom = phone ? innerHeight : Math.min(r.bottom, innerHeight);
    const step = y < top + 50 ? -9 : y > bottom - 50 ? 9 : 0;
    if (step) (phone ? window : detail).scrollBy(0, step);
  };
  // מזיזים את השכנים ולא את השורה הנגררת, כדי שהאצבע לא תאבד אותה
  const frame = () => {
    edgeScroll();
    li.style.transform = '';
    const h = li.offsetHeight, want = y - grab;
    for (let p; isOpen(p = li.previousElementSibling);) {
      const r = p.getBoundingClientRect();
      if (want >= r.top + r.height / 2) break;
      li.after(p);
    }
    for (let n; isOpen(n = li.nextElementSibling);) {
      const r = n.getBoundingClientRect();
      if (want + h <= r.top + r.height / 2) break;
      li.before(n);
    }
    li.style.transform = `translateY(${want - li.getBoundingClientRect().top}px)`;
    raf = requestAnimationFrame(frame);
  };
  const onMove = (ev) => { if (ev.pointerId === e.pointerId) y = ev.clientY; };
  const end = (save) => {
    cancelAnimationFrame(raf);
    if (save) frame();
    cancelAnimationFrame(raf);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel); removeEventListener('keydown', onKey, true);
    const ids = [...list.children].filter(isOpen).map((el) => el.dataset.id);
    li.classList.remove('dragging'); li.style.transform = ''; document.body.classList.remove('is-dragging');
    S.drag = false;
    if (save) {
      // מה שהשתנה אצל מישהו אחר בזמן הגרירה (סומן, הורד, נוסף) לא נדרס
      const now = openIds(cid);
      saveOrder(cid, [...ids.filter((id) => now.includes(id)), ...now.filter((id) => !ids.includes(id))]);
    } else renderRegions();
  };
  const onUp = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; end(true); } };
  const onCancel = (ev) => { if (ev.pointerId === e.pointerId) end(false); };
  const onKey = (ev) => { if (ev.key === 'Escape') end(false); };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onCancel); addEventListener('keydown', onKey, true);
  raf = requestAnimationFrame(frame);
});
app.addEventListener('keydown', (e) => {
  const id = e.target.dataset?.drag;
  if (!id || S.drag || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const it = S.items.find((i) => i.id === id);
  if (it) moveItem(it, e.key === 'ArrowUp' ? -1 : 1);
});

async function act(fn, okMsg) {
  try { await fn(); renderRegions(); if (okMsg) toast(okMsg); } catch (e) { toast(failMsg(e), true); }
}

function itemMenu(btn, item) {
  const ids = item.done ? [] : openIds(item.client_id), at = ids.indexOf(item.id);
  popMenu(btn, [
    ...(at > 0 ? [{ label: 'העבר לראש הרשימה', icon: I.up, run: () => moveItem(item, 'top') }] : []),
    ...(at > 1 ? [{ label: 'העבר למעלה', icon: I.up, run: () => moveItem(item, -1) }] : []),
    ...(at >= 0 && at < ids.length - 1 ? [{ label: 'העבר למטה', icon: I.down, run: () => moveItem(item, 1) }] : []),
    { label: item.note ? 'ערוך הערה' : 'הוסף הערה', run: () => noteDialog(item) },
    { label: 'תזכורת חדשה', icon: I.bell, run: () => reminderDialog(item) },
    ...(!item.done ? [{ label: item.owner ? `על מי זה עכשיו (אצל ${item.owner})` : 'על מי זה עכשיו', run: () => ownerDialog(item) }] : []),
    ...(L.isInsuranceItem(item) && item.ins_status && !item.done ? [{ label: 'בטל בקשת ליד', run: () => confirmDialog('ביטול בקשת ליד', `לבטל את בקשת הליד של "${item.title}"? התגית תימחק, וגם תזכורות הביטוח שעוד לא נשלחו.`, 'בטל בקשה', async () => { upsert('items', await db.setInsurance(item.id, null)); renderRegions(); Control.render(); toast('הבקשה בוטלה'); }) }] : []),
    ...(L.isSignItem(item) && item.ins_status && !item.done ? [{ label: 'בטל בקשת חתימה', run: () => confirmDialog('ביטול בקשת חתימה', `לבטל את בקשת החתימה הירוקה של "${item.title}"? התגית תימחק. טיוטה שכבר הוכנה בחתימה ירוקה נשארת שם.`, 'בטל בקשה', async () => { upsert('items', await db.setInsurance(item.id, null)); renderRegions(); Control.render(); toast('הבקשה בוטלה'); }) }] : []),
    { label: 'הורד מהרשימה', run: () => act(async () => upsert('items', await db.setItemRemoved(item.id, true)), 'הפריט הורד מהרשימה של הלקוח') },
    ...(item.manual ? [{ label: 'מחק משימה', icon: I.trash, run: () => confirmDialog('מחיקת משימה', `למחוק את "${item.title}"?`, 'מחק', async () => { await db.deleteItem(item.id); S.items = S.items.filter((x) => x.id !== item.id); renderRegions(); }) }] : []),
  ]);
}

function mainMenu(btn) {
  popMenu(btn, [
    { html: `<div class="who">${esc(S.me.display_name || '')}<br><span class="ltr">${esc(S.me.email)}</span></div>` },
    { label: S.archive ? 'לקוחות פעילים' : 'ארכיון', icon: I.archive, run: () => { S.archive = !S.archive; S.near = false; S.sel = null; S.view = 'board'; S.tab = 'docs'; renderShell(); } },
    { label: 'ייצוא לאקסל', icon: I.download, run: exportCsv },
    { label: 'טבלת כללים', icon: I.gear, run: () => { S.view = 'rules'; S.rules.rows = null; S.tab = 'docs'; renderShell(); } },
    { label: 'יציאה', icon: I.out, run: async () => { await db.signOut(); location.reload(); } },
  ].map((e, n, arr) => e));
}

function exportCsv() {
  const by = {};
  for (const i of S.items) (by[i.client_id] ||= []).push(i);
  const list = L.sortClients(S.clients, Object.fromEntries(S.clients.map((c) => [c.id, progressOf(c.id)])));
  const blob = new Blob([L.toCsv(list, by)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `בטחונות-${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('הקובץ ירד למחשב');
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  const c = client(S.sel);
  switch (b.dataset.act) {
    case 'new-client': return S.tab === 'intake' ? Intake.newClient() : S.tab === 'after' ? After.moveDialog(null) : clientDialog();
    case 'executed': return executed(c);
    case 'menu': return mainMenu(b);
    case 'tab': if (tabDragged) return; return setTab(id);
    case 'select': if (narrow()) S.listY = scrollY; S.sel = id; S.peek = peekAt(id); S.addOpen = false; S.mobileOpen = true; renderRegions(); if (narrow()) scrollTo(0, 0); return;
    case 'back': S.mobileOpen = false; renderRegions(); scrollTo(0, S.listY || 0); return;
    case 'sort': S.sort = id; try { localStorage.setItem('lb-sort', id); } catch {} renderRegions(); return;
    case 'archive-view': S.archive = false; S.sel = null; return refresh();
    case 'toggle': return toggle(id);
    case 'remind': return reminderDialog(S.items.find((i) => i.id === id));
    case 'ins-request': return insRequest(id);
    case 'ins-take': return insTake(id);
    case 'ins-open': return openClaude('ביטוחים');
    case 'sign-request': return insRequest(id);
    case 'sign-open': return openClaude('חתימות');
    case 'sign-sent': return insRequest(id, 'sent', 'סומן שנשלח ללקוחות לחתימה');
    case 'sign-how': return signHowMenu(b, S.items.find((i) => i.id === id));
    case 'item-menu': return itemMenu(b, S.items.find((i) => i.id === id));
    case 'restore': return act(async () => upsert('items', await db.setItemRemoved(id, false)), 'הפריט חזר לרשימה');
    case 'cancel-rem': return confirmDialog('ביטול תזכורת', 'לבטל את התזכורת הזו? היא לא תישלח.', 'בטל תזכורת', async () => { upsert('reminders', await db.cancelReminder(id)); renderRegions(); toast('התזכורת בוטלה'); });
    case 'stat-active': return showNear(false);
    case 'stat-near': return showNear(!S.near || S.archive);
    case 'stat-rem': return todayDialog();
    case 'move-stage': return Case.moveFromBoard(c);
    case 'edit-client': return clientDialog(c);
    case 'edit-due': return dueDialog(c);
    case 'archive': return act(async () => { upsert('clients', await db.updateClient(c.id, { archived: true })); S.sel = null; S.mobileOpen = false; }, 'הלקוח עבר לארכיון');
    case 'unarchive': return act(async () => { upsert('clients', await db.updateClient(c.id, { archived: false })); S.archive = false; S.sel = c.id; }, 'הלקוח חזר ללקוחות הפעילים');
    case 'delete-client': return confirmDialog('מחיקת לקוח', `למחוק את ${c.name}? אי אפשר לבטל.`, 'מחק לצמיתות', async () => {
      await db.deleteClient(c.id);
      S.clients = S.clients.filter((x) => x.id !== c.id); S.items = S.items.filter((x) => x.client_id !== c.id); S.reminders = S.reminders.filter((x) => x.client_id !== c.id);
      S.sel = null; S.mobileOpen = false; renderRegions(); toast('הלקוח נמחק');
    });
    case 'add-open': S.addOpen = true; renderRegions(); document.getElementById('new-task')?.focus(); return;
    case 'add-cancel': S.addOpen = false; return renderRegions();
    case 'add-task': return addTask();
    default: return rulesClick(b, e);
  }
});
app.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'new-task') { e.preventDefault(); addTask(); }
  if (e.key === 'Escape' && e.target.id === 'new-task') { S.addOpen = false; renderRegions(); }
});

// "בוצע": שואלים מה נשאר, והלקוח עובר מהלוח ל"אחרי ביצוע" (PRD R77)
function executed(c) {
  Control.closeDialog();
  After.moveDialog(c, L.openFirst(itemsOf(c.id)).filter((i) => !i.removed && !i.done), Case.executedStage(c));
}

async function addTask() {
  const input = document.getElementById('new-task');
  const title = input?.value.trim();
  if (!title) { input?.focus(); return; }
  const c = client(S.sel);
  const pos = Math.max(0, ...itemsOf(c.id).map((i) => i.position)) + 1;
  input.disabled = true;
  try { upsert('items', await db.addManualItem(c.id, title, pos)); S.addOpen = true; renderRegions(); const n = document.getElementById('new-task'); if (n) { n.value = ''; n.focus(); } }
  catch (e) { input.disabled = false; toast(failMsg(e), true); }
}

// ===== טבלת כללים (מנהל) =====
function rulesRows() {
  if (!S.rules.rows) {
    S.rules.rows = S.templates.filter((t) => t.deal_type === S.rules.type && t.bank === S.rules.bank)
      .sort((a, b) => a.position - b.position).map((t) => ({ title: t.title, optional: t.optional }));
    S.rules.dirty = false;
  }
  return S.rules.rows;
}

function rulesHtml() {
  const rows = rulesRows();
  return `<main class="rules"><div class="panel">
    <button class="link quiet" data-act="rules-back" style="justify-self:start">${I.back}חזרה ללוח</button>
    <h2>טבלת כללים</h2>
    <p class="hint">בוחרים סוג עסקה ובנק, ועורכים את רשימת המסמכים של הצירוף הזה. שינוי כאן משפיע רק על לקוחות חדשים.</p>
    <div class="field"><span>סוג עסקה</span><div class="chips">${DEAL_TYPES.map((t) => `<label><input type="radio" name="rt" value="${esc(t)}" ${t === S.rules.type ? 'checked' : ''} data-act="rules-combo"><span>${esc(t)}</span></label>`).join('')}</div></div>
    <div class="field"><span>בנק</span><div class="chips">${BANKS.map((b) => `<label><input type="radio" name="rb" value="${esc(b)}" ${b === S.rules.bank ? 'checked' : ''} data-act="rules-combo"><span>${esc(b)}</span></label>`).join('')}</div></div>
  </div>
  <div class="panel">
    <h3>${esc(S.rules.type)} · ${esc(S.rules.bank)} – ${rows.length} מסמכים</h3>
    <div>${rows.map((r, n) => `<div class="rrow">
      <span class="n">${n + 1}</span>
      <input type="text" data-key="rt-${n}" data-rule="${n}" value="${esc(r.title)}" maxlength="200" aria-label="שם המסמך ${n + 1}">
      <label class="opt"><input type="checkbox" data-opt="${n}" ${r.optional ? 'checked' : ''}>לפי הצורך</label>
      <span class="ops"><button data-act="rules-up" data-n="${n}" aria-label="למעלה" ${n === 0 ? 'disabled' : ''}>${I.up}</button><button data-act="rules-down" data-n="${n}" aria-label="למטה" ${n === rows.length - 1 ? 'disabled' : ''}>${I.down}</button><button data-act="rules-del" data-n="${n}" aria-label="מחיקה">${I.trash}</button></span>
    </div>`).join('')}</div>
    <button class="link" data-act="rules-add" style="justify-self:start">${I.plus}הוסף מסמך</button>
    <div class="savebar"><button class="btn primary" data-act="rules-save" ${S.rules.dirty ? '' : 'disabled'}>שמירת הרשימה</button>
      <button class="btn" data-act="rules-reset" ${S.rules.dirty ? '' : 'disabled'}>ביטול השינויים</button>
      <span class="hint">${S.rules.dirty ? 'יש שינויים שלא נשמרו' : ''}</span></div>
  </div></main>`;
}

function rulesClick(b, e) {
  const n = +b.dataset.n, rows = S.rules.rows;
  const mark = () => { S.rules.dirty = true; refresh(); };
  switch (b.dataset.act) {
    case 'rules-back':
      if (S.rules.dirty && !confirm('יש שינויים שלא נשמרו. לצאת בלי לשמור?')) return;
      S.view = 'board'; S.rules.rows = null; return refresh();
    case 'rules-combo': {
      const t = document.querySelector('[name=rt]:checked').value, bk = document.querySelector('[name=rb]:checked').value;
      if (t === S.rules.type && bk === S.rules.bank) return;
      if (S.rules.dirty && !confirm('יש שינויים שלא נשמרו. לעבור בלי לשמור?')) { e.preventDefault(); return; }
      S.rules.type = t; S.rules.bank = bk; S.rules.rows = null; return refresh();
    }
    case 'rules-up': [rows[n - 1], rows[n]] = [rows[n], rows[n - 1]]; return mark();
    case 'rules-down': [rows[n + 1], rows[n]] = [rows[n], rows[n + 1]]; return mark();
    case 'rules-del': rows.splice(n, 1); return mark();
    case 'rules-add': rows.push({ title: '', optional: false }); S.rules.dirty = true; refresh(); document.querySelector(`[data-rule="${rows.length - 1}"]`)?.focus(); return;
    case 'rules-reset': S.rules.rows = null; return refresh();
    case 'rules-save': return saveRules(b);
  }
}
app.addEventListener('input', (e) => {
  if (e.target.dataset.rule !== undefined) { S.rules.rows[+e.target.dataset.rule].title = e.target.value; markDirtyQuiet(); }
});
app.addEventListener('change', (e) => {
  if (e.target.dataset.opt !== undefined) { S.rules.rows[+e.target.dataset.opt].optional = e.target.checked; markDirtyQuiet(); }
});
function markDirtyQuiet() {
  S.rules.dirty = true;
  document.querySelectorAll('[data-act=rules-save],[data-act=rules-reset]').forEach((x) => { x.disabled = false; });
  const h = document.querySelector('.savebar .hint'); if (h) h.textContent = 'יש שינויים שלא נשמרו';
}
async function saveRules(btn) {
  const rows = S.rules.rows.filter((r) => r.title.trim());
  if (!rows.length) { toast('הרשימה ריקה. צריך לפחות מסמך אחד.', true); return; }
  btn.disabled = true;
  try { S.templates = await db.saveTemplates(S.rules.type, S.rules.bank, rows); S.rules.rows = null; refresh(); toast('הרשימה נשמרה. היא תחול על לקוחות חדשים.'); }
  catch (e) { btn.disabled = false; toast(failMsg(e), true); }
}

// ===== עדכון בלייב =====
let rerenderTimer;
function applyChange(table, type, row) {
  if (type === 'DELETE') {
    S[table] = S[table].filter((r) => r.id !== row.id);
    if (table === 'after_clients') S.after_tasks = S.after_tasks.filter((x) => x.after_id !== row.id);
    if (table === 'intake_clients') S.intake_docs = S.intake_docs.filter((x) => x.client_id !== row.id);
    if (table === 'clients') { S.items = S.items.filter((x) => x.client_id !== row.id); S.reminders = S.reminders.filter((x) => x.client_id !== row.id); }
  } else upsert(table, row);
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => { if (S.view === 'board' || S.tab === 'intake' || S.tab === 'after') renderRegions(); if (table === 'items') Control.render(); else Control.refreshCard(); }, 60);
}
function onLive(status) {
  const was = S.live;
  S.live = status === 'SUBSCRIBED' ? 'ok' : (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') ? 'down' : S.live;
  if (was !== S.live && S.view === 'board') renderRegions();
  if (was === 'down' && S.live === 'ok') reload().then(renderRegions).catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.me) reload().then(() => (S.view === 'board' ? renderRegions() : null)).catch(() => {});
});
addEventListener('resize', () => { if (!narrow()) document.body.classList.remove('detail-open'); });

// ===== הפעלה =====
let intakeReady = false;
async function boot() {
  try {
    const s = await db.session();
    if (!s) return renderLogin('in', RECOVERY ? 'הקישור מהמייל כבר לא בתוקף. לחצו "שכחתי סיסמה" ונשלח חדש.' : '');
    if (RECOVERY) return renderNewPassword();
    const me = await db.currentMember();
    if (!me?.role) return renderNoAccess(me?.email || s.user.email);
    S.me = me;
    await reload();
    const openBoard = (id) => { Control.closeDialog(); S.sel = id; S.peek = peekAt(id); S.archive = !!client(id)?.archived; S.near = false; S.view = 'board'; S.mobileOpen = true; S.addOpen = false; setTab('docs'); };
    Case.mount({ S, db, esc, dialog, chipGroup, toast, failMsg, upsert, reload, openBoard, boardProgress: progressOf, boardItems: itemsOf, toggleItem: toggle, docStatus: Intake.statusDialog, checkIcon: I.check, setStage: Control.setStage, stages: Control.stages, sheetClients: Control.sheetClients, changed: Control.render, executed,
      openIntake: (id) => { Control.closeDialog(); Intake.select(id); setTab('intake'); } });
    Control.mountControl(null, {
      card: Case,
      call: db.controlCall, toast, onCount: setWaiting,
      goto: (t) => setTab(t),
      // ביטוחים שמחכים למי שמוצג ב"משימות" (R18), ומעבר ללקוח בלחיצה
      insWaiting: (name) => L.insWaiting(S.items, S.clients, name),
      openClient: (id) => { S.sel = id; S.peek = peekAt(id); S.archive = S.near = false; S.view = 'board'; S.mobileOpen = true; S.addOpen = false; setTab('docs'); },
    });
    if (!intakeReady) { intakeReady = true; Intake.mount({ S, db, esc, I, demo: DEMO, narrow, isAdmin, dialog, confirmDialog, chipGroup, popMenu, ringHtml, toast, failMsg, upsert, reload, DEAL_TYPES, BANKS,
      openBoard, moveStage: Case.moveFromIntake });
      After.mount({ S, db, esc, I, demo: DEMO, narrow, dialog, confirmDialog, popMenu, toast, failMsg, upsert, reload, BANKS, openBoard, goto: () => setTab('after') }); }
    renderShell();
    db.subscribe(applyChange, onLive);
    Control.load();
  } catch (e) {
    app.innerHTML = `<main class="login"><div class="box"><h1>אין חיבור</h1><p>${netError(e) ? 'אין חיבור לאינטרנט.' : 'לא הצלחנו לטעון את הלוח.'} נסו לרענן את הדף.</p><button class="btn primary" onclick="location.reload()">רענון</button></div></main>`;
  }
}
boot();
if ('serviceWorker' in navigator && !DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
