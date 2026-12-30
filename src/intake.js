// לשונית "איסוף מסמכים" (PRD R39–R44, רפאל 27.12.2026). אותה שפה עיצובית של לוח הבטחונות.
// הפעולות מסומנות data-i (ולא data-act), כדי שלא יתנגשו עם האירועים של הבטחונות.
import * as N from './intake-logic.js';
import { hasWords } from './logic.js';
import { OWNERS, ownerClass } from './control-logic.js';

let o = null;            // הכלים שמגיעים מ-ui.js
const V = { sel: null, archive: false, open: false, listY: 0, add: false, filter: null, mgr: '' };
const esc = (v) => o.esc(v);
const S = () => o.S;
const docsOf = (id) => S().intake_docs.filter((d) => d.client_id === id);
const client = (id) => S().intake_clients.find((c) => c.id === id);
const people = (c) => (Array.isArray(c.people) ? c.people : []);
const el = (id) => document.getElementById(id);

export function mount(opts) { o = opts; document.getElementById('app').addEventListener('click', onClick); document.getElementById('app').addEventListener('keydown', onKey); }
export function select(id) { Object.assign(V, { sel: id, archive: !!client(id)?.archived, open: true, add: false, filter: null, mgr: '' }); }
export function show(view) {
  view.innerHTML = `<section class="stats" id="iStats"></section><div id="iOwners"></div><div id="iBanners"></div>
    <div class="main"><section class="cards" id="iCards" aria-label="לקוחות באיסוף מסמכים"></section><section class="detail" id="iDetail" aria-label="המסמכים של הלקוח"></section></div>`;
  render();
}

export function render() {
  if (!el('iStats')) return;
  const active = S().intake_clients.filter((c) => !c.archived);
  const is = { ready: (c) => N.progress(docsOf(c.id)).complete };
  const stat = (k, n, label, title) => `<button class="stat" data-i="filter" data-id="${k}" aria-pressed="${!V.archive && (V.filter || '') === k}" title="${title}"><b>${n}</b><span>${label}</span></button>`;
  el('iStats').innerHTML = stat('', active.length, 'באיסוף מסמכים', 'הצגת כל הלקוחות')
    + stat('ready', active.filter(is.ready).length, 'מוכנים למכתב מסכם', 'הצגת מי שכל המסמכים שלו תקינים');
  const pool = V.archive ? S().intake_clients.filter((c) => c.archived) : active;
  el('iOwners').innerHTML = `<div class="own-seg" role="group" aria-label="סינון לפי אחראי">${['', ...OWNERS].map((m) => `<button type="button" class="${ownerClass(m)}" data-i="owner" data-id="${m}" aria-pressed="${V.mgr === m}">${m ? `${m} <small>${pool.filter((c) => c.manager === m).length}</small>` : 'הכול'}</button>`).join('')}</div>`;
  const archived = S().intake_clients.length - active.length;
  el('iBanners').innerHTML = [
    V.archive ? '<div class="banner">מציג לקוחות שסיימו איסוף<button class="btn" data-i="archive-view">חזרה לאיסוף</button></div>' : '',
    V.filter ? `<div class="banner">מציג רק לקוחות שמוכנים למכתב מסכם<button class="btn" data-i="filter" data-id="">הצג את כולם</button></div>` : '',
    S().live === 'down' ? '<div class="banner warn">העדכון בלייב נותק. מנסה להתחבר מחדש…</div>' : '',
    o.demo ? '<div class="banner warn">מצב הדגמה במחשב המקומי – הנתונים לדוגמה ולא נשמרים</div>' : '',
  ].join('');
  const q = S().q.trim();
  const list = N.sortIntake(S().intake_clients.filter((c) => !!c.archived === V.archive && (!V.filter || is[V.filter](c)) && (!V.mgr || c.manager === V.mgr) && hasWords(q, c.name, ...people(c).map((p) => p.name))), docsOf);
  if (V.sel && !client(V.sel)) V.sel = null;
  if (!V.sel && list.length && !o.narrow()) V.sel = list[0].id;
  el('iCards').innerHTML = (list.length ? list.map(card).join('') : `<div class="empty"><p>${q ? `לא נמצא לקוח בשם "${esc(q)}".` : V.mgr ? `אין כאן לקוחות של ${esc(V.mgr)}.` : V.filter === 'ready' ? 'עוד אין לקוחות שמוכנים למכתב מסכם.' : V.archive ? 'עוד אין לקוחות שסיימו איסוף.' : 'אין כרגע לקוחות באיסוף מסמכים.'}</p></div>`)
    + (!V.archive && archived ? `<button class="link quiet i-arch" data-i="archive-view">סיימו איסוף (${archived})</button>` : '');
  const c = client(V.sel), d = el('iDetail');
  const typed = el('i-new')?.value, focused = document.activeElement?.id === 'i-new';
  d.className = `detail${c ? '' : ' placeholder'}`;
  d.innerHTML = c ? detail(c) : '<p>בחרו לקוח כדי לראות את המסמכים שלו.</p>';
  if (typed && el('i-new')) el('i-new').value = typed;
  if (focused) el('i-new')?.focus();
  document.body.classList.toggle('detail-open', !!c && o.narrow() && V.open);
}

const sourceSelect = (v) => `<label class="field"><span>איך הלקוח הגיע</span><select name="source"><option value="">לא נבחר</option>${Object.entries(N.SOURCES).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const meta = (c) => [c.deal_type, N.SOURCES[c.source]].filter(Boolean).map(esc).join(' · ');
const ownTag = (c) => (c.manager ? ` <span class="tag own ${ownerClass(c.manager)}">${esc(c.manager)}</span>` : '');
const managerSelect = (v) => `<label class="field"><span>מנהל התיק</span><select name="manager"><option value="">לא נבחר</option>${[...new Set([...OWNERS, v].filter(Boolean))].map((m) => `<option${m === v ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label>`;
const counts = (p) => [['bad', 'לא תקין'], ['check', 'לבדוק'], ['missing', 'חסר']].filter(([k]) => p[k])
  .map(([k, t]) => `<span class="tag i-${k}">${p[k]} ${t}</span>`).join('');

function card(c) {
  const docs = docsOf(c.id), p = N.progress(docs);
  return `<button class="card${c.id === V.sel ? ' sel' : ''}" data-i="select" data-id="${c.id}" aria-pressed="${c.id === V.sel}">
    <h3>${esc(c.name)}${ownTag(c)}</h3><div class="meta">${meta(c) || '&nbsp;'}</div>
    <div class="prog"><div class="bar" aria-hidden="true"><i style="width:${p.percent ?? 0}%"></i></div><span class="pct">${p.percent === null ? '—' : `${p.percent}%`}</span></div>
    <div class="itags">${p.complete ? '<span class="tag done">מוכן למכתב מסכם</span>' : counts(p)}</div>
  </button>`;
}

function detail(c) {
  const all = docsOf(c.id), active = all.filter((d) => !d.removed), removed = all.filter((d) => d.removed), p = N.progress(all);
  return `<button class="link quiet back" data-i="back">${o.I.back}חזרה ללקוחות</button>
  <div class="dhead"><div><h2>${esc(c.name)}${ownTag(c)}</h2><div class="meta">${meta(c)}</div><div class="itags">${counts(p)}</div></div>${o.ringHtml(p)}</div>
  ${p.complete ? '<div class="i-ready">כל המסמכים תקינים. אפשר להכין מכתב מסכם.</div>' : ''}
  <div class="dactions">
    ${c.archived ? '' : '<button class="link" data-i="move">העבר שלב</button>'}
    ${p.missing || p.bad ? `<button class="link" data-i="message">${o.I.send}הודעת השלמות ללקוח</button>` : ''}
    <button class="link" data-i="add-menu" aria-haspopup="true">${o.I.plus}הוספה לרשימה</button>
    <button class="link quiet" data-i="edit">ערוך פרטים</button>
    ${c.board_client_id ? '<button class="link" data-i="open-board">פתח בבטחונות</button>' : ''}
    <button class="link quiet" data-i="${c.archived ? 'unarchive' : 'archive'}">${c.archived ? 'החזר לאיסוף' : 'סיימנו לאסוף'}</button>
    ${o.isAdmin() ? '<button class="link danger" data-i="delete">מחק לקוח</button>' : ''}
  </div>
  ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}
  ${N.groupByPerson(active, people(c)).map(group).join('') || '<p class="meta">אין מסמכים ברשימה.</p>'}
  <div class="add-row">${V.add
    ? `<select id="i-who" aria-label="של מי המסמך"><option value="">כל התיק</option>${people(c).map((x) => `<option>${esc(x.name)}</option>`).join('')}</select><input id="i-new" maxlength="200" placeholder="איזה מסמך?" aria-label="מסמך חדש"><button class="btn purple" data-i="add-save">הוסף</button><button class="link quiet" data-i="add-cancel">ביטול</button>`
    : `<button class="link" data-i="add-open">${o.I.plus}הוסף מסמך</button>`}</div>
  ${removed.length ? `<details class="removed"><summary>הורדו מהרשימה (${removed.length})</summary><ul class="list">${removed.map((d) => `<li><span>${esc(d.title)}${d.person ? ` – ${esc(d.person)}` : ''}</span><button class="link" data-i="restore" data-id="${d.id}">החזר</button></li>`).join('')}</ul></details>` : ''}`;
}

function group(g) {
  const ok = g.docs.filter((d) => d.status === 'ok').length;
  const sub = g.info ? [g.info.role === 'ערב' ? 'ערב' : '', ...(g.info.work || [])].filter(Boolean).join(', ') : '';
  return `<section class="i-group"><h3><span>${esc(g.person || 'כל התיק')}${sub ? ` <small>${esc(sub)}</small>` : ''}</span><small>${ok} מתוך ${g.docs.length}</small></h3>
    <ul class="list">${g.docs.map(row).join('')}</ul></section>`;
}

const day = (s) => { const [, m, d] = s.split('-'); return `${+d}.${+m}`; };
function row(d) {
  const ok = d.status === 'ok';
  const sub = [d.received_on ? `הגיע ${day(d.received_on)}` : '', d.note ? esc(d.note) : ''].filter(Boolean).join(' · ');
  return `<li class="item${ok ? ' done' : ''}">
    <button class="check" role="checkbox" aria-checked="${ok}" aria-label="${esc(d.title)}${d.person ? ` – ${esc(d.person)}` : ''}" data-i="toggle" data-id="${d.id}">${o.I.check}</button>
    <div class="ibody"><div class="ititle">${esc(d.title)}</div>${sub ? `<div class="isub">${sub}</div>` : ''}${!ok && d.client_update ? `<div class="i-upd"><b>עדכון:</b> ${esc(d.client_update)}</div>` : ''}</div>
    <div class="iside">${ok ? '' : `<button class="tag i-${d.status}" data-i="status" data-id="${d.id}" aria-label="מצב: ${N.STATUS[d.status]}. לשינוי">${N.SHORT[d.status]}</button>`}
      <button class="more" data-i="menu" data-id="${d.id}" aria-label="עוד פעולות: ${esc(d.title)}">${o.I.more}</button></div>
  </li>`;
}

// ===== פעולות =====
const save = async (fn, msg) => { try { await fn(); render(); if (msg) o.toast(msg); } catch (e) { render(); o.toast(o.failMsg(e), true); } };
const setDoc = async (id, patch) => o.upsert('intake_docs', await o.db.updateIntakeDoc(id, patch));
const setClient = async (id, patch) => o.upsert('intake_clients', await o.db.updateIntake(id, patch));

async function toggle(id) {
  const d = S().intake_docs.find((x) => x.id === id); if (!d) return;
  const before = { ...d }, status = d.status === 'ok' ? 'missing' : 'ok';
  Object.assign(d, { status }); render();
  try { await setDoc(id, { status }); render(); } catch (e) { Object.assign(d, before); render(); o.toast(o.failMsg(e), true); }
}

export function statusDialog(d, done) {
  o.dialog(`<h2>מצב המסמך</h2><p class="hint">${esc(d.title)}${d.person ? ` – ${esc(d.person)}` : ''}</p>
    <div class="field">${o.chipGroup('st', Object.values(N.STATUS), N.STATUS[d.status])}</div>
    <label class="field"><span>עדכון מהלקוח</span><textarea name="upd" maxlength="300" placeholder="למשל: 27.12 כתב שהרישיון יישלח בשבוע הבא">${esc(d.client_update)}</textarea></label>
    <label class="field"><span>הערה פנימית</span><textarea name="note" maxlength="500" placeholder="למשל: הגיע חודש אחד בלבד">${esc(d.note)}</textarea></label>
    <label class="field"><span>מה לבקש מהלקוח (לא חובה)</span><input name="ask" maxlength="200" value="${esc(d.ask)}" placeholder="למשל: עובר ושב של שלושה חודשים מלאים"></label>
    <p class="hint">העדכון וההערה לא נכנסים להודעה ללקוח. מה שכתוב ב"מה לבקש" נכנס במקום שם המסמך.</p>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const status = Object.keys(N.STATUS).find((k) => N.STATUS[k] === f.querySelector('[name=st]:checked')?.value) || d.status;
    await setDoc(d.id, { status, note: f.note.value.trim() || null, ask: f.ask.value.trim() || null, client_update: f.upd.value.trim() || null }); render(); done?.();
  });
}

function docMenu(btn, d) {
  o.popMenu(btn, [
    { label: 'מצב, עדכון והערה', run: () => statusDialog(d) },
    { label: 'הורד מהרשימה (לא נדרש)', run: () => save(() => setDoc(d.id, { removed: true }), 'המסמך הורד מהרשימה') },
    ...(d.manual ? [{ label: 'מחק', icon: o.I.trash, run: () => save(async () => { await o.db.deleteIntakeDoc(d.id); S().intake_docs = S().intake_docs.filter((x) => x.id !== d.id); }) }] : []),
  ]);
}

function messageDialog(c) {
  const text = N.requestMessage(c, docsOf(c.id));
  o.dialog(`<h2>הודעת השלמות</h2><p class="hint">אפשר לתקן לפני ההעתקה. שום דבר לא נשלח מכאן.</p>
    <label class="field"><span>הנוסח</span><textarea name="msg" class="i-msg">${esc(text)}</textarea></label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">העתק</button><button class="btn" data-close>סגור</button></div>`,
  async (f) => {
    try { await navigator.clipboard.writeText(f.msg.value); } catch { f.msg.select(); return 'ההעתקה לא הצליחה. הטקסט מסומן – העתיקו אותו ידנית.'; }
    o.toast('הועתק');
  });
}

// מוסיף רק מסמכים שעוד לא נמצאים ברשימה של אותו אדם
async function addDocs(c, docs, manual = false) {
  const have = new Set(docsOf(c.id).map((d) => `${d.person}|${d.title}`));
  const start = Math.max(0, ...docsOf(c.id).map((d) => d.position)) + 1;
  const rows = docs.filter((d) => !have.has(`${d.person}|${d.title}`)).map((d, i) => ({ ...d, client_id: c.id, position: start + i, manual }));
  if (!rows.length) { o.toast('המסמכים האלה כבר ברשימה'); return; }
  for (const r of await o.db.addIntakeDocs(rows)) o.upsert('intake_docs', r);
  o.toast(rows.length === 1 ? 'המסמך נוסף' : `נוספו ${rows.length} מסמכים`);
}
const general = (titles) => titles.map((title) => ({ person: '', title }));

function addMenu(btn, c) {
  o.popMenu(btn, [
    { label: 'עוד לווה או ערב', run: () => personDialog(c) },
    { label: 'מסמכי נכס', run: () => propertyDialog(c) },
    { label: 'מסמכי זכאות', run: () => save(() => addDocs(c, general(N.ELIGIBILITY))) },
    { label: 'דוח משכנתא קיימת', run: () => save(() => addDocs(c, general(N.MORTGAGE))) },
  ]);
}
function propertyDialog(c) {
  o.dialog(`<h2>מסמכי נכס</h2><p class="hint">איזו עסקה?</p><div class="field">${o.chipGroup('prop', Object.keys(N.PROPERTY))}</div>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">הוספה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => { const v = f.querySelector('[name=prop]:checked')?.value; if (!v) return 'צריך לבחור.'; await addDocs(c, general(N.PROPERTY[v])); render(); });
}

let pn = 0;
const personRow = (n, removable) => `<fieldset class="i-person" data-n="${n}"><legend class="sr">אדם</legend>
  <div class="i-pline"><input name="pname" maxlength="60" placeholder="שם פרטי" aria-label="שם פרטי"><select name="prole" aria-label="תפקיד">${N.ROLES.map((r) => `<option>${r}</option>`).join('')}</select>${removable ? `<button type="button" class="more" data-drop aria-label="הסרה">${o.I.trash}</button>` : ''}</div>
  <div class="chips">${N.WORK.map((w) => `<label><input type="checkbox" name="w${n}" value="${w}"><span>${w}</span></label>`).join('')}</div></fieldset>`;
function readPeople(f) {
  return [...f.querySelectorAll('.i-person')].map((r) => ({
    name: r.querySelector('[name=pname]').value.trim(), role: r.querySelector('[name=prole]').value,
    work: [...r.querySelectorAll('[type=checkbox]:checked')].map((x) => x.value),
  })).filter((p) => p.name);
}
const badPeople = (list, taken = []) => {
  const names = [...taken, ...list.map((p) => p.name)];
  if (new Set(names).size !== names.length) return 'יש שני אנשים עם אותו שם. הוסיפו משהו שמבדיל ביניהם.';
  const p = list.find((x) => !x.work.length);
  return p ? `צריך לבחור מה העיסוק של ${p.name}.` : '';
};

function personDialog(c) {
  o.dialog(`<h2>עוד לווה או ערב</h2>${personRow(++pn)}<p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">הוספה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const list = readPeople(f); if (!list.length) return 'צריך לכתוב שם.';
    const bad = badPeople(list, people(c).map((p) => p.name)); if (bad) return bad;
    await setClient(c.id, { people: [...people(c), ...list] });
    await addDocs(client(c.id), list.flatMap((p) => N.personDocs(p))); render();
  });
}

export function newClient() {
  const d = o.dialog(`<h2>לקוח חדש לאיסוף מסמכים</h2>
    <label class="field"><span>שם הלקוח</span><input name="name" maxlength="120" placeholder="למשל: משפחת כהן" required></label>
    <div class="field"><span>מי בתיק ומה העיסוק</span><div id="i-people">${personRow(++pn)}${personRow(++pn, true)}</div>
      <button class="link" type="button" data-addp>${o.I.plus}עוד אדם</button></div>
    <div class="field"><span>עוד על התיק</span><div class="chips">
      <label><input type="checkbox" name="joint"><span>רק חשבונות בנק משותפים</span></label>
      <label><input type="checkbox" name="mortgage"><span>יש משכנתא קיימת</span></label>
      <label><input type="checkbox" name="priv"><span>הסכם ומקדמה</span></label></div></div>
    <div class="field"><span>מסמכי נכס (רק אם יש כבר חוזה)</span>${o.chipGroup('prop', ['עוד לא', ...Object.keys(N.PROPERTY)], 'עוד לא')}</div>
    <label class="field"><span>סוג עסקה (לא חובה)</span><input name="deal" maxlength="80" placeholder="למשל: יד שנייה"></label>
    ${sourceSelect()}
    ${managerSelect()}
    <label class="field"><span>הערות (לא חובה)</span><textarea name="notes" maxlength="2000"></textarea></label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">פתיחת רשימה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const name = f.name.value.trim(); if (!name) return 'צריך לכתוב שם לקוח.';
    const list = readPeople(f); if (!list.length) return 'צריך לפחות אדם אחד בתיק.';
    const bad = badPeople(list); if (bad) return bad;
    const docs = N.buildDocs(list, { joint: f.joint.checked, mortgage: f.mortgage.checked, privateClient: f.priv.checked, property: f.querySelector('[name=prop]:checked')?.value });
    const id = await o.db.createIntake({ name, source: f.source.value, manager: f.manager.value, deal_type: f.deal.value, notes: f.notes.value, people: list, docs });
    await o.reload();
    Object.assign(V, { sel: id, archive: false, open: true, add: false, filter: null, mgr: '' }); render();
    o.toast(`נפתחה רשימה עם ${docs.length} מסמכים`);
  });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-addp]')) { d.querySelector('#i-people').insertAdjacentHTML('beforeend', personRow(++pn, true)); d.querySelector('.i-person:last-child input').focus(); }
    else e.target.closest('[data-drop]')?.closest('.i-person').remove();
  });
}

function editDialog(c) {
  o.dialog(`<h2>עריכת פרטים</h2>
    <label class="field"><span>שם הלקוח</span><input name="name" maxlength="120" value="${esc(c.name)}" required></label>
    <label class="field"><span>סוג עסקה</span><input name="deal" maxlength="80" value="${esc(c.deal_type)}"></label>
    ${sourceSelect(c.source)}
    ${managerSelect(c.manager)}
    <label class="field"><span>הערות</span><textarea name="notes" maxlength="2000">${esc(c.notes)}</textarea></label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const name = f.name.value.trim(); if (!name) return 'צריך לכתוב שם לקוח.';
    await setClient(c.id, { name, source: f.source.value || null, deal_type: f.deal.value.trim() || null, manager: f.manager.value.trim() || null, notes: f.notes.value.trim() || null }); render(); o.toast('הפרטים נשמרו');
  });
}

async function addOne() {
  const c = client(V.sel), title = el('i-new')?.value.trim(); if (!title) { el('i-new')?.focus(); return; }
  const person = el('i-who').value;
  await save(async () => { await addDocs(c, [{ person, title }], true); el('i-new').value = ''; });
  if (el('i-who')) el('i-who').value = person;
  el('i-new')?.focus();
}

function onKey(e) {
  if (e.target.id !== 'i-new') return;
  if (e.key === 'Enter') { e.preventDefault(); addOne(); }
  if (e.key === 'Escape') { V.add = false; render(); }
}
function onClick(e) {
  const b = e.target.closest('[data-i]'); if (!b) return;
  const id = b.dataset.id, c = client(V.sel), d = S().intake_docs.find((x) => x.id === id);
  switch (b.dataset.i) {
    case 'select': if (o.narrow()) V.listY = scrollY; Object.assign(V, { sel: id, open: true, add: false }); render(); if (o.narrow()) scrollTo(0, 0); return;
    case 'back': V.open = false; render(); scrollTo(0, V.listY); return;
    case 'archive-view': Object.assign(V, { archive: !V.archive, sel: null, open: false, filter: null }); return render();
    case 'filter': Object.assign(V, { filter: id && id !== V.filter ? id : null, archive: false, sel: null, open: false, add: false }); render(); el('iStats').querySelector(`[data-id="${id}"]`)?.focus(); return;
    case 'owner': Object.assign(V, { mgr: id, sel: null, open: false, add: false }); render(); el('iOwners').querySelector(`[data-id="${id}"]`)?.focus(); return;
    case 'toggle': return toggle(id);
    case 'status': return statusDialog(d);
    case 'menu': return docMenu(b, d);
    case 'restore': return save(() => setDoc(id, { removed: false }), 'המסמך חזר לרשימה');
    case 'message': return messageDialog(c);
    case 'add-menu': return addMenu(b, c);
    case 'move': return o.moveStage(c, () => { V.sel = null; V.open = false; render(); });
    case 'edit': return editDialog(c);
    case 'open-board': return o.openBoard(c.board_client_id);
    case 'archive': return save(async () => { await setClient(c.id, { archived: true }); V.sel = null; V.open = false; }, 'הלקוח עבר ל"סיימו איסוף"');
    case 'unarchive': return save(async () => { await setClient(c.id, { archived: false }); V.archive = false; }, 'הלקוח חזר לאיסוף');
    case 'delete': return o.confirmDialog('מחיקת לקוח', `למחוק את ${c.name} מאיסוף המסמכים? אי אפשר לבטל. הקבצים בתיקייה לא נמחקים.`, 'מחק לצמיתות', async () => {
      await o.db.deleteIntake(c.id); S().intake_clients = S().intake_clients.filter((x) => x.id !== c.id); S().intake_docs = S().intake_docs.filter((x) => x.client_id !== c.id); V.sel = null; V.open = false; render(); o.toast('הלקוח נמחק');
    });
    case 'add-open': V.add = true; render(); el('i-new')?.focus(); return;
    case 'add-cancel': V.add = false; return render();
    case 'add-save': return addOne();
  }
}