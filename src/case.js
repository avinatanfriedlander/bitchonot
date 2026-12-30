// הכרטיס של התיק (PRD R50–R56): כל הדרך במקום אחד – שלב, תאריכים, מסמכים, בנקים ובטחונות.
// מוצג בתוך חלון הלקוח של "הלקוחות". השלב נשמר בגיליון; כל השאר כאן, בענן של האתר.
import * as C from './case-logic.js';
import * as K from './control-logic.js';
import * as N from './intake-logic.js';
import { openFirst } from './logic.js';

let o = null; // הכלים שמגיעים מ-ui.js
export function mount(opts) { o = opts; }

const esc = (v) => o.esc(v);
const $ = (id) => document.getElementById(id);
const fileOf = (c) => o.S.case_files.find((f) => f.sheet_name === c.name) || null;
const banksOf = (c) => { const f = fileOf(c); return f ? o.S.case_banks.filter((b) => b.case_id === f.id) : []; };
const linked = (c) => C.linksOf(c.name, fileOf(c), o.S.intake_clients, o.S.clients);
const docsOf = (x) => o.S.intake_docs.filter((d) => d.client_id === x.id);
const day = (s) => { const [y, m, d] = s.slice(0, 10).split('-'); return `${+d}.${+m}.${y.slice(2)}`; };
const dayOf = (iso) => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', timeZone: 'Asia/Jerusalem' });
const btn = (act, label, cls = 'alt', extra = '') => `<button class="k-btn ${cls}" type="button" data-kc="${act}" ${extra}>${label}</button>`;

// ===== תצוגה =====
// פתוח מההתחלה רק מה ששייך לשלב הנוכחי. השאר שורה אחת עם המצב, ונפתח בלחיצה.
const OPEN = { 1: ['docs'], 2: ['docs'], 3: ['banks'], 4: ['dates'], 5: ['docs'], 6: ['dates', 'docs'], 7: ['banks'], 8: ['board'], 9: ['board'] };
let open = null;
function resetOpen(c) {
  const set = new Set(OPEN[K.stationOf(c.stage).id] || []);
  if (C.startsSoon(fileOf(c))) set.add('docs');
  if (banksOf(c).some((b) => b.status === 'ready' || b.status === 'failed')) set.add('banks');
  open = { name: c.name, stage: c.stage, set };
}
const sec = (key, title, sub, body) => K.section(key, title, sub, body, open.set.has(key));
export function html(c) {
  resetOpen(c);
  return `<div id="kcTop">${path(c)}</div>${sec('dates', 'תאריכים', datesSum(c), dates(c))}<div id="kcLive">${live(c)}</div>`;
}
// בטלפון השלבים נגללים לצדדים: השלב הנוכחי באמצע
export function center() {
  const ol = document.querySelector('.k-path'), li = ol?.querySelector('.now');
  if (li) ol.scrollLeft = li.offsetLeft - (ol.clientWidth - li.offsetWidth) / 2;
}
// עדכון בלייב: התאריכים לא מצוירים מחדש, כדי לא למחוק משהו באמצע הקלדה
export function refresh(c) {
  if (!$('kcLive') || $('kcLive').contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
  const all = [...document.querySelectorAll('.k-dlg .k-sec')], datesBox = all.find((x) => x.dataset.sec === 'dates');
  if (open) open.ok = new Set([...document.querySelectorAll('.k-dlg .k-ok[open]')].map((x) => x.dataset.ok));
  if (open?.name === c.name && open.stage === c.stage) open.set = new Set(all.filter((x) => x.open).map((x) => x.dataset.sec));
  else { resetOpen(c); datesBox.open = open.set.has('dates'); }
  $('kcTop').innerHTML = path(c); $('kcLive').innerHTML = live(c); $('ksum-dates').innerHTML = datesSum(c); center();
  if ($('kcRem')) $('kcRem').innerHTML = reminders(c);
}

function path(c) {
  const now = K.stationOf(c.stage), at = K.STATIONS.indexOf(now);
  return renamed(c) + `<ol class="k-path" aria-label="הדרך של התיק">${K.STATIONS.map((s, i) => (i === at
    ? `<li class="now" aria-current="step"><div><i></i><span>${esc(s.name)}</span></div></li>`
    : `<li class="${i < at ? 'done' : ''}"><button type="button" data-kc="move" data-to="${s.id}" title="העבר לשלב: ${esc(s.name)}"><i>${i < at ? '✓' : ''}</i><span>${esc(s.name)}</span></button></li>`)).join('')}</ol>`
    + `<p class="k-info"><b>${esc(now.name)}:</b> ${esc(now.what)}${now.next ? `<br><b>עוברים הלאה כש:</b> ${esc(now.next)}.` : ''}</p>`
    + `<div class="k-row">${btn('move', 'העבר שלב', '')}${btn('sign', signLabel(c))}<span class="k-sub">או לחיצה על שלב למעלה</span></div>`;
}
function signLabel(c) { const d = fileOf(c)?.contract_date; return d ? `חתימת חוזה: ${day(d)}` : 'חתימת חוזה'; }
function renamed(c) {
  if (fileOf(c)) return '';
  const list = C.renamedFrom(c.name, o.S.case_files, o.sheetClients().map((x) => x.name));
  return list.length ? `<div class="k-info">השם השתנה בגיליון? יש תאריכים ובנקים ששמורים על שם אחר. ${list.map((f) => btn('rename', `זה ${esc(f.sheet_name)}, חבר אותו`, 'alt', `data-id="${f.id}"`)).join(' ')}</div>` : '';
}
function datesSum(c) {
  const f = fileOf(c), out = [f?.contract_date && `חוזה: ${day(f.contract_date)}`, f?.start_date && `תחילת ההליך: ${day(f.start_date)}`].filter(Boolean);
  return out.join(' · ') || 'עוד לא הוזנו';
}

function reminders(c) {
  const f = fileOf(c); if (!f) return '';
  const list = o.S.reminders.filter((r) => r.case_id === f.id && r.status === 'pending').sort((a, b) => a.send_at.localeCompare(b.send_at));
  const by = new Map();
  for (const r of list) { const k = dayOf(r.send_at); by.set(k, [...(by.get(k) || []), r.recipient === 'avinatan' ? 'אבינתן' : 'רפאל']); }
  return by.size ? `תזכורות שנקבעו בוואטסאפ: ${[...by].map(([d, who]) => `${d} (${[...new Set(who)].join(' ו')})`).join(', ')}` : 'אין כרגע תזכורות שנקבעו.';
}
let auto = ''; // התאריך שהמערכת מילאה. תאריך שנבחר ביד לא נדרס.
function fillRemind() {
  const on = $('kcOn'), v = $('kcContract').value; if (v && !/^20\d\d-/.test(v)) return; // באמצע הקלדת השנה
  const mine = on.value && on.value !== auto;
  auto = C.remindDate(v);
  if (!mine) on.value = auto;
  $('kcOnHint').textContent = !mine && v && !auto && C.daysUntil(v) > 0 ? 'חודש וחצי לפני החוזה כבר עבר. אפשר לבחור תאריך אחר.' : HINT;
}
const HINT = 'מתמלא לבד חודש וחצי לפני החוזה. אפשר לשנות, או למחוק כדי שלא תישלח. בנוסף, 3 ימים לפני החתימה נשלחת לו תמיד תזכורת.';
function dates(c) {
  const f = fileOf(c) || {}; auto = C.remindDate(f.contract_date);
  return `<div class="k-form">
      <label for="kcContract">חתימת חוזה</label><input id="kcContract" type="date" value="${esc(f.contract_date)}">
      <label for="kcOn">תזכורת מוקדמת לאבינתן</label><input id="kcOn" type="date" value="${esc(f.remind_on)}">
      <span></span><span class="k-sub" id="kcOnHint" aria-live="polite">${HINT}</span>
      <label for="kcStart">תחילת ההליך</label><input id="kcStart" type="date" value="${esc(f.start_date)}">
      <span></span><span class="k-sub">חודש לפני נשלחת תזכורת לאבינתן ולרפאל, לוודא שהכול קיים.</span>
    </div><div class="k-row">${btn('dates', 'שמור תאריכים', 'pur')}</div><p class="k-note" id="kcRem">${reminders(c)}</p>`;
}

function linkSelect(col, list, name) {
  const row = (x) => `<option value="${x.id}">${esc(x.name)}</option>`, all = [...list].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const near = all.filter((x) => C.similar(x.name, name)), rest = all.filter((x) => !near.includes(x));
  return `<select data-kclink="${col}" aria-label="בחירת לקוח"><option value="">בחר מהרשימה</option>${near.length ? `<optgroup label="שמות דומים">${near.map(row).join('')}</optgroup><optgroup label="כל השאר">${rest.map(row).join('')}</optgroup>` : rest.map(row).join('')}</select>`;
}
function progressRow(p, unit) {
  return `<div class="k-bar" aria-hidden="true"><i style="width:${p.percent ?? 0}%"></i></div><p class="k-text">${p.total ? `${p.done} מתוך ${p.total} ${unit}` : 'הרשימה ריקה'}</p>`;
}
// המסמכים בתוך הכרטיס, באותו מראה של לוח הבטחונות (PRD R88): קודם מה שחסר, ומה שתקין מקופל
const mini = (d) => d.slice(5).split('-').reverse().map(Number).join('.');
const line = (act, id, title, ok, sub, tags, side = '') => `<li class="item${ok ? ' done' : ''}"><button class="check" type="button" role="checkbox" aria-checked="${ok}" aria-label="${esc(title)}" data-kc="${act}" data-id="${id}">${o.checkIcon}</button>
  <div class="ibody"><div class="ititle">${esc(title)}</div>${sub ? `<div class="isub">${sub}</div>` : ''}${tags ? `<div class="itags">${tags}</div>` : ''}</div>${side ? `<div class="iside">${side}</div>` : ''}</li>`;
function docLine(d) {
  const ok = d.status === 'ok', sub = [d.received_on ? `הגיע ${mini(d.received_on)}` : '', esc(d.note)].filter(Boolean).join(' · ');
  return line('doc-toggle', d.id, d.title, ok, sub, !ok && d.client_update ? `<span class="tag">עדכון: ${esc(d.client_update)}</span>` : '',
    ok ? '' : `<button class="tag i-${d.status}" type="button" data-kc="doc-status" data-id="${d.id}" aria-label="מצב: ${N.STATUS[d.status]}. לשינוי">${N.SHORT[d.status]}</button>`);
}
const itemLine = (i) => line('item-toggle', i.id, i.title, i.done, esc(i.note), i.done ? '' : (i.owner ? `<span class="tag own">אצל ${esc(i.owner)}</span>` : '') + (i.optional ? '<span class="tag">לפי הצורך</span>' : ''));
const folded = (key, label, rows) => (rows.length ? `<details class="k-ok" data-ok="${key}"${open.ok?.has(key) ? ' open' : ''}><summary>${label} (${rows.length})</summary><ul class="list">${rows.join('')}</ul></details>` : '');
function docRows(intake) {
  const all = docsOf(intake).filter((d) => !d.removed), left = all.filter((d) => d.status !== 'ok'), people = Array.isArray(intake.people) ? intake.people : [];
  return N.groupByPerson(left, people).map((g) => `<div class="k-docs"><b>${esc(g.person || 'כל התיק')}</b><ul class="list">${g.docs.map(docLine).join('')}</ul></div>`).join('')
    + folded('docs', 'תקינים', N.groupByPerson(all.filter((d) => d.status === 'ok'), people).flatMap((g) => g.docs.map((d) => docLine({ ...d, title: d.person ? `${d.title} – ${d.person}` : d.title }))));
}
function boardRows(board) {
  const all = openFirst(o.boardItems(board.id)).filter((i) => !i.removed), left = all.filter((i) => !i.done);
  return (left.length ? `<div class="k-docs"><b>מה חסר</b><ul class="list">${left.map(itemLine).join('')}</ul></div>` : '') + folded('board', 'הושלמו', all.filter((i) => i.done).map(itemLine));
}
function docsBox(c, intake) {
  const f = fileOf(c), p = intake && N.progress(docsOf(intake));
  const soon = C.startsSoon(f), n = C.daysUntil(f?.start_date);
  const warn = soon && p && !p.complete ? `<p class="k-err">ההליך מתחיל ${n ? `בעוד ${n} ימים` : 'היום'}, ו-${p.total - p.done} מסמכים עוד לא תקינים.</p>` : soon && !p ? `<p class="k-err">ההליך מתחיל ${n ? `בעוד ${n} ימים` : 'היום'}, ואין לתיק רשימת מסמכים.</p>` : '';
  const sub = !p ? 'אין רשימה' : !p.total ? 'הרשימה ריקה' : p.complete ? 'הכול תקין' : [[p.bad, 'לא תקין'], [p.check, 'לבדוק'], [p.missing, 'חסר']].filter(([k]) => k).map(([k, t]) => `${k} ${t}`).join(' · ');
  return sec('docs', 'מסמכים', sub, `${warn}${intake
    ? progressRow(p, 'מסמכים תקינים') + docRows(intake) + `<div class="k-row">${btn('open-intake', 'פתח באיסוף מסמכים')}${btn('ask', 'אבינתן מבקש מסמכים', 'pur')}</div>`
    : `<p class="k-text">אין עדיין רשימת מסמכים שמחוברת לתיק הזה. אם היא קיימת בשם אחר, בחר אותה:</p><div class="k-row">${linkSelect('intake_client_id', o.S.intake_clients, c.name)}${btn('ask', 'אבינתן מבקש מסמכים', 'pur')}</div>`}`);
}
function boardBox(c, board) {
  const p = board && o.boardProgress(board.id);
  return sec('board', 'בטחונות', !board ? 'עוד לא נפתח' : p.total ? `${p.done} מתוך ${p.total} הושלמו` : 'הרשימה ריקה', `${board
    ? `<p class="k-note">${esc(board.bank)} · ${esc(board.deal_type)}</p>${progressRow(p, 'שורות הושלמו')}${boardRows(board)}${offBoard(c, board) ? '<p class="k-text">הלקוח לא בשלב בטחונות, ולכן הוא לא מופיע בלוח. הרשימה שמורה, ותחזור ללוח כשהוא יחזור לבטחונות.</p>' : ''}<div class="k-row">${btn('open-board', offBoard(c, board) ? 'פתח את הרשימה השמורה' : 'פתח בבטחונות')}</div>`
    : `<p class="k-text">התיק עוד לא בבטחונות. אם הוא שם בשם אחר, בחר אותו:</p><div class="k-row">${linkSelect('board_client_id', o.S.clients.filter((x) => !x.archived), c.name)}</div>`}`);
}

function bankRow(b) {
  const id = `data-id="${b.id}"`, when = b.status === 'selected' ? '' : ` · ${dayOf(b.status_at)}`;
  const tag = `<span class="k-tag ${{ submitted: 'st', ready: 'late', failed: 'late', requested: 'warn' }[b.status] || ''}">${C.STATUS[b.status]}${when}</span>`;
  const manual = btn('bank-submitted', 'סמן שהוגש', 'alt', id);
  const acts = {
    selected: (C.canSmart(b.bank) ? btn('bank-request', 'הגש בסמארט', '', id) : '') + manual + btn('bank-remove', 'הסר', 'quiet', `${id} aria-label="הסר את ${esc(b.bank)}"`),
    requested: btn('bank-reset', 'בטל בקשה', 'quiet', id),
    ready: manual + btn('bank-reset', 'בטל בקשה', 'quiet', id),
    failed: manual + btn('bank-reset', 'התחל מחדש', 'alt', id),
    submitted: btn('bank-reset', 'סומן בטעות', 'quiet', id),
  }[b.status];
  const hint = { selected: C.canSmart(b.bank) ? '' : 'לבנק הזה אין עדיין הגשה דרך סמארט. מגישים ידנית ומסמנים.', requested: `${b.requested_by} ביקש הגשה. עכשיו כותבים לקלוד, במחשב של מי שביקש: הגשות`, ready: 'הבקשה מולאה בסמארט. עוברים עליה ומאשרים.', failed: 'לא מגישים שוב לפני שבודקים מה קרה.' }[b.status];
  return `<div class="k-bank"><div class="k-row"><span class="k-name">${esc(b.bank)}</span>${tag}<span class="k-row k-end">${acts}</span></div>${hint ? `<p class="k-note">${esc(hint)}</p>` : ''}${b.note ? `<p class="k-note">${esc(b.note)}</p>` : ''}</div>`;
}
function bankGroup(c, stage) {
  const rows = banksOf(c).filter((b) => b.stage === stage).sort((a, b) => C.CASE_BANKS.indexOf(a.bank) - C.CASE_BANKS.indexOf(b.bank));
  const free = C.CASE_BANKS.filter((b) => !rows.some((r) => r.bank === b));
  return `<div class="k-bgroup"><b>${C.STAGES[stage]}</b>${rows.map(bankRow).join('') || '<p class="k-note">עוד לא נבחרו בנקים.</p>'}`
    + (free.length ? `<div class="k-row k-add"><span class="k-sub">הוסף בנק:</span>${free.map((b) => btn('bank-add', `+ ${esc(b)}`, 'add', `data-stage="${stage}" data-bank="${esc(b)}"`)).join('')}</div>` : '') + '</div>';
}
function live(c) {
  const { intake, board } = linked(c), id = K.stationOf(c.stage).id;
  const order = id >= 7 && id <= 11 ? ['negotiation', 'approval'] : ['approval', 'negotiation'];
  const banks = banksOf(c), sent = banks.filter((b) => b.status === 'submitted').length;
  const sub = !banks.length ? 'עוד לא נבחרו' : banks.some((b) => b.status === 'ready' || b.status === 'failed') ? 'מחכה לך' : `${sent} מתוך ${banks.length} הוגשו`;
  return docsBox(c, intake) + sec('banks', 'בנקים', sub, order.map((s) => bankGroup(c, s)).join('')) + boardBox(c, board);
}

// מי בלוח הבטחונות ומי ירד ממנו, לפי השלב בגיליון (R85). הגיליון לא נטען: null, והלוח מציג את כולם.
export function boardPlaces() {
  const list = o ? o.sheetClients() : [], by = {}; if (!list.length) return null;
  for (const c of list) { const b = linked(c).board; if (b) (by[b.id] ||= []).push(c); }
  return Object.fromEntries(Object.entries(by).map(([id, cs]) => [id, { state: K.boardPlace(cs.map((c) => c.stage)), name: cs[0].name, stage: K.stationOf(cs[0].stage).name }]));
}
const offBoard = (c, board) => !!board && !board.archived && K.boardPlace([c.stage]) === 'off';

// תאריכי הביצוע מלוח הבטחונות, לפי השם בגיליון (R81). רק למי שבלוח.
export const boardDues = (names, places = boardPlaces()) => Object.fromEntries(names.map((name) => [name, linked({ name }).board]).filter(([, b]) => b?.due_date && !b.archived && places?.[b.id]?.state !== 'off').map(([name, b]) => [name, { on: b.due_date, id: b.id }]));

// שם אחד לכל לקוח (R83): השם בבטחונות או באיסוף מסמכים -> השם בגיליון, לפי החיבור
export const aliases = (names) => Object.fromEntries(names.flatMap((name) => { const { intake, board } = linked({ name }); return [intake, board].filter((x) => x && !names.includes(x.name)).map((x) => [x.name, name]); }));

// תגית ברשימת התיקים
export function tag(c) {
  const f = fileOf(c), sign = C.signsSoon(f) ? `<span class="k-tag warn">${C.signText(C.daysUntil(f.contract_date))}</span>` : '';
  if (!C.startsSoon(f)) return sign;
  const n = C.daysUntil(f.start_date);
  return sign + `<span class="k-tag warn">${n ? `מתחיל בעוד ${n} ימים` : 'מתחיל היום'}</span>`;
}
export const waiting = (name) => C.banksWaiting(o.S.case_banks, o.S.case_files, name);
export function waitingCard({ row, file }) {
  const red = row.status !== 'requested';
  const what = { requested: 'ביקשת הגשה. כתוב לקלוד במחשב שלך: הגשות', ready: 'הבקשה מולאה בסמארט ומחכה לך', failed: 'ההגשה נתקעה' }[row.status];
  return `<div class="k-card"><div class="k-row"><button class="k-name k-link" type="button" data-kcase="${esc(file.sheet_name)}">${esc(file.sheet_name)}</button><span class="k-tag ${red ? 'late' : ''}">הגשה ל${esc(row.bank)}</span><span class="k-tag">${esc(K.since(row.status_at))}</span></div><p class="k-text">${esc(what)}${row.note ? ` · ${esc(row.note)}` : ''}</p></div>`;
}

// חתימת חוזה בימים הקרובים: כרטיס ב"משימות", אצל שניהם, עד יום החתימה (R80)
export const signings = () => o.S.case_files.filter((f) => C.signsSoon(f)).sort((a, b) => a.contract_date.localeCompare(b.contract_date));
export const signingCard = (f) => `<div class="k-card"><div class="k-row"><button class="k-name k-link" type="button" data-kcase="${esc(f.sheet_name)}">${esc(f.sheet_name)}</button><span class="k-tag late">חתימת חוזה ב-${day(f.contract_date)}</span></div><p class="k-text">${C.signText(C.daysUntil(f.contract_date))}. יורד מהרשימה אחרי יום החתימה.</p></div>`;

// ===== פעולות =====
function signDialog(c) {
  const f = fileOf(c), old = f?.contract_date || '';
  const hint = (v) => {
    if (!/^20\d\d-/.test(v)) return '3 ימים לפני תופיע תזכורת ב"משימות", ואבינתן יקבל הודעה בוואטסאפ.';
    if (C.daysUntil(v) < 0) return 'התאריך כבר עבר, ולכן לא תישלח תזכורת.';
    return C.daysUntil(C.signRemind(v)) > 0 ? `התזכורת לאבינתן תישלח ב-${day(C.signRemind(v))}, ובאותו יום תופיע גם ב"משימות".` : 'נשארו 3 ימים או פחות: התזכורת לאבינתן תישלח בשעות העבודה הקרובות.';
  };
  const d = o.dialog(`<h2>חתימת חוזה</h2><p class="hint">${esc(c.name)}</p>
    <label class="field"><span>מתי חותמים על החוזה</span><input type="date" name="on" value="${esc(old)}"></label>
    <p class="hint" data-hint aria-live="polite">${hint(old)}</p>
    ${old ? '<label class="k-check"><input type="checkbox" name="off">אין כרגע תאריך: למחוק אותו ולבטל את התזכורות</label>' : ''}
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">שמירה</button><button class="btn" data-close>ביטול</button></div>`,
  async (fm) => {
    const off = !!fm.off?.checked, v = off ? '' : fm.on.value;
    if (!off && (fm.on.validity.badInput || !/^20\d\d-/.test(v))) return 'צריך לבחור תאריך תקין.';
    // התזכורת המוקדמת זזה עם התאריך, חוץ מתאריך עתידי שנבחר ביד
    const early = f?.remind_on, mine = !off && early && C.daysUntil(early) >= 0 && early !== C.remindDate(old);
    const remind = v === old || mine ? early || '' : C.remindDate(v);
    await saveFile(c, { contract_date: v || null, remind_on: remind || null }); await o.reload();
    if ($('kcContract')) { for (const [id, x] of [['kcContract', v], ['kcOn', remind]]) $(id).value = $(id).defaultValue = x; auto = C.remindDate(v); $('kcOnHint').textContent = HINT; }
    refresh(c); o.changed(); o.toast(v ? `נשמר: חותמים ב-${day(v)}` : 'תאריך החתימה נמחק');
  });
  d.querySelector('[name=on]').addEventListener('input', (e) => { d.querySelector('[data-hint]').textContent = hint(e.target.value); });
}
async function saveFile(c, patch) { const f = await o.db.saveCase({ sheet_name: c.name, ...patch }); o.upsert('case_files', f); return f; }
async function act(c, b, fn, msg) {
  if (b) b.disabled = true;
  try { await fn(); refresh(c); o.changed(); if (msg) o.toast(msg); }
  catch (e) { if (b) b.disabled = false; o.toast(o.failMsg(e), true); }
}
const badDate = (id) => { const el = $(id); return el.validity.badInput || (el.value && !/^20\d\d-/.test(el.value)); };

function askDialog(c) {
  const box = (v, t) => `<label><input type="checkbox" name="kind" value="${v}"><span>${t}</span></label>`;
  o.dialog(`<h2>אבינתן מבקש מסמכים</h2><p class="hint">${esc(c.name)}. המסמכים נכנסים לרשימה בלשונית "איסוף מסמכים". שום דבר לא נשלח ללקוח מכאן.</p>
    <div class="field"><span>מה לבקש</span><div class="chips">${box('renew', 'חידוש ניירת')}${box('eligibility', 'זכאות')}${box('property', 'מסמכי נכס')}</div></div>
    <div class="field"><span>איזו עסקה (רק למסמכי נכס)</span>${o.chipGroup('prop', Object.keys(N.PROPERTY))}</div>
    <label class="field"><span>מסמכים אחרים (כל מסמך בשורה)</span><textarea name="other" maxlength="1500"></textarea></label>
    <label class="k-check"><input type="checkbox" name="back" checked>להחזיר את התיק לשלב "איסוף מסמכים"</label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">הוסף לרשימה</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const kinds = [...f.querySelectorAll('[name=kind]:checked')].map((x) => x.value), property = f.querySelector('[name=prop]:checked')?.value;
    const other = f.other.value.split('\n').map((x) => x.trim().slice(0, 200)).filter(Boolean);
    if (!kinds.length && !other.length) return 'צריך לבחור מה לבקש.';
    if (kinds.includes('property') && !property) return 'צריך לבחור איזו עסקה, כדי לדעת אילו מסמכי נכס.';
    let { intake } = linked(c);
    const current = intake ? docsOf(intake) : [];
    const { add, reopen } = C.requestedDocs({ kinds, property, other, people: intake?.people || [], current });
    if (!intake) {
      const id = await o.db.createIntake({ name: c.name.slice(0, 120), source: c.mgr === 'פניאל' ? 'פניאל' : '', manager: K.hasOwner(c) && c.mgr !== 'פניאל' ? c.mgr.slice(0, 40) : '', deal_type: String(c.deal).slice(0, 80), notes: '', people: [], docs: add.map(({ person, title }) => ({ person, title })) });
      await o.reload(); intake = { id };
    } else {
      const start = Math.max(0, ...current.map((d) => d.position)) + 1, now = new Date();
      if (add.length) for (const r of await o.db.addIntakeDocs(add.map((d, i) => ({ client_id: intake.id, person: d.person, title: d.title, manual: !!d.manual, position: start + i })))) o.upsert('intake_docs', r);
      for (const id of reopen) o.upsert('intake_docs', await o.db.updateIntakeDoc(id, { status: 'missing', removed: false, note: `אבינתן ביקש מסמך עדכני ב-${now.getDate()}.${now.getMonth() + 1}` }));
      if (intake.archived) o.upsert('intake_clients', await o.db.updateIntake(intake.id, { archived: false }));
    }
    await saveFile(c, { intake_client_id: intake.id });
    const total = add.length + reopen.length;
    let msg = total ? `${total === 1 ? 'מסמך אחד נכנס' : `${total} מסמכים נכנסו`} לרשימת האיסוף` : 'כל המסמכים האלה כבר ברשימה';
    if (f.back.checked && K.stationOf(c.stage).id !== 2) {
      try { await o.setStage(c, K.stageFor(K.stationById(2), o.stages())); msg += ', והתיק חזר לאיסוף מסמכים'; }
      catch { refresh(c); o.changed(); o.toast('המסמכים נוספו, אבל השלב לא השתנה בגיליון. שנה אותו למטה, ב"לשנות בתיק".', true); return; }
    }
    refresh(c); o.changed(); o.toast(msg);
  });
}

// ===== מעבר שלב (R57): קדימה או אחורה. מסומן מראש השלב שלחצו עליו, או זה שבא אחרי הנוכחי =====
function moveDialog(c, intake, done, to) {
  const list = o.stages(), next = to ? K.stageFor(K.stationById(to), list) : K.nextStage(c.stage, list), now = K.stationOf(c.stage);
  const p = intake && N.progress(docsOf(intake)), left = p ? p.total - p.done : 0;
  const name = (s) => s.replace(/^[א-ת]{1,3}\s*-\s*/, '');
  const order = [...list].sort((a, b) => K.byStation({ stage: a, name: a, urgent: 0 }, { stage: b, name: b, urgent: 0 }));
  o.dialog(`<h2>העבר שלב</h2><p class="hint">${esc(c.name)} נמצא עכשיו ב"${esc(now.name)}".${now.next ? ` עוברים הלאה כש: ${esc(now.next)}.` : ''}</p>
    ${now.id === 2 && left ? `<p class="k-err">שים לב: ${left === 1 ? 'מסמך אחד עוד לא תקין' : `${left} מסמכים עוד לא תקינים`}.</p>` : ''}
    <label class="field"><span>לאיזה שלב להעביר</span><select name="stage" class="k-select"><option value="">בחר שלב</option>${order.filter((s) => s !== c.stage).map((s) => `<option value="${esc(s)}" ${s === next ? 'selected' : ''}>${esc(name(s))}</option>`).join('')}</select></label>
    ${intake && !intake.archived ? `<label class="k-check"><input type="checkbox" name="finish" ${p.complete ? 'checked' : ''}>סיימנו לאסוף: להוריד את הלקוח מלשונית "איסוף מסמכים"</label>` : ''}
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">העבר</button><button class="btn" data-close>ביטול</button></div>`,
  async (f) => {
    const stage = f.stage.value; if (!stage) return 'צריך לבחור שלב.';
    const to = K.stationOf(stage), finish = !!f.finish?.checked && to.id !== 2;
    try { await o.setStage(c, stage); } catch { return 'השלב לא נשמר בגיליון. נסה שוב.'; }
    let msg = `${c.name} עבר ל"${to.name}"`;
    if (finish) {
      try { o.upsert('intake_clients', await o.db.updateIntake(intake.id, { archived: true })); }
      catch { msg += '. הלקוח נשאר באיסוף מסמכים'; }
    }
    if (to.id === 8 && !linked(c).board) msg += '. עוד צריך לפתוח אותו בלשונית "בטחונות"';
    const off = offBoard(c, linked(c).board) && linked(c).board;
    if (off) msg += '. הוא ירד מלוח הבטחונות, והרשימה שלו נשמרה';
    refresh(c); o.changed(); done?.(finish); o.toast(msg);
    if (off) setTimeout(() => remindersDialog(off), 0);
    // לקוח שעדיין בבטחונות ובוצע: שואלים "מה נשאר?" ומעבירים אותו ל"אחרי ביצוע" (PRD R77)
    const { board } = linked(c);
    if ([10, 11].includes(to.id) && board && !board.archived) setTimeout(() => o.executed(board), 0);
  });
}
// לקוח שירד מהלוח ויש לו תזכורות שעוד לא נשלחו: להשאיר או לבטל
function remindersDialog(board) {
  const list = o.S.reminders.filter((r) => r.client_id === board.id && r.status === 'pending'); if (!list.length) return;
  o.dialog(`<h2>מה עם התזכורות?</h2><p class="hint">ל${esc(board.name)} יש ${list.length === 1 ? 'תזכורת אחת שעוד לא נשלחה' : `${list.length} תזכורות שעוד לא נשלחו`}. להשאיר או לבטל?</p>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="button" data-close>להשאיר</button><button class="btn" type="submit">לבטל</button></div>`,
  async () => {
    try { for (const r of list) o.upsert('reminders', await o.db.cancelReminder(r.id)); } catch { return 'לא כל התזכורות בוטלו. נסה שוב.'; }
    o.toast('התזכורות בוטלו');
  });
}
export const move = (c, done) => moveDialog(c, linked(c).intake, done);
// מתוך "איסוף מסמכים" או "בטחונות": מוצאים את התיק בגיליון לפי החיבור או לפי שם זהה, ואם אין – בוחרים פעם אחת
export const moveFromIntake = (intake, onFinish) => moveFrom('intake', intake, (c) => moveDialog(c, intake, (finish) => { if (finish) onFinish(); }));
export const moveFromBoard = (board) => moveFrom('board', board, (c) => move(c)); // PRD R76
// לכפתור "בוצע": איך לעדכן את השלב בגיליון, או null כשהתיק לא נמצא או שכבר סומן
export function executedStage(board) {
  const c = o.sheetClients().find((x) => linked(x).board?.id === board.id), label = c && K.stageFor(K.stationById(10), o.stages());
  return label && ![10, 11].includes(K.stationOf(c.stage).id) ? { label, save: () => o.setStage(c, label) } : null;
}
function moveFrom(kind, from, run) {
  const col = `${kind}_client_id`, list = o.sheetClients();
  if (!list.length) { o.toast('הגיליון עוד נטען. נסה שוב בעוד רגע.', true); return; }
  const f = o.S.case_files.find((x) => x[col] === from.id);
  const c = list.find((x) => x.name === f?.sheet_name) || list.find((x) => linked(x)[kind]?.id === from.id);
  if (c) { run(c); return; }
  o.dialog(`<h2>איזה תיק זה בגיליון?</h2><p class="hint">השם "${esc(from.name)}" לא נמצא בגיליון באותו כתיב. בוחרים פעם אחת, והחיבור נשמר.</p>
    <label class="field"><span>התיק בגיליון</span><select name="row" class="k-select"><option value="">בחר מהרשימה</option>${[...list].sort((a, b) => C.similar(b.name, from.name) - C.similar(a.name, from.name) || a.name.localeCompare(b.name, 'he')).map((x) => `<option value="${x.row}">${esc(x.name)}</option>`).join('')}</select></label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">המשך</button><button class="btn" data-close>ביטול</button></div>`,
  async (fm) => {
    const x = list.find((y) => String(y.row) === fm.row.value); if (!x) return 'צריך לבחור תיק.';
    await saveFile(x, { [col]: from.id });
    run(x);
  });
}

const resetDates = (c) => { const box = $('ksum-dates')?.closest('details')?.querySelector('.k-sec-body'); if (box) box.innerHTML = dates(c); };
export function onClick(e, c) {
  const b = e.target.closest('[data-kc]'); if (!b) return false;
  const row = o.S.case_banks.find((x) => x.id === b.dataset.id);
  const setBank = (status, msg) => act(c, b, async () => o.upsert('case_banks', await o.db.updateCaseBank(row.id, { status })), msg);
  switch (b.dataset.kc) {
    case 'dates':
      if (badDate('kcContract') || badDate('kcOn') || badDate('kcStart')) { o.toast('אחד התאריכים לא תקין', true); break; }
      if ($('kcOn').value && $('kcOn').value !== fileOf(c)?.remind_on && C.daysUntil($('kcOn').value) < 0) { o.toast('תאריך התזכורת כבר עבר. בחר תאריך אחר', true); break; }
      act(c, b, async () => {
        await saveFile(c, { contract_date: $('kcContract').value || null, start_date: $('kcStart').value || null, remind_on: $('kcOn').value || null });
        await o.reload(); b.disabled = false; for (const x of ['kcContract', 'kcStart', 'kcOn']) $(x).defaultValue = $(x).value;
      }, 'התאריכים נשמרו'); break;
    case 'ask': askDialog(c); break;
    case 'move': moveDialog(c, linked(c).intake, null, b.dataset.to); break;
    case 'sign': signDialog(c); break;
    case 'rename': act(c, b, async () => { o.upsert('case_files', await o.db.renameCase(b.dataset.id, c.name)); await o.reload(); resetDates(c); }, 'התיק חובר'); break;
    case 'doc-toggle': { const d = o.S.intake_docs.find((x) => x.id === b.dataset.id); act(c, b, async () => o.upsert('intake_docs', await o.db.updateIntakeDoc(d.id, { status: d.status === 'ok' ? 'missing' : 'ok' }))); break; }
    case 'doc-status': o.docStatus(o.S.intake_docs.find((x) => x.id === b.dataset.id), () => { refresh(c); o.changed(); }); break;
    case 'item-toggle': b.disabled = true; o.toggleItem(b.dataset.id).then(() => { refresh(c); o.changed(); }); break;
    case 'open-intake': o.openIntake(linked(c).intake.id); break;
    case 'open-board': o.openBoard(linked(c).board.id); break;
    case 'bank-add': act(c, b, async () => { const f = fileOf(c) || await saveFile(c, {}); o.upsert('case_banks', await o.db.addCaseBank({ case_id: f.id, stage: b.dataset.stage, bank: b.dataset.bank })); }); break;
    case 'bank-remove': act(c, b, async () => { await o.db.deleteCaseBank(row.id); o.S.case_banks = o.S.case_banks.filter((x) => x.id !== row.id); }); break;
    case 'bank-request': setBank('requested', 'נרשם. עכשיו כתוב לקלוד במחשב שלך: הגשות'); break;
    case 'bank-submitted': setBank('submitted', 'סומן שהוגש'); break;
    case 'bank-reset': setBank('selected'); break;
  }
  return true;
}
export function onChange(e, c) {
  if (e.target.id === 'kcContract') { fillRemind(); return; }
  const col = e.target.dataset?.kclink; if (!col || !e.target.value) return;
  const v = e.target.value; e.target.blur();
  act(c, null, () => saveFile(c, { [col]: v }), 'התיק חובר');
}
