// הכרטיס של התיק (PRD R50–R56): כל הדרך במקום אחד – שלב, תאריכים, מסמכים, בנקים ובטחונות.
// מוצג בתוך חלון הלקוח של "הלקוחות". השלב נשמר בגיליון; כל השאר כאן, בענן של האתר.
import * as C from './case-logic.js';
import * as K from './control-logic.js';
import * as N from './intake-logic.js';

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
export function html(c) {
  return `<div id="kcTop">${path(c)}</div><h2>תאריכים</h2><div class="k-card" id="kcDates">${dates(c)}</div><div id="kcLive">${live(c)}</div>`;
}
// עדכון בלייב: התאריכים לא מצוירים מחדש, כדי לא למחוק משהו באמצע הקלדה
export function refresh(c) {
  if (!$('kcLive') || $('kcLive').contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
  $('kcTop').innerHTML = path(c); $('kcLive').innerHTML = live(c);
  if ($('kcRem')) $('kcRem').innerHTML = reminders(c);
}

function path(c) {
  const now = K.stationOf(c.stage), at = K.STATIONS.indexOf(now);
  return `<ol class="k-path" aria-label="הדרך של התיק">${K.STATIONS.map((s, i) => `<li class="${at < 0 ? '' : i < at ? 'done' : i === at ? 'now' : ''}" title="${esc(s.name)}"${i === at ? ' aria-current="step"' : ''}><i>${s.id}</i><span>${esc(s.name)}</span></li>`).join('')}</ol>`
    + `<p class="k-info"><b>${esc(now.name)}:</b> ${esc(now.what)}${now.next ? `<br><b>עוברים הלאה כש:</b> ${esc(now.next)}.` : ''}</p>`
    + `<div class="k-row">${btn('move', now.id === 11 || at < 0 ? 'העבר לשלב אחר' : 'העבר לשלב הבא', '')}</div>`;
}

function reminders(c) {
  const f = fileOf(c); if (!f) return '';
  const list = o.S.reminders.filter((r) => r.case_id === f.id && r.status === 'pending').sort((a, b) => a.send_at.localeCompare(b.send_at));
  const by = new Map();
  for (const r of list) { const k = dayOf(r.send_at); by.set(k, [...(by.get(k) || []), r.recipient === 'avinatan' ? 'אבינתן' : 'רפאל']); }
  return by.size ? `תזכורות שנקבעו בוואטסאפ: ${[...by].map(([d, who]) => `${d} (${[...new Set(who)].join(' ו')})`).join(', ')}` : 'אין כרגע תזכורות שנקבעו.';
}
function dates(c) {
  const f = fileOf(c) || {}, on = (v) => (v === false ? '' : 'checked');
  return `<div class="k-form">
      <label for="kcContract">תאריך חוזה</label><input id="kcContract" type="date" value="${esc(f.contract_date)}">
      <span></span><div class="k-checks"><label><input type="checkbox" id="kcMonth" ${on(f.remind_month)}>להזכיר לאבינתן אחרי חודש</label><label><input type="checkbox" id="kcHalf" ${on(f.remind_half)}>להזכיר לאבינתן אחרי חצי שנה</label></div>
      <label for="kcStart">תחילת ההליך</label><input id="kcStart" type="date" value="${esc(f.start_date)}">
      <span></span><span class="k-sub">חודש לפני נשלחת תזכורת לאבינתן ולרפאל, לוודא שהכול קיים.</span>
    </div><div class="k-row">${btn('dates', 'שמור תאריכים', 'pur')}</div><p class="k-note" id="kcRem">${reminders(c)}</p>`;
}

function linkSelect(col, list, current) {
  return `<select data-kclink="${col}" aria-label="בחירת לקוח"><option value="">בחר מהרשימה</option>${[...list].sort((a, b) => a.name.localeCompare(b.name, 'he')).map((x) => `<option value="${x.id}" ${x.id === current ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
}
function progressRow(p, unit) {
  return `<div class="k-bar" aria-hidden="true"><i style="width:${p.percent ?? 0}%"></i></div><p class="k-text">${p.total ? `${p.done} מתוך ${p.total} ${unit}` : 'הרשימה ריקה'}</p>`;
}
function docsBox(c, intake) {
  const f = fileOf(c), p = intake && N.progress(docsOf(intake));
  const soon = C.startsSoon(f), n = C.daysUntil(f?.start_date);
  const warn = soon && p && !p.complete ? `<p class="k-err">ההליך מתחיל ${n ? `בעוד ${n} ימים` : 'היום'}, ו-${p.total - p.done} מסמכים עוד לא תקינים.</p>` : soon && !p ? `<p class="k-err">ההליך מתחיל ${n ? `בעוד ${n} ימים` : 'היום'}, ואין לתיק רשימת מסמכים.</p>` : '';
  return `<h2>מסמכים</h2><div class="k-card">${warn}${intake
    ? progressRow(p, 'מסמכים תקינים') + `<div class="k-row">${btn('open-intake', 'פתח באיסוף מסמכים')}${btn('ask', 'אבינתן מבקש מסמכים', 'pur')}</div>`
    : `<p class="k-text">אין עדיין רשימת מסמכים שמחוברת לתיק הזה. אם היא קיימת בשם אחר, בחר אותה:</p><div class="k-row">${linkSelect('intake_client_id', o.S.intake_clients, '')}${btn('ask', 'אבינתן מבקש מסמכים', 'pur')}</div>`}</div>`;
}
function boardBox(board) {
  const p = board && o.boardProgress(board.id);
  return `<h2>בטחונות</h2><div class="k-card">${board
    ? `<p class="k-note">${esc(board.bank)} · ${esc(board.deal_type)}</p>${progressRow(p, 'שורות הושלמו')}<div class="k-row">${btn('open-board', 'פתח בבטחונות')}</div>`
    : `<p class="k-text">התיק עוד לא בבטחונות. אם הוא שם בשם אחר, בחר אותו:</p><div class="k-row">${linkSelect('board_client_id', o.S.clients.filter((x) => !x.archived), '')}</div>`}</div>`;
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
  return `<div class="k-card"><b>${C.STAGES[stage]}</b>${rows.map(bankRow).join('') || '<p class="k-note">עוד לא נבחרו בנקים.</p>'}`
    + (free.length ? `<div class="k-row k-add"><span class="k-sub">הוסף בנק:</span>${free.map((b) => btn('bank-add', `+ ${esc(b)}`, 'add', `data-stage="${stage}" data-bank="${esc(b)}"`)).join('')}</div>` : '') + '</div>';
}
function live(c) {
  const { intake, board } = linked(c), id = K.stationOf(c.stage).id;
  const order = id >= 7 && id <= 11 ? ['negotiation', 'approval'] : ['approval', 'negotiation'];
  return docsBox(c, intake) + '<h2>בנקים <small>לאן מגישים, ומה המצב</small></h2>' + order.map((s) => bankGroup(c, s)).join('') + boardBox(board);
}

// תגית ברשימת התיקים
export function tag(c) {
  const f = fileOf(c); if (!C.startsSoon(f)) return '';
  const n = C.daysUntil(f.start_date);
  return `<span class="k-tag warn">${n ? `מתחיל בעוד ${n} ימים` : 'מתחיל היום'}</span>`;
}
export const waiting = (name) => C.banksWaiting(o.S.case_banks, o.S.case_files, name);
export function waitingCard({ row, file }) {
  const red = row.status !== 'requested';
  const what = { requested: 'ביקשת הגשה. כתוב לקלוד במחשב שלך: הגשות', ready: 'הבקשה מולאה בסמארט ומחכה לך', failed: 'ההגשה נתקעה' }[row.status];
  return `<div class="k-card"><div class="k-row"><button class="k-name k-link" type="button" data-kcase="${esc(file.sheet_name)}">${esc(file.sheet_name)}</button><span class="k-tag ${red ? 'late' : ''}">הגשה ל${esc(row.bank)}</span><span class="k-tag">${esc(K.since(row.status_at))}</span></div><p class="k-text">${esc(what)}${row.note ? ` · ${esc(row.note)}` : ''}</p></div>`;
}

// ===== פעולות =====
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
      const id = await o.db.createIntake({ name: c.name.slice(0, 120), manager: K.hasOwner(c) ? c.mgr.slice(0, 40) : '', deal_type: String(c.deal).slice(0, 80), notes: '', people: [], docs: add.map(({ person, title }) => ({ person, title })) });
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

// ===== מעבר שלב (R57): השלב הבא כבר מסומן, ואפשר לבחור אחר =====
function moveDialog(c, intake, done) {
  const list = o.stages(), next = K.nextStage(c.stage, list), now = K.stationOf(c.stage);
  const p = intake && N.progress(docsOf(intake)), left = p ? p.total - p.done : 0;
  const name = (s) => { const x = K.stationOf(s); return typeof x.id === 'number' ? `${x.id}. ${s.replace(/^[א-ת]{1,3}\s*-\s*/, '')}` : s.replace(/^[א-ת]{1,3}\s*-\s*/, ''); };
  const order = [...list].sort((a, b) => K.byStation({ stage: a, name: a, urgent: 0 }, { stage: b, name: b, urgent: 0 }));
  o.dialog(`<h2>מעבר שלב</h2><p class="hint">${esc(c.name)} נמצא עכשיו ב"${esc(now.name)}".${now.next ? ` עוברים הלאה כש: ${esc(now.next)}.` : ''}</p>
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
    refresh(c); o.changed(); done?.(finish); o.toast(msg);
  });
}
export const move = (c, done) => moveDialog(c, linked(c).intake, done);
// מתוך "איסוף מסמכים": מוצאים את התיק בגיליון לפי החיבור או לפי שם זהה, ואם אין – בוחרים פעם אחת
export function moveFromIntake(intake, onFinish) {
  const list = o.sheetClients();
  if (!list.length) { o.toast('הגיליון עוד נטען. נסה שוב בעוד רגע.', true); return; }
  const done = (finish) => { if (finish) onFinish(); };
  const f = o.S.case_files.find((x) => x.intake_client_id === intake.id);
  const c = list.find((x) => x.name === f?.sheet_name) || list.find((x) => linked(x).intake?.id === intake.id);
  if (c) { moveDialog(c, intake, done); return; }
  o.dialog(`<h2>איזה תיק זה בגיליון?</h2><p class="hint">השם "${esc(intake.name)}" לא נמצא בגיליון באותו כתיב. בוחרים פעם אחת, והחיבור נשמר.</p>
    <label class="field"><span>התיק בגיליון</span><select name="row" class="k-select"><option value="">בחר מהרשימה</option>${[...list].sort((a, b) => a.name.localeCompare(b.name, 'he')).map((x) => `<option value="${x.row}">${esc(x.name)}</option>`).join('')}</select></label>
    <p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">המשך</button><button class="btn" data-close>ביטול</button></div>`,
  async (fm) => {
    const x = list.find((y) => String(y.row) === fm.row.value); if (!x) return 'צריך לבחור תיק.';
    await saveFile(x, { intake_client_id: intake.id });
    moveDialog(x, intake, done);
  });
}

export function onClick(e, c) {
  const b = e.target.closest('[data-kc]'); if (!b) return false;
  const row = o.S.case_banks.find((x) => x.id === b.dataset.id);
  const setBank = (status, msg) => act(c, b, async () => o.upsert('case_banks', await o.db.updateCaseBank(row.id, { status })), msg);
  switch (b.dataset.kc) {
    case 'dates':
      if (badDate('kcContract') || badDate('kcStart')) { o.toast('אחד התאריכים לא תקין', true); break; }
      act(c, b, async () => {
        await saveFile(c, { contract_date: $('kcContract').value || null, start_date: $('kcStart').value || null, remind_month: $('kcMonth').checked, remind_half: $('kcHalf').checked });
        await o.reload(); b.disabled = false;
      }, 'התאריכים נשמרו'); break;
    case 'ask': askDialog(c); break;
    case 'move': moveDialog(c, linked(c).intake); break;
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
  const col = e.target.dataset?.kclink; if (!col || !e.target.value) return;
  const v = e.target.value; e.target.blur();
  act(c, null, () => saveFile(c, { [col]: v }), 'התיק חובר');
}
